# Architecture: where it goes next

Hexa grew card by card and service by service. It works, but the shape that served one pane and two forges will not
carry what comes next: many more services, extensions written by other people, teams rolling it out under managed
settings, more surfaces, a standalone app. This document is the result of a review of the code as it is, and the plan
to get from there to a structure that grows.

## Where it stands

```mermaid
flowchart TB
  register[register.tsx<br/>15 hooks; tool.call does mood, risk, plan,<br/>commits, creative, intake, MCP use, prod inline]
  intake[intake / transcript / links<br/>import cycles among them]
  core[core.ts<br/>18 atoms, ~36 accessors, forge URLs,<br/>process helpers, version flags]
  ext[ext/<br/>EXTS rules + FORGES, a second registry]
  sw1{{switch: snapshotOf}}
  sw2{{switch: commit}}
  sw3{{switch: extStatus}}
  sw4{{switch: poller run}}
  sw5{{switch: cards in register}}
  sw6{{generated switch: custom}}
  ctx[pane/context.tsx<br/>reads ~23 atoms, swaps 13 for the demo,<br/>GitLab failure reasons]
  cards[pane/*.tsx<br/>cards that know services]
  lets[~20 module lets<br/>+ fold '*-rev' toggles to force redraws]
  register --> intake --> core
  register --> sw4 --> sw1 & sw2 & sw3
  sw1 & sw3 --> sw6
  register --> sw5 --> cards --> ctx --> core
  cards -.-> lets
  ext --> core
  core -.-> ext
```

## What holds it back

