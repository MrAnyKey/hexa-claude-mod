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
