import { svg } from '../../logo'
import type { Ext } from '../../types'

// Google documents: Docs, Sheets, Slides, Forms and Drive files, by their links and by the Docs and Drive connectors'
// calls, which name a document by its id, never by a URL. A write through a Google MCP (Gmail, Drive) is a risk.

export const DOC_KINDS = ['Google Doc', 'Google Sheet', 'Google Slides', 'Google Form', 'Google Drive', 'Google Folder'] as const
export type DocKind = (typeof DOC_KINDS)[number]
export const isDocKind = (kind: string): kind is DocKind => (DOC_KINDS as readonly string[]).includes(kind)

// Where a kind's document opens, by its id.
const URL_OF: Record<DocKind, (id: string) => string> = {
  'Google Doc': id => `https://docs.google.com/document/d/${id}/edit`,
  'Google Sheet': id => `https://docs.google.com/spreadsheets/d/${id}/edit`,
  'Google Slides': id => `https://docs.google.com/presentation/d/${id}/edit`,
  'Google Form': id => `https://docs.google.com/forms/d/${id}/edit`,
  'Google Drive': id => `https://drive.google.com/file/d/${id}/view`,
  'Google Folder': id => `https://drive.google.com/drive/folders/${id}`,
}
const NOUN: Record<DocKind, string> = { 'Google Doc': 'Doc', 'Google Sheet': 'Sheet', 'Google Slides': 'Slides', 'Google Form': 'Form', 'Google Drive': 'File', 'Google Folder': 'Folder' }
const PATH_KIND: Record<string, DocKind> = { document: 'Google Doc', spreadsheets: 'Google Sheet', presentation: 'Google Slides', forms: 'Google Form', file: 'Google Drive' }
const MIME_KIND: Record<string, DocKind> = {
  'application/vnd.google-apps.document': 'Google Doc',
  'application/vnd.google-apps.spreadsheet': 'Google Sheet',
  'application/vnd.google-apps.presentation': 'Google Slides',
  'application/vnd.google-apps.form': 'Google Form',
  'application/vnd.google-apps.folder': 'Google Folder',
}
export const labelOf = (kind: DocKind, id: string) => `${NOUN[kind]} ${id.slice(0, 10)}`.trim()

// A Google document's kind and id from its link; null for any other link.
export function docOfUrl(u: URL, parts: string[]): { kind: DocKind; id: string } | null {
  if (u.hostname === 'docs.google.com') {
    const kind = PATH_KIND[parts[0] ?? '']
    // A published form's link holds `/d/e/<id>`.
    const at = parts.indexOf('d')
    const id = at < 0 ? '' : parts[at + 1] === 'e' ? (parts[at + 2] ?? '') : (parts[at + 1] ?? '')
    return kind ? { kind, id } : { kind: 'Google Drive', id: '' }
  }
  if (u.hostname === 'drive.google.com') {
    const f = parts.indexOf('folders')
    if (f >= 0) return { kind: 'Google Folder', id: parts[f + 1] ?? '' }
    const d = parts.indexOf('d')
    return { kind: 'Google Drive', id: d >= 0 ? (parts[d + 1] ?? '') : (u.searchParams.get('id') ?? '') }
  }
  return null
}

// ---------- the connectors' calls

// A Google id: Drive's file ids are long; a short or odd value is someone else's.
const GID = /^[A-Za-z0-9_-]{25,}$/
// A folder's id: My Drive's own (its root) is shorter than a file's.
const FOLDER_ID = /^[A-Za-z0-9_-]{12,}$/
// The tools that name one document by id, by the tool's own name: claude.ai connectors arrive as servers named by a
// UUID, so the server cannot say which service a call is.
const DOC_READS = new Set(['read_doc', 'get_doc'])
const DOC_WRITES = new Set(['update_doc'])
const FILE_TOOLS = new Set(['get_file_metadata', 'read_file_content', 'download_file_content', 'update_file', 'list_file_revisions', 'get_file_permissions', 'trash_file'])
const MADE = new Set(['create_file', 'copy_file'])
const own = (tool: string) => (tool.startsWith('mcp__') ? (tool.split('__').pop() ?? '') : '')
const idIn = (input: any) => String(input?.documentId ?? input?.fileId ?? '')

// The document a call is on: its link, built from the id.
export function docCallUrl(tool: string, input: any): string | null {
  const name = own(tool)
  const id = idIn(input)
  if (!GID.test(id)) return null
  if (DOC_READS.has(name) || DOC_WRITES.has(name)) return URL_OF['Google Doc'](id)
  if (FILE_TOOLS.has(name)) return URL_OF['Google Drive'](id)
  return null
}

