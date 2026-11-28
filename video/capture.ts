// `npx tsx capture.ts [scenario]` — drive a real Blyrk session in the Even Hub
// simulator and record (1) the lens framebuffer at ~8 fps and (2) every server
// event, both stamped on one clock. The stage renderer builds the video from it.
//
// Prereqs: server :8790, app :5173, simulator with --automation-port 9898,
// intro already seen (the app opens on the scenario picker after the splash).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import puppeteer, { type Page } from 'puppeteer-core'
import { BROWSER } from './snap.ts'

const SIM = 'http://127.0.0.1:9898'
const API = 'http://127.0.0.1:8790'
const scenario = process.argv[2] ?? 'fomc'
const OUT = resolve('assets/session', scenario)
const FRAMES = join(OUT, 'frames')

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const post = (url: string, body?: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }).then(r => r.json())
const press = (action: string) => post(`${SIM}/api/input`, { action })
const say = (text: string) => post(`${API}/api/command/text`, { text })

const t0 = Date.now()
const now = () => (Date.now() - t0) / 1000
const events: { t: number; e: any }[] = []
const frames: { t: number; file: string }[] = []
const surfaces: Record<string, { t: number; file: string }[]> = { desk: [], phone: [], analytics: [], companion: [] }
let running = true
const log = (m: string) => console.log(`[capture ${now().toFixed(1).padStart(5)}s] ${m}`)

async function recordFrames() {
  let i = 0
  while (running) {
    const ts = Date.now()
    try {
      const r = await fetch(`${SIM}/api/screenshot/glasses`)
      const file = `f${String(i++).padStart(5, '0')}.png`
      writeFileSync(join(FRAMES, file), Buffer.from(await r.arrayBuffer()))
      frames.push({ t: (ts - t0) / 1000, file })
    } catch {
      /* skip */
    }
    await sleep(Math.max(0, 125 - (Date.now() - ts)))
  }
}

/** Record the web console (desktop) and the Even-app companion view (phone) at ~3 fps. */
async function recordSurfaces() {
  // One browser per surface: a background tab in a shared browser gets throttled.
  const ARGS = ['--hide-scrollbars', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows']
  const browsers: Awaited<ReturnType<typeof puppeteer.launch>>[] = []
  const open = async (name: string, url: string, w: number, h: number, scale: number) => {
    const browser = await puppeteer.launch({ executablePath: BROWSER, headless: true, args: ARGS })
    browsers.push(browser)
    const page = await browser.newPage()
    await page.setViewport({ width: w, height: h, deviceScaleFactor: scale })
    await page.goto(url, { waitUntil: 'networkidle2' })
    mkdirSync(join(OUT, name), { recursive: true })
    return page
  }
  const desk = await open('desk', `${API}/console/`, 1600, 1000, 1)
  const phone = await open('phone', `${API}/console/?embed=1`, 390, 844, 2)
  const analytics = await open('analytics', `${API}/console/`, 1600, 900, 1)
  // The Blyrk page inside the Even Realities phone app (read-only here: its POSTs are blocked so it never trades).
  const companionPage = await open('companion', 'about:blank', 390, 844, 2)
  await companionPage.setRequestInterception(true)
  companionPage.on('request', r => (r.method() === 'POST' ? r.abort() : r.continue()))
  await companionPage.goto('http://localhost:5173/?intro=skip', { waitUntil: 'networkidle2' })
  let i = 0
  const shoot = async (name: string, page: Page) => {
    const file = `f${String(i).padStart(5, '0')}.jpg`
    await page.screenshot({ path: join(OUT, name, file) as `${string}.jpg`, type: 'jpeg', quality: 85 })
    surfaces[name].push({ t: now(), file })
  }
  while (running) {
    const ts = Date.now()
    // The phone view follows the action: activity tab once trades start.
    if (events.some(x => x.e.type === 'trade') && i % 30 === 0) await phone.evaluate(() => (document.querySelector('[data-go="audit"]') as HTMLElement)?.click()).catch(() => {})
    if (i % 15 === 0) await analytics.evaluate(() => document.querySelector('.analytics')?.scrollIntoView({ block: 'start' })).catch(() => {})
    await Promise.all([shoot('desk', desk), shoot('phone', phone), shoot('analytics', analytics), shoot('companion', companionPage)]).catch(() => {})
    i++
    await sleep(Math.max(0, 330 - (Date.now() - ts)))
  }
  await Promise.all(browsers.map(b => b.close()))
}

async function recordEvents() {
  const res = await fetch(`${API}/api/stream`)
  const reader = res.body!.getReader()
  const dec = new TextDecoder()
  let buf = ''
  while (running) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let k: number
    while ((k = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, k)
      buf = buf.slice(k + 2)
      const line = chunk.split('\n').find(l => l.startsWith('data: '))
      if (!line) continue
      const e = JSON.parse(line.slice(6))
      events.push({ t: now(), e })
      onEvent(e)
    }
  }
  reader.cancel().catch(() => {})
}

