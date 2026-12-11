import { atom, read, update } from 'claude-code'
import type { SpLayout } from '../../types'
import { CARD_LIST } from '../pane/card-list'

// The pane's tabs and which cards each one holds, from a file the person keeps: `~/.hexa/config/layout.json` (`~/.hexa`,
// Hexa's own folder beside Claude's, holds `config/` and `extensions/`; `HEXA_HOME` moves it). Edited by hand, or from
// the chat: /hexa layout shows it, the deferred tool `mcp__hexa__layout` writes it. Read every few seconds; a broken
// file keeps the last good layout and says why.

// Every card a tab can hold, and what it is (pane/card-list.ts), and the cards extensions bring (`<ext id>.<card>`),
// named once at start by register (addCards): this file stays clear of the extensions' registry.
export const CARDS: Record<string, string> = { ...CARD_LIST }
export function addCards(more: Record<string, string>) {
  Object.assign(CARDS, more)
}

export const DEFAULT_LAYOUT: SpLayout = {
  tabs: [
    { id: 'work', label: 'Work', cards: ['agents', 'pipeline', 'creative', 'mrs', 'jira', 'docs', 'slack', 'meetings'] },
    { id: 'usage', label: 'Usage', cards: ['usage'] },
    { id: 'more', label: 'More', cards: ['links', 'status', 'feedback', 'settings'] },
  ],
}

// The layouts Hexa ships, switched in one press from Settings or with /hexa layout <name>: each holds every card, only
// the order differs (Dev the session's work first, Manager the day's meetings and documents, Minimal the few a session
// needs on Work and the rest under More).
export const PRESETS: Record<string, SpLayout> = {
  dev: DEFAULT_LAYOUT,
  manager: {
    tabs: [
      { id: 'day', label: 'Day', cards: ['meetings', 'docs', 'jira', 'links'] },
      { id: 'usage', label: 'Usage', cards: ['usage'] },
      { id: 'more', label: 'More', cards: ['slack', 'agents', 'pipeline', 'mrs', 'creative', 'status', 'feedback', 'settings'] },
    ],
  },
  minimal: {
    tabs: [
      { id: 'work', label: 'Work', cards: ['agents', 'pipeline', 'mrs', 'docs'] },
      { id: 'more', label: 'More', cards: ['usage', 'meetings', 'jira', 'slack', 'creative', 'links', 'status', 'feedback', 'settings'] },
    ],
  },
}
export const PRESET_LABEL: Record<string, string> = { dev: 'Dev', manager: 'Manager', minimal: 'Minimal' }
// Which preset a layout is ('' for one of the person's own).
export function presetOf(l: SpLayout): string {
  return Object.keys(PRESETS).find(k => layoutText(PRESETS[k]!) === layoutText(l)) ?? ''
}

// A layout from what the file says: unknown cards and repeats dropped, empty tabs dropped, Settings always reachable
// (added to the last tab when left out), at most 6 tabs. Nothing usable: the default. `problems` says what was fixed.
export function parseLayout(text: string): { layout: SpLayout; problems: string[] } {
  const problems: string[] = []
  let j: any
  try {
    j = JSON.parse(text)
  } catch (e: any) {
    return { layout: DEFAULT_LAYOUT, problems: [`not JSON: ${String(e?.message ?? e).slice(0, 120)}`] }
  }
  const raw = Array.isArray(j?.tabs) ? j.tabs : null
  if (!raw) return { layout: DEFAULT_LAYOUT, problems: ['no "tabs" list'] }
  const seen = new Set<string>()
  const ids = new Set<string>()
  const tabs: SpLayout['tabs'] = []
  for (const t of raw.slice(0, 6)) {
    const label = String(t?.label ?? '').trim().slice(0, 16)
    if (!label) {
      problems.push('a tab without a label was left out')
      continue
    }
    const cards: string[] = []
    for (const c of Array.isArray(t?.cards) ? t.cards : []) {
      const id = String(c).trim().toLowerCase()
      if (!CARDS[id]) problems.push(`unknown card "${id}"`)
      else if (seen.has(id)) problems.push(`"${id}" is in two tabs; the first keeps it`)
      else {
        seen.add(id)
        cards.push(id)
      }
    }
    if (!cards.length) {
      problems.push(`tab "${label}" has no cards`)
      continue
    }
    let id = String(t?.id ?? label).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tab'
    while (ids.has(id)) id += '-2'
    ids.add(id)
    tabs.push({ id, label, cards })
  }
  if (raw.length > 6) problems.push('only the first 6 tabs are shown')
  if (!tabs.length) return { layout: DEFAULT_LAYOUT, problems: [...problems, 'no usable tab: the default layout'] }
  if (!seen.has('settings')) {
    tabs[tabs.length - 1]!.cards.push('settings')
    problems.push('Settings added to the last tab (it always stays reachable)')
  }
  return { layout: { tabs }, problems }
}

export function layoutText(l: SpLayout) {
  return JSON.stringify({ tabs: l.tabs.map(t => ({ id: t.id, label: t.label, cards: t.cards })) }, null, 2) + '\n'
}

// ---------- the file

export type Kept = { layout: SpLayout; path: string; problems: string[]; mtime: number }
export const layout = atom({ plugin: 'hexa', key: 'layout' } as const, { layout: DEFAULT_LAYOUT, path: '', problems: [], mtime: 0 } as Kept, { shape: 'layout-1' })
export function readLayout($: any): Promise<Kept> {
  return read($, layout)
}

