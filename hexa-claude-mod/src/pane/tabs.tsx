import { LOOK } from './ui'
import { RED, cardSpec, tabCards } from './cards'
import type { Mark } from './cards'
import type { Cx } from './context'

// The pane's tabs, under the Now card (which every tab keeps on top: the prod pill and the cost never hide). Which tabs
// there are and the cards each holds come from the person's layout (layout.ts); by default Work (what the session works
// on: its agents and sessions, Work in progress, Creative apps, Merge requests, Jira, Slack), Usage (what each of them
// cost) and More (Links, Status, Settings).

// A press holds its tab through the demo's scenario it was made in (8 s); otherwise the scenario picks the tab.
const DEMO_HOLD_MS = 8_000

// A held scenario stands still, so a tab pressed while it shows stays.
export function activeTab(cx: Cx, kept: { id: string; at: number }): string {
  const pressedHere = !!cx.demo?.held && kept.at >= cx.demo.since
  if (cx.demo?.tab && !pressedHere && Date.now() - kept.at > DEMO_HOLD_MS) return cx.demo.tab
  return cx.layout.tabs.some(t => t.id === kept.id) ? kept.id : cx.layout.tabs[0]!.id
}

// What each tab you are not on has for you: a count after its name, and a red dot when one of its cards needs a fix,
// added up from the marks of its cards (cards.tsx). No teal dot for a helper at work: one is nearly always at work, so
// the dot was always on and said nothing; the count and the card show it.
const RANK: Record<string, number> = { [RED]: 2 }
function tabMarks(cx: Cx): Record<string, Mark> {
  const out: Record<string, Mark> = {}
  for (const t of cx.layout.tabs) {
    const marks = tabCards(cx.layout, t.id).map(c => cardSpec(c)?.mark?.(cx) ?? {})
    const n = marks.reduce((a, m) => a + (m.n ?? 0), 0)
    const dot = marks.reduce<string | undefined>((d, m) => (m.dot && (RANK[m.dot] ?? 0) > (d ? RANK[d] ?? 0 : 0) ? m.dot : d), undefined)
    out[t.id] = { ...(n ? { n } : {}), ...(dot ? { dot } : {}) }
  }
  return out
}

// The strip under the Now card, from the left: each tab its label and 8 px either side (as the mock-up), over an
// underline as wide as that, the open one's green. A Button holds text only, so the label carries the air itself.
// Under the pointer only the label lights (dim at rest). Keys stay put (a remount under the pointer leaves its hover
// stuck). Narrow panes drop the counts.
const NBSP = ' '
const OPEN = '#62c073'
// Measured on the desktop: about 6.8 px a character at the button's font. The mock-up's underline sits 7.5 px under
// the text and reaches 9 px past it on either side; the button leaves about 4 px under its text, so the line is
// drawn 4 px down in its own box (an Svg takes whole pixels).
const CH = 6.8
const UNDER_GAP = 4
const UNDER_PAST = 9
export function tabStrip(cx: Cx, active: string) {
  const { Box, Button, Text, Svg, Dot } = cx
  const marks = tabMarks(cx)
  const narrow = cx.innerCols < 50
  const tabs = cx.layout.tabs.map(t => {
    const on = t.id === active
    const m = marks[t.id] ?? {}
    const text = `${t.label}${!narrow && m.n ? ` ${m.n}` : ''}`
    const label = cx.term ? text : `${NBSP.repeat(2)}${text}${NBSP.repeat(2)}`
    const w = Math.round(text.length * CH + 2 * UNDER_PAST)
    const lineH = UNDER_GAP + 2
    return (
      <Box key={`tab-${t.id}`} flexShrink={0} flexDirection="column" alignItems="center">
        {/* The dot laid over the room after the label (absolute), two cells past its end: in the row it widened the tab and
            moved the ones after it, the gaps between tabs no longer even (tests/layout: tabs evenly spaced). Two cells: the
            desktop drops a Button label's trailing spaces, so nearer it sat on the count ("Work 7●"). On the terminal a tab
            that needs a look is its label in red. */}
        <Box key={`tab-${t.id}-r-${active}`} position="relative" flexDirection="row" alignItems="center">
          <Button key={`tab-${t.id}-b`} plain dimColor={!on && !(cx.term && m.dot)} hover={LOOK.noChip} onPress={cx.act.tab(t.id)}>
            {cx.term && on ? <Text key={`tab-${t.id}-t`} color={OPEN} weight="semibold" underline>{label}</Text>
              : cx.term && m.dot ? <Text key={`tab-${t.id}-t`} color={m.dot}>{label}</Text>
              : label}
          </Button>
          {m.dot && !on && !cx.term ? (
            <Box key={`tab-${t.id}-dw`} position="absolute" top={0} bottom={0} right={-2} flexDirection="row" alignItems="center">
              {Dot(`tab-${t.id}-dot`, m.dot)}
            </Box>
          ) : null}
        </Box>
        {Svg ? (
          <Svg
            key={`tab-${t.id}-u`}
            source={`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${lineH}" viewBox="0 0 ${w} ${lineH}"><rect y="${UNDER_GAP}" width="${w}" height="2" rx="1" fill="${on ? OPEN : 'none'}"/></svg>`}
            alt={on ? `${t.label} tab, open` : `${t.label} tab`}
            width={w}
            height={lineH}
          />
        ) : null}
        {on ? <Box key={`tab-${t.id}-open`} width={0} height={0} /> : null}
      </Box>
    )
  })
  return (
    // On the terminal the labels start where the cards' text does: past a card's border and its row's padding.
    <Box key="tabs" flexDirection="row" alignItems="flex-end" columnGap={3} {...(cx.term ? { paddingLeft: 2, paddingRight: 2 } : { paddingX: LOOK.gutter })}>
      {tabs}
      {cx.term && cx.live.version ? [
        <Box key="tabs-sp" flexGrow={1} />,
        <Text key="ver-r" color="inactive">{`Hexa ${cx.live.version}${cx.live.channel === 'dev' ? ' · dev' : ''}`}</Text>,
      ] : null}
    </Box>
  )
}
