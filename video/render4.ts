// `npx tsx render4.ts [--preview 3,20,...] [--mix-only] [--fps 30]`
// Film v4 (v3 + ticker lens, kinetic beats, lens pills, new architecture): green-on-black, tech-reviewer voice-over, inner-lens POV with the real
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
// --4k: render at 2x pixel density (3840x2160) from the AI-upscaled assets, encode on the GPU (NVENC).
const K4 = args.includes('--4k')
const up = (hi: string, lo: string) => (K4 && existsSync(resolve(hi.replace('../', '')))) ? hi : lo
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
  if (!existsSync(dst)) spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-af', maya ? 'atempo=1.1' : `atempo=${TEMPO}`, dst])
  vo[id] = { file: dst, dur: ffprobe(dst), text: NARR[id].text, maya }
}

// ---- sessions (real captures) -------------------------------------------------
type Sess = { events: { t: number; e: any }[]; frames: any[]; surfaces: any; manifest: { starts: number[]; total: number }; off: number; base: string; lines: any[] }
async function loadSess(id: string): Promise<Sess> {
  const dir = resolve('assets/session', id)
  const events = JSON.parse(readFileSync(join(dir, 'events.json'), 'utf8'))
  const mf = resolve(`../server/public/audio/${id}/manifest.json`)
  const manifest = existsSync(mf) ? JSON.parse(readFileSync(mf, 'utf8')) : { starts: [0, 0], total: 0 }
  const caps = events.filter((x: any) => x.e.type === 'caption')
  // capture clock = audio clock + off (caption i is emitted when line i starts playing)
  const off = caps.length > 1 ? caps[1].t - manifest.starts[1] : 0
  const lines = (await import('../server/src/scenarios.ts')).scenario(id).lines
  return { events, frames: JSON.parse(readFileSync(join(dir, 'frames.json'), 'utf8')), surfaces: JSON.parse(readFileSync(join(dir, 'surfaces.json'), 'utf8')), manifest, off, base: `../assets/session/${id}/`, lines }
}
const S = { earnings: await loadSess('earnings'), repo: await loadSess('repo'), fomc: await loadSess('fomc'), ticker: await loadSess('ticker') }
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
const GAP = 0.1
function voScene(id: string, draw: string, extra: Partial<Scene> = {}, opts: { lead?: number; tail?: number; min?: number } = {}) {
  const lead = opts.lead ?? 0.2, tail = opts.tail ?? GAP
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
  const dur = clipEnd - clipStart + lead + 0.3
  const lines = lineIdx.map(i => ({ who: s.lines[i].who, text: s.lines[i].text, at: t + lead + (st[i] - clipStart) }))
  // 1:1 with the capture: the lens shows exactly what it showed while this audio played.
  timeline.push({ id, draw: 'pov', start: t, end: t + dur, live: { sc, file: resolve(`../server/public/audio/${sc}/full.wav`), clipStart, clipEnd, lines, label }, sess: { sc, a: clipStart + s.off - lead, b: clipStart + s.off - lead + dur }, ...extra })
  t += dur
}
const E = S.earnings, R = S.repo, F = S.fomc
const eTrades = ev(E, 'trade'), rTrades = ev(R, 'trade'), fTrades = ev(F, 'trade')
const eArmed = ev(E, 'armed')[0].t, rArmed = ev(R, 'armed')[0].t
const eRecap = ev(E, 'recap')[0].t, rRecap = ev(R, 'recap')[0].t

const T = S.ticker
const tAn = ev(T, 'analysis')[0].t
const tCmd = ev(T, 'command').filter(x => x.e.action).map(x => x.t)
const tTr = ev(T, 'trade').map(x => x.t)
const beats: { at: number; dur: number; text: string }[] = []
const beat = (text: string, dur = 1.9) => beats.push({ at: t + 0.05, dur, text })

