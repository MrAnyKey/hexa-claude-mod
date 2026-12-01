# Architecture

## The platform: a Claude Code mod

Hexa is a plugin whose `hooks/hooks.json` names one hooks module, `src/register.tsx`. Claude Code's engine loads that
module, calls its `register(on, options)`, and from then on hands Hexa every event it hooked: a session starting, a
tool call, a prompt, a turn ending, a request to draw the pane. Everything Hexa does to the outside world goes through
`$`, the engine interface each hook receives (`$.fs`, `$.process`, `$.state`, `$.ui`, `$.clock`, `$.tool`…).

```mermaid
flowchart LR
  person([Person]) -- prompts --> app[Claude desktop app / CLI]
  app <--> engine[Claude Code engine]
  engine -- events: session, tool calls,<br/>prompts, turns, ui.render --> hexa[[Hexa mod<br/>src/register.tsx]]
  hexa -- "$.ui: the pane, the band,<br/>toasts, the menu row" --> app
  hexa -- "$.process.run: glab / gh (GET),<br/>claude -p /usage" --> cli[(CLIs)]
  hexa -- "$.http.fetch: extensions (GET, https,<br/>declared hosts) · $.mcp.call: Jira, Slack reads" --> api[(APIs, MCP)]
  hexa -- "$.fs: transcripts,<br/>~/.hexa, logs" --> disk[(Files)]
  hexa -- "$.state, $.store" --> state[(Session state,<br/>account cache)]
```

The engine enforces rules that shape the whole code base:

| Rule | What it means for Hexa |
|---|---|
| `$` is valid only during a hook | Work keeps to the hook that started it; timers get their own `$` from `$.clock.every` |
| `$` may be passed only into function declarations named at the call | No tables of functions that take `$`: the poller's `run` is a `switch` over its tasks; what reads outside takes a Reader instead, which may sit in a table (a forge's `provider`, an extension's `status`) |
| An atom is read or written only in the file that declares it | Atoms live with `readX`/`updateX` accessors (most in `engine/state.ts`) |
| A mod runs only its own files, imported statically | No dynamic `import()`, no `eval`: custom extensions are copied in (see [Extensions](extensions.md)) |
| The pane is a grid of cells 20 px high; a cell is 7.5 px wide on Windows and wider on macOS | Spacing in whole cells, no borders where cells must line up, one shared look (`LOOK`, `BOX` in `pane/ui.tsx`); nothing sized in pixels from cells: a picture that spans a card stretches (`wideSvg`, `Wide`) and its text is the pane's own, placed in cells |

## Layers

```mermaid
flowchart TB
  register[register.tsx<br/>every on&#40;...&#41; hook, wiring only]
  subgraph features [Features: they read and write the session's atoms]
    session[session/<br/>start, the tick, intake, title]
    work[work/<br/>requests and commits, subagents,<br/>child sessions, extensions' items]
    warn[warn/<br/>risky actions, prod roles]
    account[account/<br/>usage and limits, Status,<br/>settings, the cache]
    config[config/<br/>layout, custom extensions, updates]
  end
  subgraph surfaces [Surfaces: they draw, from one World]
    world[world/<br/>read.ts: the World, demo.ts]
    pane[pane/<br/>cards, one file each]
    ui[ui/<br/>avatar, band, menu row]
  end
  ext[ext/<br/>one extension per service:<br/>core/&lt;category&gt;, custom, sdk.ts, reader.ts]
  engine[engine/<br/>the only code that touches $:<br/>Reader, atoms, processes, version]
  shared[shared/<br/>pure: names, calls, shell, urls,<br/>transcript reading, view, usage-sum]
  app[app/ under Node]:::aside
  register --> features & surfaces
  features --> ext
  world --> features
  pane & ui --> world
  features & surfaces & ext --> engine
  features & surfaces & ext --> shared
  app -.-> shared
  classDef aside stroke-dasharray: 4 3
```

`scripts/check-layers.py` keeps `shared/` (and the pure parts of `ext/`) free of `$`, `claude-code`, `engine/` and
`.tsx`; `scripts/check-cycles.py` keeps the graph acyclic; `scripts/check-shipped.py` that every import is in git.

