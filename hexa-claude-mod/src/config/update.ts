import { run } from '../engine/io'
import { firstLine } from '../shared/text'
import { updateLive } from '../engine/state'
import { VERSION, newerThan } from '../engine/version'
import { OPT } from '../account/settings'
import { installOf } from '../shared/install'
import { say } from '../ui/avatar'
import type { Install } from '../shared/install'
import { settleUpdate } from '../shared/update-flow'
export { installOf } from '../shared/install'

// Updates for an installed Hexa (<config>/plugins/cache/<marketplace>/<plugin>/<version>): every UPDATE_MS and on ↻ its
// marketplace is updated in that config folder and the version it offers read; a newer one shows "Hexa X is out ·
// update" in the Now card, or, with "Update automatically", goes in at once and is never offered (shared/update-flow.ts
// says what each state reads). A folder-loaded Hexa has `checkNewer`.

// Every half hour (six hours let a release go unseen for most of a day); the check is a local
// git fetch of the marketplace.
const UPDATE_MS = 30 * 60_000
let UPDATE = ''
let updating = false
// The version this load put in already (it runs after /reload-plugins): not put in again every UPDATE_MS.
let installed = ''
// A version whose install failed in this load: not tried again by itself, only by the line's "try again".
let failed = ''


// The version the marketplace's copy offers: its marketplace.json names the plugin's folder.
async function offered($: any, at: Install): Promise<string> {
  const base = `${at.config}/plugins/marketplaces/${at.marketplace}`
  try {
    const mk = JSON.parse(await $.fs.read(`${base}/.claude-plugin/marketplace.json`))
    const src = String(mk.plugins?.find((p: any) => p.name === at.plugin)?.source ?? './')
    const dir = src.replace(/^\.\/?/, '').replace(/\/$/, '')
    const manifest = JSON.parse(await $.fs.read(`${base}/${dir ? `${dir}/` : ''}.claude-plugin/plugin.json`))
    return String(manifest.version ?? '')
  } catch {
    return ''
  }
}

let checkedAt = 0
export async function checkUpdate($: any, force = false) {
  if (!VERSION || updating || (!force && Date.now() - checkedAt < UPDATE_MS)) return
  checkedAt = Date.now()
  const at = installOf(String($.plugin.root ?? ''))
  if (!at) return
  const env = { CLAUDE_CONFIG_DIR: at.config }
  await run($, ['claude', 'plugin', 'marketplace', 'update', at.marketplace], 120_000, env)
  const v = await offered($, at)
  const next = v && newerThan(v, VERSION) ? v : ''
  const prev = UPDATE
  UPDATE = next
  await settleUpdate(next, prev, installed, OPT.autoUpdate, {
    write: () => updateLive($, l => ({ ...l, update: UPDATE, updating })),
    // offered: said once per version in green (with her speech on); the Now card's line stays
    offer: v => say($, `Hexa ${v} is out`, 'a press updates it', 'green'),
    install: () => applyUpdate($),
  }, failed)
}

// /reload-plugins into the prompt box, after any draft, for the person's Enter; a toast says so.
export async function askReload($: any, version: string) {
  const r = await $.prompt.fill({ text: '/reload-plugins', mode: 'append' }).catch(() => null)
  try {
    const what = version.startsWith('on ') ? `Hexa is ${version} now` : `Hexa ${version} is ready`
    $.ui.toast(r?.isFilled ? `${what}: press Enter to reload` : `${what}: run /reload-plugins`)
  } catch {}
  // She says it as well, and a press on what she says copies the command.
  try {
    await say($, `${version.startsWith('on ') ? `Hexa is ${version}` : `Hexa ${version} installed`}`, r?.isFilled ? 'press Enter to reload · a press copies /reload-plugins' : 'run /reload-plugins · a press copies it', 'green', 0, '/reload-plugins')
  } catch {}
}

// Puts the new version in for this config folder; /reload-plugins (the person's) then runs it.
export async function applyUpdate($: any) {
  const at = installOf(String($.plugin.root ?? ''))
  if (!at || updating) return
  const toast = (text: string) => {
    try {
      $.ui.toast(text)
    } catch {}
  }
  updating = true
  // Its step in the Now card's line: installing, then installed (with /reload-plugins in the prompt box) or why
  // it failed.
  const step = (s: string) => updateLive($, l => ({ ...l, update: UPDATE, updating, updateStep: s }))
  await step('installing')
  try {
    const ran = await run($, ['claude', 'plugin', 'update', `${at.plugin}@${at.marketplace}`], 180_000, { CLAUDE_CONFIG_DIR: at.config })
    if (ran.exitCode !== 0) {
      const why = firstLine(ran.stderr || ran.stdout).slice(0, 140)
      failed = UPDATE
      await step(`failed: ${why}`)
      toast(`Hexa update failed: ${why}`)
      return
    }
    // Hexa never runs /reload-plugins itself in a desktop session (the engine refuses a mod's reload there and writes
    // every refused try into the chat): it puts the command into the prompt box, and the person's Enter runs it.
    installed = UPDATE
    await step('installed')
    await askReload($, UPDATE)
  } finally {
    updating = false
    await updateLive($, l => ({ ...l, update: UPDATE, updating })).catch(() => {})
  }
}
