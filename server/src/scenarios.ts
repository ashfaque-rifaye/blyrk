// Real-time demo scenarios. Every line is written for Blyrk and quotes no real
// person. `pct` is the scripted move (vs. the live price when the scenario
// started), applied from that line on, so replays are repeatable. Timings come
// from the narrated audio when public/audio/<id>/manifest.json exists.
import { existsSync, readFileSync } from 'node:fs'

export interface ScriptLine {
  at: number // seconds from start
  who: string
  text: string
  pct?: number
  audio?: string // URL of the spoken line, if generated
}

export interface Scenario {
  id: string
  name: string // short, fits the lens header
  title: string // full title for menus / broadcast
  kind: string // what kind of event
  symbol: string // Binance symbol, or the stock ticker for paper venues
  base: string // asset, e.g. BTC
  /** 'binance' trades on Binance Spot Testnet; 'paper' is Blyrk's simulated broker (stocks). */
  venue?: 'binance' | 'paper'
  refPrice?: number // paper venues: reference price at the start of the replay
  ccy?: string // quote currency symbol, default '$'
  fx?: number // USD per 1 unit of quote currency (Reflex Guard limits are in USD)
  maxDriftPct?: number // Reflex Guard stale-quote limit; single stocks gap harder than BTC
  startQty: number
  qtyDecimals: number
  playbook: string[] // word triggers armed at start
  voices: Record<string, string> // speaker -> TTS voice
  lines: Omit<ScriptLine, 'at'>[]
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'fomc',
    name: 'FOMC presser',
    title: 'Central bank press conference',
    kind: 'Policy decision, live Q&A',
    symbol: 'BTCUSDT',
    base: 'BTC',
    startQty: 0.05,
    qtyDecimals: 5,
    playbook: ['If the chair rules out a December rate cut, sell 50%'],
    voices: { CHAIR: 'Charon', REPORTER: 'Aoede' },
    lines: [
      { who: 'CHAIR', text: 'Good afternoon. My colleagues and I remain squarely focused on our dual mandate.' },
      { who: 'CHAIR', text: 'Today the Committee decided to hold the target range steady.', pct: 0.1 },
      { who: 'CHAIR', text: 'Inflation has eased over the past year but remains somewhat elevated.' },
      { who: 'REPORTER', text: 'Is a cut in December still on the table?' },
      { who: 'CHAIR', text: 'A further reduction in December is not a foregone conclusion. Far from it.', pct: -0.6 },
      { who: 'CHAIR', text: 'Several participants felt it would not be appropriate to cut again this year.', pct: -1.1 },
      { who: 'CHAIR', text: 'We will be guided by the data, meeting by meeting.', pct: -1.4 },
      { who: 'REPORTER', text: 'What about the balance sheet?' },
      { who: 'CHAIR', text: 'We have decided to conclude balance sheet runoff on December first.', pct: -1.2 },
      { who: 'CHAIR', text: 'Reserves are approaching levels we judge to be ample.', pct: -0.6 },
      { who: 'CHAIR', text: 'Liquidity conditions should remain supportive into the new year.', pct: -0.2 },
      { who: 'REPORTER', text: 'Are you worried about the labor market?' },
      { who: 'CHAIR', text: 'Hiring has slowed and downside risks to employment have risen.', pct: -0.5 },
      { who: 'CHAIR', text: 'But we do not see a recession in our baseline.', pct: -0.3 },
      { who: 'CHAIR', text: 'Thank you. That concludes today’s press conference.', pct: -0.2 },
    ],
  },
  {
    id: 'cpi',
    name: 'CPI print',
    title: 'Inflation release, live desk',
    kind: 'Data release, 08:30 print',
    symbol: 'BTCUSDT',
    base: 'BTC',
    startQty: 0.04,
    qtyDecimals: 5,
    playbook: ['If core inflation comes in hotter than expected, sell 50%'],
    voices: { ANCHOR: 'Kore', ECONOMIST: 'Orus' },
    lines: [
      { who: 'ANCHOR', text: 'Thirty seconds to the inflation print. Consensus is three tenths on core.' },
      { who: 'ANCHOR', text: 'And here it is.' },
      { who: 'ECONOMIST', text: 'Headline is in line at two point six. Core is four tenths, hotter than expected.', pct: -0.8 },
      { who: 'ECONOMIST', text: 'Services ex housing jumped again, that is the part the market fears.', pct: -1.3 },
      { who: 'ANCHOR', text: 'Is there anything softer under the hood?' },
      { who: 'ECONOMIST', text: 'Shelter finally rolled over. Rents fell for a second month.', pct: -0.7 },
      { who: 'ECONOMIST', text: 'Strip out airfares and it is closer to three tenths.', pct: -0.3 },
      { who: 'ANCHOR', text: 'So, a hot headline with a cooler core trend?' },
      { who: 'ECONOMIST', text: 'Exactly. The trend is still lower. I would not overreact.', pct: 0.1 },
    ],
  },
  {
    id: 'devcall',
    name: 'Core devs call',
    title: 'Ethereum core developers call',
    kind: 'Protocol upgrade update',
    symbol: 'ETHUSDT',
    base: 'ETH',
    startQty: 1.5,
    qtyDecimals: 4,
    playbook: ['If the upgrade is delayed, sell 50%'],
    voices: { HOST: 'Puck', 'CLIENT TEAM': 'Fenrir' },
    lines: [
      { who: 'HOST', text: 'Welcome everyone. First item, the status of the upgrade on the last testnet.' },
      { who: 'CLIENT TEAM', text: 'We found a consensus bug on the testnet over the weekend.', pct: -0.4 },
      { who: 'CLIENT TEAM', text: 'Realistically the mainnet date has to slip to the second quarter.', pct: -2.1 },
      { who: 'HOST', text: 'Understood. Is the fix itself in?' },
      { who: 'CLIENT TEAM', text: 'The fix is merged and every client has shipped a release.', pct: -1.4 },
      { who: 'CLIENT TEAM', text: 'If the next testnet fork is clean, we could hold the original date after all.', pct: -0.5 },
      { who: 'HOST', text: 'Great. Let us target a decision on Thursday.' },
    ],
  },
  {
    id: 'desk',
    name: 'Desk voice notes',
    title: 'Trading desk, Telegram voice notes',
    kind: 'Your team, on Telegram',
    symbol: 'SOLUSDT',
    base: 'SOL',
    startQty: 20,
    qtyDecimals: 3,
    playbook: ['If someone mentions a token unlock, sell 25%'],
    voices: { 'TG @desk_lead': 'Fenrir', 'TG @analyst': 'Aoede' },
    lines: [
      { who: 'TG @desk_lead', text: 'Morning team. Flows look quiet, nothing on the calendar till noon.' },
      { who: 'TG @analyst', text: 'Heads up, a large token unlock hits the market at noon, about two percent of supply.', pct: -1.6 },
      { who: 'TG @desk_lead', text: 'Market makers are already leaning short into it.', pct: -2.2 },
      { who: 'TG @analyst', text: 'Update. A major exchange just confirmed perpetual futures listing for it.', pct: -0.9 },
      { who: 'TG @desk_lead', text: 'That should absorb the unlock. Funding is flipping positive.', pct: 0.4 },
    ],
  },
  {
    id: 'earnings',
    name: 'Q4 earnings call',
    title: 'Northwind Semiconductor Q4 earnings call',
    kind: 'Earnings call, guidance and Q&A',
    symbol: 'NWSC',
    base: 'NWSC',
    venue: 'paper',
    refPrice: 142.8,
    maxDriftPct: 3,
    startQty: 60,
    qtyDecimals: 0,
    playbook: ['If they cut guidance, sell 50%'],
    voices: { CEO: 'Charon', CFO: 'Kore' },
    lines: [
      { who: 'CEO', text: 'Thanks everyone for joining the Northwind Semiconductor fourth quarter call.' },
      { who: 'CEO', text: 'Fourth quarter revenue was a record four point two billion dollars, up eighteen percent.', pct: 0.7 },
      { who: 'CEO', text: 'Earnings per share came in at one forty one, ahead of the street.', pct: 1.2 },
      { who: 'CFO', text: 'Turning to the outlook. We are lowering first quarter revenue guidance to three point six billion.', pct: -2.6 },
      { who: 'CFO', text: 'Two large data center customers have pushed their orders into the second half.', pct: -3.8 },
      { who: 'CFO', text: 'Inventory is up forty percent, and free cash flow turned negative this quarter.', pct: -5.2 },
      { who: 'CEO', text: 'We drew on our credit line to fund the new fab, as planned.', pct: -5.9 },
      { who: 'CEO', text: 'Bookings for our next generation chip are the strongest in our history.', pct: -4.1 },
      { who: 'CFO', text: 'We expect margins to recover in the second half of the year.', pct: -3.6 },
    ],
  },
  {
    id: 'repo',
    name: 'Repo rate decision',
    title: 'Central bank repo rate decision',
    kind: 'Monetary policy statement',
    symbol: 'KSTRL',
    base: 'KSTRL',
    venue: 'paper',
    refPrice: 1284,
    ccy: '₹',
    fx: 0.0116,
    maxDriftPct: 2.5,
    startQty: 400,
    qtyDecimals: 0,
    playbook: ['If the governor signals more cuts ahead, buy 25%'],
    voices: { GOVERNOR: 'Iapetus', REPORTER: 'Aoede' },
    lines: [
      { who: 'GOVERNOR', text: 'Good morning. The Monetary Policy Committee met over the last three days.' },
      { who: 'GOVERNOR', text: 'The committee voted five to one to reduce the policy repo rate by twenty five basis points, to five percent.', pct: 1.3 },
      { who: 'GOVERNOR', text: 'The stance changes from neutral to accommodative.', pct: 2.4 },
      { who: 'GOVERNOR', text: 'We are also cutting the cash reserve ratio by fifty basis points, to release liquidity to the banks.', pct: 3.5 },
      { who: 'REPORTER', text: 'Governor, is there room for further cuts?' },
      { who: 'GOVERNOR', text: 'Inflation is well below target. We have room, and we will use it if growth needs support.', pct: 4.2 },
      { who: 'GOVERNOR', text: 'Thank you.', pct: 3.9 },
    ],
  },
]

