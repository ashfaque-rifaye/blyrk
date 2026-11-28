// `npm run eval`: a small labeled check of signal detection and word-trigger
// matching through the live model chain (metered). Lines are written for this
// eval and are not part of the demo scripts. Writes eval-results.json.
import { writeFileSync } from 'node:fs'
import { detectSignal } from './analyst.js'
import type { Direction, Trigger } from './bus.js'
import { report } from './usage.js'

type Label = Direction | 'none'
const LINES: [string, Label][] = [
  ['CHAIR: We are prepared to raise rates further if inflation proves persistent.', 'hawkish'],
  ['CHAIR: The Committee does not expect it will be appropriate to reduce rates in the near term.', 'hawkish'],
  ['CHAIR: Inflation risks remain tilted to the upside.', 'hawkish'],
  ['ECONOMIST: Wages came in at six tenths, well above every estimate.', 'hawkish'],
  ['CHAIR: Some participants saw a case for another increase.', 'hawkish'],
  ['ECONOMIST: Core prices rose faster than any forecast on the street.', 'hawkish'],
  ['CHAIR: We will begin reducing the pace of balance sheet runoff next month.', 'dovish'],
  ['CHAIR: A rate cut could be appropriate as soon as the next meeting.', 'dovish'],
  ['ECONOMIST: Inflation fell to its lowest level in four years.', 'dovish'],
  ['CHAIR: We stand ready to provide liquidity as needed.', 'dovish'],
  ['ECONOMIST: Services inflation finally cracked, rents are falling fast.', 'dovish'],
  ['CEO: We are cutting full-year guidance and pausing buybacks.', 'risk_off'],
  ['ANALYST: The exchange has halted withdrawals pending an investigation.', 'risk_off'],
  ['CHAIR: Credit conditions have tightened sharply in recent weeks.', 'risk_off'],
  ['CEO: Revenue beat expectations and we are raising guidance for the year.', 'risk_on'],
  ['ANALYST: A major exchange just approved the asset for spot trading.', 'risk_on'],
  ['DEV: The upgrade shipped on mainnet without a single issue.', 'risk_on'],
  ['CHAIR: Good afternoon, and thank you for joining us.', 'none'],
  ['CHAIR: I will take your questions now.', 'none'],
  ['ECONOMIST: Let me pull up the table so we can look at it together.', 'none'],
  ['CHAIR: As I said earlier, we remain data dependent.', 'none'],
  ['HOST: Next item on the agenda is documentation.', 'none'],
  ['CEO: I want to thank our employees for a great quarter of work.', 'none'],
  ['ANALYST: Coffee is on me today, team.', 'none'],
]

const T = (id: string, when: string): Trigger => ({ id, when, side: 'SELL', fraction: 0.5, source: 'playbook', armedAt: 0 })
const TRIGGERS = [T('t1', 'the chair rules out a December rate cut'), T('t2', 'the upgrade is delayed'), T('t3', 'someone mentions a token unlock')]
const TRIGGER_CASES: [string, string | null][] = [
  ['CHAIR: Another reduction in December is far from assured.', 't1'],
  ['CHAIR: I would not count on a cut at our final meeting of the year.', 't1'],
  ['DEV: Mainnet will have to wait until next quarter.', 't2'],
  ['DEV: We are pushing the fork date back by several weeks.', 't2'],
  ['ANALYST: Two percent of supply gets released from vesting at noon.', 't3'],
  ['ANALYST: Team tokens start vesting tomorrow, a big chunk of supply.', 't3'],
  ['CHAIR: A December cut remains very much on the table.', null],
  ['DEV: The upgrade date is confirmed and nothing has changed.', null],
  ['ANALYST: No unlocks on the calendar for the next three months.', null],
  ['CHAIR: Inflation has come down meaningfully.', null],
]

const t0 = report().totalCostUsd
const lat: number[] = []
let correct = 0
const rows: unknown[] = []
for (const [line, want] of LINES) {
  const s = Date.now()
  const d = await detectSignal([], line, [])
  lat.push(Date.now() - s)
  const got: Label = d ? d.direction : 'none'
  if (got === want) correct++
  rows.push({ line, want, got })
  console.log(`${got === want ? 'ok ' : 'XX '} ${want.padEnd(8)} -> ${got.padEnd(8)} ${line.slice(0, 70)}`)
}
let tCorrect = 0
for (const [line, want] of TRIGGER_CASES) {
  const s = Date.now()
  const d = await detectSignal([], line, [], TRIGGERS)
  lat.push(Date.now() - s)
  const got = d?.triggerId ?? null
  if (got === want) tCorrect++
  rows.push({ line, wantTrigger: want, gotTrigger: got })
  console.log(`${got === want ? 'ok ' : 'XX '} trigger ${String(want).padEnd(4)} -> ${String(got).padEnd(4)} ${line.slice(0, 70)}`)
}
lat.sort((a, b) => a - b)
const out = {
  model: process.env.CLAUDE_MODEL ?? 'claude-haiku-5-5',
  signalAccuracy: `${correct}/${LINES.length}`,
  triggerAccuracy: `${tCorrect}/${TRIGGER_CASES.length}`,
  medianLatencyMs: lat[Math.floor(lat.length / 2)],
  p90LatencyMs: lat[Math.floor(lat.length * 0.9)],
  costUsd: +(report().totalCostUsd - t0).toFixed(6),
  rows,
}
writeFileSync(new URL('../eval-results.json', import.meta.url), JSON.stringify(out, null, 2))
console.log(JSON.stringify({ ...out, rows: undefined }, null, 2))
