// Pane themes: a theme in ~/.hexa/themes (config/themes.ts) gives colours by role, and the picked one recolours the finished pane and band
// trees in one last pass (like forTerminal): every colour Hexa draws belongs to one of a few roles, so a colour of a
// role the theme names is swapped for the theme's, in a box's fill, border and hover, in a text's colour and inside a
// picture's source. A role the theme leaves out keeps Hexa's colour; the layout is never touched.
import type { PaneTheme, ThemeRole } from '../config/themes'

// The colours each role is drawn with, as Hexa writes them (lowercase): its hex values, the see-through greys of LOOK,
// and the theme keys the terminal's tree carries after forTerminal.
const ROLES: Record<ThemeRole, string[]> = {
  plate: ['rgba(127,127,127,0.08)'],
  line: ['rgba(127,127,127,0.23)'],
  tip: ['#343434', '#2a2a2a'],
  tipText: ['#ececec'],
  tipDim: ['#b8b8b8'],
  track: ['rgba(127,127,127,0.25)', 'rgba(127,127,127,0.3)', 'rgba(127,127,127,0.35)'],
  accent: ['#4fc1c9', '#6a8ff0', 'suggestion'],
  success: ['#62c073', '#3fb6a8', '#4cb782', 'success'],
  warning: ['#e5a54b', '#e8a33d', '#e8b25c', 'warning'],
  error: ['#ef6a5f', '#f2555a', '#e5493a', 'error'],
  merged: ['#a985f0', 'merged'],
  claude: ['#d97757', 'claude'],
  muted: ['#8a8a8a', '#9a9a9a', '#a0a0a0', '#c4c4c4', '#4a4a4a', '#6b6b6b', 'subtle', 'inactive'],
  text: ['text'],
}
export const THEME_ROLES = Object.keys(ROLES) as ThemeRole[]

const roleOf = new Map<string, ThemeRole>()
for (const r of THEME_ROLES) for (const c of ROLES[r]) roleOf.set(c, r)

const norm = (c: string) => c.toLowerCase().replace(/\s+/g, '')

// The terminal's keys for the states (and for running, its `suggestion`): under a daltonized terminal theme they stay,
// drawn blue and orange by the terminal for those who need them, whatever the pane theme names.
const STATE_KEYS = new Set(['success', 'error', 'warning', 'suggestion'])
type Swap = { colors: Partial<Record<ThemeRole, string>>; keepStates: boolean }

// The colour a theme gives in place of `c`, or `c`.
function swap(c: unknown, s: Swap): unknown {
  if (typeof c !== 'string') return c
  const k = norm(c)
  if (s.keepStates && STATE_KEYS.has(k)) return c
  const r = roleOf.get(k)
  return (r && s.colors[r]) || c
}

// A picture's source with every colour of a named role swapped (its hex values and its see-through greys).
function swapSource(src: string, s: Swap): string {
  return src.replace(/#[0-9a-fA-F]{6}\b|rgba\(\s*127\s*,\s*127\s*,\s*127\s*,\s*[0-9.]+\s*\)/g, m => String(swap(m, s)))
}

function recolor(o: any, s: Swap): any {
  if (!o || typeof o !== 'object') return o
  const out = { ...o }
  for (const k of ['color', 'backgroundColor', 'borderColor']) if (k in out) out[k] = swap(out[k], s)
  return out
}

// The tree with the theme's colours. `text`: a text with no colour of its own takes the theme's text colour.
// `keepStates`: the states stay in the terminal's keys (a daltonized terminal theme, statesKept).
export function themed(n: any, theme: PaneTheme | null | undefined, opts: { keepStates?: boolean } = {}): any {
  if (!theme || !theme.colors) return n
  const s: Swap = { colors: theme.colors, keepStates: !!opts.keepStates }
  const walk = (x: any): any => {
    if (x == null || typeof x !== 'object') return x
    if (Array.isArray(x)) return x.map(walk)
    const props = recolor(x.props, s)
    if (x.type === 'Text' && s.colors.text && props && props.color == null) props.color = s.colors.text
    if (x.type === 'Svg' && props && typeof props.source === 'string') props.source = swapSource(props.source, s)
    return { ...x, ...(x.props ? { props } : {}), ...(x.hover ? { hover: recolor(x.hover, s) } : {}), ...(x.children ? { children: walk(x.children) } : {}) }
  }
  return walk(n)
}

// The terminal's theme, as /config holds it (`dark`, `light-daltonized`, `dark-ansi`…), read by the poller.
export const termThemeOf = (rows: any[]): string => String((rows ?? []).find(r => r?.key === 'theme')?.value ?? '')
// Whether the states keep the terminal's keys: in a terminal whose theme is daltonized. The desktop has no such theme
// to read, so a pane theme applies there as it is.
export const keepsStates = (term: boolean, theme: string) => term && /daltonized/.test(theme)
let termTheme = ''
export async function pollTermTheme($: any) {
  const now = termThemeOf(((await $.config.list().catch(() => [])) ?? []) as any[])
  if (now === termTheme) return
  termTheme = now
  try {
    $.ui.invalidate('ui.render')
  } catch {}
}
export const statesKept = (term: boolean) => keepsStates(term, termTheme)

// What Settings → Pane theme offers: Default (Hexa's own colours), then every installed theme.
export const themeChoices = (themes: PaneTheme[]): { id: string; label: string }[] => [{ id: '', label: 'Default' }, ...themes.map(t => ({ id: t.id, label: t.label }))]
