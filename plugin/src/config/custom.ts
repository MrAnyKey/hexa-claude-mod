import { SDK_VERSION } from '../ext/sdk'
import type { Ext } from '../ext/types'
import { CUSTOM_IDS, EXTS } from '../ext'
import { readerOf } from '../engine/exec'
import type { Reader } from '../engine/exec'
import { hostsOf } from '../ext/reader'
import { hexaHome } from './layout'
import { jsonOf } from '../shared/text'

// The person's own extensions in TypeScript. Their source lives in `~/.hexa/extensions/<name>/` (index.ts and any files
// beside it), outside Hexa, so an update of Hexa never takes them away. The engine runs only code inside a mod's own
// folder, imported by name, so Hexa copies them into its `src/ext/custom/<name>/` and writes `src/ext/custom/
// index.ts`, which imports each by name; `/reload-plugins` then loads them. This runs at every start: after an update
// (a new folder without them) they come back, and Hexa asks for the reload again. An extension never gets `$`: it
// reads through a Reader (ext/reader.ts), with `ctx = { dir, config }`, its folder and its config.json there.

type CustomExt = { name: string }
const NAME = /^[a-z][a-z0-9-]{1,30}$/
// A folder name becomes a name in the index (`import { ext as <name> }`): a word the language keeps for itself cannot.
const RESERVED = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof let new null return static super switch this throw true try typeof var void while with yield await implements interface package private protected public'.split(' '))
// The sources that failed the check last, and why: not checked again until one of them changes.
let failedSig = ''
let failedWhy = ''
const ident = (name: string) => name.replace(/-/g, '_')

// Why an extension's code is not for this Hexa's contract (`sdk: SDK_VERSION` on its `ext`, ext/sdk.ts), or null.
export function sdkProblem(code: string): string | null {
  const sdk = /\bsdk\s*:\s*(\d+|SDK_VERSION)\b/.exec(code)?.[1]
  if (!sdk) return `no \`sdk: ${SDK_VERSION}\` on \`ext\``
  if (sdk === 'SDK_VERSION' || Number(sdk) === SDK_VERSION) return null
  if (Number(sdk) === 1) return 'written for sdk 1 (curl): sdk 2 reads with `r.http(url, { auth })` and declares `hosts`; `/hexa extensions add <name>` shows the new examples'
  return `written for sdk ${sdk}; this Hexa is sdk ${SDK_VERSION}`
}

