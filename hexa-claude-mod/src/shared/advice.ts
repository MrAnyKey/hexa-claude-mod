import type { SpAdvice, SpContrib } from '../../types'
import { costOf } from './usage-sum'
import { jsonOf } from './text'

// "Is AI used well?": what a thread's transcript says about how it spends, summed as it is read (`adviseLines`), and
// the hints made from those sums (`hints`). Pure: the live read, the tests and app/ run it as it is.

export const NO_ADVICE: SpAdvice = {
  replies: 0,
  usd: 0,
  rebuild: { idle: 0, idleUsd: 0, model: 0, modelUsd: 0, other: 0, otherUsd: 0 },
  huge: { n: 0, tokens: 0, usd: 0, carry: 0 },
  carried: { n: 0, usd: 0, tokens: 0, size: 0 },
  awayUsd: 0,
  reads: 0,
  calls: 0,
  streak: {},
  pending: {},
}

// The lines, each with its source.
// A hint shows when what it describes cost this share of the session, and at least this much: /usage raises a row for
// a pattern behind 10% or more of recent usage (code.claude.com/docs/en/costs); the floor is a heuristic, so a small
// session is not lectured.
export const SHARE_LINE = 0.1
export const USD_FLOOR = 0.5
// A reply is a rebuild when the cache had to write over half of its prompt again (not the first reply, not right after
// a compaction: both are expected, code.claude.com/docs/en/prompt-caching), and the prompt is a real one.
const REBUILD_SHARE = 0.5
const REBUILD_MIN = 20_000
// The cache's lifetime: an hour for the main thread on a subscription, five minutes otherwise (prompt-caching docs).
const HOUR = 3_600_000
const FIVE_MIN = 300_000
// A tool result this big in the main thread is worth trimming: a heuristic, no source gives a number. ~4 chars a token.
export const HUGE_TOKENS = 20_000
const CHARS_PER_TOKEN = 4
// Stuck: 4 identical calls in a row, or 3 identical failing ones (OpenHands' stuck detector, docs.openhands.dev).
export const LOOP_SAME = 4
export const LOOP_FAIL = 3
// Old context is worth naming only when it is big.
const CARRY_MIN = 30_000
// A subagent "mostly reads" when this share of its calls (and at least this many) are reads.
const READS_SHARE = 0.8
const READS_MIN = 5
const MAX_STREAK = 200

// Calls that change files: a repeat after one of these is a new try, not a loop.
const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const READS = new Set(['Read', 'Grep', 'Glob', 'LS', 'WebFetch', 'WebSearch'])
// Calls that wait or poll by design, and re-reads (left out on purpose: compaction re-reads files, design.md).
const WAITS = new Set(['Read', 'TaskOutput', 'TaskStop', 'Monitor', 'ScheduleWakeup', 'TodoWrite', 'AskUserQuestion'])
const WAIT_CMD = /\b(sleep|Start-Sleep|watch|wait)\b|\bstatus\b|\bgh (run|pr checks)\b|\bglab ci\b|\bkubectl (get|rollout|wait|logs)\b|\bgit (status|log|diff|fetch)\b|\btail\b/i
// Looking again is not a loop: a browser's or a desktop's screenshot, a page read, a scroll, a wait.
const LOOKS = /screenshot|read_page|get_page_text|tabs_context|read_console|read_network|zoom|^wait$|scroll|find|navigate/i
const waits = (name: string, input: any) =>
  WAITS.has(name) || /^mcp__(ccd_|hexa__)/.test(name) || ((name === 'Bash' || name === 'PowerShell') && WAIT_CMD.test(String(input?.command ?? ''))) ||
  LOOKS.test(name.replace(/^mcp__.*?__/, '')) || (typeof input?.action === 'string' && LOOKS.test(input.action))

