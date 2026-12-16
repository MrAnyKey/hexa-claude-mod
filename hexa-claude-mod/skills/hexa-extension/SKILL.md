---
name: hexa-extension
description: Write a custom extension for the Hexa pane (the Hexa plugin's session pane beside the chat) - a new service's links, a git forge's requests, a Status row, or data and a card of its own. Use when someone asks to add a service, forge, tracker or card to Hexa, or to write or fix a Hexa extension. For colours alone use hexa-theme.
---

# Writing a Hexa extension

Everything Hexa knows about one service sits in one extension: its link kinds and logos, what its MCP calls say the
session works on, its risky commands, its Status row, a git forge's requests, and data with a card of its own. A
custom extension is TypeScript in the person's Hexa home; Hexa copies it in, type-checks it and loads it.

## Where the files go

```
~/.hexa/extensions/<name>/      (~/.hexa, or the folder HEXA_HOME names)
  index.ts       the extension: `export const ext: Ext`
  *.ts           more files of its own, if it needs them
  config.json    the person's settings, handed over as ctx.config
  token          a secret, one per file, read by Hexa (never by the code)
  README.md      how to set it up
```

- `<name>`: 2–31 lowercase letters, digits and dashes, starting with a letter, not a word TypeScript keeps. Hexa sets
  the extension's `id` (and its forge's) to it.
- Nothing of an extension lives anywhere else, and never edit Hexa's own folder.
- Start from an example: `/hexa extensions add bitbucket` (a forge and a Status row), `add sentry` (data and a card),
  Add writes only the files that are missing. Colours are not an extension: a pane theme is a JSON file in
  `~/.hexa/themes` (the hexa-theme skill).

## The contract (sdk 2)

```ts
import { SDK_VERSION } from '../../sdk'
import type { Ext } from '../../sdk'

export const ext: Ext = {
  id: 'linear',
  sdk: SDK_VERSION,          // required: one without it is left out
  label: 'Linear',
  hosts: ['api.linear.app'], // where r.http may go
  link: (u, parts) => (u.hostname === 'linear.app' && parts[1] === 'issue' ? { kind: 'Linear', label: parts[2] ?? '' } : null),
}
```

Imports: `'../../sdk'` and files of the extension's own folder, nothing else (sync refuses anything more). Every field
but `id` and `sdk` is optional; every rule is pure.

| Field | What it answers |
|---|---|
| `link(url, parts)` | what a URL on its hosts is: a kind (its logo) and a short label |
| `logos` | its marks, by kind: small SVG strings |
| `server`, `uses`, `connector` | its MCP servers, the tools that count as using it, its Status row's connector |
| `says(tool, input)` | what an MCP call of it says the session works on (requests, tickets, links) |
| `risk(prog, step)` | what a shell step of its programs risks: red or amber, with a label |
| `mcpBadge`, `shellBadge` | the avatar's badge while it is used |
| `forge` | a git forge: its request URL pattern, hosts, how it writes a number, `provider.snapshot(r, request, ctx)` |
| `status(r, ctx)` | its Status row, read through `r` |
| `hosts` | hosts its reads may reach: `'api.example.com'`, `'*.example.com'`, or `config => [...]` |
| `items` | data of its own by kind: `keys` from what the session holds, `read(r, key, ctx)`, `every` ms |
| `cards` | cards drawn by Hexa: `{ id, title, logo?, tab?, view: items => ({ rows, count?, dot? }) }` |

The full types are in Hexa's `src/ext/types.ts`, exported by `src/ext/sdk.ts`; the examples are in `src/ext/examples/`.
Read them before writing a field you have not used.

## Reading: only through `r`

An extension never gets the engine. What reads outside takes `r`, a Reader that refuses anything but a read before it
runs:

- `r.http(url, { auth, headers })`: a GET over https to a host in `hosts`. The secret is a file in the extension's
  folder, named in `auth`: `{ bearer: 'token' }`, `{ basic: { user: ctx.config.email, secret: 'token' } }`, or
  `{ header: 'X-API-Key', secret: 'token' }`. Hexa reads the file and sends it only in that header; the code never sees
  it. Returns `{ ok, status, text }`.
- `r.run(argv)`, `r.json(argv)`: `glab`/`gh api` with one `--method GET` and one endpoint, their `auth status`, and
  `kubectl config current-context|view`. No curl, no other program.
- No MCP calls for extensions.

Errors to tell apart by `name`: `Refused`, `NoSecret` (the secret's file is missing or empty), `Offline`. Throw a short
message for a card row ("no token", "token refused", "not found").

`ctx` is `{ dir, config }`: the extension's folder and its `config.json`.

## Data and a card

- `keys` come from `Holds` alone (`h.links`, `h.targets`, `h.tickets`): what this session works on, never the service
  at large. At most 50 keys; a kind is read no sooner than every 15 s.
- Keep only what the card shows: an answer over 8 KB of JSON is kept as an error.
- A row is `{ label, url?, value?, tone?, logo?, at? }`, tone `red`, `amber`, `teal`, `green` or `subtle`. A `view`
  that throws blanks its own card; return `null` for no card.
- The card's place: `<name>.<card id>` in `~/.hexa/config/layout.json`, or its `tab`.

## Rules

- Read-only: GET only, no writes anywhere.
- Pure rules; outside reads through `r`.
- Settings in `config.json`, secrets as files beside it; never a secret in `index.ts` or in the chat.
- A README in the folder saying what it shows and the steps to set it up (which token, which scopes, which file).

## Load it and check it

1. `/hexa extensions sync`: copies it into Hexa, type-checks Hexa with it and answers with every extension, its hosts,
   secret files and cards, or the problem (a refused import, no `sdk`, a type error). Hexa also syncs every minute.
2. `/reload-plugins` when Hexa asks for it.
3. Open a link or request of the service in the session and look at the pane: its logo on the link, its card, its
   Status row. `/hexa extensions` lists what loaded.

A failing check leaves the extension out and Hexa loads without it; fix what the answer names and sync again.
