import { atom, read, update } from 'claude-code'
import { readerOf } from '../../../engine/exec'
import { serverWith } from '../../../shared/text'
import { GET_EVENT, docIdOf } from '../docs/google'
import { cacheGet, cachePut } from '../../../account/cache'
import type { SpLink } from '../../../../types'

// Today's meetings from the person's Google Calendar connector, read by Hexa itself (read-only) while the layout holds
// the Meetings card. An event keeps only what the pane shows: never its people, their answers or its description.

// `kind`: the glyph for a document that is not Google's own: Claude's meeting notes reuse the grey Drive file's.
export type CalDoc = { id: string; title: string; url: string; kind?: string }
export type CalEvent = { id: string; title: string; start: number; end: number; allDay: boolean; meet?: string; join?: string; link?: string; docs: CalDoc[] }
// `found`: a Calendar connector is there; `at`: the last good read; `error` and `failedAt`: the last read failed.
// `byDoc`: the meeting each of the session's documents belongs to on another day (none: looked, found none).
export type DocMeet = { at: number; ev?: CalEvent; failed?: boolean }
// `held`: the events the session opened itself (heldEvents), joined in when the pane reads its world.
export type Calendar = { found: boolean; events: CalEvent[]; at: number; error?: string; failedAt?: number; byDoc?: Record<string, DocMeet>; held?: CalEvent[] }
export const calendar = atom({ plugin: 'hexa', key: 'calendar' } as const, { found: false, events: [], at: 0 } as Calendar, { shape: 'calendar-1' })
// The events the session itself opened (a calendar's get_event), by id: its own meetings, on whatever day they are.
// Apart from `calendar`, which the poll rebuilds from the account's shared read.
export const heldEvents = atom({ plugin: 'hexa', key: 'heldEvents' } as const, {} as Record<string, CalEvent>, { shape: 'heldEvents-1' })
export function readHeldEvents($: any): Promise<Record<string, CalEvent>> {
  return read($, heldEvents)
}
export function readCalendar($: any): Promise<Calendar> {
  return read($, calendar)
}

export const CALENDAR_TOOLS = ['list_events', 'list_calendars']
// The calendar connector's tools, for the session's own use of it (the Meetings card shows where it was used).
export const CALENDAR_USE = /^mcp__(?!ccd_)[^_].*__(list_events|get_event|search_events|create_event|update_event|delete_event|respond_to_event|suggest_time|list_calendars)$/
// Read this often; older than STALE_MS the pane shows no next meeting.
export const CAL_EVERY_MS = 3 * 60_000
export const STALE_MS = 10 * 60_000

// A Meet link's meeting code (`abc-defg-hij`), lower case; '' for any other link.
export function meetCode(url: string): string {
  try {
    const u = new URL(url)
    if (u.hostname !== 'meet.google.com') return ''
    const code = (u.pathname.split('/').filter(Boolean)[0] ?? '').toLowerCase()
    return /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code) ? code : ''
  } catch {
    return ''
  }
}

