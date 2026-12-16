import { run } from '../engine/io'
import { firstLine } from '../shared/text'
import { channelMarket, channelOf, channelSource, installOf } from '../shared/install'
import type { Channel } from '../shared/install'
import { hexaHome } from './layout'
import { askReload } from './update'
import { BASE, ORG, loadOpts, setOpt } from '../account/settings'
import type { Opts } from '../account/settings'
import { traceLine } from '../pane/memo'

// Switching the release channel from Settings. The other channel's copy is a plugin of
// its own (`hexa@hexa-dev` beside `hexa@hexa`), with its own store and options: the switch adds its marketplace when
// missing, installs and enables it, hands this copy's settings over through a file in Hexa's folder, and disables this
// one. Never `marketplace remove` or `uninstall` (they delete a plugin's data): the old channel stays installed and
// disabled. Hexa never reloads itself; the person runs /reload-plugins.

let switching = false
function toast($: any, text: string) {
  try {
    $.ui.toast(text)
  } catch {}
}
async function handoffPath($: any): Promise<string> {
  return `${await hexaHome($)}/channel/handoff.json`
}

export async function switchChannel($: any, to: Channel) {
  const at = installOf(String($.plugin.root ?? ''))
  if (!at) return toast($, 'Hexa is loaded from a folder: no channel to switch')
  if (switching || channelOf(at) === to) return
  switching = true
  try {
    const env = { CLAUDE_CONFIG_DIR: at.config }
    const target = channelMarket(at, to)
    const from = `${at.plugin}@${at.marketplace}`
    const id = `${at.plugin}@${target}`
    const claude = async (what: string, args: string[]) => {
      const r = await run($, ['claude', 'plugin', ...args], 180_000, env)
      // In the debug trace: each step and how it ended (a failed switch says nothing else).
      traceLine(`channel ${to} · ${args.join(' ')} · ${r.exitCode}`)
      // `install` enables what it installs, so `enable` may find it on already (the switch once stopped
      // there with both copies on); a state already reached is no failure.
      if (r.exitCode !== 0 && !/already (enabled|disabled)/i.test(`${r.stderr}
${r.stdout}`)) throw new Error(`${what}: ${firstLine(r.stderr || r.stdout).slice(0, 140)}`)
    }
    toast($, `Switching Hexa to ${to}…`)
    const known = JSON.parse(String(await $.fs.read(`${at.config}/plugins/known_marketplaces.json`).catch(() => '{}')))
    if (!known[target]) {
      const src = channelSource(known[at.marketplace]?.source, to)
      if (!src) throw new Error(`no source for ${target}`)
      await claude('adding the marketplace', ['marketplace', 'add', src])
    } else await claude('updating the marketplace', ['marketplace', 'update', target])
    const installed = JSON.parse(String(await $.fs.read(`${at.config}/plugins/installed_plugins.json`).catch(() => '{}')))
    if (!(installed?.plugins ?? installed)?.[id]) await claude('installing', ['install', id])
    // This copy's settings for the other one to take at its start (its own store is empty).
    const kept: Record<string, unknown> = {}
    for (const k of await $.store.keys().catch(() => [] as string[])) if (/^(settings:|debug$)/.test(k)) kept[k] = await $.store.get(k)
    const store = handoffStore(kept, BASE, ORG)
    await $.fs.write(await handoffPath($), JSON.stringify({ from, to: id, at: Date.now(), pane: BASE.sessionPane, store }))
    await claude('enabling', ['enable', id])
    // Said before this copy is disabled: the engine may set this module aside once its own plugin is off. A desktop
    // session refuses a mod's own reload, so /reload-plugins goes into the prompt box for one Enter (a mod cannot reload
    // itself there; this is the nearest).
    await askReload($, `on ${to}`)
    await claude('disabling this copy', ['disable', from])
  } catch (err: any) {
    toast($, `Channel switch stopped, still on ${channelOf(at)}: ${String(err?.message ?? err).slice(0, 160)}`)
  } finally {
    switching = false
  }
}

// At start: settings another channel's copy handed over to this one (once, within a day), and the pane switched on
// when it was on there (this copy's own option starts off, which would keep its hooks idle).
export async function takeHandoff($: any) {
  const at = installOf(String($.plugin.root ?? ''))
  if (!at) return
  const path = await handoffPath($)
  let h: any
  try {
    h = JSON.parse(String(await $.fs.read(path)))
  } catch {
    return
  }
  if (!h || h.to !== `${at.plugin}@${at.marketplace}` || Date.now() - Number(h.at ?? 0) > 86_400_000) return
  await $.fs.write(path, JSON.stringify({ taken: h.to, at: Date.now() })).catch(() => {})
  for (const [k, v] of Object.entries(h.store ?? {})) await $.store.set(k, v).catch(() => {})
  await loadOpts($)
  if (h.pane && !BASE.sessionPane) await setOpt($, 'sessionPane', true)
}

// What the other copy takes: this copy's store, with the shared options (userConfig: /config, the plugin's options
// dialog) under each account's own. Those options belong to this copy alone; the other starts with its own, all off,
// so without them a switch lost every setting made there.
export function handoffStore(kept: Record<string, unknown>, base: Opts, org: string): Record<string, unknown> {
  const out: Record<string, unknown> = { ...kept }
  const mine = `settings:account:${org || 'default'}`
  for (const k of new Set([...Object.keys(kept).filter(k => k.startsWith('settings:account:')), mine])) out[k] = { ...base, ...((kept[k] as object) ?? {}) }
  return out
}
