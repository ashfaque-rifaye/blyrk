import {
  waitForEvenAppBridge,
  TextContainerProperty,
  ImageContainerProperty,
  ImageRawDataUpdate,
  ListContainerProperty,
  ListItemContainerProperty,
  CreateStartUpPageContainer,
  RebuildPageContainer,
  TextContainerUpgrade,
  MenuContainerProperty,
  MenuItemProperty,
  OsEventTypeList,
  AudioInputSource,
} from '@evenrealities/even_hub_sdk'
import { api, connect, type Analysis, type ServerEvent, type Signal, type Snapshot, type SuggestedAction, type Trade } from './api'
import * as screens from './screens'
import { LAYOUT, setCcy, type Frame } from './screens'
import { PcmBuffer } from './audio'
import { companion, enableAudioByDefault } from './companion'

// ---------------------------------------------------------------------------
// Pages. Three layouts:
//   splash - the Blyrk logo (image) on launch
//   picker - a native list: guided tour, scenarios, live microphone
//   main   - four fixed text containers; every screen is new text in them,
//            so updates are flicker-free textContainerUpgrade calls
// ---------------------------------------------------------------------------

const IDS = { hdrL: 1, hdrR: 2, body: 3, foot: 4 } as const
type Slot = keyof typeof IDS
type Layout = 'splash' | 'picker' | 'main' | 'chart'

const MENU = { scenarios: 1, mic: 2, end: 3, intro: 4 }
const menu = () =>
  new MenuContainerProperty({
    menuItems: [
      new MenuItemProperty({ itemName: 'Scenarios', itemID: MENU.scenarios }),
      new MenuItemProperty({ itemName: 'Listen: microphone', itemID: MENU.mic }),
      new MenuItemProperty({ itemName: 'End session', itemID: MENU.end }),
      new MenuItemProperty({ itemName: 'How Blyrk works', itemID: MENU.intro }),
    ],
  })

function textSlot(slot: Slot, content: string) {
  const l = LAYOUT[slot]
  const isBody = slot === 'body'
  return new TextContainerProperty({
    xPosition: l.x,
    yPosition: l.y,
    width: l.w,
    height: l.h,
    containerID: IDS[slot],
    containerName: slot,
    content: content || ' ',
    borderWidth: isBody ? 1 : 0,
    borderColor: 7,
    borderRadius: isBody ? 8 : 0,
    paddingLength: isBody ? 10 : 4,
    textColor: slot === 'foot' ? 2 : slot === 'hdrR' ? 3 : 4,
    isEventCapture: isBody ? 1 : 0,
  })
}

const FALLBACK_SCENARIOS = [
  { id: 'fomc', name: 'FOMC presser', base: 'BTC' },
  { id: 'cpi', name: 'CPI print', base: 'BTC' },
  { id: 'devcall', name: 'Core devs call', base: 'ETH' },
  { id: 'desk', name: 'Desk voice notes', base: 'SOL' },
  { id: 'earnings', name: 'Q4 earnings call', base: 'NWSC' },
  { id: 'repo', name: 'Repo rate decision', base: 'KSTRL' },
]
type Pick = { label: string; run: () => void }
function picks(): Pick[] {
  const list = st.snap?.scenarios?.length ? st.snap.scenarios : FALLBACK_SCENARIOS
  return [
    { label: `▶ Guided tour  ·  ${list[0].name}  ·  ${list[0].base}`, run: () => void startSession('demo', list[0].id, true) },
    ...list.map(s => ({ label: `${s.name}  ·  ${s.base}`, run: () => void startSession('demo', s.id, false) })),
    { label: `Live microphone  ·  ${st.snap?.base ?? 'BTC'}  ·  what you hear`, run: () => void startSession('mic', st.snap?.scenarioId, false) },
    { label: 'How Blyrk works', run: () => showIntro(0) },
  ]
}

