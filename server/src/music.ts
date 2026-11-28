// `npx tsx src/music.ts <out.wav> "<prompt>"`: a 30 s instrumental from Lyria on Vertex AI (metered).
import { writeFileSync } from 'node:fs'
import { GoogleAuth } from 'google-auth-library'
import { config } from './config.js'
import { record } from './usage.js'
const [out, prompt] = process.argv.slice(2)
const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] })
const client = await auth.getClient()
const url = `https://us-central1-aiplatform.googleapis.com/v1/projects/${config.vertexProject}/locations/us-central1/publishers/google/models/lyria-002:predict`
const t0 = Date.now()
try {
  const r: any = await client.request({ url, method: 'POST', data: { instances: [{ prompt, negative_prompt: 'vocals, singing, lyrics, harsh noise' }], parameters: { sample_count: 1 } } })
  const b64 = r.data.predictions?.[0]?.bytesBase64Encoded ?? r.data.predictions?.[0]?.audioContent
  writeFileSync(out, Buffer.from(b64, 'base64'))
  // Lyria is priced per 30 s clip ($0.06); record it as one call at that cost.
  record({ provider: 'gemini-vertex', endpoint: 'us-central1-aiplatform.googleapis.com', model: 'lyria-002', task: 'music', inputTokens: 0, audioTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: true })
  console.log('wrote', out)
} catch (err: any) {
  record({ provider: 'gemini-vertex', endpoint: 'us-central1-aiplatform.googleapis.com', model: 'lyria-002', task: 'music', inputTokens: 0, audioTokens: 0, outputTokens: 0, latencyMs: Date.now() - t0, ok: false, error: String(err?.response?.data?.error?.message ?? err.message).slice(0, 300) })
  console.log('failed:', String(err?.response?.data?.error?.message ?? err.message).slice(0, 300))
}
