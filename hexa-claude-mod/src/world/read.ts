import type { SpItem, AwsUse, MrSnapshot, MrTarget, SpAccess, SpAgent, SpCommitPipe, SpCost, SpCreative, SpFocus, SpKid, SpLayout, SpLink, SpLive, SpMade, SpRisk, SpStep, SpTicket, SpTokens } from '../../types'
import { readAgents } from '../work/agents'
import { readKids, readTokens } from '../work/children'
import { readAccess, readAwsProfiles, readCommitPipe, readCost, readItems, readFocus, readFold, readLinks, readLive, readMade, readMood, readPlan, readRecaps, readSnapshots, readSpeak, readTargets, readTicketOrder, readTickets, readUsed } from '../engine/state'
import { readCreative } from '../ext/core/creative/renders'
import { DEFAULT_LAYOUT, activeLayout, hasOwn, readLayout } from '../config/layout'
import { readThemes } from '../config/themes'
import { readAvatars } from '../config/avatars'
import type { OwnAvatar } from '../config/avatars'
import type { PaneTheme } from '../config/themes'
import { OPT } from '../shared/opts'
import { readRisks } from '../warn/risk'
import { readSubs } from '../work/subagents'
import { demoScene } from './demo'
import { tourScene } from './tour/tour'
import { foldersOf, parentsOf, readDrive } from '../ext/core/docs/folders'
import { readCalendar, readHeldEvents } from '../ext/core/meet/calendar'
import type { Calendar } from '../ext/core/meet/calendar'
import type { DemoScene } from './demo'

// The World: everything the pane and the band draw from, read once per render. It is the session's own, or, while
// /hexa demo runs, the scenario's made-up one (demoWorld), and so while the tour shows a screen (world/tour/tour.ts): the cards never ask which, so nothing of the session can
// show in a recording, and a new piece of state is wired here once.

export type Settings = { showAvatar: boolean; avatarSpeech: boolean; progressBand: boolean; paneButton: boolean; autoUpdate: boolean; nerdFont: boolean; cliAvatar: string; paneTheme: string; avatarArt: string; hideMeetingTitles: string; layoutChoice: string }
export type World = {
  targets: MrTarget[]
  snaps: Record<string, MrSnapshot>
  links: SpLink[]
  // Each document's Drive folder name, by its link's URL (ext/core/docs/folders.ts).
  folders: Record<string, string>
  // Each document's Drive folder id, by its link's URL.
  parents: Record<string, string>
  // Today's meetings from the person's calendar (ext/core/meet/calendar.ts).
  calendar: Calendar
  tickets: Record<string, SpTicket>
  ticketOrder: string[]
  access: SpAccess[]
  aws: AwsUse[]
  used: Record<string, number>
  cost: SpCost | null
  plan: SpStep[]
  made: SpMade[]
  focus: SpFocus
  commit: SpCommitPipe | null
  creative: SpCreative
  agents: SpAgent[]
  kids: SpKid[]
  risks: SpRisk[]
  tokens: SpTokens
  subs: SpAgent[]
  layout: SpLayout
  // The person has a layout of their own in the file (Settings offers Custom), whichever is drawn.
  layoutOwn: boolean
  // The pane themes in ~/.hexa/themes (config/themes.ts), for Settings and the picked one.
  themes: PaneTheme[]
  // A person's own art in ~/.hexa/avatars (config/avatars.ts), for Settings.
  avatars: OwnAvatar[]
  live: SpLive
  // Extensions' own data, by extension and key (items.ts).
  items: Record<string, Record<string, SpItem>>
  // The pane's own folds and tabs (the person's, whatever the world), with a scenario's opened over them.
  folds: Record<string, boolean>
  mood: { state: string; at: number; tool?: string }
  speak: { text: string; sub: string; tone: string; at: number; copy?: string } | null
  // The session's wrap-up notes, newest first.
  recaps: { text: string; at: number }[]
  // A newer Hexa in the marketplace, whether its update runs and the step it reached (update.ts), and the release
  // channel this copy is on ('' when loaded from a folder).
  update: string
  updating: boolean
  updateStep: string
  channel: string
  settings: Settings
  // The scenario this is, while the demo runs.
  demo: (DemoScene & { index: number; count: number; held: boolean; since: number }) | null
}

export async function readWorld($: any): Promise<World> {
  const [targets, snaps, links, tickets, ticketOrder, access, aws, used, cost, plan, made, focus, commit, folds] = await Promise.all([
    readTargets($), readSnapshots($), readLinks($), readTickets($), readTicketOrder($), readAccess($), readAwsProfiles($), readUsed($), readCost($), readPlan($), readMade($), readFocus($), readCommitPipe($), readFold($),
  ])
  const [creative, agents, drv, cal, kids, risks, tokens, subs, layout, live, mood, speak, recaps, items, themesRead, avatarsRead] = await Promise.all([
    readCreative($), readAgents($), readDrive($), Promise.all([readCalendar($), readHeldEvents($)]).then(([c, h]) => ({ ...c, held: Object.values(h) })), readKids($), readRisks($), readTokens($), readSubs($), readLayout($), readLive($), readMood($), readSpeak($), readRecaps($), readItems($), readThemes($), readAvatars($),
  ])
  const themes = themesRead.list
  const avatars = avatarsRead.list
  const own: World = {
    targets, snaps, links, folders: foldersOf(links, drv), parents: parentsOf(links, drv), calendar: cal, tickets, ticketOrder, access, aws, used, cost, plan, made, focus, commit, creative, agents, kids, risks, tokens, subs,
    layout: activeLayout(layout), layoutOwn: hasOwn(layout), themes, avatars, live, items, folds, mood, speak, recaps, update: live.update, updating: !!live.updating, updateStep: live.updateStep ?? '', channel: live.channel ?? '', settings: { ...OPT }, demo: null,
  }
  const scene = tourScene() ?? demoScene()
  return scene ? demoWorld(scene, own) : own
}

// A scenario's world: all of it made up but what belongs to the pane itself (its folds, its version, what Hexa is
// doing, its layout), so the tour looks like the person's own pane; it shows on the tab holding its card.
export function demoWorld(scene: NonNullable<ReturnType<typeof demoScene>>, own: World): World {
  // The scenario's fields by the World's names; the rest made up here or the pane's own.
  const { open, risks, tokens, items, folders, parents, calendar, layout, settings, ...same } = scene.world
  const drawn = layout ?? own.layout ?? DEFAULT_LAYOUT
  return {
    ...same, creative: scene.cr, agents: scene.ag, kids: scene.kids, subs: scene.ag, risks: risks ?? [],
    tokens: tokens ?? { input: 12_000, cacheWrite: 380_000, cacheRead: 9_400_000, output: 160_000 },
    layout: drawn,
    layoutOwn: own.layoutOwn ?? false,
    themes: own.themes,
    avatars: own.avatars,
    live: own.live,
    // The scenario's, never the session's: nothing an extension read shows in a recording.
    items: items ?? {},
    folders: folders ?? {},
    parents: parents ?? {},
    calendar: calendar ?? { found: false, events: [], at: 0 },
    folds: { ...own.folds, ...open },
    recaps: [],
    // the scenario's switches, in the account's own pane theme
    settings: settings ? { ...settings, paneTheme: own.settings.paneTheme, avatarArt: own.settings.avatarArt } : own.settings,
    demo: { ...scene, tab: ((scene.card && drawn.tabs.find(t => t.cards.includes(scene.card!))) || drawn.tabs[0]!).id },
  }
}
