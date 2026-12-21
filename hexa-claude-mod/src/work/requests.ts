// Merge and pull requests and commits, whatever the forge (each forge reads in its extension): kept and refreshed.
import type { MrSnapshot, MrTarget, SpMade } from '../../types'
import { cacheGet, cachePut } from '../account/cache'
import { say, setMood } from '../ui/avatar'
import { KEY_RE, MAX_MRS, pipeRuns, pipeWaits } from '../shared/constants'
import { run } from '../engine/io'
import { firstLine } from '../shared/text'
import { readCommitPipe, readSnapshots, readTargets, updateCommitPipe, updateMade, updateSnapshots, updateTargets } from '../engine/state'
import { answeredRequests } from '../shared/calls'
import { commitUrl, forgeOf, forgeOfHost, keyOf, prUrl, refOf } from '../ext/core/git/refs'
import { readerOf } from '../engine/exec'
import { forgeById } from '../ext/core/git/forges'
import { gitlabMcpOf } from '../ext/core/git/gitlab/api'
import { FORGEJO_MCP_READS, forgejoMcpsOf } from '../ext/core/git/forgejo/api'
import { addTickets } from '../ext/core/trackers/atlassian/jira'
import { mrTargets, phantoms } from '../shared/names'
import { urlsIn } from '../shared/urls'
import { extReader } from '../config/custom'
import { CUSTOM_IDS, EXTS } from '../ext'
import { progOf, shellSteps } from '../shared/shell'

const busy = new Set<string>()
// A request whose read failed (no login, no network, a 500): read again after a wait that doubles, 15 s to 10 min,
// not every tick. A reload forgets it: one more read, then the wait again.
const failed = new Map<string, { n: number; at: number; wait?: number }>()
export const retryWait = (n: number) => Math.min(10 * 60_000, 15_000 * 2 ** (Math.max(1, n) - 1))
// A forge that says "too many requests" is not asked again for the hour it names (an hour when it names none): every
// read before then only keeps the limit on, for every tool on that machine.
export const RATE_LIMIT_MS = 60 * 60_000
export function limitWait(msg: string): number {
  if (!/\b429\b|too many requests|rate.?limit/i.test(msg)) return 0
  const s = Number(msg.match(/retry.?after\D{0,3}(\d{1,6})/i)?.[1])
  return s > 0 ? Math.min(6 * RATE_LIMIT_MS, s * 1000) : RATE_LIMIT_MS
}
export const retryAt = (k: string) => {
  const f = failed.get(k)
  return f ? f.at + Math.max(retryWait(f.n), f.wait ?? 0) : 0
}
// When a request was last read with nothing new in it: its snapshot is not written again (a write redraws the pane),
// so its clock is kept here. A reload forgets it: the snapshot's own fetchedAt then counts.
const readAt = new Map<string, number>()
export const lastRead = (k: string, fetchedAt: number) => Math.max(fetchedAt, readAt.get(k) ?? 0)
const same = (a: any, b: any) => !!a && !!b && JSON.stringify({ ...a, fetchedAt: 0 }) === JSON.stringify({ ...b, fetchedAt: 0 })
// Requests the forge says do not exist (a doc's or a test's example): dropped, and not taken again.
const gone = new Set<string>()

// A Reader for a forge's reading, made here, now: read-only is the Reader's to check. A custom forge's extension
// carries its folder, settings and hosts; Hexa's own forges read with their CLIs.
async function forgeReader($: any, forge: string) {
  const ext = CUSTOM_IDS.has(forge) ? EXTS.find(e => e.id === forge) : undefined
  if (ext) return extReader($, ext)
  // GitLab: its MCP server, when the session has one, for what glab cannot read (two read tools, by their names here).
  if (forge === 'gitlab') {
    const via = gitlabMcpOf(((await $.tool.list().catch(() => [])) ?? []) as { name: string }[])
    if (via) return { r: readerOf($, { mcp: [via.mr, via.pipeline] }), ctx: { gitlabMcp: via } }
  }
  // Forgejo, Gitea: only through the session's forge MCP server; none, no read.
  if (forge === 'gitea') {
    const via = forgejoMcpsOf(((await $.tool.list().catch(() => [])) ?? []) as { name: string }[])
    return via.length ? { r: readerOf($, { mcp: FORGEJO_MCP_READS }), ctx: { forgejoMcp: via } } : null
  }
  return { r: readerOf($), ctx: undefined }
}

