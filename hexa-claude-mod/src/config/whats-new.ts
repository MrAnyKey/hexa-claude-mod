import { updateLive } from '../engine/state'
import { VERSION, newerThan } from '../engine/version'

// What's new after an update: a load into a version newer than the one this account last ran shows "Now on Hexa X ·
// what's new" in the Now card, a link to that version's release notes (shared/report.ts `notesUrl`), for a day or
// until its × closes it (the link only opens the notes). A first install shows nothing; the version before is kept
// only to tell that an update happened.

const SEEN = 'whatsnew:seen'
export const WHATS_NEW_MS = 24 * 60 * 60_000
export type Seen = { version: string; whatsNew?: { from: string; to: string; at: number }; done?: boolean }

// What a load of `version` makes of what the account last ran: the record to keep, and the line to offer.
export function seenAt(seen: Seen, version: string, now: number): { next: Seen; offer?: { from: string; to: string; at: number } } {
  const next: Seen = !seen.version ? { version } : newerThan(version, seen.version) ? { version, whatsNew: { from: seen.version, to: version, at: now } } : seen
  const w = next.whatsNew
  return { next, offer: w && !next.done && now - w.at < WHATS_NEW_MS ? w : undefined }
}

export async function noteVersion($: any, now = Date.now(), version = VERSION) {
  if (!version) return
  const seen = ((await $.store.get(SEEN).catch(() => undefined)) ?? {}) as Seen
  const { next, offer } = seenAt(seen, version, now)
  if (next !== seen) await $.store.set(SEEN, next).catch(() => {})
  await updateLive($, l => (l.whatsNew === offer || (!l.whatsNew && !offer) ? l : { ...l, whatsNew: offer }))
}

// Closed by ×: the line goes, for every session of the account.
export async function doneWhatsNew($: any) {
  const seen = ((await $.store.get(SEEN).catch(() => undefined)) ?? {}) as Seen
  await $.store.set(SEEN, { ...seen, done: true }).catch(() => {})
  await updateLive($, l => ({ ...l, whatsNew: undefined }))
}