const DOC_URL = /https:\/\/(?:docs|drive)\.google\.com\/[^\s"'<>)]+/g
// Claude's meeting notes, as an event's description links them.
const CLAUDE_NOTES = /https:\/\/claude\.ai\/meetings\/([A-Za-z0-9_-]{6,64})/g
// One event as kept, or null for one the pane does not show: not a meeting (focus time, out of office, a working
// location), cancelled, or declined.
export function eventOf(e: any): CalEvent | null {
  if (!e || typeof e !== 'object') return null
  const type = String(e.eventType ?? 'DEFAULT')
  if (type !== 'DEFAULT' && type !== 'FROM_GMAIL') return null
  if (e.status === 'cancelled') return null
  const me = Array.isArray(e.attendees) ? e.attendees.find((a: any) => a?.self) : undefined
  if (me?.responseStatus === 'declined') return null
  const allDay = !e.start?.dateTime
  const start = Date.parse(e.start?.dateTime ?? `${e.start?.date}T00:00:00`)
  const end = Date.parse(e.end?.dateTime ?? `${e.end?.date}T00:00:00`)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  const join = String(e.conferenceUrl ?? e.conferenceData?.videoEntryPoint?.uri ?? e.hangoutLink ?? '')
  const docs: CalDoc[] = []
  const add = (url: string, title: string) => {
    const id = docIdOf(url)
    if (id && !docs.some(d => d.id === id)) docs.push({ id, title: title.slice(0, 120), url: url.replace(/[?#].*$/, '') })
  }
  for (const a of Array.isArray(e.attachments) ? e.attachments : []) if (typeof a?.fileUrl === 'string') add(a.fileUrl, String(a.title ?? ''))
  for (const m of String(e.description ?? '').match(DOC_URL) ?? []) add(m.replace(/&amp;/g, '&'), '')
  for (const [, id] of String(e.description ?? '').matchAll(CLAUDE_NOTES))
    if (!docs.some(d => d.id === `claude:${id}`)) docs.push({ id: `claude:${id}`, title: "Claude's meeting notes", url: `https://claude.ai/meetings/${id}`, kind: 'Google Drive' })
  const code = meetCode(join)
  return {
    id: String(e.id ?? '').slice(0, 120),
    title: String(e.summary ?? '').slice(0, 120) || 'Meeting',
    start,
    end,
    allDay,
    ...(code ? { meet: code, join: `https://meet.google.com/${code}` } : join.startsWith('https://') ? { join } : {}),
    ...(typeof e.htmlLink === 'string' && e.htmlLink.startsWith('https://') ? { link: e.htmlLink } : {}),
    docs: docs.slice(0, 6),
  }
}

// The answer's events (JSON text, as content blocks or structured), as kept.
export function eventsOf(res: any): CalEvent[] {
  let j: any = res?.structuredContent
  if (!j || typeof j !== 'object') {
    try {
      j = JSON.parse(((res?.content ?? []) as any[]).map(c => c?.text ?? '').join(''))
    } catch {
      j = null
    }
  }
  const list = Array.isArray(j?.events) ? j.events : Array.isArray(j) ? j : []
  return list.map(eventOf).filter((x: CalEvent | null): x is CalEvent => !!x).sort((a: CalEvent, b: CalEvent) => a.start - b.start).slice(0, 40)
}

// One event's answer (get_event): the object itself, as structured content or as JSON text.
export function eventOfAnswer(res: any): CalEvent | null {
  let j: any = res?.structuredContent
  if (!j || typeof j !== 'object') {
    const text = typeof res === 'string' ? res : Array.isArray(res) ? res.map((c: any) => c?.text ?? '').join('') : ((res?.content ?? []) as any[]).map(c => c?.text ?? '').join('')
    try {
      j = JSON.parse(text)
    } catch {
      return null
    }
  }
  if (j?.event && typeof j.event === 'object') j = j.event
  return j && typeof j === 'object' && !Array.isArray(j) && !Array.isArray(j.events) ? eventOf(j) : null
}

// The events kept, with one more opened: one opened again goes to the end, so the cap drops the oldest opened.
export function keepOpened(v: Record<string, CalEvent>, ev: CalEvent, cap = 20): Record<string, CalEvent> {
  const { [ev.id]: _, ...rest } = v
  const out = { ...rest, [ev.id]: ev }
  for (const k of Object.keys(out).slice(0, Math.max(0, Object.keys(out).length - cap))) delete out[k]
  return out
}

// The session opened an event (live, or read back from its transcript): it is the session's meeting from now on.
export async function noteEvent($: any, c: { tool: string; result: any; error?: boolean }) {
  if (c.error || !GET_EVENT.test(c.tool)) return
  const ev = eventOfAnswer(c.result)
  if (!ev?.id) return
  await update($, heldEvents, v => keepOpened(v, ev))
}

// Local midnight as the connector wants it: no offset, no Z.
const localIso = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 19)

const DAY_MS = 24 * 3600_000
// A document's meeting is looked up once, again after LOOK_AGAIN_MS (a failed look after FAILED_AGAIN_MS); two a tick.
const LOOK_AGAIN_MS = 6 * 3600_000
const FAILED_AGAIN_MS = 15 * 60_000
const LOOKS_A_TICK = 2

// The session's documents whose meeting is not known: none of today's events holds them, and none was looked up lately.
export function docsToFind(cal: Calendar, links: SpLink[], now: number): { id: string; title: string }[] {
  const today = new Set(cal.events.flatMap(e => e.docs.map(d => d.id)))
  const out: { id: string; title: string }[] = []
  for (const l of links) {
    const id = docIdOf(l.url)
    // A folder is no meeting's document.
    if (!id || /\/folders\//.test(l.url) || today.has(id) || out.some(o => o.id === id)) continue
    const r = cal.byDoc?.[id]
    if (r && now - r.at < (r.failed ? FAILED_AGAIN_MS : LOOK_AGAIN_MS)) continue
    out.push({ id, title: l.label ?? '' })
  }
  return out
}

function answered(res: any) {
  if (res?.isError) throw new Error(((res.content ?? []) as any[]).map(c => c?.text ?? '').join('').slice(0, 160) || 'the connector said no')
  return res
}

// The meeting that holds a document, two weeks either side: by its id in an event's description, else by its title
// (an attachment), and only an event that really holds it. The next to come, else the last.
async function meetingOfDoc($: any, server: string, tools: string[], d: { id: string; title: string }, now: number): Promise<CalEvent | undefined> {
  const r = readerOf($, { mcp: ['list_events', 'search_events'] })
  const holds = (res: any) => eventsOf(answered(res)).filter(e => e.docs.some(x => x.id === d.id))
  let hits = holds(await r.mcp(server, 'list_events', { startTime: localIso(new Date(now - 14 * DAY_MS)), endTime: localIso(new Date(now + 14 * DAY_MS)), fullText: d.id, orderBy: 'startTime', pageSize: 10 }))
  if (!hits.length && d.title && tools.includes(`${server}__search_events`)) hits = holds(await r.mcp(server, 'search_events', { query: d.title.slice(0, 200), pageSize: 10 }))
  return hits.filter(e => e.end > now).sort((a, b) => a.start - b.start)[0] ?? hits.sort((a, b) => b.start - a.start)[0]
}

// From the tick, while the layout holds Meetings: today's events, every CAL_EVERY_MS (a failure waits the same); and
// the meeting of each of the session's documents no event of today holds. Both go through the account's cache, so
// every session of the account reads the calendar as one.
export async function pollCalendar($: any, wanted: boolean, force = false, links: SpLink[] = []) {
  const kept = await readCalendar($)
  // Without the card nothing of the calendar is kept (the state outlives the session's layout).
  if (!wanted) {
    if (kept.found || kept.events.length || kept.at) await update($, calendar, () => ({ found: false, events: [], at: 0 }))
    return
  }
  const now = Date.now()
  const last = Math.max(kept.at, kept.failedAt ?? 0)
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  // A new day reads at once.
  const due = force || now - last >= CAL_EVERY_MS || last < day.getTime()
  const find = kept.found && kept.at ? docsToFind(kept, links, now).slice(0, LOOKS_A_TICK) : []
  if (!due && !find.length) return
  const tools = await $.tool.list().catch(() => null)
  // The tool list could not be read: what was read stays.
  if (!tools) return
  const server = serverWith(tools, CALENDAR_TOOLS)
  // Looked, and no calendar connector: looked again in a few minutes (one may be added).
  if (!server) {
    await update($, calendar, () => ({ found: false, events: [], at: now }))
    return
  }
  const names = (tools as any[]).map(t => String(t?.name ?? t))
  for (const d of find) {
    // Another session of this account looked it up lately: its answer, no read of our own.
    const shared = await cacheGet($, 'calendar', `doc:${d.id}`)
    const rec: DocMeet =
      shared && now - shared.at < LOOK_AGAIN_MS
        ? { at: shared.at, ...(shared.v?.ev ? { ev: shared.v.ev } : {}) }
        : await meetingOfDoc($, server, names, d, now).then(
            async ev => (await cachePut($, 'calendar', `doc:${d.id}`, { ev }), ev ? { at: now, ev } : { at: now }),
            () => ({ at: now, failed: true }),
          )
    await update($, calendar, v => {
      const byDoc = { ...(v.byDoc ?? {}), [d.id]: rec }
      const keys = Object.keys(byDoc)
      for (const k of keys.slice(0, Math.max(0, keys.length - 100))) delete byDoc[k]
      return { ...v, byDoc }
    })
  }
  if (!due) return
  const next = new Date(day.getTime() + 36 * 3600_000)
  next.setHours(0, 0, 0, 0)
  // One read of the day for the account: another session's, while fresh enough, is this one's too.
  const dayId = `day:${day.getTime()}`
  const shared = force ? undefined : await cacheGet($, 'calendar', dayId)
  if (shared && now - shared.at < CAL_EVERY_MS && Array.isArray(shared.v?.events)) {
    const events = shared.v.events as CalEvent[]
    await update($, calendar, v => ({ found: true, events, at: shared.at, ...(v.byDoc ? { byDoc: v.byDoc } : {}) }))
    return
  }
  try {
    const res = await readerOf($, { mcp: ['list_events'] }).mcp(server, 'list_events', { startTime: localIso(day), endTime: localIso(next), orderBy: 'startTime', pageSize: 50 })
    if (res?.isError) throw new Error(((res.content ?? []) as any[]).map(c => c?.text ?? '').join('').slice(0, 160) || 'the connector said no')
    const events = eventsOf(res)
    await cachePut($, 'calendar', dayId, { events })
    await update($, calendar, v => ({ found: true, events, at: Date.now(), ...(v.byDoc ? { byDoc: v.byDoc } : {}) }))
  } catch (err: any) {
    await update($, calendar, v => ({ ...v, found: true, error: String(err?.message ?? err).slice(0, 160), failedAt: Date.now() }))
  }
}
