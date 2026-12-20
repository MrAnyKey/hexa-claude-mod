import { checkAccess, fetchMe, takeMcpReads } from '../account/access'
import { checkSleep, loadPet, noteArtName, say, showPet } from '../ui/avatar'
import { pollAgents } from '../work/agents'
import { pollJobs } from '../work/children'
import { activeLayout, hasOwn, pollLayout, readLayout } from '../config/layout'
import { pollCalendar } from '../ext/core/meet/calendar'
import { pollDrive } from '../ext/core/docs/folders'
import { pollTermTheme } from '../pane/theme'
import { pollThemes } from '../config/themes'
import { pollAvatars } from '../config/avatars'
import { pollCustom } from '../config/custom'
import { pollItems, refreshItems } from '../work/items'
import { ACCESS_MS, ACTIVE, MR_FAST_MS, MR_SLOW_MS, SPEAK_MS, TICKET_MS } from '../shared/constants'
import { readAccess, readCommitPipe, readLinks, readLive, readSnapshots, readSpeak, readTargets, readTicketOrder, readTickets, updateSpeak } from '../engine/state'
import { checkNewer } from '../engine/version'
import { OPT } from '../shared/opts'
import { setOpt } from '../account/settings'
import { keyOf } from '../ext/core/git/refs'
import { mrDue } from '../shared/view'
import { dropPhantoms, fetchCommitPipe, fetchMr, lastRead, retryAt } from '../work/requests'
import { askSiteAgain, fetchTicket } from '../ext/core/trackers/atlassian/jira'
import { checkUpdate } from '../config/update'
import { readyWords } from '../shared/update-flow'
import { noteTitleFromTranscript } from './title'
import { fetchUsageReport, refreshCost } from '../account/usage'

// The tick's periodic work as one table: each task runs at most every `every` ms (0: every tick; a task may keep a
// finer clock of its own, per item or per source), never twice at once, and the tasks that read the session's info
// (`info`) share one `$.session.info()` per tick. The tasks with `refresh` are what ↻ and /hexa refresh run: everything now.
type TaskName = 'clock' | 'newer' | 'sleep' | 'title' | 'jobs' | 'agents' | 'mrs' | 'tickets' | 'cost' | 'usage' | 'me' | 'speak' | 'commit' | 'access' | 'update' | 'layout' | 'custom' | 'items' | 'termTheme' | 'themes' | 'avatars' | 'drive' | 'calendar'
type Task = { name: TaskName; every: number; info?: boolean; refresh?: boolean }

const TITLE_MS = 30_000
const JOBS_MS = 3_000

// ---------- the tasks

// While the pane is closed and the band off, nobody looks: outside reads (requests, the commit, tickets, items)
// wait QUIET times longer. Status does not (pollAccess): its kube context feeds the prod warning; risks and the AWS role come from tool calls.
const QUIET = 5
let slow = 1

// A request is read again by how it stands (mrDue, shared/view.ts). Each read runs on its own (a slow forge holds up no other).
async function pollMrs($: any) {
  await dropPhantoms($)
  const [list, snaps] = await Promise.all([readTargets($), readSnapshots($)])
  const now = Date.now()
  for (const t of list) {
    const sn = snaps[keyOf(t)]
    const due = !sn ? 0 : mrDue(sn)
    // One that failed waits its retry (requests.ts), whatever its clock says.
    if (now < retryAt(keyOf(t))) continue
    if (!sn || now - lastRead(keyOf(t), sn.fetchedAt) >= due * slow) fetchMr($, t).catch(() => {})
  }
}
async function refreshMrs($: any) {
  await Promise.all((await readTargets($)).map(t => fetchMr($, t).catch(() => {})))
}

