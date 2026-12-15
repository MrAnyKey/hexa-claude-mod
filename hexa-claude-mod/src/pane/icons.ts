import type { MrJob } from '../../types'
import { ACTIVE } from '../shared/constants'
import { esc, spinBegin } from '../ui/draw'

// The pane's small marks as SVG text: pills, dots, status circles, issue-type and link-kind icons. Pure strings;
// ui.tsx draws them with the surface's Svg element.

export const TONE: Record<string, string> = { red: '#ef6a5f', amber: '#e5a54b', teal: '#4fc1c9', green: '#62c073', purple: '#a985f0', grey: '#c4c4c4' }

export function pillSrc(text: string, tone: string) {
  const col = TONE[tone] ?? TONE.grey!
  const w = Math.round(12 + 6.6 * text.length) + 4
  return {
    w,
    src:
      tone === 'outline'
        ? `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="16" viewBox="0 0 ${w} 16"><rect x="0.5" y="0.5" width="${w - 1}" height="15" rx="4" fill="none" stroke="#4a4a4a"/><text x="${w / 2}" y="12" text-anchor="middle" font-size="12.5" font-weight="500" font-family="'Segoe UI',-apple-system,system-ui,sans-serif" fill="#8a8a8a">${esc(text)}</text></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="16" viewBox="0 0 ${w} 16"><rect width="${w}" height="16" rx="4" fill="${col}" fill-opacity="${tone === 'grey' ? 0.12 : 0.15}"/><text x="${w / 2}" y="12" text-anchor="middle" font-size="12" font-weight="500" font-family="'Segoe UI',-apple-system,system-ui,sans-serif" fill="${col}">${esc(text)}</text></svg>`,
  }
}