| Folder (under `hexa-claude-mod/src`) | Role |
|---|---|
| `register.tsx` | Wiring only: each hook hands off to a module |
| `engine/` | What touches `$` for everyone: the Reader (`exec.ts`), the shared atoms and their accessors (`state.ts`), processes and files (`io.ts`), the version |
| `shared/` | The pure layer (`scripts/check-layers.py`): text, names, URLs, shell commands, calls, the transcript's reading, the view rules, token sums. `app/` runs it under Node |
| `session/` | The session's start, the tick (`poller.ts`), what comes in and whether it belongs (`intake.ts`), links, the title |
| `work/` | What the session works on and who helps: requests and commits, subagents, child sessions, extensions' data (`items.ts`) |
| `warn/` | Risky actions and prod roles |
| `account/` | Usage and limits, Status, settings per account, the cross-session cache |
| `config/` | What the person configures: the layout, custom extensions and their examples, updates |
| `ext/` | Everything about one service in one place; `ext/index.ts` walks the registry; `sdk.ts` and `reader.ts` the contract extensions import |
| `world/` | The World every surface draws from (`read.ts`), and the made-up one the pictures are drawn from (`demo.ts`, a stub in the published plugin) |
| `pane/` | The pane: `context.tsx` gathers the data, `cards.tsx` the table of cards, one file per card, `ui.tsx` the shared elements, `actions.ts` the presses |
| `ui/` | The surfaces beside the pane: the avatar, the band above the prompt, the right-click menu row, drawing constants |
| `test/` | The suites, the test kit, the services golden file (not in a public release) |

## How data comes in

Only what the session itself works on enters Hexa. Each source has its own rule (`intake` in `session/intake.ts`, the rules in `shared/names.ts`):

```mermaid
flowchart LR
  subgraph sources [Sources]
    prompt[What the person typed<br/>a human-origin transcript row]
    engine_rec[Engine records<br/>gitOperation.pr, pr-link rows]
    track[The agent's own pin<br/>mcp__hexa__track]
    calls[Calls that act on a service<br/>glab / gh steps, forge, Jira MCP]
    svc[Service calls' links<br/>Slack, Confluence, Datadog]
  end
  ignored[Never: tool output, WebFetch pages,<br/>files, other transcripts, heredocs]:::no
  sources --> intake{{intake&#40;&#41;}}
  intake --> targets[(targets<br/>MRs)]
  intake --> tickets[(tickets)]
  intake --> links[(links)]
  classDef no fill:#3a1f1f,stroke:#ef6a5f,color:#ddd
```

A tool call is the busiest event. One `tool.call` hook sees it before and after it runs:

```mermaid
sequenceDiagram
  participant E as Engine
  participant R as register.tsx (tool.call)
  participant K as risk.ts / prod.ts
  participant I as intake.ts
  participant S as State (atoms)
  E->>R: tool.call (Bash: glab mr view 12)
  R->>K: noteRisk: red / amber? prod target?
  K->>S: risks (running)
  R->>E: next(e): the call runs
  E-->>R: result
  R->>K: endRisk (kept 8 s more)
  R->>I: callSays: the request this step names
  I->>S: targets += acme/api!12
  Note over S: the next tick fetches it
```

## How data is kept

State lives in `$.state` atoms, one per kind of data, each with a `shape` string that changes when its type does
(`types/index.d.ts` is the contract). An atom written redraws every reader. Across sessions of the same account
`$.store` keeps a cache (`account/cache.ts`): MR snapshots, tickets, Status and the `/usage` report, for a day, so a new
session shows them at once.

When a session is opened, the read-back passes over its transcript once (often hundreds of MB, in 4 MiB pieces) and
feeds `intake` by today's rules, the child sessions' notes, the tokens and the creative card. Where it stopped and what
it summed is kept in the `readback` atom (`work/children.ts`), so a reload resumes from there; a new Hexa version, a
rule change (`READBACK_V`), a rewritten or shorter file, or a Hexa loaded from a folder reads from byte 0, so a rule
that changed still applies to the whole session.

## How data is fetched

One clock (`$.clock.every`, 5 s) runs the tick; `session/poller.ts` is a table of tasks, each with its own interval
and an in-flight guard, none waiting on another. ↻ and `/hexa refresh` run every task that has a refresh, now. What
the engine pushes is not polled: cost, limits and context arrive with `session.measure` after each response (the tick's
read once a minute is the fallback), and a background task's end with its notification.

