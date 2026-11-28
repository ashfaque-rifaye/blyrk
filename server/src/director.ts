// `npm run demo` — drives the full Blyrk demo in the Even Hub simulator, on cue,
// so a screen recording is the same every time. Optionally records the glasses
// display to an MP4 (needs ffmpeg on PATH).
//
// Prereqs: server (npm run dev), app (cd app && npm run dev), and
//   evenhub-simulator http://localhost:5173 --automation-port 9898
//
// Usage: npm run demo [-- --record out/demo.mp4] [--live-voice]
//   --live-voice  skip the typed voice steps; you hold and speak them yourself
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'

const SIM = process.env.SIM_URL ?? 'http://127.0.0.1:9898'
const API = process.env.API_URL ?? `http://127.0.0.1:${process.env.PORT ?? 8790}`
const args = process.argv.slice(2)
const recordTo = args.includes('--record') ? resolve(args[args.indexOf('--record') + 1] ?? 'out/demo.mp4') : null
const liveVoice = args.includes('--live-voice')

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const post = (url: string, body?: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }).then(r => r.json())
const press = (action: string) => post(`${SIM}/api/input`, { action })
const say = (text: string) => post(`${API}/api/command/text`, { text })
const state = () => fetch(`${API}/api/state`).then(r => r.json()) as Promise<{ status: string; clock: number }>
const log = (m: string) => console.log(`[demo ${new Date().toISOString().slice(11, 19)}] ${m}`)

// --- optional recording of the glasses framebuffer -------------------------
const frameDir = recordTo ? join(resolve('out'), 'frames') : ''
let frame = 0
let recording = false
async function recorder() {
  while (recording) {
    const t0 = Date.now()
    try {
      const r = await fetch(`${SIM}/api/screenshot/glasses`)
      writeFileSync(join(frameDir, `f${String(frame++).padStart(5, '0')}.png`), Buffer.from(await r.arrayBuffer()))
    } catch {
      /* skip a frame */
    }
    await sleep(Math.max(0, 250 - (Date.now() - t0))) // ~4 fps
  }
}

async function waitClock(sec: number) {
  for (;;) {
    const s = await state()
    if (s.status === 'live' && s.clock >= sec) return
    await sleep(200)
  }
}

async function main() {
  if ((await fetch(`${SIM}/api/ping`).then(r => r.text()).catch(() => '')) !== 'pong') {
    throw new Error(`Simulator automation not reachable at ${SIM}. Start: evenhub-simulator http://localhost:5173 --automation-port 9898`)
  }
  await post(`${API}/api/session/end`).catch(() => {})
  await sleep(1500)

  if (recordTo) {
    rmSync(frameDir, { recursive: true, force: true })
    mkdirSync(frameDir, { recursive: true })
    recording = true
    void recorder()
  }

  log('Home: position, price, playbook trigger armed')
  await sleep(4000)

  log('Arm a word trigger by voice')
  if (liveVoice) {
    log('  >>> HOLD and say: "If they say the labor market is weakening, sell a quarter" (you have 10s)')
    await sleep(10000)
  } else await say('If they say the labor market is weakening, sell a quarter')
  await sleep(4500)

  log('Tap: start listening to the event')
  await press('click')

  log('00:20  playbook trigger "rules out a December cut" fires and auto-sells in 3s')
  await waitClock(28)

  log('00:42  dovish signal (QT ends) -> tap to re-add')
  await waitClock(45)
  await press('click')
  await sleep(4000)

  log('Voice note')
  if (liveVoice) {
    log('  >>> HOLD and say: "Note: liquidity tone is the real story today" (8s)')
    await sleep(8000)
  } else await say('Note: liquidity tone is the real story today')

  log('01:03  voice-armed trigger fires on the labor-market line')
  await waitClock(72)

  log('Double-tap: end session -> recap, Notion page, Telegram summary')
  await press('double_click')
  await sleep(15000)

  recording = false
  await sleep(400)
  if (recordTo) {
    mkdirSync(resolve(recordTo, '..'), { recursive: true })
    log(`Rendering ${frame} frames to ${recordTo}`)
    const r = spawnSync(
      'ffmpeg',
      [
        '-y', '-loglevel', 'error', '-framerate', '4', '-i', join(frameDir, 'f%05d.png'),
        // Glasses frames are green on transparent: put them on black, scale 2x crisp.
        '-filter_complex', 'color=black:s=576x288[bg];[bg][0:v]overlay=shortest=1,scale=1152:576:flags=neighbor,format=yuv420p',
        '-r', '24', recordTo,
      ],
      { stdio: 'inherit' },
    )
    if (r.status !== 0) log('ffmpeg failed (is it on PATH?)')
  }
  log('Done.')
}

main().catch(err => {
  recording = false
  console.error(err.message)
  process.exit(1)
})