function pageFor(l: Layout, f: Frame) {
  if (l === 'splash') {
    return {
      containerTotalNum: 3,
      textObject: [
        // Full-screen text behind the logo collects taps (skip the splash).
        new TextContainerProperty({ xPosition: 0, yPosition: 0, width: 576, height: 288, containerID: 10, containerName: 'splashbg', content: ' ', borderWidth: 0, isEventCapture: 1, zOrderIndex: 1 }),
        new TextContainerProperty({ xPosition: 0, yPosition: 214, width: 576, height: 40, containerID: 11, containerName: 'tagline', content: '                             live captions that can trade', borderWidth: 0, textColor: 2, isEventCapture: 0, zOrderIndex: 3 }),
      ],
      imageObject: [new ImageContainerProperty({ xPosition: 144, yPosition: 50, width: 288, height: 144, containerID: 12, containerName: 'logo', zOrderIndex: 2 })],
      menuObject: menu(),
    }
  }
  if (l === 'picker') {
    const items = picks().map(p => p.label.slice(0, 62))
    return {
      containerTotalNum: 2,
      textObject: [
        new TextContainerProperty({ xPosition: 4, yPosition: 0, width: 572, height: 40, containerID: 20, containerName: 'pickhdr', content: 'BLYRK  ·  what are you listening to?', borderWidth: 0, textColor: 4, isEventCapture: 0 }),
      ],
      listObject: [
        new ListContainerProperty({
          xPosition: 0,
          yPosition: 42,
          width: 576,
          height: 246,
          containerID: 21,
          containerName: 'picker',
          borderWidth: 1,
          borderColor: 7,
          borderRadius: 8,
          paddingLength: 6,
          isEventCapture: 1,
          itemContainer: new ListItemContainerProperty({ itemCount: items.length, itemWidth: 560, isItemSelectBorderEn: 1, itemName: items }),
        }),
      ],
      menuObject: menu(),
    }
  }
  if (l === 'chart') {
    // Ticker lens: the same four text slots, with an intraday chart image above a shorter body.
    // Every container needs its own z-order once the image declares one.
    const t = (Object.keys(IDS) as Slot[]).map((s, i) => Object.assign(textSlot(s, f[s]), { zOrderIndex: i + 1 }))
    const body = t[2]
    Object.assign(body, { yPosition: 112, height: 134 })
    return {
      containerTotalNum: 6,
      textObject: t,
      // Image containers are at most 288 wide, so the chart is two halves side by side.
      imageObject: [
        new ImageContainerProperty({ xPosition: 8, yPosition: 44, width: 280, height: 64, containerID: 13, containerName: 'chartL', zOrderIndex: 5 }),
        new ImageContainerProperty({ xPosition: 288, yPosition: 44, width: 280, height: 64, containerID: 14, containerName: 'chartR', zOrderIndex: 6 }),
      ],
      menuObject: menu(),
    }
  }
  return { containerTotalNum: 4, textObject: (Object.keys(IDS) as Slot[]).map(s => textSlot(s, f[s])), menuObject: menu() }
}

const bridge = await waitForEvenAppBridge()
let layout: Layout = 'splash'
const shown: Record<Slot, string> = { hdrL: '', hdrR: '', body: '', foot: '' }
let renderChain: Promise<unknown> = Promise.resolve()

/** Intraday price line + dashed VWAP, drawn on a canvas and sent as an image (the G2 font has no chart glyphs). */
async function drawChart() {
  const a = st.analysis
  const closes = a?.closes ?? []
  if (!a || !closes.length) return
  const W = 560, H = 64, c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, H)
  const lo = Math.min(...closes, a.vwap), hi = Math.max(...closes, a.vwap)
  const X = (i: number) => 4 + (i / Math.max(1, closes.length - 1)) * (W - 16)
  const Y = (p: number) => H - 6 - ((p - lo) / (hi - lo || 1)) * (H - 12)
  g.strokeStyle = '#888'
  g.lineWidth = 1
  g.setLineDash([4, 5])
  g.beginPath()
  g.moveTo(0, Y(a.vwap))
  g.lineTo(W, Y(a.vwap))
  g.stroke()
  g.setLineDash([])
  g.strokeStyle = '#fff'
  g.lineWidth = 2.5
  g.beginPath()
  closes.forEach((p, i) => (i ? g.lineTo(X(i), Y(p)) : g.moveTo(X(i), Y(p))))
  g.stroke()
  const last = closes.length - 1
  g.fillStyle = '#fff'
  g.beginPath()
  g.arc(X(last), Y(closes[last]), 4, 0, Math.PI * 2)
  g.fill()
  for (const [i, id, name] of [[0, 13, 'chartL'], [1, 14, 'chartR']] as const) {
    const half = document.createElement('canvas')
    half.width = W / 2
    half.height = H
    half.getContext('2d')!.drawImage(c, (i * W) / 2, 0, W / 2, H, 0, 0, W / 2, H)
    const blob: Blob = await new Promise(r => half.toBlob(b => r(b!), 'image/png'))
    const bytes = new Uint8Array(await blob.arrayBuffer())
    await bridge.updateImageRawData(new ImageRawDataUpdate({ containerID: id, containerName: name, imageData: bytes })).catch(err => console.warn('chart upload failed', err))
  }
}

