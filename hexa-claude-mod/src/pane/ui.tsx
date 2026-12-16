import { LOGOS } from '../ui/draw'
import { CIRC, GLYPH, TONE, dotSrc, iconPillSrc, pillSrc, statusCircleSrc } from './icons'
import { glyphOf } from './glyphs'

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
  // Fills and lines are see-through greys, so a light theme gets light plates and a dark one the dark ones it had
  // (over the dark pane, #191919, these come to #303030 and #212121): a fixed dark fill put dark text on dark plates
  // on a light theme. The desktop has no theme key for a fill and a mod cannot read which theme is on.
  card: { border: 'rgba(127,127,127,0.23)', termBorder: 'subtle' },
  inset: 'rgba(127,127,127,0.08)',
  // The pane's own background, behind every card (the dark theme's; only for what must match it there).
  pane: '#191919',
  // A hover card's plate: opaque, as it lies over rows, and dark on either theme as a pop-up is; its text is
  // tipText and tipDim, light whatever the theme.
  raised: '#343434',
  tipText: '#ececec',
  tipDim: '#b8b8b8',
  hover: 'rgba(127,127,127,0.12)',
  group: 'rgba(127,127,127,0.08)',
  // A line in a picture that must sit under its fill on either theme (a bar's track, a spinner's ring, a seam).
  track: 'rgba(127,127,127,0.25)',
  // A plain button's own hover: no chip behind its label (the label alone lights, by dimColor or a row's hover).
  // (transparent is ignored by the app's button, and the pane's own colour showed a dark chip on a light theme: an
  // all but clear grey hides it on both)
  noChip: { backgroundColor: 'rgba(127,127,127,0.01)' },
  // What the tour highlights (world/tour/tour.ts): a card's border and a row's tint in Claude's orange, see-through so it
  // reads on either theme; the terminal takes the border's colour by its role (claude).
  mark: { border: '#d97757', row: 'rgba(217,119,87,0.16)', termBorder: 'claude' },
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
  section: { flexDirection: 'column', columnGap: LOOK.gap, paddingX: LOOK.gutter },
  // A filled plate inside a section (a tile, the ask box).
  inset: { flexDirection: 'column', columnGap: LOOK.gap, paddingX: LOOK.gutter, paddingY: LOOK.air, backgroundColor: LOOK.inset },
} as const

