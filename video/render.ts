// `npm run render [-- --preview 12,40,70] [--fps 30]`
// Renders the Blyrk demo film: stage/index.html is stepped frame by frame in
// headless Chrome (deterministic renderAt(t)), piped into ffmpeg, then mixed
// with the narration, the event's own voices, a synth bed and signal blips.
import puppeteer from 'puppeteer-core'
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import { BROWSER } from './snap.ts'

const args = process.argv.slice(2)
const FPS = Number(args[args.indexOf('--fps') + 1] || 0) || 30
const previewAt = args.includes('--preview') ? args[args.indexOf('--preview') + 1].split(',').map(Number) : null
const OUT = resolve('out')
mkdirSync(OUT, { recursive: true })

const SESSION = 'fomc'
const sessDir = resolve('assets/session', SESSION)
const events: { t: number; e: any }[] = JSON.parse(readFileSync(join(sessDir, 'events.json'), 'utf8'))
const frames = JSON.parse(readFileSync(join(sessDir, 'frames.json'), 'utf8'))
const narr = JSON.parse(readFileSync(resolve('assets/narration/durations.json'), 'utf8'))
const evalRes = JSON.parse(readFileSync(resolve('../server/eval-results.json'), 'utf8'))
const NARR_TEXT: Record<string, string> = Object.fromEntries(
  (await import('../server/src/narration-script.ts').catch(() => ({ NARRATION: [] as any[] }))).NARRATION?.map((n: any) => [n.id, n.text]) ?? [],
)

const caps = events.filter(x => x.e.type === 'caption')
const recap = events.find(x => x.e.type === 'recap')!
const firstCap = caps[0].t
const endTap = recap.t - 2.4

// ---- timeline ------------------------------------------------------------
type Scene = { id: string; start: number; end: number; narr?: { file: string; start: number; dur: number; text: string }; sess?: { a: number; b: number } }
const timeline: Scene[] = []
let t = 0
function add(id: string, dur: number, narrOffset: number, sess?: { a: number; b: number }) {
  const n = narr[id]
  const sc: Scene = { id, start: t, end: t + dur, sess }
  if (n) sc.narr = { file: resolve(`assets/narration/${id}.wav`), start: t + narrOffset, dur: n, text: NARR_TEXT[id] ?? '' }
  timeline.push(sc)
  t += dur
}
add('story', narr.story + 1.8, 0.8)
add('brand', Math.max(6, narr.brand + 1.6), 0.6)
add('setup', narr.setup + 1.4, 0.5, { a: 0.4, b: firstCap - 1.2 })
const liveSpan = endTap - (firstCap - 1.2)
add('live', Math.max(narr.live + 5, liveSpan / 1.35), 3.4, { a: firstCap - 1.2, b: endTap })
add('recap', narr.recap + 2.2, 0.7)
add('how', narr.how + 1.8, 0.6)
add('close', Math.max(5.5, (narr.close ?? 3) + 3), 0.5)
const TOTAL = t
console.log('timeline', timeline.map(s => `${s.id}:${s.start.toFixed(1)}-${s.end.toFixed(1)}`).join(' '), `total ${TOTAL.toFixed(1)}s`)
if (TOTAL > 180) console.warn('WARNING: longer than 3:00')

const DATA = {
  timeline,
  session: { frames, events, base: `../assets/session/${SESSION}/frames/` },
  eval: evalRes,
}

// ---- frames ----------------------------------------------------------------
const browser = await puppeteer.launch({ executablePath: BROWSER, headless: true, args: ['--hide-scrollbars', '--allow-file-access-from-files'] })
const page = await browser.newPage()
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 })
await page.goto(pathToFileURL(resolve('stage/index.html')).href, { waitUntil: 'networkidle0' })
await page.evaluate(d => ((window as any).DATA = d), DATA)
await page.evaluate(() => document.fonts.ready)

if (previewAt) {
  for (const p of previewAt) {
    await page.evaluate(x => (window as any).renderAt(x), p)
    await page.screenshot({ path: join(OUT, `preview-${String(p).padStart(5, '0')}.png`) as `${string}.png` })
    console.log('preview', p)
  }
  await browser.close()
  process.exit(0)
}

