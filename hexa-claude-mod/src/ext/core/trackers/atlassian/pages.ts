import { mcpText, serverOf } from '../../../../shared/text'
import { updateLinks } from '../../../../engine/state'
import { readerOf } from '../../../../engine/exec'

// The Atlassian MCP's tool Hexa reads a page's title with, and no other.
const PAGE_READS = ['getConfluencePage'] as const

// A Confluence page whose link carries only its id (`…/pages/123`, a page made in the session, `viewpage.action`).
export function confluencePageId(url: string): string {
  try {
    const u = new URL(url)
    if (!u.hostname.endsWith('.atlassian.net') || !u.pathname.startsWith('/wiki')) return ''
    return /\/pages\/(?:edit-v2\/|edit\/)?(\d+)(?:\/|$)/.exec(u.pathname)?.[1] ?? u.searchParams.get('pageId') ?? ''
  } catch {
    return ''
  }
}

// A page read's title: the answer's `title` (at its top or under `page`), else ''.
export function pageTitleIn(text: string): string {
  try {
    const j = JSON.parse(text)
    const t = j?.title ?? j?.page?.title ?? j?.results?.[0]?.title
    if (typeof t === 'string') return t.trim()
  } catch {}
  return /^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? /^Title:\s*(.+)$/m.exec(text)?.[1]?.trim() ?? ''
}

const reading = new Set<string>()
// A link to a page by its id reads as the page's title, through the Atlassian MCP.
export async function enrichConfluence($: any, url: string) {
  const id = confluencePageId(url)
  if (!id || reading.has(url)) return
  reading.add(url)
  try {
    const server = serverOf(await $.tool.list(), 'getConfluencePage')
    if (!server) return
    const res = await readerOf($, { mcp: PAGE_READS }).mcp(server, 'getConfluencePage', { cloudId: new URL(url).hostname, pageId: id })
    if (res.isError) return
    const title = pageTitleIn(mcpText(res)).slice(0, 120)
    if (title) await updateLinks($, list => list.map(l => (l.url === url ? { ...l, label: title } : l)))
  } finally {
    reading.delete(url)
  }
}
