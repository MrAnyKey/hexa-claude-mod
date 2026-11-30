import { updateLive } from './state'
import { channelOf, installOf, newerThan, newestInstalled } from '../shared/install'
export { newerThan } from '../shared/install'

// The mod's version from its manifest, read once at start; '' until then (or where it cannot be read).
export let VERSION = ''
async function manifestVersion($: any): Promise<string> {
  try {
    return String(JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`)).version ?? '')
  } catch {
    return ''
  }
}
export async function loadVersion($: any) {
  if (!VERSION) VERSION = await manifestVersion($)
  // A load is the newest it knows of: the atom outlives the module, so a "ready · reload", an offered update this
  // version is, and an update or ↻ the last load left running go here (checkNewer and update.ts would never clear them).
  await updateLive($, l => liveAtLoad(l, VERSION))
  const channel = channelOf(installOf(String($.plugin.root ?? '')))
  await updateLive($, l => (l.channel === channel ? l : { ...l, channel }))
  // An update's step belongs to the load that ran it.
  await updateLive($, l => (l.updateStep ? { ...l, updateStep: undefined } : l))
}
// The read-back's version (work/children.ts): a release (new rules, new prices) reads a transcript again from byte 0;
// bump READBACK_V for a change that must reach a running version. A Hexa loaded from a folder gives none: it reads all.
const READBACK_V = 2
export async function readbackKey($: any): Promise<string> {
  const root = String($.plugin.root ?? '')
  if (!VERSION || !/[\\/]plugins[\\/]cache[\\/]/.test(root)) return ''
  return `${VERSION}|${READBACK_V}`
}

// What `live` says once a load of `version` starts, from what the last load left in it (the same value when nothing
// changes, so nothing is written).
export function liveAtLoad<L extends { version: string; newer: string; update: string; updating: boolean; refreshing: boolean }>(l: L, version: string): L {
  const update = l.update && newerThan(l.update, version) ? l.update : ''
  return l.version === version && !l.newer && update === l.update && !l.updating && !l.refreshing ? l : { ...l, version, newer: '', update, updating: false, refreshing: false }
}

// A newer mod on disk than the one this session runs: the pane says "Hexa X is ready · reload". Hexa never runs the
// reload itself: the engine refuses a mod's reload-plugins in a desktop session and writes every refused try into the
// chat. Looked at every NEWER_MS from the tick, and by ↻.
//
// Two ways a newer one gets there: a Hexa loaded from a folder sees its own manifest move on; an installed one is
// updated into a new version folder beside the one it runs from, so it reads what Claude Code records as installed.
let NEWER = ''
const NEWER_MS = 30_000
let newerAt = 0
async function installedVersion($: any): Promise<string> {
  const at = installOf(String($.plugin.root ?? ''))
  if (!at) return ''
  const text = await $.fs.read(`${at.config}/plugins/installed_plugins.json`).catch(() => '')
  return typeof text === 'string' ? newestInstalled(text, at) : ''
}
// The version newly found ready, or '' when nothing changed (the poller has her say it).
export async function checkNewer($: any, force = false): Promise<string> {
  if (!VERSION || (!force && Date.now() - newerAt < NEWER_MS)) return ''
  newerAt = Date.now()
  const disk = await manifestVersion($)
  const installed = disk === VERSION ? await installedVersion($) : ''
  const next = disk && disk !== VERSION ? disk : installed && newerThan(installed, VERSION) ? installed : ''
  if (next === NEWER) return ''
  NEWER = next
  await updateLive($, l => ({ ...l, newer: NEWER }))
  return NEWER
}

