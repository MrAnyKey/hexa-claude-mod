import { readMood, updateMood, updateSpeak, updateLive } from '../engine/state'
import { mcpBadge, shellBadge } from '../ext'
import { OPT } from '../shared/opts'
import { avatarsDir, ownAvatarOf, readAvatars } from '../config/avatars'
import { shellSteps } from '../shared/shell'

// What she says. With Anime extras on it is her cloud (while her speech is on); with them off the Now card shows it as
// one line under the tiles (what she says must reach the person either way). `copy`: what a press on
// it copies (and the toast says so), such as /reload-plugins.
export async function say($: any, text: string, sub: string, tone: string, throttleMs = 0, copy?: string) {
  if (OPT.showAvatar && !OPT.avatarSpeech) return
  await updateSpeak($, cur => (cur && throttleMs && cur.text === text && Date.now() - cur.at < throttleMs ? cur : { text, sub, tone, at: Date.now(), ...(copy ? { copy } : {}) }))
}

// With the avatar off nothing about her is tracked, said or drawn.
// She sleeps after SLEEP_MS with nothing going on, and wakes at anything: the person typing or sending, the agent
// starting a turn or calling a tool (a subagent's too).
export const SLEEP_MS = 10 * 60_000
let nudgedAt = 0
// Activity that is not a mood of its own: keeps her awake (at most every few seconds), and wakes her listening
// when she was asleep or idle.
export function nudgeMood($: any, wakeAs = 'listening') {
  if (!OPT.showAvatar || Date.now() - nudgedAt < 3_000) return
  nudgedAt = Date.now()
  updateMood($, m => (Date.now() - (m.at || 0) > 60_000 ? { state: wakeAs, at: Date.now() } : { ...m, at: Date.now() })).catch(() => {})
}
// Whether she is asleep now, and a redraw when that changes with nothing else going on (from the tick).
let asleepShown = false
export async function checkSleep($: any) {
  if (!OPT.showAvatar) return
  const m = await readMood($)
  const asleep = Date.now() - (m.at || 0) > SLEEP_MS
  if (asleep === asleepShown) return
  asleepShown = asleep
  await updateLive($, l => ({ ...l, asleep }))
}

// Which tool she works with, for the small badge on her: a logo the pane draws (LOGOS), or 'Creative'.
export function toolKind(tool: string, input: any): string | undefined {
  if (tool.startsWith('mcp__')) return mcpBadge(tool)
  if (/^(Bash|PowerShell)$/.test(tool)) {
    // What the command runs: the program of each step, quoted text and heredoc bodies left out.
    const cmd: string = typeof input?.command === 'string' ? input.command : ''
    return shellBadge(shellSteps(cmd)) ?? 'Terminal'
  }
  return undefined
}
// The tool she is on now (with the mood the same call set), or none.
export function markTool($: any, kind: string | undefined) {
  if (!OPT.showAvatar) return
  updateMood($, m => (m.tool === kind ? m : { ...m, tool: kind })).catch(() => {})
}

export function setMood($: any, state: string) {
  if (!OPT.showAvatar) return
  updateMood($, m => (m.state === state ? { ...m, at: Date.now() } : { state, at: Date.now() })).catch(() => {})
}

// Hexa, the optional avatar: one animated SVG per mood, from art/frames/<state>-<n>.webp in the plugin's folder
// (four frames each), read once when first needed. Frame 1 is her pose and holds longest; idle blinks on frame 3.
export const PET: Record<string, string> = {}
// Each mood's first frame alone, for her entrance (one still image each side, not two animations at once).
export const FIRST: Record<string, string> = {}

const PET_STATES = ['idle', 'listening', 'thinking', 'working-terminal', 'reading', 'searching', 'editing', 'delegating', 'success', 'error', 'waiting-for-you', 'sleeping', 'prod', 'prod-read', 'agents', 'agents1', 'agents3']

// Seconds each of four frames shows: the pose, the small action (2–3), the way back.
const FOUR: Record<string, number[]> = {
  default: [2.8, 1.1, 1.1, 1.4],
  idle: [3.4, 1.6, 0.16, 1.8],
  sleeping: [2.2, 2.2, 2.2, 2.2],
  // her sisters at work: four key poses, evenly paced so the scene keeps moving
  agents: [1.5, 1.3, 1.3, 1.3],
}
// How long one frame takes to dissolve into the next.
const FADE = 0.28

const FRAMES_DIR = 'art/frames'

