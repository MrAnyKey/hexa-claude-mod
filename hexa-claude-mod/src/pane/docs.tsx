import type { SpLink } from '../../types'
import { clip } from '../ui/draw'
import type { Cx } from './context'
import { docIdOf, isDocKind } from '../ext/core/docs/google'
import { TRASH } from '../ext/core/docs/folders'
import { docKey, docPlaces, hhmm, inMeeting, meetingsOf, titleOf } from '../ext/core/meet/meetings'

// The documents the session read or changed (Google Docs, Sheets, Slides, Forms, Drive), one line each: its kind's
// glyph, its title, read or edited with the time, and a press that hands it to the chat to summarise; under their
// Drive folder when there are two or more.

const HEAD = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z" fill="none" stroke="#a0a0a0" stroke-width="1.3"/><path d="M5.5 8h5M5.5 10.5h5" stroke="#a0a0a0" stroke-width="1.2" stroke-linecap="round"/></svg>'
const NOUN: Record<string, string> = { 'Google Doc': 'Google Doc', 'Google Sheet': 'Google Sheet', 'Google Slides': 'Google Slides deck', 'Google Form': 'Google Form', 'Google Drive': 'Google Drive file' }

export const docsOf = (lnk: SpLink[]) =>
  lnk.filter(l => isDocKind(l.kind)).sort((a, b) => (b.edited ?? 0) - (a.edited ?? 0) || b.at - a.at)

