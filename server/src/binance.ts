import { createHmac } from 'node:crypto'
import { config, has } from './config.js'

const PUBLIC_FALLBACK = 'https://api.binance.com'

export interface Ticker {
  price: number
  changePct: number
}

async function getJson(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(5000) })
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`)
  return r.json()
}

/** Last price + 24h change. Testnet first (same venue as orders), mainnet public data as fallback. */
export async function ticker(symbol = config.symbol): Promise<Ticker> {
  for (const base of [config.binanceBaseUrl, PUBLIC_FALLBACK]) {
    try {
      const j = await getJson(`${base}/api/v3/ticker/24hr?symbol=${symbol}`)
      return { price: Number(j.lastPrice), changePct: Number(j.priceChangePercent) }
    } catch {
      /* try next */
    }
  }
  throw new Error('No Binance price source reachable')
}

function sign(query: string) {
  return createHmac('sha256', config.binanceSecret).update(query).digest('hex')
}

export interface Fill {
  orderId: string
  avgPrice: number
  executedQty: number
}

/** MARKET order on Binance Spot Testnet. Throws if keys are missing or the order is rejected. */
export async function marketOrder(symbol: string, side: 'BUY' | 'SELL', qty: number, decimals = 5): Promise<Fill> {
  if (!has.binance()) throw new Error('Binance testnet keys not configured')
  const params = new URLSearchParams({
    symbol,
    side,
    type: 'MARKET',
    quantity: qty.toFixed(decimals),
    newOrderRespType: 'FULL',
    recvWindow: '5000',
    timestamp: String(Date.now()),
  })
  const query = params.toString()
  const r = await fetch(`${config.binanceBaseUrl}/api/v3/order?${query}&signature=${sign(query)}`, {
    method: 'POST',
    headers: { 'X-MBX-APIKEY': config.binanceKey },
    signal: AbortSignal.timeout(8000),
  })
  const j: any = await r.json()
  if (!r.ok) throw new Error(`Binance ${r.status}: ${j.msg ?? JSON.stringify(j)}`)
  const fills: { price: string; qty: string }[] = j.fills ?? []
  const executedQty = Number(j.executedQty)
  const notional = fills.reduce((s, f) => s + Number(f.price) * Number(f.qty), 0)
  return {
    orderId: String(j.orderId),
    executedQty,
    avgPrice: executedQty > 0 ? notional / executedQty : Number(j.price) || 0,
  }
}
