import type { SpContrib, SpCost, SpExtra, SpLimit } from '../../types'
import { parseContrib } from '../shared/advice'
import { cacheGet, cachePut } from './cache'
import { run } from '../engine/io'
import { updateCost } from '../engine/state'
import { jsonOf } from '../shared/text'

// The login as `claude auth status` reports it; $.session.identity answers user mods with a deny.
const PLAN_NAME: Record<string, string> = { enterprise: 'Enterprise', team: 'Team', max: 'Max', pro: 'Pro', free: 'Free' }

let acctCache: { plan: string; account: string; at: number } | null = null

// A desktop session is signed in by the app, so a plain child `claude` may answer for another login.
// The profile whose organisation is this session's: {} the default one, a CLAUDE_CONFIG_DIR, or null for none.
let profileEnv: Record<string, string> | null | undefined

async function sessionProfile($: any): Promise<Record<string, string> | null> {
  if (profileEnv !== undefined) return profileEnv
  const org = await $.env.get('CLAUDE_CODE_ORGANIZATION_UUID').catch(() => undefined)
  if (!org) return (profileEnv = {})
  const orgOf = async (env: Record<string, string>) => String(jsonOf((await run($, ['claude', 'auth', 'status', '--json'], 15_000, env)).stdout)?.orgId ?? '')
  if ((await orgOf({})) === org) return (profileEnv = {})
  const home = ((await $.env.get('HOME').catch(() => '')) || (await $.env.get('USERPROFILE').catch(() => '')) || '').replace(/[\\/]+$/, '')
  const dirs: any[] = home ? (await $.fs.list(home).catch(() => [])).filter((x: any) => x.kind === 'dir' && /^\.claude-/.test(x.name)) : []
  for (const d of dirs) {
    const env = { CLAUDE_CONFIG_DIR: `${home}/${d.name}` }
    if ((await orgOf(env)) === org) return (profileEnv = env)
  }
  return (profileEnv = null)
}

async function accountInfo($: any): Promise<{ plan: string; account: string; at?: number }> {
  if (acctCache && Date.now() - acctCache.at < 30 * 60_000) return acctCache
  const env = await sessionProfile($)
  if (!env) return (acctCache = { plan: '', account: '', at: Date.now() })
  const ran = await run($, ['claude', 'auth', 'status', '--json'], 15_000, env)
  let plan = ''
  let account = ''
  try {
    const j = JSON.parse(ran.stdout)
    const tier = String(j.planTier ?? '').match(/_(\d+x)$/)?.[1] ?? ''
    const sub = String(j.subscriptionType ?? '')
    plan = sub ? `${PLAN_NAME[sub] ?? sub}${tier ? ` ${tier}` : ''}` : j.authMethod === 'claude.ai' ? 'Claude' : j.apiProvider && j.apiProvider !== 'firstParty' ? String(j.apiProvider) : j.authMethod ? 'API key' : ''
    // Which profile: the organisation, plus the config folder when it isn't the default one.
    const dir = String(j.configDirectory ?? '').split(/[\\/]/).filter(Boolean).pop() ?? ''
    const profile = dir && dir !== '.claude' ? dir.replace(/^\.claude-?/, '') : ''
    account = [String(j.orgName ?? j.email ?? ''), profile].filter(Boolean).join('|')
  } catch {}
  acctCache = { plan, account, at: Date.now() }
  return acctCache
}

// The CLI's own /usage report: limits, and the monthly extra-usage or Enterprise spend.
// A child `claude -p` answers the local /usage command without a model call; every 10 minutes at most.
const USAGE_MS = 10 * 60_000

let usageReport: { limits: SpLimit[]; extra?: SpExtra; contrib?: SpContrib[]; at: number } | null = null

let usageBusy = false

let interactive = false
export function setInteractive(v: boolean) {
  interactive = v
}

export async function fetchUsageReport($: any, force = false) {
  if (!interactive || usageBusy || (!force && usageReport && Date.now() - usageReport.at < USAGE_MS)) return
  // Another session of this account read it lately: no child of our own.
  const shared = force ? undefined : await cacheGet($, 'usage', 'report')
  if (shared && Date.now() - shared.at < USAGE_MS) {
    usageReport = { ...shared.v, at: shared.at }
    return refreshCost($)
  }
  usageBusy = true
  try {
    // Another account's report is worse than none.
    const env = await sessionProfile($)
    if (!env) throw new Error('no profile for this session')
    // not saved to disk: a run every ten minutes would otherwise fill /resume with "/usage" sessions
    const r = await $.process.run(['claude', '-p', '--no-session-persistence', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'], {
      stdin: JSON.stringify({ type: 'user', message: { role: 'user', content: '/usage' } }) + '\n',
      timeoutMs: 90_000,
      // the child is marked, so its own Hexa never reads the report again
      env: { ...env, HEXA_USAGE_CHILD: '1' },
    })
    const rep = parseUsageReport(String(r.stdout ?? ''))
    usageReport = rep ? { ...rep, at: Date.now() } : { limits: [], at: Date.now() }
    if (rep) await cachePut($, 'usage', 'report', rep)
  } catch {
    usageReport = { limits: [], at: Date.now() }
  } finally {
    usageBusy = false
  }
  await refreshCost($)
}

