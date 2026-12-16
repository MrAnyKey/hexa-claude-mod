# Extensions

Everything Hexa knows about one service sits in one extension: its link kinds, MCP servers and connector row, the
avatar's badge, what its calls say the session works on, its risky commands, its CLI login for Status, its logos, and
the reading of its data. The core walks the registry (`src/ext/index.ts`) in order; the first extension that answers
wins, so the order is behaviour.

## Two kinds

```mermaid
flowchart TB
  subgraph hexa [Inside Hexa: src/ext/]
    core[core/&lt;category&gt;/<br/>shipped with Hexa]
    custom[custom/&lt;name&gt;/<br/>copied in from ~/.hexa]
  end
  subgraph home [~/.hexa/extensions/ : yours, kept across updates]
    ts[&lt;name&gt;/index.ts<br/>TypeScript]
  end
  ts -- copied at start,<br/>checked, loaded on reload --> custom
  core --> registry[(ext/index.ts<br/>EXTS)]
  custom --> registry
```

| | Shipped (`core/`) | Yours (TypeScript) |
|---|---|---|
| Where | `src/ext/core/<category>/` | `~/.hexa/extensions/<name>/index.ts`, beside its `config.json` and secrets |
| Can do | everything | everything the `Ext` contract offers (ext/sdk.ts), reading through a Reader, never `$` |
| Loaded | with Hexa | after `/reload-plugins`, once copied in |
| After a Hexa update | new version | copied in again, reload asked |

Extensions are TypeScript only: one contract, type-checked when it is copied in, the same for Hexa's own and yours.

### Categories of the shipped ones

```mermaid
flowchart LR
  core[ext/core] --> git[git<br/>git, gitlab, github, forgejo]
  core --> trackers[trackers<br/>atlassian: Jira, Confluence]
  core --> chats[chats<br/>slack]
  core --> creative[creative<br/>Blender, Resolve, renders]
  core --> cloud[cloud<br/>aws, kube]
  core --> obs[observability<br/>datadog]
  core --> docs[docs<br/>Google Docs, Sheets, Slides, Drive]
  core --> other[other<br/>Argo CD, runtimes]
```

## The contract: `Ext`

An extension is an `Ext` (`src/ext/types.ts`). Every field is optional except `id`, and every rule is pure.

| Field | What it answers |
|---|---|
| `link(url, parts)` | what a URL on its hosts is: a kind (its logo) and a short label |
| `server`, `uses`, `connector` | its MCP servers, the tools that count as using it, its Status row |
| `says(tool, input)` | what an MCP call says the session works on (requests, tickets, links) |
| `cli`, `cliRequests`, `requestCmd` | its forge CLI and the requests a command of it names |
| `risk(prog, step)` | what a shell step of its programs risks (red or amber) |
| `mcpBadge`, `shellBadge` | the avatar's badge while it is used |
| `logos` | its marks, by name |
| `forge` | a git forge: its requests' URL pattern, hosts, paths, how it writes a number, its mark, the repository a page names (`repo`) |
| `status(r, ctx)` | its Status row, read through `r` |
| `hosts` | where its `r.http` reads may go: `api.example.com`, `*.example.com`, or a function of its `config.json` |
| `sdk` | the contract it was written for (`SDK_VERSION` in `ext/sdk.ts`); a custom extension must say it |
| `items` | data of its own, by kind: which keys it reads (from what the session holds) and how one is read |
| `cards` | cards of its own, drawn by Hexa from what `view` makes of its items |

An extension never gets `$`. What reads outside takes `r`, a Reader (the contract and its checks in
`src/ext/reader.ts`, run over `$` by `engine/exec.ts`). Anything it does not let through is refused (`Refused`) before
it runs:

| | What it lets through |
|---|---|
| `r.http(url, { auth, headers })` | a GET over https to a host the extension declares in `hosts`; the secret (`auth: { bearer: 'token' }`, `{ basic: { user, secret: 'token' } }`, or `{ header: 'DD-API-KEY', secret: 'token' }` for an API that names its own header) is a file in the extension's folder, read by Hexa and sent only in that header; a header the extension sets itself may not carry one |
| `r.run(argv)`, `r.json(argv)`, `r.get(cli, host, endpoint)` | `glab`/`gh api` with one `--method GET`, one endpoint (not `graphql`) and only the flags a GET carries (`--hostname`, `--paginate`, `-H`, `--jq`, `-i`, `--silent`, `--cache`); their `auth status`; `kubectl config current-context` and `config view` without `--raw`. No curl, no other program |
| `r.mcp(server, tool, args)` | Hexa's own reads (Jira, Slack) alone: a tool on the Reader's own list, never one whose name says it writes. An extension's Reader has no list (below) |

