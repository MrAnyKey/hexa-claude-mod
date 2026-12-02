import { atom, read, update } from 'claude-code'
import { hexaHome } from './layout'

// A person's own art in Hexa's place: one folder each in `~/.hexa/avatars/<name>/` (`HEXA_HOME` moves it), its frames
// by mood as Hexa's are (`<mood>-<n>.webp` or `.png`: idle, listening, thinking, working-terminal, reading, searching,
// editing, delegating, success, error, waiting-for-you, sleeping, prod, prod-read, agents) and `avatar.json` with the
// character's name. Picked in Settings → Avatar art, per account; the desktop draws it, the terminal draws no picture
// for it. Hexa's name stays hers: a character named Hexa (or near it) goes by no name. Read every few seconds; a
// broken folder is left out and says why (/hexa avatars).

// `stamp`: the folder's files, their times and sizes, so a frame redrawn under the same name loads again.
export type OwnAvatar = { id: string; name: string; moods: string[]; problems: string[]; stamp: string }
export type Avatars = { list: OwnAvatar[]; problems: string[]; dir: string; sig: string }

// A folder's name is the art's id: 2–31 lowercase letters, digits and dashes, starting with a letter.
const DIR = /^[a-z][a-z0-9-]{1,30}$/
// A frame: <mood>-<n>.webp or .png.
const FRAME = /^([a-z][a-z0-9-]*?)-([1-9]\d*)\.(webp|png)$/

// Hexa's name, however it is spelled: Latin or Cyrillic letters, digits for letters, anything between them.
export function namesHexa(name: string): boolean {
  const lat = name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/[0-9]/g, d => ({ '3': 'e', '4': 'a', '0': 'o', '1': 'i', '5': 's' })[d] ?? d)
    .replace(/[хҳ]/g, 'x')
    .replace(/[гґ]/g, 'h')
    .replace(/[еєэё]/g, 'e')
    .replace(/а/g, 'a')
    .replace(/[кқ]/g, 'k')
    .replace(/с/g, 's')
    .replace(/ks/g, 'x')
  return /hexa|xexa|hecsa|heksa/.test(lat)
}

// The name a character goes by: avatar.json's `name`, cut to 16 letters; none when it is missing or Hexa's.
export function avatarNameOf(text: string | null): { name: string; problem?: string } {
  let j: any = null
  try {
    j = text ? JSON.parse(text) : null
  } catch (e: any) {
    return { name: '', problem: `avatar.json is not JSON: ${String(e?.message ?? e).slice(0, 100)}` }
  }
  const name = typeof j?.name === 'string' ? j.name.trim().slice(0, 16) : ''
  if (name && namesHexa(name)) return { name: '', problem: `"${name}" is Hexa's name: the art goes by no name` }
  return { name }
}

export const avatars = atom({ plugin: 'hexa', key: 'avatars' } as const, { list: [], problems: [], dir: '', sig: '' } as Avatars, { shape: 'avatars-1' })
export function readAvatars($: any): Promise<Avatars> {
  return read($, avatars)
}
export async function avatarsDir($: any): Promise<string> {
  const h = await hexaHome($)
  return h ? `${h}/avatars` : ''
}

let readThisLoad = false

// A short stamp of a long string (djb2), for the atom.
const hash = (s: string) => {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

// From the tick: the folder read again when a folder or a file in it came, went or changed. Frames are not read here,
// only named: ui/avatar.ts reads the picked one's.
export async function pollAvatars($: any) {
  const dir = await avatarsDir($)
  if (!dir) return
  // a folder that cannot be read this time keeps what was read before (one that is not there lists nothing)
  const listed = await $.fs.list(dir).catch(async () => ((await $.fs.exists(dir).catch(() => true)) ? null : []))
  if (!listed) return
  const folders = (listed as any[]).filter(e => e?.kind === 'dir').map(e => String(e.name)).sort()
  const files: Record<string, any[]> = {}
  const stamps: Record<string, string> = {}
  for (const f of folders) {
    files[f] = ((await $.fs.list(`${dir}/${f}`).catch(() => [])) as any[]).filter(e => e?.kind === 'file')
    // every file's name, time and size: a frame redrawn in place changes its folder's stamp
    const names = files[f]!.map(e => String(e.name)).sort()
    const st = await Promise.all(names.map(n => $.fs.stat(`${dir}/${f}/${n}`).catch(() => null)))
    stamps[f] = hash(names.map((n, i) => `${n}:${Number(st[i]?.mtimeMs ?? 0)}:${Number(st[i]?.size ?? 0)}`).join(','))
  }
  const parts = folders.map(f => `${f}:${stamps[f]}`)
  const sig = parts.join('|')
  const kept = await readAvatars($)
  if (readThisLoad && kept.dir === dir && kept.sig === sig) return
  readThisLoad = true
  const list: OwnAvatar[] = []
  const problems: string[] = []
  for (const f of folders) {
    if (!DIR.test(f)) {
      problems.push(`${f}: an art folder's name is 2–31 lowercase letters, digits and dashes`)
      continue
    }
    const moods = [...new Set(files[f]!.map(e => FRAME.exec(String(e.name))?.[1]).filter((m): m is string => !!m))].sort()
    const own: string[] = []
    if (!moods.length) {
      problems.push(`${f}: no frames (<mood>-<n>.webp or .png, idle at least)`)
      continue
    }
    if (!moods.includes('idle')) own.push('no idle frames: the first mood stands in for every other')
    const { name, problem } = avatarNameOf(await $.fs.read(`${dir}/${f}/avatar.json`).catch(() => null))
    if (problem) own.push(problem)
    list.push({ id: f, name, moods, problems: own, stamp: stamps[f]! })
    problems.push(...own.map(p => `${f}: ${p}`))
  }
  await update($, avatars, () => ({ list, problems, dir, sig }))
}

// The picked art by its id: none for Hexa or art no longer there.
export const ownAvatarOf = (list: OwnAvatar[] | undefined, id: string | undefined): OwnAvatar | null => (id ? (list ?? []).find(a => a.id === id) ?? null : null)

// What /hexa avatars says.
export function avatarsReport(a: Avatars): string {
  const lines = [`Your own art in ${a.dir || '~/.hexa/avatars'}:`]
  if (a.list.length) for (const x of a.list) lines.push(`  ${x.id}/: ${x.name || '(no name)'} · ${x.moods.join(', ')}`)
  else lines.push('  none yet: a folder there with <mood>-<n>.webp frames (idle at least) and avatar.json {"name": "…"}.')
  for (const p of a.problems) lines.push(`  ✗ ${p}`)
  lines.push('Pick it in Settings → Avatar art (Anime extras on). The desktop draws it; the terminal shows no picture for it.')
  return lines.join(String.fromCharCode(10))
}
