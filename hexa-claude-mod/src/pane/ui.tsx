import { LOGOS } from '../ui/draw'
import { dotSrc, iconPillSrc, pillSrc, statusCircleSrc } from './icons'

// The pane's element helpers on its cell grid (20 px rows; a cell is 7.5 px wide on Windows and wider on macOS, so
// nothing is sized in pixels from cells), built from the surface's resolved elements. Pure: what is
// open comes in through `fold` (the folds read, each fold's default, and the press that flips one).
type Folds = { defaults: Record<string, boolean>; isOpen: (id: string, dflt?: boolean) => boolean; flip: (id: string) => () => unknown }

// An MR's threads, pipeline, stages and plan sit one level in, under their MR.
const NESTED = /^(th|thm|ph|stg|pl|cpf|cpp|jr|jl)-/
// Jobs sit one more level in, under their pipeline row.
const DEEP = /^(jr|jl)-/

// The pane's look in one place: every card, row, inset and gap reads these, so nothing is spaced or coloured by hand.
// `air` is the small step the desktop draws above a row (none above one whose control is its own toggle); `edge` the air
// between a card's border and its first and last content, the same top and bottom, set by the card alone (its header,
// first and last blocks add none); `gutter` the cells a card's content sits in from its side.
export const LOOK = {
  // Steps, not cells: the chosen look (whole cells were tried and look cramped; a test mod showed steps scroll clean).
  air: 'xs',
  edge: 'lg',
  gutter: 1,
  gap: 1,
  card: { border: '#303030' },
  inset: '#212121',
  // The pane's own background, behind every card.
  pane: '#191919',
  raised: '#343434',
  hover: 'rgba(127,127,127,0.12)',
  group: '#212121',
  // A plain button's own hover: no chip behind its label (the label alone lights, by dimColor or a row's hover).
  // (transparent is ignored by the app's button: the pane's own colour hides the chip on the pane)
  noChip: { backgroundColor: '#191919' },
} as const

