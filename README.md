<p align="center">
  <img src="docs/img/icon.png" width="160" height="160" alt="Hexa icon">
</p>

<h1 align="center">Hexa</h1>

<p align="center">
  <b>Everything this Claude Code session touches, on one screen, read-only.</b>
</p>

<p align="center">
  <a href="https://github.com/MrAnyKey/hexa-claude-mod/releases"><img src="https://img.shields.io/github/v/release/MrAnyKey/hexa-claude-mod?label=release&color=7c6cf0" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Claude_Code-%E2%89%A5_2.1.330-d97757" alt="Claude Code 2.1.330 or later">
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-FSL--1.1--MIT-3b82f6" alt="License: FSL-1.1-MIT"></a>
</p>

<p align="center">
  <img src="docs/img/now.webp" width="640" alt="The Hexa pane's Now card: the session's task, cost, 5-hour, weekly and monthly limits, the plan at step 4 of 6 and what you asked">
</p>

Hexa is a pane beside the Claude Code chat. While an agent works across your forge, tracker, chat and cloud, it keeps
one screen of what *this* session is doing: its plan and step, what it costs, the helpers it runs, the merge requests
and pipelines it works on, the tickets and links it uses, and a warning while it holds a prod role or runs something
risky. Nothing from other sessions, nothing it did not touch.

## Install

In Claude Code:

```
/plugin marketplace add MrAnyKey/hexa-claude-mod
/plugin install hexa@hexa
/hexa on
```

The pane is off until you turn it on. Channels, requirements and a
company-wide rollout: [docs/install.md](docs/install.md).

## A tour

<table>
  <tr>
    <td width="50%"><img src="docs/img/agents.webp" alt="Agents and sessions: helpers with their task, type and context; one done, one failed, a child session waiting for you"></td>
    <td width="50%"><img src="docs/img/wip.webp" alt="Work in progress: a commit's pipeline, an Atlantis plan, a bot thread to answer and a missing approval"></td>
  </tr>
  <tr>
    <td><b>Agents &amp; sessions</b> — every subagent and child session: its call now, its context, how it ended, who waits for you.</td>
    <td><b>Work in progress</b> — the commit or MR at hand, its pipeline as one strip, the failed job's reason, Atlantis, threads, approvals.</td>
  </tr>
  <tr>
    <td><img src="docs/img/mrs.webp" alt="Merge requests grouped into Needs fixing, Waiting for Atlantis apply, Waiting for approval and Ready to merge"></td>
    <td><img src="docs/img/danger.webp" alt="The title pill reads DANGER · force push while a git push --force runs"></td>
  </tr>
  <tr>
    <td><b>Merge requests</b> — every GitLab MR and GitHub PR the session touched, grouped by who acts next.</td>
    <td><b>Warnings</b> — <code>DANGER</code> while a force push or <code>terraform destroy</code> runs, <code>PROD · write</code> while it holds a prod role.</td>
  </tr>
</table>