| # | Problem | Evidence | Why it matters |
|---|---|---|---|
| 1 | Dispatch to services is copied by hand (done: step 7) | a `switch` per need: `requests.ts` (snapshot, commit), `access.ts` (status), `poller.ts`, the card list in `register.tsx`, the generated custom index | every new kind of data multiplies the switches; one was already missed (fixed: a custom forge's commits stayed "created") |
| 2 | Read-only is a convention (code for forges, Status and extensions: step 7) | only JSON extensions are checked (`readOnlyArgv`); core fetchers and TypeScript extensions call `$.process.run` freely | the first thing a company's security review asks |
| 3 | Custom TypeScript extensions rewrite the installed plugin (a versioned SDK: step 8) | `custom.ts` writes into Hexa's own folder, validates, needs a reload after every update | fragile under managed or read-only plugin caches; authors import Hexa's internal paths with no versioned SDK |
| 4 | The state contract is closed (done: step 8) | `types/index.d.ts` lists every atom | an extension can add a forge but no other kind of data (a deploy, an incident, a Linear ticket): nowhere to keep or draw it |
| 5 | Two state systems and a repaint bus (done: steps 3 and 4) | module `let`s the render cannot see; nine places flip `fold['*-rev']` to force a redraw | lost on a hot reload; the UI's fold atom doubles as an event channel |
| 6 | A card is named in three places, and cards know services (done: steps 5 and 6) | `layout.ts` (`CARDS`), `register.tsx` (the render switch), `tabs.tsx` (`cardMarks`); GitLab failure reasons in `context.tsx`, `links.tsx`, `mrs.tsx`, `status.tsx` | an extension cannot add a card; every card change touches three files |
| 7 | The domain is GitLab-shaped (done: step 6, but for Atlantis) | `MrSnapshot.atlantis`, `mergeStatus` in GitLab's words; GitHub and extensions map onto them | the fourth and fifth forge strain it |
| 8 | The demo is a parallel world wired by hand (done: step 4) | `context.tsx` swaps 13 values; `band.tsx` and `now.tsx` read the demo themselves | every new atom is wired twice, and real data can leak into a recording |
| 9 | Import cycles (done: step 1) | intake ↔ transcript, transcript → session → intake, session → poller → transcript, requests → links → intake → requests, settings ↔ avatar, core ↔ ext/core/git | moves are risky; module boundaries are only nominal |

Step 9 is done, as layers rather than folders. A top-level `packages/` cannot be: the installed plugin is the
`hexa-claude-mod/` folder alone and the engine loads only the mod's own files, and `ext/sdk.ts` is already a contract
extensions import where it is. So the shared layer is named in `scripts/check-layers.py` and checked (35 modules reach
no `$`, `claude-code`, `engine/` or `.tsx`); the pure parts that sat in mixed modules moved to leaves (`text.ts`;
`names.ts`: what a text names and how it is gathered, `take` and `pin`, which the live intake, the read-back and app/
share). `app/hexa-read.ts` is the first slice of a standalone app: Node reads a transcript with that layer and answers
the requests, tickets, links and cost the pane starts from, tested with `node --test`. Next for the app: a Node
executor behind the Reader (forges, Status), then a DOM renderer over view models; `app/` stays out of the public
release until then.

Step 8 is done: an extension brings data and cards of its own. `Ext.items` names, per kind, the keys it reads from
what the session holds (`Holds`: links, requests, tickets) and how one is read through a Reader; the `items` task keeps
each read in one atom, `items` (extension → `kind:key` → read), capped per extension and per answer. `Ext.cards` turns
those reads into rows (`CardView`), and Hexa draws them in its own look (pane/ext-card.tsx), so an extension never sees
an element; a card id is `<ext>.<card>` in the layout, and an unplaced one shows on its own tab. `ext/sdk.ts` carries
the contract and its version (`SDK_VERSION = 1`); a custom extension without `sdk: 1` is left out with a message. The
Sentry example (`/hexa extensions add sentry`) shows the whole path. JSON extensions are gone since: extensions are
TypeScript alone, one contract checked when it is copied in.

Step 7 is done, as a Reader rather than descriptors: an outside read takes `r`, a Reader (`engine/exec.ts`) made
where the work starts, in place of `$`. A function that takes a Reader may sit in a table, so a forge's reading is its
`ForgeDef.provider` (`snapshot`, `commit`) and a Status row its `Ext.status`; `snapshotOf`, the commit branches,
`extStatus` and the custom index's switches are gone. The Reader checks every command (GET only, read-only CLIs, curl
without writes and files from the extension's folder) and refuses before it runs; custom TypeScript extensions get a
Reader instead of `$`, so they cannot write. Multi-step reads stay plain code, so `gitlabSnapshot` needed no rewrite.
The review that followed (November 2026) found the command checks could be talked round
(`-XPOST`, `--field=`, curl's file flags): the Reader now allows flags by name, curl is gone in favour of `r.http`
(https, declared hosts, secrets sent by Hexa as Authorization alone), Jira and Slack read through `r.mcp`, and the
contract is `ext/reader.ts`, which `app/reader.ts` implements over Node (sdk 2).
Jira's MCP reads and Slack threads are still read outside the Reader.

Step 6 is done: the cards no longer know a forge. A job's `hint` is written by its forge's reading (GitLab's failure
causes in `glJob`), the merge state is a named `MergeState` every forge maps onto, links take a forge's mark and
repository from its `ForgeDef`, and Status takes CLIs and connectors from the extensions. Atlantis stays a field of its
own: a tool beside GitLab, which an `extras` list can take over when a second such tool comes.

Step 5 is done: a card is `(cx) => …`, handed no `$`; presses go through `cx.act` (closures the render's hook makes
over `actions.ts`), so every card sits in one table, `CARDS` in `pane/cards.tsx`, with its tab mark beside it, and its
id in `pane/card-list.ts`. The layout, the render and the tab marks all read that table; its type names every id, and
a test holds that no card takes `$`. The probe the plan asked for held: closures built in the hook carry `$` fine.
Cards still know services (GitLab failure reasons): that is step 6.

Step 4 is done: the pane, the band and the Now card read one World (`world/read.ts`), the session's or the demo's
(`demoWorld`, which keeps only the pane's folds and `live`); the demo's redraw is `live.demo`, so no `*-rev` toggle is
left. A test holds that the demo's World carries nothing of the session.

Step 3 is done: what the render read from module `let`s is now in the `live` atom (version, newer,
update, updating, refreshing, the pane open, the person's name, the avatar's frames and sleep, the band's finish, the
options), and the `*-rev` toggles are gone; the demo's one goes with step 4.

Step 2 is done too: `core.ts` is gone. The atoms and their accessors are in `engine/state.ts`, process and file
helpers in `engine/io.ts`, the version in `engine/version.ts`, the constants in `constants.ts`, a request's key and
links in `ext/core/git/refs.ts`, and `ForgeDef` in the contract (`ext/types.ts`). The diagram above shows the code
before these steps.

Step 1 is done: the modules import each other without a cycle (pure call rules in `calls.ts`, the title in
`title.ts`, the options in `opts.ts`, no re-exports from `links.ts`), and `scripts/check-cycles.py` fails on a new one.

Fixed already, found in the same review: four modules imported their types from the wrong file after the move into
`ext/core` (56 type errors nobody saw, now none), and the commit of an extension's forge that stayed "created".

## The target

One plugin still, with strict layers inside it: the plugin folder is what installs, so the "packages" stay layers
(scripts/check-layers.py), and other programs (app/) import them from there. Only one layer touches `$`.

```mermaid
flowchart TB
  subgraph engine [engine/ : the only code that touches $]
    hooks[hooks: events in]
    exec[executor: runs Reads<br/>GET only, read tools only, timeouts, cache]
    store[store: atoms, one World per render]
    sched[scheduler: kind × target, in-flight guards]
    intents[intents → effects<br/>presses, pins, layout writes]
  end
  subgraph pure [pure: no $, testable anywhere]
    domain[domain/<br/>Session, Request, Pipeline, Ticket,<br/>Thread, Risk, Link, Usage — forge-neutral]
    sdk[ext-sdk/<br/>versioned contract + helpers]
    exts[ext/core/*, ext/custom/*<br/>all one Ext contract]
    world[world/<br/>World: a typed snapshot; DemoWorld is one]
    view[view/<br/>World + layout → view models]
    config[config/<br/>layout, settings, extension folders, parsed]
  end
  subgraph ui [ui/]
    cards[cards: view model → tree<br/>no domain imports, no $]
  end
  hooks --> domain
  exts --> sdk --> domain
  sched --> exts
  sched --> exec --> store
  store --> world --> view --> cards
  cards -- intents --> intents
  config --> sched & view
```

### The central idea: effects as data

The engine will not let `$` into a function held in a table, which is why every service needs its own `switch`. Turn
it around: an extension never gets `$`. It describes what to read and how to understand the answer, and one executor
in `engine/` does the reading.

```mermaid
sequenceDiagram
  participant S as scheduler
  participant X as extension (pure)
  participant E as executor ($)
  participant St as store
  S->>X: plan(request target)
  X-->>S: [Read: cli glab GET …, Read: mcp jira getIssue …]
  S->>E: run the Reads
  E->>E: refuse a write, a tool not on the read list, a file outside the extension
  E-->>S: answers
  S->>X: parse(answers) — or plan again with them, for one more step
  X-->>S: Request { state, checks, approvals, … }
  S->>St: items[ext][key] = …
```

- **`providers`**: per kind of data (`request`, `commit`, `ticket`, `status`, or a kind of its own), `plan(target,
  answers so far) → Read[] | done` and `parse(answers) → domain object`. A `Read` is `{ cli: argv }`, `{ mcp: server,
  tool, args }` or `{ http: curl template }`. Planning again with the answers lets one provider read in several steps
  (a pipeline, then its jobs) without code that holds `$`.
- **`cards`**: a `CardSpec` (id, title, the data it shows, `toViewModel(World)`), drawn by generic card kinds in `ui/`
  (list, strip, key–value). An extension adds a card without touching Hexa.
- **`rules`**: what `Ext` has today (links, says, risk, badges, connector, logos).

What it buys:
- every `switch` goes; one executor, one scheduler table keyed by kind × target;
- read-only becomes code, in one place, for Hexa and every extension alike;
- one generic atom, `items: Record<extId, Record<key, { kind, data, fetchedAt, error }>>`, beside the typed core atoms:
  an extension can bring a new kind of data;
- a TypeScript extension is pure, so a bad one cannot write anywhere;

### Extensions from other people

| Way | How | For |
|---|---|---|
| copied in (today) | `~/.hexa/extensions/<name>/` copied into Hexa, pure descriptors checked against `ext-sdk` | a person's own services |
| a plugin of its own | the engine's cross-plugin route: Hexa adds a `$` noun in `engine.create`, the extension lists `hexa` under `dependencies` and hands over a pure descriptor (no callbacks, so no `$` across plugins) | extensions a company distributes through its marketplace |

### A standalone app

The pure layers (`domain/`, `ext-sdk/`, `ext/*`, `world/`, `view/`, the parsers: `shell.ts`, `urls.ts`, `view.ts`,
`usage-sum.ts`, the transcript readers, `parseLayout`, `parseExtension`) need nothing from Claude Code. An app reuses
them with a second executor (Node `child_process` and `fetch`) and a second renderer (DOM or React over the same view
models); a transcript tailer stands in for the engine's events.

```mermaid
flowchart LR
  subgraph shared [shared, pure]
    d[domain] --- s[ext-sdk] --- x[extensions] --- w[world] --- v[view models]
  end
  mod[Claude Code mod<br/>engine/ executor + pane renderer] --> shared
  app[standalone app<br/>Node executor + DOM renderer<br/>transcript tailer] --> shared
```

## The way there

Each step ships on its own, with every suite and the services golden file green.

```mermaid
flowchart TB
  s1[1 Break the import cycles<br/>leaf modules for TRACK, From, takeTitle;<br/>a test that fails on a cycle] --> s2
  s2[2 Split core.ts<br/>forge URLs → ext/core/git, run/cliGet → engine/io,<br/>atoms → engine/state; ForgeDef → ext/types] --> s3
  s3[3 Module lets into atoms<br/>version, newer, update, usage report, me, running;<br/>retire the *-rev toggles] --> s4
  s4[4 One typed World per render<br/>the demo becomes a World fixture] --> s5
  s5[5 Pure cards<br/>view model in, intents out;<br/>one CARDS table for layout, render and marks] --> s6
  s6[6 A forge-neutral domain<br/>checks for mergeStatus, extras for atlantis;<br/>failure hints from extensions] --> s7
  s7[7 The executor and Read descriptors<br/>JSON first, then commits, snapshots, status;<br/>the switches go] --> s8
  s8[8 Generic items and extension cards<br/>ext-sdk published with a version] --> s9
  s9[9 packages/: core, ext-sdk, view<br/>app/ starts on them]
```

| Step | Unlocks |
|---|---|
| 1–2 | safe moves; modules that mean what their names say |
| 3–4 | correct redraws, hot reload that keeps what is drawn, a demo that cannot leak |
| 5 | cards anyone can add; a card named once |
| 6 | forges beyond GitLab and GitHub on equal terms |
| 7 | read-only as code; no more switches; multi-step reads for extensions |
| 8 | extensions that bring their own data and cards |
| 9 | the standalone app, the landing page's live demo |

A probe belongs before step 5: the pane's presses already use closures built inside the render hook that capture `$`
(the folds, the tabs), so intents can be mapped there; a card table generated from one `CARDS` list works either way.

## After the November 2026 review: the next stages

The nine steps above gave Hexa its shape. The review that followed judged the concept right and
the way it is fed wrong in four places: one clock for every read, a file read where the engine streams, correctness in
module memory, and freshness the pane does not show. These stages fix that, each shipping on its own with every check
green.

```mermaid
flowchart TB
  a[A Live intake on engine events<br/>session.append for the person's prompts and the app's notes,<br/>session.measure for cost; reached through session.* or an engines range] --> b
  b[B One read-back, resumable<br/>one pass over the transcript at start, one parser,<br/>checkpoint offset + fingerprint in an atom] --> c
  c[C A scheduler over subjects<br/>cadence by state and pane visibility, backoff, one call at a time per host,<br/>summary first, detail on change, conditional requests] --> d
  d[D Extensions: disclosure and budgets<br/>import allowlist at sync, hosts and secrets shown,<br/>sdk as a range, wall-clock budgets] --> e
  e[E Freshness on the pane<br/>age when stale, unavailable distinct from passed]
  t[T Tests alongside every stage<br/>a large-transcript fixture with a time budget,<br/>a fixture per transcript format, a live look before release]
```

### A. Live intake on engine events

**Status (0.17.0-rc):** built for cost (`session.measure`) and background tasks' ends (their notification as it
arrives); not for the person's prompts or the title (`session.append` adds nothing there: probed); the app's notes
about child sessions wait for a live check.

- `session.append` hands every row with `origin` and `uuid` before it is stored. The person's prompt is a row with
  `origin.kind` human: `promptByPerson`'s tail poll (5 reads of 512 KiB per prompt) goes. The app's notes about child
  sessions and task notifications are rows too: `readNotes`' 64 MB-per-10 s scan shrinks to the read-back.
- `session.measure` pushes cost, limits and context when they move: the per-tick `refreshCost` becomes a reply to it,
  with a slow fallback.
- **Compatibility:** an event name the running build does not know refuses the whole module. Either state an
  `engines["claude-code"]` range in plugin.json (honoured from 2.1.323; it says `>=2.1.326` since the review: raise it to
  the build that has the events), or hook `session.*` and read `next.event`.
- **Verify first**, in a live desktop session: which door the app's notes come in by (`delivery`, `note`), that
  `origin.kind` is human for a typed prompt and not for a brief another session sent, and whether `custom-title`
  arrives as a row.
- Against: two paths (events live, file at start) must agree; the services golden file and a replay test hold them
  together.

### B. One read-back, resumable

**Status (0.17.0-rc):** built (the `readback` atom, `READBACK_V`, a 30 MB test under a time budget).

- Today three readers walk the file (intake's rescan, the notes and tokens, and until this review the creative
  replay). One pass at start feeds intake, the notes, the tokens and the creative read-back; after it, live events and
  a tail read of what was appended.
- The checkpoint (`{ path, offset, size, head fingerprint }`, as Vector and Filebeat keep theirs) and the running sums
  go in a small atom, so a reload resumes instead of starting from byte 0; a file that shrank or whose first KiB
  changed is read again from the start.
- Parse defensively and count what was not understood: the format is internal and changes between versions.
- A rule that changed still applies to the whole session: a rule change bumps the checkpoint's version and the next
  load reads from 0.
- Against: sums kept across loads are wrong after a price change until the version moves; the version is part of the
  checkpoint for that reason.

### C. A scheduler over subjects

**Status (0.17.0-rc):** built: GitLab's two-step read, one call at a time per host, `Retry-After`, ×5 while nobody (Status excepted: it feeds the kube prod warning)
looks. Not built: GitHub conditional requests (`gh` unprobed; gitlab.com counts a 304 anyway) and a batched Jira read
(no verified Atlassian MCP search tool). Cadences stay 30 s / 60 s for requests: one call each now.

- A subject is something outside Hexa reads: a request, a commit's pipeline, a ticket, an extension's item, a Status
  row. Each has a cadence by its state: running pipeline 15–30 s, open and idle 2–5 min, merged until its deploy ends,
  then 15 min until it leaves; a ticket 2–5 min.
- While the pane is closed and the band off, cadences stretch (×5); ↻, the session touching a subject, or the pane
  opening reads it at once.
- One call at a time per host; `Retry-After` and rate-limit headers honoured; a failure waits 15 s doubling to 10 min
  (done).
- Summary first, detail on change: GitLab reads the MR alone and fetches jobs, discussions, approvals and statuses
  only when `updated_at` or the head pipeline moved, with a full read every 5 minutes (approvals and
  Atlantis may then show up to 5 minutes late). GitHub: REST with `If-None-Match` and a kept ETag (a 304 does not count
  against the limit) or one GraphQL query for all held PRs; `gh api --cache` is a TTL cache and must not be used for
  CI status.
- Jira: one batched read of the held keys for what changed, the full ticket only then (verify which Atlassian MCP read
  tool does a JQL search before naming it).
- Against: a scheduler is more code than a tick; it replaces the per-module clocks that are already in five files.

### D. Extensions: disclosure and budgets

**Status (0.17.0-rc):** built: the import allowlist, `/hexa extensions` disclosure, budgets on every read, a card blanked
after three failures in a row. Not built: `sdk` as a range with shims (one sdk so far).

- Done in the review: sync refuses an extension whose files import anything but `../../sdk` and files of its own
  folder (a contract is not a sandbox: same process, same privilege).
- `/hexa extensions` lists each extension's hosts, secret files and cards, and says when they grew since the last load.
- `sdk` as a range with a deprecation window, the host shimming the previous major (VS Code, Raycast, Grafana do).
- Wall-clock budgets on every read and a card blanked after repeated failures (a synchronous loop still freezes the
  pane: only a process would stop it, which a mod cannot have).
- Later, if needed: an MCP read list on `Ext`, shown in the disclosure.

### Beside the stages: prices

**Status (0.17.0-rc):** built (`modelPricing` from the managed settings).

- Price with Claude Code's `modelPricing` managed setting when an organisation sets it (read through `settings.read`),
  so Hexa's cost agrees with Claude Code's own; `PRICES` stays the list-price fallback. Cross-check `usage-sum` by hand
  with ccusage (`--offline`) during development, never as a dependency.

### E. Freshness on the pane

**Status (0.17.0-rc):** built for requests and Jira tickets (and extensions' cards through D).

- A card says its age only when its data is stale or its read failed, and "unavailable" never looks like "passed"
  (CCMenu's grey icon).
- What "stale" is per card: twice its cadence.

### T. Tests

**Status (0.17.0-rc):** the large-transcript test is in; a fixture per transcript format and the live look remain.

- A scrubbed transcript of tens of MB as a fixture, read back under a time budget (the hook's own budget is 10 s).
- One small fixture per Claude Code version that changed the transcript's format, read by the same parser.
- A live look in a desktop session (and a screenshot) before a release: the suites cannot see the pane as drawn.
