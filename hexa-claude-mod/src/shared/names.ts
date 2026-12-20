import type { MrTarget } from '../../types'
import { KEY_RE, MR_DEBUG_RE, NOT_KEYS, TICKET_URL_RE } from './constants'
import { keptFromService, linkKind } from '../ext'
import { forgeOfUrl } from '../ext/core/git/forges'
import { isPrUrl, keyOf } from '../ext/core/git/refs'
import { urlsIn } from './urls'
import type { From } from './calls'

// What a text names, by Hexa's rules alone: the requests, tickets and links in it, and what each link is. Pure (the
// shared layer, scripts/check-layers.py): the live intake (intake.ts), the transcript's read-back and app/ all ask here.

// What a URL is (its kind, a logo key, and a short label), by the extension that knows its host.
export function classify(url: string): { kind: string; label: string } {
  const { kind, label } = linkKind(url)
  return { kind, label }
}

export function mrTargets(urls: string[]): MrTarget[] {
  const out = new Map<string, MrTarget>()
  for (const u of urls) {
    const f = forgeOfUrl(u)
    const m = f && u.match(f.request)
    if (!f || !m) continue
    const t: MrTarget = { host: m[1]!, project: m[2]!, iid: Number(m[3]), forge: f.id }
    out.set(keyOf(t), t)
  }
  return [...out.values()]
}

// A request on gitlab.com that the session also holds, by the same project and number, on another GitLab host: a guess of
// the host that was wrong (an older Hexa linked a bare `project!N` to gitlab.com). It goes once it was never read; one
// read is kept, as both may exist.
export function phantoms(list: MrTarget[], snaps: Record<string, { fetchedAt: number; error?: string } | undefined>): Set<string> {
  const twin = new Set(list.filter(t => t.forge === 'gitlab' && t.host !== 'gitlab.com').map(t => `${t.project.toLowerCase()}!${t.iid}`))
  return new Set(
    list
      .filter(t => t.forge === 'gitlab' && t.host === 'gitlab.com' && twin.has(`${t.project.toLowerCase()}!${t.iid}`))
      .filter(t => !snaps[keyOf(t)]?.fetchedAt)
      .map(keyOf),
  )
}

// What a text says the session works on, by who says it: the person's text whole; a service's answer only its threads
// and pages; anything else its requests and tickets.
export function said(text: string, from: From) {
  const urls = urlsIn(text)
  const person = from === 'person'
  // The request Hexa's own "why" prompt asks about is no new mention: a wrong one would come back with every ask.
  const asked = new Set(mrTargets([...text.matchAll(MR_DEBUG_RE)].map(m => m[1]!.replace(/[.,;:)]+$/, ''))).map(keyOf))
  const mrs = from === 'service' ? [] : mrTargets(urls).filter(t => !asked.has(keyOf(t))).slice(0, 5)
  const tickets = from === 'service' ? [] : urls.map(u => u.match(TICKET_URL_RE)?.[2]).filter((k): k is string => !!k)
  if (from !== 'service') tickets.push(...[...text.matchAll(KEY_RE)].map(m => m[1]!).filter(k => !NOT_KEYS.test(k)))
  // A Slack link from a service counts only when it points at a message or thread, not a whole channel.
  const links = person ? urls : from === 'service' ? urls.filter(keptFromService) : []
  return { mrs, tickets, links: links.filter(u => !isPrUrl(u) && !TICKET_URL_RE.test(u)), person }
}

// ---------- gathering: what a session holds, from what was said

// What was gathered, in the order last named (a later mention moves an item to the end): the requests, the links with
// who named them, the tickets. `unpinned`: what an untrack took out so far, which the engine's own records do not bring
// back (see take).
export type Taken = { mrs: Map<string, MrTarget>; links: Map<string, 'person' | 'agent' | undefined>; tickets: Map<string, true>; unpinned: Set<string> }
export const taken = (): Taken => ({ mrs: new Map(), links: new Map(), tickets: new Map(), unpinned: new Set() })
const put = <K, V>(m: Map<K, V>, k: K, v: V) => {
  m.delete(k)
  m.set(k, v)
}

// Gathers what a text says into `into`, and answers what it took. What an untrack took out stays out against the
// engine's own records: the app writes a `pr-link` row for the session's request after nearly every turn, and can take
// one from text that only names a request (a test's fixture in a command). Only someone naming it again (the person, a
// call that acts on it, a track) brings it back.
export function take(into: Taken, text: string, from: From) {
  const s = said(text, from)
  const mrs = from === 'engine' ? s.mrs.filter(m => !into.unpinned.has(keyOf(m))) : s.mrs
  if (from !== 'engine') for (const k of [...mrs.map(keyOf), ...s.links, ...s.tickets]) into.unpinned.delete(k)
  for (const m of mrs) put(into.mrs, keyOf(m), m)
  for (const u of s.links) put(into.links, u, s.person ? 'person' : undefined)
  for (const k of s.tickets) put(into.tickets, k, true)
  return { ...s, mrs }
}

// A pin or an unpin (the mod's track and untrack tools) on what was gathered: what it names, what it dropped, and what
// the model reads back.
export function pin(into: Taken, op: 'track' | 'untrack', input: any) {
  const ref = String(input?.ref ?? '').trim()
  const urls = urlsIn(ref)
  const mrs = mrTargets(urls)
  const keys = [...urls.map(u => u.match(TICKET_URL_RE)?.[2]), ...[...ref.matchAll(KEY_RE)].map(m => m[1])].filter((k): k is string => !!k)
  const pages = urls.filter(u => !isPrUrl(u) && !TICKET_URL_RE.test(u))
  const drop = new Set<string>()
  if (!ref) return { answer: 'Nothing to pin: give a URL or a ticket key.', changed: false, mrs, keys, pages, drop }
  if (op === 'untrack') {
    for (const k of [...mrs.map(keyOf), ...pages, ...keys]) drop.add(k)
    for (const k of drop) {
      into.mrs.delete(k)
      into.links.delete(k)
      into.tickets.delete(k)
      into.unpinned.add(k)
    }
    return { answer: 'Unpinned.', changed: true, mrs, keys, pages, drop }
  }
  if (!mrs.length && !keys.length && !pages.length) return { answer: `Nothing to pin in "${ref.slice(0, 80)}": give a URL or a ticket key.`, changed: false, mrs, keys, pages, drop }
  for (const m of mrs) put(into.mrs, keyOf(m), m)
  for (const k of keys) put(into.tickets, k, true)
  for (const u of pages) put(into.links, u, 'agent')
  for (const k of [...mrs.map(keyOf), ...pages, ...keys]) into.unpinned.delete(k)
  return { answer: 'Pinned to the Hexa pane.', changed: true, mrs, keys, pages, drop }
}
