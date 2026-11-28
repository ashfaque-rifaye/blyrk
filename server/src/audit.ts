// Tamper-evident audit trail: an append-only JSONL file where every entry
// carries the SHA-256 of the previous entry. Editing or deleting any line
// breaks the chain, which verify() reports. Each entry records WHO acted:
//   wearer - a tap or a voice command on the glasses
//   rule   - a word trigger the wearer armed earlier
//   ai     - Claude/Gemini flagged a statement
//   guard  - Reflex Guard blocked an order
//   system - session lifecycle, integrations
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { emit } from './bus.js'

export type Actor = 'wearer' | 'rule' | 'ai' | 'guard' | 'system'

export interface AuditEntry {
  seq: number
  ts: string
  session: string | null
  actor: Actor
  type: string // e.g. session.start, trigger.armed, trigger.fired, order.filled, guard.blocked
  summary: string // one human-readable line (shown in the Even app and Notion)
  data: Record<string, unknown>
  prev: string
  hash: string
}

const DIR = fileURLToPath(new URL('../audit', import.meta.url))
const FILE = `${DIR}/audit.jsonl`
mkdirSync(DIR, { recursive: true })

const GENESIS = '0'.repeat(64)
const hashOf = (e: Omit<AuditEntry, 'hash'>) =>
  createHash('sha256').update(e.prev + JSON.stringify({ ...e, prev: undefined })).digest('hex')

function readAll(): AuditEntry[] {
  if (!existsSync(FILE)) return []
  return readFileSync(FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(l => JSON.parse(l) as AuditEntry)
}

let last = readAll().at(-1)
let currentSession: string | null = null

export function setAuditSession(id: string | null) {
  currentSession = id
}

export function audit(actor: Actor, type: string, summary: string, data: Record<string, unknown> = {}): AuditEntry {
  const base = {
    seq: (last?.seq ?? 0) + 1,
    ts: new Date().toISOString(),
    session: currentSession,
    actor,
    type,
    summary,
    data,
    prev: last?.hash ?? GENESIS,
  }
  const entry: AuditEntry = { ...base, hash: hashOf(base) }
  appendFileSync(FILE, JSON.stringify(entry) + '\n')
  last = entry
  emit({ type: 'audit', entry })
  return entry
}

/** Recompute the whole chain. ok=false points at the first entry that does not match. */
export function verify() {
  const all = readAll()
  let prev = GENESIS
  for (const e of all) {
    const { hash, ...rest } = e
    if (e.prev !== prev || hashOf(rest) !== hash) return { ok: false, entries: all.length, brokenAt: e.seq }
    prev = hash
  }
  return { ok: true, entries: all.length, head: prev.slice(0, 12) }
}

export function recent(limit = 100, session?: string) {
  const all = readAll()
  return (session ? all.filter(e => e.session === session) : all).slice(-limit)
}
