import type { SpTokens } from '../../types'
import { jsonOf } from './text'

// Tokens a session or an agent used, summed from the replies its transcript records (`usage` on an assistant line,
// `TurnUsage` on an agent), priced the way the API bills them, and what share of the input the prompt cache served.
export const NO_TOKENS: SpTokens = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 }

// $ per million tokens by model: input, output, cache read. A cache write costs 1.25× input for five minutes and 2×
// for an hour. Exact ids only (a date suffix or `[1m]` dropped): a model not here is left unpriced, never guessed.
// Keep in step with the API's price list when a model comes or its price changes.
const PRICES: Record<string, [number, number, number]> = {
  'claude-fable-5-2': [8, 40, 0.2],
  'claude-mythos-5-2': [8, 40, 0.2],
  'claude-fable-5-1': [10, 50, 1],
  'claude-mythos-5-1': [10, 50, 1],
  'claude-fable-5': [10, 50, 1],
  'claude-opus-5-5': [4, 20, 0.2],
  'claude-opus-5': [5, 25, 0.5],
  'claude-opus-4-8': [5, 25, 0.5],
  'claude-opus-4-7': [5, 25, 0.5],
  'claude-opus-4-6': [5, 25, 0.5],
  'claude-sonnet-5-5': [2, 10, 0.1],
  'claude-sonnet-5': [2, 10, 0.2],
  'claude-sonnet-4-6': [3, 15, 0.3],
  'claude-haiku-5-5': [0.1, 0.5, 0.01],
  'claude-haiku-4-5': [1, 5, 0.1],
}
const idOf = (model?: string) => (model ?? '').replace(/\[1m\]$/i, '').replace(/-\d{8}$/, '')
export const priceOf = (model?: string) => (model ? PRICES[idOf(model)] : undefined)

// An organisation's own rates, Claude Code's `modelPricing` managed setting: `overrides` by model id ($ per million
// tokens, one cache-write rate whatever the lifetime) and a `multiplier` on every cost. /cost uses them, so Hexa does too.
// An exact id wins over the model's own id (a dated or `[1m]` one); a row with a rate that is not a number is dropped.
type Row = { input: number; output: number; cacheRead: number; cacheWrite: number }
let pricing: { multiplier: number; overrides: Record<string, Row> } = { multiplier: 1, overrides: {} }
export function setPricing(p: unknown) {
  const o: any = p && typeof p === 'object' ? p : {}
  const ok = (n: unknown) => typeof n === 'number' && n >= 0 && n <= 10_000
  const overrides: Record<string, Row> = {}
  for (const [id, r] of Object.entries(o.overrides && typeof o.overrides === 'object' ? o.overrides : {}) as [string, any][])
    if (r && ok(r.input) && ok(r.output) && ok(r.cacheRead) && ok(r.cacheWrite)) overrides[id] = { input: r.input, output: r.output, cacheRead: r.cacheRead, cacheWrite: r.cacheWrite }
  pricing = { multiplier: typeof o.multiplier === 'number' && o.multiplier > 0 && o.multiplier <= 10 ? o.multiplier : 1, overrides }
}
// "opus", "sonnet", "fable": the family a model belongs to.
const familyOf = (model?: string) => /claude-([a-z]+)/.exec(model ?? '')?.[1] ?? 'other'
// The replies' cost buckets, ten minutes each: the Usage tab's cost per hour.
export const BUCKET_MS = 10 * 60_000
const KEEP_BUCKETS_MS = 6 * 3_600_000

// Haiku 5.5 bills a prompt over 100K tokens at a second, higher card.
const LONG: Record<string, [number, number, number]> = { 'claude-haiku-5-5': [0.5, 2.5, 0.05] }
const LONG_OVER = 100_000
// A web search the model ran: $10 per thousand.
const SEARCH_USD = 0.01

