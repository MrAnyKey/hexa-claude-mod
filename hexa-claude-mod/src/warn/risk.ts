import { atom, read, update } from 'claude-code'
import type { SpRisk } from '../../types'
import { extStepRisk, mcpRisk } from '../ext'
import type { Risk } from '../ext'
import { isProdName } from '../shared/constants'
import { mayHoldScript, shellSteps, stripHeredocs } from '../shared/shell'

// Risky actions the session takes, beside its prod context (prod.ts): a command or a call that destroys something (red)
// or writes to a place others share (amber). Hexa only shows them, never blocks a call: the title pill, her aura and the
// band show one while its call runs and RISK_AFTER_MS after; it is kept RISK_KEEP_MS (the demo and the count read it).
export const risks = atom({ plugin: 'hexa', key: 'risks' } as const, [], { shape: 'risks-2' })
export function readRisks($: any): Promise<SpRisk[]> {
  return read($, risks)
}
const RISK_KEEP_MS = 30 * 60_000
const RISK_HOT_MS = 30 * 60_000
const RISK_AFTER_MS = 8_000

const short = (t: string) => t.replace(/\s+/g, ' ').replace(/^(\w+=\S*\s+)+/, '').trim().slice(0, 80)
const has = (words: string[], ...flags: string[]) => words.some(w => flags.includes(w))
// Short flags grouped (`-rf`, `-fr`, `-Rf`) count as each.
const hasShort = (words: string[], ch: string) => words.some(w => /^-[A-Za-z]+$/.test(w) && w.includes(ch))

