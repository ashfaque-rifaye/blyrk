// Stage 2: warm editorial film. window.renderAt(t) draws one deterministic frame
// from window.DATA. 3D glasses (three.js) carry the real G2 lens frames; real
// console captures sit in laptop/phone mockups; badges say who is speaking.
import { createGlasses } from './glasses.js'

const $ = id => document.getElementById(id)
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const ease = x => (x = clamp(x), x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const easeOut = x => 1 - Math.pow(1 - clamp(x), 3)
const ramp = (t, a, d) => ease((t - a) / d)
const win = (t, a, b, f = 0.45) => Math.min(ramp(t, a, f), 1 - ramp(t, b - f, f))
const lerp = (a, b, k) => a + (b - a) * k
const fmt = n => Math.round(n).toLocaleString('en-US')
const mmss = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0')
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
function set(el, o, y = 0, s = 1, x = 0) {
  if (!el) return
  el.style.opacity = o
  el.style.transform = `translate(${x}px, ${y}px) scale(${s})`
  el.style.visibility = o <= 0.001 ? 'hidden' : 'visible'
}

let D, G, built = false, current = null
const imgs = new Map()
function img(src) {
  if (!imgs.has(src)) { const i = new Image(); i.src = src; imgs.set(src, i) }
  return imgs.get(src)
}
const ready = async i => { if (!i.complete || !i.naturalWidth) await i.decode().catch(() => {}) }
function at(list, t) {
  let lo = 0, hi = list.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (list[m].t <= t) lo = m; else hi = m - 1 }
  return list[Math.max(0, lo)]
}
const lensSrc = st => D.session.base + 'frames/' + at(D.session.frames, st).file
const deskSrc = st => D.session.base + 'desk/' + at(D.session.desk, st).file
const phoneSrc = st => D.session.base + 'phone/' + at(D.session.phone, st).file
const sessT = (t, sc) => sc.sess.a + clamp((t - sc.start) / (sc.end - sc.start)) * (sc.sess.b - sc.sess.a)

