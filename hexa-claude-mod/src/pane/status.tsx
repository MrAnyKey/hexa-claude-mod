import { statusDebugPrompt } from '../shared/view'
import { LOOK } from './ui'
import type { SpAccess } from '../../types'
import { forgeOf } from '../ext/core/git/refs'
import type { Cx } from './context'
import { EXTS } from '../ext'
import { forgeById } from '../ext/core/git/forges'
import { hhmm } from '../ext/core/meet/meetings'

export function statusCard(cx: Cx) {
  const { Button, Text, acc, u, list, defaults, isOpen, Dot, Mark, Col, Flex, T, Row, Card, Header, blocks } = cx
  // The calendar, while the layout holds Meetings and a calendar connector is there: connected, or its last read
  // failed. Without the connector there is no row: a calendar is nothing a session must have.
  const cal = cx.world.calendar
  const calRow: SpAccess[] = cx.layout.tabs.some(t => t.cards.includes('meetings')) && cal.found
    ? [{ name: 'Calendar', ok: !((cal.failedAt ?? 0) > cal.at), detail: (cal.failedAt ?? 0) > cal.at ? `read failed ${hhmm(cal.failedAt!)}${cal.error ? ` · ${cal.error}` : ''}` : 'connected', isProd: false }]
    : []
  if (!acc.length && !calRow.length) return
  // A forge's CLI (glab, gh, an extension's) is one login for the whole machine: named, and checked, only where this
  // session works with that forge. Which CLI is whose, and whose connector a row is, the extensions say.
  const forges = new Set(list.map(forgeOf))
  const cliExt = (cli: string) => EXTS.find(e => e.cli === cli)
  const used = (cli: string) => { const x = cliExt(cli); return !!x && forges.has(x.id) }
  const CLIS = EXTS.flatMap(e => (e.cli ? [e.cli] : []))
  const CONNECTORS = new Set(EXTS.flatMap(e => (e.connector ? [e.connector.name] : [])))
  const loginOf = (cli: string) => {
    const a = acc.find(x => x.name === cli)
    return a?.ok && used(cli) ? a.detail.replace(/^as /, '@') : ''
  }
  const who = CLIS.map(loginOf).filter(Boolean).join(' · ')
  // Only what this session worked through: a connector it called, a forge CLI for requests it has.
  const watched = [...acc.filter(a => (CONNECTORS.has(a.name) && !!u[a.name]) || (CLIS.includes(a.name) && a.ok === false && used(a.name))), ...calRow]
  const down = watched.filter(a => a.ok === false)
  if (!watched.length && !who) return
  const stRow = (a: SpAccess) => {
    const name = a.name.replace(/ MCP$/, '')
    return Row(`st-${a.name}`, [
      Col(`st-${a.name}-m`, 2, Mark(`st-${a.name}-mk`, a.name === 'Calendar' ? 'Google Meet' : (cliExt(name) && forgeById(cliExt(name)!.id)?.mark) || name)),
      Col(`st-${a.name}-n`, 10, T(`st-${a.name}-t`, name, { weight: 'semibold' })),
      Flex(`st-${a.name}-f`, T(`st-${a.name}-s`, a.ok === false ? a.detail || 'down' : (() => { const x = EXTS.find(e => e.connector?.name === a.name && e.cli); return x ? loginOf(x.cli!) || 'connected' : 'connected' })(), { color: a.ok === false ? 'error' : 'inactive' })),
      // Down: a press hands Claude what Hexa saw, to find out why.
      a.ok === false ? (
        <Button key={`st-${a.name}-why`} plain hover={LOOK.noChip} onPress={(p: any) => cx.act.ask(`status-debug:${a.name}`, `Why is ${name} down`, statusDebugPrompt(name, a.detail))(p)}>
          {cx.term ? cx.Press('why ›') : <Text key={`st-${a.name}-wt`} size="footnote">why ›</Text>}
        </Button>
      ) : null,
      Dot(`st-${a.name}-d`, a.ok === false ? '#ef6a5f' : '#62c073'),
    ])
  }
  // A card like the others; its title row is the toggle. Closed by default, open by default while something is down (a
  // closed card draws no rows): what is down, and its why ›, shows unless the person closed it.
  defaults['card-st'] = down.length > 0
  const head = Header('h-st', Col('h-st-m', 2, Dot('h-st-d', down.length ? '#ef6a5f' : '#62c073')), 'Status', [
    T('h-st-s', down.length ? `${down.length} down` : `${watched.length > down.length ? `${watched.length - down.length} connected` : 'none connected'}${who ? ` · ${who}` : ''}`, { size: 'footnote', color: down.length ? 'error' : 'subtle' }),
  ])
  const rows: any[] = watched.map(stRow)
  blocks.push([Card('c-st', rows, head)])
}
