import type { MrAtlantis, MrJob, MrSnapshot, MrTarget, MrThread } from '../../../../../types'
import { ACTIVE } from '../../../../shared/constants'
import type { Reader } from '../../../../engine/exec'

// GitLab's data: a merge request's snapshot (pipeline, jobs, threads, approvals, Atlantis), a commit's pipeline,
// read through glab (GET only).

type Note = { body: string; created_at: string; author?: { username?: string; bot?: boolean } }

function parseAtlantis(notes: Note[]): MrAtlantis | null {
  const byDate = (a: Note, b: Note) => a.created_at.localeCompare(b.created_at)
  // Atlantis marks replaced runs "Superseded"; only the live one counts.
  const ran = notes
    .filter(n => /atlantis/i.test(n.author?.username ?? '') && /^Ran (Plan|Apply|Policy Check)/m.test(n.body))
    .filter(n => !n.body.startsWith('<!--- +-Superseded'))
    .sort(byDate)
  const last = ran[ran.length - 1]
  if (!last) return null
  let a = 0
  let c = 0
  let d = 0
  const counts = /Plan: (\d+) to add, (\d+) to change, (\d+) to destroy|Resources: (\d+) added, (\d+) changed, (\d+) destroyed/g
  for (const m of last.body.matchAll(counts)) {
    a += Number(m[1] ?? m[4])
    c += Number(m[2] ?? m[5])
    d += Number(m[3] ?? m[6])
  }
  const failed = /Plan Error|Plan Failed|Apply Error|Apply Failed|\*\*Error\*\*/i.test(last.body)
  const applied = /^Ran Apply/m.test(last.body)
  const status = failed ? 'failed' : applied ? 'applied' : a + c + d === 0 ? 'no changes' : 'planned'
  // A failed run is summed up by its error line; otherwise the first line.
  const lines = last.body.split('\n').map(l => l.trim()).filter(Boolean)
  const head = (failed ? lines.find(l => /Error:/.test(l)) : undefined) ?? lines[0] ?? ''
  // A bot's note (a bot account, or a username with "bot") carries a risk summary after each plan: "**Overall: 🟢 Low** · ..."
  const summary = notes
    .filter(n => (n.author?.bot === true || /bot/i.test(n.author?.username ?? '')) && /Overall:/.test(n.body))
    .sort(byDate)
    .pop()
  const risk = summary?.body.match(/Overall:\s*([^*·\n]+)/)?.[1]?.trim() ?? ''
  return { status, add: a, change: c, destroy: d, risk, note: head.replace(/[#*`]/g, '').trim().slice(0, 80) }
}

// GitLab's failure reasons, and what to do about each, in its own words: written on the job (MrJob.hint).
const GL_HOW: Record<string, string> = {
  script_failure: 'the job script failed · read the log',
  runner_system_failure: 'runner error · retry the job',
  stuck_or_timeout_failure: 'stuck or timed out · retry, or check runners',
  job_execution_timeout: 'hit the job timeout · speed it up or raise the timeout',
  missing_dependency_failure: 'an artifact from an earlier job is missing · rerun that job',
  api_failure: 'GitLab API error · retry',
  scheduler_failure: 'could not be scheduled · retry',
  runner_unsupported: 'no runner supports it · check tags',
  unmet_prerequisites: 'prerequisites not met · check the environment',
  unknown_failure: 'unknown cause · read the log',
}
export const glHint = (status: string, reason?: string) =>
  status === 'failed' && reason ? GL_HOW[reason] : status === 'manual' ? 'manual · start it in GitLab when ready' : undefined
export const glJob = (j: any): MrJob => {
  const hint = glHint(String(j.status), j.failure_reason ? String(j.failure_reason) : undefined)
  return { name: j.name, stage: j.stage, status: j.status, allowFailure: !!j.allow_failure, url: j.web_url, ...(j.failure_reason ? { reason: String(j.failure_reason) } : {}), ...(hint ? { hint } : {}) }
}

async function jobsOf(r: Reader, host: string, p: string, pipeline: number): Promise<MrJob[]> {
  return ((await r.get('glab', host, `${p}/pipelines/${pipeline}/jobs?per_page=100`)) as any[]).sort((x, y) => x.id - y.id).map(glJob)
}

// The MR alone is read every time; its jobs, threads, approvals and statuses only when the MR or its head pipeline
// moved, while anything runs, or every FULL_MS (an approval or a bot's note need not move `updated_at`). One call in
// place of five for an MR that waits.
const FULL_MS = 5 * 60_000
const running = (s: MrSnapshot) => ACTIVE.test(s.pipelineStatus) || s.jobs.some(j => ACTIVE.test(j.status)) || (!!s.post && (ACTIVE.test(s.post.status) || s.post.jobs.some(j => ACTIVE.test(j.status))))

// Hosts glab failed on, and until when it is not tried again there.
const GLAB_DOWN = new Map<string, number>()
const GLAB_RETRY_MS = 10 * 60_000

// glab first: it reads more (commit statuses, the pipeline after a merge). Where it cannot (not installed, not logged in to
// the host), the GitLab MCP server the session has; a request glab says is gone stays gone.
export async function gitlabSnapshot(r: Reader, t: MrTarget, ctx?: unknown, prev?: MrSnapshot): Promise<MrSnapshot> {
  const via = (ctx as { gitlabMcp?: GitlabMcp } | undefined)?.gitlabMcp
  // A host glab could not read a moment ago goes straight to the MCP server (no failing glab call on every poll).
  if (via && (GLAB_DOWN.get(t.host) ?? 0) > Date.now())
    return gitlabMcpSnapshot(r, t, via).catch(e => {
      throw new Error(`glab: failed on ${t.host} a moment ago, tried again later · GitLab MCP: ${String(e?.message ?? e).slice(0, 120)}`)
    })
  try {
    return await glabSnapshot(r, t, prev)
  } catch (err) {
    if (!via || /\b404\b/.test(String((err as Error)?.message ?? err))) throw err
    GLAB_DOWN.set(t.host, Date.now() + GLAB_RETRY_MS)
    return await gitlabMcpSnapshot(r, t, via).catch(e => {
      throw new Error(`glab: ${String((err as Error)?.message ?? err).slice(0, 120)} · GitLab MCP: ${String(e?.message ?? e).slice(0, 120)}`)
    })
  }
}

async function glabSnapshot(r: Reader, t: MrTarget, prev?: MrSnapshot): Promise<MrSnapshot> {
  const p = `projects/${encodeURIComponent(t.project)}`
  const get = (endpoint: string): Promise<any> => r.get('glab', t.host, endpoint)
  const mr = await get(`${p}/merge_requests/${t.iid}`)
  const pipe = mr.head_pipeline
  const seen = [mr.updated_at, mr.state, mr.detailed_merge_status ?? mr.merge_status, pipe?.id, pipe?.status, pipe?.updated_at].join('|')
  const now = Date.now()
  // A merged MR whose deploy pipeline is not found yet is read in full: that pipeline moves nothing on the MR.
  if (prev && prev.seen === seen && now - (prev.fullAt ?? 0) < FULL_MS && !running(prev) && !(mr.state === 'merged' && !prev.post))
    return { ...prev, title: mr.title, fetchedAt: now }
  const [jobs, discussions, appr, statusesRaw] = await Promise.all([
    pipe ? jobsOf(r, t.host, p, pipe.id) : Promise.resolve([] as MrJob[]),
    get(`${p}/merge_requests/${t.iid}/discussions?per_page=100`),
    get(`${p}/merge_requests/${t.iid}/approvals`).catch(() => null),
    // Statuses other tools set on the commit (atlantis/plan, atlantis/apply, a review bot): they hold the
    // pipeline open, so they show among its jobs.
    mr.sha ? get(`${p}/repository/commits/${mr.sha}/statuses?per_page=100`).catch(() => []) : Promise.resolve([]),
  ])
  const names = new Set(jobs.map(j => j.name))
  const latest = new Map<string, any>()
  for (const st of statusesRaw as any[]) if (!names.has(st.name) && (!latest.has(st.name) || st.id > latest.get(st.name).id)) latest.set(st.name, st)
  for (const st of latest.values())
    jobs.push({ name: String(st.name), stage: 'external', status: String(st.status), allowFailure: !!st.allow_failure, url: String(st.target_url ?? mr.web_url) })
  const notes = (discussions as any[]).flatMap(dd => dd.notes ?? [])
  const threads: MrThread[] = (discussions as any[])
    // Open while any note that can be resolved is not; GitLab's own lines in a thread ("changed this line") can't be,
    // and never keep it open.
    .filter(dd => dd.notes?.[0]?.resolvable && !dd.notes.filter((n: any) => n.resolvable).every((n: any) => n.resolved))
    .map(dd => {
      const n = dd.notes[0]
      const author = n.author?.username ?? '?'
      return {
        author,
        isBot: !!n.author?.bot || /bot|duo|baz|atlantis/i.test(author),
        text: String(n.body ?? '').replace(/\s+/g, ' ').slice(0, 90),
        url: `${mr.web_url}#note_${n.id}`,
        // Someone answered it already; it waits only to be resolved.
        // (a bot may write after the answer, saying a commit addressed it; GitLab's own lines don't count).
        replied: (dd.notes as any[]).slice(1).some(m => !m.system && m.author?.username !== author),
      }
    })
  // Merged: the pipeline its merge commit started on the target branch, followed like any other.
  let post: MrSnapshot['post']
  const mergeSha = mr.state === 'merged' ? String(mr.merge_commit_sha ?? mr.squash_commit_sha ?? '') : ''
  if (mergeSha) {
    const pipes = (await get(`${p}/pipelines?sha=${mergeSha}&per_page=5`).catch(() => [])) as any[]
    // The target branch's own pipeline, not one under a hidden ref (refs/workloads/..., merge trains).
    const pp = pipes.filter(x => String(x.ref ?? '') === String(mr.target_branch ?? '')).sort((x, y) => y.id - x.id)[0]
    if (pp)
      post = {
        sha: mergeSha.slice(0, 8),
        ref: String(pp.ref ?? mr.target_branch ?? ''),
        status: String(pp.status ?? ''),
        url: String(pp.web_url ?? ''),
        jobs: await jobsOf(r, t.host, p, pp.id).catch(() => []),
        updatedAt: Date.parse(pp.updated_at ?? '') || Date.now(),
      }
  }
  return {
    ...(mr.merged_at ? { mergedAt: Date.parse(mr.merged_at) || undefined } : {}),
    ...(post ? { post } : {}),
    title: mr.title,
    state: mr.state,
    url: mr.web_url,
    mergeStatus: mr.detailed_merge_status ?? mr.merge_status ?? '',
    pipelineStatus: pipe?.status ?? 'none',
    pipelineUrl: pipe?.web_url ?? '',
    jobs,
    atlantis: parseAtlantis(notes.filter((n: any) => !n.system)),
    threads,
    fetchedAt: Date.now(),
    updatedAt: Math.max(Date.parse(pipe?.updated_at ?? '') || 0, Date.parse(mr.updated_at ?? '') || 0),
    branch: String(mr.source_branch ?? ''),
    target: String(mr.target_branch ?? ''),
    threadsTotal: (discussions as any[]).filter(dd => dd.notes?.[0]?.resolvable).length,
    seen,
    fullAt: now,
    reviewers: ((mr.reviewers ?? []) as any[]).map(r => String(r.name ?? r.username ?? '')).filter(Boolean),
    ...(appr && {
      approvals: {
        required: Number(appr.approvals_required ?? 0),
        left: Number(appr.approvals_left ?? 0),
        by: ((appr.approved_by ?? []) as any[]).map(a => String(a.user?.username ?? '')).filter(Boolean),
      },
    }),
  }
}

export async function gitlabCommit(r: Reader, t: { host: string; project: string }, sha: string) {
  const p = `projects/${encodeURIComponent(t.project)}`
  const c = await r.get('glab', t.host, `${p}/repository/commits/${sha}`)
  const pipe = c.last_pipeline
  const jobs = pipe ? await jobsOf(r, t.host, p, pipe.id) : []
  return { sha: String(c.short_id ?? sha), title: String(c.title ?? ''), url: String(c.web_url ?? ''), status: pipe?.status ?? 'none', pipelineUrl: pipe?.web_url ?? '', jobs }
}

// GitLab's own MCP server, for a host glab cannot read (not installed, or not logged in there). Its merge request
// comes in one call with its pipelines, approvals and discussions (GraphQL-shaped: camelCase, `nodes`, gid ids), its
// pipeline's jobs in a second (REST-shaped). It has no commit statuses and no pipeline after a merge.
export type GitlabMcp = { server: string; mr: string; pipeline: string }
export const GITLAB_MCP_READS = ['get_merge_request', 'get_pipeline']
// The server whose tools end in get_merge_request and get_pipeline (a client may prefix them, as gitlab_com_), and
// whose name or tools say GitLab.
export function gitlabMcpOf(tools: { name: string }[]): GitlabMcp | null {
  const by = new Map<string, Partial<GitlabMcp>>()
  for (const t of tools) {
    const m = /^mcp__(.+?)__(\w*?)(get_merge_request|get_pipeline)$/.exec(t.name)
    // the tool's own prefix is none, or one that names GitLab (a client's gitlab_com_): never another verb (batch_get_pipeline)
    if (!m || !/gitlab/i.test(`${m[1]}${m[2]}`) || (m[2] !== '' && !/gitlab/i.test(m[2]!))) continue
    const s = by.get(m[1]!) ?? { server: m[1]! }
    if (m[3] === 'get_merge_request') s.mr = `${m[2]}${m[3]}`
    else s.pipeline = `${m[2]}${m[3]}`
    by.set(m[1]!, s)
  }
  for (const s of by.values()) if (s.mr && s.pipeline) return s as GitlabMcp
  return null
}

const gid = (s: unknown) => Number(String(s ?? '').split('/').pop()) || 0
const lower = (s: unknown) => String(s ?? '').toLowerCase()
const answer = (res: any): any => {
  const text = ((res?.content ?? []) as any[]).map(c => c?.text ?? '').join('')
  if (res?.isError) throw new Error(text.slice(0, 200) || 'the GitLab MCP server said no')
  return res?.structuredContent ?? JSON.parse(text)
}

// The snapshot from the MCP server's answers, as gitlabSnapshot makes it from glab's.
export function mcpMrSnapshot(mr: any, pipe: any | null, host: string): MrSnapshot {
  const pipes = ((mr.pipelines?.nodes ?? []) as any[]).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  const head = pipes.find(p => p.sha === mr.diffHeadSha) ?? pipes[0]
  const discussions = (mr.discussions?.nodes ?? []) as any[]
  const notesOf = (d: any) => (d.notes?.nodes ?? []) as any[]
  const threads: MrThread[] = discussions
    .filter(d => d.resolvable && !d.resolved && notesOf(d).length)
    .map(d => {
      const n = notesOf(d)[0]
      const author = String(n.author?.username ?? '?')
      return {
        author,
        isBot: /bot|duo|baz|atlantis/i.test(author),
        text: String(n.body ?? '').replace(/\s+/g, ' ').slice(0, 90),
        url: `${mr.webUrl}#note_${gid(n.id)}`,
        replied: notesOf(d).slice(1).some(m => !m.system && m.author?.username !== author),
      }
    })
  const notes = discussions.flatMap(notesOf).filter(n => !n.system).map(n => ({ body: String(n.body ?? ''), created_at: String(n.createdAt ?? ''), author: { username: n.author?.username } }))
  const jobs = pipe ? ((pipe.jobs ?? []) as any[]).slice().sort((x, y) => x.id - y.id).map(glJob) : []
  const approvedBy = ((mr.approvedBy?.nodes ?? []) as any[]).map(a => String(a.username ?? '')).filter(Boolean)
  return {
    ...(mr.mergedAt ? { mergedAt: Date.parse(mr.mergedAt) || undefined } : {}),
    title: String(mr.title ?? ''),
    state: String(mr.state ?? ''),
    url: String(mr.webUrl ?? ''),
    mergeStatus: lower(mr.detailedMergeStatus),
    pipelineStatus: head ? lower(pipe?.status ?? head.status) : 'none',
    pipelineUrl: head ? String(pipe?.web_url ?? `https://${host}${head.path ?? ''}`) : '',
    jobs,
    atlantis: parseAtlantis(notes),
    threads,
    fetchedAt: Date.now(),
    updatedAt: Math.max(Date.parse(head?.updatedAt ?? '') || 0, Date.parse(mr.updatedAt ?? '') || 0),
    branch: String(mr.sourceBranch ?? ''),
    target: String(mr.targetBranch ?? ''),
    threadsTotal: discussions.filter(d => d.resolvable).length,
    fullAt: Date.now(),
    reviewers: ((mr.reviewers?.nodes ?? []) as any[]).map(r => String(r.name ?? r.username ?? '')).filter(Boolean),
    ...(mr.approvalsRequired !== undefined && { approvals: { required: Number(mr.approvalsRequired ?? 0), left: Number(mr.approvalsLeft ?? 0), by: approvedBy } }),
  }
}

export async function gitlabMcpSnapshot(r: Reader, t: MrTarget, via: GitlabMcp): Promise<MrSnapshot> {
  const mr = answer(await r.mcp(via.server, via.mr, { project_id: t.project, merge_request_iid: Number(t.iid), include: ['pipelines', 'approvals', 'discussions'] }))
  const head = ((mr.pipelines?.nodes ?? []) as any[]).find(p => p.sha === mr.diffHeadSha) ?? ((mr.pipelines?.nodes ?? []) as any[])[0]
  const pipe = head ? answer(await r.mcp(via.server, via.pipeline, { id: t.project, pipeline_id: gid(head.id), include: ['jobs'] })) : null
  return mcpMrSnapshot(mr, pipe, t.host)
}