function sentences(sc) {
  if (!sc.narr) return []
  const parts = sc.narr.text.match(/[^.!?]+[.!?]+["”]?\s*/g) ?? [sc.narr.text]
  const total = parts.reduce((s, p) => s + p.length, 0)
  let acc = 0
  return parts.map(p => {
    const s = { text: p.trim(), at: sc.narr.start + (acc / total) * sc.narr.dur }
    acc += p.length
    s.end = sc.narr.start + (acc / total) * sc.narr.dur
    return s
  })
}
const sAt = (sc, i) => sentences(sc)[i]?.at ?? sc.start

// ------------------------------------------------------------ particles (deterministic)
function particles(t, o, cx = 960, cy = 520, r = 360) {
  const c = $('fx').getContext('2d')
  c.clearRect(0, 0, 1920, 1080)
  if (o <= 0) return
  for (let i = 0; i < 26; i++) {
    const a = i * 0.7 + t * (0.18 + (i % 5) * 0.03)
    const rr = r * (0.75 + 0.35 * Math.sin(i * 1.7))
    const x = cx + Math.cos(a) * rr * 1.25, y = cy + Math.sin(a) * rr * 0.62
    const s = 6 + (i % 4) * 5
    c.globalAlpha = o * (0.35 + 0.5 * ((i * 37) % 10) / 10)
    c.fillStyle = i % 3 ? '#0f8a47' : '#c4572f'
    c.beginPath(); c.arc(x, y, s, 0, Math.PI * 2); c.fill()
  }
  c.globalAlpha = 1
}

// ------------------------------------------------------------ price chart card
function chartSVG(st, w = 640, h = 220) {
  const snaps = D.session.events.filter(x => x.e.type === 'snapshot' && x.e.snapshot.status === 'live')
  const a = D.live.a, b = D.live.b
  const pts = snaps.filter(x => x.t >= a && x.t <= b)
  if (!pts.length) return ''
  const lo = Math.min(...pts.map(x => x.e.snapshot.price)), hi = Math.max(...pts.map(x => x.e.snapshot.price))
  const X = t => 24 + ((t - a) / (b - a)) * (w - 48), Y = p => h - 30 - ((p - lo) / Math.max(1, hi - lo)) * (h - 80)
  const line = pts.filter(x => x.t <= st).map(x => `${X(x.t).toFixed(1)},${Y(x.e.snapshot.price).toFixed(1)}`).join(' ')
  let marks = ''
  for (const x of D.session.events) if (x.e.type === 'trade' && x.t <= st) {
    const tr = x.e.trade, sell = tr.side === 'SELL', y = Y(tr.price)
    marks += `<circle cx="${X(x.t)}" cy="${y}" r="8" fill="${sell ? '#c4572f' : '#0f8a47'}"/><text x="${X(x.t) + 12}" y="${y + (sell ? -10 : 22)}" font-family="Inter" font-weight="700" font-size="15" fill="${sell ? '#9c3a1b' : '#0b6a36'}">${tr.side} ${tr.qty}</text>`
  }
  const last = at(snaps, st)?.e.snapshot
  return `<svg width="${w}" height="${h}"><text x="24" y="30" font-family="Inter" font-weight="700" font-size="14" letter-spacing="3" fill="#6c7570">${last?.symbol ?? 'BTC'} · ${last ? fmt(last.price) : ''}</text>
    <polyline points="${line}" fill="none" stroke="#17201a" stroke-width="3" stroke-linejoin="round"/>${marks}</svg>`
}

// ------------------------------------------------------------ scene builders
const B = {}
B.intro = () => `
  <div class="abs" id="kw" style="left:0;right:0;top:330px;text-align:center"></div>
  <div class="abs serif" id="q" style="left:0;right:0;top:250px;text-align:center;font-size:120px;font-style:italic">“…not a foregone conclusion.”</div>
  <svg class="abs" id="drop" style="left:420px;top:470px" width="1080" height="300"><polyline id="dropl" fill="none" stroke="#c4572f" stroke-width="7" stroke-linecap="round"/><text id="dropt" x="1080" y="50" text-anchor="end" font-family="Instrument Serif" font-size="72" fill="#c4572f"></text></svg>
  <div class="phone" id="ph" style="left:760px;top:120px;width:400px"><div class="notch"></div><div style="height:790px;border-radius:40px;background:#f7f3ec;padding:90px 20px 20px" id="phs"></div></div>
  <div class="abs serif" id="gone" style="left:0;right:0;top:40px;text-align:center;font-size:64px">By the time you find it, the move is <em class="hot">gone</em>.</div>
  <div class="abs" id="logo" style="left:0;right:0;top:760px;text-align:center"><div class="wordmark">BLYRK</div><div class="eyebrow" style="margin-top:14px">limit orders fire on price · blyrk fires on words</div></div>`
B.maya = () => `
  <div class="card" id="persona" style="left:90px;top:170px;width:620px">
    <div class="eyebrow">meet maya</div>
    <div class="serif" style="font-size:88px;line-height:1;margin:14px 0 12px">Maya, <em class="acc" style="font-style:italic">29</em></div>
    <div style="font:500 24px/1.5 Inter;color:#444">Product designer. Long Bitcoin. At 2:31 PM she is in a café between meetings, and the central bank starts talking.</div>
    <div style="margin-top:18px"><span class="chip">₿ long 0.05 BTC</span><span class="chip">☕ café · 2:31 PM</span><span class="chip r">can't watch a chart</span></div>
  </div>
  <div class="readout" id="ro" style="left:110px;top:640px;width:560px"><span class="lbl">on her lens</span><img id="roi"/></div>
  <div class="card" id="rule" style="left:1080px;top:820px;width:760px;padding:18px 24px"><div class="eyebrow" style="font-size:14px">word trigger · armed by voice</div><div style="font:600 28px Inter;margin-top:8px">IF <span class="acc">“the labor market is weakening”</span> → SELL 25%</div></div>`
B.live = sc => `
  <div class="readout" id="ro" style="left:1080px;top:200px;width:740px"><span class="lbl">on maya's lens · live</span><img id="roi"/></div>
  <div class="card" id="px" style="left:1080px;top:610px;width:740px;height:250px;padding:12px 16px"></div>`
B.trigger = () => `
  <div class="readout" id="ro" style="left:80px;top:140px;width:860px"><span class="lbl">on maya's lens</span><img id="roi"/></div>
  <div class="card" id="c1" style="left:80px;top:640px;width:860px;padding:16px 22px"><div class="eyebrow" style="font-size:14px">meaning match · claude haiku</div><div id="c1t" style="font:500 23px/1.4 Inter;margin-top:6px"></div></div>
  <div class="card" id="c2" style="left:1040px;top:600px;width:800px;padding:16px 22px"><div class="eyebrow" style="font-size:14px">reflex guard · then binance testnet</div><div id="c2t" style="margin-top:6px"></div></div>
  <div class="card" id="px" style="left:1040px;top:790px;width:800px;height:170px;padding:8px 14px"></div>`
B.readd = B.trigger
B.sync = () => `
  <div class="laptop" id="lap" style="left:110px;top:150px;width:960px"><div class="screen"><img id="lapi"/></div><div class="base"></div></div>
  <div class="phone" id="ph2" style="left:1110px;top:130px;width:290px"><div class="notch"></div><img id="phi"/></div>
  <div class="card" id="tg" style="left:1440px;top:120px;width:430px;padding:12px"></div>
  <div class="card" id="nt" style="left:1440px;top:470px;width:430px;padding:12px"></div>
  <div class="card" id="au" style="left:110px;top:820px;width:640px;padding:16px 22px"></div>
  <div class="abs eyebrow" id="lbl1" style="left:120px;top:110px">web console · any browser</div>
  <div class="abs eyebrow" id="lbl2" style="left:1120px;top:92px">phone · synced</div>`
B.outro = () => `
  <div class="abs" id="alpha" style="left:0;right:0;top:170px;text-align:center"><div class="eyebrow">this session</div><div class="serif" style="font-size:210px;line-height:1"><em class="acc" id="alphan" style="font-style:italic"></em></div><div style="font:500 28px Inter;color:#555">better than simply holding</div></div>
  <div class="abs" id="mets" style="left:0;right:0;top:430px;display:flex;justify-content:center;gap:140px"></div>
  <div class="abs" id="logo" style="left:0;right:0;top:640px;text-align:center"><div class="wordmark" style="font-size:120px">BLYRK</div>
    <div class="serif" style="font-size:52px;margin-top:6px">Limit orders fire on price. <em class="acc" style="font-style:italic">Blyrk fires on words.</em></div>
    <div style="font:500 22px 'JetBrains Mono';color:#555;margin-top:14px">github.com/ashfaque-rifaye/blyrk</div></div>`

// ------------------------------------------------------------ draws
const D_ = {}
D_.intro = async (t, sc) => {
  const lt = t - sc.start, s = i => sAt(sc, i) - sc.start
  // 1. "Markets move on words." word by word
  const words = ['Markets', 'move', 'on', '<em>words.</em>']
  const k = clamp(lt / 1.6) * words.length
  $('kw').innerHTML = `<span class="kw">${words.map((w, i) => `<span style="opacity:${clamp(k - i)};display:inline-block;transform:translateY(${(1 - clamp(k - i)) * 30}px)">${w}</span>`).join(' ')}</span>`
  set($('kw'), 1 - ramp(lt, s(1) - 0.3, 0.4))
  // 2. the quote + the slide
  set($('q'), win(lt, s(1), s(3), 0.4))
  const p = clamp((lt - s(1) - 0.6) / 2.4)
  const pts = []
  for (let i = 0; i <= 80 * p; i++) { const x = i / 80; pts.push(`${x * 1080},${40 + Math.pow(x, 1.7) * 220 + Math.sin(i * 1.3) * 6}`) }
  $('dropl').setAttribute('points', pts.join(' '))
  $('dropt').textContent = `BTC ▼${(1.4 * p).toFixed(2)}%`
  set($('drop'), win(lt, s(1) + 0.4, s(3), 0.4))
  // 3. the scramble on a phone
  const notes = ['📰 Fed: December cut “not a foregone conclusion”', '📉 BTC −1.2% in 40 seconds', '🔒 Unlock to view', '⏳ Loading trading app…', '📉 BTC −1.4%']
  const n = clamp((lt - s(3)) / 2.6) * notes.length
  $('phs').innerHTML = notes.map((x, i) => `<div style="opacity:${clamp(n - i)};transform:translateY(${(1 - clamp(n - i)) * -20}px);background:#fff;border-radius:18px;padding:14px 16px;margin-bottom:12px;font:600 18px Inter;box-shadow:0 8px 20px rgba(0,0,0,.08)">${x}</div>`).join('')
  set($('ph'), win(lt, s(3) - 0.1, s(4) + 0.2, 0.4), 0, 0.9 + 0.1 * ramp(lt, s(3), 0.5), 0)
  $('ph').style.transform += ` rotate(${-6 + 6 * ramp(lt, s(3), 1)}deg)`
  set($('gone'), win(lt, s(3) + 1.6, s(4) + 0.4, 0.4))
  // 4. the glasses arrive spinning, then the wordmark
  const g0 = s(4) - 0.2
  const go = ramp(lt, g0, 0.6)
  G.setHud(img(D.splash), 1)
  G.render({ yaw: lerp(Math.PI * 3, 0.3, easeOut((lt - g0) / 3)), pitch: 0.12, dist: lerp(26, 12.5, easeOut((lt - g0) / 2.5)), ty: 0.9 })
  $('gl').style.opacity = go
  set($('logo'), ramp(lt, g0 + 1.4, 0.7), (1 - ramp(lt, g0 + 1.4, 0.7)) * 24)
  particles(t, ramp(lt, g0 + 0.8, 1), 960, 420, 380)
}
D_.maya = async (t, sc) => {
  const lt = t - sc.start, st = sessT(t, sc)
  set($('persona'), ramp(lt, 0, 0.6), (1 - ramp(lt, 0, 0.6)) * 30)
  const lens = img(lensSrc(st)); await ready(lens)
  $('roi').src = lens.src
  set($('ro'), ramp(lt, sAt(sc, 2) - sc.start, 0.6), (1 - ramp(lt, sAt(sc, 2) - sc.start, 0.6)) * 30)
  G.setHud(lens, 1.1)
  G.render({ yaw: -0.5 + 0.22 * Math.sin(lt * 0.35), pitch: 0.1, dist: 13.5, tx: 2.7, ty: 0.7 })
  $('gl').style.opacity = ramp(lt, 0.3, 0.8)
  set($('rule'), ramp(lt, sAt(sc, 4) - sc.start, 0.6), (1 - ramp(lt, sAt(sc, 4) - sc.start, 0.6)) * 24)
  particles(t, 0)
}
D_.live = async (t, sc) => {
  const lt = t - sc.start, st = sessT(t, sc)
  const lens = img(lensSrc(st)); await ready(lens)
  $('roi').src = lens.src
  set($('ro'), ramp(lt, 0.1, 0.5))
  $('px').innerHTML = chartSVG(st, 708, 226)
  set($('px'), ramp(lt, 0.3, 0.5))
  G.setHud(lens, 1.1)
  G.render({ yaw: 0.45 + 0.08 * Math.sin(lt * 0.5), pitch: 0.08, dist: 13.5, tx: -2.6, ty: 0.4 })
  $('gl').style.opacity = 1
  particles(t, 0)
}
async function drawAction(t, sc, kind) {
  const lt = t - sc.start, st = sessT(t, sc)
  const lens = img(lensSrc(st)); await ready(lens)
  $('roi').src = lens.src
  set($('ro'), ramp(lt, 0, 0.4), 0, 0.97 + 0.03 * ramp(lt, 0, 0.6))
  G.setHud(lens, 1.25)
  G.render({ yaw: -0.42 + 0.12 * Math.sin(lt * 0.4), pitch: 0.1, dist: 16, tx: 3.05, ty: 1.75 })
  $('gl').style.opacity = 1
  const sig = D.session.events.find(x => x.e.type === 'signal' && x.e.signal.id === sc.signalId)?.e.signal
  const trade = D.session.events.find(x => x.e.type === 'trade' && x.e.trade.signalId === sc.signalId)
  if (sig) $('c1t').innerHTML = kind === 'trigger'
    ? `Rule <b>“${esc(sig.trigger?.when ?? '')}”</b><br/>≈ heard <b class="acc">“${esc(sig.quote)}”</b>`
    : `<b class="acc">${sig.direction.toUpperCase()}</b> · ${esc(sig.headline)}<br/>“${esc(sig.quote)}”`
  const filled = trade && st >= trade.t
  $('c2t').innerHTML = filled
    ? `${trade.e.trade.guard.map(g => `<span class="chip g">✓ ${g}</span>`).join('')}<div style="font:700 26px Inter;margin-top:10px">${trade.e.trade.side} ${trade.e.trade.qty} BTC @ ${fmt(trade.e.trade.price)}</div><div style="font:500 20px 'JetBrains Mono';color:#555;margin-top:4px">Binance testnet · order #${trade.e.trade.orderId ?? 'paper'}</div>`
    : `<div style="font:600 24px Inter;color:#555">${kind === 'trigger' ? 'Auto-executes in 3 s · swipe to cancel' : 'One tap on the glasses'}</div>`
  set($('c1'), ramp(lt, 0.2, 0.5), (1 - ramp(lt, 0.2, 0.5)) * 24)
  set($('c2'), ramp(lt, 0.9, 0.5), (1 - ramp(lt, 0.9, 0.5)) * 24)
  $('px').innerHTML = chartSVG(st, 772, 154)
  set($('px'), ramp(lt, 1.4, 0.5))
  particles(t, 0)
}
D_.trigger = (t, sc) => drawAction(t, sc, 'trigger')
D_.readd = (t, sc) => drawAction(t, sc, 'readd')
D_.sync = async (t, sc) => {
  const lt = t - sc.start, st = sessT(t, sc)
  const cut = sAt(sc, 1) - sc.start // after "...fires on its own." the surfaces take over
  if (lt < cut) {
    const lens = img(lensSrc(st)); await ready(lens)
    G.setHud(lens, 1.25)
    G.render({ yaw: 0.04, pitch: 0.05, dist: 6, tx: 1.4, lookX: 2.8, ty: 0.15 })
    $('gl').style.opacity = 1 - ramp(lt, cut - 0.4, 0.4)
    for (const id of ['lap', 'ph2', 'tg', 'nt', 'au', 'lbl1', 'lbl2']) set($(id), 0)
    return particles(t, 0)
  }
  $('gl').style.opacity = 0
  const surfT = D.live.b - 1 + (lt - cut) * 0.6 // console footage around the end of the session
  const d = img(deskSrc(surfT)), p = img(phoneSrc(surfT)); await Promise.all([ready(d), ready(p)])
  $('lapi').src = d.src; $('phi').src = p.src
  const u = lt - cut
  set($('lap'), ramp(u, 0, 0.6), (1 - ramp(u, 0, 0.6)) * 40); set($('lbl1'), ramp(u, 0.3, 0.5))
  set($('ph2'), ramp(u, 0.7, 0.6), (1 - ramp(u, 0.7, 0.6)) * 40); set($('lbl2'), ramp(u, 1, 0.5))
  const tr = D.session.events.filter(x => x.e.type === 'trade').map(x => x.e.trade)
  $('tg').innerHTML = D.screens.telegram
    ? `<div class="eyebrow" style="font-size:12px;margin:2px 4px 8px">telegram · real chat with @Blyrk_bot</div><img src="${D.screens.telegram}" style="width:100%;border-radius:12px"/>`
    : `<div class="eyebrow" style="font-size:13px">telegram · @Blyrk_bot</div>${tr.slice(0, 2).map(x => `<div style="font:600 19px Inter;margin-top:10px">${x.side === 'SELL' ? '🔻' : '🟢'} ${x.side} ${x.qty} BTC @ ${fmt(x.price)}</div><div style="font:500 15px Inter;color:#666">Binance testnet #${x.orderId}</div>`).join('')}`
  set($('tg'), ramp(u, 1.6, 0.5), (1 - ramp(u, 1.6, 0.5)) * 30)
  $('nt').innerHTML = D.screens.notion
    ? `<div class="eyebrow" style="font-size:12px;margin:2px 4px 8px">notion · the session journal blyrk wrote</div><img src="${D.screens.notion}" style="width:100%;border-radius:12px"/>`
    : `<div class="eyebrow" style="font-size:13px">notion · session journal</div><div style="font:700 24px Inter;margin-top:8px">🎙️ Blyrk · FOMC presser</div><div style="font:500 17px Inter;color:#555;margin-top:6px">${esc(D.recap.lines[0])} · ${esc(D.recap.lines[1])}</div><div style="font:500 16px Inter;color:#777;margin-top:6px">Recap · Blyrk Alpha · Word triggers · Signals · Trades · Audit trail · Transcript</div>`
  set($('nt'), ramp(u, 2.4, 0.5), (1 - ramp(u, 2.4, 0.5)) * 30)
  $('au').innerHTML = `<div class="eyebrow" style="font-size:13px">audit trail · sha-256 chain</div><div style="font:700 24px Inter;margin-top:6px"><span class="acc">✓ verified</span> · ${D.audit.entries} entries</div><div style="margin-top:8px"><span class="chip g">wearer</span><span class="chip" style="background:#fff6dc;border-color:#f1dfa4;color:#8a6a00">rule</span><span class="chip" style="background:#efe9ff;border-color:#d8ccff;color:#5b3fbf">ai</span><span class="chip r">guard</span></div>`
  set($('au'), ramp(u, 3.2, 0.5), (1 - ramp(u, 3.2, 0.5)) * 30)
  particles(t, 0)
}
D_.outro = async (t, sc) => {
  const lt = t - sc.start
  const vs = D.recap.vsHold
  $('alphan').textContent = `+$${(vs * ramp(lt, 0.2, 1.8)).toFixed(2)}`
  set($('alpha'), win(lt, 0, sAt(sc, 2) - sc.start + 0.2, 0.5))
  $('mets').innerHTML = [[D.eval.signalAccuracy, 'market-moving lines caught'], [D.eval.triggerAccuracy, 'trigger paraphrases matched'], [(D.eval.medianLatencyMs / 1000).toFixed(1) + ' s', 'quote to verdict']]
    .map(([n, l], i) => `<div class="metric" style="text-align:center;opacity:${win(lt, sAt(sc, 2 + i) - sc.start, sAt(sc, 5) - sc.start, 0.4)}"><div class="n">${n}</div><div class="l">${l}</div></div>`).join('')
  const h0 = sAt(sc, 5) - sc.start - 0.6
  G.setHud(img(D.splash), 1)
  G.render({ yaw: 0.3 + Math.max(0, lt - h0) * 0.5, pitch: 0.14, dist: lerp(20, 13.5, easeOut((lt - h0) / 2)), ty: 1.9 })
  $('gl').style.opacity = ramp(lt, h0, 0.6)
  set($('logo'), ramp(lt, h0 + 0.6, 0.7), (1 - ramp(lt, h0 + 0.6, 0.7)) * 24)
  particles(t, ramp(lt, h0, 1), 960, 360, 420)
}

// ------------------------------------------------------------ frame
window.renderAt = async t => {
  if (!built) {
    D = window.DATA
    G = createGlasses($('gl'))
    G.resize(1920, 1080)
    built = true
  }
  const sc = D.timeline.find(s => t >= s.start && t < s.end) ?? D.timeline.at(-1)
  if (current !== sc) {
    current = sc
    $('ui').innerHTML = (B[sc.draw] ?? (() => ''))(sc)
    $('gl').style.opacity = 0
  }
  // background drift
  document.documentElement.style.setProperty('--bx', `${30 + 10 * Math.sin(t * 0.13)}%`)
  document.documentElement.style.setProperty('--by', `${20 + 8 * Math.cos(t * 0.11)}%`)
  $('blob1').style.transform = `translate(${40 * Math.sin(t * 0.2)}px, ${30 * Math.cos(t * 0.17)}px)`
  $('blob2').style.transform = `translate(${30 * Math.cos(t * 0.15)}px, ${40 * Math.sin(t * 0.19)}px)`
  await D_[sc.draw](t, sc)
  // scene fade
  const f = Math.min(ramp(t, sc.start, 0.3), 1 - ramp(t, sc.end - 0.25, 0.25))
  $('ui').style.opacity = f
  // who is speaking
  const badge = $('badge'), sub = $('sub')
  if (sc.kind === 'live') {
    const line = sc.live.lines.filter(l => t >= l.at).at(-1)
    badge.className = 'live'; $('badge-t').textContent = `live audio · ${(line?.who ?? 'the event').replace('CHAIR', 'the chair').replace('REPORTER', 'a reporter')}`
    sub.className = 'live'
    sub.innerHTML = line ? `<div class="who">${esc(line.who === 'CHAIR' ? 'The chair' : line.who === 'REPORTER' ? 'A reporter' : line.who)}</div><div class="q">“${esc(line.text)}”</div>` : ''
  } else if (sc.narr) {
    const s = sentences(sc).find(x => t >= x.at && t < x.end + 0.15)
    badge.className = 'narr'; $('badge-t').textContent = 'narrator'
    sub.className = 'narr'
    sub.innerHTML = s ? `<span>${esc(s.text)}</span>` : ''
  } else { sub.innerHTML = '' }
  set(badge, Math.min(ramp(t, sc.start + 0.1, 0.3), 1))
}
document.title = 'stage-ready'
