// `/hexa debug bisect`: the pane drawn with pictures left out in turns, 12 s each, every turn named in the debug trace,
// so the wheel moves logged under each say which picture the pull-back follows. It works on the finished tree (the
// engine's RenderElement: { type, props, hover, children }), so no card knows of it.
//
// What earlier runs showed (0.17.3 pre-releases): none in 477 moves without any picture, 30-57% with all of them; the
// avatar, the Usage chart, the thin (8 px or less) and middle (9-19 px) pictures made no difference; leaving out "the
// rest" (pictures a row tall or more, or with no height) cut it to 8 in 348; her name's bubble alone made none. So a run
// now lists the rest by key in the trace and takes them out one at a time, then all of them. A run then showed the Usage
// chart alone (2% without it, 54-65% with it; her name and avatar none). The chart is the one picture not a whole
// number of rows tall (84 px) and the one interactive one, so a run draws it three ways in turn: as it is, 100 px
// tall (5 whole rows), and not interactive. Not interactive gave 1% (62-64% interactive at either height); the
// chart is drawn plain since. The turns are back to the general ones for the next problem.
// An exact copy of the Usage chart, interactive, scrolls clean in a test mod, so the
// pull-back needs something else in Hexa's pane. A run makes the chart interactive again and takes the pane's big
// blocks away in turns of 2 s: the Now card, the tab strip, every other card; plain last.
const TURN_MS = 2_000
const CHART_TURNS = ['inter', 'inter-nonow', 'inter-notabs', 'inter-onlychart', 'plain']
const NOW = ['c-now']
const TABS = ['tabs', 'tabs-gap0', 'tabs-gap']
const OTHERS = ['c-us-money', 'c-us-models', 'c-us-tok', 'c-us-kids', 'ver', 'ver-r']
export type Turn = string
let startedAt = 0
let turns: string[] = []
let current: Turn | null = null

// A picture of "the rest": a row tall or more, or with no height, not the avatar or the chart.
function rest(n: any): boolean {
  const key = String(n.props?.key ?? '')
  if (key === 'now-pet-s' || key === 'now-pet-bs' || key === 'us-sp-s') return false
  const h = Number(n.props?.height ?? 0)
  return !(h > 0 && h < 20)
}
const idOf = (n: any, path: string) => (n.props?.key != null ? String(n.props.key) : path)

// Every picture of the rest in a tree, by key (or by place where it has none), with its height.
export function restOf(tree: any): string[] {
  const out: string[] = []
  const walk = (n: any, path: string) => {
    if (n == null || typeof n !== 'object') return
    if (Array.isArray(n)) return n.forEach((c, i) => walk(c, `${path}[${i}]`))
    if (n.type === 'Svg' && rest(n)) out.push(`${idOf(n, path)} (h ${n.props?.height ?? 'none'})`)
    if (n.children) walk(n.children, `${idOf(n, path)}/`)
  }
  walk(tree, 'root')
  return out
}

export function startBisect(now: number) {
  startedAt = now
  turns = []
}
// Called with the first tree of a run: the turns are full, each picture of the rest left out alone, all of them.
export function planBisect(_tree: any): string[] {
  turns = [...CHART_TURNS]
  return turns
}
export function planned(): boolean {
  return turns.length > 0
}
export function bisectSeconds(): number {
  return (turns.length * TURN_MS) / 1000
}
// The turn at `now`, or null when no run is on.
export function turnAt(now: number): Turn | null {
  if (!startedAt) return null
  if (!turns.length) return 'full'
  const i = Math.floor((now - startedAt) / TURN_MS)
  if (i >= turns.length) {
    startedAt = 0
    current = null
    return null
  }
  current = turns[i]!
  return current
}
export function turnNow(): Turn | null {
  return current
}

export function stripTree(tree: any, turn: Turn): any {
  const drop = new Set([...(turn === 'inter-nonow' || turn === 'inter-onlychart' ? NOW : []), ...(turn === 'inter-notabs' || turn === 'inter-onlychart' ? TABS : []), ...(turn === 'inter-onlychart' ? OTHERS : [])])
  const walk = (n: any, path: string): any => {
    if (n == null || typeof n !== 'object') return n
    if (Array.isArray(n)) return n.map((c, i) => walk(c, `${path}[${i}]`)).filter(x => x !== null)
    if (n.type === 'Svg' && rest(n) && (turn === 'norest' || turn === `no:${idOf(n, path)}`)) return null
    if (n.props?.key != null && drop.has(String(n.props.key))) return null
    // the Usage chart, by its alt: interactive again in the inter turns
    if (n.type === 'Svg' && turn.startsWith('inter') && String(n.props?.alt ?? '').startsWith('cost per hour')) return { ...n, props: { ...n.props, isInteractive: true } }
    return n.children ? { ...n, children: walk(n.children, `${idOf(n, path)}/`) } : n
  }
  return walk(tree, 'root')
}
