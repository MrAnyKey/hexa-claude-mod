import type { SpAgent, SpTokens } from '../../types'
import { dur, esc, hm, ruleSvg } from '../ui/draw'
import { BUCKET_MS, cacheHit, inputOf } from '../shared/usage-sum'
import { askable, hintPrompt, hints, suggestionPrompt } from '../shared/advice'
import type { Hint, HintKind } from '../shared/advice'
import type { Cx } from './context'
import { statusCircleSrc } from './icons'
import { BOX, LOOK } from './ui'

// The cost-per-hour chart's height in whole rows (20 px each): its box is exactly this tall and clips.
const CHART_ROWS = 5

// Usage: where this session's money and tokens go. Five cards: the summary (cost, cache hit, context, cost per hour
// over the last hours), where the money went (the session's own thread and each subagent, biggest first, as one
// stacked bar and a row each), the same by model, its tokens by kind (with a verdict on the cache), and the sessions
// it started. The session's $ is the engine's (/cost, every subagent in it); the rows price every reply.

const GREEN = '#62c073'
const AMBER = '#e5a54b'
const RED = '#ef6a5f'
const BAR = ['#6a8ff0', '#e5a54b', '#4fc1c9', '#a985f0', '#8a8a8a', '#c4c4c4']
// A hint's colour by what it is about: the cache amber, the model blue, loops teal, spend while away grey (no red:
// a hint is advice, not a failure).
const HINT: Record<HintKind, string> = { cache: '#e5a54b', huge: '#e5a54b', carried: '#e5a54b', switch: '#6a8ff0', subagent: '#6a8ff0', loop: '#4fc1c9', away: '#8a8a8a' }
const TOKEN = { cacheRead: '#62c073', cacheWrite: '#e5a54b', input: '#6a8ff0', output: '#e6e6e6' }

const kTok = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e7 ? `${Math.round(n / 1e6)}M` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`)
const money = (n: number) => (n >= 100 ? `$${n.toFixed(0)}` : `$${n.toFixed(2)}`)
const pct = (x: number) => `${Math.round(x * 100)}%`
const hitColor = (h: number) => (h >= 0.8 ? GREEN : h >= 0.5 ? AMBER : RED)
// Cache under half of a real input is worth a look.
const lowHit = (t?: SpTokens) => !!t && inputOf(t) >= 50_000 && (cacheHit(t) ?? 1) < 0.5
const sq = (color: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8"><rect width="8" height="8" rx="2" fill="${color}"/></svg>`
const fam = (model?: string) => /claude-([a-z]+)/.exec(model ?? '')?.[1] ?? ''

