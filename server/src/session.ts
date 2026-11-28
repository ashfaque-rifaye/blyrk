import { randomUUID } from 'node:crypto'
import { emit, type Instrument, type Signal, type Snapshot, type SuggestedAction, type Trade, type Trigger } from './bus.js'
import { analyze, bsPrice, frontMonth, FUTURES, lastPrice, resolveExpiry, resolveSymbol, type Analysis } from './markets.js'
import { config, has } from './config.js'
import { scenario, scriptOf, SCENARIOS, type Scenario, type ScriptLine } from './scenarios.js'
import { ticker, marketOrder } from './binance.js'
import { detectSignal, parseCommand, recap, ascii } from './analyst.js'
import { transcribe, pcmToWav, pcmLevel, isNoise } from './stt.js'
import { sendCard, startPolling, tg } from './telegram.js'
import { createSessionPage, nb } from './notion.js'
import { loadPlaybook } from './triggers.js'
import { totalCost } from './usage.js'
import { audit, setAuditSession, recent as auditRecent, verify as auditVerify, type Actor } from './audit.js'

const shortId = () => randomUUID().slice(0, 8)
const round5 = (n: number) => Math.round(n * 1e5) / 1e5
const roundTo = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d
// Quote currency of the active scenario ('$' or '₹'); set on select/start.
let CCY = '$'
const usd = (n: number) => `${n < 0 ? '-' : '+'}${CCY}${Math.abs(n).toFixed(2)}`
const px = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
const bearish = (d: Signal['direction']) => d === 'hawkish' || d === 'risk_off'

interface Caption {
  who: string
  text: string
  at: number
}

export class GuardError extends Error {}

class Session {
  status: Snapshot['status'] = 'idle'
  source: Snapshot['source'] = 'demo'
  sc: Scenario = scenario()
  script: ScriptLine[] = []
  tour = false
  eventName = this.sc.name
  startedAt = 0
  basePrice = 0
  price = 0
  dayChangePct = 0
  replayPct = 0 // scripted target move
  tapePct = 0 // where the replay tape is now: eases toward the target like a market digesting news
  position = { qty: this.sc.startQty, entry: config.startEntryPrice }
  startQty = this.sc.startQty
  realized = 0
  entry0 = 0 // entry price of the starting position, for "vs. holding"
  tone = 0
  tape: { t: number; p: number }[] = [] // ~1 sample/s, for analytics
  toneLine: { t: number; tone: number }[] = []
  captions: Caption[] = []
  signals: Signal[] = []
  trades: Trade[] = []
  notes: Caption[] = []
  triggers: Trigger[] = []
  sessionId: string | null = null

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
  q(n: number) {
    return roundTo(n, this.sc.qtyDecimals)
  }
  get armed() {
    return this.triggers.filter(t => !t.firedAt)
  }

