// Word triggers ("say-if orders"): conditions on what is SAID, armed by voice
// or loaded from a Notion playbook page. Claude decides when a live line
// satisfies a condition; a keyword overlap is the offline fallback.
import { randomUUID } from 'node:crypto'
import type { Trigger } from './bus.js'
import { readPlaybookLines } from './notion.js'

/** Built-in playbook used when no Notion playbook is configured (demo). */
export const DEFAULT_PLAYBOOK = ['If the chair rules out a December rate cut, sell 50%']

const LINE = /^\s*(?:[-*•]\s*)?(?:if|when)\s+(.+?)\s*(?:,|:|->|→|then)\s*(?:then\s+)?(sell|trim|hedge|reduce|buy|add|re-?add)\s+(\d{1,3})\s*%/i

/** Parse "If <condition>, sell 50%" style lines. Returns null for anything else. */
export function parsePlaybookLine(line: string, source: Trigger['source'], at = 0): Trigger | null {
  const m = line.match(LINE)
  if (!m) return null
  const pct = Math.min(100, Math.max(1, Number(m[3])))
  return {
    id: randomUUID().slice(0, 6),
    when: m[1].replace(/^(the\s+)?(they|he|she)\s+/i, '$2 ').trim(),
    side: /^(buy|add|re-?add)$/i.test(m[2]) ? 'BUY' : 'SELL',
    fraction: pct / 100,
    source,
    armedAt: at,
  }
}

/** The scenario's playbook plus every rule on the trader's Notion playbook page. */
export async function loadPlaybook(scenarioLines: string[] = DEFAULT_PLAYBOOK): Promise<Trigger[]> {
  const notion = (await readPlaybookLines()) ?? []
  // A rule in both places arms once (as the Notion rule).
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const fromNotion = new Set(notion.map(norm))
  return [
    ...scenarioLines.filter(l => !fromNotion.has(norm(l))).map(l => parsePlaybookLine(l, 'playbook')),
    ...notion.map(l => parsePlaybookLine(l, 'notion')),
  ].filter((t): t is Trigger => !!t)
}

const STOP = new Set(['the', 'they', 'that', 'this', 'with', 'from', 'about', 'their', 'there', 'will', 'would', 'says', 'said', 'chair', 'rate'])
const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 3 && !STOP.has(w))
    .map(w => w.replace(/(ing|ed|s)$/, ''))

/** Offline fallback: at least two meaningful words of the condition appear in the line. */
export function heuristicTriggerMatch(line: string, armed: Trigger[]): Trigger | null {
  const lw = new Set(words(line))
  for (const t of armed) {
    const hits = words(t.when).filter(w => lw.has(w)).length
    if (hits >= 2) return t
  }
  return null
}
