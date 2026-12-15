import { firstLine } from '../shared/text'
import { budget, run as runProgram } from './io'
import { McpUnavailable, NoSecret, Offline, Refused, authHeader, httpProblem, secretOf, mcpProblem, notReadOnly } from '../ext/reader'
import type { HttpOpts, Ran, Reader } from '../ext/reader'

// The one way Hexa reads a service: a Reader (the contract and its checks: ext/reader.ts). Every forge's reading, every
// Status row, every extension and Hexa's own MCP reads (Jira, Slack) get a Reader in place of `$`, so read-only is
// checked once, for all of them, before anything runs. Hexa's own upkeep (`claude`, `git remote`) keeps io.ts's `run`.
// A Reader carries the `$` of the hook that made it: make one where the work starts (readerOf in a function
// declaration) and never keep it (not on FORGES, EXTS, a module variable): a kept one would run on a dead `$`.

export type { Reader }
export { notReadOnly }

// `dir`: an extension's folder, where its secrets' files are; `hosts`: what its http reads may reach (Ext.hosts);
// `mcp`: the MCP read tools it may call (Hexa's own: Jira, Slack). None given: no reads of that kind.
type ReaderOpts = { dir?: string; hosts?: string[]; mcp?: readonly string[] }
// How each MCP read Hexa made itself went, by the tool's full name (`mcp__<server>__<tool>`): account/access.ts takes
// them on its tick: the connector counts as used, and a failed read shows it down in Status (with why ›) until one goes
// through. Module memory, taken and cleared there.
export const mcpReads = new Map<string, { at: number; problem?: string }>()
// An error answer about the connection itself (signed out, refused, timed out), not about what was asked for: its words,
// or a status code where a status stands (after HTTP/status/code, or at the start with its phrase) — never a number in
// the text, which is as likely a ticket (OPS-401 not found). No 403 or "forbidden": a corporate tracker answers it for
// one restricted ticket, the connector itself is fine.
const CONNECTOR_DOWN = new RegExp([
  /\b(unauthori[sz]ed|unauthenticated|not authenticated|authentication (failed|required)|re-?authenticate|(sign|log) ?in (again|required)|(token|session|credentials?) (has |have )?(expired|invalid|revoked)|(expired|invalid|revoked) (token|session|credentials?))\b/.source,
  /\b(connection (refused|reset|closed|failed|timed out)|timed out|timeout|rate[ -]?limit(ed)?|too many requests|service unavailable|bad gateway|gateway timeout|not connected|disconnected)\b/.source,
  /^\W*(401|429|5\d\d)\W+(unauthori|too many|internal|bad gateway|service unavailable|gateway timeout)|\b(http|status|code)\W{0,3}(401|429|5\d\d)\b/.source,
].join('|'), 'i')
export const connectorDown = (text: string) => CONNECTOR_DOWN.test(text)

// One call at a time per host, across every Reader (what each forge and API asks of a client that polls), and a host
// that answered 429 or 503 with Retry-After is left alone until then. Module memory: a reload forgets a pause.
const lanes = new Map<string, Promise<unknown>>()
const pausedUntil = new Map<string, number>()
function inLane<T>(host: string, go: () => Promise<T>): Promise<T> {
  const wait = (pausedUntil.get(host) ?? 0) - Date.now()
  if (wait > 0) return Promise.reject(new Offline(`${host} asked to wait ${Math.ceil(wait / 1000)} s`))
  const run = (lanes.get(host) ?? Promise.resolve()).then(go, go)
  lanes.set(host, run.catch(() => {}))
  return run
}
// Retry-After in seconds or as a date; the pause it asks for, capped at 10 minutes.
export function retryAfterMs(value: string | undefined, now = Date.now()): number {
  if (!value) return 0
  const s = Number(value)
  const ms = Number.isFinite(s) ? s * 1000 : (Date.parse(value) || now) - now
  return Math.max(0, Math.min(10 * 60_000, ms))
}

export function readerOf($: any, opts: ReaderOpts = {}): Reader {
  const run = async (argv: string[], o: { timeoutMs?: number } = {}): Promise<Ran> => {
    const why = notReadOnly(argv)
    if (why) throw new Refused(why)
    return runProgram($, argv, o.timeoutMs ?? 20_000)
  }
  const json = async (argv: string[], o: { timeoutMs?: number } = {}) => {
    const ran = await run(argv, o)
    if (ran.exitCode !== 0) throw new Error(firstLine(ran.stderr || ran.stdout) || `${argv[0]} exit ${ran.exitCode}`)
    return JSON.parse(ran.stdout)
  }
  const http = async (url: string, o: HttpOpts = {}) => {
    const why = httpProblem(url, o, opts.hosts ?? [])
    if (why) throw new Refused(why)
    const headers: Record<string, string> = { accept: 'application/json', ...(o.headers ?? {}) }
    if (o.auth) {
      const file = secretOf(o.auth)
      if (!opts.dir) throw new NoSecret(file)
      const secret = String((await $.fs.read(`${opts.dir}/${file}`).catch(() => '')) ?? '').trim()
      if (!secret) throw new NoSecret(file)
      const [name, value] = authHeader(o.auth, secret)
      headers[name] = value
    }
    // The engine follows a redirect and, on another origin, sends neither Authorization nor any header of ours
    // (checked on engine 2.1.330; docs/extensions.md says why the checks before the send are what matter).
    try {
      const host = new URL(url).hostname
      const r = await inLane(host, () => budget<any>($, $.http.fetch(url, { method: 'GET', headers }), o.timeoutMs ?? 20_000, () => new Offline('timed out')))
      const status = Number(r.status)
      const pause = status === 429 || status === 503 ? retryAfterMs(r.headers?.['retry-after']) : 0
      if (pause) pausedUntil.set(host, Date.now() + pause)
      return { status, ok: !!r.ok, headers: r.headers ?? {}, text: String(r.text ?? '') }
    } catch (err) {
      if (err instanceof Offline) throw err
      throw new Offline(String((err as Error)?.message ?? err))
    }
  }
  const mcp = async (server: string, tool: string, args: Record<string, unknown> = {}) => {
    const why = mcpProblem(tool, opts.mcp ?? [])
    if (why) throw new Refused(why)
    try {
      const res = await budget<any>($, $.mcp.call(server, tool, args), 30_000, () => new McpUnavailable('no answer in 30 s'))
      const text = res?.isError ? ((res?.content ?? []) as any[]).map(c => c?.text ?? '').join(' ').trim() : ''
      mcpReads.set(`mcp__${server}__${tool}`, { at: Date.now(), problem: res?.isError && connectorDown(text) ? firstLine(text) || 'error' : undefined })
      return res
    } catch (err) {
      const e = err instanceof McpUnavailable ? err : new McpUnavailable(String((err as Error)?.message ?? err))
      mcpReads.set(`mcp__${server}__${tool}`, { at: Date.now(), problem: firstLine(e.message) || 'no answer' })
      throw e
    }
  }
  return {
    run,
    json,
    get: (cli, host, endpoint) => inLane(host, () => json([cli, 'api', '--hostname', host, '--method', 'GET', endpoint])),
    http,
    mcp,
  }
}