// Whether an extension's code runs curl (sdk 1's way to read): a quoted 'curl' as a program name.
export const readsWithCurl = (code: string) => /\[\s*['"`]curl['"`]/.test(code)

// What a file of an extension imports that is neither the contract (`../../sdk` from its index.ts, deeper from its
// folders) nor a file of its own folder.
export function strayImports(path: string, code: string): string[] {
  const depth = path.split('/').length - 1
  const sdk = `${'../'.repeat(depth + 2)}sdk`
  const specs = [...code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"`]([^'"`]+)['"`]/g)].map(m => m[1]!)
  return specs.filter(sp => {
    if (sp === sdk) return false
    if (!sp.startsWith('.')) return true
    // Inside its folder: never more ../ than the file is deep.
    return (sp.match(/\.\.\//g) ?? []).length > depth
  })
}

// The index Hexa writes: every extension's `ext` by name, its id (and its forge's) its folder's name.
export function customIndex(list: CustomExt[]): string {
  const lines = [
    '// Written by Hexa from ~/.hexa/extensions (custom.ts) at start: edit the extensions there, not here.',
    "import type { Ext } from '../types'",
  ]
  for (const x of list) lines.push(`import { ext as ${ident(x.name)} } from './${x.name}/index'`)
  const one = (x: CustomExt) => {
    const v = ident(x.name)
    const id = JSON.stringify(x.name)
    return `{ ...${v}, id: ${id}, ...(${v}.forge ? { forge: { ...${v}.forge, id: ${id} } } : {}) }`
  }
  lines.push('', `export const CUSTOM: Ext[] = [${list.map(one).join(', ')}]`, '')
  return lines.join('\n')
}

// Why an extension's folder (its name, its sources by path) is not copied in, or null.
function problemOf(name: string, code: Record<string, string>): string | null {
  const index = code['index.ts']!
  if (!NAME.test(name) || RESERVED.has(ident(name))) return `${name}: a TypeScript extension's folder is a short lower-case name, not a word TypeScript keeps (delete, new, this…)`
  if (!/export\s+const\s+ext\b/.test(index)) return `${name}/index.ts: no \`export const ext\``
  // The first contract handed `$` to snapshot and status; now they take a Reader and sit on `ext`.
  if (/function\s+(snapshot|status)\s*\(\s*\$/.test(index)) return `${name}/index.ts: snapshot($, …) and status($, …) are the old contract: put \`forge.provider.snapshot(r, request, ctx)\` and \`status(r, ctx)\` on \`ext\`, reading through \`r\` (see Hexa's ext/examples/bitbucket)`
  // The contract it was written for (ext/sdk.ts): another one is not loaded half right.
  // An sdk 1 copy says `sdk: SDK_VERSION` too (the examples did), so it is told by what it runs: curl.
  const wrong = sdkProblem(index) ?? (Object.values(code).some(readsWithCurl) ? sdkProblem('sdk: 1') : null)
  if (wrong) return `${name}/index.ts: ${wrong} (see Hexa's ext/sdk.ts and docs/extensions.md)`
  // It imports the contract and its own files alone: Hexa's modules hold state and helpers a Reader does not reach
  // (a contract is not a sandbox: the code runs in Hexa's own process).
  const stray = Object.entries(code).flatMap(([path, text]) => strayImports(path, text).map(i => `${path} imports ${i}`))
  return stray.length ? `${name}: ${stray.slice(0, 3).join('; ')} (an extension imports ../../sdk and its own files alone)` : null
}

// Every .ts file of an extension's folder (and its folders, three deep), tests left out: path within the folder → text.
async function sourcesOf($: any, dir: string, rel = '', depth = 0): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const e of (await $.fs.list(`${dir}${rel ? `/${rel}` : ''}`).catch(() => [])) as any[]) {
    const name = String(e?.name ?? '')
    const path = rel ? `${rel}/${name}` : name
    if (e?.kind === 'dir' && depth < 3 && !name.startsWith('.') && name !== 'node_modules') Object.assign(out, await sourcesOf($, dir, path, depth + 1))
    else if (e?.kind === 'file' && /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) {
      const text = await $.fs.read(`${dir}/${path}`).catch(() => null)
      if (typeof text === 'string') out[path] = text
    }
  }
  return out
}

type SyncResult = { names: string[]; changed: boolean; problems: string[] }
let last: SyncResult = { names: [], changed: false, problems: [] }

// From the start (and /hexa extensions sync): ~/.hexa/extensions copied into Hexa's ext/custom, the index written,
// the whole checked with `claude plugin validate`; a failing check puts the last index back, so Hexa still loads.
export async function syncCustom($: any): Promise<SyncResult> {
  const home = await hexaHome($)
  const root = String($.plugin.root)
  if (!home || !root) return (last = { names: [], changed: false, problems: [] })
  const src = `${home}/extensions`
  const dst = `${root}/src/ext/custom`
  const problems: string[] = []
  const list: CustomExt[] = []
  const files: Record<string, string> = {}
  for (const e of (await $.fs.list(src).catch(() => [])) as any[]) {
    const name = String(e?.name ?? '')
    if (e?.kind !== 'dir') continue
    const code = await sourcesOf($, `${src}/${name}`)
    if (!code['index.ts']) continue // nothing yet
    const why = problemOf(name, code)
    if (why) {
      problems.push(why)
      continue
    }
    list.push({ name })
    for (const [path, text] of Object.entries(code)) files[`${name}/${path}`] = text
  }
  list.sort((a, b) => a.name.localeCompare(b.name))
  files['index.ts'] = customIndex(list)
  // The same sources that failed the check last time: not written and checked again every minute (each check runs
  // `claude plugin validate`, and the folder holds the failing index while it runs). A change to any file tries again.
  const sig = JSON.stringify(files)
  if (sig === failedSig) return (last = { names: [], changed: false, problems: [...problems, failedWhy] })
  const before: Record<string, string> = {}
  let changed = false
  for (const [path, text] of Object.entries(files)) {
    const now = await $.fs.read(`${dst}/${path}`).catch(() => null)
    if (now === text) continue
    before[path] = typeof now === 'string' ? now : ''
    changed = true
  }
  if (changed) {
    for (const path of Object.keys(before)) await $.fs.write(`${dst}/${path}`, files[path]!)
    const ran = await $.process.run(['claude', 'plugin', 'validate', root], { timeoutMs: 120_000 }).catch((x: any) => ({ exitCode: 1, stdout: '', stderr: String(x?.message ?? x) }))
    if (ran.exitCode !== 0) {
      // Back as it was: the index first, so Hexa loads without them.
      await $.fs.write(`${dst}/index.ts`, before['index.ts'] ?? customIndex([]))
      const why = String(ran.stdout || ran.stderr).split('\n').filter(l => /✘|❯|error/i.test(l)).slice(0, 4).join(' ').slice(0, 400)
      failedSig = sig
      failedWhy = `not loaded, the check failed: ${why || `exit ${ran.exitCode}`}`
      return (last = { names: [], changed: false, problems: [...problems, failedWhy] })
    }
  }
  return (last = { names: list.map(x => x.name), changed, problems })
}

async function customContext($: any, id: string): Promise<{ dir: string; config: Record<string, any> }> {
  const dir = `${await hexaHome($)}/extensions/${id}`
  const config: Record<string, any> = jsonOf((await $.fs.read(`${dir}/config.json`).catch(() => '')) || '{}') ?? {}
  return { dir, config }
}

// A Reader for one extension's work, made now: a custom one's with its folder (its secrets) and config.json (`ctx`),
// each with the hosts it declares. No MCP list: extensions read over http (docs/extensions.md says why).
export async function extReader($: any, ext: Ext): Promise<{ r: Reader; ctx?: { dir: string; config: Record<string, any> } }> {
  const ctx = CUSTOM_IDS.has(ext.id) ? await customContext($, ext.id) : undefined
  return { r: readerOf($, { dir: ctx?.dir, hosts: hostsOf(ext, ctx?.config) }), ctx }
}

export { hostsOf }

// What /hexa extensions says: what is loaded, what each may reach (hosts, secret files, cards), what was wrong.
export async function customReport($: any): Promise<string[]> {
  const reach: string[] = []
  for (const e of EXTS.filter(x => CUSTOM_IDS.has(x.id))) {
    const ctx = await customContext($, e.id)
    const files = ((await $.fs.list(ctx.dir).catch(() => [])) as any[]).filter(f => f?.kind === 'file' && !/\.(tsx?|json|md)$/.test(String(f.name))).map(f => String(f.name))
    const hosts = hostsOf(e, ctx.config)
    const cards = (e.cards ?? []).map(c => `${e.id}.${c.id}`)
    reach.push(`  ${e.id}: hosts ${hosts.join(', ') || 'none'}; secret files ${files.join(', ') || 'none'}; cards ${cards.join(', ') || 'none'}`)
  }
  return [
    ...(last.names.length ? [`Loaded: ${last.names.join(', ')}${last.changed ? ' (changed: /reload-plugins loads them)' : ''}`] : []),
    ...reach,
    ...last.problems.map(p => `  ${p}`),
  ]
}

// From the tick: copied in when something changed, and said once.
let told = ''
export async function pollCustom($: any) {
  const r = await syncCustom($)
  const sig = r.changed ? r.names.join(',') : ''
  if (r.changed && sig !== told) {
    told = sig
    $.ui.toast(`Hexa: your extensions${r.names.length ? ` (${r.names.join(', ')})` : ''} changed. /reload-plugins loads them.`)
  }
  if (r.problems.length && !r.changed) {
    const msg = r.problems.join(' ')
    if (msg !== told) {
      told = msg
      $.ui.toast(`Hexa extensions: ${msg.slice(0, 200)}`)
    }
  }
}
