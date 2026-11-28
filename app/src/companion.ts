// Phone-side companion (the WebView behind the glasses): live transcript and
// the event's voiced audio. The G2 has no speaker, so the phone plays it.
import type { ServerEvent } from './api'

const feed = document.getElementById('feed')
const API = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''
const link = document.getElementById('console') as HTMLAnchorElement | null
if (link) link.href = `${API}/console/${API ? `?api=${encodeURIComponent(API)}` : ''}`
const eventEl = document.getElementById('event')
const btn = document.getElementById('sound') as HTMLButtonElement | null
let soundOn = false
let track: HTMLAudioElement | null = null

btn?.addEventListener('click', () => {
  soundOn = !soundOn
  btn.textContent = soundOn ? 'Event audio on (tap to mute)' : 'Play event audio on this phone'
  if (!soundOn) track?.pause()
})

/** Auto-enable audio where the WebView allows it (e.g. the simulator). */
export function enableAudioByDefault() {
  soundOn = true
  if (btn) btn.textContent = 'Event audio on (tap to mute)'
}

function card(cls: string, label: string, text: string) {
  if (!feed) return
  const p = document.createElement('p')
  p.className = cls
  const b = document.createElement('b')
  b.textContent = label
  p.append(b, text)
  feed.append(p)
  feed.scrollTop = feed.scrollHeight
}

export function companion(e: ServerEvent) {
  // Signals, word triggers and fills show up on the phone too, in step with the lens.
  if (e.type === 'signal') {
    const s = e.signal
    const bear = s.direction === 'hawkish' || s.direction === 'risk_off'
    card(`sig ${bear ? 'bear' : 'bull'}`, s.trigger ? '⚡ TRIGGER' : s.direction.replace('_', ' ').toUpperCase(), `${s.headline} — "${s.quote}"`)
  }
  if (e.type === 'trade') {
    const t = e.trade
    card('fill', `■ ${t.side === 'SELL' ? 'SOLD' : 'BOUGHT'}`, `${t.qty} @ ${t.price.toFixed(2)} · ${t.venue === 'binance-testnet' ? `Binance testnet #${t.orderId}` : `paper #${t.orderId}`}`)
  }
  if (e.type === 'snapshot' && eventEl) {
    eventEl.textContent = e.snapshot.status === 'live' ? `${e.snapshot.scenarioTitle} · ${e.snapshot.base}` : ''
    if (e.snapshot.status !== 'live' && track) {
      track.pause()
      track = null
    }
  }
  if (e.type === 'caption') {
    if (e.audio && soundOn) {
      track?.pause()
      track = new Audio(`${(import.meta.env.VITE_API_BASE as string | undefined) ?? ''}${e.audio}`)
      track.play().catch(() => {
        /* autoplay blocked: the button enables it */
      })
    }
    if (feed) {
      const p = document.createElement('p')
      const b = document.createElement('b')
      b.textContent = e.who
      p.append(b, e.text)
      feed.append(p)
      feed.scrollTop = feed.scrollHeight
      while (feed.children.length > 40) feed.firstChild?.remove()
    }
  }
}
