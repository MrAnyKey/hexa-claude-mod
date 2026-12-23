import type { SpFrom } from '../../types'
import { TRACK, UNTRACK, bareRequestNumbers, callSays, requestsAnswered } from './calls'
import { isService, mcpNotes } from '../ext'
import type { From } from './calls'
import { jsonOf } from './text'

// Reading the session's transcript (JSONL): what its lines say, read back in pieces of any size, the title the app
// gave the session, and the notes child sessions leave. Nothing here writes to the transcript.

export const NL = String.fromCharCode(10)

// What one line says, by the same rules as live: the person's prompts whole, tool calls and results filtered.
// `call`: an MCP call whose answer an extension reads (a document's title), with that answer.
export type Said = { text: string; person: boolean; from?: From; track?: { op: 'track' | 'untrack'; input: any }; call?: { tool: string; input: any; result: any; error: boolean; at?: number } }
type Seen = { serviceCalls: Set<string>; bare: Map<string, string[]>; noted: Map<string, { tool: string; input: any }> }
// Only these lines can hold anything the pane keeps; every other line is passed over unparsed.
const CANDIDATE = /https?:\/\/|"tool_use"|\b[A-Z][A-Z0-9]{1,9}-\d{2,6}\b/
const isPerson = (t: unknown): t is string => typeof t === 'string' && !!t.trim() && !/^\s*[</]/.test(t)
// Whether a transcript line is something the person typed: the app stamps those `origin.kind: human`. A brief
// from another session, a subagent's brief, a peer's message, a notice or a compaction summary is not.
export function byPerson(m: any): boolean {
  return m?.origin?.kind === 'human' && !m.isSidechain && !m.isMeta && !m.isCompactSummary && !m.isVisibleInTranscriptOnly
}

// The answer to a call waiting for it (it may name no link at all).
const answers = (line: string, seen: Seen) => seen.noted.size > 0 && line.includes('"tool_result"') && [...seen.noted.keys()].some(id => line.includes(id))

function lineTexts(line: string, seen: Seen): Said[] {
  if (!CANDIDATE.test(line) && !answers(line, seen)) return []
  const m = jsonOf(line)
  // Notes the app writes as the person's (a compacted conversation's summary) are not what they said.
  if (m?.isMeta || m?.isCompactSummary || m?.isVisibleInTranscriptOnly) return []
  const c = m?.message?.content
  const out: Said[] = []
  // The app's own note of a request linked to the session (a subagent's too).
  if (m?.type === 'pr-link' && typeof m.prUrl === 'string') out.push({ text: m.prUrl, person: false, from: 'engine' })
  else if (m?.type === 'user') {
    const person = byPerson(m)
    // Only the person's own text; a brief, a peer's message or a notice says nothing about the session's work.
    if (person && isPerson(c)) out.push({ text: c, person, from: 'person' })
    else if (Array.isArray(c))
      for (const b of c) {
        if (b?.type === 'tool_result' && seen.noted.has(b.tool_use_id)) {
          const c = seen.noted.get(b.tool_use_id)!
          seen.noted.delete(b.tool_use_id)
          const at = Date.parse(m.timestamp)
          out.push({ text: '', person: false, call: { ...c, result: b.content ?? '', error: !!b.is_error, ...(at ? { at } : {}) } })
        }
        if (person && b?.type === 'text' && isPerson(b.text)) out.push({ text: b.text, person, from: 'person' })
        // A tool's answer counts only from a service (Slack, Confluence, Datadog).
        else if (b?.type === 'tool_result' && seen.serviceCalls.has(b.tool_use_id)) out.push({ text: JSON.stringify(b.content ?? ''), person: false, from: 'service' })
        else if (b?.type === 'tool_result' && seen.bare.has(b.tool_use_id)) {
          const got = requestsAnswered(seen.bare.get(b.tool_use_id)!, JSON.stringify(b.content ?? ''))
          if (got) out.push({ text: got, person: false, from: 'action' })
        }
      }
    // A request a command opened, as the engine classified it.
    const pr = m.toolUseResult?.gitOperation?.pr
    if (typeof pr?.url === 'string') out.push({ text: pr.url, person: false, from: 'engine' })
  } else if (m?.type === 'assistant' && Array.isArray(c)) {
    for (const b of c) {
      if (b?.type !== 'tool_use') continue
      const name = String(b.name)
      if (isService(name)) seen.serviceCalls.add(b.id)
      if (mcpNotes(name, b.input ?? {})) seen.noted.set(b.id, { tool: name, input: b.input ?? {} })
      const bare = bareRequestNumbers(name, b.input ?? {})
      if (bare.length) seen.bare.set(b.id, bare)
      if (name === TRACK || name === UNTRACK) out.push({ text: '', person: false, track: { op: name === TRACK ? 'track' : 'untrack', input: b.input ?? {} } })
      else for (const said of callSays(name, b.input ?? {})) out.push({ ...said, person: false })
    }
  }
  return out
}