voScene('intro', 'intro', {}, { lead: 0.45, tail: 0.7 })
voScene('what', 'what')
voScene('maya', 'maya')
voScene('ring', 'ring')
beat('SET UP IN *ONE* MINUTE.')
voScene('setup', 'setup', {}, { lead: 0.3, tail: 0.3 })
const cafe = { bg: 'pov-cafe', story: 'earnings' }
beat('SAY IT *ONCE*.')
voScene('cmd1', 'pov', { ...cafe, sess: { sc: 'earnings', a: eArmed - 2.2, b: eArmed + 3.6 } }, { lead: 1.1 })
voScene('earn2', 'pov', { ...cafe, sess: { sc: 'earnings', a: eArmed + 3.6, b: E.off + E.manifest.starts[3] - 0.6 } })
liveScene('live-e1', 'earnings', [3], 'CFO · NORTHWIND SEMICONDUCTOR · Q4 EARNINGS CALL', cafe)
beat('*ZERO* TAPS.')
voScene('earn3', 'pov', { ...cafe, sess: { sc: 'earnings', a: eTrades[0].t - 1.2, b: eTrades[0].t + 4.2 } })
liveScene('live-e2', 'earnings', [5], 'CFO · NORTHWIND SEMICONDUCTOR · Q4 EARNINGS CALL', cafe)
beat('HER WORDS. *HER* RULE.')
voScene('earn4', 'pov', { ...cafe, sess: { sc: 'earnings', a: eTrades[1].t - 2.2, b: eTrades[1].t + 3.6 } })
beat(`*${vsHold(E)}* VS. HOLDING.`, 2.6)
timeline.push({ id: 'earn5', draw: 'pov', start: t, end: t + 3, ...cafe, sess: { sc: 'earnings', a: eRecap + 0.5, b: eRecap + 4.5 } })
t += 3
beat('*MEASURED*, NOT GUESSED.')
voScene('analytics', 'analytics', { sess: { sc: 'earnings', a: E.off + 2, b: eRecap + 10 } })
const desk = { bg: 'pov-office', story: 'ticker' }
beat('ANY *TICKER*. ON THE LENS.')
voScene('ana1', 'pov', { ...desk, sess: { sc: 'ticker', a: tAn - 8, b: tAn - 3.4 } })
voScene('cmd3', 'pov', { ...desk, sess: { sc: 'ticker', a: tAn - 2.2, b: tAn + 0.3 } }, { lead: 0.15 })
voScene('ana2', 'pov', { ...desk, sess: { sc: 'ticker', a: tAn + 0.3, b: tAn + 8.8 } })
voScene('cmd4', 'pov', { ...desk, sess: { sc: 'ticker', a: tCmd[0] - 5.6, b: tCmd[0] + 0.4 } }, { lead: 0.15 })
voScene('ana3', 'pov', { ...desk, sess: { sc: 'ticker', a: tCmd[0] + 0.4, b: tTr[0] + 3.2 } })
voScene('cmd5', 'pov', { ...desk, sess: { sc: 'ticker', a: tCmd[1] - 3.4, b: tCmd[1] + 0.3 } }, { lead: 0.15 })
beat('PUTS. CALLS. SHORTS. *FUTURES*.', 2.4)
timeline.push({ id: 'fut', draw: 'pov', start: t, end: t + 3.2, ...desk, sess: { sc: 'ticker', a: tCmd[1] + 0.3, b: tTr[1] + 1.6 } })
t += 3.2
// (The repo-rate segment made room for the setup walkthrough; its capture is still in assets/session/repo.)
void [rArmed, rTrades]
beat('*REAL* TESTNET ORDERS.')
voScene('crypto', 'pov', { bg: 'pov-office', story: 'fomc', sess: { sc: 'fomc', a: fTrades[0].t - 2.6, b: fTrades[0].t + 3.4 } })
beat('*EVERYWHERE*, AT ONCE.')
voScene('sync', 'sync', { sess: { sc: 'earnings', a: eTrades[1].t, b: eRecap + 12 } })
voScene('arch', 'arch')
voScene('outro', 'outro', {}, { tail: 1.9 })
const TOTAL = t
console.log(timeline.map(s => `${s.id}:${s.start.toFixed(1)}`).join(' '), `= ${TOTAL.toFixed(1)}s`)
if (TOTAL > 179.5) throw new Error(`film is ${TOTAL.toFixed(1)}s; raise TEMPO`)
if (args.includes('--plan')) process.exit(0)

