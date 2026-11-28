// `npm run voices [scenarioId]`: voice each scenario as ONE two-speaker take
// (Gemini TTS, metered; free tier allows 3 requests/min), then split it into
// per-line WAVs at the silences with ffmpeg and trim dead air. Writes
// public/audio/<id>/<n>.wav + manifest.json so replays run at the spoken pace.
import { mkdirSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { SCENARIOS } from './scenarios.js'
import { ttsDialogue } from './media.js'

const only = process.argv[2]
const root = fileURLToPath(new URL('../public/audio', import.meta.url))
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

const ff = (args: string[]) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', ...args], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(r.stderr.slice(-400))
  return r.stderr
}

function silences(wav: string) {
  const log = ff(['-i', wav, '-af', 'silencedetect=noise=-38dB:d=0.28', '-f', 'null', '-'])
  const out: { start: number; end: number }[] = []
  let start = 0
  for (const line of log.split('\n')) {
    const s = /silence_start: ([\d.]+)/.exec(line)
    const e = /silence_end: ([\d.]+)/.exec(line)
    if (s) start = Number(s[1])
    if (e) out.push({ start, end: Number(e[1]) })
  }
  return out
}

function duration(wav: string) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], { encoding: 'utf8' })
  return Number(r.stdout.trim())
}

const STYLE =
  'Read this as a natural, real-time conversation at a brisk, realistic pace. ' +
  'Leave a clear half-second pause between speakers, and no long pauses inside a line.'

// Per-event direction so speakers sound like real people in the room, not announcers.
const FLAVOR: Record<string, string> = {
  earnings: 'This is a live quarterly earnings conference call. Alex is the chief executive, confident and polished; Sam is the chief financial officer, careful and precise. They sound like real executives on a call, not radio voices.',
  repo: 'This is a live central bank policy announcement in India. Alex is the governor, measured and formal, with a natural Indian English accent. Sam is a journalist asking a short question from the floor.',
}

let first = true
for (const sc of SCENARIOS.filter(s => !only || s.id === only)) {
  const dir = `${root}/${sc.id}`
  mkdirSync(dir, { recursive: true })
  // Simple speaker aliases keep the TTS prompt clean ("Alex: ...").
  const names = Object.keys(sc.voices)
  const alias = Object.fromEntries(names.map((n, i) => [n, ['Alex', 'Sam'][i]]))
  const script = sc.lines.map(l => `${alias[l.who]}: ${l.text}`).join('\n')
  if (!first) await sleep(21000) // free-tier pacing: 3 requests per minute
  first = false
  const full = `${dir}/full.wav`
  const total = await ttsDialogue(script, Object.fromEntries(names.map(n => [alias[n], sc.voices[n]])), full, `${STYLE} ${FLAVOR[sc.id] ?? ''}`)

  // Cut points: the N-1 longest pauses, in time order.
  const n = sc.lines.length
  const gaps = silences(full)
    .filter(g => g.start > 0.2 && g.end < total - 0.2)
    .sort((a, b) => b.end - b.start - (a.end - a.start))
    .slice(0, n - 1)
    .sort((a, b) => a.start - b.start)
  if (gaps.length !== n - 1) console.warn(`${sc.id}: found ${gaps.length} pauses for ${n} lines; splitting evenly where missing`)
  const bounds = [0, ...gaps.map(g => (g.start + g.end) / 2), total]
  const durations: number[] = []
  for (let i = 0; i < n; i++) {
    const out = `${dir}/${i}.wav`
    const a = bounds[i] ?? (total * i) / n
    const b = bounds[i + 1] ?? (total * (i + 1)) / n
    // Trim leading/trailing silence and shorten any internal pause over 0.6 s.
    ff(['-y', '-loglevel', 'error', '-i', full, '-ss', a.toFixed(3), '-to', b.toFixed(3),
      '-af', 'silenceremove=start_periods=1:start_threshold=-42dB:stop_periods=-1:stop_duration=0.6:stop_threshold=-42dB,apad=pad_dur=0.05', out])
    durations.push(Math.round(duration(out) * 100) / 100)
    console.log(`${sc.id} ${i} ${sc.lines[i].who.padEnd(14)} ${durations[i].toFixed(2)}s  ${sc.lines[i].text.slice(0, 50)}`)
  }
  writeFileSync(`${dir}/manifest.json`, JSON.stringify({ durations, total }, null, 2))
}
