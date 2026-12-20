import type { ShellStep } from '../shared/shell'
import type { Reader } from './reader'
import type { MrSnapshot, MrTarget, SpAccess, SpLink } from '../../types'

// A service Hexa knows (GitLab, Atlassian, Slack, AWS, …), as one extension: everything the mod reads about that
// service in one place. The core walks the registry (ext/index.ts) in its order, and the first extension that answers
// wins, so the order is part of the behaviour.
//
// Everything here is pure: rules over a tool's name, its input, a shell step or a URL. What reads outside (a forge's
// request, a Status row, an extension's own data) takes a Reader (engine/exec.ts), never `$`, so it can sit on the
// definition: one path serves every extension, and the Reader refuses anything but a read. Extensions written outside
// Hexa import these through ext/sdk.ts, which carries the contract's version.

export type From = 'person' | 'engine' | 'action' | 'service'
export type Said = { text: string; from: From }
export type Risk = { level: 'red' | 'amber'; label: string; detail: string }
export type Mark = (label: string) => Risk
// A step's arguments, with its subcommand: the first word that is neither a flag nor a flag's value.
export type StepArgs = { words: string[]; a: string[]; sub: string; text: string; red: Mark; amber: Mark }

export type Ext = {
  id: string
  // The name a write through its MCP carries in a risk's label ("GitLab: merge merge request"); without one, the
  // server's own name.
  label?: string
  // Its MCP servers, by the server's part of a tool's name (`mcp__<server>__<tool>`).
  server?: RegExp
  // A place people share: a write through its MCP (a message, an issue, a merge) is a risk.
  shared?: boolean
  // Its MCP tools, by the whole tool name: which connector a call used (the Status card lists those).
  uses?: RegExp
  // A connector row in the Status card: the name, and a tool its server is known to expose.
  connector?: { name: string; sign: RegExp }
  // An MCP call to a place people work in: its answer may name the threads and pages the session works in.
  service?: RegExp
  // The link kinds a service call's input or answer may add, and which of those links count (a Slack thread, not a
  // whole channel).
  serviceKinds?: string[]
  keepFromService?: (url: string) => boolean
  // What a URL on its hosts is: a kind (its logo key) and a short label; null when the URL is not its own.
  link?: (u: URL, parts: string[]) => { kind: string; label: string } | null
  // The badge (a LOGOS key) for a call on its MCP, and for a shell command that runs its programs.
  mcpBadge?: (tool: string) => string | undefined
  shellBadge?: (steps: ShellStep[]) => string | undefined
  // An MCP call whose answer it reads (a document's title), live and in the transcript's read-back.
  notes?: (tool: string, input: any) => boolean
  // What an MCP call says the session works on; null when the call is not one of its own.
  says?: (tool: string, input: any) => Said[] | null
  // Requests an MCP call names by project and number alone, as `group/project!12`: found in its answer.
  saysByNumber?: (tool: string, input: any) => string[] | null
  // Its forge CLI (`glab`, `gh`): the requests a step of it names, and the subcommand that takes a request's number.
  cli?: string
  cliRequests?: (args: string[], env: Record<string, string>) => string[]
  cliRequestsByNumber?: (args: string[], env: Record<string, string>) => string[]
  requestCmd?: string
  // What a shell step of its programs risks.
  risk?: (prog: string, s: StepArgs) => Risk | null
  // Its Status row: its CLI's login, or what its folder's settings reach. Read through `r`, never `$`. `ctx`: a custom
  // extension's folder and config.json.
  status?: (r: Reader, ctx?: any) => Promise<SpAccess | null>
  // Its logos, by LOGOS key.
  logos?: Record<string, string>
  // A git forge it adds (a custom extension's; Hexa's own are listed in core/git/forges.ts). Readable when its
  // `provider` reads requests.
  forge?: ForgeDef
  // The contract it was written for (SDK_VERSION in ext/sdk.ts): a custom extension must say it.
  sdk?: number
  // The hosts its http reads (`r.http`) may reach: `api.example.com`, or `*.example.com` for any name under it; a
  // function of its config.json when the person sets the address (a self-hosted server). None: no http.
  hosts?: string[] | ((config: Record<string, any>) => string[])
  // Data of its own, by kind: what it reads about the things this session holds (ItemKind), kept in one atom.
  items?: Record<string, ItemKind>
  // Cards of its own, drawn by Hexa from what `view` makes of its items (ExtCard).
  cards?: ExtCard[]
}

