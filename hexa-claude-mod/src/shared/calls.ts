import { bareRequestNumbersIn, cliRequestsIn, isService, mcpSays } from '../ext'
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
// `glab mr view 12` (or `gh pr view 12`) in a repository's folder names the request by number alone: its own answer
// says which one, so the request with that number in that answer is the one it acted on.
export function bareRequestNumbers(tool: string, input: any): string[] {
  return /^(Bash|PowerShell)$/.test(tool) ? bareRequestNumbersIn(shellSteps(String(input?.command ?? ''))) : []
}
export function requestsAnswered(numbers: string[], output: string): string {
  return urlsIn(output).filter(u => isPrUrl(u) && numbers.some(n => new RegExp(`/(merge_requests|pull|pulls)/${n}(?![0-9])`).test(u))).join(' ')
}

export const TRACK = 'mcp__hexa__track'
export const UNTRACK = 'mcp__hexa__untrack'
