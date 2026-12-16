import type { SpAgent, SpKid } from '../../types'
import { CHILD_GLYPH } from './creative'
import { ago } from '../ui/draw'
import type { Cx } from './context'
import { ic } from './icons'
import { BOX, plain } from './ui'

const LIVE = /^(pending|running|waiting|idle)$/
const SHOWN = 6

// The plan's orange arc, turning: a running subagent. The same picture at every drawing. The cause of the creep is the
// desktop's (docs/feedback-scroll-anchoring.md): each time it swaps something in the pane, its scroll anchoring moves the
// window a row. A picture that changed at every drawing (its phase from the clock) set that off ten times a second.
export const agSpin = () =>
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="none" stroke="rgba(127,127,127,0.3)" stroke-width="2"/><path d="M8 2a6 6 0 0 1 6 6" fill="none" stroke="#d97757" stroke-width="2" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur="1s" repeatCount="indefinite"/></path></svg>'

// "48k", "1.2M"
export const kTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : `${Math.round(n / 1000)}k`)
// "Explore · haiku", "opus": the type unless general, and the model's family.
export function agentMeta(a: SpAgent): string {
  const fam = /claude-([a-z]+)/.exec(a.model ?? '')?.[1] ?? ''
  return [a.type && a.type !== 'general-purpose' ? a.type : '', fam].filter(Boolean).join(' · ')
}
// The second line of a finished agent.
export function agentOutcome(a: SpAgent): string {
  const took = a.endedAt ? Math.max(0, a.endedAt - a.startTime) : 0
  const mins = took < 60_000 ? `${Math.max(1, Math.round(took / 1000))}s` : `${Math.round(took / 60_000)}m`
  if (a.status === 'failed') return `failed${lastLine(a.label) && lastLine(a.label) !== a.description ? ` · ${lastLine(a.label)}` : ''}`
  if (a.status === 'killed') return 'stopped'
  return `done in ${mins}${a.tokens ? ` · ${kTokens(a.tokens)} tokens` : ''}`
}
// A helper's title as a press: a live subagent's shows its transcript (a Button: the desktop draws it white in its
// own font and keeps no colour on its label; underlined under the pointer, never a box) where the surface has a main
// view. A started session's title is the same kind of press: it opens the session from the desktop app's deep link
// (actions.ts openSession), since a Link draws `https:` alone and `#local_<id>` or `claude://` stayed plain text.
export function agentTitle(el: { Button: any; T: any }, k: string, title: string, onPress: (() => void) | null, color = 'text') {
  const { Button, T } = el
  return onPress && Button
    ? <Button key={`${k}-b`} plain hover={{ underline: true }} onPress={onPress}>{title}</Button>
    : T(`${k}-t`, title, { color })
}
const lastLine = (t: string) => t.split('\n').map(x => x.trim()).filter(Boolean).pop() ?? ''

// What a live agent is doing (the tool call in flight, else its latest summary) and its context, as the card and the
// band both say it: one style for the same helper wherever it shows.
export function agentNow(a: SpAgent): { detail: string; ctx: { text: string; tone: string } | null } {
  let detail = ''
  if (a.tool && a.toolAt && a.status === 'running') detail = `${a.tool} · ${ago(a.toolAt)}`
  else {
    const l = plain(lastLine(a.label))
    detail = l && l !== plain(a.description) ? l : ''
  }
  const pct = a.window ? a.tokens / a.window : 0
  return { detail, ctx: a.tokens ? { text: `${kTokens(a.tokens)} ctx`, tone: pct >= 0.9 ? 'error' : pct >= 0.7 ? 'warning' : 'subtle' } : null }
}
// What a child session is doing: the tool it is on while it works, a waiting one's question, else its last report.
export function kidNow(s: SpKid): { detail: string; tone: string } {
  const detail =
    s.state === 'working' && s.tool ? `${s.tool}${s.toolAt ? ` · ${ago(s.toolAt)}` : ''}`
    : s.state === 'waiting' ? `waits for you${s.report ? ` · ${plain(s.report)}` : ''}`
    : plain(s.report ?? '')
  return { detail: detail.slice(0, 160), tone: s.state === 'waiting' ? 'warning' : 'inactive' }
}

