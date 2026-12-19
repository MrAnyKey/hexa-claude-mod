import type { MrTarget, SpLink } from '../../types'
import { MAX_LINKS, MAX_TICKETS } from '../shared/constants'
import { readBytes, readTail } from '../engine/io'
import { readLinks, readSnapshots, readTicketOrder, updateLinks, updateTargets, updateTicketOrder } from '../engine/state'
import { keyOf } from '../ext/core/git/refs'
import { addMrs, capMrs, noteRequests, snapshotsFromCache } from '../work/requests'
import { addTickets } from '../ext/core/trackers/atlassian/jira'
import { isService } from '../ext'
import { bareRequestNumbers, callSays, requestsAnswered } from '../shared/calls'
import type { From } from '../shared/calls'
import { addLinks, classify } from './links'
import { pin, take, taken } from '../shared/names'
import type { Taken } from '../shared/names'
export { said, taken } from '../shared/names'
import { enrichLink } from './enrich'
import { docOfCall, noteDoc } from '../ext/core/docs/notes'
import { noteEvent } from '../ext/core/meet/calendar'
import type { DocCall } from '../ext/core/docs/notes'
import { NL, byPerson, lastLine, scanTranscript } from '../shared/transcript'
import { endReadback, feedNotes, resumeReadback } from '../work/children'
import { readbackKey } from '../engine/version'

// ---------- intake: what a text names, by who says it

// What live hooks took during this load, and what they unpinned: a read-back that runs meanwhile keeps the first and
// drops the second.
const LIVE: Taken = taken()
const DROPPED = LIVE.unpinned

// Live (no `replay`): noted as live first, then stored and fetched. Read back: gathered only. The rules are names.ts's
// `take`, the same for both and for app/.
export async function intake($: any, text: string, from: From, replay?: Taken): Promise<MrTarget[]> {
  const s = take(replay ?? LIVE, text, from)
  if (replay) return s.mrs
  await addLinks($, s.links, s.person)
  await addMrs($, s.mrs)
  await addTickets($, s.tickets)
  return s.mrs
}

// One tool call, once it ran: the request the engine says a command opened, what the call acts on, the request a bare
// `glab mr view 12` answered with, and the threads and pages a service's answer names. Nothing waits on it.
// Only a Google document's note is waited on: its title and edit land on the link within the hook that serves `$`.
export function noteCall($: any, tool: string, input: any, result: any, error = false): Promise<void> {
  let doc: Promise<void> = Promise.resolve()
  try {
    const pr = result?.gitOperation?.pr
    if (typeof pr?.url === 'string') intake($, pr.url, 'engine').catch(() => {})
    for (const s of callSays(tool, input)) intake($, s.text, s.from).catch(() => {})
    const bare = bareRequestNumbers(tool, input)
    if (bare.length) {
      const got = requestsAnswered(bare, JSON.stringify(result ?? ''))
      // Its title and state follow once it is among the requests (a forge Hexa reads nothing from).
      ;(got ? intake($, got, 'action') : Promise.resolve()).then(() => noteRequests($, { tool, input, result, error })).catch(() => {})
    }
    doc = noteDoc($, { tool, input, result, error }).catch(() => {})
    noteEvent($, { tool, result, error }).catch(() => {})
    if (isService(tool)) {
      const out = JSON.stringify(result ?? '')
      if (out.length < 2_000_000) intake($, out, 'service').catch(() => {})
    }
  } catch {}
  return doc
}

// ---------- the session opened again

