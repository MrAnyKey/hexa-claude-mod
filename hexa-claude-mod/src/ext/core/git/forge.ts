import type { Reader } from '../../reader'
import { firstLine } from '../../../shared/text'
import { isPrUrl } from './refs'
import { urlsIn } from '../../../shared/urls'
import type { Said } from '../../types'

// What a step of a forge CLI (glab, gh) names: a request's URL in its arguments, `mr|pr <n> -R repo` (a repo may lead
// with its host, `-R git.acme.io/group/project`, as both CLIs take it), and for glab
// `api projects/<group%2Fproject>/merge_requests/<n>/...` (a numeric project id names no path to show; the same
// request comes by its path or URL elsewhere).
export function cliRequestUrls(p: 'glab' | 'gh', args: string[]): string[] {
  const urls: string[] = []
  urls.push(...args.flatMap(a => urlsIn(a)).filter(isPrUrl))
  const val = (...f: string[]) => {
    const k = args.findIndex(a => f.includes(a))
    return k >= 0 ? args[k + 1] : args.find(a => f.some(x => a.startsWith(`${x}=`)))?.split('=')[1]
  }
  const n = args[0] === 'mr' || args[0] === 'pr' ? args.slice(2).find(a => /^\d+$/.test(a)) : undefined
  const given = val('-R', '--repo')
  const hostInRepo = given && /^[\w-]+(\.[\w-]+)+\//.test(given) ? given.split('/')[0] : undefined
  const repo = hostInRepo ? given!.slice(hostInRepo.length + 1) : given
  const host = val('--hostname') ?? hostInRepo ?? (p === 'gh' ? 'github.com' : 'gitlab.com')
  if (n && repo && repo.includes('/')) urls.push(p === 'gh' ? `https://${host}/${repo}/pull/${n}` : `https://${host}/${repo}/-/merge_requests/${n}`)
  for (const a of args) {
    const m = /projects\/([^/\s"']+)\/merge_requests\/(\d+)/.exec(a)
    const project = m ? decodeURIComponent(m[1]!) : ''
    if (m && p === 'glab' && project.includes('/')) urls.push(`https://${host}/${project}/-/merge_requests/${m[2]}`)
  }
  return urls
}

// A forge MCP call on a request: its URL in the input, or a project and a request number.
export function mcpRequestUrls(input: any, github: boolean): Said[] {
  const urls = urlsIn(JSON.stringify(input ?? {})).filter(isPrUrl)
  const project = String(input?.project_id ?? input?.projectId ?? input?.project ?? input?.repo ?? '')
  const iid = input?.merge_request_iid ?? input?.mergeRequestIid ?? input?.mr_iid ?? input?.pull_number ?? input?.pullNumber
  if (project.includes('/') && /^\d+$/.test(String(iid ?? ''))) urls.push(github ? `https://github.com/${project}/pull/${iid}` : `https://gitlab.com/${project}/-/merge_requests/${iid}`)
  return urls.length ? [{ text: urls.join(' '), from: 'action' }] : []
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
