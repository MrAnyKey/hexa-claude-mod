import { updateAccess, updateLive, updateUsed } from '../engine/state'
import { extReader } from '../config/custom'
import type { SpAccess } from '../../types'
import { cachePut } from './cache'
import { mcpText } from '../shared/text'
import { EXTS, connectorsIn, mcpUseOf } from '../ext'
import { ATLASSIAN_READS, atlassianServer } from '../ext/core/trackers/atlassian/jira'
import { mcpReads, readerOf } from '../engine/exec'
import { CALENDAR_USE } from '../ext/core/meet/calendar'
import { hhmm } from '../ext/core/meet/meetings'

export function noteMcpUse($: any, tool: string) {
  // The calendar connector has no extension of its own: its use shows the Meetings card.
  const hit = mcpUseOf(tool) ?? (CALENDAR_USE.test(tool) ? 'calendar' : undefined)
  if (!hit) return Promise.resolve()
  return updateUsed($, u => (u[hit] && Date.now() - u[hit]! < 60_000 ? u : { ...u, [hit]: Date.now() }))
}
// Hexa's own reads count as use too: a card read through a connector (Jira tickets, an MR through GitLab MCP) puts it
// in Status, whether or not the session called it. A read that failed shows the connector down with what it said (and
// why ›) until one goes through again. Taken from engine/exec.ts's record on each tick: only the connectors' rows are
// written again then, the CLI logins (processes) are checked on checkAccess's own clock.
const failed = new Map<string, string>()
export async function takeMcpReads($: any) {
  if (!mcpReads.size) return
  const reads = [...mcpReads.entries()].sort((a, b) => a[1].at - b[1].at)
  mcpReads.clear()
  const used = new Set<string>()
  for (const [full, r] of reads) {
    // An extension's connector alone: Hexa's own calendar reads are no sign the session works with meetings.
    const name = mcpUseOf(full)
    if (!name) continue
    if (!used.has(name)) await noteMcpUse($, full)
    used.add(name)
    if (r.problem) failed.set(name, `read failed ${hhmm(r.at)} · ${r.problem}`.slice(0, 200))
    else failed.delete(name)
  }
  await writeRows($)
}

let cliRows: SpAccess[] = []
let present: string[] = []
let lastRows = ''
// Nothing is written before the first full check: the CLI rows and the connector list would be missing from it.
let checked = false
// The rows from the last CLI check and connector list, with what Hexa's reads said: written only when one changed (a
// write redraws the pane).
async function writeRows($: any) {
  if (!checked) return
  const out: SpAccess[] = [...cliRows]
  for (const name of present) out.push(failed.has(name) ? { name, ok: false, detail: failed.get(name)!, isProd: false } : { name, ok: true, detail: 'connected', isProd: false })
  // A connector Hexa read through that has since gone from the session: down too, not missing.
  for (const [name, detail] of failed) if (!present.includes(name)) out.push({ name, ok: false, detail, isProd: false })
  if (JSON.stringify(out) === lastRows) return
  lastRows = JSON.stringify(out)
  await updateAccess($, () => out)
  await cachePut($, 'access', 'list', out)
}

export async function checkAccess($: any) {
  const rows: SpAccess[] = []
  // Each extension's CLI login, in the registry's order, through a Reader made here (a custom one's with its folder).
  for (const e of EXTS) {
    if (!e.status) continue
    const row = await extReader($, e).then(({ r, ctx }) => e.status!(r, ctx)).catch(() => null)
    if (row) rows.push(row)
  }
  cliRows = rows
  checked = true
  const tools: { name: string }[] = await $.tool.list().catch(() => [])
  present = connectorsIn(tools.map(t => t.name))
  if (mcpReads.size) await takeMcpReads($)
  else await writeRows($)
}

// The signed-in Atlassian name (rows leave out what is yours), asked once the Atlassian MCP is there (it may connect
// after the session starts). The tool list is long (every tool with its description): looked at once a minute.
let meTried = false
let meLookedAt = 0
export async function fetchMe($: any) {
  if (meTried || Date.now() - meLookedAt < 60_000) return
  meLookedAt = Date.now()
  const server = atlassianServer(await $.tool.list())
  if (!server) return
  meTried = true
  const res = await readerOf($, { mcp: ATLASSIAN_READS }).mcp(server, 'atlassianUserInfo', {})
  if (res.isError) return
  try {
    const j = JSON.parse(mcpText(res))
    const me = String(j.name ?? j.displayName ?? '')
    await updateLive($, l => ({ ...l, me }))
  } catch {}
}