// ---------- an extension's own data and cards

// What the session holds, for an extension to pick its keys from: only this, never the service at large, so what it
// shows stays the session's own (the links it has, the requests it opened, the tickets it worked).
export type Holds = { links: SpLink[]; targets: MrTarget[]; tickets: string[] }
// One kind of data: the keys it reads (from what the session holds; at most ITEM_CAP), how often each is read again,
// and how one is read, through `r`. The answer is kept as it is (small: ITEM_BYTES of JSON at most).
export type ItemKind = {
  every: number
  keys: (h: Holds) => string[]
  read: (r: Reader, key: string, ctx?: any) => Promise<unknown>
}
// One read, as kept: its kind, its answer, when, and why it failed.
// `fails`: how many reads in a row failed (absent once one succeeds).
export type Item = { kind: string; key: string; data: unknown; fetchedAt: number; error?: string; fails?: number }
// A card's row: a label (a link when `url`), a value after it, a tone for its dot, a logo (a LOGOS key), its age.
export type Tone = 'red' | 'amber' | 'teal' | 'green' | 'subtle'
export type CardRow = { label: string; url?: string; value?: string; tone?: Tone; logo?: string; at?: number }
// What a card shows: its rows, a count by its title, and the mark its tab shows when it is not open.
export type CardView = { rows: CardRow[]; count?: number; dot?: 'red' | 'amber' | 'teal' }
// A card of its own: `<ext id>.<id>` in the layout file; in `tab` (a tab's id, by default the first) when the layout
// does not place it. `view` turns its items (every read of its kinds, as kept) into rows; null: nothing to show, so no
// card.
export type ExtCard = {
  id: string
  title: string
  logo?: string
  tab?: string
  view: (items: Item[]) => CardView | null
}

// A git forge, as the core needs it to know a request when it sees one and to write its links: pure, with no imports of
// the core, so the core can read it. Its reading (a request, a commit's pipeline) is its `provider`, through a Reader;
// a forge with `readable: false` shows by its link alone.
export type ForgeDef = {
  // As kept in the session's state (`MrTarget.forge`): 'gitlab' | 'github' | 'gitea', or a plugin's id.
  id: string
  // A request's URL: host, project and number.
  request: RegExp
  // URLs its pattern takes that belong to a forge before it.
  notMine?: RegExp
  // Whether a host runs it, when nothing else says (the last forge takes every host).
  ofHost: (host: string) => boolean
  // How it writes a request's number (`!12`, `#12`) and the paths of a request and a commit.
  ref: string
  requestPath: string
  commitPath: string
  readable: boolean
  // Read only through the session's own MCP server for it, when it has one (Forgejo, Gitea).
  mcpReads?: boolean
  // How Hexa reads its requests and its commits: through `r`, a Reader (engine/exec.ts), never `$`, so these can sit
  // on the definition and one path serves every forge. `ctx`: a custom extension's folder and config.json.
  provider?: {
    // `prev`: the snapshot kept from the last read, for a forge that reads the detail only when something moved.
    snapshot: (r: Reader, t: MrTarget, ctx?: any, prev?: MrSnapshot) => Promise<MrSnapshot>
    commit?: (r: Reader, t: { host: string; project: string }, sha: string) => Promise<{ sha?: string; title?: string; url?: string; status: string; pipelineUrl?: string; jobs: any[] }>
  }
  // The repository a page's path names, for a link's label (default: its second part, owner/<repo>).
  repo?: (parts: string[]) => string | undefined
  // The logo its requests show by (a LOGOS name); '' none.
  mark?: string
}
