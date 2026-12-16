import { avatarName, loadPet, noteArtName, showPet } from '../ui/avatar'
import { PANE_NATIVE } from '../shared/constants'
import { updateLive, updateSpeak } from '../engine/state'
import { installOf } from '../shared/install'

// Settings: the plugin's userConfig is shared by every Claude reading this config folder (two desktop
// accounts included), so each account keeps its own choices over it, by the session's organisation.
export type Opts = { sessionPane: boolean; showAvatar: boolean; avatarSpeech: boolean; progressBand: boolean; paneButton: boolean; autoUpdate: boolean; nerdFont: boolean; cliAvatar: string; paneTheme: string; avatarArt: string; hideMeetingTitles: string; layoutChoice: string }

export const BASE: Opts = { sessionPane: false, showAvatar: false, avatarSpeech: true, progressBand: false, paneButton: false, autoUpdate: false, nerdFont: false, cliAvatar: 'auto', paneTheme: '', avatarArt: '', hideMeetingTitles: 'meetings', layoutChoice: 'custom' }

// Whether the pane runs in this session: its hooks are registered, but this account may have it off.
export let RUNNING = false

export let ORG = ''

const acctKey = (org: string) => `settings:account:${org || 'default'}`

export async function loadOpts($: any) {
  ORG = (await $.env.get('CLAUDE_CODE_ORGANIZATION_UUID').catch(() => undefined)) || ''
  const acct = ((await $.store.get(acctKey(ORG)).catch(() => undefined)) ?? {}) as Partial<Opts>
  const all = { ...BASE, ...acct }
  Object.assign(OPT, { showAvatar: all.showAvatar === true, avatarSpeech: all.avatarSpeech !== false, progressBand: all.progressBand === true, paneButton: all.paneButton === true, autoUpdate: all.autoUpdate === true, nerdFont: all.nerdFont === true, cliAvatar: CLI_AVATAR.includes(all.cliAvatar) ? all.cliAvatar : 'auto', paneTheme: typeof all.paneTheme === 'string' ? all.paneTheme : '', avatarArt: typeof all.avatarArt === 'string' ? all.avatarArt : '', hideMeetingTitles: HIDE_TITLES.includes(all.hideMeetingTitles) ? all.hideMeetingTitles : 'meetings', layoutChoice: all.layoutChoice === 'default' ? 'default' : 'custom' })
  RUNNING = BASE.sessionPane && all.sessionPane !== false
}

// The plugin's own userConfig row, as the /config menu would set it (the module reloads with it).
async function setGlobal($: any, field: string, value: boolean | string) {
  const row = ownConfigRow(await $.config.list(), String($.plugin.root ?? ''), field)
  if (row) await $.config.set({ key: row.key, value })
}

export async function setOpt($: any, field: keyof Opts, value: boolean | string) {
  const key = acctKey(ORG)
  const cur = ((await $.store.get(key).catch(() => undefined)) ?? {}) as Partial<Opts>
  await $.store.set(key, { ...cur, [field]: value })
  // The hooks load only while the shared switch is on, so turning the pane on anywhere turns that on too.
  if (field === 'sessionPane' && value === true && !BASE.sessionPane) return setGlobal($, 'sessionPane', true)
  await loadOpts($)
  if (field === 'sessionPane' && !RUNNING) await $.ui.close({ id: PANE_NATIVE }).catch(() => {})
  if (field === 'avatarArt') await noteArtName($)
  if ((field === 'showAvatar' && value === true) || (field === 'avatarArt' && OPT.showAvatar)) await showPet($)
  // with Anime extras off too: the art's name is what a later greeting says
  else if (field === 'avatarArt') await loadPet($)
  if (field === 'showAvatar' && value === true) await registerSay($).catch(() => {})
  // another art: it greets by its own name, so no greeting of the one before (Hexa's name) stays beside it
  if (field === 'avatarArt' && OPT.showAvatar) {
    const name = avatarName()
    await updateSpeak($, () => ({ text: name ? `hi, I'm ${name}` : 'hi', sub: 'I keep an eye on this session with you', tone: 'gold', at: Date.now() }))
  }
  await updateLive($, l => ({ ...l, opts: { ...OPT, sessionPane: RUNNING } }))
}

// /hexa-say, listed while the avatar is on: at start, or when she is switched on later.
export async function registerSay($: any) {
  await $.command.register({ name: 'hexa-say', description: 'Make the avatar say a line', argumentHint: 'prod | read | ask | <text>' })
}

export { CLI_AVATAR, OPT } from '../shared/opts'
import { CLI_AVATAR, HIDE_TITLES, OPT } from '../shared/opts'

// This copy's own /config row (`hexa@hexa-dev.<field>`): while a channel switch has both copies on, the other one's is
// listed too. A Hexa loaded from a folder has no install to name its row: the first row of Hexa's for the field.
export function ownConfigRow(rows: { key: string }[], root: string, field: string): { key: string } | undefined {
  const at = installOf(root)
  const own = at ? `${at.plugin}@${at.marketplace}.${field}` : ''
  return rows.find(r => r.key === own) ?? rows.find(r => r.key.startsWith('hexa') && r.key.endsWith(`.${field}`))
}
