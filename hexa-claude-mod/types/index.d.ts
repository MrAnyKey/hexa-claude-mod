// forge: 'gitlab' | 'github' | 'gitea', or a Hexa plugin's id.
export type MrTarget = { host: string; project: string; iid: number; forge?: string }

// A check or a CI job. `hint`: what to do about it, in its forge's words (a failure's cause and remedy, how to start a
// manual job): the forge's reading writes it, so the cards say it without knowing the forge.
export type MrJob = { name: string; stage: string; status: string; allowFailure: boolean; url: string; reason?: string; hint?: string }

export type MrThread = { author: string; isBot: boolean; text: string; url: string; replied?: boolean }

export type MrAtlantis = {
  status: string
  add: number
  change: number
  destroy: number
  risk: string
  note: string
}

// Where a request stands before it can merge, in Hexa's own words (spelled as GitLab does; GitHub's reading and every
// extension's map their forge onto these, so the cards and the buckets read one vocabulary): mergeable; waiting for an
// approval or answering requested changes; its checks failing or still running; in conflict or behind its target; a
// draft; threads to resolve; blocked for another reason; '' unknown.
export type MergeState =
  | 'mergeable'
  | 'not_approved'
  | 'requested_changes'
  | 'ci_must_pass'
  | 'ci_still_running'
  | 'conflict'
  | 'need_rebase'
  | 'draft_status'
  | 'discussions_not_resolved'
  | 'blocked_status'
  | ''

export type MrSnapshot = {
  // A forge's own: what the summary said at the last read, and when the detail was last read (gitlab/api.ts).
  seen?: string
  fullAt?: number
  // The last read failed (why); the next good read clears it.
  error?: string
  title: string
  state: string
  url: string
  // A MergeState; a value a forge says that is not one of them is kept as it came (and shown as such).
  mergeStatus: MergeState | (string & {})
  pipelineStatus: string
  pipelineUrl: string
  jobs: MrJob[]
  atlantis: MrAtlantis | null
  threads: MrThread[]
  fetchedAt: number
  updatedAt?: number
  approvals?: { required: number; left: number; by: string[] }
  reviewers?: string[]
  branch?: string
  target?: string
  threadsTotal?: number
  // A merged request: when it merged, and the pipeline its merge commit started on the target branch (often the deploy).
  mergedAt?: number
  post?: { sha: string; ref: string; status: string; url: string; jobs: MrJob[]; updatedAt: number }
}

// One read of an extension's own data (ItemKind in src/ext/types.ts): its kind, its answer, when, and why it failed.
// Where the read-back of the session's transcript stopped and what it summed (work/children.ts).
export type SpReadback = { v: string; path: string; head: string; offset: number; subs: Record<string, number>; tokens: SpTokens; kids: { id: string; title: string; local?: string; waiting?: boolean; report?: string; offset: number }[]; linked: string[] | null }

export type SpItem = { kind: string; key: string; data: unknown; fetchedAt: number; error?: string; fails?: number }
export type SpItems = Record<string, Record<string, SpItem>>

// `edited`: when this session last changed the document's content (a Google document).
export type SpLink = { url: string; kind: string; label: string; sub?: string; src?: 'person' | 'agent'; at: number; edited?: number }

export type SpTicket = {
  key: string
  url: string
  summary: string
  status: string
  category: string
  assignee: string
  type?: string
  error: string
  fetchedAt: number
}

export type SpAccess = { name: string; ok: boolean | null; detail: string; extra?: string; isProd: boolean }

export type AwsUse = { name: string; at: number }

export type SpStep = { content: string; status: 'pending' | 'in_progress' | 'completed' }

export type SpRecap = { text: string; at: number }

export type SpMade = { kind: 'commit' | 'mr'; label: string; detail: string; url: string; at: number }

export type SpCommitPipe = {
  forge?: string
  branch?: string
  at?: number
  host: string
  project: string
  sha: string
  title: string
  url: string
  status: string
  pipelineUrl: string
  jobs: MrJob[]
  fetchedAt: number
  error?: string
}

export type SpFocus = { title: string; prompt: string; at: number }

export type SpLimit = { kind: string; pct: number; resetsAt?: string }
export type SpExtra = { enabled: boolean; limit: number | null; used: number | null; pct: number | null; currency: string | null }
export type SpCost = { contrib?: SpContrib[]; usd: number; isUnknownPrice: boolean; contextPct: number; startedAt: number; at: number; limits?: SpLimit[]; plan?: string; account?: string; diag?: string; extra?: SpExtra }

