// What each release changed, for What's new (world/tour/tour.ts): one entry per release note, by release;
// `unreleased` is what the next one carries (a dev build shows it). Every entry names the tour screen that shows it
// (`scene`, scenes.ts) and what to highlight there (`mark`), so the pane moves with each. Titles name Hexa's parts as
// Hexa's ("Hexa's Jira card"), never as the service itself. A release's New, Changed and Fixed entries each get one
// here, with a new screen when none shows it.

export type ChangeKind = 'new' | 'changed' | 'fixed'
export type Change = { kind: ChangeKind; title: string; scene: string; mark: string }

export const CHANGES: Record<string, Change[]> = {
  // The next release's: a stable release names it by its version (release/set-version.py), as CHANGELOG's Unreleased.
  unreleased: [
    { kind: 'new', title: 'A tour of Hexa: More → Hexa → Take the tour opens a new session where Hexa shows you each of her cards on made-up data, one at a time, highlighting it; you pick the language and go on with Next.', scene: 'hexa', mark: 'feedback' },
    { kind: 'new', title: 'What\'s new after an update: Hexa\'s Now card says "Now on Hexa X · what\'s new" for a day and she says "Hexa X is here"; a press walks you through what that version changed.', scene: 'whats-new', mark: 'now-whats' },
    { kind: 'changed', title: 'Hexa\'s card in More (Feedback before) is the last one, with Take the tour and What\'s new above the bug and feature links.', scene: 'hexa', mark: 'feedback' },
    { kind: 'changed', title: 'To move one of Hexa\'s cards, ask Claude with "Hexa" in the words ("in Hexa, move the Jira card to More"): without it Claude does not know you mean the pane.', scene: 'settings', mark: 'settings' },
    { kind: 'fixed', title: 'Hexa\'s updates say one thing at a time: with Update automatically on she no longer offers what she is already putting in, and a new version is said once.', scene: 'update', mark: 'now-upd' },
    { kind: 'fixed', title: 'In Hexa\'s Now card the update line, its press and a meeting\'s Join sit on the line of their text.', scene: 'meetings', mark: 'now-next' },
  ],
  '0.27.0': [
    { kind: 'new', title: 'Hexa\'s layouts: Settings → Layout in the Hexa pane reads Default, or Default | Custom once you have a layout of your own. To move one of Hexa\'s cards, ask Claude in the chat and name Hexa, or it will not know you mean the pane: "in Hexa, move the Jira card to the More tab".', scene: 'settings', mark: 'settings' },
    { kind: 'new', title: 'Hexa\'s Now card: while a meeting runs, the one after it too, so you know where to go next.', scene: 'meetings', mark: 'now-after' },
    { kind: 'new', title: 'Hexa reads GitLab through its MCP server too; a merge request Hexa cannot read says why (why ›).', scene: 'mrs', mark: 'mrs' },
    { kind: 'new', title: 'Hexa\'s Meetings card: the meetings the session opened, with their documents and Join.', scene: 'meetings', mark: 'meetings' },
    { kind: 'new', title: 'Hexa\'s Docs card: the Google documents the session read and edited, by Drive folder.', scene: 'docs', mark: 'docs' },
    { kind: 'fixed', title: 'Hexa\'s Slack and Links rows name channels, direct messages and pages right.', scene: 'links', mark: 'links' },
    { kind: 'fixed', title: 'Switching Hexa\'s channel (Settings → Channel) keeps what was set in /config.', scene: 'settings', mark: 'settings' },
    { kind: 'fixed', title: 'A long tab of the Hexa pane scrolls to its end and no longer creeps up by itself.', scene: 'mrs', mark: 'mrs' },
    { kind: 'fixed', title: 'Your own Hexa extensions load again.', scene: 'status', mark: 'status' },
    { kind: 'fixed', title: 'Hexa\'s Status card calls a connector down only when its connection is.', scene: 'status', mark: 'status' },
    { kind: 'fixed', title: 'Reading the limits for Hexa\'s tiles leaves no stray sessions behind.', scene: 'now', mark: 'now' },
  ],
}
