// How an installed Hexa is laid out, and which version is newer: pure, for the version check, the update and app/.

// 0.12.10 > 0.12.9; a pre-release (0.13.0-rc.1) sits below its release.
export function newerThan(a: string, b: string): boolean {
  const parts = (v: string) => {
    const [main, pre] = v.split('-', 2)
    return { n: (main ?? '').split('.').map(x => parseInt(x, 10) || 0), pre: pre ?? '' }
  }
  const x = parts(a)
  const y = parts(b)
  for (let i = 0; i < 3; i++) if ((x.n[i] ?? 0) !== (y.n[i] ?? 0)) return (x.n[i] ?? 0) > (y.n[i] ?? 0)
  if (!x.pre !== !y.pre) return !x.pre
  // Pre-release parts piece by piece, numbers as numbers (dev.10 after dev.9), as semver orders them.
  const pa = x.pre.split('.')
  const pb = y.pre.split('.')
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (pa[i] === pb[i]) continue
    if (pa[i] === undefined) return false
    if (pb[i] === undefined) return true
    const na = /^\d+$/.test(pa[i]!)
    const nb = /^\d+$/.test(pb[i]!)
    if (na && nb) return Number(pa[i]) > Number(pb[i])
    if (na !== nb) return !na
    return pa[i]! > pb[i]!
  }
  return false
}

// The release channel an install is on: its marketplace named `<name>-dev` is dev, any
// other stable; '' for a Hexa loaded from a folder.
export type Channel = 'stable' | 'dev'
export function channelOf(at: Install | null): '' | Channel {
  return !at ? '' : /-dev$/.test(at.marketplace) ? 'dev' : 'stable'
}
// The marketplace that carries `to`: `hexa` and `hexa-dev`, whichever this install is.
export function channelMarket(at: Install, to: Channel): string {
  const base = at.marketplace.replace(/-dev$/, '')
  return to === 'dev' ? `${base}-dev` : base
}
// What `claude plugin marketplace add` takes for `to`, from the running marketplace's own record in
// known_marketplaces.json (so a fork switches within itself): the same repo, `#dev` for dev, its default branch for
// stable. '' when the record names no repo or url.
export function channelSource(source: any, to: Channel): string {
  const where = source?.source === 'github' ? String(source.repo ?? '') : String(source?.url ?? '')
  return where ? `${where}${to === 'dev' ? '#dev' : ''}` : ''
}

export type Install = { config: string; marketplace: string; plugin: string }
// Where this Hexa was installed from (<config>/plugins/cache/<marketplace>/<plugin>/<version>), or null when it was
// loaded from a folder.
export function installOf(root: string): Install | null {
  const m = /^(.*)[\\/]plugins[\\/]cache[\\/]([^\\/]+)[\\/]([^\\/]+)[\\/][^\\/]+[\\/]?$/.exec(root)
  return m ? { config: m[1]!, marketplace: m[2]!, plugin: m[3]! } : null
}

// The newest version Claude Code records as installed for this plugin (`<config>/plugins/installed_plugins.json`,
// `plugins["<plugin>@<marketplace>"]`, one entry per scope), or '' when it records none. An update put in by
// `claude plugin update` (by hand, from another session, or by the update button) lands in a new version folder beside
// the one a running session loaded, so this, not the loaded folder's manifest, says that a reload would bring it.
export function newestInstalled(json: string, at: Install): string {
  let d: any
  try {
    d = JSON.parse(json)
  } catch {
    return ''
  }
  const entries = (d?.plugins ?? d)?.[`${at.plugin}@${at.marketplace}`]
  let best = ''
  for (const e of Array.isArray(entries) ? entries : []) {
    const v = String(e?.version ?? '')
    if (v && (!best || newerThan(v, best))) best = v
  }
  return best
}
