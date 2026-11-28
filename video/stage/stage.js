// Deterministic stage: window.renderAt(t) draws any moment of the film from
// window.DATA (timeline, captured session, eval). No CSS transitions/animations:
// everything is a pure function of t so every rendered frame is reproducible.
const $ = id => document.getElementById(id)
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const ease = x => (x = clamp(x), x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const ramp = (t, a, d) => ease((t - a) / d) // 0 -> 1 from a over d seconds
const win = (t, a, b, f = 0.5) => Math.min(ramp(t, a, f), 1 - ramp(t, b - f, f)) // visible in [a,b] with fades
const fmt = n => Math.round(n).toLocaleString('en-US')
const usd = n => (n < 0 ? '-$' : '+$') + Math.abs(n).toFixed(2)
const mmss = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0')
function set(el, o, y = 0, s = 1) {
  el.style.opacity = o
  el.style.transform = `translateY(${y}px) scale(${s})`
  el.style.visibility = o <= 0.001 ? 'hidden' : 'visible'
}

let D, built = false
const sceneOf = t => D.timeline.find(s => t >= s.start && t < s.end) ?? D.timeline[D.timeline.length - 1]

/** Sentence start times inside a narration segment (proportional to length). */
function sentences(seg) {
  if (!seg?.narr) return []
  const parts = seg.narr.text.match(/[^.!?]+[.!?]+["”]?\s*/g) ?? [seg.narr.text]
  const total = parts.reduce((s, p) => s + p.length, 0)
  let acc = 0
  return parts.map(p => {
    const s = { text: p.trim(), at: seg.narr.start + (acc / total) * seg.narr.dur, end: 0 }
    acc += p.length
    s.end = seg.narr.start + (acc / total) * seg.narr.dur
    return s
  })
}
const sentAt = (seg, i) => sentences(seg)[i]?.at ?? seg.start

// ---------------------------------------------------------------- session data
let caps = [], sigs = [], trades = [], snaps = [], recapEv = null
function prep() {
  const ev = D.session.events
  caps = ev.filter(x => x.e.type === 'caption')
  sigs = ev.filter(x => x.e.type === 'signal')
  trades = ev.filter(x => x.e.type === 'trade')
  snaps = ev.filter(x => x.e.type === 'snapshot' && x.e.snapshot.status === 'live')
  recapEv = ev.find(x => x.e.type === 'recap')
}
const lastBefore = (arr, st) => { let r = null; for (const x of arr) { if (x.t <= st) r = x; else break } return r }
function frameAt(st) {
  const f = D.session.frames
  let lo = 0, hi = f.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (f[m].t <= st) lo = m; else hi = m - 1 }
  return D.session.base + f[lo].file
}

// ---------------------------------------------------------------- build static DOM once
function build() {
  // story: the manual race
  const race = [['Find the headline', '0:04'], ['Open the app', '0:09'], ['Find the ticker', '0:13'], ['Size the order', '0:19']]
  $('st-race').innerHTML = race.map(([a, b], i) =>
    `<div class="card" id="race${i}" style="position:relative;width:330px;text-align:center"><h4>step ${i + 1}</h4><div style="font:700 30px Unbounded">${a}</div><div class="mono red" style="font-size:40px;margin-top:10px">${b}</div></div>`).join('')
  // how: pipeline
  const nodes = [
    ['G2 microphone', '16 kHz PCM from the glasses, or your desk on Telegram'],
    ['Gemini · Vertex AI', 'speech to text, in ~1 s'],
    ['Claude Haiku', 'is it market-moving? does it satisfy a word trigger?'],
    ['Rules + Reflex Guard', 'deterministic sizing; size, pace, drift, loss checks'],
  ]
  $('how-nodes').innerHTML = nodes.map(([b, s], i) => `<div class="node" id="hn${i}" style="left:${100 + i * 380}px;top:300px;width:330px"><b>${b}</b><span>${s}</span></div>`).join('') +
    [['Binance testnet', 'order'], ['Telegram', 'trade card'], ['Notion', 'session journal']].map(([b, s], i) =>
      `<div class="node" id="ho${i}" style="left:1640px;top:${230 + i * 125}px;width:250px;padding:14px 18px"><b style="font-size:20px">${b}</b><span>${s}</span></div>`).join('')
  const ev = D.eval
  const metrics = [
    [ev.signalAccuracy, 'market-moving lines caught (labeled test set)'],
    [ev.triggerAccuracy, 'word-trigger paraphrases matched'],
    [(ev.medianLatencyMs / 1000).toFixed(1) + ' s', 'median, quote to verdict'],
    ['$0.002', 'AI cost of a full session'],
  ]
  $('how-metrics').innerHTML = metrics.map(([n, l], i) => `<div class="metric" id="hm${i}" style="left:${120 + i * 440}px;top:640px"><div class="n g">${n}</div><div class="l">${l}</div></div>`).join('')
  $('cl-chips').innerHTML = ['Even Hub SDK', 'Claude Haiku', 'Gemini on Vertex AI', 'Binance testnet', 'Telegram Bot API', 'Notion API'].map(c => `<span class="chip">${c}</span>`).join('')
  // recap cards: exactly what Blyrk posts
  const tr = trades.map(x => x.e.trade)
  const t0 = tr[0]
  const sig0 = sigs[0]?.e.signal
  $('rc-tg').innerHTML = `<h4>Telegram · trade card Blyrk posts</h4>
    <div style="font:600 26px Inter">🔻 SELL ${t0.qty} BTC @ ${fmt(t0.price)}</div>
    <div style="font:italic 500 22px Inter;color:#cfe;margin-top:8px">🎙 “${sig0.quote}”</div>
    <div style="font:500 20px Inter;color:#a9bcb0;margin-top:8px">⚡ Word trigger: if ${sig0.trigger?.when ?? ''}</div>
    <div style="font:500 20px Inter;color:#a9bcb0;margin-top:6px">FOMC presser · ${t0.reason}</div>
    <div style="font:500 20px Inter;color:#a9bcb0;margin-top:6px">🛡 Reflex Guard: ${t0.guard.join(' · ')}</div>
    <div style="font:500 18px Inter;color:#6f8577;margin-top:10px">— sent from Even G2 via Blyrk</div>`
  const lines = recapEv.e.lines
  $('rc-notion').innerHTML = `<h4>Notion · session page Blyrk writes</h4>
    <div style="font:700 30px Inter">🎙️ Blyrk · FOMC presser</div>
    <div style="margin-top:12px;padding:12px 14px;border-radius:10px;background:#141c17;font:500 19px Inter">📈 ${lines[0]} · ${lines[1]}</div>
    <div style="font:700 22px Inter;margin-top:16px">Recap</div>
    ${lines.slice(3, 5).map(l => `<div style="font:500 18px/1.4 Inter;color:#cfdcd3;margin-top:6px">• ${l}</div>`).join('')}
    <div style="font:700 22px Inter;margin-top:14px">Blyrk Alpha · Word triggers · Signals · Trades · Voice notes · Transcript</div>`
}

// ---------------------------------------------------------------- scenes
function drawStory(t, sc) {
  const s = i => sentAt(sc, i)
  set($('st-clock'), win(t, sc.start, s(1) + 0.3), (1 - ramp(t, sc.start, 1.2)) * 20)
  set($('st-k1'), win(t, sc.start + 0.8, s(1) + 0.3))
  // the quote types in during sentence 2
  const q = '“…not a foregone conclusion.”'
  const n = Math.floor(clamp((t - s(1)) / 1.8) * q.length)
  $('st-quote').textContent = q.slice(0, Math.max(1, n))
  set($('st-quote'), win(t, s(1), s(3)))
  // the chart slides
  const cv = $('st-chart'), prog = clamp((t - s(1) - 1.2) / 3.5)
  if (!cv.firstChild) cv.innerHTML = '<svg width="1200" height="300"><polyline id="st-line" fill="none" stroke="#ff5d6c" stroke-width="6" stroke-linecap="round"/><text id="st-pct" x="1200" y="40" text-anchor="end" font-family="Unbounded" font-size="56" fill="#ff5d6c"></text></svg>'
  const pts = []
  for (let i = 0; i <= 60 * prog; i++) { const x = i / 60; pts.push(`${x * 1200},${60 + Math.pow(x, 1.6) * 200 + Math.sin(i * 1.7) * 6}`) }
  $('st-line').setAttribute('points', pts.join(' '))
  $('st-pct').textContent = `BTC ▼${(1.4 * Math.pow(prog, 1.3)).toFixed(2)}%`
  set(cv, win(t, s(1) + 1, s(3)))
  // the manual race
  for (let i = 0; i < 4; i++) set($('race' + i), win(t, s(3) + i * 0.9, s(5) + 0.2), (1 - ramp(t, s(3) + i * 0.9, 0.5)) * 30)
  set($('st-race'), 1)
  set($('st-gone'), win(t, s(4), s(5) + 0.2))
  set($('st-words'), win(t, s(5), sc.end + 1, 0.6), 0, 0.96 + 0.04 * ramp(t, s(5), 2))
}

function drawBrand(t, sc) {
  const lt = t - sc.start
  document.querySelectorAll('#br-mark .mk').forEach((p, i) => {
    const len = 40
    p.style.strokeDasharray = len
    p.style.strokeDashoffset = len * (1 - ramp(lt, 0.1 + i * 0.25, 1.1))
  })
  set($('br-word'), ramp(lt, 0.9, 0.9), (1 - ramp(lt, 0.9, 0.9)) * 24)
  set($('br-tag'), ramp(lt, 1.8, 0.9))
}

/** session time for a demo scene: maps [start,end] onto [a,b] of the capture */
const sessT = (t, sc) => sc.sess.a + ((t - sc.start) / (sc.end - sc.start)) * (sc.sess.b - sc.sess.a)

function drawTV(st) {
  const c = lastBefore(caps, st)
  $('tv-who').textContent = c ? c.e.who : ''
  $('tv-said').textContent = c ? c.e.text : 'The briefing is about to begin.'
  const snap = lastBefore(snaps, st)
  if (snap) {
    const s = snap.e.snapshot, ch = s.changePct
    $('tv-tick').innerHTML = `BTC ${fmt(s.price)} <span style="color:${ch < 0 ? 'var(--red)' : '#4ade80'}">${ch < 0 ? '▼' : '▲'}${Math.abs(ch).toFixed(2)}%</span>`
  }
  $('tv-ev').textContent = 'CENTRAL BANK PRESS CONFERENCE · REPLAY'
  const sg = lastBefore(sigs, st)
  const fl = $('tv-flash')
  if (sg && st - sg.t < 6) {
    const s = sg.e.signal, dove = s.direction === 'dovish' || s.direction === 'risk_on'
    fl.className = 'flash ' + (dove ? 'dove' : 'hawk')
    fl.textContent = `${dove ? '▲' : '▼'} ${s.direction.toUpperCase().replace('_', '-')} · ${s.headline} — “${s.quote}”`
    set(fl, clamp((st - sg.t) / 0.4) * (1 - clamp((st - sg.t - 5.5) / 0.5)))
  } else set(fl, 0)
}

function drawChart(st, a, b) {
  const box = $('chart')
  if (!box.firstChild) box.innerHTML = `<svg width="1780" height="250"><rect x="0" y="0" width="1780" height="250" rx="16" fill="#0a0f0c" stroke="#1d2b22"/>
    <text x="24" y="38" font-family="Inter" font-weight="600" font-size="16" letter-spacing="3" fill="#6f8577">BTC · REPLAY TAPE · TRADES FROM THE LENS</text>
    <polyline id="ch-line" fill="none" stroke="#3dff7a" stroke-width="3"/><g id="ch-marks"></g></svg>`
  const pts = snaps.filter(x => x.t >= a && x.t <= b)
  if (!pts.length) return
  const lo = Math.min(...pts.map(x => x.e.snapshot.price)), hi = Math.max(...pts.map(x => x.e.snapshot.price))
  const X = t => 30 + ((t - a) / (b - a)) * 1720
  const Y = p => 215 - ((p - lo) / Math.max(1, hi - lo)) * 150
  $('ch-line').setAttribute('points', pts.filter(x => x.t <= st).map(x => `${X(x.t)},${Y(x.e.snapshot.price)}`).join(' '))
  let marks = ''
  for (const s of sigs) if (s.t <= st && s.t >= a) marks += `<line x1="${X(s.t)}" x2="${X(s.t)}" y1="50" y2="225" stroke="#ffcf4d" stroke-dasharray="4 6" opacity=".7"/><text x="${X(s.t) + 8}" y="64" font-family="Inter" font-size="15" fill="#ffcf4d">“${s.e.signal.headline}”</text>`
  for (const x of trades) if (x.t <= st && x.t >= a) {
    const tr = x.e.trade, sell = tr.side === 'SELL'
    const y = Y(tr.price)
    marks += `<circle cx="${X(x.t)}" cy="${y}" r="9" fill="${sell ? '#ff5d6c' : '#4ade80'}"/><text x="${X(x.t) + 14}" y="${y + (sell ? -12 : 26)}" font-family="Inter" font-weight="700" font-size="17" fill="${sell ? '#ff8f9a' : '#86efac'}">${tr.side} ${tr.qty} @ ${fmt(tr.price)}</text>`
  }
  $('ch-marks').innerHTML = marks
}

function lensAt(el, x, y, w) {
  el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.width = w + 'px'; el.style.height = w / 2 + 'px'
}

function drawSetup(t, sc) {
  const st = sessT(t, sc)
  $('lens-img').src = frameAt(st)
  lensAt($('lens'), 700, 150, 1152)
  set($('lens'), ramp(t, sc.start, 0.6))
  const lbl = $('lens-label'); lbl.style.left = '700px'; lbl.style.top = '745px'; set(lbl, ramp(t, sc.start + 0.4, 0.6))
  set($('tv'), 0); set($('chart'), 0); set($('callout'), 0)
  const s1 = sentAt(sc, 1), s2 = sentAt(sc, 3) // step 2 spans "arm..." + the spoken example
  const side = $('side')
  if (t < s1) side.innerHTML = `<div class="kicker">step 1</div><div class="mid" style="margin-top:14px">Pick what you’re listening to.</div><div style="margin-top:28px">${['FOMC presser · BTC', 'CPI print · BTC', 'Core devs call · ETH', 'Desk voice notes · SOL'].map(c => `<span class="chip">${c}</span>`).join('')}</div>`
  else if (t < s2) side.innerHTML = `<div class="kicker">step 2</div><div class="mid" style="margin-top:14px">Arm a word trigger. <span class="g">Out loud.</span></div><div class="serif-q" style="font-size:38px;margin-top:28px">“If they say the labor market is weakening, sell a quarter.”</div>`
  else side.innerHTML = ''
  set(side, t < s2 ? win(t, sc.start + 0.5, s2 + 0.2) : 0)
  const big = $('demo-big')
  big.style.display = 'block'; big.style.top = '820px'; big.style.fontSize = '64px'
  big.innerHTML = 'Limit orders fire on price. <span class="g">Blyrk fires on words.</span>'
  set(big, win(t, s2 - 0.2, sc.end + 0.5))
}

function drawLive(t, sc) {
  const st = sessT(t, sc)
  $('lens-img').src = frameAt(st)
  lensAt($('lens'), 880, 90, 970)
  set($('lens'), 1)
  const lbl = $('lens-label'); lbl.style.left = '880px'; lbl.style.top = '600px'; set(lbl, 1)
  set($('tv'), ramp(t, sc.start, 0.7))
  drawTV(st)
  set($('chart'), ramp(t, sc.start + 0.3, 0.7))
  drawChart(st, sc.sess.a, sc.sess.b)
  set($('side'), 0); set($('demo-big'), 0)
  // callouts tied to what happened in the capture
  const co = $('callout')
  co.style.left = '880px'; co.style.top = '640px'; co.style.width = '970px'; co.style.padding = '14px 22px'
  const s1 = sigs[0], f1 = trades[0], f2 = trades[1], s3 = sigs.find(x => x.e.signal.trigger && x !== s1)
  let html = '', o = 0
  if (s1 && st >= s1.t && st < s1.t + 3.2) {
    o = win(st, s1.t, s1.t + 3.2, 0.3)
    html = `<h4 style="margin:0 0 4px">meaning match · claude haiku</h4><div style="font:500 21px Inter">Rule <b>“${s1.e.signal.trigger.when}”</b> ≈ heard <b class="g">“${s1.e.signal.quote}”</b></div>`
  } else if (f1 && st >= f1.t && st < f1.t + 5) {
    o = win(st, f1.t, f1.t + 5, 0.3)
    html = `<h4 style="margin:0 0 4px">sold in 3 s · binance testnet</h4><div style="font:500 21px Inter">Reflex Guard ${f1.e.trade.guard.map(g => `<span class="g">■</span> ${g}`).join('  ')} · trade card → Telegram</div>`
  } else if (f2 && st >= f2.t - 0.3 && st < f2.t + 4.5) {
    o = win(st, f2.t - 0.3, f2.t + 4.5, 0.3)
    html = `<h4 style="margin:0 0 4px">one tap</h4><div style="font:500 21px Inter">Bought back ${f2.e.trade.qty} BTC near the low, @ ${fmt(f2.e.trade.price)}</div>`
  } else if (s3 && st >= s3.t && st < s3.t + 5) {
    o = win(st, s3.t, s3.t + 5, 0.3)
    html = `<h4 style="margin:0 0 4px">your spoken trigger</h4><div style="font:500 21px Inter">“${s3.e.signal.trigger.when}” ≈ <b class="g">“${s3.e.signal.quote}”</b></div>`
  }
  co.style.display = 'block'; co.innerHTML = html; set(co, o)
}

function drawRecap(t, sc) {
  const lt = t - sc.start
  $('rc-img').src = frameAt(D.session.frames[D.session.frames.length - 1].t)
  set($('rc-lens'), ramp(lt, 0, 0.6))
  const vs = Number((recapEv.e.lines[1].match(/vs hold ([+-]\$[\d.]+)/) ?? [, '+$0'])[1].replace('$', ''))
  $('rc-alpha').innerHTML = `<span class="g">${usd(vs * ramp(lt, 0.6, 2.2))}</span>`
  set($('rc-alpha').parentElement, ramp(lt, 0.4, 0.6))
  set($('rc-tg'), ramp(lt, sentAt(sc, 1) - sc.start, 0.7), (1 - ramp(lt, sentAt(sc, 1) - sc.start, 0.7)) * 30)
  set($('rc-notion'), ramp(lt, sentAt(sc, 1) - sc.start + 1.2, 0.7), (1 - ramp(lt, sentAt(sc, 1) - sc.start + 1.2, 0.7)) * 30)
}

function drawHow(t, sc) {
  const lt = t - sc.start
  const per = Math.max(1.2, (sentAt(sc, 1) - sc.start) / 5)
  for (let i = 0; i < 4; i++) set($('hn' + i), ramp(lt, 0.3 + i * per, 0.5), (1 - ramp(lt, 0.3 + i * per, 0.5)) * 24)
  for (let i = 0; i < 3; i++) set($('ho' + i), ramp(lt, 0.3 + 4 * per + i * 0.25, 0.5))
  // wires with a travelling pulse
  let w = ''
  for (let i = 0; i < 3; i++) {
    const x1 = 100 + i * 380 + 330, x2 = 100 + (i + 1) * 380, y = 360, p = ramp(lt, 0.3 + (i + 1) * per - 0.3, 0.4)
    w += `<line x1="${x1}" y1="${y}" x2="${x1 + (x2 - x1) * p}" y2="${y}" stroke="#3dff7a" stroke-width="3"/>`
    const pulse = ((lt * 0.9 + i * 0.3) % 1)
    if (p >= 1) w += `<circle cx="${x1 + (x2 - x1) * pulse}" cy="${y}" r="6" fill="#3dff7a"/>`
  }
  const ox = 100 + 3 * 380 + 330
  for (let i = 0; i < 3; i++) {
    const p = ramp(lt, 0.3 + 4 * per + i * 0.25, 0.4), y2 = 265 + i * 125
    w += `<path d="M${ox} 360 C ${ox + 50} 360, ${ox + 50} ${y2}, ${ox + 100 * p} ${y2}" fill="none" stroke="#3dff7a" stroke-width="2.5" opacity="${p}"/>`
  }
  $('how-wires').innerHTML = w
  const m0 = sentAt(sc, 1) - sc.start
  for (let i = 0; i < 4; i++) set($('hm' + i), ramp(lt, m0 + i * 0.9, 0.6), (1 - ramp(lt, m0 + i * 0.9, 0.6)) * 26)
}

function drawClose(t, sc) {
  const lt = t - sc.start
  set($('cl-lock'), ramp(lt, 0, 0.8), (1 - ramp(lt, 0, 0.8)) * 20)
  set($('cl-tag'), ramp(lt, 0.6, 0.8))
  set($('cl-chips'), ramp(lt, 1.2, 0.8))
  set($('cl-url'), ramp(lt, 1.6, 0.8))
}

const DRAW = { story: drawStory, brand: drawBrand, setup: drawSetup, live: drawLive, recap: drawRecap, how: drawHow, close: drawClose }
const SECTION = { story: 's-story', brand: 's-brand', setup: 's-demo', live: 's-demo', recap: 's-recap', how: 's-how', close: 's-close' }

window.renderAt = async t => {
  if (!built) { D = window.DATA; prep(); build(); built = true }
  const sc = sceneOf(t)
  for (const id of new Set(Object.values(SECTION))) $(id).style.display = id === SECTION[sc.id] ? 'block' : 'none'
  // scene fade from/to black
  const fade = Math.min(ramp(t, sc.start, 0.35), 1 - ramp(t, sc.end - 0.35, 0.35))
  $(SECTION[sc.id]).style.opacity = sc.id === 'live' && t < sc.start + 0.4 ? 1 : fade
  DRAW[sc.id](t, sc)
  // burned-in subtitles from the narration
  const sub = sentences(sc).find(s => t >= s.at && t < s.end + 0.2)
  $('sub').textContent = sub ? sub.text : ''
  const img = document.querySelector(`#${SECTION[sc.id]} .lens img`)
  if (img && !img.complete) await img.decode().catch(() => {})
}