Every read has a wall-clock budget (`r.http` 20 s, `r.mcp` 30 s, an item's whole read 60 s), calls to one host go one
at a time, and a 429/503 with `Retry-After` pauses that host. An item whose read failed three times in a row, for every
item of a card, turns the card into one "unavailable" line. `/hexa extensions` lists each loaded extension's hosts,
secret files and cards.

Errors an extension can tell apart by `name`: `Refused`, `NoSecret` (the secret's file is missing or empty),
`Offline` (nothing answered), `McpUnavailable`. A status code is an answer, not an error: `r.http` resolves with
`{ status, ok, headers, text }`.

So the reading sits on the definition, and Hexa reaches every forge and every Status row the same way:

```ts
const forge: ForgeDef = { id: 'bitbucket', request, ofHost, requestPath: 'pull-requests', readable: true,
  provider: { snapshot: (r, request, ctx) => snapshot(r, request, ctx) } }
export const ext: Ext = { id: 'bitbucket', sdk: SDK_VERSION, forge, hosts: ['api.bitbucket.org'], logos, link,
  status: (r, ctx) => status(r, ctx) }

async function snapshot(r: Reader, request, ctx) {
  const res = await r.http(`https://api.bitbucket.org/2.0/repositories/${request.project}/pullrequests/${request.iid}`,
    { auth: { basic: { user: ctx.config.email, secret: 'token' } } })
  if (!res.ok) throw new Error(`Bitbucket ${res.status}`)
  /* … JSON.parse(res.text) … */
}
```

### Why https and declared hosts, and no MCP for extensions

- **A redirect.** The engine's `$.http.fetch` follows redirects; on a redirect to another origin it sends neither the
  Authorization header nor any other header of Hexa's (checked on engine 2.1.330 against two local servers), so a
  token reaches only the origin it was meant for. Hexa cannot see where a redirect went (the answer has no final URL),
  so the check that matters is before the send: https, a declared host. `app/reader.ts` (Node) follows a redirect on
  the same origin alone and refuses one elsewhere, as Node's fetch would keep custom headers.
- **No process.** curl let an extension write a file (`-o`, `-D`, `--trace`, `-c`), read one (`-H @file`, `-K`,
  `file://`) or send (`-d`, `-XPOST`) with spellings a list of refused flags kept missing. `r.http` has no flag to get
  wrong.
- **No MCP list for extensions.** `$.mcp.call` runs with no permission prompt, the engine says nothing before a call
  about whether a tool reads (`isReadOnly` reaches a `tool.check` hook, never a caller of `$.tool.check`), and a tool's
  name proves nothing (a database server's `query` can drop a table). Hexa's own reads use a short fixed list. An
  extension that needs an MCP read can be given one later without breaking anything (a list on `Ext`, shown by
  `/hexa extensions`).

### From sdk 1 to sdk 2

sdk 1 extensions read with curl through `r.run`; sdk 2 (`SDK_VERSION = 2`) reads with `r.http` and declares `hosts`.
An extension whose files import anything but `../../sdk` and files of its own folder is left out too, with the import
named: a Reader is a contract, not a sandbox, and Hexa's own modules are not part of it.

An sdk 1 extension is left out with a message saying so: one that says `sdk: 1`, and one that says `sdk: SDK_VERSION`
but still runs `['curl', …]` (the 0.16 examples said `SDK_VERSION`, so the number alone cannot tell them). In `~/.hexa/extensions/<name>/`: replace `r.run(['curl', …])`
with `r.http(url, { auth })`, add `hosts`, set `sdk: SDK_VERSION`. For the two examples, delete the old `index.ts` and
run `/hexa extensions add <name>` (it writes only the files that are missing, so `config.json` and `token` stay).

A forge's reading speaks Hexa's vocabulary: the request's `mergeStatus` is a `MergeState` (`mergeable`,
`not_approved`, `ci_must_pass`, `conflict`…), and each job may carry a `hint`, what to do about it in the forge's own
words; the cards show both without knowing the forge.

`ctx` is `{ dir, config }`: the extension's folder in `~/.hexa/extensions` and its `config.json`. Settings and
secrets stay in that folder.

## Data and cards of its own

An extension can bring a kind of data Hexa does not know (a Sentry issue, a deploy, a Linear ticket) and a card that
shows it. Hexa does the reading on its clock and the drawing in its own look; the extension says only what to read and
what the rows are.

