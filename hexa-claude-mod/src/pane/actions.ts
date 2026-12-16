import { WAKE_S, avatarName, markEntrance } from '../ui/avatar'
import { readLive, updateLive, updateMood, updateSpeak } from '../engine/state'
import { DEFAULT_LAYOUT, isDefault, readLayout, writeLayout } from '../config/layout'
import { OPT } from '../shared/opts'
import { traceLine } from './memo'
import { run } from '../engine/io'
import { isWebAddress, isWindows, openArgs } from '../shared/urls'
import { askReload } from '../config/update'

// What a press in the pane does, where it needs `$`: function declarations the render's own closures call (cx.act in
// pane/context.tsx), so no card is handed `$` and the cards can sit in one table (pane/cards.tsx).

export function toast($: any, text: string) {
  try {
    $.ui.toast(text)
  } catch {}
}

// /reload-plugins from the pane, saying how it went: the command answers in text (its reload, or why it can't run,
// such as over a remote connection), which a press would otherwise swallow.
// Where the engine refuses a mod's reload (a desktop session), the command goes into the prompt box for the person's
// Enter instead.
export function reloadMod($: any, version = '') {
  Promise.resolve()
    .then(() => $.command.run({ command: 'reload-plugins' }))
    .then((r: any) => (r?.text && !/^Reloaded/i.test(String(r.text)) ? askReload($, version) : undefined))
    .catch(() => askReload($, version))
}

// "Ask Claude ›" on a hint: the prompt goes into the prompt box, after any draft (the desktop cannot show Hexa the draft,
// so it is never replaced), and onto the clipboard, to paste into a new session. Nothing is sent: the person reads it
// and presses Enter. The row says so for a few seconds (live.handed).
export async function askClaude($: any, key: string, title: string, text: string, surface?: string) {
  let filled = false
  let how = ''
  try {
    const r = await $.prompt.fill({ text, mode: 'append' })
    filled = !!r?.isFilled
    how = `fill ${JSON.stringify({ isFilled: r?.isFilled, refusal: r?.refusal, draft: typeof r?.text === 'string' ? r.text.length : r?.box?.text?.length })}`
  } catch (err: any) {
    how = `fill threw ${String(err?.message ?? err).slice(0, 120)}`
  }
  let copied = false
  try {
    const c = await $.ui.copy({ text, surface })
    copied = !!c?.isCopied
    how += ` · copy ${JSON.stringify(c)}`
  } catch (err: any) {
    how += ` · copy threw ${String(err?.message ?? err).slice(0, 120)}`
  }
  // In the debug trace: what the prompt box and the clipboard answered (the desktop's box is the one to watch).
  traceLine(`ask ${key} · ${how}`)
  toast($, filled
    ? `The prompt for "${title}" is in the prompt box: read it, then Enter.${copied ? ' Also copied, to paste into a new session.' : ''}`
    : copied ? `Copied the prompt for "${title}": paste it into the chat or a new session.` : `Could not hand "${title}" over: the prompt box and the clipboard both refused.`)
  await updateLive($, l => ({ ...l, handed: { key, at: Date.now() } }))
}

// A press on what she says copies its command, to the clipboard of the surface pressed.
export async function copyText($: any, text: string, surface?: string) {
  const c = await $.ui.copy({ text, surface }).catch(() => null)
  toast($, c?.isCopied ? `Copied ${text}` : `Could not copy ${text}`)
}

// A helper's title pressed: a subagent's transcript into the main view, as the tasks list switches to it. The
// engine answers only the person's own press; a refusal is toasted with its reason.
export async function openAgent($: any, agentId: string, title: string) {
  try {
    const r = await $.ui.view({ agentId })
    traceLine(`open agent ${agentId} · ${JSON.stringify(r ?? {})}`)
    if (r?.deny) toast($, `Could not open "${title}": ${r.deny}`)
  } catch (err: any) {
    toast($, `Could not open "${title}": ${String(err?.message ?? err).slice(0, 120)}`)
  }
}

