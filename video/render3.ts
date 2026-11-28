// `npx tsx render3.ts [--preview 3,20,...] [--mix-only] [--fps 30]`
// Film v3: green-on-black, tech-reviewer voice-over, inner-lens POV with the real
// G2 lens captures composited over first-person scenes, step overlays (what Maya
// said, what the G2 did, what it changed), real sync surfaces, architecture.
// Voice-over and live event audio never overlap. Target length: under 3:00.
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
const ffprobe = (f: string) => Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout)

// ---- voice-over: a slightly brisker copy of every take (reviewer pace, fits 3:00) ----
const TEMPO = Number(process.env.TEMPO ?? 1.12)
const N3 = resolve('assets/narration3')
mkdirSync(join(N3, 'fast'), { recursive: true })
const NARR: Record<string, { text: string; voice?: string }> = Object.fromEntries((await import('../server/src/narration-script.ts')).NARRATION3.map((n: any) => [n.id, n]))
const vo: Record<string, { file: string; dur: number; text: string; maya: boolean }> = {}
for (const id of Object.keys(NARR)) {
  const src = join(N3, `${id}.wav`), dst = join(N3, 'fast', `${id}-${TEMPO}.wav`)
  const maya = !!NARR[id].voice
  if (!existsSync(dst)) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-af', maya ? 'anull' : `atempo=${TEMPO}`, dst])
  vo[id] = { file: dst, dur: ffprobe(dst), text: NARR[id].text, maya }
}

// ---- sessions (real captures) -------------------------------------------------
type Sess = { events: { t: number; e: any }[]; frames: any[]; surfaces: any; manifest: { starts: number[]; total: number }; off: number; base: string; lines: any[] }
async function loadSess(id: string): Promise<Sess> {
  const dir = resolve('assets/session', id)
  const events = JSON.parse(readFileSync(join(dir, 'events.json'), 'utf8'))
  const manifest = JSON.parse(readFileSync(resolve(`../server/public/audio/${id}/manifest.json`), 'utf8'))
  const caps = events.filter((x: any) => x.e.type === 'caption')
  // capture clock = audio clock + off (caption i is emitted when line i starts playing)
  const off = caps[1].t - manifest.starts[1]
  const lines = (await import('../server/src/scenarios.ts')).scenario(id).lines
  return { events, frames: JSON.parse(readFileSync(join(dir, 'frames.json'), 'utf8')), surfaces: JSON.parse(readFileSync(join(dir, 'surfaces.json'), 'utf8')), manifest, off, base: `../assets/session/${id}/`, lines }
}
const S = { earnings: await loadSess('earnings'), repo: await loadSess('repo'), fomc: await loadSess('fomc') }
const ev = (s: Sess, type: string) => s.events.filter(x => x.e.type === type)
const recapOf = (s: Sess) => ev(s, 'recap')[0].e.lines as string[]
const vsHold = (s: Sess) => (recapOf(s)[1].match(/vs hold ([+-][^\d]?[\d,.]+)/) ?? [])[1] ?? ''

// ---- timeline ----------------------------------------------------------------
type Scene = {
  id: string; draw: string; start: number; end: number
  vo?: { file: string; start: number; dur: number; text: string; maya: boolean }
  live?: { sc: keyof typeof S; file: string; clipStart: number; clipEnd: number; lines: { who: string; text: string; at: number }[]; label: string }
  sess?: { sc: keyof typeof S; a: number; b: number }
  bg?: string; story?: string; extra?: any
}
const timeline: Scene[] = []
let t = 0
const GAP = 0.15
function voScene(id: string, draw: string, extra: Partial<Scene> = {}, opts: { lead?: number; tail?: number; min?: number } = {}) {
  const lead = opts.lead ?? 0.25, tail = opts.tail ?? GAP
  const v = vo[id]
  const dur = Math.max(opts.min ?? 0, lead + v.dur + tail)
  timeline.push({ id, draw, start: t, end: t + dur, vo: { ...v, start: t + lead }, ...extra })
  t += dur
}
function liveScene(id: string, sc: keyof typeof S, lineIdx: number[], label: string, extra: Partial<Scene> = {}) {
  const s = S[sc], st = s.manifest.starts
  const first = lineIdx[0], last = lineIdx.at(-1)!
  const clipStart = Math.max(0, st[first] - 0.1)
  const clipEnd = (st[last + 1] ?? s.manifest.total) - 0.08
  const lead = 0.25
  const dur = clipEnd - clipStart + lead + 0.45
  const lines = lineIdx.map(i => ({ who: s.lines[i].who, text: s.lines[i].text, at: t + lead + (st[i] - clipStart) }))
  // 1:1 with the capture: the lens shows exactly what it showed while this audio played.
  timeline.push({ id, draw: 'pov', start: t, end: t + dur, live: { sc, file: resolve(`../server/public/audio/${sc}/full.wav`), clipStart, clipEnd, lines, label }, sess: { sc, a: clipStart + s.off - lead, b: clipStart + s.off - lead + dur }, ...extra })
  t += dur
}
const E = S.earnings, R = S.repo, F = S.fomc
const eTrades = ev(E, 'trade'), rTrades = ev(R, 'trade'), fTrades = ev(F, 'trade')
const eArmed = ev(E, 'armed')[0].t, rArmed = ev(R, 'armed')[0].t
const eRecap = ev(E, 'recap')[0].t, rRecap = ev(R, 'recap')[0].t

