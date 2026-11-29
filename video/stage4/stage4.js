// Stage 4: green-on-black film with kinetic beats, lens pills and chips. window.renderAt(t) draws one deterministic frame
// from window.DATA (built by render3.ts). Real G2 lens captures are composited
// over first-person scenes as if seen through the glasses; real console, phone,
// Telegram and Notion captures show the sync; an architecture diagram closes.
const $ = id => document.getElementById(id)
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const ease = x => (x = clamp(x), x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const easeOut = x => 1 - Math.pow(1 - clamp(x), 3)
const ramp = (t, a, d = 0.45) => ease((t - a) / d)
const win = (t, a, b, f = 0.4) => Math.min(ramp(t, a, f), 1 - ramp(t, b - f, f))
const lerp = (a, b, k) => a + (b - a) * k
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
function set(el, o, tf = '') {
  if (!el) return
  el.style.opacity = o
  el.style.transform = tf
  el.style.visibility = o <= 0.001 ? 'hidden' : 'visible'
}

let D, built = false
const imgs = new Map()
let pending = []
function img(src) {
  if (!imgs.has(src)) { const i = new Image(); i.src = src; imgs.set(src, i) }
  const i = imgs.get(src)
  pending.push(i)
  return i
}
const ready = async i => { if (!i.complete || !i.naturalWidth) await i.decode().catch(() => {}) }
function at(list, t) {
  let lo = 0, hi = list.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (list[m].t <= t) lo = m; else hi = m - 1 }
  return list[Math.max(0, lo)]
}
const sessT = (t, sc) => sc.sess.a + clamp((t - sc.start) / (sc.end - sc.start)) * (sc.sess.b - sc.sess.a)
const lensSrc = (sc, st) => { const s = D.sessions[sc]; return s.base + 'frames/' + at(s.frames, st).file }
const surfSrc = (sc, name, st) => { const s = D.sessions[sc]; return s.base + name + (sc === 'earnings' ? D.surfSuffix ?? '' : '') + '/' + at(s.surfaces[name], st).file }
function setImg(el, src) { const i = img(src); if (el.getAttribute('src') !== src) el.setAttribute('src', src); return i }