export async function fetchMr($: any, t: MrTarget) {
  const k = keyOf(t)
  const forge = forgeOf(t)
  const def = forgeById(forge)
  if (!(def?.readable || def?.mcpReads) || busy.has(k)) return
  busy.add(k)
  try {
    // Through the forge's own reading (ForgeDef.provider: GitLab's, GitHub's, a custom one's).
    if (!def.provider) throw new Error(`no reader for ${forge}`)
    const reader = await forgeReader($, forge)
    if (!reader) return
    const { r, ctx } = reader
    // A good read clears what a failed one noted (a forge's short path hands the kept snapshot back, error and all).
    const { error: _failed, ...snap } = await def.provider.snapshot(r, { ...t, forge }, ctx, (await readSnapshots($))[k])
    // The pipeline a merge started finished, or stopped at a manual job: Hexa says how it went (Work in progress then
    // lets a passed one go).
    const was = (await readSnapshots($))[k]?.post
    if (snap.post && was && pipeRuns(was.status, was.jobs) && !pipeRuns(snap.post.status, snap.post.jobs)) {
      const ok = snap.post.status === 'success'
      const gate = pipeWaits(snap.post.status, snap.post.jobs) ? snap.post.jobs.find(j => j.status === 'manual') : undefined
      const repo = t.project.split('/').pop() ?? t.project
      setMood($, gate ? 'waiting-for-you' : ok ? 'success' : 'error')
      say($, gate ? `${snap.post.ref} waits for ${gate.name}` : ok ? `${snap.post.ref} pipeline passed` : `${snap.post.ref} pipeline failed`, `${repo} ${refOf(t)}`, gate ? 'amber' : ok ? 'green' : 'red').catch(() => {})
    }
    failed.delete(k)
    if (same((await readSnapshots($))[k], snap)) {
      readAt.set(k, Date.now())
      return
    }
    readAt.delete(k)
    await updateSnapshots($, all => ({ ...all, [k]: snap }))
    await cachePut($, 'mr', k, snap)
    addTickets($, [...`${snap.title} ${snap.branch ?? ''}`.matchAll(KEY_RE)].map(m => m[1]!)).catch(() => {})
  } catch (err) {
    const msg = String((err as Error)?.message ?? err).slice(0, 200)
    failed.set(k, { n: (failed.get(k)?.n ?? 0) + 1, at: Date.now(), wait: limitWait(msg) })
    // One read only through an MCP server keeps what the session's calls said of it: its row is not "unavailable".
    if (!def.readable) return
    // A request never read keeps a bare snapshot with the error, so its row says "unavailable", not "reading…" forever.
    const bare = { title: '', state: 'opened', url: '', mergeStatus: '', pipelineStatus: '', pipelineUrl: '', jobs: [], atlantis: null, threads: [], fetchedAt: 0 }
    if (!/\b404\b/.test(msg)) await updateSnapshots($, all => (!all[k] ? { ...all, [k]: { ...bare, error: msg } } : all[k]!.error !== msg ? { ...all, [k]: { ...all[k]!, error: msg } } : all))
    else {
      gone.add(k)
      await updateTargets($, list => list.filter(x => keyOf(x) !== k))
      await updateSnapshots($, all => {
        const { [k]: _, ...rest } = all
        return rest
      })
    }
  } finally {
    busy.delete(k)
  }
}
export async function addMrs($: any, found: MrTarget[]) {
  found = found.filter(t => !gone.has(keyOf(t)))
  if (!found.length) return
  const snaps = await readSnapshots($)
  await updateTargets($, list => {
    const keys = new Set(list.map(keyOf))
    return capMrs([...found.filter(t => !keys.has(keyOf(t))), ...list], snaps)
  })
  await snapshotsFromCache($, found, snaps)
  await dropPhantoms($)
  await Promise.all(found.map(t => fetchMr($, t)))
}