const field = (text: string, name: string) => {
  const m = new RegExp(`"${name}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(text)
  if (!m) return undefined
  try {
    return JSON.parse(`"${m[1]}"`) as string
  } catch {
    return m[1]
  }
}
const parsed = (text: string): any => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// What a call and its answer say of one document: its id, a link for a new one, its title and kind when the answer
// carries them, and whether the session changed its content. null when the call is not on a Google document.
export type DocNote = { id: string; url: string; title?: string; kind?: DocKind; parent?: string; trashed?: boolean; edited: boolean }
export function docNote(tool: string, input: any, answer: string): DocNote | null {
  const name = own(tool)
  const doc = DOC_READS.has(name) || DOC_WRITES.has(name)
  if (!doc && !FILE_TOOLS.has(name) && !MADE.has(name)) return null
  const json = parsed(answer)
  const top = json && typeof json === 'object' && !Array.isArray(json) ? json : undefined
  const id = MADE.has(name) ? String(top?.id ?? field(answer, 'id') ?? '') : idIn(input)
  if (!GID.test(id)) return null
  const title = (typeof top?.title === 'string' ? top.title : typeof top?.name === 'string' ? top.name : undefined) ?? (doc ? undefined : field(answer, 'title'))
  const mime = (typeof top?.mimeType === 'string' ? top.mimeType : undefined) ?? field(answer, 'mimeType')
  const kind: DocKind | undefined = doc ? 'Google Doc' : mime ? (MIME_KIND[mime] ?? 'Google Drive') : undefined
  const parent = (typeof top?.parentId === 'string' ? top.parentId : undefined) ?? (doc ? undefined : field(answer, 'parentId'))
  // In the trash: put there by this call, or so the answer says (false: taken out of it).
  const trashed = name === 'trash_file' ? true : typeof top?.trashed === 'boolean' ? top.trashed : undefined
  // A rename, a move or a lock (update_file) is not a change of the content.
  const edited = DOC_WRITES.has(name) || MADE.has(name)
  return { id, url: MADE.has(name) ? URL_OF[kind ?? 'Google Drive'](id) : (docCallUrl(tool, input) ?? URL_OF['Google Drive'](id)), ...(title ? { title: title.slice(0, 200) } : {}), ...(kind ? { kind } : {}), ...(parent && FOLDER_ID.test(parent) ? { parent } : {}), ...(trashed !== undefined ? { trashed } : {}), edited }
}
export const docIdOf = (url: string): string => {
  try {
    const u = new URL(url)
    return docOfUrl(u, u.pathname.split('/').filter(Boolean))?.id ?? ''
  } catch {
    return ''
  }
}

// ---------- glyphs

const sheet = (fill: string) =>
  svg(`<path fill="${fill}" d="M5 2h9l5 5v15H5z"/><path fill="#fff" fill-opacity=".5" d="M14 2v5h5"/><path stroke="#fff" stroke-width="1.6" stroke-linecap="round" d="M8.5 12h7M8.5 15h7M8.5 18h4.5"/>`)
export const DOC_GLYPHS: Record<DocKind, string> = {
  'Google Doc': sheet('#4285F4'),
  'Google Sheet': sheet('#0F9D58'),
  'Google Slides': sheet('#E39E00'),
  'Google Form': sheet('#7248B9'),
  'Google Drive': sheet('#8a8a8a'),
  'Google Folder': svg('<path fill="#8a8a8a" d="M2 5.5A1.5 1.5 0 0 1 3.5 4h5l2 2.5h10A1.5 1.5 0 0 1 22 8v10.5a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 18.5z"/>'),
}

// A calendar's get_event: an event the session opened (its meeting, ext/core/meet), read back like a document's call.
export const GET_EVENT = /^mcp__(?!ccd_)[^_].*__get_event$/

// A camera, Meet's green.
export const MEET_GLYPH = svg('<rect x="2" y="6" width="13" height="12" rx="2" fill="#00897B"/><path fill="#00897B" d="M16 10.5l5-3.5v10l-5-3.5z"/>')

// The links a call on a document built, this load: the live intake and the transcript's read-back both see them here.
const CALLED = new Set<string>()
export const docCalled = (url: string) => void CALLED.add(url)
// A call on one document, or one that makes a document: its answer names it. Only an answer brings the document in,
// so a call that failed (a wrong id) brings none.
const isDocCall = (tool: string, input: any) => {
  const name = own(tool)
  return MADE.has(name) || ((DOC_READS.has(name) || DOC_WRITES.has(name) || FILE_TOOLS.has(name)) && GID.test(idIn(input)))
}

export const google: Ext = {
  id: 'google',
  server: /gmail|google|drive/i,
  shared: true,
  // A document comes in by a call on it (its own link, built from the id), never because another service's answer (a
  // Slack thread, a Confluence page) mentions it.
  serviceKinds: [...DOC_KINDS, 'Google Meet'],
  keepFromService: url => CALLED.has(url),
  link: (u, parts) => {
    // A meeting: the Meetings card's, when the layout holds it (pane/links.tsx).
    if (u.hostname === 'meet.google.com' && /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(parts[0] ?? '')) return { kind: 'Google Meet', label: `Meet ${parts[0]!.toLowerCase()}` }
    const d = docOfUrl(u, parts)
    return d ? { kind: d.kind, label: d.id ? labelOf(d.kind, d.id) : u.hostname } : null
  },
  // A document's call, and an event the session opens (its meeting: ext/core/meet), both read back with their answers.
  notes: (tool, input) => isDocCall(tool, input) || GET_EVENT.test(tool),
  logos: { ...DOC_GLYPHS, 'Google Meet': MEET_GLYPH },
}
