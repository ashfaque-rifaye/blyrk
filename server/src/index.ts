import express from 'express'
import cors from 'cors'
import { config, has } from './config.js'
import { subscribe } from './bus.js'
import { session } from './session.js'
import { report } from './usage.js'

const app = express()
app.use(cors())
app.use(express.json({ limit: '100kb' }))

const wrap =
  (fn: (req: express.Request, res: express.Response) => Promise<unknown>) =>
  (req: express.Request, res: express.Response) =>
    fn(req, res)
      .then(out => res.json({ ok: true, ...(out && typeof out === 'object' ? out : {}) }))
      .catch(err => {
        console.warn(`[api] ${req.method} ${req.path}:`, err.message)
        res.status(400).json({ ok: false, error: err.message })
      })

app.get('/api/health', (_req, res) =>
  res.json({
    ok: true,
    integrations: {
      claude: has.claude(),
      geminiStudio: has.geminiStudio(),
      geminiVertex: has.geminiVertex(),
      stt: has.stt(),
      binance: has.binance(),
      telegram: has.telegram(),
      notion: has.notion(),
    },
  }),
)

// Token usage, cost vs. budget, and health of every AI endpoint (Anthropic, Google AI Studio, Vertex AI).
app.get('/api/usage', (_req, res) => res.json(report()))

app.get('/api/stream', (_req, res) => {
  subscribe(res)
  res.write(`data: ${JSON.stringify({ type: 'snapshot', snapshot: session.snapshot() })}\n\n`)
})

app.get('/api/state', (_req, res) => res.json(session.snapshot()))

// Warm the price so Home shows a real quote before a session starts.
app.post(
  '/api/warm',
  wrap(async () => {
    await session.refreshPrice()
    return { snapshot: session.snapshot() }
  }),
)

app.post(
  '/api/session/start',
  wrap(async req => {
    const source = req.body?.source === 'mic' ? 'mic' : 'demo'
    await session.start(source, req.body?.eventName)
    return { snapshot: session.snapshot() }
  }),
)

app.post('/api/session/end', wrap(async () => void (await session.end())))

app.post('/api/signal/:id/execute', wrap(async req => ({ trade: await session.executeSignal(String(req.params.id)) })))

app.post('/api/trade/:id/undo', wrap(async req => ({ trade: await session.undo(String(req.params.id)) })))

app.post(
  '/api/order',
  wrap(async req => {
    const side = req.body?.side === 'BUY' ? 'BUY' : 'SELL'
    const qty = Number(req.body?.qty)
    if (!(qty > 0)) throw new Error('qty must be > 0')
    return { trade: await session.execute(side, qty, String(req.body?.label ?? 'Voice order')) }
  }),
)

// Raw 16 kHz s16le mono PCM from the G2 microphone.
app.post(
  '/api/audio',
  express.raw({ type: '*/*', limit: '2mb' }),
  wrap(async req => {
    const mode = req.query.mode === 'command' ? 'command' : req.query.mode === 'note' ? 'note' : 'listen'
    return session.handleAudio(req.body as Buffer, mode)
  }),
)

// Typed equivalents of the voice paths (testing / automation).
app.post('/api/command/text', wrap(async req => void (await session.handleCommand(String(req.body?.text ?? '')))))
app.post('/api/caption/text', wrap(async req => void session.addCaption(String(req.body?.who ?? 'LIVE'), String(req.body?.text ?? ''))))

app.listen(config.port, () => {
  console.log(`Blyrk server on http://localhost:${config.port}`)
  console.log('Integrations:', JSON.stringify({ claude: has.claude(), stt: has.stt(), binance: has.binance(), telegram: has.telegram(), notion: has.notion() }))
})
