import { takeHandoff } from './config/channel'
import { DEFAULT_LAYOUT, LAYOUT_TOOL, addCards, hexaHome, layoutOp, layoutReport, pollLayout, readLayout, registerLayoutTool, writeLayout } from './config/layout'
import { EXTENSION_EXAMPLES } from './config/extension-examples'
import { customReport, syncCustom } from './config/custom'
import type { Register } from 'claude-code'
import { avatarName, markEntrance, markTool, nudgeMood, say, setMood, toolKind } from './ui/avatar'
import { noteMcpUse } from './account/access'
import { noteAgentTool } from './work/agents'
import { bandHook } from './ui/band'
import { DEMO_HINT, demoCommand } from './world/demo'
import { endTasks, noteCreative, noteStopped } from './ext/core/creative/renders'
import { taskEnds } from './shared/transcript'
import { refreshCost } from './account/usage'
import { PANE_NATIVE } from './shared/constants'
import { readTab } from './engine/state'
import { activeTab, tabStrip } from './pane/tabs'
import { noteMade } from './work/requests'
import { intake, noteCall, promptByPerson, registerTrack, trackOp } from './session/intake'
import { TRACK, UNTRACK } from './shared/calls'
import { menuHook } from './ui/menu'
import { paneContext } from './pane/context'
import { LOOK, forDesktop, forTerminal } from './pane/ui'
import { TOUR_TOOL, noteTourTree, registerTourTool, tourOp } from './world/tour/tour'
import { notePress, unfocus } from './pane/unfocus'
import { statesKept, themed } from './pane/theme'
import { paneThemeOf, pollThemes, readThemes, themesDir, themesReport } from './config/themes'
import { THEME_EXAMPLES, themeExampleText } from './config/theme-examples'
import { avatarsReport, pollAvatars, readAvatars } from './config/avatars'
import { bisectSeconds, planBisect, planned, restOf, startBisect, stripTree, turnAt, turnNow } from './pane/strip'
import type { Turn } from './pane/strip'
import { againstLast, debugging, notePane, setDebug, renderedAt, sinceRender, treeDiff, traceLine, traceDue, traceText, noteScroll, paneReport } from './pane/memo'
import { readWorld } from './world/read'
import { nowCard } from './pane/now'
import { cardSpec, tabCards } from './pane/cards'
import { extCards } from './work/items'
import { noteAwsProfiles, noteUsage, prodNow } from './warn/prod'
import { endRisk, noteRisk, riskOf } from './warn/risk'
import { hexaOn, noteFocus, notePlan, noteRecap, paneClosed, refreshAll, startPane } from './session/session'
import { CLI_AVATAR } from './shared/opts'
import { BASE, OPT, RUNNING, loadOpts, setOpt } from './account/settings'
import type { Opts } from './account/settings'
import { setInteractive } from './account/usage'

const isShell = (tool: string) => tool === 'Bash' || tool === 'PowerShell'
// Her mood while a tool runs, the first that matches (a wrap-up, a question and the shell have their own); else thinking.
const MOODS: [RegExp, string][] = [
  [/^(Edit|Write|MultiEdit|NotebookEdit)$/, 'editing'],
  [/^(Agent|Task|SendMessage|Workflow)$|__start_session$/, 'delegating'],
  [/^(Read|Grep|Glob|NotebookRead)$/, 'reading'],
  [/__update_plan$|^mcp__ccd_/, 'thinking'],
  [/^(WebFetch|WebSearch)$|^mcp__/, 'searching'],
]

