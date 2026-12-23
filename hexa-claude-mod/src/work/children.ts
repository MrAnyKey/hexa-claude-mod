import { atom, read, update } from 'claude-code'
import type { SpKid, SpReadback, SpTokens } from '../../types'
import { toolBrief } from './agents'
import { toolKind } from '../ui/avatar'
import { updateLive } from '../engine/state'
import { readLines, readText } from '../engine/io'
import { readbackKey } from '../engine/version'
import { endTasks, noteCreative, pollRenders, replayEnd, replayLines, replayStart } from '../ext/core/creative/renders'
import { childLines, childNotes, customTitlesOf, openCall, lastToolUse, launchedBy, linkedNow, planOf, startedSessions } from '../shared/transcript'
import { NO_TOKENS, addUsage, trimBuckets, usageLines } from '../shared/usage-sum'
import { adviseLines } from '../shared/advice'
import { traceLine } from '../pane/memo'
import { readSubagents, scanSubagents, subsUsd } from './subagents'
import type { Sub } from './subagents'
import type { ChildNote } from '../shared/transcript'

// ---------- child sessions: what the sessions this one started do, read from their transcripts (transcript.ts)

type Child = ChildNote & { foundAt?: number; open?: string; failed?: boolean; path?: string; offset: number; pending: Map<string, { tool: string; input: any }>; tasks?: string; looked?: boolean; grewAt?: number; tool?: string; kind?: string; toolAt?: number; seq: number; seen?: Set<string>; usage?: SpTokens; caughtUp?: boolean; subs?: Map<string, Sub>; subsUsd?: number; named?: boolean; titles?: Set<string>; noted?: number; plan?: { done: number; total: number } | null; prompt?: number }

// The sessions this one started, as the Agents card shows them: working (its transcript grew lately), waiting on
// the person, or done with its turn; what it is doing now and the start of its last report.
export const kids = atom({ plugin: 'hexa', key: 'kids' } as const, [], { shape: 'kids-7' })
export function readKids($: any): Promise<SpKid[]> {
  return read($, kids)
}
function kidsNow(now = Date.now()): SpKid[] {
  return [...children.values()]
    // An archived or deleted session leaves the app's list of linked sessions, and the card.
    // One found from its own transcript is shown until a later list leaves it out (the list it started after lacks it).
    .filter(c => !linked || !c.local || linked.has(c.local) || (!!c.foundAt && c.foundAt > linkedAt))
    .sort((a, b) => b.seq - a.seq)
    .map(c => {
      // Working: its transcript grew lately, or a tool call it started has no answer yet (a long command writes
      // nothing until it ends), up to CHILD_CALL_MS so a call cut off with the session does not keep it working.
      const working = !!c.grewAt && (now - c.grewAt < CHILD_BUSY_MS || (!!c.open && now - c.grewAt < CHILD_CALL_MS))
      return {
        id: c.id,
        title: c.title,
        ...(c.local ? { local: c.local } : {}),
        state: working ? 'working' : c.waiting ? 'waiting' : 'idle',
        ...(working && c.tool ? { tool: c.tool, kind: c.kind, toolAt: c.toolAt } : {}),
        ...(c.report ? { report: c.report } : {}),
        ...(c.grewAt ? { at: c.grewAt } : {}),
        ...(c.usage ? { usage: c.usage } : {}),
        ...(c.subsUsd ? { subsUsd: c.subsUsd } : {}),
        ...(c.plan ? { plan: c.plan } : {}),
        ...(c.prompt ? { prompt: c.prompt } : {}),
      } as SpKid
    })
}