const stable = (v: any): string => (v && typeof v === 'object' ? (Array.isArray(v) ? `[${v.map(stable).join(',')}]` : `{${Object.keys(v).sort().map(k => `${k}:${stable(v[k])}`).join(',')}}`) : JSON.stringify(v) ?? '')
const labelOf = (name: string, input: any) => {
  const arg = String(input?.command ?? input?.pattern ?? input?.url ?? input?.file_path ?? input?.query ?? input?.path ?? input?.action ?? '').replace(/\s+/g, ' ').trim()
  return arg ? `${name} · ${arg.length > 60 ? `${arg.slice(0, 59)}…` : arg}` : name
}
const resultChars = (c: any): number => (typeof c === 'string' ? c.length : Array.isArray(c) ? c.reduce((a, b) => a + (typeof b?.text === 'string' ? b.text.length : 0), 0) : 0)
// $ per token for the model, by kind (the organisation's own rates when it has them, as costOf prices).
const per = (model: string | undefined, u: any) => (costOf(u, model) ?? 0) / 1e6

type Opts = { main: boolean }

// One piece of a thread's transcript (whole lines) added to its sums. `seen` holds the replies and calls already
// counted (the engine writes a line per content block, each with the same message and usage).
export function adviseLines(text: string, from: SpAdvice | undefined, seen: Set<string>, opts: Opts): SpAdvice {
  const a: SpAdvice = structuredCopy(from ?? NO_ADVICE)
  for (const line of text.split('\n')) {
    if (!line || (!line.includes('"assistant"') && !line.includes('"user"') && !line.includes('compact_boundary'))) continue
    const m = jsonOf(line)
    if (!m) continue
    if (m.type === 'system' && m.subtype === 'compact_boundary') {
      a.compacted = true
      a.huge.carry = 0
      a.carried.tokens = 0
      continue
    }
    if (opts.main && m.isSidechain) continue
    if (m.type === 'assistant') assistant(a, m, seen, opts)
    else if (m.type === 'user') user(a, m, opts)
  }
  if (Object.keys(a.pending).length > MAX_STREAK) a.pending = {}
  return a
}

function structuredCopy(a: SpAdvice): SpAdvice {
  return { ...a, rebuild: { ...a.rebuild }, huge: { ...a.huge }, carried: { ...a.carried }, streak: { ...a.streak }, pending: { ...a.pending }, ...(a.loop ? { loop: { ...a.loop } } : {}) }
}

function assistant(a: SpAdvice, m: any, seen: Set<string>, opts: Opts) {
  const msg = m.message ?? {}
  const model = typeof msg.model === 'string' && msg.model !== '<synthetic>' ? msg.model : undefined
  const id = `${msg.id ?? m.uuid ?? ''}|${m.requestId ?? ''}`
  if (msg.usage && id !== '|' && !seen.has(id)) {
    seen.add(id)
    reply(a, msg.usage, model, typeof m.effort === 'string' ? m.effort : undefined, Date.parse(m.timestamp), opts)
  }
  for (const b of Array.isArray(msg.content) ? msg.content : []) {
    if (b?.type !== 'tool_use' || typeof b.id !== 'string' || seen.has(b.id)) continue
    seen.add(b.id)
    call(a, String(b.name ?? ''), b.input ?? {}, b.id, opts)
  }
}