export const register: Register = (on, options) => {
  addCards(Object.fromEntries(extCards().map(c => [c.id, `${c.card.title} (the ${c.ext.id} extension)`])))
  const o = (options ?? {}) as any
  markEntrance()
  // Every switch is off unless set on, but avatar speech is on unless set off.
  for (const k of Object.keys(BASE) as (keyof Opts)[])
    (BASE as any)[k] = k === 'cliAvatar' ? (CLI_AVATAR.includes(o[k]) ? o[k] : 'auto') : k === 'paneTheme' || k === 'avatarArt' ? (typeof o[k] === 'string' ? o[k] : '') : k === 'avatarSpeech' ? o[k] !== false : o[k] === true
  for (const k of Object.keys(OPT) as (keyof typeof OPT)[]) (OPT as any)[k] = BASE[k]
  // /hexa on|off works either way; with the pane off it is all the mod does.
  const PANE_CMD = { name: 'hexa', description: 'Turn the Hexa pane on or off for this account, or refresh it now', argumentHint: 'on | off | refresh | layout [reset] | themes [add dusk] | avatars | extensions [add bitbucket | sync]' + DEMO_HINT + ' | debug [on | off | bisect]' }
  on('command.run', { command: 'hexa' }, async ($, e) => {
    await loadOpts($)
    // Bare /hexa asks, the way the built-in pickers do.
    let arg = (e.args ?? '').trim().toLowerCase()
    // The demo (internal builds only: a public build carries a stub that answers nothing).
    const demo = await demoCommand($, arg, RUNNING)
    if (demo) return { text: demo }
    // The tabs and their cards: where the file is and what it holds; `reset` writes the default.
    const lp = /^layout(?:\s+(\S+))?$/.exec(arg)
    if (lp) {
      if (lp[1] && lp[1] !== 'reset') return { text: `No layout "${lp[1]}". The layout is the default or your own: edit the file or ask in the chat; /hexa layout reset goes back to the default.` }
      await (lp[1] ? writeLayout($, DEFAULT_LAYOUT) : pollLayout($))
      return { text: layoutReport(await readLayout($)) }
    }
    // The pane themes: what ~/.hexa/themes holds and what was wrong in it; `add <name>` writes one of the examples
    // (theme-examples.ts) there, one already there kept.
    const pt = /^themes(?:\s+add\s+([a-z0-9-]+))?$/.exec(arg)
    if (pt) {
      if (pt[1]) {
        const text = themeExampleText(pt[1])
        if (!text) return { text: `No example theme "${pt[1]}". Examples: ${Object.keys(THEME_EXAMPLES).join(', ')}.` }
        // no home folder to keep ~/.hexa in: say so, never a file at the root
        const dir = await themesDir($)
        if (!dir) return { text: 'No home folder for Hexa\'s themes: set HOME, or HEXA_HOME to a folder of its own.' }
        const path = `${dir}/${pt[1]}.json`
        if (!(await $.fs.exists(path).catch(() => false))) {
          const wrote = await $.fs.write(path, text).then(() => true, (e: any) => String(e?.message ?? e).slice(0, 160))
          if (wrote !== true) return { text: `Could not write ${path}: ${wrote}` }
        }
      }
      await pollThemes($)
      return { text: themesReport(await readThemes($), Object.keys(THEME_EXAMPLES)) }
    }
    // A person's own art in Hexa's place: what ~/.hexa/avatars holds and what was wrong in it.
    if (arg === 'avatars') {
      await pollAvatars($)
      return { text: avatarsReport(await readAvatars($)) }
    }
    // Hexa's extensions: what ~/.hexa/extensions holds and what was wrong in it.
    // `add <id>` writes one of the examples Hexa ships (extension-examples.ts) into the folder; `sync` copies the
    // TypeScript ones in now (custom.ts), not at the next minute.
    const pa = /^extensions(?:\s+(?:add\s+([a-z0-9-]+)|(sync)))?$/.exec(arg)
    if (pa) {
      const dir = `${await hexaHome($)}/extensions`
      const examples = Object.keys(EXTENSION_EXAMPLES).join(', ')
      if (pa[1]) {
        const ex = EXTENSION_EXAMPLES[pa[1]]
        if (!ex) return { text: `No example extension "${pa[1]}". Examples: ${examples}.` }
        // Its folder and files; one already there (the person's settings, a token) is kept.
        for (const [file, body] of Object.entries(ex)) {
          const path = `${dir}/${pa[1]}/${file}`
          if (await $.fs.exists(path).catch(() => false)) continue
          const copy = typeof body === 'object' && body && 'copy' in body ? String((body as any).copy) : ''
          const text = copy ? await $.fs.read(`${$.plugin.root}/${copy}`) : typeof body === 'string' ? body : `${JSON.stringify(body, null, 2)}\n`
          await $.fs.write(path, text)
        }
      }
      // Copied into Hexa now (an added one too); the reload loads it.
      if (pa[1] || pa[2]) await syncCustom($)
      const told = await customReport($)
      return { text: told.length ? [`Hexa extensions in ${dir}:`, ...told].join(String.fromCharCode(10)) : `No Hexa extensions. An extension is a folder in ${dir} with its index.ts; /hexa extensions add <${examples}> makes an example.` }
    }
    // How long the pane's last renders took: reading the World, building the tree.
    if (arg === 'perf') return { text: paneReport() }
    // Debug mode: a trace of the pane (every scroll move, render, press and focus move) in <hexa home>/debug/pane.log.
    if (arg === 'debug bisect') {
      await $.store.set('debug', true).catch(() => {})
      setDebug(true)
      startBisect(Date.now())
      return { text: `Hexa debug bisect: the Usage chart interactive again with the Now card, the tab strip, the other cards taken away in turns of 2 s, then plain (10 s); scroll it the whole time. The trace is in ${await hexaHome($)}/debug/pane.log.` }
    }
    if (arg === 'debug' || arg === 'debug on' || arg === 'debug off') {
      const want = arg === 'debug' ? !debugging() : arg === 'debug on'
      await $.store.set('debug', want).catch(() => {})
      setDebug(want)
      const path = `${await hexaHome($)}/debug/pane.log`
      return { text: want ? `Hexa debug mode on: the pane writes what it does to ${path}. /hexa debug off stops it.` : `Hexa debug mode off. The last trace stays in ${path}.` }
    }
    if (arg === 'refresh') {
      if (!RUNNING) return { text: 'Hexa is off for this account. /hexa on turns it on.' }
      await refreshAll($)
      return { text: 'Hexa refreshed.' }
    }
    if (!arg) {
      const now = RUNNING ? 'on' : 'off'
      arg = (await $.ui.ask(`Hexa pane for this account (now ${now})?`, { header: 'Hexa', options: ['On', 'Off'] }).catch(() => '')).trim().toLowerCase()
      if (arg !== 'on' && arg !== 'off') return { text: `Hexa unchanged (${now}).` }
    }
    const want = arg !== 'off'
    await (want ? hexaOn($) : setOpt($, 'sessionPane', false))
    return { text: want ? 'Hexa on for this account.' : 'Hexa off for this account. /hexa on brings it back.' }
  })
  // Off by default: the pane and everything it watches load only once someone turns it on.
  const paneOn = BASE.sessionPane
  // One session.start: the command always, the pane's own start only when it is on.
  on('session.start', async ($, e, next) => {
    await $.command.register(PANE_CMD)
    // Settings another channel's copy handed over: taken before anything reads them; it may turn the pane on.
    await takeHandoff($).catch(() => {})
    if (!paneOn) return next(e)
    // debug mode, as the person left it (`/hexa debug on`)
    setDebug(!!(await $.store.get('debug').catch(() => false)))
    // the pane's trace reaches its file even when nothing but renders happen
    $.clock.every(1000, () => {
      // a bisect's next turn is drawn even while nothing else moves
      if (turnAt(Date.now()) !== lastTurn) $.ui.invalidate('ui.render')
      return flushTrace($)
    })
    // a child `claude -p` (our own /usage read included) never reads usage again
    const child = !!(await $.env.get('HEXA_USAGE_CHILD').catch(() => undefined))
    setInteractive(!child)
    // This account's and this hub's settings over the shared ones; off here, the hooks stay idle.
    await loadOpts($)
    // The agent's pin tool, listed from the first prompt (a /usage child has no use for it).
    if (RUNNING && !child) await registerTrack($).catch(() => {})
    // The layout tool, deferred: found by the agent when the person asks to move cards or tabs.
    if (RUNNING && !child) await registerLayoutTool($).catch(() => {})
    // The tour tool, deferred: found when the person asks for a tour of Hexa or what changed (the tour's prompts name it).
    if (RUNNING && !child) await registerTourTool($).catch(() => {})
    if (RUNNING) await startPane($)
    return next(e)
  })
  on('ui.render', { component: 'ContextMenu' }, menuHook)
  if (!paneOn) return

  // Cost, limits and context as the engine measures them, after each response: the tick's read is the fallback.
  on('session.measure', async ($, e, next) => {
    const r = await next(e)
    if (RUNNING) await refreshCost($).catch(() => {})
    return r
  })

  // Above the prompt: the progress band while a plan has steps left, and the open button while the pane is closed.
  on('ui.render', { component: 'AbovePrompt' }, bandHook)
  // The person closed the pane: the band's open button (when on) shows again.
  on('ui.close', { id: PANE_NATIVE }, async ($, e, next) => {
    const r = await next(e)
    await paneClosed($)
    return r
  })

  // Shows the speech cloud on demand (demos, checking the look) without a real prod role.
  on('command.run', { command: 'hexa-say' }, async ($, e) => {
    if (!OPT.showAvatar) return { text: 'The avatar is off (Settings → Show the avatar).' }
    const a = (e.args ?? '').trim()
    const LINES: Record<string, [string, string, string]> = {
      prod: ['careful — prod, can write', 'prod-account · Admin', 'red'],
      read: ['prod, read-only', 'prod-account · ReadOnly', 'amber'],
      ask: ['a question for you', '', 'amber'],
    }
    const [text, sub, tone] = LINES[a] ?? [a || 'hi, I watch this session', '', 'grey']
    await say($, text, sub, tone)
    return { text: `${avatarName() || 'Your avatar'} says: ${text}` }
  })

  // Typing while the session holds a prod role: the avatar reminds you, at most every 10 s.
  on('prompt.change', async ($, e, next) => {
    if (!RUNNING) return next(e)
    if ((e as any).text?.trim()) nudgeMood($)
    prodNow($)
      .then(p => (p && (e as any).text?.trim() ? say($, p.isWrite ? 'careful — prod, can write' : 'prod, read-only', '', p.isWrite ? 'red' : 'amber', 10_000) : undefined))
      .catch(() => {})
    return next(e)
  })

  // The main loop's turn over: she is on no tool any more.
  on('turn.complete', async ($, e, next) => {
    if (RUNNING && !(e as any).agentId) markTool($, undefined)
    return next(e)
  })

  // A turn of the agent's (or a subagent's) starting wakes her; tool calls keep her awake through it.
  on('turn.start', async ($, e, next) => {
    if (RUNNING) nudgeMood($, 'thinking')
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (!RUNNING) return next(e)
    // A background task's end, as it arrives (the transcript's tail is the fallback: renders.ts).
    if ((e as any).origin?.kind === 'task-notification') endTasks($, taskEnds(e.text ?? '')).catch(() => {})
    if (!e.text.trimStart().startsWith('<')) setMood($, 'listening')
    if (!e.text.trimStart().startsWith('/')) {
      const text = e.text ?? ''
      // Agent and system messages arrive wrapped in tags; only what the person typed counts.
      promptByPerson($, text, (e as any).origin)
        .then(person => {
          if (person) intake($, text, 'person').catch(() => {})
          if (person && text.trim() && !text.trimStart().startsWith('<')) noteFocus($, { prompt: text.trim() }).catch(() => {})
        })
        .catch(() => {})
    }
    return next(e)
  })

  // The agent's own pin (`mcp__hexa__track`): answered here, no permission prompt, nothing else runs.
  on('tool.call', { tool: TRACK }, async ($, e) => ({ result: await trackOp($, 'track', e).catch(() => 'Could not pin it.') }))
  // The agent arranged the pane: what it saved is drawn (Settings → Layout → Custom).
  on('tool.call', { tool: LAYOUT_TOOL }, async ($, e) => {
    const result = await layoutOp($, e).catch((x: any) => `Could not save the layout: ${String(x?.message ?? x)}`)
    if (/^Hexa's layout saved/.test(result)) await setOpt($, 'layoutChoice', 'custom')
    return { result }
  })
  // The tour: the pane on one of its screens, read back for Claude (world/tour/tour.ts).
  on('tool.call', { tool: TOUR_TOOL }, async ($, e) => ({ result: await tourOp($, e).catch((x: any) => `The tour could not do that: ${String(x?.message ?? x)}`) }))
  on('tool.call', { tool: UNTRACK }, async ($, e) => ({ result: await trackOp($, 'untrack', e).catch(() => 'Could not unpin it.') }))

  on('tool.call', async ($, e, next) => {
    if (!RUNNING || e.tool === TRACK || e.tool === UNTRACK) return next(e)
    // Hexa shows what the session is doing while the tool runs, then how it went.
    const tool = e.tool
    // A risky action (risk.ts), shown only: noted and said as it starts, held while it runs (endRisk once it is done);
    // a write under a prod write role is red. The call runs as it would without Hexa.
    const risk = riskOf(tool, e)
    const noted = risk ? prodNow($).then(p => noteRisk($, risk, !!p?.isWrite)) : null
    noted?.then(r => say($, r.level === 'red' ? `careful — ${r.label}` : `heads up — ${r.label}`, r.detail, r.level === 'red' ? 'red' : 'amber')).catch(() => {})
    if (/__wrap_up$/.test(tool)) setMood($, (e as any).ask ? 'waiting-for-you' : 'success')
    else if (tool === 'AskUserQuestion') {
      setMood($, 'waiting-for-you')
      say($, 'a question for you', '', 'amber').catch(() => {})
    }
    else if (isShell(tool)) {
      setMood($, 'working-terminal')
      if (!risk)
        prodNow($)
          .then(p => (p ? say($, p.isWrite ? 'running on prod' : 'reading prod', [p.where, String((e as any).command ?? '').replace(/\s+/g, ' ').replace(/^(\w+=\S*\s+)+/, '').slice(0, 60)].filter(Boolean).join(' · '), p.isWrite ? 'red' : 'amber') : undefined))
          .catch(() => {})
    }
    else setMood($, MOODS.find(([re]) => re.test(tool))?.[1] ?? 'thinking')
    markTool($, toolKind(tool, e))
    // A subagent's call: what it is doing now, for the Agents card.
    if (typeof (e as any).agentId === 'string') noteAgentTool($, (e as any).agentId, tool, e).catch(() => {})
    const ran = await next(e)
    // Within the hook ($ serves it only until it returns).
    if (noted) await noted.then(r => endRisk($, r.at)).catch(() => {})
    if ((ran as any)?.isError) setMood($, 'error')
    try {
      const call = e as any
      if (e.tool.endsWith('__update_plan')) notePlan($, call).catch(() => {})
      else if (e.tool.endsWith('__wrap_up')) noteRecap($, String(call.recap ?? '')).catch(() => {})
      else if (e.tool.endsWith('__set_session_title') && call.session_id === 'self') noteFocus($, { title: String(call.title ?? '') }).catch(() => {})
      else if (isShell(e.tool)) noteMade($, String(call.command ?? ''), JSON.stringify((ran as any).result ?? '')).catch(() => {})
      else if (e.tool === 'TaskStop' && typeof call.task_id === 'string') noteStopped($, call.task_id).catch(() => {})
      // Blender and Resolve calls, and renders started from the shell, feed the Creative apps card.
      if (/^mcp__(blender|resolve)__/.test(e.tool) || isShell(e.tool)) noteCreative($, e.tool, call, (ran as any)?.result).catch(() => {})
    } catch {}
    // What the call says the session works on: the request a command opened, what it acts on, a service's threads.
    await noteCall($, e.tool, e, (ran as any)?.result, !!(ran as any)?.isError)
    try {
      noteMcpUse($, e.tool).catch(() => {})
      if (isShell(e.tool)) {
        const cmd = String((e as any).command ?? '')
        noteAwsProfiles($, cmd).catch(() => {})
        noteUsage($, cmd).catch(() => {})
      }
    } catch {}
    return ran
  })

  // The engine's moves of the pane's window, logged for /hexa perf. On the desktop a wheel scroll comes in as moves of
  // both signs a few ms apart (+2, -1, -1, +2: logged), the engine and the browser's smooth scroll pulling the window
  // against each other, so it jumps back. A person turns the wheel the other way far slower than that: a move against
  // the one just made, within REVERSE_MS, is the pull back and is left out (the window stays where it was).
  on('ui.scroll', { component: 'Pane', requestId: PANE_NATIVE }, async ($, e, next) => {
    const now = Date.now()
    const note = { at: now, by: e.by, offset: e.offset, contentRows: e.contentRows, bodyRows: e.bodyRows }
    const who = `${e.origin?.kind === 'plugin' ? `plugin ${e.origin.name}` : e.origin?.kind}${e.pointer ? ` at cell ${e.pointer.column},${e.pointer.row}` : ' no pointer'}`
    const against = againstLast(e.by, now)
    const line = (to: number, tail: string) => `scroll ${e.by > 0 ? '+' : ''}${e.by}  ${to - e.by} → ${to} / ${e.contentRows} (window ${e.bodyRows})  +${sinceRender(now)}ms after render${against ? '  AGAINST' : ''}  ${who}${turnNow() ? `  [${turnNow()}]` : ''}${tail}`
    const r = await next(e)
    noteScroll({ ...note, ...(r?.deny ? { deny: String(r.deny) } : {}) })
    traceLine(line(e.offset, r?.deny ? ` · refused: ${r.deny}` : ''))
    await flushTrace($)
    return r
  })

  // A press, for the trace; the button pressed is drawn under another key next (pane/unfocus.ts).
  on('ui.press', { component: 'Pane', requestId: PANE_NATIVE }, async ($, e, next) => {
    traceLine(`press ${e.element}`)
    notePress(e.element)
    const r = await next(e)
    await flushTrace($)
    return r
  })
  on('ui.focus', { component: 'Pane', requestId: PANE_NATIVE }, async ($, e, next) => {
    const r = await next(e)
    traceLine(`focus → ${e.element ?? '(an engine stop)'} by ${e.origin?.kind}${r?.deny ? ` · refused: ${r.deny}` : ''}`)
    await flushTrace($)
    return r
  })

  on('ui.render', { component: 'Pane', requestId: PANE_NATIVE }, async ($, e) => {
    // Timed for /hexa perf: reading the World, and building the tree.
    const t0 = Date.now()
    const world = await readWorld($)
    const t1 = Date.now()
    const cx = await paneContext($, e, world)
    const { blocks, Card, Row, Flex, Text, Box } = cx
    // The Now card on top of every tab; the tab's cards under the strip (pane/tabs.tsx).
    // The tour's mark on a card (world/tour/tour.ts): its border in the accent, by the card's layout id.
    const mark = cx.demo?.tour ? cx.demo.mark ?? '' : ''
    const marked = (from: number) => {
      // a card's box, or the first one inside its wrapper (the Now card sits in one, beside her cloud)
      const color = cx.term ? LOOK.mark.termBorder : LOOK.mark.border
      const ring = (n: any): any => {
        if (!n || typeof n !== 'object') return n
        if (n.props?.borderStyle) return { ...n, props: { ...n.props, borderColor: color } }
        const first = (k: any): any => (Array.isArray(k) ? [first(k[0]), ...k.slice(1)] : ring(k))
        if (n.children != null) return { ...n, children: first(n.children) }
        return n.props?.children != null ? { ...n, props: { ...n.props, children: first(n.props.children) } } : n
      }
      for (let i = from; i < blocks.length; i++) blocks[i] = blocks[i]!.map(ring)
    }
    await nowCard(cx)
    if (mark === 'now') marked(0)
    const nowBlocks = blocks.length
    const tab = activeTab(cx, await readTab($))
    // The tab's cards, in the order the person's layout gives them, then extensions' cards it does not place; each
    // draws from `cx` alone (pane/cards.tsx).
    for (const id of tabCards(cx.layout, tab)) {
      const from = blocks.length
      await cardSpec(id)?.draw(cx)
      if (id === mark) marked(from)
    }
    if (blocks.length === nowBlocks && (!cx.demo || cx.demo.hint))
      blocks.push([Card('c-empty', [Row('e-1', [Flex('e-1-f', <Text key="e-1-t" size="footnote" color="subtle">{'MRs, pipelines, Jira tickets, Slack threads and links show up here once this session mentions or opens them.'}</Text>)], { hover: false })])])
    // ---------- assemble: one row between blocks, the tabs between the Now card and the rest
    const body: any[] = []
    blocks.forEach((b, i) => {
      if (i === nowBlocks) body.push(...(cx.term ? [] : [<Box key="tabs-gap0" height={1} />]), tabStrip(cx, tab), <Box key="tabs-gap" height={1} />)
      else if (i) body.push(<Box key={`gap-${i}`} height={1} />)
      body.push(...b)
    })
    if (blocks.length === nowBlocks) body.push(...(cx.term ? [] : [<Box key="tabs-gap0" height={1} />]), tabStrip(cx, tab))
    // On the terminal the version sits at the tab row's right end (pane/tabs.tsx): no row of its own.
    if (cx.live.version && !cx.term) body.push(<Box key="ver" height={1} />, <Box key="ver-r" flexDirection="row" justifyContent="flex-end" paddingX={1}><Text size="caption" color="inactive">{`Hexa ${cx.live.version}${cx.live.channel === 'dev' ? ' · dev' : ''}`}</Text></Box>)
    const tree = (
      <Box flexDirection="column" paddingX={1} paddingY="sm">
        {body}
      </Box>
    )
    const sc = (e.props as any)?.scroll
    notePane(t1 - t0, Date.now() - t1, sc ? { offset: Number(sc.offset), bodyRows: Number(sc.bodyRows) } : undefined)
    // `/hexa debug bisect`: this render's turn leaves one kind of element out (pane/strip.ts).
    let turn = turnAt(Date.now())
    if (turn && !planned()) {
      const list = restOf(tree)
      planBisect(tree)
      traceLine(`--- bisect: ${list.length} pictures a row tall or more, or with no height: ${list.join(', ')}; ${bisectSeconds()} s in all ---`)
      turn = turnAt(Date.now())
    }
    if (turn !== lastTurn) traceLine(turn ? `--- bisect turn: ${turn} (12 s) ---` : '--- bisect over ---')
    lastTurn = turn
    // the picked pane theme over the finished tree: in the terminal over its keys; on the desktop before forDesktop, so
    // a role the theme names keeps its colour and the rest take the light theme's readable ones
    const theme = paneThemeOf(cx.world.themes, cx.world.settings.paneTheme)
    const shown = turn && turn !== 'full' ? stripTree(tree, turn) : cx.term ? themed(forTerminal(tree), theme, { keepStates: statesKept(true) }) : unfocus(forDesktop(themed(tree, theme)))
    // what the tour's screen holds, read back for Claude's show (world/tour/tour.ts)
    if (cx.demo?.tour) noteTourTree(shown, tab)
    let diff = { nodes: 0, changed: '?' }
    try {
      if (debugging()) diff = treeDiff(shown)
    } catch (err) {
      diff = { nodes: 0, changed: `diff failed: ${String(err)}` }
    }
    renderedAt(Date.now())
    traceLine(`render ${tab}${sc ? ` at ${sc.offset} (window ${sc.bodyRows})` : ''} · ${Date.now() - t0} ms · ${diff.nodes} nodes · changed: ${diff.changed}`)
    return shown
  })
}

// Writes the pane's trace (pane/memo.ts) to `<hexa home>/debug/pane.log`, at most every 500 ms.
async function flushTrace($: any) {
  const now = Date.now()
  if (!traceDue(now)) return
  const text = traceText(now)
  await $.fs.write(`${await hexaHome($)}/debug/pane.log`, text).catch(() => null)
}

let lastTurn: Turn | null = null