// Drops the session's gitlab.com phantoms (shared/names.ts): from the list, their snapshots, and for good.
export async function dropPhantoms($: any) {
  const ph = phantoms(await readTargets($), await readSnapshots($))
  if (!ph.size) return
  for (const k of ph) gone.add(k)
  await updateTargets($, list => list.filter(t => !ph.has(keyOf(t))))
  await updateSnapshots($, all => Object.fromEntries(Object.entries(all).filter(([k]) => !ph.has(k))))
}

// A request on a forge Hexa reads nothing from (Forgejo, Gitea) takes its title and state from the forge MCP call that
// acted on it, once it is among the session's requests: a merged one leaves Open. A forge Hexa reads keeps its reads.
export async function noteRequests($: any, call: { tool: string; input: any; result: unknown; error?: boolean; at?: number }) {
  const said = answeredRequests(call.tool, call.input, call.result, call.error)
  if (!said.length) return
  const list = await readTargets($)
  const byUrl = (u: string) => mrTargets([u])[0]
  for (const a of said) {
    const at = a.url ? byUrl(a.url) : undefined
    const t = list.find(x => (at ? keyOf(x) === keyOf(at) : x.iid === a.iid && x.project.toLowerCase() === a.project!.toLowerCase()))
    if (!t || forgeById(forgeOf(t))?.readable) continue
    const k = keyOf(t)
    await updateSnapshots($, all => {
      const was = all[k]
      const state = a.state ?? was?.state ?? 'opened'
      // When the call ran: the transcript's time on a read-back, now when it is live.
      const at = call.at ?? Date.now()
      const snap: MrSnapshot = {
        ...(was ?? { mergeStatus: '', pipelineStatus: '', pipelineUrl: '', jobs: [], atlantis: null, threads: [], fetchedAt: 0 }),
        title: a.title ?? was?.title ?? '',
        state,
        url: a.url ?? was?.url ?? prUrl(t),
        updatedAt: at,
        ...(state === 'merged' && !was?.mergedAt ? { mergedAt: at } : {}),
      }
      return { ...all, [k]: snap }
    })
  }
}

// At most MAX_MRS: over the cap, merged and closed requests go first (the oldest), so an open one is never pushed out.
export function capMrs(all: MrTarget[], snaps: Record<string, MrSnapshot>): MrTarget[] {
  while (all.length > MAX_MRS) {
    let i = -1
    for (let k = all.length - 1; k >= 0; k--) if (snaps[keyOf(all[k]!)] && snaps[keyOf(all[k]!)]!.state !== 'opened') { i = k; break }
    all.splice(i >= 0 ? i : all.length - 1, 1)
  }
  return all
}

// The cached snapshot of each request that has none yet: shown at once, refreshed as usual.
export async function snapshotsFromCache($: any, list: MrTarget[], snaps: Record<string, MrSnapshot>) {
  for (const t of list) {
    const k = keyOf(t)
    if (snaps[k]) continue
    const c = await cacheGet($, 'mr', k)
    if (c) await updateSnapshots($, all => (all[k] ? all : { ...all, [k]: c.v }))
  }
}

// ---------- commits and what the session made (MR buckets: view.ts)