// A child session this one started (its Claude session id and title): items it brings are marked with it.
export type SpFrom = { id: string; title: string }
// A long render this session or a child started, and how far it got: Blender and HyperFrames from the shell
// (`task` the background task's id, `log` the file its output goes to), Resolve through its MCP. `done` and
// `total` count frames, or percent for Resolve.
export type SpJob = {
  id: string
  app: 'blender' | 'hyperframes' | 'resolve'
  label: string
  done: number
  total: number
  start?: number
  frame?: number
  status: 'running' | 'done' | 'failed'
  startedAt: number
  updatedAt: number
  seen?: { at: number; done: number }
  leftMs?: number
  log?: string
  task?: string
  from?: SpFrom
  // A script named render… (`node render.mjs`): only a candidate, shown once it prints `@hf-progress` (`shownJob`).
  script?: boolean
}
// A creative app a session worked in: Blender's file and scene, or Resolve's project and timeline.
export type SpApp = {
  app: 'blender' | 'resolve'
  file?: string
  scene?: string
  start?: number
  end?: number
  project?: string
  timeline?: string
  at: number
  from?: SpFrom
}
export type SpCreative = { apps: SpApp[]; jobs: SpJob[] }
// A risky action the session took (risk.ts): red destroys, amber writes where others work; `prod` when a prod
// context held, which made it red.
export type SpRisk = { level: 'red' | 'amber'; label: string; detail: string; at: number; prod?: boolean; running?: boolean; endedAt?: number }
// A session this one started: whether it works now, waits on the person or is done with its turn, what it does now
// and the start of its last report.
// Tokens a session or a subagent used: fresh input, cache writes and reads, output; `usd` where the engine prices it.
// `usd`: the engine's figure where it has one; `priced`: the replies priced with Hexa's table (`unpriced` when a model had
// no price); `byModel`: that $ by model family; `buckets`: that $ by ten minutes (start ms).
export type SpTokens = { input: number; cacheWrite: number; cacheRead: number; output: number; usd?: number; model?: string; priced?: number; unpriced?: boolean; reading?: number; byModel?: Record<string, number>; buckets?: Record<string, number>; advice?: SpAdvice }
// What a thread's transcript says about how it spends (shared/advice.ts): summed as it is read, the hints made from it.
export type SpAdvice = {
  replies: number
  usd: number
  lastAt?: number
  lastModel?: string
  lastEffort?: string
  lastPrompt?: number
  // The next reply follows a compaction (its cache write is expected).
  compacted?: boolean
  // The turn now running was not started by the person (a notification, another session, a loop).
  away?: boolean
  // A 1-hour cache write was seen: the thread's cache lives an hour, not five minutes.
  hour?: boolean
  rebuild: { idle: number; idleUsd: number; model: number; modelUsd: number; other: number; otherUsd: number }
  huge: { n: number; tokens: number; usd: number; carry: number }
  carried: { n: number; usd: number; tokens: number; size?: number }
  awayUsd: number
  reads: number
  calls: number
  streak: Record<string, { n: number; fail: number; label: string }>
  loop?: { label: string; n: number; fail: boolean }
  pending: Record<string, string>
}
// The /usage report's "What's contributing to your usage": one window (last 24 h, last 7 d) with its rows.
export type SpContrib = { window: string; head: string; rows: { pct: number; text: string; detail?: string }[]; tops: string[] }
// The pane's tabs and their cards (hooks/layout.ts), from ~/.hexa/config/layout.json.
export type SpLayout = { tabs: { id: string; label: string; cards: string[] }[] }
// A pane theme from ~/.hexa/themes (config/themes.ts): its id (the file's name), the name Settings shows, colours by role.
export type SpThemeRole = 'plate' | 'line' | 'tip' | 'tipText' | 'tipDim' | 'track' | 'accent' | 'success' | 'warning' | 'error' | 'merged' | 'claude' | 'muted' | 'text'
export type SpTheme = { id: string; label: string; colors: Partial<Record<SpThemeRole, string>> }
// What Hexa itself is doing, as the pane shows it (engine/state.ts → live): its version and a newer one, an update,
// a refresh, whether the pane is open, the person's name, the avatar's frames and sleep, the band's finish, the
// account's options. Written by the module that knows; read by the render, so a change redraws on its own.
export type SpLive = {
  version: string
  newer: string
  update: string
  updating: boolean
  refreshing: boolean
  paneOpen: boolean
  me: string
  petAt: number
  asleep: boolean
  bandShown: number
  busyKids: boolean
  opts: Record<string, boolean | string>
  // The demo's scenario shown now ('' when it doesn't run): a new one redraws the pane.
  demo: string
  // When the Settings card asked "Close pane?".
  closeAskAt: number
  // When Settings → Reset was pressed over the person's own layout (a second press within 5 s writes the default).
  resetAskAt?: number
  // The hint or suggestion last handed to Claude ("Ask Claude ›"), and when: its row says so for a few seconds.
  handed?: { key: string; at: number }
  // The band's details unfolded for this state of its line ("helpers", "waits", "failed"), or none.
  bandOpen?: string
  // An update's step while the press on the green offer runs it: 'installing', 'installed', 'failed: <why>'.
  updateStep?: string
  // The release channel this copy is on: 'stable', 'dev', or '' when loaded from a folder.
  channel?: string
  // The OS and Claude Code's version, read once a load, for a report's form (shared/report.ts).
  system?: { os: string; cc: string }
  // A load into a newer version than this account last ran: the Now card offers What's new in `to` for
  // a day after `at` (config/whats-new.ts).
  whatsNew?: { from: string; to: string; at: number }
}
export type SpKid = { id: string; title: string; local?: string; state: 'working' | 'waiting' | 'idle'; tool?: string; kind?: string; toolAt?: number; report?: string; at?: number; usage?: SpTokens; subsUsd?: number; plan?: { done: number; total: number }; prompt?: number }
// A subagent of this session: what the engine lists for it, the tool it is on, and when it ended.
export type SpAgent = {
  id: string
  description: string
  type: string
  status: string
  label: string
  startTime: number
  tokens: number
  window?: number
  model?: string
  tool?: string
  // The kind of tool it is on (GitLab, Python, ...), for its badge.
  kind?: string
  toolAt?: number
  endedAt?: number
  // What /cost counts for it: its requests' tokens and their price.
  usage?: SpTokens
}

