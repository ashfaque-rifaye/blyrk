// `npm run usage:google [hours]`: Google's own view of Vertex AI usage in the
// project (Cloud Monitoring, read-only), to cross-check the local usage meter.
import { GoogleAuth } from 'google-auth-library'
import { config } from './config.js'
import { report } from './usage.js'

const project = config.vertexProject
if (!project) {
  console.log('VERTEX_PROJECT not set')
  process.exit(0)
}
const hours = Number(process.argv[2] ?? 24)
const end = new Date()
const start = new Date(end.getTime() - hours * 3600_000)

const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/monitoring.read'] })
const client = await auth.getClient()

async function series(metric: string) {
  const params = new URLSearchParams({
    filter: `metric.type="aiplatform.googleapis.com/${metric}"`,
    'interval.startTime': start.toISOString(),
    'interval.endTime': end.toISOString(),
    'aggregation.alignmentPeriod': `${hours * 3600}s`,
    'aggregation.perSeriesAligner': 'ALIGN_SUM',
  })
  const res = await client.request<{ timeSeries?: any[] }>({
    url: `https://monitoring.googleapis.com/v3/projects/${project}/timeSeries?${params}`,
  })
  return res.data.timeSeries ?? []
}

const sum = (ts: any) => ts.points.reduce((s: number, p: any) => s + Number(p.value.int64Value ?? 0), 0)

const tokens: Record<string, { input: number; output: number }> = {}
for (const ts of await series('publisher/online_serving/token_count')) {
  const model = ts.resource.labels?.model_user_id ?? '?'
  const t = (tokens[model] ??= { input: 0, output: 0 })
  if (ts.metric.labels?.type === 'output') t.output += sum(ts)
  else t.input += sum(ts)
}
const calls: Record<string, Record<string, number>> = {}
for (const ts of await series('publisher/online_serving/model_invocation_count')) {
  const model = ts.resource.labels?.model_user_id ?? '?'
  const code = ts.metric.labels?.response_code ?? '?'
  ;(calls[model] ??= {})[code] = (calls[model][code] ?? 0) + sum(ts)
}

const local = report().byModel
console.log(`Vertex AI usage in ${project}, last ${hours}h (Cloud Monitoring; can lag a few minutes)\n`)
console.table(
  Object.entries(tokens).map(([model, t]) => ({
    model,
    googleIn: t.input,
    googleOut: t.output,
    blyrkMeterIn: local[model]?.inputTokens ?? '-',
    blyrkMeterOut: local[model]?.outputTokens ?? '-',
    responses: Object.entries(calls[model] ?? {})
      .map(([c, n]) => `${c}x${n}`)
      .join(' '),
  })),
)
console.log('Models without a Blyrk meter value are used by something else in this project.')
console.log('Note: the Blyrk meter also counts AI Studio calls for the same model name.')
