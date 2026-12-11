import { updateAccess, updateLive, updateUsed } from '../engine/state'
import { extReader } from '../config/custom'
import type { SpAccess } from '../../types'
import { cachePut } from './cache'
import { mcpText } from '../shared/text'
import { EXTS, connectorsIn, mcpUseOf } from '../ext'
import { ATLASSIAN_READS, atlassianServer } from '../ext/core/trackers/atlassian/jira'
import { readerOf } from '../engine/exec'
import { CALENDAR_USE } from '../ext/core/meet/calendar'

export function noteMcpUse($: any, tool: string) {
  // The calendar connector has no extension of its own: its use shows the Meetings card.
  const hit = mcpUseOf(tool) ?? (CALENDAR_USE.test(tool) ? 'calendar' : undefined)
  if (!hit) return Promise.resolve()
  return updateUsed($, u => (u[hit] && Date.now() - u[hit]! < 60_000 ? u : { ...u, [hit]: Date.now() }))
}

let lastRows = ''
export async function checkAccess($: any) {
  const out: SpAccess[] = []

  // Each extension's CLI login, in the registry's order, through a Reader made here (a custom one's with its folder).
  for (const e of EXTS) {
    if (!e.status) continue
    const row = await extReader($, e).then(({ r, ctx }) => e.status!(r, ctx)).catch(() => null)
    if (row) out.push(row)
  }

  const tools: { name: string }[] = await $.tool.list().catch(() => [])
  for (const name of connectorsIn(tools.map(t => t.name))) out.push({ name, ok: true, detail: 'connected', isProd: false })

  // Written (and cached) only when a row changed: a write redraws the pane.
  if (JSON.stringify(out) === lastRows) return
  lastRows = JSON.stringify(out)
  await updateAccess($, () => out)
  await cachePut($, 'access', 'list', out)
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