// The app's notes are read from the whole transcript once, then from where the last read stopped; a piece keeps
// the end of the one before, so a note cut in two is read whole.
let notesOffset = 0
let notesCarry = ''
// The app's latest list of sessions linked to this one (their local ids), or null before it named any.
let linked: Set<string> | null = null
// This session's tokens, summed as its transcript is read (its main thread: subagents count on their own rows).
let selfRest = ''
const selfSeen = new Set<string>()
const adviceSeen = new Set<string>()
let selfTokens: SpTokens = NO_TOKENS
// How far the transcript has been read, 0..1, after a start or a reload: below 1 the sums are not whole yet.
let selfRead = 0
export const tokens = atom({ plugin: 'hexa', key: 'tokens' } as const, NO_TOKENS, { shape: 'tokens-2' })
export function readTokens($: any): Promise<SpTokens> {
  return read($, tokens)
}
let noteSeq = 0
let linkedAt = 0
const startedLocal = new Map<string, string>()
// The app's latest note on each child, by its local id: newer notes do not name the child's transcript, so a note waits
// here for the child found from its transcript (findLaunched) and is joined to it by the local id or a title.
const noted = new Map<string, ChildNote & { seq: number }>()
const notedLocal = new Map<string, string>()
function applyNote(c: Child, f: ChildNote & { seq: number }) {
  c.noted = f.seq
  Object.assign(c, { title: c.named ? c.title : f.title, waiting: f.waiting, report: f.report ?? c.report, local: f.local ?? c.local, seq: f.seq })
}
// Children without a local id get one by any title they gave themselves (start_session's title, or a note's); then the
// latest note on each is joined to it.
function bindNotes() {
  for (const c of children.values()) {
    if (!c.local) for (const t of [c.title, ...(c.titles ?? [])]) {
      const l = startedLocal.get(t) ?? notedLocal.get(t)
      if (l && ![...children.values()].some(o => o !== c && o.local === l)) {
        c.local = l
        break
      }
    }
    const f = c.local ? noted.get(c.local) : undefined
    if (f && f.seq !== c.noted) applyNote(c, f)
  }
}
const NOTES_PIECE = 4 * 1024 * 1024
const NOTES_PER_TICK = 64 * 1024 * 1024

// One piece of the transcript for the notes, the tokens and the creative read-back. Whole lines (the read-back's pass
// hands those) or a raw piece (the tail read here): the tokens and the replay take whole lines only, the rest waits.
export async function feedNotes($: any, piece: string) {
  const whole = selfRest + piece
  const cut = whole.lastIndexOf('\n')
  selfRest = cut < 0 ? (whole.length > 4 * NOTES_PIECE ? '' : whole) : whole.slice(cut + 1)
  if (cut >= 0) {
    usageLines(whole.slice(0, cut + 1), selfSeen, (u, model, at) => (selfTokens = addUsage(selfTokens, u, model, at)))
    // How it spends (the Usage tab's hints), from the same whole lines.
    selfTokens = { ...selfTokens, advice: adviseLines(whole.slice(0, cut + 1), selfTokens.advice, adviceSeen, { main: true }) }
    await replayLines($, whole.slice(0, cut + 1))
  }
  const text = notesCarry + piece
  notesCarry = text.slice(-4096)
  const now = linkedNow(text)
  if (now) {
    linked = now
    linkedAt = Date.now()
  }
  // start_session's answers: a launched child's local id by its title.
  if (text.includes('Started session')) for (const s of startedSessions(text)) startedLocal.set(s.title, s.local)
  if (text.includes('you started (local_'))
    for (const f of childNotes(text)) {
      const n = { ...f, seq: ++noteSeq }
      noted.set(f.local!, n)
      notedLocal.set(f.title, f.local!)
      // An older note names the child's transcript: the child is known from it at once.
      if (f.id && !children.has(f.id)) children.set(f.id, { ...f, offset: 0, pending: new Map(), seq: n.seq, noted: n.seq })
    }
  bindNotes()
}

// ---------- the read-back, resumable