// The finished tree for the terminal, dark or light: every colour the pane names becomes the theme's own (greys
// `inactive`, the states' colours the theme's success, error, warning and the rest, which Claude Code draws dark on a
// light theme), and no box or hover keeps a fill of a fixed colour.
const THEMED: Record<string, string> = {
  subtle: 'inactive', '#4a4a4a': 'inactive', '#8a8a8a': 'inactive', '#9a9a9a': 'inactive', '#a0a0a0': 'inactive', '#c4c4c4': 'inactive',
  '#62c073': 'success', '#3fb6a8': 'success', '#ef6a5f': 'error', '#f2555a': 'error', '#e5a54b': 'warning', '#e8a33d': 'warning',
  '#d97757': 'claude', '#a985f0': 'merged', '#4fc1c9': 'suggestion', '#6a8ff0': 'suggestion',
}
const THEMED_GREY = new Set(Object.keys(THEMED).filter(k => THEMED[k] === 'inactive'))
const fixed = (c: unknown) => typeof c === 'string' && /^(#|rgba?\()/.test(c)
function noFill(o: any) {
  if (!o || !fixed(o.backgroundColor)) return o
  const { backgroundColor: _, ...rest } = o
  return rest
}
// A box the pointer reveals (a hover tip): the terminal has no fill to lay it on, so its text lands on the rows under it.
const revealed = (n: any) => n?.type === 'Box' && n.props?.display === 'none' && (n.hover?.display ?? n.props?.hover?.display) === 'flex'
export function forTerminal(n: any): any {
  if (n == null || typeof n !== 'object') return n
  if (Array.isArray(n)) return n.filter(c => !revealed(c)).map(forTerminal)
  // A link reads as one in the link colour, as every press does: its label becomes a Text child, which a Link takes.
  if (n.type === 'Link' && !n.children?.length && n.props?.href)
    return { ...n, children: [{ type: 'Text', props: { color: 'suggestion' }, children: [String(n.props.label ?? n.props.href)] }] }
  const props = noFill({ ...n.props })
  if (n.type === 'Text' && typeof props.color === 'string' && THEMED[props.color.toLowerCase()]) props.color = THEMED[props.color.toLowerCase()]
  return { ...n, props, ...(n.hover ? { hover: noFill(n.hover) } : {}), ...(n.children ? { children: forTerminal(n.children) } : {}) }
}

// The finished tree for the desktop, light or dark: a mod cannot read which theme is on, so a text in a state's colour
// takes the app's key for it (drawn dark on a light theme, light on a dark one), and a picture, which takes hex alone,
// the state's mid-tone: its hue, darker, 3:1 or more on a plate over the light and the dark pane.
export const STATE_KEY: Record<string, string> = Object.fromEntries(Object.entries(THEMED).filter(([k]) => k.startsWith('#') && !THEMED_GREY.has(k)))
export const MID: Record<string, string> = {
  '#4fc1c9': '#3e989f', '#6a8ff0': '#6689e6', '#62c073': '#4f9c5d', '#3fb6a8': '#369b8f', '#4cb782': '#419d70',
  '#e5a54b': '#b5823b', '#e8a33d': '#b78130', '#e8b25c': '#ae8545', '#ef6a5f': '#e3655a', '#a985f0': '#9b7add', '#d97757': '#d07254',
}
const MID_RE = new RegExp(Object.keys(MID).join('|'), 'gi')
// The same pictures come back every render (the avatar's frames run to 131072 characters): each source is swapped once.
const midOf = new Map<string, string>()
function midSource(src: string): string {
  let out = midOf.get(src)
  if (out === undefined) {
    out = src.replace(MID_RE, (m: string) => MID[m.toLowerCase()]!)
    if (midOf.size > 400) midOf.clear()
    midOf.set(src, out)
  }
  return out
}
// A node with nothing to change comes back as it was.
export function forDesktop(n: any): any {
  if (n == null || typeof n !== 'object') return n
  if (Array.isArray(n)) {
    let changed = false
    const out = n.map(c => {
      const d = forDesktop(c)
      if (d !== c) changed = true
      return d
    })
    return changed ? out : n
  }
  let props = n.props
  if (n.type === 'Text' && typeof props?.color === 'string' && STATE_KEY[props.color.toLowerCase()]) props = { ...props, color: STATE_KEY[props.color.toLowerCase()] }
  if (n.type === 'Svg' && typeof props?.source === 'string') {
    const src = midSource(props.source)
    if (src !== props.source) props = { ...props, source: src }
  }
  const children = n.children ? forDesktop(n.children) : n.children
  return props === n.props && children === n.children ? n : { ...n, props, children }
}

export const plain = (t: string) => t.replace(/[`*_]+/g, '').replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim()
const cardId = (key: string) => `card-${key.replace(/^[hc]-/, '')}`

// `overlays`: false where the surface draws no position, hover or see-through fill (VS Code's webview).
export function paneUi(resolved: any, fold: Folds, term = false, nerd = false, overlays = true, mark = '') {
  const { Box, Text, Button } = resolved
  // The terminal draws no pictures (its table hands out a fragment for Svg): its marks are coloured glyphs, and a mark
  // it cannot draw leaves no blank column.
  const Svg = term ? null : resolved.Svg ?? null
  const { defaults, isOpen, flip } = fold

  // On the terminal a picture is its glyph (glyphs.ts), by the name it carries, or nothing.
  const Glyph = (key: string, name: string) => {
    const gl = term ? glyphOf(name, nerd) : null
    return gl ? <Text key={key} color={gl.color}>{gl.ch}</Text> : null
  }
  const S = (key: string, source: string, w: number, ht: number, alt: string) => (Svg ? <Svg key={key} source={source} alt={alt} width={w} height={ht} /> : Glyph(key, alt))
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
    if (term) return <Text key={key} color={TONE[tone] ?? 'inactive'} wrap="truncate-end">{text}</Text>
    const p = pillSrc(text, tone)
    return S(key, p.src, p.w, 16, text)
  }
  const IconPill = (key: string, icon: string, text: string, tone: string) => {
    if (term) return <Text key={key} color={TONE[tone] ?? 'inactive'}>{`${icon === 'approve' ? '✓' : '…'}${text ? ` ${text}` : ''}`}</Text>
    const p = iconPillSrc(icon, text, tone)
    return S(key, p.src, p.w, 16, p.alt)
  }
  const Dot = (key: string, color: string) => (term ? <Text key={key} color={color}>●</Text> : S(key, dotSrc(color), 8, 8, 'dot'))
  const Mark = (key: string, kind: string) => (LOGOS[kind] ? S(key, LOGOS[kind]!, 14, 14, kind) : null)
  const StatusCircle = (key: string, st: string) => (term ? <Text key={key} color={CIRC[st] ?? CIRC.none}>{GLYPH[st] ?? GLYPH.none}</Text> : S(key, statusCircleSrc(st), 14, 14, st))

  // Where a repository lives, on the terminal: its forge's icon with Nerd Font icons, else its name, dim, after the repo.
  const Forge = (key: string, mark: string) => (term && !nerd && mark ? <Text key={key} color="inactive">{mark}</Text> : null)
  const ForgeMark = (key: string, mark: string, fallback: any) => (term && nerd ? Glyph(key, mark) ?? fallback : fallback)
  // A press on the terminal is in the link colour.
  const Press = (label: string) => (term ? <Text key={`p-${label}`} color="suggestion">{label}</Text> : label)
  // A spinner and a pause as glyphs on the terminal: running is one colour wherever it shows.
  const Spin = (key: string, source: string, alt: string) => (term ? StatusCircle(key, 'running') : S(key, source, 14, 14, alt))
  const Pause = (key: string, source: string, alt: string) => (term ? <Text key={key} color="#8a8a8a">‖</Text> : S(key, source, 14, 14, alt))

  const Col = (key: string, units: number, node: any) => (term && node == null ? null : (
    <Box key={key} width={units} flexShrink={0} flexDirection="row" alignItems="center">
      {node}
    </Box>
  ))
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
  // `top`: the cells sit on the row's first line (a mark beside a title with a line under it), not in its middle.
  // `wrap`: what does not fit goes on a second line, in a narrow pane only: the row's text part must have a zero basis
  // (`width={0}` with a grow), so the cells after it wrap only when they do not fit beside an empty text.
  const Row = (key: string, cells: any[], opts: { group?: boolean; hover?: boolean; pad?: number; scope?: string; under?: boolean; more?: boolean; top?: boolean; wrap?: boolean } = {}) => (
    <Box
      key={key}
      position="relative"
      flexDirection="row"
      alignItems={opts.top ? 'flex-start' : 'center'}
      columnGap={1}
      {...(opts.wrap ? { flexWrap: 'wrap', rowGap: LOOK.air } : {})}
      paddingLeft={opts.pad ?? (DEEP.test(key) ? 5 : NESTED.test(key) ? 3 : 1)}
      paddingRight={1}
      paddingY={0}
      paddingTop={opts.under ? 0 : LOOK.air}
      paddingBottom={/^cpf-/.test(key) ? 'sm' : opts.more ? 0 : LOOK.air}
      backgroundColor={key === mark ? LOOK.mark.row : opts.group ? LOOK.group : undefined}
      hover={opts.group ? undefined : opts.scope ? { scope: opts.scope, backgroundColor: LOOK.hover } : opts.hover === false ? undefined : { backgroundColor: LOOK.hover }}
    >
      {/* the tour's mark on the terminal, which draws no fill: a ▸ in the accent before the row */}
      {term && key === mark ? <Text key={`${key}-mk`} color="claude">▸</Text> : null}
      {cells}
    </Box>
  )
  // The air below an item of several lines, lit with it: its text sits in the middle of its hover.
  const ItemEnd = (key: string, scope: string) => <Box key={key} width="100%" paddingTop={LOOK.air} hover={{ scope, backgroundColor: LOOK.hover }} />
  // What takes the room a row leaves, one line high: a link (or its text) clipped to it.
  const Cell = (key: string, node: any) => <Box key={key} {...BOX.fill} height={1} overflow="hidden">{node}</Box>
  // An item of two lines as one hover group: its row, the line under it (`sub`, its key), and the air at its foot.
  // On the terminal the line under a row with a mark starts under the row's text (the mark's two cells and the gap).
  const Item = (key: string, cells: any[], sub: string, under: any[] | null) => [
    Row(key, cells, { pad: 1, scope: `hexa-${key}`, more: true }),
    under ? Row(sub, under, { pad: term && cells[0] ? 4 : 1, scope: `hexa-${key}`, under: true, more: true }) : null,
    ItemEnd(`${key}-end`, `hexa-${key}`),
  ]
  // A figure on a filled plate: its label (text, or a node of its own), the value, the line under it and maybe one more.
  const Tile = (key: string, label: any, value: string, sub: string, color?: string, more?: string) => (
    // No fill where it is not drawn (VS Code drops a see-through one): there a fill also gives a button inside it (a tip's
    // ⓘ) a button's frame.
    <Box key={key} width={0} {...BOX.growCol} paddingLeft={term ? 0 : LOOK.gutter} paddingY={LOOK.air} backgroundColor={term || !overlays ? undefined : LOOK.inset}>
      {typeof label === 'string' ? <Text size="caption" color="subtle" wrap="truncate-end">{label}</Text> : label}
      <Text size="footnote" weight="semibold" tabular color={color ?? 'text'} wrap="truncate-end">{value}</Text>
      <Text size="caption" color="subtle" tabular wrap="truncate-end">{sub}</Text>
      {more ? <Text size="caption" color="subtle" tabular wrap="truncate-end">{more}</Text> : null}
    </Box>
  )
  // The box around a Button that flips something is keyed by what it flipped, so a press draws it anew; the focus the
  // press leaves on the button is dropped in pane/unfocus.ts. A fold row is itself the control: the whole line presses,
  // no separate Show button.
  const Fold = (key: string, label: string, id: string) => (
    <Box key={`${key}-${isOpen(id) ? 1 : 0}`} flexDirection="column" paddingLeft={NESTED.test(key) ? 3 : 1} paddingRight={1} paddingY={LOOK.air}>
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
        <Text size={size as any} weight={term ? 'semibold' : undefined} color={term ? 'text' : undefined} wrap="truncate-end">{title}</Text>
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
      <Box key={key} borderStyle="round" borderColor={term ? LOOK.card.termBorder : LOOK.card.border} flexDirection="column" paddingTop={term ? 0 : LOOK.edge} paddingBottom={term ? 0 : LOOK.edge}>
        {header ? (
          <Box key={`${key}-hd`} paddingX={1} paddingBottom={bare ? 0 : LOOK.air} flexDirection="column">
            {header}
          </Box>
        ) : null}
        {shown}
      </Box>
    )
  }
  // A header's figures on the terminal, where pills have no edges: a dot between them.
  const apart = (key: string, right: any[]) =>
    right.filter(Boolean).flatMap((r, i) => (i ? [<Text key={`${key}-sep${i}`} color="inactive">·</Text>, r] : [r]))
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
        {term ? apart(key, right) : right}
      </Box>
    )
  }

  return { term, nerd, Glyph, Forge, ForgeMark, Press, S, Wide, Spin, Pause, Pill, IconPill, Dot, Mark, StatusCircle, ItemEnd, Item, Tile, Cell, Col, Flex, T, Age, plain, Row, Fold, Folded, TitleToggle, Card, Header }
}
