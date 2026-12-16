import type { DemoScene } from '../demo-types'
import { SCENES, base, sceneOf } from './scenes'
import { CHANGES } from './changes'
import type { Change } from './changes'
import { readLive, updateLive } from '../../engine/state'
import { VERSION, newerThan } from '../../engine/version'
import { CARDS } from '../../config/layout'
import { avatarName, loadPet, say } from '../../ui/avatar'
import { changesPrompt, tourPrompt } from '../../shared/tour-prompts'

// The tour: Claude puts the pane on one of the tour's screens (scenes.ts), highlights a part of it and says what it is,
// through the tool `mcp__hexa__tour` (list, show, stop). The pane draws the screen's made-up world as it draws the
// demo's (world/read.ts), so nothing of the session shows; a reload, `stop`, or two quiet hours end it (a person
// may think over a step a while, and the tour has its own session).

export const TOUR_TOOL = 'mcp__hexa__tour'
const QUIET_MS = 2 * 60 * 60_000
const IDLE: { id: string; mark: string; at: number } = { id: '', mark: '', at: 0 }
let cur = IDLE
// The walk Claude listed last (the tour's screens, or one per change of a release: a screen can come twice), each step
// with the words Hexa says on it, and where in it the pane is, for "Tour 3 of 11".
type Step = { scene: string; says: string }
const tourSteps = (): Step[] => SCENES.map(s => ({ scene: s.id, says: s.says }))
let walk: Step[] = tourSteps()
let pos = -1
// The step a screen shown is: the next one in the walk, the one before (Back), else its first.
const stepOf = (id: string) => (walk[pos + 1]?.scene === id ? pos + 1 : walk[pos - 1]?.scene === id ? pos - 1 : walk.findIndex(w => w.scene === id))

export type TourShown = DemoScene & { index: number; count: number; held: boolean; since: number }

// The version after this one, for a screen about an update: "0.27.3" → "0.28.0".
const after = (v: string) => {
  const m = /^(\d+)\.(\d+)/.exec(v)
  return m ? `${m[1]}.${Number(m[2]) + 1}.0` : '1.0.0'
}

// The screen the pane draws now, in the demo's shape, or null when no tour runs.
export function tourScene(now = Date.now()): TourShown | null {
  if (!cur.id || now - cur.at > QUIET_MS) return null
  const s = sceneOf(cur.id)
  if (!s) return null
  const { ag, kids, cr, ...over } = s.world(now, after(VERSION))
  return {
    name: s.id, ag: ag ?? [], kids: kids ?? [], cr: cr ?? { apps: [], jobs: [] }, world: { ...base(now), ...over },
    ...(s.card === 'now' ? {} : { card: s.card }), tour: true, mark: cur.mark,
    index: Math.max(0, pos), count: walk.length, held: true, since: cur.at,
  }
}

// ---------- what the pane drew, read back for Claude

let drawn = { at: 0, tab: '', text: '', keys: [] as string[] }
// From the render (register.tsx): the screen's text and the keys on it, once per screen shown.
export function noteTourTree(tree: unknown, tab: string) {
  if (!cur.id || drawn.at === cur.at) return
  const texts: string[] = []
  const keys: string[] = []
  const walk = (n: any) => {
    if (n == null || typeof n === 'boolean') return
    if (typeof n === 'string' || typeof n === 'number') return void texts.push(String(n))
    if (Array.isArray(n)) return n.forEach(walk)
    const k = n.props?.key ?? n.key
    if (typeof k === 'string' && /^(c-|now-)/.test(k) && !/-(g|i|s|x|b|l|t|m|f)$/.test(k)) keys.push(k)
    walk(n.children ?? n.props?.children)
  }
  walk(tree)
  drawn = { at: cur.at, tab, text: texts.map(t => t.trim()).filter(Boolean).join(' · ').slice(0, 2000), keys: [...new Set(keys)] }
}

// ---------- the tool

export async function registerTourTool($: any) {
  await $.tool.register({
    name: 'tour',
    description:
      'Show the person around the Hexa pane beside the chat: put the pane on one of the tour\'s screens (made-up data, nothing of the session), ' +
      'highlight a part of it, and explain it. Use it when the person asks for a tour of Hexa or what changed in it. ' +
      '"start" gives the rules of a tour or of What\'s new; "list" gives the screens (what "tour") or what is new in this version (what "changes"); "show" puts the pane on a screen ' +
      'with a mark highlighted and answers with what is on it; "stop" brings the session\'s own pane back.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['start', 'list', 'show', 'stop'] },
        languages: { type: 'string', description: 'start: the languages to offer, comma-separated' },
        what: { type: 'string', enum: ['tour', 'changes'], description: 'list: the tour\'s screens, or what is new in a version' },
        version: { type: 'string', description: 'list changes: the version (left out: the running one)' },
        scene: { type: 'string', description: 'show: the screen\'s id, from list' },
        mark: { type: 'string', description: 'show: what to highlight, one of the screen\'s marks or a card id' },
      },
      required: ['action'],
    },
    isDeferred: true,
  })
}

// What's new in `version`: its own entries, as its release notes. A build ahead of its release (a dev build X-dev.N, or
// rc and a folder load, whose manifest still names the latest release) shows what is not released yet instead.
// Whether `version` is a build ahead of its release with something not released yet to show.
export function aheadOf(version: string): boolean {
  const latest = Object.keys(CHANGES).filter(v => v !== 'unreleased').reduce((a, v) => (!a || newerThan(v, a) ? v : a), '')
  return (version.includes('-') || (!!latest && !newerThan(latest, version))) && !!CHANGES.unreleased?.length
}
export function changesOf(version: string): (Change & { version: string })[] {
  if (aheadOf(version)) return (CHANGES.unreleased ?? []).map(c => ({ ...c, version }))
  return (CHANGES[version] ?? []).map(c => ({ ...c, version }))
}

