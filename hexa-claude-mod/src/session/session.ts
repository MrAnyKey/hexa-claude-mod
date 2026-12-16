import { noteVersion } from '../config/whats-new'
import type { SpFocus, SpStep } from '../../types'
import { showPet } from '../ui/avatar'
import { cacheGet, cachePrune } from '../account/cache'
import { PANE_NATIVE, TICK_MS, TITLE } from '../shared/constants'
import { readAccess, readLinks, readLive, updateAccess, updateFocus, updatePlan, updateRecaps, updateLive } from '../engine/state'
import { loadSystem, loadVersion } from '../engine/version'
import { setPricing } from '../shared/usage-sum'
import { registerTrack, rescanTranscript } from './intake'
import { enrichLink } from './enrich'
import { markRan, pollRefresh, pollTick } from './poller'
import { OPT, RUNNING, registerSay, setOpt } from '../account/settings'
import { fetchUsageReport } from '../account/usage'
import { noteTitleFromTranscript } from './title'

export async function refreshAll($: any) {
  await pollRefresh($)
}

// ↻ in the pane: the arrow dimmed while it runs and a word when it is done, so a press that changed nothing shows.
let refreshing = false
export async function refreshNow($: any) {
  if (refreshing) return
  refreshing = true
  await updateLive($, l => ({ ...l, refreshing: true }))
  try {
    await refreshAll($)
  } finally {
    refreshing = false
    await updateLive($, l => ({ ...l, refreshing: false }))
    try {
      $.ui.toast('Hexa: up to date')
    } catch {}
  }
}

type PlanCall = { items?: { content: string; status: SpStep['status'] }[]; advance?: boolean; done?: number[]; start?: number }

function nextPlan(list: SpStep[], call: PlanCall): SpStep[] {
  if (call.items?.length) return call.items.map(i => ({ content: String(i.content), status: i.status }))
  let out = list.map(x => ({ ...x }))
  if (call.advance) {
    const i = out.findIndex(x => x.status === 'in_progress')
    if (i >= 0) out[i]!.status = 'completed'
    const n = out.findIndex((x, j) => j > i && x.status === 'pending')
    if (n >= 0) out[n]!.status = 'in_progress'
  }
  for (const d of call.done ?? []) if (out[d - 1]) out[d - 1]!.status = 'completed'
  if (call.start && out[call.start - 1]) {
    out = out.map(x => (x.status === 'in_progress' ? { ...x, status: 'pending' as const } : x))
    out[call.start - 1]!.status = 'in_progress'
  }
  return out
}

export async function notePlan($: any, call: PlanCall) {
  await updatePlan($, list => nextPlan(list, call))
}

export async function noteRecap($: any, text: string) {
  if (!text.trim()) return
  const now = Date.now()
  // The app checks off the whole list at wrap-up; mirror it so the card doesn't read 'Paused'.
  await updatePlan($, list => list.map(x => (x.status === 'completed' ? x : { ...x, status: 'completed' as const })))
  await updateRecaps($, list => [{ text: text.trim(), at: now }, ...list].slice(0, 6))
}

export async function noteFocus($: any, patch: Partial<SpFocus>) {
  await updateFocus($, f => ({ ...f, ...patch, at: Date.now() }))
}

// The pane's own start, once per load: at session start, or when /hexa on turns it on here later.
export let started = false

export async function startPane($: any) {
  if (started) return
  started = true
  // A reload in a running session (the atom outlives the module, so it holds the last load's version): the pane opens
  // again only if it was open; one the person closed stays closed.
  const was = await readLive($)
  const reopen = !was.version || was.paneOpen
  await loadVersion($)
  // A newer version than this account last ran: What's new in the Now card (config/whats-new.ts).
  noteVersion($).catch(() => {})
  // For a report's form: in the background, the pane draws without it.
  loadSystem($).catch(() => {})
  // The organisation's own rates, where it sets them (managed settings alone, as Claude Code reads them).
  setPricing(await Promise.resolve().then(() => $.settings.read({ source: 'policy' })).then((s: any) => s?.modelPricing, () => undefined))
  if (OPT.showAvatar) showPet($).catch(() => {})
  if (!(await readAccess($)).length) {
    const c = await cacheGet($, 'access', 'list')
    if (c) await updateAccess($, () => c.v)
  }
  cachePrune($).catch(() => {})
  fetchUsageReport($).catch(() => {})
  if (OPT.showAvatar) await registerSay($)
  $.clock.every(TICK_MS, () => (RUNNING ? pollTick($) : undefined))
  for (const l of await readLinks($)) enrichLink($, l)
  rescanTranscript($).catch(() => {})
  markRan('title')
  noteTitleFromTranscript($).catch(() => {})
  if (reopen) openPane($).catch(() => {})
}

// Whether the pane is open in this session (`live.paneOpen`): the band's open button shows while it is not.
export async function openPane($: any) {
  const r = await $.ui.open({ id: PANE_NATIVE, title: TITLE }).catch(() => null)
  // A surface that did not place it shows nothing: count it as closed.
  await updateLive($, l => ({ ...l, paneOpen: r?.isPlaced !== false }))
}
export async function paneClosed($: any) {
  await updateLive($, l => ({ ...l, paneOpen: false }))
}
// /hexa on and the menu's "Turn Hexa on": on for this account, and open here when the hooks run.
export async function hexaOn($: any) {
  await setOpt($, 'sessionPane', true)
  // Turned on after the session started: the agent's pin tool too, as a start would have listed it.
  if (RUNNING && !started) await registerTrack($).catch(() => {})
  if (RUNNING) await (started ? openPane($) : startPane($))
}
