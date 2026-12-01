import { URL_RE } from './constants'

// The URLs a text holds: pages people visit, not API hosts, images, namespaces or placeholders.
export function urlsIn(text: string): string[] {
  const out = new Set<string>()
  for (const m of text.matchAll(URL_RE)) {
    // A git config key (`http.https://host/.extraheader`) names a host, not a page.
    if (text.slice(Math.max(0, (m.index ?? 0) - 5), m.index).toLowerCase() === 'http.') continue
    const u = m[0].replace(/[.,;:!?]+$/, '').replace(/\\n.*$/, '')
    if (/\/\/(api\.|avatar|secure\.gravatar|.*\.(png|svg|jpe?g|gif|ico)(\?|$))/i.test(u)) continue
    // Namespaces and placeholders in code, not places anyone visits.
    if (/\/\/(www\.)?(w3\.org|schema\.org|json-schema\.org|localhost|127\.0\.0\.1|example\.(com|org))\b/i.test(u)) continue
    if (!/^https?:\/\/[^/]*\.[a-z]{2,}/i.test(u)) continue
    out.add(u)
  }
  return [...out]
}

// A link the pane may hand to the system to open: http(s) alone, nothing a shell or `rundll32` could read as more than
// one argument (no space, quote, angle bracket, pipe, caret or backtick).
export const isWebAddress = (url: string) => /^https?:\/\/[^\s"'<>|^`]+$/.test(url)
// Whether links open the Windows way: by Windows' own `OS` variable, else by a drive-letter plugin path (a UNC or /c/...
// path hides the letter, the variable does not).
export const isWindows = (os: string, root: string) => os === 'Windows_NT' || /^[A-Za-z]:[\\/]/.test(root)
// How the system opens it: `rundll32 url.dll,FileProtocolHandler` on Windows; `open` (macOS), then `xdg-open` elsewhere.
export const openArgs = (url: string, windows: boolean): string[][] =>
  windows ? [['rundll32', 'url.dll,FileProtocolHandler', url]] : [['open', url], ['xdg-open', url]]
