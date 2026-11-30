import { keyOf, refOf } from '../ext/core/git/refs'
import { shortName } from '../ui/draw'
import type { Cx } from './context'
import { JIRA_TYPE, jiraTypeKey, sq } from './icons'

export function jiraCard(cx: Cx) {
  const { Link, list, snaps, tix, order, md, fc, innerCols, S, Pill, Mark, Col, Flex, T, Row, Folded, Card, Header, blocks } = cx
  if (!order.length) return
  const rank = (k: string) => {
    const t = tix[k]
    if (!t) return 3
    if (t.category === 'done') return 5
    if (t.category === 'new') return /backlog/i.test(t.status) ? 4 : 3
    if (/block/i.test(t.status)) return 2
    if (/review|qa|test|accept/i.test(t.status)) return 1
    return 0
  }
  const tone = (r: number) => ['teal', 'amber', 'red', 'grey', 'outline', 'green'][r] ?? 'grey'
  // The session's own ticket: named in its title, or in an MR it opened.
  const ownText = [fc.title, ...md.map(m => `${m.label} ${m.detail}`), ...md.filter(m => m.kind === 'mr').map(m => list.find(t => m.label.endsWith(refOf(t))) ).filter(Boolean).map(t => snaps[keyOf(t!)]?.title ?? '')].join(' ')
  const isOwn = (k: string) => new RegExp(`\\b${k}\\b`).test(ownText)
  const shortStatus = (st: string) => {
    const v = st.toLowerCase().replace(/^waiting for /, '').replace(/^in /, 'in ')
    return v.length > 12 ? `${v.slice(0, 11)}…` : v
  }
  const sorted = [...order].sort((a, b) => Number(isOwn(b)) - Number(isOwn(a)) || rank(a) - rank(b))
  const openT = sorted.filter(k => rank(k) < 5)
  const doneT = sorted.filter(k => rank(k) === 5)
  const row = (k: string) => {
    const t = tix[k]
    return Row(`j-${k}`, [
      Col(`j-${k}-m`, 2, S(`j-${k}-mk`, JIRA_TYPE[jiraTypeKey(t?.type ?? '')] ?? sq('#6b6b6b', '<circle cx="8" cy="8" r="2.5" fill="#fff"/>'), 14, 14, t?.type || 'issue')),
      Col(`j-${k}-r`, 10, t?.url ? <Link key={`j-${k}-l`} href={t.url} label={k} /> : T(`j-${k}-k`, k, { mono: true })),
      Flex(`j-${k}-f`, T(`j-${k}-s`, t?.summary ?? '', isOwn(k) ? { color: 'text', weight: 'semibold' } : rank(k) === 5 ? { color: 'subtle' } : {})),
      t?.assignee && t.assignee !== 'unassigned' && cx.live.me && t.assignee !== cx.live.me && innerCols >= 78 && shortName(t.assignee).length <= 10
        ? T(`j-${k}-as`, shortName(t.assignee), { size: 'footnote', color: 'subtle' })
        : null,
      // A ticket that could not be read again: grey, never its last status as if current.
      t?.error ? T(`j-${k}-un`, 'unavailable', { size: 'footnote', color: 'subtle' }) : Pill(`j-${k}-p`, shortStatus(t?.status ?? 'to do'), tone(rank(k))),
    ])
  }
  const cap = openT.length - 7 >= 3 ? 7 : openT.length
  const rows: any[] = openT.slice(0, cap).map(row)
  if (openT.length > cap) rows.push(...Folded('j-more', `${openT.length - cap} more`, 'jira-more', () => openT.slice(cap).map(row)))
  if (doneT.length) rows.push(...Folded('j-done', `Done · ${doneT.length}`, 'jira-done', () => doneT.slice(0, 10).map(row)))
  blocks.push([Card('c-jira', rows, Header('h-jira', Mark('h-jira-m', 'Jira'), 'Jira', [T('h-jira-c', `${openT.length} open`, { size: 'footnote', color: 'subtle' })]))])
}
