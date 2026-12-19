import type { ShellStep } from '../shared/shell'
import { atlassian } from './core/trackers/atlassian/ext'
import { aws } from './core/cloud/aws'
import { creative } from './core/creative/ext'
import { datadog } from './core/observability/datadog'
import { git } from './core/git/git'
import { github } from './core/git/github/ext'
import { gitlab } from './core/git/gitlab/ext'
import { kube } from './core/cloud/kube'
import { argocd, others, runtimes } from './core/other/more'
import { google } from './core/docs/google'
import { slack } from './core/chats/slack/ext'
import type { Ext, Risk, Said, StepArgs } from './types'
import { CUSTOM } from './custom/index'
import { addForge } from './core/git/forges'
import { mcpPullsByNumber } from './core/git/forge'

export type { Ext, Risk, Said, StepArgs } from './types'

// Every service Hexa knows, one extension each. The order decides where two could answer: the first one that does wins
// (a command that runs git and aws shows the Git badge), and the Status card lists connectors in this order. A new
// service: a file in ext/core/<category>/ with its `Ext` and a line here.
export const EXTS: Ext[] = [creative, atlassian, gitlab, github, slack, datadog, git, aws, kube, google, argocd, runtimes, others, ...CUSTOM]
// The person's own extensions (ext/custom, from ~/.hexa/extensions): after Hexa's, so Hexa's rules answer first; their
// forges join FORGES and their logos LOGOS.
for (const e of CUSTOM) if (e.forge) addForge(e.forge)
export const CUSTOM_IDS = new Set(CUSTOM.map(e => e.id))

const first = <T>(f: (e: Ext) => T | null | undefined): T | undefined => {
  for (const e of EXTS) {
    const v = f(e)
    if (v != null) return v
  }
  return undefined
}

// ---------- links

// What a URL is: the first extension that knows its host, else its host and path.
export function linkKind(url: string): { kind: string; label: string; ext?: Ext } {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return { kind: 'Other', label: url.slice(0, 60) }
  }
  const parts = u.pathname.split('/').filter(Boolean)
  for (const e of EXTS) {
    const k = e.link?.(u, parts)
    if (k) return { ...k, ext: e }
  }
  return { kind: 'Other', label: `${u.hostname}${parts.length ? '/' + parts.slice(-2).join('/') : ''}` }
}
// The link kinds a service call may add: places people work in, not code hosts or trackers (those come by their own
// rules).
export const SERVICE_KINDS = new Set(EXTS.flatMap(e => e.serviceKinds ?? []))
export function keptFromService(url: string): boolean {
  const k = linkKind(url)
  return SERVICE_KINDS.has(k.kind) && (k.ext?.keepFromService?.(url) ?? true)
}

// ---------- MCP tools

const serverOfTool = (tool: string) => tool.split('__')[1] ?? ''
// A call to a place people work in: its answer may name the threads and pages the session works in.
export const isService = (tool: string) => tool.startsWith('mcp__') && EXTS.some(e => e.service?.test(tool))
// Which connector a call used (the Status card lists only those this session called).
export const mcpUseOf = (tool: string) => (tool.startsWith('mcp__') ? EXTS.find(e => e.uses?.test(tool))?.connector?.name : undefined)
// The connectors among the tools the session has, in the registry's order.
export const connectorsIn = (names: string[]) =>
  EXTS.filter(e => e.connector && names.some(n => n.startsWith('mcp__') && e.connector!.sign.test(n))).map(e => e.connector!.name)
// What an MCP call says the session works on: the first extension that owns the call.
// A call whose answer is applied once the read-back has written what it found: a document's, a meeting's, and a forge
// MCP call on one request (its title and state).
export const mcpNotes = (tool: string, input: any): boolean =>
  tool.startsWith('mcp__') && (EXTS.some(e => e.notes?.(tool, input)) || mcpPullsByNumber(tool, input).length > 0)
export const mcpSays = (tool: string, input: any): Said[] => (tool.startsWith('mcp__') ? (first(e => e.says?.(tool, input)) ?? []) : [])

// MCP tools that write to a place others share: a message, an issue, a request or a page. Read tools are fine; the
// tool's own name (after the server) starts with a verb or has one after an underscore: `slack_send_message`,
// `deleteJiraIssue`. Claude's own tools (plans, sessions, this pane) write to nothing anyone shares.
const MCP_WRITE = /(^|_)(send|post|create|update|edit|delete|remove|merge|close|reopen|transition|add|assign|publish|comment|reply|push|upload|move|archive|trash|approve|resolve)(?=[A-Z_]|$)/
const MCP_RED = /(^|_)(delete|remove|trash|purge)(?=[A-Z_]|$)/
export function mcpRisk(tool: string, input: any, short: (t: string) => string): Risk | null {
  if (!tool.startsWith('mcp__')) return null
  const server = serverOfTool(tool)
  const own = tool.split('__').pop() ?? ''
  if (!EXTS.some(e => e.shared && e.server?.test(server)) || !MCP_WRITE.test(own)) return null
  const label = EXTS.find(e => e.label && e.server?.test(server))?.label ?? server
  return { level: MCP_RED.test(own) ? 'red' : 'amber', label: `${label}: ${own.replace(/_/g, ' ')}`, detail: short(JSON.stringify(input ?? {})) }
}

// ---------- shell

// The requests a forge CLI's steps name (`glab mr view 12 -R group/project`, `gh pr view 7 -R owner/repo`).
export function cliRequestsIn(steps: ShellStep[]): string[] {
  const urls: string[] = []
  for (const { prog, words, env } of steps) {
    const e = EXTS.find(x => x.cli && x.cli === prog)
    if (e?.cliRequests) urls.push(...e.cliRequests(words.slice(1), env))
  }
  return urls
}
// `glab mr view 12` (or `gh pr view 12`) in a repository's folder names the request by number alone; a request whose
// host the step does not name (`glab mr view 12 -R group/project`), as `group/project!12`.
export function bareRequestNumbersIn(steps: ShellStep[]): string[] {
  const out: string[] = []
  for (const { prog, words, env } of steps) {
    const e = EXTS.find(x => x.cli && x.cli === prog)
    const args = words.slice(1)
    if (e?.requestCmd && args[0] === e.requestCmd) {
      const n = args.slice(2).find(a => /^\d+$/.test(a))
      if (n && !args.some(a => a === '-R' || a === '--repo' || a.startsWith('--repo='))) out.push(n)
    }
    if (e?.cliRequestsByNumber) out.push(...e.cliRequestsByNumber(args, env))
  }
  return out
}
// The requests an MCP call names by project and number alone, as `group/project!12`: an extension's, and any forge MCP
// server's request by what its tool does, whatever the server is called.
export const mcpRequestsByNumber = (tool: string, input: any): string[] =>
  tool.startsWith('mcp__') ? [...new Set([...(first(e => e.saysByNumber?.(tool, input)) ?? []), ...mcpPullsByNumber(tool, input)])] : []
export const extStepRisk = (prog: string, s: StepArgs): Risk | null => first(e => e.risk?.(prog, s)) ?? null

export const mcpBadge = (tool: string) => first(e => e.mcpBadge?.(tool))
export const shellBadge = (steps: ShellStep[]) => first(e => e.shellBadge?.(steps))

export const EXT_LOGOS: Record<string, string> = Object.assign({}, ...EXTS.map(e => e.logos ?? {}))
