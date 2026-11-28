// Pure functions from app state to the four text containers on the G2 canvas.
// The layout never changes, so every screen switch is a flicker-free
// textContainerUpgrade instead of a page rebuild.
import type { Signal, Snapshot, SuggestedAction, Trade } from './api'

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

export const fmt = {
  price: (n: number) => (n ? Math.round(n).toLocaleString('en-US') : '--'),
  usd: (n: number) => `${n < 0 ? '-' : '+'}$${Math.abs(n).toFixed(2)}`,
  pct: (n: number) => `${n < 0 ? '▼' : '▲'}${Math.abs(n).toFixed(2)}%`,
  clock: (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`,
  qty: (n: number) => String(Math.round(n * 1e5) / 1e5),
}

const base = (s: Snapshot) => s.symbol.replace('USDT', '')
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
  return {
    hdrL: 'BLYRK',
    hdrR: priceTag(s),
    body: [
      `LONG ${fmt.qty(s.position.qty)} ${base(s)}   entry ${fmt.price(s.position.entry)}`,
      `P&L ${fmt.usd(s.pnl)}`,
      '',
      'Live captions that can trade.',
      `> Listen: ${src}`,
    ].join('\n'),
    foot: 'tap  listen   ·   tap+hold  menu   ·   2x  exit',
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
    hdrL: `${connected ? '●' : '○'} ${s.replay ? 'REPLAY' : 'LIVE'}  ${s.eventName}  ${fmt.clock(s.clock)}`,
    hdrR: priceTag(s),
    body,
    foot: `${posLine(s)}   ·   hold  speak   ·   2x  end`,
  }
}

const DIR_LABEL: Record<Signal['direction'], string> = {
  hawkish: '▼ HAWKISH',
  dovish: '▲ DOVISH',
  risk_off: '▼ RISK-OFF',
  risk_on: '▲ RISK-ON',
}

export function signal(s: Snapshot, sig: Signal, secondsLeft: number): Frame {
  const move = sig.priceAtSignal ? ((s.price - sig.priceAtSignal) / sig.priceAtSignal) * 100 : 0
  const impact = (s.price - sig.priceAtSignal) * s.position.qty
  const strength = '■'.repeat(sig.strength) + '□'.repeat(3 - sig.strength)
  const a = sig.action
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
  return {
    hdrL: '... SENDING',
    hdrR: priceTag(s),
    body: `${a.side} ${fmt.qty(a.qty)} ${base(s)}\n\nMarket order to Binance testnet...`,
    foot: '',
  }
}

export function filled(s: Snapshot, t: Trade, telegram: boolean, undoLeft: number): Frame {
  return {
    hdrL: t.reason.startsWith('Undo') ? '■ UNDONE' : '■ FILLED',
    hdrR: priceTag(s),
    body: [
      `${t.side === 'SELL' ? 'SOLD' : 'BOUGHT'} ${fmt.qty(t.qty)} ${base(s)} @ ${fmt.price(t.price)}`,
      t.venue === 'binance-testnet' ? `Binance testnet  #${t.orderId}` : 'Paper fill (no testnet keys)',
      telegram ? 'Trade card posted to Telegram' : 'Telegram: not connected',
      '',
      posLine(s),
    ].join('\n'),
    foot: undoLeft > 0 ? `tap  undo   ·   ${undoLeft}s` : 'back to live...',
  }
}

export function voice(s: Snapshot, phase: 'recording' | 'thinking', seconds: number): Frame {
  return {
    hdrL: phase === 'recording' ? '● VOICE' : '... VOICE',
    hdrR: priceTag(s),
    body:
      phase === 'recording'
        ? `Listening ${'●'.repeat(Math.min(8, Math.floor(seconds) + 1))}\n\nSay an order or a note:\n"sell a quarter"  ·  "flatten"\n"note: chair sounded unsure"`
        : 'Understanding...',
    foot: phase === 'recording' ? 'release  send' : '',
  }
}

export function command(s: Snapshot, transcript: string, a: SuggestedAction | null, message: string): Frame {
  return {
    hdrL: 'VOICE',
    hdrR: priceTag(s),
    body: [...wrap(`"${transcript}"`).slice(0, 3), '', a ? `> ${a.side} ${fmt.qty(a.qty)} ${base(s)}?` : message].join('\n'),
    foot: a ? 'tap  confirm   ·   swipe  cancel' : '',
  }
}

export function ending(): Frame {
  return { hdrL: 'SAVING', hdrR: '', body: 'Writing recap...\n\nNotion  ·  Telegram', foot: '' }
}

export function recap(lines: string[], notion: boolean, telegram: boolean): Frame {
  const [stats1, stats2, ...bullets] = lines
  const body = [
    stats1 ?? '',
    stats2 ?? '',
    '',
    ...bullets.slice(0, 2).flatMap(b => wrap(`- ${b}`).slice(0, 1)),
    `Notion ${notion ? '■ saved' : '□ off'}   Telegram ${telegram ? '■ sent' : '□ off'}`,
  ]
  return { hdrL: '■ SESSION SAVED', hdrR: '', body: body.join('\n'), foot: 'tap  new session   ·   2x  exit' }
}

export function toast(f: Frame, text: string): Frame {
  return { ...f, foot: text }
}