voScene('intro', 'intro', {}, { lead: 0.6, tail: 0.9 })
voScene('what', 'what')
voScene('maya', 'maya')
voScene('ring', 'ring')
const cafe = { bg: 'pov-cafe', story: 'earnings' }
// Before the call she arms a trigger by voice (on-screen: BEFORE THE CALL).
voScene('cmd1', 'pov', { ...cafe, sess: { sc: 'earnings', a: eArmed - 2.2, b: eArmed + 3.6 } }, { lead: 1.1 })
voScene('earn2', 'pov', { ...cafe, sess: { sc: 'earnings', a: eArmed + 3.6, b: E.off + E.manifest.starts[3] - 0.6 } })
liveScene('live-e1', 'earnings', [3], 'CFO · NORTHWIND SEMICONDUCTOR · Q4 EARNINGS CALL', cafe)
voScene('earn3', 'pov', { ...cafe, sess: { sc: 'earnings', a: eTrades[0].t - 1.2, b: eTrades[0].t + 4.2 } })
liveScene('live-e2', 'earnings', [5], 'CFO · NORTHWIND SEMICONDUCTOR · Q4 EARNINGS CALL', cafe)
voScene('earn4', 'pov', { ...cafe, sess: { sc: 'earnings', a: eTrades[1].t - 2.2, b: eTrades[1].t + 3.6 } })
voScene('earn5', 'pov', { ...cafe, sess: { sc: 'earnings', a: eRecap + 0.5, b: eRecap + 7 } })
voScene('analytics', 'analytics', { sess: { sc: 'earnings', a: E.off + 2, b: eRecap + 10 } })
const street = { bg: 'pov-street', story: 'repo' }
// (the lens before arming still shows the previous session's recap, so open on the event picker instead)
voScene('repo1', 'pov', { ...street, sess: { sc: 'repo', a: rArmed + 3.8, b: rArmed + 8.8 } })
voScene('cmd2', 'pov', { ...street, sess: { sc: 'repo', a: rArmed - 0.4, b: rArmed + 2.8 } }, { lead: 0.15 })
liveScene('live-r1', 'repo', [1], 'GOVERNOR · CENTRAL BANK POLICY STATEMENT', street)
voScene('repo2', 'pov', { ...street, sess: { sc: 'repo', a: rTrades[0].t - 1.5, b: rTrades[0].t + 3.5 } })
voScene('crypto', 'pov', { bg: 'pov-office', story: 'fomc', sess: { sc: 'fomc', a: fTrades[0].t - 4.6, b: fTrades[0].t + 3.4 } })
voScene('sync', 'sync', { sess: { sc: 'earnings', a: eTrades[1].t, b: eRecap + 12 } })
voScene('arch', 'arch')
voScene('outro', 'outro', {}, { tail: 3.2 })
const TOTAL = t
console.log(timeline.map(s => `${s.id}:${s.start.toFixed(1)}`).join(' '), `= ${TOTAL.toFixed(1)}s`)
if (TOTAL > 179.5) throw new Error(`film is ${TOTAL.toFixed(1)}s; raise TEMPO`)
if (args.includes('--plan')) process.exit(0)