// When in the voice-over a phrase is spoken (character-proportional estimate).
function tw(sc, phrase) {
  if (!sc.vo) return sc.start
  const i = sc.vo.text.indexOf(phrase)
  return sc.vo.start + (Math.max(0, i) / sc.vo.text.length) * sc.vo.dur
}
function sentences(sc) {
  if (!sc.vo) return []
  const parts = sc.vo.text.match(/[^.!?]+[.!?]+["”]?\s*/g) ?? [sc.vo.text]
  const total = parts.reduce((s, p) => s + p.length, 0)
  let acc = 0
  return parts.map(p => {
    const s = { text: p.trim(), at: sc.vo.start + (acc / total) * sc.vo.dur }
    acc += p.length
    s.end = sc.vo.start + (acc / total) * sc.vo.dur
    return s
  })
}

// ------------------------------------------------------------ build once
const CHAPTER = {
  intro: '00 · WORDS MOVE MARKETS', what: '01 · WHAT BLYRK IS', maya: '02 · MEET MAYA', ring: '03 · THE R1 RING', setup: '04 · SETUP · ONE MINUTE',
  cmd1: '05 · STOCKS · Q4 EARNINGS CALL', earn2: '05 · STOCKS · Q4 EARNINGS CALL', 'live-e1': '05 · STOCKS · Q4 EARNINGS CALL', earn3: '05 · STOCKS · Q4 EARNINGS CALL',
  'live-e2': '05 · STOCKS · Q4 EARNINGS CALL', earn4: '05 · STOCKS · Q4 EARNINGS CALL', earn5: '05 · STOCKS · Q4 EARNINGS CALL',
  analytics: '06 · ANALYTICS', cmd2: '07 · MACRO · REPO RATE', 'live-r1': '07 · MACRO · REPO RATE',
  crypto: '08 · CRYPTO · BINANCE', sync: '09 · IN SYNC EVERYWHERE', arch: '10 · HOW IT WORKS', outro: '11 · BLYRK',
  earn5: '05 · STOCKS · Q4 EARNINGS CALL', ana1: '07 · TICKER LENS · NVDA', cmd3: '07 · TICKER LENS · NVDA', ana2: '07 · TICKER LENS · NVDA', cmd4: '07 · OPTIONS · NVDA PUTS',
  ana3: '07 · OPTIONS · NVDA PUTS', cmd5: '07 · FUTURES · MICRO NASDAQ', fut: '07 · FUTURES · MICRO NASDAQ', 'repo-fill': '07 · MACRO · REPO RATE',
}
const PLACE = {
  earnings: 'CAFÉ · 4:02 PM · NORTHWIND SEMICONDUCTOR Q4 CALL · INSIDE THE G2',
  repo: 'MUMBAI · 10:00 AM · REPO RATE DECISION · INSIDE THE G2',
  fomc: 'OFFICE · FED PRESS CONFERENCE · BTC · INSIDE THE G2',
  ticker: 'DESK · NVDA · REAL MARKET DATA (CLOSE 11/27) · INSIDE THE G2',
}
const EMPH = ['lowering first quarter revenue guidance', 'free cash flow turned negative', 'reduce the policy repo rate by twenty five basis points']

function build() {
  $('brandIcon').src = D.img.icon
  // ---- intro
  const rows = []
  const words = D.words.join('   ·   ')
  for (let i = 0; i < 34; i++) rows.push(`<div class="mono" style="position:absolute;left:0;top:${i * 34}px;white-space:nowrap;font-size:21px;color:rgba(61,255,122,${0.12 + (i % 5) * 0.035})" id="wr${i}">${esc((words + '   ·   ' + words).slice((i * 137) % 400))}</div>`)
  $('L-intro').innerHTML = `
    <div id="iwall" class="abs" style="inset:-40px 0 0 0">${rows.join('')}</div>
    <div id="imkt" class="abs" style="inset:0;perspective:1600px">${D.market.map((m, i) => `<div class="panel" id="mk${i}" style="width:820px;left:0;top:0"><img src="${m}" style="filter:grayscale(1) sepia(1) hue-rotate(68deg) saturate(2.4) brightness(.8) contrast(1.1)"></div>`).join('')}</div>
    <div id="ihead" class="abs grot glow g" style="left:0;right:0;top:330px;text-align:center;font-size:132px;font-weight:700;letter-spacing:-.02em"></div>
    <div id="icount" class="abs mono glow g" style="left:0;right:0;top:500px;text-align:center;font-size:40px;letter-spacing:.3em"></div>
    <div class="kin" id="k0" style="top:210px">A FED <em>PRESS CONFERENCE.</em></div>
    <div class="kin" id="k1" style="top:360px">AN <em>EARNINGS CALL.</em></div>
    <div class="kin" id="k2" style="top:510px">A <em>RATE DECISION.</em></div>
    <div id="iquote" class="abs" style="left:310px;top:330px;width:1300px;padding:34px 40px;background:rgba(0,10,4,.92);border:1px solid rgba(255,93,108,.6);border-left:6px solid #ff5d6c;border-radius:14px">
      <div class="mono" style="font-size:18px;letter-spacing:.28em;color:#ff8a96">FED CHAIR · PRESS CONFERENCE · Q&amp;A</div>
      <div class="grot" style="font-size:58px;line-height:1.15;margin-top:12px;color:#fff">“${D.fomcQuote}”</div>
      <div class="mono" style="font-size:30px;margin-top:18px;color:#ff5d6c">BTC ▼1.4% before the next question</div>
    </div>
    <div id="istamp" class="abs mono" style="left:0;right:0;top:640px;text-align:center"><span style="display:inline-block;font-size:64px;font-weight:800;color:#ff5d6c;border:6px solid #ff5d6c;padding:8px 30px;border-radius:10px;letter-spacing:.12em;transform:rotate(-4deg)">PRICED IN</span><div style="margin-top:22px;font-size:24px;color:#9fb3a8;letter-spacing:.14em">YOU · unlocking phone · opening app · finding ticker · 00:07</div></div>
    <div id="iglass" class="abs" style="inset:0;background-size:cover;background-position:center;background-image:url(${D.img.glasses})"></div>
    <div id="ilogo" class="abs" style="left:0;right:0;top:300px;text-align:center">
      <img src="${D.img.icon}" style="width:220px;height:220px;border-radius:50px;box-shadow:0 0 120px rgba(61,255,122,.55)">
      <div class="grot glow g" style="font-size:150px;font-weight:700;letter-spacing:.18em;margin-top:26px">BLYRK</div>
      <div id="itag" class="mono" style="font-size:30px;letter-spacing:.08em;color:#dfffe9;margin-top:8px">Limit orders fire on price. <span class="g">Blyrk fires on words.</span></div>
    </div>`
  // ---- what
  $('L-what').innerHTML = `
    <div id="wbg" class="abs" style="inset:-30px;background-size:cover;background-position:center;background-image:url(${D.img.glasses})"></div>
    <div class="abs" style="inset:0;background:linear-gradient(90deg,rgba(0,0,0,.92) 0%,rgba(0,0,0,.55) 45%,rgba(0,0,0,.2) 100%)"></div>
    <div id="wtitle" class="abs" style="left:80px;top:150px"><div class="cap">EVEN REALITIES G2 · R1</div><div class="grot" style="font-size:76px;font-weight:700;margin-top:14px;line-height:1.05">Live captions,<br><span class="g glow">on the lens.</span></div></div>
    ${['LIVE CAPTIONS|the call you are already listening to', 'THE EXACT QUOTE|word for word, who said it', 'THE MOVE SINCE|price change since the words', 'ONE ACTION|tap the ring, or let a rule fire'].map((c, i) => `<div class="callout" id="wc${i}" style="left:80px;top:${420 + i * 104}px">${c.split('|')[0]}<small>${c.split('|')[1]}</small></div>`).join('')}
    <div class="panel" id="winset" style="left:1060px;top:520px;width:760px;height:380px;background:#000;border-color:rgba(61,255,122,.5)"><img id="wlens" style="width:720px;height:360px;margin:10px 20px;image-rendering:pixelated;mix-blend-mode:screen;filter:drop-shadow(0 0 6px rgba(61,255,122,.8))"><div class="cap" style="left:22px;top:-2px;font-size:13px;color:#7d958a">WHAT THE LENS SHOWS · 576×288 · REAL CAPTURE</div></div>
    <div id="wno" class="abs grot" style="left:1060px;top:420px;font-size:44px;font-weight:700;color:#fff">No phone. <span class="g">No charts.</span></div>
    <div class="callout" id="wv0" style="left:1060px;top:150px;width:780px;border-color:rgba(255,255,255,.35);border-left-color:#fff;color:#fff">EVEN AI<small>Answers when you ask.</small></div>
    <div class="callout" id="wv1" style="left:1060px;top:262px;width:780px">BLYRK<small>Listens when you can't, and acts on your rules.</small></div>`
  // ---- maya
  $('L-maya').innerHTML = `
    <div id="mbg" class="abs" style="inset:-30px;background-size:cover;background-position:60% center;background-image:url(${D.img.maya})"></div>
    <div class="abs" style="inset:0;background:linear-gradient(90deg,rgba(0,0,0,.85) 0%,rgba(0,0,0,.25) 50%,transparent 100%)"></div>
    <div id="mcard" class="abs" style="left:80px;top:170px;width:620px;padding:30px 34px;background:rgba(0,10,4,.86);border:1px solid rgba(61,255,122,.35);border-left:5px solid #3dff7a;border-radius:12px">
      <div class="cap" style="position:static">MEET</div>
      <div class="grot" style="font-size:96px;font-weight:700;line-height:1;margin-top:10px">Maya</div>
      <div style="font:500 24px/1.6 Inter;color:#dff5e7;margin-top:18px">Product designer, not a trader<br><span class="g mono" style="font-size:22px">LONG 60 × NWSC · Northwind Semiconductor</span><br>Earnings call starts at <b class="g">4:00 PM</b><br>She is getting a coffee.</div>
    </div>`
  // ---- ring
  $('L-ring').innerHTML = `
    <div id="rbg" class="abs" style="inset:-30px;background-size:cover;background-position:30% center;background-image:url(${D.img.ring})"></div>
    <div class="abs" style="inset:0;background:linear-gradient(270deg,rgba(0,0,0,.92) 0%,rgba(0,0,0,.6) 50%,rgba(0,0,0,.15) 100%)"></div>
    <div class="abs" style="left:1000px;top:150px"><div class="cap" style="position:static">EVEN REALITIES R1 · SMART RING</div><div class="grot" style="font-size:64px;font-weight:700;margin-top:12px">The ring is <span class="g glow">the remote.</span></div></div>
    ${[['PRESS', 'Act now · execute the order', '01'], ['SWIPE', 'Skip a signal · cancel a trigger', '02'], ['HOLD', 'Talk · orders, notes, new triggers', '03'], ['DOUBLE PRESS', 'Wrap up · journal to Notion', '04']].map((g, i) => `<div class="gest" id="rg${i}" style="left:${1000 + (i % 2) * 430}px;top:${330 + Math.floor(i / 2) * 200}px"><i>${g[2]}</i><b>${g[0]}</b><span>${g[1]}</span></div>`).join('')}`
  // ---- setup: the real Connect page, recorded while it connects for real
  if (D.setup) {
    $('L-setup').innerHTML = `
      <div class="abs" style="inset:0;background:radial-gradient(900px 600px at 30% 40%,rgba(61,255,122,.10),transparent 70%),#020403"></div>
      <div class="cap" style="left:60px;top:86px">SETUP · STEP BY STEP · REAL CAPTURE</div>
      <div class="panel" id="supanel" style="left:60px;top:140px;width:1200px;height:675px"><img id="suimg" style="position:absolute;left:0;top:0;width:1200px;height:675px;transform-origin:0 0"><div id="suhl" class="abs" style="border:3px solid #3dff7a;border-radius:10px;box-shadow:0 0 30px rgba(61,255,122,.6)"></div></div>
      <div class="panel" id="sulens" style="left:1310px;top:140px;width:560px;height:300px;background:#000"><img id="sulensimg" style="width:536px;height:268px;margin:22px 12px 0;image-rendering:pixelated;mix-blend-mode:screen;filter:drop-shadow(0 0 6px rgba(61,255,122,.8))"><div class="cap" style="left:14px;top:4px;font-size:12px;color:#7d958a">ON THE G2 · 576×288 · REAL CAPTURE</div><div id="sulenswait" class="abs mono" style="inset:0;display:grid;place-items:center;font-size:22px;color:#4b6155;letter-spacing:.2em">G2 · NOT CONNECTED</div></div>
      ${[['1', 'INSTALL ON THE G2', 'Scan the code in the Even Realities app'], ['2', 'BINANCE SPOT TESTNET', 'Signed read-only call · no order placed'], ['3', 'TELEGRAM', 'Test alert delivered to her chat'], ['4', 'NOTION', 'Journal page + 4 playbook rules']].map((r, i) => `<div class="srow" id="sr${i}" style="top:${470 + i * 96}px"><i>${r[0]}</i><b>${r[1]}</b><span>${r[2]}</span></div>`).join('')}`
  }
  // ---- POV rims: looking out through round panto lenses
  $('rims').innerHTML = `
    <defs>
      <filter id="soft"><feGaussianBlur stdDeviation="26"/></filter>
      <filter id="soft2"><feGaussianBlur stdDeviation="9"/></filter>
      <mask id="lensMask"><rect width="1920" height="1080" fill="white"/><g filter="url(#soft)"><ellipse cx="700" cy="540" rx="760" ry="600" fill="black"/><ellipse cx="1300" cy="540" rx="760" ry="600" fill="black"/></g></mask>
    </defs>
    <rect width="1920" height="1080" fill="#000" opacity=".9" mask="url(#lensMask)"/>
    <path d="M150 34 Q960 -10 1770 34" stroke="#070908" stroke-width="30" fill="none" filter="url(#soft2)" opacity=".8"/>
    <path d="M300 120 Q520 40 820 70" stroke="rgba(255,255,255,.06)" stroke-width="10" fill="none" filter="url(#soft2)"/>`
  // ---- analytics
  $('L-analytics').innerHTML = `
    <div class="abs" style="left:0;right:0;top:96px;text-align:center"><span class="cap" style="position:static">SESSION ANALYTICS · BLYRK CONSOLE · REAL CAPTURE</span></div>
    <div class="panel" id="apanel" style="left:200px;top:140px;width:1520px;height:855px"><img id="aimg" style="width:1520px"></div>
    <div class="box" id="ab0"></div><div class="box" id="ab1"></div><div class="box" id="ab2"></div>`
  // ---- sync
  const tiles = [
    ['companion', '01 · EVEN REALITIES APP · PHONE', 'phone'], ['desk', '02 · WEB CONSOLE', 'wide'], ['telegram', '03 · TELEGRAM ALERTS', 'card'],
    ['notion', '04 · NOTION JOURNAL', 'card'], ['audit', '05 · AUDIT TRAIL · SHA-256 CHAIN', 'phone'], ['lens', 'G2 LENS', 'lens'],
  ]
  $('L-sync').innerHTML = tiles.map(([id, label]) => `<div class="panel" id="sy-${id}" style="background:#030604"><img id="syi-${id}" style="width:100%;height:100%;object-fit:contain;object-position:top"><div class="cap" id="syl-${id}" style="left:18px;top:14px;font-size:15px;background:rgba(0,0,0,.75);padding:6px 10px;border-radius:6px">${label}</div></div>`).join('') +
    `<div id="syall" class="abs grot glow g" style="left:0;right:0;top:92px;text-align:center;font-size:40px;font-weight:700;letter-spacing:.2em">ALL IN SYNC</div>`
  // ---- architecture: staged lanes, notes, measured bars
  const lanes = [
    ['', 110, 'ON THE GLASSES · G2 + R1', [['g2mic', 'G2 microphone', '16 kHz PCM · hold to talk'], ['lens', 'Lens 576×288', 'text + image containers'], ['ring', 'R1 ring', 'press · swipe · hold']]],
    ['', 460, 'EVEN HUB PLUGIN · TYPESCRIPT', [['cards', 'Captions + cards', 'flicker-free text updates'], ['voice', 'Voice orders', 'orders · triggers · notes'], ['chart', 'Ticker lens', 'chart image + technicals']]],
    ['ai', 810, 'UNDERSTAND · VERTEX AI + CLAUDE', [['stt', 'Speech to text', 'Gemini 2.5 Flash-Lite'], ['llm', 'Meaning + triggers', 'Claude Haiku 5.5 · JSON'], ['read', 'Market read', 'live data → one line']]],
    ['code', 1160, 'DECIDE · PLAIN CODE', [['rules', 'Rules engine', 'sizes every order'], ['guard', 'Reflex Guard', 'size · pace · drift · loss'], ['price', 'Option pricing', 'Black-Scholes, live vol']]],
    ['', 1510, 'ACT + SYNC', [['bin', 'Binance Spot Testnet', 'crypto, signed orders'], ['paper', 'Paper broker', 'stocks · options · futures'], ['tg', 'Telegram · Notion', 'alerts · journal'], ['audit', 'Console · audit', 'SHA-256 hash chain']]],
  ]
  const bars = [['Market-moving lines caught', D.stats.signals, 22 / 24, 110, 735], ['Trigger paraphrases matched', D.stats.triggers, 1, 110, 810], ['Quote → verdict, median', D.stats.latency + ' s', 0.47, 1000, 735], ['AI cost per session', '≈ $0.002', 0.06, 1000, 810]]
  $('L-arch').innerHTML = `<div class="abs" style="left:110px;top:92px"><div class="grot" style="font-size:50px;font-weight:700">How Blyrk works</div><div style="font:500 20px Inter;color:#9fc4ad;margin-top:6px">One loop per spoken line · about ${D.stats.latency} s · keys never leave the server</div></div>
    ${lanes.map(([cls, x, h, cards], i) => `<div class="lane ${cls}" id="ln${i}" style="left:${x}px;${i === 4 ? 'height:470px' : ''}"><h4>${h}</h4>${cards.map(c => `<div class="card2" id="cd-${c[0]}"><b>${c[1]}</b><span>${c[2]}</span></div>`).join('')}</div>`).join('')}
    <svg class="abs" width="1920" height="1080" style="left:0;top:0;pointer-events:none"><g id="apk"></g>${[0, 1, 2, 3].map(i => `<path d="M${430 + i * 350} 430 L${460 + i * 350} 430" stroke="#3dff7a" stroke-width="3" marker-end="url(#ar)"/>`).join('')}<defs><marker id="ar" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#3dff7a"/></marker></defs></svg>
    <div class="note2" id="nt0" style="left:828px;top:596px;width:284px">Only text reaches the models.</div>
    <div class="note2" id="nt1" style="left:1178px;top:596px;width:284px">The model labels words. Code sizes orders.</div>
    <div class="abs mono" id="mtitle" style="left:110px;top:700px;font-size:15px;letter-spacing:.2em;color:#8fb59d">MEASURED, NOT GUESSED · npm run eval</div>
    ${bars.map(([l, v, f, x, y], i) => `<div class="bar" id="br${i}" style="left:${x}px;top:${y}px;width:800px"><div class="l">${l}</div><div class="v">${v}</div><div class="tr"><div class="f" id="bf${i}" style="width:0"></div></div></div>`).join('')}`
  D.archBars = bars
  // ---- outro
  $('L-outro').innerHTML = `
    <div id="owall" class="abs" style="inset:-40px 0 0 0">${rows.join('').replace(/id="wr/g, 'id="or')}</div>
    <div id="ohead" class="abs grot glow g" style="left:0;right:0;top:120px;text-align:center;font-size:96px;font-weight:700">Markets move on words.</div>
    ${[[D.stats.latency + ' s', 'median, quote → verdict'], [D.stats.signals, 'market-moving lines caught'], [D.stats.triggers, 'trigger paraphrases matched'], [D.stats.eHold, 'vs. holding · one earnings call']].map((s, i) => `<div class="stat" id="os${i}" style="left:${150 + (i % 2) * 1100}px;top:${330 + Math.floor(i / 2) * 230}px;width:520px"><div class="n">${esc(s[0])}</div><div class="l">${s[1]}</div></div>`).join('')}
    <div id="ologo" class="abs" style="left:0;right:0;top:250px;text-align:center">
      <img src="${D.img.icon}" style="width:200px;height:200px;border-radius:46px;box-shadow:0 0 120px rgba(61,255,122,.55)">
      <div class="grot glow g" style="font-size:140px;font-weight:700;letter-spacing:.18em;margin-top:20px">BLYRK</div>
      <div id="otag1" class="grot" style="font-size:46px;color:#dfffe9;margin-top:6px">Limit orders fire on price.</div>
      <div id="otag2" class="grot glow g" style="font-size:46px;font-weight:700">Blyrk fires on words.</div>
      <div id="ourl" class="mono" style="font-size:22px;color:#8fb59d;margin-top:30px;letter-spacing:.08em">github.com/ashfaque-rifaye/blyrk · built for Even Realities G2 + R1</div>
    </div>`
  built = true
}

// ------------------------------------------------------------ scene painters
function wall(prefix, t, o, speed = 40) {
  for (let i = 0; i < 34; i++) {
    const el = $(prefix + i)
    if (!el) continue
    el.style.transform = `translateX(${-((t * speed * (0.6 + (i % 4) * 0.25)) % 1400)}px)`
  }
}

function drawIntro(t, sc) {
  const L = sc.start
  const s = sentences(sc)
  const at = i => s[i]?.at ?? L + i * 1.6
  const tThou = at(3), tPriced = tw(sc, 'By the time'), tSo = at(5), tLogo = at(6)
  // kinetic stack: one line per spoken event type
  for (let i = 0; i < 3; i++) {
    const a = at(i) - 0.08
    set($('k' + i), win(t, a, tThou - 0.1, 0.25), `translateX(${(1 - easeOut((t - a) / 0.35)) * -80}px)`)
  }
  // market pages drift on the right while the events are named
  const mkO = win(t, L + 0.2, tThou + 0.3, 0.5)
  for (let i = 0; i < D.market.length; i++) {
    const k = (t - L) * 0.11 + i * 0.25
    const x = lerp(2000, 700, (k % 1)), y = 90 + (i % 4) * 230
    img(D.market[i])
    set($('mk' + i), mkO * 0.55, `translate(${x}px, ${y}px) rotateY(-30deg) rotateX(5deg) scale(.8)`)
  }
  // thousands of words, then the one sentence
  const wallO = win(t, tThou - 0.2, tSo, 0.4)
  set($('iwall'), wallO, `translateY(${-(t - L) * 14}px)`)
  wall('wr', (t - L) * (t > tThou ? 4 : 1), 1, 40)
  const head = $('ihead')
  head.textContent = 'THOUSANDS OF WORDS.'
  set(head, win(t, tThou - 0.1, tw(sc, 'one sentence') - 0.05, 0.25), `scale(${1 + 0.03 * (t - tThou)})`)
  const cnt = $('icount')
  cnt.textContent = `${Math.round(9000 * easeOut((t - tThou) / 1.2)).toLocaleString('en-US')} WORDS · 1 SENTENCE MATTERS`
  set(cnt, win(t, tThou, tw(sc, 'one sentence') - 0.05, 0.25))
  set($('iquote'), win(t, tw(sc, 'one sentence') - 0.1, tSo + 0.5), `translateY(${(1 - easeOut((t - tw(sc, 'one sentence')) / 0.5)) * 30}px)`)
  set($('istamp'), win(t, tw(sc, 'priced in') - 0.3, tSo + 0.5, 0.2), `scale(${1 + 0.4 * (1 - easeOut((t - tw(sc, 'priced in') + 0.3) / 0.25))})`)
  img(D.img.glasses)
  set($('iglass'), win(t, tSo + 0.35, tLogo + 0.2, 0.5), `scale(${1.02 + 0.06 * clamp((t - tSo) / 3)})`)
  set($('ilogo'), ramp(t, tLogo - 0.05, 0.25), `scale(${1 + 0.25 * (1 - easeOut((t - tLogo) / 0.35))})`)
  set($('itag'), ramp(t, tLogo + 0.6, 0.4))
  $('flash').style.opacity = 0.32 * (1 - clamp((t - tLogo) / 0.25)) * (t >= tLogo ? 1 : 0)
}

function drawWhat(t, sc) {
  img(D.img.glasses)
  set($('wbg'), 1, `scale(${1.05 + 0.05 * clamp((t - sc.start) / (sc.end - sc.start))}) translateX(${120 - 40 * clamp((t - sc.start) / (sc.end - sc.start))}px)`)
  set($('wtitle'), ramp(t, sc.start + 0.1))
  const keys = ['captions', 'exact quote', 'the move', 'one action']
  keys.forEach((k, i) => { const a = tw(sc, k) - 0.2; set($('wc' + i), ramp(t, a, 0.35), `translateX(${(1 - easeOut((t - a) / 0.4)) * -40}px)`) })
  const E = D.sessions.earnings
  // A real trigger card from the earnings capture
  const f = E.frames.find(x => x.t >= (D.trigCapT ?? 0)) ?? E.frames[0]
  setImg($('wlens'), E.base + 'frames/' + f.file)
  set($('winset'), ramp(t, tw(sc, 'exact quote') - 0.3, 0.5), `translateY(${(1 - easeOut((t - tw(sc, 'exact quote') + 0.3) / 0.5)) * 30}px)`)
  set($('wno'), ramp(t, tw(sc, 'one action') + 1.2, 0.3))
  // What Even AI does on its own vs. what Blyrk adds
  ;[tw(sc, 'Even AI'), tw(sc, 'Blyrk listens')].forEach((a, i) => set($('wv' + i), ramp(t, a - 0.15, 0.35), `translateX(${(1 - easeOut((t - a + 0.15) / 0.4)) * 40}px)`))
}

// Setup: film time -> capture time, pinned to the narration ("Scan", "Binance", ...).
function setupCapT(t, sc) {
  const s = D.setup.steps
  const k = [[sc.start, 0], [tw(sc, 'Scan') - 0.2, s.simLaunch - 0.8], [tw(sc, 'opens on the glasses'), s.glassesOk + 0.2], [tw(sc, 'Binance'), s.binanceClick],
    [tw(sc, 'Telegram'), s.telegramClick], [tw(sc, 'Notion'), s.notionClick], [tw(sc, 'tested live'), s.notionOk + 0.5], [sc.end, s.end]]
  for (let i = 1; i < k.length; i++) if (t <= k[i][0] || i === k.length - 1) {
    const [a, ca] = k[i - 1], [b, cb] = k[i]
    return ca + clamp((t - a) / Math.max(0.01, b - a)) * (cb - ca)
  }
}
function drawSetup(t, sc) {
  const S = D.setup, s = S.steps, c = setupCapT(t, sc)
  setImg($('suimg'), S.base + 'page/' + at(S.page, c).file)
  // camera: whole page, then each card as it is connected, then the whole page again
  const W = 1200, H = 675, k0 = W / s.viewport[0]
  const cam = r => { if (!r) return [1, 0, 0]; const z = Math.min(1.75, (W - 60) / (r[2] * k0)); return [z, W / 2 - (r[0] + r[2] / 2) * k0 * z, H / 2 - (r[1] + r[3] / 2) * k0 * z] }
  const keys = [[0, null], [s.simLaunch - 0.6, s.rects.s1], [s.binanceClick, s.rects.s2], [s.telegramClick, s.rects.s3], [s.notionClick, s.rects.s4], [s.notionOk + 0.7, null]]
  let i = 0
  while (i < keys.length - 1 && c >= keys[i + 1][0]) i++
  const from = cam(keys[Math.max(0, i - 1)][1]), to = cam(keys[i][1]), e = ease((c - keys[i][0]) / 0.7)
  const v = i === 0 ? to : from.map((x, j) => lerp(x, to[j], e))
  const x = Math.min(0, Math.max(W - W * v[0], v[1])), y = Math.min(0, Math.max(H - H * v[0], v[2]))
  $('suimg').style.transform = `translate(${x}px, ${y}px) scale(${v[0]})`
  set($('supanel'), ramp(t, sc.start, 0.4))
  // "your keys never leave your own server": the footer line of the page
  const fr = [28 * k0 - 8, 762 * k0 - 6, 820 * k0 + 16, 30 * k0 + 12]
  Object.assign($('suhl').style, { left: fr[0] * v[0] + x + 'px', top: fr[1] * v[0] + y + 'px', width: fr[2] * v[0] + 'px', height: fr[3] * v[0] + 'px' })
  set($('suhl'), ramp(t, tw(sc, 'your keys') - 0.1, 0.3))
  // the lens: dark until the plugin is up, then the real simulator framebuffer
  const up = c >= s.simLaunch + 0.3 && S.frames.length > 0
  if (up) setImg($('sulensimg'), S.base + 'frames/' + at(S.frames, c).file)
  set($('sulensimg'), up ? 1 : 0)
  set($('sulenswait'), up ? 0 : 1)
  set($('sulens'), ramp(t, sc.start + 0.15, 0.4))
  const st = [[s.simLaunch - 0.6, s.glassesOk], [s.binanceClick, s.binanceOk], [s.telegramClick, s.telegramOk], [s.notionClick, s.notionOk]]
  st.forEach(([a, b], j) => {
    const el = $('sr' + j)
    const on = c >= a && (j === 3 ? c < s.notionOk + 0.7 : c < st[j + 1][0])
    el.className = 'srow' + (c >= b ? ' done' : '') + (on ? ' on' : '')
    const a0 = sc.start + 0.3 + j * 0.12
    set(el, ramp(t, a0, 0.35), `translateX(${(1 - easeOut((t - a0) / 0.4)) * 40}px)`)
  })
}

function drawMaya(t, sc) {
  img(D.img.maya)
  const u = clamp((t - sc.start) / (sc.end - sc.start))
  set($('mbg'), 1, `scale(${1.04 + 0.06 * u})`)
  set($('mcard'), ramp(t, sc.start + 0.3, 0.5), `translateY(${(1 - easeOut((t - sc.start - 0.3) / 0.5)) * 24}px)`)
}

function drawRing(t, sc) {
  img(D.img.ring)
  const u = clamp((t - sc.start) / (sc.end - sc.start))
  set($('rbg'), 1, `scale(${1.05 + 0.05 * u})`)
  // "Press to act, swipe to cancel, hold to talk." The fourth gesture follows on screen.
  const at = [tw(sc, 'Press'), tw(sc, 'swipe'), tw(sc, 'hold'), tw(sc, 'hold') + 1.1]
  at.forEach((_, i) => {
    const a = at[i] - 0.15
    const on = t >= a && (i === 3 || t < at[i + 1] - 0.15)
    const el = $('rg' + i)
    set(el, ramp(t, a, 0.3), `scale(${on ? 1.04 : 1})`)
    el.style.borderColor = on ? '#3dff7a' : 'rgba(61,255,122,.3)'
    el.style.boxShadow = on ? '0 0 40px rgba(61,255,122,.35)' : 'none'
  })
}

function drawPov(t, sc) {
  const bg = { 'pov-cafe': D.img.cafe, 'pov-street': D.img.street, 'pov-office': D.img.office }[sc.bg]
  img(bg)
  const pb = $('povbg')
  if (pb.dataset.src !== bg) { pb.style.backgroundImage = `url(${bg})`; pb.dataset.src = bg }
  // gentle head movement
  const gt = t * 0.35
  pb.style.transform = `scale(${1.06 + 0.012 * Math.sin(gt)}) translate(${8 * Math.sin(gt * 0.7)}px, ${5 * Math.sin(gt * 1.1)}px)`
  const st = sessT(t, sc)
  setImg($('lens'), lensSrc(sc.sess.sc, st))
  $('lens').style.transform = `translate(${4 * Math.sin(gt * 0.7)}px, ${3 * Math.sin(gt * 1.1)}px)`
}

// Lens y positions (in 576x288 lens pixels) of the HUD rows the pills point at.
const ROW = { hdr: 18, l0: 68, l1: 95, l2: 122, l3: 149, l4: 176, l5: 203, foot: 269, chart: 76, b0: 135, b1: 162, b2: 190 }
const PILLS = {
  armed: [['hdr', 'ARMED BY VOICE'], ['l0', 'HER CONDITION, IN HER WORDS'], ['foot', 'WATCHING THE LIVE AUDIO']],
  trigger: [['hdr', 'HER TRIGGER FIRED'], ['l0', 'THE RULE'], ['l1', 'WHAT WAS SAID'], ['l3', 'MOVE SINCE · HER P&L'], ['l4', 'AUTO-ORDER IN 3 S'], ['foot', 'R1 SWIPE = CANCEL']],
  signal: [['hdr', 'CLAUDE FLAGGED IT'], ['l1', 'THE EXACT QUOTE'], ['l3', 'MOVE SINCE · HER P&L'], ['foot', 'TAP = ACT · SWIPE = SKIP']],
  fill: [['hdr', 'FILLED'], ['l0', 'THE FILL'], ['l1', 'EXCHANGE ORDER ID'], ['l2', 'REFLEX GUARD: 4 CHECKS'], ['l3', 'TELEGRAM CARD SENT']],
  'fill-inst': [['hdr', 'FILLED'], ['l0', 'THE FILL'], ['l1', 'PAPER BROKER ORDER ID'], ['l2', 'REFLEX GUARD CHECKS'], ['l3', 'TELEGRAM CARD SENT']],
  order: [['hdr', 'VOICE ORDER'], ['l0', 'WHAT SHE SAID'], ['l3', 'THE ORDER'], ['l4', 'LIVE PRICE · COST · MAX LOSS'], ['l5', 'CHECKED BEFORE IT SENDS'], ['foot', 'R1 PRESS = CONFIRM']],
  analysis: [['hdr', 'REAL NVDA DATA'], ['chart', 'INTRADAY CHART · VWAP DASHED'], ['b0', 'VWAP · RSI · TREND'], ['b1', 'SUPPORT · RESISTANCE · LIVE IV'], ['b2', "CLAUDE'S ONE-LINE READ"]],
  recap: [['hdr', 'SESSION SAVED'], ['l0', 'SIGNALS · TRADES · TRIGGERS'], ['l1', 'P&L VS. JUST HOLDING'], ['foot', 'JOURNAL IN NOTION']],
}
const LIFE = { armed: 3.6, trigger: 8, signal: 5, fill: 6.5, 'fill-inst': 6.5, order: 12, analysis: 30, recap: 99 }
function lensState(sc, st) {
  const list = D.sessions[sc.sess.sc].lens
  let cur = null
  for (const e of list) {
    if (e.t > st) break
    if (e.type === 'command') continue
    cur = e
  }
  if (!cur || st - cur.t > LIFE[cur.type]) return null
  return cur
}
function drawSteps(t, sc) {
  const box = $('pills'), chips = $('chips')
  const beatOn = D.beats.some(b => t >= b.at && t < b.at + b.dur)
  if (sc.draw !== 'pov' || !sc.sess || beatOn) { set(box, 0); set(chips, 0); return }
  const st = sessT(t, sc)
  const ls = lensState(sc, st)
  if (!ls || !PILLS[ls.type]) { set(box, 0); set(chips, 0); return }
  const key = ls.type + ls.t
  if (box.dataset.key !== key) {
    box.innerHTML = PILLS[ls.type].map(([row, txt]) => `<div class="pill">${txt}</div><div class="lead"></div>`).join('')
    box.dataset.key = key
    // floating chips: guard checks on a fill, numbers on an analysis
    const c = ls.type.startsWith('fill') ? (ls.guard ?? []).map(g => g.toUpperCase().replace('RISK: ', ''))
      : ls.type === 'analysis' ? [`RSI ${Math.round(ls.a.rsi)}`, `VWAP ${ls.a.vs >= 0 ? '+' : ''}${ls.a.vs.toFixed(1)}%`, `IV ${Math.round(ls.a.iv * 100)}%`, `TREND ${ls.a.trend.toUpperCase()}`] : []
    chips.innerHTML = c.map(x => `<div class="chip2"><b>✓</b>${esc(x)}</div>`).join('')
  }
  set(box, 1); set(chips, 1)
  const k = 1120 / 576, top = 230
  const pills = box.querySelectorAll('.pill'), leads = box.querySelectorAll('.lead')
  PILLS[ls.type].forEach(([row], i) => {
    const y = top + ROW[row] * k
    const a = ls.t + 0.15 + i * 0.28 // in capture seconds
    const o = ramp(st, a, 0.3)
    Object.assign(pills[i].style, { top: `${y - 19}px` })
    pills[i].style.opacity = o
    pills[i].style.transform = `translateX(${(1 - easeOut((st - a) / 0.35)) * -30}px)`
    Object.assign(leads[i].style, { top: `${y - 1}px`, width: `${48 * o}px`, opacity: o })
  })
  Array.from(chips.children).forEach((el, i) => {
    const a = ls.t + 0.4 + i * 0.22
    const x = 780 + i * 235, y = 150 + 10 * Math.sin(t * 1.3 + i)
    el.style.left = `${x}px`; el.style.top = `${y}px`
    el.style.opacity = ramp(st, a, 0.3)
    el.style.transform = `scale(${0.8 + 0.2 * easeOut((st - a) / 0.3)})`
  })
}

function drawBeat(t) {
  const el = $('beat')
  const b = D.beats.find(x => t >= x.at && t < x.at + x.dur)
  if (!b) { set(el, 0); return }
  const tx = el.querySelector('.tx')
  const html = esc(b.text).replace(/\*(.+?)\*/g, '<em>$1</em>')
  if (tx.innerHTML !== html) tx.innerHTML = html
  const o = win(t, b.at, b.at + b.dur, 0.22)
  set(el, o)
  tx.style.transform = `scale(${1.08 - 0.08 * easeOut((t - b.at) / 0.5)}) translateY(${(1 - easeOut((t - b.at) / 0.35)) * 24}px)`
  tx.style.letterSpacing = `${0.06 - 0.05 * easeOut((t - b.at) / 0.6)}em`
}

function drawAnalytics(t, sc) {
  const st = sessT(t, sc)
  setImg($('aimg'), surfSrc('earnings', 'analytics', st))
  const u = clamp((t - sc.start) / (sc.end - sc.start))
  set($('apanel'), ramp(t, sc.start, 0.5), `perspective(1800px) rotateX(${4 - 4 * u}deg) scale(${0.96 + 0.04 * u})`)
  // highlight boxes on the console (panel scale 1520/1600 = .95)
  const k = 0.95, ox = 200, oy = 140
  const boxes = [[348, 127, 292, 72, tw(sc, 'how fast')], [1028, 482, 196, 210, tw(sc, 'price did next')], [959, 127, 292, 72, tw(sc, 'acting beat')]]
  boxes.forEach(([x, y, w, h, a], i) => {
    const el = $('ab' + i)
    Object.assign(el.style, { left: ox + x * k - 6 + 'px', top: oy + y * k - 6 + 'px', width: w * k + 12 + 'px', height: h * k + 12 + 'px' })
    set(el, win(t, a - 0.2, (boxes[i + 1]?.[4] ?? sc.end) - 0.1, 0.3))
  })
}

function rect(el, r, o) {
  Object.assign(el.style, { left: r[0] + 'px', top: r[1] + 'px', width: r[2] + 'px', height: r[3] + 'px' })
  set(el, o)
}
function drawSync(t, sc) {
  const st = sessT(t, sc)
  const s = sentences(sc)
  const src = {
    companion: surfSrc('earnings', 'companion', st), desk: surfSrc('earnings', 'desk', st), telegram: D.screens.telegram, notion: D.screens.notion,
    audit: surfSrc('earnings', 'phone', st), lens: lensSrc('earnings', st),
  }
  for (const [k, v] of Object.entries(src)) setImg($('syi-' + k), v)
  $('syi-lens').style.imageRendering = 'pixelated'
  $('sy-lens').style.background = '#000'
  const order = ['companion', 'desk', 'telegram', 'notion', 'audit']
  const at = [sc.start + 0.25, tw(sc, 'web console'), tw(sc, 'Telegram'), tw(sc, 'Notion'), tw(sc, 'audit trail')]
  const tAll = Math.min(sc.end - 1.6, tw(sc, 'audit trail') + 1.1)
  const solo = { phone: [700, 120, 520, 860], wide: [260, 130, 1400, 875], card: [560, 130, 800, 820] }
  const kind = { companion: 'phone', desk: 'wide', telegram: 'card', notion: 'card', audit: 'phone' }
  const grid = { companion: [60, 170, 330, 714], lens: [430, 170, 720, 360], desk: [430, 560, 720, 450], telegram: [1190, 170, 340, 219], notion: [1190, 420, 340, 366], audit: [1570, 170, 300, 650] }
  const all = ramp(t, tAll - 0.1, 0.7)
  order.forEach((k, i) => {
    const on = t >= at[i] - 0.15 && (i === order.length - 1 || t < at[i + 1] - 0.15)
    const soloO = t < tAll ? (on ? ramp(t, at[i] - 0.15, 0.35) : 0) : 0
    const r0 = solo[kind[k]], r1 = grid[k]
    const r = all > 0 ? r0.map((v, j) => lerp(v, r1[j], all)) : r0
    rect($('sy-' + k), r, Math.max(soloO, all))
  })
  rect($('sy-lens'), grid.lens, all)
  set($('syall'), all)
}

function drawArch(t, sc) {
  const hot = [
    [tw(sc, 'Gemini'), ['g2mic', 'cards', 'stt']], [tw(sc, 'Claude'), ['llm', 'voice']], [tw(sc, 'deterministic'), ['rules']],
    [tw(sc, 'Reflex Guard'), ['guard']], [tw(sc, 'exchange'), ['bin', 'paper', 'tg', 'audit']],
  ]
  for (let i = 0; i < 5; i++) { const a = sc.start + 0.15 + i * 0.22; set($('ln' + i), ramp(t, a, 0.35), `translateY(${(1 - easeOut((t - a) / 0.4)) * 24}px)`) }
  const cur = [...hot].reverse().find(([ht]) => t >= ht - 0.2)
  document.querySelectorAll('#L-arch .card2').forEach(el => el.classList.toggle('on', !!cur && cur[1].includes(el.id.slice(3))))
  set($('nt0'), ramp(t, tw(sc, 'Claude') + 0.4, 0.35))
  set($('nt1'), ramp(t, tw(sc, 'deterministic') + 0.3, 0.35))
  set($('mtitle'), ramp(t, sc.start + 1.2, 0.4))
  D.archBars.forEach((b, i) => {
    const a = sc.start + 1.4 + i * 0.35
    set($('br' + i), ramp(t, a, 0.3))
    $('bf' + i).style.width = `${(b[2] * 100 * easeOut((t - a) / 1.2)).toFixed(1)}%`
  })
  // packets moving left to right through the lanes
  let g = ''
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const k = ((t - sc.start) * 0.5 + j / 3 + i * 0.11) % 1
    const x = 270 + i * 350 + k * 200, y = 300 + j * 120
    g += `<circle cx="${x.toFixed(1)}" cy="${y}" r="4" fill="#3dff7a" opacity="${(0.55 * ramp(t, sc.start + 1, 0.6) * Math.sin(k * Math.PI)).toFixed(2)}"/>`
  }
  $('apk').innerHTML = '' // packets read as stray dots inside the lanes; the arrows carry the flow
}

function drawOutro(t, sc) {
  const s = sentences(sc)
  const tNow = s[1]?.at ?? sc.start + 2, tB = s[2]?.at ?? sc.start + 7, tL1 = s[3]?.at ?? tB + 1, tL2 = s[4]?.at ?? tB + 3
  set($('owall'), 0.6 * win(t, sc.start, tB - 0.2), `translateY(${-(t - sc.start) * 18}px)`)
  wall('or', (t - sc.start) * 2.5, 1, 40)
  set($('ohead'), win(t, sc.start + 0.15, tB - 0.2), `scale(${1 + 0.02 * (t - sc.start)})`)
  for (let i = 0; i < 4; i++) { const a = tNow + i * 0.55; set($('os' + i), win(t, a, tB - 0.2), `translateY(${(1 - easeOut((t - a) / 0.4)) * 30}px)`) }
  set($('ologo'), ramp(t, tB - 0.05, 0.25), `scale(${1 + 0.2 * (1 - easeOut((t - tB) / 0.35))})`)
  set($('otag1'), ramp(t, tL1 - 0.1, 0.35))
  set($('otag2'), ramp(t, tL2 - 0.1, 0.35))
  set($('ourl'), ramp(t, tL2 + 1.2, 0.5))
  $('flash').style.opacity = 0.3 * (1 - clamp((t - tB) / 0.25)) * (t >= tB ? 1 : 0)
}

// ------------------------------------------------------------ overlays
function drawSub(t, sc) {
  const el = $('sub')
  if (!sc.vo || sc.draw === 'intro' || t < sc.vo.start - 0.05 || t > sc.vo.start + sc.vo.dur + 0.25) { set(el, 0); return }
  const s = sentences(sc).find(x => t >= x.at - 0.05 && t < x.end + 0.25) ?? sentences(sc).at(-1)
  const html = sc.vo.maya ? `<span><b class="who">MAYA → G2 · HOLD TO TALK</b>${esc(s.text)}</span>` : `<span>${esc(s.text)}</span>`
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html }
  el.className = sc.vo.maya ? 'maya' : ''
  set(el, 1, 'translateX(-50%)')
}
function drawLive(t, sc) {
  const el = $('live')
  if (!sc.live) { set(el, 0); return }
  const line = [...sc.live.lines].reverse().find(l => t >= l.at - 0.1)
  if (!line) { set(el, 0); return }
  let q = esc(line.text)
  for (const p of EMPH) q = q.replace(p, `<em>${p}</em>`)
  const html = `<div class="tag"><i></i>LIVE AUDIO · ${esc(sc.live.label)}</div><div class="q">“${q}”</div>`
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html }
  set(el, ramp(t, line.at - 0.1, 0.25), 'translateX(-50%)')
}
function drawChrome(t, sc) {
  $('tc').textContent = CHAPTER[sc.id] ?? ''
  set($('tc'), sc.draw === 'intro' || sc.draw === 'outro' ? 0 : 1)
  set($('brand'), sc.draw === 'intro' || sc.draw === 'outro' ? 0 : 1)
  // place label in POV scenes
  const lab = $('label')
  if (sc.draw === 'pov') {
    lab.textContent = sc.id === 'cmd1' ? 'BEFORE THE CALL · SHE ARMS A WORD TRIGGER BY VOICE' : sc.id === 'cmd2' ? 'MUMBAI · REPO RATE DECISION · SHE ARMS A TRIGGER' : PLACE[sc.story] ?? ''
    set(lab, 1, 'translateX(-50%)')
  } else set(lab, 0)
  // R1 ring indicator
  const r = $('ring1')
  const ringText = { cmd3: 'R1 · HOLD → SPEAK', cmd4: 'R1 · HOLD → SPEAK', cmd5: 'R1 · HOLD → SPEAK', ana3: 'R1 · PRESS = CONFIRM', fut: 'R1 · PRESS = CONFIRM', 'repo-fill': 'NO TAP · RULE FIRED', cmd1: 'R1 · HOLD → SPEAK', cmd2: 'R1 · HOLD → SPEAK', earn3: 'NO TAP · RULE FIRED', earn4: 'NO TAP · HER VOICE RULE', repo2: 'NO TAP · RULE FIRED', 'live-e1': 'R1 · SWIPE = CANCEL', 'live-r1': 'R1 · SWIPE = CANCEL', 'live-e2': 'R1 · SWIPE = CANCEL' }[sc.id]
  if (ringText && sc.draw === 'pov') {
    r.lastElementChild.textContent = ringText
    set(r, ramp(t, sc.start, 0.3))
    const pulse = (t * 1.6) % 1
    r.firstElementChild.style.boxShadow = `0 0 0 ${pulse * 12}px rgba(61,255,122,${0.6 * (1 - pulse)})`
  } else set(r, 0)
}

