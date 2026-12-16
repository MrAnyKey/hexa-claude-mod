import { ORG } from './settings'

// A cache across sessions, per account, one entry per thing: shown at once, refreshed as usual,
// dropped after a day. Another session of the same account reads what this one fetched.
const CACHE_TTL = 24 * 60 * 60_000

// Bump when a cached value's type changes (MrSnapshot, SpTicket, SpAccess, the usage report): older entries are then never read.
const CACHE_V = 2

export const cacheKey = (kind: string, id: string) => `cache:v${CACHE_V}:${ORG || 'default'}:${kind}:${id}`

export async function cacheGet($: any, kind: string, id: string): Promise<{ v: any; at: number } | undefined> {
  const c = (await $.store.get(cacheKey(kind, id)).catch(() => undefined)) as { v: any; at: number } | undefined
  return c && Date.now() - c.at < CACHE_TTL ? c : undefined
}

export async function cachePut($: any, kind: string, id: string, v: unknown) {
  await $.store.set(cacheKey(kind, id), { v, at: Date.now() }).catch(() => {})
}

export async function cachePrune($: any) {
  const now = Date.now()
  for (const k of ((await $.store.keys().catch(() => [])) as string[]).filter(k => k.startsWith('cache:'))) {
    const c = (await $.store.get(k).catch(() => undefined)) as { at?: number } | undefined
    if (!c?.at || now - c.at > CACHE_TTL) await $.store.delete(k).catch(() => {})
  }
}
