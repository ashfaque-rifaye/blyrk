// Account setup, step by step: install on the G2, then connect Binance Spot Testnet,
// Telegram and Notion. Every step is checked live against the real service.
// Keys pasted in the Connect page stay on this server (memory + server/.env); the
// browser only ever sees masked hints.
import { createHmac, randomBytes } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { config, has } from './config.js'

const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url))
const hint = (s: string) => (s ? `••••${s.slice(-4)}` : '')

/** Persist settings to server/.env (replace existing lines, append new ones). */
function persist(updates: Record<string, string>) {
  const raw = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : ''
  const nl = raw.includes('\r\n') ? '\r\n' : '\n'
  const lines = raw ? raw.split(/\r?\n/) : []
  for (const [k, v] of Object.entries(updates)) {
    const i = lines.findIndex(l => l.startsWith(`${k}=`))
    if (i >= 0) lines[i] = `${k}=${v}`
    else lines.splice(lines.at(-1) === '' ? lines.length - 1 : lines.length, 0, `${k}=${v}`)
  }
  writeFileSync(ENV_FILE, lines.join(nl))
}

// ---- 1. Glasses: the plugin says hello once it has drawn its first page, then every 10 s.
let glasses: { at: number; device: string } | null = null
export function hello(device: string) {
  glasses = { at: Date.now(), device: device.slice(0, 40) || 'G2' }
}
/** The address the phone can reach: a private LAN IPv4 on Wi-Fi/Ethernet, skipping VPN and VM adapters. */
export function lanUrl(port = 5173) {
  if (process.env.PUBLIC_APP_URL) return process.env.PUBLIC_APP_URL
  const cands: { name: string; ip: string }[] = []
  for (const [name, list] of Object.entries(networkInterfaces()))
    for (const n of list ?? []) if (n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254')) cands.push({ name, ip: n.address })
  const score = (c: { name: string; ip: string }) =>
    (/^192\.168\.|^10\./.test(c.ip) ? 2 : 0) + (/wi-?fi|wlan|ethernet|^en|^eth/i.test(c.name) ? 2 : 0) - (/vethernet|wsl|hyper-v|virtual|vbox|vmware|docker|vgate|tailscale|zerotier/i.test(c.name) ? 5 : 0)
  const best = cands.sort((a, b) => score(b) - score(a))[0]
  return `http://${best?.ip ?? 'localhost'}:${port}`
}
export async function qrSvg(text: string) {
  return QRCode.toString(text, { type: 'svg', margin: 1, color: { dark: '#3dff7a', light: '#00000000' } })
}

// ---- status (masked)
export function status() {
  return {
    glasses: { connected: !!glasses && Date.now() - glasses.at < 25_000, device: glasses?.device ?? null, installUrl: lanUrl() },
    binance: { configured: has.binance(), keyHint: hint(config.binanceKey), base: config.binanceBaseUrl },
    telegram: { configured: has.telegram(), tokenSet: !!config.telegramToken, chatHint: hint(config.telegramChatId) },
    notion: { configured: has.notion(), tokenHint: hint(config.notionToken), playbook: !!config.notionPlaybookPageId },
  }
}

// ---- 2. Binance Spot Testnet: a signed account read proves the keys work (no order is placed).
export async function connectBinance(body: { key?: string; secret?: string }) {
  if (body.key && body.secret) {
    config.binanceKey = body.key.trim()
    config.binanceSecret = body.secret.trim()
    persist({ BINANCE_API_KEY: config.binanceKey, BINANCE_API_SECRET: config.binanceSecret })
  }
  if (!has.binance()) throw new Error('Paste your Binance Spot Testnet API key and secret (testnet.binance.vision)')
  const t0 = Date.now()
  const time = await fetch(`${config.binanceBaseUrl}/api/v3/time`, { signal: AbortSignal.timeout(5000) }).then(r => r.json())
  const q = `recvWindow=5000&omitZeroBalances=true&timestamp=${time.serverTime}`
  const sig = createHmac('sha256', config.binanceSecret).update(q).digest('hex')
  const r = await fetch(`${config.binanceBaseUrl}/api/v3/account?${q}&signature=${sig}`, { headers: { 'X-MBX-APIKEY': config.binanceKey }, signal: AbortSignal.timeout(8000) })
  const j: any = await r.json()
  if (!r.ok) throw new Error(`Binance ${r.status}: ${j.msg ?? 'rejected'}`)
  const bal = (a: string) => Number((j.balances ?? []).find((b: any) => b.asset === a)?.free ?? 0)
  return {
    venue: config.binanceBaseUrl.includes('testnet') ? 'Spot Testnet' : 'Binance',
    canTrade: !!j.canTrade,
    balances: { BTC: bal('BTC'), USDT: bal('USDT') },
    ms: Date.now() - t0,
    keyHint: hint(config.binanceKey),
  }
}

// ---- 3. Telegram: link a chat with /start <code> (deep link), then send a real test alert.
const tgApi = (m: string) => `https://api.telegram.org/bot${config.telegramToken}/${m}`
async function tgCall(m: string, body: Record<string, unknown>) {
  const r = await fetch(tgApi(m), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) })
  const j: any = await r.json()
  if (!j.ok) throw new Error(`Telegram ${m}: ${j.description}`)
  return j.result
}
let linking: { code: string; until: number } | null = null
export async function telegramLink(body: { token?: string }) {
  if (body.token) {
    config.telegramToken = body.token.trim()
    persist({ TELEGRAM_BOT_TOKEN: config.telegramToken })
  }
  if (!config.telegramToken) throw new Error('Create a bot with @BotFather and paste its token')
  const me = await tgCall('getMe', {})
  const code = randomBytes(4).toString('hex')
  linking = { code, until: Date.now() + 120_000 }
  void waitForStart(code)
  const url = `https://t.me/${me.username}?start=${code}`
  return { bot: `@${me.username}`, url, qr: await qrSvg(url) }
}
// Polls only while linking, outside a live session (the session's own poller is off then).
async function waitForStart(code: string) {
  let offset = 0
  while (linking?.code === code && Date.now() < linking.until) {
    try {
      const ups: any[] = await tgCall('getUpdates', { offset, timeout: 10, allowed_updates: ['message'] })
      for (const u of ups) {
        offset = u.update_id + 1
        const m = u.message
        if (typeof m?.text === 'string' && m.text.trim() === `/start ${code}`) {
          config.telegramChatId = String(m.chat.id)
          persist({ TELEGRAM_CHAT_ID: config.telegramChatId })
          linking = null
          await tgCall('sendMessage', { chat_id: config.telegramChatId, text: '✅ Blyrk is linked. Trade cards and session recaps will arrive here.' })
          return
        }
      }
    } catch {
      await new Promise(r => setTimeout(r, 3000))
    }
  }
}
export async function telegramTest() {
  if (!has.telegram()) throw new Error('Link a chat first')
  const t0 = Date.now()
  const msg = await tgCall('sendMessage', { chat_id: config.telegramChatId, text: '✅ Blyrk connected. Trade cards, triggers and session recaps will arrive here.' })
  return { delivered: true, messageId: msg.message_id, ms: Date.now() - t0, chatHint: hint(config.telegramChatId) }
}