export function parseUsageReport(out: string): { limits: SpLimit[]; extra?: SpExtra; contrib?: SpContrib[] } | null {
  // "What's contributing to your usage" is in the report's text alone (the result line), not in usage_report's JSON.
  let contrib: SpContrib[] = []
  for (const line of out.split('\n')) {
    if (!line.includes('contributing to your usage')) continue
    const o = jsonOf(line)
    if (o?.type === 'result' && typeof o.result === 'string') contrib = parseContrib(o.result)
  }
  for (const line of out.split('\n')) {
    if (!line.includes('usage_report')) continue
    let found: any = null
    const walk = (o: any) => {
      if (found || !o || typeof o !== 'object') return
      if (o.usage_report) { found = o.usage_report; return }
      for (const v of Object.values(o)) walk(v)
    }
    try { walk(JSON.parse(line)) } catch { continue }
    if (!found) continue
    const KIND: Record<string, string> = { session: 'five_hour', weekly_all: 'seven_day' }
    const limits: SpLimit[] = (found.rate_limits?.limits ?? []).map((l: any) => ({
      kind: KIND[l.kind] ?? (l.scope?.model?.display_name ? `seven_day_${String(l.scope.model.display_name).toLowerCase()}` : l.kind),
      pct: Number(l.percent ?? 0),
      ...(l.resets_at ? { resetsAt: l.resets_at } : {}),
    }))
    // Amounts come in cents.
    const x = found.rate_limits?.extra_usage
    const extra: SpExtra | undefined = x && (x.is_enabled || x.monthly_limit != null || x.used_credits != null)
      ? { enabled: !!x.is_enabled, limit: x.monthly_limit != null ? x.monthly_limit / 100 : null, used: x.used_credits != null ? x.used_credits / 100 : null, pct: x.utilization ?? null, currency: x.currency ?? null }
      : undefined
    return { limits, ...(extra ? { extra } : {}), ...(contrib.length ? { contrib } : {}) }
  }
  return null
}

export const money = (v: number, cur: string | null) => {
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD', maximumFractionDigits: v >= 100 ? 0 : 2 }).format(v) } catch { return `${v.toFixed(2)} ${cur ?? ''}`.trim() }
}

// The session's own readings, with the /usage report's limits it lacks. A window's reset time comes from the report
// while the report's is still ahead: the engine's `resetsAt` runs about a whole number of hours from now (seen: "resets 19:56"
// at 16:56, where the report and the account said 18:20), the report's is the API's own.
export function mergeLimits(own: SpLimit[], report: SpLimit[], now: number): SpLimit[] {
  const exact = (o: SpLimit) => report.find(l => l.kind === o.kind && l.resetsAt && Date.parse(l.resetsAt) > now)?.resetsAt
  return [
    ...own.map(o => {
      const at = exact(o)
      return at && at !== o.resetsAt ? { ...o, resetsAt: at } : o
    }),
    ...report.filter(l => !own.some(o => o.kind === l.kind)),
  ]
}

export async function refreshCost($: any) {
  const [u, who] = await Promise.all([$.session.usage(), accountInfo($).catch(() => ({ plan: '', account: '' }))])
  // The session's own readings first; the /usage report fills in what they lack (Enterprise has none of its own).
  const own: SpLimit[] = (u.rateLimits ?? []).map((r: any) => ({ kind: r.kind, pct: r.percentUsed, ...(r.resetsAt ? { resetsAt: r.resetsAt } : {}) }))
  const snap: SpCost = {
    usd: u.cost?.usd ?? 0,
    isUnknownPrice: !!u.cost?.hasUnknownPrice,
    contextPct: Math.round(u.context?.percent ?? 0),
    startedAt: u.startedAt ?? Date.now(),
    at: Date.now(),
    limits: mergeLimits(own, usageReport?.limits ?? [], Date.now()),
    ...(usageReport?.extra ? { extra: usageReport.extra } : {}),
    ...(usageReport?.contrib?.length ? { contrib: usageReport.contrib } : {}),
    plan: who.plan,
    account: who.account,
  }
  const sig = (x: SpCost | null) => (x ? `${x.usd}|${x.contextPct}|${x.plan}|${x.account}|${JSON.stringify(x.extra ?? null)}|${JSON.stringify(x.contrib ?? null)}|${(x.limits ?? []).map(l => `${l.kind}:${l.pct}:${l.resetsAt}`).join(',')}` : '')
  // Redraw only when the figures move, not on every tick.
  await updateCost($, prev => (sig(prev) === sig(snap) ? prev : snap))
}
