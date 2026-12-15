import type { SpLink } from '../../types'
import { ago, clip, shortName } from '../ui/draw'
import type { Cx } from './context'
import { SLACK_KIND, slackKind } from './icons'

// A row's words as they are: `plain` would take a channel's leading `#` for a heading mark.
export const slackLine = (t: string) => t.replace(/[`*]+/g, '').replace(/\s+/g, ' ').trim()

export function slackCard(cx: Cx) {
  const { Link, lnk, fit, S, Mark, Col, Cell, T, Age, Row, Folded, Card, Header, blocks } = cx
  // Every Slack link the session has; one whose thread could not be read shows as a plain thread link.
  // A link to a whole channel shows only when the person gave it (one from a tool is a bot's boilerplate).
  const threads = lnk.filter(l => l.kind === 'Slack' && (l.src === 'person' || /\/p\d{10}|thread_ts=/.test(l.url)))
  if (!threads.length) return
  // Someone else's message shows who wrote it; yours doesn't need it.
  const notMe = (n?: string) => !!n && !(cx.live.me && n.toLowerCase() === cx.live.me.toLowerCase()) && new Set(threads.map(l => l.sub)).size > 1
  const msgAt = (url: string) => {
    try {
      const u = new URL(url)
      const ts = u.searchParams.get('thread_ts') ?? u.pathname.split('/')[3]?.replace(/^p(\d{10})(\d+)$/, '$1.$2') ?? ''
      return ts ? Math.round(Number(ts) * 1000) || 0 : 0
    } catch {
      return 0
    }
  }
  const sRow = (l: SpLink, i: number) =>
    Row(`s-${i}`, [
      Col(`s-${i}-m`, 2, S(`s-${i}-mk`, SLACK_KIND[slackKind(l.url)]!, 14, 14, slackKind(l.url))),
      notMe(l.sub) ? Col(`s-${i}-a`, 9, T(`s-${i}-at`, `${shortName(l.sub ?? '')}:`, { color: 'subtle' })) : null,
      Cell(`s-${i}-lb`, <Link key={`s-${i}-l`} href={l.url} label={clip(/^https?:|slack\.com/.test(l.label) || !l.label ? 'Slack thread' : slackLine(l.label),notMe(l.sub) ? fit(15, 4) : fit(6, 3))} />),
      Age(`s-${i}-g`, ago(msgAt(l.url) || l.at)),
    ])
  const rows: any[] = threads.slice(0, 5).map(sRow)
  if (threads.length > 5) rows.push(...Folded('s-more', `${threads.length - 5} more`, 'slack-more', () => threads.slice(5, 15).map((l, i) => sRow(l, i + 5))))
  blocks.push([Card('c-slack', rows, Header('h-slack', Mark('h-slack-m', 'Slack'), 'Slack', [T('h-slack-c', String(threads.length), { size: 'footnote', color: 'subtle' })]))])
}
