import { z } from 'zod'
import type { Direction, Trigger } from './bus.js'
import { generateStructured } from './llm.js'
import { heuristicTriggerMatch } from './triggers.js'

// ---------------------------------------------------------------------------
// 1. Market-signal detection on live captions
// ---------------------------------------------------------------------------

const SignalSchema = z.object({
  is_signal: z.boolean().describe('true only if the NEWEST line is market-moving on its own'),
  direction: z.enum(['hawkish', 'dovish', 'risk_off', 'risk_on']),
  strength: z.number().int().min(1).max(3).describe('1 = mild, 2 = clear, 3 = major surprise'),
  headline: z
    .string()
    .describe('newswire-style headline of 2-4 plain English words, <= 24 characters, no abbreviations of negations. Examples: "December cut in doubt", "QT ends Dec 1", "Hiring is slowing", "Guidance raised"'),
  quote: z
    .string()
    .describe('the shortest verbatim phrase from the newest line that carries the news, <= 60 characters, complete words, no trailing fragment'),
  why: z.string().describe('<= 60 characters: why this moves risk assets'),
  trigger_id: z.string().describe('id of the armed trigger whose condition the NEWEST line clearly satisfies, or "" if none'),
})

export interface Detected {
  direction: Direction
  strength: 1 | 2 | 3
  headline: string
  quote: string
  why: string
  triggerId: string | null
}

const SIGNAL_SYSTEM = `You watch a live transcript of a market-moving event (central-bank press conference, data release, earnings call, or a trader's voice note) for a crypto trader.
Decide whether the NEWEST line, read in context, contains a statement that would move BTC and risk assets right now.
- Flag only genuinely new information or a clear shift in tone. Boilerplate, questions, greetings and restatements are not signals.
- Do not flag a line that only repeats a signal already listed under "Already flagged".
- hawkish = tighter policy / higher rates than expected (bearish risk). dovish = easier policy / liquidity (bullish risk).
- risk_off / risk_on = growth, earnings or geopolitical news that hits or helps risk assets.
- quote must be copied verbatim from the newest line. headline must be plain ASCII and fit a tiny monochrome display.
- Armed triggers are conditions the trader wrote in advance. Set trigger_id only if the NEWEST line clearly satisfies
  that condition in meaning (paraphrase is fine: "a December cut is not a foregone conclusion" satisfies
  "the chair rules out a December cut"). If a trigger matches, also set is_signal=true.
You label what was said; you never give financial advice.`

export async function detectSignal(
  context: string[],
  newest: string,
  alreadyFlagged: string[],
  armed: Trigger[] = [],
): Promise<Detected | null> {
  const out = await generateStructured({
    task: 'signal',
    system: SIGNAL_SYSTEM,
    user: [
      `Context (older lines):\n${context.slice(-6).join('\n') || '(none)'}`,
      `Already flagged: ${alreadyFlagged.join(' | ') || '(none)'}`,
      `Armed triggers:\n${armed.map(t => `${t.id}: ${t.when}`).join('\n') || '(none)'}`,
      `NEWEST line:\n${newest}`,
    ].join('\n\n'),
    schema: SignalSchema,
    maxTokens: 1200,
  })
  if (out === null) {
    // Every model failed or the budget is spent: keyword rules.
    const h = heuristicSignal(newest)
    const t = heuristicTriggerMatch(newest, armed)
    return h ? { ...h, triggerId: t?.id ?? null } : null
  }
  const triggerId = armed.some(t => t.id === out.trigger_id) ? out.trigger_id : null
  if (!out.is_signal && !triggerId) return null
  return {
    triggerId,
    direction: out.direction,
    strength: Math.min(3, Math.max(1, out.strength)) as 1 | 2 | 3,
    headline: ascii(out.headline).slice(0, 26),
    quote: ascii(out.quote).slice(0, 70),
    why: ascii(out.why).slice(0, 60),
  }
}