const silent = join(OUT, 'video-silent.mp4')
const mixOnly = args.includes('--mix-only')
if (!mixOnly) {
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', silent], { stdio: ['pipe', 'inherit', 'inherit'] })
const n = Math.ceil(TOTAL * FPS)
const t0 = Date.now()
for (let i = 0; i < n; i++) {
  await page.evaluate(x => (window as any).renderAt(x), i / FPS)
  const buf = await page.screenshot({ type: 'jpeg', quality: 92 })
  if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r))
  if (i % (FPS * 10) === 0) console.log(`frame ${i}/${n} (${((Date.now() - t0) / 1000).toFixed(0)}s)`)
}
ff.stdin.end()
await new Promise(r => ff.on('close', r))
}
await browser.close()

// ---- audio -----------------------------------------------------------------
const live = timeline.find(s => s.id === 'live')!
const rate = (live.sess!.b - live.sess!.a) / (live.end - live.start)
// The event take started 0.6 s before its first caption (manifest start of line 0).
const manifest = JSON.parse(readFileSync(resolve(`../server/public/audio/${SESSION}/manifest.json`), 'utf8'))
const takeStartSess = firstCap - (manifest.starts?.[0] ?? 0)
const takeDelay = live.start + (takeStartSess - live.sess!.a) / rate
const sessToVideo = (st: number) => live.start + (st - live.sess!.a) / rate

const inputs: string[] = []
const filters: string[] = []
const mix: string[] = []
let k = 1 // input 0 is the silent video
for (const sc of timeline) {
  if (!sc.narr || !existsSync(sc.narr.file)) continue
  inputs.push('-i', sc.narr.file)
  filters.push(`[${k}:a]aresample=48000,adelay=${Math.round(sc.narr.start * 1000)}:all=1,volume=1.0[n${k}]`)
  mix.push(`[n${k}]`)
  k++
}
// The press conference itself, under the narration.
inputs.push('-i', resolve(`../server/public/audio/${SESSION}/full.wav`))
filters.push(`[${k}:a]aresample=48000,atempo=${rate.toFixed(4)},adelay=${Math.round(Math.max(0, takeDelay) * 1000)}:all=1,volume=0.30[ev]`)
mix.push('[ev]')
k++
// Synth bed: two low sines, slow tremolo, low-passed, fading in/out.
filters.push(`aevalsrc='0.5*sin(2*PI*55*t)+0.35*sin(2*PI*82.4*t)+0.2*sin(2*PI*110*t)':s=48000:d=${TOTAL.toFixed(2)},tremolo=f=0.18:d=0.35,lowpass=f=420,volume=0.05,afade=t=in:d=3,afade=t=out:st=${(TOTAL - 4).toFixed(2)}:d=4[bed]`)
mix.push('[bed]')
// Blips: a bright one for each signal, a lower one for each fill.
let b = 0
for (const x of events) {
  if (x.e.type !== 'signal' && x.e.type !== 'trade') continue
  const at = sessToVideo(x.t)
  if (at < live.start || at > live.end) continue
  const f = x.e.type === 'signal' ? 1320 : 660
  filters.push(`sine=f=${f}:d=0.14:sample_rate=48000,afade=t=out:st=0.02:d=0.12,volume=0.18,adelay=${Math.round(at * 1000)}:all=1[b${b}]`)
  mix.push(`[b${b++}]`)
}
filters.push(`${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=longest,atrim=0:${TOTAL.toFixed(2)},loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[aout]`)
writeFileSync(join(OUT, 'mix.txt'), filters.join(';\n'))
const final = join(OUT, 'blyrk-demo.mp4')
const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, ...inputs, '-/filter_complex', join(OUT, 'mix.txt'),
  '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', final], { stdio: 'inherit' })
console.log(r.status === 0 ? `wrote ${final} (${TOTAL.toFixed(1)}s)` : 'audio mix failed')
