// `npx tsx capture.ts [scenario]` — drive a real Blyrk session in the Even Hub
// simulator and record (1) the lens framebuffer at ~8 fps and (2) every server
// event, both stamped on one clock. The stage renderer builds the video from it.
//
// Prereqs: server :8790, app :5173, simulator with --automation-port 9898,
// intro already seen (the app opens on the scenario picker after the splash).
import { mkdirSync, rmSync, writeFileSync, utimesSync } from 'node:fs'
import { join, resolve } from 'node:path'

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
    if (!e.signal.trigger && e.signal.action) setTimeout(() => press('click'), 2600)
  }
  if (e.type === 'trade') log(`trade ${e.trade.side} ${e.trade.qty} @ ${Math.round(e.trade.price)}`)
  if (e.type === 'recap') log('recap')
}

async function main() {
  rmSync(OUT, { recursive: true, force: true })
  mkdirSync(FRAMES, { recursive: true })
  await post(`${API}/api/session/end`).catch(() => {})
  await post(`${API}/api/scenario`, { id: scenario })
  void recordEvents()
  void recordFrames()

  log('reload app -> splash')
  const main = resolve('../app/src/main.ts')
  utimesSync(main, new Date(), new Date())
  await sleep(5200) // splash + picker settles

  log('arm a word trigger by voice (typed)')
  const armText: Record<string, string> = {
    fomc: 'If they say the labor market is weakening, sell a quarter',
    cpi: 'If they say the trend is still lower, buy back half',
    devcall: 'If they say the original date could hold, buy back half',
    desk: 'If they mention a perpetual futures listing, buy back half',
  }
  await say(armText[scenario] ?? armText.fomc)
  await sleep(4200)

  const idx = ['fomc', 'cpi', 'devcall', 'desk'].indexOf(scenario) + 1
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
      if (sinceLast > 6.5 && !ended) {
        ended = true
        log('double-tap: end session')
        await press('double_click')
      }
    }
    if (events.some(x => x.e.type === 'recap')) break
    if (now() > 240) throw new Error('capture timed out')
  }
  await sleep(9000) // hold on the recap
  running = false
  await sleep(300)
  writeFileSync(join(OUT, 'events.json'), JSON.stringify(events))
  writeFileSync(join(OUT, 'frames.json'), JSON.stringify(frames))
  log(`saved ${frames.length} frames, ${events.length} events -> ${OUT}`)
  process.exit(0)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
