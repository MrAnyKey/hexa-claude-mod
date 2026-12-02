// Contrast of a Hexa pane theme on a light and a dark scheme, by the WCAG 2 formula.
//   node contrast.mjs ~/.hexa/themes/<name>.json
// Reads the theme's `colors`, puts each see-through colour over the scheme's pane,
// and prints every pair that matters with its ratio; exits 1 when one is under its floor.

import { readFileSync } from 'node:fs'

const file = process.argv[2]
if (!file) {
  console.error('usage: node contrast.mjs <theme.json>')
  process.exit(2)
}
let theme
try {
  theme = JSON.parse(readFileSync(file, 'utf8'))
} catch (e) {
  console.error(`${file} is not JSON: ${e.message}`)
  process.exit(2)
}
if (!theme || typeof theme.colors !== 'object') {
  console.error('no "colors" in ' + file)
  process.exit(2)
}
const colors = Object.fromEntries(Object.entries(theme.colors).filter(([, c]) => typeof c === 'string'))

// Hexa's own colours, for the roles a theme leaves out.
const HEXA = {
  plate: 'rgba(127,127,127,0.08)', line: 'rgba(127,127,127,0.23)', track: 'rgba(127,127,127,0.25)', tip: '#343434',
  tipText: '#ececec', tipDim: '#b8b8b8', accent: '#4fc1c9', success: '#62c073', warning: '#e5a54b', error: '#ef6a5f',
  merged: '#a985f0', claude: '#d97757', muted: '#8a8a8a',
}
// The pane's ground and its text in each scheme (the app's own, where the theme names no text colour).
const SCHEMES = { light: { pane: '#ffffff', text: '#1f1f1f' }, dark: { pane: '#191919', text: '#ececec' } }

function parse(c) {
  c = c.trim().toLowerCase()
  // #rrggbb alone, as Hexa takes it (a three-digit #rgb is left out of a theme)
  let m = /^#([0-9a-f]{6})$/.exec(c)
  if (m) {
    const h = m[1]
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(1)
  }
  m = /^rgba?\(([^)]+)\)$/.exec(c)
  if (m) {
    const p = m[1].split(',').map(s => parseFloat(s))
    return [p[0], p[1], p[2], p[3] ?? 1]
  }
  throw new Error(`a colour this check cannot read: ${c} (use #rrggbb or rgba())`)
}
const over = (c, ground) => {
  const [r, g, b, a] = parse(c)
  const [R, G, B] = parse(ground)
  return `rgb(${r * a + R * (1 - a)},${g * a + G * (1 - a)},${b * a + B * (1 - a)})`
}
const lum = c => {
  const [r, g, b] = parse(c).map(v => v / 255)
  const f = v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

const role = r => colors[r] ?? HEXA[r]
let bad = 0
for (const [name, s] of Object.entries(SCHEMES)) {
  const plate = over(role('plate'), s.pane)
  const text = colors.text ?? s.text
  const rows = [
    // text on the pane and on a plate: 4.5 for body text
    ['text on the pane', text, s.pane, 4.5],
    ['text on a plate', text, plate, 4.5],
    ['muted on the pane', role('muted'), s.pane, 3],
    // states and links are words and marks: 3 at least
    ...['accent', 'success', 'warning', 'error', 'merged', 'claude'].map(r => [`${r} on a plate`, role(r), plate, 3]),
    // a line and a track must show at all
    ['line on the pane', over(role('line'), s.pane), s.pane, 1.3],
    ['track on a plate', over(role('track'), plate), plate, 1.3],
  ]
  // a hover card is opaque and the same on both schemes: check it once
  if (name === 'dark') rows.push(['tip text on a tip', role('tipText'), role('tip'), 4.5], ['tip dim on a tip', role('tipDim'), role('tip'), 3])
  console.log(`\n${name} (pane ${s.pane})`)
  for (const [what, fg, bg, floor] of rows) {
    const r = ratio(over(fg, bg), bg)
    const ok = r >= floor
    if (!ok) bad++
    console.log(`  ${ok ? 'ok  ' : 'LOW '} ${what.padEnd(20)} ${r.toFixed(2).padStart(5)} (needs ${floor})`)
  }
}
console.log(bad ? `\n${bad} pair(s) under their floor` : '\nevery pair reads on both schemes')
process.exit(bad ? 1 : 0)
