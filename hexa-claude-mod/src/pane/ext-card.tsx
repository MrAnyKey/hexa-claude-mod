import type { CardRow, CardView } from '../ext/types'
import type { ExtCardOf } from '../work/items'
import { ago, clip } from '../ui/draw'
import type { Cx } from './context'
import { TONE } from './icons'

// An extension's own card (ExtCard in ext/types.ts), drawn by Hexa: the extension says what its rows are, never how
// they look, so every card keeps the pane's one look (LOOK, BOX) and an extension never sees `cx` or an element. A
// `view` that throws blanks its own card alone, with a line saying why.

const MAX_ROWS = 12

// What the card shows from the extension's reads: null when it has none (so no card, and nothing in the demo, whose
// World holds no extension's data).
// Failures in a row of every read before a card shows only that it is unavailable.
const BLANK_AFTER = 3
export function extView(cx: Cx, c: ExtCardOf): CardView | { error: string } | null {
  const mine = Object.values(cx.world.items[c.ext.id] ?? {})
  if (!mine.length) return null
  if (mine.every(i => (i.fails ?? 0) >= BLANK_AFTER)) return { error: `unavailable: ${mine[0]!.error ?? 'not read'}` }
  try {
    const v = c.card.view(mine)
    return v && Array.isArray(v.rows) ? v : null
  } catch (x: any) {
    return { error: String(x?.message ?? x).slice(0, 120) }
  }
}

// Its tab's mark: the view's count and dot. A tab shows red and teal dots alone, as Hexa's own cards do (an amber one
// said too little to act on), so an extension's amber dot shows as its count only.
const DOTS: Record<string, string> = { red: TONE.red!, teal: TONE.teal! }
export function extMark(cx: Cx, c: ExtCardOf): { n?: number; dot?: string } {
  const v = extView(cx, c)
  if (!v || 'error' in v) return {}
  return { ...(v.count ? { n: v.count } : {}), ...(v.dot && DOTS[v.dot] ? { dot: DOTS[v.dot] } : {}) }
}

export function drawExtCard(cx: Cx, c: ExtCardOf) {
  const v = extView(cx, c)
  if (!v) return
  const { Link, Row, Col, Cell, T, Age, Mark, Dot, Card, Header, fit, blocks } = cx
  const k = `x-${c.id.replace(/[^a-z0-9]+/gi, '-')}`
  const rowOf = (r: CardRow, i: number) => {
    const key = `${k}-${i}`
    const lead = r.logo ? Mark(`${key}-m`, r.logo) : r.tone && r.tone !== 'subtle' && TONE[r.tone] ? Dot(`${key}-d`, TONE[r.tone]!) : null
    const room = fit(6 + (r.value ? Math.min(14, r.value.length) + 1 : 0), 3)
    return Row(key, [
      Col(`${key}-i`, 2, lead),
      Cell(`${key}-lb`, r.url ? <Link key={`${key}-l`} href={r.url} label={clip(String(r.label ?? ''), room)} /> : T(`${key}-t`, String(r.label ?? ''))),
      r.value ? T(`${key}-v`, clip(String(r.value), 14), { size: 'footnote', color: 'subtle' }) : null,
      r.at ? Age(`${key}-g`, ago(r.at)) : null,
    ])
  }
  const rows = 'error' in v ? [Row(`${k}-err`, [Col(`${k}-err-i`, 2, Dot(`${k}-err-d`, TONE.amber!)), T(`${k}-err-t`, `This card failed: ${v.error}`, { size: 'footnote', color: 'subtle' })])] : v.rows.slice(0, MAX_ROWS).map(rowOf)
  const count = 'error' in v ? undefined : v.count
  const logo = c.card.logo ?? Object.keys(c.ext.logos ?? {})[0] ?? ''
  blocks.push([Card(`c-${k}`, rows, Header(`h-${k}`, logo ? Mark(`h-${k}-m`, logo) : null, c.card.title, count ? [T(`h-${k}-c`, String(count), { size: 'footnote', color: 'subtle' })] : []))])
}