// One reply's cost in $, or null when its model has no price here. The same sum Claude Code's /cost makes (checked
// against its `cost-state` record): input, cache writes by lifetime, cache reads, output, web searches.
export function costOf(u: any, model?: string): number | null {
  const row = model ? (pricing.overrides[model] ?? pricing.overrides[idOf(model)]) : undefined
  const short = priceOf(model)
  if (!row && !short) return null
  const write = Number(u?.cache_creation_input_tokens) || 0
  const read = Number(u?.cache_read_input_tokens) || 0
  const input = Number(u?.input_tokens) || 0
  const output = Number(u?.output_tokens) || 0
  const searches = Number(u?.server_tool_use?.web_search_requests) || 0
  if (row) return ((input * row.input + write * row.cacheWrite + read * row.cacheRead + output * row.output) / 1e6 + searches * SEARCH_USD) * pricing.multiplier
  const long = LONG[idOf(model)]
  const [inP, outP, readP] = long && input + write + read > LONG_OVER ? long : short!
  const hour = Number(u?.cache_creation?.ephemeral_1h_input_tokens) || 0
  const five = Math.max(0, write - hour)
  return ((input * inP + five * inP * 1.25 + hour * inP * 2 + read * readP + output * outP) / 1e6 + searches * SEARCH_USD) * pricing.multiplier
}

// A reply added to the sums: tokens, its $ (and $ by model family, and by ten minutes when its time is known).
export function addUsage(to: SpTokens, u: any, model?: string, at?: number): SpTokens {
  if (!u || typeof u !== 'object') return to
  const usd = costOf(u, model)
  const out: SpTokens = {
    ...to,
    input: to.input + (Number(u.input_tokens) || 0),
    cacheWrite: to.cacheWrite + (Number(u.cache_creation_input_tokens) || 0),
    cacheRead: to.cacheRead + (Number(u.cache_read_input_tokens) || 0),
    output: to.output + (Number(u.output_tokens) || 0),
    ...(model ? { model } : {}),
  }
  if (usd == null) {
    if (model && model !== '<synthetic>') out.unpriced = true
    return out
  }
  out.priced = (to.priced ?? 0) + usd
  const fam = familyOf(model)
  out.byModel = { ...(to.byModel ?? {}), [fam]: (to.byModel?.[fam] ?? 0) + usd }
  if (at && Date.now() - at < KEEP_BUCKETS_MS) {
    const b = String(Math.floor(at / BUCKET_MS) * BUCKET_MS)
    out.buckets = { ...(to.buckets ?? {}), [b]: (to.buckets?.[b] ?? 0) + usd }
  }
  return out
}

export function trimBuckets(t: SpTokens, now = Date.now()): SpTokens {
  if (!t.buckets) return t
  const keep = Object.entries(t.buckets).filter(([k]) => now - Number(k) < KEEP_BUCKETS_MS)
  return keep.length === Object.keys(t.buckets).length ? t : { ...t, buckets: Object.fromEntries(keep) }
}

export const inputOf = (t: SpTokens) => t.input + t.cacheWrite + t.cacheRead
// The share of the input the cache served, 0..1; null before any input.
export const cacheHit = (t: SpTokens) => (inputOf(t) ? t.cacheRead / inputOf(t) : null)

// The assistant lines of a transcript piece, each reply once: the engine writes a line per content block, each
// carrying the same message and request ids and usage.
export function usageLines(text: string, seen: Set<string>, onUsage: (u: any, model?: string, at?: number) => void, sidechains = false) {
  for (const line of text.split('\n')) {
    if (!line.includes('"usage"') || !line.includes('"assistant"')) continue
    const m = jsonOf(line)
    const msg = m?.message
    if (m?.type !== 'assistant' || !msg?.usage) continue
    const id = `${msg.id ?? m.uuid ?? ''}|${m.requestId ?? ''}`
    if (id !== '|' && seen.has(id)) continue
    if (id !== '|') seen.add(id)
    // In the session's own transcript, subagents' lines are theirs (they count from their own transcripts).
    if (m.isSidechain && !sidechains) continue
    const at = typeof m.timestamp === 'string' ? Date.parse(m.timestamp) : undefined
    onUsage(msg.usage, typeof msg.model === 'string' ? msg.model : undefined, Number.isFinite(at) ? at : undefined)
  }
}