async function loadLogo() {
  try {
    const bytes = new Uint8Array(await (await fetch(new URL('splash.png', location.href))).arrayBuffer())
    await bridge.updateImageRawData(new ImageRawDataUpdate({ containerID: 12, containerName: 'logo', imageData: bytes }))
  } catch (err) {
    console.warn('logo load failed', err)
  }
}

/** Switch layout (rebuild), serialized with text updates. */
function setLayout(l: Layout) {
  layout = l
  const f = frame()
  renderChain = renderChain.then(async () => {
    await bridge.rebuildPageContainer(new RebuildPageContainer(pageFor(l, f)))
    if (l === 'main' || l === 'chart') Object.assign(shown, f)
    if (l === 'splash') await loadLogo()
    if (l === 'chart') await drawChart()
  })
}

const created = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(pageFor('splash', screens.ending())))
if (created !== 0) {
  // Dev hot reload: the host still holds the previous page, so rebuild it.
  await bridge.rebuildPageContainer(new RebuildPageContainer(pageFor('splash', screens.ending())))
}
await loadLogo()
// Setup step 1 on the Connect page turns green once the glasses have drawn their first page.
const helloG2 = () => void api.hello().catch(() => {})
helloG2()
setInterval(helloG2, 10_000)

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

type Mode =
  | 'splash' | 'intro' | 'picker'
  | 'live' | 'signal' | 'sending' | 'filled' | 'voice' | 'thinking' | 'command' | 'armed' | 'ending' | 'recap' | 'analysis'

const params = new URLSearchParams(location.search)
// ?audio=1 (or the simulator) plays the event's voiced audio from the companion.
if (params.get('audio') === '1') enableAudioByDefault()
const st = {
  mode: 'splash' as Mode,
  introIdx: 0,
  source: (params.get('source') === 'mic' ? 'mic' : 'demo') as 'demo' | 'mic',
  connected: false,
  snap: null as Snapshot | null,
  signal: null as Signal | null,
  signalUntil: 0,
  trade: null as Trade | null,
  telegram: false,
  undoUntil: 0,
  pending: null as SuggestedAction | null,
  transcript: '',
  message: '',
  voiceStart: 0,
  recap: null as { lines: string[]; notion: boolean; telegram: boolean } | null,
  toast: '',
  toastUntil: 0,
  returnAt: 0,
  autoAt: null as number | null, // word trigger auto-execute deadline
  queued: null as Signal | null, // a word trigger that fired while an order was on screen
  analysis: null as Analysis | null,
  holdUntil: 0, // keep a fill on screen at least this long
  armedView: null as { when: string; side: string; fraction: number } | null,
  voiceReturn: 'live' as Mode,
  lastGuard: '',
  tips: new Set<string>(), // guided tour: tips already shown
}

function showSignal(sig: Signal) {
  if (st.queued?.id === sig.id) st.queued = null
  st.signal = sig
  st.signalUntil = Date.now() + SIGNAL_SECONDS * 1000
  // A fired word trigger executes on its own after a short, cancellable countdown.
  st.autoAt = sig.trigger && sig.action ? Date.now() + TRIGGER_AUTO_SECONDS * 1000 : null
  go('signal')
  if (sig.trigger) tip('trigger', 'your word trigger heard it · swipe = cancel')
  else tip('signal', 'Claude flagged it · tap = act · swipe = skip')
}

