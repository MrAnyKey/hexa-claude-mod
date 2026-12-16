import type { SpLink } from '../../types'
import { enrichLink } from './enrich'
import { MAX_LINKS, TICKET_URL_RE } from '../shared/constants'
import { readLinks, updateLinks } from '../engine/state'
import { isPrUrl } from '../ext/core/git/refs'
import { classify } from '../shared/names'
export { classify, mrTargets } from '../shared/names'

// Links: the URLs a text holds, what each one is, and the Slack thread a link points at. What the session takes in
// lives in intake.ts, the transcript's reading in transcript.ts; their names stay here too.

// `src`: who named the link: the person, or the agent through `track` (kept whatever the kind).
export async function addLinks($: any, urls: string[], src: boolean | 'person' | 'agent' = false) {
  const from = src === true ? 'person' : src || undefined
  const fresh = urls.filter(u => !isPrUrl(u) && !TICKET_URL_RE.test(u))
  if (!fresh.length) return
  const now = Date.now()
  await updateLinks($, list => {
    const rest = list.filter(l => !fresh.includes(l.url))
    // Named again: what was learnt of it since (a thread's first line, a document's title) stays.
    const kept = (url: string) => {
      const o = list.find(l => l.url === url)
      return o ? { kind: o.kind, label: o.label, ...(o.sub ? { sub: o.sub } : {}), ...(o.edited ? { edited: o.edited } : {}) } : classify(url)
    }
    const added: SpLink[] = fresh.map(url => ({ url, ...kept(url), at: now, ...(from ? { src: from } : {}) }))
    return [...added, ...rest].slice(0, MAX_LINKS)
  })
  const stored = new Map((await readLinks($)).map(l => [l.url, l]))
  for (const u of fresh) enrichLink($, stored.get(u) ?? { url: u, ...classify(u) })
}
