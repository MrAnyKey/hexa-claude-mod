// A bug report or a feature request from the pane: the landing's form, opened with what Hexa knows filled in (its
// version and channel, the OS, Claude Code's version, where the pane is drawn). Nothing private: no paths, names or
// organisation; the person sees and edits every field before sending.
export const LANDING = 'https://hexa.mranykey.com'

export type ReportFacts = { hexa: string; os: string; cc: string; surface: string }
export type ReportKind = 'bug' | 'feature'

// The OS as a person names it, from what the system says: `ver` on Windows, `sw_vers -productVersion` on macOS,
// `uname -sr` elsewhere. '' when nothing could be read.
export function osFrom(win: boolean, out: { ver?: string; sw?: string; uname?: string }): string {
  if (win) {
    const v = /(\d+)\.(\d+)\.(\d+)/.exec(out.ver ?? '')
    if (!v) return 'Windows'
    // Windows 11 still reports 10.0; its builds start at 22000.
    const name = v[1] === '10' && Number(v[3]) >= 22000 ? '11' : v[1]
    return `Windows ${name} (${v[0]})`
  }
  const sw = (out.sw ?? '').trim()
  if (/^\d+(\.\d+)*$/.test(sw)) return `macOS ${sw}`
  return (out.uname ?? '').trim().split('\n')[0] ?? ''
}

// Windows is told by the plugin's root: a drive letter (C:\ or C:/), the same behind the long-path prefix (\\?\C:\),
// or a network share (\\host\share).
export const isWinRoot = (root: string) => /^(\\\\\?\\)?[A-Za-z]:[\\/]/.test(root) || /^\\\\[^\\?]/.test(root)

// Claude Code's version from `claude --version` ("2.1.340 (Claude Code)").
export const ccFrom = (out: string) => /\d+\.\d+\.\d+[\w.+-]*/.exec(out)?.[0] ?? ''

// The form's address with the facts in its query; the landing's script fills its fields from them and opens it.
export function reportUrl(kind: ReportKind, facts: ReportFacts): string {
  const q = new URLSearchParams({ kind })
  for (const k of ['hexa', 'os', 'cc', 'surface'] as const) if (facts[k]) q.set(k, Array.from(facts[k]).slice(0, 80).join(''))
  return `${LANDING}/?${q.toString()}#feedback`
}

// Where a version's release notes are: a release (X.Y.Z, on either channel: a stable release goes to the dev channel
// too) on the landing's page of its own; a dev build (X.Y.Z-dev.N), not released yet, on its GitHub release, whose body
// carries what is not released yet.
export const PUBLIC_REPO = 'https://github.com/MrAnyKey/hexa-claude-mod'
export function notesUrl(version: string): string {
  const v = version.replace(/^v/, '')
  if (!/^\d+\.\d+\.\d+/.test(v)) return `${LANDING}/releases`
  return v.includes('-') ? `${PUBLIC_REPO}/releases/tag/v${v}` : `${LANDING}/releases/${v}`
}