// A started session's title pressed: the desktop app opens a session from its deep link,
// `claude://claude.ai/epitaxy/<local id>`. A pane draws a Link for `https:` alone (any other scheme is plain text), so
// the press asks the system to open the address, as a browser would: `start` on Windows, `open` on macOS, `xdg-open`.
export async function openSession($: any, local: string, title: string) {
  const url = `claude://claude.ai/epitaxy/${local}`
  const win = /^[A-Za-z]:[\\/]/.test(String($.plugin.root ?? ''))
  const tries = win ? [['cmd', '/c', 'start', '', url]] : [['open', url], ['xdg-open', url]]
  for (const argv of tries) {
    const r = await run($, argv, 10_000).catch((err: unknown) => ({ exitCode: -1, stderr: String((err as Error)?.message ?? err) }))
    traceLine(`open session ${local} · ${argv[0]} · ${r.exitCode}`)
    if (r.exitCode === 0) return
  }
  toast($, `Could not open "${title}"`)
}

// A link pressed on the terminal: the system opens it, as a hyperlink would where the terminal draws one (a terminal
// that does not prints the address after the label). Only an http(s) address with no spaces or quotes, and handed to
// the opener as one argument with no shell (`rundll32` on Windows: `start` would read an `&` as a new command).
export async function openUrl($: any, url: string) {
  if (!isWebAddress(url)) return toast($, 'Not a web address')
  // Windows by its own variable (a UNC or /c/... plugin path hides the drive letter), or by a drive-letter path
  const os = String((await Promise.resolve().then(() => $.env.get('OS')).catch(() => '')) || '')
  const tries = openArgs(url, isWindows(os, String($.plugin.root ?? '')))
  for (const argv of tries) {
    const r = await run($, argv, 10_000).catch((err: unknown) => ({ exitCode: -1, stderr: String((err as Error)?.message ?? err) }))
    if (r.exitCode === 0) return
  }
  toast($, 'Could not open the link')
}

// Switching her on: she plays her entrance and greets once she wakes, into "listening", not the mood from before.
export async function greet($: any) {
  if (OPT.showAvatar) return
  markEntrance()
  await updateSpeak($, () => ({ text: avatarName() ? `hi, I'm ${avatarName()}` : 'hi', sub: 'I keep an eye on this session with you', tone: 'gold', at: Date.now() + WAKE_S * 1000 + 1500 }))
  await updateMood($, () => ({ state: 'listening', at: Date.now() + WAKE_S * 1000 }))
}

// A confirm button stands for five seconds; once they are over it goes back, as nothing else redraws the pane then.
const ASK_MS = 5000
function endAsk($: any, clear: (l: any) => any) {
  $.clock.sleep(ASK_MS + 100).then(() => updateLive($, clear)).catch(() => {})
}

// Settings → Reset: the person's own layout gives way to the default on a second press within five seconds.
export async function resetLayout($: any) {
  if (isDefault((await readLayout($)).layout)) return
  const lv = await readLive($)
  if (!(Date.now() - (lv.resetAskAt ?? 0) < ASK_MS)) {
    const at = Date.now()
    await updateLive($, l => ({ ...l, resetAskAt: at }))
    endAsk($, l => (l.resetAskAt === at ? { ...l, resetAskAt: undefined } : l))
    return
  }
  await writeLayout($, DEFAULT_LAYOUT)
  await updateLive($, l => ({ ...l, resetAskAt: undefined }))
}
// "Close pane?": a second press within 5 s turns the pane off (the Settings card reads live.closeAskAt).
export async function askClose($: any) {
  const at = Date.now()
  await updateLive($, l => ({ ...l, closeAskAt: at }))
  endAsk($, l => (l.closeAskAt === at ? { ...l, closeAskAt: 0 } : l))
}

