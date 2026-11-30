import { SDK_VERSION } from '../../sdk'
import type { CardRow, Ext, Item, Reader } from '../../sdk'

// A custom Hexa extension with data and a card of its own: the Sentry issues this session works on. A Sentry issue's
// link the session has (one the person sent, one a call opened) becomes a row in a "Sentry" card: its title, how
// often it happened, whether it is still open, when it was last seen.
//
// It lives in ~/.hexa/extensions/sentry/ beside its settings: `config.json` holds the API's address (`api`, Sentry's
// own by default), and a file `token` holds a Sentry auth token with read scopes. Hexa reads the token from that file
// and sends it only to the hosts `hosts` names (sentry.io, or the host of `api`), over https, as the Authorization
// header: the extension never sees it. Read-only: `r.http` sends GET alone.
//
// What it shows comes only from what the session holds (`keys` gets the session's links, never Sentry at large), and it
// never gets `$`: it reads through `r`, a Reader (`r.http` here).

type Ctx = { dir: string; config: Record<string, any> }

// A plain mark (not Sentry's own): a ringed exclamation.
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="none" stroke="#a985f0" stroke-width="1.6"/><rect x="7.2" y="4" width="1.6" height="5" rx=".8" fill="#a985f0"/><circle cx="8" cy="11.4" r="1" fill="#a985f0"/></svg>'

// An issue's page: `<org>.sentry.io/issues/<id>/` or `sentry.io/organizations/<org>/issues/<id>/`.
const ISSUE = /\/issues\/(\d+)/
const isSentry = (host: string) => /(^|\.)sentry\.io$/i.test(host)
// The API's address: config.json's `api`, Sentry's own by default.
const apiOf = (config: Record<string, any>) => String(config.api || 'https://sentry.io').replace(/\/+$/, '')

export const ext: Ext = {
  id: 'sentry',
  sdk: SDK_VERSION,
  label: 'Sentry',
  logos: { Sentry: LOGO },
  // Where its reads may go: the API's host alone (sentry.io, or the person's own Sentry).
  hosts: config => [new URL(apiOf(config)).hostname],
  link: (u, parts) => (isSentry(u.hostname) && ISSUE.test(u.pathname) ? { kind: 'Sentry', label: `issue ${ISSUE.exec(u.pathname)![1]}${parts[0] === 'organizations' ? ` · ${parts[1]}` : ''}` } : null),
  items: {
    // Each Sentry issue among the session's links, read again every 2 minutes.
    issue: {
      every: 120_000,
      keys: h => h.links.filter(l => l.kind === 'Sentry' && ISSUE.test(l.url)).map(l => ISSUE.exec(l.url)![1]!),
      read: (r, id, ctx) => issue(r, id, ctx),
    },
  },
  cards: [{ id: 'issues', title: 'Sentry', logo: 'Sentry', view: items => view(items) }],
}

type Issue = { title: string; status: string; level: string; count: number; users: number; lastSeen: number; url: string }

async function issue(r: Reader, id: string, ctx: Ctx): Promise<Issue> {
  // Short, for the row: what is wrong and what to do lives in the README.
  const res = await r.http(`${apiOf(ctx.config)}/api/0/issues/${id}/`, { auth: { bearer: 'token' } }).catch((x: Error) => {
    throw new Error(x.name === 'NoSecret' ? 'no token' : x.name === 'Offline' ? 'no connection' : x.message)
  })
  if (res.status === 401 || res.status === 403) throw new Error('token refused')
  if (res.status === 404) throw new Error('not found')
  if (res.status !== 200) throw new Error(`Sentry ${res.status || 'answered oddly'}`)
  const j = JSON.parse(res.text)
  // Only what the card shows is kept.
  return {
    title: String(j.title ?? j.culprit ?? `issue ${id}`),
    status: String(j.status ?? ''),
    level: String(j.level ?? ''),
    count: Number(j.count ?? 0),
    users: Number(j.userCount ?? 0),
    lastSeen: Date.parse(String(j.lastSeen ?? '')) || 0,
    url: String(j.permalink ?? ''),
  }
}

// Open errors first, then open warnings, then the rest, then what could not be read (saying why). The count and the
// tab's mark are the open issues alone: one not read is nothing new to look at. The dot is red while an error is open.
function view(items: Item[]): { rows: CardRow[]; count?: number; dot?: 'red' | 'amber' } | null {
  const rows: (CardRow & { rank: number })[] = []
  for (const it of items) {
    if (it.error || !it.data) {
      rows.push({ label: `issue ${it.key}`, value: it.error || 'not read', tone: 'subtle', rank: 3 })
      continue
    }
    const i = it.data as Issue
    const open = i.status === 'unresolved'
    const bad = open && (i.level === 'error' || i.level === 'fatal')
    rows.push({ label: i.title, url: i.url || undefined, value: `${i.count}×${i.users ? ` · ${i.users} users` : ''}`, tone: bad ? 'red' : open ? 'amber' : 'green', at: i.lastSeen || undefined, rank: bad ? 0 : open ? 1 : 2 })
  }
  if (!rows.length) return null
  rows.sort((a, b) => a.rank - b.rank || (b.at ?? 0) - (a.at ?? 0))
  const open = rows.filter(x => x.rank < 2).length
  return { rows: rows.map(({ rank, ...r }) => r), ...(open ? { count: open } : {}), ...(rows.some(x => x.rank === 0) ? { dot: 'red' as const } : open ? { dot: 'amber' as const } : {}) }
}
