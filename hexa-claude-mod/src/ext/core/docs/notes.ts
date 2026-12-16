import type { SpLink } from '../../../../types'
import { MAX_LINKS } from '../../../shared/constants'
import { mcpText } from '../../../shared/text'
import { updateLinks } from '../../../engine/state'
import { docCalled, docIdOf, docNote, labelOf } from './google'
import type { DocNote } from './google'
import { noteFolder } from './folders'

// One Docs or Drive call and its answer, as the hook or the transcript has it. `at`: when it ran (the transcript's own
// time), else now.
export type DocCall = { tool: string; input: any; result: any; error?: boolean; at?: number }

// What the call says of its document; null for a failed call (a wrong id names no document) or one on none. The
// document's link counts from here on (keepFromService).
export function docOfCall(c: DocCall): DocNote | null {
  if (c.error) return null
  // An MCP answer comes as text, as its content blocks, or as an object holding them.
  const r = c.result
  const answer = typeof r === 'string' ? r : Array.isArray(r) ? mcpText({ content: r }) : mcpText(r) || JSON.stringify(r ?? '')
  const n = docNote(c.tool, c.input, answer)
  if (n) docCalled(n.url)
  return n
}

// The document joins the session's links (or its link is updated) with its title and kind from the answer, and the
// time when this session changed it.
export async function noteDoc($: any, c: DocCall) {
  const n = docOfCall(c)
  if (!n) return
  const when = c.at ?? Date.now()
  await noteFolder($, n.id, n.parent, n.kind === 'Google Folder' ? n.title : undefined, n.trashed)
  await updateLinks($, list => {
    const at = list.findIndex(l => docIdOf(l.url) === n.id)
    const old: SpLink | undefined = list[at]
    const kind = n.kind ?? old?.kind ?? 'Google Drive'
    const fresh: SpLink = {
      ...(old ?? { url: n.url, at: when }),
      kind,
      label: n.title ?? (old && old.kind === kind ? old.label : labelOf(kind as any, n.id)),
      ...(n.edited ? { edited: Math.max(when, old?.edited ?? 0) } : {}),
    }
    return at < 0 ? [fresh, ...list].slice(0, MAX_LINKS) : list.map((l, i) => (i === at ? fresh : l))
  })
}