// `edited 14:02` today, `edited Mon` before.
export function stateOf(l: SpLink, now = Date.now()): string {
  if (!l.edited) return 'read'
  const d = new Date(l.edited)
  const today = new Date(now).toDateString() === d.toDateString()
  return today ? `edited ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : `edited ${d.toLocaleDateString('en-GB', { weekday: 'short' })}`
}
export const summarisePrompt = (l: SpLink) => `Summarise the ${NOUN[l.kind] ?? 'document'} "${l.label}" (${l.url}): what it is for, its main points, and anything left open.`

export function docsCard(cx: Cx) {
  const { Button, Box, Text, Link, lnk, fit, S, Mark, Col, Cell, T, Row, Folded, Card, Header, blocks, act, live } = cx
  // A document of a meeting still to come or running shows under it in Meetings, when the layout holds that card;
  // one of an ended meeting says which.
  const withMeetings = cx.layout.tabs.some(t => t.cards.includes('meetings'))
  const ms = withMeetings ? meetingsOf(lnk, cx.world.calendar, Date.now()) : []
  const places = docPlaces(ms)
  const hide = inMeeting(ms) || cx.world.settings.hideMeetingTitles === 'always'
  const docs = docsOf(lnk).filter(l => !places.under.has(docKey(l.url)))
  if (!docs.length) return
  const handed = (l: SpLink) => live.handed?.key === `docs:${l.url}` && Date.now() - live.handed.at < 4000
  // The press: its glyph alone, as the Usage card's Ask ›, in two cells (in one the desktop drew no button at all).
  const press = (l: SpLink, i: number) =>
    l.kind === 'Google Folder' ? (
      <Box key={`d-${i}-pn`} width={2} flexShrink={0} />
    ) : handed(l) ? (
      <Box key={`d-${i}-p1`} width={2} flexShrink={0} flexDirection="row" justifyContent="flex-end"><Text size="footnote" color="#57ab5a">✓</Text></Box>
    ) : (
      <Box key={`d-${i}-p0`} width={2} flexShrink={0} flexDirection="row" justifyContent="flex-end">
        <Button key={`d-${i}-pb`} plain dimColor={!cx.term} hover={{ dimColor: false }} onPress={(p: any) => act.ask(`docs:${l.url}`, l.label, summarisePrompt(l))(p)}>
          {cx.Press('›')}
        </Button>
      </Box>
    )
  // A tree: a header for each Drive folder the documents lie in (once one is known), those of no known folder under
  // Other, those in the trash under Trash, last; a folder that is itself a row holds its own documents one step further.
  const folders = cx.world.folders ?? {}
  const parents = cx.world.parents ?? {}
  const groupOf = (l: SpLink) => folders[l.url] ?? ''
  const rowIds = new Set(docs.filter(l => l.kind === 'Google Folder').map(l => docIdOf(l.url)))
  const holder = (l: SpLink) => (groupOf(l) !== TRASH && rowIds.has(parents[l.url] ?? '') ? parents[l.url]! : '')
  const top = docs.filter(l => !holder(l))
  const rank = (n: string) => (n === TRASH ? 2 : n === '' ? 1 : 0)
  const names = [...new Set(top.map(groupOf))].sort((x, y) => rank(x) - rank(y))
  const grouped = names.some(n => n !== '')
  // In display order, each with its depth under the headers: a folder row's documents right after it.
  const entries: { l: SpLink; d: number }[] = []
  const add = (l: SpLink, d: number) => {
    entries.push({ l, d })
    if (l.kind === 'Google Folder') for (const c of docs.filter(c => holder(c) === docIdOf(l.url))) entries.push({ l: c, d: d + 1 })
  }
  for (const n of grouped ? names : ['']) for (const l of top.filter(l => !grouped || groupOf(l) === n)) add(l, grouped ? 1 : 0)
  // The state's column as wide as its longest word ("read", "edited 14:02"): one straight line, and the titles get
  // what it does not need.
  const sw = Math.max(4, ...entries.map(e => stateOf(e.l).length))
  const steps = (k: string, d: number) => Array.from({ length: d }, (_, j) => Col(`${k}-in${j}`, 2, T(`${k}-in${j}-x`, '')))
  const dRow = (l: SpLink, i: number, d: number) =>
    Row(`d-${i}`, [
      ...steps(`d-${i}`, d),
      Col(`d-${i}-m`, 2, Mark(`d-${i}-mk`, l.kind)),
      Cell(`d-${i}-lb`, <Link key={`d-${i}-l`} href={l.url} label={clip(l.label, fit(sw + 5 + 2 * d, 4 + d))} />),
      <Box key={`d-${i}-s`} width={sw} flexShrink={0} flexDirection="row" justifyContent="flex-end">
        <Text size="footnote" tabular color={l.edited ? 'text' : 'subtle'}>{stateOf(l)}</Text>
      </Box>,
      press(l, i),
    ])
  const head = (name: string, i: number) =>
    Row(`dh-${i}`, [Col(`dh-${i}-m`, 2, Mark(`dh-${i}-mk`, 'Google Folder')), Cell(`dh-${i}-t`, T(`dh-${i}-tt`, clip(name || 'Other', fit(2, 2)), { size: 'footnote', color: 'subtle' }))])
  // Headers do not count toward the five rows shown before the fold.
  const fromRow = (l: SpLink, i: number, d: number) => {
    const m = places.from.get(docKey(l.url))
    return m ? [Row(`df-${i}`, [...steps(`df-${i}`, d + 1), Cell(`df-${i}-t`, T(`df-${i}-tt`, clip(`◷ from ${titleOf(m, hide)}${m.start !== undefined ? ` · ${hhmm(m.start)}` : ''}`, fit(2 + 2 * d, 2 + d)), { size: 'footnote', color: 'subtle' }))])] : []
  }
  const withHeads = (list: { l: SpLink; d: number }[], from: number, last?: string) =>
    list.flatMap(({ l, d }, j) => {
      const g = d === 1 || !grouped ? groupOf(l) : last
      const out = [...(grouped && d === 1 && g !== last ? [head(g ?? '', from + j)] : []), dRow(l, from + j, d), ...fromRow(l, from + j, d)]
      last = g
      return out
    })
  const rows: any[] = withHeads(entries.slice(0, 5), 0)
  if (entries.length > 5) rows.push(...Folded('d-more', `${entries.length - 5} more`, 'docs-more', () => withHeads(entries.slice(5, 15), 5, groupOf(entries.slice(0, 5).filter(e => e.d <= 1).pop()!.l))))
  blocks.push([Card('c-docs', rows, Header('h-docs', S('h-docs-m', HEAD, 14, 14, 'documents'), 'Docs', [T('h-docs-c', String(docs.length), { size: 'footnote', color: 'subtle' })]))])
}
