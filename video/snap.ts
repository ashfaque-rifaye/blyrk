// `npx tsx snap.ts <url-or-file> <out.png> [width] [height]`: render a page to PNG with local Chrome/Edge.
import puppeteer from 'puppeteer-core'
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

export const BROWSER = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(p => p && existsSync(p))!

export async function snap(target: string, out: string, width = 1920, height = 1080) {
  const url = /^https?:|^file:/.test(target) ? target : pathToFileURL(resolve(target.split('?')[0])).href + (target.includes('?') ? '?' + target.split('?')[1] : '')
  const browser = await puppeteer.launch({ executablePath: BROWSER, headless: true, args: ['--hide-scrollbars'] })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width, height, deviceScaleFactor: 1 })
    await page.goto(url, { waitUntil: 'networkidle0' })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: out as `${string}.png` })
  } finally {
    await browser.close()
  }
}

if (process.argv[1]?.endsWith('snap.ts')) {
  const [target, out, w, h] = process.argv.slice(2)
  await snap(target, out, Number(w ?? 1920), Number(h ?? 1080))
  console.log('wrote', out)
}