// A pill with an icon instead of a word: approvals (person + check), comments (bubble).
const PILL_ICON: Record<string, (c: string) => string> = {
  approve: c => `<g fill="none" stroke="${c}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="4.6" r="2.1"/><path d="M1.6 11.2c.5-2.1 1.9-3.2 3.4-3.2s2.9 1.1 3.4 3.2"/><path d="M8.6 7.6l1.5 1.5 3-3.1"/></g>`,
  comment: c => `<path d="M2 3.6a1.6 1.6 0 0 1 1.6-1.6h6.8A1.6 1.6 0 0 1 12 3.6v4.6a1.6 1.6 0 0 1-1.6 1.6H6.2L3.4 12V9.8A1.6 1.6 0 0 1 2 8.2z" fill="none" stroke="${c}" stroke-width="1.3" stroke-linejoin="round"/>`,
}
// The icon pill's SVG, its width and its text alternative.
export function iconPillSrc(icon: string, text: string, tone: string): { src: string; w: number; alt: string } {
  const col = TONE[tone] ?? TONE.grey!
  const what = icon === 'approve' ? 'approvals' : 'comments'
  // Nothing owed: the bare icon, no fill or count, so filled amber ones stand out.
  if (!text) return { src: `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><g transform="translate(1 1)">${PILL_ICON[icon]!(col)}</g></svg>`, w: 16, alt: `${what} ok` }
  const w = Math.round(24 + 6.8 * text.length) + 4
  return {
    src: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="16" viewBox="0 0 ${w} 16"><rect width="${w}" height="16" rx="4" fill="${col}" fill-opacity="0.15"/><g transform="translate(5 1)">${PILL_ICON[icon]!(col)}</g><text x="21" y="12" font-size="12" font-weight="500" font-family="'Segoe UI',-apple-system,system-ui,sans-serif" fill="${col}">${esc(text)}</text></svg>`,
    w,
    alt: `${what} ${text}`,
  }
}

export const dotSrc = (color: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8"><circle cx="4" cy="4" r="4" fill="${color}"/></svg>`

// Jira issue types and Slack link kinds, in the colours those apps use.
export const sq = (fill: string, inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16"><rect width="16" height="16" rx="3" fill="${fill}"/>${inner}</svg>`
export const JIRA_TYPE: Record<string, string> = {
  story: sq('#63BA3C', '<path d="M5 3.5h6v9l-3-2.2-3 2.2z" fill="#fff"/>'),
  task: sq('#4BADE8', '<path d="M4.5 8.3l2.3 2.3 4.7-5" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  subtask: sq('#4BADE8', '<rect x="3.5" y="3.5" width="5.5" height="5.5" rx="1" fill="none" stroke="#fff" stroke-width="1.4"/><rect x="7" y="7" width="5.5" height="5.5" rx="1" fill="#fff"/>'),
  epic: sq('#904EE2', '<path d="M9.2 2.5L4.5 9h3l-.9 4.5L11.5 7h-3z" fill="#fff"/>'),
  bug: sq('#E5493A', '<circle cx="8" cy="8" r="3.3" fill="#fff"/>'),
}
export const jiraTypeKey = (tp: string) => (/sub/i.test(tp) ? 'subtask' : /epic/i.test(tp) ? 'epic' : /bug|defect|incident/i.test(tp) ? 'bug' : /story/i.test(tp) ? 'story' : /task|chore/i.test(tp) ? 'task' : '')
export const ic = (inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16">${inner}</svg>`
export const SLACK_KIND: Record<string, string> = {
  dm: ic('<circle cx="8" cy="5.5" r="2.8" fill="#9a9a9a"/><path d="M2.5 14c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6z" fill="#9a9a9a"/>'),
  thread: ic('<path d="M2 3.5a1.5 1.5 0 0 1 1.5-1.5h6A1.5 1.5 0 0 1 11 3.5v4A1.5 1.5 0 0 1 9.5 9H6l-2.5 2V9A1.5 1.5 0 0 1 2 7.5z" fill="#9a9a9a"/><path d="M12 6h.5A1.5 1.5 0 0 1 14 7.5v4a1.5 1.5 0 0 1-1.5 1.5V15L10 13H7.5A1.5 1.5 0 0 1 6 11.5V11h3.5A2.5 2.5 0 0 0 12 8.5z" fill="#9a9a9a" fill-opacity=".6"/>'),
  message: ic('<path d="M2 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2H7l-3.5 3v-3A2 2 0 0 1 2 9.5z" fill="#9a9a9a"/>'),
  channel: ic('<path d="M6 2.5L4.8 13.5M11.2 2.5L10 13.5M2.5 6h11M2 10.5h11" stroke="#9a9a9a" stroke-width="1.8" stroke-linecap="round"/>'),
}
export function slackKind(url: string): string {
  try {
    const u = new URL(url)
    const ch = u.pathname.split('/')[2] ?? ''
    if (/^D/.test(ch)) return 'dm'
    if (u.searchParams.get('thread_ts')) return 'thread'
    return u.pathname.split('/')[3] ? 'message' : 'channel'
  } catch {
    return 'message'
  }
}

// Kind icons for MR sub-rows, coloured by state.
export const MR_ICON = (col: string) => ic(`<g fill="none" stroke="${col}" stroke-width="1.5" stroke-linecap="round"><circle cx="4.5" cy="3.5" r="1.7"/><circle cx="4.5" cy="12.5" r="1.7"/><circle cx="11.5" cy="12.5" r="1.7"/><path d="M4.5 5.2v5.6M11.5 10.8V7.2a2.4 2.4 0 0 0-2.4-2.4H6.8M8.4 3.2L6.8 4.8l1.6 1.6"/></g>`)
export const PIPE_ICON = (col: string) => ic(`<g stroke="${col}" stroke-width="1.5" fill="none"><circle cx="3" cy="8" r="1.8"/><circle cx="8" cy="8" r="1.8"/><circle cx="13" cy="8" r="1.8"/><path d="M4.8 8h1.4M9.8 8h1.4"/></g>`)
export const PLAN_ICON = ic('<path d="M4 2.5h5.5L12 5v8.5H4z" fill="none" stroke="#a985f0" stroke-width="1.5" stroke-linejoin="round"/><path d="M6 8h4M6 10.5h4" stroke="#a985f0" stroke-width="1.3" stroke-linecap="round"/>')

// A job's state in the circles' vocabulary: an allowed failure warns, a job that runs (not one waiting) turns.
export const jobState = (j: MrJob) => (j.status === 'failed' && j.allowFailure ? 'warning' : ACTIVE.test(j.status) && j.status !== 'pending' ? 'running' : j.status)
// Outlined status circles, one vocabulary for every pipeline, job and check state. A running one turns.
export const CIRC: Record<string, string> = { success: '#62c073', failed: '#ef6a5f', running: '#4fc1c9', pending: '#e5a54b', manual: '#a985f0', warning: '#e5a54b', planned: '#a985f0', skipped: '#8a8a8a', canceled: '#8a8a8a', created: '#8a8a8a', none: '#8a8a8a' }
// The same states as one terminal cell each.
export const GLYPH: Record<string, string> = { success: '✓', failed: '✗', running: '●', pending: '‖', manual: '▸', warning: '!', planned: '~', skipped: '»', canceled: '⊘', created: '○', none: '○' }
export function statusCircleSrc(st: string): string {
  const c = CIRC[st] ?? CIRC.none!
  const line = (d: string) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
  const ring = st === 'running'
    ? `<circle cx="8" cy="8" r="6.75" fill="none" stroke="${c}" stroke-opacity="0.3" stroke-width="1.5"/><path d="M8 1.25A6.75 6.75 0 1 1 1.25 8" fill="none" stroke="${c}" stroke-width="1.5" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0 8 8" to="360 8 8" dur="1.4s" begin="${spinBegin(1400)}" repeatCount="indefinite"/></path>`
    : `<circle cx="8" cy="8" r="6.75" fill="none" stroke="${c}" stroke-width="1.5"${st === 'created' || st === 'none' ? ' stroke-dasharray="2.2 2"' : ''}/>`
  const g: Record<string, string> = {
    success: line('M5 8.2l2 2 4-4.4'),
    failed: line('M5.5 5.5l5 5M10.5 5.5l-5 5'),
    running: `<circle cx="8" cy="8" r="1.5" fill="${c}"/>`,
    pending: line('M6.5 5.5v5M9.5 5.5v5'),
    manual: `<path d="M6.5 5.2v5.6l4.3-2.8z" fill="${c}"/>`,
    warning: line('M8 4.8v3.8') + `<circle cx="8" cy="11" r="0.95" fill="${c}"/>`,
    planned: line('M5 8.6c1-1.4 2-1.4 3 0s2 1.4 3 0'),
    skipped: line('M5.5 5.5l2.5 2.5-2.5 2.5M8.5 5.5l2.5 2.5-2.5 2.5'),
    canceled: line('M5.2 10.8l5.6-5.6'),
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">${ring}${g[st] ?? ''}</svg>`
}

// The Now card's meeting roles: one width (the 5-cell column, 37 px) so both times start on one line, in colours that
// read on a light and a dark pane alike (a picture cannot know the theme): "now" solid green with white text (4.2:1),
// "next" outlined in one grey with its text (4.5:1 on white, 3.7:1 on the dark pane).
export function rolePillSrc(role: 'now' | 'next'): string {
  const font = `text-anchor="middle" font-size="12" font-weight="500" font-family="'Segoe UI',-apple-system,system-ui,sans-serif"`
  return role === 'now'
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="37" height="16" viewBox="0 0 37 16"><rect width="37" height="16" rx="4" fill="#3f8a4d"/><text x="18.5" y="12" ${font} fill="#ffffff">now</text></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="37" height="16" viewBox="0 0 37 16"><rect x="0.5" y="0.5" width="36" height="15" rx="4" fill="none" stroke="#777777"/><text x="18.5" y="12" ${font} fill="#777777">next</text></svg>`
}