async function pollTickets($: any) {
  const [order, tix] = await Promise.all([readTicketOrder($), readTickets($)])
  const now = Date.now()
  for (const k of order) {
    const tk = tix[k]
    // A ticket read once (or one that failed) waits TICKET_MS; one from an older cache without its type, a moment.
    const due = !tk ? 0 : tk.type === undefined && !tk.error ? 0 : TICKET_MS * slow
    if (!tk || now - tk.fetchedAt >= due) fetchTicket($, k).catch(() => {})
  }
}
async function refreshTickets($: any) {
  askSiteAgain()
  await Promise.all((await readTicketOrder($)).map(k => fetchTicket($, k).catch(() => {})))
}

async function pollCommit($: any) {
  const cp = await readCommitPipe($)
  if (cp && Date.now() - cp.fetchedAt >= (cp.status === 'created' || ACTIVE.test(cp.status) ? MR_FAST_MS : MR_SLOW_MS) * slow) fetchCommitPipe($).catch(() => {})
}

// The CLIs' logins and the connectors: every ACCESS_MS, and every 30 s while none is known yet (a session with no
// CLI and no connector would otherwise start the same failing processes every tick).
let lastAccess = 0
async function pollAccess($: any) {
  const acc = await readAccess($)
  const now = Date.now()
  // Hexa's own reads through a connector since the last tick: a connector that went down or came back shows at once.
  await takeMcpReads($).catch(() => {})
  // Not slowed while nobody looks: the kube context in Status is what PROD · read/write and a risky step's red read.
  if (now - lastAccess < (acc.length ? ACCESS_MS : 30_000)) return
  lastAccess = now
  checkAccess($).catch(() => {})
}
async function refreshAccess($: any) {
  lastAccess = Date.now()
  await checkAccess($).catch(() => {})
}

async function pollSpeak($: any) {
  const sp = await readSpeak($)
  if (sp && Date.now() - sp.at > SPEAK_MS) await updateSpeak($, () => null)
}

// The pane's ages ("2m ago", how long a helper has run) move with the clock, not with a write: while the pane is open
// it is drawn again every CLOCK_MS. (No atom is written for it: a write that changes nothing would redraw every reader.)
const CLOCK_MS = 15_000
async function pollClock($: any) {
  if ((await readLive($)).paneOpen) $.ui.invalidate('ui.render')
}

const TASKS: Task[] = [
  { name: 'clock', every: CLOCK_MS },
  { name: 'newer', every: 0, refresh: true },
  { name: 'sleep', every: 0 },
  { name: 'title', every: TITLE_MS, info: true },
  { name: 'jobs', every: JOBS_MS, info: true },
  { name: 'agents', every: 0 },
  { name: 'mrs', every: 0, refresh: true },
  { name: 'tickets', every: 0, refresh: true },
  // Pushed by session.measure after each response (register.tsx); read here once a minute as well.
  { name: 'cost', every: 60_000 },
  { name: 'usage', every: 0, refresh: true },
  { name: 'me', every: 0 },
  { name: 'speak', every: 0 },
  { name: 'commit', every: 0, refresh: true },
  { name: 'access', every: 0, refresh: true },
  // Extensions' own data (items.ts): each kind keeps its own clock.
  { name: 'items', every: 2_000, refresh: true },
  { name: 'update', every: 60_000, refresh: true },
  { name: 'layout', every: 2_000 },
  { name: 'drive', every: 10_000 },
  { name: 'calendar', every: 10_000, refresh: true },
  // The terminal's theme (/config), for a pane theme under a daltonized one (pane/theme.ts).
  { name: 'termTheme', every: 5_000 },
  // The pane themes in ~/.hexa/themes (config/themes.ts): a new or changed one shows without a reload.
  { name: 'themes', every: 3_000 },
  // A person's own art in ~/.hexa/avatars (config/avatars.ts): its folders and names; the picked one's frames load on use.
  { name: 'avatars', every: 5_000 },
  { name: 'custom', every: 60_000 },
]