Everything else it does, and where: [Features](#features).

## Features

Each card sits on a tab, and the tabs are yours to arrange ([Tabs and layouts](#tabs-and-layouts)): the places below
are the default ones.

### The Now card, on top of every tab

- **Title** — the session's own title; ▸ folds the card to that one row, ↻ fetches everything again.
- **Plan and step** — the plan from the session's task list as a bar, the step it is on and "step 3 of 6"; paused, all
  done, or a new request not planned yet.
- **You asked** — the last thing you typed, and how long ago.
- **Cost and limits** — the session's cost, how long it has run and the plan; the 5-hour and weekly limits (per model
  too) with when each resets, amber from 70 % used, red from 90 %.
- **Monthly spend** — on Enterprise, or with extra usage on, the month's spend against the limit.
- **Next meeting** — today's next meeting with Join, amber two minutes either side of its start; while it runs, the one after
  it too: a green "now" pill on the running one and an outlined grey "next" pill on the one after, to know where to go (while the layout holds the Meetings card).
- **AWS and kube** — the AWS profile and role, or the kube context and namespace, the session uses now.
- **Warning pill** — DANGER, CAUTION or PROD by the title ([Prod and risky actions](#prod-and-risky-actions)).
- **Updates** — a newer Hexa on its marketplace (checked every 30 minutes): "Hexa X is out · update", one press puts it in,
  then "Hexa X installed · reload". With Update automatically on it goes in by itself, nothing offered.
- **What's new** — after a reload into a newer version, for a day: "Now on Hexa X · what's new" (and her "Hexa X is
  here") opens a walk through what this version changed, in a new session (× closes it).

### The cards

- **Agents & sessions** (Work) — every subagent: its task, type and model, how long it has run, the call it is on or its
  latest summary, its context; finished ones stay ten minutes with how they ended, a failed one says why.
- **Agents & sessions** (Work) — the sessions this one started: working with the call it is on, waiting for you with
  its question, or done with the start of its last report. A press on a title opens that session (or a subagent's
  transcript, where the surface can show one).
- **Work in progress** (Work) — by repository: the last commit, every open merge request that moved in the last eight
  hours, and every one merged then with the deploy its merge started, followed while it runs.
- **Work in progress** (Work) — each pipeline as one strip of jobs (hover a job for its name, stage and state); the
  failed, manual and running jobs below it, a failed one with the reason it gave.
- **Work in progress** (Work) — what keeps a request from merging and what to do about it: a conflict, behind its
  target, a pipeline that must pass, changes requested, a missing approval, open threads, a draft.
- **Work in progress** (Work) — Atlantis: where the plan is, its changes (+ ~ −) and risk; bot threads to answer.
- **Merge requests** (Work) — every GitLab merge request and GitHub pull request the session touched, one line each,
  grouped by who acts next: Needs fixing, Running, Waiting for Atlantis apply, Waiting for approval, Ready to merge.
- **Merge requests** (Work) — approval and comment pills on every line; a press opens its pipeline and jobs, Expand all
  opens them all. Forgejo and Gitea pull requests show by their links. GitLab is read through `glab`, or through the
  session's GitLab MCP server where `glab` cannot; one that cannot be read says "unavailable · why ›", a press asks Claude why.
- **Creative apps** (Work) — the Blender file and scene and the DaVinci Resolve project and timeline the session
  worked in; Blender and HyperFrames renders as frame N of M with the time left; Resolve's render status. Hidden when
  neither app was used.
- **Jira** (Work) — the tickets the session worked on with their status as Jira has it now; the session's own ticket
  first, done ones folded.
- **Docs** (Work) — the Google Docs, Sheets, Slides, Forms and Drive files the session read or edited, by their Drive
  folder, "read" or "edited 14:02"; › puts a prompt to summarise one into the prompt box.
- **Slack** (Work) — the Slack threads the session read or wrote in, with who wrote the message.
- **Meetings** (Work) — in a session that has to do with meetings: today's from your Google Calendar connector, the
  meetings of its documents and its Meet links, each with Join and its documents; an ended one's notes with
  Notes → tasks. Titles read "Meeting" while one runs.
- **Usage** (Usage) — the session's cost, cache hit and context, and the cost per hour over the last three hours; hover
  a figure for what it is and its formula ([docs/usage.md](docs/usage.md)).
- **Usage** (Usage) — How it's used: what cost money without need (the cache rebuilt after a break, a model switch, huge
  tool output, the same call in a row...), each with Ask › that puts the fix into the prompt box; then your account's
  own suggestions from `/usage`.
- **Usage** (Usage) — where the money went (the main thread and every subagent), the same by model, the tokens by kind
  with a verdict on the cache, and the sessions it started.
- **Links** (More) — every other page the session opened, each with its service's mark and a short name.
- **Status** (More) — the connectors and CLI logins in use, by the session or by Hexa reading a card through them
  (Atlassian, GitLab, Slack, Datadog, AWS, `glab`, `gh`, your calendar); while one is down the card opens by itself (unless you closed it), with "why ›" to ask Claude why.
- **Hexa** (More, last) — Take the tour, What's new: a new session opens with the prompt (on the desktop; elsewhere
  it is copied), where Claude, as Hexa, asks your language and walks you through the pane one part at a time, putting
  it on each and highlighting it; the language and each step (Next, Back, Stop) are buttons in the chat, the Now card says "Tour N of M"; then Report a bug, Request a feature:
  the site's form, opened with your Hexa version, OS, Claude Code version and pane filled in.
- **Settings** (More) — every switch below, per account: the pane, Anime extras and her speech, the progress band, the
  Hexa button, the channel (Stable or Dev), Update automatically, the layout, Hide meeting titles, the pane theme,
  avatar art, and in a terminal Nerd Font icons and the avatar's size.
- **Your extensions' cards** — a card of an extension's own, placed by its id (`sentry.issues`) like any other
  ([Extensions and themes](#extensions-and-themes)).

### Tabs and layouts

- **Tabs** — under the Now card; a tab you are not on shows a count and a red dot when one of its cards needs a fix.
- **Default** — Work (Agents & sessions, Work in progress, Creative apps, Merge requests, Jira, Docs, Slack,
  Meetings), Usage, More (Links, Status, Settings, Hexa).
- **Your own** — `~/.hexa/config/layout.json`: up to six tabs, their labels and cards in order; a card in no tab is
  hidden, Settings always stays. Edit it by hand or ask in the chat, naming Hexa ("in Hexa, move the Jira card to More"); a broken file keeps the last
  good layout. Settings → Layout: Default or Custom (your own is kept while Default shows); Reset (a second press) or
  `/hexa layout reset` writes the default over it
  ([docs/configuration.md](docs/configuration.md#the-layout-tabs-and-cards)).

### Above the prompt

- **Progress band** (off by default) — one line with what needs a glance, the most urgent first: DANGER or CAUTION
  while a risky call runs, a session waiting for you, a meeting about to start, a failed pipeline or deploy, a prod
  role, the helpers at work, a limit past 70 %, "Done" when the helpers end. Nothing when all is fine.
- **Its details** — ▸ unfolds them above the line: a helper per row with its call, tokens and context, a waiting
  session's question, a failed job and its hint.
- **Its press** — opens the pane on the tab that holds the card the line is about.
- **Hexa button** (off by default) — ⬡ Hexa above the prompt while the pane is closed.

### Terminal and VS Code

- **Desktop app** — the pane beside the chat; "Open Hexa" (or "Turn Hexa on") in the right-click menu.
- **Terminal** — the same pane drawn in cells: a link is a press that opens your browser, the cost chart is one line of
  blocks, Settings' choices are ● ○ pairs.
- **Nerd Font icons** (terminal, off by default) — the pane's icons from your Nerd Font.
- **VS Code** — the same pane in the extension's panel; tips open under their row instead of over it.
- **Narrow panes** — counts, tiles and pills fold onto their own lines rather than run past the edge.

### Hexa, the avatar (Anime extras)

Off by default; one switch in Settings turns all of it on or off.

- **Her moods** — in the Now card her face follows the tool calls (reading, searching, editing, at the terminal,
  thinking), idle after a quiet minute, asleep after ten; a badge by her head names the tool she is on.
- **Her sisters** — one beside her per helper at work: teal for subagents, amber for sessions this one started.
- **On guard** — a red aura on a prod write role or a dangerous call, amber on a read-only one.
- **Speech** — clouds on a prod command, a question waiting for you, a new version; a press on one copies the command it
  names. Speech off: no clouds.
- **In the band** — her face in the state's mood is the band's light.
- **In a terminal** — her pixel art where the terminal draws pixels, else in half-block cells; Settings → Avatar size
  (auto, large, small, or her face alone).
- **Your own art** — frames by mood in `~/.hexa/avatars/<name>/`, under its own name; Settings → Avatar art.

### Prod and risky actions

Hexa warns, it never blocks.

- **PROD · write / PROD · read** — while the latest AWS profile or kube context the session used is prod; it lapses
  after 30 idle minutes.
- **DANGER** — what destroys: `rm -rf`, a force push, `reset --hard`, `terraform destroy`, `kubectl delete`, `DROP`,
  cloud deletes.
- **CAUTION** — writes where others work: a push to main, `terraform apply`, merges, writes to Slack, Jira, GitLab or
  GitHub, a secret in a command.
- **Red on prod** — any risky step that names a prod target or runs under a prod write role.
- **Where** — the pill by the Now card's title while the call runs and 8 s after, with how many more; the band; her aura
  and speech.

### Extensions and themes

- **Built in** — GitLab, GitHub, Forgejo and Gitea, git, Jira and Confluence, Slack, Datadog, AWS, Kubernetes, Google
  Docs, Drive and Calendar, Blender, DaVinci Resolve and HyperFrames, Argo CD.
- **Your own** — TypeScript in `~/.hexa/extensions/<name>/`: what a link or call says, a forge's requests, a Status row,
  a card of its own; read-only, only from the hosts it declares ([docs/extensions.md](docs/extensions.md)).
- **Examples** — `/hexa extensions add bitbucket` or `sentry` copies a worked one.
- **Pane themes** — one JSON file in `~/.hexa/themes`, picked in Settings → Pane theme, on the desktop and in the
  terminal; `/hexa themes add dusk` writes one to start from ([docs/configuration.md](docs/configuration.md#pane-themes)).
- **Skills** — ask Claude ("make me a Hexa theme", "add Linear to Hexa"): the `hexa-theme` and `hexa-extension` skills
  shipped with Hexa write it and check it.

### Commands

- `/hexa` — asks whether the pane is on or off for this account.
- `/hexa on`, `/hexa off` — the pane for this account.
- `/hexa refresh` — fetch everything now (↻ in the Now card does the same).
- `/hexa layout` — the layout and its file; `reset` goes back to the default.
- `/hexa themes` — the themes in `~/.hexa/themes` and what is wrong in any; `add dusk` writes the example.
- `/hexa avatars` — the art in `~/.hexa/avatars`, its names and moods, and what is wrong in any.
- `/hexa extensions` — what is loaded and what is wrong; `add bitbucket` or `add sentry` makes an example, `sync` loads
  yours now.
- `/hexa debug on`, `/hexa debug off` — write what the pane does to `~/.hexa/debug/pane.log`, to send with a bug report;
  `debug bisect` runs a scroll check.
- `/hexa perf` — how long the pane's last renders took.
- `/hexa-say prod | read | ask | <text>` — the avatar says a line (with Anime extras on).

### Tools for Claude

- **`mcp__hexa__layout`** — Claude changes the tabs and their cards when you ask in the chat; it writes your layout
  file. Deferred: found when needed.
- **`mcp__hexa__tour`** — the tour: Claude lists the tour's screens or a release's changes, puts the pane on one with a
  part highlighted, and brings the session back. Made-up data only. Deferred: found when needed.
- **`mcp__hexa__track`, `mcp__hexa__untrack`** — Claude pins to the pane, or unpins, a request, a ticket or a page the
  session's work depends on.

## What it reads, and what it never does

- **Session-scoped.** Only what this session works on comes in: what you typed, the requests and tickets its tool
  calls act on, links from the services it used. Its subagents and the sessions it started count too.
- **Read-only, by code.** Every outside read goes through one reader that allows GETs alone: `glab api` / `gh api`
  with `--method GET`, MCP tools without a write verb, HTTPS GETs to hosts an extension declares. Hexa never changes
  your forge, tracker, chat or cloud.

## Extensions

GitLab, GitHub, Forgejo, Jira, Slack, AWS, Kubernetes, Blender and more ship as extensions. Write your own in
TypeScript in `~/.hexa/extensions/` (a forge, a Status row, a card of its own): [docs/extensions.md](docs/extensions.md).

## Anime extras

Hexa is also the name of an optional anime avatar who reacts to the work and speaks up on prod or when a question
waits for you. **Off by default**; one switch in Settings turns all of it on or off. The pane stands on its own.

## Documentation

[Install and channels](docs/install.md) · [Configuration](docs/configuration.md) · [Usage and cost](docs/usage.md) ·
[Extensions](docs/extensions.md) · [How it works](docs/internals.md) · [Architecture](docs/architecture.md) ·
[Development](docs/development.md)

Website: [hexa.mranykey.com](https://hexa.mranykey.com)

## Feedback

Found a bug, or missing something? Tell us through the [feedback form](https://hexa.mranykey.com/#feedback) on the
website: a bug report or a feature request, a screenshot or a short video if you have one. This repository is the
published plugin only: it takes no issues or pull requests.

## License

The code is under the [Functional Source License 1.1, MIT Future License](LICENSE.md) (FSL-1.1-MIT): use, copy and
change it for anything except a competing product; each version becomes MIT two years after its release. The Hexa
name, the characters and the art, wherever they appear (`hexa-claude-mod/art/`, `docs/img/`), are not covered by it: all
rights reserved ([hexa-claude-mod/art/LICENSE.md](hexa-claude-mod/art/LICENSE.md)).
