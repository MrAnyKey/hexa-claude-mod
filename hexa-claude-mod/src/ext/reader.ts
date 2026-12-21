// What a Reader is and what it lets through: pure, so the mod (engine/exec.ts, over `$`) and any other program (app/,
// over Node) implement the same contract with the same checks. Every forge's reading, every Status row and every
// extension reads through a Reader; nothing it lets through can write.
//
// Three ways to read:
// - `run`: a read-only command of a program Hexa knows (`glab`/`gh api` GET, their `auth status`, `kubectl config`).
//   Flags are allowed by name, not refused by name: a flag Hexa does not know is refused, so a combined short flag
//   (`-XPOST`, `-fk=v`) or a `--field=` spelling cannot turn a read into a write.
// - `http`: a GET over https to a host the extension declares (`Ext.hosts`), its secret read by Hexa from a file in the
//   extension's own folder and sent only as the Authorization header. No process, no curl.
// - `mcp`: a call of an MCP tool on the Reader's own list of read tools (Hexa's Jira and Slack reads); a tool whose name
//   says it writes is refused even when listed. Extensions get no MCP list (see docs/extensions.md).

export type Ran = { exitCode: number; stdout: string; stderr: string }

// How an http read proves who it is: a file in the extension's folder (a plain name, `token`), read by Hexa, sent as
// `Authorization: Bearer <it>`, as Basic `<user>:<it>`, or as a header the API names (`DD-API-KEY`). The engine sends
// none of them on a redirect to another origin (checked on 2.1.330), and app/ refuses such a redirect.
export type HttpAuth = { bearer: string } | { basic: { user: string; secret: string } } | { header: string; secret: string }
export type HttpOpts = { auth?: HttpAuth; headers?: Record<string, string>; timeoutMs?: number }
export type HttpAnswer = { status: number; ok: boolean; headers: Record<string, string>; text: string }

export type Reader = {
  // A read-only command; refused (Refused) when it could write. Exit 127: the program is not there; 124: it ran out of time.
  run: (argv: string[], opts?: { timeoutMs?: number }) => Promise<Ran>
  // Its stdout as JSON; throws on a failed command.
  json: (argv: string[], opts?: { timeoutMs?: number }) => Promise<any>
  // A forge's API through its CLI, GET alone.
  get: (cli: 'glab' | 'gh', host: string, endpoint: string) => Promise<any>
  // A GET over https to a declared host. Resolves with any status (a 404 is an answer); throws Refused for a URL or a
  // header it may not send, NoSecret when the secret's file is missing or empty, Offline when nothing answered.
  http: (url: string, opts?: HttpOpts) => Promise<HttpAnswer>
  // A read tool of an MCP server; McpUnavailable when the server is not there or the call failed to reach it.
  mcp: (server: string, tool: string, args?: Record<string, unknown>) => Promise<{ content: any[]; isError?: boolean; structuredContent?: unknown }>
}

// A read refused because it could write, or reach where it may not: not the same as a missing program (127).
export class Refused extends Error {
  constructor(why: string) {
    super(`refused, not read-only: ${why}`)
    this.name = 'Refused'
  }
}
// The secret's file is missing or empty.
export class NoSecret extends Error {
  constructor(file: string) {
    super(`no ${file}`)
    this.name = 'NoSecret'
  }
}
// Nothing answered: no network, no such host, a timeout.
export class Offline extends Error {
  constructor(why: string) {
    super(`no connection: ${why}`.slice(0, 200))
    this.name = 'Offline'
  }
}
// The MCP server is not connected, or the call did not reach it: an extension can fall back to http.
export class McpUnavailable extends Error {
  constructor(why: string) {
    super(`MCP not connected: ${why}`.slice(0, 200))
    this.name = 'McpUnavailable'
  }
}

// ---------- run: the programs and flags Hexa reads with

// gh / glab api: the flags a GET may carry, and whether each takes a value. Anything else is refused.
const API_FLAGS: Record<string, boolean> = {
  '--hostname': true,
  '--method': true,
  '--paginate': false,
  '-H': true,
  '--header': true,
  '-q': true,
  '--jq': true,
  '-i': false,
  '--include': false,
  '--silent': false,
  '--cache': true,
}

// Why a command is not a read, or null when it is.
export function notReadOnly(argv: string[]): string | null {
  const [prog, ...rest] = argv
  if (prog === 'glab' || prog === 'gh') {
    if (rest[0] === 'auth' && rest[1] === 'status') {
      // `auth status [--hostname h]` alone (`--show-token` prints the secret).
      const more = rest.slice(2)
      return more.length === 0 || (more.length === 2 && more[0] === '--hostname' && !more[1]!.startsWith('-')) ? null : `${prog} auth status ${more.join(' ')}`
    }
    if (rest[0] !== 'api') return `${prog} ${rest[0] ?? ''}: only api GET and auth status`
    const methods: string[] = []
    const endpoints: string[] = []
    for (let i = 1; i < rest.length; i++) {
      const a = rest[i]!
      if (!a.startsWith('-')) {
        endpoints.push(a)
        continue
      }
      const eq = a.startsWith('--') ? a.indexOf('=') : -1
      const name = eq > 0 ? a.slice(0, eq) : a
      if (!(name in API_FLAGS)) return `${prog} api ${a}`
      let value: string | undefined
      if (API_FLAGS[name]) {
        value = eq > 0 ? a.slice(eq + 1) : rest[++i]
        if (value === undefined) return `${prog} api ${a}: no value`
      } else if (eq > 0) return `${prog} api ${a}`
      if (name === '--method') methods.push(value!)
    }
    if (methods.length !== 1 || methods[0] !== 'GET') return `${prog} api: one --method GET`
    if (endpoints.length !== 1) return `${prog} api: one endpoint`
    // GraphQL reads and writes on one endpoint: not for a Reader.
    if (/^\/?graphql\b/i.test(endpoints[0]!)) return `${prog} api graphql`
    return null
  }
  if (prog === 'kubectl') {
    if (rest[0] === 'config' && rest[1] === 'current-context' && rest.length === 2) return null
    // `config view --minify -o jsonpath=…` (no --raw: it prints credentials).
    if (rest[0] === 'config' && rest[1] === 'view' && rest.slice(2).every(a => a === '--minify' || a === '-o' || /^jsonpath=/.test(a) || a === 'json')) return null
    return `kubectl ${rest.slice(0, 2).join(' ')}: only config current-context and view`
  }
  if (prog === 'curl') return 'curl: an extension reads with r.http (sdk 2)'
  return `${prog}: not a program Hexa reads with`
}