// Where the read of this session's transcript stopped, and what it summed (the tokens, the child sessions, the linked
// list): a reload resumes from there, never from byte 0 of a file of hundreds of MB. `v` is the load's readbackKey, so a
// new rule or price reads it all again; `head` (the file's first bytes) tells a file rewritten under the same name.
export const readback = atom({ plugin: 'hexa', key: 'readback' } as const, null as SpReadback | null, { shape: 'readback-2' })
// The intake's read-back (session/intake.ts) takes the pass over: the notes wait for it, then go on from its end.
let notesHeld = false
function headOf($: any, path: string): Promise<string> {
  return readText($, path, 0, 256).catch(() => '')
}
// Where a read-back of `path` may start, the notes and sums restored; 0 for a whole read. Holds the notes' own read.
export async function resumeReadback($: any, info: any, path: string, v: string): Promise<{ offset: number; subs: Record<string, number> }> {
  notesHeld = true
  // The creative read-back rides the same pass (renders.ts); it reads nothing when items are kept.
  await replayStart($, info).catch(() => {})
  const cp = await read($, readback)
  const size = (await $.fs.stat(path).catch(() => null))?.size ?? 0
  if (!cp || !resumable(cp, v, path, await headOf($, path), size)) return { offset: 0, subs: {} }
  notesOffset = cp.offset
  selfTokens = cp.tokens
  linked = cp.linked ? new Set(cp.linked) : null
  for (const k of cp.kids) if (!children.has(k.id)) children.set(k.id, { ...k, pending: new Map(), seq: ++noteSeq })
  return { offset: cp.offset, subs: cp.subs }
}
// Whether a checkpoint still describes the file: the same load key, the same file and first bytes, not shorter.
export const resumable = (cp: SpReadback, v: string, path: string, head: string, size: number) => !!v && cp.v === v && cp.path === path && cp.head === head && size >= cp.offset

// The read-back reached `offset` (its subagents theirs): the notes go on from there, and the checkpoint is kept.
export async function endReadback($: any, path: string, v: string, offset: number, subs: Record<string, number>) {
  notesOffset = Math.max(notesOffset, offset)
  notesHeld = false
  await replayEnd($).catch(() => {})
  await keepReadback($, path, v, subs)
}
let keptAt = -1
async function keepReadback($: any, path: string, v: string, subs?: Record<string, number>) {
  if (!v || (notesOffset === keptAt && !subs)) return
  keptAt = notesOffset
  const head = await headOf($, path)
  const kids = [...children.values()].map(({ id, title, local, waiting, report, offset }) => ({ id, title, ...(local ? { local } : {}), ...(waiting ? { waiting } : {}), ...(report ? { report } : {}), offset }))
  await update($, readback, prev => ({ v, path, head, offset: notesOffset, subs: subs ?? prev?.subs ?? {}, tokens: trimBuckets(selfTokens), kids, linked: linked ? [...linked] : null }))
}

async function readNotes($: any, parent: string) {
  if (notesHeld) return
  const size = (await $.fs.stat(parent).catch(() => null))?.size ?? 0
  if (size < notesOffset) {
    notesOffset = 0
    notesCarry = ''
    selfRest = ''
    selfSeen.clear()
    adviceSeen.clear()
    selfTokens = NO_TOKENS
  }
  const stop = Math.min(size, notesOffset + NOTES_PER_TICK)
  // Whole lines alone, so the checkpoint always lands on a line's start (a reload resumes there, never mid-line).
  while (notesOffset < stop) {
    const { text, offset } = await readLines($, parent, notesOffset, stop, NOTES_PIECE)
    if (offset === notesOffset) break
    notesOffset = offset
    await feedNotes($, text)
  }
  selfRead = size ? Math.min(1, notesOffset / size) : 1
  if (selfRead >= 1) await replayEnd($)
  await keepReadback($, parent, await readbackKey($))
}

