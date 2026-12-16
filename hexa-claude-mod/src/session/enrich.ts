import type { SpLink } from '../../types'
import { enrichSlack } from '../ext/core/chats/slack/threads'
import { confluencePageId, enrichConfluence } from '../ext/core/trackers/atlassian/pages'

// A link whose name says less than its service could: a Slack thread not yet read (or read into a name an older
// Hexa made of a service notice or a raw id), a Confluence page known only by its id.
export function needsName(l: Pick<SpLink, 'url' | 'kind' | 'label' | 'sub'>): boolean {
  if (l.kind === 'Slack') return /slack\.com\/archives\//.test(l.url) && (!l.sub || /No thread mess|===|^Thread by |^#[CDG][A-Z0-9]{6,}\b/.test(l.label))
  if (l.kind === 'Confluence') return /^page \d+$/.test(l.label) && !!confluencePageId(l.url)
  return false
}

// Each link is asked about once per load: a name that could not be read is not asked for again on every scan.
const asked = new Set<string>()
export function enrichLink($: any, l: Pick<SpLink, 'url' | 'kind' | 'label' | 'sub'>): Promise<void> | undefined {
  if (asked.has(l.url) || !needsName(l)) return
  asked.add(l.url)
  return (l.kind === 'Slack' ? enrichSlack($, l.url) : enrichConfluence($, l.url)).catch(() => {})
}
