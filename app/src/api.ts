// Talks to the Blyrk server. In dev, Vite proxies /api to it; on a device, set
// VITE_API_BASE to the server's HTTPS origin (and whitelist it in app.json).
const BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

export type Direction = 'hawkish' | 'dovish' | 'risk_off' | 'risk_on'

export interface SuggestedAction {
  side: 'BUY' | 'SELL'
  qty: number
  label: string
  inst?: { kind: 'stock' | 'option' | 'future'; symbol: string; label: string; short?: boolean; mult: number; est: number; costUsd: number; maxLossUsd: number | null }
}
export interface Analysis {
  symbol: string
  name: string
  price: number
  changePct: number
  asOf: number
  closed: boolean
  spark: string
  closes?: number[]
  vwap: number
  vsVwapPct: number
  rsi: number
  trend: 'up' | 'down' | 'flat'
  lo: number
  hi: number
  volRatio: number
  iv: number
  read: string
  bias: 'bullish' | 'bearish' | 'neutral'
  support: number
  resistance: number
}
export interface Signal {
  id: string
  at: number
  direction: Direction
  strength: 1 | 2 | 3
  headline: string
  quote: string
  why: string
  priceAtSignal: number
  action: SuggestedAction | null
  trigger?: { id: string; when: string; source: 'voice' | 'notion' | 'playbook' }
}
export interface Trigger {
  id: string
  when: string
  side: 'BUY' | 'SELL'
  fraction: number
  source: 'voice' | 'notion' | 'playbook'
  armedAt: number
  firedAt?: number
}
export interface Trade {
  id: string
  side: 'BUY' | 'SELL'
  qty: number
  price: number
  venue: 'binance-testnet' | 'paper'
  orderId?: string
  inst?: string // instrument label when not the session position
  reason: string
  at: number
  signalId?: string
  guard: string[]
}
export interface Snapshot {
  status: 'idle' | 'live' | 'ended'
  source: 'demo' | 'mic'
  eventName: string
  clock: number
  replay: boolean
  symbol: string
  base: string
  venue?: 'binance-testnet' | 'paper'
  ccy?: string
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
  tone: number
  armed: Trigger[]
  aiCostUsd: number
  integrations: Record<string, boolean>
}

export type ServerEvent =
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'caption'; who: string; text: string; at: number; audio?: string }
  | { type: 'signal'; signal: Signal }
  | { type: 'trade'; trade: Trade; telegram: boolean }
  | { type: 'note'; text: string; at: number }
  | { type: 'command'; transcript: string; action: SuggestedAction | null; note: string | null; message: string }
  | { type: 'recap'; lines: string[]; notionUrl: string | null; telegram: boolean }
  | { type: 'toast'; text: string }
  | { type: 'armed'; trigger: Trigger }
  | { type: 'guard'; text: string }
  | { type: 'analysis'; analysis: Analysis }
  | { type: 'audit'; entry: { seq: number; ts: string; actor: string; type: string; summary: string; hash: string } }

export function connect(onEvent: (e: ServerEvent) => void, onStatus: (up: boolean) => void) {
  let es: EventSource | null = null
  const open = () => {
    es = new EventSource(`${BASE}/api/stream`)
    es.onopen = () => onStatus(true)
    es.onmessage = m => {
      try {
        onEvent(JSON.parse(m.data))
      } catch {
        /* ignore malformed */
      }
    }
    es.onerror = () => {
      onStatus(false)
      es?.close()
      setTimeout(open, 2000) // reconnect (e.g. after Android suspends the WebView)
    }
  }
  open()
}

async function post<T = any>(path: string, body?: unknown, raw?: Uint8Array): Promise<T> {
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' },
    body: raw ? new Blob([raw as BlobPart]) : JSON.stringify(body ?? {}),
  })
  const j = await r.json().catch(() => ({ ok: false, error: `HTTP ${r.status}` }))
  if (!j.ok) throw new Error(j.error ?? 'Request failed')
  return j
}

export const api = {
  warm: () => post<{ snapshot: Snapshot }>('/api/warm'),
  // Tells the Connect page the plugin is running on the glasses.
  hello: () => post('/api/connect/hello', { device: 'G2 · Even Hub' }),
  start: (source: 'demo' | 'mic', scenario?: string, tour = false) =>
    post<{ snapshot: Snapshot }>('/api/session/start', { source, scenario, tour }),
  select: (id: string) => post('/api/scenario', { id }),
  end: () => post('/api/session/end'),
  executeSignal: (id: string, auto = false) => post<{ trade: Trade }>(`/api/signal/${id}/execute${auto ? '?auto=1' : ''}`),
  skip: (id: string, cancel: boolean) => post(`/api/signal/${id}/skip`, { cancel }),
  order: (a: SuggestedAction) => post<{ trade: Trade }>('/api/order', a),
  undo: (id: string) => post<{ trade: Trade }>(`/api/trade/${id}/undo`),
  audio: (pcm: Uint8Array, mode: 'listen' | 'command' | 'note') =>
    post<{ text: string; skipped?: string }>(`/api/audio?mode=${mode}`, undefined, pcm),
}