```ts
import { SDK_VERSION } from '../../sdk'
import type { Ext } from '../../sdk'

export const ext: Ext = {
  id: 'sentry',
  sdk: SDK_VERSION,
  hosts: ['sentry.io'],
  link: u => (/\.sentry\.io$/.test(u.hostname) ? { kind: 'Sentry', label: u.pathname } : null),
  items: {
    issue: {
      every: 120_000,
      // Keys come from what the session holds: here its Sentry links. Never the service at large.
      keys: h => h.links.filter(l => l.kind === 'Sentry').map(l => idOf(l.url)),
      read: (r, id) => r.http(`https://sentry.io/api/0/issues/${id}/`, { auth: { bearer: 'token' } }).then(a => JSON.parse(a.text)),
    },
  },
  cards: [{ id: 'issues', title: 'Sentry', view: items => ({ rows: items.map(rowOf), count: items.length, dot: 'red' }) }],
}
```

```mermaid
flowchart LR
  holds[what the session holds<br/>links, requests, tickets] --> keys[items.kind.keys]
  keys --> tick[items task in the tick<br/>each key on its kind's clock] --> reader["read(r, key, ctx)<br/>through the Reader"]
  reader --> atom[("items atom<br/>ext → kind:key → read")]
  atom --> world[World.items] --> view["card.view(items)"] --> drawn[drawn by Hexa<br/>pane/ext-card.tsx]
```

- **Keys** come from `Holds` (the session's links, its requests, its tickets) and nothing else, so the card stays the
  session's own. At most 50 per extension; a kind is read again no sooner than every 15 s; what the session no longer
  holds is dropped.
- **A read** is kept as it came, with when and why it failed; an answer over 8 KB of JSON is kept as an error. Keep only
  what the card shows.
- **A card's rows** are `{ label, url?, value?, tone?, logo?, at? }`; `count` shows by its title and on its tab, `dot`
  (`red`, `amber`, `teal`), of which a tab shows the red one alone. A card with no reads does not show (nor in the demo, whose World holds none). A
  `view` that throws blanks its own card, with a line saying why.
- **Where it shows**: `<ext id>.<card id>` in the layout file (`sentry.issues`), like any card; one the layout does not
  place shows on its `tab`, or the first.

`/hexa extensions add sentry` makes this example in `~/.hexa/extensions/sentry/`.

## How a TypeScript extension gets loaded

The engine runs only files inside Hexa's own folder, imported by name. So Hexa copies yours in and writes the import
list itself:

```mermaid
sequenceDiagram
  participant T as Tick (custom task, every minute)
  participant H as ~/.hexa/extensions
  participant P as Hexa's src/ext/custom
  participant V as claude plugin validate
  participant U as Person
  T->>H: list folders with index.ts
  T->>P: copy the .ts files that differ
  T->>P: write index.ts (imports each ext by name,<br/>one without sdk 2 is left out with a message)
  T->>V: check Hexa's folder
  alt the check fails
    T->>P: put the previous index back (Hexa still loads)
    T->>U: toast: what failed
  else it passes
    T->>U: toast: your extensions changed, /reload-plugins
  end
  U->>U: /reload-plugins
  Note over P: ext/index.ts appends CUSTOM after Hexa's own,<br/>their forges join FORGES
```

After a Hexa update its folder is new and holds none of them: the next tick copies them in again and asks for the
reload. `/hexa extensions sync` does it at once.

## Writing one: Bitbucket as the example

`/hexa extensions add bitbucket` makes `~/.hexa/extensions/bitbucket/` with:

```
index.ts       the extension (a copy of Hexa's src/ext/examples/bitbucket/index.ts)
config.json    { "email": "" }
README.md      how to set it up
token          you add it: an Atlassian API token, one line
```

It registers a forge for `bitbucket.org/<workspace>/<repo>/pull-requests/<n>`, reads a request and its build
statuses with `r.http` from `api.bitbucket.org` alone (Hexa reads the token from the `token` file and sends it there
itself, so the extension's code never sees it), and says in Status whether the token works.

### Compared with GitLab

| | GitLab (shipped) | Bitbucket (example) |
|---|---|---|
| Title, state, branches, updated | yes | yes |
| Approvals | required, left, by whom | by whom |
| Merge state | GitLab's own | from draft, checks and approvals |
| Pipeline | jobs by stage, failures with reasons | checks as one stage |
| Bot threads, Atlantis, post-merge deploy | yes | not yet |
| Requests found in commands and MCP calls | yes | links only |
| Status row | glab login | token check |

## Skills: Claude writes them for you

Hexa ships two skills with the plugin. Ask Claude for an extension ("add Linear to Hexa") or a theme ("make me a Hexa
theme") and it follows them:

- `hexa-extension`: where the files go, the sdk 2 contract, reading through `r`, data and cards, `/hexa extensions
  sync` and the reload.
- `hexa-theme`: a pane theme, which is not an extension but a JSON file in `~/.hexa/themes`
  ([configuration.md](configuration.md#pane-themes)): the roles, one that reads on a light and a dark scheme, and a
  contrast check (`skills/hexa-theme/contrast.mjs`, WCAG ratios over both schemes' pane).

## Rules for any extension

- Read-only against real systems. Every extension reads through a Reader, which refuses anything but a read; an
  extension is never handed `$`, so it has no other way out. It still sees what the session holds (its `Holds`) and
  may send it to its own hosts in a GET, so read an extension before copying it into `~/.hexa/extensions`, as any code.
- Pure rules; outside reads through `r`.
- Settings and secrets in the extension's own folder.
- `test/services.test.tsx` holds every shipped rule's answers over a fixed corpus: a change that alters one fails it.