// What each task runs, and with `force` what ↻ runs. (The engine lets `$` go only to functions named at the call, never
// to one held in a table, so the table names its tasks and this says what each runs.)
function run($: any, name: TaskName, info: any, force = false): Promise<unknown> {
  switch (name) {
    case 'clock': return pollClock($)
    // a version this Hexa put in itself was said when it went in (update.ts): not news a second time
    case 'newer': return checkNewer($, force).then(async v => {
      const w = v ? readyWords(v, await readLive($).then(l => ({ update: l.update, step: l.updateStep ?? '' }))) : null
      return w ? say($, w.text, w.sub, 'green') : undefined
    })
    case 'sleep': return checkSleep($)
    case 'title': return noteTitleFromTranscript($, info)
    case 'jobs': return pollJobs($, info)
    // The file changed after this load read it (by hand, or the agent's layout tool): the person's own is drawn.
    case 'layout': return readLayout($).then(async before => {
      await pollLayout($)
      const after = await readLayout($)
      if (before.mtime > 0 && after.mtime !== before.mtime && hasOwn(after) && OPT.layoutChoice === 'default') await setOpt($, 'layoutChoice', 'custom')
    })
    case 'drive': return readLinks($).then(l => pollDrive($, l))
    // Only once the layout file was looked at: until then the default stands in, and it holds Meetings.
    case 'calendar': return Promise.all([readLayout($), readLinks($)]).then(([k, l]) => (k.path ? pollCalendar($, activeLayout(k).tabs.some(t => t.cards.includes('meetings')), force, l) : undefined))
    case 'termTheme': return pollTermTheme($)
    case 'themes': return pollThemes($)
    // the picked art's frames and name follow its folder (and the terminal's greeting its name)
    case 'avatars':
      return pollAvatars($).then(async () => {
        await noteArtName($)
        if (OPT.showAvatar && (await loadPet($))) await showPet($)
      })
    case 'custom': return pollCustom($)
    case 'agents': return pollAgents($)
    case 'mrs': return force ? refreshMrs($) : pollMrs($)
    case 'tickets': return force ? refreshTickets($) : pollTickets($)
    case 'cost': return refreshCost($)
    case 'usage': return fetchUsageReport($, force)
    case 'me': return fetchMe($)
    case 'speak': return pollSpeak($)
    case 'commit': return force ? fetchCommitPipe($) : pollCommit($)
    case 'access': return force ? refreshAccess($) : pollAccess($)
    case 'update': return checkUpdate($, force)
    case 'items': return force ? refreshItems($) : pollItems($, undefined, slow)
  }
}

// ---------- running them

const ranAt = new Map<TaskName, number>()
const running = new Set<TaskName>()

// One tick: every task that is due and not still running starts; none waits on another. Due by the engine's clock
// (the same as the wall clock in a session; a test's mock clock moves it).
export async function pollTick($: any) {
  slow = (await Promise.resolve().then(() => readLive($)).catch(() => null))?.paneOpen || OPT.progressBand ? 1 : QUIET
  const now = Number(await Promise.resolve().then(() => $.clock.now()).catch(() => 0)) || Date.now()
  const due = TASKS.filter(t => !running.has(t.name) && now - (ranAt.get(t.name) ?? 0) >= t.every)
  let info: Promise<any> | undefined
  for (const t of due) {
    running.add(t.name)
    ranAt.set(t.name, now)
    if (t.info) info ??= Promise.resolve().then(() => $.session.info()).catch(() => null)
    const go = t.info ? info!.then(i => run($, t.name, i)) : Promise.resolve().then(() => run($, t.name, undefined))
    go.catch(() => {}).finally(() => running.delete(t.name))
  }
}

// ↻ and /hexa refresh: every task that has a refresh, now, whatever its clock; done when all are.
export async function pollRefresh($: any) {
  await Promise.all(TASKS.filter(t => t.refresh).map(t => run($, t.name, undefined, true).catch(() => {})))
}

// A task done outside the tick (the title read at start): its clock starts now.
export function markRan(name: TaskName) {
  ranAt.set(name, Date.now())
}
