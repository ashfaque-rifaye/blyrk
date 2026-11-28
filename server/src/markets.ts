// Ticker lens: real US market data (Yahoo Finance public chart API, no key),
// on-glass technicals, a one-line read from the model, and paper pricing for
// shorts, options (Black-Scholes on live realized volatility) and futures.
import { z } from 'zod'
import { generateStructured } from './llm.js'

export interface Bars {
  symbol: string
  name: string
  price: number
  prevClose: number
  asOf: number // unix seconds of the last trade
  closes: number[]
  highs: number[]
  lows: number[]
  vols: number[]
}

const UA = { 'User-Agent': 'Mozilla/5.0 (Blyrk demo)' }
async function chart(symbol: string, range: string, interval: string): Promise<Bars> {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`, { headers: UA, signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Error(`market data ${r.status}`)
  const j: any = await r.json()
  const res = j.chart?.result?.[0]
  if (!res) throw new Error(`no data for ${symbol}`)
  const q = res.indicators.quote[0]
  const keep = (q.close as (number | null)[]).map((c, i) => (c && q.high[i] && q.low[i] ? i : -1)).filter(i => i >= 0)
  const m = res.meta
  return {
    symbol: m.symbol,
    name: m.shortName ?? m.longName ?? m.symbol,
    price: m.regularMarketPrice,
    prevClose: m.chartPreviousClose ?? m.previousClose,
    asOf: m.regularMarketTime,
    closes: keep.map(i => q.close[i]),
    highs: keep.map(i => q.high[i]),
    lows: keep.map(i => q.low[i]),
    vols: keep.map(i => q.volume[i] ?? 0),
  }
}

export async function lastPrice(symbol: string) {
  return (await chart(symbol, '1d', '5m')).price
}

const sma = (xs: number[], n: number) => (xs.length >= n ? xs.slice(-n).reduce((s, x) => s + x, 0) / n : NaN)
function rsi(xs: number[], n = 14) {
  if (xs.length <= n) return NaN
  let up = 0, dn = 0
  for (let i = xs.length - n; i < xs.length; i++) {
    const d = xs[i] - xs[i - 1]
    if (d > 0) up += d
    else dn -= d
  }
  return dn === 0 ? 100 : 100 - 100 / (1 + up / dn)
}
/** Annualized realized volatility from daily closes. */
function realizedVol(xs: number[]) {
  const r = xs.slice(1).map((x, i) => Math.log(x / xs[i]))
  const mean = r.reduce((s, x) => s + x, 0) / r.length
  const v = r.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, r.length - 1)
  return Math.sqrt(v * 252)
}
const SPARK = '▁▂▃▄▅▆▇█'
export function sparkline(xs: number[], width = 44) {
  if (!xs.length) return ''
  const step = xs.length / width
  const pts = Array.from({ length: Math.min(width, xs.length) }, (_, i) => xs[Math.floor(i * (xs.length >= width ? step : 1))])
  const lo = Math.min(...pts), hi = Math.max(...pts)
  return pts.map(p => SPARK[Math.round(((p - lo) / (hi - lo || 1)) * 7)]).join('')
}

export interface Analysis {
  symbol: string
  name: string
  price: number
  changePct: number
  asOf: number
  closed: boolean
  spark: string
  closes: number[] // today's closes, downsampled, for the lens chart
  vwap: number
  vsVwapPct: number
  rsi: number
  trend: 'up' | 'down' | 'flat'
  lo: number
  hi: number
  volRatio: number
  iv: number // realized vol used as the options volatility
  read: string
  bias: 'bullish' | 'bearish' | 'neutral'
  support: number
  resistance: number
}

const ReadSchema = z.object({
  read: z.string().describe('one plain-English line, <= 56 characters, describing what the numbers show (no advice, no "buy"/"sell")'),
  bias: z.enum(['bullish', 'bearish', 'neutral']).describe('technical bias implied by the numbers'),
  support: z.number().describe('nearest support level from the intraday data'),
  resistance: z.number().describe('nearest resistance level from the intraday data'),
})

/** Pull today's bars and five days of 15-minute bars, compute technicals, ask for a one-line read. */
export async function analyze(symbol: string): Promise<Analysis> {
  const [day, week, daily] = await Promise.all([chart(symbol, '1d', '5m'), chart(symbol, '5d', '15m'), chart(symbol, '3mo', '1d')])
  const tp = day.closes.map((c, i) => (c + day.highs[i] + day.lows[i]) / 3)
  const vsum = day.vols.reduce((s, v) => s + v, 0)
  const vwap = vsum > 0 ? tp.reduce((s, x, i) => s + x * day.vols[i], 0) / vsum : day.price
  const s20 = sma(week.closes, 20), s50 = sma(week.closes, 50)
  const trend = !isFinite(s20) || !isFinite(s50) ? 'flat' : s20 > s50 * 1.002 ? 'up' : s20 < s50 * 0.998 ? 'down' : 'flat'
  // Volume today vs. the average of the earlier sessions (per bar, so a short session compares fairly).
  const perBarToday = vsum / Math.max(1, day.vols.length)
  const perBarWeek = week.vols.reduce((s, v) => s + v, 0) / Math.max(1, week.vols.length) / 3
  const base = {
    symbol: day.symbol,
    name: day.name,
    price: day.price,
    changePct: ((day.price - day.prevClose) / day.prevClose) * 100,
    asOf: day.asOf,
    closed: Date.now() / 1000 - day.asOf > 20 * 60,
    spark: sparkline(day.closes),
    closes: day.closes.filter((_, i, a) => i % Math.max(1, Math.ceil(a.length / 90)) === 0 || i === a.length - 1).map(x => Math.round(x * 100) / 100),
    vwap,
    vsVwapPct: ((day.price - vwap) / vwap) * 100,
    rsi: rsi(week.closes),
    trend: trend as Analysis['trend'],
    lo: Math.min(...day.lows),
    hi: Math.max(...day.highs),
    volRatio: perBarWeek > 0 ? perBarToday / perBarWeek : 1,
    iv: Math.min(1.5, Math.max(0.2, realizedVol(daily.closes.slice(-30)))),
  }
  const out = await generateStructured({
    task: 'analysis',
    system:
      'You summarize intraday technicals for a trader reading them on a tiny smart-glasses display. Describe what the numbers show ' +
      'in one short line; never recommend a trade. Support and resistance must come from the given range, VWAP and moving averages.',
    user: JSON.stringify({ ...base, spark: undefined, sma20_15m: s20, sma50_15m: s50, prevClose: day.prevClose }),
    schema: ReadSchema,
    maxTokens: 600,
  })
  const fallback = {
    read: `${base.trend === 'down' ? 'Downtrend' : base.trend === 'up' ? 'Uptrend' : 'Range'}, ${base.vsVwapPct < 0 ? 'below' : 'above'} VWAP, RSI ${Math.round(base.rsi)}`,
    bias: (base.trend === 'down' ? 'bearish' : base.trend === 'up' ? 'bullish' : 'neutral') as Analysis['bias'],
    support: base.lo,
    resistance: base.hi,
  }
  return { ...base, ...(out ?? fallback) }
}

// ---------------------------------------------------------------------------
// Paper pricing
// ---------------------------------------------------------------------------

function ncdf(x: number) {
  // Abramowitz-Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(x * x) / 2)
  return 0.5 * (1 + Math.sign(x) * y)
}
/** Black-Scholes premium per share. */
export function bsPrice(right: 'call' | 'put', S: number, K: number, years: number, sigma: number, r = 0.04) {
  const T = Math.max(years, 1 / 365)
  const d1 = (Math.log(S / K) + (r + (sigma * sigma) / 2) * T) / (sigma * Math.sqrt(T))
  const d2 = d1 - sigma * Math.sqrt(T)
  return right === 'call' ? S * ncdf(d1) - K * Math.exp(-r * T) * ncdf(d2) : K * Math.exp(-r * T) * ncdf(-d2) - S * ncdf(-d1)
}

/** "next friday" / "friday" / ISO date -> expiry date (US options expire on Fridays). */
export function resolveExpiry(spoken: string, now = new Date()): Date {
  const s = spoken.toLowerCase()
  const iso = s.match(/\d{4}-\d{2}-\d{2}/)
  if (iso) return new Date(`${iso[0]}T21:00:00Z`)
  const d = new Date(now)
  const toFri = (5 - d.getUTCDay() + 7) % 7 || 7
  d.setUTCDate(d.getUTCDate() + toFri)
  if (/next week|two weeks|in 2 weeks/.test(s) && !/next friday/.test(s)) d.setUTCDate(d.getUTCDate() + 7)
  const m = s.match(/in (\d+) weeks?/)
  if (m) d.setUTCDate(d.getUTCDate() + 7 * (Number(m[1]) - 1))
  d.setUTCHours(21, 0, 0, 0)
  return d
}

// Futures: Yahoo symbols and contract multipliers.
export const FUTURES: Record<string, { yahoo: string; mult: number; name: string }> = {
  MNQ: { yahoo: 'MNQ=F', mult: 2, name: 'Micro Nasdaq-100' },
  NQ: { yahoo: 'NQ=F', mult: 20, name: 'Nasdaq-100' },
  MES: { yahoo: 'MES=F', mult: 5, name: 'Micro S&P 500' },
  ES: { yahoo: 'ES=F', mult: 50, name: 'S&P 500' },
}

const NAMES: Record<string, string> = {
  nvidia: 'NVDA', apple: 'AAPL', microsoft: 'MSFT', tesla: 'TSLA', amazon: 'AMZN', google: 'GOOGL', alphabet: 'GOOGL',
  meta: 'META', amd: 'AMD', netflix: 'NFLX', broadcom: 'AVGO', 'micro nasdaq': 'MNQ', nasdaq: 'MNQ', 's&p': 'MES', 'micro s&p': 'MES',
}
export function resolveSymbol(spoken: string) {
  const s = spoken.trim().toLowerCase()
  if (NAMES[s]) return NAMES[s]
  for (const [k, v] of Object.entries(NAMES)) if (s.includes(k)) return v
  return spoken.trim().toUpperCase().replace(/[^A-Z.]/g, '').slice(0, 6)
}

/** Front quarterly contract month (Mar/Jun/Sep/Dec) for equity index futures. */
export function frontMonth(now = new Date()) {
  const m = now.getUTCMonth()
  const q = [2, 5, 8, 11].find(x => x > m || (x === m && now.getUTCDate() < 15)) ?? 2
  return new Date(Date.UTC(2000, q, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })
}