const GAP = 1.1 // seconds of air between lines when there is no narrated take

/**
 * Script with real timings. If the scenario has a narrated take
 * (public/audio/<id>/full.wav + manifest.json with aligned line starts), lines
 * fire in sync with the voices and the first line carries the take's URL so
 * listeners (broadcast page, phone) play the event audio. Else ~4.5 s per line.
 */
export function scriptOf(s: Scenario): ScriptLine[] {
  const manifest = new URL(`../public/audio/${s.id}/manifest.json`, import.meta.url)
  let starts: number[] | null = null
  if (existsSync(manifest)) {
    try {
      const m = JSON.parse(readFileSync(manifest, 'utf8'))
      if (Array.isArray(m.starts) && m.starts.length === s.lines.length) starts = m.starts
    } catch {
      starts = null
    }
  }
  const LEAD = 1 // seconds before the take starts
  let t = LEAD
  return s.lines.map((l, i) => {
    const at = starts ? LEAD + starts[i] : t
    t += 3.4 + GAP
    return { ...l, at: Math.round(at * 10) / 10, audio: starts && i === 0 ? `/audio/${s.id}/full.wav` : undefined }
  })
}

export function scenario(id?: string) {
  return SCENARIOS.find(s => s.id === id) ?? SCENARIOS[0]
}