export async function hexaHome($: any): Promise<string> {
  const set = String((await $.env.get('HEXA_HOME').catch(() => '')) ?? '').trim()
  // One kind of slash throughout, so the path reads the same on every system.
  const tidy = (p: string) => p.replace(/\\/g, '/').replace(/\/+$/, '')
  if (set) return tidy(set)
  const home = tidy((await $.env.get('HOME').catch(() => '')) || (await $.env.get('USERPROFILE').catch(() => '')) || '')
  return home ? `${home}/.hexa` : ''
}
async function layoutPath($: any): Promise<string> {
  const h = await hexaHome($)
  return h ? `${h}/config/layout.json` : ''
}

// Whether this load has read the file yet. The atom outlives a reload, but the cards it knows may not be the same
// (an extension's card the last load did not have was dropped from it), so a load reads the file once whatever its
// mtime says.
let readThisLoad = false
const unusable = (l: SpLayout, problems: string[]) => l === DEFAULT_LAYOUT && problems.length > 0

// From the tick: the file read again when it changed (or went away: the default).
export async function pollLayout($: any) {
  const path = await layoutPath($)
  if (!path) return
  const st = await $.fs.stat(path).catch(() => null)
  const mtime = Number(st?.mtimeMs ?? 0)
  const kept = await readLayout($)
  if (readThisLoad && kept.path === path && kept.mtime === mtime) return
  readThisLoad = true
  if (!st) {
    await update($, layout, () => ({ layout: DEFAULT_LAYOUT, path, problems: [], mtime: 0 }))
    return
  }
  const text = await $.fs.read(path).catch(() => null)
  if (typeof text !== 'string') return
  await update($, layout, () => keptFrom(kept, text, path, mtime))
}
// What is kept after reading the file's text: its layout, or, when nothing in it is usable (half saved by an editor,
// broken), the one shown before (the default only when nothing good was ever read), with the problems saying why.
export function keptFrom(kept: Kept, text: string, path: string, mtime: number): Kept {
  const { layout: l, problems } = parseLayout(text)
  return { layout: unusable(l, problems) ? kept.layout : l, path, problems, mtime }
}

// Writes the file (from /hexa layout reset or the chat's tool) and takes it at once.
export async function writeLayout($: any, l: SpLayout): Promise<string> {
  const path = await layoutPath($)
  if (!path) throw new Error('no home folder to keep ~/.hexa in')
  await $.fs.write(path, layoutText(l))
  const st = await $.fs.stat(path).catch(() => null)
  await update($, layout, () => ({ layout: l, path, problems: [], mtime: Number(st?.mtimeMs ?? 0) }))
  return path
}

// ---------- from the chat

export const LAYOUT_TOOL = 'mcp__hexa__layout'
export async function registerLayoutTool($: any) {
  await $.tool.register({
    name: 'layout',
    description:
      'Change the Hexa pane’s tabs: which tabs it has, their order and labels, and which cards each holds, in order. ' +
      'Writes ~/.hexa/config/layout.json, which the person can also edit by hand. Use it when the person asks to move, hide or reorder ' +
      'cards or tabs in Hexa. Cards: ' + Object.entries(CARDS).map(([k, v]) => `${k} (${v})`).join(', ') + '. A card left out of every tab is hidden; Settings always stays.',
    inputSchema: {
      type: 'object',
      properties: {
        tabs: {
          type: 'array',
          description: 'The tabs from left to right',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string', description: 'The tab’s name, short' },
              cards: { type: 'array', items: { type: 'string', enum: Object.keys(CARDS) }, description: 'Its cards, top to bottom' },
            },
            required: ['label', 'cards'],
          },
        },
        reset: { type: 'boolean', description: 'true: back to the default layout (tabs ignored)' },
      },
    },
    isDeferred: true,
  })
}

export async function layoutOp($: any, input: any): Promise<string> {
  if (input?.reset) {
    const path = await writeLayout($, DEFAULT_LAYOUT)
    return `Hexa's layout is back to the default (${path}).`
  }
  const { layout: l, problems } = parseLayout(JSON.stringify({ tabs: input?.tabs ?? [] }))
  // No usable tab: the person's file is not written over with the default (`reset` does that, asked for).
  if (unusable(l, problems) || !Array.isArray(input?.tabs) || !input.tabs.length) return `Nothing saved: ${problems.join('; ') || 'no tabs given'}. Give the tabs with their cards, or reset: true for the default.`
  const path = await writeLayout($, l)
  return [`Hexa's layout saved to ${path}:`, ...l.tabs.map(t => `- ${t.label}: ${t.cards.join(', ')}`), ...(problems.length ? ['Fixed: ' + problems.join('; ')] : [])].join('\n')
}

export function layoutReport(k: Kept): string {
  return [
    `Hexa's layout${k.mtime ? ` (${k.path})` : ` (default; write ${k.path || '~/.hexa/config/layout.json'} to change it)`}:`,
    ...k.layout.tabs.map(t => `- ${t.label}: ${t.cards.join(', ')}`),
    // A blank line ends the list: without it the chat draws the lines below inside its last item.
    '',
    ...(k.problems.length ? [`Fixed in the file: ${k.problems.join('; ')}`] : []),
    `Cards: ${Object.keys(CARDS).join(', ')}.`,
    `Layouts Hexa ships: ${Object.values(PRESET_LABEL).join(', ')} (now: ${PRESET_LABEL[presetOf(k.layout)] ?? 'your own'}); /hexa layout <name> switches.`,
    'Edit the file, or ask in the chat (for example "move Jira to More"); /hexa layout reset goes back to the default.',
  ].join('\n')
}
