import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import { config, has } from './config.js'
import type { Direction } from './bus.js'

const client = has.claude() ? new Anthropic({ apiKey: config.anthropicKey }) : null

// ---------------------------------------------------------------------------
// 1. Market-signal detection on live captions
// ---------------------------------------------------------------------------

const SignalSchema = z.object({
  is_signal: z.boolean().describe('true only if the NEWEST line is market-moving on its own'),
  direction: z.enum(['hawkish', 'dovish', 'risk_off', 'risk_on']),
  strength: z.number().int().min(1).max(3).describe('1 = mild, 2 = clear, 3 = major surprise'),
  headline: z.string().describe('<= 26 characters, plain ASCII, e.g. "No December cut"'),
  quote: z.string().describe('the exact market-moving words from the newest line, <= 70 characters'),
  why: z.string().describe('<= 60 characters: why this moves risk assets'),
})

export interface Detected {
  direction: Direction
  strength: 1 | 2 | 3
  headline: string
  quote: string
  why: string
}

const SIGNAL_SYSTEM = `You watch a live transcript of a market-moving event (central-bank press conference, data release, earnings call, or a trader's voice note) for a crypto trader.
Decide whether the NEWEST line, read in context, contains a statement that would move BTC and risk assets right now.
- Flag only genuinely new information or a clear shift in tone. Boilerplate, questions, greetings and restatements are not signals.
- Do not flag a line that only repeats a signal already listed under "Already flagged".
- hawkish = tighter policy / higher rates than expected (bearish risk). dovish = easier policy / liquidity (bullish risk).
- risk_off / risk_on = growth, earnings or geopolitical news that hits or helps risk assets.
- quote must be copied verbatim from the newest line. headline must be plain ASCII and fit a tiny monochrome display.
You label what was said; you never give financial advice.`

export async function detectSignal(
  context: string[],
  newest: string,
  alreadyFlagged: string[],
): Promise<Detected | null> {
  if (!client) return heuristicSignal(newest)
  try {
    const response = await client.beta.messages.parse({
      model: config.claudeModel,
      max_tokens: 2000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(SignalSchema) },
      system: SIGNAL_SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            `Context (older lines):\n${context.slice(-6).join('\n') || '(none)'}`,
            `Already flagged: ${alreadyFlagged.join(' | ') || '(none)'}`,
            `NEWEST line:\n${newest}`,
          ].join('\n\n'),
        },
      ],
    })
    if (response.stop_reason === 'refusal') return null
    const out = response.parsed_output
    if (!out || !out.is_signal) return null
    return {
      direction: out.direction,
      strength: Math.min(3, Math.max(1, out.strength)) as 1 | 2 | 3,
      headline: ascii(out.headline).slice(0, 26),
      quote: ascii(out.quote).slice(0, 70),
      why: ascii(out.why).slice(0, 60),
    }
  } catch (err) {
    console.warn('[analyst] Claude signal call failed, using heuristic:', errMsg(err))
    return heuristicSignal(newest)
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
export function heuristicSignal(raw: string): Detected | null {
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
  intent: z.enum(['sell', 'buy', 'flatten', 'note', 'none']),
  fraction_of_position: z.number().describe('0..1 for sell/buy relative to the open position; 0 if a quantity is given'),
  quantity: z.number().describe('explicit BTC quantity if spoken, else 0'),
  note_text: z.string().describe('for intent=note: the note, cleaned up; else empty'),
})
export type Command = z.infer<typeof CommandSchema>

export async function parseCommand(transcript: string, positionQty: number): Promise<Command> {
  if (!client) return heuristicCommand(transcript)
  try {
    const response = await client.beta.messages.parse({
      model: config.claudeModel,
      max_tokens: 1500,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(CommandSchema) },
      system:
        'You turn a short spoken command from a trader wearing smart glasses into a structured action. ' +
        'Fractions: "half" = 0.5, "a quarter" = 0.25, "all" = 1. "Flatten" / "close it" = flatten. ' +
        'Anything that is a thought or observation rather than an order is intent=note. If unclear, intent=none.',
      messages: [{ role: 'user', content: `Open position: ${positionQty} BTC long.\nSpoken: "${transcript}"` }],
    })
    return response.parsed_output ?? heuristicCommand(transcript)
  } catch (err) {
    console.warn('[analyst] Claude command call failed, using heuristic:', errMsg(err))
    return heuristicCommand(transcript)
  }
}

export function heuristicCommand(t: string): Command {
  const s = t.toLowerCase()
  const frac = /\bhalf\b/.test(s) ? 0.5 : /quarter/.test(s) ? 0.25 : /\b(all|everything)\b/.test(s) ? 1 : 0
  const qtyMatch = s.match(/(\d+(\.\d+)?)\s*(btc|bitcoin)?/)
  const quantity = qtyMatch && !frac ? Number(qtyMatch[1]) : 0
  if (/^note|remember|note that/.test(s)) return { intent: 'note', fraction_of_position: 0, quantity: 0, note_text: t.replace(/^note[:,]?\s*/i, '') }
  if (/flatten|close (it|out|the position)/.test(s)) return { intent: 'flatten', fraction_of_position: 1, quantity: 0, note_text: '' }
  if (/\b(sell|trim|hedge|reduce)\b/.test(s)) return { intent: 'sell', fraction_of_position: frac || (quantity ? 0 : 0.5), quantity, note_text: '' }
  if (/\b(buy|add)\b/.test(s)) return { intent: 'buy', fraction_of_position: frac, quantity: quantity || (frac ? 0 : 0.01), note_text: '' }
  return { intent: 'note', fraction_of_position: 0, quantity: 0, note_text: t }
}

// ---------------------------------------------------------------------------
// 3. Session recap for Notion / Telegram
// ---------------------------------------------------------------------------

const RecapSchema = z.object({
  bullets: z.array(z.string()).describe('exactly 3 bullets, each <= 90 characters'),
})

export async function recap(timeline: string): Promise<string[] | null> {
  if (!client) return null
  try {
    const response = await client.beta.messages.parse({
      model: config.claudeModel,
      max_tokens: 3000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(RecapSchema) },
      system:
        'Write a trader\'s post-session recap from this timeline: what was said that mattered, what the trader did, and one lesson. ' +
        'Factual, terse, no financial advice.',
      messages: [{ role: 'user', content: timeline }],
    })
    return response.parsed_output?.bullets.slice(0, 3) ?? null
  } catch (err) {
    console.warn('[analyst] Claude recap failed:', errMsg(err))
    return null
  }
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

function errMsg(err: unknown) {
  if (err instanceof Anthropic.APIError) return `${err.status} ${err.message}`
  return err instanceof Error ? err.message : String(err)
}
