import type { Cx } from './context'
import { notesUrl, reportUrl } from '../shared/report'

// The Hexa card: What's new in the running version (its release notes), then feedback: a bug report or a feature
// request, on Hexa's site, its form opened with what Hexa knows filled in (its
// version and channel, the OS, Claude Code's version, where the pane is drawn); the person changes anything before
// sending. Links, so a press opens the person's browser on every surface.
const BUBBLE = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16"><path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" fill="none" stroke="#a0a0a0" stroke-width="1.4" stroke-linejoin="round"/></svg>'

export function feedbackFacts(cx: Pick<Cx, 'live' | 'innerCols' | 'surface'> & { bodyCols?: number }) {
  // The pane's own width in columns where the engine gives it (bodyColumns: the card's inner width is clamped at 20,
  // and a narrow pane is just what a layout bug comes from); else an estimate, the card's inner width and its frame
  // and padding (6), which reads 26 for any pane narrower than that.
  const cols = cx.bodyCols || cx.innerCols + 6
  return {
    hexa: [cx.live.version, cx.live.channel].filter(Boolean).join(' '),
    os: cx.live.system?.os ?? '',
    cc: cx.live.system?.cc ?? '',
    surface: [cx.surface ?? '', `pane ${cols} cells`].filter(Boolean).join(', '),
  }
}

export function feedbackCard(cx: Cx) {
  const { Link, Box, S, Col, Flex, T, Row, Card, Header, blocks } = cx
  if (!Link) return
  const facts = feedbackFacts(cx)
  const head = Header('h-fb', Col('h-fb-m', 2, S('h-fb-g', BUBBLE, 14, 14, 'feedback')), 'Hexa', [])
  // What's new in the running version: its release notes (shared/report.ts `notesUrl`).
  const ver = cx.live.version
  const rows = [
    Row('fb-links', [
      Col('fb-links-i', 2, null),
      <Box key="fb-links-l" flexShrink={1} minWidth={0} flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={1}>
        {ver ? [<Link key="fb-new" href={notesUrl(ver)} label="What's new" />, T('fb-dot0', '·', { color: 'inactive' })] : null}
        <Link key="fb-bug" href={reportUrl('bug', facts)} label="Report a bug" />
        {T('fb-dot', '·', { color: 'inactive' })}
        <Link key="fb-feat" href={reportUrl('feature', facts)} label="Request a feature" />
      </Box>,
    ], { hover: false }),
    Row('fb-note', [
      Col('fb-note-i', 2, null),
      Flex('fb-note-f', T('fb-note-t', 'A bug report or a feature request opens Hexa’s form with your versions filled in; change anything.', { size: 'footnote', color: 'subtle', wrap: 'wrap' })),
    ], { hover: false }),
  ]
  blocks.push([Card('c-fb', rows, head)])
}