// Today's meetings from the Google Calendar connector (meet/calendar.ts). An event keeps only what the pane shows.
// `kind`: the glyph for a document that is not Google's own: Claude's meeting notes reuse the grey Drive file's.
export type CalDoc = { id: string; title: string; url: string; kind?: string }
export type CalEvent = { id: string; title: string; start: number; end: number; allDay: boolean; meet?: string; join?: string; link?: string; docs: CalDoc[] }
// `byDoc`: the meeting each of the session's documents belongs to on another day (none: looked, found none).
export type DocMeet = { at: number; ev?: CalEvent; failed?: boolean }
// `found`: a Calendar connector is there; `at`: the last good read; `error` and `failedAt`: the last read failed;
// `held`: the events the session opened itself (heldEvents), joined in when the pane reads its world.
export type Calendar = { found: boolean; events: CalEvent[]; at: number; error?: string; failedAt?: number; byDoc?: Record<string, DocMeet>; held?: CalEvent[] }
// Each document's Drive folder and each folder's name, for the Docs card's groups (docs/folders.ts).
export type DriveRead = { at: number; fails?: number }
export type Drive = { parent: Record<string, DriveRead & { id?: string; trashed?: boolean }>; folder: Record<string, DriveRead & { name?: string }> }

declare module 'claude-code' {
  interface PluginState {
    'hexa': {
      targets: Shaped<MrTarget[]>
      snapshots: Shaped<Record<string, MrSnapshot>>
      links: Shaped<SpLink[]>
      tickets: Shaped<Record<string, SpTicket>>
      ticketOrder: Shaped<string[]>
      access: Shaped<SpAccess[]>
      awsProfiles: Shaped<AwsUse[]>
      used: Shaped<Record<string, number>>
      fold: Shaped<Record<string, boolean>>
      cost: Shaped<SpCost | null>
      plan: Shaped<SpStep[]>
      recaps: Shaped<SpRecap[]>
      made: Shaped<SpMade[]>
      focus: Shaped<SpFocus>
      commitPipe: Shaped<SpCommitPipe | null>
      mood: Shaped<{ state: string; at: number; tool?: string }>
      speak: Shaped<{ text: string; sub: string; tone: string; at: number; copy?: string } | null>
      creative: Shaped<SpCreative>
      agents: Shaped<SpAgent[]>
      risks: Shaped<SpRisk[]>
      kids: Shaped<SpKid[]>
      tab: Shaped<{ id: string; at: number }>
      tokens: Shaped<SpTokens>
      readback: Shaped<SpReadback | null>
      subs: Shaped<SpAgent[]>
      live: Shaped<SpLive>
      layout: Shaped<{ layout: SpLayout; path: string; problems: string[]; mtime: number }>
      // The pane themes in ~/.hexa/themes, what was wrong there, and the folder's names and times last read.
      themes: Shaped<{ list: SpTheme[]; problems: string[]; dir: string; sig: string }>
      // A person's own art in ~/.hexa/avatars (config/avatars.ts): each folder's id, name, moods and what was wrong.
      avatars: Shaped<{ list: { id: string; name: string; moods: string[]; problems: string[]; stamp: string }[]; problems: string[]; dir: string; sig: string }>
      // Extensions' own data: extension id → key → one read (items.ts).
      items: Shaped<SpItems>
      calendar: Shaped<Calendar>
      // The events the session itself opened (a calendar's get_event), by id, apart from the poll's `calendar`.
      heldEvents: Shaped<Record<string, CalEvent>>
      drive: Shaped<Drive>
    }
  }
}