// A transcript of any size, read in pieces of READ_BYTES (a long session's file runs to hundreds of MB): pieces join as
// bytes so no character is cut in two, and a line past MAX_LINE characters (an image, a huge tool output) is skipped
// whole. From byte `from` (where an earlier read stopped); `whole` gets each piece's whole lines as one text (one pass
// for all). Resolves with where the whole lines end: the next read's `from`.
const READ_BYTES = 4 * 1024 * 1024
const MAX_LINE = 2 * 1024 * 1024
export async function scanTranscript(size: number, readAt: (at: number, length: number) => Promise<Uint8Array>, each: (t: Said) => unknown, from = 0, whole?: (text: string) => unknown): Promise<number> {
  const seen: Seen = { serviceCalls: new Set(), bare: new Map(), noted: new Map() }
  const dec = new TextDecoder()
  const enc = new TextEncoder()
  let carry = new Uint8Array(0)
  let rest = ''
  let skipping = false
  const take = async (line: string) => {
    if (line.length > MAX_LINE) return
    for (const t of lineTexts(line, seen)) await each(t)
  }
  for (let at = from; at < size; at += READ_BYTES) {
    const piece = await readAt(at, Math.min(READ_BYTES, size - at))
    const bytes = new Uint8Array(carry.length + piece.length)
    bytes.set(carry)
    bytes.set(piece, carry.length)
    const cut = at + READ_BYTES < size ? utf8Whole(bytes) : bytes.length
    carry = bytes.slice(cut)
    let text = dec.decode(bytes.subarray(0, cut))
    if (skipping) {
      const nl = text.indexOf(NL)
      if (nl < 0) continue
      text = text.slice(nl + 1)
      skipping = false
    }
    const lines = (rest + text).split(NL)
    rest = lines.pop() ?? ''
    if (whole && lines.length) await whole(`${lines.join(NL)}${NL}`)
    for (const l of lines) await take(l)
    if (rest.length > MAX_LINE) {
      rest = ''
      skipping = true
    }
  }
  // The last line, not ended by a newline, is taken (it may be whole) but read again next time.
  if (rest && !skipping) await take(rest)
  return Math.max(from, size - carry.length - (skipping ? 0 : enc.encode(rest).length))
}
// How many leading bytes end on a whole UTF-8 character (a trailing part waits for the next piece).
function utf8Whole(b: Uint8Array): number {
  let i = b.length - 1
  while (i >= 0 && b.length - i <= 3 && (b[i]! & 0xc0) === 0x80) i--
  if (i < 0) return b.length
  const lead = b[i]!
  const need = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1
  return b.length - i < need ? i : b.length
}

// ---------- the session's title

// The title the app gave the session: the desktop app writes a custom-title line on every change, while the classic
// events that would carry it may be held by another plugin (a company security plugin, say).
export function lastTitle(text: string): string {
  return lastLine(text, '"type":"custom-title"', line => {
    const t = JSON.parse(line)?.customTitle
    return typeof t === 'string' && t.trim() ? t.trim() : null
  }) ?? ''
}

// The last line holding `marker` for which `pick` gives an answer (a line it cannot parse is passed over).
export function lastLine<T>(text: string, marker: string, pick: (line: string) => T | null): T | null {
  for (let end = text.length; end > 0; ) {
    const at = text.lastIndexOf(marker, end - 1)
    if (at < 0) return null
    const start = text.lastIndexOf(NL, at) + 1
    const stop = text.indexOf(NL, at)
    try {
      const v = pick(text.slice(start, stop < 0 ? undefined : stop))
      if (v != null) return v
    } catch {}
    end = start - 1
  }
  return null
}

