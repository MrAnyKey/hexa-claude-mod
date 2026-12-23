import type { MrJob, MrSnapshot, MrTarget } from '../../../../../types'
import type { Reader } from '../../../../engine/exec'
import { pipelineOf } from '../github/api'

// Forgejo and Gitea have no CLI Hexa reads with: a request is read through the session's own forge MCP server, the one
// whose tools end in get_pull_request_by_index and get_commit_statuses (a team's server may prefix nothing else). Its
// answers say which host it serves; a server learnt to be on another host is not asked about this one.
export type ForgejoMcp = { server: string; pr: string; statuses: string }
export const FORGEJO_MCP_READS = ['get_pull_request_by_index', 'get_commit_statuses']

export function forgejoMcpsOf(tools: { name: string }[]): ForgejoMcp[] {
  const by = new Map<string, Partial<ForgejoMcp>>()
  for (const t of tools) {
    const m = /^mcp__(.+?)__(get_pull_request_by_index|get_commit_statuses)$/.exec(t.name)
    if (!m) continue
    const s = by.get(m[1]!) ?? { server: m[1]! }
    if (m[2] === 'get_pull_request_by_index') s.pr = m[2]
    else s.statuses = m[2]
    by.set(m[1]!, s)
  }
  return [...by.values()].filter((s): s is ForgejoMcp => !!s.pr && !!s.statuses)
}

// Which host each server answered for, as its links say.
const hostOf = new Map<string, string>()
export function forgejoMcpFor(servers: ForgejoMcp[], host: string): ForgejoMcp[] {
  const h = host.toLowerCase()
  return [...servers.filter(s => hostOf.get(s.server) === h), ...servers.filter(s => !hostOf.has(s.server))]
}

const answer = (res: any): any => {
  const text = ((res?.content ?? []) as any[]).map(c => c?.text ?? '').join('')
  if (res?.isError) throw new Error(text.slice(0, 200) || 'the forge MCP server said no')
  const v = res?.structuredContent ?? JSON.parse(text)
  return v?.Result ?? v
}

// A commit status, as a job: "workflow / job (event)" by its context; the newest per context counts.
const STATE: Record<string, string> = { success: 'success', warning: 'success', failure: 'failed', error: 'failed' }
export function statusJobs(statuses: any[], host: string): MrJob[] {
  const seen = new Set<string>()
  const out: MrJob[] = []
  const sorted = statuses.slice().sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
  for (const s of sorted) {
    const ctx = String(s.context ?? '')
    if (!ctx || seen.has(ctx)) continue
    seen.add(ctx)
    const st = String(s.state ?? '')
    const status = STATE[st] ?? (/running/i.test(String(s.description ?? '')) ? 'running' : 'pending')
    const cut = ctx.indexOf(' / ')
    const url = String(s.target_url ?? '')
    out.push({
      name: cut > 0 ? ctx.slice(cut + 3) : ctx,
      stage: cut > 0 ? ctx.slice(0, cut) : 'checks',
      status,
      allowFailure: false,
      url: url.startsWith('/') ? `https://${host}${url}` : url,
    })
  }
  return out.reverse()
}

export function forgejoSnapshot(pr: any, jobs: MrJob[]): MrSnapshot {
  const pipelineStatus = pipelineOf(jobs)
  const mergeStatus =
    (
      [
        [pr.draft || /^(wip|draft)\b/i.test(String(pr.title ?? '')), 'draft_status'],
        [pr.mergeable === false, 'conflict'],
        [pipelineStatus === 'failed', 'ci_must_pass'],
        [pipelineStatus === 'running' || pipelineStatus === 'pending', 'ci_still_running'],
        [pr.mergeable === true, 'mergeable'],
      ] as const
    ).find(([when]) => when)?.[1] ?? ''
  return {
    title: String(pr.title ?? ''),
    state: pr.merged ? 'merged' : pr.state === 'open' ? 'opened' : 'closed',
    ...(pr.merged_at ? { mergedAt: Date.parse(pr.merged_at) || undefined } : {}),
    url: String(pr.html_url ?? ''),
    mergeStatus,
    pipelineStatus,
    pipelineUrl: String(pr.html_url ?? ''),
    jobs,
    atlantis: null,
    threads: [],
    fetchedAt: Date.now(),
    updatedAt: Date.parse(pr.updated_at ?? '') || 0,
    branch: String(pr.head?.ref ?? ''),
    target: String(pr.base?.ref ?? ''),
    reviewers: ((pr.requested_reviewers ?? []) as any[]).map(r => String(r.login ?? '')).filter(Boolean),
  }
}

export async function forgejoMcpSnapshot(r: Reader, t: MrTarget, ctx?: { forgejoMcp?: ForgejoMcp[] }, prev?: MrSnapshot): Promise<MrSnapshot> {
  const [owner, repo] = t.project.split('/')
  let last: unknown = new Error('no forge MCP server for this host')
  for (const via of forgejoMcpFor(ctx?.forgejoMcp ?? [], t.host)) {
    try {
      const pr = answer(await r.mcp(via.server, via.pr, { owner, repo, index: Number(t.iid) }))
      const host = (() => {
        try {
          return new URL(String(pr.html_url ?? '')).hostname.toLowerCase()
        } catch {
          return ''
        }
      })()
      if (host) hostOf.set(via.server, host)
      if (host !== t.host.toLowerCase()) {
        last = new Error(`the forge MCP server answers for ${host || 'another host'}`)
        continue
      }
      const sha = String(pr.head?.sha ?? '')
      // An open request's checks; a merged or closed one's are history. Checks that could not be read keep the last
      // ones read, never "no checks".
      if (!sha || pr.state !== 'open') return forgejoSnapshot(pr, [])
      const st = await r.mcp(via.server, via.statuses, { owner, repo, sha, limit: 50 }).then(answer).catch(() => null)
      return forgejoSnapshot(pr, st ? statusJobs((st.statuses ?? []) as any[], t.host) : (prev?.jobs ?? []))
    } catch (err) {
      last = err
    }
  }
  throw last
}