// Scripted reactions to what happens live.
let signals = 0
let ended = false
function onEvent(e: any) {
  if (e.type === 'signal') {
    signals++
    log(`signal ${signals}: ${e.signal.direction} ${e.signal.headline}${e.signal.trigger ? ' [TRIGGER]' : ''}`)
    // Triggers auto-execute on the lens; tap the first plain signal that offers an action.
    // (Earnings: the wearer lets the bounce signal pass; a tap would land on the fill screen's undo.)
    if (!e.signal.trigger && e.signal.action && scenario !== 'earnings') setTimeout(() => press('click'), 2600)
  }
  if (e.type === 'trade') log(`trade ${e.trade.side} ${e.trade.qty} @ ${Math.round(e.trade.price)}`)
  if (e.type === 'recap') log('recap')
}

async function main() {
  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(FRAMES, { recursive: true })
  await post(`${API}/api/session/end`).catch(() => {})
  await post(`${API}/api/scenario`, { id: scenario })
  // Start clean: drop voice triggers left over from earlier runs.
  const old = await fetch(`${API}/api/triggers`).then(r => r.json())
  for (const t of old.triggers ?? []) if (t.source === 'voice') await fetch(`${API}/api/triggers/${t.id}`, { method: 'DELETE' })
  void recordEvents()
  void recordFrames()
  void recordSurfaces()

  // A fresh simulator per capture: hot reloads leave its event bridge attached
  // to the old page. It opens on the Blyrk splash, then the scenario picker.
  // A simulator left over from an earlier run would still own port 9898 and swallow our input.
  spawnSync('taskkill', ['/IM', 'evenhub-simulator.exe', '/F'], { stdio: 'ignore' })
  await sleep(800)
  log('launch simulator -> splash')
  const sim = spawn('evenhub-simulator', ['"http://localhost:5173/?intro=skip"', '--automation-port', '9898'], { shell: true, stdio: 'ignore' })
  for (let i = 0; i < 60; i++) {
    if ((await fetch(`${SIM}/api/ping`).then(r => r.text()).catch(() => '')) === 'pong') break
    await sleep(250)
  }
  await sleep(5600) // splash + picker settles

  if (scenario === 'ticker') {
    // Ticker lens: analysis on real market data, then orders on options and futures, all by voice.
    log('voice: analyze Nvidia')
    await say('Analyze Nvidia')
    await sleep(11000)
    log('voice: buy two puts')
    await say('Buy two Nvidia puts, one forty five strike, expiring next Friday')
    await sleep(5500)
    log('ring press: confirm')
    await press('click')
    await sleep(7000)
    log('voice: short a micro Nasdaq future')
    await say('Short one micro Nasdaq future')
    await sleep(5000)
    await press('click')
    await sleep(8000)
    running = false
    await sleep(1500)
    writeFileSync(join(OUT, 'events.json'), JSON.stringify(events))
    writeFileSync(join(OUT, 'frames.json'), JSON.stringify(frames))
    writeFileSync(join(OUT, 'surfaces.json'), JSON.stringify(surfaces))
    spawn('taskkill', ['/PID', String(sim.pid), '/T', '/F'], { shell: true, stdio: 'ignore' })
    log(`saved ${frames.length} frames, ${events.length} events -> ${OUT}`)
    process.exit(0)
  }

  log('arm a word trigger by voice (typed)')
  const armText: Record<string, string> = {
    fomc: 'If they say the labor market is weakening, sell a quarter',
    cpi: 'If they say the trend is still lower, buy back half',
    devcall: 'If they say the original date could hold, buy back half',
    desk: 'If they mention a perpetual futures listing, buy back half',
    earnings: 'If they mention negative cash flow or drawing on credit, sell another quarter',
    repo: 'If they cut the repo rate, buy a quarter',
  }
  await say(armText[scenario] ?? armText.fomc)
  await sleep(4200)

  const idx = ['fomc', 'cpi', 'devcall', 'desk', 'earnings', 'repo'].indexOf(scenario) + 1
  log(`picker: select item ${idx}`)
  for (let i = 0; i < idx; i++) {
    await press('down')
    await sleep(450)
  }
  await sleep(600)
  await press('click')

  // Wait for the script to finish, then end the session.
  for (;;) {
    await sleep(500)
    const s = await fetch(`${API}/api/state`).then(r => r.json())
    const lastAt = events.filter(x => x.e.type === 'caption').length
    if (s.status === 'live' && s.clock > 8 && lastAt > 0) {
      const script = events.filter(x => x.e.type === 'caption')
      const sinceLast = now() - script[script.length - 1].t
      if (sinceLast > 9.5 && !ended) {
        ended = true
        log('double-tap: end session')
        await press('double_click')
      }
    }
    if (events.some(x => x.e.type === 'recap')) break
    if (now() > 240) throw new Error('capture timed out')
  }
  await sleep(14000) // hold on the recap (Notion + Telegram finish)
  running = false
  await sleep(1500)
  writeFileSync(join(OUT, 'events.json'), JSON.stringify(events))
  writeFileSync(join(OUT, 'frames.json'), JSON.stringify(frames))
  writeFileSync(join(OUT, 'surfaces.json'), JSON.stringify(surfaces))
  spawn('taskkill', ['/PID', String(sim.pid), '/T', '/F'], { shell: true, stdio: 'ignore' })
  log(`saved ${frames.length} frames, ${events.length} events -> ${OUT}`)
  process.exit(0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
