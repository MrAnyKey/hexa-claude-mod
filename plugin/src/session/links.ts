import type { SpLink } from '../../types'
import { enrichSlack } from '../ext/core/chats/slack/threads'
import { MAX_LINKS, TICKET_URL_RE } from '../shared/constants'
import { updateLinks } from '../engine/state'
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
    const added: SpLink[] = fresh.map(url => ({ url, ...classify(url), at: now, ...(from ? { src: from } : {}) }))
    return [...added, ...rest].slice(0, MAX_LINKS)
  })
  for (const u of fresh) if (/slack\.com\/archives\//.test(u)) enrichSlack($, u).catch(() => {})
}
