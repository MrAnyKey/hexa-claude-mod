// What an update says, state by state: one line in the Now card and one word for its press, the same word on her
// words about it. Pure, so a test reads every state as the person will.

export type UpdateState = { newer: string; update: string; updating: boolean; step: string }
export type UpdatePress = 'update' | 'reload' | 'try again'
export type UpdateLine = { key: string; text: string; tone: 'success' | 'warning' | 'inactive'; press?: UpdatePress; spin?: boolean }

// The line under the tiles, or null when nothing is going on. A version Hexa put in itself stays "installed" even
// once the newer-on-disk check sees it too: it is not news a second time.
export function updateLine(s: UpdateState): UpdateLine | null {
  const own = s.update && (!s.newer || s.newer === s.update)
  if (s.update && s.updating) return { key: 'now-upd', text: `Updating Hexa to ${s.update}…`, tone: 'inactive', spin: true }
  if (own && s.step === 'installed') return { key: 'now-upd', text: `Hexa ${s.update} installed`, tone: 'success', press: 'reload' }
  if (own && s.step.startsWith('failed')) return { key: 'now-upd', text: `Hexa ${s.update} failed · ${s.step.slice(8, 80)}`, tone: 'warning', press: 'try again' }
  if (s.newer) return { key: 'now-new', text: `Hexa ${s.newer} is ready`, tone: 'success', press: 'reload' }
  if (s.update) return { key: 'now-upd', text: `Hexa ${s.update} is out`, tone: 'success', press: 'update' }
  return null
}

// What a marketplace check does with a newer version: offer it (and say so) only when it will not go in by itself.
export function onNewVersion(auto: boolean): { offer: boolean; install: boolean } {
  return auto ? { offer: false, install: true } : { offer: true, install: false }
}

// Whether a version newly found on disk is worth saying: not the one this Hexa installed itself.
export function sayReady(found: string, s: Pick<UpdateState, 'update' | 'step'>): boolean {
  return !!found && !(found === s.update && s.step === 'installed')
}

// The press on her words about a version, the same as the line's; '' for words that are not about one.
export function sayPressOf(text: string, s: UpdateState): UpdatePress | '' {
  const m = /^Hexa (\S+) is (out|ready)$/.exec(text)
  if (!m) return ''
  const line = updateLine(s)
  return line && line.text.includes(m[1]!) && line.press ? line.press : ''
}

// What a marketplace check does with what it found (config/update.ts runs it, a test runs it with fakes): a version
// newly found is written to the line and offered only when it will not go in by itself; one that goes in by itself is
// installed, its line written by the install. `prev` is what the last check found, `installed` what this load put in.
export type UpdateSteps = { write: (v: string) => Promise<unknown>; offer: (v: string) => Promise<unknown>; install: (v: string) => Promise<unknown> }
// `failed`: a version whose install failed in this load: not tried again by itself (it would cover the reason with a
// spinner every half hour); "try again" on the line does.
export async function settleUpdate(next: string, prev: string, installed: string, auto: boolean, steps: UpdateSteps, failed = '') {
  const how = onNewVersion(auto)
  if (next !== prev) {
    if (!(next && how.install && next !== installed && next !== failed)) await steps.write(next)
    if (next && how.offer) await steps.offer(next)
  }
  if (next && next !== installed && next !== failed && how.install) await steps.install(next)
}

// Her words for a version found on disk (session/poller.ts), or null for one this Hexa installed itself.
export function readyWords(found: string, s: Pick<UpdateState, 'update' | 'step'>): { text: string; sub: string } | null {
  return sayReady(found, s) ? { text: `Hexa ${found} is ready`, sub: 'a press reloads it' } : null
}