export const URIS: Record<string, string[]> = {}
// Her picture for the terminals that draw pixels, per mood: the cells' pixel art at twice the detail, 80 x 96 (art/pixels,
// made by art/scripts/half_cells.py --png), in the box the card has room for.
export const PIXELS: Record<string, string> = {}
// Where the terminal draws no pictures, her picture in half-block pixels with her eyes enlarged, a Raster per size
// (art/cells/<columns>, made by art/scripts/half_cells.py): 40 x 20 cells where the Now card has room, else 32 x 16.
export const CELL_SIZES = [40, 32]
export const CELLS: Record<number, Record<string, { columns: number; rows: number; cells: string }>> = { 40: {}, 32: {} }
// Where the terminal draws no pictures: her face as a kaomoji per mood, one line of text, in glyphs every monospace
// font has (Warp's and Windows Terminal's fonts drew ◕ and ◣ as other shapes).
export const FACES: Record<string, string> = {
  idle: '(•‿•)',
  listening: '(•ω•)',
  thinking: '(•_•)…',
  reading: '(•_•)≡',
  searching: '(o_O)',
  editing: '(•_•)/~',
  'working-terminal': '(•_•)>_',
  delegating: '(•‿•)/',
  success: '(^‿^)',
  error: '(>_<)',
  'waiting-for-you': '(•o•)?',
  sleeping: '(-_-) zZ',
  prod: '(`_´)',
  'prod-read': '(•_•)',
}
// Whether this terminal draws an Image's pixels: kitty, Ghostty, iTerm2 3.5 or later, told by their own variables (a
// terminal does not say so otherwise); not inside tmux or screen, where it takes settings this cannot see.
export let PIXELS_OK = false
async function drawsPixels($: any): Promise<boolean> {
  const v = (x: unknown) => String(x || '')
  if (v(await $.env.get('TMUX').catch(() => '')) || v(await $.env.get('STY').catch(() => ''))) return false
  const term = v(await $.env.get('TERM').catch(() => ''))
  const prog = v(await $.env.get('TERM_PROGRAM').catch(() => ''))
  if (term === 'xterm-kitty' || v(await $.env.get('KITTY_WINDOW_ID').catch(() => ''))) return true
  if (/ghostty/i.test(prog) || /ghostty/i.test(term) || v(await $.env.get('GHOSTTY_RESOURCES_DIR').catch(() => ''))) return true
  if (prog === 'iTerm.app') {
    const [major = 0, minor = 0] = v(await $.env.get('TERM_PROGRAM_VERSION').catch(() => '')).split('.').map(Number)
    return major > 3 || (major === 3 && minor >= 5)
  }
  return false
}
let ANCHORS: any = null
let petLoading: Promise<void> | null = null

