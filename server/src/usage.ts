// Token + cost meter for every model call, a hard budget cap, and health
// monitoring (latency, errors, circuit breaker) for each AI endpoint.
// Totals persist to server/usage.json (git-ignored) so they survive restarts.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { config } from './config.js'

// USD per 1M tokens, paid tier, standard (non-batch). Sources:
// Anthropic model table (claude-api skill, cached 2026-11-03);
// Gemini: aistudio.google.com/docs/pricing, read 2026-11-28.
const PRICES: Record<string, { in: number; audioIn?: number; out: number; perCall?: number }> = {
  'claude-haiku-5-5': { in: 0.1, out: 0.5 },
  'claude-sonnet-5-5': { in: 2.0, out: 10.0 },
  'gemini-2.5-flash-lite': { in: 0.1, audioIn: 0.3, out: 0.4 },
  'gemini-3.1-flash-lite': { in: 0.25, audioIn: 0.5, out: 1.5 },
  'gemini-3.5-flash-lite': { in: 0.3, audioIn: 0.3, out: 2.5 },
  'gemini-2.5-flash': { in: 0.3, audioIn: 1.0, out: 2.5 },
  // Media for the demo video (output = audio / image tokens).
  'gemini-3.8-flash-tts': { in: 0.5, out: 9.0 },
  'gemini-2.5-flash-preview-tts': { in: 0.5, out: 10.0 },
  'gemini-2.5-flash-tts': { in: 0.5, out: 10.0 },
  'gemini-3.1-flash-tts-preview': { in: 1.0, out: 20.0 },
  'gemini-3.8-flash-lite-tts': { in: 0.5, out: 6.0 },
  'gemini-nano-banana-2.1': { in: 1.5, out: 30.0 },
  'gemini-2.5-flash-image': { in: 0.3, out: 30.0 },
  'lyria-002': { in: 0, out: 0, perCall: 0.06 }, // $0.06 per 30 s clip
}

export interface CallRecord {
  ts: string
  provider: 'anthropic' | 'gemini-studio' | 'gemini-vertex' | 'openai-compat'
  endpoint: string // host, e.g. generativelanguage.googleapis.com
  model: string
  task: string // signal | command | recap | stt | tts | image | eval
  inputTokens: number
  audioTokens: number
  outputTokens: number // includes thinking tokens (billed as output)
  costUsd: number
  latencyMs: number
  ok: boolean
  error?: string
}

interface ModelTotals {
  calls: number
  errors: number
  inputTokens: number
  audioTokens: number
  outputTokens: number
  costUsd: number
}

interface EndpointHealth {
  calls: number
  errors: number
  consecutiveErrors: number
  totalLatencyMs: number
  lastStatus: 'ok' | 'error' | 'never'
  lastError: string | null
  lastAt: string | null
  openUntil: number // circuit breaker: skip this endpoint until this time (ms)
}

const FILE = new URL('../usage.json', import.meta.url)
type Ledger = {
  since: string
  totalCostUsd: number
  byModel: Record<string, ModelTotals>
  endpoints: Record<string, EndpointHealth>
  recent: CallRecord[]
}
let state: Ledger = load()
// Records made by this process and not yet merged into usage.json. Several
// processes (the server, npm run eval/voices/...) share the ledger, so each
// save re-reads the file and adds only its own new records.
let pending: CallRecord[] = []

function load(): Ledger {
  try {
    if (existsSync(FILE)) return JSON.parse(readFileSync(FILE, 'utf8'))
  } catch {
    /* start fresh */
  }
  return { since: new Date().toISOString(), totalCostUsd: 0, byModel: {}, endpoints: {}, recent: [] }
}

let saveTimer: NodeJS.Timeout | null = null
function save() {
  if (saveTimer) return
  saveTimer = setTimeout(() => {
    saveTimer = null
    try {
      const disk = load()
      for (const rec of pending) apply(disk, rec)
      writeFileSync(FILE, JSON.stringify(disk, null, 2))
      state = disk
      pending = []
    } catch (err) {
      console.warn('[usage] could not save usage.json:', (err as Error).message)
    }
  }, 500)
}

export function priceOf(model: string, input: number, audio: number, output: number) {
  const p = PRICES[model]
  if (!p) return NaN // unknown price: reported, and blocked by assertModelAllowed
  return (p.perCall ?? 0) + ((input - audio) * p.in + audio * (p.audioIn ?? p.in) + output * p.out) / 1e6
}

export class BudgetExceeded extends Error {}