// ---- 4. Notion: read the journal parent page (and the playbook) with the integration token.
export async function connectNotion(body: { token?: string; pageId?: string }) {
  if (body.token) config.notionToken = body.token.trim()
  if (body.pageId) config.notionParentPageId = body.pageId.trim().replace(/^.*?([0-9a-f]{32})(\?.*)?$/i, '$1')
  if (body.token || body.pageId) persist({ NOTION_TOKEN: config.notionToken, NOTION_PARENT_PAGE_ID: config.notionParentPageId })
  if (!has.notion()) throw new Error('Paste a Notion integration token and the page to journal under (shared with the integration)')
  const t0 = Date.now()
  const get = async (path: string) => {
    const r = await fetch(`https://api.notion.com/v1/${path}`, { headers: { Authorization: `Bearer ${config.notionToken}`, 'Notion-Version': '2022-06-28' }, signal: AbortSignal.timeout(10000) })
    const j: any = await r.json()
    if (!r.ok) throw new Error(`Notion ${r.status}: ${j.message ?? 'rejected'}`)
    return j
  }
  const title = (p: any) => (Object.values(p.properties ?? {}).find((x: any) => x.type === 'title') as any)?.title?.map((t: any) => t.plain_text).join('') || 'Untitled'
  const page = await get(`pages/${config.notionParentPageId}`)
  let rules = 0
  if (config.notionPlaybookPageId) {
    const kids = await get(`blocks/${config.notionPlaybookPageId}/children?page_size=100`)
    rules = (kids.results ?? []).filter((b: any) => /\b(sell|buy)\b/i.test((b[b.type]?.rich_text ?? []).map((r: any) => r.plain_text).join(''))).length
  }
  return { journal: title(page), playbookRules: rules, ms: Date.now() - t0 }
}
