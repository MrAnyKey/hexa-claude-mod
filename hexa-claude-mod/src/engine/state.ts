import { atom, read, update } from 'claude-code'
import type { Atom } from 'claude-code'

// The session's state: the atoms most of Hexa shares, and their accessors. An atom is read and written only in the
// file that declares it, so every other module goes through readX / updateX here (a few modules keep atoms of their
// own: agents, children, risk, layout, usage, subagents, renders).

export const targets = atom({ plugin: 'hexa', key: 'targets' } as const, [], { shape: 'targets-1' })

export const snapshots = atom({ plugin: 'hexa', key: 'snapshots' } as const, {}, { shape: 'snapshots-1' })

export const links = atom({ plugin: 'hexa', key: 'links' } as const, [], { shape: 'links-1' })

export const tickets = atom({ plugin: 'hexa', key: 'tickets' } as const, {}, { shape: 'tickets-1' })

export const ticketOrder = atom({ plugin: 'hexa', key: 'ticketOrder' } as const, [], { shape: 'ticketOrder-1' })

export const access = atom({ plugin: 'hexa', key: 'access' } as const, [], { shape: 'access-1' })

export const awsProfiles = atom({ plugin: 'hexa', key: 'awsProfiles' } as const, [], { shape: 'awsProfiles-2' })

export const used = atom({ plugin: 'hexa', key: 'used' } as const, {}, { shape: 'used-2' })

export const cost = atom({ plugin: 'hexa', key: 'cost' } as const, null, { shape: 'cost-2' })

export const plan = atom({ plugin: 'hexa', key: 'plan' } as const, [], { shape: 'plan-1' })

export const recaps = atom({ plugin: 'hexa', key: 'recaps' } as const, [], { shape: 'recaps-1' })

export const made = atom({ plugin: 'hexa', key: 'made' } as const, [], { shape: 'made-1' })

export const focus = atom({ plugin: 'hexa', key: 'focus' } as const, { title: '', prompt: '', at: 0 }, { shape: 'focus-1' })

export const fold = atom({ plugin: 'hexa', key: 'fold' } as const, {}, { shape: 'fold-1' })

// The pane's tab (Work, Agents, Usage, More) and when the person last pressed one; this session only.
export const tab = atom({ plugin: 'hexa', key: 'tab' } as const, { id: 'work', at: 0 }, { shape: 'tab-1' })

// The avatar's mood, when it was set, and the tool she works with.
export const mood = atom({ plugin: 'hexa', key: 'mood' } as const, { state: 'idle', at: 0 }, { shape: 'mood-2' })

// A line the avatar says for a moment (prod while typing, a prod command, a question): it shows for 15 s.
export const speak = atom({ plugin: 'hexa', key: 'speak' } as const, null, { shape: 'speak-2' })

// What Hexa itself is doing, for the render (SpLive): written by the module that knows, never toggled to force a redraw.
export const live = atom(
  { plugin: 'hexa', key: 'live' } as const,
  { version: '', newer: '', update: '', updating: false, refreshing: false, paneOpen: false, me: '', petAt: 0, asleep: false, bandShown: 0, busyKids: false, opts: {}, demo: '', closeAskAt: 0 },
  { shape: 'live-6' },
)

// Extensions' own data (items.ts): by extension, by key, each read kept as it came (ItemKind in ext/types.ts).
export const items = atom({ plugin: 'hexa', key: 'items' } as const, {}, { shape: 'items-1' })

// The pipeline started by the agent's last commit.
export const commitPipe = atom({ plugin: 'hexa', key: 'commitPipe' } as const, null, { shape: 'commitPipe-1' })

