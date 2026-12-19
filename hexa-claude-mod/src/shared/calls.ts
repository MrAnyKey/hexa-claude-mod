import { bareRequestNumbersIn, cliRequestsIn, isService, mcpRequestsByNumber, mcpSays } from '../ext'
import { isPrUrl } from '../ext/core/git/refs'
import { shellSteps } from './shell'
import { urlsIn } from './urls'

// What a tool call says the session works on, as pure rules: the transcript's reader and the live intake both use
// them, so they sit apart from both (a leaf: no state, no `$`).

// Only what the session works on comes in, and who says so decides what a text may add:
// - `person`: what the person typed: links, requests and ticket keys, taken whole;
// - `engine`: the engine's or the app's own record (a request a command opened, one the app linked): requests and
//   tickets;
// - `action`: a call that acts on a forge or a tracker (`glab mr view <mr>`, `gh pr merge`, a GitLab or GitHub MCP
//   call on a request, a Jira MCP call on a ticket): what that call names, built by `callSays`;
// - `service`: a call to a place people work in (Slack, Confluence, Datadog): links of that kind.
// Everything else (a tool's output, a page read with WebFetch, a file, another session's transcript, a brief for a
// subagent and its report, text in a heredoc or in quotes) adds nothing; the agent pins what it works on with `track`.
export type From = 'person' | 'engine' | 'action' | 'service'
// The requests and tickets a call names when it acts on a forge or a tracker, and the links a service call names.
export function callSays(tool: string, input: any): { text: string; from: From }[] {
  if (/^(Bash|PowerShell)$/.test(tool)) {
    const urls = cliRequestsIn(shellSteps(String(input?.command ?? '')))
    return urls.length ? [{ text: [...new Set(urls)].join(' '), from: 'action' }] : []
  }
  if (!tool.startsWith('mcp__')) return []
  const out = mcpSays(tool, input)
  if (isService(tool)) out.push({ text: JSON.stringify(input ?? {}), from: 'service' })
  return out
}
// `glab mr view 12` (or `gh pr view 12`) in a repository's folder names the request by number alone, and a request
// named without its host (`-R group/project`, a GitLab MCP's project and number, a forge MCP's owner, repo and index)
// as `group/project!12` (`!*` for a call that opens one): the call's own answer says which one, so the request with
// that number (in that project) in that answer is the one it acted on, on whatever host it lives.
export function bareRequestNumbers(tool: string, input: any): string[] {
  if (/^(Bash|PowerShell)$/.test(tool)) return bareRequestNumbersIn(shellSteps(String(input?.command ?? '')))
  return mcpRequestsByNumber(tool, input)
}
const namedOf = (numbers: string[]) =>
  numbers.map(k => (k.includes('!') ? { project: k.slice(0, k.lastIndexOf('!')), n: k.slice(k.lastIndexOf('!') + 1) } : { project: '', n: k }))
export function requestsAnswered(numbers: string[], output: string): string {
  const named = namedOf(numbers)
  // The URLs an answer gives as its own (`web_url`, `html_url`), not ones its text links to.
  const own = new Set([...output.matchAll(/(?:web_url|html_url)[\\"]*\s*:\s*[\\"]*(https?:\/\/[^"\\\s]+)/g)].map(m => m[1]))
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const said = (u: string, project: string, n: string) =>
    project === '~'
      ? own.has(u) && new RegExp(`/(merge_requests|pull|pulls)/${n === '*' ? '\\d+' : n}(?![0-9])`).test(u)
      : project
      ? new RegExp(`^https?://[^/?#]+(/[^?#]*)?/${esc(project)}/(-/)?(merge_requests|pull|pulls)/${n === '*' ? '\\d+' : n}(?=$|[/?#])`, 'i').test(u)
      : new RegExp(`/(merge_requests|pull|pulls)/${n === '*' ? '\\d+' : n}(?![0-9])`).test(u)
  const hits = urlsIn(output).filter(u => isPrUrl(u) && named.some(({ project, n }) => said(u, project, n)))
  return [...new Set(hits)].join(' ')
}

// What a forge MCP call's answer says of the request it acted on: its own link, title and state (`opened`, `merged`,
// `closed`) where the answer gives the request itself; a call that merges or closes one by its project and number
// says so by succeeding, with no link. Nothing from a call that failed. For a forge Hexa reads nothing from, this is
// all it knows of the request.
export type Answered = { url?: string; project?: string; iid?: number; title?: string; state?: string }
export function answeredRequests(tool: string, input: any, result: unknown, error = false): Answered[] {
  if (error || !tool.startsWith('mcp__')) return []
  const numbers = bareRequestNumbers(tool, input)
  if (!numbers.length) return []
  const text = textOf(result)
  const out: Answered[] = []
  for (const o of objectsIn(text)) {
    const url = String(o.html_url ?? o.web_url ?? '')
    if (!url || !requestsAnswered(numbers, `"html_url":"${url}"`)) continue
    const state = o.merged === true || o.merged_at || /^merged$/i.test(String(o.state ?? '')) ? 'merged' : /^(open|opened)$/i.test(String(o.state ?? '')) ? 'opened' : /^closed$/i.test(String(o.state ?? '')) ? 'closed' : undefined
    out.push({ url, ...(typeof o.title === 'string' ? { title: o.title } : {}), ...(state ? { state } : {}) })
  }
  if (out.length) return out
  // No request in the answer: a merge, a close or a reopen by project and number, said by succeeding.
  const own = tool.split('__').pop() ?? ''
  const update = /^update_(pull|merge)_?request$/i.test(own) ? String(input?.state ?? input?.state_event ?? '') : ''
  const state = /^merge_(pull|merge)_?request$/i.test(own) ? 'merged' : /^close/i.test(update) ? 'closed' : /^(open|reopen)/i.test(update) ? 'opened' : ''
  if (!state) return []
  // A short answer that says it failed (a server's error text); a long one is the request itself, its title and all.
  if (text.length < 400 && /\b(error|fail(ed|ure)?|not mergeable|cannot|can't|conflict|denied|forbidden|not found)\b/i.test(text)) return []
  return namedOf(numbers)
    .filter(({ project, n }) => project && project !== '~' && /^\d+$/.test(n))
    .map(({ project, n }) => ({ project, iid: Number(n), state }))
}
// An MCP answer's text: its text parts joined, or the value as it came.
function textOf(result: unknown): string {
  if (typeof result === 'string') return result
  const parts = Array.isArray(result) ? result : Array.isArray((result as any)?.content) ? (result as any).content : null
  if (parts) return parts.map((p: any) => (typeof p === 'string' ? p : typeof p?.text === 'string' ? p.text : '')).join('\n')
  try {
    return JSON.stringify(result ?? '')
  } catch {
    return ''
  }
}
// The objects a JSON answer holds, at any depth (a server's own wrapper such as `{"Result": {…}}` too).
function objectsIn(text: string): any[] {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return []
  }
  const out: any[] = []
  const walk = (x: unknown, d: number) => {
    if (d > 6 || !x || typeof x !== 'object') return
    if (Array.isArray(x)) return x.forEach(y => walk(y, d + 1))
    out.push(x)
    for (const y of Object.values(x)) walk(y, d + 1)
  }
  walk(v, 0)
  return out
}

export const TRACK = 'mcp__hexa__track'
export const UNTRACK = 'mcp__hexa__untrack'
