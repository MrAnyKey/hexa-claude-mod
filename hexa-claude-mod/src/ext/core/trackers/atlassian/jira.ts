import type { SpTicket } from '../../../../../types'
import { cacheGet, cachePut } from '../../../../account/cache'
import { MAX_TICKETS, NOT_KEYS } from '../../../../shared/constants'
import { mcpText, serverOf } from '../../../../shared/text'
import { readLinks, readTicketOrder, readTickets, updateTicketOrder, updateTickets } from '../../../../engine/state'
import { readerOf } from '../../../../engine/exec'

// The Atlassian MCP's tools Hexa reads with, and no other: a Reader made with this list refuses the rest.
export const ATLASSIAN_READS = ['getAccessibleAtlassianResources', 'getJiraIssue', 'atlassianUserInfo'] as const

export const atlassianServer = (tools: { name: string }[]) => serverOf(tools, 'getJiraIssue')

let mcpSite = ''
let mcpAskedAt = 0
const SITE_RETRY_MS = 5 * 60_000
// ↻ asks again at once: a miss may have been a sign-in that has since been renewed.
export function askSiteAgain() {
  mcpAskedAt = 0
}
// The Jira site: one this session linked to, else this account's cached one, else the first the Atlassian MCP reaches
// (the first *.atlassian.net address in its answer, whatever its format); a miss is asked again after a while.
async function jiraSite($: any): Promise<string> {
  const seen = (await readLinks($)).find(l => /\.atlassian\.net$/.test(new URL(l.url).hostname))
  if (seen) return new URL(seen.url).hostname
  if (mcpSite) return mcpSite
  const cached = await cacheGet($, 'jira', 'site')
  if (typeof cached?.v === 'string' && cached.v) return (mcpSite = cached.v)
  if (Date.now() - mcpAskedAt < SITE_RETRY_MS) return ''
  mcpAskedAt = Date.now()
  const server = atlassianServer(await $.tool.list())
  if (!server) return ''
  try {
    const res = await readerOf($, { mcp: ATLASSIAN_READS }).mcp(server, 'getAccessibleAtlassianResources', {})
    const site = siteIn(mcpText(res, ' '))
    if (site) {
      mcpSite = site
      await cachePut($, 'jira', 'site', site)
    }
    return site
  } catch {
    return ''
  }
}
export function siteIn(text: string): string {
  return text.match(/https?:\/\/([\w-]+\.atlassian\.net)/)?.[1] ?? ''
}

// Keys Jira said it doesn't have (a word shaped like a key in an MR title): never asked again this load. And the
// tickets being read now, so a slow answer isn't asked for again on top.
const unknown = new Set<string>()
const reading = new Set<string>()

export async function fetchTicket($: any, key: string) {
  if (reading.has(key) || unknown.has(key)) return
  reading.add(key)
  try {
    const [server, site] = await Promise.all([$.tool.list().then(atlassianServer), jiraSite($)])
    const base: SpTicket = {
      key, url: site ? `https://${site}/browse/${key}` : '', summary: '', status: '', category: '',
      assignee: '', error: '', fetchedAt: Date.now(),
    }
    let t = base
    if (!server || !site) {
      t = { ...base, error: !server ? 'Atlassian MCP not connected' : 'Jira site unknown' }
    } else {
      try {
        const res = await readerOf($, { mcp: ATLASSIAN_READS }).mcp(server, 'getJiraIssue', {
          cloudId: site, issueIdOrKey: key, fields: ['summary', 'status', 'assignee', 'issuetype'], responseContentFormat: 'markdown',
        })
        const text = mcpText(res)
        if (res.isError) throw new Error(text.slice(0, 120))
        const j = JSON.parse(text)
        const node = j?.issues?.nodes?.[0] ?? j
        const f = node?.fields ?? {}
        if (!f.summary) throw new Error('not found')
        t = {
          ...base,
          url: node.webUrl ?? base.url,
          summary: f.summary,
          status: f.status?.name ?? '',
          category: f.status?.statusCategory?.key ?? '',
          assignee: f.assignee?.displayName ?? 'unassigned',
          type: f.issuetype?.name ?? '',
        }
      } catch (err) {
        const msg = String((err as Error)?.message ?? err)
        // A key-shaped word that isn't a ticket: forget it rather than show an error row.
        if (/not found|does not exist|404/i.test(msg)) {
          unknown.add(key)
          await updateTicketOrder($, list => list.filter(k => k !== key))
          return
        }
        t = { ...base, error: msg.slice(0, 120) }
      }
    }
    // A refresh that failed keeps what was already known instead of blanking the row.
    if (t.error) {
      const prev = (await readTickets($))[key]
      if (prev?.summary) t = { ...prev, error: t.error, fetchedAt: Date.now() }
    }
    await updateTickets($, all => ({ ...all, [key]: t }))
    if (t.summary) await cachePut($, 'ticket', key, t)
  } finally {
    reading.delete(key)
  }
}

export async function addTickets($: any, keys: string[]) {
  const clean = [...new Set(keys)].filter(k => !NOT_KEYS.test(k) && !unknown.has(k))
  if (!clean.length) return
  const known = await readTicketOrder($)
  const fresh = clean.filter(k => !known.includes(k))
  await updateTicketOrder($, list => [...clean, ...list.filter(k => !clean.includes(k))].slice(0, MAX_TICKETS))
  for (const k of fresh) {
    const c = await cacheGet($, 'ticket', k)
    if (c) await updateTickets($, all => (all[k] ? all : { ...all, [k]: c.v }))
  }
  await Promise.all(fresh.map(k => fetchTicket($, k)))
}