// Which GitLab project a commit landed in: the repo the command ran in, read from its origin.
async function trackCommit($: any, command: string, sha: string, branch = '', subject = '') {
  const dir = command.match(/\bgit\s+-C\s+("[^"]+"|'[^']+'|\S+)/)?.[1] ?? command.match(/\bcd\s+("[^"]+"|'[^']+'|[^\s&;]+)/)?.[1]
  const argv = dir ? ['git', '-C', dir.replace(/^["']|["']$/g, ''), 'remote', 'get-url', 'origin'] : ['git', 'remote', 'get-url', 'origin']
  const ran = await run($, argv)
  const origin = firstLine(ran.stdout)
  const m = origin.match(/^(?:https?:\/\/(?:[^@/]+@)?|git@)([^/:]+)[/:](.+?)(?:\.git)?$/)
  if (!m) return
  const host = m[1]!
  const project = m[2]!
  const forge = forgeOfHost(host)
  const readable = commitReadable(forge)
  await updateCommitPipe($, () => ({ forge, host, project, sha, branch, at: Date.now(), title: subject, url: commitUrl(forge, host, project, sha), status: readable ? 'created' : 'none', pipelineUrl: '', jobs: [], fetchedAt: readable ? 0 : Date.now() }))
  if (readable) fetchCommitPipe($).catch(() => {})
}
// Whose commits' pipelines Hexa reads: a forge whose reading has `commit`. Any other's commit shows by its link.
const commitReadable = (forge: string) => !!forgeById(forge)?.provider?.commit
// The commit's pipeline is read once at a time: a slow forge doesn't get a new request every tick on top.
let readingCommit = false
export async function fetchCommitPipe($: any) {
  if (readingCommit) return
  readingCommit = true
  try {
    const cp = await readCommitPipe($)
    if (!cp) return
    const forge = cp.forge ?? forgeOfHost(cp.host)
    // A forge whose commits Hexa does not read (Forgejo, Gitea, an extension's): the commit's link alone.
    if (!commitReadable(forge)) {
      await updateCommitPipe($, prev => (prev && prev.sha === cp.sha ? { ...prev, fetchedAt: Date.now() } : prev))
      return
    }
    // A custom forge's extension reads with its own hosts (r.http), as its requests do.
    const reader = await forgeReader($, forge)
    if (!reader) return
    const c = await forgeById(forge)!.provider!.commit!(reader.r, cp, cp.sha)
    await updateCommitPipe($, prev => (prev && prev.sha === cp.sha ? { ...prev, ...c, sha: c.sha || cp.sha, title: c.title || prev.title, fetchedAt: Date.now() } : prev))
  } catch (err) {
    await updateCommitPipe($, prev => (prev ? { ...prev, error: String((err as Error)?.message ?? err).slice(0, 120), fetchedAt: Date.now() } : prev))
  } finally {
    readingCommit = false
  }
}
// Whether a step is `git [-C dir] [-c k=v ...] commit` (in a subshell too): a script or a message naming it is not.
function runsGitCommit(command: string): boolean {
  return shellSteps(command).some(s => {
    const w = s.words.map(x => x.replace(/^\(+|\)+$/g, ''))
    if (progOf(w[0] ?? '') !== 'git') return false
    let i = 1
    if (w[i] === '-C') i += 2
    while (w[i] === '-c') i += 2
    return w[i] === 'commit'
  })
}

export async function noteMade($: any, command: string, output: string) {
  const now = Date.now()
  const found: SpMade[] = []
  // Only a command that runs `git commit` itself, and only its "[branch sha] subject" line at a line start
  // (the output arrives JSON-encoded, so a line start is `"` or an escaped \n).
  if (runsGitCommit(command)) {
    let last: RegExpMatchArray | undefined
    for (const m of output.matchAll(/(?:^|"|\\n)\[([^\]\s]+)(?: \(root-commit\))? ([0-9a-f]{7,40})\] ([^\n\\]+)/g)) {
      found.push({ kind: 'commit', label: m[3]!.trim().slice(0, 100), detail: `${m[1]} · ${m[2]!.slice(0, 7)}`, url: '', at: now })
      last = m
    }
    if (last) trackCommit($, command, last[2]!.slice(0, 7), last[1]!, last[3]!.trim().slice(0, 100)).catch(() => {})
  }
  // A merge or pull request the session opened: glab mr create, gh pr create, or a POST to the API.
  if (/\bmr\s+create\b|\bpr\s+create\b|merge_requests['"]?\s*$|--method POST[^\n]*(merge_requests|pulls)/.test(command)) {
    for (const t of mrTargets(urlsIn(output))) found.push({ kind: 'mr', label: `${t.project.split('/').pop()} ${refOf(t)}`, detail: 'opened', url: prUrl(t), at: now })
  }
  if (!found.length) return
  await updateMade($, list => {
    const keys = new Set(found.map(f => f.kind + f.detail + f.url))
    return [...found, ...list.filter(x => !keys.has(x.kind + x.detail + x.url))].slice(0, 20)
  })
}
