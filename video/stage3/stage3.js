// Stage 3: green-on-black film. window.renderAt(t) draws one deterministic frame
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
const surfSrc = (sc, name, st) => { const s = D.sessions[sc]; return s.base + name + '/' + at(s.surfaces[name], st).file }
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
  intro: '00 · WORDS MOVE MARKETS', what: '01 · WHAT BLYRK IS', maya: '02 · MEET MAYA', ring: '03 · THE R1 RING',
  cmd1: '04 · STOCKS · Q4 EARNINGS CALL', earn2: '04 · STOCKS · Q4 EARNINGS CALL', 'live-e1': '04 · STOCKS · Q4 EARNINGS CALL', earn3: '04 · STOCKS · Q4 EARNINGS CALL',
  'live-e2': '04 · STOCKS · Q4 EARNINGS CALL', earn4: '04 · STOCKS · Q4 EARNINGS CALL', earn5: '04 · STOCKS · Q4 EARNINGS CALL',
  analytics: '05 · ANALYTICS', repo1: '06 · MACRO · REPO RATE', cmd2: '06 · MACRO · REPO RATE', 'live-r1': '06 · MACRO · REPO RATE', repo2: '06 · MACRO · REPO RATE',
  crypto: '07 · CRYPTO · BINANCE', sync: '08 · IN SYNC EVERYWHERE', arch: '09 · UNDER THE HOOD', outro: '10 · BLYRK',
}
const PLACE = {
  earnings: 'CAFÉ · 4:02 PM · NORTHWIND SEMICONDUCTOR Q4 CALL · INSIDE THE G2',
  repo: 'MUMBAI · 10:00 AM · REPO RATE DECISION · INSIDE THE G2',
  fomc: 'OFFICE · FED PRESS CONFERENCE · BTC · INSIDE THE G2',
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
    <div id="iquote" class="abs" style="left:310px;top:330px;width:1300px;padding:34px 40px;background:rgba(0,10,4,.92);border:1px solid rgba(255,93,108,.6);border-left:6px solid #ff5d6c;border-radius:14px">
      <div class="mono" style="font-size:18px;letter-spacing:.28em;color:#ff8a96">CFO · Q4 EARNINGS CALL · 4:07 PM</div>
      <div class="grot" style="font-size:58px;line-height:1.15;margin-top:12px;color:#fff">“We are lowering first quarter revenue guidance.”</div>
      <div class="mono" style="font-size:30px;margin-top:18px;color:#ff5d6c">NWSC ▼3.1% in the next 10 seconds</div>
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
    <div id="wno" class="abs grot" style="left:1060px;top:420px;font-size:44px;font-weight:700;color:#fff">No phone. <span class="g">No charts.</span></div>`
  // ---- maya
  $('L-maya').innerHTML = `
    <div id="mbg" class="abs" style="inset:-30px;background-size:cover;background-position:60% center;background-image:url(${D.img.maya})"></div>
    <div class="abs" style="inset:0;background:linear-gradient(90deg,rgba(0,0,0,.85) 0%,rgba(0,0,0,.25) 50%,transparent 100%)"></div>
    <div id="mcard" class="abs" style="left:80px;top:170px;width:620px;padding:30px 34px;background:rgba(0,10,4,.86);border:1px solid rgba(61,255,122,.35);border-left:5px solid #3dff7a;border-radius:12px">
      <div class="cap" style="position:static">MEET</div>
      <div class="grot" style="font-size:96px;font-weight:700;line-height:1;margin-top:10px">Maya</div>
      <div style="font:500 24px/1.6 Inter;color:#dff5e7;margin-top:18px">Product designer, not a trader<br><span class="g mono" style="font-size:22px">LONG 60 × NWSC · chipmaker</span><br>Earnings call starts at <b class="g">4:00 PM</b><br>She is getting a coffee.</div>
    </div>`
  // ---- ring
  $('L-ring').innerHTML = `
    <div id="rbg" class="abs" style="inset:-30px;background-size:cover;background-position:30% center;background-image:url(${D.img.ring})"></div>
    <div class="abs" style="inset:0;background:linear-gradient(270deg,rgba(0,0,0,.92) 0%,rgba(0,0,0,.6) 50%,rgba(0,0,0,.15) 100%)"></div>
    <div class="abs" style="left:1000px;top:150px"><div class="cap" style="position:static">EVEN REALITIES R1 · SMART RING</div><div class="grot" style="font-size:64px;font-weight:700;margin-top:12px">The ring is <span class="g glow">the remote.</span></div></div>
    ${[['PRESS', 'Act now · execute the order', '01'], ['SWIPE', 'Skip a signal · cancel a trigger', '02'], ['HOLD', 'Talk · orders, notes, new triggers', '03'], ['DOUBLE PRESS', 'Wrap up · journal to Notion', '04']].map((g, i) => `<div class="gest" id="rg${i}" style="left:${1000 + (i % 2) * 430}px;top:${330 + Math.floor(i / 2) * 200}px"><i>${g[2]}</i><b>${g[0]}</b><span>${g[1]}</span></div>`).join('')}`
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
  // ---- architecture
  const N = [
    ['g2', 80, 400, 'Even G2 + R1', 'mic · 576×288 lens · ring'],
    ['hub', 430, 400, 'Even Hub plugin', 'TypeScript · SDK 0.0.16'],
    ['srv', 780, 400, 'Blyrk server', 'Node · Express · SSE'],
    ['stt', 1130, 170, 'Speech to text', 'Gemini 2.5 Flash-Lite · Vertex AI'],
    ['llm', 1130, 400, 'Meaning + triggers', 'Claude Haiku 5.5'],
    ['rules', 1130, 630, 'Rules + Reflex Guard', 'size · pace · drift · loss'],
    ['bin', 1520, 150, 'Binance Spot Testnet', 'signed market orders'],
    ['paper', 1520, 285, 'Paper broker', 'stocks · simulated fills'],
    ['tg', 1520, 420, 'Telegram', 'alerts · voice notes in'],
    ['notion', 1520, 555, 'Notion', 'playbook in · journal out'],
    ['audit', 1520, 690, 'Console + audit', 'web · SHA-256 hash chain'],
  ]
  const E = [['g2', 'hub'], ['hub', 'srv'], ['srv', 'stt'], ['stt', 'llm'], ['srv', 'llm'], ['llm', 'rules'], ['rules', 'bin'], ['rules', 'paper'], ['srv', 'tg'], ['srv', 'notion'], ['srv', 'audit']]
  const pos = Object.fromEntries(N.map(n => [n[0], { x: n[1], y: n[2] }]))
  D.arch = { N, E, pos }
  $('L-arch').innerHTML = `<div class="abs" style="left:80px;top:96px"><div class="cap" style="position:static">ARCHITECTURE</div></div>
    <svg id="asvg" class="abs" width="1920" height="1080" style="left:0;top:0">${E.map(([a, b], i) => { const A = pos[a], B = pos[b]; const x1 = A.x + 290, y1 = A.y + 42, x2 = B.x, y2 = B.y + 42; return `<path id="ae${i}" d="M${x1} ${y1} C${x1 + 60} ${y1} ${x2 - 60} ${y2} ${x2} ${y2}" stroke="rgba(61,255,122,.35)" stroke-width="2.5" fill="none"/>` }).join('')}<g id="apk"></g></svg>
    ${N.map(n => `<div class="node" id="an-${n[0]}" style="left:${n[1]}px;top:${n[2]}px;${n[1] === 1520 ? 'width:320px' : ''}"><b>${n[3]}</b><span>${n[4]}</span></div>`).join('')}
    <div id="astack" class="abs mono" style="left:80px;top:840px;width:1760px;font-size:17px;color:#8fb59d;letter-spacing:.04em">TypeScript · Node · Express · SSE · Even Hub SDK · Claude Haiku 5.5 (structured output) · Gemini Flash-Lite (Vertex AI, AI Studio) · Gemini TTS · Binance Spot Testnet · Telegram Bot API · Notion API · per-call cost metering, hard budget</div>`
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
  const tWords = s[1]?.at ?? L + 2, tSome = s[2]?.at ?? L + 4, tPriced = tw(sc, 'and by the time'), tSo = s[3]?.at ?? L + 9, tLogo = s[4]?.at ?? L + 11
  // word wall: present until the glasses arrive, faster as the word count climbs
  const wallO = (1 - ramp(t, tSo - 0.3, 0.6)) * (0.35 + 0.65 * ramp(t, L, 0.8))
  set($('iwall'), wallO, `translateY(${-(t - L) * 14}px)`)
  wall('wr', t - L + (t > tWords ? (t - tWords) * 3 : 0), 1, 40)
  // headline
  const head = $('ihead')
  if (t < tWords) { head.textContent = 'ONE EARNINGS CALL.'.slice(0, Math.floor((t - L - 0.3) * 22)); set(head, 1) }
  else if (t < tSome) { head.textContent = 'NINE THOUSAND WORDS.'; set(head, 1 - ramp(t, tSome - 0.35, 0.35), `scale(${1 + 0.03 * (t - tWords)})`) }
  else set(head, 0)
  const cnt = $('icount')
  cnt.textContent = `${Math.round(9000 * easeOut((t - tWords) / Math.max(0.5, tSome - tWords))).toLocaleString('en-US')} WORDS · 1 SENTENCE MATTERS`
  set(cnt, win(t, tWords, tSome))
  // market pages sweeping by (real TradingView, Yahoo Finance, CNN)
  const mkO = win(t, tSome - 0.2, tPriced + 0.4, 0.4)
  for (let i = 0; i < D.market.length; i++) {
    const k = (t - tSome) * 0.33 + i * 0.27
    const x = lerp(1900, -900, (k % 1.35) / 1.35), y = 120 + (i % 3) * 300
    img(D.market[i])
    set($('mk' + i), mkO * 0.85, `translate(${x}px, ${y}px) rotateY(-28deg) rotateX(6deg) scale(.95)`)
  }
  set($('iquote'), win(t, tw(sc, 'one sentence') - 0.1, tSo + 0.7), `translateY(${(1 - easeOut((t - tw(sc, 'one sentence')) / 0.5)) * 30}px)`)
  set($('istamp'), win(t, tw(sc, 'priced in') - 0.35, tSo + 0.7, 0.2), `scale(${1 + 0.4 * (1 - easeOut((t - tw(sc, 'priced in') + 0.15) / 0.25))})`)
  // glasses, then the logo
  img(D.img.glasses)
  set($('iglass'), win(t, tSo + 0.5, tLogo + 0.2, 0.5), `scale(${1.02 + 0.06 * clamp((t - tSo) / 3)})`)
  $('iglass').style.filter = `brightness(${0.75 + 0.25 * Math.sin((t - tSo) * 3) ** 2})`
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
  const trig = D.steps.earnings[3]
  // A real trigger card from the earnings capture
  const f = E.frames.find(x => x.t >= (D.trigCapT ?? 0)) ?? E.frames[0]
  setImg($('wlens'), E.base + 'frames/' + f.file)
  set($('winset'), ramp(t, tw(sc, 'exact quote') - 0.3, 0.5), `translateY(${(1 - easeOut((t - tw(sc, 'exact quote') + 0.3) / 0.5)) * 30}px)`)
  set($('wno'), ramp(t, tw(sc, 'No phone') - 0.1, 0.3))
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
  ;['Press', 'Swipe', 'Hold', 'Double'].forEach((k, i) => {
    const a = tw(sc, k) - 0.15
    const on = t >= a && (i === 3 || t < tw(sc, ['Swipe', 'Hold', 'Double', ''][i]) - 0.15)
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

function drawSteps(t, sc) {
  const list = sc.story ? D.steps[sc.story] ?? [] : []
  const shown = list.filter(s => t >= s.at)
  const el = $('steps')
  const html = shown.map((s, i) => `<div class="step ${s.tone}" data-i="${i}"><b>${esc(s.k)}</b><span>${esc(s.text)}</span></div>`).join('')
  if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html }
  set(el, shown.length ? 1 : 0)
  Array.from(el.children).forEach((c, i) => {
    const a = shown[i].at
    c.style.opacity = ramp(t, a, 0.35)
    c.style.transform = `translateX(${(1 - easeOut((t - a) / 0.4)) * -30}px)`
  })
}

function drawAnalytics(t, sc) {
  const st = sessT(t, sc)
  setImg($('aimg'), surfSrc('earnings', 'analytics', st))
  const u = clamp((t - sc.start) / (sc.end - sc.start))
  set($('apanel'), ramp(t, sc.start, 0.5), `perspective(1800px) rotateX(${4 - 4 * u}deg) scale(${0.96 + 0.04 * u})`)
  // highlight boxes on the console (panel scale 1520/1600 = .95)
  const k = 0.95, ox = 200, oy = 140
  const boxes = [[348, 127, 292, 72, tw(sc, 'one and a half')], [1028, 482, 196, 210, tw(sc, 'ten and thirty')], [959, 127, 292, 72, tw(sc, 'acting beat')]]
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
  const at = [sc.start + 0.25, s[2]?.at, s[3]?.at, s[4]?.at, s[5]?.at].map((x, i) => x ?? sc.start + 1 + i * 2.5)
  const tAll = s[6]?.at ?? sc.end - 3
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
  const { N, E, pos } = D.arch
  const hot = [
    [tw(sc, 'Gemini'), ['g2', 'hub', 'srv', 'stt']], [tw(sc, 'Claude'), ['llm']], [tw(sc, 'deterministic'), ['rules']],
    [tw(sc, 'Reflex Guard'), ['rules']], [tw(sc, 'exchange'), ['bin', 'paper', 'tg', 'notion', 'audit']],
  ]
  N.forEach((n, i) => {
    const el = $('an-' + n[0])
    const a = sc.start + 0.2 + i * 0.12
    set(el, ramp(t, a, 0.35), `translateY(${(1 - easeOut((t - a) / 0.4)) * 20}px)`)
    const lit = hot.some(([ht, ids]) => t >= ht - 0.2 && ids.includes(n[0]))
    el.classList.toggle('on', lit)
  })
  // packets flowing along the edges
  let g = ''
  E.forEach(([a, b], i) => {
    const p = $('ae' + i)
    const L = p.getTotalLength()
    for (let j = 0; j < 2; j++) {
      const k = ((t - sc.start) * 0.45 + j * 0.5 + i * 0.13) % 1
      const q = p.getPointAtLength(k * L)
      g += `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="4.5" fill="#3dff7a" opacity="${(0.9 * ramp(t, sc.start + 1, 0.6)).toFixed(2)}"/>`
    }
  })
  $('apk').innerHTML = g
  set($('astack'), ramp(t, sc.start + 1.2, 0.5))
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
  if (!sc.vo || t < sc.vo.start - 0.05 || t > sc.vo.start + sc.vo.dur + 0.25) { set(el, 0); return }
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
    lab.textContent = sc.id === 'cmd1' ? 'BEFORE THE CALL · SHE ARMS A WORD TRIGGER BY VOICE' : PLACE[sc.story] ?? ''
    set(lab, 1, 'translateX(-50%)')
  } else set(lab, 0)
  // R1 ring indicator
  const r = $('ring1')
  const ringText = { cmd1: 'R1 · HOLD → SPEAK', cmd2: 'R1 · HOLD → SPEAK', earn3: 'NO TAP · RULE FIRED', earn4: 'NO TAP · HER VOICE RULE', repo2: 'NO TAP · RULE FIRED', 'live-e1': 'R1 · SWIPE = CANCEL', 'live-r1': 'R1 · SWIPE = CANCEL', 'live-e2': 'R1 · SWIPE = CANCEL' }[sc.id]
  if (ringText && sc.draw === 'pov') {
    r.lastElementChild.textContent = ringText
    set(r, ramp(t, sc.start, 0.3))
    const pulse = (t * 1.6) % 1
    r.firstElementChild.style.boxShadow = `0 0 0 ${pulse * 12}px rgba(61,255,122,${0.6 * (1 - pulse)})`
  } else set(r, 0)
}

// ------------------------------------------------------------ main
const LAYERS = ['intro', 'what', 'maya', 'ring', 'pov', 'analytics', 'sync', 'arch', 'outro']
window.renderAt = async t => {
  if (!built) build()
  pending = []
  const tl = D.timeline
  const sc = tl.find(s => t >= s.start && t < s.end) ?? tl.at(-1)
  // display, not visibility: children that set visibility:visible would leak through a hidden parent
  for (const l of LAYERS) { const el = $('L-' + l); el.style.display = l === sc.draw ? 'block' : 'none'; el.style.visibility = 'visible' }
  $('flash').style.opacity = 0
  const P = { intro: drawIntro, what: drawWhat, maya: drawMaya, ring: drawRing, pov: drawPov, analytics: drawAnalytics, sync: drawSync, arch: drawArch, outro: drawOutro }[sc.draw]
  P(t, sc)
  drawSteps(t, sc)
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
