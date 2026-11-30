# Hexa internals

**English** · [Українська](internals.uk.md)

Hexa is a Claude Code [mod](#mod): a pane beside the chat that shows everything the current session touches, and nothing
else. It reads, it never writes. This page follows the data the whole way. Terms that are not obvious from their names
link to the [glossary](#glossary) at the end. The same page with drawn diagrams is [internals.html](internals.html).

| | |
|---|---|
| Scope | one session: only what it worked on |
| Read-only | by code: every outside read goes through a [Reader](#reader) |
| Clock | one [tick](#tick) every 5 s; each read keeps its own interval |
| Tests | 164 plugin tests + 4 `app/` tests |

## Contents

1. [Where Hexa lives](#where-hexa-lives)
2. [The pipeline](#the-pipeline)
3. [What belongs to the session](#what-belongs-to-the-session)
4. [Reading the transcript, once](#reading-the-transcript-once)
5. [Staying fresh without burning calls](#staying-fresh-without-burning-calls)
6. [The Reader: read-only by code](#the-reader-read-only-by-code)
7. [Extensions](#extensions)
8. [Drawing the pane](#drawing-the-pane)
9. [Warnings](#warnings)
10. [Code map](#code-map)
11. [Checks and releases](#checks-and-releases)
12. [Glossary](#glossary)

## Where Hexa lives

Hexa has no process of its own. Claude Code's [engine](#engine) loads one module, `src/register.tsx`, and from then on
calls its [hooks](#hook) whenever an [event](#event) happens. Everything Hexa does outside goes back through
[`$`](#dollar), the interface each hook receives.

```mermaid
flowchart LR
  person([Person]) -- prompts --> app["Claude app<br/>desktop or CLI"]
  app --> engine["Claude Code engine<br/>loads mods, owns $"]
  engine -- "events: tool.call, prompt.submit,<br/>session.measure, ui.render" --> hexa[["Hexa<br/>src/register.tsx"]]
  hexa -- "calls on $" --> engine
  engine --> cli[(glab, gh)]
  engine --> net[(HTTP, MCP)]
  engine --> files[(files)]
  engine --> state[(state, the pane)]
```

The engine is the only door, in both directions, and its rules shape the code:

- `$` is valid only inside a hook and may be passed only into a named function;
- an [atom](#atom) is read and written only in the file that declares it;
- a mod runs only its own files, with no dynamic `import()` or `eval`.

## The pipeline

Every surface draws from the same pipeline:

1. Inputs arrive as events or from the [transcript](#transcript).
2. [Intake](#intake) rules decide what belongs.
3. [Atoms](#atom) keep it.
4. A [scheduler](#scheduler) reads the outside world through the [Reader](#reader).
5. Each render reads one [World](#world).

```mermaid
flowchart LR
  subgraph inputs [Inputs]
    ev["engine events<br/>tool.call, session.measure"]
    tr["transcript<br/>read back once, resumable"]
    home["~/.hexa<br/>layout, extensions"]
  end
  rules["intake rules<br/>shared/names.ts"]
  atoms[("atoms<br/>requests, tickets, links")]
  sched["scheduler<br/>what is due, per host"]
  reader["Reader<br/>read-only"]
  snaps[("snapshots<br/>+ cache")]
  world["World<br/>read once per render, or the demo's"]
  ev --> rules
  tr --> rules
  rules -- keeps --> atoms
  atoms -- holds --> sched
  sched --> reader
  reader -- GET answers --> snaps
  atoms --> world
  snaps --> world
  home -. layout .-> world
  world --> pane[pane] & band[band] & menu[menu] & avatar[avatar]
```

Atoms are [projections](#projection) of the session's own record. [Snapshots](#snapshot) are what a service said when it
was last asked. Cards never read either directly: they read the World. That is also how the [demo](#demo) swaps in a
made-up session without any card knowing.

## What belongs to the session

Hexa's promise is its scope: only what this session worked on. Each source has its own rule, and the rules live in one
pure module, `shared/names.ts`. The live hooks, the [read-back](#read-back) and `app/` all call it.

| Source | What it adds | Rule |
|---|---|---|
| The person's prompt | every URL and ticket key in it | taken whole: a transcript row stamped `origin.kind: human` |
| The engine's records | the request a command opened | `gitOperation.pr`, the app's [`pr-link`](#pr-link) rows |
| The agent's own pin | an MR, ticket or page | [`track`](#track); `untrack` also holds against later engine records |
| Calls that act on a service | the request or ticket acted on | `glab`/`gh` steps, forge and Jira [MCP](#mcp) calls |
| Service answers | threads and pages | a Slack thread (not a whole channel), Confluence, Datadog |
| **Never** | | tool output, pages read with WebFetch, files, another session's transcript, a [subagent's](#subagent) brief, text inside a [heredoc](#heredoc) or quotes |

> An `untrack` is sticky. The app writes a `pr-link` row for the session's request after nearly every turn. Once
> something is unpinned, those rows no longer bring it back; only the person, a call that acts on it, or a new `track`
> does.

## Reading the transcript, once

A long session's transcript runs to hundreds of MB, and its format is internal to Claude Code. So Hexa reads it back
once, at start, in 4 MiB pieces, and lives on engine events afterwards. Where that pass stopped and what it summed are
kept in an atom, the [checkpoint](#checkpoint), which survives a [reload](#reload).

```mermaid
flowchart LR
  start([session opens]) --> cp{checkpoint still<br/>describes the file?}
  cp -- yes --> resume["read only what was<br/>appended since"]
  cp -- no --> full["read from byte 0:<br/>intake, notes, tokens, renders"]
  full --> save[("save checkpoint<br/>offset, size, first bytes, load key")]
  resume --> save
  save --> live([live on engine events])
```

The read starts again from byte 0 when any of these holds:

- a new Hexa version;
- a rule change;
- the file shrank or changed;
- Hexa was loaded from a folder.

This keeps one promise: a rule that changed applies to the whole session, not only to what comes next. A 30 MB
transcript takes about 0.4 s.

## Staying fresh without burning calls

One clock, the [tick](#tick), fires every 5 s, but nothing is read on every tick. What the engine pushes is never
polled: cost, limits and context arrive with `session.measure` after each response, and a background job's end with its
notification. Everything outside is read by how it stands.

```mermaid
stateDiagram-v2
  direction LR
  Running: pipeline runs, every 30 s
  Idle: open and idle, every 60 s
  Deploy: merged, deploy runs, every 30 s
  Done: done, not read again
  [*] --> Running
  Running --> Idle: pipeline ends
  Idle --> Running: new pipeline
  Idle --> Deploy: merged
  Running --> Deploy: merged
  Deploy --> Done: deploy passed
  Deploy --> Deploy: failed, kept up to 8 h
```

A merged request whose deploy has not been found yet is looked for every 30 s for half an hour.

What keeps the call count down:

- **GitLab's short path.** The MR alone first. Jobs, discussions, approvals and statuses are read only when it or its
  [pipeline](#pipeline) moved, something runs, or 5 minutes passed: one call instead of five.
- **One call at a time per host.** A refusal with [`Retry-After`](#retry-after) pauses that host.
- **[Backoff](#backoff).** A failed read waits 15 s, doubling up to 10 minutes. ↻ ignores the wait.
- **Nobody looking.** With the pane closed and the [band](#band) off, outside reads wait five times longer.
  [Status](#status) is the exception: its kube context feeds the prod warning.
- **No empty writes.** An update that changes nothing writes nothing, so the pane redraws only when something moved.

What a card says about freshness:

- A fresh read says nothing.
- A read older than twice its interval says `read 4m ago`.
- A failed read shows **unavailable** in grey, never its last status, so an unknown state never looks like a passed
  one.

## The Reader: read-only by code

Nothing that reads a service is handed `$`. It gets `r`, a [Reader](#reader) made where the work starts, and the Reader
decides what may run. The same contract runs over Node in `app/`, which keeps it honest.

```mermaid
flowchart LR
  forges[GitLab, GitHub] --> R
  status[Status rows] --> R
  jira[Jira, Slack] --> R
  ext[your extensions] --> R
  R{{"Reader checks<br/>r.run / r.get: glab, gh api, one GET, allowed flags<br/>r.http: GET, https, declared hosts, secret added by Hexa<br/>r.mcp: Hexa's own read list, no write verbs<br/>time limits: http 20 s, mcp 30 s, item 60 s"}}
  R -- passes --> engine["engine $<br/>process.run, http.fetch, mcp.call"]
  R -- anything else --> refused["Refused<br/>before anything runs"]
```

Extensions get no curl and no other program. A Reader carries the `$` of the hook that made it, so it is made where the
work starts and never kept.

The secret never reaches an extension's code. The extension only names a file in its own folder; Hexa reads that file
and sends it only over https, and only to the hosts the extension declared.

## Extensions

Everything Hexa knows about one service sits in one [extension](#extension): its link kinds, its MCP servers and Status
row, what its calls say the session works on, its risky commands, its logos and its data. Hexa ships its own in
`ext/core/<category>/`. Yours live in `~/.hexa/extensions/<name>/` and survive updates. All of them are TypeScript
written against one contract, the [sdk](#sdk), version 2.

```mermaid
flowchart LR
  folder["~/.hexa/extensions/name<br/>index.ts, config.json, token"] -- every minute --> checks{"sync checks<br/>sdk 2? imports only ../../sdk?"}
  checks -- "sdk 1 copy" --> skip[left out, with a message]
  checks -- ok --> copy["copy + import index<br/>into Hexa's ext/custom"]
  copy --> validate{"claude plugin validate"}
  validate -- passes --> joins["joins the registry<br/>after /reload-plugins"]
  validate -- fails --> back["previous index back<br/>Hexa still loads"]
```

The engine runs only files inside Hexa's own folder, imported by name. So your extensions are copied in, and the
import list is written for them.

What an extension can say:

| Field | What it answers |
|---|---|
| `link` | what a URL on its hosts is |
| `says`, `cli` | which requests a call names |
| `risk` | what a shell step of its programs risks |
| `forge.provider` | how its requests and commits are read (a [forge](#forge)) |
| `status` | its Status row |
| `hosts` | where its `r.http` may go |
| `items`, `cards` | data and cards of its own |

**Data and cards of its own.** An [item](#items) kind names its keys from what the session holds (its links, requests,
tickets), never the service at large. Hexa reads each key on the kind's clock through the Reader and keeps the answer:
at most 50 keys per extension and 8 KB per answer. A card's `view` turns those reads into rows, and Hexa draws them in
the pane's own look. A view that throws blanks only its own card.

Examples: `/hexa extensions add bitbucket` makes a forge, and `/hexa extensions add sentry` makes a card of its own.

## Drawing the pane

The engine asks for the pane with `ui.render`. One World is read and a context [`cx`](#cx) is built from it. Every
[card](#card) is a function of `cx` alone: no card touches `$`, and a press goes through `cx.act`.

```mermaid
flowchart LR
  render["ui.render"] --> world["World<br/>the session's, or the demo's"] --> cx[cx]
  cx --> now["Now card<br/>title, plan, cost, limits, warnings"]
  cx --> tabs["tab strip<br/>counts and dots from the cards"]
  cx --> open{open tab}
  open --> work["Work: agents, pipeline, creative,<br/>MRs, Jira, Slack"]
  open --> usage[Usage]
  open --> more["More: links, Status, Settings"]
  open --> extc["extension cards<br/>ext.card"]
```

Each card is one line in a table (`pane/cards.tsx`): how it draws, and what it marks on its tab while that tab is
closed. Which tab holds which card comes from `~/.hexa/config/layout.json`, which you can edit by hand or from the chat.

## Warnings

Hexa warns, it never blocks. Two sources feed the title pill, the avatar's aura and the band.

**Risky actions.** A `tool.call` is read before it runs.

- **DANGER** marks what destroys: `rm -rf`, force push, `reset --hard`, `terraform destroy`, `kubectl delete`, `DROP`.
- **CAUTION** marks writes where others work: push to main, `apply`, merges, writes through the Slack, Jira, GitLab or
  GitHub MCPs, a secret in a command.
- A risky step aimed at prod, or run under a prod write role, turns red.
- A heredoc is cut out and the rest of the command is still read. One fed to a database client is read as SQL.

**Prod context.** The latest [AWS profile or kube context](#aws-profile-kube-context) the session used, when it is
prod, shows as **PROD · write** or **PROD · read**. It lapses after 30 idle minutes. The pill shows the worst warning
while its call runs and for 8 s after, with a count of the others.

## Code map

Under `hexa-claude-mod/src`, folders are laid out by layer and by feature. A script keeps the [shared layer](#shared-layer) free
of the engine, so `app/` can run it under Node.

| Folder | What lives there |
|---|---|
| `register.tsx` | every hook, wiring only |
| `engine/` | the only code that touches `$`: the Reader, atoms and their accessors, processes, the version |
| `shared/` | pure code: what a text names, calls, shell parsing, URLs, reading the transcript, view rules, token prices |
| `session/` | start, the tick, intake, links, the title |
| `work/` | requests and commits, subagents, [child sessions](#child-session), extensions' items |
| `warn/` | risky actions, prod roles |
| `account/` | usage and limits, Status, settings per account, the [cache](#cache) across sessions |
| `config/` | the layout, custom extensions and their examples, updates |
| `ext/` | one extension per service; `sdk.ts` and `reader.ts`, the contract |
| `world/` | the World every surface draws from, and the demo's |
| `pane/` | the cards, one file each, and their shared look |
| `ui/` | the avatar, the band above the prompt, the right-click menu row |

## Checks and releases

Every commit keeps these green. Tests erase types, so the type check in `validate` is a gate of its own.

```
claude plugin validate hexa-claude-mod      # the engine's rules and a type check
claude plugin test hexa-claude-mod          # the suites, run through the engine itself
python3 scripts/check-cycles.py    # no import cycles
python3 scripts/check-layers.py    # shared/ reaches no engine
python3 scripts/check-shipped.py   # every import is held by git
cd app && node --import ./loader.mjs --test *.test.ts
```

```mermaid
flowchart LR
  rc["rc<br/>tried in a dev profile"] -- release --> main["main<br/>Hexa X.Y.Z"] --> publish["release/publish.sh<br/>public paths only"] -- one commit --> gh["GitHub, public<br/>the marketplace"]
```

Work lands on the [rc](#rc) branch and is tried in a development profile. A release goes to `main`. Then
`release/publish.sh` pushes only the public paths to the public GitHub repository, which the
[marketplace](#marketplace) installs from. Installed copies check it every 30 minutes and offer the update, in green.

## Glossary

Terms this page and the code use that are not obvious from their names.

#### Mod
A Claude Code plugin with a hooks module: code that runs inside Claude Code itself, not as a separate program. It can
draw panes, react to tool calls and keep state. Hexa is one.

#### Engine
The part of Claude Code that loads mods, tells them what happens (events) and does everything outside for them
(through `$`). It also sets the rules a mod must follow. Hexa needs version 2.1.330 or later.

#### Hook
A function Hexa registers for one kind of event, for example `on('tool.call', …)`. The engine calls it every time that
event happens.

#### Event
Something the engine tells a mod about: `tool.call` (Claude runs a tool), `prompt.submit` (the person sends a message),
`session.measure` (cost and limits changed), `ui.render` (draw the pane).

#### Dollar
`$`: the engine's interface that a hook receives. `$.fs` is for files and `$.process` for programs; there are also
`$.http`, `$.mcp`, `$.state` and `$.ui`. It is valid only while that hook runs, so it can't be stored for later.

#### Atom
One named piece of session state that the engine keeps for Hexa: the open requests, the tickets, the risks.

- Unlike an ordinary variable in the code, an atom survives a reload of the mod.
- Writing one makes every surface that reads it draw again.
- Each has a *shape*, a version string that changes when its type changes, so a stale value from an older version is
  dropped.
- An atom is read and written only in the file that declares it.

#### Reload
`/reload-plugins`: the engine loads the mod's code again. Variables in the code start over; atoms and the cache stay.

#### Transcript
The file where Claude Code records the session, one JSON line per message, tool call and record (`.jsonl`). Its format
is internal to Claude Code and can change between versions.

#### Read-back
The one pass Hexa makes over the transcript when a session starts or opens again, to recover what the session worked
on.

#### Checkpoint
Where the read-back stopped (byte offset, file size, its first bytes, a version key) and what it had summed. It is kept
in an atom, so a reload continues from there instead of from byte 0.

#### Intake
The rules that decide what a prompt, a tool call or a record adds to the session: which requests, tickets and links.
Only these rules can add anything.

#### pr-link
A row the Claude app writes into the transcript to tie the session to a pull or merge request. Hexa trusts it as the
engine's own record.

#### Track
`track` and `untrack` are Hexa's own tools for Claude. `track` pins a request, ticket or page to the pane; `untrack`
removes it and keeps it out.

#### Projection
State derived from a record by replaying it. Hexa's atoms are projections of the session's transcript and events.

#### Snapshot
What a service last said about one request: its state, pipeline, jobs, approvals, threads, and when it was read.

#### World
Everything one render draws from, read once: the session's atoms and snapshots, or, while the demo runs, a made-up
session. Cards never ask which.

#### cx
The context a card receives: the World, the drawing elements, shared helpers, and `cx.act`, the presses (fold, switch
tab, refresh…).

#### Card
One block of the pane (Merge requests, Jira, Usage…). A card is a function of `cx`. It also says what its tab shows
while closed: a count, a dot.

#### Band
The optional row above the prompt with plan progress and cost. With Anime extras on, the avatar stands on it.

#### Status
The card that lists the connectors and command-line logins the session uses (glab, gh, the Atlassian MCP…) and whether
each works.

#### Demo
A made-up session the World can show in place of the real one, used to draw the pictures in these docs and on the
site. It is not part of the published plugin.

#### Tick
Hexa's one clock, every 5 s. It only looks at what is due; each read keeps its own interval.

#### Scheduler
The part that decides what to read now: by each subject's state, one call at a time per host, and slower while nobody
looks.

#### Backoff
Waiting longer after each failure (15 s, 30 s, 1 min… up to 10 min), so a broken service is not hammered.

#### Retry-After
A service answers 429 (too many requests) or 503 (unavailable), often with `Retry-After`: how long to wait. Hexa pauses
that host for that long.

#### Reader
The object an outside read gets instead of `$`. It lets read-only requests through and refuses everything else before
it runs, so "read-only" is enforced by code, not by a promise.

#### Forge
A git hosting service with merge or pull requests: GitLab, GitHub, Forgejo/Gitea, or one an extension adds (Bitbucket).
Its *provider* is how Hexa reads its requests.

#### Pipeline
A CI run started by a commit; its steps are jobs. A merged request's pipeline on the target branch is its deploy.

#### Extension
Everything Hexa knows about one service, in one place. Core extensions ship with Hexa; custom ones are yours, in
`~/.hexa/extensions`.

#### sdk
The contract extensions are written against (`ext/sdk.ts`), with a version. An extension says `sdk: 2`. One written for
another version is left out with a message, not loaded half right.

#### Items
An extension's own data: per kind, which keys to read and how. Hexa keeps it; the extension's cards draw it.

#### MCP
Model Context Protocol: how Claude talks to outside services (Jira, Slack, GitHub). A connector is one such server that
the session has. Hexa calls a few read tools directly, which costs no model tokens.

#### Subagent
A helper Claude starts inside the session for a piece of work. Its tool calls count as the session's.

#### Child session
A separate Claude session that this one started. Hexa follows it through its transcript.

#### Heredoc
A block of text fed to a command inside a shell line (`cat <<EOF … EOF`). Text inside it is not a command, so Hexa does
not take requests from it.

#### AWS profile, kube context
Which cloud account or Kubernetes cluster a command acts on. Hexa marks the ones whose names say prod.

#### Shared layer
The modules that touch no engine at all (`shared/` and the pure parts of `ext/`), so other programs can run them. `app/`
runs them under Node.

#### Cache
`$.store`: storage shared by the sessions of one account. Request snapshots, tickets and Status are kept for a day, so a
new session shows them at once.

#### rc
Release candidate: the branch where new work is tested before it becomes a release.

#### Marketplace
Where Claude Code installs plugins from. Hexa's is its public GitHub repository.