function reply(a: SpAdvice, u: any, model: string | undefined, effort: string | undefined, at: number, opts: Opts) {
  const write = Number(u.cache_creation_input_tokens) || 0
  const read = Number(u.cache_read_input_tokens) || 0
  const prompt = (Number(u.input_tokens) || 0) + write + read
  const usd = costOf(u, model) ?? 0
  if (Number(u.cache_creation?.ephemeral_1h_input_tokens) > 0) a.hour = true
  if (a.replies > 0 && !a.compacted && prompt >= REBUILD_MIN && write > REBUILD_SHARE * prompt) {
    // What the rebuild cost over a cache read of the same tokens.
    const asRead = costOf({ ...u, cache_read_input_tokens: read + write, cache_creation_input_tokens: 0, cache_creation: {} }, model) ?? usd
    const extra = Math.max(0, usd - asRead)
    const life = a.hour && opts.main ? HOUR : FIVE_MIN
    if (model && a.lastModel && model !== a.lastModel) {
      a.rebuild.model++
      a.rebuild.modelUsd += extra
    } else if (effort && a.lastEffort && effort !== a.lastEffort) {
      a.rebuild.model++
      a.rebuild.modelUsd += extra
    } else if (Number.isFinite(at) && a.lastAt && at - a.lastAt > life) {
      a.rebuild.idle++
      a.rebuild.idleUsd += extra
    } else {
      a.rebuild.other++
      a.rebuild.otherUsd += extra
    }
  }
  // Big results and old context ride in every later prompt, read from the cache each time.
  const readP = per(model, { cache_read_input_tokens: 1e6 })
  a.huge.usd += a.huge.carry * readP
  a.carried.usd += a.carried.tokens * readP
  if (a.away) a.awayUsd += usd
  a.usd += usd
  a.replies++
  a.compacted = false
  if (Number.isFinite(at)) a.lastAt = at
  if (model) a.lastModel = model
  if (effort) a.lastEffort = effort
  a.lastPrompt = prompt
}

function call(a: SpAdvice, name: string, input: any, id: string, opts: Opts) {
  a.calls++
  if (READS.has(name)) a.reads++
  // The app's plan: a new task that has nothing to do with the last carries the whole old context into it.
  if (opts.main && /update_plan$/.test(name) && input?.scope === 'new_task' && (a.lastPrompt ?? 0) >= CARRY_MIN) {
    a.carried.n++
    a.carried.tokens = a.lastPrompt ?? 0
    a.carried.size = Math.max(a.carried.size ?? 0, a.carried.tokens)
  }
  if (EDITS.has(name)) {
    a.streak = {}
    return
  }
  if (waits(name, input)) return
  const key = `${name}:${stable(input).slice(0, 400)}`
  // In a row: another call between starts the count again (waits and looks do not count as one).
  if (!a.streak[key]) a.streak = {}
  const s = a.streak[key] ?? { n: 0, fail: 0, label: labelOf(name, input) }
  s.n++
  a.streak[key] = s
  a.pending[id] = key
  if (s.n >= LOOP_SAME && (!a.loop || s.n > a.loop.n)) a.loop = { label: s.label, n: s.n, fail: false }
}

function user(a: SpAdvice, m: any, opts: Opts) {
  const c = m.message?.content
  if (Array.isArray(c) && c.some((b: any) => b?.type === 'tool_result')) {
    for (const b of c) {
      if (b?.type !== 'tool_result') continue
      const key = a.pending[b.tool_use_id]
      delete a.pending[b.tool_use_id]
      if (key && b.is_error && a.streak[key]) {
        const s = a.streak[key]!
        s.fail++
        if (s.fail >= LOOP_FAIL && (!a.loop || (!a.loop.fail && s.fail >= a.loop.n) || (a.loop.fail && s.fail > a.loop.n))) a.loop = { label: s.label, n: s.fail, fail: true }
      }
      if (!opts.main) continue
      const tokens = Math.round(resultChars(b.content) / CHARS_PER_TOKEN)
      if (tokens >= HUGE_TOKENS) {
        a.huge.n++
        a.huge.tokens += tokens
        a.huge.carry += tokens
        // Written to the cache once at the input rate (×1.25 for 5 min, ×2 for an hour).
        a.huge.usd += tokens * per(a.lastModel, { input_tokens: 1e6 }) * (a.hour ? 2 : 1.25)
      }
    }
    return
  }
  // A prompt: who started this turn. The person's carry `origin.kind: human` (or none); a notification, another
  // session's message, a loop or a schedule carry their own kind.
  if (m.isCompactSummary || m.isVisibleInTranscriptOnly) return
  const kind = m.origin?.kind
  if (typeof kind === 'string') a.away = kind !== 'human'
  else if (!m.isMeta) a.away = false
}

// ---------- the hints

