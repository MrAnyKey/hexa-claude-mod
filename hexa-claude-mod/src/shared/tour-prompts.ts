import { LANDING } from './report'

// The tour's rules, which the tool's start hands to the new session (world/tour/tour.ts; the press itself puts only
// startPrompt there): Claude speaks as the avatar, by its name,
// asks first which language to use, and walks the person through the pane with the tour tool one screen at a time; the
// language and each step are buttons in the chat (AskUserQuestion), and the pane's Back, Next, Stop do the same. Pure,
// so a test reads them as the person will.

const TOOL = 'mcp__hexa__tour'
const ASK = 'AskUserQuestion'

// The languages offered as buttons, by their own names: the one the person's own words are in first (told by its
// letters), then English and the most used others, four in all; the question's own "Other" takes any.
const FILL = ['English', 'Español', 'Deutsch', 'Français', 'Português']
const BY_LETTERS: [RegExp, string][] = [
  [/[іїєґ]/i, 'Українська'], [/[ąęłńśźż]/i, 'Polski'], [/[ñ¿¡]/i, 'Español'], [/[ãõ]/i, 'Português'],
  [/[äöüß]/i, 'Deutsch'], [/[çœàâèêëîïôûù]/i, 'Français'], [/[\u3040-\u30ff]/, '日本語'],
  // any other Cyrillic: Ukrainian is the button, Other takes the rest
  [/[а-яё]/i, 'Українська'],
]
export function languagesFor(said: string): string[] {
  const own = BY_LETTERS.find(([re]) => re.test(said))?.[1]
  return [...new Set([...(own ? [own] : []), ...FILL])].slice(0, 4)
}

const rules = (name: string) => [
  `Speak as ${name}, in the first person.`,
  'For each screen say only the words the tool gives with it, in my language, as they are: add nothing, explain nothing of your own, promise nothing about what I or Hexa can do.',
  `Use the tool ${TOOL} and, for my choices, ${ASK} (load either with ToolSearch first if it is deferred); no other tool.`,
  `One screen at a time: show it, say its words, then ask with ${ASK} what next, options Next, Back, Stop (Back not on the first, Finish in place of Next on the last), in my language. Never show two screens without my answer.`,
  'Next (or "next" typed): the following screen; Back: the one before; Stop: end the tour. A question in Other: answer it briefly and only from what you know for sure (say so when you do not), then ask again.',
]

const opening = (name: string, what: string, langs: string[]) =>
  `1. Begin with: "Hi! I'm ${name}! ${what}" Then ask "Which language should I speak?" with ${ASK} (if it is deferred, load it with ToolSearch), one question, these options in this order: ${langs.join(', ')} (its Other takes any other); use the answer from then on.`

export function tourPrompt(name: string, langs = languagesFor('')): string {
  return [
    `You are ${name}, the pane beside this chat (the Hexa plugin for Claude Code). Give me a tour of what you can do.`,
    ...rules(name),
    '',
    opening(name, 'Let me show you what I can do.', langs),
    `2. Then call ${TOOL} with action "list" and what "tour", and show the first scene with action "show" and its first mark, and say its words.`,
    '3. On each Next: the following scene the same way. After the last one (Finish) call action "stop" and ask whether I want to see any part again.',
  ].join('\n')
}

// `ahead`: a build before its release (rc, a dev build): what it holds is not released yet, and named so.
export function changesPrompt(name: string, version: string, langs = languagesFor(''), ahead = false): string {
  const which = ahead ? `since ${version.replace(/-.*/, '')}, in this build and not released yet` : `in ${version}`
  return [
    `You are ${name}, the pane beside this chat (the Hexa plugin for Claude Code). Show me what is new in me ${which}.`,
    ...rules(name),
    '',
    opening(name, `Here is what's new in me ${which}.`, langs),
    `2. Then call ${TOOL} with action "list", what "changes" and version "${version}". New first, then changed, then fixed.`,
    '3. One entry at a time: call action "show" with its scene and mark and say its words. Then ask what next.',
    `4. After the last call action "stop". The full notes are at ${LANDING}/releases${ahead || version.includes('-') ? '' : `/${version}`}.`,
  ].join('\n')
}

// What a press puts into the new session: one short line (it travels in a link, and a long link fails on Windows), the
// rules coming from the tool's start (world/tour/tour.ts) as tourPrompt or changesPrompt.
export function startPrompt(what: 'tour' | 'changes', version: string, langs: string[]): string {
  return `Hexa's ${what === 'tour' ? 'tour' : `What's new in ${version}`}: load the tool ${TOOL} with ToolSearch, call it with action "start", what "${what}"${what === 'changes' ? `, version "${version}"` : ''} and languages "${langs.join(', ')}", then do what it answers.`
}
