// `npm run usage`: print model usage, cost and endpoint health from usage.json.
import { report } from './usage.js'

const r = report()
const usd = (n: number) => `$${n.toFixed(6)}`
console.log(`AI usage since ${r.since}`)
console.log(`Total ${usd(r.totalCostUsd)} of ${usd(r.budgetUsd)} budget (remaining ${usd(r.remainingUsd)})\n`)
console.table(
  Object.entries(r.byModel).map(([model, m]) => ({
    model,
    calls: m.calls,
    errors: m.errors,
    inputTok: m.inputTokens,
    audioTok: m.audioTokens,
    outputTok: m.outputTokens,
    costUsd: usd(m.costUsd),
  })),
)
console.table(
  Object.entries(r.endpoints).map(([endpoint, h]) => ({
    endpoint,
    calls: h.calls,
    errors: h.errors,
    avgMs: h.avgLatencyMs,
    last: h.lastStatus,
    circuit: h.circuit,
    lastError: (h.lastError ?? '').slice(0, 60),
  })),
)
