import type { AwsUse, MrJob, MrSnapshot, MrTarget, SpAccess, SpAgent, SpApp, SpCommitPipe, SpContrib, SpCost, SpCreative, SpFocus, SpJob, SpKid, SpLink, SpMade, SpRisk, SpStep, SpTicket, SpTokens } from '../../types'
import { updateLive } from '../engine/state'
import { VERSION } from '../engine/version'
import { NO_ADVICE } from '../shared/advice'
import { keyOf } from '../ext/core/git/refs'
import { glHint } from '../ext/core/git/gitlab/api'
import { loadPet } from '../ui/avatar'
import type { Settings, World } from './read'

// `/hexa demo`: a product tour with made-up data. The pane walks through every card, one scenario after another on
// its own clock: the Now card and its plan, helpers and sessions, Work in progress, Merge requests, prod roles, Jira,
// Links, Slack, Status, Creative apps and an update. Every value comes from here (neutral names, example.com hosts);
// nothing is stored, fetched or run, and turning it off (or a reload) brings the session's own data back.

export const DEMO_SCENE_MS = 8_000
let startedAt = 0
let shown = ''
// `/hexa demo quiet`: the same tour without the "Demo n/N" line, for screen recordings.
export let demoQuiet = false
// `/hexa demo hold 8`: stays on one scenario (its index) until stopped, so folds and buttons can be pressed on camera.
let held: number | null = null
// `/hexa demo moods`: in place of the tour, a gallery of every avatar variant, one every DEMO_MOOD_MS.
export const DEMO_MOOD_MS = 3_000
let gallery = false
const stepMs = () => (gallery ? DEMO_MOOD_MS : DEMO_SCENE_MS)
export const demoOn = () => startedAt > 0
// Its own clock while it runs (the pane's tick can be slow in a busy session): a new scenario shows on time.
let timer: { cancel?: () => void } | null = null
// `from` is the scenario to start at, counted from 1; `hold` stays on it; `moods` walks the avatar gallery instead.
export function setDemo($: any, on: boolean, quiet = false, from = 1, hold = false, moods = false) {
  const first = Math.max(0, Math.floor(from) - 1)
  gallery = on && moods
  startedAt = on ? Date.now() - (hold ? 0 : first * stepMs()) : 0
  demoQuiet = on && quiet
  held = on && hold ? first : null
  // Her frames, read from the plugin folder, for the scenario that switches Anime extras on.
  if (on) loadPet($).catch(() => {})
  shown = ''
  timer?.cancel?.()
  timer = on ? $.clock.every(1000, () => demoTick($)) : null
}

// Everything the pane draws from, in place of the session's own (the World's fields, world/read.ts); risks, tokens,
// extensions' data and the switches only where a scenario shows them, and `open`: the folds it opens over the person's.
type DemoWorld = Pick<World, 'focus' | 'plan' | 'made' | 'targets' | 'snaps' | 'commit' | 'links' | 'tickets' | 'ticketOrder' | 'access' | 'aws' | 'used' | 'mood' | 'speak' | 'update' | 'updating' | 'updateStep' | 'channel'>
  & Partial<Pick<World, 'risks' | 'tokens' | 'items' | 'settings'>>
  & { cost: SpCost; open: Record<string, boolean> }

// `hint`: the pane as a session that touched nothing shows it.
// `tab`: the pane's tab the scenario shows (pane/tabs.tsx); a press holds another one through the scenario.
export type DemoScene = { name: string; ag: SpAgent[]; kids: SpKid[]; cr: SpCreative; world: DemoWorld; live?: boolean; hint?: boolean; tab?: 'work' | 'usage' | 'more' }

const MIN = 60_000
const HOST = 'gitlab.example.com'
const API: MrTarget = { host: HOST, project: 'acme/api-gateway', iid: 12, forge: 'gitlab' }
const LOGS: MrTarget = { host: HOST, project: 'acme/api-gateway', iid: 10, forge: 'gitlab' }
const RATE: MrTarget = { host: HOST, project: 'acme/infra', iid: 9, forge: 'gitlab' }
const TLS: MrTarget = { host: HOST, project: 'acme/infra', iid: 15, forge: 'gitlab' }
const BUCKET: MrTarget = { host: HOST, project: 'acme/infra', iid: 16, forge: 'gitlab' }
const IMAGE: MrTarget = { host: HOST, project: 'acme/web', iid: 7, forge: 'gitlab' }
const HEALTH: MrTarget = { host: HOST, project: 'acme/web', iid: 4, forge: 'gitlab' }
// A pull request on GitHub among them: its check runs as jobs, its number as #21.
const EDGE: MrTarget = { host: 'github.example.com', project: 'acme/edge-proxy', iid: 21, forge: 'github' }
const SHIP: MrTarget = { host: HOST, project: 'acme/web', iid: 6, forge: 'gitlab' }
const mrUrl = (t: MrTarget) => `https://${t.host}/${t.project}/${t.forge === 'github' ? 'pull' : '-/merge_requests'}/${t.iid}`
const repoUrl = (t: MrTarget) => `https://${t.host}/${t.project}`

