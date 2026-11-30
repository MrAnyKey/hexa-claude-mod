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
