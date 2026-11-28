// `npm run align [scenarioId]`: find when each scripted line starts in the
// scenario's narrated take (public/audio/<id>/full.wav) with Gemini on Vertex
// (metered), and write manifest.json { starts, total } for real-time replays.
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { GoogleGenAI } from '@google/genai'
import { z } from 'zod'
import { config } from './config.js'
import { SCENARIOS } from './scenarios.js'
import { preflight, record } from './usage.js'

const only = process.argv[2]
const root = fileURLToPath(new URL('../public/audio', import.meta.url))
const ai = new GoogleGenAI({ vertexai: true, project: config.vertexProject, location: config.vertexLocation, apiKey: undefined })
const model = config.geminiVertexModel
const endpoint = config.vertexLocation === 'global' ? 'aiplatform.googleapis.com' : `${config.vertexLocation}-aiplatform.googleapis.com`

const Out = z.object({ starts: z.array(z.number()).describe('start time in seconds of each numbered line, same order, same count') })

for (const sc of SCENARIOS.filter(s => !only || s.id === only)) {
  const wav = `${root}/${sc.id}/full.wav`
  if (!existsSync(wav)) continue
  // 16 kHz mono mp3 keeps the request small.
  const mp3 = `${root}/${sc.id}/full.mp3`
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wav, '-ac', '1', '-ar', '16000', '-b:a', '32k', mp3])
  const total = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], { encoding: 'utf8' }).stdout)
  const numbered = sc.lines.map((l, i) => `${i}. ${l.text}`).join('\n')
  preflight(endpoint)
  const t0 = Date.now()
  const res = await ai.models.generateContent({
    model,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'audio/mp3', data: readFileSync(mp3).toString('base64') } },
          { text: `This audio is a dialogue reading these lines in order:\n${numbered}\n\nReturn the start time in seconds (decimals) at which each line begins to be spoken. Total length ${total.toFixed(2)} s.` },
        ],
      },
    ],
    config: { responseMimeType: 'application/json', responseJsonSchema: z.toJSONSchema(Out), thinkingConfig: { thinkingBudget: 0 } },
  })
  const u = res.usageMetadata ?? {}
  const audio = (u.promptTokensDetails ?? []).filter(d => String(d.modality) === 'AUDIO').reduce((s, d) => s + (d.tokenCount ?? 0), 0)
  record({ provider: 'gemini-vertex', endpoint, model, task: 'align', inputTokens: u.promptTokenCount ?? 0, audioTokens: audio, outputTokens: u.candidatesTokenCount ?? 0, latencyMs: Date.now() - t0, ok: true })
  let starts = Out.parse(JSON.parse(res.text ?? '{}')).starts.slice(0, sc.lines.length)
  // Keep them monotonic and inside the take.
  starts = starts.map((s, i) => Math.min(total - 0.5, Math.max(i ? starts[i - 1] + 0.4 : 0, s)))
  writeFileSync(`${root}/${sc.id}/manifest.json`, JSON.stringify({ starts, total }, null, 2))
  console.log(sc.id, total.toFixed(1) + 's', starts.map(s => s.toFixed(1)).join(' '))
}
