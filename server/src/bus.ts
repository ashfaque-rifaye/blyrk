import type { Response } from 'express'

// Events pushed to the glasses over Server-Sent Events.
export type Direction = 'hawkish' | 'dovish' | 'risk_off' | 'risk_on'

export interface Signal {
  id: string
  at: number // seconds into the event
  direction: Direction
  strength: 1 | 2 | 3
  headline: string // <= 28 chars, e.g. "No December cut"
  quote: string // exact words, <= 70 chars
  why: string
  priceAtSignal: number // the glasses show the live move since the quote
  latencyMs?: number // caption received -> verdict
  action: SuggestedAction | null
  trigger?: { id: string; when: string; source: Trigger['source'] } // set when a word trigger fired
}

/** "Say-if" order: fires when the condition is *said*, not when a price is hit. */
export interface Trigger {
  id: string
  when: string // natural-language condition, e.g. "they rule out a December cut"
  side: 'BUY' | 'SELL'
  fraction: number // of the open position (SELL) or of the starting size (BUY)
  source: 'voice' | 'notion' | 'playbook'
  armedAt: number
  firedAt?: number
}

export interface SuggestedAction {
  side: 'BUY' | 'SELL'
  qty: number
  label: string // "Hedge 50%" / "Add 0.01"
  inst?: Instrument // set for orders on another instrument (stock, short, option, future)
}

/** An order on something other than the session position: priced and filled by the paper broker. */
export interface Instrument {
  kind: 'stock' | 'option' | 'future'
  symbol: string // NVDA, MNQ
  label: string // "NVDA 145P 12/04", "MNQ Dec", "NVDA"
  short?: boolean // a short sale (stock) or a short future
  right?: 'call' | 'put'
  strike?: number
  expiry?: string // ISO date
  mult: number // 100 per option contract, 2 per MNQ point, 1 per share
  est: number // estimated price per unit (premium per share for options)
  iv?: number
  costUsd: number // premium paid, or notional for stock/futures
  maxLossUsd: number | null // null = unlimited (short stock)
}

export interface Trade {
  id: string
  side: 'BUY' | 'SELL'
  qty: number
  price: number
  venue: 'binance-testnet' | 'paper'
  orderId?: string
  reason: string
  at: number
  undone?: boolean
  signalId?: string
  guard: string[] // Reflex Guard checks that passed
  inst?: string // instrument label when the trade is not the session position
}

export interface Snapshot {
  status: 'idle' | 'live' | 'ended'
  source: 'demo' | 'mic'
  eventName: string
  clock: number
  replay: boolean
  symbol: string
  base: string
  venue: 'binance-testnet' | 'paper'
  ccy: string
  scenarioId: string
  scenarioTitle: string
  scenarios: { id: string; name: string; base: string }[]
  tour: boolean
  sessionId: string | null
  price: number
  changePct: number
  position: { qty: number; entry: number }
  pnl: number
  captions: { who: string; text: string; at: number }[]
  tone: number // -1 (hawkish) .. +1 (dovish), the Hawk-Dove meter
  armed: Trigger[]
  aiCostUsd: number // total tracked model spend
  integrations: Record<string, boolean>
}

export type BusEvent =
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'caption'; who: string; text: string; at: number; audio?: string }
  | { type: 'signal'; signal: Signal }
  | { type: 'trade'; trade: Trade; telegram: boolean }
  | { type: 'note'; text: string; at: number }
  | { type: 'command'; transcript: string; action: SuggestedAction | null; note: string | null; message: string }
  | { type: 'recap'; lines: string[]; notionUrl: string | null; telegram: boolean }
  | { type: 'toast'; text: string }
  | { type: 'armed'; trigger: Trigger }
  | { type: 'analysis'; analysis: import('./markets.js').Analysis }
  | { type: 'guard'; text: string }
  | { type: 'audit'; entry: import('./audit.js').AuditEntry }

const clients = new Set<Response>()

export function subscribe(res: Response) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  })
  res.write(': connected\n\n')
  clients.add(res)
  const ping = setInterval(() => res.write(': ping\n\n'), 15000)
  res.on('close', () => {
    clearInterval(ping)
    clients.delete(res)
  })
}

export function emit(ev: BusEvent) {
  const line = `data: ${JSON.stringify(ev)}\n\n`
  for (const c of clients) c.write(line)
}