export async function tourOp($: any, input: any): Promise<string> {
  const action = String(input?.action ?? '')
  // the rules of the walk, for the session the press opened
  if (action === 'start') {
    const langs = String(input?.languages ?? '').split(',').map(x => x.trim()).filter(Boolean)
    const v = String(input?.version || VERSION)
    return input?.what === 'changes' ? changesPrompt(avatarName(), v, langs.length ? langs : undefined, aheadOf(v)) : tourPrompt(avatarName(), langs.length ? langs : undefined)
  }
  if (action === 'stop') {
    await endTour($)
    return 'The tour is over: the pane shows the session again.'
  }
  if (action === 'list' && input?.what === 'changes') {
    const to = String(input?.version || VERSION)
    const all = changesOf(to)
    walk = all.map(c => ({ scene: c.scene, says: c.title }))
    pos = -1
    if (!all.length) return `No changes recorded for ${to}.`
    return [aheadOf(to) ? `What's new since ${to.replace(/-.*/, '')} (in this build, not released yet):` : `What's new in ${to}:`, ...all.map((c, i) => `${i + 1}. ${c.kind}, scene ${c.scene}, mark ${c.mark}`), '', 'Show them in this order; the words for each come with its show.'].join('\n')
  }
  if (action === 'list') {
    walk = tourSteps()
    pos = -1
    return ['The tour\'s screens, in order (show each with its first mark; the words for each come with its show):', ...SCENES.map((x, i) => `${i + 1}. ${x.id}, marks: ${Object.keys(x.marks).join(', ')}`)].join('\n')
  }
  if (action === 'show') {
    const s = sceneOf(String(input?.scene ?? ''))
    if (!s) return `No screen "${input?.scene}". Screens: ${SCENES.map(x => x.id).join(', ')}.`
    const mark = String(input?.mark || Object.keys(s.marks)[0] || '')
    pos = stepOf(s.id)
    cur = { id: s.id, mark, at: Date.now() }
    // her frames, read from the plugin folder, for a screen with Anime extras on
    if (s.world(Date.now(), '').settings?.showAvatar) await loadPet($).catch(() => false)
    await updateLive($, l => ({ ...l, demo: `tour:${s.id}:${mark}:${cur.at}` }))
    // the pane's render notes what it drew (noteTourTree); a closed pane draws nothing, so wait a little only
    for (let i = 0; i < 15 && drawn.at !== cur.at; i++) await $.clock.sleep(200)
    const known = mark in s.marks || mark in CARDS || mark === 'now'
    const says = walk[pos]?.scene === s.id ? walk[pos]!.says : s.says
    return [
      `The pane shows "${s.id}", step ${Math.max(0, pos) + 1} of ${walk.length}${known ? '' : ` ("${mark}" is not on it; marks: ${Object.keys(s.marks).join(', ')})`}.`,
      `Say this to the person in their language, as it is, adding nothing and explaining nothing of your own: "${says}"`,
      drawn.at === cur.at ? 'Then ask what next with AskUserQuestion (Next, Back, Stop) and wait: no other screen before their answer.' : 'Their pane is closed, so they do not see it: tell them to open it (the Hexa button, or /hexa on), then ask what next.',
    ].join('\n')
  }
  return 'Actions: list (what "tour" or "changes"), show (scene, mark), stop.'
}

// ---------- What's new after an update

const SEEN = 'tour:seen'
export const WHATS_NEW_MS = 24 * 60 * 60_000
export type Seen = { version: string; whatsNew?: { from: string; to: string; at: number }; done?: boolean }
// What a load of `version` makes of what the account last ran: the record to keep, and the What's new to offer.
export function seenAt(seen: Seen, version: string, now: number): { next: Seen; offer?: { from: string; to: string; at: number } } {
  const next: Seen = !seen.version ? { version } : newerThan(version, seen.version) ? { version, whatsNew: { from: seen.version, to: version, at: now } } : seen
  const w = next.whatsNew
  return { next, offer: w && !next.done && now - w.at < WHATS_NEW_MS ? w : undefined }
}

// At load: a version newer than the one this account last ran offers What's new for a day, in the Now card and in her
// words once; a first install none. The version before is kept only to tell that an update happened.
export async function noteVersion($: any, now = Date.now(), version = VERSION) {
  if (!version) return
  const seen = ((await $.store.get(SEEN).catch(() => undefined)) ?? {}) as Seen
  const { next, offer } = seenAt(seen, version, now)
  if (next !== seen) await $.store.set(SEEN, next).catch(() => {})
  if (offer && next !== seen) await say($, `Hexa ${offer.to} is here`, 'a tour of what is new: press', 'green').catch(() => {})
  await updateLive($, l => (l.whatsNew === offer || (!l.whatsNew && !offer) ? l : { ...l, whatsNew: offer }))
}

// Pressed or closed: the line goes, for every session of the account.
export async function doneWhatsNew($: any) {
  const seen = ((await $.store.get(SEEN).catch(() => undefined)) ?? {}) as Seen
  await $.store.set(SEEN, { ...seen, done: true }).catch(() => {})
  await updateLive($, l => ({ ...l, whatsNew: undefined }))
}

// The tour ended, by Claude's stop or the pane's: the session's own pane again.
export async function endTour($: any) {
  cur = IDLE
  await updateLive($, l => ({ ...l, demo: '' }))
}
