// The tool she works with, painted into her terminal picture: a short tag in the picture's top row at the right, the
// tool's name (a Nerd Font icon before it where the person has one) in its colour on a dark plate, so it sits over her
// hair the way the desktop's badge sits by her head. A Raster's cells are base64 of little-endian u32 triplets
// [code point, foreground, background]; the engine has no atob here, so the codec is spelled out.

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const PLATE = 0x1c1a22
const DEFAULT_FG = 0xe6e6e6

function decode(s: string): Uint8Array {
  const clean = s.replace(/=+$/, '')
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4))
  let buf = 0
  let bits = 0
  let o = 0
  for (const ch of clean) {
    buf = (buf << 6) | B64.indexOf(ch)
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out[o++] = (buf >> bits) & 0xff
    }
  }
  return out
}

function encode(b: Uint8Array): string {
  let s = ''
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i]! << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0)
    s += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + (i + 1 < b.length ? B64[(n >> 6) & 63]! : '=') + (i + 2 < b.length ? B64[n & 63]! : '=')
  }
  return s
}

const cache = new Map<string, string>()

// The picture's cells with the tag in its top row, right-aligned one cell in from the edge.
export function withBadge(grid: { columns: number; rows: number; cells: string }, tag: string, color?: string): string {
  // by every cell: two moods' pictures of one size start alike, and a key on their first cells drew the old mood
  const key = `${grid.columns}|${tag}|${color ?? ''}|${grid.cells}`
  const hit = cache.get(key)
  if (hit) return hit
  const bytes = decode(grid.cells)
  const view = new DataView(bytes.buffer)
  // a name too long for the picture's width is cut at its end with an ellipsis; the icon before it stays
  const room = grid.columns - 1
  const all = [...` ${tag} `]
  const chars = all.length <= room ? all : room >= 3 ? [...all.slice(0, room - 2), '…', ' '] : all.slice(0, Math.max(0, room))
  const fg = color && /^#[0-9a-f]{6}$/i.test(color) ? parseInt(color.slice(1), 16) : DEFAULT_FG
  const start = grid.columns - 1 - chars.length
  chars.forEach((ch, i) => {
    const at = (start + i) * 12
    if (at < 0 || at + 12 > bytes.length) return
    view.setUint32(at, ch.codePointAt(0)!, true)
    view.setUint32(at + 4, fg, true)
    view.setUint32(at + 8, PLATE, true)
  })
  const out = encode(bytes)
  if (cache.size > 64) cache.clear()
  cache.set(key, out)
  return out
}

// Her picture with the badge of the tool she works with drawn into it, at its top right by her head, where the
// desktop lays its badge box (left 10 cells of a 13-cell slot, 24 px of 100): for a surface that draws no position
// (VS Code), so nothing of it depends on one. The badge's own drawing nested at three quarters across, a quarter wide.
export function pictureWithBadge(picture: string, badge: string, tool: string): string {
  const vb = /viewBox="([\d.\s-]+)"/.exec(picture)?.[1]?.trim().split(/\s+/).map(Number) ?? [0, 0, 96, 96]
  const [x0 = 0, y0 = 0, w = 96] = vb
  const size = Math.round(w * 0.24 * 10) / 10
  const inner = badge.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
  const name = tool.replace(/[^\w .+-]/g, '')
  const at = `<svg data-badge="${name}" x="${x0 + Math.round(w * 0.75 * 10) / 10}" y="${y0}" width="${size}" height="${size}" viewBox="0 0 24 24">${inner}</svg>`
  // a function, so a `$` in a logo is never read as a replacement pattern
  return picture.replace(/<\/svg>\s*$/, () => `${at}</svg>`)
}
