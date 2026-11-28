// `npm run narrate [segmentId]`: voice the demo video's narration (Gemini TTS,
// metered; free tier: 3 requests/min, 10/day per model) into
// ../video/assets/narration/<id>.wav, trimming dead air, plus durations.json.
import { mkdirSync, writeFileSync, existsSync, readFileSync, renameSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { tts } from './media.js'
import { NARRATION, NARRATION3 } from './narration-script.js'
import { transcribeAudio } from './llm.js'
import { config } from './config.js'
// Verify with Gemini 3.5 Flash-Lite (AI Studio): 2.5 Flash-Lite on Vertex can drop all but the last sentence of a long take.
config.sttOrder = ['gemini-studio', 'gemini-vertex']

const STYLE = process.env.TTS_STYLE ?? 'Read the following text aloud exactly as written, word for word, in a confident, warm, energetic voice at a brisk natural pace'

// NARR_SET=v3 voices the film v3 script into assets/narration3.
const V3 = process.env.NARR_SET === 'v3'
const SCRIPT: { id: string; text: string; voice?: string; style?: string }[] = V3 ? NARRATION3 : NARRATION
const out = fileURLToPath(new URL(V3 ? '../../video/assets/narration3' : '../../video/assets/narration', import.meta.url))
mkdirSync(out, { recursive: true })
const only = process.argv[2]
const durFile = `${out}/durations.json`
const durations: Record<string, number> = existsSync(durFile) ? JSON.parse(readFileSync(durFile, 'utf8')) : {}
const voice = process.env.NARRATOR_VOICE ?? 'Fenrir'
let first = true
for (const seg of SCRIPT.filter(s => !only || s.id === only)) {
  if (!first && process.env.TTS_BACKEND !== 'vertex') await new Promise(r => setTimeout(r, 21000)) // free tier: 3 requests per minute
  first = false
  const raw = `${out}/${seg.id}.raw.wav`
  await tts(seg.text, raw, seg.voice ?? voice, seg.style ?? STYLE)
  // Trim leading/trailing silence; cap internal pauses at 0.45 s.
  const wav = `${out}/${seg.id}.wav`
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-af',
    'silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.32:stop_threshold=-45dB', `${wav}.tmp.wav`])
  renameSync(`${wav}.tmp.wav`, wav)
  const d = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], { encoding: 'utf8' }).stdout)
  // Verify the take says exactly the script (TTS can improvise); fail loudly if not.
  const heard = (await transcribeAudio(readFileSync(wav), 'audio/wav', undefined, 600)).toLowerCase()
  const words = (x: string) => x.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2)
  // Transcripts write numbers as digits, so number words are not compared.
  const NUM = /^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|half|quarter|dollars?|percent|second|seconds)$/
  const want = words(seg.text).filter(w => !NUM.test(w)), got = new Set(words(heard))
  const match = want.filter(w => got.has(w)).length / want.length
  if (match < 0.85) throw new Error(`${seg.id}: take does not match the script (${Math.round(match * 100)}%): "${heard.slice(0, 120)}"`)
  console.log(`  verified ${Math.round(match * 100)}% match`)
  durations[seg.id] = Math.round(d * 100) / 100
  writeFileSync(durFile, JSON.stringify(durations, null, 2))
  console.log(`${seg.id.padEnd(6)} ${d.toFixed(1)}s  (${seg.text.split(' ').length} words)`)
}
