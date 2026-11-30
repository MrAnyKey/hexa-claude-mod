import { atom, read, update } from 'claude-code'
import { NO_TOKENS, addUsage } from '../shared/usage-sum'
import type { SpAgent, SpTokens } from '../../types'
import { toolKind } from '../ui/avatar'

// The subagents this session runs, as the engine lists them, with the tool each is on now (from its tool calls).
// Finished ones stay a while with how they ended, then go.
export const agents = atom({ plugin: 'hexa', key: 'agents' } as const, [], { shape: 'agents-3' })

export function readAgents($: any): Promise<SpAgent[]> {
  return read($, agents)
}

export const AGENT_KEEP_MS = 10 * 60_000
const MAX_AGENTS = 8
const LIVE = /^(pending|running|waiting|idle)$/

// A tool call in a few words: the tool and what it works on.
export function toolBrief(tool: string, input: any): string {
  const s = (v: unknown) => (typeof v === 'string' ? v : '')
  const file = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p
  const name = tool.replace(/^mcp__[^_]+(?:_[^_]+)*?__/, '')
  const target =
    /^(Read|Write|Edit|MultiEdit|NotebookEdit)$/.test(tool) ? file(s(input?.file_path) || s(input?.notebook_path))
    : /^(Bash|PowerShell)$/.test(tool) ? s(input?.description) || s(input?.command).replace(/\s+/g, ' ')
    : /^(Grep|Glob)$/.test(tool) ? s(input?.pattern)
    : /^(WebFetch)$/.test(tool) ? s(input?.url).replace(/^https?:\/\//, '')
    : /^(WebSearch)$/.test(tool) ? s(input?.query)
    : s(input?.description) || s(input?.query) || s(input?.prompt)
  const t = target.trim().slice(0, 80)
  return t ? `${name} ${t}` : name
}

export async function noteAgentTool($: any, agentId: string, tool: string, input: any) {
  const brief = toolBrief(tool, input)
  const kind = toolKind(tool, input)
  const at = Date.now()
  await update($, agents, list => (list.some(a => a.id === agentId) ? list.map(a => (a.id === agentId ? { ...a, tool: brief, kind, toolAt: at } : a)) : list))
}

// The engine's list merged into what is kept: new agents come in, live ones move on, gone ones end.
export function mergeAgents(kept: SpAgent[], listed: any[], now = Date.now()): SpAgent[] {
  const byId = new Map(kept.map(a => [a.id, a]))
  const seen = new Set<string>()
  const out: SpAgent[] = []
  for (const x of listed) {
    if (!x?.id) continue
    seen.add(x.id)
    const old = byId.get(x.id)
    const live = LIVE.test(String(x.status))
    out.push({
      id: x.id,
      description: String(x.description ?? ''),
      type: String(x.type ?? ''),
      status: String(x.status ?? ''),
      label: String(x.label ?? '').trim(),
      startTime: Number(x.startTime) || old?.startTime || now,
      tokens: Number(x.tokenCount) || 0,
      ...(x.contextWindowSize ? { window: Number(x.contextWindowSize) } : {}),
      ...(x.model ? { model: String(x.model) } : {}),
      ...(Array.isArray(x.usage) && x.usage.length ? { usage: { ...x.usage.reduce((t: SpTokens, u: any) => addUsage(t, u, u?.model), NO_TOKENS), ...(x.cost?.usd != null ? { usd: Number(x.cost.usd) } : {}) } } : old?.usage ? { usage: old.usage } : {}),
      ...(old?.tool ? { tool: old.tool, kind: old.kind, toolAt: old.toolAt } : {}),
      ...(live ? {} : { endedAt: old?.endedAt ?? now }),
    })
  }
  // Gone from the engine's list: ended, kept a while as it last stood.
  for (const a of kept) if (!seen.has(a.id)) out.push(LIVE.test(a.status) ? { ...a, status: 'completed', endedAt: now } : a)
  return out
    .filter(a => !a.endedAt || now - a.endedAt < AGENT_KEEP_MS)
    .sort((a, b) => Number(!!a.endedAt) - Number(!!b.endedAt) || b.startTime - a.startTime)
    .slice(0, MAX_AGENTS)
}

export async function pollAgents($: any) {
  const listed = await $.agent.list().catch(() => null)
  if (!Array.isArray(listed)) return
  const kept = await readAgents($)
  if (!listed.length && !kept.length) return
  // Merged inside the write: a subagent's tool call noted meanwhile (noteAgentTool) is not written over.
  await update($, agents, k => {
    const n = mergeAgents(k, listed)
    return JSON.stringify(n) === JSON.stringify(k) ? k : n
  })
}
