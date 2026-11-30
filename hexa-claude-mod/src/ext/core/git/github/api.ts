// GitHub's data: a pull request's snapshot and a commit's check runs, read through gh (GET only: the Reader refuses
// anything else).
import type { MrJob, MrSnapshot, MrTarget } from '../../../../../types'
import { firstLine } from '../../../../shared/text'
import type { Reader } from '../../../../engine/exec'

// A check run as a pipeline job, in the words the pane already draws GitLab jobs with.
export function checkJob(r: any): MrJob {
  const c = String(r.conclusion ?? '')
  const s = String(r.status ?? '')
  const status = s !== 'completed' ? (s === 'in_progress' ? 'running' : 'pending') : (CONCLUSION[c] ?? 'skipped')
  return { name: String(r.name ?? ''), stage: String(r.app?.name ?? 'checks'), status, allowFailure: false, url: String(r.html_url ?? r.details_url ?? '') }
}
const CONCLUSION: Record<string, string> = { success: 'success', failure: 'failed', timed_out: 'failed', startup_failure: 'failed', cancelled: 'canceled', action_required: 'manual' }

// The jobs' overall state, as GitLab names a pipeline's.
export function pipelineOf(jobs: MrJob[]): string {
  if (!jobs.length) return 'none'
  return ['failed', 'running', 'pending', 'manual'].find(st => jobs.some(j => j.status === st)) ?? 'success'
}

async function checksOf(r: Reader, t: { host: string; project: string }, sha: string): Promise<MrJob[]> {
  if (!sha) return []
  const runs = await r.get('gh', t.host, `repos/${t.project}/commits/${sha}/check-runs?per_page=100`).catch(() => null)
  return ((runs?.check_runs ?? []) as any[]).map(checkJob)
}

export async function githubSnapshot(r: Reader, t: MrTarget): Promise<MrSnapshot> {
  const repo = `repos/${t.project}`
  const pr = await r.get('gh', t.host, `${repo}/pulls/${t.iid}`)
  const [jobs, reviews] = await Promise.all([checksOf(r, t, String(pr.head?.sha ?? '')), r.get('gh', t.host, `${repo}/pulls/${t.iid}/reviews?per_page=100`).catch(() => [])])
  // Each reviewer's latest verdict counts.
  const last = new Map<string, string>()
  for (const r of reviews as any[]) if (r.user?.login && r.state !== 'COMMENTED') last.set(String(r.user.login), String(r.state))
  const approvedBy = [...last].filter(([, s]) => s === 'APPROVED').map(([u]) => u)
  const changes = [...last.values()].includes('CHANGES_REQUESTED')
  const pipelineStatus = pipelineOf(jobs)
  const ms = String(pr.mergeable_state ?? '')
  const mergeStatus =
    (
      [
        [pr.draft, 'draft_status'],
        [ms === 'dirty', 'conflict'],
        [ms === 'behind', 'need_rebase'],
        [changes, 'requested_changes'],
        [pipelineStatus === 'failed', 'ci_must_pass'],
        [pipelineStatus === 'running' || pipelineStatus === 'pending', 'ci_still_running'],
        [ms === 'blocked', 'not_approved'],
        [ms === 'clean' || ms === 'unstable' || ms === 'has_hooks', 'mergeable'],
      ] as const
    ).find(([when]) => when)?.[1] ?? ''
  return {
    title: String(pr.title ?? ''),
    state: pr.merged_at ? 'merged' : pr.state === 'open' ? 'opened' : 'closed',
    url: String(pr.html_url ?? ''),
    mergeStatus,
    pipelineStatus,
    pipelineUrl: pr.html_url ? `${pr.html_url}/checks` : '',
    jobs,
    atlantis: null,
    threads: [],
    fetchedAt: Date.now(),
    updatedAt: Date.parse(pr.updated_at ?? '') || 0,
    branch: String(pr.head?.ref ?? ''),
    target: String(pr.base?.ref ?? ''),
    reviewers: ((pr.requested_reviewers ?? []) as any[]).map(r => String(r.login ?? '')).filter(Boolean),
    approvals: { required: 0, left: mergeStatus === 'not_approved' && !approvedBy.length ? 1 : 0, by: approvedBy },
  }
}

export async function githubCommit(r: Reader, t: { host: string; project: string }, sha: string) {
  const c = await r.get('gh', t.host, `repos/${t.project}/commits/${sha}`)
  const jobs = await checksOf(r, t, sha)
  return {
    sha: String(c.sha ?? sha).slice(0, 8),
    title: firstLine(String(c.commit?.message ?? '')),
    url: String(c.html_url ?? ''),
    status: pipelineOf(jobs),
    pipelineUrl: c.html_url ? `${c.html_url}/checks` : '',
    jobs,
  }
}
