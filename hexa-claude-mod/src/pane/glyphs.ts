// The terminal's icons, one cell each, by the name a picture carries on the desktop (its alt, or a logo's kind).
// Plain: shapes every monospaced font has, only where a mark helps reading a row. Nerd Font: the icon fonts' codes,
// the same in every patched font (Meslo, Cascadia, JetBrains Mono...), taken from the long-standing Font Awesome,
// Octicons and Devicons ranges so older patched fonts have them too.
export type Glyph = { ch: string; color: string }

const g = (ch: string, color = 'inactive'): Glyph => ({ ch, color })
const nf = (code: number, color = 'inactive'): Glyph => ({ ch: String.fromCharCode(code), color })

const JIRA_PLAIN: Record<string, Glyph> = { bug: g('●', 'error'), story: g('■', 'success'), task: g('■', 'suggestion'), epic: g('◆', 'merged'), subtask: g('□') }
const JIRA_NERD: Record<string, Glyph> = { bug: nf(0xf188, 'error'), story: nf(0xf02e, 'success'), task: nf(0xf14a, 'suggestion'), epic: nf(0xf0e7, 'merged'), subtask: nf(0xf14a) }

const PLAIN: Record<string, Glyph> = {
  link: g('↗'),
  ask: g('›'),
  calculating: g('●', 'suggestion'),
  update: g('↑', 'success'),
  dm: g('@'),
  thread: g('#'),
  message: g('#'),
  channel: g('#'),
}

const NERD: Record<string, Glyph> = {
  ...PLAIN,
  link: nf(0xf0c1),
  links: nf(0xf0c1),
  ask: nf(0xf075),
  update: nf(0xf062, 'success'),
  dm: nf(0xf198),
  thread: nf(0xf198),
  message: nf(0xf198),
  channel: nf(0xf198),
  subagents: nf(0xf477),
  'child session': nf(0xf489),
  settings: nf(0xf013),
  'merge requests': nf(0xf407),
  'merge request': nf(0xf407),
  'merged request': nf(0xf407, 'merged'),
  repository: nf(0xf401),
  pipeline: nf(0xf0e7),
  feedback: nf(0xf075),
  'creative apps': nf(0xf008),
  GitLab: nf(0xf296, '#FC6D26'),
  GitHub: nf(0xf09b),
  Git: nf(0xf1d3, '#F05032'),
  Bitbucket: nf(0xf171, '#2684FF'),
  documents: nf(0xf15c),
  'Google Doc': nf(0xf15c, '#4285F4'),
  'Google Sheet': nf(0xf1c3, '#0F9D58'),
  'Google Slides': nf(0xf1c4, '#E39E00'),
  'Google Form': nf(0xf15c, '#7248B9'),
  'Google Drive': nf(0xf15b),
  'Google Folder': nf(0xf07b),
  Slack: nf(0xf198, '#E01E5A'),
  Jira: nf(0xe75c, '#2684FF'),
  Atlassian: nf(0xe75c, '#2684FF'),
  Confluence: nf(0xf02d, '#2684FF'),
  AWS: nf(0xe7ad, '#FF9900'),
  Datadog: nf(0xf437, '#7C4DDB'),
  ArgoCD: nf(0xf427, '#EF7B4D'),
  Python: nf(0xe73c, '#3776AB'),
  Node: nf(0xe718, '#5FA04E'),
  Sentry: nf(0xf188, '#7C4DDB'),
  Blender: nf(0xf008, '#E87D0D'),
  Resolve: nf(0xf008),
  Creative: nf(0xf008),
  Chrome: nf(0xf268, '#4285F4'),
  Terminal: nf(0xf489),
}

const jiraKey = (name: string) => (/sub/i.test(name) ? 'subtask' : /epic/i.test(name) ? 'epic' : /bug|defect|incident/i.test(name) ? 'bug' : /story/i.test(name) ? 'story' : /task|chore/i.test(name) ? 'task' : '')

// The glyph for a picture's name, or null where the terminal draws none.
export function glyphOf(name: string, nerd: boolean): Glyph | null {
  const set = nerd ? NERD : PLAIN
  if (set[name]) return set[name]!
  const j = jiraKey(name)
  return j && /^(bug|defect|incident|story|task|chore|epic|sub-?task|issue)/i.test(name) ? (nerd ? JIRA_NERD : JIRA_PLAIN)[j] ?? null : null
}