// A pipeline's jobs by name, stage and state; a failed one says why.
const STAGES: [string, string][] = [['build', 'build'], ['lint', 'build'], ['unit-tests', 'test'], ['integration', 'test'], ['tf-plan', 'plan']]
const DEPLOY: [string, string][] = [['build', 'build'], ['tf-apply', 'deploy'], ['smoke-test', 'verify']]
function jobs(t: MrTarget, spec: [string, string][], states: string[], reason = 'script_failure'): MrJob[] {
  return spec.map(([name, stage], i) => {
    const status = states[i] ?? 'created'
    const hint = t.forge === 'gitlab' ? glHint(status, status === 'failed' ? reason : undefined) : undefined
    return { name, stage, status, allowFailure: false, url: `${repoUrl(t)}/-/jobs/${4810 + t.iid * 10 + i}`, ...(status === 'failed' ? { reason } : {}), ...(hint ? { hint } : {}) }
  })
}
const pipeStatus = (js: MrJob[]) => (js.some(j => j.status === 'failed') ? 'failed' : js.some(j => /running|pending|created/.test(j.status)) ? 'running' : 'success')

function snap(t: MrTarget, title: string, now: number, js: MrJob[], over: Partial<MrSnapshot> = {}): MrSnapshot {
  return {
    title, state: 'opened', url: mrUrl(t), mergeStatus: 'mergeable', pipelineStatus: pipeStatus(js), pipelineUrl: `${repoUrl(t)}/-/pipelines/${4800 + t.iid}`,
    jobs: js, atlantis: null, threads: [], fetchedAt: now, updatedAt: now - 2 * MIN, approvals: { required: 2, left: 0, by: ['reviewer'] }, reviewers: ['@platform'],
    branch: `ops-${100 + t.iid}`, target: 'main', threadsTotal: 0, ...over,
  }
}

const PLAN_WAF = ['Read the gateway config', 'Write the WAF rules', 'Open the merge request', 'Get the plan reviewed', 'Roll it out to prod', 'Check the deploy']
const PLAN_CLIP = ['Lay out the scene in Blender', 'Render the shots', 'Cut the clip in Resolve']
// The plan with `at` steps done and the next one running (all done past the end).
const steps = (all: string[], at: number): SpStep[] => all.map((content, i) => ({ content, status: i < at ? 'completed' : i === at ? 'in_progress' : 'pending' }))

// No model on them: the Agents card shows the type alone, so the tour names no model.
const AGENT_TYPES = [
  { type: 'Explore', description: 'Find where the gateway routes are set', kind: 'GitLab', tool: 'Grep listener_rules' },
  { type: 'general-purpose', description: 'Write the WAF rule tests', kind: 'Python', tool: 'Bash Run the tests' },
  { type: 'Plan', description: 'Plan the prod rollout', kind: 'Git', tool: 'Read CHANGELOG.md' },
]
const SESSIONS = [
  { title: 'deploy-staging', kind: 'Terminal', tool: 'Bash Apply the plan' },
  { title: 'promo-video', kind: 'Creative', tool: 'Bash Render the title cards' },
]
const PROMO = { id: 'demo-s1', title: 'promo-video' }

function agent(i: number, status: string, now: number, extra: Partial<SpAgent> = {}): SpAgent {
  const a = AGENT_TYPES[i % AGENT_TYPES.length]!
  return {
    id: `demo-a${i}`, description: a.description, type: a.type, status, label: '', startTime: now - (i + 1) * 47_000,
    tokens: 18_000 + i * 21_000, window: 200_000, tool: a.tool, kind: a.kind, toolAt: now - 2_000,
    usage: { input: 2_000 + i * 700, cacheWrite: 30_000 + i * 9_000, cacheRead: 60_000 + i * 52_000, output: 2_400 + i * 900, usd: 0.18 + i * 0.21 }, ...extra,
  }
}
function kid(i: number, state: SpKid['state'], now: number): SpKid {
  const s = SESSIONS[i % SESSIONS.length]!
  return {
    id: `demo-s${i}`, title: s.title, state, ...(state === 'working' ? { tool: s.tool, kind: s.kind, toolAt: now - 3_000 } : {}),
    report: state === 'waiting' ? 'Delete the old renders?' : 'Rendered 36 of 36 title cards.', at: now - 20_000,
    usage: { input: 9_000 + i * 3_000, cacheWrite: 210_000 + i * 60_000, cacheRead: 4_100_000 + i * 1_300_000, output: 52_000 + i * 11_000 },
  }
}
function job(id: string, app: SpJob['app'], label: string, done: number, total: number, now: number, from?: typeof PROMO): SpJob {
  return {
    id, app, label, done: Math.min(done, total), total, status: done >= total ? 'done' : 'running', startedAt: now - 5 * MIN, updatedAt: now,
    seen: { at: now - 4 * MIN, done: Math.max(0, Math.round(done * 0.2)) }, ...(from ? { from } : {}),
  }
}
const BLEND: SpApp = { app: 'blender', file: 'waf-explainer.blend', scene: 'Shield', start: 1, end: 240, at: 0 }
const RESOLVE: SpApp = { app: 'resolve', project: 'Team update', timeline: 'WAF cut v2', at: 0, from: PROMO }

// Every scenario, in order: one loop reads as a tour of the product, about two and a half minutes. `t` is how far
// into the scenario it is (renders move on and folds open while one shows; held, it keeps counting past the 8 s).
export function demoScenes(now = Date.now(), t = 0): DemoScene[] {
  return build(now, t).tour
}
// The avatar gallery (`/hexa demo moods`): every mood, tool badge, sister set and cloud, Anime extras on.
export function demoMoods(now = Date.now()): DemoScene[] {
  return build(now, 0).moods
}
const CONTRIB: SpContrib[] = [
  { window: '24h', head: '812 requests · 4 sessions', rows: [{ pct: 61, text: 'Start fresh when you switch tasks', detail: 'run /clear' }, { pct: 18, text: "Turn off MCP servers you don't use", detail: '22k tokens per request' }], tops: ['Top subagents: Explore 9%', 'Top MCP servers: acme-tracker 4%'] },
  { window: '7d', head: '5210 requests · 31 sessions', rows: [{ pct: 72, text: 'Start fresh when you switch tasks', detail: 'run /clear' }, { pct: 24, text: 'Check which models your subagents use' }], tops: ['Top subagents: general-purpose 14%'] },
]