// Lens states for the pill labels: what the G2 is showing at each moment of each capture.
const LENS_TYPES = new Set(['armed', 'signal', 'trade', 'command', 'analysis', 'recap'])
const lensEvents = (s: Sess) => s.events.filter(x => LENS_TYPES.has(x.e.type)).map(x => {
  const e = x.e
  if (e.type === 'signal') return { t: x.t, type: e.signal.trigger ? 'trigger' : 'signal' }
  if (e.type === 'trade') return { t: x.t, type: e.trade.inst ? 'fill-inst' : 'fill', guard: e.trade.guard, venue: e.trade.venue }
  if (e.type === 'command') return { t: x.t, type: e.action?.inst ? 'order' : e.message?.startsWith('ARMED') ? 'armed' : 'command' }
  if (e.type === 'analysis') return { t: x.t, type: 'analysis', a: { rsi: e.analysis.rsi, vs: e.analysis.vsVwapPct, iv: e.analysis.iv, trend: e.analysis.trend } }
  return { t: x.t, type: e.type }
})
// The setup walkthrough: the Connect page and the lens, recorded by capture-connect.ts.
const CONNECT = resolve('assets/session/connect')
const setup = existsSync(join(CONNECT, 'steps.json')) ? {
  base: '../assets/session/connect/',
  page: JSON.parse(readFileSync(join(CONNECT, 'page.json'), 'utf8')),
  frames: JSON.parse(readFileSync(join(CONNECT, 'frames.json'), 'utf8')),
  steps: JSON.parse(readFileSync(join(CONNECT, 'steps.json'), 'utf8')),
} : null
if (!setup) throw new Error('run `npx tsx capture-connect.ts` first')
const evalRes = JSON.parse(readFileSync(resolve('../server/eval-results.json'), 'utf8'))
const DATA = {
  timeline, beats, TOTAL, setup,
  trigCapT: (ev(E, 'signal').find(x => x.e.signal.trigger)?.t ?? 30) + 1.2,
  fomcQuote: 'A further reduction in December is not a foregone conclusion.',
  sessions: Object.fromEntries(Object.entries(S).map(([k, s]) => [k, { frames: s.frames, surfaces: s.surfaces, base: s.base, lens: lensEvents(s) }])),
  img: Object.fromEntries(Object.entries({ cafe: 'pov-cafe', street: 'pov-street', office: 'pov-office', maya: 'maya', ring: 'ring', glasses: 'glasses' }).map(([k, f]) => [k, up(`../assets/pov4k/${f}.jpg`, `../assets/pov/${f}.png`)]).concat([['icon', K4 ? '../../brand/blyrk-icon-1024.png' : '../../brand/blyrk-icon-512.png']])),
  market: ['tradingview', 'yahoo-markets', 'cnn-markets', 'cnn-feargreed'].map(n => `../assets/market/${n}.png`),
  screens: { telegram: up('../assets/screens4k/telegram.png', '../assets/screens/telegram.png'), notion: up('../assets/screens4k/notion2.png', '../assets/screens/notion2.png') },
  // AI-upscaled console / phone captures live next to the originals as <name>-2x/
  surfSuffix: K4 ? '-2x' : '',
  words: [...S.earnings.lines, ...S.fomc.lines, ...S.repo.lines].map(l => l.text),
  stats: {
    latency: (evalRes.medianLatencyMs / 1000).toFixed(1), signals: evalRes.signalAccuracy, triggers: evalRes.triggerAccuracy,
    eHold: vsHold(E), rHold: vsHold(R), fHold: vsHold(F),
    orders: fTrades.map(x => x.e.trade.orderId),
  },
}

// ---- frames ----------------------------------------------------------------
const silent = join(OUT, K4 ? 'film4k-silent.mp4' : 'film4-silent.mp4')
if (!mixOnly) {
  const browser = await puppeteer.launch({ executablePath: BROWSER, headless: true, args: ['--hide-scrollbars', '--allow-file-access-from-files', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
  const page = await browser.newPage()
  page.on('pageerror', e => console.log('pageerror:', e.message))
  page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 200)) })
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: K4 ? 2 : 1 })
  await page.goto(pathToFileURL(resolve('stage4/index.html')).href, { waitUntil: 'networkidle0' })
  await page.evaluate(d => ((window as any).DATA = d), DATA)
  await page.waitForFunction(() => (window as any).stageReady === true, { timeout: 30000 })
  await page.evaluate(() => document.fonts.ready)
  if (previewAt) {
    for (const p of previewAt) {
      await page.evaluate(x => (window as any).renderAt(x), p)
      await page.screenshot({ path: join(OUT, `p4-${String(p).padStart(5, '0')}.png`) as `${string}.png` })
    }
    await browser.close()
    console.log('previews written')
    process.exit(0)
  }
  // (NVENC needs NVIDIA driver 610+ with this ffmpeg build, so 4K encodes with x264; frames still render on the GPU.)
  const enc = K4 ? ['-c:v', 'libx264', '-preset', 'faster', '-crf', '17', '-profile:v', 'high', '-level', '5.2'] : ['-c:v', 'libx264', '-preset', 'medium', '-crf', '17']
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', ...enc, '-pix_fmt', 'yuv420p', silent], { stdio: ['pipe', 'inherit', 'inherit'] })
  const n = Math.ceil(TOTAL * FPS)
  const t0 = Date.now()
  for (let i = 0; i < n; i++) {
    await page.evaluate(x => (window as any).renderAt(x), i / FPS)
    // GPU capture occasionally fails transiently: retry a frame before giving up.
    let buf: Uint8Array | undefined
    for (let r = 0; r < 4 && !buf; r++) {
      try {
        buf = await page.screenshot({ type: 'jpeg', quality: 93 })
      } catch (err) {
        console.log(`frame ${i}: capture retry ${r + 1} (${(err as Error).message.slice(0, 60)})`)
        await new Promise(res => setTimeout(res, 400))
        await page.evaluate(x => (window as any).renderAt(x), i / FPS)
      }
    }
    if (!buf) throw new Error(`frame ${i} failed`)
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
writeFileSync(join(OUT, 'mix4.txt'), filters.join(';\n'))
const final = join(OUT, K4 ? 'blyrk-film-v4-4k.mp4' : 'blyrk-film-v4.mp4')
const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, ...inputs, '-/filter_complex', join(OUT, 'mix4.txt'), '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', final], { stdio: 'inherit' })
console.log(r.status === 0 ? `wrote ${final} (${TOTAL.toFixed(1)}s)` : 'audio mix failed')
