// `npx tsx capture-connect.ts`: record the real setup flow for the film. The Connect page
// (server :8790) at ~4 fps, 3200x1800, while a fresh Even Hub simulator launches the plugin
// (app :5173) and the page tests Binance Spot Testnet, Telegram and Notion live.
// Writes assets/session/connect/{page/, frames/, page.json, frames.json, steps.json}.
// Keys are never typed: the page uses what is saved on the server and shows masked hints.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import puppeteer from 'puppeteer-core'
import { BROWSER } from './snap.ts'

const SIM = 'http://127.0.0.1:9898'
const API = 'http://127.0.0.1:8790'
const OUT = resolve('assets/session/connect')
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const status = () => fetch(`${API}/api/connect/status`).then(r => r.json())

rmSync(OUT, { recursive: true, force: true })
mkdirSync(join(OUT, 'page'), { recursive: true })
mkdirSync(join(OUT, 'frames'), { recursive: true })

// Start from "not connected": no simulator running, and its last hello has expired.
spawnSync('taskkill', ['/IM', 'evenhub-simulator.exe', '/F'], { stdio: 'ignore' })
for (let i = 0; i < 40 && (await status()).glasses.connected; i++) await sleep(1000)

const browser = await puppeteer.launch({ executablePath: BROWSER, headless: true, args: ['--hide-scrollbars', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] })
const page = await browser.newPage()
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 2 })
await page.goto(`${API}/connect/`, { waitUntil: 'networkidle2' })
await page.evaluate(() => document.fonts.ready)
// A visible pointer for the film (headless clicks have none).
await page.evaluate(() => {
  const c = document.createElement('div')
  c.id = 'cur'
  c.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M4 2l15 9.5-6.6 1.3 3.9 7.4-2.9 1.5-3.9-7.4L4 19z" fill="#fff" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/></svg>'
  Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: '99', pointerEvents: 'none', transform: 'translate(1200px, 860px)', transition: 'transform .7s cubic-bezier(.3,.7,.2,1)', filter: 'drop-shadow(0 3px 6px rgba(0,0,0,.6))' })
  document.body.appendChild(c)
})
const rects = await page.evaluate(() => Object.fromEntries(['s1', 's2', 's3', 's4', 'allset'].map(id => { const r = document.getElementById(id)!.getBoundingClientRect(); return [id, [r.x, r.y, r.width, r.height]] })))

const t0 = Date.now()
const now = () => (Date.now() - t0) / 1000
const steps: Record<string, number> = {}
const mark = (k: string) => { steps[k] = now(); console.log(`[connect ${now().toFixed(1).padStart(5)}s] ${k}`) }
const pageFrames: { t: number; file: string }[] = []
const lensFrames: { t: number; file: string }[] = []
let running = true
let simUp = false

void (async () => {
  let i = 0
  while (running) {
    const ts = Date.now()
    const file = `f${String(i++).padStart(5, '0')}.jpg`
    try {
      await page.screenshot({ path: join(OUT, 'page', file) as `${string}.jpg`, type: 'jpeg', quality: 88 })
      pageFrames.push({ t: (ts - t0) / 1000, file })
    } catch { /* skip */ }
    await sleep(Math.max(0, 240 - (Date.now() - ts)))
  }
})()
void (async () => {
  let i = 0
  while (running) {
    const ts = Date.now()
    if (simUp) {
      try {
        const r = await fetch(`${SIM}/api/screenshot/glasses`)
        if (r.ok) {
          const file = `f${String(i++).padStart(5, '0')}.png`
          writeFileSync(join(OUT, 'frames', file), Buffer.from(await r.arrayBuffer()))
          lensFrames.push({ t: (ts - t0) / 1000, file })
        }
      } catch { /* skip */ }
    }
    await sleep(Math.max(0, 125 - (Date.now() - ts)))
  }
})()

async function clickWithPointer(sel: string) {
  const box = await page.evaluate(s => { const r = document.querySelector(s)!.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }, sel)
  await page.evaluate(([x, y]) => (document.getElementById('cur')!.style.transform = `translate(${x - 6}px, ${y - 4}px)`), box)
  await sleep(800)
  // DOM click: a CDP mouse click can be dropped while a screenshot is in flight.
  await page.$eval(sel, el => (el as HTMLElement).click())
}
const waitOk = async (sel: string) => { await page.waitForSelector(`${sel}.ok, ${sel}.err`, { timeout: 30000 }); if (await page.$(`${sel}.err`)) throw new Error(`${sel} failed: ${await page.$eval(sel, e => e.textContent)}`) }

mark('load')
await sleep(2200)
// 1. The plugin launches on the (simulated) G2.
mark('simLaunch')
const sim = spawn('evenhub-simulator', ['"http://localhost:5173/?intro=skip"', '--automation-port', '9898'], { shell: true, stdio: 'ignore' })
for (let i = 0; i < 60; i++) {
  if ((await fetch(`${SIM}/api/ping`).then(r => r.text()).catch(() => '')) === 'pong') break
  await sleep(250)
}
simUp = true
await page.waitForSelector('#r1.ok', { timeout: 30000 })
mark('glassesOk')
await sleep(1600)
// 2â€“4. Each account is tested live.
mark('binanceClick')
await clickWithPointer('#bGo')
await waitOk('#r2')
mark('binanceOk')
await sleep(1000)
mark('telegramClick')
await clickWithPointer('#tTest')
await waitOk('#r3')
mark('telegramOk')
await sleep(1000)
mark('notionClick')
await clickWithPointer('#nGo')
await waitOk('#r4')
mark('notionOk')
await page.evaluate(() => (document.getElementById('cur')!.style.transform = 'translate(1500px, 960px)'))
await sleep(4000)
mark('end')
running = false
await sleep(600)
writeFileSync(join(OUT, 'page.json'), JSON.stringify(pageFrames))
writeFileSync(join(OUT, 'frames.json'), JSON.stringify(lensFrames))
writeFileSync(join(OUT, 'steps.json'), JSON.stringify({ ...steps, rects, viewport: [1600, 900] }))
await browser.close()
void sim
spawnSync('taskkill', ['/IM', 'evenhub-simulator.exe', '/F'], { stdio: 'ignore' })
console.log(`saved ${pageFrames.length} page frames, ${lensFrames.length} lens frames -> ${OUT}`)
process.exit(0)
