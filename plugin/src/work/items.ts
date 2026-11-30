import type { Ext, ExtCard, Holds, Item } from '../ext/types'
import { EXTS } from '../ext/index'
import { readItems, readLinks, readTargets, readTicketOrder, updateItems } from '../engine/state'
import { extReader } from '../config/custom'
import { budget } from '../engine/io'

// Extensions' own data (Ext.items): each kind names the keys it reads from what the session holds (its links, its
// requests, its tickets; never the service at large), and reads one through a Reader. Every read is kept in one atom,
// `items` (engine/state.ts), by extension and key, for the extension's own cards (pane/ext-card.tsx) to draw.

// At most this many keys an extension reads, and this much JSON a read keeps: one extension cannot fill the state.
export const ITEM_CAP = 50
export const ITEM_BYTES = 8_000
// One read of an extension's, all its calls together, gives up after this.
const READ_BUDGET_MS = 60_000
const MIN_EVERY = 15_000

async function holdsOf($: any): Promise<Holds> {
  const [links, targets, tickets] = await Promise.all([readLinks($), readTargets($), readTicketOrder($)])
  return { links, targets, tickets }
}

// The reads an extension wants, by kind: its keys (at most ITEM_CAP, each once), or none when its rule throws.
type Want = { ext: Ext; kind: string; key: string; every: number }
export function wantsOf(exts: Ext[], h: Holds): Want[] {
  const out: Want[] = []
  for (const ext of exts) {
    const seen = new Set<string>()
    for (const [kind, k] of Object.entries(ext.items ?? {})) {
      let keys: string[] = []
      try {
        keys = (k.keys(h) ?? []).map(String).filter(Boolean)
      } catch {}
      for (const key of keys) {
        const id = `${kind}:${key}`
        if (seen.has(id) || seen.size >= ITEM_CAP) continue
        seen.add(id)
        out.push({ ext, kind, key, every: Math.max(MIN_EVERY, Number(k.every) || 0) })
      }
    }
  }
  return out
}

const slot = (w: { kind: string; key: string }) => `${w.kind}:${w.key}`
// The reads due now: never read, or read longer ago than the kind's clock (a failure waits the same).
export function dueOf(wants: Want[], kept: Record<string, Record<string, Item>>, now: number, slow = 1): Want[] {
  return wants.filter(w => {
    const it = kept[w.ext.id]?.[slot(w)]
    return !it || now - it.fetchedAt >= w.every * slow
  })
}
// What is kept of what the session no longer holds goes; extensions that left go too.
export function pruned(kept: Record<string, Record<string, Item>>, wants: Want[]): Record<string, Record<string, Item>> {
  const keep = new Set(wants.map(w => `${w.ext.id} ${slot(w)}`))
  const out: Record<string, Record<string, Item>> = {}
  for (const [id, byKey] of Object.entries(kept)) {
    const left = Object.fromEntries(Object.entries(byKey).filter(([k]) => keep.has(`${id} ${k}`)))
    if (Object.keys(left).length) out[id] = left
  }
  return out
}

// One read, kept as it came; too large or failed, kept as an error.
export async function readOne($: any, w: Want): Promise<Item> {
  const base = { kind: w.kind, key: w.key, fetchedAt: Date.now() }
  try {
    const { r, ctx } = await extReader($, w.ext)
    const data = await budget($, w.ext.items![w.kind]!.read(r, w.key, ctx), READ_BUDGET_MS, () => new Error(`no answer in ${READ_BUDGET_MS / 1000} s`))
    const size = JSON.stringify(data ?? null).length
    if (size > ITEM_BYTES) return { ...base, data: null, error: `answer too large (${size} bytes; ${ITEM_BYTES} at most)` }
    return { ...base, data: data ?? null }
  } catch (x: any) {
    return { ...base, data: null, error: String(x?.message ?? x).slice(0, 200) }
  }
}

const inFlight = new Set<string>()
async function readAll($: any, list: Want[]) {
  await Promise.all(
    list.map(async w => {
      const id = `${w.ext.id} ${slot(w)}`
      if (inFlight.has(id)) return
      inFlight.add(id)
      try {
        const it = await readOne($, w)
        // Failures in a row are counted (a card whose every read keeps failing is blanked: pane/ext-card.tsx).
        await updateItems($, v => {
          const fails = it.error ? (v[w.ext.id]?.[slot(w)]?.fails ?? 0) + 1 : 0
          return { ...v, [w.ext.id]: { ...(v[w.ext.id] ?? {}), [slot(w)]: fails ? { ...it, fails } : it } }
        })
      } finally {
        inFlight.delete(id)
      }
    }),
  )
}

// From the tick: what the session no longer holds is dropped, and what is due is read, each on its own.
export async function pollItems($: any, exts: Ext[] = EXTS, slow = 1) {
  const wants = wantsOf(exts, await holdsOf($))
  const kept = await readItems($)
  const count = (v: typeof kept) => Object.values(v).reduce((n, byKey) => n + Object.keys(byKey).length, 0)
  // Pruned inside the write, so a read that lands meanwhile is not lost.
  if (count(pruned(kept, wants)) !== count(kept)) await updateItems($, v => pruned(v, wants))
  await readAll($, dueOf(wants, pruned(kept, wants), Date.now(), slow))
}
export async function refreshItems($: any, exts: Ext[] = EXTS) {
  await readAll($, wantsOf(exts, await holdsOf($)))
}

// ---------- their cards

// Every extension's card, by its id in the layout: `<ext id>.<card id>`.
export type ExtCardOf = { id: string; ext: Ext; card: ExtCard }
export function extCardsOf(exts: Ext[]): ExtCardOf[] {
  return exts.flatMap(ext => (ext.cards ?? []).map(card => ({ id: `${ext.id}.${card.id}`, ext, card })))
}
export const extCards = (): ExtCardOf[] => extCardsOf(EXTS)
