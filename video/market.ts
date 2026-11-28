// `npx tsx market.ts`: screenshot public market pages (real context for the film's
// intro). Cookie banners are dismissed with the most privacy-preserving choice.
import puppeteer from 'puppeteer-core'
import { BROWSER } from './snap.ts'
const PAGES: [string, string][] = [
  ['tradingview', 'https://www.tradingview.com/symbols/BTCUSD/'],
  ['yahoo-earnings', 'https://finance.yahoo.com/calendar/earnings'],
  ['yahoo-markets', 'https://finance.yahoo.com/markets/'],
  ['cnn-markets', 'https://edition.cnn.com/markets'],
  ['cnn-feargreed', 'https://edition.cnn.com/markets/fear-and-greed'],
]
const only = process.argv[2]
const b = await puppeteer.launch({ executablePath: BROWSER, headless: true, args: ['--hide-scrollbars', '--lang=en-US'] })
for (const [name, url] of PAGES.filter(p => !only || p[0] === only)) {
  const p = await b.newPage()
  await p.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36')
  await p.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 1.5 })
  try {
    await p.goto(url, { waitUntil: 'networkidle2', timeout: 45000 }).catch(() => {})
    await new Promise(r => setTimeout(r, 4000))
    // Decline / reject non-essential cookies where offered.
    await p.evaluate(() => {
      const want = /reject all|reject|decline|necessary only|only necessary|no, thanks|close/i
      for (const el of Array.from(document.querySelectorAll('button, a[role=button]')) as HTMLElement[]) {
        if (want.test(el.innerText?.trim() ?? '') && el.offsetParent) { el.click(); break }
      }
    }).catch(() => {})
    await p.keyboard.press('Escape').catch(() => {})
    // Strip ads, promo dialogs and sticky banners so only market data is in frame.
    await p.addStyleTag({ content: `iframe, [id^="ad-"], [id*="-ad-"], [id^="google_ads"], [class*="ad-slot"], [class*="adSlot"], [class*="ad-feedback"], [class*="ad_"], [class*="-ad "], [data-testid*="ad"], [class*="advert"], [aria-label*="dvert"], [role="dialog"], [class*="dialog"], [class*="overlap-manager"], [class*="toast"], [class*="banner"], .gam-placeholder, [class*="sdaContainer"], [class*="darla"] { display: none !important; }` }).catch(() => {})
    await new Promise(r => setTimeout(r, 2500))
    await p.screenshot({ path: `assets/market/${name}.png` })
    console.log('ok', name, await p.title())
  } catch (e) {
    console.log('fail', name, (e as Error).message)
  }
  await p.close()
}
await b.close()
