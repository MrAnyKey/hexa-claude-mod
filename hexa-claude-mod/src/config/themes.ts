import { atom, read, update } from 'claude-code'
import { hexaHome } from './layout'
import type { SpTheme, SpThemeRole } from '../../types'

// Pane themes: colours by role, one JSON file each in `~/.hexa/themes/<name>.json` (`HEXA_HOME` moves the folder). A
// theme is data, not code: Hexa only reads it, every few seconds, so a new or changed one shows in Settings → Pane
// theme without a reload. A broken file is left out and says why (/hexa themes).

// The roles Hexa draws its colours by. plate: tiles, insets, groups; line: card borders; tip: a hover card's plate, its
// text tipText and secondary text tipDim; track: a bar's or a ring's track; accent: links, running, the open tab;
// success, warning, error, merged (a merged request, a plan), claude (Claude's own orange); muted: secondary text;
// text: primary text.
export const THEME_ROLE_NAMES: SpThemeRole[] = ['plate', 'line', 'tip', 'tipText', 'tipDim', 'track', 'accent', 'success', 'warning', 'error', 'merged', 'claude', 'muted', 'text']
export type ThemeRole = SpThemeRole
// A theme: its id (the file's name), the name Settings shows, and its colours by role; a role left out keeps Hexa's.
export type PaneTheme = SpTheme

// A file's name is the theme's id: 2–31 lowercase letters, digits and dashes, starting with a letter.
const FILE = /^([a-z][a-z0-9-]{1,30})\.json$/
// `#rrggbb` for every role; rgb()/rgba() (0–255 channels, an alpha from 0 to 1) for the fills alone: a text colour
// reaches the terminal as it is, and the terminal takes hex.
const HEX = /^#[0-9a-fA-F]{6}$/
const RGBA = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(?:0|1|0?\.\d+|1\.0+)\s*)?\)$/
const FILLS = new Set<string>(['plate', 'line', 'track', 'tip'])
const colourOk = (role: string, c: string) => {
  if (HEX.test(c)) return true
  const m = FILLS.has(role) ? RGBA.exec(c) : null
  return !!m && [m[1], m[2], m[3]].every(x => Number(x) <= 255)
}
const ROLES = new Set<string>(THEME_ROLE_NAMES)

// A theme from a file's text: `{ "label": "Harbour", "colors": { "accent": "#3a86c0", … } }`. Unknown roles and colours
// that are not `#rrggbb` or rgb()/rgba() are left out and named in `problems`; no usable colour, no theme.
export function parseTheme(id: string, text: string): { theme: PaneTheme | null; problems: string[] } {
  const problems: string[] = []
  let j: any
  try {
    j = JSON.parse(text)
  } catch (e: any) {
    return { theme: null, problems: [`${id}: not JSON: ${String(e?.message ?? e).slice(0, 120)}`] }
  }
  if (!j || typeof j !== 'object' || !j.colors || typeof j.colors !== 'object') return { theme: null, problems: [`${id}: no "colors"`] }
  const colors: Partial<Record<ThemeRole, string>> = {}
  for (const [role, c] of Object.entries(j.colors)) {
    if (!ROLES.has(role)) problems.push(`${id}: unknown role "${role}"`)
    else if (typeof c !== 'string' || !colourOk(role, c.trim())) problems.push(`${id}: ${role} is not ${FILLS.has(role) ? '#rrggbb or rgba()' : '#rrggbb'}: ${JSON.stringify(c).slice(0, 40)}`)
    else colors[role as ThemeRole] = c.trim()
  }
  if (!Object.keys(colors).length) return { theme: null, problems: [...problems, `${id}: no usable colour`] }
  const label = typeof j.label === 'string' && j.label.trim() ? j.label.trim().slice(0, 24) : id
  return { theme: { id, label, colors }, problems }
}

// ---------- the folder

export type Themes = { list: PaneTheme[]; problems: string[]; dir: string; sig: string }
export const themes = atom({ plugin: 'hexa', key: 'themes' } as const, { list: [], problems: [], dir: '', sig: '' } as Themes, { shape: 'themes-1' })
export function readThemes($: any): Promise<Themes> {
  return read($, themes)
}
export async function themesDir($: any): Promise<string> {
  const h = await hexaHome($)
  return h ? `${h}/themes` : ''
}

// Whether this load has read the folder yet (the atom outlives a reload).
let readThisLoad = false

// From the tick: the folder read again when a file in it came, went or changed.
export async function pollThemes($: any) {
  const dir = await themesDir($)
  if (!dir) return
  // a folder that cannot be read this time keeps what was read before (one that is not there lists nothing)
  const listed = await $.fs.list(dir).catch(async () => ((await $.fs.exists(dir).catch(() => true)) ? null : []))
  if (!listed) return
  const entries = (listed as any[]).filter(e => e?.kind === 'file' && String(e?.name ?? '').endsWith('.json'))
  const stats = await Promise.all(entries.map(e => $.fs.stat(`${dir}/${e.name}`).catch(() => null)))
  const sig = entries.map((e, i) => `${e.name}:${Number(stats[i]?.mtimeMs ?? 0)}`).sort().join('|')
  const kept = await readThemes($)
  if (readThisLoad && kept.dir === dir && kept.sig === sig) return
  readThisLoad = true
  const list: PaneTheme[] = []
  const problems: string[] = []
  let missed = false
  for (const e of [...entries].sort((a, b) => String(a.name).localeCompare(String(b.name)))) {
    const m = FILE.exec(String(e.name))
    if (!m) {
      problems.push(`${e.name}: a theme's file name is 2–31 lowercase letters, digits and dashes, then .json`)
      continue
    }
    const text = await $.fs.read(`${dir}/${e.name}`).catch(() => null)
    // a file that could not be read this time: read the folder again next tick
    if (typeof text !== 'string') {
      missed = true
      continue
    }
    const { theme, problems: p } = parseTheme(m[1]!, text)
    problems.push(...p)
    if (theme) list.push(theme)
  }
  await update($, themes, () => ({ list, problems, dir, sig: missed ? '' : sig }))
}

// The picked theme by its id: none for Default or a theme no longer there.
export const paneThemeOf = (list: PaneTheme[] | undefined, id: string | undefined): PaneTheme | null => (id ? (list ?? []).find(t => t.id === id) ?? null : null)

// What /hexa themes says: where the folder is, the themes in it, what was wrong.
export function themesReport(t: Themes, examples: string[]): string {
  const lines = [`Hexa pane themes in ${t.dir || '~/.hexa/themes'}:`]
  if (t.list.length) for (const th of t.list) lines.push(`  ${th.id}.json: ${th.label} (${Object.keys(th.colors).length} colour${Object.keys(th.colors).length === 1 ? '' : 's'})`)
  else lines.push('  none yet: a theme is one JSON file there.')
  for (const p of t.problems) lines.push(`  ✗ ${p}`)
  lines.push(`Pick one in Settings → Pane theme. /hexa themes add <${examples.join(', ')}> writes an example.`)
  return lines.join(String.fromCharCode(10))
}
