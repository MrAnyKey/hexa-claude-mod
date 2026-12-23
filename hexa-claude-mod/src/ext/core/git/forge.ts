import type { Reader } from '../../reader'
import { firstLine } from '../../../shared/text'
import { isPrUrl } from './refs'
import { urlsIn } from '../../../shared/urls'
import type { Said } from '../../types'

// A host as a CLI takes it: `git.acme.io`, or a URL to it.
const hostOf = (h: string | undefined) => (h ? h.replace(/^\w+:\/\//, '').split('/')[0] || undefined : undefined)

// The requests a step of a forge CLI (glab, gh) names: a request's URL in its arguments, `mr|pr <n> -R repo` (a repo may
// lead with its host, `-R git.acme.io/group/project`, or be its URL, as both CLIs take it), and for glab
// `api projects/<group%2Fproject>/merge_requests/<n>/...` (a numeric project id names no path to show; the same
// request comes by its path or URL elsewhere). The host is the one the step names (`--hostname`, the repo's, or
// GITLAB_HOST / GH_HOST set for it); gh's is github.com when none is. Where glab's host is not named, its own settings
// choose one Hexa cannot see: `known` holds the URLs it can write, `byNumber` the rest as `group/project!12`, to be
// found in the command's answer.
function cliRequests(p: 'glab' | 'gh', args: string[], env: Record<string, string>) {
  const known: string[] = args.flatMap(a => urlsIn(a)).filter(isPrUrl)
  const byNumber: string[] = []
  const val = (...f: string[]) => {
    const k = args.findIndex(a => f.includes(a))
    return k >= 0 ? args[k + 1] : args.find(a => f.some(x => a.startsWith(`${x}=`)))?.split('=')[1]
  }
  const n = args[0] === 'mr' || args[0] === 'pr' ? args.slice(2).find(a => /^\d+$/.test(a)) : undefined
  const given = val('-R', '--repo')?.replace(/^\w+:\/\//, '').replace(/\.git$/, '')
  const hostInRepo = given && /^[\w-]+(\.[\w-]+)+\//.test(given) ? given.split('/')[0] : undefined
  const repo = hostInRepo ? given!.slice(hostInRepo.length + 1) : given
  const host = hostOf(val('--hostname')) ?? hostInRepo ?? hostOf(env[p === 'gh' ? 'GH_HOST' : 'GITLAB_HOST']) ?? (p === 'gh' ? 'github.com' : undefined)
  const add = (project: string, num: string) => {
    if (host) known.push(p === 'gh' ? `https://${host}/${project}/pull/${num}` : `https://${host}/${project}/-/merge_requests/${num}`)
    else byNumber.push(`${project}!${num}`)
  }
  if (n && repo && repo.includes('/')) add(repo, n)
  for (const a of args) {
    const m = /projects\/([^/\s"']+)\/merge_requests\/(\d+)/.exec(a)
    const project = m ? decodeURIComponent(m[1]!) : ''
    if (m && p === 'glab' && project.includes('/')) add(project, m[2]!)
  }
  return { known, byNumber }
}
export const cliRequestUrls = (p: 'glab' | 'gh', args: string[], env: Record<string, string> = {}) => cliRequests(p, args, env).known
export const cliRequestsByNumber = (p: 'glab' | 'gh', args: string[], env: Record<string, string> = {}) => cliRequests(p, args, env).byNumber

// A forge MCP call on a request: its URL in the input, or a project and a request number. The number makes a URL only
// where the tool says its host (GitHub's, or a gitlab.com connector's `…gitlab_com…` tools); any other GitLab MCP may
// serve any host, so its request is found by number in its answer (`mcpRequestsByNumber`).
const mcpTarget = (input: any) => {
  const project = String(input?.project_id ?? input?.projectId ?? input?.project ?? input?.repo ?? '')
  const iid = input?.merge_request_iid ?? input?.mergeRequestIid ?? input?.mr_iid ?? input?.pull_number ?? input?.pullNumber
  return project.includes('/') && /^\d+$/.test(String(iid ?? '')) ? { project, iid: String(iid) } : null
}
export function mcpRequestUrls(tool: string, input: any, github: boolean): Said[] {
  const urls = urlsIn(JSON.stringify(input ?? {})).filter(isPrUrl)
  const t = mcpTarget(input)
  if (t && github) urls.push(`https://github.com/${t.project}/pull/${t.iid}`)
  else if (t && /gitlab_com/i.test(tool)) urls.push(`https://gitlab.com/${t.project}/-/merge_requests/${t.iid}`)
  return urls.length ? [{ text: urls.join(' '), from: 'action' }] : []
}
export function mcpRequestsByNumber(tool: string, input: any): string[] {
  const t = mcpTarget(input)
  return t && !/gitlab_com/i.test(tool) && !urlsIn(JSON.stringify(input ?? {})).some(isPrUrl) ? [`${t.project}!${t.iid}`] : []
}

// Any forge MCP server's call on one request, whatever the server is called (GitLab, GitHub, Forgejo, a team's own):
// told by what the tool does (`…pull_request…`, `…merge_request…`) and what it names. Its project is a path
// (`owner` + `repo`, `project_id`, `project`) or a GitLab project's numeric id; its number one of the names forges
// give it; one that opens a request (`create_pull_request`, `create_merge_request`) has none yet. As `group/proj!7`
// (`!*` for one being opened), or `~!7` where the project is a numeric id: its answer names the request, on its own
// host (for a numeric id, only the URL the answer gives as its own, not one its description links to).
const NUMBER_KEYS = ['index', 'pull_number', 'pullNumber', 'merge_request_iid', 'mergeRequestIid', 'mr_iid', 'iid', 'number']
export function mcpPullsByNumber(tool: string, input: any): string[] {
  const own = tool.split('__').pop() ?? ''
  if (!/(pull|merge)_?requests?(?![a-z])/i.test(own) || /^(list|search)/i.test(own) || /_(review|comment|note|discussion)s?(_|$)/i.test(own)) return []
  // A tool that says its host (a gitlab.com connector's) names its request itself.
  if (/gitlab_com/i.test(tool)) return []
  const name = (v: unknown) => (typeof v === 'string' && /^[\w.-]+$/.test(v) ? v : '')
  const owner = name(input?.owner)
  const raw = String(input?.project_id ?? input?.projectId ?? input?.project ?? (owner ? '' : input?.repo) ?? '')
  const path = /%2f/i.test(raw) ? raw.replace(/%2f/gi, '/') : raw
  const project = owner && name(input?.repo) ? `${owner}/${input.repo}` : /^[\w.-]+(\/[\w.-]+)+$/.test(path) ? path : ''
  const numeric = !project && /^\d+$/.test(path)
  if (!project && !numeric) return []
  const n = String(NUMBER_KEYS.map(k => input?.[k]).find(v => v != null && v !== '') ?? '')
  const of = project || '~'
  if (/^\d+$/.test(n)) return [`${of}!${n}`]
  return /^create_(pull|merge)_?request$/i.test(own) ? [`${of}!*`] : []
}

// A forge CLI's login, for the Status card; none where `optional` and the CLI is not installed.
export async function cliLogin(r: Reader, cli: 'glab' | 'gh', host: string, who: RegExp, optional = false) {
  const ran = await r.run([cli, 'auth', 'status', '--hostname', host])
  if (optional && ran.exitCode === 127) return null
  const as = (ran.stdout + ran.stderr).match(who)?.[1]
  return { name: cli, ok: ran.exitCode === 0, detail: as ? `as ${as}` : cliProblem(ran.exitCode, firstLine(ran.stderr || ran.stdout)), isProd: false }
}

// A CLI's failure as a person reads it in Status: "not installed" for a program that is not there, else its own words
// without the engine's wording around them ("hexa: $.process.run(glab) failed to start: …").
export function cliProblem(exitCode: number, line: string): string {
  if (exitCode === 127 || /ENOENT|not found in \$PATH|Executable not found/i.test(line)) return 'not installed (not on PATH)'
  return line.replace(/^hexa:\s*\$\.process\.run\([^)]*\)\s*(failed to start:\s*)?/i, '').trim() || `exit ${exitCode}`
}