export function petSvg(state: string, uris: string[]): string {
  // She breathes: a slow, small rise and fall, eased, so she looks alive without bouncing.
  const bob = '<animateTransform attributeName="transform" type="translate" values="0 0;0 -0.6;0 0" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" dur="4s" repeatCount="indefinite"/>'
  const img = (u: string, extra = '') => `<image href="${u}" x="0" y="0" width="96" height="96"${extra}>`
  let body = ''
  if (uris.length === 1) body = `${img(uris[0]!)}</image>`
  else {
    const n = uris.length
    // The table times four frames; a mood that loaded another count shares its loop evenly.
    const times = n === 4 ? (FOUR[state] ?? FOUR.default!) : Array(n).fill(1.2)
    const total = times.reduce((a, b) => a + b, 0)
    const start = times.map((_, k) => times.slice(0, k).reduce((a, b) => a + b, 0))
    // Frames dissolve into each other over FADE seconds (a blink, shorter than that, stays a blink): each frame
    // fades in over the one before it, which leaves once covered; the last fades out to show the first again.
    const fade = (k: number) => Math.min(FADE, times[k]! / 3, times[(k + n - 1) % n]! / 3)
    const key = (t: number) => Math.min(1, Math.max(0, t / total)).toFixed(4)
    const E = 0.0001 * total
    body = uris
      .map((u, k) => {
        const pts: [number, number][] =
          k === 0
            ? [[0, 1], [start[1]! + fade(1), 1], [start[1]! + fade(1) + E, 0], [total - fade(0) - E, 0], [total - fade(0), 1], [total, 1]]
            : k === n - 1
              ? [[0, 0], [start[k]!, 0], [start[k]! + fade(k), 1], [total - fade(0), 1], [total, 0]]
              : [[0, 0], [start[k]!, 0], [start[k]! + fade(k), 1], [start[k + 1]! + fade(k + 1), 1], [start[k + 1]! + fade(k + 1) + E, 0], [total, 0]]
        return `${img(u, ` opacity="${k === 0 ? 1 : 0}"`)}<animate attributeName="opacity" values="${pts.map(p => p[1]).join(';')}" keyTimes="${pts.map(p => key(p[0])).join(';')}" dur="${total.toFixed(2)}s" repeatCount="indefinite"/></image>`
      })
      .join('')
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96"><g>${bob}${body}</g></svg>`
}

// Whose art the maps above hold: '' for Hexa's (the plugin's frames), else a folder of ~/.hexa/avatars (config/avatars.ts),
// picked in Settings → Avatar art. Own art has its own name (OWN_NAME, '' for none: Hexa's name stays hers) and no
// picture in the terminal: Hexa's cells and pixels are hers alone.
export let ART = ''
export let OWN_ART = false
export let OWN_NAME = ''
// The name the avatar goes by: Hexa's, the own art's, or none.
// The picked art's name while its frames are not loaded (Anime extras off): null for Hexa or none picked.
let PICKED: string | null = null
export const avatarName = () => (OWN_ART ? OWN_NAME : PICKED ?? 'Hexa')
// From the poller, with Anime extras on or off: the picked art's name, so a greeting says it before its frames load.
export async function noteArtName($: any) {
  const own = OPT.avatarArt ? ownAvatarOf((await readAvatars($).catch(() => null))?.list, OPT.avatarArt) : null
  PICKED = own ? own.name : null
}

// A data URI's type by the file's extension.
const MIME: Record<string, string> = { webp: 'image/webp', png: 'image/png' }
// The pane takes at most 131072 characters per Svg: a mood's frames beyond that are thinned, every other one.
const FIT = 120_000
const clearArt = () => {
  for (const m of [PET, FIRST, URIS]) for (const k of Object.keys(m)) delete m[k]
  ANCHORS = null
}

async function loadOwn($: any, id: string, name: string) {
  clearArt()
  const dir = `${await avatarsDir($)}/${id}`
  const names: string[] = ((await $.fs.list(dir).catch(() => [])) as any[]).map(f => String(f.name))
  for (const st of PET_STATES) {
    const files = names
      .map(n => ({ n, m: /^(.+)-(\d+)\.(webp|png)$/.exec(n) }))
      .filter(x => x.m && x.m[1] === st && Number(x.m[2]) > 0)
      .sort((a, b) => Number(a.m![2]) - Number(b.m![2]))
    let uris: string[] = []
    for (const { n, m } of files) {
      const r = await $.fs.read(`${dir}/${n}`, { as: 'bytes' }).catch(() => null)
      if (r?.base64) uris.push(`data:${MIME[m![3]!]};base64,${r.base64}`)
    }
    while (uris.length > 1 && uris.reduce((k, u) => k + u.length, 0) > FIT) uris = uris.filter((_, i) => i % 2 === 0)
    if (uris.length && uris[0]!.length <= FIT) {
      PET[st] = petSvg(st, uris)
      FIRST[st] = uris[0]!
      URIS[st] = uris
    }
  }
  // no idle frames: the first mood there stands in
  const first = PET_STATES.find(st => PET[st])
  if (!PET.idle && first) {
    PET.idle = PET[first]!
    FIRST.idle = FIRST[first]!
    URIS.idle = URIS[first]!
  }
  OWN_ART = true
  OWN_NAME = name
}

// Whether it (re)loaded the frames: the art Settings picks changed, or its folder did.
export async function loadPet($: any): Promise<boolean> {
  // Hexa's, already loaded and no own art picked: nothing to read (the band calls this on every draw)
  if (PET.idle && !OWN_ART && !OPT.avatarArt) return false
  // the art Settings picks, while its folder is still there; else Hexa's
  const own = OPT.avatarArt ? ownAvatarOf((await readAvatars($).catch(() => null))?.list, OPT.avatarArt) : null
  const want = own ? `${own.id}:${own.name}:${own.stamp}` : ''
  // loaded already; own art whose frames all failed (too big) is not read again until its folder changes
  if (ART === want && (own || PET.idle)) return false
  petLoading ??= (async () => {
    if (own) {
      await loadOwn($, own.id, own.name)
      ART = want
      return
    }
    if (OWN_ART) clearArt()
    OWN_ART = false
    OWN_NAME = ''
    ART = ''
    const dir = `${$.plugin.root}/${FRAMES_DIR}`
    const names: string[] = ((await $.fs.list(dir).catch(() => [])) as any[]).map(f => String(f.name))
    for (const st of PET_STATES) {
      const frameNo = (n: string) => parseInt(n.slice(st.length + 1), 10)
      const files = names.filter(n => n.startsWith(`${st}-`) && n.endsWith('.webp') && frameNo(n) > 0).sort((a, b) => frameNo(a) - frameNo(b))
      const uris: string[] = []
      for (const f of files) {
        const r = await $.fs.read(`${dir}/${f}`, { as: 'bytes' }).catch(() => null)
        if (r?.base64) uris.push(`data:image/webp;base64,${r.base64}`)
      }
      if (uris.length) {
        PET[st] = petSvg(st, uris)
        FIRST[st] = uris[0]!
        URIS[st] = uris
      }
    }
    PIXELS_OK = await drawsPixels($)
    for (const st of PET_STATES) {
      const png = await $.fs.read(`${$.plugin.root}/art/pixels/${st}.png`, { as: 'bytes' }).catch(() => null)
      if (png?.base64) PIXELS[st] = png.base64
      for (const size of CELL_SIZES) {
        const raw = await $.fs.read(`${$.plugin.root}/art/cells/${size}/${st}.json`).catch(() => null)
        try {
          const g = JSON.parse(typeof raw === 'string' ? raw : (raw?.text ?? 'null'))
          if (g?.cells && g.columns > 0 && g.rows > 0) CELLS[size]![st] = g
        } catch {}
      }
    }
    // Where each sister is in the sister sets: her badge spot and her glow, per frame (agents-anchors.json).
    const raw = await $.fs.read(`${dir}/agents-anchors.json`).catch(() => null)
    try {
      ANCHORS = JSON.parse(typeof raw === 'string' ? raw : (raw?.text ?? 'null'))
    } catch {}
  })().finally(() => (petLoading = null))
  await petLoading
  return true
}

export async function showPet($: any) {
  await loadPet($)
  if (!PET.idle) return
  LOADED_AT = Date.now()
  await updateLive($, l => ({ ...l, petAt: LOADED_AT }))
}

// When this load began: the avatar's entrance plays in its first seconds after being switched on.
export let LOADED_AT = Date.now()
export function markEntrance() {
  LOADED_AT = Date.now()
}

export const INTRO_MS = 4500

export const WAKE_S = 2.5

// Her entrance: rises in with a gold ring and sparks, asleep for a moment, then awake in her current pose. Two
// still frames (data URIs), so the first seconds after a reload decode two images, not two whole animations.
export function introSvg(asleepUri: string, awakeUri: string): string {
  const at = (s: number) => `${s.toFixed(2)}s`
  const spark = (x: number, y: number, d: number) =>
    `<path d="M${x} ${y - 5}L${x + 1.4} ${y - 1.4}L${x + 5} ${y}L${x + 1.4} ${y + 1.4}L${x} ${y + 5}L${x - 1.4} ${y + 1.4}L${x - 5} ${y}L${x - 1.4} ${y - 1.4}Z" fill="#e6d3a3" opacity="0"><animate attributeName="opacity" values="0;1;0" dur="0.9s" begin="${at(d)}" fill="freeze"/></path>`
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">` +
    `<circle cx="48" cy="56" r="10" fill="none" stroke="#e6d3a3" stroke-width="2" opacity="0"><animate attributeName="r" values="10;52" dur="1.1s" begin="${at(0.2)}" fill="freeze"/><animate attributeName="opacity" values="0.9;0" dur="1.1s" begin="${at(0.2)}" fill="freeze"/></circle>` +
    `<g opacity="0"><animate attributeName="opacity" from="0" to="1" dur="1.2s" begin="${at(0)}" fill="freeze"/><animateTransform attributeName="transform" type="translate" values="0 14;0 0" dur="1.2s" begin="${at(0)}" fill="freeze"/>` +
    `<g><animate attributeName="opacity" from="1" to="0" begin="${at(WAKE_S)}" dur="0.05s" fill="freeze"/><image href="${asleepUri}" x="0" y="0" width="96" height="96"/></g>` +
    `<g opacity="0"><animate attributeName="opacity" from="0" to="1" begin="${at(WAKE_S)}" dur="0.05s" fill="freeze"/><image href="${awakeUri}" x="0" y="0" width="96" height="96"/></g></g>` +
    spark(14, 20, 0.5) + spark(82, 14, 0.8) + spark(86, 60, 1.1) + spark(10, 64, 1.4) + spark(48, 6, WAKE_S) +
    `</svg>`
  )
}