const TRIGGER_AUTO_SECONDS = 3
const SIGNAL_SECONDS = 25
const UNDO_SECONDS = 5
const SPLASH_MS = 2600
const INTRO_KEY = 'blyrk.introSeen'

const layoutOf = (m: Mode): Layout => (m === 'splash' ? 'splash' : m === 'picker' ? 'picker' : m === 'analysis' ? 'chart' : 'main')

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function frame(): Frame {
  const s = st.snap
  const now = Date.now()
  let f: Frame
  if (st.mode === 'intro') f = screens.intro(st.introIdx)
  else if (!s) f = screens.home(null, st.source, st.connected)
  else if (st.mode === 'signal' && st.signal)
    f = screens.signal(
      s,
      st.signal,
      Math.max(0, Math.ceil((st.signalUntil - now) / 1000)),
      st.autoAt ? Math.max(0, Math.ceil((st.autoAt - now) / 1000)) : null,
    )
  else if (st.mode === 'armed' && st.armedView) f = screens.armedScreen(s, st.armedView.when, st.armedView.side, st.armedView.fraction)
  else if (st.mode === 'sending' && st.pending) f = screens.sending(s, st.pending)
  else if (st.mode === 'filled' && st.trade) f = screens.filled(s, st.trade, st.telegram, Math.max(0, Math.ceil((st.undoUntil - now) / 1000)))
  else if (st.mode === 'voice') f = screens.voice(s, 'recording', (now - st.voiceStart) / 1000)
  else if (st.mode === 'thinking') f = screens.voice(s, 'thinking', 0)
  else if (st.mode === 'command') f = screens.command(s, st.transcript, st.pending, st.message)
  else if (st.mode === 'analysis' && st.analysis) f = screens.analysis(st.analysis)
  else if (st.mode === 'ending') f = screens.ending()
  else if (st.mode === 'recap' && st.recap) f = screens.recap(st.recap.lines, st.recap.notion, st.recap.telegram)
  else f = screens.live(s, st.connected, st.source === 'mic' ? 'Listening to the room...' : 'Event starting...')
  if (st.toast && now < st.toastUntil) f = screens.toast(f, st.toast)
  return f
}

function render() {
  if (layoutOf(st.mode) !== layout) setLayout(layoutOf(st.mode))
  if (layout === 'main' || layout === 'chart') {
    const f = frame()
    for (const slot of Object.keys(IDS) as Slot[]) {
      const content = f[slot] || ' '
      if (shown[slot] === content) continue
      shown[slot] = content
      renderChain = renderChain.then(() =>
        bridge
          .textContainerUpgrade(new TextContainerUpgrade({ containerID: IDS[slot], containerName: slot, content }))
          .catch(err => console.warn('upgrade failed', slot, err)),
      )
    }
  }
  const status = document.getElementById('app')
  if (status) status.textContent = `${st.connected ? 'Connected' : 'Connecting…'} · ${st.mode}`
}

function toast(text: string, ms = 2500) {
  st.toast = text
  st.toastUntil = Date.now() + ms
  render()
}

/** Guided tour: explain each capability the first time it appears. */
function tip(key: string, text: string) {
  if (!st.snap?.tour || st.tips.has(key)) return
  st.tips.add(key)
  toast(`TIP > ${text}`, 6500)
}

function go(mode: Mode) {
  // Outside a session there is no live view: home is the event picker.
  if (mode === 'live' && st.snap && st.snap.status !== 'live') mode = 'picker'
  st.mode = mode
  render()
}

function showIntro(i: number) {
  st.introIdx = i
  go('intro')
}

function afterSplash() {
  if (st.mode !== 'splash') return
  let seen = false
  try {
    seen = localStorage.getItem(INTRO_KEY) === '1' || params.get('intro') === 'skip'
  } catch {
    /* storage unavailable: show the intro */
  }
  if (st.snap?.status === 'live') go('live')
  else if (seen) go('picker')
  else showIntro(0)
}
setTimeout(afterSplash, SPLASH_MS)

