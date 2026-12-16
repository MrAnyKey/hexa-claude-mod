import { updateLive } from './state'
import { run } from './io'
import { ccFrom, isWinRoot, osFrom } from '../shared/report'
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
// The OS and Claude Code's version, for a report's form: read once a load (a few short commands), never in a render.
// A command that fails or times out (a cold start, a scanner on Windows) is tried again, up to SYSTEM_TRIES in all,
// SYSTEM_RETRY apart; a value once read is never replaced by a poorer one.
const SYSTEM_TRIES = 3
const SYSTEM_RETRY = 15_000
let systemRead = false
async function readSystem($: any): Promise<{ os: string; cc: string; whole: boolean }> {
  const out = async (argv: string[]) => {
    const r = await run($, argv, 5_000).catch(() => null)
    return r && r.exitCode === 0 ? String(r.stdout ?? '') : ''
  }
  let os: string
  let osRead: boolean
  if (isWinRoot(String($.plugin.root ?? ''))) {
    const ver = await out(['cmd', '/c', 'ver'])
    os = osFrom(true, { ver })
    osRead = /\d+\.\d+\.\d+/.test(ver)
  } else {
    const sw = await out(['sw_vers', '-productVersion'])
    os = osFrom(false, sw ? { sw } : { uname: await out(['uname', '-sr']) })
    osRead = !!os
  }
  const cc = ccFrom(await out(['claude', '--version']))
  return { os, cc, whole: osRead && !!cc }
}
export async function loadSystem($: any) {
  if (systemRead) return
  systemRead = true
  for (let i = 0; i < SYSTEM_TRIES; i++) {
    if (i) await $.clock.sleep(SYSTEM_RETRY)
    const got = await readSystem($)
    await updateLive($, l => {
      // a bare "Windows" (its `ver` failed) does not replace a version read before
      const os = got.os && (/\d/.test(got.os) || !l.system?.os) ? got.os : l.system?.os ?? ''
      const cc = got.cc || l.system?.cc || ''
      return l.system?.os === os && l.system?.cc === cc ? l : { ...l, system: { os, cc } }
    })
    if (got.whole) return
  }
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

// A newer mod on disk than the one this session runs: the pane says "Hexa X is ready · reload" (unless Hexa put X in itself: shared/update-flow.ts). Hexa never runs the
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