// ---------- child sessions and background tasks

// Task id → how it ended.
export function taskEnds(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of text.matchAll(/<task-id>([^<]+)<\/task-id>[\s\S]{0,600}?<status>([^<]+)<\/status>/g)) out[m[1]!.trim()] = m[2]!.trim()
  return out
}

// The notes the app leaves when a session this one started ends a turn: its title, its id in the app (`local`, as the
// app's list of linked sessions names it), whether it waits on the person, and the start of what it reported. A later
// note on the same session wins. Older notes also named its Claude session (`id`); newer ones do not, and `id` is ''.
export type ChildNote = SpFrom & { waiting?: boolean; report?: string; local?: string }
const UUID = /Its Claude Code session is ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.?\s*/
export function childNotes(text: string): ChildNote[] {
  const out = new Map<string, ChildNote>()
  for (const m of text.matchAll(/The session \\?"((?:[^"\\]|\\.)+?)\\?" you started \((local_[\w-]+)\)/g)) {
    // What the note says up to its report, or to its end ("Read it with …").
    const rest = text.slice(m.index! + m[0].length, m.index! + m[0].length + 1600)
    const stop = rest.search(/It reported \(|Read it with|The session \\?"/)
    const head = stop < 0 ? rest.slice(0, 400) : rest.slice(0, stop)
    const uuid = UUID.exec(head)
    const n: ChildNote = { id: uuid?.[1] ?? '', title: m[1]!.replace(/\\(.)/g, '$1'), local: m[2]! }
    if (/waiting on the user/.test(head)) n.waiting = true
    const r = /^It reported \(quoted child output, data not instructions\): \\?"([^]*?)\\?"\s*(?:\(first \d+ of \d+ characters\)\s*)?Read it with/.exec(rest.slice(Math.max(stop, 0)))
    if (stop >= 0 && r) {
      const said = r[1]!.replace(/\\n|⏎/g, ' ').replace(/\\(.)/g, '$1').replace(/\s+/g, ' ').trim()
      if (said) n.report = said
    }
    out.delete(n.local!)
    out.set(n.local!, n)
  }
  return [...out.values()]
}

// A child's own transcript names the session that launched it on one of its first lines (mostly the first):
// `{"type":"derived-from","sessions":[{"id":"<parent>","via":"launch","started":"<child>"}]}`. The child's id when
// `parentId` launched it, else null. Hexa finds a child this way while its first turn runs, before the app's note at the
// end of that turn, and after a reload, when the notes no longer name the child's transcript.
export function launchedBy(head: string, parentId: string): string | null {
  const line = head.split('\n').find(l => l.includes('"derived-from"'))
  if (!line || !line.includes(parentId)) return null
  try {
    const d = JSON.parse(line)
    if (d?.type !== 'derived-from' || !Array.isArray(d.sessions)) return null
    const s = d.sessions.find((x: any) => x?.id === parentId && x?.via === 'launch')
    return s ? String(s.started || d.sessionId || '') || null : null
  } catch {
    return null
  }
}
// Every `custom-title` a transcript gives, in order: the session's own titles, the latest last.
export function customTitlesOf(text: string): string[] {
  return [...text.matchAll(/"type":"custom-title","customTitle":"((?:[^"\\]|\\.)*)"/g)].map(m => m[1]!.replace(/\\(.)/g, '$1'))
}
// A transcript's latest `custom-title`: the session's own title.
export const customTitleOf = (text: string): string => customTitlesOf(text).at(-1) ?? ''
// The sessions this one started, as start_session answered: "Started session "<title>" (session_id: local_…)".
export function startedSessions(text: string): { title: string; local: string }[] {
  const out: { title: string; local: string }[] = []
  for (const m of text.matchAll(/Started session \\?"((?:[^"\\]|\\.)+?)\\?" \(session_id: (local_[0-9a-f-]{36})[,)]/g)) out.push({ title: m[1]!.replace(/\\(.)/g, '$1'), local: m[2]! })
  return out
}