// A child session counts as working while its transcript grows, and for CHILD_BUSY_MS after it last did.
const CHILD_BUSY_MS = 90_000
const CHILD_CALL_MS = 30 * 60_000
const childrenBusy = () => [...children.values()].some(c => c.grewAt && (Date.now() - c.grewAt < CHILD_BUSY_MS || (!!c.open && Date.now() - c.grewAt < CHILD_CALL_MS)))
let busyShown = false
let kidsShown = ''
const children = new Map<string, Child>()
const CHILD_READ = 8 * 1024 * 1024
// A child's transcript read for the first time is caught up with in larger pieces (it can be hundreds of MB).
const CHILD_CATCH_UP = 64 * 1024 * 1024
let notesAt = 0
async function scanChildren($: any, info: any) {
  const parent = typeof info?.transcriptPath === 'string' ? info.transcriptPath : ''
  if (!parent) return
  if (Date.now() - notesAt > 10_000) {
    notesAt = Date.now()
    await readNotes($, parent).catch(() => {})
  }
  const projDir = parent.replace(/[\\/][^\\/]+$/, '')
  await findLaunched($, parent, projDir).catch((err: unknown) => traceLine(`find launched: ${String((err as Error)?.message ?? err).slice(0, 200)}`))
  const sessDir = typeof info?.scratchpadDir === 'string' ? info.scratchpadDir.replace(/[\\/][^\\/]+[\\/]scratchpad[\\/]?$/, '') : ''
  // Each child on its own: one whose read throws (a transcript gone, a bad line) holds up no other.
  for (const c of children.values())
    await readChild($, c, projDir, sessDir).catch((err: unknown) => {
      if (!c.failed) traceLine(`child ${c.title} (${c.id}): ${String((err as Error)?.message ?? err).slice(0, 200)}`)
      c.failed = true
    })
}
async function readChild($: any, c: Child, projDir: string, sessDir: string) {
  {
    if (!c.path && !c.looked) {
      c.looked = true
      // The child's transcript sits beside this one, or in the projects folder of the place it works in.
      const here = `${projDir}/${c.id}.jsonl`
      if (await $.fs.exists(here).catch(() => false)) c.path = here
      else {
        const root = projDir.replace(/[\\/][^\\/]+$/, '')
        for (const d of await $.fs.list(root).catch(() => [])) {
          const p = `${root}/${typeof d === 'string' ? d : d?.name}/${c.id}.jsonl`
          if (await $.fs.exists(p).catch(() => false)) {
            c.path = p
            break
          }
        }
      }
      if (sessDir) c.tasks = `${sessDir}/${c.id}/tasks`
    }
    if (!c.tasks && sessDir) c.tasks = `${sessDir}/${c.id}/tasks`
    if (!c.path) return
    // Its subagents, from their own transcripts beside its own (its transcript holds only their briefs).
    c.subs ??= new Map()
    await readSubagents($, c.path, c.subs).catch(() => {})
    c.subsUsd = subsUsd(c.subs)
    const size = (await $.fs.stat(c.path).catch(() => null))?.size ?? 0
    if (size <= c.offset) return
    // New work only once the transcript was read to its end before: catching up with an old one is not.
    // A child found from its own transcript while its first turn runs is new work from its first line.
    const grew = !!c.caughtUp || (!!c.foundAt && c.offset === 0)
    if (grew) c.grewAt = Date.now()
    // Only whole lines; the rest is read next time.
    const got = await readLines($, c.path, c.offset, size, grew ? CHILD_READ : CHILD_CATCH_UP)
    const text = got.text
    c.offset = got.offset
    const use = grew ? lastToolUse(text) : null
    if (use) {
      c.tool = toolBrief(use.tool, use.input)
      c.kind = toolKind(use.tool, use.input)
      c.toolAt = Date.now()
    }
    c.open = openCall(text, c.open ?? '')
    c.seen ??= new Set()
    usageLines(text, c.seen, (u, model, at) => {
      c.usage = addUsage(c.usage ?? NO_TOKENS, u, model, at)
      // Its last prompt: how full its context is (the band's helper rows).
      c.prompt = (Number(u?.input_tokens) || 0) + (Number(u?.cache_creation_input_tokens) || 0) + (Number(u?.cache_read_input_tokens) || 0)
    })
    c.plan = planOf(text, c.plan ?? null)
    // Its own title, wherever in its transcript it names or renames itself (the app's notes may keep an older one).
    const titles = customTitlesOf(text)
    if (titles.length) {
      c.title = titles.at(-1)!
      c.named = true
      c.titles ??= new Set()
      for (const t of titles) c.titles.add(t)
      if (!c.local) bindNotes()
    }
    if (c.offset >= size) c.caughtUp = true
    const { calls, ends } = childLines(text, c.pending)
    const from = { id: c.id, title: c.title }
    for (const k of calls) await noteCreative($, k.tool, k.input, k.result, from, c.tasks).catch(() => {})
    await endTasks($, ends, from)
  }
}

// ---------- children found from their own transcripts

