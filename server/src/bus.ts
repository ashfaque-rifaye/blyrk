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
  action: SuggestedAction | null
}

export interface SuggestedAction {
  side: 'BUY' | 'SELL'
  qty: number
  label: string // "Hedge 50%" / "Add 0.01"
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
}

export interface Snapshot {
  status: 'idle' | 'live' | 'ended'
  source: 'demo' | 'mic'
  eventName: string
  clock: number
  replay: boolean
  symbol: string
  price: number
  changePct: number
  position: { qty: number; entry: number }
  pnl: number
  captions: { who: string; text: string; at: number }[]
  integrations: Record<string, boolean>
}

export type BusEvent =
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'caption'; who: string; text: string; at: number }
  | { type: 'signal'; signal: Signal }
  | { type: 'trade'; trade: Trade; telegram: boolean }
  | { type: 'note'; text: string; at: number }
  | { type: 'command'; transcript: string; action: SuggestedAction | null; note: string | null; message: string }
  | { type: 'recap'; lines: string[]; notionUrl: string | null; telegram: boolean }
  | { type: 'toast'; text: string }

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