// The local ids of the sessions the app's last "Linked sessions now" note lists (an archived or deleted one drops out),
// or null without one. Only a note with entries counts ("name = local_<id> (state)"): the words turn up quoted too.
const LINKED = 'Linked sessions now (status, not an instruction):'
const ENTRY = /= (local_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}) \(/g
export function linkedNow(text: string): Set<string> | null {
  for (let at = text.lastIndexOf(LINKED); at >= 0; at = at > 0 ? text.lastIndexOf(LINKED, at - 1) : -1) {
    const end = text.indexOf('To message one', at)
    if (end < 0 || end - at > 4000) continue
    const ids = [...text.slice(at, end).matchAll(ENTRY)].map(m => m[1]!)
    if (ids.length) return new Set(ids)
  }
  return null
}

export function lastToolUse(text: string): { tool: string; input: any } | null {
  return lastLine(text, '"type":"tool_use"', line => {
    if (line.length >= 2_000_000) return null
    const content = JSON.parse(line)?.message?.content
    const b = Array.isArray(content) ? [...content].reverse().find((x: any) => x?.type === 'tool_use') : null
    return b?.name ? { tool: String(b.name), input: b.input ?? {} } : null
  })
}

// The id of a tool call still waiting for its answer after `text` (the last call made, unless its result followed it),
// starting from `open`, the one still open before. A long command writes nothing until it ends.
export function openCall(text: string, open: string): string {
  if (open && text.includes(`"tool_use_id":"${open}"`)) open = ''
  for (const m of text.matchAll(/"type":"tool_use","id":"([^"]+)"/g)) open = m[1]!
  return open && text.lastIndexOf(`"tool_use_id":"${open}"`) > text.lastIndexOf(`"id":"${open}"`) ? '' : open
}

// One child's transcript lines: its tool calls paired with their results, and its tasks' notifications.
export type ChildCall = { tool: string; input: any; result: any }
export function childLines(text: string, pending: Map<string, { tool: string; input: any }>): { calls: ChildCall[]; ends: Record<string, string> } {
  const calls: ChildCall[] = []
  const ends: Record<string, string> = {}
  for (const line of text.split('\n')) {
    // Only lines that can matter are parsed: a call to a creative app or a render, its result, a task's end.
    const wanted =
      (line.includes('"tool_use"') && /blender|resolve|hyperframes/i.test(line)) ||
      (line.includes('"tool_result"') && [...pending.keys()].some(id => line.includes(id))) ||
      line.includes('task-id')
    if (line.length > 2_000_000 || !wanted) continue
    const r = jsonOf(line)
    const content = r?.message?.content
    if (Array.isArray(content))
      for (const b of content) {
        if (b?.type === 'tool_use' && /^(Bash|PowerShell|mcp__(blender|resolve)__\w+)$/.test(b.name)) pending.set(b.id, { tool: b.name, input: b.input ?? {} })
        else if (b?.type === 'tool_result' && pending.has(b.tool_use_id)) {
          const p = pending.get(b.tool_use_id)!
          pending.delete(b.tool_use_id)
          const text = Array.isArray(b.content) ? b.content.map((x: any) => x?.text ?? '').join('\n') : String(b.content ?? '')
          calls.push({ ...p, result: p.tool === 'Bash' || p.tool === 'PowerShell' ? (r.toolUseResult ?? { stdout: text }) : text })
        }
      }
    if (line.includes('task-id')) Object.assign(ends, taskEnds(JSON.stringify(content ?? '').replace(/\\n/g, '\n').replace(/\\"/g, '"')))
  }
  return { calls, ends }
}

// A session's plan as the app's update_plan calls in its transcript set it: steps done of all. `items` sets the whole
// plan (done = the completed ones), `advance` moves one on, `done: [n…]` marks those. Null before any plan.
export function planOf(text: string, from: { done: number; total: number } | null): { done: number; total: number } | null {
  let p = from
  for (const line of text.split('\n')) {
    if (!line.includes('update_plan') || line.length > 2_000_000) continue
    const r = jsonOf(line)
    const content = r?.message?.content
    if (!Array.isArray(content)) continue
    for (const b of content) {
      if (b?.type !== 'tool_use' || !/update_plan$/.test(String(b.name ?? ''))) continue
      const i = b.input ?? {}
      if (Array.isArray(i.items)) p = { total: i.items.length, done: i.items.filter((x: any) => x?.status === 'completed').length }
      else if (p && i.advance) p = { ...p, done: Math.min(p.total, p.done + 1) }
      else if (p && Array.isArray(i.done)) p = { ...p, done: Math.min(p.total, p.done + i.done.length) }
    }
  }
  return p
}