// ---------- state accessors (atoms are read and written only in the file that declares them)
type V<A> = A extends Atom<infer T> ? T : never
// Every updateX below writes nothing when `fn` gives back the very value it got: the engine writes (and redraws every
// reader) on any `update`, an equal value too. `fn` is pure, so calling it once more inside `update` is safe, and a
// write that lands between the read and `update` is not lost, as `update` reads again. (Spelled out per atom: the
// engine's scan takes an atom it can name at each `read` and `update`, never one passed in.)
export function readTargets($: any): Promise<V<typeof targets>> {
  return read($, targets)
}
export async function updateTargets($: any, fn: (v: V<typeof targets>) => V<typeof targets>) {
  const cur = await read($, targets)
  return fn(cur) === cur ? cur : update($, targets, fn)
}
export function readSnapshots($: any): Promise<V<typeof snapshots>> {
  return read($, snapshots)
}
export async function updateSnapshots($: any, fn: (v: V<typeof snapshots>) => V<typeof snapshots>) {
  const cur = await read($, snapshots)
  return fn(cur) === cur ? cur : update($, snapshots, fn)
}
export function readLinks($: any): Promise<V<typeof links>> {
  return read($, links)
}
export async function updateLinks($: any, fn: (v: V<typeof links>) => V<typeof links>) {
  const cur = await read($, links)
  return fn(cur) === cur ? cur : update($, links, fn)
}
export function readTickets($: any): Promise<V<typeof tickets>> {
  return read($, tickets)
}
export async function updateTickets($: any, fn: (v: V<typeof tickets>) => V<typeof tickets>) {
  const cur = await read($, tickets)
  return fn(cur) === cur ? cur : update($, tickets, fn)
}
export function readTicketOrder($: any): Promise<V<typeof ticketOrder>> {
  return read($, ticketOrder)
}
export async function updateTicketOrder($: any, fn: (v: V<typeof ticketOrder>) => V<typeof ticketOrder>) {
  const cur = await read($, ticketOrder)
  return fn(cur) === cur ? cur : update($, ticketOrder, fn)
}
export function readAccess($: any): Promise<V<typeof access>> {
  return read($, access)
}
export async function updateAccess($: any, fn: (v: V<typeof access>) => V<typeof access>) {
  const cur = await read($, access)
  return fn(cur) === cur ? cur : update($, access, fn)
}
export function readAwsProfiles($: any): Promise<V<typeof awsProfiles>> {
  return read($, awsProfiles)
}
export async function updateAwsProfiles($: any, fn: (v: V<typeof awsProfiles>) => V<typeof awsProfiles>) {
  const cur = await read($, awsProfiles)
  return fn(cur) === cur ? cur : update($, awsProfiles, fn)
}
export function readUsed($: any): Promise<V<typeof used>> {
  return read($, used)
}
export async function updateUsed($: any, fn: (v: V<typeof used>) => V<typeof used>) {
  const cur = await read($, used)
  return fn(cur) === cur ? cur : update($, used, fn)
}
export function readCost($: any): Promise<V<typeof cost>> {
  return read($, cost)
}
export async function updateCost($: any, fn: (v: V<typeof cost>) => V<typeof cost>) {
  const cur = await read($, cost)
  return fn(cur) === cur ? cur : update($, cost, fn)
}
export function readPlan($: any): Promise<V<typeof plan>> {
  return read($, plan)
}
export async function updatePlan($: any, fn: (v: V<typeof plan>) => V<typeof plan>) {
  const cur = await read($, plan)
  return fn(cur) === cur ? cur : update($, plan, fn)
}
export function readRecaps($: any): Promise<V<typeof recaps>> {
  return read($, recaps)
}
export async function updateRecaps($: any, fn: (v: V<typeof recaps>) => V<typeof recaps>) {
  const cur = await read($, recaps)
  return fn(cur) === cur ? cur : update($, recaps, fn)
}
export function readMade($: any): Promise<V<typeof made>> {
  return read($, made)
}
export async function updateMade($: any, fn: (v: V<typeof made>) => V<typeof made>) {
  const cur = await read($, made)
  return fn(cur) === cur ? cur : update($, made, fn)
}
export function readFocus($: any): Promise<V<typeof focus>> {
  return read($, focus)
}
export async function updateFocus($: any, fn: (v: V<typeof focus>) => V<typeof focus>) {
  const cur = await read($, focus)
  return fn(cur) === cur ? cur : update($, focus, fn)
}
export function readFold($: any): Promise<V<typeof fold>> {
  return read($, fold)
}
export async function updateFold($: any, fn: (v: V<typeof fold>) => V<typeof fold>) {
  const cur = await read($, fold)
  return fn(cur) === cur ? cur : update($, fold, fn)
}
export function readTab($: any): Promise<V<typeof tab>> {
  return read($, tab)
}
export async function updateTab($: any, fn: (v: V<typeof tab>) => V<typeof tab>) {
  const cur = await read($, tab)
  return fn(cur) === cur ? cur : update($, tab, fn)
}
export function readMood($: any): Promise<V<typeof mood>> {
  return read($, mood)
}
export async function updateMood($: any, fn: (v: V<typeof mood>) => V<typeof mood>) {
  const cur = await read($, mood)
  return fn(cur) === cur ? cur : update($, mood, fn)
}
export function readSpeak($: any): Promise<V<typeof speak>> {
  return read($, speak)
}
export async function updateSpeak($: any, fn: (v: V<typeof speak>) => V<typeof speak>) {
  const cur = await read($, speak)
  return fn(cur) === cur ? cur : update($, speak, fn)
}
export function readCommitPipe($: any): Promise<V<typeof commitPipe>> {
  return read($, commitPipe)
}
export async function updateCommitPipe($: any, fn: (v: V<typeof commitPipe>) => V<typeof commitPipe>) {
  const cur = await read($, commitPipe)
  return fn(cur) === cur ? cur : update($, commitPipe, fn)
}
export function readLive($: any): Promise<V<typeof live>> {
  return read($, live)
}
export async function updateLive($: any, fn: (v: V<typeof live>) => V<typeof live>) {
  const cur = await read($, live)
  return fn(cur) === cur ? cur : update($, live, fn)
}

export function readItems($: any): Promise<V<typeof items>> {
  return read($, items)
}
export async function updateItems($: any, fn: (v: V<typeof items>) => V<typeof items>) {
  const cur = await read($, items)
  return fn(cur) === cur ? cur : update($, items, fn)
}
