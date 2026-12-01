import { atom, read, update } from 'claude-code'
import type { SpApp, SpCreative, SpFrom, SpJob } from '../../../../types'
import { nudgeMood, setMood } from '../../../ui/avatar'
import { readTail } from '../../../engine/io'
import { isAbs, shellSteps, underCwd } from '../../../shared/shell'
import type { ShellStep } from '../../../shared/shell'
import { childLines, taskEnds } from '../../../shared/transcript'

// What this session does in creative apps: the Blender file and scene, the Resolve project and timeline it read through
// their MCP servers, and the long renders it started (Blender and HyperFrames from the shell, Resolve through its MCP).
// Read-only: the mod never calls these apps; it reads the session's own calls and the render logs the shell writes.
export const creative = atom({ plugin: 'hexa', key: 'creative' } as const, { apps: [], jobs: [] }, { shape: 'creative-3' })

export function readCreative($: any): Promise<SpCreative> {
  return read($, creative)
}
// Where this session's background tasks write their logs: the scratchpad's parent's `tasks`.
const tasksDirOf = (info: any) => (typeof info?.scratchpadDir === 'string' ? `${info.scratchpadDir.replace(/[\\/]scratchpad[\\/]?$/, '')}/tasks` : undefined)

const MAX_JOBS = 8
const MAX_APPS = 6
const TAIL = 64 * 1024

// ---------- parsers (pure)

export const base = (p: string) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? p

