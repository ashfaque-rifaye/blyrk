import puppeteer from 'puppeteer-core'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { BROWSER } from './snap.ts'
const [file, out, qs = ''] = process.argv.slice(2)
const b = await puppeteer.launch({ executablePath: BROWSER, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--allow-file-access-from-files'] })
const p = await b.newPage(); await p.setViewport({ width: 1920, height: 1080 })
p.on('console', m => console.log('page:', m.text())); p.on('pageerror', e => console.log('pageerror:', e.message))
await p.goto(pathToFileURL(resolve(file)).href + qs, { waitUntil: 'networkidle0' })
await p.waitForFunction(() => document.title === 'ready', { timeout: 20000 })
await p.screenshot({ path: out as `${string}.png` }); await b.close(); console.log('wrote', out)