// Steps for the HUD: what she said → what the G2 did → what it changed. Absolute film times.
const sceneOf = (id: string) => timeline.find(s => s.id === id)!
const filmT = (sc: Scene, capT: number) => sc.start + ((capT - sc.sess!.a) / (sc.sess!.b - sc.sess!.a)) * (sc.end - sc.start)
const eT0 = eTrades[0].e.trade, eT1 = eTrades[1].e.trade, rT0 = rTrades[0].e.trade
const steps = {
  earnings: [
    { at: sceneOf('cmd1').vo!.start, k: 'SHE SAYS', text: '“If they mention negative cash flow or drawing on credit, sell another quarter.”', tone: 'w' },
    { at: sceneOf('cmd1').vo!.start + 2.6, k: 'G2 ARMS', text: 'Word trigger armed · plus playbook rule “cut guidance → sell 50%”', tone: 'g' },
    { at: sceneOf('live-e1').live!.lines[0].at + 0.4, k: 'CFO SAYS', text: '“We are lowering first quarter revenue guidance…”', tone: 'r' },
    { at: filmT(sceneOf('earn3'), eTrades[0].t), k: 'G2 ACTS', text: `Trigger fired · SOLD ${eT0.qty} NWSC @ $${eT0.price.toFixed(2)} · Reflex Guard ✓`, tone: 'g' },
    { at: sceneOf('live-e2').live!.lines[0].at + 0.4, k: 'CFO SAYS', text: '“…free cash flow turned negative this quarter.”', tone: 'r' },
    { at: filmT(sceneOf('earn4'), eTrades[1].t), k: 'G2 ACTS', text: `Her voice trigger fired · SOLD ${eT1.qty} @ $${eT1.price.toFixed(2)}`, tone: 'g' },
    { at: sceneOf('earn5').vo!.start + 0.6, k: 'DIFFERENCE', text: `${vsHold(E)} vs. just holding · zero taps`, tone: 'big' },
  ],
  repo: [
    { at: sceneOf('cmd2').vo!.start, k: 'SHE SAYS', text: '“If they cut the repo rate, buy a quarter.”', tone: 'w' },
    { at: sceneOf('cmd2').vo!.start + 2, k: 'G2 ARMS', text: 'IF they cut the repo rate → BUY 25%', tone: 'g' },
    { at: sceneOf('live-r1').live!.lines[0].at + 0.5, k: 'GOVERNOR', text: '“…reduce the policy repo rate by twenty five basis points…”', tone: 'r' },
    { at: filmT(sceneOf('repo2'), rTrades[0].t), k: 'G2 ACTS', text: `BOUGHT ${rT0.qty} KSTRL @ ₹${rT0.price.toFixed(2)} · seconds into the move`, tone: 'g' },
    { at: sceneOf('repo2').vo!.start + 3.4, k: 'DIFFERENCE', text: `${vsHold(R)} vs. holding, session`, tone: 'big' },
  ],
  fomc: [
    ...fTrades.map((x, i) => ({ at: sceneOf('crypto').start + 0.8 + i * 1.6, k: i ? 'FILLED' : 'BINANCE', text: `${x.e.trade.side} ${x.e.trade.qty} BTC · Spot Testnet order #${x.e.trade.orderId}`, tone: 'g' })),
  ],
}

const evalRes = JSON.parse(readFileSync(resolve('../server/eval-results.json'), 'utf8'))
const DATA = {
  timeline, steps, TOTAL,
  trigCapT: (ev(E, 'signal').find(x => x.e.signal.trigger)?.t ?? 30) + 1.2,
  sessions: Object.fromEntries(Object.entries(S).map(([k, s]) => [k, { frames: s.frames, surfaces: s.surfaces, base: s.base }])),
  img: { cafe: '../assets/pov/pov-cafe.png', street: '../assets/pov/pov-street.png', office: '../assets/pov/pov-office.png', maya: '../assets/pov/maya.png', ring: '../assets/pov/ring.png', glasses: '../assets/pov/glasses.png', icon: '../../brand/blyrk-icon-512.png' },
  market: ['tradingview', 'yahoo-markets', 'cnn-markets', 'cnn-feargreed', 'yahoo-earnings'].map(n => `../assets/market/${n}.png`),
  screens: { telegram: '../assets/screens/telegram.png', notion: '../assets/screens/notion2.png' },
  words: [...S.earnings.lines, ...S.fomc.lines, ...S.repo.lines].map(l => l.text),
  stats: {
    latency: (evalRes.medianLatencyMs / 1000).toFixed(1), signals: evalRes.signalAccuracy, triggers: evalRes.triggerAccuracy,
    eHold: vsHold(E), rHold: vsHold(R), fHold: vsHold(F),
    orders: fTrades.map(x => x.e.trade.orderId),
  },
}

// ---- frames ----------------------------------------------------------------
const silent = join(OUT, 'film3-silent.mp4')
if (!mixOnly) {
  const browser = await puppeteer.launch({ executablePath: BROWSER, headless: true, args: ['--hide-scrollbars', '--allow-file-access-from-files', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
  const page = await browser.newPage()
  page.on('pageerror', e => console.log('pageerror:', e.message))
  page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 200)) })
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 })
  await page.goto(pathToFileURL(resolve('stage3/index.html')).href, { waitUntil: 'networkidle0' })
  await page.evaluate(d => ((window as any).DATA = d), DATA)
  await page.waitForFunction(() => (window as any).stageReady === true, { timeout: 30000 })
  await page.evaluate(() => document.fonts.ready)
  if (previewAt) {
    for (const p of previewAt) {
      await page.evaluate(x => (window as any).renderAt(x), p)
      await page.screenshot({ path: join(OUT, `p3-${String(p).padStart(5, '0')}.png`) as `${string}.png` })
    }
    await browser.close()
    console.log('previews written')
    process.exit(0)
  }
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', silent], { stdio: ['pipe', 'inherit', 'inherit'] })
  const n = Math.ceil(TOTAL * FPS)
  const t0 = Date.now()
  for (let i = 0; i < n; i++) {
    await page.evaluate(x => (window as any).renderAt(x), i / FPS)
    const buf = await page.screenshot({ type: 'jpeg', quality: 93 })
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r))
    if (i % (FPS * 10) === 0) console.log(`frame ${i}/${n} (${((Date.now() - t0) / 1000).toFixed(0)}s)`)
  }
  ff.stdin.end()
  await new Promise(r => ff.on('close', r))
  await browser.close()
}