// Timers: countdowns, auto-return to the live view.
setInterval(() => {
  const now = Date.now()
  if (st.mode === 'signal' && st.autoAt && now >= st.autoAt && st.signal?.action) {
    st.autoAt = null
    void runAction(st.signal.action, st.signal, true)
  }
  if (st.mode === 'signal' && now > st.signalUntil) go('live')
  if (st.mode === 'armed' && now > st.returnAt) go(st.snap?.status === 'live' ? 'live' : 'picker')
  if (st.mode === 'filled' && now > Math.max(st.undoUntil + 1500, st.holdUntil)) {
    // A word trigger that fired during the fill screen runs now, with its full countdown.
    if (st.queued) showSignal(st.queued)
    else go('live')
  }
  if (st.mode === 'command' && !st.pending && st.returnAt && now > st.returnAt) go(st.snap?.status === 'live' ? 'live' : 'picker')
  render()
}, 500)

// ---------------------------------------------------------------------------
// Server events
// ---------------------------------------------------------------------------

connect(onServer, up => {
  st.connected = up
  render()
})
api.warm().then(r => onServer({ type: 'snapshot', snapshot: r.snapshot })).catch(() => {})

const SESSION_MODES: Mode[] = ['live', 'signal', 'sending', 'filled']

function onServer(e: ServerEvent) {
  companion(e)
  switch (e.type) {
    case 'snapshot':
      st.snap = e.snapshot
      setCcy(e.snapshot.ccy)
      // Resync: resume a live session after a reload or an Android WebView
      // suspend; drop back to the picker if the session is gone.
      if (e.snapshot.status === 'live' && st.mode === 'picker') st.mode = 'live'
      if (e.snapshot.status === 'idle' && SESSION_MODES.includes(st.mode)) st.mode = 'picker'
      break
    case 'caption':
      if (st.snap) st.snap.captions = [...st.snap.captions, { who: e.who, text: e.text, at: e.at }].slice(-6)
      tip('caption', 'live captions of what is said · hold to talk')
      break
    case 'signal':
      // A new signal interrupts the live view, never an order in flight.
      // A word trigger counting down to execution is never interrupted; one
      // that fires while an order is on screen waits its turn instead of being lost.
      if (st.mode === 'signal' && st.autoAt) {
        if (e.signal.trigger) st.queued = e.signal
        break
      }
      if (['sending', 'filled'].includes(st.mode)) {
        if (e.signal.trigger) st.queued = e.signal
        break
      }
      if (['live', 'signal', 'command', 'armed'].includes(st.mode)) showSignal(e.signal)
      break
    case 'armed':
      st.armedView = { when: e.trigger.when, side: e.trigger.side, fraction: e.trigger.fraction }
      st.returnAt = Date.now() + 3500
      go('armed')
      break
    case 'guard':
      st.lastGuard = e.text
      toast(`GUARD ■ ${e.text}`, 4500)
      break
    case 'analysis':
      st.analysis = e.analysis
      st.returnAt = Date.now() + 45000
      go('analysis')
      break
    case 'trade':
      st.trade = e.trade
      st.telegram = e.telegram
      // Instrument orders (options, shorts, futures) have no one-tap undo; you close them with an order.
      st.undoUntil = e.trade.reason.startsWith('Undo') || e.trade.inst ? Date.now() : Date.now() + UNDO_SECONDS * 1000
      st.holdUntil = Date.now() + 6000
      go('filled')
      tip('trade', 'Reflex Guard checked it · tap = undo')
      break
    case 'note':
      toast('■ note saved to session')
      break
    case 'command':
      if (e.message.startsWith('ARMED')) break // the 'armed' event already shows it
      if (!e.action && st.mode === 'analysis') break // "analyze X": the analysis screen is the answer
      st.transcript = e.transcript
      st.pending = e.action
      st.message = e.message
      st.returnAt = Date.now() + 2500
      go('command')
      break
    case 'recap':
      st.recap = { lines: e.lines, notion: !!e.notionUrl, telegram: e.telegram }
      go('recap')
      tip('recap', 'saved to Notion + Telegram · tap = scenarios')
      break
    case 'toast':
      toast(e.text)
      break
  }
  render()
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function startSession(source: 'demo' | 'mic', scenario?: string, tour = false) {
  st.source = source
  st.tips.clear()
  go('live')
  try {
    const r = await api.start(source, scenario, tour)
    st.snap = r.snapshot
    if (source === 'mic') await bridge.audioControl(true, AudioInputSource.Glasses)
    if (tour) toast('TIP > guided tour: tips appear as things happen', 5000)
  } catch (err) {
    toast(`start failed: ${(err as Error).message}`.slice(0, 60), 4000)
    go('picker')
  }
}

async function endSession() {
  if (st.snap?.status !== 'live') return go('picker') // nothing to save
  go('ending')
  await bridge.audioControl(false).catch(() => {})
  listenBuf.clear()
  try {
    await api.end()
  } catch (err) {
    toast(`save failed: ${(err as Error).message}`.slice(0, 60), 4000)
    go('picker')
  }
}

async function runAction(a: SuggestedAction, fromSignal?: Signal, auto = false) {
  st.pending = a
  go('sending')
  try {
    if (fromSignal) await api.executeSignal(fromSignal.id, auto)
    else await api.order(a)
    // The 'trade' event moves us to the filled screen.
  } catch (err) {
    const msg = (err as Error).message
    if (!st.lastGuard || !msg.includes(st.lastGuard)) toast(`order failed: ${msg}`.slice(0, 60), 4000)
    go('live')
  }
}

// ---------------------------------------------------------------------------
// Microphone: ambient captions (mic source) and hold-to-talk commands
// ---------------------------------------------------------------------------

const listenBuf = new PcmBuffer()
const voiceBuf = new PcmBuffer()
let listenInFlight = false
const LISTEN_CHUNK_SECONDS = 4

function onAudio(pcm: Uint8Array) {
  if (st.mode === 'voice') {
    voiceBuf.push(pcm)
    return
  }
  if (st.source !== 'mic' || st.snap?.status !== 'live') return
  listenBuf.push(pcm)
  if (listenBuf.seconds >= LISTEN_CHUNK_SECONDS && !listenInFlight) {
    listenInFlight = true
    api
      .audio(listenBuf.take(), 'listen')
      .catch(err => toast(`captions: ${(err as Error).message}`.slice(0, 60), 4000))
      .finally(() => (listenInFlight = false))
  }
}

async function voiceStart() {
  if (!['picker', 'live', 'signal', 'filled', 'command', 'recap', 'analysis'].includes(st.mode)) return
  st.voiceReturn = st.mode === 'picker' || st.mode === 'recap' || st.mode === 'analysis' ? 'picker' : 'live'
  st.autoAt = null
  voiceBuf.clear()
  st.voiceStart = Date.now()
  go('voice')
  if (st.source !== 'mic' || st.snap?.status !== 'live') await bridge.audioControl(true, AudioInputSource.Glasses)
}

async function voiceStop() {
  if (st.mode !== 'voice') return
  if (st.source !== 'mic' || st.snap?.status !== 'live') await bridge.audioControl(false).catch(() => {})
  const pcm = voiceBuf.take()
  if (pcm.length < 32000 * 0.4) {
    toast('too short: hold and speak')
    go(st.voiceReturn)
    return
  }
  go('thinking')
  try {
    const r = await api.audio(pcm, 'command')
    if (!r.text) {
      toast('did not catch that')
      go(st.voiceReturn)
    }
    // Otherwise a 'command' event arrives and shows the confirm screen.
  } catch (err) {
    toast(`voice: ${(err as Error).message}`.slice(0, 60), 4000)
    go(st.voiceReturn)
  }
}

// ---------------------------------------------------------------------------
// Input
// ---------------------------------------------------------------------------

// CLICK_EVENT is 0 and protobuf omits zero values, so a tap arrives with an
// undefined eventType. Resolve the default only inside an envelope that exists.
function eventTypeOf(envelope?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!envelope) return null
  return envelope.eventType ?? OsEventTypeList.CLICK_EVENT
}