// A session opened again (resumed, restarted, a new version of the mod) gets its links back from its transcript.
export async function rescanTranscript($: any) {
  const info = await $.session.info()
  if (!info?.transcriptPath) return
  const main = info.transcriptPath as string
  // Subagents keep transcripts of their own beside the session's; the live hooks saw their tools too.
  const subDir = `${main.replace(/\.jsonl$/, '')}/subagents`
  const subs = ((await $.fs.list(subDir).catch(() => [])) as { name: string; kind: string }[])
    .filter(e => e.kind === 'file' && e.name.endsWith('.jsonl'))
    .map(e => `${subDir}/${e.name}`)
  const seen = taken()
  // Calls on documents, with their answers: applied once the links are written.
  const docs: DocCall[] = []
  // Resumed from the last load's checkpoint when it holds (work/children.ts), else from byte 0; the one pass over the
  // main transcript feeds the notes and the tokens too.
  const v = await readbackKey($)
  const from = await resumeReadback($, info, main, v)
  const ends: Record<string, number> = {}
  let mainEnd = from.offset
  try {
    for (const path of [main, ...subs]) {
      // One file that cannot be read (a subagent's removed while this runs) leaves the others to be read: the read-back
      // is written either way.
      try {
        const { size } = await $.fs.stat(path)
        const start = path === main ? from.offset : Math.min(from.subs[path] ?? 0, size)
        const end = await scanTranscript(size, (at, length) => readBytes($, path, at, length), async t => {
          // A subagent's "user" lines are the agent's own prompt to it, never the person's.
          if (t.call) {
            docOfCall(t.call)
            docs.push(t.call)
          } else if (t.track) await trackOp($, t.track.op, t.track.input, seen)
          else if (t.from && !(t.from === 'person' && path !== main)) await intake($, t.text, t.from, seen)
        }, start, path === main ? text => feedNotes($, text) : undefined)
        if (path === main) mainEnd = end
        else ends[path] = end
      } catch (err) {
        if (path === main) throw err
      }
    }
  } finally {
    await endReadback($, main, v, mainEnd, ends)
  }
  // Resumed: what was read now joins what the atoms hold (the earlier read-back and what came live since).
  if (from.offset > 0) {
    await mergeReadback($, seen)
    for (const c of docs) {
      await noteDoc($, c)
      await noteEvent($, c)
      await noteRequests($, c)
    }
    return
  }
  // The read-back is the whole truth (a rule that changed applies to the whole session), with what came live
  // meanwhile on top and what was unpinned meanwhile out. Written once; the tick fetches what it doesn't have yet.
  const newest = <V>(a: Map<string, V>, b: Map<string, V>) => {
    const out = new Map<string, V>()
    for (const m of [b, a]) for (const [k, v] of [...m].reverse()) if (!out.has(k) && !DROPPED.has(k)) out.set(k, v)
    return out
  }
  const mrs = newest(seen.mrs, LIVE.mrs)
  const snaps = await readSnapshots($)
  const targets = capMrs([...mrs.values()], snaps)
  await updateTargets($, () => targets)
  await snapshotsFromCache($, targets, snaps)
  const kept = new Map((await readLinks($)).map(l => [l.url, l]))
  const links = [...newest(seen.links, LIVE.links)].slice(0, MAX_LINKS).map(([url, src]) => kept.get(url) ?? ({ url, ...classify(url), at: Date.now(), ...(src ? { src } : {}) } as SpLink))
  // A document this session made or changed stays though no text names it (a new one is named by its answer alone).
  for (const l of kept.values()) if (l.edited && !links.some(x => x.url === l.url)) links.push(l)
  await updateLinks($, () => links)
  for (const c of docs) {
    await noteDoc($, c)
    await noteEvent($, c)
    await noteRequests($, c)
  }
  for (const l of links) enrichLink($, l)
  // A ticket can also come from a request's title or branch.
  const fromMrs = Object.values(snaps).map(s => `${s.title} ${s.branch ?? ''}`).join(' ')
  const tickets = [...newest(seen.tickets, LIVE.tickets).keys()]
  for (const k of await readTicketOrder($)) if (fromMrs.includes(k) && !tickets.includes(k)) tickets.push(k)
  await updateTicketOrder($, () => tickets.slice(0, MAX_TICKETS))
}