export type HintKind = 'cache' | 'switch' | 'subagent' | 'loop' | 'huge' | 'carried' | 'away'
// `facts`: what the figure is made of, after its $ and share; `why`: what makes it cost; `fix`: the command and the
// rest of the advice (none for a figure that is not a fault).
// `data`: the figures the hint was made from, as Hexa summed them (for a prompt that asks Claude to check them).
export type Hint = { key: string; kind: HintKind; title: string; line: string; usd: number; share: number; facts: string; why: string; fix?: { cmd: string; text: string }; data: string[] }
export type SubAdvice = { type: string; model?: string; usd: number; advice?: SpAdvice }

const kTok = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`)
const famOf = (model?: string) => /claude-([a-z]+)/.exec(model ?? '')?.[1] ?? ''
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const counts = (usd: number, total: number) => total > 0 && usd >= USD_FLOOR && usd / total >= SHARE_LINE

// The hints for a session: its main thread's sums and its subagents', against the whole session's cost. Biggest first;
// a loop shows at its count whatever it cost (being stuck is the problem, not the money).
export function hints(main: SpAdvice | undefined, subs: SubAdvice[], total: number): Hint[] {
  const out: Hint[] = []
  const add = (h: Omit<Hint, 'share'>) => out.push({ ...h, share: total > 0 ? h.usd / total : 0 })
  if (main) {
    const r = main.rebuild
    const life = main.hour ? '1 h' : '5 min'
    const idleUsd = r.idleUsd + r.otherUsd
    if (counts(idleUsd, total))
      add({
        key: 'cache', kind: 'cache',
        title: r.idle ? `Cache rebuilt after breaks ×${r.idle + r.other}` : `Cache rebuilt ×${r.other}`,
        line: r.idle ? `/compact or /clear before a break · idle past ${life}` : 'keep tools and settings fixed mid-task · the prompt changed',
        usd: idleUsd,
        facts: `${r.idle + r.other} rebuilds${r.idle ? `, ${r.idle} after more than ${life} idle` : ''}`,
        data: [`cache lifetime taken: ${life} (${main.hour ? 'a 1-hour cache write was seen' : 'no 1-hour cache write seen'})`, `rebuilds after a gap past the lifetime: ${r.idle}, extra $${r.idleUsd.toFixed(2)}`, `other rebuilds (no gap, no model or effort change): ${r.other}, extra $${r.otherUsd.toFixed(2)}`, `main-thread replies read: ${main.replies}`],
        why: `After a break longer than the cache lives (${life}), the whole prompt is written to the cache again: a write costs 1.25× to 2× the input price, a read a twentieth of it.`,
        fix: { cmd: '/compact', text: 'before a break keeps the next turn small · /clear if the next task is unrelated' },
      })
    if (counts(r.modelUsd, total))
      add({
        key: 'switch', kind: 'switch',
        title: `Model switched mid-task ×${r.model}`,
        line: 'pick model and effort at the start · each switch re-reads the history uncached',
        usd: r.modelUsd,
        facts: `${r.model} switch${r.model > 1 ? 'es' : ''} of model or effort`,
        data: [`rebuilds right after a model or effort change: ${r.model}, extra $${r.modelUsd.toFixed(2)}`, `last model: ${main.lastModel ?? 'unknown'}, last effort: ${main.lastEffort ?? 'unknown'}`],
        why: 'A new model or effort level cannot use the old cache, so the next reply writes the whole conversation again.',
        fix: { cmd: '/model', text: 'and effort: pick them at the start of a task, not in the middle' },
      })
    if (counts(main.huge.usd, total))
      add({
        key: 'huge', kind: 'huge',
        title: `Tool output over ${kTok(HUGE_TOKENS)} tokens ×${main.huge.n}`,
        line: `trim it, or let a subagent read it · ${kTok(main.huge.tokens)} in all`,
        usd: main.huge.usd,
        facts: `${main.huge.n} result${main.huge.n > 1 ? 's' : ''}, ${kTok(main.huge.tokens)} tokens in all`,
        data: [`tool results of ${HUGE_TOKENS} tokens or more in the main thread: ${main.huge.n}`, `their tokens (characters ÷ ${CHARS_PER_TOKEN}): ${main.huge.tokens}`, `priced: written once at the input price × ${main.hour ? 2 : 1.25}, then read with each later reply until a compaction: $${main.huge.usd.toFixed(2)}`],
        why: 'A big result is written to the cache, then read again with every later reply until a compaction.',
        fix: { cmd: '| tail', text: 'or a hook to trim it at the source · or let a subagent read it and return a summary' },
      })
    if (counts(main.carried.usd, total))
      add({
        key: 'carried', kind: 'carried',
        title: `Old context carried into new tasks ×${main.carried.n}`,
        line: `/clear when the next task is unrelated · up to ${kTok(main.carried.size ?? main.carried.tokens)} carried`,
        usd: main.carried.usd,
        facts: `${main.carried.n} unrelated task${main.carried.n > 1 ? 's' : ''} in one conversation`,
        data: [`plans the app started as a new, unrelated task (update_plan scope "new_task") with ${CARRY_MIN} or more tokens already in the prompt: ${main.carried.n}`, `largest prompt carried into one: ${main.carried.size ?? main.carried.tokens} tokens`, `priced: those tokens × the cache-read price, on every reply after, until a compaction: $${main.carried.usd.toFixed(2)}`],
        why: `Each new task kept the old one in its prompt, so every reply read it again: up to ${kTok(main.carried.size ?? main.carried.tokens)} tokens a reply.`,
        fix: { cmd: '/clear', text: 'before an unrelated task · it costs nothing and starts fresh' },
      })
  }
  // Subagents on a large model doing reads, by type.
  const byType = new Map<string, { usd: number; reads: number; calls: number; fam: string }>()
  for (const s of subs) {
    const f = famOf(s.model)
    const ad = s.advice
    if (!ad || (f !== 'opus' && f !== 'fable') || ad.calls < READS_MIN || ad.reads / ad.calls < READS_SHARE) continue
    const g = byType.get(s.type) ?? { usd: 0, reads: 0, calls: 0, fam: f }
    g.usd += s.usd
    g.reads += ad.reads
    g.calls += ad.calls
    byType.set(s.type, g)
  }
  for (const [type, g] of byType)
    if (counts(g.usd, total))
      add({
        key: `sub-${type}`, kind: 'subagent',
        title: `${type || 'Subagents'} on ${cap(g.fam)}, mostly reads`,
        line: `set model: haiku for it · ${Math.round((100 * g.reads) / g.calls)}% Read · Grep · Glob`,
        usd: g.usd,
        facts: `${Math.round((100 * g.reads) / g.calls)}% of their ${g.calls} calls are reads`,
        data: [`subagent type: ${type || 'unnamed'}, model family: ${g.fam}`, `calls: ${g.calls}, of them reads (Read, Grep, Glob, LS, WebFetch, WebSearch): ${g.reads}`, `their cost, priced from their transcripts: $${g.usd.toFixed(2)}`],
        why: 'They mostly searched and read, work a small model does well at a fraction of the price.',
        fix: { cmd: 'model: haiku', text: `in the ${type || 'agent'} definition, or CLAUDE_CODE_SUBAGENT_MODEL` },
      })
  if (main && counts(main.awayUsd, total))
    add({
      key: 'away', kind: 'away',
      title: 'Spent on turns you did not start',
      line: 'not a fault · task notifications, other sessions, loops',
      usd: main.awayUsd,
      facts: 'turns a notification, another session or a loop started',
      data: [`replies in turns whose prompt carried an origin other than "human": $${main.awayUsd.toFixed(2)}`, `of all main-thread replies: $${main.usd.toFixed(2)}`],
      why: 'Some of it is wanted: a background task finishing, a helper reporting back. It is here so it is seen, not because it is wrong.',
    })
  // What can be acted on first, biggest first; then a loop; spend on turns the person did not start last (a figure,
  // not a fault).
  out.sort((x, y) => (x.kind === 'away' ? 1 : 0) - (y.kind === 'away' ? 1 : 0) || y.usd - x.usd)
  const away = out[out.length - 1]?.kind === 'away' ? out.pop()! : null
  const loop = [main?.loop, ...subs.map(s => s.advice?.loop)].filter(Boolean).sort((x, y) => y!.n - x!.n)[0]
  if (loop)
    out.push({
      key: 'loop', kind: 'loop',
      title: loop.fail ? `Same call failed ${loop.n} times` : `Same call ${loop.n} times`,
      line: `looks stuck · ${loop.label}${loop.fail ? '' : ', no edit between'}`,
      usd: 0, share: 0,
      facts: `${loop.n} times in a row${loop.fail ? ', failing each time' : ''}`,
      data: [`call: ${loop.label}`, loop.fail ? `the same call failed ${loop.n} times in a row (line: ${LOOP_FAIL})` : `the same tool with the same input ${loop.n} times in a row with no Edit or Write between (line: ${LOOP_SAME}); waits, polls, screenshots and page reads are left out`],
      why: 'The same call with the same input, with nothing changed between, looks stuck.',
      fix: { cmd: 'Esc', text: 'then give it a check it has to pass, or another way in' },
    })
  if (away) out.push(away)
  return out
}

// ---------- handing a hint to Claude

// How Hexa found each kind: the rule and its source, so the prompt lets Claude check the method as well as the figure.
const METHOD: Record<HintKind, string> = {
  cache: 'A main-thread reply counts as a cache rebuild when its cache write is over half of its prompt (input + cache write + cache read), the prompt is 20k tokens or more, and it is neither the first reply nor the one right after a compaction. The cause is a gap since the reply before longer than the cache lifetime (1 h when a 1-hour cache write was seen, else 5 min), else a model or effort change, else "other". Its cost is the reply\'s cost minus what it would have cost had those written tokens been read from the cache. Source of the rule: code.claude.com/docs/en/prompt-caching.',
  switch: 'A rebuild (see the cache rule) right after the reply before it used another model or effort level. Its cost is the rebuild\'s extra over a cache read.',
  huge: 'A tool result in the main thread whose text is 20k tokens or more (characters ÷ 4). Priced as written to the cache once at the input price (×1.25 for a 5-minute cache, ×2 for an hour) plus a cache read of the same tokens on every later reply until a compaction. 20k is a heuristic, no source gives a number.',
  carried: 'When the app\'s plan (update_plan) starts with scope "new_task" while the prompt already holds 30k tokens or more, those tokens are counted as carried into an unrelated task; every later reply is charged those tokens at the cache-read price until a compaction.',
  subagent: 'Subagents of one type on an Opus or Fable model with at least 5 calls, 80% or more of them reads (Read, Grep, Glob, LS, WebFetch, WebSearch), summed by type. Source: code.claude.com/docs/en/costs (set model: haiku for simple subagent work).',
  away: 'The cost of main-thread replies in turns whose prompt line carries an origin other than "human" (a task notification, another session\'s message, a loop or schedule).',
  loop: 'The same tool with the same input 4 times in a row with no Edit or Write between, or the same call failing 3 times in a row; waits, polls, screenshots and page reads are left out. Source: OpenHands\' stuck detector (docs.openhands.dev).',
}

const money2 = (n: number) => `$${n.toFixed(2)}`
const steps = (verify: string) => [
  '',
  'Please:',
  `1. Verify: ${verify} Say whether Hexa's figure and its rule hold, and what Hexa got wrong if not.`,
  '2. Fix: say what to change. Do not change my settings, CLAUDE.md, hooks or MCP config yourself: show the change and ask me first.',
  '3. Answer briefly: the verdict, the evidence, the change.',
]