// ---------- http: hosts, headers, secrets

// The hosts an extension's http reads may reach, from its `hosts` (a list, or one made from its config.json); a rule
// that throws gives none.
export function hostsOf(ext: { hosts?: string[] | ((config: Record<string, any>) => string[]) }, config: Record<string, any> = {}): string[] {
  try {
    const h = typeof ext.hosts === 'function' ? ext.hosts(config) : ext.hosts
    return Array.isArray(h) ? h.map(String).filter(Boolean) : []
  } catch {
    return []
  }
}

// A host the extension declares, `example.com` or `*.example.com` (any name under it, not itself).
export function hostAllowed(host: string, hosts: string[]): boolean {
  const h = host.toLowerCase().replace(/\.$/, '')
  return hosts.some(p => {
    const d = String(p).toLowerCase().trim()
    return d.startsWith('*.') ? h.endsWith(d.slice(1)) && h.length > d.length - 1 : h === d
  })
}

// Headers an extension may set itself: never one that carries a credential (those are Hexa's to add, from `auth`).
const SECRET_HEADERS = /^(authorization|proxy-authorization|cookie|x-[\w-]*(token|key|auth|secret)[\w-]*|private-token)$/i

// Why an http read may not be sent, or null. `hosts`: what the extension declares.
export function httpProblem(url: string, opts: HttpOpts, hosts: string[]): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return `not a URL: ${String(url).slice(0, 80)}`
  }
  if (u.protocol !== 'https:') return `${u.protocol} (https only)`
  if (u.username || u.password) return 'a URL with a user or password in it'
  if (!hostAllowed(u.hostname, hosts)) return `${u.hostname} is not among the extension's hosts`
  for (const k of Object.keys(opts.headers ?? {})) if (SECRET_HEADERS.test(k)) return `header ${k}: a secret goes through \`auth\``
  if (!opts.auth) return null
  if ('header' in opts.auth && !HEADER_NAME.test(opts.auth.header)) return `header ${opts.auth.header}: a plain header name, not one the transport owns`
  if (!secretFileOk(secretOf(opts.auth))) return `secret file ${secretOf(opts.auth)}: a plain name in the extension's folder`
  return null
}
// A header a secret may ride in: a plain name, never one the transport owns.
const HEADER_NAME = /^(?!(host|cookie|content-length|content-type|transfer-encoding|connection)$)[A-Za-z][A-Za-z0-9-]{0,63}$/i
// The file `auth` names.
export const secretOf = (auth: HttpAuth): string => String('bearer' in auth ? auth.bearer : 'basic' in auth ? auth.basic?.secret : auth.secret)
// A secret's file: a plain name (`token`, `api.key`), in the extension's folder itself.
export const secretFileOk = (file: string) => /^[\w][\w.-]{0,63}$/.test(file) && !file.includes('..')

// The header for `auth`, the secret read already: its name (lower case) and value.
export function authHeader(auth: HttpAuth, secret: string): [string, string] {
  if ('bearer' in auth) return ['authorization', `Bearer ${secret}`]
  if ('header' in auth) return [auth.header.toLowerCase(), secret]
  return ['authorization', `Basic ${base64(new TextEncoder().encode(`${auth.basic.user}:${secret}`))}`]
}
// Plain base64 (the module runs without btoa or Buffer).
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
export function base64(b: Uint8Array): string {
  let out = ''
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i]! << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0)
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + (i + 1 < b.length ? B64[(n >> 6) & 63]! : '=') + (i + 2 < b.length ? B64[n & 63]! : '=')
  }
  return out
}

// ---------- mcp: read tools alone

// A tool whose name says it changes something (one of its words, snake_case or camelCase): refused even when a list
// names it. Only the words before its first read verb count: in get_merge_request, "merge" names what is read.
const MCP_READS = new Set('get list read search fetch find query view show describe lookup'.split(' '))
const MCP_WRITES = new Set('create update delete remove add edit set put post send write merge close reopen assign transition move upload comment reply react archive invite kick approve publish submit run execute exec trigger cancel start stop'.split(' '))
export const toolWords = (tool: string) => tool.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)

// Why an MCP call may not be made, or null. `reads`: the Reader's own list of read tools.
export function mcpProblem(tool: string, reads: readonly string[]): string | null {
  if (!reads.includes(tool)) return `${tool} is not on this reader's list of read tools`
  const words = toolWords(tool)
  const read = words.findIndex(w => MCP_READS.has(w))
  const verb = (read < 0 ? words : words.slice(0, read)).find(w => MCP_WRITES.has(w))
  if (verb) return `${tool}: its name says it writes (${verb})`
  return null
}