// A session this one starts writes its transcript at once, a first line naming this one as the session that launched
// it; the app's note comes only when its turn ends, and newer notes do not name the transcript. So transcripts are
// looked at: this project's folder every 15 s, the others (a child in a worktree works in another) every 60 s; each
// folder's first look takes every file changed since this session started (the children started before a reload),
// later ones only files changed in the last 15 minutes; each file read once, its first lines only.
const LAUNCH_NEAR_MS = 15_000
const LAUNCH_FAR_MS = 60_000
const LAUNCH_FRESH_MS = 15 * 60_000
let nearAt = 0
let farAt = 0
const lookedAt = new Set<string>()
const dirsLooked = new Set<string>()
// When this session started: its transcript's first timestamp (0 until read, null when it has none).
let parentStart: number | null = 0
async function startOf($: any, parent: string): Promise<number | null> {
  if (parentStart !== 0) return parentStart
  const head = await readText($, parent, 0, 64 * 1024).catch(() => null)
  // A read that failed is tried again next time; a transcript with no timestamp has none.
  if (head == null) return null
  const m = /"timestamp":"([^"]+)"/.exec(head)
  const t = m ? Date.parse(m[1]!) : NaN
  return (parentStart = Number.isFinite(t) ? t : null)
}
async function findLaunched($: any, parent: string, projDir: string) {
  const now = Date.now()
  const since = await startOf($, parent)
  const parentId = parent.replace(/^.*[\\/]/, '').replace(/\.jsonl$/, '')
  const dirs: string[] = []
  if (now - nearAt >= LAUNCH_NEAR_MS) {
    nearAt = now
    dirs.push(projDir)
  }
  if (now - farAt >= LAUNCH_FAR_MS) {
    farAt = now
    const root = projDir.replace(/[\\/][^\\/]+$/, '')
    for (const d of await $.fs.list(root).catch(() => [])) if (d?.kind === 'dir' && `${root}/${d.name}` !== projDir) dirs.push(`${root}/${d.name}`)
  }
  for (const dir of dirs) {
    const first = !dirsLooked.has(dir)
    const from = first && since ? Math.min(since, now - LAUNCH_FRESH_MS) : now - LAUNCH_FRESH_MS
    const list = await $.fs.list(dir).catch(() => null)
    // A folder that could not be listed gets its first look again next time.
    if (!list) continue
    if (parentStart !== 0) dirsLooked.add(dir)
    for (const f of list) {
      if (f?.kind !== 'file' || !/\.jsonl$/.test(f.name) || (f.mtimeMs ?? 0) < from) continue
      const path = `${dir}/${f.name}`
      if (lookedAt.has(path) || path === parent) continue
      lookedAt.add(path)
      const head = await readText($, path, 0, 4096).catch(() => '')
      const id = launchedBy(head, parentId)
      if (!id || children.has(id)) continue
      // Its titles, if it named itself early; one it writes later is taken as its transcript is read.
      const titles = customTitlesOf(await readText($, path, 0, 256 * 1024).catch(() => ''))
      const title = titles.at(-1) || 'session'
      traceLine(`child found from its transcript: ${title} (${id})`)
      // One that changed lately is new (its work shows from its first line); an older one is caught up with.
      const fresh = now - (f.mtimeMs ?? 0) <= LAUNCH_FRESH_MS
      children.set(id, { id, title, ...(titles.length ? { named: true, titles: new Set(titles) } : {}), path, looked: true, ...(fresh ? { foundAt: now } : {}), offset: 0, pending: new Map(), seq: ++noteSeq })
    }
  }
  bindNotes()
}

// ---------- polling (from the tick)

export async function pollJobs($: any, given?: any) {
  const info = given !== undefined ? given : await $.session.info().catch(() => null)
  await replayStart($, info).catch(() => {})
  await scanChildren($, info).catch(() => {})
  const k = kidsNow()
  if (JSON.stringify(k) !== kidsShown) {
    kidsShown = JSON.stringify(k)
    await update($, kids, () => k)
  }
  // A child starting or stopping work redraws the pane (Hexa's sisters show while one works).
  if (childrenBusy() !== busyShown) {
    busyShown = !busyShown
    await updateLive($, l => ({ ...l, busyKids: busyShown }))
  }
  const self = { ...trimBuckets(selfTokens), ...(selfRead < 1 ? { reading: Math.round(selfRead * 100) / 100 } : {}) }
  if (JSON.stringify(self) !== tokensShown) {
    tokensShown = JSON.stringify(self)
    await update($, tokens, () => self)
  }
  await scanSubagents($, info).catch(() => {})
  await pollRenders($, info)
}
let tokensShown = ''

