// Hexa's constants: the pane's id and name, its clocks, its caps, and the patterns a text is read with. A leaf.

export const PANE_NATIVE = 'hexa'

export const TITLE = 'Hexa'

export const TICK_MS = 5_000

export const MR_FAST_MS = 30_000 // a pipeline runs

export const MR_SLOW_MS = 60_000 // open MR, nothing running

export const TICKET_MS = 5 * 60_000

export const ACCESS_MS = 2 * 60_000

export const MAX_MRS = 24

export const MAX_LINKS = 40

export const MAX_TICKETS = 10

export const ACTIVE = /^(running|pending|created|preparing|waiting_for_resource|scheduled)$/

// A job that moves on its own; `created` is not one: jobs behind a manual job stay created until a person starts it.
export const MOVING = /^(running|pending|preparing|waiting_for_resource|scheduled)$/

type Jobs = readonly { status: string }[]
const ENDED = /^(success|failed|canceled|skipped)$/
// A pipeline runs while a job moves, or while it has created jobs and no manual one (just made), unless it ended (jobs
// left created in a failed or canceled pipeline never start). Without jobs, its status.
export const pipeRuns = (status: string, jobs: Jobs) =>
  jobs.length
    ? jobs.some(j => MOVING.test(j.status) || (j.status === 'created' && !ENDED.test(status) && !jobs.some(m => m.status === 'manual')))
    : ACTIVE.test(status)

// Nothing moves and a manual job is left: it waits for a person. A finished pipeline with an optional manual job doesn't.
export const pipeWaits = (status: string, jobs: Jobs) =>
  !ENDED.test(status) && !pipeRuns(status, jobs) && (status === 'manual' || jobs.some(j => j.status === 'manual'))

// A pipeline's circle: manual while it waits, running while it runs (pending keeps its own), else its status.
export const pipeState = (status: string, jobs: Jobs) =>
  pipeWaits(status, jobs) ? 'manual' : pipeRuns(status, jobs) ? (status === 'pending' ? 'pending' : 'running') : status

export const URL_RE = /https?:\/\/[^\s"'<>()\[\]{}\\`|]+/g

export const TICKET_URL_RE = /^https:\/\/([\w-]+\.atlassian\.net)\/browse\/([A-Z][A-Z0-9]+-\d+)/

export const KEY_RE = /\b([A-Z][A-Z0-9]{1,9}-\d{2,6})\b/g
// How Hexa's own "why is it unavailable" prompt names the request it asks about (shared/view.ts): sent as the
// person's message, it must not pin that request again (shared/names.ts).
export const MR_DEBUG_LEAD = "Hexa's pane cannot read the merge request"
export const MR_DEBUG_RE = /Hexa's pane cannot read the merge request (\S+)/g

export const NOT_KEYS = /^(UTF|SHA|ISO|RFC|CVE|TLS|SSL|HTTP|AES|RSA|GPT|PG|ES|X|AL)-/

export const SPEAK_MS = 15_000

// prod, production or prd as a word of the name (acme-prod, prod/123/Admin), not nonprod, non-prod or preprod.
export const isProdName = (n: string) => /(?<![a-z0-9])(?<!non-)(?<!pre-)(prod|production|prd)(?![a-z])/i.test(n)
