// `npm run narrate [segmentId]`: voice the demo video's narration (Gemini TTS,
// metered; free tier: 3 requests/min, 10/day per model) into
// ../video/assets/narration/<id>.wav, trimming dead air, plus durations.json.
import { mkdirSync, writeFileSync, existsSync, readFileSync, renameSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { tts } from './media.js'

export const NARRATION: { id: string; text: string }[] = [
  {
    id: 'story',
    text:
      'Two thirty-one in the afternoon. A central bank chair walks up to the podium. ' +
      'Seven words later, "not a foregone conclusion", Bitcoin starts to slide. ' +
      'You heard it too. But you had to find the headline, open the app, find the ticker, size the order. ' +
      'By then, the move was gone. Markets move on words. So we built something that listens with you.',
  },
  { id: 'brand', text: 'This is Blyrk. Live captions that can trade, on Even Realities G2.' },
  {
    id: 'setup',
    text:
      'Open it, and pick what you are listening to: a press conference, an inflation print, a protocol developer call, ' +
      'or your own desk on Telegram. Then arm a word trigger, out loud. If they say the labor market is weakening, sell a quarter. ' +
      'Limit orders fire on price. Blyrk fires on words.',
  },
  {
    id: 'live',
    text:
      'Now the event is captions on your lens, and the needle shows the tone of the room, hawk to dove. ' +
      'Here it comes. Not a foregone conclusion. Claude matches meaning, not keywords, so your playbook rule fires. ' +
      'Three seconds to cancel, then it sells on Binance testnet, after Reflex Guard checks size, pace, price drift and your loss limit. ' +
      'Then the balance sheet news. One tap to buy back, near the low. And when hiring slows, your spoken trigger fires on its own.',
  },
  {
    id: 'recap',
    text:
      'Double-tap to end. Blyrk Alpha scores you against simply holding: about seven dollars better on this one position. ' +
      'Every trade card, with the exact quote that caused it, lands in Telegram, and the whole session is written to Notion.',
  },
  {
    id: 'how',
    text:
      'Under the hood: the G2 microphone, Gemini on Vertex for speech, Claude Haiku for meaning, and a deterministic rules engine for every order. ' +
      'On our test set it caught twenty-two of twenty-four market-moving lines, and ten of ten trigger paraphrases, in about a second and a half. ' +
      'A full session costs a fifth of a cent in AI. Testnet only, and nothing executes without your tap, or a rule you set.',
  },
  { id: 'close', text: 'Limit orders fire on price. Blyrk fires on words.' },
]

const STYLE =
  'You are the narrator of a premium product film. Speak warmly and confidently, at a natural, slightly brisk pace, ' +
  'like a calm documentary narrator. No long pauses.'

const out = fileURLToPath(new URL('../../video/assets/narration', import.meta.url))
mkdirSync(out, { recursive: true })
const only = process.argv[2]
const durFile = `${out}/durations.json`
const durations: Record<string, number> = existsSync(durFile) ? JSON.parse(readFileSync(durFile, 'utf8')) : {}
const voice = process.env.NARRATOR_VOICE ?? 'Charon'
let first = true
for (const seg of NARRATION.filter(s => !only || s.id === only)) {
  if (!first) await new Promise(r => setTimeout(r, 21000)) // free tier: 3 requests per minute
  first = false
  const raw = `${out}/${seg.id}.raw.wav`
  await tts(seg.text, raw, voice, STYLE)
  // Trim leading/trailing silence; cap internal pauses at 0.45 s.
  const wav = `${out}/${seg.id}.wav`
  spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-af',
    'silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=-1:stop_duration=0.45:stop_threshold=-45dB', `${wav}.tmp.wav`])
  renameSync(`${wav}.tmp.wav`, wav)
  const d = Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], { encoding: 'utf8' }).stdout)
  durations[seg.id] = Math.round(d * 100) / 100
  writeFileSync(durFile, JSON.stringify(durations, null, 2))
  console.log(`${seg.id.padEnd(6)} ${d.toFixed(1)}s  (${seg.text.split(' ').length} words)`)
}
