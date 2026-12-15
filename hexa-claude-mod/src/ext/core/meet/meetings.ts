import type { SpLink } from '../../../../types'
import type { CalDoc, CalEvent, Calendar } from './calendar'
import { meetCode, STALE_MS } from './calendar'
import { docIdOf } from '../docs/google'

// A document's key: its Google id, else its link without the query (a link Hexa cannot read an id from).
export const docKey = (url: string) => docIdOf(url) || url.replace(/[?#].*$/, '')

// The pane's meetings: today's from the calendar and the ones the session touched (its Meet links), one list, and
// which documents belong to which. Pure: the cards and the band draw from it.

export type MeetState = 'upcoming' | 'live' | 'ended' | 'allday' | 'touched'
// `touched`: the session holds its Meet link; `mine`: that, or the session opened the event or holds one of its
// documents; `other`: on another day (one the session opened, or a meeting of one of the session's documents).
export type Meeting = { key: string; title: string; start?: number; end?: number; state: MeetState; join?: string; link?: string; docs: CalDoc[]; touched: boolean; mine: boolean; other?: boolean }

export const isNotes = (d: { title: string }) => /notes|transcript|протокол|нотатк/i.test(d.title)

function stateOf(e: CalEvent, now: number): MeetState {
  if (e.allDay) return 'allday'
  return now < e.start ? 'upcoming' : now < e.end ? 'live' : 'ended'
}

// Today's events (a stale or failed read still names what it read; only the next meeting waits for a fresh one), then
// the meetings of the session's documents on other days, then the session's Meet links no event holds.
export function meetingsOf(links: SpLink[], cal: Calendar, now: number): Meeting[] {
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  const from = day.getTime()
  const to = from + 24 * 3600_000
  const codes = new Set(links.filter(l => l.kind === 'Google Meet').map(l => meetCode(l.url)).filter(Boolean))
  const held = new Set(links.map(l => docKey(l.url)))
  const opened = new Set((cal.held ?? []).map(e => e.id))
  const of = (e: CalEvent, other = false): Meeting => {
    const touched = !!e.meet && codes.has(e.meet)
    const mine = touched || opened.has(e.id) || e.docs.some(d => held.has(docKey(d.url)))
    return { key: e.id || `${e.start}`, title: e.title, start: e.start, end: e.end, state: stateOf(e, now), join: e.join, link: e.link ?? e.join, docs: e.docs, touched, mine, ...(other ? { other } : {}) }
  }
  const today = cal.events.filter(e => e.start < to && e.end > from)
  // An event the session opened that today's read lacks (another day, or no read yet): with today's, or as another day's.
  for (const e of cal.held ?? []) if (!today.some(t => t.id === e.id) && e.start < to && e.end > from) today.push(e)
  today.sort((a, b) => a.start - b.start)
  const out: Meeting[] = today.map(e => of(e))
  const others: CalEvent[] = (cal.held ?? []).filter(e => !(e.start < to && e.end > from))
  for (const r of Object.values(cal.byDoc ?? {})) {
    const e = r.ev
    if (!e || (e.start < to && e.end > from) || others.some(o => o.id === e.id) || !e.docs.some(d => held.has(docKey(d.url)))) continue
    others.push(e)
  }
  out.push(...others.sort((a, b) => Math.abs(a.start - now) - Math.abs(b.start - now)).map(e => of(e, true)))
  for (const code of codes) {
    if (cal.events.some(e => e.meet === code) || others.some(e => e.meet === code)) continue
    const url = `https://meet.google.com/${code}`
    out.push({ key: code, title: `Meet ${code}`, state: 'touched', join: url, link: url, docs: [], touched: true, mine: true })
  }
  return out
}

// A meeting runs now: its titles hide while it does.
export const inMeeting = (ms: Meeting[]) => ms.some(m => m.state === 'live')
// Whether titles read "Meeting": Settings → Hide meeting titles, In meetings (while one runs, the default), Always or Never.
export const hidesTitles = (ms: Meeting[], setting: string) => (setting === 'never' ? false : setting === 'always' || inMeeting(ms))

// Today's meetings still to come or running, soonest first, from a fresh read (none from a stale or failed one).
function ahead(ms: Meeting[], cal: Calendar, now: number): Meeting[] {
  if (!cal.found || !cal.at || now - cal.at > STALE_MS || (cal.failedAt ?? 0) > cal.at) return []
  return ms.filter(m => !m.other && (m.state === 'live' || m.state === 'upcoming'))
}
// The Now card's meeting: the session's own (one it holds a document or the Meet link of), else the soonest.
export function nextMeeting(ms: Meeting[], cal: Calendar, now: number): Meeting | null {
  const a = ahead(ms, cal, now)
  return a.find(m => m.mine) ?? a[0] ?? null
}
// While the Now card's meeting runs: the soonest one today that starts after it, where to go when it ends.
export function afterMeeting(ms: Meeting[], cal: Calendar, now: number, cur: Meeting | null): Meeting | null {
  if (!cur || cur.state !== 'live' || cur.start === undefined) return null
  return ahead(ms, cal, now).find(m => m.key !== cur.key && m.state === 'upcoming' && m.start! >= cur.start!) ?? null
}
// The band's meeting: the soonest about to start or just started, whichever the session is about.
export function soonMeeting(ms: Meeting[], cal: Calendar, now: number): Meeting | null {
  return ahead(ms, cal, now).find(m => isAmber(m, now)) ?? null
}
// Whether this session has to do with meetings: it used the calendar, or holds a meeting's document or Meet link.
export const meetsHere = (ms: Meeting[], usedCalendar: boolean) => usedCalendar || ms.some(m => m.mine)
// Amber from two minutes before its start to two minutes after.
export const isAmber = (m: Meeting, now: number) => m.start !== undefined && now >= m.start - 2 * 60_000 && now <= m.start + 2 * 60_000

// Each held document's place: under an upcoming or live meeting (and so not in Docs), or from an ended one.
export function docPlaces(ms: Meeting[]): { under: Set<string>; from: Map<string, Meeting> } {
  const under = new Set<string>()
  const from = new Map<string, Meeting>()
  for (const m of ms) {
    for (const d of m.docs) {
      const k = docKey(d.url)
      if (m.state === 'upcoming' || m.state === 'live') under.add(k)
      else if (m.state === 'ended') isNotes(d) ? under.add(k) : from.has(k) || from.set(k, m)
    }
  }
  return { under, from }
}

export const hhmm = (t: number) => {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// Another day's meeting by its date: "Dec 15".
export const dayOf = (t: number) => `${MON[new Date(t).getMonth()]} ${new Date(t).getDate()}`
// A meeting's title as shown: "Meeting" while one runs (or always, when the person set it so).
export const titleOf = (m: Meeting, hide: boolean) => (hide && m.state !== 'touched' ? 'Meeting' : m.title)

// What the band says of a meeting: one about to start or just started, while the layout holds Meetings. A hidden title
// is empty: the band's own word already says "Meeting".
export function meetingNow(links: SpLink[], cal: Calendar, holds: boolean, setting: string, now: number): { title: string; inMin: number } | null {
  if (!holds) return null
  const ms = meetingsOf(links, cal, now)
  const n = soonMeeting(ms, cal, now)
  if (!n) return null
  const hide = hidesTitles(ms, setting)
  return { title: hide && n.state !== 'touched' ? '' : n.title, inMin: Math.max(0, Math.ceil((n.start! - now) / 60_000)) }
}