const RULES: { re: RegExp; direction: Direction; strength: 1 | 2 | 3; headline: string }[] = [
  { re: /not (be )?appropriate to cut|no (rate )?cut|not a foregone conclusion|hike/i, direction: 'hawkish', strength: 3, headline: 'Cut not a given' },
  { re: /(conclude|end|stop).{0,20}(runoff|balance sheet|quantitative tightening)|ample|supportive/i, direction: 'dovish', strength: 2, headline: 'QT ends Dec 1' },
  { re: /inflation.{0,30}(upside|re-?accelerat|sticky)/i, direction: 'hawkish', strength: 2, headline: 'Inflation risk up' },
  { re: /(no|not see a) recession|soft landing/i, direction: 'risk_on', strength: 1, headline: 'No recession seen' },
  { re: /recession|downside risks|layoffs|guidance (cut|lowered)/i, direction: 'risk_off', strength: 2, headline: 'Growth risk rising' },
  { re: /guidance raised|beat expectations|record revenue/i, direction: 'risk_on', strength: 2, headline: 'Strong guidance' },
]

/** Keyword fallback so the demo runs without an API key. */
export function heuristicSignal(raw: string): Omit<Detected, 'triggerId'> | null {
  const line = raw.replace(/^[A-Z@ .\w-]{1,24}:\s*/, '') // drop "CHAIR: " speaker prefix
  for (const r of RULES) {
    const m = line.match(r.re)
    if (m) {
      // Quote the sentence that matched, trimmed to fit the lens.
      const sentence = line.split(/(?<=[.!?])\s+/).find(s => r.re.test(s)) ?? line
      const quote = ascii(sentence).replace(/[.!?]$/, '')
      return {
        direction: r.direction,
        strength: r.strength,
        headline: r.headline,
        quote: quote.length > 70 ? `${quote.slice(0, 67).replace(/\s+\S*$/, '')}...` : quote,
        why: r.direction === 'hawkish' || r.direction === 'risk_off' ? 'Tighter outlook weighs on risk' : 'Easier outlook supports risk',
      }
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// 2. Voice commands ("sell a quarter", "note: ...")
// ---------------------------------------------------------------------------

const CommandSchema = z.object({
  intent: z.enum(['sell', 'buy', 'flatten', 'note', 'arm', 'analyze', 'trade', 'none']),
  symbol: z.string().describe('for analyze/trade: the ticker or company the trader named, e.g. "NVDA" or "Nvidia"; for futures "MNQ", "MES", "NQ", "ES"; else empty'),
  instrument: z.enum(['stock', 'call', 'put', 'future', 'none']).describe('for intent=trade: what they want to trade; else none'),
  order: z.enum(['buy', 'sell', 'short', 'cover', 'none']).describe('for intent=trade: buy / sell / short (sell short) / cover; else none'),
  contracts: z.number().describe('for intent=trade: number of shares or contracts spoken, else 0'),
  strike: z.number().describe('for options: strike price spoken ("one forty five" = 145), else 0'),
  expiry: z.string().describe('for options: the spoken expiry, e.g. "next Friday", "December 18", else empty'),
  condition: z.string().describe('for intent=arm: the spoken condition, e.g. "they say inflation is re-accelerating"; else empty'),
  arm_side: z.enum(['sell', 'buy']).describe('for intent=arm: what to do when the condition is said; else sell'),
  fraction_of_position: z.number().describe('0..1 for sell/buy relative to the open position; 0 if a quantity is given'),
  quantity: z.number().describe('explicit BTC quantity if spoken, else 0'),
  note_text: z.string().describe('for intent=note: the note, cleaned up; else empty'),
})
export type Command = z.infer<typeof CommandSchema>

export async function parseCommand(transcript: string, positionQty: number): Promise<Command> {
  const out = await generateStructured({
    task: 'command',
    system:
      'You turn a short spoken command from a trader wearing smart glasses into a structured action. ' +
      'Fractions: "half" = 0.5, "a quarter" = 0.25, "all" = 1. "Flatten" / "close it" = flatten. ' +
      'Conditional orders on what will be said ("if they say X, sell half", "when the chair mentions Y, buy a quarter") are ' +
      'intent=arm with condition = X and the fraction. Anything that is a thought or observation rather than an order is ' +
      'intent=note. "Analyze X" / "give me a read on X" / "how is X looking" = intent=analyze with symbol. ' +
      'An order that names a stock, an option (call/put) or a future = intent=trade with instrument, order, contracts, strike, expiry; ' +
      '"short" = order short; buying puts or calls = order buy. Plain "sell half" with no instrument is intent=sell on the open position.',
    user: `Today: ${new Date().toISOString().slice(0, 10)}. Open position: ${positionQty} (session asset) long.\nSpoken: "${transcript}"`,
    schema: CommandSchema,
    maxTokens: 800,
  })
  return out ?? heuristicCommand(transcript)
}

export function heuristicCommand(t: string): Command {
  const s = t.toLowerCase()
  const frac = /\bhalf\b/.test(s) ? 0.5 : /quarter/.test(s) ? 0.25 : /\b(all|everything)\b/.test(s) ? 1 : 0
  const qtyMatch = s.match(/(\d+(\.\d+)?)\s*(btc|bitcoin)?/)
  const quantity = qtyMatch && !frac ? Number(qtyMatch[1]) : 0
  const base = { condition: '', arm_side: 'sell' as 'sell' | 'buy', fraction_of_position: 0, quantity: 0, note_text: '', symbol: '', instrument: 'none' as Command['instrument'], order: 'none' as Command['order'], contracts: 0, strike: 0, expiry: '' }
  const an = t.match(/\b(?:analy[sz]e|read on|how is)\s+([a-z&. ]+?)(?:\s+looking)?[.?!]*$/i)
  if (an) return { ...base, intent: 'analyze', symbol: an[1] }
  const opt = s.match(/\b(buy|sell)\s+(\w+)\s+([a-z ]+?)\s+(puts?|calls?)\b/)
  if (opt) {
    const n = { one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 }[opt[2]] ?? (Number(opt[2]) || 1)
    const k = s.match(/(\d+(?:\.\d+)?)\s*strike|strike\s*(\d+(?:\.\d+)?)/)
    return { ...base, intent: 'trade', symbol: opt[3], instrument: opt[4].startsWith('put') ? 'put' : 'call', order: opt[1] as 'buy' | 'sell', contracts: n, strike: k ? Number(k[1] ?? k[2]) : 0, expiry: /next friday/.test(s) ? 'next Friday' : '' }
  }
  const fut = s.match(/\b(buy|sell|short)\s+(\w+)\s+(micro nasdaq|nasdaq|micro s&p|s&p)\s+futures?/)
  if (fut) return { ...base, intent: 'trade', symbol: fut[3], instrument: 'future', order: fut[1] === 'buy' ? 'buy' : 'short', contracts: { one: 1, two: 2 }[fut[2]] ?? (Number(fut[2]) || 1) }
  const sh = s.match(/\bshort\s+(\d+|\w+)\s+(?:shares of\s+)?([a-z]+)/)
  if (sh) return { ...base, intent: 'trade', symbol: sh[2], instrument: 'stock', order: 'short', contracts: Number(sh[1]) || 10 }
  const arm = t.match(/^\s*(?:if|when)\s+(.+?),?\s+(sell|buy|hedge|trim|add)\b/i)
  if (arm) return { ...base, intent: 'arm', condition: arm[1], arm_side: /buy|add/i.test(arm[2]) ? 'buy' : 'sell', fraction_of_position: frac || 0.5 }
  if (/^note|remember|note that/.test(s)) return { ...base, intent: 'note', note_text: t.replace(/^note[:,]?\s*/i, '') }
  if (/flatten|close (it|out|the position)/.test(s)) return { ...base, intent: 'flatten', fraction_of_position: 1 }
  if (/\b(sell|trim|hedge|reduce)\b/.test(s)) return { ...base, intent: 'sell', fraction_of_position: frac || (quantity ? 0 : 0.5), quantity }
  if (/\b(buy|add)\b/.test(s)) return { ...base, intent: 'buy', fraction_of_position: frac, quantity: quantity || (frac ? 0 : 0.01) }
  return { ...base, intent: 'note', note_text: t }
}

// ---------------------------------------------------------------------------
// 3. Session recap for Notion / Telegram
// ---------------------------------------------------------------------------

const RecapSchema = z.object({
  bullets: z.array(z.string()).describe('exactly 3 bullets, each <= 90 characters'),
})

export async function recap(timeline: string): Promise<string[] | null> {
  const out = await generateStructured({
    task: 'recap',
    system:
      "Write a trader's post-session recap from this timeline: what was said that mattered, what the trader did, and one lesson. " +
      'Factual, terse, no financial advice.',
    user: timeline,
    schema: RecapSchema,
    maxTokens: 1500,
  })
  return out?.bullets.slice(0, 3) ?? null
}

// ---------------------------------------------------------------------------

/** Keep to characters the G2 firmware font renders. */
export function ascii(s: string) {
  return s
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E·▲▼●○■□]/g, '')
}