function build(now: number, t: number): { tour: DemoScene[]; moods: DemoScene[] } {
  const none: SpCreative = { apps: [], jobs: [] }
  const since = (ms: number) => now - ms
  // The session as the tour goes: cost and limits creep up.
  const week = new Date(now + 4 * 24 * 60 * MIN).toISOString()
  const cost = (n: number): SpCost => ({
    usd: 0.42 + n * 0.37, isUnknownPrice: false, contextPct: 12 + n * 3, startedAt: since(18 * MIN + n * 2 * MIN), at: now, plan: 'Enterprise',
    limits: [
      { kind: 'five_hour', pct: 22 + n * 3, resetsAt: new Date(now + 3 * 60 * MIN).toISOString() },
      { kind: 'seven_day', pct: 48 + n, resetsAt: week },
      // The per-model weekly tile, which shows only from 70 %: while the rollout runs.
      ...(n >= 8 && n <= 12 ? [{ kind: 'seven_day_fable', pct: 72, resetsAt: week }] : []),
    ],
    extra: { enabled: true, limit: 500, used: 184 + n * 2.5, pct: Math.round(((184 + n * 2.5) / 500) * 100), currency: 'USD' },
  })
  // The Usage tab's hints (shared/advice.ts): the session's sums as its transcript would give them, and the account's
  // own block from /usage.
  const usedTokens: SpTokens = {
    input: 14_000, cacheWrite: 2_600_000, cacheRead: 61_000_000, output: 420_000, priced: 41.3,
    // The cost per hour picture: three hours of ten-minute points, a busy stretch an hour ago (usage-sum.ts buckets).
    buckets: Object.fromEntries(Array.from({ length: 18 }, (_, i) => [
      String(Math.floor((now - (17 - i) * 10 * MIN) / (10 * MIN)) * 10 * MIN),
      [0.6, 0.9, 1.4, 1.1, 2.2, 3.4, 4.1, 3.6, 2.8, 1.9, 2.4, 3.1, 2.6, 1.8, 2.2, 2.9, 2.4, 1.9][i]!,
    ])),
    advice: {
      ...NO_ADVICE, replies: 214, usd: 47.9, hour: true, lastPrompt: 286_000,
      rebuild: { idle: 4, idleUsd: 7.9, model: 0, modelUsd: 0, other: 1, otherUsd: 1.2 },
      huge: { n: 2, tokens: 61_000, usd: 5.4, carry: 0 },
      awayUsd: 6.3,
      loop: { label: 'Bash · npm test -- waf', n: 5, fail: false },
    },
  }
  const waf: SpFocus = { title: 'Add a WAF to the API', prompt: 'Put a WAF in front of the public API and roll it out to prod, with the usual review.', at: since(18 * MIN) }
  const clip: SpFocus = { title: 'Add a WAF to the API', prompt: 'Now cut a 30-second clip about the WAF for the team update.', at: since(2 * MIN) }
  const made: SpMade[] = [{ kind: 'mr', label: 'acme/api-gateway !12', detail: 'OPS-123 Add a WAF in front of the API', url: mrUrl(API), at: since(9 * MIN) }]
  const access: SpAccess[] = [
    ...['Atlassian MCP', 'GitLab MCP', 'Slack MCP'].map(name => ({ name, ok: true, detail: '', isProd: false })),
    { name: 'Datadog MCP', ok: false, detail: 'timed out · reconnect it', isProd: false },
    { name: 'glab', ok: true, detail: 'as demo-bot', isProd: false },
  ]
  const used = { 'Atlassian MCP': since(MIN), 'GitLab MCP': since(MIN), 'Slack MCP': since(3 * MIN), 'Datadog MCP': since(4 * MIN) }
  const ticket = (key: string, summary: string, status: string, category: string, type: string): SpTicket => ({
    key, url: `https://jira.example.com/browse/${key}`, summary, status, category, assignee: 'unassigned', type, error: '', fetchedAt: now,
  })
  const tickets: Record<string, SpTicket> = {
    'OPS-123': ticket('OPS-123', 'Add a WAF in front of the public API', 'In Review', 'indeterminate', 'Story'),
    'OPS-125': ticket('OPS-125', 'Alert on blocked-request spikes', 'Blocked', 'indeterminate', 'Task'),
    'OPS-121': ticket('OPS-121', 'Rotate the gateway TLS certificates', 'To Do', 'new', 'Task'),
    'OPS-119': ticket('OPS-119', 'Log blocked requests to the audit bucket', 'In Progress', 'indeterminate', 'Bug'),
    'OPS-118': ticket('OPS-118', 'Raise the gateway rate limit', 'Done', 'done', 'Task'),
  }
  const links: SpLink[] = [
    { url: 'https://wiki.example.com/display/OPS/WAF+rollout', kind: 'Confluence', label: 'WAF rollout runbook', src: 'agent', at: since(14 * MIN) },
    { url: 'https://metrics.example.com/dashboard/api-edge', kind: 'Datadog', label: 'API edge · blocked requests', src: 'agent', at: since(6 * MIN) },
    { url: 'https://console.example.com/wafv2/webacl/demo-api', kind: 'AWS', label: 'Web ACL · demo-api', src: 'agent', at: since(3 * MIN) },
    { url: 'https://chat.example.com/archives/C0DEMO001/p1764300000000100', kind: 'Slack', label: 'Can the WAF go on for /v1 this week?', sub: 'on-call', src: 'person', at: since(17 * MIN) },
    { url: 'https://chat.example.com/archives/C0DEMO002/p1764300600000200', kind: 'Slack', label: 'Release window: Thursday 14:00', sub: 'release-bot', src: 'agent', at: since(8 * MIN) },
  ]
  const base: DemoWorld = {
    focus: waf, plan: steps(PLAN_WAF, 0), cost: cost(0), made: [], targets: [], snaps: {}, commit: null, links: [], tickets: {}, ticketOrder: [],
    access: [], aws: [], used: {}, open: {}, mood: { state: 'thinking', at: since(2_000) }, speak: null, update: '', updating: false, updateStep: '', channel: 'stable',
  }
  const w = (over: Partial<DemoWorld>): DemoWorld => ({ ...base, ...over })
  const mood = (state: string, tool?: string) => ({ state, at: since(2_000), ...(tool ? { tool } : {}) })
  const say = (text: string, sub: string, tone: string) => ({ text, sub, tone, at: since(500) })
  const sec = Math.floor(t / 1000)

  // The session's own work: its commit on the MR's branch, then the MR with what it waits on.
  const commit = (sha: string, title: string, states: string[]): SpCommitPipe => {
    const js = jobs(API, STAGES, states)
    return { forge: 'gitlab', host: HOST, project: API.project, sha, title, url: `${repoUrl(API)}/-/commit/${sha}`, status: pipeStatus(js), pipelineUrl: `${repoUrl(API)}/-/pipelines/4850`, jobs: js, fetchedAt: now, branch: 'ops-123-waf', at: since(MIN) }
  }
  const apiMr = (js: MrJob[], over: Partial<MrSnapshot> = {}) => snap(API, 'OPS-123 Add a WAF in front of the API', now, js, { branch: 'ops-123-waf', ...over })
  const green = ['success', 'success', 'success', 'success', 'success']
  const review: Partial<MrSnapshot> = {
    mergeStatus: 'not_approved', approvals: { required: 2, left: 2, by: [] },
    atlantis: { status: 'planned', add: 3, change: 1, destroy: 0, risk: 'Low', note: '' },
    threads: [{ author: 'atlantis-bot', isBot: true, text: 'Plan: 3 to add, 1 to change, 0 to destroy.', url: `${mrUrl(API)}#note_1`, replied: false }], threadsTotal: 2,
  }
  // Merge requests across three repos, one in each group of who acts next. Most moved hours ago, so Work in progress
  // keeps only the running one and the card lists the rest.
  const old = (h: number) => since(h * 60 * MIN)
  const others: Record<string, MrSnapshot> = {
    [keyOf(LOGS)]: snap(LOGS, 'OPS-119 Log blocked requests', now, jobs(LOGS, STAGES, ['success', 'success', 'failed', 'skipped', 'skipped']), { updatedAt: old(9), mergeStatus: 'ci_must_pass' }),
    [keyOf(IMAGE)]: snap(IMAGE, 'Bump the base image', now, jobs(IMAGE, STAGES, ['success', 'success', 'running', 'created', 'created']), { updatedAt: since(4 * MIN), mergeStatus: 'ci_still_running' }),
    [keyOf(BUCKET)]: snap(BUCKET, 'OPS-125 Add the WAF log bucket', now, jobs(BUCKET, STAGES, green), { updatedAt: old(10), mergeStatus: 'not_approved', atlantis: { status: 'planned', add: 2, change: 0, destroy: 0, risk: 'Low', note: '' } }),
    [keyOf(TLS)]: snap(TLS, 'OPS-121 Rotate the TLS certificates', now, jobs(TLS, STAGES, green), {
      updatedAt: old(11), mergeStatus: 'not_approved', approvals: { required: 2, left: 1, by: ['reviewer'] }, threadsTotal: 3,
      threads: [{ author: 'reviewer', isBot: false, text: 'Which certificate does this pick up?', url: `${mrUrl(TLS)}#note_2` }, { author: 'security-bot', isBot: true, text: 'Certificate expires in 21 days.', url: `${mrUrl(TLS)}#note_3` }],
    }),
    [keyOf(RATE)]: snap(RATE, 'OPS-118 Raise the gateway rate limit', now, jobs(RATE, STAGES, green), { updatedAt: old(12) }),
    [keyOf(HEALTH)]: snap(HEALTH, 'Fix the health check path', now, jobs(HEALTH, STAGES, green), { state: 'merged', updatedAt: old(20), mergedAt: old(20) }),
  }
  others[keyOf(EDGE)] = snap(EDGE, 'Serve the WAF block page', now, jobs(EDGE, [['lint', 'checks'], ['test', 'checks'], ['e2e', 'checks']], ['success', 'success', 'success']), {
    updatedAt: old(9), mergeStatus: 'not_approved', approvals: { required: 1, left: 1, by: [] }, branch: 'waf-block-page',
  })
  const otherTargets = [LOGS, IMAGE, BUCKET, TLS, RATE, EDGE, HEALTH]
  // Merged: the pipeline its merge commit started on main, the deploy.
  const deploy = (t: MrTarget, sha: string, id: number, states: string[], at: number): NonNullable<MrSnapshot['post']> => {
    const js = jobs(t, DEPLOY, states)
    return { sha, ref: 'main', status: pipeStatus(js), url: `${repoUrl(t)}/-/pipelines/${id}`, jobs: js, updatedAt: at }
  }
  // A merged request whose deploy runs, beside the session's own work (scenario 21).
  const shipped = (states: string[]): MrSnapshot => snap(SHIP, 'Cache the block page at the edge', now, jobs(SHIP, STAGES, green), {
    state: 'merged', mergedAt: since(3 * MIN), updatedAt: since(3 * MIN), branch: 'edge-cache', post: deploy(SHIP, '41c8e2a', 4870, states, since(30_000)),
  })
  // The merge requests' folds move by themselves: one row's jobs open at 2 s, Expand all at 4 s, all closed at 6 s.
  // Held past the first 8 s, the folds are the person's own again.
  const listed = [LOGS, BUCKET, TLS, RATE, EDGE].map(x => `mrjobs-${keyOf(x)}`)
  const mrFolds: Record<string, boolean> =
    t >= DEMO_SCENE_MS ? {} : Object.fromEntries(listed.map(k => [k, t >= 4_000 && t < 6_000 ? true : t >= 2_000 && t < 4_000 ? k === listed[0] : false]))
  const prodWrite: AwsUse[] = [{ name: 'demo-prod/000000000000/AdminAccess', at: since(20_000) }]
  const prodRead: AwsUse[] = [{ name: 'demo-prod/000000000000/ReadOnlyAccess', at: since(15_000) }]
  const prodLapsed: AwsUse[] = [{ name: 'demo-prod/000000000000/ReadOnlyAccess', at: since(31 * MIN) }]
  // Risky actions (risk.ts). In scenarios 9-11 the prod pill shows first; at 4 s the risky action comes, a moment
  // old, so it is hot: the title pill turns DANGER or CAUTION and her aura follows it.
  const RISK_AT = 4_000
  const fresh = t >= RISK_AT
  const riskAt = (ms: number) => since(ms + Math.max(0, t - RISK_AT))
  const apply: SpRisk = { level: 'amber', label: 'terraform apply', detail: 'terraform apply -var-file=demo-prod.tfvars', at: since(3 * MIN), prod: true }
  const force: SpRisk = { level: 'red', label: 'force push', detail: 'git push --force origin ops-123-waf', at: riskAt(1_000), prod: true }
  const merge: SpRisk = { level: 'amber', label: 'merge request', detail: 'glab mr merge 12 -R acme/api-gateway', at: riskAt(1_000), prod: true }
  const destroy: SpRisk = { level: 'red', label: 'terraform destroy · prod', detail: 'terraform destroy -target=aws_wafv2_web_acl.legacy -var-file=demo-prod.tfvars', at: riskAt(1_000) }
  // What she says as a risky step starts, as register.tsx has her say it: the step, its command, in its colour.
  const warn = (r: SpRisk) => ({ ...say(r.level === 'red' ? `careful — ${r.label}` : `heads up — ${r.label}`, r.detail, r.level === 'red' ? 'red' : 'amber'), at: r.at })
  const merged = (states: string[]): MrSnapshot => apiMr(jobs(API, STAGES, green), {
    state: 'merged', mergedAt: since(2 * MIN), updatedAt: since(2 * MIN), post: deploy(API, '9e41d07', 4861, states, since(20_000)),
  })
  const blend = (done: number) => job('demo-j1', 'blender', 'waf-explainer.blend · Shield', done, 240, now)
  const cards = (done: number) => job('demo-j2', 'hyperframes', 'title cards · render.py', done, 36, now, PROMO)
  const cut = (done: number) => job('demo-j3', 'resolve', 'WAF cut v2 · H.264', done, 100, now, PROMO)

  // The switches as the person set them, and Anime extras turned on 3 s into the Settings scenario.
  const switches = (avatar: boolean): Settings => ({ showAvatar: avatar, avatarSpeech: true, progressBand: true, paneButton: false, autoUpdate: false })
  // A scenario: no helpers, sessions or apps unless `more` names them, on the Work tab unless it names the tab its
  // cards are on (pane/tabs.tsx).
  const sc = (name: string, over: Partial<DemoWorld>, more: Partial<DemoScene> = {}): DemoScene => ({ name, ag: [], kids: [], cr: none, tab: 'work', world: w(over), ...more })

  const tour: DemoScene[] = [
    sc('a new request', { mood: mood('listening') }),
    sc('the plan moves on', { plan: steps(PLAN_WAF, 1), cost: cost(1), mood: mood('reading', 'Confluence'), links: links.slice(0, 1) }),
    sc('one subagent', { plan: steps(PLAN_WAF, 1), cost: cost(2), mood: mood('delegating') }, { ag: [agent(0, 'running', now)] }),
    sc('a commit and its pipeline', {
      plan: steps(PLAN_WAF, 2), cost: cost(3), made, mood: mood('working-terminal', 'Git'), targets: [API], snaps: { [keyOf(API)]: apiMr(jobs(API, STAGES, ['success', 'success', 'running', 'created', 'created']), { mergeStatus: 'ci_still_running' }) }, commit: commit('3f9c2ab', 'Add WAF rules for /v1', ['success', 'success', 'running', 'created', 'created']),
    }, { ag: [agent(0, 'completed', now, { endedAt: since(40_000) })] }),
    sc('a job failed', {
      plan: steps(PLAN_WAF, 2), cost: cost(4), made, mood: mood('error', 'GitLab'), targets: [API], snaps: { [keyOf(API)]: apiMr(jobs(API, STAGES, ['success', 'success', 'failed', 'skipped', 'skipped']), { mergeStatus: 'ci_must_pass' }) }, commit: commit('3f9c2ab', 'Add WAF rules for /v1', ['success', 'success', 'failed', 'skipped', 'skipped']),
    }),
    sc('Atlantis plan, a bot thread, approvals', {
      plan: steps(PLAN_WAF, 3), cost: cost(5), made, mood: mood('reading', 'GitLab'), targets: [API], snaps: { [keyOf(API)]: apiMr(jobs(API, STAGES, green), review) }, commit: commit('b72e5d1', 'Fix the rule order for health checks', green),
    }),
    sc('merge requests by who acts next', {
      plan: steps(PLAN_WAF, 3), cost: cost(6), made, mood: mood('searching', 'GitLab'), targets: otherTargets, snaps: others, open: { 'mr-closed': true, ...mrFolds },
    }, { live: true }),
    sc('helpers at work', { plan: steps(PLAN_WAF, 3), cost: cost(7), made, mood: mood('delegating') }, {
      ag: [agent(1, 'running', now), agent(2, 'running', now)], kids: [kid(0, 'working', now)],
    }),
    sc('prod, can write', {
      plan: steps(PLAN_WAF, 4), cost: cost(8), made, aws: prodWrite, mood: mood('working-terminal', 'AWS'), risks: fresh ? [force, apply] : [apply], speak: fresh ? warn(force) : say('running on prod', 'demo-prod · Admin · terraform apply', 'red'),
      targets: [API], snaps: { [keyOf(API)]: apiMr(jobs(API, STAGES, green), { mergeStatus: 'mergeable', approvals: { required: 2, left: 0, by: ['reviewer', 'lead'] }, atlantis: { status: 'applied', add: 3, change: 1, destroy: 0, risk: 'Low', note: '' } }) },
    }, { live: true }),
    sc('merged, the deploy runs', {
      plan: steps(PLAN_WAF, 5), cost: cost(9), made, aws: prodRead, mood: mood('reading', 'AWS'), risks: [...(fresh ? [merge] : []), { ...force, at: since(3 * MIN) }, apply], speak: fresh ? warn(merge) : say('reading prod', 'demo-prod · ReadOnly · aws wafv2 get-web-acl', 'amber'), targets: [API], snaps: { [keyOf(API)]: merged(['success', 'running', 'created']) },
    }, { live: true }),
    sc('the deploy passed, prod lapsed', {
      plan: steps(PLAN_WAF, 6), cost: cost(10), made, aws: prodLapsed, mood: mood('success', 'GitLab'), risks: [...(fresh ? [destroy] : []), { ...merge, at: since(4 * MIN) }, { ...force, at: since(7 * MIN) }], speak: fresh ? warn(destroy) : say('main pipeline passed', 'api-gateway !12', 'green'), targets: [API], snaps: { [keyOf(API)]: merged(['success', 'success', 'success']) }, open: { 'mr-closed': true },
    }, { live: true }),
    sc('Jira, Slack and links', { plan: steps(PLAN_WAF, 6), cost: cost(11), made, mood: mood('reading', 'Jira'), tickets, ticketOrder: Object.keys(tickets), links, open: { 'jira-done': true } }),
    sc('what the session is connected to', {
      plan: steps(PLAN_WAF, 6), cost: cost(12), made, mood: mood('idle'), access, used, targets: [API], snaps: { [keyOf(API)]: merged(['success', 'success', 'success']) }, open: { 'card-st': true },
    }, { tab: 'more' }),
    sc('a scene in Blender', { focus: clip, plan: steps(PLAN_CLIP, 1), cost: cost(13), mood: mood('editing', 'Blender') }, {
      live: true, cr: { apps: [{ ...BLEND, at: since(MIN) }], jobs: [blend(36 + sec * 3)] },
    }),
    sc('a child session renders', { focus: clip, plan: steps(PLAN_CLIP, 2), cost: cost(14), mood: mood('delegating') }, {
      kids: [kid(1, 'working', now)], live: true,
      cr: { apps: [{ ...BLEND, at: since(2 * MIN) }, { ...RESOLVE, at: since(30_000) }], jobs: [blend(132 + sec * 3), cards(14 + sec), cut(30 + sec * 2)] },
    }),
    sc('every way a helper ends or waits', { focus: clip, plan: steps(PLAN_CLIP, 2), cost: cost(15), mood: mood('waiting-for-you'), speak: say('a question for you', '', 'amber') }, {
      ag: [agent(0, 'pending', now), agent(1, 'completed', now, { endedAt: since(1_000) }), agent(2, 'failed', now, { endedAt: since(1_000), label: 'Tests failed' }), agent(3, 'idle', now)],
      kids: [kid(1, 'waiting', now), { id: 'demo-s2', title: 'docs-refresh', state: 'idle', report: 'Updated the WAF runbook and the gateway README; both link the new dashboard.', at: since(4 * MIN) }],
      cr: { apps: [{ ...BLEND, at: since(3 * MIN) }, { ...RESOLVE, at: since(MIN) }], jobs: [blend(240), cards(36), cut(100)] },
    }),
    sc('an update is ready', { focus: clip, plan: steps(PLAN_CLIP, 3), cost: { ...cost(17), usd: 47.9, contrib: CONTRIB }, tokens: usedTokens, mood: mood('success'), update: nextVersion(VERSION) }, {
      tab: 'usage',
      // Where the money went: the helpers this session sent, priced from their transcripts, and the sessions it started.
      ag: [
        agent(0, 'completed', now, { endedAt: since(9 * MIN), usage: { ...agent(0, 'completed', now).usage!, priced: 1.7 } }),
        agent(1, 'completed', now, { endedAt: since(6 * MIN), usage: { ...agent(1, 'completed', now).usage!, priced: 3.7 } }),
        agent(2, 'completed', now, { endedAt: since(2 * MIN), usage: { ...agent(2, 'completed', now).usage!, priced: 1.2 } }),
      ],
      kids: [
        { ...kid(1, 'idle', now), usage: { ...kid(1, 'idle', now).usage!, priced: 6.4 } },
        { ...kid(0, 'idle', now), title: 'docs-refresh', usage: { ...kid(0, 'idle', now).usage!, priced: 2.1 } },
      ],
    }),
    // Added after the first loop was storyboarded: numbers 1-17 stay as they are.
    sc('an empty pane', { focus: { title: 'Add a WAF to the API', prompt: '', at: 0 }, plan: [], cost: { ...cost(0), usd: 0.02 }, mood: mood('idle') }, { hint: true }),
    sc('Settings, Anime extras on', {
      focus: clip, plan: steps(PLAN_CLIP, 2), cost: cost(16), mood: mood('listening'), open: { 'card-set': true }, settings: switches(t >= 3_000), channel: t >= 6_000 ? 'dev' : 'stable',
      speak: t >= 3_500 ? say("hi, I'm Hexa", 'I keep an eye on this session with you', 'gold') : null,
    }, { live: true, tab: 'more' }),
    sc('agents and sessions at work', { plan: steps(PLAN_WAF, 3), cost: cost(7), made, mood: mood('delegating') }, {
      ag: [
        agent(0, 'running', now, { tokens: 41_000 }),
        agent(1, 'running', now, { tokens: 150_000, tool: 'Bash pytest tests/waf', toolAt: since(4_000) }),
        // Between tool calls: its latest summary in place of a tool; near the end of its context.
        agent(2, 'running', now, { tokens: 184_000, tool: undefined, toolAt: undefined, label: 'Found 3 routes without a rule · writing them up' }),
      ],
      kids: [kid(0, 'working', now), { ...kid(1, 'working', now), tool: 'Bash Render the title cards' }],
    }),
    // One still pane with every card on it at once, for a shot that scrolls it top to bottom (`hold 21`).
    // Anime extras follow the account, so it can be filmed with them off and on.
    {
      name: 'everything at once', live: true, tab: 'work',
      ag: [
        agent(0, 'running', now, { tokens: 41_000 }),
        agent(1, 'running', now, { tokens: 150_000, tool: 'Bash pytest tests/waf', toolAt: since(4_000) }),
        agent(2, 'running', now, { tokens: 184_000, tool: 'Read listener_rules.tf', toolAt: since(2_000) }),
        agent(3, 'completed', now, { endedAt: since(50_000), description: 'Check the WAF rule order' }),
        agent(4, 'failed', now, { endedAt: since(20_000), description: 'Load-test the block page', label: 'Tests failed' }),
      ],
      kids: [kid(0, 'working', now), kid(1, 'waiting', now)],
      cr: {
        apps: [{ ...BLEND, at: since(MIN) }, { ...RESOLVE, at: since(30_000) }],
        jobs: [blend(96 + Math.floor(sec / 2)), cards(14 + Math.floor(sec / 4)), cut(30 + Math.floor(sec / 3))],
      },
      world: w({
        plan: steps(PLAN_WAF, 3), cost: cost(9), made, mood: mood('listening'), update: nextVersion(VERSION),
        // Under a prod write role, its earlier risky actions listed (none hot, so the title shows PROD · write).
        aws: prodWrite, risks: [{ ...force, at: since(3 * MIN) }, { ...apply, at: since(6 * MIN) }],
        // Work in progress: the commit with its MR (Atlantis, a bot thread, approvals missing), a failed job, a
        // running pipeline and a merged MR's deploy; the rest under Merge requests, one row's jobs open.
        targets: [API, ...otherTargets, SHIP],
        snaps: {
          ...others,
          [keyOf(API)]: apiMr(jobs(API, STAGES, green), review),
          [keyOf(LOGS)]: { ...others[keyOf(LOGS)]!, updatedAt: since(5 * MIN) },
          [keyOf(SHIP)]: shipped(['success', 'running', 'created']),
        },
        commit: commit('b72e5d1', 'Fix the rule order for health checks', ['success', 'success', 'success', 'running', 'created']),
        tickets, ticketOrder: Object.keys(tickets), links, access, used,
        open: { 'mr-closed': true, 'jira-done': true, 'card-st': true, 'card-set': true, [`mrjobs-${keyOf(TLS)}`]: true },
      }),
    },
    // The green offer pressed: installing, then installed with /reload-plugins in the prompt box; her words as
    // one line under the tiles with Anime extras off, a press copying the command they name.
    sc('an update, press by press', {
      focus: clip, plan: steps(PLAN_CLIP, 3), cost: cost(17), mood: mood('success'), settings: switches(false), update: nextVersion(VERSION),
      updating: t >= 2_500 && t < 5_000, updateStep: t >= 5_000 ? 'installed' : '',
      speak: t >= 5_000 ? { ...say(`Hexa ${nextVersion(VERSION)} installed`, 'press Enter to reload · a press copies /reload-plugins', 'green'), at: since(t - 5_000), copy: '/reload-plugins' } : null,
    }, { tab: 'usage' }),
  ]

  // ---------- the avatar gallery: one variant every 3 s, Anime extras on whatever the account has
  const on = switches(true)
  const g = (name: string, over: Partial<DemoWorld>, ag: SpAgent[] = [], kids: SpKid[] = []): DemoScene => ({
    name, ag, kids, cr: none, world: w({ plan: steps(PLAN_WAF, 3), cost: cost(5), settings: on, ...over }),
  })
  const teal = (i: number, kind: string) => agent(i, 'running', now, { kind })
  const amber = (i: number, kind: string): SpKid => ({ ...kid(i, 'working', now), id: `demo-s${i}`, kind })
  const MOODS = ['idle', 'sleeping', 'thinking', 'listening', 'reading', 'searching', 'editing', 'working-terminal', 'delegating', 'error', 'success', 'waiting-for-you']
  const BADGES = ['GitLab', 'GitHub', 'Git', 'Jira', 'Confluence', 'Slack', 'Datadog', 'AWS', 'Kube', 'ArgoCD', 'Python', 'Node', 'Terminal', 'Creative', 'Blender', 'Resolve', 'HyperFrames']
  const moods: DemoScene[] = [
    ...MOODS.map(m => g(`mood · ${m}`, { mood: mood(m) })),
    g('mood · prod, can write', { mood: mood('working-terminal'), aws: prodWrite }),
    g('mood · prod, read-only', { mood: mood('reading'), aws: prodRead }),
    ...BADGES.map(b => g(`badge · ${b}`, { mood: mood('working-terminal', b) })),
    g('sisters · one subagent', { mood: mood('delegating') }, [teal(0, 'GitLab')]),
    g('sisters · one session', { mood: mood('delegating') }, [], [amber(0, 'Terminal')]),
    g('sisters · two subagents', { mood: mood('delegating') }, [teal(0, 'GitLab'), teal(1, 'Python')]),
    g('sisters · a subagent and a session', { mood: mood('delegating') }, [teal(0, 'Git')], [amber(1, 'Creative')]),
    g('sisters · two sessions', { mood: mood('delegating') }, [], [amber(0, 'Terminal'), amber(1, 'Creative')]),
    g('sisters · three', { mood: mood('delegating') }, [teal(0, 'GitLab'), teal(1, 'Python')], [amber(1, 'Creative')]),
    g('sisters · five helpers, three shown', { mood: mood('delegating') }, [teal(0, 'GitLab'), teal(1, 'Python'), teal(2, 'Git')], [amber(0, 'Terminal'), amber(1, 'Creative')]),
    g('sisters under prod: prod first', { mood: mood('working-terminal', 'AWS'), aws: prodWrite }, [teal(0, 'GitLab'), teal(1, 'Python')]),
    g('cloud · running on prod', { mood: mood('working-terminal', 'AWS'), aws: prodWrite, speak: say('running on prod', 'demo-prod · Admin · terraform apply', 'red') }),
    g('cloud · careful, prod', { mood: mood('listening'), aws: prodWrite, speak: say('careful — prod, can write', '', 'red') }),
    g('cloud · reading prod', { mood: mood('reading', 'AWS'), aws: prodRead, speak: say('reading prod', 'demo-prod · ReadOnly · aws wafv2 get-web-acl', 'amber') }),
    g('cloud · a question', { mood: mood('waiting-for-you'), speak: say('a question for you', '', 'amber') }),
    g('cloud · pipeline passed', { mood: mood('success', 'GitLab'), speak: say('main pipeline passed', 'api-gateway !12', 'green') }),
    g('cloud · pipeline failed', { mood: mood('error', 'GitLab'), speak: say('main pipeline failed', 'api-gateway !12', 'red') }),
    g('cloud · her greeting', { mood: mood('listening'), speak: say("hi, I'm Hexa", 'I keep an eye on this session with you', 'gold') }),
  ]
  return { tour, moods }
}

// The version after this one, for the update line: "0.12.9" → "0.13.0".
export function nextVersion(v: string): string {
  const m = /^(\d+)\.(\d+)/.exec(v)
  return m ? `${m[1]}.${Number(m[2]) + 1}.0` : '1.0.0'
}

export function demoScene(now = Date.now()): (DemoScene & { index: number; count: number; held: boolean }) | null {
  if (!startedAt) return null
  const elapsed = Math.max(0, now - startedAt)
  const all = gallery ? demoMoods(now) : demoScenes(now, held != null ? elapsed : elapsed % DEMO_SCENE_MS)
  const index = held != null ? Math.min(held, all.length - 1) : Math.floor(elapsed / stepMs()) % all.length
  return { ...all[index]!, index, count: all.length, held: held != null }
}

// From the clock: a new scenario redraws the pane, and a render's scenario every two seconds while it runs.
export async function demoTick($: any) {
  const s = demoScene()
  if (!s) return
  const key = s.live ? `${s.index}:${Math.floor((Date.now() - startedAt) / 2000)}` : String(s.index)
  if (key === shown) return
  shown = key
  await updateLive($, l => ({ ...l, demo: key }))
}
