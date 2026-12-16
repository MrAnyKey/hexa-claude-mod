import type { SpLink } from '../../types'
import { clip } from '../ui/draw'
import type { Cx } from './context'
import type { CalDoc } from '../ext/core/meet/calendar'
import type { Meeting } from '../ext/core/meet/meetings'
import { dayOf, docKey, hhmm, hidesTitles, isNotes, meetingsOf, meetsHere, titleOf } from '../ext/core/meet/meetings'

// The meetings of the day, of the session's documents on other days, and of its Meet links: one line each (the time or
// the date, the title, Join or ended), an upcoming or live one's documents under it (two, then +N docs), an ended
// one's notes alone with Notes → tasks. Titles read "Meeting" while one runs. Only in a session that has to do with
// meetings (used the calendar, holds a meeting's document or Meet link): elsewhere the Now card's line is enough.

export const notesPrompt = (m: Meeting, d: CalDoc) =>
  `Read the notes of the meeting "${m.title}" (${d.url}) and list its action items: who does what, by when, and anything left open.`

export function meetingsCard(cx: Cx) {
  const { Button, Box, Text, Link, lnk, fit, Mark, Col, Cell, T, Row, Folded, Card, Header, blocks, act, world } = cx
  const cal = world.calendar
  const now = Date.now()
  const ms = meetingsOf(lnk, cal, now)
  const read = cal.found && cal.at > 0
  if (!meetsHere(ms, !!world.used?.calendar)) return
  const hide = hidesTitles(ms, world.settings.hideMeetingTitles)
  const held = new Map(lnk.map(l => [docKey(l.url), l] as [string, SpLink]))
  const right = (key: string, width: number, node: any) => (
    <Box key={key} width={width} flexShrink={0} flexDirection="row" justifyContent="flex-end">{node}</Box>
  )
  // A meeting as a tree's head, like a folder in Docs: its glyph and title on the cards' common line, the time (or the
  // date) and Join, ended or all day on the right.
  const when = (m: Meeting) => (m.state === 'allday' || m.start === undefined ? '' : m.other ? dayOf(m.start) : hhmm(m.start))
  const mRow = (m: Meeting, i: number) =>
    Row(`m-${i}`, [
      Col(`m-${i}-mk`, 2, Mark(`m-${i}-g`, 'Google Meet')),
      Cell(`m-${i}-lb`, m.link ? <Link key={`m-${i}-l`} href={m.link} label={clip(titleOf(m, hide), fit(17, 4))} /> : T(`m-${i}-lt`, clip(titleOf(m, hide), fit(17, 4)))),
      right(`m-${i}-t`, 7, T(`m-${i}-tt`, when(m), { size: 'footnote', tabular: true, color: m.state === 'ended' || m.state === 'allday' ? 'subtle' : 'text' })),
      // A cell's gap before it, and the same right edge for Join, ended and all day.
      right(
        `m-${i}-r`,
        8,
        (m.state === 'upcoming' || m.state === 'live' || m.state === 'touched') && m.join ? (
          cx.term ? <Link key={`m-${i}-j`} href={m.join} label="Join" /> : <Link key={`m-${i}-j`} href={m.join} label="Join"><Text size="footnote">Join</Text></Link>
        ) : (
          <Text key={`m-${i}-s`} size="footnote" color="subtle">{m.state === 'ended' ? 'ended' : m.state === 'allday' ? 'all day' : ''}</Text>
        ),
      ),
    ])
  // A document under its meeting: its title as the session knows it, else as the event names it.
  const dRow = (m: Meeting, d: CalDoc, i: number, j: number, press: boolean, more = 0) => {
    const l = held.get(docKey(d.url))
    const label = l?.label ?? (d.title || 'Document')
    const k = `md-${i}-${j}`
    return Row(k, [
      // One step in, as a document under its folder in Docs.
      Col(`${k}-in`, 2, T(`${k}-in-x`, '')),
      Col(`${k}-mk`, 2, Mark(`${k}-g`, l?.kind ?? d.kind ?? 'Google Doc')),
      Cell(`${k}-lb`, <Link key={`${k}-l`} href={l?.url ?? d.url} label={clip(label, fit(17, 5))} />),
      more ? right(`${k}-n`, 12, T(`${k}-nt`, `+${more} docs`, { size: 'footnote', color: 'subtle' })) : press ? (
        <Box key={`${k}-p`} flexShrink={0} flexDirection="row" justifyContent="flex-end">
          <Button key={`${k}-pb`} plain dimColor={!cx.term} hover={{ dimColor: false }} onPress={(p: any) => act.ask(`notes:${d.url}`, 'Notes → tasks', notesPrompt(m, d))(p)}>
            {cx.Press('Notes → tasks')}
          </Button>
        </Box>
      ) : null,
    ])
  }
  // The session's own documents first: one it edited is never the one behind "+N docs".
  const docsOf = (m: Meeting) => [...m.docs].sort((a, b) => Number(held.has(docKey(b.url))) - Number(held.has(docKey(a.url))))
  const blockOf = (m0: Meeting, i: number) => {
    const m = { ...m0, docs: docsOf(m0) }
    const out = [mRow(m, i)]
    if (m.state === 'upcoming' || m.state === 'live') {
      // Two, the last saying how many more on its right.
      const shown = m.docs.slice(0, 2)
      out.push(...shown.map((d, j) => dRow(m, d, i, j, false, j === shown.length - 1 ? m.docs.length - shown.length : 0)))
    } else if (m.state === 'ended') out.push(...m.docs.filter(isNotes).slice(0, 1).map((d, j) => dRow(m, d, i, j, true)))
    return out
  }
  const rows: any[] = ms.length ? ms.slice(0, 5).flatMap(blockOf) : [Row('m-none', [Col('m-none-i', 2, null), Cell('m-none-t', T('m-none-tt', 'No meetings today', { size: 'footnote', color: 'subtle' }))])]
  if (ms.length > 5) rows.push(...Folded('m-more', `${ms.length - 5} more`, 'meetings-more', () => ms.slice(5, 15).flatMap((m, i) => blockOf(m, i + 5))))
  const today = ms.filter(m => m.state !== 'touched' && !m.other).length
  blocks.push([Card('c-meetings', rows, Header('h-meetings', Mark('h-meetings-m', 'Google Meet'), 'Meetings', [T('h-meetings-c', read ? `${today} today` : String(ms.length), { size: 'footnote', color: 'subtle' })]))])
}