// A secret written into a command: a cloud or forge token, or a password given on the command line.
const SECRET = /\b(AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|glpat-[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|sk-[A-Za-z0-9]{32,})\b|(--password[= ]\S+|PASSWORD=\S{6,})/
// `-pSecret`, the password glued to its flag, is mysql's way alone: for any other program `-p…` is something else
// (ffmpeg's `-pix_fmt`, `-preset`, ssh's `-p 22`).
const MYSQL_LIKE = new Set(['mysql', 'mysqldump', 'mysqladmin', 'mariadb', 'mariadb-dump'])
const gluedPassword = (s: { prog: string; words: string[] }) => MYSQL_LIKE.has(s.prog) && s.words.slice(1).some(w => /^-p[^\s-]\S*$/.test(w))

const SQL_CLIENTS = new Set(['psql', 'mysql', 'sqlcmd', 'sqlite3', 'mongosh'])
function stepRisk(words: string[], prog: string, text: string): Risk | null {
  const a = words.slice(1)
  // The subcommand: the first word that is neither a flag nor a flag's value (`kubectl --context x apply`).
  const VALUED = /^(-n|--namespace|--context|--kubeconfig|--cluster|--user|-C|--chdir|--profile|--region|--output|-o|-R|--repo|--hostname)$/
  const sub = a.find((w, i) => !w.startsWith('-') && !(i > 0 && VALUED.test(a[i - 1]!))) ?? ''
  const red = (label: string): Risk => ({ level: 'red', label, detail: short(text) })
  const amber = (label: string): Risk => ({ level: 'amber', label, detail: short(text) })
  // A service's own programs (git, glab, gh, aws, kubectl, helm) are read by its extension.
  const own = extStepRisk(prog, { words, a, sub, text, red, amber })
  if (own) return own
  if (SQL_CLIENTS.has(prog)) return sqlRisk(text, red, amber)
  switch (prog) {
    case 'rm':
      if ((hasShort(a, 'r') || hasShort(a, 'R') || has(a, '--recursive')) && (hasShort(a, 'f') || has(a, '--force'))) return red('rm -rf')
      return null
    case 'remove-item':
    case 'rd':
    case 'rmdir':
      if (/-recurse/i.test(text) || /\/s\b/i.test(text)) return red('recursive delete')
      return null
    case 'terraform':
    case 'tofu':
    case 'terragrunt':
      if (sub === 'destroy' || (sub === 'apply' && has(a, '-destroy'))) return red('terraform destroy')
      if (sub === 'apply' && a.some(w => /^-?-auto-approve/.test(w))) return red('terraform apply -auto-approve')
      if (sub === 'apply') return amber('terraform apply')
      if (sub === 'state' && /^(rm|mv|push|replace-provider)$/.test(a[1] ?? '')) return red(`terraform state ${a[1]}`)
      if (sub === 'import' || sub === 'taint') return amber(`terraform ${sub}`)
      return null
    case 'docker':
    case 'podman':
      if ((sub === 'system' || sub === 'volume' || sub === 'image') && a.includes('prune')) return red(`${prog} ${sub} prune`)
      return null
    case 'curl':
    case 'wget':
    case 'invoke-restmethod':
    case 'invoke-webrequest':
    case 'http': {
      const method = /(?:-X|--request|-Method)\s*['"]?(POST|PUT|PATCH|DELETE)\b/i.exec(text)?.[1]
      const local = /\b(localhost|127\.0\.0\.1|\[::1\])\b/.test(text)
      if (method && !local) return method.toUpperCase() === 'DELETE' ? red('HTTP DELETE') : amber(`HTTP ${method.toUpperCase()}`)
      return null
    }
    case 'dd':
    case 'mkfs':
    case 'format':
      return red(prog)
    case 'chmod':
      if (hasShort(a, 'R') && a.includes('777')) return red('chmod -R 777')
      return null
  }
  return null
}

function sqlRisk(text: string, red: (l: string) => Risk, amber: (l: string) => Risk): Risk | null {
  if (/\b(DROP\s+(TABLE|DATABASE|SCHEMA|INDEX)|TRUNCATE\s+TABLE?)\b/i.test(text)) return red(/DROP/i.test(text) ? 'DROP' : 'TRUNCATE')
  if (/\bDELETE\s+FROM\b(?![\s\S]*\bWHERE\b)/i.test(text)) return red('DELETE without WHERE')
  if (/\b(UPDATE\s+\w[\w.]*\s+SET)\b(?![\s\S]*\bWHERE\b)/i.test(text)) return red('UPDATE without WHERE')
  if (/\b(ALTER\s+TABLE|DELETE\s+FROM|UPDATE\s+\w[\w.]*\s+SET)\b/i.test(text)) return amber('database write')
  return null
}

// What a call risks: the worst of its shell steps, or an MCP write. Secrets in a command are amber on their own.
export function riskOf(tool: string, input: any): Risk | null {
  if (tool === 'Bash' || tool === 'PowerShell') {
    const command = String(input?.command ?? '')
    // A file written through a heredoc runs nothing it names.
    const steps = mayHoldScript(command) ? [] : shellSteps(command)
    let worst: Risk | null = null
    for (const s of steps) {
      let r = stepRisk(s.words, s.prog, s.text)
      // A prod target named in the step itself (a kube context, a terraform workspace or var file, a database host,
      // an AWS profile) makes any risky step red: prod beyond AWS roles.
      if (r && s.words.slice(1).some(w => isProdName(w.replace(/^--?[\w-]+=/, '')))) r = { ...r, level: 'red', label: `${r.label} · prod` }
      if (r && (!worst || (r.level === 'red' && worst.level !== 'red'))) worst = r
    }
    // A heredoc fed to a database client is its SQL: read it as such (a body is cut out of the steps above, and a
    // script written to a file runs nothing, but `psql <<EOF … DROP TABLE … EOF` runs what it says). Other
    // interpreters fed a heredoc (bash, ssh, python) are not read: their bodies are scripts Hexa does not parse.
    if (!worst && steps.some(s => SQL_CLIENTS.has(s.prog)) && stripHeredocs(command) !== command) {
      worst = sqlRisk(command, l => ({ level: 'red', label: l, detail: short(command) }), l => ({ level: 'amber', label: l, detail: short(command) }))
    }
    if (!worst && (SECRET.test(command) || steps.some(gluedPassword))) worst = { level: 'amber', label: 'secret in a command', detail: 'a token or password is written into the command' }
    return worst
  }
  return mcpRisk(tool, input, short)
}

// Keeps a risky action: the newest first, at most 10, none older than RISK_KEEP_MS.
export async function noteRisk($: any, r: Risk, inProd: boolean) {
  // Anything that writes while a prod context holds is red.
  const level = inProd ? 'red' : r.level
  const now = Date.now()
  await update($, risks, (list: SpRisk[]) => [{ ...r, level, at: now, running: true, ...(inProd ? { prod: true } : {}) }, ...list.filter(x => now - x.at < RISK_KEEP_MS)].slice(0, 10))
  return { ...r, level, at: now }
}
// The call finished: the warning stays RISK_AFTER_MS more, then goes.
export async function endRisk($: any, at: number) {
  const now = Date.now()
  await update($, risks, (list: SpRisk[]) => list.map(x => (x.at === at && x.running ? { ...x, running: false, endedAt: now } : x)))
}

// Hot while its call runs (at most RISK_HOT_MS, should its end never come) and RISK_AFTER_MS after it ended; one
// with neither mark (the demo's) for RISK_AFTER_MS from its start.
const isHot = (r: SpRisk, now: number) => (r.running ? now - r.at < RISK_HOT_MS : now - (r.endedAt ?? r.at) < RISK_AFTER_MS)
// The worst of those (red before amber, then the newest), and how many there are.
export const hotRisk = (list: SpRisk[], now = Date.now()) => {
  const hot = list.filter(r => isHot(r, now))
  return hot.find(r => r.level === 'red') ?? hot[0] ?? null
}
export const hotCount = (list: SpRisk[], now = Date.now()) => list.filter(r => isHot(r, now)).length
