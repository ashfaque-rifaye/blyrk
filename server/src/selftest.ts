// `npm run selftest [wav]`: one tiny structured call per text provider and one
// transcription per Gemini backend, so every endpoint is verified and metered.
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { config } from './config.js'
import { generateStructured, transcribeAudio } from './llm.js'
import { report } from './usage.js'

const Schema = z.object({
  is_signal: z.boolean(),
  direction: z.enum(['hawkish', 'dovish', 'risk_off', 'risk_on']),
  headline: z.string(),
})

const line = 'CHAIR: Several participants felt it would not be appropriate to cut again this year.'

for (const p of ['claude', 'gemini-studio', 'gemini-vertex']) {
  config.llmOrder = [p]
  const out = await generateStructured({
    task: 'selftest',
    system: 'Classify whether this press-conference line moves risk assets. headline <= 26 chars.',
    user: line,
    schema: Schema,
    maxTokens: 300,
  })
  console.log(`${p.padEnd(14)} ->`, out ? JSON.stringify(out) : 'FAILED')
}

const wav = process.argv[2]
if (wav) {
  const audio = readFileSync(wav)
  for (const p of ['gemini-studio', 'gemini-vertex']) {
    config.sttOrder = [p]
    try {
      console.log(`stt ${p.padEnd(14)} ->`, JSON.stringify(await transcribeAudio(audio, 'audio/wav')))
    } catch (err) {
      console.log(`stt ${p.padEnd(14)} -> FAILED: ${(err as Error).message.slice(0, 160)}`)
    }
  }
}

const r = report()
console.log(`\nTotal tracked AI cost: $${r.totalCostUsd.toFixed(6)} of $${r.budgetUsd} budget`)
