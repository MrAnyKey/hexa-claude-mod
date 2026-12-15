// The band above the prompt: one line that answers what needs a glance, the most urgent first. Pure: the band's
// hook gathers the inputs from the World and draws the line; the tests and the demo read it as it is.

export const BAND = { red: '#f2555a', amber: '#e8a33d', teal: '#3fb6a8', green: '#4cb782', subtle: '#9a9a9a' }

export type BandKind = 'danger' | 'caution' | 'waits' | 'meeting' | 'failed' | 'prod' | 'prod-read' | 'helpers' | 'limit' | 'done'
// What one press on the line opens: a tab of the pane.
export type BandLine = {
  kind: BandKind
  color: string
  // How the light is drawn: a dot, a dot that pulses (work goes on), one that blinks (danger), a ring (a role held).
  light: 'dot' | 'pulse' | 'blink' | 'ring' | 'check'
  word: string
  subject: string
  // A 0..1 meter after the word (a limit).
  meter?: number
  // The lower states also active, each a coloured dot and a few words.
  also: { color: string; text: string }[]
  tab: 'work' | 'usage' | 'more'
}

export type BandHelper = { kind: 'agent' | 'session'; name: string; model?: string; since?: number; tool?: string }
export type BandInput = {
  hot: { level: 'red' | 'amber'; label: string; detail?: string } | null
  waiting: { title: string; asks?: string }[]
  failed: { what: 'Deploy' | 'Pipeline'; subject: string }[]
  prod: { title: string; isWrite: boolean } | null
  helpers: BandHelper[]
  limit: { name: string; pct: number; detail?: string } | null
  finished: { n: number; mins: number; note?: string } | null
  // A meeting about to start or just started (two minutes either side), its title as the pane shows it.
  meeting?: { title: string; inMin: number } | null
}

export const LIMIT_FROM = 70

const ago = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))}s` : ms < 3_600_000 ? `${Math.round(ms / 60_000)}m` : `${Math.round(ms / 3_600_000)}h`)
const famOf = (model?: string) => /claude-([a-z]+)/.exec(model ?? '')?.[1] ?? ''

// The line, or null when there is nothing to say.
export function bandLine(i: BandInput, now = Date.now()): BandLine | null {
  type Cand = Omit<BandLine, 'also'> & { short: string }
  const all: Cand[] = []
  if (i.hot)
    all.push({ kind: i.hot.level === 'red' ? 'danger' : 'caution', color: i.hot.level === 'red' ? BAND.red : BAND.amber, light: 'blink', word: i.hot.level === 'red' ? 'DANGER' : 'CAUTION', subject: [i.hot.label, i.hot.detail].filter(Boolean).join(' · '), tab: 'work', short: i.hot.level === 'red' ? 'danger' : 'caution' })
  if (i.waiting.length) {
    const w = i.waiting[0]!
    all.push({ kind: 'waits', color: BAND.amber, light: 'dot', word: 'Waits for you', subject: `⧉ ${w.title}${w.asks ? ` asks ${w.asks}` : ''}${i.waiting.length > 1 ? ` · +${i.waiting.length - 1}` : ''}`, tab: 'work', short: `${i.waiting.length} waits` })
  }
  if (i.meeting) {
    const m = i.meeting
    all.push({ kind: 'meeting', color: BAND.amber, light: 'dot', word: 'Meeting', subject: [m.title, m.inMin > 0 ? `in ${m.inMin} min` : 'now'].filter(Boolean).join(' · '), tab: 'work', short: 'meeting' })
  }
  if (i.failed.length) {
    const f = i.failed[0]!
    all.push({ kind: 'failed', color: BAND.red, light: 'dot', word: `${f.what} failed`, subject: `${f.subject}${i.failed.length > 1 ? ` · +${i.failed.length - 1}` : ''}`, tab: 'work', short: `${i.failed.length} failed` })
  }
  if (i.prod)
    all.push({ kind: i.prod.isWrite ? 'prod' : 'prod-read', color: i.prod.isWrite ? BAND.red : BAND.amber, light: 'ring', word: i.prod.isWrite ? 'PROD · write' : 'PROD · read', subject: i.prod.title, tab: 'work', short: 'PROD' })
  if (i.helpers.length) {
    const h = [...i.helpers].sort((a, b) => (b.since ?? 0) - (a.since ?? 0))[0]!
    const agents = i.helpers.filter(x => x.kind === 'agent').length
    const sessions = i.helpers.length - agents
    const word = sessions && !agents ? `${sessions} session${sessions > 1 ? 's' : ''}` : `${i.helpers.length} helper${i.helpers.length > 1 ? 's' : ''}`
    const subject = [`${h.kind === 'session' ? '⧉ ' : ''}${h.name}${famOf(h.model) ? ` ${famOf(h.model)}` : ''}`, h.since ? ago(now - h.since) : '', h.tool ?? ''].filter(Boolean).join(' · ')
    all.push({ kind: 'helpers', color: BAND.teal, light: 'pulse', word, subject, tab: 'work', short: `${i.helpers.length} at work` })
  }
  if (i.limit && i.limit.pct >= LIMIT_FROM)
    all.push({ kind: 'limit', color: i.limit.pct >= 90 ? BAND.red : BAND.amber, light: 'dot', word: `${i.limit.name} ${Math.round(i.limit.pct)}%`, subject: i.limit.detail ?? '', meter: Math.min(1, i.limit.pct / 100), tab: 'usage', short: `${i.limit.name} ${Math.round(i.limit.pct)}%` })
  if (i.finished && !i.helpers.length)
    all.push({ kind: 'done', color: BAND.green, light: 'check', word: 'Done', subject: [`${i.finished.n} helper${i.finished.n > 1 ? 's' : ''} in ${i.finished.mins}m`, i.finished.note ?? ''].filter(Boolean).join(' · '), tab: 'work', short: 'done' })
  const first = all[0]
  if (!first) return null
  const { short, ...line } = first
  return { ...line, also: all.slice(1).filter(c => c.kind !== 'done').map(c => ({ color: c.color, text: c.short })) }
}

// ---------- the details a press unfolds above the line

export const DETAIL_ROWS = 6
// The rows shown and how many more there are: the newest helpers nearest the line (the last rows).
export function capRows<T>(rows: T[], cap = DETAIL_ROWS): { rows: T[]; more: number } {
  return rows.length <= cap ? { rows, more: 0 } : { rows: rows.slice(rows.length - cap), more: rows.length - cap }
}

// A limit tile's second line in the Now card: as the band says it ("resets 15:00" today, "resets Sun 15:00" on another
// day); the terminal's tiles are a few cells wide, so there a day goes without "resets".
export function tileReset(iso: string | undefined, now: number, term: boolean): string {
  const s = resetText(iso, now)
  return term && /^resets \S+ /.test(s) ? s.slice('resets '.length) : s
}

// When a limit resets, for the band: the time, and the day before it when that is not today (a weekly limit resets
// days away, and "resets 15:00" read as today).
export function resetText(iso: string | undefined, now: number): string {
  const t = iso ? Date.parse(iso) : NaN
  if (!Number.isFinite(t)) return ''
  const d = new Date(t)
  const day = d.toDateString() === new Date(now).toDateString() ? '' : `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} `
  return `resets ${day}${d.toTimeString().slice(0, 5)}`
}

// The job that broke a pipeline: the first failed one that may not fail (an allowed failure, a scanner, is no cause).
export const blockingJob = <J extends { status: string; allowFailure?: boolean }>(jobs: J[] = []): J | undefined =>
  jobs.find(j => j.status === 'failed' && !j.allowFailure)
