import {
  waitForEvenAppBridge,
  TextContainerProperty,
  CreateStartUpPageContainer,
  RebuildPageContainer,
  TextContainerUpgrade,
  MenuContainerProperty,
  MenuItemProperty,
  OsEventTypeList,
  AudioInputSource,
} from '@evenrealities/even_hub_sdk'
import { api, connect, type ServerEvent, type Signal, type Snapshot, type SuggestedAction, type Trade } from './api'
import * as screens from './screens'
import { LAYOUT, type Frame } from './screens'
import { PcmBuffer } from './audio'

// ---------------------------------------------------------------------------
// Page setup: four text containers that never move. Every screen is just new
// text in them, so updates are flicker-free textContainerUpgrade calls.
// ---------------------------------------------------------------------------

const IDS = { hdrL: 1, hdrR: 2, body: 3, foot: 4 } as const
type Slot = keyof typeof IDS

const MENU = { replay: 1, mic: 2, end: 3 }
const menu = new MenuContainerProperty({
  menuItems: [
    new MenuItemProperty({ itemName: 'Listen: event replay', itemID: MENU.replay }),
    new MenuItemProperty({ itemName: 'Listen: microphone', itemID: MENU.mic }),
    new MenuItemProperty({ itemName: 'End session', itemID: MENU.end }),
  ],
})

function container(slot: Slot, content: string) {
  const l = LAYOUT[slot]
  const isBody = slot === 'body'
  return new TextContainerProperty({
    xPosition: l.x,
    yPosition: l.y,
    width: l.w,
    height: l.h,
    containerID: IDS[slot],
    containerName: slot,
    content,
    borderWidth: isBody ? 1 : 0,
    borderColor: 7,
    borderRadius: isBody ? 8 : 0,
    paddingLength: isBody ? 10 : 4,
    textColor: slot === 'foot' ? 2 : slot === 'hdrR' ? 3 : 4,
    isEventCapture: isBody ? 1 : 0,
  })
}