const stackSvg = (w: number, parts: { v: number; color: string }[]) => {
  const total = parts.reduce((a, p) => a + p.v, 0) || 1
  let x = 0
  const rects = parts
    .filter(p => p.v > 0)
    .map(p => {
      const pw = Math.max(2, (p.v / total) * w - 2)
      const r = `<rect x="${x.toFixed(1)}" width="${pw.toFixed(1)}" height="8" rx="2" fill="${p.color}"/>`
      x += pw + 2
      return r
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="8" viewBox="0 0 ${w} 8">${rects}</svg>`
}

// The session is idle when it spent nothing in the current ten minutes nor the two before them: its last spend ended
// 20 to 30 minutes ago or earlier, by where in its ten minutes the clock stands.
const IDLE_BUCKETS = 2
// Where the chart's window ends: at the current ten minutes while the session spends, else at its last ten minutes
// with spend (`idle`), so an idle session's activity stays at the right edge instead of sliding out of the window.
export function chartWindow(buckets: Record<string, number>, now = Date.now()): { last: number; idle: boolean } {
  const cur = Math.floor(now / BUCKET_MS) * BUCKET_MS
  let latest = -Infinity
  for (const [k, v] of Object.entries(buckets)) {
    const at = Number(k)
    if (v > 0 && at <= cur && at > latest) latest = at
  }
  if (latest === -Infinity || cur - latest <= IDLE_BUCKETS * BUCKET_MS) return { last: cur, idle: false }
  return { last: latest, idle: true }
}

// Cost per hour over 3 hours up to the window's end (`last`, the start of its last ten minutes), ten minutes a point,
// from the replies' $ by ten minutes.
export function bucketSeries(buckets: Record<string, number>, now = Date.now(), hours = 3, last = chartWindow(buckets, now).last): number[] {
  const n = (hours * 3_600_000) / BUCKET_MS
  return Array.from({ length: n }, (_, i) => ((buckets[String(last - (n - 1 - i) * BUCKET_MS)] ?? 0) * 3_600_000) / BUCKET_MS)
}

// The ring "i" by a figure's label.
const INFO = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.75" fill="none" stroke="#8a8a8a" stroke-width="1.2"/><circle cx="7" cy="4.4" r="0.85" fill="#8a8a8a"/><path d="M7 6.3v4" stroke="#8a8a8a" stroke-width="1.3" stroke-linecap="round"/></svg>'
const NBSP = String.fromCharCode(160)
// A formula's continued line keeps its indent (leading spaces would be dropped).
const indent = (l: string) => l.replace(/^ +/, m => NBSP.repeat(m.length * 2))
// The chart with its axes: $/h at the top and half way (dashed lines, labelled at the left), the hours along the
// bottom up to the window's end ("now", or "idle since" the end of the last spend); a hover band per ten minutes labels
// that point: when, $ spent, $/h.
const AXIS = 'font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="11" fill="#8a8a8a"'
export const sparkHoverSvg = (w: number, h: number, ys: number[], win: { last: number; idle: boolean }) => {
  const max = Math.max(...ys, 0.01)
  const n = ys.length
  const top = 18
  const base = h - 18 // the plot's bottom; the hours sit under it
  const yOf = (v: number) => base - (v / max) * (base - top)
  const pts = ys.map((y, i) => [(i / Math.max(1, n - 1)) * w, yOf(y)] as const)
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const { last, idle } = win
  const step = w / Math.max(1, n - 1)
  // $/h: the peak and its half, dashed, the value at the left just above each line.
  const grid = [max, max / 2]
    .map(v => {
      const y = yOf(v).toFixed(1)
      return `<path d="M0 ${y}H${w}" stroke="#3a3a3a" stroke-dasharray="3 3"/><text class="ax" x="4" y="${(yOf(v) - 4).toFixed(1)}" ${AXIS}>${esc(money(v))}/h</text>`
    })
    .join('')
  // Hours: each whole hour in the window, clear of the right end's label ("now" or "idle since HH:MM").
  const endText = idle ? `idle since ${hm(last + BUCKET_MS)}` : 'now'
  // its room: the label's width (about 6.2 px a character at 11 px), the 2 px it sits in from the edge, half an hour
  // label (16 px) and a gap
  const endW = Math.round(endText.length * 6.2) + 26
  const ticks = ys
    .map((_, i) => {
      const at = last - (n - 1 - i) * BUCKET_MS
      const x = pts[i]![0]
      if (at % 3_600_000 !== 0 || x < 18 || x > w - endW) return ''
      return `<path d="M${x.toFixed(1)} ${base}v3" stroke="#4a4a4a"/><text x="${x.toFixed(1)}" y="${h - 3}" text-anchor="middle" ${AXIS}>${hm(at)}</text>`
    })
    .join('')
  const nowLabel = `<text x="${w - 2}" y="${h - 3}" text-anchor="end" ${AXIS}>${esc(endText)}</text>`
  const bands = ys
    .map((y, i) => {
      const from = last - (n - 1 - i) * BUCKET_MS
      const x = Math.max(0, pts[i]![0] - step / 2)
      const bw = Math.min(w, pts[i]![0] + step / 2) - x
      const spent = (y * BUCKET_MS) / 3_600_000
      const label = `${hm(from)}–${hm(from + BUCKET_MS)}${i === n - 1 && !idle ? ' so far' : ''} · spent ${money(spent)} · ${money(y)}/h`
      const lw = Math.round(label.length * 6.6 + 16)
      const px = pts[i]![0]
      const lx = Math.max(2, Math.min(w - lw - 2, px < w / 2 ? px + 6 : px - lw - 6))
      return `<g class="b"><rect x="${x.toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${base}" fill="#ffffff" fill-opacity="0"/><circle cx="${px.toFixed(1)}" cy="${pts[i]![1].toFixed(1)}" r="2.5" fill="#4fc1c9" opacity="0"/><g class="l" opacity="0"><rect x="${lx.toFixed(1)}" y="3" width="${lw}" height="20" rx="4" fill="#2b2b2b" stroke="#444"/><text x="${(lx + 8).toFixed(1)}" y="17" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="12" fill="#ececec">${esc(label)}</text></g></g>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><style>.b:hover>rect{fill-opacity:.06}.b:hover circle{opacity:1}.b:hover .l{opacity:1}.l{pointer-events:none}svg:hover .ax{opacity:0}</style><rect width="${w}" height="${base}" rx="3" fill="${LOOK.inset}"/>${grid}<path d="${line} L${w} ${base} L0 ${base} Z" fill="#4fc1c9" fill-opacity="0.18"/><path d="${line}" fill="none" stroke="#4fc1c9" stroke-width="1.5"/>${ticks}${nowLabel}${bands}</svg>`
}

// What each figure is and how it is counted: the card hovering its label or ring shows. `short` first, in full
// colour; then `lines`; then the formula in mono.
type Tip = { name: string; short: string; lines: string[]; formula: string[] }
const TIPS: Record<string, Tip> = {
  cost: {
    name: 'Cost',
    short: 'What this session cost: Claude’s own count, and Hexa’s from every reply in the transcripts.',
    lines: [
      'By Claude: the figure Claude counts itself, the one /cost shows. It lives in Claude’s engine and is saved when the engine stops, so a restart that did not save drops that part.',
      'From transcripts: Hexa reads every reply of this session and its subagents back from their transcripts and prices each one the way Claude does, so nothing is missing.',
      'The chart: cost per hour over the last 3 hours, a point per ten minutes. Hover a point for when and how much.',
    ],
    formula: [
      'reply $ = input × in',
      '  + 5-min cache write × in × 1.25',
      '  + 1-hour cache write × in × 2',
      '  + cache read × read + output × out',
      '  + web searches × $0.01',
      '$/h = cost ÷ hours since the session started',
      'in, out, read: $ per million tokens (Opus 5.5: $4, $20, $0.20)',
    ],
  },
  hit: {
    name: 'Cache hit',
    short: 'Hexa’s count from this session’s transcript: the share of the input served from the prompt cache. High is good.',
    lines: ['In this session’s own thread. A cached token costs a fraction of a fresh one (5% on Opus 5.5).'],
    formula: ['hit = cache read ÷ (fresh input + cache written + cache read)'],
  },
  ctx: {
    name: 'Context',
    short: 'Claude’s own reading: how full the model’s context window is.',
    lines: ['Near the end Claude compacts the conversation.'],
    formula: ['context = the last reply’s input ÷ the context window'],
  },
  money: {
    name: 'Where the money went',
    short: 'Hexa’s count from the transcripts, not Claude’s /cost: the cost by thread, biggest first. By model groups the same replies by model.',
    lines: ['Each row is a thread: the session itself or one of its subagents, read from its own transcript. “biggest” marks a subagent with at least 25% and $1. By model is the same replies grouped by model family.'],
    formula: ['row $ = Σ the $ of its replies (the formula under Cost)', 'share = row ÷ all rows', 'cache = cache read ÷ that thread’s input'],
  },
  tokens: {
    name: 'Tokens',
    short: 'Hexa’s count from this session’s transcript: every reply’s tokens in its own thread, summed.',
    lines: ['The cache works when cache read is most of the input.'],
    formula: ['in = fresh input + cache written + cache read'],
  },
  chart: {
    name: 'Cost per hour',
    short: 'Hexa’s count from the transcripts, not Claude’s /cost: how fast the session spends, $ per hour, a point per ten minutes, over the last 3 hours.',
    lines: [
      'Each point adds up the $ of every reply in its ten minutes (the session’s own and its subagents’, read from their transcripts) and scales it to an hour. The dashed lines mark the peak and half of it.',
      'Hover a point for its ten minutes: when, what was spent, and the rate.',
    ],
    formula: ['point $/h = Σ $ of the replies in those 10 min × 6', 'reply $ = the formula under Cost'],
  },
  advice: {
    name: 'How it’s used',
    short: 'Hexa’s reading of this session’s transcripts: what cost money without need, and what to do about it. Advice, never a fault.',
    lines: [
      'A hint shows when what it describes cost at least 10% of the session and $0.50, the line /usage itself uses. Shares overlap: one reply can count in two hints.',
      'Cache rebuilt: the whole prompt written to the cache again after a break longer than its lifetime (1 h or 5 min). Model switched: a new model or effort cannot use the old cache. Same call: one call repeated with nothing changed between, shown at 4 (or 3 failing) whatever it cost.',
      'Under the line: the account’s own hints from /usage, for every session on this machine.',
    ],
    formula: ['rebuild $ = the reply’s cost − its cost had the cache been read', 'carried $ = old tokens × cache read price, every later reply', 'share = hint $ ÷ the session’s $ from transcripts'],
  },
  kids: {
    name: 'Sessions it started',
    short: 'Hexa’s count from each session’s own transcript, not its app’s figure: what it cost, its subagents included.',
    lines: ['Read from the transcript the app keeps for each session; one that was archived leaves the list.'],
    formula: ['session $ = Σ its replies’ $ + its subagents’ $', 'in = fresh input + cache written + cache read'],
  },
}

/** One hover band of the cost-per-hour chart: where it sits over point `i` (in cells), its label (the ten minutes it
 *  covers, what they cost, the rate) and where the label opens (to the right in the first half, to the left after). */
export function chartBand(ys: number[], i: number, cells: number, last: number, idle = false) {
  const n = ys.length
  const step = cells / Math.max(1, n - 1)
  const at = (i / Math.max(1, n - 1)) * cells
  const left = Math.max(0, Math.round(at - step / 2))
  const width = Math.max(1, Math.min(cells, Math.round(at + step / 2)) - left)
  const from = last - (n - 1 - i) * BUCKET_MS
  const y = ys[i] ?? 0
  const text = `${hm(from)}–${hm(from + BUCKET_MS)}${i === n - 1 && !idle ? ' so far' : ''} · spent ${money((y * BUCKET_MS) / 3_600_000)} · ${money(y)}/h`
  const lw = text.length + 2
  const lx = i < n / 2 ? 0 : Math.min(0, width - lw)
  return { left, width, text, lw, lx }
}

export function usageCard(cx: Cx) {
  const { Box, Text, Button, Svg, c, subsAll: ag, kids, tokens, live, act, Row, Col, Flex, T, Card, Header, S, Pill, ItemEnd, Item, Tile, Folded, innerCols: cols, blocks } = cx
  // Hovering a figure's label or its ring shows what it is and its formula at once, as a card laid over what is
  // above (nothing moves). Hover only: the label stays plain text (a Button draws its own font and insets it), an
  // Svg cannot be pressed, and a card's own button cannot be reached (the card goes when the pointer leaves the label).
  const TIP_W = Math.max(24, cols - 2 * LOOK.gutter - 1)
  const Ring = (id: string) => S(`tip-${id}-r`, INFO, 14, 14, `what ${TIPS[id]?.name ?? ''} is`)
  // `scope`: revealed by the hover group its label lights (a card placed elsewhere, e.g. across the tiles); without,
  // by its parent's hover. `width` absent: the card spans `left` to `right`.
  const HoverCard = (id: string, place: { top?: number; bottom?: number; left?: number; right?: number }, scope?: string) => {
    const tip = TIPS[id]
    if (!tip) return null
    return (
      <Box position="absolute" {...place} {...(scope ? {} : { width: TIP_W })} display="none" hover={scope ? { scope, display: 'flex' } : { display: 'flex' }} flexDirection="column" rowGap={1} paddingX={1} paddingY={LOOK.air} backgroundColor={LOOK.raised}>
        <Text key={`tip-${id}-s`} size="footnote" weight="semibold">{tip.short}</Text>
        {tip.lines.map((l, n) => <Text key={`tip-${id}-l${n}`} size="footnote" color="subtle">{l}</Text>)}
        <Box flexDirection="column">
          {tip.formula.map((l, n) => <Text key={`tip-${id}-f${n}`} size="footnote" mono color="subtle">{indent(l)}</Text>)}
        </Box>
      </Box>
    )
  }
  // A tile's label with its ring: one hover target, its card inside it (a reveal through a hover group does not
  // show on the desktop); `left` takes the card back to the tiles' left edge. Every card opens upward: the engine
  // paints an absolute Box over what comes before it alone, so what follows it (the figures, the chart) would be
  // drawn over a card opening downward and read through it.
  const TipLabel = (id: string, label: string, left: number, size = 'caption') => (
    <Box key={`tip-${id}-k`} position="relative" flexDirection="row" alignItems="center" columnGap={1} flexShrink={1} minWidth={0}>
      <Text size={size as any} color="subtle" wrap="truncate-end">{label}</Text>
      {Ring(id)}
      {HoverCard(id, { bottom: 1, left })}
    </Box>
  )
  // On a card's header: the ring alone, its card opening upward over the card above (the pane's bottom would clip it).
  const HeadTip = (id: string) => (
    <Box key={`tip-${id}-k`} position="relative" flexDirection="row" flexShrink={0}>
      {Ring(id)}
      {HoverCard(id, { bottom: 1, right: 0 })}
    </Box>
  )
  // A hint's detail: hidden in its item, shown while the pointer is anywhere on the item (one hover target, the whole
  // band), opening upward across the band's width with its foot one air step above the band (bottom 3: the item's two
  // lines and their air). Like the Usage tips: the figures in semibold, why it costs, then the fix with its command.
  // A figure in a fixed column at the row's right: the text beside it gives way, a $ or a % never does.
  const Fig = (key: string, cells: number, node: any) => (
    <Box key={key} width={cells} flexShrink={0} flexDirection="row" justifyContent="flex-end">{node}</Box>
  )
  // "Ask ›": a static column at a row's far right, centred on its item: text alone, never a box. A desktop
  // draws a Button natively and ignores a colour on its label (live: a grey label came out white), so the states are
  // the Button's own: `dimColor` at rest, full strength under the pointer, and `hover` lifting the dim while its row's
  // keyed box is hovered; for 4 s after a press a green "✓ Asked" (a Text, which keeps its colour), then rest again.
  // Only where Claude has something to check and change: a hint with a fix, a /usage suggestion about configuration.
  const ASK_W = cols >= 80 ? 13 : 6
  const ASK_LABEL = ASK_W >= 13 ? 'Ask Claude ›' : 'Ask ›'
  const handedNow = (key: string) => live.handed?.key === key && Date.now() - live.handed.at < 4000
  const AskSlot = (k: string, key: string | null, title: string, prompt: () => string) =>
    !key ? (
      <Box key={`${k}-an`} width={ASK_W} flexShrink={0} />
    ) : handedNow(key) ? (
      <Box key={`${k}-a1`} width={ASK_W} flexShrink={0} flexDirection="row" justifyContent="flex-end"><Text size="footnote" color={GREEN}>{ASK_W >= 13 ? '✓ Asked' : '✓'}</Text></Box>
    ) : (
      <Box key={`${k}-a0`} width={ASK_W} flexShrink={0} flexDirection="row" justifyContent="flex-end">
        <Button key={`${k}-askb`} plain dimColor hover={{ dimColor: false }} onPress={(press: any) => act.ask(key, title, prompt())(press)}>
          {ASK_LABEL}
        </Button>
      </Box>
    )
  // On the desktop the prompt lands in the prompt box by itself; it is also on the clipboard.
  const HANDED_LINE = '✓ In the prompt box · copied'
  // A hint's detail: the hover card of the ring ⓘ by its $ (the detail on its own mark by the sum, not on
  // the whole row), opening upward and leftward from the ring, the width of the Usage tips.
  const HintTip = (k: string, hint: Hint) => (
    <Box key={`${k}-tip`} position="relative" flexDirection="row" flexShrink={0}>
      {S(`${k}-tip-r`, INFO, 14, 14, `what ${hint.title} is made of`)}
      {HintCard(k, hint)}
    </Box>
  )
  const HintCard = (k: string, hint: Hint) => (
    // Its right edge on the item's right edge: past the ring are the row's padding, the Ask column and the item's padding.
    <Box position="absolute" bottom={1} right={-(ASK_W + 2)} width={TIP_W} display="none" hover={{ display: 'flex' }} flexDirection="column" rowGap={1} paddingX={1} paddingY={LOOK.air} backgroundColor={LOOK.raised}>
      {hint.usd > 0 ? <Text key={`${k}-k1`} size="footnote" weight="semibold">{`${money(hint.usd)} · ${pct(hint.share)} of this session`}</Text> : null}
      <Text key={`${k}-k2`} size="footnote" color="subtle">{`${hint.facts.charAt(0).toUpperCase()}${hint.facts.slice(1)}. ${hint.why}`}</Text>
      {hint.fix ? <Text key={`${k}-k3`} size="footnote"><Text color="subtle">Fix  </Text><Text mono>{hint.fix.cmd}</Text><Text>{`  ${hint.fix.text}`}</Text></Text> : null}
    </Box>
  )
  const barW = Math.max(120, Math.round((cols - 2) * 7.5))
  // Claude's own figure (/cost). It counts the engine's current process only; the rows below price every reply.
  const total = c?.usd ?? 0
  // Every reply of the session and its subagents, priced as Claude prices them: the whole session, restarts and all.
  const replies = (tokens.priced ?? 0) + ag.reduce((a: number, x: SpAgent) => a + (x.usage?.priced ?? 0), 0)
  if (!total && !inputOf(tokens) && !ag.length && !kids.length) {
    blocks.push([Card('c-us', [Row('us-none', [Flex('us-none-f', T('us-none-t', 'Nothing used yet', { color: 'subtle' }))], { hover: false })], Header('h-us', null, 'Usage', []))])
    return
  }

  // ---------- 1. the summary: cost, cache hit, context; cost per hour
  const hours = c?.startedAt ? (Date.now() - c.startedAt) / 3_600_000 : 0
  const hit = cacheHit(tokens)
  const tileN = 1 + (hit != null ? 1 : 0) + (c?.contextPct != null ? 1 : 0)
  const tilePitch = (cols - 2 * LOOK.gutter + LOOK.gap) / tileN
  const Label = (tip: string, label: string, at: number) => TipLabel(tip, label, -(Math.round(at * tilePitch) + LOOK.gutter))
  const tiles = [
    Tile('us-t-cost', Label('cost', 'Cost', 0), total ? `${money(total)} est.` : '—', ['by Claude', hours >= 0.05 && total ? `${money(total / hours)}/h` : ''].filter(Boolean).join(' · '), undefined, tokens.reading != null ? `transcripts: calculating ${pct(tokens.reading)}` : replies >= 0.01 && Math.abs(replies - total) >= 0.01 ? `${money(replies)} from transcripts` : undefined),
    hit != null ? Tile('us-t-hit', Label('hit', 'Cache hit', 1), pct(hit), `of ${kTok(inputOf(tokens))} in`, hitColor(hit)) : null,
    c?.contextPct != null ? Tile('us-t-ctx', Label('ctx', 'Context', hit != null ? 2 : 1), `${Math.round(c.contextPct)}%`, 'of window', c.contextPct >= 85 ? RED : c.contextPct >= 70 ? AMBER : undefined) : null,
  ].filter(Boolean)
  const buckets: Record<string, number> = {}
  for (const t of [tokens, ...ag.map((a: SpAgent) => a.usage)]) for (const [k, v] of Object.entries(t?.buckets ?? {})) buckets[k] = (buckets[k] ?? 0) + (v as number)
  const now = Date.now()
  const win = chartWindow(buckets, now)
  const series = bucketSeries(buckets, now, 3, win.last)
  // One band per point over the chart, `cells` wide in all: hovering a band shows when, what was spent and the $/h,
  // in a label above the chart (to the right of the point in the chart's left half, to its left in the right half).
  const chartBands = (ys: number[], cells: number) =>
    ys.map((y, i) => {
      const { left, width, text, lw, lx } = chartBand(ys, i, cells, win.last, win.idle)
      return (
        <Box key={`us-sp-b${i}`} position="absolute" top={0} left={LOOK.gutter + left} width={width} height={CHART_ROWS} hover={{ backgroundColor: LOOK.hover }}>
          <Box position="absolute" bottom={CHART_ROWS} left={lx} width={lw} display="none" hover={{ display: 'flex' }} paddingX={1} backgroundColor={LOOK.raised}>
            <Text key={`us-sp-t${i}`} size="footnote" wrap="truncate-end">{text}</Text>
          </Box>
        </Box>
      )
    })
  const summary = [
    <Box key="us-tiles" {...BOX.section} flexDirection="row">{tiles}</Box>,
    series.some(v => v > 0) ? (
      <Box key="us-sp-w" flexDirection="column" position="relative" width="100%">
        {Row('us-sp-l', [Flex('us-sp-lf', TipLabel('chart', 'Last 3 h · cost per hour', -LOOK.gutter, 'footnote'))], { hover: false, more: true })}
        {/* A plain picture: an interactive one (a frame the desktop draws) pulls the wheel scroll back inside the pane, a
            fixed box around it did not help. The labels on its points are the pane's own: one band per point laid
            over the chart, each revealing its label above the chart on hover, as the Usage tips do. */}
        <Box key="us-sp" {...BOX.section} position="relative" height={CHART_ROWS}>
          {Svg ? <Svg key="us-sp-s" source={sparkHoverSvg(barW, CHART_ROWS * 20, series, win)} alt="cost per hour, last 3 hours" width={barW} height={CHART_ROWS * 20} /> : null}
          {chartBands(series, Math.round(barW / 7.5))}
        </Box>
      </Box>
    ) : null,
  ]
  // While the transcripts are still being read (after a start or a reload), the sums below grow: say so, and how far.
  const calc = tokens.reading != null
    ? [S('h-us-spin', statusCircleSrc('running'), 16, 16, 'calculating'), T('h-us-calc', `calculating ${pct(tokens.reading)}`, { size: 'footnote', color: 'subtle' })]
    : []
  const head1 = Header('h-us', null, 'Usage', calc.length ? calc : [T('h-us-s', ['this session', c?.startedAt ? dur(Date.now() - c.startedAt) : ''].filter(Boolean).join(' · '), { size: 'footnote', color: 'subtle' })])
  const out: any[][] = [[Card('c-us', summary, head1)]]

  // ---------- 1b. how it is used: hints on what cost money without need (shared/advice.ts), then the account's own
  const found = hints(tokens.advice, ag.map((a: SpAgent) => ({ type: a.type, model: a.model ?? a.usage?.model, usd: a.usage?.priced ?? 0, advice: a.usage?.advice })), replies)
  const contrib = c?.contrib ?? []
  if (tokens.advice?.replies || contrib.length) {
    const rows: any[] = []
    // What could be saved: the hints but spend on turns the person did not start (a figure, not a fault), which stays
    // out of the bar and the header's count and shows last, quieter.
    const acts = found.filter(h => h.kind !== 'away')
    const costly = acts.filter(h => h.usd > 0)
    if (costly.length)
      rows.push(<Box key="us-a-bar" {...BOX.section} paddingBottom={LOOK.air}>{S('us-a-bar-s', stackSvg(barW, [...costly.map(h => ({ v: h.share, color: HINT[h.kind] })), { v: Math.max(0, 1 - costly.reduce((a, h) => a + h.share, 0)), color: '#2a2a2a' }]), barW, 8, 'what the hints cost')}</Box>)
    if (!acts.length && tokens.advice?.replies)
      rows.push(Row('us-a-calm', [Flex('us-a-calm-f', <Text key="us-a-calm-t" size="footnote" wrap="truncate-end"><Text color={GREEN}>✓ Nothing stands out</Text><Text color="subtle">{tokens.reading != null ? ' · still reading the transcripts' : ' · no pattern cost 10% of this session'}</Text></Text>)], { hover: false }))
    found.forEach((hint, n) => {
      const k = `us-a${n}`
      const quiet = hint.kind === 'away'
      // The whole item lights as one; its detail opens from the ring ⓘ by its $ alone.
      rows.push(
        <Box key={k} position="relative" flexDirection="row" alignItems="center" width="100%" height={3} paddingRight={1} hover={{ backgroundColor: LOOK.hover }}>
          <Box key={`${k}-col`} flexDirection="column" justifyContent="center" flexGrow={1} flexShrink={1} minWidth={0}>
          {Row(`${k}-t`, [
            Col(`${k}-c`, 2, S(`${k}-d`, sq(HINT[hint.kind]), 8, 8, hint.kind)),
            Flex(`${k}-f`, T(`${k}-n`, hint.title, quiet ? {} : { weight: 'semibold' })),
            Fig(`${k}-v`, 8, T(`${k}-vt`, hint.usd > 0 ? money(hint.usd) : '', { tabular: true, ...(quiet ? { color: 'subtle' } : {}) })),
            <Box key={`${k}-ts`} width={3} flexShrink={0} flexDirection="row" paddingLeft={1}>{HintTip(k, hint)}</Box>,
          ], { pad: 1, hover: false, more: true })}
          {Row(`${k}-u`, [
            Col(`${k}-ui`, 2, null),
            Flex(`${k}-uf`, handedNow(`hint:${hint.key}`) ? T(`${k}-ush`, HANDED_LINE, { size: 'footnote', color: GREEN }) : T(`${k}-us`, hint.line, { size: 'footnote', color: 'subtle' })),
            Fig(`${k}-ur`, 8, T(`${k}-urt`, hint.usd > 0 ? pct(hint.share) : '', { size: 'footnote', tabular: true, color: 'subtle' })),
            <Box key={`${k}-us3`} width={3} flexShrink={0} />,
          ], { pad: 1, hover: false, under: true, more: true })}
          </Box>
          {AskSlot(`${k}-u`, hint.fix ? `hint:${hint.key}` : null, hint.title, () => hintPrompt(hint, replies))}
        </Box>,
      )
    })
    // The account's own suggestions from /usage, every session on this machine: under a rule, a line that says whose
    // they are, then each window folded (the pane is the session's; the account's comes second).
    if (contrib.length) {
      rows.push(
        <Box key="us-a-rule" {...BOX.section} paddingTop={LOOK.air}>{S('us-a-rule-s', ruleSvg(barW), barW, 8, 'divider')}</Box>,
        Row('us-a-acct', [Flex('us-a-acct-f', T('us-a-acct-t', cols < 56 ? 'Your account · all sessions' : 'Your account · every session on this machine', { size: 'footnote', color: 'subtle' })), Fig('us-a-acct-r', 11, T('us-a-acct-rt', 'from /usage', { size: 'footnote', color: 'subtle' }))], { hover: false }),
      )
      contrib.forEach((w, wi) => {
        const k = `us-ac${wi}`
        const body = () => [
          // Each suggestion one hover target, like a hint: its "Ask Claude ›" shows beside its % while it is hovered.
          ...w.rows.map((r, ri) => (
            <Box key={`${k}-r${ri}-w`} position="relative" flexDirection="row" alignItems="center" width="100%" paddingRight={1} hover={{ backgroundColor: LOOK.hover }}>
              <Box key={`${k}-r${ri}-col`} flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
              {Row(`${k}-r${ri}`, [Col(`${k}-r${ri}-c`, 2, null), Flex(`${k}-r${ri}-f`, T(`${k}-r${ri}-t`, r.text, { size: 'footnote', wrap: 'wrap' })), Fig(`${k}-r${ri}-p`, 6, T(`${k}-r${ri}-pt`, `${r.pct}%`, { size: 'footnote', tabular: true }))], { pad: 1, hover: false, more: true })}
              {handedNow(`usage:${w.window}:${r.text}`)
                ? Row(`${k}-r${ri}-h`, [Col(`${k}-r${ri}-hc`, 2, null), Flex(`${k}-r${ri}-hf`, T(`${k}-r${ri}-ht`, HANDED_LINE, { size: 'footnote', color: GREEN }))], { pad: 1, hover: false, under: true, more: true })
                : r.detail ? Row(`${k}-r${ri}-u`, [Col(`${k}-r${ri}-uc`, 2, null), Flex(`${k}-r${ri}-uf`, T(`${k}-r${ri}-ut`, r.detail, { size: 'footnote', color: 'subtle', wrap: 'wrap' })), Col(`${k}-r${ri}-ur`, 6, null)], { pad: 1, hover: false, under: true, more: true }) : null}
              <Box key={`${k}-r${ri}-end`} width="100%" paddingTop={LOOK.air} />
              </Box>
              {AskSlot(`${k}-r${ri}`, askable(r.text) ? `usage:${w.window}:${r.text}` : null, r.text, () => suggestionPrompt(r, w))}
            </Box>
          )),
          ...w.tops.map((t, ti) => Row(`${k}-t${ti}`, [Col(`${k}-t${ti}-c`, 2, null), Flex(`${k}-t${ti}-f`, T(`${k}-t${ti}-x`, t, { size: 'footnote', color: 'subtle', wrap: 'wrap' }))], { pad: 1, hover: false, more: ti < w.tops.length - 1 })),
        ]
        const n = w.rows.length
        rows.push(...Folded(`${k}-fold`, `Last ${w.window.replace(/^(\d+)([a-z])$/i, '$1 $2')} · ${n} suggestion${n === 1 ? '' : 's'}`, `us-acct-${w.window}`, body))
      })
    }
    const saved = costly.reduce((a, h) => a + h.usd, 0)
    const head = Header('h-us-adv', null, 'How it’s used', [
      acts.length ? T('h-us-adv-s', `${acts.length} hint${acts.length > 1 ? 's' : ''}${costly.length ? ` · ${money(saved)} of ${money(replies)}` : ''}`, { size: 'footnote', color: 'subtle' }) : null,
      HeadTip('advice'),
    ].filter(Boolean))
    out.push([Card('c-us-adv', rows, head)])
  }

  // ---------- 2. where the money went: the session's own thread and each subagent, biggest first
  type Thread = { key: string; name: string; usd: number; sub: string; t?: SpTokens; live?: boolean }
  const items: Thread[] = [
    { key: 'self', name: 'This session itself', usd: tokens.priced ?? 0, sub: [fam(tokens.model), tokens.reading != null ? 'calculating…' : 'main thread'].filter(Boolean).join(' · '), t: tokens },
    ...ag.map((a: SpAgent) => ({
      key: a.id,
      name: a.description || a.type,
      usd: a.usage?.priced ?? a.usage?.usd ?? 0,
      sub: [fam(a.model ?? a.usage?.model), a.type && a.type !== 'general-purpose' ? a.type : '', a.status === 'running' ? 'running' : 'done'].filter(Boolean).join(' · '),
      t: a.usage,
      live: !a.endedAt,
    })),
  ].filter(i => i.usd > 0 || i.key === 'self').sort((a, b) => b.usd - a.usd)
  const sum = items.reduce((a, i) => a + i.usd, 0)
  if (sum > 0) {
    const biggest = items.find(i => i.key !== 'self')
    const rows: any[] = [<Box key="us-m-bar" {...BOX.section} paddingBottom={LOOK.air}>{S('us-m-bar-s', stackSvg(barW, items.map((i, n) => ({ v: i.usd, color: BAR[n % BAR.length]! }))), barW, 8, 'shares of the cost')}</Box>]
    const SHOWN = 8
    const rest = items.slice(SHOWN)
    items.slice(0, SHOWN).forEach((i, n) => {
      const k = `us-m${n}`
      const share = i.usd / sum
      const h = i.t ? cacheHit(i.t) : null
      const warn = !!biggest && i === biggest && i.usd >= 1 && i.usd / sum >= 0.25
      rows.push(...Item(k, [
        Col(`${k}-c`, 2, S(`${k}-d`, sq(BAR[n % BAR.length]!), 8, 8, 'share')),
        Flex(`${k}-f`, [T(`${k}-n`, i.name, { weight: n === 0 ? 'semibold' : undefined }), warn ? Pill(`${k}-big`, 'biggest', 'amber') : null]),
        T(`${k}-v`, money(i.usd), { tabular: true }),
      ], `${k}-u`, [
        Col(`${k}-ui`, 2, null),
        Flex(`${k}-uf`, T(`${k}-us`, i.sub, { size: 'footnote', color: 'subtle' })),
        T(`${k}-ur`, [pct(share), h != null ? `cache ${pct(h)}` : ''].filter(Boolean).join(' · '), { size: 'footnote', tabular: true, color: warn || lowHit(i.t) ? AMBER : 'subtle' }),
      ]))
    })
    if (rest.length) {
      const usd = rest.reduce((a, i) => a + i.usd, 0)
      rows.push(
        Row('us-m-rest', [
          Col('us-m-rest-c', 2, null),
          Flex('us-m-rest-f', T('us-m-rest-n', `${rest.length} more subagent${rest.length > 1 ? 's' : ''}`, { color: 'subtle' })),
          T('us-m-rest-p', pct(usd / sum), { size: 'footnote', tabular: true, color: 'subtle' }),
          T('us-m-rest-v', money(usd), { tabular: true }),
        ], { pad: 1 }),
        ItemEnd('us-m-rest-end', 'hexa-us-m-rest'),
      )
    }
    const unpriced = [tokens, ...ag.map((a: SpAgent) => a.usage)].some(t => t?.unpriced)
    rows.push(Row('us-m-note', [Flex('us-m-nf', T('us-m-nt', `Priced from each reply’s tokens at API rates${unpriced ? '; a model without a price is left out' : ''}. Cost above is Claude’s own count, which can lose part of the session when its engine restarts; “from transcripts” counts every reply.`, { size: 'footnote', color: 'subtle' }))], { hover: false }))
    out.push([Card('c-us-money', rows, Header('h-us-money', null, 'Where the money went', [HeadTip('money')]))])
  }

  // ---------- by model: the same $ by model family
  const byModel: Record<string, number> = {}
  for (const t of [tokens, ...ag.map((a: SpAgent) => a.usage)]) for (const [k, v] of Object.entries(t?.byModel ?? {})) byModel[k] = (byModel[k] ?? 0) + (v as number)
  const models = Object.entries(byModel).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
  if (models.length) {
    const mSum = models.reduce((a, [, v]) => a + v, 0)
    const rows: any[] = [<Box key="us-md-bar" {...BOX.section} paddingBottom={LOOK.air}>{S('us-md-bar-s', stackSvg(barW, models.map(([, v], n) => ({ v, color: BAR[n % BAR.length]! }))), barW, 8, 'cost by model')}</Box>]
    models.forEach(([m, v], n) =>
      rows.push(Row(`us-md-${m}`, [Col(`us-md-${m}-c`, 2, S(`us-md-${m}-d`, sq(BAR[n % BAR.length]!), 8, 8, m)), Flex(`us-md-${m}-f`, T(`us-md-${m}-n`, m[0]!.toUpperCase() + m.slice(1))), T(`us-md-${m}-p`, pct(v / mSum), { size: 'footnote', tabular: true, color: 'subtle' }), T(`us-md-${m}-v`, money(v), { tabular: true })], { pad: 1 })),
    )
    out.push([Card('c-us-models', rows, Header('h-us-models', null, 'By model', []))])
  }

  // ---------- 3. the session's own tokens by kind, and whether the cache works
  if (inputOf(tokens)) {
    const kinds = [
      { key: 'cacheRead', name: 'Cache read', v: tokens.cacheRead },
      { key: 'cacheWrite', name: 'Cache written', v: tokens.cacheWrite },
      { key: 'input', name: 'Fresh input', v: tokens.input },
      { key: 'output', name: 'Output', v: tokens.output },
    ] as const
    const rows: any[] = [<Box key="us-t-bar" {...BOX.section} paddingBottom={LOOK.air}>{S('us-t-bar-s', stackSvg(barW, kinds.map(x => ({ v: x.v, color: TOKEN[x.key] }))), barW, 8, 'tokens by kind')}</Box>]
    for (const x of kinds)
      rows.push(Row(`us-k-${x.key}`, [Col(`us-k-${x.key}-c`, 2, S(`us-k-${x.key}-d`, sq(TOKEN[x.key]), 8, 8, x.name)), Flex(`us-k-${x.key}-f`, T(`us-k-${x.key}-n`, x.name)), T(`us-k-${x.key}-v`, kTok(x.v), { tabular: true })], { pad: 1 }))
    const works = (hit ?? 0) >= 0.5
    rows.push(
      Row('us-k-verdict', [Flex('us-k-vf', <Text key="us-k-vt" size="footnote" wrap="truncate-end"><Text color={works ? GREEN : AMBER}>{works ? 'Cache works' : 'Cache hit is low'}</Text><Text color="subtle">{works ? ` · it served ${pct(hit ?? 0)} of the input` : ` · ${pct(hit ?? 0)} of the input came from the cache`}</Text></Text>)], { hover: false }),
    )
    out.push([Card('c-us-tok', rows, Header('h-us-tok', null, 'Tokens', [HeadTip('tokens')]))])
  }

  // ---------- 4. the sessions it started: tokens only
  const used = kids.filter((s: any) => s.usage && inputOf(s.usage))
  if (used.length) {
    const rows: any[] = []
    used.forEach((s: any, n: number) => {
      const k = `us-k${n}`
      const h = cacheHit(s.usage)
      rows.push(...Item(k, [Flex(`${k}-f`, T(`${k}-n`, s.title)), T(`${k}-v`, s.usage.priced ? money(s.usage.priced + (s.subsUsd ?? 0)) : '\u2014', { tabular: true })], `${k}-u`, [
        Flex(`${k}-uf`, T(`${k}-us`, s.state === 'waiting' ? 'waits for you' : s.state === 'working' ? 'working' : 'done', { size: 'footnote', color: s.state === 'waiting' ? 'warning' : 'subtle' })),
        T(`${k}-uh`, [s.subsUsd ? `${money(s.subsUsd)} subagents` : '', `${kTok(inputOf(s.usage))} in / ${kTok(s.usage.output)} out`, h != null ? `cache ${pct(h)}` : ''].filter(Boolean).join(' · '), { size: 'footnote', tabular: true, color: lowHit(s.usage) ? AMBER : 'subtle' }),
      ]))
    })
    out.push([Card('c-us-kids', rows, Header('h-us-kids', null, 'Sessions it started', [HeadTip('kids')]))])
  }
  blocks.push(...out)
}
