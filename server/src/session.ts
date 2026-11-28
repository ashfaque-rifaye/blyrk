import { randomUUID } from 'node:crypto'
import { emit, type Signal, type Snapshot, type SuggestedAction, type Trade } from './bus.js'
import { config, has } from './config.js'
import { DEMO_DURATION, DEMO_EVENT_NAME, DEMO_SCRIPT } from './demo.js'
import { ticker, marketOrder } from './binance.js'
import { detectSignal, parseCommand, recap, ascii } from './analyst.js'
import { transcribe, pcmToWav, pcmLevel, isNoise } from './stt.js'
import { sendCard, startPolling, tg } from './telegram.js'
import { createSessionPage, nb } from './notion.js'

const shortId = () => randomUUID().slice(0, 8)
const round5 = (n: number) => Math.round(n * 1e5) / 1e5
const usd = (n: number) => `${n < 0 ? '-' : '+'}$${Math.abs(n).toFixed(2)}`
const px = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

interface Caption {
  who: string
  text: string
  at: number
}

class Session {
  status: Snapshot['status'] = 'idle'
  source: Snapshot['source'] = 'demo'
  eventName = DEMO_EVENT_NAME
  startedAt = 0
  basePrice = 0
  price = 0
  dayChangePct = 0
  replayPct = 0
  position = { qty: config.startPositionQty, entry: config.startEntryPrice }
  startQty = config.startPositionQty
  realized = 0
  captions: Caption[] = []
  signals: Signal[] = []
  trades: Trade[] = []
  notes: Caption[] = []

  private timers: NodeJS.Timeout[] = []
  private scriptIdx = 0
  private analyzing = false
  private pendingLine: Caption | null = null
  private stopTelegram: (() => void) | undefined

  get clock() {
    return this.startedAt ? (Date.now() - this.startedAt) / 1000 : 0
  }
  get replay() {
    return this.source === 'demo'
  }
  get pnl() {
    return this.realized + (this.price - this.position.entry) * this.position.qty
  }

