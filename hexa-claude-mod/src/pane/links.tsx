import type { SpLink } from '../../types'
import { ago, clip } from '../ui/draw'
import type { Cx } from './context'
import { FORGES } from '../ext/core/git/forges'
import { isDocKind } from '../ext/core/docs/google'

export function linksCard(cx: Cx) {
  const { Link, lnk, fit, S, Mark, Col, Cell, T, Age, Row, Folded, Card, Header, blocks } = cx
  const seen = new Set<string>()
  // Slack threads and documents have cards of their own.
  // A meeting is the Meetings card's when the layout holds that card.
  const meetings = cx.layout.tabs.some(t => t.cards.includes('meetings'))
  const others = lnk.filter(l => l.kind !== 'Slack' && !isDocKind(l.kind) && !(meetings && l.kind === 'Google Meet') && !seen.has(l.url.replace(/[#?].*$/, '').replace(/\/$/, '')) && !!seen.add(l.url.replace(/[#?].*$/, '').replace(/\/$/, '')))
  const LINK_GLYPH = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16"><path d="M6.5 9.5l3-3M7 4.5l1-1a2.8 2.8 0 0 1 4 4l-1 1M9 11.5l-1 1a2.8 2.8 0 0 1-4-4l1-1" fill="none" stroke="#8a8a8a" stroke-width="1.5" stroke-linecap="round"/></svg>'
  const linkLabel = (l: SpLink) => {
    if (['Confluence', 'Datadog', 'AWS', 'ArgoCD'].includes(l.kind)) return `${l.kind} · ${l.label}`
    // A link that cannot be read as a URL keeps its label (or is itself).
    try {
      const u = new URL(l.url)
      const parts = u.pathname.split('/').filter(Boolean)
      // A page on a forge: its mark and its repository, as the forge's definition says.
      const f = FORGES.find(x => x.mark && x.ofHost(u.hostname))
      const repo = f && parts[1] ? (f.repo?.(parts) ?? parts[1]) : ''
      if (f && repo) return `${f.mark} · ${repo}`
      if (l.label && !/^(https?:\/\/|[\w.-]+\.[a-z]{2,}\/)/i.test(l.label) && l.label !== l.url) return l.label
      const host = u.hostname.replace(/^www\./, '')
      const SHORT: Record<string, string> = { 'raw.githubusercontent.com': 'GitHub raw', 'code.claude.com': 'Claude docs', 'docs.claude.com': 'Claude docs', 'claude.com': 'Claude', 'claude.dev': 'Claude blog', 'gist.github.com': 'Gist' }
      const site = SHORT[host] ?? host
      const last = parts.length > (site === host || SHORT[host] ? 0 : 2) ? decodeURIComponent(parts[parts.length - 1]!) : ''
      return last && last !== site ? `${site} · ${last}` : site
    } catch {
      return l.label || l.url
    }
  }
  if (!others.length) return
  const lRow = (l: SpLink, i: number) =>
    Row(`l-${i}`, [
      Col(`l-${i}-m`, 2, Mark(`l-${i}-mk`, l.kind) ?? S(`l-${i}-g`, LINK_GLYPH, 14, 14, 'link')),
      Cell(`l-${i}-lb`, <Link key={`l-${i}-l`} href={l.url} label={clip(linkLabel(l), fit(6, 3))} />),
      Age(`l-${i}-a`, ago(l.at)),
    ])
  const rows: any[] = others.slice(0, 3).map(lRow)
  if (others.length > 3) rows.push(...Folded('l-more', `${others.length - 3} more`, 'links-more', () => others.slice(3).map((l, i) => lRow(l, i + 3))))
  blocks.push([Card('c-links', rows, Header('h-links', S('h-links-m', LINK_GLYPH.replace('#8a8a8a', '#a0a0a0'), 14, 14, 'links'), 'Links', [T('h-links-c', String(others.length), { size: 'footnote', color: 'subtle' })]))])
}
