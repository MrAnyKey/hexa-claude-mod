import type { Cx } from './context'
import { reportUrl } from '../shared/report'
import { LOOK } from './ui'

// The Hexa card: the tour and What's new, then feedback: a bug report or a feature request, on Hexa's site, its form opened with what Hexa knows filled in (its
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
  const { Link, Button, Box, S, Col, Flex, T, Row, Card, Header, blocks } = cx
  if (!Link) return
  const facts = feedbackFacts(cx)
  const head = Header('h-fb', Col('h-fb-m', 2, S('h-fb-g', BUBBLE, 14, 14, 'feedback')), 'Hexa', [])
  // The tour and What's new: a prompt copied for a new session, where Claude walks the person through the pane
  // (world/tour/tour.ts); the version is the running one.
  const ver = cx.live.version
  // On the desktop two secondary buttons: a plate reads as a press, and its edge (not its label, which a Button insets)
  // starts on the text column, as the Settings card's On | Off end on its right one. On the terminal, which draws a
  // Button as its text, two presses in the link colour, as the links under them.
  const tourPresses: [string, string, 'tour' | 'changes'][] = [['fb-tour-b', 'Take the tour', 'tour'], ...(ver ? [['fb-new-b', "What's new", 'changes'] as [string, string, 'changes']] : [])]
  const tourRows = [
    Row('fb-tour', [
      Col('fb-tour-i', 2, null),
      cx.term ? (
        tourPresses.flatMap(([k, label, what], i) => [
          i ? T(`${k}-dot`, '·', { color: 'inactive' }) : null,
          <Button key={k} plain hover={LOOK.noChip} onPress={cx.act.tour(what)}>{cx.Press(label)}</Button>,
        ])
      ) : (
        <Box key="fb-tour-bs" flexShrink={1} minWidth={0} flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={1} rowGap={LOOK.air}>
          {tourPresses.map(([k, label, what]) => <Button key={k} variant="secondary" onPress={cx.act.tour(what)}>{label}</Button>)}
        </Box>
      ),
    ], { hover: false }),
    Row('fb-tour-n', [
      Col('fb-tour-ni', 2, null),
      Flex('fb-tour-nf', T('fb-tour-nt', cx.surface === 'desktop' ? 'Claude shows you around in a new session.' : 'Copies a prompt for a new session: paste it there.', { size: 'footnote', color: 'subtle', wrap: 'wrap' })),
    ], { hover: false }),
  ]
  const rows = [
    ...tourRows,
    Row('fb-links', [
      Col('fb-links-i', 2, null),
      <Box key="fb-links-l" flexShrink={1} minWidth={0} flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={1}>
        <Link key="fb-bug" href={reportUrl('bug', facts)} label="Report a bug" />
        {T('fb-dot', '·', { color: 'inactive' })}
        <Link key="fb-feat" href={reportUrl('feature', facts)} label="Request a feature" />
      </Box>,
    ], { hover: false }),
    Row('fb-note', [
      Col('fb-note-i', 2, null),
      Flex('fb-note-f', T('fb-note-t', 'Opens Hexa’s form with your versions filled in; change anything.', { size: 'footnote', color: 'subtle', wrap: 'wrap' })),
    ], { hover: false }),
  ]
  blocks.push([Card('c-fb', rows, head)])
}