const bridge = await waitForEvenAppBridge()
const first: Frame = screens.home(null, 'demo', false)
const textObject = (Object.keys(IDS) as Slot[]).map(s => container(s, first[s] || ' '))
const created = await bridge.createStartUpPageContainer(
  new CreateStartUpPageContainer({ containerTotalNum: textObject.length, textObject, menuObject: menu }),
)
if (created !== 0) {
  // Dev hot reload: the host still holds the previous page, so rebuild it.
  await bridge.rebuildPageContainer(new RebuildPageContainer({ containerTotalNum: textObject.length, textObject, menuObject: menu }))
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

type Mode = 'home' | 'live' | 'signal' | 'sending' | 'filled' | 'voice' | 'thinking' | 'command' | 'armed' | 'ending' | 'recap'

const params = new URLSearchParams(location.search)
const st = {
  mode: 'home' as Mode,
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
  armedView: null as { when: string; side: string; fraction: number } | null,
  voiceReturn: 'live' as Mode,
  lastGuard: '',
}

const TRIGGER_AUTO_SECONDS = 3

const SIGNAL_SECONDS = 25
const UNDO_SECONDS = 5

// ---------------------------------------------------------------------------
// Rendering (diffed, serialized)
// ---------------------------------------------------------------------------

const shown: Record<Slot, string> = { ...first }
let renderChain = Promise.resolve()

function frame(): Frame {
  const s = st.snap
  const now = Date.now()
  let f: Frame
  if (!s || st.mode === 'home') f = screens.home(s, st.source, st.connected)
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
  else if (st.mode === 'ending') f = screens.ending()
  else if (st.mode === 'recap' && st.recap) f = screens.recap(st.recap.lines, st.recap.notion, st.recap.telegram)
  else f = screens.live(s, st.connected, st.source === 'mic' ? 'Listening to the room...' : 'Replay starting...')
  if (st.toast && now < st.toastUntil) f = screens.toast(f, st.toast)
  return f
}

function render() {
  const f = frame()
  for (const slot of Object.keys(IDS) as Slot[]) {
    const content = f[slot] || ' '
    if (shown[slot] === content) continue
    shown[slot] = content
    renderChain = renderChain.then(() =>
      bridge
        .textContainerUpgrade(new TextContainerUpgrade({ containerID: IDS[slot], containerName: slot, content }))
        .then(() => undefined)
        .catch(err => console.warn('upgrade failed', slot, err)),
    )
  }
  const status = document.getElementById('app')
  if (status) status.textContent = `Blyrk · ${st.mode} · ${st.connected ? 'server connected' : 'connecting…'} · source: ${st.source}`
}

function toast(text: string, ms = 2500) {
  st.toast = text
  st.toastUntil = Date.now() + ms
  render()
}

function go(mode: Mode) {
  st.mode = mode
  render()
}

// Timers: countdowns, auto-return to the live view.
setInterval(() => {
  const now = Date.now()
  if (st.mode === 'signal' && st.autoAt && now >= st.autoAt && st.signal?.action) {
    st.autoAt = null
    void runAction(st.signal.action, st.signal)
  }
  if (st.mode === 'signal' && now > st.signalUntil) go('live')
  if (st.mode === 'armed' && now > st.returnAt) go(st.snap?.status === 'live' ? 'live' : 'home')
  if (st.mode === 'filled' && now > st.undoUntil + 1500) go('live')
  if (st.mode === 'command' && !st.pending && st.returnAt && now > st.returnAt) go('live')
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

function onServer(e: ServerEvent) {
  switch (e.type) {
    case 'snapshot':
      st.snap = e.snapshot
      // Resync with the server: resume a live session after a reload or an
      // Android WebView suspend; drop back home if the session is gone.
      if (e.snapshot.status === 'live' && st.mode === 'home') st.mode = 'live'
      if (e.snapshot.status === 'idle' && !['home', 'recap', 'ending', 'armed', 'voice', 'thinking', 'command'].includes(st.mode))
        st.mode = 'home'
      break
    case 'caption':
      if (st.snap) {
        st.snap.captions = [...st.snap.captions, { who: e.who, text: e.text, at: e.at }].slice(-6)
      }
      break
    case 'signal':
      // A new signal interrupts the live view, never an order in flight.
      if (['live', 'signal', 'command', 'armed'].includes(st.mode)) {
        st.signal = e.signal
        st.signalUntil = Date.now() + SIGNAL_SECONDS * 1000
        // A fired word trigger executes on its own after a short, cancellable countdown.
        st.autoAt = e.signal.trigger && e.signal.action ? Date.now() + TRIGGER_AUTO_SECONDS * 1000 : null
        go('signal')
      }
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
    case 'trade':
      st.trade = e.trade
      st.telegram = e.telegram
      st.undoUntil = e.trade.reason.startsWith('Undo') ? Date.now() : Date.now() + UNDO_SECONDS * 1000
      go('filled')
      break
    case 'note':
      toast('■ note saved to session')
      break
    case 'command':
      if (e.message.startsWith('ARMED')) break // the 'armed' event already shows it
      st.transcript = e.transcript
      st.pending = e.action
      st.message = e.message
      st.returnAt = Date.now() + 2500
      go('command')
      break
    case 'recap':
      st.recap = { lines: e.lines, notion: !!e.notionUrl, telegram: e.telegram }
      go('recap')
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

async function startSession() {
  go('live')
  try {
    const r = await api.start(st.source)
    st.snap = r.snapshot
    if (st.source === 'mic') await bridge.audioControl(true, AudioInputSource.Glasses)
  } catch (err) {
    toast(`start failed: ${(err as Error).message}`.slice(0, 60), 4000)
    go('home')
  }
}

async function endSession() {
  go('ending')
  await bridge.audioControl(false).catch(() => {})
  listenBuf.clear()
  try {
    await api.end()
  } catch (err) {
    toast(`save failed: ${(err as Error).message}`.slice(0, 60), 4000)
    go('home')
  }
}

async function runAction(a: SuggestedAction, fromSignal?: Signal) {
  st.pending = a
  go('sending')
  try {
    if (fromSignal) await api.executeSignal(fromSignal.id)
    else await api.order(a)
    // The 'trade' event moves us to the filled screen.
  } catch (err) {
    const msg = (err as Error).message
    if (!msg.includes(st.lastGuard) || !st.lastGuard) toast(`order failed: ${msg}`.slice(0, 60), 4000)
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
  if (!['home', 'live', 'signal', 'filled', 'command', 'recap'].includes(st.mode)) return
  st.voiceReturn = st.mode === 'home' || st.mode === 'recap' ? 'home' : 'live'
  st.autoAt = null
  voiceBuf.clear()
  st.voiceStart = Date.now()
  go('voice')
  if (st.source !== 'mic') await bridge.audioControl(true, AudioInputSource.Glasses)
}

async function voiceStop() {
  if (st.mode !== 'voice') return
  if (st.source !== 'mic') await bridge.audioControl(false).catch(() => {})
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
  if (event.audioEvent?.audioPcm) {
    onAudio(event.audioEvent.audioPcm)
    return
  }

  const menuId = event.menuItemClickEvent?.itemID
  if (menuId !== undefined) {
    if (menuId === MENU.replay || menuId === MENU.mic) {
      st.source = menuId === MENU.mic ? 'mic' : 'demo'
      if (st.mode === 'home' || st.mode === 'recap') void startSession()
      else toast(`source: ${st.source === 'mic' ? 'microphone' : 'replay'} (next session)`)
    } else if (menuId === MENU.end && st.snap?.status === 'live') void endSession()
    return
  }

  const sys = eventTypeOf(event.sysEvent)
  const txt = eventTypeOf(event.textEvent)
  const is = (t: OsEventTypeList) => sys === t || txt === t

  if (sys === OsEventTypeList.LONG_PRESS_EVENT) return void voiceStart()
  if (sys === OsEventTypeList.LONG_PRESS_RELEASE_EVENT) return void voiceStop()
  if (sys === OsEventTypeList.FOREGROUND_ENTER_EVENT || sys === OsEventTypeList.FOREGROUND_EXIT_EVENT) return
  if (sys === OsEventTypeList.SYSTEM_EXIT_EVENT || sys === OsEventTypeList.ABNORMAL_EXIT_EVENT) {
    void bridge.audioControl(false).catch(() => {})
    return
  }

  if (is(OsEventTypeList.DOUBLE_CLICK_EVENT)) {
    // Root page: the system exit dialog. During a session: end and save it.
    if (st.mode === 'home' || st.mode === 'recap') bridge.shutDownPageContainer(1)
    else if (st.mode !== 'ending' && st.mode !== 'sending') void endSession()
    return
  }

  if (is(OsEventTypeList.SCROLL_TOP_EVENT) || is(OsEventTypeList.SCROLL_BOTTOM_EVENT)) {
    if (st.mode === 'signal') {
      toast(st.autoAt ? 'trigger cancelled' : 'skipped')
      st.autoAt = null
      go('live')
    } else if (st.mode === 'command') {
      st.pending = null
      toast('cancelled')
      go('live')
    }
    return
  }

  if (is(OsEventTypeList.CLICK_EVENT)) {
    switch (st.mode) {
      case 'home':
      case 'recap':
        void startSession()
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