const unquote = (x: string) => x.replace(/^["']|["']$/g, '')
// A Git Bash folder of Windows' own (/c/Users, /c/Program Files, ...): a Windows path whatever else the command says.
const GIT_BASH_WIN = /^\/[a-zA-Z]\/(Users|Program Files( \(x86\))?|ProgramData|Windows)(\/|$)/i
// A command that runs on Windows: it names a drive (`C:/`, `C:\`), an `.exe`, or PowerShell's `$env:`.
const windowsCommand = (command: string) => /(^|[\s"'=(])[a-zA-Z]:[\\/]|\.exe\b|\$env:/i.test(command)
// A Git Bash path (/c/Users/...) as the file system reads it, and a relative one under `cwd`. `/c/...` turns into
// `C:/...` only on Windows (`win`, or a folder only Windows has), so a Mac or Linux path like `/v/data` stays as it is.
function joinPath(cwd: string, p: string, win = false): string {
  const abs = (x: string) => (win || GIT_BASH_WIN.test(x) ? x.replace(/^\/([a-zA-Z])\//, (_, d) => `${d.toUpperCase()}:/`) : x)
  return underCwd(abs(cwd), abs(p))
}
// Where a step's segment writes its output instead of the task's own log: `> file`, `>> file`, `&> file`, `| tee file`
// (`win`: the command reads as one run on Windows).
function logOf(step: ShellStep, win: boolean): { log?: string } {
  const m = /\|\s*tee\s+(?:-a\s+)?("[^"]+"|'[^']+'|[^\s;&|]+)/.exec(step.segment) ?? /(?:^|\s)(?:&>|1?>>?)\s*("[^"]+"|'[^']+'|[^\s;&|>]+)/.exec(step.segment)
  const f = m?.[1] ? unquote(m[1]) : ''
  if (!f || f === '/dev/null' || f.startsWith('&')) return {}
  const path = joinPath(step.cwd, f, win)
  return isAbs(path) ? { log: path } : {}
}

// A background Blender render: `blender -b <file.blend> [-S scene] [-s a -e b] (-a | -f n)`, and where its log goes.
export function blenderRenderOf(command: string): { file: string; scene: string; start?: number; end?: number; log?: string } | null {
  const win = windowsCommand(command)
  for (const step of shellSteps(command)) {
    const w = step.words
    const i = w.findIndex(x => /(^|[\\/])blender(\.exe)?$/i.test(x))
    if (i < 0) continue
    const a = w.slice(i + 1)
    if (!a.some(x => x === '-b' || x === '--background')) continue
    const anim = a.some(x => x === '-a' || x === '--render-anim')
    const fi = a.findIndex(x => x === '-f' || x === '--render-frame')
    if (!anim && fi < 0) continue
    const file = a.find(x => /\.blend$/i.test(x)) ?? ''
    const val = (...f: string[]) => {
      const k = a.findIndex(x => f.includes(x))
      return k >= 0 ? a[k + 1] : undefined
    }
    const num = (v?: string) => (v != null && /^\d+$/.test(v) ? Number(v) : undefined)
    const out: { file: string; scene: string; start?: number; end?: number; log?: string } = { file, scene: val('-S', '--scene') ?? '', ...logOf(step, win) }
    if (fi >= 0 && !anim) {
      const f = num(a[fi + 1])
      if (f != null) Object.assign(out, { start: f, end: f })
    } else {
      const s = num(val('-s', '--frame-start'))
      const e = num(val('-e', '--frame-end'))
      if (s != null) out.start = s
      if (e != null) out.end = e
    }
    return out
  }
  return null
}

// A HyperFrames render: `hyperframes render ...`, named by its output file.
export function hyperframesRenderOf(command: string): { label: string; log?: string; script?: true } | null {
  const win = windowsCommand(command)
  for (const step of shellSteps(command)) {
    const w = step.words
    // A project's own render script (`python render.py`, `node render.mjs`, `sh render.sh`) that drives the renders
    // itself: named after its folder; its progress is the `@hf-progress` lines it prints. Any script may be named
    // render…, so this is only a candidate (`script`): a job shown once such a line comes (`shownJob`).
    if (/^(python3?|py|node|bun|sh|bash)$/.test(step.prog)) {
      const script = w.slice(1).find(x => !x.startsWith('-'))
      // A query (`--status`, `--help`, `--dry-run`) renders nothing.
      const query = w.some(x => /^(--status|--help|-h|--list|--dry-run|-n)$/.test(x))
      if (script && !query && /(^|[\\/])render[\w-]*\.(py|mjs|cjs|js|ts|sh)$/i.test(script)) {
        const dir = base(/[\\/]/.test(script) ? script.replace(/[\\/][^\\/]+$/, '') : step.cwd)
        return { label: dir ? `${dir} · ${base(script)}` : base(script), ...logOf(step, win), script: true }
      }
    }
    // `hyperframes`, a path to it, or a pinned version through npx (`npx -y hyperframes@0.9.104 render`).
    const i = w.findIndex(x => /(^|[\\/])hyperframes(@[\w.-]+)?$/i.test(x))
    if (i < 0 || w[i + 1] !== 'render') continue
    const a = w.slice(i + 2)
    const k = a.findIndex(x => x === '-o' || x === '--output')
    const o = k >= 0 ? a[k + 1] : a.find(x => /^--output=/.test(x))?.slice(9)
    return { label: o ? base(o) : 'HyperFrames render', ...logOf(step, win) }
  }
  return null
}

export function blenderProgress(text: string): { frame?: number; quit: boolean; failed: boolean } {
  let frame: number | undefined
  for (const m of text.matchAll(/(?:^|\n)Fra:(\d+)\b/g)) frame = Number(m[1])
  return { frame, quit: /(^|\n)Blender quit\b/.test(text), failed: /(^|\n)(Error: |Traceback \(most recent call last\))/.test(text) }
}

// HyperFrames' log: its last `@hf-progress {"done":N,"total":M}` line.
export function hfProgress(text: string): { done: number; total: number } | null {
  let last: { done: number; total: number } | null = null
  for (const m of text.matchAll(/@hf-progress\s+(\{[^\n]*\})/g)) {
    try {
      const p = JSON.parse(m[1]!)
      if (Number.isFinite(p.done) && Number.isFinite(p.total)) last = { done: p.done, total: p.total }
    } catch {}
  }
  return last
}

// Blender's get_scene_info answer: `Scene 'name' | ...` and, with settings, `<file>.blend | ... | frames a-b ...`.
export function blenderSceneOf(text: string): { file: string; scene: string; start?: number; end?: number } | null {
  const scene = /Scene '([^']+)'/.exec(text)?.[1] ?? ''
  const file = /([^\s|"']+\.blend)\b/i.exec(text)?.[1]?.replace(/\\\\/g, '\\') ?? ''
  if (!scene && !file) return null
  const fr = /frames (\d+)-(\d+)/.exec(text)
  return { file, scene, ...(fr ? { start: Number(fr[1]), end: Number(fr[2]) } : {}) }
}

function resolveNamesOf(tool: string, input: any, text: string): { project?: string; timeline?: string } {
  const name = /"(?:name|Name|project_name|timeline_name)"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? (typeof input?.name === 'string' ? input.name : undefined)
  if (!name) return {}
  if (/__project_manager$/.test(tool) && /current|load|open|create/i.test(String(input?.action ?? ''))) return { project: name }
  if (/__timeline$/.test(tool) && /current|set|create/i.test(String(input?.action ?? ''))) return { timeline: name }
  return {}
}

// A Resolve render status the session read: `JobStatus`, `CompletionPercentage`, and time left when given.
export function resolveStatusOf(text: string): { status: string; pct: number; leftMs?: number } | null {
  const st = /"JobStatus"\s*:\s*"([^"]+)"/.exec(text)?.[1]
  const pct = /"CompletionPercentage"\s*:\s*(\d+(?:\.\d+)?)/.exec(text)?.[1]
  if (!st && pct == null) return null
  const left = /"EstimatedTimeRemainingInMs"\s*:\s*(\d+)/.exec(text)?.[1]
  return { status: st ?? 'Rendering', pct: pct != null ? Number(pct) : 0, ...(left ? { leftMs: Number(left) } : {}) }
}

// Time left from the speed seen so far, or undefined while it cannot tell.
export function leftMs(job: SpJob, now = Date.now()): number | undefined {
  if (job.status !== 'running') return undefined
  if (job.leftMs != null) return job.leftMs
  if (!job.total || !job.seen || job.done <= job.seen.done) return undefined
  const rate = (job.done - job.seen.done) / Math.max(1, now - job.seen.at)
  return rate > 0 ? (job.total - job.done) / rate : undefined
}

// ---------- intake

function putJob(list: SpJob[], job: SpJob): SpJob[] {
  return [job, ...list.filter(j => j.id !== job.id)].slice(0, MAX_JOBS)
}
const sameFrom = (a?: SpFrom, b?: SpFrom) => (a?.id ?? '') === (b?.id ?? '')
function putApp(list: SpApp[], app: SpApp): SpApp[] {
  const old = list.find(x => x.app === app.app && sameFrom(x.from, app.from))
  const merged = { ...old, ...Object.fromEntries(Object.entries(app).filter(([, v]) => v !== '' && v != null)) } as SpApp
  return [merged, ...list.filter(x => x !== old)].slice(0, MAX_APPS)
}

// A tool call of this session, or of a child session (`from`, with the folder its background tasks write to):
// Blender and Resolve MCP calls name the file and project; a shell render starts a job.
export async function noteCreative($: any, tool: string, input: any, result: any, from?: SpFrom, tasksDir?: string) {
  const text = typeof result === 'string' ? result : JSON.stringify(result ?? '')
  const now = Date.now()
  const fromPart = from ? { from } : {}
  if (/^mcp__blender__/.test(tool)) {
    const sc = blenderSceneOf(text)
    await update($, creative, c => ({ ...c, apps: putApp(c.apps, { app: 'blender', ...(sc ?? {}), at: now, ...fromPart }) }))
    return
  }
  if (/^mcp__resolve__/.test(tool)) {
    const names = resolveNamesOf(tool, input, text)
    const st = /__render$/.test(tool) ? resolveStatusOf(text) : null
    await update($, creative, c => {
      const apps = putApp(c.apps, { app: 'resolve', ...names, at: now, ...fromPart })
      const rv = apps.find(x => x.app === 'resolve' && sameFrom(x.from, from))
      let jobs = c.jobs
      if (st) {
        const id = `${from ? `${from.id}:` : ''}resolve`
        const done = /complete/i.test(st.status) ? 'done' : /fail|cancel/i.test(st.status) ? 'failed' : 'running'
        const old = jobs.find(j => j.id === id)
        jobs = putJob(jobs, {
          id, app: 'resolve', label: rv?.timeline || rv?.project || 'Resolve render', done: st.pct, total: 100, status: done,
          startedAt: old?.startedAt ?? now, updatedAt: now, ...(st.leftMs != null ? { leftMs: st.leftMs } : {}), ...fromPart,
        })
      }
      return { ...c, apps, jobs }
    })
    return
  }
  if (tool === 'Bash' || tool === 'PowerShell') {
    const cmd = String(input?.command ?? '')
    const bl = blenderRenderOf(cmd)
    const hf = bl ? null : hyperframesRenderOf(cmd)
    if (!bl && !hf) return
    const taskId: string | undefined = result?.backgroundTaskId
    const stdout = String(result?.stdout ?? '')
    const dir = tasksDir || (taskId ? tasksDirOf(await $.session.info().catch(() => null)) : undefined)
    // a render script run in the foreground may print its progress to a log of its own (`> render.log`, `| tee`)
    const logText = !taskId && hf?.script && hf.log ? await tail($, hf.log, TAIL) : ''
    await update($, creative, c => {
      // The frame range comes from the same file and scene as Blender last reported them, in the same session.
      const known = c.apps.find(x => x.app === 'blender' && sameFrom(x.from, from))
      const scene = known && (!bl?.file || base(known.file ?? '') === base(bl.file)) && (!bl?.scene || known.scene === bl.scene) ? known : undefined
      const start = bl?.start ?? scene?.start
      const end = bl?.end ?? scene?.end
      const id = `${from ? `${from.id}:` : ''}${taskId ?? `fg-${now}`}`
      const log = bl?.log ?? hf?.log ?? (taskId && dir ? `${dir}/${taskId}.output` : undefined)
      const common = { id, done: 0, status: 'running' as const, startedAt: now, updatedAt: now, ...(log ? { log } : {}), ...(taskId ? { task: taskId } : {}), ...fromPart }
      const job: SpJob = bl
        ? { ...common, app: 'blender', label: [base(bl.file) || 'Blender render', bl.scene].filter(Boolean).join(' · '), total: start != null && end != null ? end - start + 1 : 0, start }
        : { ...common, app: 'hyperframes', label: hf!.label, total: 0, ...(hf!.script ? { script: true } : {}) }
      const next = taskId ? job : progressed(job, logText ? `${stdout}\n${logText}` : stdout, now, result?.interrupted ? 'failed' : 'done')
      // a script that ran in the foreground and printed no progress was no HyperFrames render
      if (!taskId && !shownJob(next)) return c
      return { ...c, jobs: putJob(c.jobs, next) }
    })
  }
}

// Whether a job is shown and counted: a render script (`script`) only once its `@hf-progress` gave it a total.
export const shownJob = (j: SpJob) => !(j.script && !j.total)
// A render script that ended without printing progress was no render: dropped from the kept jobs.
const keptJobs = (jobs: SpJob[]) => jobs.filter(j => shownJob(j) || j.status === 'running')

// A job moved on by the text of its log; `ended` says how it ended when the process is known to be over.
export function progressed(job: SpJob, text: string, now: number, ended?: string): SpJob {
  const j: SpJob = { ...job }
  if (j.app === 'blender') {
    const p = blenderProgress(text)
    if (p.frame != null) j.done = Math.max(0, j.start != null ? p.frame - j.start : j.done)
    if (p.frame != null) j.frame = p.frame
    if (p.quit) Object.assign(j, { status: p.failed ? 'failed' : 'done', done: j.total || j.done })
  } else if (j.app === 'hyperframes') {
    const p = hfProgress(text)
    if (p) Object.assign(j, { done: p.done, total: p.total })
    if (p && p.total && p.done >= p.total) j.status = 'done'
  }
  if (ended && j.status === 'running') j.status = /complet|done/i.test(ended) ? 'done' : 'failed'
  if (j.status === 'done' && j.total) j.done = j.total
  if (j.done !== job.done || j.status !== job.status) {
    j.updatedAt = now
    if (!j.seen && j.done > 0) j.seen = { at: now, done: j.done }
  }
  return j
}

// Jobs whose task ended: TaskStop here, or a task notification (here or in a child session).
export async function endTasks($: any, ends: Record<string, string>, from?: SpFrom) {
  if (!Object.keys(ends).length) return
  const now = Date.now()
  const ending = (j: SpJob) => !!j.task && !!ends[j.task] && sameFrom(j.from, from) && j.status === 'running'
  // A render script's progress is in its log, which a tick may not have read yet (a short render, a read-back): read it
  // before deciding, so one that printed progress stays and one that printed none is dropped.
  const logs: Record<string, string> = {}
  for (const j of (await readCreative($)).jobs) if (ending(j) && j.script && j.log) logs[j.id] = await tail($, j.log, TAIL)
  await update($, creative, c => ({
    ...c,
    jobs: keptJobs(c.jobs.map(j => (ending(j) ? progressed(j, logs[j.id] ?? '', now, ends[j.task!]) : j))),
  }))
}
export async function noteStopped($: any, taskId: string) {
  await endTasks($, { [taskId]: 'killed' })
}

// ---------- polling (from the tick, through children.ts)

// This session's own items, read back from its transcript when the pane starts with none kept (a new state shape, the
// session opened again), as a child's are, without a `from`. Not a pass of its own over the transcript: children.ts
// reads it anyway and hands each piece's whole lines here (replayLines), then says when it is through (replayEnd).
type Replay = { pending: Map<string, { tool: string; input: any }>; ends: Record<string, string>; tasks?: string }
// undefined: not decided yet this load; null: nothing to read back (or done).
let replay: Replay | null | undefined
export async function replayStart($: any, info: any) {
  if (replay !== undefined) return
  const c = await readCreative($)
  replay = c.apps.length || c.jobs.length ? null : { pending: new Map(), ends: {}, tasks: tasksDirOf(info) }
}
export async function replayLines($: any, text: string) {
  if (!replay) return
  const r = replay
  const got = childLines(text, r.pending)
  for (const k of got.calls) await noteCreative($, k.tool, k.input, k.result, undefined, r.tasks).catch(() => {})
  Object.assign(r.ends, got.ends)
}
export async function replayEnd($: any) {
  if (!replay) return
  const r = replay
  replay = null
  await endTasks($, r.ends)
}

let endsAt = 0
export async function pollRenders($: any, info: any) {
  const c = await readCreative($)
  const running = c.jobs.filter(j => j.status === 'running' && j.log)
  if (!running.length) return
  // How this session's background tasks ended, from the notifications in its transcript (every 15 s).
  if (info?.transcriptPath && Date.now() - endsAt > 15_000) {
    endsAt = Date.now()
    await endTasks($, taskEnds(await tail($, info.transcriptPath, 512 * 1024)))
  }
  const now = Date.now()
  const moved: Record<string, SpJob> = {}
  for (const j of running) {
    const n = progressed(j, await tail($, j.log!, TAIL), now)
    if (n.done !== j.done || n.status !== j.status || n.total !== j.total) moved[j.id] = n
  }
  if (Object.keys(moved).length) await update($, creative, cc => ({ ...cc, jobs: keptJobs(cc.jobs.map(j => moved[j.id] ?? j)) }))
  // Hexa works while a render runs and is pleased when one finishes (with Anime extras on).
  if (Object.values(moved).some(j => j.status === 'done' && shownJob(j))) setMood($, 'success')
  else if (running.some(j => shownJob(moved[j.id] ?? j) && (!moved[j.id] || moved[j.id]!.status === 'running'))) nudgeMood($, 'working-terminal')
}

// A file's tail with its line ends as \n (render logs redraw a line with \r); '' where it cannot be read.
async function tail($: any, path: string, max: number): Promise<string> {
  return (await readTail($, path, max).catch(() => '')).replace(/\r/g, '\n')
}