export function agentsCard(cx: Cx) {
  const { ag, kids, Box, S, Spin, StatusCircle, Item, Col, Flex, T, Age, Row, Card, Header, blocks, act, Button, canView } = cx
  if (!ag.length && !kids.length) return
  // Live ones first, oldest first so their rows stay put; finished ones after, newest first.
  const live = ag.filter(a => !a.endedAt && LIVE.test(a.status)).sort((a, b) => a.startTime - b.startTime)
  const ended = ag.filter(a => !live.includes(a)).sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))
  const list = [...live, ...ended]
  const AGENTS_GLYPH = ic('<g fill="none" stroke="#a0a0a0" stroke-width="1.4" stroke-linecap="round"><circle cx="3.5" cy="8" r="2"/><path d="M5.5 8H9.7M5 6.6 9.9 4.3M5 9.4 9.9 11.7"/><circle cx="11.5" cy="3.5" r="1.8"/><circle cx="11.5" cy="8" r="1.8"/><circle cx="11.5" cy="12.5" r="1.8"/></g>')
  const rows: any[] = []
  list.slice(0, SHOWN).forEach((a, i) => {
    const k = `ag${i}`
    const isLive = i < live.length
    const mark =
      isLive && a.status === 'running' ? Spin(`${k}-sp`, agSpin(), 'running')
      : isLive ? StatusCircle(`${k}-st`, a.status === 'idle' ? 'none' : 'pending')
      : StatusCircle(`${k}-st`, a.status === 'failed' ? 'failed' : a.status === 'killed' ? 'canceled' : 'success')
    const meta = agentMeta(a)
    // What it is doing: the tool call in flight, else its latest summary; or how it ended.
    let detail = ''
    let tone = 'inactive'
    if (!isLive) {
      detail = agentOutcome(a)
      tone = a.status === 'failed' ? 'error' : a.status === 'killed' ? 'subtle' : 'success'
    } else detail = agentNow(a).detail
    const now = isLive ? agentNow(a).ctx : null
    const ctx = now ? T(`${k}-c`, now.text, { size: 'footnote', tabular: true, color: now.tone }) : null
    rows.push(...Item(k, [
      Col(`${k}-m`, 2, mark),
      Flex(`${k}-f`, agentTitle({ Button, T }, k, plain(a.description) || a.type, isLive && canView ? act.openAgent(a.id, plain(a.description) || a.type) : null, isLive ? 'text' : 'subtle')),
      meta ? <Box key={`${k}-me`} {...BOX.fixed}>{T(`${k}-mt`, meta, { size: 'footnote', color: 'subtle' })}</Box> : null,
      Age(`${k}-a`, ago(isLive ? a.startTime : a.endedAt ?? Date.now())),
    ], `${k}-d`, detail || ctx ? [
      Col(`${k}-di`, 2, null),
      Flex(`${k}-df`, T(`${k}-dt`, detail, { size: 'footnote', color: tone })),
      ctx ? <Box key={`${k}-cb`} {...BOX.fixed}>{ctx}</Box> : null,
    ] : null))
  })
  if (list.length > SHOWN) rows.push(Row('ag-more', [Col('ag-more-i', 2, null), T('ag-more-t', `+${list.length - SHOWN} more`, { size: 'footnote', color: 'subtle' })], { pad: 1, hover: false }))
  const count = (re: RegExp) => list.filter(a => re.test(a.status)).length
  const right = !list.length ? ''
    : live.length ? counts([count(/^running$/), 'running'], [count(/^(pending|waiting)$/), 'waiting']) || `${live.length} idle`
    : counts([ended.filter(a => !/^(failed|killed)$/.test(a.status)).length, 'done'], [count(/^failed$/), 'failed'])
  // The sessions this one started: working first, then those waiting on the person, then the rest (latest first).
  const ks = kidRows(cx, rows.length > 0)
  rows.push(...ks.rows)
  const title = !kids.length ? 'Agents' : !ag.length ? 'Sessions' : 'Agents & sessions'
  const summary = [right, ks.right].filter(Boolean).join(' · ')
  blocks.push([Card('c-agents', rows, Header('h-agents', S('h-agents-m', AGENTS_GLYPH, 14, 14, 'subagents'), title, [T('h-agents-c', summary, { size: 'footnote', color: 'subtle' })]))])
}

// "2 running · 1 waiting": each count that is not zero, with what it counts.
const counts = (...xs: [number, string][]) => xs.filter(([n]) => n).map(([n, what]) => `${n} ${what}`).join(' · ')

const KIDS_SHOWN = 5
const KID_ORDER = { working: 0, waiting: 1, idle: 2 } as const
// One row per child session (its title, the child glyph, how long since it last moved) and a line under it: the
// tool it is on while it works, else the start of its last report.
function kidRows(cx: Cx, after: boolean): { rows: any[]; right: string } {
  const { kids, Box, S, Spin, StatusCircle, Item, Col, Flex, T, Age, Row, Button, act } = cx
  const rows: any[] = []
  if (!kids.length) return { rows, right: '' }
  const list = kids.map((k, i) => ({ k, i })).sort((a, b) => KID_ORDER[a.k.state] - KID_ORDER[b.k.state] || a.i - b.i).map(x => x.k)
  if (after) rows.push(Row('kd-gap', [Col('kd-gap-i', 2, null), T('kd-gap-t', 'Sessions', { size: 'footnote', color: 'subtle' })], { pad: 1, hover: false }))
  list.slice(0, KIDS_SHOWN).forEach((s, i) => {
    const k = `kd${i}`
    const mark = s.state === 'working' ? Spin(`${k}-sp`, agSpin(), 'working') : StatusCircle(`${k}-st`, s.state === 'waiting' ? 'pending' : 'success')
    const { detail, tone } = kidNow(s)
    rows.push(...Item(k, [
      Col(`${k}-m`, 2, mark),
      Flex(`${k}-f`, agentTitle({ Button, T }, k, plain(s.title), s.local ? act.openSession(s.local, plain(s.title)) : null, s.state === 'idle' ? 'subtle' : 'text')),
      <Box key={`${k}-g`} {...BOX.fixed}>{S(`${k}-gi`, CHILD_GLYPH, 14, 14, 'child session')}</Box>,
      s.at ? Age(`${k}-a`, ago(s.at)) : null,
    ], `${k}-d`, detail ? [Col(`${k}-di`, 2, null), Flex(`${k}-df`, T(`${k}-dt`, detail, { size: 'footnote', color: tone }))] : null))
  })
  if (list.length > KIDS_SHOWN) rows.push(Row('kd-more', [Col('kd-more-i', 2, null), T('kd-more-t', `+${list.length - KIDS_SHOWN} more`, { size: 'footnote', color: 'subtle' })], { pad: 1, hover: false }))
  const n = (st: SpKid['state']) => kids.filter(x => x.state === st).length
  const right = counts([n('working'), 'working'], [n('waiting'), 'wait for you']) || `${kids.length} ${kids.length === 1 ? 'session' : 'sessions'}`
  return { rows, right }
}
