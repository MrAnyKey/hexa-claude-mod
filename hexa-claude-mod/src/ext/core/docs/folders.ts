import { atom, read, update } from 'claude-code'
import type { SpLink } from '../../../../types'
import { readerOf } from '../../../engine/exec'
import { serverWith } from '../../../shared/text'
import { docIdOf, isDocKind } from './google'

// Each document's Drive folder and each folder's name, for the Docs card's groups. From the session's own answers
// (a metadata answer names a document's folder, and a folder's answer its name), else read by Hexa itself through the
// Drive connector: read-only, a few reads a tick, each once, a failed one waiting longer each time.

type Read = { at: number; fails?: number }
export type Drive = { parent: Record<string, Read & { id?: string; trashed?: boolean }>; folder: Record<string, Read & { name?: string }> }
export const drive = atom({ plugin: 'hexa', key: 'drive' } as const, { parent: {}, folder: {} } as Drive, { shape: 'drive-1' })
export function readDrive($: any): Promise<Drive> {
  return read($, drive)
}

// What an answer says: the document's folder, or, for a folder, its name.
export async function noteFolder($: any, id: string, parent: string | undefined, folderName: string | undefined, trashed?: boolean) {
  if (!parent && !folderName && trashed === undefined) return
  const at = Date.now()
  await update($, drive, d => ({
    parent: parent || trashed !== undefined ? { ...d.parent, [id]: { ...d.parent[id], ...(parent ? { id: parent } : {}), ...(trashed === undefined ? {} : { trashed: trashed || undefined }), at } } : d.parent,
    folder: folderName ? { ...d.folder, [id]: { name: folderName, at } } : d.folder,
  }))
}

export const TRASH = 'Trash'
// Each link's folder name ('' for one not known yet or not to be known), by the link's URL.
export function foldersOf(links: SpLink[], d: Drive): Record<string, string> {
  const out: Record<string, string> = {}
  for (const l of links) {
    if (!isDocKind(l.kind)) continue
    const r = d.parent[docIdOf(l.url)]
    // A document in the trash is under Trash, whatever folder it was in.
    const name = r?.trashed ? TRASH : r?.id ? d.folder[r.id]?.name : undefined
    if (name) out[l.url] = name
  }
  return out
}

// Each link's folder id, by the link's URL: a folder that is itself a row holds its documents in the Docs tree.
export function parentsOf(links: SpLink[], d: Drive): Record<string, string> {
  const out: Record<string, string> = {}
  for (const l of links) {
    const p = isDocKind(l.kind) ? d.parent[docIdOf(l.url)]?.id : undefined
    if (p) out[l.url] = p
  }
  return out
}

const PER_TICK = 3
const MAX_KEPT = 200
// A failed read waits 1, 2, 4 ... minutes, at most an hour.
const waitOf = (r: Read) => (r.fails ? Math.min(60, 2 ** (r.fails - 1)) * 60_000 : Infinity)
// A document's place is read again now and then: it may have been moved or put in the trash since.
const AGAIN_MS = 15 * 60_000
const due = (r: Read | undefined, now: number, again = false) => !r || (r.fails ? now - r.at >= waitOf(r) : again && now - r.at >= AGAIN_MS)

export const DRIVE_TOOLS = ['get_file_metadata', 'search_files']
const meta = (r: any): any => {
  if (r?.structuredContent && typeof r.structuredContent === 'object') return r.structuredContent
  const text = ((r?.content ?? []) as any[]).map(c => c?.text ?? '').join('')
  try {
    return JSON.parse(text)
  } catch {
    return {}
  }
}

// From the tick: the documents the session holds whose folder is not known, then the folders without a name.
export async function pollDrive($: any, links: SpLink[]) {
  const ids = [...new Set(links.filter(l => isDocKind(l.kind)).map(l => docIdOf(l.url)).filter(Boolean))]
  if (!ids.length) return
  const d = await readDrive($)
  const now = Date.now()
  const docs = ids.filter(id => due(d.parent[id], now, true))
  const folders = [...new Set(ids.map(id => d.parent[id]?.id).filter((f): f is string => !!f))].filter(f => due(d.folder[f], now))
  const work = [...docs.map(id => ({ id, folder: false })), ...folders.map(id => ({ id, folder: true }))].slice(0, PER_TICK)
  if (!work.length) return
  const server = serverWith(await $.tool.list().catch(() => []), DRIVE_TOOLS)
  if (!server) return
  const r = readerOf($, { mcp: ['get_file_metadata'] })
  const got = await Promise.all(
    work.map(async w => {
      try {
        const res = await r.mcp(server, 'get_file_metadata', { fileId: w.id, excludeContentSnippets: true })
        const m = res?.isError ? null : meta(res)
        return { ...w, ok: !!m, parent: typeof m?.parentId === 'string' ? m.parentId : '', trashed: m?.trashed === true, name: typeof m?.title === 'string' ? m.title.slice(0, 80) : '' }
      } catch {
        return { ...w, ok: false, parent: '', trashed: false, name: '' }
      }
    }),
  )
  const at = Date.now()
  await update($, drive, v => {
    const parent = { ...v.parent }
    const folder = { ...v.folder }
    for (const g of got) {
      const was = g.folder ? folder[g.id] : parent[g.id]
      const fails = g.ok ? undefined : (was?.fails ?? 0) + 1
      // A document with no folder of the person's (shared with them) is read once and kept without one.
      if (g.folder) folder[g.id] = { at, ...(g.ok ? { name: g.name } : { fails }) }
      else parent[g.id] = g.ok ? { at, ...(g.parent ? { id: g.parent } : {}), ...(g.trashed ? { trashed: true } : {}) } : { ...was, at, fails }
    }
    const keep = <T>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).slice(-MAX_KEPT))
    return { parent: keep(parent), folder: keep(folder) }
  })
}
