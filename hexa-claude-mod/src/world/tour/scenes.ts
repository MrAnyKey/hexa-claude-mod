import type { AwsUse, MrJob, MrSnapshot, MrTarget, SpAgent, SpCommitPipe, SpCost, SpCreative, SpKid, SpLink, SpRisk, SpStep, SpTicket, SpTokens } from '../../../types'
import type { DemoWorld } from '../demo-types'
import type { CalEvent } from '../../ext/core/meet/calendar'
import { keyOf } from '../../ext/core/git/refs'

// The tour's screens: made-up data, one screen per card or feature, that Claude puts on the pane while it explains it
// (world/tour/tour.ts). A scene names only what differs from BASE. To add one: one object in SCENES; to show it in a
// release's What's new: one entry in changes.ts.

export type TourWorld = Partial<DemoWorld> & { ag?: SpAgent[]; kids?: SpKid[]; cr?: SpCreative }
export type TourScene = {
  id: string
  // The card it is about (a layout id, or 'now'): the pane shows the tab holding it, the card open.
  card: string
  // One line for Claude: what this screen shows.
  what: string
  // What Hexa says on it, written here and not left to the model: Claude says it, in the person's language, and adds
  // nothing of its own.
  says: string
  // What Claude may highlight on it: a card id (its border) or a row's key, with what each is.
  marks: Record<string, string>
  // `next`: a version after the running one, for a screen about an update.
  world: (now: number, next: string) => TourWorld
}

const MIN = 60_000
const HOST = 'gitlab.example.com'
const API: MrTarget = { host: HOST, project: 'acme/api-gateway', iid: 12, forge: 'gitlab' }
const WEB: MrTarget = { host: HOST, project: 'acme/web', iid: 7, forge: 'gitlab' }
const INFRA: MrTarget = { host: HOST, project: 'acme/infra', iid: 15, forge: 'gitlab' }
const mrUrl = (t: MrTarget) => `https://${t.host}/${t.project}/-/merge_requests/${t.iid}`
const repo = (t: MrTarget) => `https://${t.host}/${t.project}`
const STAGES: [string, string][] = [['build', 'build'], ['lint', 'build'], ['unit-tests', 'test'], ['integration', 'test'], ['tf-plan', 'plan']]

function jobs(t: MrTarget, states: string[]): MrJob[] {
  return STAGES.map(([name, stage], i) => ({ name, stage, status: states[i] ?? 'created', allowFailure: false, url: `${repo(t)}/-/jobs/${900 + t.iid * 10 + i}` }))
}
const statusOf = (js: MrJob[]) => (js.some(j => j.status === 'failed') ? 'failed' : js.some(j => /running|pending|created/.test(j.status)) ? 'running' : 'success')
function snap(t: MrTarget, title: string, now: number, states: string[], over: Partial<MrSnapshot> = {}): MrSnapshot {
  const js = jobs(t, states)
  return {
    title, state: 'opened', url: mrUrl(t), mergeStatus: 'mergeable', pipelineStatus: statusOf(js), pipelineUrl: `${repo(t)}/-/pipelines/${700 + t.iid}`, jobs: js,
    atlantis: null, threads: [], fetchedAt: now, updatedAt: now - 3 * MIN, approvals: { required: 2, left: 0, by: ['reviewer'] }, reviewers: ['@platform'],
    branch: `ops-${100 + t.iid}`, target: 'main', threadsTotal: 0, ...over,
  }
}
const GREEN = ['success', 'success', 'success', 'success', 'success']
const PLAN = ['Read the gateway config', 'Write the WAF rules', 'Open the merge request', 'Get the plan reviewed', 'Roll it out']
const steps = (at: number): SpStep[] => PLAN.map((content, i) => ({ content, status: i < at ? 'completed' : i === at ? 'in_progress' : 'pending' }))
function cost(now: number, n: number): SpCost {
  const week = new Date(now + 4 * 24 * 60 * MIN).toISOString()
  return {
    usd: 1.2 + n * 0.4, isUnknownPrice: false, contextPct: 18 + n * 3, startedAt: now - (20 + n * 3) * MIN, at: now, plan: 'Max 20x',
    limits: [{ kind: 'five_hour', pct: 24 + n * 3, resetsAt: new Date(now + 3 * 60 * MIN).toISOString() }, { kind: 'seven_day', pct: 41 + n, resetsAt: week }],
  }
}
function agent(i: number, now: number, over: Partial<SpAgent> = {}): SpAgent {
  const a = [
    { type: 'Explore', description: 'Find where the gateway routes are set', kind: 'GitLab', tool: 'Grep listener_rules' },
    { type: 'general-purpose', description: 'Write the WAF rule tests', kind: 'Python', tool: 'Bash Run the tests' },
  ][i % 2]!
  return {
    id: `tour-a${i}`, description: a.description, type: a.type, status: 'running', label: '', startTime: now - (i + 1) * 50_000, tokens: 20_000 + i * 18_000, window: 200_000,
    tool: a.tool, kind: a.kind, toolAt: now - 2_000, usage: { input: 2_000, cacheWrite: 30_000, cacheRead: 80_000 + i * 40_000, output: 2_600, usd: 0.2 + i * 0.2 }, ...over,
  }
}
const ticket = (key: string, summary: string, status: string, category: string, now: number): SpTicket => ({
  key, url: `https://jira.example.com/browse/${key}`, summary, status, category, assignee: 'unassigned', type: 'Task', error: '', fetchedAt: now,
})
const TOKENS: SpTokens = { input: 14_000, cacheWrite: 1_900_000, cacheRead: 38_000_000, output: 310_000 }

