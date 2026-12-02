import { EXT_LOGOS } from '../ext'
import { mark, svg } from '../ext/logo'

export const dur = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000))
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`
}

export const ago = (t: number) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000))
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`
}

// Logos, drawn as images on the desktop: each extension's own (ext/), and the few no service owns.
export const LOGOS: Record<string, string> = {
  ...EXT_LOGOS,
  // Brand marks from simple-icons (CC0), filled in a tint that reads on light and dark.
  Chrome: mark('#4285F4', 'M12 0C8.21 0 4.831 1.757 2.632 4.501l3.953 6.848A5.454 5.454 0 0 1 12 6.545h10.691A12 12 0 0 0 12 0zM1.931 5.47A11.943 11.943 0 0 0 0 12c0 6.012 4.42 10.991 10.189 11.864l3.953-6.847a5.45 5.45 0 0 1-6.865-2.29zm13.342 2.166a5.446 5.446 0 0 1 1.45 7.09l.002.001h-.002l-5.344 9.257c.206.01.413.016.621.016 6.627 0 12-5.373 12-12 0-1.54-.29-3.011-.818-4.364zM12 16.364a4.364 4.364 0 1 1 0-8.728 4.364 4.364 0 0 1 0 8.728Z'),
  // A plain terminal prompt, for any other command.
  Terminal: svg('<rect x="2.5" y="4" width="19" height="16" rx="2.5" fill="none" stroke="#c9c3d1" stroke-width="1.8"/><path d="m6.5 9.5 3 2.5-3 2.5M11.5 15h5" fill="none" stroke="#c9c3d1" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'),
}

export const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const NS = 'xmlns="http://www.w3.org/2000/svg"'

// The pane restarts an SVG's animations on every redraw: a spinner begins at the phase the clock is at, so each
// restart carries on where the last one was instead of jumping back to the start.
export const spinBegin = (periodMs: number) => `-${((Date.now() % periodMs) / 1000).toFixed(2)}s`

export const hm = (t: number) => new Date(t).toTimeString().slice(0, 5)

export const G_COMMIT = `<svg ${NS} width="14" height="14" viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.6" fill="none" stroke="#9a9a9a" stroke-width="1.5"/><path d="M1.5 8h3.9M10.6 8h3.9" stroke="#9a9a9a" stroke-width="1.5" stroke-linecap="round"/></svg>`

// A repository, as Work in progress and Merge requests draw it.
export const REPO_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16"><path d="M4.5 2h8v10.5h-8A1.5 1.5 0 0 0 3 14V3.5A1.5 1.5 0 0 1 4.5 2zM3 14a1.5 1.5 0 0 1 1.5-1.5" fill="none" stroke="#a0a0a0" stroke-width="1.4" stroke-linejoin="round"/><path d="M6 5h4" stroke="#a0a0a0" stroke-width="1.4" stroke-linecap="round"/></svg>'

// The 1 px rule between rows of a group (merge requests, a child session's items).
// A thin rule across a card, `w` px wide: 8 px high with a 1 px line in its middle. Draw it with an alt: the desktop does
// not draw a picture whose alt is empty (the rules between groups were not there at all).
// A picture that stretches to its row (drawn with the pane's `Wide`, or a fill box): its own width is WIDE_VW units,
// stretched with `preserveAspectRatio="none"`, so it spans the card whatever a cell measures on the desktop; the `width`
// attribute is a placeholder the row shrinks. Height in px; a stroke that must keep its weight says
// `vector-effect="non-scaling-stroke"`, and nothing in it is rounded or lettered (a stretch would squash it).
export const WIDE_VW = 1000
export const wideSvg = (h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDE_VW * 2}" height="${h}" viewBox="0 0 ${WIDE_VW} ${h}" preserveAspectRatio="none">${body}</svg>`
// A divider across a card.
export const ruleSvg = () => wideSvg(8, `<rect y="3.5" width="${WIDE_VW}" height="1" fill="rgba(127,127,127,0.3)"/>`)

// "Ada L." for "Ada Lovelace": a person's name where a row has little room.
export const shortName = (n: string) => `${n.split(/\s+/)[0]}${n.includes(' ') ? ` ${(n.split(/\s+/)[1] ?? '').slice(0, 1)}.` : ''}`

export const clip =(t: string, n: number) => (t.length > n ? t.slice(0, Math.max(1, n - 1)) + '…' : t)

export const V7_SPIN = `<svg ${NS} width="14" height="14" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="none" stroke="rgba(127,127,127,0.3)" stroke-width="2"/><path d="M8 2a6 6 0 0 1 6 6" fill="none" stroke="#d97757" stroke-width="2" stroke-linecap="round"/></svg>`

export const V7_SPEECH = `<svg ${NS} width="14" height="14" viewBox="0 0 16 16"><path d="M3 4h10v6H8l-3 3v-3H3z" fill="none" stroke="#9a9a9a" stroke-width="1.4" stroke-linejoin="round"/></svg>`
