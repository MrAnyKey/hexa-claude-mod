import { readTail } from '../engine/io'
import { readFocus, updateFocus } from '../engine/state'
import { lastTitle } from '../shared/transcript'

// The session's title: the app's, its transcript's last custom-title line (at start, then every 30 s from the tick).
// Apart from session.ts so the poller need not import the session's start.

const TITLE_TAIL = 1024 * 1024
let seenSize = 0

export async function noteTitleFromTranscript($: any, given?: any) {
  const info = given !== undefined ? given : await $.session.info().catch(() => null)
  if (!info?.transcriptPath) return
  // Only when the transcript grew since the last look (1 MiB read every TITLE_MS adds up over a day).
  const size = (await $.fs.stat(info.transcriptPath).catch(() => null))?.size ?? 0
  if (size && size === seenSize) return
  seenSize = size
  const title = lastTitle(await readTail($, info.transcriptPath, TITLE_TAIL))
  if (title && title !== (await readFocus($)).title) await updateFocus($, f => ({ ...f, title, at: Date.now() })).catch(() => {})
}
