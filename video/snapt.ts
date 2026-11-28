// transparent-background snapshot: npx tsx snapt.ts <html> <out.png> <w> <h>
import puppeteer from 'puppeteer-core'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { BROWSER } from './snap.ts'
const [f, out, w, h] = process.argv.slice(2)
const b = await puppeteer.launch({ executablePath: BROWSER, headless: true })
const p = await b.newPage(); await p.setViewport({ width: Number(w), height: Number(h) })
await p.goto(pathToFileURL(resolve(f)).href, { waitUntil: 'networkidle0' })
await p.screenshot({ path: out as `${string}.png`, omitBackground: true }); await b.close()
