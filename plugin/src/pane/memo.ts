// What the pane does while it is drawn and scrolled, for `/hexa perf`: how long each render takes (reading the World,
// building the tree) and the window it was asked for, and every move the engine makes of the window (`ui.scroll`). The
// engine asks for the pane again on every move of its scroll, so a pane that lags or jumps while scrolling shows here
// as a slow render, a move the engine refused or clamped, or a window that went back.

type Render = { at: number; read: number; build: number; scroll?: { offset: number; bodyRows: number } }
const renders: Render[] = []
export function notePane(read: number, build: number, scroll?: { offset: number; bodyRows: number }) {
  renders.push({ at: Date.now(), read, build, ...(scroll ? { scroll } : {}) })
  if (renders.length > 60) renders.shift()
}

// A wheel tick asks for `by` rows; the engine puts the window at `offset` of `contentRows` (it shows `bodyRows`); a
// refused move says why.
type Scroll = { at: number; by: number; offset: number; contentRows: number; bodyRows: number; deny?: string }
const scrolls: Scroll[] = []
export function noteScroll(s: Scroll) {
  scrolls.push(s)
  if (scrolls.length > 60) scrolls.shift()
}

export function paneReport(): string {
  if (!renders.length) return 'No pane renders yet.'
  const avg = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)
  const max = (xs: number[]) => Math.max(...xs)
  const read = renders.map(r => r.read)
  const build = renders.map(r => r.build)
  // One timeline of the last moves and renders, oldest first, in ms from the first of them.
  const events = [
    ...scrolls.map(s => ({ at: s.at, line: `scroll ${s.by > 0 ? '+' : ''}${s.by} → ${s.offset} of ${s.contentRows} (shows ${s.bodyRows})${s.deny ? ` · refused: ${s.deny}` : ''}` })),
    ...renders.filter(r => r.scroll).map(r => ({ at: r.at, line: `render at ${r.scroll!.offset} (shows ${r.scroll!.bodyRows}) · ${r.read + r.build} ms` })),
  ].sort((a, b) => a.at - b.at).slice(-40)
  const t0 = events[0]?.at ?? 0
  return [
    `Pane, last ${renders.length} renders.`,
    `Reading the World: ${avg(read)} ms on average, ${max(read)} ms at most.`,
    `Building the tree: ${avg(build)} ms on average, ${max(build)} ms at most.`,
    ...(scrolls.length ? [`Last scroll moves and renders (ms from the first):`, ...events.map(e => `  +${e.at - t0} ${e.line}`)] : ['No scroll moves seen.']),
  ].join(String.fromCharCode(10))
}

// A trace of what the pane does, written to `<hexa home>/debug/pane.log` while it happens (at most every 500 ms):
// every scroll move (who, by, where, the pointer's cell), every render (its window and time), every press and focus
// move, each with the time to the millisecond, so a pull back can be read off the file as it happens.
// Off unless the person turned debug mode on (`/hexa debug on`, kept in $.store `debug` across sessions): nothing is
// traced or written then.
let debugOn = false
export function setDebug(on: boolean) {
  debugOn = on
  if (!on) trace.length = 0
}
export function debugging(): boolean {
  return debugOn
}
const trace: string[] = []
let flushedAt = 0
let dirty = false
export function traceLine(line: string) {
  if (!debugOn) return
  const d = new Date()
  const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}.${String(d.getMilliseconds()).padStart(3, '0')}`
  trace.push(`${t} ${line}`)
  if (trace.length > 30000) trace.splice(0, trace.length - 30000)
  dirty = true
}
export function traceDue(now: number): boolean {
  return dirty && now - flushedAt >= 500
}
export function traceText(now: number): string {
  flushedAt = now
  dirty = false
  return [...HEADER, ...trace].join(String.fromCharCode(10)) + String.fromCharCode(10)
}

const HEADER = [
  '# Hexa pane trace: what the pane did, oldest first; time is hh:mm:ss.ms of this machine.',
  '# scroll ±N  A → B / C (window W)  +Tms after render  [AGAINST]  who',
  '#   a move of the engine scroll window by N rows, from row A to row B of C, W rows shown; Tms since the pane last',
  '#   answered a render; AGAINST: the other sign than the move before it, under 150 ms after it (a pull back);',
  '#   who: person (the wheel or keys; "no pointer" when the engine got no pointer cell) or plugin <name>.',
  '# render <tab> at R · Nms · K nodes · changed: +added -removed ~changed',
  '#   the pane drawn for window row R, how long Hexa took, how many elements, and which elements differ from the',
  '#   render before (by key, or by place where there is no key).',
  '# press <key> / focus → <key>: a Button pressed; the focus ring moved onto an element.',
  '# Debug mode writes this file; /hexa debug off stops it.',
  '',
]

// What differs between this tree and the one before: every element by its key (or its place where it has none), with
// its type and its props (functions and press handles left out) and its text.
let lastRenderAt = 0
export function renderedAt(now: number) {
  lastRenderAt = now
}
export function sinceRender(now: number): number {
  return lastRenderAt ? now - lastRenderAt : -1
}
let prevTree = new Map<string, string>()
export function treeDiff(tree: unknown): { nodes: number; changed: string } {
  const now = new Map<string, string>()
  const walk = (n: any, path: string) => {
    if (n == null || n === false || n === true) return
    if (Array.isArray(n)) return n.forEach((c, i) => walk(c, `${path}[${i}]`))
    if (typeof n !== 'object') return
    // An element is { type, props, hover, group, part, children } (the engine's RenderElement); its key in props.
    const { children, ...self } = n
    const props = n.props ?? {}
    const id = props.key != null ? String(props.key) : n.key != null ? String(n.key) : path
    const texts: string[] = []
    const kids: any[] = []
    for (const c of [children ?? props.children].flat(Infinity)) (typeof c === 'string' || typeof c === 'number' ? texts.push(String(c)) : kids.push(c))
    now.set(id, `${JSON.stringify(self, (k, v) => (typeof v === 'function' || k === 'children' || k === 'press' || k === 'onPress' ? undefined : v))}${texts.join('')}`)
    kids.forEach((c, i) => walk(c, `${id}/${i}`))
  }
  walk(tree, 'root')
  const added = [...now.keys()].filter(k => !prevTree.has(k))
  const removed = [...prevTree.keys()].filter(k => !now.has(k))
  const changed = [...now.keys()].filter(k => prevTree.has(k) && prevTree.get(k) !== now.get(k))
  const first = prevTree.size === 0
  prevTree = now
  const list = (xs: string[], mark: string) => (xs.length ? [`${mark}${xs.length} (${xs.slice(0, 6).join(', ')}${xs.length > 6 ? ', …' : ''})`] : [])
  return { nodes: now.size, changed: first ? 'first' : [...list(added, '+'), ...list(removed, '-'), ...list(changed, '~')].join(' ') || 'nothing' }
}


// Whether a move goes against the one before it: the other sign, under 150 ms after it (what a pull back looks like).
let prevMove = { at: 0, sign: 0 }
export function againstLast(by: number, now: number): boolean {
  const sign = Math.sign(by)
  const against = !!prevMove.sign && !!sign && sign !== prevMove.sign && now - prevMove.at < 150
  if (sign) prevMove = { at: now, sign }
  return against
}
