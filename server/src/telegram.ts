import { config, has } from './config.js'

const api = (method: string) => `https://api.telegram.org/bot${config.telegramToken}/${method}`

async function call(method: string, body: Record<string, unknown>) {
  const r = await fetch(api(method), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(35000),
  })
  const j: any = await r.json()
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description}`)
  return j.result
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export async function sendCard(html: string): Promise<boolean> {
  if (!has.telegram()) return false
  try {
    await call('sendMessage', { chat_id: config.telegramChatId, text: html, parse_mode: 'HTML', disable_web_page_preview: true })
    return true
  } catch (err) {
    console.warn('[telegram] send failed:', (err as Error).message)
    return false
  }
}

export const tg = { esc }

export interface VoiceNote {
  from: string
  audio: Buffer
  mime: string
  filename: string
}
export interface TextMsg {
  from: string
  text: string
}

/**
 * Long-poll the bot for voice notes and text from the configured chat.
 * Runs only while a session is live (`isActive`).
 */
export function startPolling(isActive: () => boolean, onVoice: (v: VoiceNote) => void, onText: (t: TextMsg) => void) {
  if (!has.telegram()) return
  let offset = 0
  let stopped = false
  const loop = async () => {
    // Skip messages sent before the server started.
    try {
      const old = await call('getUpdates', { offset: -1, timeout: 0 })
      if (old.length) offset = old[old.length - 1].update_id + 1
    } catch (err) {
      console.warn('[telegram] initial getUpdates failed:', (err as Error).message)
    }
    while (!stopped) {
      try {
        const updates: any[] = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'channel_post'] })
        for (const u of updates) {
          offset = u.update_id + 1
          const m = u.message ?? u.channel_post
          if (!m || String(m.chat?.id) !== String(config.telegramChatId) || !isActive()) continue
          const from = m.from?.username ? `@${m.from.username}` : m.from?.first_name ?? m.chat?.title ?? 'Telegram'
          const voice = m.voice ?? m.audio
          if (voice?.file_id) {
            const file = await call('getFile', { file_id: voice.file_id })
            const r = await fetch(`https://api.telegram.org/file/bot${config.telegramToken}/${file.file_path}`)
            const audio = Buffer.from(await r.arrayBuffer())
            onVoice({ from, audio, mime: voice.mime_type ?? 'audio/ogg', filename: 'voice.ogg' })
          } else if (typeof m.text === 'string' && !m.text.startsWith('/')) {
            onText({ from, text: m.text })
          }
        }
      } catch (err) {
        console.warn('[telegram] poll error:', (err as Error).message)
        await new Promise(r => setTimeout(r, 3000))
      }
    }
  }
  void loop()
  return () => {
    stopped = true
  }
}