bridge.onEvenHubEvent(event => {
  if (!event.audioEvent && params.get('debug') === '1') console.log('[blyrk] event', st.mode, layout, JSON.stringify(event).slice(0, 300))
  if (event.audioEvent?.audioPcm) {
    onAudio(event.audioEvent.audioPcm)
    return
  }

  const menuId = event.menuItemClickEvent?.itemID
  if (menuId !== undefined) {
    if (menuId === MENU.scenarios && st.snap?.status !== 'live') go('picker')
    else if (menuId === MENU.mic && st.snap?.status !== 'live') void startSession('mic', st.snap?.scenarioId)
    else if (menuId === MENU.end && st.snap?.status === 'live') void endSession()
    else if (menuId === MENU.intro && st.snap?.status !== 'live') showIntro(0)
    else toast('end the session first (2x tap)')
    return
  }

  const sys = eventTypeOf(event.sysEvent)
  const txt = eventTypeOf(event.textEvent)
  const lst = eventTypeOf(event.listEvent)
  const is = (t: OsEventTypeList) => sys === t || txt === t || lst === t

  if (sys === OsEventTypeList.LONG_PRESS_EVENT) return void voiceStart()
  if (sys === OsEventTypeList.LONG_PRESS_RELEASE_EVENT) return void voiceStop()
  if (sys === OsEventTypeList.FOREGROUND_ENTER_EVENT || sys === OsEventTypeList.FOREGROUND_EXIT_EVENT) return
  if (sys === OsEventTypeList.SYSTEM_EXIT_EVENT || sys === OsEventTypeList.ABNORMAL_EXIT_EVENT) {
    void bridge.audioControl(false).catch(() => {})
    return
  }

  if (is(OsEventTypeList.DOUBLE_CLICK_EVENT)) {
    if (st.mode === 'intro') {
      try {
        localStorage.setItem(INTRO_KEY, '1')
      } catch {
        /* ignore */
      }
      go('picker')
    } else if (['splash', 'picker', 'recap'].includes(st.mode)) bridge.shutDownPageContainer(1) // root: system exit dialog
    else if (st.mode !== 'ending' && st.mode !== 'sending') void endSession() // in a session: end and save
    return
  }

  if (is(OsEventTypeList.SCROLL_TOP_EVENT) || is(OsEventTypeList.SCROLL_BOTTOM_EVENT)) {
    if (st.mode === 'signal') {
      if (st.signal) void api.skip(st.signal.id, !!st.autoAt).catch(() => {})
      toast(st.autoAt ? 'trigger cancelled' : 'skipped')
      st.autoAt = null
      go('live')
    } else if (st.mode === 'command') {
      st.pending = null
      toast('cancelled')
      go('live')
    } else if (st.mode === 'analysis' || (st.mode === 'filled' && st.trade?.inst)) go('live')
    return
  }

  if (is(OsEventTypeList.CLICK_EVENT)) {
    switch (st.mode) {
      case 'splash':
        afterSplash()
        break
      case 'intro':
        if (st.introIdx < screens.INTRO.length - 1) showIntro(st.introIdx + 1)
        else {
          try {
            localStorage.setItem(INTRO_KEY, '1')
          } catch {
            /* ignore */
          }
          go('picker')
        }
        break
      case 'picker': {
        const idx = event.listEvent?.currentSelectItemIndex ?? 0
        picks()[idx]?.run()
        break
      }
      case 'recap':
        go('picker')
        break
      case 'signal':
        st.autoAt = null
        if (st.signal?.action) void runAction(st.signal.action, st.signal)
        else go('live')
        break
      case 'filled':
        if (st.trade && Date.now() < st.undoUntil) {
          st.pending = { side: st.trade.side === 'SELL' ? 'BUY' : 'SELL', qty: st.trade.qty, label: 'Undo' }
          go('sending')
          api.undo(st.trade.id).catch(err => {
            toast(`undo failed: ${(err as Error).message}`.slice(0, 60), 4000)
            go('live')
          })
        } else go('live')
        break
      case 'command':
        if (st.pending) void runAction(st.pending)
        else go('live')
        break
    }
  }
})

render()