```mermaid
flowchart LR
  clock((tick<br/>every 5 s)) --> table[poller.ts TASKS]
  measure([session.measure<br/>after each response]) --> cost
  table --> mrs[mrs: each request by its state<br/>GitLab: the MR alone, detail when it moved<br/>or every 5 min]
  table --> commit[commit: the session's last commit<br/>and its pipeline]
  table --> tickets[tickets: Jira through r.mcp]
  table --> items[items: extensions' data<br/>through r.http]
  table --> jobs[jobs: child sessions, renders,<br/>the transcript's notes]
  table --> agents[agents: $.agent.list]
  table --> cost[cost: fallback once a minute]
  table --> usage[usage: /usage report,<br/>every 10 min]
  table --> access[access: CLI logins,<br/>connectors]
  table --> cfg[layout, custom:<br/>~/.hexa read again on change]
  table --> upd[update: the marketplace,<br/>every 6 h]
  mrs & commit & tickets & items & jobs & agents & cost & usage & access & cfg --> atoms[(atoms)]
  atoms -- redraw on change --> pane[[pane]]
```

How often each read runs is the scheduler's: a request by how it stands (a running pipeline 30 s, an open idle one a
few minutes, a merged one while its deploy runs); one call at a time per host; a 429/503 with `Retry-After` pauses the
host; a failed read waits from 15 s doubling to 10 minutes (↻ ignores it); while the pane is closed and the band off,
outside reads wait five times longer, Status excepted (its kube context feeds the prod warning; risks and the AWS role
come from tool calls at once).

Every fetch is read-only. Forges, Status rows, extensions and Hexa's own MCP reads go through one executor, a Reader
(`engine/exec.ts` over the pure contract and checks in `ext/reader.ts`, which `app/reader.ts` implements over Node too)
made where the work starts: `glab`/`gh api` with one `--method GET` and only the flags a GET carries, their `auth
status`, `kubectl config`; `r.http` GETs over https to an extension's declared hosts, its secret sent only as
Authorization; `r.mcp` a tool on the Reader's own list of read tools (Jira, Slack). Anything else is refused before it
runs. A tick writes only what changed: an `update` that gives back its value writes nothing (the engine would redraw
every reader), and the pane's ages move with an invalidate every 15 s while it is open.

## How the pane is drawn

The engine asks for the pane with a `ui.render` event. `paneContext` takes one World (`world/read.ts`: every atom read
once, or the demo's scenario in its place) and builds `cx` from it (the data, the elements of the surface, shared
helpers); the Now card goes on top, then the tab strip, then the cards of the open
tab in the order the layout gives them.

```mermaid
flowchart TB
  render[ui.render Pane] --> world[readWorld: every atom once,<br/>or demoWorld while the demo runs] --> ctx[paneContext: cx from the World]
  ctx --> now[Now card<br/>title, plan, cost, limits, warnings]
  ctx --> strip[Tab strip<br/>from layout.json, counts and dots from the cards]
  ctx --> tab{open tab}
  tab --> c1[agents] & c2[pipeline] & c3[creative] & c4[mrs] & c5[jira] & c6[slack]
  tab --> c7[usage]
  tab --> c8[links] & c9[status] & c10[settings]
  tab --> cx[extensions' cards<br/>&lt;ext&gt;.&lt;card&gt;, drawn by Hexa]
```

Each card is a line in one table, `CARDS` (`pane/cards.tsx`): how it draws, from `cx` alone, and what it says on its
tab while the tab is closed. Cards are handed no `$`; a press goes through `cx.act`, closures the render's own hook
makes. Cards share one look (`LOOK` and `BOX` in `pane/ui.tsx`): the same air, gutter and fills everywhere, rows that light
on hover as one item, hover cards drawn hidden and revealed by the surface (`display: none` + `hover: { display: 'flex' }`). A request or
ticket that could not be read shows "unavailable" in grey, never its last status; one read longer ago than twice its
clock says "read Nm ago".

## Beyond the pane

- **The band** above the prompt (`ui/band.tsx`): plan progress and cost, with the avatar when Anime extras are on.
- **The menu row** in the desktop app's right-click menu (`ui/menu.tsx`): Open Hexa, or turn it on.
- **The avatar** (`ui/avatar.ts`, frames in `hexa-claude-mod/art/frames`): moods that follow tool calls, sisters while helpers work,
  speech clouds on prod and pending questions. Off by default.
- **Updates** (`config/update.ts`): checks the marketplace, offers the new version in the Now card.

## What runs where

```mermaid
flowchart LR
  subgraph session [One Claude session]
    hexa[[Hexa]]
  end
  hexa -- reads --> tr[(its transcript and<br/>its subagents' transcripts)]
  hexa -- reads --> kids[(transcripts of the sessions<br/>it started)]
  hexa -- reads --> home[(~/.hexa: layout,<br/>extensions)]
  hexa -- reads, GET only --> forges[(GitLab, GitHub,<br/>an extension's forge)]
  hexa -- "child: claude -p /usage" --> limits[(account limits)]
```