// ---- audio: voice-over, live clips (conference-line EQ), music, blips ----------
const inputs: string[] = []
const filters: string[] = []
const mix: string[] = []
let k = 1
for (const sc of timeline) {
  if (sc.vo) {
    inputs.push('-i', sc.vo.file)
    filters.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${Math.round(sc.vo.start * 1000)}:all=1,volume=${sc.vo.maya ? 1.05 : 1.2}[a${k}]`)
    mix.push(`[a${k}]`); k++
  }
  if (sc.live) {
    inputs.push('-i', sc.live.file)
    filters.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=${sc.live.clipStart.toFixed(3)}:${sc.live.clipEnd.toFixed(3)},asetpts=PTS-STARTPTS,highpass=f=180,lowpass=f=7000,afade=t=in:d=0.06,afade=t=out:st=${(sc.live.clipEnd - sc.live.clipStart - 0.15).toFixed(3)}:d=0.15,adelay=${Math.round((sc.start + 0.25) * 1000)}:all=1,volume=1.05[a${k}]`)
    mix.push(`[a${k}]`); k++
  }
}
const intro = timeline[0], outro = timeline.at(-1)!
const launch = resolve('assets/music/launch.wav'), bed = resolve('assets/music/bed2.wav')
if (existsSync(launch)) {
  inputs.push('-i', launch)
  filters.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${intro.end.toFixed(2)},asetpts=PTS-STARTPTS,afade=t=in:d=0.2,afade=t=out:st=${(intro.end - 1.4).toFixed(2)}:d=1.4,volume=0.34[m1]`)
  mix.push('[m1]'); k++
  inputs.push('-i', launch)
  const od = outro.end - outro.start
  filters.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=${Math.max(0, 30 - od).toFixed(2)}:30,asetpts=PTS-STARTPTS,afade=t=in:d=1,afade=t=out:st=${(od - 2.2).toFixed(2)}:d=2.2,adelay=${Math.round(outro.start * 1000)}:all=1,volume=0.32[m2]`)
  mix.push('[m2]'); k++
}
if (existsSync(bed)) {
  // A quiet underscore between intro and outro, looped; dips under live event audio.
  const a = intro.end, b = outro.start, len = b - a
  inputs.push('-stream_loop', '-1', '-i', bed)
  const dips = timeline.filter(s => s.live).map(s => `between(t,${(s.start - a).toFixed(2)},${(s.end - a).toFixed(2)})`).join('+')
  filters.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${len.toFixed(2)},asetpts=PTS-STARTPTS,volume='if(${dips || 0},0.03,0.085)':eval=frame,afade=t=in:d=1.2,afade=t=out:st=${(len - 1.2).toFixed(2)}:d=1.2,adelay=${Math.round(a * 1000)}:all=1[m3]`)
  mix.push('[m3]'); k++
}
// Soft blips on every fill, in film time.
let bi = 0
for (const sc of timeline) {
  if (!sc.sess) continue
  const s = S[sc.sess.sc]
  for (const x of ev(s, 'trade')) {
    if (x.t < sc.sess.a || x.t > sc.sess.b) continue
    const at = sc.start + ((x.t - sc.sess.a) / (sc.sess.b - sc.sess.a)) * (sc.end - sc.start)
    filters.push(`sine=f=1046:d=0.14:sample_rate=48000,aformat=channel_layouts=stereo,afade=t=out:st=0.02:d=0.12,volume=0.14,adelay=${Math.round(at * 1000)}:all=1[b${bi}]`)
    mix.push(`[b${bi++}]`)
  }
}
filters.push(`${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=longest,atrim=0:${TOTAL.toFixed(2)},loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000[aout]`)
writeFileSync(join(OUT, 'mix3.txt'), filters.join(';\n'))
const final = join(OUT, 'blyrk-film-v3.mp4')
const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, ...inputs, '-/filter_complex', join(OUT, 'mix3.txt'), '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', final], { stdio: 'inherit' })
console.log(r.status === 0 ? `wrote ${final} (${TOTAL.toFixed(1)}s)` : 'audio mix failed')