/** Throws before a call if the budget is spent or the endpoint's circuit is open. */
export function preflight(endpoint: string) {
  if (state.totalCostUsd >= config.usageBudgetUsd) {
    throw new BudgetExceeded(`AI budget $${config.usageBudgetUsd.toFixed(2)} reached ($${state.totalCostUsd.toFixed(4)} spent)`)
  }
  const h = state.endpoints[endpoint]
  if (h && h.openUntil > Date.now()) {
    throw new Error(`${endpoint} paused after ${h.consecutiveErrors} errors (circuit open ${Math.ceil((h.openUntil - Date.now()) / 1000)}s)`)
  }
}

export function record(r: Omit<CallRecord, 'ts' | 'costUsd'>) {
  const costUsd = r.ok ? priceOf(r.model, r.inputTokens, r.audioTokens, r.outputTokens) : 0
  const rec: CallRecord = { ts: new Date().toISOString(), ...r, costUsd: Number.isFinite(costUsd) ? costUsd : 0 }
  apply(state, rec)
  pending.push(rec)
  save()

  const tag = r.ok ? 'ok ' : 'ERR'
  console.log(
    `[usage] ${tag} ${r.task.padEnd(7)} ${r.model.padEnd(22)} in=${r.inputTokens}${r.audioTokens ? `(audio ${r.audioTokens})` : ''} out=${r.outputTokens} ` +
      `$${rec.costUsd.toFixed(6)} ${r.latencyMs}ms ${r.endpoint} · total $${state.totalCostUsd.toFixed(4)} / $${config.usageBudgetUsd.toFixed(2)}` +
      (r.ok ? '' : ` · ${r.error}`),
  )
  return rec
}

/** Fold one call record into a ledger (in memory, or the file being merged). */
function apply(state: Ledger, rec: CallRecord) {
  const r = rec
  const m = (state.byModel[r.model] ??= { calls: 0, errors: 0, inputTokens: 0, audioTokens: 0, outputTokens: 0, costUsd: 0 })
  m.calls++
  if (!r.ok) m.errors++
  m.inputTokens += r.inputTokens
  m.audioTokens += r.audioTokens
  m.outputTokens += r.outputTokens
  m.costUsd += rec.costUsd
  state.totalCostUsd += rec.costUsd

  const h = (state.endpoints[r.endpoint] ??= {
    calls: 0,
    errors: 0,
    consecutiveErrors: 0,
    totalLatencyMs: 0,
    lastStatus: 'never',
    lastError: null,
    lastAt: null,
    openUntil: 0,
  })
  h.calls++
  h.totalLatencyMs += r.latencyMs
  h.lastAt = rec.ts
  if (r.ok) {
    h.lastStatus = 'ok'
    h.consecutiveErrors = 0
  } else {
    h.errors++
    h.consecutiveErrors++
    h.lastStatus = 'error'
    h.lastError = (r.error ?? 'error').slice(0, 300)
    // Three failures in a row: stop calling this endpoint for 60 s.
    if (h.consecutiveErrors >= 3) h.openUntil = Date.now() + 60_000
  }

  state.recent.push(rec)
  if (state.recent.length > 200) state.recent.splice(0, state.recent.length - 200)
}

export function report() {
  const endpoints = Object.fromEntries(
    Object.entries(state.endpoints).map(([k, h]) => [
      k,
      {
        calls: h.calls,
        errors: h.errors,
        errorRate: h.calls ? +(h.errors / h.calls).toFixed(3) : 0,
        avgLatencyMs: h.calls ? Math.round(h.totalLatencyMs / h.calls) : 0,
        lastStatus: h.lastStatus,
        lastError: h.lastError,
        lastAt: h.lastAt,
        circuit: h.openUntil > Date.now() ? 'open' : 'closed',
      },
    ]),
  )
  return {
    since: state.since,
    budgetUsd: config.usageBudgetUsd,
    totalCostUsd: +state.totalCostUsd.toFixed(6),
    remainingUsd: +(config.usageBudgetUsd - state.totalCostUsd).toFixed(6),
    byModel: state.byModel,
    endpoints,
    recent: state.recent.slice(-15),
  }
}

/** Demo guardrail: only Claude Haiku / Sonnet (never Opus / Fable / Mythos) and priced Gemini models. */
export function assertModelAllowed(model: string) {
  if (/^claude-/.test(model) && !/^claude-(haiku|sonnet)-/.test(model)) {
    throw new Error(`Model ${model} is not allowed for this demo (Claude Haiku or Sonnet only)`)
  }
  if (!PRICES[model]) throw new Error(`Model ${model} has no price entry; add it to PRICES before use`)
}

/** Total tracked AI spend in USD (cheap; used in every snapshot). */
export function totalCost() {
  return state.totalCostUsd
}
