// Every card a tab can hold: its id (in the layout file, the chat's layout tool, the render) and what it is. A leaf, so
// the layout's parser can know the ids without importing the cards; how each one draws and what it says on its tab is
// in cards.tsx, which must name every id here (its type says so).
export const CARD_LIST = {
  agents: 'subagents and the sessions this one started',
  pipeline: 'Work in progress: commits, MRs, pipelines, deploys',
  creative: 'Creative apps: Blender, Resolve, renders',
  mrs: 'Merge requests',
  jira: 'Jira tickets',
  slack: 'Slack threads',
  meetings: 'Meetings: today\'s meetings (Google Calendar) and the ones the session touched',
  docs: 'Docs: the documents the session read or edited (Google Docs, Sheets, Slides, Drive)',
  usage: 'Usage: cost, cache, tokens',
  links: 'Links',
  status: 'Status: connectors and CLI logins',
  feedback: 'Hexa: a tour of the pane, what changed, and feedback (a bug or a feature)',
  settings: 'Settings',
} as const

export type CardId = keyof typeof CARD_LIST
export const isCardId = (id: string): id is CardId => id in CARD_LIST