// The prompt for a hint of this session: the finding and its figures, how Hexa computed it, the data it summed, and
// what to do. Pure, so a test reads it as the person will.
export function hintPrompt(h: Hint, total: number): string {
  return [
    'Hexa (the session pane) flagged a cost pattern in this session. Check whether it is right, then fix what can be fixed.',
    '',
    `Finding: ${h.title}`,
    h.usd > 0 ? `Cost: ${money2(h.usd)}, ${Math.round(h.share * 100)}% of this session's ${money2(total)} (Hexa prices every reply of this session and its subagents from their transcripts, at API rates)` : 'Cost: shown by its count, not its cost',
    `Made of: ${h.facts}`,
    `Why it costs: ${h.why}`,
    h.fix ? `Hexa's fix: ${h.fix.cmd} ${h.fix.text}` : "Hexa's fix: none, it is a figure to see, not a fault",
    '',
    'How Hexa computed it:',
    METHOD[h.kind],
    `A hint shows when what it describes cost at least ${SHARE_LINE * 100}% of the session and $${USD_FLOOR.toFixed(2)} (a loop at its count).`,
    '',
    'The data Hexa summed:',
    ...h.data.map(d => `- ${d}`),
    '- where it comes from: this session\'s transcript (the .jsonl under ~/.claude*/projects/ named by this session\'s id) and its subagents\' transcripts in <session>/subagents/',
    ...steps('have a small-model subagent (model: haiku) read the transcripts and recount it by the rule above.'),
  ].join('\n')
}

