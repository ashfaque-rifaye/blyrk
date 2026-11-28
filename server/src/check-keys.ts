import { createHmac } from 'node:crypto'
import { config } from './config.js'
// Binance testnet: signed account read
const q = `timestamp=${Date.now()}&recvWindow=5000`
const sig = createHmac('sha256', config.binanceSecret).update(q).digest('hex')
const b = await fetch(`${config.binanceBaseUrl}/api/v3/account?${q}&signature=${sig}`, { headers: { 'X-MBX-APIKEY': config.binanceKey } })
const bj: any = await b.json()
console.log('binance:', b.status, b.ok ? `canTrade=${bj.canTrade}, assets with balance: ${(bj.balances ?? []).filter((x: any) => +x.free > 0).map((x: any) => x.asset).filter((a: string) => ['BTC', 'ETH', 'SOL', 'USDT'].includes(a)).join(',')}` : bj.msg)
// Telegram: who is the bot, and which chats have messaged it
const me: any = await (await fetch(`https://api.telegram.org/bot${config.telegramToken}/getMe`)).json()
console.log('telegram bot:', me.ok ? `@${me.result.username}` : me.description)
const up: any = await (await fetch(`https://api.telegram.org/bot${config.telegramToken}/getUpdates`)).json()
const chats = new Map<string, string>()
for (const u of up.result ?? []) { const c = (u.message ?? u.channel_post ?? u.my_chat_member)?.chat; if (c) chats.set(String(c.id), `${c.type} ${c.title ?? c.first_name ?? ''}`) }
console.log('telegram chats that messaged the bot:', [...chats].map(([id, d]) => `${id} (${d})`).join('; ') || 'none yet')
// Notion: pages shared with the integration
const n = await fetch('https://api.notion.com/v1/search', { method: 'POST', headers: { Authorization: `Bearer ${config.notionToken}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' }, body: JSON.stringify({ filter: { property: 'object', value: 'page' }, page_size: 20 }) })
const nj: any = await n.json()
console.log('notion:', n.status, n.ok ? (nj.results ?? []).map((p: any) => `${p.id} "${(p.properties?.title?.title ?? (Object.values(p.properties ?? {}).find((x: any) => x.type === 'title') as any)?.title ?? []).map((t: any) => t.plain_text).join('')}"`).join('; ') || 'no pages shared with the integration yet' : nj.message)