  snapshot(): Snapshot {
    return {
      status: this.status,
      source: this.source,
      eventName: this.eventName,
      clock: Math.round(this.clock),
      replay: this.replay,
      symbol: this.sc.symbol,
      base: this.sc.base,
      venue: this.paper ? 'paper' : 'binance-testnet',
      ccy: CCY,
      scenarioId: this.sc.id,
      scenarioTitle: this.sc.title,
      scenarios: SCENARIOS.map(x => ({ id: x.id, name: x.name, base: x.base })),
      tour: this.tour,
      sessionId: this.sessionId,
      price: this.price,
      // During a replay the tape follows the script; otherwise it's the real 24h change.
      changePct: this.replay && this.status === 'live' ? this.tapePct : this.dayChangePct,
      position: { ...this.position },
      pnl: this.pnl,
      captions: this.captions.slice(-4),
      tone: this.tone,
      armed: this.armed,
      aiCostUsd: totalCost(),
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

  get paper() {
    return this.sc.venue === 'paper'
  }

  async refreshPrice() {
    if (this.paper) {
      // Stocks run on Blyrk's paper broker: the replay tape starts at the reference price.
      this.dayChangePct = 0
      if (!this.basePrice) this.basePrice = this.price = this.sc.refPrice ?? 100
      if (!this.position.entry) this.position.entry = this.price
      return
    }
    try {
      const t = await ticker(this.sc.symbol)
      this.dayChangePct = t.changePct
      if (!this.replay || !this.basePrice) this.price = t.price
      if (!this.basePrice) this.basePrice = t.price
      if (!this.position.entry) this.position.entry = t.price
    } catch (err) {
      console.warn('[session] price fetch failed:', (err as Error).message)
    }
  }

  /** Select a scenario while idle (Home shows its asset and position). */
  async select(id: string) {
    if (this.status === 'live') return
    this.sc = scenario(id)
    CCY = this.sc.ccy ?? '$'
    this.eventName = this.sc.name
    Object.assign(this, { basePrice: 0, price: 0, position: { qty: this.sc.startQty, entry: config.startEntryPrice }, startQty: this.sc.startQty })
    await this.refreshPrice()
    emit({ type: 'snapshot', snapshot: this.snapshot() })
  }

  async start(source: 'demo' | 'mic', eventName?: string, scenarioId?: string, tour = false) {
    this.stop()
    const sc = scenarioId ? scenario(scenarioId) : this.sc
    CCY = sc.ccy ?? '$'
    Object.assign(this, {
      sc,
      script: scriptOf(sc),
      tour,
      status: 'live',
      source,
      eventName: eventName || (source === 'demo' ? sc.name : 'Live audio'),
      startedAt: Date.now(),
      basePrice: 0,
      replayPct: 0,
      tapePct: 0,
      realized: 0,
      tone: 0,
      tape: [],
      toneLine: [],
      captions: [],
      signals: [],
      trades: [],
      notes: [],
      scriptIdx: 0,
      price: 0,
      position: { qty: sc.startQty, entry: config.startEntryPrice },
      startQty: sc.startQty,
    })
    // Word triggers from the Notion playbook (or the built-in playbook) arm at session start.
    // Triggers armed by voice before the session (status idle) are kept.
    const carried = this.triggers.filter(t => !t.firedAt && t.source === 'voice')
    this.triggers = [...(await loadPlaybook(sc.playbook)), ...carried]
    await this.refreshPrice()
    this.position.entry ||= this.price
    // In a replay we anchor the entry slightly below the live price so the
    // position starts modestly green, like a trader who is already in.
    if (this.replay && !config.startEntryPrice) this.position.entry = round5(this.basePrice * 0.996)
    this.entry0 = this.position.entry

    this.sessionId = shortId()
    setAuditSession(this.sessionId)
    audit('system', 'session.start', `Listening: ${sc.title} (${source === 'demo' ? 'replay' : 'live microphone'}) · ${this.startQty} ${sc.base} long`, {
      scenario: sc.id, symbol: sc.symbol, source, startQty: this.startQty, entry: this.position.entry,
      triggers: this.triggers.map(t => `${t.source}: if ${t.when} -> ${t.side} ${t.fraction * 100}%`),
    })
    void sendCard(`<b>🎙 Blyrk is listening</b>\n${tg.esc(sc.title)} · ${this.startQty} ${sc.base} long\n⚡ ${this.triggers.length} word triggers armed`)

    this.timers.push(setInterval(() => this.tick(), 500))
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
      // The market digests words over seconds, not instantly: ease toward the
      // scripted move (time constant ~4 s), plus a little noise.
      this.tapePct += (this.replayPct - this.tapePct) * (1 - Math.exp(-0.5 / 4))
      const noise = (Math.random() - 0.5) * 0.02
      this.price = round5(this.basePrice * (1 + (this.tapePct + noise) / 100))
    }
    if (this.status === 'live' && this.price) {
      const t = Math.round(this.clock * 10) / 10
      if (!this.tape.length || t - this.tape[this.tape.length - 1].t >= 1) this.tape.push({ t, p: this.price })
    }
    emit({ type: 'snapshot', snapshot: this.snapshot() })
  }

  /** Replay: the session stays open after the script ends until the wearer ends it. */
  private playScript() {
    const t = this.clock
    while (this.scriptIdx < this.script.length && this.script[this.scriptIdx].at <= t) {
      const line = this.script[this.scriptIdx++]
      if (line.pct !== undefined) this.replayPct = line.pct
      this.addCaption(line.who, line.text, line.audio)
    }
  }

  // -------------------------------------------------------------------------
  // Captions → signals (+ word triggers, tone)
  // -------------------------------------------------------------------------

  addCaption(who: string, raw: string, audio?: string) {
    const text = ascii(raw).trim()
    if (!text) return
    const c = { who, text, at: Math.round(this.clock) }
    this.captions.push(c)
    emit({ type: 'caption', ...c, audio })
    // Questions from the floor are context, not news.
    if (!/REPORTER|ANCHOR|HOST/.test(who)) this.queueAnalysis(c)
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
      const t0 = Date.now()
      const d = await detectSignal(context, `${c.who}: ${c.text}`, flagged, this.armed)
      if (!d || this.status !== 'live') return
      const trig = d.triggerId ? this.armed.find(t => t.id === d.triggerId) : undefined
      if (!trig && this.isDuplicate(d.direction)) return

      let action: SuggestedAction | null
      if (trig) {
        trig.firedAt = c.at
        action = this.triggerAction(trig)
      } else action = this.suggest(d.direction, d.strength)

      const signal: Signal = {
        id: shortId(),
        at: c.at,
        direction: d.direction,
        strength: d.strength,
        headline: d.headline,
        quote: d.quote,
        why: d.why,
        priceAtSignal: this.price,
        latencyMs: Date.now() - t0,
        action,
        trigger: trig ? { id: trig.id, when: trig.when, source: trig.source } : undefined,
      }
      this.signals.push(signal)
      // Hawk-Dove meter: each signal pushes the needle by its strength.
      this.tone = clamp(this.tone + (bearish(d.direction) ? -1 : 1) * 0.2 * d.strength, -1, 1)
      this.toneLine.push({ t: c.at, tone: this.tone })
      emit({ type: 'signal', signal })
      audit('ai', 'signal.detected', `${d.direction.toUpperCase()} · ${d.headline} — "${d.quote}"`, {
        signal: signal.id, direction: d.direction, strength: d.strength, quote: d.quote, price: this.price, suggested: action,
      })
      if (trig) audit('rule', 'trigger.fired', `IF ${trig.when} — heard "${d.quote}"`, { trigger: trig.id, signal: signal.id, action })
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
    const qty = this.position.qty
    if (bearish(direction) && qty > 0) {
      const frac = strength >= 3 ? 0.5 : 0.25
      return { side: 'SELL', qty: this.q(qty * frac), label: `Hedge ${frac * 100}%` }
    }
    if (!bearish(direction) && strength >= 2 && qty < this.startQty) {
      const add = this.q(this.startQty - qty)
      return { side: 'BUY', qty: add, label: `Re-add ${add}` }
    }
    return null
  }

  private triggerAction(t: Trigger): SuggestedAction | null {
    const qty = this.q(t.side === 'SELL' ? this.position.qty * t.fraction : this.startQty * t.fraction)
    if (qty <= 0) return null
    return { side: t.side, qty, label: `${t.side === 'SELL' ? 'Sell' : 'Buy'} ${Math.round(t.fraction * 100)}%` }
  }

  arm(t: Omit<Trigger, 'id' | 'armedAt'>) {
    const trigger: Trigger = { ...t, id: randomUUID().slice(0, 6), armedAt: Math.round(this.clock) }
    this.triggers.push(trigger)
    emit({ type: 'armed', trigger })
    audit('wearer', 'trigger.armed', `IF ${trigger.when} → ${trigger.side} ${Math.round(trigger.fraction * 100)}%`, { trigger: trigger.id, source: trigger.source })
    void sendCard(`<b>⚡ Word trigger armed</b>\nIF <i>${tg.esc(trigger.when)}</i>\nTHEN ${trigger.side} ${Math.round(trigger.fraction * 100)}% of the position`)
    emit({ type: 'snapshot', snapshot: this.snapshot() })
    return trigger
  }

  disarm(id: string) {
    const t = this.triggers.find(x => x.id === id)
    if (t) audit('wearer', 'trigger.disarmed', `Disarmed: IF ${t.when}`, { trigger: id })
    this.triggers = this.triggers.filter(t => t.id !== id)
    emit({ type: 'snapshot', snapshot: this.snapshot() })
  }

  // -------------------------------------------------------------------------
  // Reflex Guard + execution
  // -------------------------------------------------------------------------

  /** Pre-trade checks. Throws GuardError (shown on the lens) if any fails. */
  private guard(side: 'BUY' | 'SELL', qty: number, signal?: Signal): string[] {
    const fail = (msg: string) => {
      audit('guard', 'guard.blocked', `Reflex Guard blocked ${side} ${qty}: ${msg}`, { side, qty, price: this.price })
      void sendCard(`<b>🛡 Reflex Guard blocked an order</b>\n${side} ${qty} ${this.sc.base}: ${tg.esc(msg)}`)
      emit({ type: 'guard', text: msg })
      throw new GuardError(msg)
    }
    const passed: string[] = []
    const fx = this.sc.fx ?? 1 // guard limits are in USD
    const notional = qty * this.price * fx
    if (notional > config.guardMaxOrderUsd) fail(`order $${Math.round(notional)} > max $${config.guardMaxOrderUsd}`)
    passed.push('size')
    const recent = this.trades.filter(t => this.clock - t.at < 60 && !t.reason.startsWith('Undo')).length
    if (recent >= config.guardMaxTradesPerMin) fail(`${recent} trades in 60s, cool down`)
    passed.push('pace')
    if (signal?.priceAtSignal) {
      const drift = (Math.abs(this.price - signal.priceAtSignal) / signal.priceAtSignal) * 100
      if (drift > (this.sc.maxDriftPct ?? config.guardMaxDriftPct)) fail(`price moved ${drift.toFixed(2)}% since quote`)
    }
    passed.push('drift')
    if (side === 'BUY' && this.pnl * fx < -config.guardMaxSessionLossUsd) fail(`session loss limit, no adding`)
    passed.push('loss')
    return passed
  }

  async execute(
    side: 'BUY' | 'SELL',
    qty: number,
    reason: string,
    opts: { quote?: string; signal?: Signal; skipGuard?: boolean; actor?: Actor } = {},
  ): Promise<Trade> {
    qty = this.q(Math.min(qty, side === 'SELL' ? this.position.qty : qty))
    if (qty <= 0) throw new Error('Nothing to trade')
    const guard = opts.skipGuard ? ['undo'] : this.guard(side, qty, opts.signal)

    let venue: Trade['venue'] = 'paper'
    let orderId: string | undefined
    let price = this.price
    if (this.paper) orderId = `P-${randomUUID().slice(0, 6).toUpperCase()}`
    else if (has.binance()) {
      try {
        const fill = await marketOrder(this.sc.symbol, side, qty, this.sc.qtyDecimals)
        venue = 'binance-testnet'
        orderId = fill.orderId
        // In a replay the tape is scripted, so we book at the replay mark;
        // live sessions book at the real testnet fill.
        if (!this.replay && fill.avgPrice) price = fill.avgPrice
      } catch (err) {
        console.warn('[session] Binance order failed, booking paper fill:', (err as Error).message)
        audit('system', 'order.fallback', `Binance rejected ${side} ${qty}; booked a paper fill`, { error: (err as Error).message.slice(0, 200) })
      }
    }
    this.applyFill(side, qty, price)
    const trade: Trade = {
      id: shortId(),
      side,
      qty,
      price,
      venue,
      orderId,
      reason,
      at: Math.round(this.clock),
      signalId: opts.signal?.id,
      guard,
    }
    this.trades.push(trade)
    audit(opts.actor ?? 'wearer', 'order.filled', `${side} ${qty} ${this.sc.base} @ ${px(price)} · ${venue === 'binance-testnet' ? `Binance testnet #${orderId}` : `paper broker #${orderId}`} · ${reason}`, {
      trade: trade.id, side, qty, price, venue, orderId, reason, signal: opts.signal?.id, guard,
    })

    const trig = opts.signal?.trigger
    const telegram = await sendCard(
      [
        `<b>${side === 'SELL' ? '🔻' : '🟢'} ${side} ${qty} ${this.sc.base}</b> @ ${px(price)}`,
        opts.quote ? `🎙 <i>"${tg.esc(opts.quote)}"</i>` : '',
        trig ? `⚡ Word trigger: <i>if ${tg.esc(trig.when)}</i>` : '',
        `${tg.esc(this.eventName)} · ${fmtClock(trade.at)} · ${tg.esc(reason)}`,
        `Position ${this.position.qty} · P&amp;L ${usd(this.pnl)}`,
        venue === 'binance-testnet' ? `Binance testnet · order ${orderId}` : `Paper broker (simulated) · order ${orderId}`,
        `🛡 Reflex Guard: ${guard.join(' · ')}`,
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
      this.position.qty = this.q(this.position.qty - qty)
    } else {
      const total = this.position.qty + qty
      this.position.entry = total > 0 ? (this.position.entry * this.position.qty + price * qty) / total : price
      this.position.qty = this.q(total)
    }
  }

  async executeSignal(id: string, auto = false) {
    const s = this.signals.find(x => x.id === id)
    if (!s?.action) throw new Error('No action for this signal')
    if (this.trades.some(t => t.signalId === id)) throw new Error('Already executed')
    const label = s.trigger ? `Trigger ${s.action.label}` : s.action.label
    return this.execute(s.action.side, s.action.qty, `${label}: ${s.headline}`, { quote: s.quote, signal: s, actor: auto && s.trigger ? 'rule' : 'wearer' })
  }

  /** The wearer swiped a signal away, or cancelled a trigger countdown. */
  skip(id: string, cancelled: boolean) {
    const s = this.signals.find(x => x.id === id)
    if (!s) return
    audit('wearer', cancelled ? 'trigger.cancelled' : 'signal.skipped', `${cancelled ? 'Cancelled trigger' : 'Skipped'}: ${s.headline}`, { signal: id })
  }

  async undo(id: string) {
    const t = this.trades.find(x => x.id === id)
    if (!t || t.undone) throw new Error('Trade not found')
    t.undone = true
    audit('wearer', 'order.undo', `Undo ${t.side} ${t.qty} ${this.sc.base}`, { trade: id })
    return this.execute(t.side === 'SELL' ? 'BUY' : 'SELL', t.qty, `Undo ${t.side.toLowerCase()}`, { skipGuard: true })
  }

  // -------------------------------------------------------------------------
  // Voice
  // -------------------------------------------------------------------------

  async handleAudio(pcm: Buffer, mode: 'listen' | 'command' | 'note') {
    if (pcmLevel(pcm) < 0.004) return { text: '', skipped: 'silence' } // no model call, no cost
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
    audit('wearer', 'note', `Voice note: ${n.text}`, {})
    emit({ type: 'note', text: n.text, at: n.at })
  }

  async handleCommand(transcript: string) {
    const cmd = await parseCommand(transcript, this.position.qty)
    let action: SuggestedAction | null = null
    let note: string | null = null
    let message = ''
    const q = this.position.qty
    switch (cmd.intent) {
      case 'arm': {
        const fraction = clamp(cmd.fraction_of_position || 0.5, 0.05, 1)
        const t = this.arm({ when: ascii(cmd.condition || transcript), side: cmd.arm_side === 'buy' ? 'BUY' : 'SELL', fraction, source: 'voice' })
        message = `ARMED: if ${t.when} -> ${t.side} ${Math.round(fraction * 100)}%`
        break
      }
      case 'flatten':
        action = q > 0 ? { side: 'SELL', qty: q, label: 'Flatten' } : null
        message = q > 0 ? `Sell all ${q}?` : 'Already flat'
        break
      case 'sell': {
        const qty = this.q(cmd.quantity || q * (cmd.fraction_of_position || 0.5))
        action = qty > 0 && q > 0 ? { side: 'SELL', qty: Math.min(qty, q), label: `Sell ${Math.min(qty, q)}` } : null
        message = action ? `${action.label}?` : 'No position to sell'
        break
      }
      case 'buy': {
        const qty = this.q(cmd.quantity || this.startQty * (cmd.fraction_of_position || 0.2))
        action = { side: 'BUY', qty, label: `Buy ${qty}` }
        message = `${action.label}?`
        break
      }
      case 'analyze': {
        const sym = resolveSymbol(cmd.symbol || transcript)
        try {
          const a = await this.analyzeSymbol(sym)
          message = a.read
        } catch (err) {
          message = `No market data for ${sym}`
          console.warn('[session] analysis failed:', (err as Error).message)
        }
        break
      }
      case 'trade': {
        try {
          const inst = await this.quoteInstrument(cmd)
          const side: 'BUY' | 'SELL' = cmd.order === 'buy' || cmd.order === 'cover' ? 'BUY' : 'SELL'
          const qty = Math.max(1, Math.round(cmd.contracts || 1))
          action = { side, qty, label: `${inst.short ? 'SHORT' : side} ${qty} ${inst.label}`, inst }
          const unit = inst.kind === 'option' ? 'contract' : inst.kind === 'future' ? 'contract' : 'share'
          message = inst.kind === 'option'
            ? `~$${inst.est.toFixed(2)} x100 · cost $${Math.round(inst.costUsd * qty)} · max loss $${Math.round((inst.maxLossUsd ?? 0) * qty)}`
            : inst.kind === 'future'
              ? `~${inst.est.toFixed(2)} · $${inst.mult}/pt · notional $${Math.round(inst.costUsd * qty).toLocaleString('en-US')}`
              : `~$${inst.est.toFixed(2)}/${unit} · ${inst.short ? 'risk: unlimited, stop advised' : `cost $${Math.round(inst.costUsd * qty)}`}`
        } catch (err) {
          message = `Could not price that: ${(err as Error).message}`.slice(0, 60)
        }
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
    audit('wearer', 'voice.command', `"${ascii(transcript)}" → ${cmd.intent}`, { intent: cmd.intent, action })
  }

  // -------------------------------------------------------------------------
  // Ticker lens: analysis and orders on other instruments (paper broker)
  // -------------------------------------------------------------------------

  lastAnalysis: Analysis | null = null

  async analyzeSymbol(symbol: string) {
    const a = await analyze(symbol)
    this.lastAnalysis = a
    emit({ type: 'analysis', analysis: a })
    audit('ai', 'analysis', `${a.symbol} ${a.price.toFixed(2)} (${a.changePct >= 0 ? '+' : ''}${a.changePct.toFixed(2)}%) · VWAP ${a.vwap.toFixed(2)} · RSI ${Math.round(a.rsi)} · ${a.read}`, { ...a, spark: undefined })
    return a
  }

  /** Price an order on a stock, option or future from live data. */
  async quoteInstrument(cmd: { symbol: string; instrument: string; order: string; strike: number; expiry: string }): Promise<Instrument> {
    const sym = resolveSymbol(cmd.symbol)
    if (cmd.instrument === 'future' || FUTURES[sym]) {
      const f = FUTURES[sym] ?? FUTURES.MNQ
      const px = await lastPrice(f.yahoo)
      const month = frontMonth()
      return { kind: 'future', symbol: sym, label: `${sym} ${month}`, short: cmd.order !== 'buy' && cmd.order !== 'cover', mult: f.mult, est: px, costUsd: px * f.mult, maxLossUsd: null }
    }
    const a = this.lastAnalysis?.symbol === sym && Date.now() / 1000 - this.lastAnalysis.asOf < 3 * 86400 ? this.lastAnalysis : await analyze(sym)
    if (cmd.instrument === 'call' || cmd.instrument === 'put') {
      const right = cmd.instrument
      const K = cmd.strike > 0 ? cmd.strike : Math.round(a.price / 5) * 5
      const exp = resolveExpiry(cmd.expiry || 'next friday')
      const years = (exp.getTime() - Date.now()) / (365 * 86400e3)
      const est = Math.max(0.05, Math.round(bsPrice(right, a.price, K, years, a.iv) * 100) / 100)
      const label = `${sym} ${K}${right === 'put' ? 'P' : 'C'} ${exp.getUTCMonth() + 1}/${String(exp.getUTCDate()).padStart(2, '0')}`
      const long = cmd.order !== 'sell' && cmd.order !== 'short'
      return { kind: 'option', symbol: sym, label, right, strike: K, expiry: exp.toISOString().slice(0, 10), mult: 100, est, iv: a.iv, costUsd: est * 100, maxLossUsd: long ? est * 100 : null, short: !long }
    }
    return { kind: 'stock', symbol: sym, label: sym, short: cmd.order === 'short', mult: 1, est: a.price, costUsd: a.price, maxLossUsd: cmd.order === 'short' ? null : a.price }
  }

  /** Reflex Guard for instruments, then a paper fill at a fresh price. */
  async executeInstrument(a: SuggestedAction): Promise<Trade> {
    const inst = a.inst!
    const qty = Math.max(1, Math.round(a.qty))
    const fail = (msg: string) => {
      audit('guard', 'guard.blocked', `Reflex Guard blocked ${a.label}: ${msg}`, { inst })
      void sendCard(`<b>🛡 Reflex Guard blocked an order</b>\n${tg.esc(a.label)}: ${tg.esc(msg)}`)
      emit({ type: 'guard', text: msg })
      throw new GuardError(msg)
    }
    const guard: string[] = []
    if (inst.kind === 'option' && inst.short) fail('naked short options are blocked')
    if (inst.kind === 'future' && (qty > 2 || inst.mult > 5)) fail('micro contracts only, max 2')
    if (inst.kind !== 'future' && inst.costUsd * qty > config.guardMaxOrderUsd) fail(`order $${Math.round(inst.costUsd * qty)} > max $${config.guardMaxOrderUsd}`)
    guard.push('size')
    const recent = this.trades.filter(t => this.clock - t.at < 60 && !t.reason.startsWith('Undo')).length
    if (this.status === 'live' && recent >= config.guardMaxTradesPerMin) fail(`${recent} trades in 60s, cool down`)
    guard.push('pace')
    guard.push(inst.maxLossUsd === null ? 'risk: stop set' : 'risk: defined')
    // Fresh price for the fill.
    let price = inst.est
    try {
      if (inst.kind === 'future') price = await lastPrice(FUTURES[inst.symbol]?.yahoo ?? 'MNQ=F')
      else if (inst.kind === 'stock') price = await lastPrice(inst.symbol)
      else {
        const S = await lastPrice(inst.symbol)
        const years = (new Date(`${inst.expiry}T21:00:00Z`).getTime() - Date.now()) / (365 * 86400e3)
        price = Math.max(0.05, Math.round(bsPrice(inst.right!, S, inst.strike!, years, inst.iv ?? 0.4) * 100) / 100)
      }
    } catch {
      /* keep the quoted estimate */
    }
    if (Math.abs(price - inst.est) / inst.est * 100 > Math.max(config.guardMaxDriftPct, inst.kind === 'option' ? 8 : 1.5)) fail(`price moved since the quote`)
    guard.push('drift')
    const trade: Trade = {
      id: shortId(), side: a.side, qty, price, venue: 'paper', orderId: `P-${randomUUID().slice(0, 6).toUpperCase()}`,
      reason: `Voice order: ${a.label}`, at: Math.round(this.clock), guard, inst: inst.label,
    }
    this.trades.push(trade)
    audit('wearer', 'order.filled', `${inst.short ? 'SHORT' : a.side} ${qty} ${inst.label} @ ${price.toFixed(2)} · paper broker #${trade.orderId}`, { trade: trade.id, inst, qty, price, guard })
    const telegram = await sendCard(
      [
        `<b>${a.side === 'SELL' ? '🔻' : '🟢'} ${inst.short ? 'SHORT' : a.side} ${qty} ${tg.esc(inst.label)}</b> @ ${price.toFixed(2)}`,
        inst.kind === 'option' ? `Premium $${Math.round(price * 100 * qty)} · max loss $${Math.round(price * 100 * qty)} · IV ${Math.round((inst.iv ?? 0) * 100)}%` : `Notional $${Math.round(price * inst.mult * qty).toLocaleString('en-US')}`,
        `Paper broker (simulated) · order ${trade.orderId}`,
        `🛡 Reflex Guard: ${guard.join(' · ')}`,
        '— sent from Even G2 via Blyrk',
      ].join('\n'),
    )
    emit({ type: 'trade', trade, telegram })
    return trade
  }

  // -------------------------------------------------------------------------
  // Blyrk Alpha: what acting on signals earned vs. the ones you skipped
  // -------------------------------------------------------------------------

  /**
   * vsHold: session P&L minus the P&L of simply holding the starting position.
   * followAll: what following every suggested action at the quote price would have made vs. holding.
   */
  alpha() {
    const end = this.price
    const passive = this.startQty * (end - this.entry0)
    let qty = this.startQty
    let cash = 0
    for (const s of this.signals) {
      if (!s.action) continue
      const q = s.action.side === 'SELL' ? Math.min(s.action.qty, qty) : s.action.qty
      cash += (s.action.side === 'SELL' ? q : -q) * s.priceAtSignal
      qty += s.action.side === 'SELL' ? -q : q
    }
    const followAll = cash + qty * end - this.startQty * this.entry0 - passive
    return { ...this.signalEdges(), vsHold: this.pnl - passive, followAll }
  }

  /**
   * Session analytics: the price tape, the tone line, and for every signal how
   * fast Blyrk called it, what the market did 10 s and 30 s later, whether the
   * call was right, and what acting on it earned (or would have).
   */
  analytics() {
    const priceAt = (t: number) => {
      let p = this.tape[0]?.p ?? this.price
      for (const x of this.tape) {
        if (x.t > t) break
        p = x.p
      }
      return p
    }
    const now = this.clock
    const edges = this.signalEdges()
    const rows = this.signals.map(s => {
      const move = (dt: number) => (s.at + dt <= now ? ((priceAt(s.at + dt) - s.priceAtSignal) / s.priceAtSignal) * 100 : null)
      const m10 = move(10)
      const m30 = move(30)
      const ref = m30 ?? m10
      const right = ref === null ? null : bearish(s.direction) ? ref < 0 : ref > 0
      const edge = edges.rows.find(r => r.signal.id === s.id)
      const trade = this.trades.find(t => t.signalId === s.id && !t.undone)
      return {
        id: s.id, at: s.at, direction: s.direction, strength: s.strength, headline: s.headline, quote: s.quote,
        trigger: s.trigger?.when, latencyMs: s.latencyMs, price: s.priceAtSignal, m10, m30, right,
        action: s.action ? `${s.action.side} ${s.action.qty}` : null, acted: !!trade, edge: edge?.edge ?? null,
      }
    })
    const judged = rows.filter(r => r.right !== null)
    const lat = rows.map(r => r.latencyMs ?? 0).filter(Boolean).sort((a, b) => a - b)
    const al = this.alpha()
    return {
      status: this.status, scenario: this.sc.id, title: this.sc.title, symbol: this.sc.symbol, ccy: CCY,
      venue: this.paper ? 'paper' : 'binance-testnet', clock: Math.round(now),
      tape: this.tape, tone: this.toneLine,
      trades: this.trades.map(t => ({ at: t.at, side: t.side, qty: t.qty, price: t.price, venue: t.venue, orderId: t.orderId, undone: !!t.undone })),
      signals: rows,
      summary: {
        signals: rows.length,
        hitRate: judged.length ? judged.filter(r => r.right).length / judged.length : null,
        medianLatencyMs: lat.length ? lat[Math.floor(lat.length / 2)] : null,
        pnl: this.pnl, vsHold: al.vsHold, followAll: al.followAll, acted: al.acted, skipped: al.ghost,
        move: this.basePrice ? ((this.price - this.basePrice) / this.basePrice) * 100 : 0,
      },
    }
  }

  private signalEdges() {
    const end = this.price
    const rows = this.signals
      .filter(s => s.action)
      .map(s => {
        const a = s.action!
        const trade = this.trades.find(t => t.signalId === s.id && !t.undone)
        const entry = trade ? trade.price : s.priceAtSignal
        const qty = trade ? trade.qty : a.qty
        // A SELL helps if price fell afterwards; a BUY helps if it rose.
        const edge = (a.side === 'SELL' ? entry - end : end - entry) * qty
        return { signal: s, acted: !!trade, edge }
      })
    const acted = rows.filter(r => r.acted).reduce((s, r) => s + r.edge, 0)
    const ghost = rows.filter(r => !r.acted).reduce((s, r) => s + r.edge, 0)
    return { rows, acted, ghost }
  }

  // -------------------------------------------------------------------------
  // End of session → recap, Notion, Telegram
  // -------------------------------------------------------------------------

  async end() {
    if (this.status !== 'live') return
    this.stop()
    this.status = 'ended'
    audit('system', 'session.end', `Ended ${this.sc.name} · P&L ${usd(this.pnl)} · ${this.trades.length} trades`, { pnl: this.pnl, position: this.position })
    emit({ type: 'snapshot', snapshot: this.snapshot() })

    const executed = this.trades.filter(t => !t.reason.startsWith('Undo'))
    const al = this.alpha()
    const fired = this.triggers.filter(t => t.firedAt !== undefined)
    const statLines = [
      `${plural(this.signals.length, 'signal')} · ${plural(executed.length, 'trade')} · ${plural(fired.length, 'trigger')} fired`,
      `P&L ${usd(this.pnl)} · vs hold ${usd(al.vsHold)}`,
      `if every signal followed: ${usd(al.followAll)} vs hold`,
    ]
    const timeline = [
      `Event: ${this.sc.title}. Symbol ${this.sc.symbol}. Start position ${this.startQty} ${this.sc.base} long.`,
      ...this.triggers.map(t => `ARMED (${t.source}): if ${t.when} -> ${t.side} ${t.fraction * 100}%${t.firedAt !== undefined ? ` [fired ${fmtClock(t.firedAt)}]` : ''}`),
      ...this.captions.map(c => `[${fmtClock(c.at)}] ${c.who}: ${c.text}`),
      ...this.signals.map(s => `[${fmtClock(s.at)}] SIGNAL ${s.direction} (${s.strength}): ${s.headline} — "${s.quote}"`),
      ...this.trades.map(t => `[${fmtClock(t.at)}] TRADE ${t.side} ${t.qty} @ ${px(t.price)} (${t.reason})`),
      ...this.notes.map(n => `[${fmtClock(n.at)}] NOTE: ${n.text}`),
      `Final P&L ${usd(this.pnl)}, position ${this.position.qty}. Versus simply holding: ${usd(al.vsHold)}. Following every signal would have been ${usd(al.followAll)} vs holding.`,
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
      nb.h2('Blyrk Alpha'),
      nb.p(
        `Your trades vs. simply holding: ${usd(al.vsHold)}. Following every signal: ${usd(al.followAll)} vs. holding. ` +
          `Per signal (marked at ${px(this.price)}): acted ${usd(al.acted)}, ghost trades ${usd(al.ghost)}.`,
      ),
      ...al.rows.map(r =>
        nb.bullet(`${fmtClock(r.signal.at)} · ${r.signal.headline} · ${r.signal.action!.label} · ${r.acted ? 'acted' : 'ghost'} · ${usd(r.edge)}`),
      ),
      nb.h2('Word triggers'),
      ...(this.triggers.length
        ? this.triggers.map(t =>
            nb.bullet(`${t.source} · if ${t.when} → ${t.side} ${t.fraction * 100}% · ${t.firedAt !== undefined ? `fired ${fmtClock(t.firedAt)}` : 'not fired'}`),
          )
        : [nb.p('None armed.')]),
      nb.h2('Signals'),
      ...(this.signals.length
        ? this.signals.flatMap(s => [
            nb.p(`${fmtClock(s.at)} · ${s.direction.toUpperCase()} ${'▲'.repeat(s.strength)} · ${s.headline}${s.trigger ? ' · ⚡ trigger' : ''}`),
            nb.quote(s.quote),
          ])
        : [nb.p('No market-moving statements flagged.')]),
      nb.h2('Trades'),
      ...(this.trades.length
        ? this.trades.map(t =>
            nb.bullet(
              `${fmtClock(t.at)} · ${t.side} ${t.qty} @ ${px(t.price)} · ${t.reason} · ${t.venue === 'binance-testnet' ? `Binance testnet #${t.orderId}` : `paper #${t.orderId ?? ''}`} · guard ${t.guard.join('/')}`,
            ),
          )
        : [nb.p('No trades.')]),
      nb.h2('Voice notes'),
      ...(this.notes.length ? this.notes.map(n => nb.bullet(`${fmtClock(n.at)} · ${n.text}`)) : [nb.p('None.')]),
      nb.h2('Audit trail'),
      nb.p(`Tamper-evident log (SHA-256 chain): ${auditVerify().ok ? 'verified' : 'BROKEN'}. Who acted: wearer, rule, ai, guard, system.`),
      ...auditRecent(200, this.sessionId ?? undefined).map(e => nb.bullet(`${e.ts.slice(11, 19)} · ${e.actor} · ${e.type} · ${e.summary} · #${e.hash.slice(0, 10)}`)),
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
    audit('system', 'journal.saved', `Session journal: Notion ${notionUrl ? 'saved' : 'off'} · Telegram ${telegram ? 'sent' : 'off'}`, { notionUrl })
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