async function mergeReadback($: any, seen: Taken) {
  if (seen.mrs.size) await addMrs($, [...seen.mrs.values()].filter(t => !DROPPED.has(keyOf(t))))
  for (const src of ['person', 'agent', undefined] as const) {
    const urls = [...seen.links].filter(([url, s]) => s === src && !DROPPED.has(url)).map(([url]) => url)
    if (urls.length) await addLinks($, urls, src ?? false)
  }
  if (seen.tickets.size) await addTickets($, [...seen.tickets.keys()])
}

// ---------- whether a prompt is the person's

// Origins that are never the person typing (PromptOrigin).
const NOT_PERSON = /^(task-notification|scheduled-trigger|peer|peer-send-message|projects-relay|coordinator|observer|observer-activity|auto-continuation|unclassified|plugin)$/
const PROMPT_TAIL = 512 * 1024
// Whether a prompt just submitted is the person's. A desktop app's own prompts (another session's brief to a
// new one) arrive like the person's, so the transcript's stamp on that line decides; without one, it counts.
export async function promptByPerson($: any, text: string, origin?: { kind?: string }): Promise<boolean> {
  if (origin?.kind && NOT_PERSON.test(origin.kind)) return false
  const info = await $.session.info().catch(() => null)
  if (!info?.transcriptPath) return true
  const want = text.trim()
  for (let tries = 0; tries < 5; tries++) {
    await $.clock.sleep(1000)
    const text = await readTail($, info.transcriptPath, PROMPT_TAIL)
    if (!text) continue
    const found = lastLine(text, '"type":"user"', line => {
      const m = JSON.parse(line)
      const c = m?.message?.content
      const said = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b: any) => b?.type === 'text').map((b: any) => b.text).join(NL) : ''
      return said.trim() === want || said.includes(want) ? byPerson(m) : null
    })
    if (found != null) return found
  }
  // No row found in time: the person's, unless wrapped in a tag (an agent's or the app's message), as the read-back says.
  return !want.startsWith('<')
}

// ---------- the agent's own pin: what it decides belongs to the session's work

// Listed from the first prompt on (not behind ToolSearch); the descriptions never change in a session, so the
// prompt cache holds.
export async function registerTrack($: any) {
  await $.tool.register({
    name: 'track',
    description:
      "Pin an item to the Hexa pane the person watches beside the chat: a merge or pull request, a ticket, or a page this session's work depends on. " +
      'Call it when you start working on one: you review, fix, rebase or watch an MR/PR or its pipeline; you work a ticket; a doc, dashboard, runbook or thread drives the task. ' +
      "Not for things you only glanced at, search results, or examples in code and docs. Links the person sends and requests you open with git, glab or gh are pinned already.",
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['mr', 'ticket', 'link'], description: 'mr: a merge or pull request; ticket: an issue; link: any other page' },
        ref: { type: 'string', description: 'The URL, or a ticket key such as OPS-12' },
        why: { type: 'string', description: 'A few words on how it belongs to the work' },
      },
      required: ['kind', 'ref'],
    },
    isDeferred: false,
  })
  await $.tool.register({
    name: 'untrack',
    description: "Unpin from the Hexa pane an item that turned out not to belong to this session's work.",
    inputSchema: { type: 'object', properties: { ref: { type: 'string', description: 'The URL or ticket key pinned before' } }, required: ['ref'] },
    isDeferred: false,
  })
}

// Pin or unpin, live or read back from the transcript (`replay`); answers what the model reads.
export async function trackOp($: any, op: 'track' | 'untrack', input: any, replay?: Taken): Promise<string> {
  const p = pin(replay ?? LIVE, op, input)
  if (replay || !p.changed) return p.answer
  if (op === 'untrack') {
    await updateTargets($, list => list.filter(t => !p.drop.has(keyOf(t))))
    await updateLinks($, list => list.filter(l => !p.drop.has(l.url)))
    await updateTicketOrder($, list => list.filter(k => !p.drop.has(k)))
    return p.answer
  }
  await addMrs($, p.mrs)
  await addTickets($, p.keys)
  await addLinks($, p.pages, 'agent')
  return p.answer
}
