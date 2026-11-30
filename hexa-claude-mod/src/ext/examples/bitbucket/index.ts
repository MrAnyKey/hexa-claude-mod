import { SDK_VERSION } from '../../sdk'
import type { Ext, ForgeDef, Reader } from '../../sdk'

// A custom Hexa extension: Bitbucket Cloud. Its pull requests join Merge requests and Work in progress, with their
// state, approvals and checks; its links read as Bitbucket's; Status says whether its token works.
//
// It lives in ~/.hexa/extensions/bitbucket/ beside its settings: `config.json` holds the Atlassian account's email,
// and a file `token` holds an Atlassian API token with Bitbucket read scopes. Hexa reads the token from that file and
// sends it only to the hosts below (`hosts`), over https, as the Authorization header: the extension never sees it.
// Read-only: `r.http` sends GET alone.
//
// Hexa copies this folder's .ts files into its own ext/custom/bitbucket/ and imports `ext`. It never gets `$`: it reads
// through `r`, a Reader (`r.http` here); `ctx` is `{ dir, config }`, this folder and its config.json.

type Ctx = { dir: string; config: Record<string, any> }
type Request = { host: string; project: string; iid: number }

// Its mark from simple-icons (CC0).
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#2684FF" d="M.778 1.213a.768.768 0 00-.768.892l3.263 19.81c.084.5.515.868 1.022.873H19.95a.772.772 0 00.77-.646l3.27-20.03a.768.768 0 00-.768-.891zM14.52 15.53H9.522L8.17 8.466h7.561z"/></svg>'

const forge: ForgeDef = {
  id: 'bitbucket',
  request: /^https:\/\/(bitbucket\.org)\/([\w.-]+\/[\w.-]+)\/pull-requests\/(\d+)/,
  ofHost: host => /(^|\.)bitbucket\.org$/i.test(host),
  ref: '#',
  requestPath: 'pull-requests',
  commitPath: 'commits',
  readable: true,
  mark: 'Bitbucket',
  provider: { snapshot: (r, t, ctx) => snapshot(r, t, ctx) },
}

export const ext: Ext = {
  id: 'bitbucket',
  sdk: SDK_VERSION,
  label: 'Bitbucket',
  server: /bitbucket/i,
  shared: true,
  forge,
  // Where its reads may go: Bitbucket Cloud's API alone.
  hosts: ['api.bitbucket.org'],
  logos: { Bitbucket: LOGO },
  mcpBadge: tool => (/^mcp__[^_]*bitbucket/i.test(tool) ? 'Bitbucket' : undefined),
  // Its pages other than pull requests (those are requests): a repository, a pipeline, a commit.
  link: (u, parts) => (/(^|\.)bitbucket\.org$/i.test(u.hostname) && parts.length >= 2 ? { kind: 'Bitbucket', label: parts.slice(1, 4).join('/') } : null),
  status: (r, ctx) => status(r, ctx),
}

const STATE: Record<string, string> = { OPEN: 'opened', MERGED: 'merged', DECLINED: 'closed', SUPERSEDED: 'closed' }
const CHECK: Record<string, string> = { SUCCESSFUL: 'success', FAILED: 'failed', INPROGRESS: 'running', STOPPED: 'canceled' }

// One GET with the account's email and its token file, its JSON answer.
async function get(r: Reader, ctx: Ctx, url: string): Promise<any> {
  const email = String(ctx.config.email ?? '').trim()
  if (!email) throw new Error(`no email in ${ctx.dir}/config.json`)
  const res = await r.http(url, { auth: { basic: { user: email, secret: 'token' } } })
  if (res.status === 401 || res.status === 403) throw new Error('token refused')
  if (!res.ok) throw new Error(`Bitbucket ${res.status}`)
  return JSON.parse(res.text)
}

// The worst of the checks: failed, then running, then success.
function overall(states: string[]): string {
  if (!states.length) return ''
  if (states.includes('failed')) return 'failed'
  if (states.includes('running')) return 'running'
  return states.every(s => s === 'success') ? 'success' : 'canceled'
}

// What Hexa shows of one pull request.
export async function snapshot(rd: Reader, r: Request, ctx: Ctx) {
  const api = `https://api.bitbucket.org/2.0/repositories/${r.project}/pullrequests/${r.iid}`
  const pr = await get(rd, ctx, api)
  const st = await get(rd, ctx, `${api}/statuses?pagelen=50`).catch(() => ({ values: [] }))
  const jobs = ((st.values ?? []) as any[]).map(v => ({ name: String(v.name ?? v.key ?? ''), stage: 'checks', status: CHECK[String(v.state)] ?? 'canceled', allowFailure: false, url: String(v.url ?? '') }))
  const pipelineStatus = overall(jobs.map(j => j.status))
  const approvedBy = ((pr.participants ?? []) as any[]).filter(p => p.approved).map(p => String(p.user?.display_name ?? '')).filter(Boolean)
  const mergeStatus = pr.draft
    ? 'draft_status'
    : pipelineStatus === 'failed'
      ? 'ci_must_pass'
      : pipelineStatus === 'running'
        ? 'ci_still_running'
        : approvedBy.length
          ? 'mergeable'
          : 'not_approved'
  return {
    title: String(pr.title ?? ''),
    state: STATE[String(pr.state)] ?? 'opened',
    url: String(pr.links?.html?.href ?? `https://bitbucket.org/${r.project}/pull-requests/${r.iid}`),
    mergeStatus,
    pipelineStatus,
    pipelineUrl: String(pr.links?.html?.href ?? ''),
    jobs,
    atlantis: null,
    threads: [],
    fetchedAt: Date.now(),
    updatedAt: Date.parse(String(pr.updated_on ?? '')) || 0,
    branch: String(pr.source?.branch?.name ?? ''),
    target: String(pr.destination?.branch?.name ?? ''),
    reviewers: ((pr.reviewers ?? []) as any[]).map(x => String(x.display_name ?? '')).filter(Boolean),
    approvals: { required: 0, left: mergeStatus === 'not_approved' ? 1 : 0, by: approvedBy },
  }
}

// Its Status row: whether the email and token read Bitbucket.
export async function status(r: Reader, ctx: Ctx) {
  try {
    const me = await get(r, ctx, 'https://api.bitbucket.org/2.0/user')
    return { name: 'Bitbucket', ok: true, detail: `as ${String(me.display_name ?? me.nickname ?? 'you')}`, isProd: false }
  } catch (x: any) {
    return { name: 'Bitbucket', ok: false, detail: String(x?.message ?? x).slice(0, 80), isProd: false }
  }
}
