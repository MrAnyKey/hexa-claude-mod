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

Then `/hexa demo` for a tour with made-up data. The pane is off until you turn it on. Channels, requirements and a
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

Also there: Jira tickets, Slack threads, links and connectors; Blender, DaVinci Resolve and long renders; a **Usage**
tab with where the money went (main thread, each subagent, each model) and hints on what cost more than it needed; an
optional progress band above the prompt; Settings in the pane. Tabs and cards are yours to arrange.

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
