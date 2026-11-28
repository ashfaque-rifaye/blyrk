// Pure functions from app state to the four text containers on the G2 canvas.
// The layout never changes, so every screen switch is a flicker-free
// textContainerUpgrade instead of a page rebuild.
import type { Analysis, Signal, Snapshot, SuggestedAction, Trade } from './api'

export interface Frame {
  hdrL: string
  hdrR: string
  body: string
  foot: string
}

// Canvas is 576x288. Body holds ~6 lines of ~62 characters.
export const LAYOUT = {
  hdrL: { x: 4, y: 0, w: 336, h: 40 },
  hdrR: { x: 344, y: 0, w: 232, h: 40 },
  body: { x: 0, y: 42, w: 576, h: 204 },
  foot: { x: 4, y: 250, w: 572, h: 38 },
}
// The firmware font is proportional, ~9.5 px per character on average.
const BODY_CHARS = 56
const BODY_LINES = 6

// Quote currency of the active scenario. The G2 font has no rupee glyph, so ₹ shows as Rs.
let CCY = '$'
export function setCcy(c?: string) {
  CCY = c === '₹' ? 'Rs' : c || '$'
}

export const fmt = {
  // Crypto prints whole dollars; stocks need cents.
  price: (n: number) => (n ? (n >= 5000 ? Math.round(n).toLocaleString('en-US') : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : '--'),
  usd: (n: number) => `${n < 0 ? '-' : '+'}${CCY}${Math.abs(n).toFixed(2)}`,
  pct: (n: number) => `${n < 0 ? '▼' : '▲'}${Math.abs(n).toFixed(2)}%`,
  clock: (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`,
  qty: (n: number) => String(Math.round(n * 1e5) / 1e5),
}

const base = (s: Snapshot) => s.base ?? s.symbol.replace('USDT', '')
const priceTag = (s: Snapshot) => `${base(s)} ${fmt.price(s.price)} ${fmt.pct(s.changePct)}`
const posLine = (s: Snapshot) => `pos ${fmt.qty(s.position.qty)} · P&L ${fmt.usd(s.pnl)}`

/** Greedy word wrap, approximating the firmware's proportional font. */
export function wrap(text: string, width = BODY_CHARS): string[] {
  const out: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(' ')) {
      if ((line + ' ' + word).trim().length > width) {
        if (line) out.push(line)
        line = word
      } else line = (line + ' ' + word).trim()
    }
    out.push(line)
  }
  return out
}

export function home(s: Snapshot | null, source: 'demo' | 'mic', connected: boolean): Frame {
  if (!s) {
    return {
      hdrL: 'BLYRK',
      hdrR: '',
      body: connected ? 'Loading market...' : 'Connecting to Blyrk server...',
      foot: '2x tap  exit',
    }
  }
  const src = source === 'demo' ? `${s.eventName} (replay)` : 'Microphone: what you hear'
  const armed = s.armed.length ? `${s.armed.length} word trigger${s.armed.length > 1 ? 's' : ''} armed` : 'No word triggers armed'
  return {
    hdrL: 'BLYRK',
    hdrR: priceTag(s),
    body: [
      `LONG ${fmt.qty(s.position.qty)} ${base(s)}   entry ${fmt.price(s.position.entry)}`,
      `P&L ${fmt.usd(s.pnl)}   ·   ${armed}`,
      '',
      'Live captions that can trade.',
      `> Listen: ${src}`,
    ].join('\n'),
    foot: 'tap  listen   ·   hold  arm by voice   ·   2x  exit',
  }
}

/** Hawk-Dove meter: H ───●──── D. tone -1 (hawkish) .. +1 (dovish). */
export function toneBar(tone: number) {
  const slots = 6
  const pos = Math.round(((tone + 1) / 2) * slots)
  return `H ${'─'.repeat(pos)}●${'─'.repeat(slots - pos)} D`
}

export function armedScreen(s: Snapshot, when: string, side: string, fraction: number): Frame {
  return {
    hdrL: '■ WORD TRIGGER ARMED',
    hdrR: priceTag(s),
    body: [...wrap(`IF "${when}"`).slice(0, 3), '', `THEN ${side} ${Math.round(fraction * 100)}% of position`, 'Fires the moment it is said.'].join('\n'),
    foot: `${s.armed.length} armed   ·   watching live audio`,
  }
}

export function live(s: Snapshot, connected: boolean, listening: string): Frame {
  // Newest captions at the bottom; fill the body from the end backwards.
  const lines: string[] = []
  for (let i = s.captions.length - 1; i >= 0 && lines.length < BODY_LINES; i--) {
    const c = s.captions[i]
    const who = c.who === 'LIVE' ? '' : `${c.who}  `
    const wrapped = wrap(`${who}${c.text}`)
    lines.unshift(...wrapped)
    if (i > 0 && lines.length < BODY_LINES) lines.unshift('')
  }
  const visible = lines.slice(-BODY_LINES)
  while (visible.length && !visible[0]) visible.shift()
  const body = visible.length ? visible.join('\n') : listening || 'Listening...'
  return {
    hdrL: `${connected ? '●' : '○'} ${s.replay ? 'REPLAY' : 'LIVE'} ${fmt.clock(s.clock)}  ${toneBar(s.tone)}`,
    hdrR: priceTag(s),
    body,
    foot: `${posLine(s)}   ·   ${s.armed.length} armed   ·   hold  speak`,
  }
}

const DIR_LABEL: Record<Signal['direction'], string> = {
  hawkish: '▼ HAWKISH',
  dovish: '▲ DOVISH',
  risk_off: '▼ RISK-OFF',
  risk_on: '▲ RISK-ON',
}

export function signal(s: Snapshot, sig: Signal, secondsLeft: number, autoLeft: number | null): Frame {
  const move = sig.priceAtSignal ? ((s.price - sig.priceAtSignal) / sig.priceAtSignal) * 100 : 0
  const impact = (s.price - sig.priceAtSignal) * s.position.qty
  const strength = '■'.repeat(sig.strength) + '□'.repeat(3 - sig.strength)
  const a = sig.action
  if (sig.trigger && a) {
    // A word trigger the wearer armed earlier just matched: auto-execute unless cancelled.
    return {
      hdrL: `■ TRIGGER FIRED  ${fmt.clock(sig.at)}`,
      hdrR: priceTag(s),
      body: [
        ...wrap(`IF ${sig.trigger.when}`).slice(0, 1),
        ...wrap(`HEARD "${sig.quote}"`).slice(0, 2),
        `${base(s)} ${fmt.pct(move)} since quote · your long ${fmt.usd(impact)}`,
        autoLeft !== null ? `> AUTO ${a.side} ${fmt.qty(a.qty)} ${base(s)} in ${autoLeft}s` : `> ${a.side} ${fmt.qty(a.qty)} ${base(s)}`,
      ].join('\n'),
      foot: autoLeft !== null ? 'swipe  cancel   ·   tap  now' : `tap  ${a.side.toLowerCase()}   ·   swipe  skip`,
    }
  }
  return {
    hdrL: `${DIR_LABEL[sig.direction]}  ${strength}  ${fmt.clock(sig.at)}`,
    hdrR: priceTag(s),
    body: [
      sig.headline.toUpperCase(),
      ...wrap(`"${sig.quote}"`).slice(0, 2),
      '',
      `${base(s)} ${fmt.pct(move)} since quote · your long ${fmt.usd(impact)}`,
      a ? `> ${a.label}: ${a.side} ${fmt.qty(a.qty)} ${base(s)}` : `  ${sig.why}`,
    ].join('\n'),
    foot: a ? `tap  ${a.label.toLowerCase()}   ·   swipe  skip   ·   ${secondsLeft}s` : `tap  dismiss   ·   ${secondsLeft}s`,
  }
}

export function sending(s: Snapshot, a: SuggestedAction): Frame {
  if (a.inst) return { hdrL: '... SENDING', hdrR: 'PAPER BROKER', body: `${a.label}\n\nOrder to the paper broker at a fresh price...`, foot: '' }
  return {
    hdrL: '... SENDING',
    hdrR: priceTag(s),
    body: `${a.side} ${fmt.qty(a.qty)} ${base(s)}\n\n${s.venue === 'paper' ? 'Market order to the paper broker...' : 'Market order to Binance testnet...'}`,
    foot: '',
  }
}

export function filled(s: Snapshot, t: Trade, telegram: boolean, undoLeft: number): Frame {
  return {
    hdrL: t.reason.startsWith('Undo') ? '■ UNDONE' : '■ FILLED',
    hdrR: t.inst ? 'PAPER BROKER' : priceTag(s),
    body: [
      t.inst
        ? `${t.reason.includes('SHORT') ? 'SHORTED' : t.side === 'SELL' ? 'SOLD' : 'BOUGHT'} ${fmt.qty(t.qty)} ${t.inst} @ ${t.price.toFixed(2)}`
        : `${t.side === 'SELL' ? 'SOLD' : 'BOUGHT'} ${fmt.qty(t.qty)} ${base(s)} @ ${fmt.price(t.price)}`,
      t.venue === 'binance-testnet' ? `Binance testnet  #${t.orderId}` : `Paper broker  #${t.orderId ?? '-'}`,
      `Reflex Guard ${t.guard.map(g => `■ ${g}`).join(' ')}`,
      telegram ? 'Trade card posted to Telegram' : 'Telegram: not connected',
      t.inst ? 'Paper book · priced from live market data' : posLine(s),
    ].join('\n'),
    foot: undoLeft > 0 ? `tap  undo   ·   ${undoLeft}s` : t.inst ? 'hold  speak   ·   swipe  back' : 'back to live...',
  }
}

