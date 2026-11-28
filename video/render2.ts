// `npm run render2 [-- --preview 3,20,...] [--mix-only] [--fps 30]`
// The story-first film: narrator and live event audio never overlap. Scenes
// alternate NARRATOR and LIVE AUDIO; stage2 renders each frame (3D glasses with
// the real lens, real console captures), ffmpeg mixes narration, the event's
// own voice clips, Lyria music for the intro/outro, and soft fill blips.
import puppeteer from 'puppeteer-core'
import { spawn, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import { BROWSER } from './snap.ts'

const args = process.argv.slice(2)
const FPS = Number(args[args.indexOf('--fps') + 1] || 0) || 30
const previewAt = args.includes('--preview') ? args[args.indexOf('--preview') + 1].split(',').map(Number) : null
const mixOnly = args.includes('--mix-only')
const OUT = resolve('out')
mkdirSync(OUT, { recursive: true })

const SC = 'fomc'
const sess = resolve('assets/session', SC)
const events: { t: number; e: any }[] = JSON.parse(readFileSync(join(sess, 'events.json'), 'utf8'))
const frames = JSON.parse(readFileSync(join(sess, 'frames.json'), 'utf8'))
const surfaces = JSON.parse(readFileSync(join(sess, 'surfaces.json'), 'utf8'))
const narr = JSON.parse(readFileSync(resolve('assets/narration/durations.json'), 'utf8'))
const NARR_TEXT: Record<string, string> = Object.fromEntries((await import('../server/src/narration-script.ts')).NARRATION.map((n: any) => [n.id, n.text]))
const manifest = JSON.parse(readFileSync(resolve(`../server/public/audio/${SC}/manifest.json`), 'utf8'))
const starts: number[] = manifest.starts
const scenario = (await import('../server/src/scenarios.ts')).scenario(SC)
const evalRes = JSON.parse(readFileSync(resolve('../server/eval-results.json'), 'utf8'))

const caps = events.filter(x => x.e.type === 'caption')
const sigs = events.filter(x => x.e.type === 'signal').map(x => ({ t: x.t, s: x.e.signal }))
const trades = events.filter(x => x.e.type === 'trade').map(x => ({ t: x.t, tr: x.e.trade }))
const recap = events.find(x => x.e.type === 'recap')!.e
const vsHold = Number((recap.lines[1].match(/vs hold ([+-])\$([\d.]+)/) ?? []).slice(1).join('') || 0)
const auditEntries = events.filter(x => x.e.type === 'audit').length
const capT = (i: number) => caps[i]?.t ?? caps.at(-1)!.t
const tradeFor = (id: string) => trades.find(x => x.tr.signalId === id)!

// ---- timeline --------------------------------------------------------------
type Scene = {
  id: string; draw: string; kind: 'narr' | 'live'; start: number; end: number
  narr?: { file: string; start: number; dur: number; text: string }
  live?: { file: string; clipStart: number; clipEnd: number; lines: { who: string; text: string; at: number }[] }
  sess?: { a: number; b: number }; signalId?: string
}
const timeline: Scene[] = []
let t = 0
function narrScene(id: string, draw: string, minDur: number, extra: Partial<Scene> = {}, lead = 0.4) {
  const dur = Math.max(minDur, narr[id] + lead + 0.7)
  timeline.push({ id, draw, kind: 'narr', start: t, end: t + dur, narr: { file: resolve(`assets/narration/${id}.wav`), start: t + lead, dur: narr[id], text: NARR_TEXT[id] }, ...extra })
  t += dur
}
function liveScene(id: string, lineIdx: number[], extra: Partial<Scene> = {}) {
  const first = lineIdx[0], last = lineIdx.at(-1)!
  const clipStart = Math.max(0, starts[first] - 0.12)
  const clipEnd = (starts[last + 1] ?? manifest.total) - 0.05
  const dur = clipEnd - clipStart + 0.9
  const lines = lineIdx.map(i => ({ who: scenario.lines[i].who, text: scenario.lines[i].text, at: t + 0.35 + (starts[i] - clipStart) }))
  timeline.push({ id, draw: 'live', kind: 'live', start: t, end: t + dur, live: { file: resolve(`../server/public/audio/${SC}/full.wav`), clipStart, clipEnd, lines }, sess: { a: capT(first) - 0.2, b: capT(last + 1) }, ...extra })
  t += dur
}
const [s1, s2, s3] = sigs.filter(x => x.s.action)
narrScene('intro', 'intro', 15, {}, 0.3)
narrScene('maya', 'maya', 0, { sess: { a: 0.4, b: capT(0) - 0.6 } })
liveScene('live1', [3, 4])
narrScene('trigger', 'trigger', 0, { signalId: s1.s.id, sess: { a: s1.t - 0.3, b: tradeFor(s1.s.id).t + 3 } })
liveScene('live2', [8])
narrScene('readd', 'readd', 0, { signalId: s2.s.id, sess: { a: s2.t - 0.3, b: tradeFor(s2.s.id).t + 3 } })
liveScene('live3', [12])
narrScene('sync', 'sync', 0, { signalId: s3.s.id, sess: { a: s3.t - 0.3, b: tradeFor(s3.s.id).t + 2.5 } })
narrScene('outro', 'outro', 15, {}, 0.4)
const TOTAL = t
console.log(timeline.map(s => `${s.id}:${s.start.toFixed(1)}-${s.end.toFixed(1)}`).join(' '), `= ${TOTAL.toFixed(1)}s`)

const screens: Record<string, string> = {}
// Real screenshots (privacy: only the Blyrk chat / the Blyrk journal page are in frame).
for (const [k, f] of [['telegram', 'telegram.png'], ['notion', 'notion2.png']]) if (existsSync(resolve(`assets/screens/${f}`))) screens[k] = `../assets/screens/${f}`
const DATA = {
  timeline,
  session: { frames, events, desk: surfaces.desk, phone: surfaces.phone, base: `../assets/session/${SC}/` },
  live: { a: capT(0) - 1, b: trades.at(-1)!.t + 4 },
  eval: evalRes,
  recap: { lines: recap.lines, vsHold },
  audit: { entries: auditEntries },
  screens,
  splash: '../../brand/splash-288x144.png',
}

// ---- frames ----------------------------------------------------------------
const silent = join(OUT, 'film2-silent.mp4')
if (!mixOnly) {
  const browser = await puppeteer.launch({ executablePath: BROWSER, headless: true, args: ['--hide-scrollbars', '--allow-file-access-from-files', ...(process.env.GL === 'swiftshader' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'])] })
  const page = await browser.newPage()
  page.on('pageerror', e => console.log('pageerror:', e.message))
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 })
  await page.goto(pathToFileURL(resolve('stage2/index.html')).href, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => document.title === 'stage-ready', { timeout: 30000 })
  await page.evaluate(d => ((window as any).DATA = d), DATA)
  await page.evaluate(() => document.fonts.ready)
  if (previewAt) {
    for (const p of previewAt) {
      await page.evaluate(x => (window as any).renderAt(x), p)
      await page.screenshot({ path: join(OUT, `p2-${String(p).padStart(5, '0')}.png`) as `${string}.png` })
    }
    await browser.close()
    console.log('previews written')
    process.exit(0)
  }
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', silent], { stdio: ['pipe', 'inherit', 'inherit'] })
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
  await browser.close()
}

// ---- audio: narration, live clips, music, blips (never two voices at once) ----
const inputs: string[] = []
const filters: string[] = []
const mix: string[] = []
let k = 1 // input 0 is the silent video
for (const sc of timeline) {
  if (sc.narr && existsSync(sc.narr.file)) {
    inputs.push('-i', sc.narr.file)
    filters.push(`[${k}:a]aresample=48000,adelay=${Math.round(sc.narr.start * 1000)}:all=1,volume=1.15[a${k}]`)
    mix.push(`[a${k}]`); k++
  }
  if (sc.live) {
    inputs.push('-i', sc.live.file)
    filters.push(`[${k}:a]aresample=48000,atrim=${sc.live.clipStart.toFixed(3)}:${sc.live.clipEnd.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.08,afade=t=out:st=${(sc.live.clipEnd - sc.live.clipStart - 0.15).toFixed(3)}:d=0.15,adelay=${Math.round((sc.start + 0.35) * 1000)}:all=1,volume=1.0[a${k}]`)
    mix.push(`[a${k}]`); k++
  }
}
const music = resolve('assets/music/bed1.wav')
if (existsSync(music)) {
  const intro = timeline[0], outro = timeline.at(-1)!
  inputs.push('-i', music)
  filters.push(`[${k}:a]aresample=48000,atrim=0:${(intro.end).toFixed(2)},asetpts=PTS-STARTPTS,afade=t=in:d=0.4,afade=t=out:st=${(intro.end - 1.6).toFixed(2)}:d=1.6,volume=0.32[m1]`)
  mix.push('[m1]'); k++
  inputs.push('-i', music)
  const od = outro.end - outro.start
  filters.push(`[${k}:a]aresample=48000,atrim=${Math.max(0, 32.5 - od).toFixed(2)}:32.7,asetpts=PTS-STARTPTS,afade=t=in:d=1.2,afade=t=out:st=${(od - 2).toFixed(2)}:d=2,adelay=${Math.round(outro.start * 1000)}:all=1,volume=0.32[m2]`)
  mix.push('[m2]'); k++
}
let b = 0
for (const sc of timeline) {
  if (!sc.signalId || !sc.sess) continue
  const tr = tradeFor(sc.signalId)
  const at = sc.start + ((tr.t - sc.sess.a) / (sc.sess.b - sc.sess.a)) * (sc.end - sc.start)
  filters.push(`sine=f=880:d=0.16:sample_rate=48000,afade=t=out:st=0.02:d=0.14,volume=0.16,adelay=${Math.round(at * 1000)}:all=1[b${b}]`)
  mix.push(`[b${b++}]`)
}
filters.push(`${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=longest,atrim=0:${TOTAL.toFixed(2)},loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[aout]`)
writeFileSync(join(OUT, 'mix2.txt'), filters.join(';\n'))
const final = join(OUT, 'blyrk-film.mp4')
const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, ...inputs, '-/filter_complex', join(OUT, 'mix2.txt'), '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', final], { stdio: 'inherit' })
console.log(r.status === 0 ? `wrote ${final} (${TOTAL.toFixed(1)}s)` : 'audio mix failed')