// ---------- Hexa with her sisters, one per helper at work

// A helper as a sister shows it: a subagent (teal rim light) or a session this one started (amber), and the kind of
// tool it is on (a LOGOS key) for the badge by her head.
export type SisterOf = { kind: 'agent' | 'session'; tool?: string }
const SISTER_SETS: [number, string][] = [[1, 'agents1'], [2, 'agents'], [3, 'agents3']]
// The set for this many helpers: one sister each, up to three (the set with fewer, when a set is missing).
function sisterSet(n: number): { set: string; slots: number } | null {
  const fit = SISTER_SETS.filter(([k, st]) => k <= Math.max(1, n) && URIS[st]?.length)
  const pick = fit.at(-1) ?? SISTER_SETS.find(([, st]) => URIS[st]?.length)
  return pick ? { set: pick[1], slots: pick[0] } : null
}
// Where each sister's tool badge sits, per set and slot (left to right): the top-left of the 11-unit badge in the
// 96-unit frame, chosen by eye to hold on all four frames. Each rides the outer top of her own hair, off every face,
// inside the tile (x + 11 <= 91) and clear of Hexa's own badge in the top-right corner.
const BADGE_AT: Record<string, [number, number][]> = {
  agents1: [[2, 38]],
  agents: [[2, 38], [78, 37]],
  agents3: [[2, 13], [2, 53], [78, 37]],
}
let sisterMemo: { key: string; svg: string } | null = null
// The avatar with her sisters: a soft rim light behind each (by kind), the frames, a badge by each sister's head.
export function sistersSvg(helpers: SisterOf[], logos: Record<string, string>): string | null {
  const pick = sisterSet(helpers.length)
  // the sisters are Hexa's: own art shows its own agents frames, if any, with no sisters around
  if (!pick || OWN_ART) return null
  const shown = helpers.slice(0, pick.slots)
  const key = JSON.stringify([pick.set, shown, !!ANCHORS])
  if (sisterMemo?.key === key) return sisterMemo.svg
  // The pane takes at most 131072 characters per SVG: with many frames, as many as fit (every other one, then fewer).
  let frames = URIS[pick.set]!
  while (frames.length > 2 && frames.reduce((n, u) => n + u.length, 0) > 120_000) frames = frames.filter((_, i) => i % 2 === 0)
  const base = petSvg('agents', frames)
  // agents-anchors.json: { sets: { <set>: { '1': [slot, ...], ... } } }, slots left to right; frame 1's places.
  const slots: any[] = ANCHORS?.sets?.[pick.set]?.['1'] ?? ANCHORS?.[pick.set]?.[0] ?? []
  const k = 96 / 160
  const r1 = (n: number) => Math.round(n * 10) / 10
  const glows = shown
    .map((h, i) => {
      const g = slots[i]?.glow
      if (!g) return ''
      const c = h.kind === 'session' ? '#e8b25c' : '#6fe0d8'
      // A sister on the left is cut by the frame's edge, where a glow floods the empty corner: hers is fainter, narrower
      // and kept off the edge.
      const left = g[0] * k < 48
      const rx = g[2] * k * (left ? 0.6 : 0.8)
      const cx = left ? Math.max(g[0] * k, rx + 2) : g[0] * k
      return `<ellipse cx="${r1(cx)}" cy="${r1(g[1] * k)}" rx="${r1(rx)}" ry="${r1(g[3] * k * 0.8)}" fill="${c}" opacity="${left ? 0.25 : 0.45}" filter="url(#sis-blur)"/>`
    })
    .join('')
  const badges = shown
    .map((h, i) => {
      const at = BADGE_AT[pick.set]?.[i]
      const logo = h.tool ? logos[h.tool] : undefined
      if (!at || !logo) return ''
      const inner = logo.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
      const vb = /viewBox="([^"]*)"/.exec(logo)?.[1] ?? '0 0 24 24'
      const s = 11
      const [x, y] = at
      const ring = h.kind === 'session' ? '#e8b25c' : '#6fe0d8'
      return `<circle cx="${r1(x + s / 2)}" cy="${r1(y + s / 2)}" r="${r1(s / 2 + 0.8)}" fill="#1e1e1e" stroke="${ring}" stroke-width="0.8"/><svg x="${r1(x + 2)}" y="${r1(y + 2)}" width="${s - 4}" height="${s - 4}" viewBox="${vb}">${inner}</svg>`
    })
    .join('')
  const body = base.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96"><defs><filter id="sis-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2"/></filter></defs>${glows}${body}${badges}</svg>`
  sisterMemo = { key, svg }
  return svg
}