export function voice(s: Snapshot, phase: 'recording' | 'thinking', seconds: number): Frame {
  return {
    hdrL: phase === 'recording' ? '● VOICE' : '... VOICE',
    hdrR: priceTag(s),
    body:
      phase === 'recording'
        ? `Listening ${'●'.repeat(Math.min(8, Math.floor(seconds) + 1))}\n\n"if they mention recession, sell a quarter"\n"sell half"  ·  "flatten"\n"note: chair sounded unsure"`
        : 'Understanding...',
    foot: phase === 'recording' ? 'release  send' : '',
  }
}

export function command(s: Snapshot, transcript: string, a: SuggestedAction | null, message: string): Frame {
  return {
    hdrL: a?.inst ? 'VOICE ORDER' : 'VOICE',
    hdrR: a?.inst ? `${a.inst.symbol} ${a.inst.kind === 'option' ? 'OPTIONS' : a.inst.kind === 'future' ? 'FUTURES' : 'STOCK'}` : priceTag(s),
    body: a?.inst
      ? [...wrap(`"${transcript}"`).slice(0, 2), '', `> ${a.label}?`, message, a.inst.maxLossUsd === null ? 'Reflex Guard: size · pace · stop' : 'Reflex Guard: size · pace · defined risk'].join('\n')
      : [...wrap(`"${transcript}"`).slice(0, 3), '', a ? `> ${a.side} ${fmt.qty(a.qty)} ${base(s)}?` : message].join('\n'),
    foot: a ? 'tap  confirm   ·   swipe  cancel' : '',
  }
}

