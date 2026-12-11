// Small pure helpers over text: a leaf every layer may import (no `$`, no engine), so the shared code stays shared.

export const firstLine = (t: string) => t.replace(/\r/g, '').trim().split('\n')[0] ?? ''

export const mcpText = (res: any, sep = '') => ((res?.content ?? []) as any[]).map(c => c?.text ?? '').join(sep)

// A text's JSON, or undefined where it is not JSON.
export function jsonOf(text: string): any {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// The MCP server that offers a tool, from the tool list: `mcp__<server>__<tool>`.
export function serverOf(tools: { name: string }[], tool: string): string | null {
  const t = tools.find(x => x.name.endsWith(`__${tool}`))
  return t ? t.name.slice('mcp__'.length, -`__${tool}`.length) : null
}
// The MCP server that offers all these tools: one tool's name alone may be another server's too (`list_events`).
export function serverWith(tools: { name: string }[], names: string[]): string | null {
  const by = new Map<string, Set<string>>()
  for (const t of tools) {
    const m = /^mcp__(.+)__([^_].*)$/.exec(t.name)
    if (!m) continue
    const [, server, tool] = m
    if (!by.has(server!)) by.set(server!, new Set())
    by.get(server!)!.add(tool!)
  }
  for (const [server, has] of by) if (names.every(n => has.has(n))) return server
  return null
}