// Which /usage suggestions Claude can check and change: those about configuration (MCP servers, connectors, plugins,
// skills, subagents' models, CLAUDE.md, effort), not habits (start fresh, shorter sessions, fewer at once).
export const askable = (text: string) => /\b(mcp|server|connector|plugin|skill|subagent|model|claude\.md|effort|turn off|trim)\b/i.test(text)

// The prompt for one of the /usage report's suggestions: the account's, every session on this machine.
export function suggestionPrompt(r: { pct: number; text: string; detail?: string }, w: { window: string; head: string }): string {
  return [
    "Claude Code's /usage report suggests a change for this account. Check whether it applies, then fix it.",
    '',
    `Suggestion: ${r.text}${r.detail ? ` (${r.detail})` : ''}`,
    `Share: ${r.pct}% of usage in the last ${w.window} (${w.head}), every session on this machine; shares overlap`,
    '',
    'How it is computed: by Claude Code\'s /usage, which raises a row for a pattern behind 10% or more of recent usage (code.claude.com/docs/en/costs). Hexa only reads the report\'s text.',
    ...steps("check it against this machine's config (claude mcp list, settings, .mcp.json, agent definitions) and the last day's transcripts under ~/.claude*/projects/, with a small-model subagent (model: haiku) doing the reading."),
  ].join('\n')
}