/** Ticker lens: live technicals for one symbol, read in a glance. */
export function analysis(a: Analysis): Frame {
  const p = (n: number) => n.toFixed(2)
  const when = new Date(a.asOf * 1000)
  const asOf = a.closed ? `close ${when.getUTCMonth() + 1}/${when.getUTCDate()}` : 'live'
  return {
    hdrL: `${a.symbol} · ANALYSIS`,
    hdrR: `${p(a.price)} ${fmt.pct(a.changePct)}`,
    // The intraday chart is an image above this body (layout 'chart').
    body: [
      `VWAP ${p(a.vwap)} (${a.vsVwapPct >= 0 ? '+' : ''}${a.vsVwapPct.toFixed(1)}%) · RSI ${Math.round(a.rsi)} · trend ${a.trend}`,
      `S ${p(a.support)} · R ${p(a.resistance)} · vol ${a.volRatio.toFixed(1)}x · IV ${Math.round(a.iv * 100)}% · ${asOf}`,
      ...wrap(`> ${a.read}`).slice(0, 2),
    ].join('\n'),
    foot: 'hold  speak an order   ·   swipe  back',
  }
}

export function ending(): Frame {
  return { hdrL: 'SAVING', hdrR: '', body: 'Writing recap...\n\nNotion  ·  Telegram', foot: '' }
}

export function recap(lines: string[], notion: boolean, telegram: boolean): Frame {
  const [stats1, stats2, stats3, ...bullets] = lines
  const body = [
    stats1 ?? '',
    stats2 ?? '',
    stats3 ?? '',
    ...wrap(`- ${bullets[0] ?? ''}`).slice(0, 2),
    `Notion ${notion ? '■ saved' : '□ off'}   Telegram ${telegram ? '■ sent' : '□ off'}`,
  ]
  return { hdrL: '■ SESSION SAVED', hdrR: '', body: body.join('\n'), foot: 'tap  new session   ·   2x  exit' }
}

export function toast(f: Frame, text: string): Frame {
  return { ...f, foot: text }
}

/** First-run intro: what Blyrk does, one capability per card. */
export const INTRO: { title: string; body: string }[] = [
  {
    title: 'WELCOME',
    body: 'BLYRK  ·  live captions that can trade\n\nMarkets move on words. Blyrk listens with you\nand acts the moment they are said.',
  },
  {
    title: '1  LISTEN',
    body: 'Any event becomes captions on your lens:\na central bank presser, a CPI print,\na protocol dev call, your desk on Telegram.',
  },
  {
    title: '2  SIGNAL',
    body: 'Claude flags the words that move YOUR position:\nthe exact quote, the move since, your P&L,\nand one action.  tap = act  ·  swipe = skip',
  },
  {
    title: '3  WORD TRIGGERS',
    body: 'Limit orders fire on price. Blyrk fires on words.\nHold and say: "if they mention a delay,\nsell half". It fires when it is said.\n3 seconds to cancel.',
  },
  {
    title: '4  GUARD + RECAP',
    body: 'Reflex Guard checks size, pace, drift, loss.\nTrade cards go to Telegram, the session\nto Notion. Testnet only, nothing without you.',
  },
]

export function intro(i: number): Frame {
  const c = INTRO[i]
  return {
    hdrL: `BLYRK  ·  ${c.title}`,
    hdrR: `${i + 1} / ${INTRO.length}`,
    body: c.body,
    foot: i < INTRO.length - 1 ? 'tap  next   ·   2x  skip' : 'tap  choose a scenario',
  }
}