// ------------------------------------------------------------ main
const LAYERS = ['intro', 'what', 'maya', 'ring', 'setup', 'pov', 'analytics', 'sync', 'arch', 'outro']
window.renderAt = async t => {
  if (!built) build()
  pending = []
  const tl = D.timeline
  const sc = tl.find(s => t >= s.start && t < s.end) ?? tl.at(-1)
  // display, not visibility: children that set visibility:visible would leak through a hidden parent
  for (const l of LAYERS) { const el = $('L-' + l); el.style.display = l === sc.draw ? 'block' : 'none'; el.style.visibility = 'visible' }
  $('flash').style.opacity = 0
  const P = { intro: drawIntro, what: drawWhat, maya: drawMaya, ring: drawRing, setup: drawSetup, pov: drawPov, analytics: drawAnalytics, sync: drawSync, arch: drawArch, outro: drawOutro }[sc.draw]
  P(t, sc)
  drawSteps(t, sc)
  drawBeat(t)
  drawSub(t, sc)
  drawLive(t, sc)
  drawChrome(t, sc)
  // short dip to black between scenes
  const edge = Math.min(t - sc.start, sc.end - t)
  const i = tl.indexOf(sc)
  const nb = t - sc.start < sc.end - t ? tl[i - 1] : tl[i + 1]
  const same = nb && nb.draw === sc.draw && nb.draw === 'pov' && nb.story === sc.story
  document.body.style.filter = edge < 0.12 && nb && !same ? `brightness(${0.35 + edge / 0.12 * 0.65})` : ''
  await Promise.all(pending.map(ready))
}
const boot = setInterval(() => {
  if (window.DATA) { clearInterval(boot); D = window.DATA; window.stageReady = true }
}, 30)