// The Box props every card uses, by role: spread them (`<Box key={k} {...BOX.grow}>`) so the same role is the same
// Box everywhere. A card adds only what is its own (a key, a fixed width in cells, a position).
export const BOX = {
  // The part of a row that takes the room left; `growCol` stacks its lines.
  grow: { flexGrow: 1, flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  growCol: { flexGrow: 1, flexShrink: 1, minWidth: 0, flexDirection: 'column' },
  // Takes the room left, its own direction untouched.
  fill: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  // Text that truncates inside a line.
  shrink: { flexShrink: 1, minWidth: 0 },
  fixed: { flexShrink: 0 },
  fixedRow: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', columnGap: LOOK.gap },
  line: { flexDirection: 'row', alignItems: 'center', columnGap: LOOK.gap },
  spacer: { flexGrow: 1 },
  gap: { height: 1 },
  // A block within a card at the card's gutter, the same air above as every row (the tiles, the ask).
  section: { flexDirection: 'column', columnGap: LOOK.gap, paddingX: LOOK.gutter, width: '100%' },
  // A filled plate inside a section (a tile, the ask box).
  inset: { flexDirection: 'column', columnGap: LOOK.gap, paddingX: LOOK.gutter, paddingY: LOOK.air, backgroundColor: LOOK.inset, width: '100%' },
} as const

export const plain = (t: string) => t.replace(/[`*_]+/g, '').replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim()
const cardId = (key: string) => `card-${key.replace(/^[hc]-/, '')}`

export function paneUi(resolved: any, fold: Folds) {
  const { Box, Text, Button } = resolved
  const Svg = resolved.Svg ?? null
  const { defaults, isOpen, flip } = fold

  const S = (key: string, source: string, w: number, ht: number, alt: string) => (Svg ? <Svg key={key} source={source} alt={alt} width={w} height={ht} /> : null)
  // A picture as wide as its row, its SVG stretched (preserveAspectRatio="none"), as the Now card's progress bar: a
  // width in pixels would be cells x 7.5, and a cell is wider on some desktops, leaving the picture short of the card.
  // Its source is a `wideSvg` (ui/draw.ts).
  const Wide = (key: string, source: string, ht: number, alt: string) =>
    Svg ? (
      <Box key={key} flexDirection="row" width="100%">
        <Box key={`${key}-f`} {...BOX.fill}>
          <Svg key={`${key}-p`} source={source} alt={alt} height={ht} />
        </Box>
      </Box>
    ) : null
  const Pill = (key: string, text: string, tone: string) => {
    const p = pillSrc(text, tone)
    return S(key, p.src, p.w, 16, text)
  }
  const IconPill = (key: string, icon: string, text: string, tone: string) => {
    const p = iconPillSrc(icon, text, tone)
    return S(key, p.src, p.w, 16, p.alt)
  }
  const Dot = (key: string, color: string) => S(key, dotSrc(color), 8, 8, 'dot')
  const Mark = (key: string, kind: string) => (LOGOS[kind] ? S(key, LOGOS[kind]!, 14, 14, kind) : null)
  const StatusCircle = (key: string, st: string) => S(key, statusCircleSrc(st), 14, 14, st)

  const Col = (key: string, units: number, node: any) => (
    <Box key={key} width={units} flexShrink={0} flexDirection="row" alignItems="center">
      {node}
    </Box>
  )
  const Flex = (key: string, node: any) => (
    <Box key={key} flexGrow={1} flexShrink={1} minWidth={0} flexDirection="row" alignItems="center" columnGap={1}>
      {node}
    </Box>
  )
  const T = (key: string, text: string, opts: any = {}) => (
    <Text key={key} wrap="truncate-end" {...opts}>
      {text}
    </Text>
  )
  const Age = (key: string, text: string) => (
    <Box key={key} width={4} flexShrink={0} flexDirection="row" justifyContent="flex-end">
      <Text size="footnote" tabular color="subtle">
        {text}
      </Text>
    </Box>
  )
  // `pad`: the row's level in cells, where a card lays out a tree (a child's icon under its parent's text).
  // Every row has the same air above and below its text, so its text sits in the middle of its hover. An item of
  // several lines (a title and lines under it) is one hover group (`scope`): its lines have no air between them
  // (`under` on the lines under the title, `more` on all but the last, with ItemEnd for the air at its foot).
  const Row = (key: string, cells: any[], opts: { group?: boolean; hover?: boolean; pad?: number; scope?: string; under?: boolean; more?: boolean } = {}) => (
    <Box
      key={key}
      position="relative"
      flexDirection="row"
      alignItems="center"
      columnGap={1}
      paddingLeft={opts.pad ?? (DEEP.test(key) ? 5 : NESTED.test(key) ? 3 : 1)}
      paddingRight={1}
      paddingY={0}
      paddingTop={opts.under ? 0 : LOOK.air}
      paddingBottom={/^cpf-/.test(key) ? 'sm' : opts.more ? 0 : LOOK.air}
      width="100%"
      backgroundColor={opts.group ? LOOK.group : undefined}
      hover={opts.group ? undefined : opts.scope ? { scope: opts.scope, backgroundColor: LOOK.hover } : opts.hover === false ? undefined : { backgroundColor: LOOK.hover }}
    >
      {cells}
    </Box>
  )
  // The air below an item of several lines, lit with it: its text sits in the middle of its hover.
  const ItemEnd = (key: string, scope: string) => <Box key={key} width="100%" paddingTop={LOOK.air} hover={{ scope, backgroundColor: LOOK.hover }} />
  // What takes the room a row leaves, one line high: a link (or its text) clipped to it.
  const Cell = (key: string, node: any) => <Box key={key} {...BOX.fill} height={1} overflow="hidden">{node}</Box>
  // An item of two lines as one hover group: its row, the line under it (`sub`, its key), and the air at its foot.
  const Item = (key: string, cells: any[], sub: string, under: any[] | null) => [
    Row(key, cells, { pad: 1, scope: `hexa-${key}`, more: true }),
    under ? Row(sub, under, { pad: 1, scope: `hexa-${key}`, under: true, more: true }) : null,
    ItemEnd(`${key}-end`, `hexa-${key}`),
  ]
  // A figure on a filled plate: its label (text, or a node of its own), the value, the line under it and maybe one more.
  const Tile = (key: string, label: any, value: string, sub: string, color?: string, more?: string) => (
    <Box key={key} width={0} {...BOX.growCol} paddingLeft={LOOK.gutter} paddingY={LOOK.air} backgroundColor={LOOK.inset}>
      {typeof label === 'string' ? <Text size="caption" color="subtle" wrap="truncate-end">{label}</Text> : label}
      <Text size="footnote" weight="semibold" tabular color={color ?? 'text'} wrap="truncate-end">{value}</Text>
      <Text size="caption" color="subtle" tabular wrap="truncate-end">{sub}</Text>
      {more ? <Text size="caption" color="subtle" tabular wrap="truncate-end">{more}</Text> : null}
    </Box>
  )
  // A pressed Button keeps the desktop's focus, and the desktop scrolls a focused element back into view whenever it draws
  // the pane again (on every move of the wheel): the scroll was pulled back to the last tab or fold pressed. So the box
  // around a Button that flips something is keyed by what it flipped: a press draws it anew and the focus goes with it.
  // A fold row is itself the control: the whole line presses, no separate Show button.
  const Fold = (key: string, label: string, id: string) => (
    <Box key={`${key}-${isOpen(id) ? 1 : 0}`} width="100%" flexDirection="column" paddingLeft={NESTED.test(key) ? 3 : 1} paddingRight={1} paddingY={LOOK.air}>
      <Button key={`${key}-b`} plain hover={LOOK.noChip} onPress={flip(id)}>
        <Text size="footnote" color="subtle">{`${isOpen(id) ? '▾' : '▸'}  ${label}`}</Text>
      </Button>
    </Box>
  )
  // A fold and, while it is open, the rows under it.
  const Folded = (key: string, label: string, id: string, rows: () => any[]) => [Fold(key, label, id), ...(isOpen(id) ? rows() : [])]
  // The title is plain text, so it starts on the same line as every row's text (a Button insets its label);
  // the arrow beside it is the button.
  const TitleToggle = (key: string, title: string, id: string, size?: string) => (
    <Box key={`${key}-w${isOpen(id, defaults[id] ?? true) ? 1 : 0}`} flexDirection="row" alignItems="center" columnGap={1} flexShrink={1} minWidth={0}>
      <Box key={`${key}-x`} flexShrink={1} minWidth={0}>
        <Text size={size as any} wrap="truncate-end">{title}</Text>
      </Box>
      <Button key={key} plain hover={LOOK.noChip} onPress={flip(id)}>
        <Text size={size as any} color="subtle">{isOpen(id, defaults[id] ?? true) ? '▾' : '▸'}</Text>
      </Button>
    </Box>
  )
  // Bottom air matches the top: a header-only card drops the space meant for rows.
  const Card = (key: string, rows: any[], header?: any) => {
    const shown = !header || isOpen(cardId(key), defaults[cardId(key)] ?? true) ? rows.filter(Boolean) : []
    const bare = header && !shown.length
    return (
      <Box key={key} borderStyle="round" borderColor={LOOK.card.border} flexDirection="column" paddingTop={LOOK.edge} paddingBottom={LOOK.edge}>
        {header ? (
          <Box key={`${key}-hd`} paddingX={1} paddingBottom={bare ? 0 : LOOK.air} flexDirection="column">
            {header}
          </Box>
        ) : null}
        {shown}
      </Box>
    )
  }
  const Header = (key: string, mark: any, title: string, right: any[]) => {
    const id = cardId(key)
    // a card that starts closed says so before its header is drawn
    defaults[id] = defaults[id] ?? true
    return (
      <Box key={key} position="relative" flexDirection="row" alignItems="center" columnGap={1} paddingTop={0} paddingBottom={0}>
        {/* A header without a mark starts where its rows' marks do. */}
        {mark ? Col(`${key}-mk`, 2, mark) : null}
        {TitleToggle(`${key}-t`, title, id)}
        <Box flexGrow={1} />
        {right}
      </Box>
    )
  }

  return { S, Wide, Pill, IconPill, Dot, Mark, StatusCircle, ItemEnd, Item, Tile, Cell, Col, Flex, T, Age, plain, Row, Fold, Folded, TitleToggle, Card, Header }
}