  snapshot(): Snapshot {
    return {
      status: this.status,
      source: this.source,
      eventName: this.eventName,
      clock: Math.round(this.clock),
      replay: this.replay,
      symbol: config.symbol,
      price: this.price,
      // During a replay the tape follows the script; otherwise it's the real 24h change.
      changePct: this.replay && this.status === 'live' ? this.replayPct : this.dayChangePct,
      position: { ...this.position },
      pnl: this.pnl,
      captions: this.captions.slice(-4),
      integrations: {
        claude: has.claude(),
        geminiStudio: has.geminiStudio(),
        geminiVertex: has.geminiVertex(),
        stt: has.stt(),
        binance: has.binance(),
        telegram: has.telegram(),
        notion: has.notion(),
      },
    }
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  async refreshPrice() {
    try {
      const t = await ticker()
      this.dayChangePct = t.changePct
      if (!this.replay || !this.basePrice) this.price = t.price
      if (!this.basePrice) this.basePrice = t.price
      if (!this.position.entry) this.position.entry = t.price
    } catch (err) {
      console.warn('[session] price fetch failed:', (err as Error).message)
    }
  }

  async start(source: 'demo' | 'mic', eventName?: string) {
    this.stop()
    Object.assign(this, {
      status: 'live',
      source,
      eventName: eventName || (source === 'demo' ? DEMO_EVENT_NAME : 'Live audio'),
      startedAt: Date.now(),
      basePrice: 0,
      replayPct: 0,
      realized: 0,
      captions: [],
      signals: [],
      trades: [],
      notes: [],
      scriptIdx: 0,
      position: { qty: config.startPositionQty, entry: config.startEntryPrice },
      startQty: config.startPositionQty,
    })
    await this.refreshPrice()
    this.position.entry ||= this.price
    // In a replay we anchor the entry slightly below the live price so the
    // position starts modestly green, like a trader who is already in.
    if (this.replay && !config.startEntryPrice) this.position.entry = round5(this.basePrice * 0.996)

    this.timers.push(setInterval(() => this.tick(), 1000))
    if (!this.replay) this.timers.push(setInterval(() => void this.refreshPrice(), 2000))
    if (this.replay) this.timers.push(setInterval(() => this.playScript(), 250))

    this.stopTelegram = startPolling(
      () => this.status === 'live',
      async v => {
        try {
          const text = await transcribe(v.audio, v.filename, v.mime)
          if (!isNoise(text)) this.addCaption(`TG ${v.from}`, text)
        } catch (err) {
          emit({ type: 'toast', text: 'Voice note: STT failed' })
          console.warn('[session] TG voice transcription failed:', (err as Error).message)
        }
      },
      t => this.addCaption(`TG ${t.from}`, t.text),
    )

    emit({ type: 'snapshot', snapshot: this.snapshot() })
  }

  stop() {
    this.timers.forEach(clearInterval)
    this.timers = []
    this.stopTelegram?.()
    this.stopTelegram = undefined
  }

  private tick() {
    if (this.replay && this.basePrice) {
      // Small noise around the scripted move keeps the tape alive.
      const noise = (Math.random() - 0.5) * 0.03
      this.price = round5(this.basePrice * (1 + (this.replayPct + noise) / 100))
    }
    emit({ type: 'snapshot', snapshot: this.snapshot() })
  }

  private playScript() {
    const t = this.clock
    while (this.scriptIdx < DEMO_SCRIPT.length && DEMO_SCRIPT[this.scriptIdx].at <= t) {
      const line = DEMO_SCRIPT[this.scriptIdx++]
      if (line.pct !== undefined) this.replayPct = line.pct
      this.addCaption(line.who, line.text)
    }
    // After DEMO_DURATION the replay is done; the session stays open (prices keep
    // ticking) until the wearer ends it with a double-tap.
    void DEMO_DURATION
  }

  // -------------------------------------------------------------------------
  // Captions → signals
  // -------------------------------------------------------------------------

  addCaption(who: string, raw: string) {
    const text = ascii(raw).trim()
    if (!text) return
    const c = { who, text, at: Math.round(this.clock) }
    this.captions.push(c)
    emit({ type: 'caption', ...c })
    if (who !== 'REPORTER') this.queueAnalysis(c)
  }

  private queueAnalysis(c: Caption) {
    if (this.analyzing) {
      this.pendingLine = c // only the newest pending line matters
      return
    }
    void this.analyze(c)
  }

  private async analyze(c: Caption) {
    this.analyzing = true
    try {
      const context = this.captions.slice(0, -1).map(x => `${x.who}: ${x.text}`)
      const flagged = this.signals.map(s => `${s.direction}: ${s.headline}`)
      const d = await detectSignal(context, `${c.who}: ${c.text}`, flagged)
      if (d && this.status === 'live' && !this.isDuplicate(d.direction)) {
        const signal: Signal = {
          id: shortId(),
          at: c.at,
          ...d,
          priceAtSignal: this.price,
          action: this.suggest(d.direction, d.strength),
        }
        this.signals.push(signal)
        emit({ type: 'signal', signal })
      }
    } finally {
      this.analyzing = false
      const next = this.pendingLine
      this.pendingLine = null
      if (next) void this.analyze(next)
    }
  }

  /** Same direction within 15 s is the same story; don't nag. */
  private isDuplicate(direction: Signal['direction']) {
    const last = this.signals[this.signals.length - 1]
    return !!last && last.direction === direction && this.clock - last.at < 15
  }

  /**
   * Deterministic rules engine: Claude labels what was said, this decides what
   * (if anything) to offer. Sizes are fractions of the position, never leverage.
   */
  suggest(direction: Signal['direction'], strength: number): SuggestedAction | null {
    const bearish = direction === 'hawkish' || direction === 'risk_off'
    const qty = this.position.qty
    if (bearish && qty > 0) {
      const frac = strength >= 3 ? 0.5 : 0.25
      return { side: 'SELL', qty: round5(qty * frac), label: `Hedge ${frac * 100}%` }
    }
    if (!bearish && strength >= 2 && qty < this.startQty) {
      const add = round5(this.startQty - qty)
      return { side: 'BUY', qty: add, label: `Re-add ${add}` }
    }
    return null
  }

  // -------------------------------------------------------------------------
  // Execution
  // -------------------------------------------------------------------------

  async execute(side: 'BUY' | 'SELL', qty: number, reason: string, quote?: string): Promise<Trade> {
    qty = round5(Math.min(qty, side === 'SELL' ? this.position.qty : qty))
    if (qty <= 0) throw new Error('Nothing to trade')
    let venue: Trade['venue'] = 'paper'
    let orderId: string | undefined
    let price = this.price
    if (has.binance()) {
      try {
        const fill = await marketOrder(side, qty)
        venue = 'binance-testnet'
        orderId = fill.orderId
        // In a replay the tape is scripted, so we book at the replay mark;
        // live sessions book at the real testnet fill.
        if (!this.replay && fill.avgPrice) price = fill.avgPrice
      } catch (err) {
        console.warn('[session] Binance order failed, booking paper fill:', (err as Error).message)
      }
    }
    this.applyFill(side, qty, price)
    const trade: Trade = { id: shortId(), side, qty, price, venue, orderId, reason, at: Math.round(this.clock) }
    this.trades.push(trade)

    const telegram = await sendCard(
      [
        `<b>${side === 'SELL' ? '🔻' : '🟢'} ${side} ${qty} ${config.symbol.replace('USDT', '')}</b> @ ${px(price)}`,
        quote ? `🎙 <i>"${tg.esc(quote)}"</i>` : '',
        `${tg.esc(this.eventName)} · ${fmtClock(trade.at)} · ${tg.esc(reason)}`,
        `Position ${this.position.qty} · P&amp;L ${usd(this.pnl)}`,
        venue === 'binance-testnet' ? `Binance testnet · order ${orderId}` : 'Paper fill',
        '— sent from Even G2 via Blyrk',
      ]
        .filter(Boolean)
        .join('\n'),
    )
    emit({ type: 'trade', trade, telegram })
    emit({ type: 'snapshot', snapshot: this.snapshot() })
    return trade
  }

  private applyFill(side: 'BUY' | 'SELL', qty: number, price: number) {
    if (side === 'SELL') {
      this.realized += (price - this.position.entry) * qty
      this.position.qty = round5(this.position.qty - qty)
    } else {
      const total = this.position.qty + qty
      this.position.entry = total > 0 ? (this.position.entry * this.position.qty + price * qty) / total : price
      this.position.qty = round5(total)
    }
  }

  async executeSignal(id: string) {
    const s = this.signals.find(x => x.id === id)
    if (!s?.action) throw new Error('No action for this signal')
    return this.execute(s.action.side, s.action.qty, `${s.action.label}: ${s.headline}`, s.quote)
  }

  async undo(id: string) {
    const t = this.trades.find(x => x.id === id)
    if (!t || t.undone) throw new Error('Trade not found')
    t.undone = true
    return this.execute(t.side === 'SELL' ? 'BUY' : 'SELL', t.qty, `Undo ${t.side.toLowerCase()}`)
  }

  // -------------------------------------------------------------------------
  // Voice
  // -------------------------------------------------------------------------

  async handleAudio(pcm: Buffer, mode: 'listen' | 'command' | 'note') {
    if (pcmLevel(pcm) < 0.004) return { text: '', skipped: 'silence' }
    const text = await transcribe(pcmToWav(pcm), 'chunk.wav', 'audio/wav', mode === 'listen' ? this.sttPrompt() : undefined)
    if (isNoise(text)) return { text: '', skipped: 'noise' }
    if (mode === 'listen') this.addCaption('LIVE', text)
    else if (mode === 'note') this.addNote(text)
    else await this.handleCommand(text)
    return { text }
  }

  private sttPrompt() {
    return this.captions
      .slice(-3)
      .map(c => c.text)
      .join(' ')
      .slice(-200)
  }

  addNote(text: string) {
    const n = { who: 'NOTE', text: ascii(text), at: Math.round(this.clock) }
    this.notes.push(n)
    emit({ type: 'note', text: n.text, at: n.at })
  }

  async handleCommand(transcript: string) {
    const cmd = await parseCommand(transcript, this.position.qty)
    let action: SuggestedAction | null = null
    let note: string | null = null
    let message = ''
    const q = this.position.qty
    switch (cmd.intent) {
      case 'flatten':
        action = q > 0 ? { side: 'SELL', qty: q, label: 'Flatten' } : null
        message = q > 0 ? `Sell all ${q}?` : 'Already flat'
        break
      case 'sell': {
        const qty = round5(cmd.quantity || q * (cmd.fraction_of_position || 0.5))
        action = qty > 0 && q > 0 ? { side: 'SELL', qty: Math.min(qty, q), label: `Sell ${Math.min(qty, q)}` } : null
        message = action ? `${action.label}?` : 'No position to sell'
        break
      }
      case 'buy': {
        const qty = round5(cmd.quantity || this.startQty * (cmd.fraction_of_position || 0.2))
        action = { side: 'BUY', qty, label: `Buy ${qty}` }
        message = `${action.label}?`
        break
      }
      case 'note':
        note = cmd.note_text || transcript
        this.addNote(note)
        message = 'Note saved'
        break
      default:
        message = 'Did not catch an action'
    }
    emit({ type: 'command', transcript: ascii(transcript), action, note, message })
  }

  // -------------------------------------------------------------------------
  // End of session → recap, Notion, Telegram
  // -------------------------------------------------------------------------

  async end() {
    if (this.status !== 'live') return
    this.stop()
    this.status = 'ended'
    emit({ type: 'snapshot', snapshot: this.snapshot() })

    const executed = this.trades.filter(t => !t.reason.startsWith('Undo'))
    const statLines = [
      `${plural(this.signals.length, 'signal')} · ${plural(executed.length, 'trade')}`,
      `P&L ${usd(this.pnl)} · pos ${this.position.qty}`,
    ]
    const timeline = [
      `Event: ${this.eventName}. Symbol ${config.symbol}. Start position ${this.startQty} BTC long.`,
      ...this.captions.map(c => `[${fmtClock(c.at)}] ${c.who}: ${c.text}`),
      ...this.signals.map(s => `[${fmtClock(s.at)}] SIGNAL ${s.direction} (${s.strength}): ${s.headline} — "${s.quote}"`),
      ...this.trades.map(t => `[${fmtClock(t.at)}] TRADE ${t.side} ${t.qty} @ ${px(t.price)} (${t.reason})`),
      ...this.notes.map(n => `[${fmtClock(n.at)}] NOTE: ${n.text}`),
      `Final P&L ${usd(this.pnl)}, position ${this.position.qty}.`,
    ].join('\n')

    const bullets = (await recap(timeline)) ?? [
      ...this.signals.slice(0, 2).map(s => `${s.headline}: "${s.quote}"`),
      `${executed.length} trades, P&L ${usd(this.pnl)}`,
    ]

    const date = new Date().toISOString().slice(0, 16).replace('T', ' ')
    const notionUrl = await createSessionPage(`Blyrk · ${this.eventName} · ${date}`, [
      nb.callout(`${statLines.join(' · ')} · ${this.replay ? 'Replay' : 'Live'} session`, '📈'),
      nb.h2('Recap'),
      ...bullets.map(nb.bullet),
      nb.h2('Signals'),
      ...(this.signals.length
        ? this.signals.flatMap(s => [
            nb.p(`${fmtClock(s.at)} · ${s.direction.toUpperCase()} ${'▲'.repeat(s.strength)} · ${s.headline}`),
            nb.quote(s.quote),
          ])
        : [nb.p('No market-moving statements flagged.')]),
      nb.h2('Trades'),
      ...(this.trades.length
        ? this.trades.map(t =>
            nb.bullet(
              `${fmtClock(t.at)} · ${t.side} ${t.qty} @ ${px(t.price)} · ${t.reason} · ${t.venue === 'binance-testnet' ? `Binance testnet #${t.orderId}` : 'paper'}`,
            ),
          )
        : [nb.p('No trades.')]),
      nb.h2('Voice notes'),
      ...(this.notes.length ? this.notes.map(n => nb.bullet(`${fmtClock(n.at)} · ${n.text}`)) : [nb.p('None.')]),
      nb.divider(),
      nb.h2('Transcript'),
      ...this.captions.map(c => nb.p(`${fmtClock(c.at)}  ${c.who}: ${c.text}`)),
    ])

    const telegram = await sendCard(
      [
        `<b>📋 Session recap · ${tg.esc(this.eventName)}</b>`,
        ...bullets.map(b => `• ${tg.esc(b)}`),
        tg.esc(statLines.join(' · ')),
        notionUrl ? `<a href="${notionUrl}">Full notes in Notion</a>` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    )
    emit({ type: 'recap', lines: [...statLines, ...bullets.map(b => ascii(b))], notionUrl, telegram })
  }
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export function fmtClock(sec: number) {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export const session = new Session()
