import { atom, read, update } from 'claude-code'
import type { SpAgent } from '../../types'
import { NO_TOKENS, addUsage, trimBuckets, usageLines } from '../shared/usage-sum'
import { adviseLines } from '../shared/advice'
import { readLines } from '../engine/io'
import { jsonOf } from '../shared/text'

// Every subagent this session ran, read from its own transcript beside the session's (`<session>/subagents/
// agent-<id>.jsonl`, its description and type in `agent-<id>.meta.json`): what it used, priced, for the Usage tab. The
// engine's list (agents.ts) drops a finished one after a while; its transcript stays.
export const subs = atom({ plugin: 'hexa', key: 'subs' } as const, [], { shape: 'subs-2' })
export function readSubs($: any): Promise<SpAgent[]> {
  return read($, subs)
}

export type Sub = SpAgent & { offset: number; seen: Set<string>; aseen?: Set<string>; caughtUp?: boolean; grewAt?: number }
const known = new Map<string, Sub>()
const PIECE = 16 * 1024 * 1024
// A subagent works while its transcript grew lately (its meta file is written once, at the start).
const LIVE_MS = 90_000
let shown = ''

// The subagents of the session whose transcript is `main`, read on from where each was left, into `known`. A session
// this one started has its own (children.ts), read the same way.
export async function readSubagents($: any, main: string, known: Map<string, Sub>) {
  const dir = `${main.replace(/\.jsonl$/, '')}/subagents`
  // The listing carries each file's size: no stat per file per tick (a session with a hundred subagents had a hundred).
  const entries = (await $.fs.list(dir).catch(() => [])) as { name: string; kind?: string; size?: number }[]
  const sizes = new Map(entries.map(e => [String(e.name), typeof e.size === 'number' ? e.size : -1]))
  for (const name of sizes.keys()) {
    const m = /^agent-([\w-]+)\.jsonl$/.exec(name)
    if (!m) continue
    const id = m[1]!
    let s = known.get(id)
    if (!s) {
      const meta = await $.fs.read(`${dir}/agent-${id}.meta.json`).catch(() => null)
      const j = jsonOf(typeof meta === 'string' ? meta : (meta?.text ?? '{}')) ?? {}
      s = { id, description: String(j.description ?? ''), type: String(j.agentType ?? ''), status: j.finished ? 'completed' : 'running', label: '', startTime: 0, tokens: 0, offset: 0, seen: new Set(), usage: NO_TOKENS }
      known.set(id, s)
    }
    const path = `${dir}/${name}`
    const listed = sizes.get(name) ?? -1
    const size = listed >= 0 ? listed : ((await $.fs.stat(path).catch(() => null))?.size ?? 0)
    if (size <= s.offset) {
      s.caughtUp = true
      continue
    }
    if (s.caughtUp) s.grewAt = Date.now()
    const got = await readLines($, path, s.offset, size, PIECE)
    s.offset = got.offset
    const sub = s
    usageLines(got.text, sub.seen, (u, model, at) => {
      sub.usage = addUsage(sub.usage ?? NO_TOKENS, u, model, at)
      if (at && (!sub.startTime || at < sub.startTime)) sub.startTime = at
      if (model) sub.model = model
    }, true)
    sub.aseen ??= new Set()
    sub.usage = { ...(sub.usage ?? NO_TOKENS), advice: adviseLines(got.text, sub.usage?.advice, sub.aseen, { main: false }) }
  }
}

export const subsUsd = (known: Map<string, Sub>) => [...known.values()].reduce((a, s) => a + (s.usage?.priced ?? 0), 0)

export async function scanSubagents($: any, info: any) {
  const main = typeof info?.transcriptPath === 'string' ? info.transcriptPath : ''
  if (!main) return
  await readSubagents($, main, known)
  const list: SpAgent[] = [...known.values()]
    .filter(s => s.usage && (s.usage.priced || s.usage.output))
    .map(({ offset, seen, aseen, caughtUp, grewAt, ...a }) => ({ ...a, status: grewAt && Date.now() - grewAt < LIVE_MS ? 'running' : 'completed', usage: trimBuckets(a.usage!) }))
    .sort((a, b) => b.startTime - a.startTime)
  const sig = JSON.stringify(list)
  if (sig !== shown) {
    shown = sig
    await update($, subs, () => list)
  }
}