// ---------- the /usage report's own block

// A connector the report names by its id (a UUID) reads as noise: its first part, said to be a connector. No name is
// made up for it.
export const shortServer = (text: string) => text.replace(/\b([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, 'connector $1')

// "What's contributing to your usage?" from the report's text: a window header ("Last 24h · 2708 requests · 10
// sessions"), rows ("  95%  Start fresh when you switch tasks · run /clear"), "Top …:" lines. Unknown lines are left.
export function parseContrib(text: string): SpContrib[] {
  const at = text.indexOf("What's contributing to your usage")
  if (at < 0) return []
  const out: SpContrib[] = []
  let cur: SpContrib | null = null
  for (const raw of text.slice(at).split('\n').slice(1)) {
    const line = raw.replace(/\r$/, '')
    const head = /^Last\s+(\S+)\s*·\s*(.*)$/.exec(line.trim())
    if (head) {
      cur = { window: head[1]!, head: head[2]!.trim(), rows: [], tops: [] }
      out.push(cur)
      continue
    }
    if (!cur) continue
    const row = /^\s+(\d+)%\s+(.+)$/.exec(line)
    if (row) {
      const [what, ...rest] = row[2]!.split(' · ')
      cur.rows.push({ pct: Number(row[1]), text: what!.trim(), ...(rest.length ? { detail: rest.join(' · ').trim() } : {}) })
      continue
    }
    if (/^\s+Top\s/.test(line)) cur.tops.push(shortServer(line.trim()))
    else if (line.trim() && !/^\s/.test(line)) break
  }
  return out
}