// What every scene starts from: a session working on a WAF for an API, a step into its plan, nothing else open.
export function base(now: number): DemoWorld {
  return {
    focus: { title: 'Add a WAF to the API', prompt: 'Put a WAF in front of the public API and roll it out, with the usual review.', at: now - 12 * MIN },
    plan: steps(1), cost: cost(now, 1), made: [], targets: [], snaps: {}, commit: null, links: [], tickets: {}, ticketOrder: [], access: [], aws: [], used: {},
    open: {}, mood: { state: 'thinking', at: now - 2_000 }, speak: null, update: '', updating: false, updateStep: '', channel: 'stable',
  }
}

export const SCENES: TourScene[] = [
  {
    id: 'now', card: 'now', what: 'The Now card, always on top: what the session works on, the plan and its step, the cost and the limits.',
    marks: { now: 'the whole Now card', 'now-bar': 'the plan\'s progress', 'now-s': 'the step running now' },
    says: 'This is my Now card, always on top: what this session works on, its plan and the step it is on, what the session costs and how much of your limits is used. A press on ▸ shows the other limits.',
    world: now => ({ plan: steps(2), cost: cost(now, 3) }),
  },
  {
    id: 'agents', card: 'agents', what: 'Agents and sessions: the subagents this session started and the sessions it opened, what each is doing and what it costs.',
    marks: { agents: 'the Agents & sessions card' },
    says: 'Agents & sessions lists every subagent this session started and every session it opened: what each is doing now, how full its context is, how it ended, and who waits for you. A press on a title opens it.',
    world: now => ({
      ag: [agent(0, now), agent(1, now)],
      kids: [{ id: 'tour-s1', title: 'deploy-staging', state: 'working', tool: 'Bash Apply the plan', kind: 'Terminal', toolAt: now - 3_000, at: now - 20_000, usage: { input: 9_000, cacheWrite: 200_000, cacheRead: 3_900_000, output: 50_000 } }],
    }),
  },
  {
    id: 'pipeline', card: 'pipeline', what: 'Work in progress: the session\'s last commit and the pipeline it started, job by job; a failed job says why.',
    marks: { pipeline: 'the Work in progress card' },
    says: 'Work in progress shows the commit or merge request at hand: its pipeline as one strip, why a job failed, the Atlantis plan, open threads and missing approvals.',
    world: now => {
      const js = jobs(API, ['success', 'success', 'running', 'created', 'created'])
      const commit: SpCommitPipe = { forge: 'gitlab', host: HOST, project: API.project, sha: '3f9a2c1', title: 'Add the WAF rules', url: `${repo(API)}/-/commit/3f9a2c1`, status: statusOf(js), pipelineUrl: `${repo(API)}/-/pipelines/850`, jobs: js, fetchedAt: now, branch: 'ops-123-waf', at: now - MIN }
      return { plan: steps(2), commit }
    },
  },
  {
    id: 'mrs', card: 'mrs', what: 'Merge requests the session touched, grouped by who acts next: their pipeline, approvals, threads and Atlantis plans.',
    marks: { mrs: 'the Merge requests card' },
    says: 'Merge requests lists every GitLab merge request and GitHub pull request the session touched, grouped by who acts next: needs fixing, waiting for approval, ready to merge.',
    world: now => ({
      plan: steps(3),
      targets: [API, WEB, INFRA],
      snaps: {
        [keyOf(API)]: snap(API, 'OPS-123 Add a WAF in front of the API', now, GREEN, { mergeStatus: 'not_approved', updatedAt: now - 9 * 60 * MIN, approvals: { required: 2, left: 1, by: ['reviewer'] }, atlantis: { status: 'planned', add: 3, change: 1, destroy: 0, risk: 'Low', note: '' } }),
        [keyOf(WEB)]: snap(WEB, 'Bump the base image', now, GREEN, { mergeStatus: 'mergeable', updatedAt: now - 10 * 60 * MIN }),
        [keyOf(INFRA)]: snap(INFRA, 'OPS-121 Rotate the TLS certificates', now, ['success', 'success', 'failed', 'skipped', 'skipped'], { mergeStatus: 'ci_must_pass', updatedAt: now - 12 * 60 * MIN }),
      },
    }),
  },
  {
    id: 'jira', card: 'jira', what: 'Jira tickets the session mentions, with their status, read live.',
    marks: { jira: 'the Jira card' },
    says: 'Jira shows the tickets the session mentions, with their status as it is now.',
    world: now => ({
      tickets: {
        'OPS-123': ticket('OPS-123', 'Add a WAF in front of the public API', 'In Review', 'indeterminate', now),
        'OPS-121': ticket('OPS-121', 'Rotate the gateway TLS certificates', 'To Do', 'new', now),
        'OPS-118': ticket('OPS-118', 'Raise the gateway rate limit', 'Done', 'done', now),
      },
      ticketOrder: ['OPS-123', 'OPS-121', 'OPS-118'],
    }),
  },
  {
    id: 'creative', card: 'creative', what: 'Creative apps: the Blender scene or the DaVinci Resolve timeline the session works in, and a render with frame N of M and the time left.',
    marks: { creative: 'the Creative apps card' },
    says: 'Creative apps shows the Blender scene or the DaVinci Resolve timeline the session works in, and a render with frame N of M and the time left.',
    world: now => ({
      cr: {
        apps: [{ app: 'blender', file: 'waf-explainer.blend', scene: 'Shield', start: 1, end: 240, at: now - MIN }],
        jobs: [{ id: 'tour-j1', app: 'blender', label: 'waf-explainer.blend · Shield', done: 96, total: 240, status: 'running', startedAt: now - 5 * MIN, updatedAt: now, seen: { at: now - 4 * MIN, done: 20 } }],
      },
    }),
  },
  {
    id: 'links', card: 'links', what: 'Links: runbooks, dashboards and consoles the session opened, each with its service\'s mark.',
    marks: { links: 'the Links card' },
    says: 'Links keeps every other page the session opened, such as runbooks, dashboards and consoles, each with its service\'s mark.',
    world: now => ({
      links: [
        { url: 'https://wiki.example.com/display/OPS/WAF+rollout', kind: 'Confluence', label: 'WAF rollout runbook', src: 'agent', at: now - 14 * MIN },
        { url: 'https://metrics.example.com/dashboard/api-edge', kind: 'Datadog', label: 'API edge · blocked requests', src: 'agent', at: now - 6 * MIN },
        { url: 'https://console.example.com/wafv2/webacl/demo-api', kind: 'AWS', label: 'Web ACL · demo-api', src: 'agent', at: now - 3 * MIN },
      ] as SpLink[],
    }),
  },
  {
    id: 'docs', card: 'docs', what: 'Docs: the Google documents the session read or edited, grouped by their Drive folder; › asks Claude to summarise one.',
    marks: { docs: 'the Docs card' },
    says: 'Docs shows the Google documents the session read or edited, grouped by their Drive folder; › asks Claude to summarise one.',
    world: now => ({
      links: [
        { url: 'https://docs.example.com/document/d/tour-rollout/edit', kind: 'Google Doc', label: 'WAF rollout plan', at: now - 12 * MIN, edited: now - 5 * MIN },
        { url: 'https://docs.example.com/spreadsheets/d/tour-limits/edit', kind: 'Google Sheet', label: 'Rate limits by client', at: now - 9 * MIN },
      ] as SpLink[],
      folders: { 'https://docs.example.com/document/d/tour-rollout/edit': 'WAF rollout', 'https://docs.example.com/spreadsheets/d/tour-limits/edit': 'My Drive' },
    }),
  },
  {
    id: 'slack', card: 'slack', what: 'Slack: the threads the session read or wrote in, each with its channel, who wrote and when.',
    marks: { slack: 'the Slack card' },
    says: 'Slack shows the threads the session read or wrote in, with the channel and who wrote.',
    world: now => ({
      links: [
        { url: 'https://chat.example.com/archives/C0TOUR001/p1764300000000100', kind: 'Slack', label: 'Can the WAF go on for /v1 this week?', sub: 'on-call', src: 'person', at: now - 17 * MIN },
        { url: 'https://chat.example.com/archives/C0TOUR002/p1764300600000200', kind: 'Slack', label: 'Release window: Thursday 14:00', sub: 'release-bot', src: 'agent', at: now - 8 * MIN },
      ] as SpLink[],
    }),
  },
  {
    id: 'meetings', card: 'meetings', what: 'Meetings: today\'s meetings from the calendar connector with Join and their documents; the Now card names the one running and the next.',
    marks: { meetings: 'the Meetings card', 'now-next': 'the meeting running now, in the Now card', 'now-after': 'the meeting after it, in the Now card' },
    says: 'With a calendar connector, Meetings lists today\'s meetings with Join and their documents, and my Now card names the meeting running now and the one after it.',
    world: now => {
      const ev = (id: string, title: string, start: number, mins: number): CalEvent => ({
        id, title, start, end: start + mins * MIN, allDay: false, join: `https://meet.example.com/${id}`, link: `https://calendar.example.com/event/${id}`, docs: [],
      })
      return {
        calendar: { found: true, at: now - MIN, events: [ev('tour-sync', 'Product sync', now - 10 * MIN, 30), ev('tour-review', 'Design review', now + 25 * MIN, 30), ev('tour-one', '1:1 with the team lead', now + 150 * MIN, 30)] },
        used: { calendar: now - MIN },
      }
    },
  },
  {
    id: 'prod', card: 'now', what: 'Prod: while the session holds a prod role, the Now card says so in red (can write) or amber (read-only), and a risky command is flagged.',
    marks: { now: 'the Now card with its PROD pill' },
    says: 'While the session holds a production role, my Now card says so: PROD · write in red, PROD · read in amber.',
    world: now => ({ aws: [{ name: 'demo-prod/000000000000/AdminAccess', at: now - 20_000 }] as AwsUse[], mood: { state: 'working-terminal', at: now - 2_000, tool: 'AWS' } }),
  },
  {
    id: 'danger', card: 'now', what: 'Risky actions: while a force push or a terraform destroy runs, the Now card\'s title pill reads DANGER (CAUTION for one that writes where others work), and she warns you.',
    marks: { now: 'the Now card with its DANGER pill' },
    says: 'While a risky command runs, such as a force push or terraform destroy, the title pill turns DANGER; one that writes where others work reads CAUTION. The command still runs: I only show it.',
    world: now => ({
      risks: [{ level: 'red', label: 'force push', detail: 'git push --force origin ops-123-waf', at: now - 1_000, running: true }] as SpRisk[],
      mood: { state: 'working-terminal', at: now - 2_000, tool: 'Git' },
    }),
  },
  {
    id: 'usage', card: 'usage', what: 'Usage: what the session cost, where the money went, the limits, and hints on what made it expensive.',
    marks: { usage: 'the Usage cards' },
    says: 'Usage shows what the session cost and where the money went: the cache, the context, cost per hour, and hints on what cost money without need.',
    world: now => ({ cost: cost(now, 6), tokens: TOKENS }),
  },
  {
    id: 'status', card: 'status', what: 'Status: what the session is connected to (MCP servers, CLIs) and whether each answers.',
    marks: { status: 'the Status card' },
    says: 'Status lists the connectors and command-line logins in use and whether each answers; when one is down, the card opens by itself.',
    world: now => ({
      access: [
        { name: 'GitLab MCP', ok: true, detail: '', isProd: false },
        { name: 'Atlassian MCP', ok: true, detail: '', isProd: false },
        { name: 'Datadog MCP', ok: false, detail: 'timed out · reconnect it', isProd: false },
        { name: 'glab', ok: true, detail: 'as demo-bot', isProd: false },
      ],
      used: { 'GitLab MCP': now - MIN, 'Atlassian MCP': now - 2 * MIN, 'Datadog MCP': now - 4 * MIN },
    }),
  },
  {
    id: 'avatar', card: 'now', what: 'Hexa herself (Settings → Anime extras, off by default): beside the Now card, her face follows the session, a badge shows the tool she is on, and she says what matters in a cloud.',
    marks: { now: 'the Now card with Hexa beside it' },
    says: 'With Anime extras on in Settings, I sit beside the Now card: my face follows the session, a badge shows the tool I am on, and I say what matters in a cloud. It is off by default.',
    world: now => ({
      settings: { showAvatar: true, avatarSpeech: true, progressBand: true, paneButton: false, autoUpdate: false, nerdFont: false, cliAvatar: 'auto', paneTheme: '', avatarArt: '', hideMeetingTitles: 'meetings', layoutChoice: 'default' },
      mood: { state: 'listening', at: now - 2_000 },
      speak: { text: "hi, I'm Hexa", sub: 'I keep an eye on this session with you', tone: 'gold', at: now - 500 },
    }),
  },
  {
    id: 'settings', card: 'settings', what: 'Settings: the pane, Anime extras, the progress band, the channel, the layout, automatic updates and the pane\'s theme.',
    marks: { settings: 'the Settings card' },
    says: 'Settings holds every switch, per account: the pane, Anime extras, the progress band, the channel, the layout, updates and my theme. To move one of my cards to another tab, ask Claude in the chat with "Hexa" in the words, like "in Hexa, move the Jira card to More".',
    world: () => ({ open: { 'card-set': true } }),
  },
  {
    id: 'hexa', card: 'feedback', what: 'The Hexa card, last on More: this tour and What\'s new, each in a new session, and a bug or a feature request with your versions filled in.',
    marks: { feedback: 'the Hexa card' },
    says: 'My Hexa card, last on More, starts this tour and What\'s new, each in a new session, and opens a bug report or a feature request with your versions filled in.',
    world: () => ({}),
  },
  {
    id: 'whats-new', card: 'now', what: 'After an update: the Now card says "Now on Hexa X · what\'s new" for a day and Hexa says "Hexa X is here"; a press shows what that version changed, one part at a time.',
    marks: { 'now-whats': 'the What\'s new line in the Now card' },
    says: 'After an update my Now card says "Now on Hexa X · what\'s new" for a day; a press walks you through what that version changed.',
    world: (now, next) => ({ whatsNew: { from: '', to: next, at: now - MIN } }),
  },
  {
    id: 'update', card: 'now', what: 'An update: a new version shows in the Now card, one press puts it in, and /reload-plugins waits in the prompt box.',
    marks: { 'now-upd': 'the update line' },
    says: 'When a new version of me is out, my Now card says so with one press to update; with Update automatically on, it goes in by itself. Then /reload-plugins waits in your prompt box.',
    world: (_now, next) => ({ update: next, updateStep: 'installed' }),
  },
]

export const sceneOf = (id: string) => SCENES.find(s => s.id === id)
