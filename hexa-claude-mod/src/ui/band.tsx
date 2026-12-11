import type { SpAgent, SpKid } from '../../types'
import { URIS, loadPet } from './avatar'
import { readLive, readTab, updateLive, updateTab } from '../engine/state'
import { readWorld } from '../world/read'
import { openPane } from '../session/session'
import { OPT, RUNNING } from '../account/settings'
import { hotRisk } from '../warn/risk'
import { kubeLately, prodInfo } from '../warn/prod'
import { workItems } from '../shared/view'
import { keyOf, refOf } from '../ext/core/git/refs'
import { BAND, bandLine, blockingJob, capRows, resetText } from '../shared/band'
import type { BandHelper, BandInput, BandLine } from '../shared/band'
import { ago } from './draw'
import { LOOK, forDesktop, forTerminal, paneUi, plain } from '../pane/ui'
import { statesKept, themed } from '../pane/theme'
import { paneThemeOf } from '../config/themes'
import { agSpin, agentMeta, agentNow, agentTitle } from '../pane/agents'
import { openAgent, openSession, toast } from '../pane/actions'
import { CHILD_GLYPH } from '../pane/creative'
import { meetingNow } from '../ext/core/meet/meetings'

// Above the prompt: one line that answers what needs a glance, the most urgent first (a
// risky action, a session waiting for the person, a failed pipeline or deploy, a prod role, helpers at work, a limit
// near, helpers just done), as a coloured light, a word and its subject; the lower states also active at the right; ⬡
// Hexa while the pane is closed ("show ›" while it is open). Nothing when there is nothing to say. Either opens the
// pane on the tab the line concerns.
// With Anime extras on, her face in the state's mood is the light.

const DONE_HOLD_MS = 8_000
// Helpers at work the last time the band drew, and when they all ended: "Done" shows for DONE_HOLD_MS.
let workingWere = 0
let workingFrom = 0
let finished: { n: number; mins: number; at: number } | null = null
let holdTimer = false
// Redraws the row once the finish has been shown long enough.
async function dropFinish($: any, at: number) {
  if (holdTimer) return
  holdTimer = true
  await $.clock.sleep(DONE_HOLD_MS + 200)
  holdTimer = false
  await updateLive($, l => ({ ...l, bandShown: at }))
}
function noteHelpers(n: number, now: number) {
  if (n > 0) {
    if (!workingWere) workingFrom = now
    workingWere = Math.max(workingWere, n)
    finished = null
  } else if (workingWere) {
    finished = { n: workingWere, mins: Math.max(1, Math.round((now - workingFrom) / 60_000)), at: now }
    workingWere = 0
  }
}

// The press on the band's toggle: unfold the details of the line's state, or fold them.
async function toggleDetails($: any, kind: string) {
  await updateLive($, l => ({ ...l, bandOpen: l.bandOpen === kind ? '' : kind }))
}

async function openOn($: any, tab: string) {
  await updateTab($, () => ({ id: tab, at: Date.now() }))
  await openPane($)
}

// The light: a dot, a pulsing dot, a blinking one, a ring or a check. With Anime extras on, her face in the
// mood at the light's own size: a 20 px circle cut from the frame's box (42, 42)-(134, 134), her whole head, ringed in the state's colour. The circle before held only her hair and forehead; a 40 px tile was
// tried and the line's own height won.
const MOOD: Record<string, string> = { danger: 'prod', prod: 'prod', caution: 'prod-read', 'prod-read': 'prod-read', waits: 'waiting-for-you', meeting: 'waiting-for-you', failed: 'error', limit: 'thinking', done: 'success', helpers: 'delegating' }
const FACE_K = 20 / 92
function lightSvg(l: BandLine, face?: string): string {
  const c = l.color
  const pulse = l.light === 'pulse' ? '<animate attributeName="opacity" values="1;0.35;1" dur="1.6s" repeatCount="indefinite"/>' : l.light === 'blink' ? '<animate attributeName="opacity" values="1;0.15;1" dur="0.8s" repeatCount="indefinite"/>' : ''
  if (face) {
    const at = (n: number) => (n * FACE_K).toFixed(2)
    return `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><defs><clipPath id="f"><circle cx="10" cy="10" r="8.6"/></clipPath></defs><g clip-path="url(#f)"><rect width="20" height="20" fill="#2c2834"/><image href="${face}" x="-${at(42)}" y="-${at(42)}" width="${at(160)}" height="${at(160)}"/></g><circle cx="10" cy="10" r="9" fill="none" stroke="${c}" stroke-width="1.6">${pulse}</circle></svg>`
  }
  const body =
    l.light === 'ring' ? `<circle cx="10" cy="10" r="4.2" fill="none" stroke="${c}" stroke-width="1.8"/>`
    : l.light === 'check' ? `<path d="M5.5 10.5l3 3 6-7" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    : l.light === 'blink' ? `<circle cx="10" cy="10" r="7" fill="${c}" opacity="0.25">${pulse}</circle><circle cx="10" cy="10" r="4.2" fill="${c}">${pulse}</circle>`
    : `<circle cx="10" cy="10" r="4.2" fill="${c}">${pulse}</circle>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">${body}</svg>`
}
const meterSvg = (frac: number, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="75" height="6" viewBox="0 0 75 6"><rect width="75" height="6" rx="3" fill="rgba(127,127,127,0.3)"/><rect width="${Math.max(6, Math.round(75 * frac))}" height="6" rx="3" fill="${color}"/></svg>`

export async function bandHook($: any, e: any, next: any) {
  if (!RUNNING || e.props?.hasSurvey) return next(e)
  // With neither switch on and no demo, the row stays empty: read `live` alone (where the switches and the demo are),
  // so a write of any other atom does not draw this row again. The World is read only when the row may show.
  const lv0 = await readLive($)
  if (!lv0.demo && !lv0.opts?.progressBand && !OPT.progressBand && !(OPT.paneButton && !lv0.paneOpen)) return next(e)
  const w = await readWorld($)
  const lv = w.live
  const now = Date.now()

  // What the line is made of, from the World.
  const hot = hotRisk(w.risks)
  const agents = w.agents.filter((a: SpAgent) => /^(pending|running|waiting)$/.test(String(a.status)) && !a.endedAt)
  const kids = w.kids as SpKid[]
  const helpers: BandHelper[] = [
    ...agents.map(a => ({ kind: 'agent' as const, name: a.type && a.type !== 'general-purpose' ? a.type : a.description || 'agent', model: a.model, since: a.startTime || undefined, tool: a.tool })),
    ...kids.filter(k => k.state === 'working').map(k => ({ kind: 'session' as const, name: k.title, since: k.toolAt, tool: k.tool })),
  ]
  noteHelpers(helpers.length, now)
  // The helpers' rows when unfolded: only the active ones, the same the line counts: running or pending subagents
  // and the sessions that work (a waiting session is the "Waits for you" state's own details), agents first, oldest
  // first, as the pane's Agents & sessions card lists them.
  // Every subagent the line counts (a 'waiting' one waits on its own background work: still at it), so the rows and
  // "N helpers" agree (live: "2 helpers" over one row).
  const activeAgents = [...agents].sort((x, y) => (x.startTime ?? 0) - (y.startTime ?? 0))
  const workingKids = kids.filter(k => k.state === 'working')
  const nActive = activeAgents.length + workingKids.length
  const failed: BandInput['failed'] = []
  // The failed one's jobs and Hexa's hint, for its details.
  let failedJobs: { name: string; status: string; allowFailure?: boolean; hint?: string }[] = []
  for (const it of workItems(w.targets, w.snaps, w.commit, now)) {
    const sn = it.mr ? w.snaps[keyOf(it.mr)] : undefined
    const job = (jobs: { name: string; status: string; allowFailure?: boolean }[] = []) => blockingJob(jobs)?.name
    if (it.mr && !failedJobs.length && (sn?.post?.status === 'failed' || sn?.pipelineStatus === 'failed')) failedJobs = (sn?.post?.status === 'failed' ? sn.post.jobs : sn!.jobs) as any
    if (it.mr && sn?.post?.status === 'failed') failed.push({ what: 'Deploy', subject: [`${it.mr.project.split('/').pop()} ${refOf(it.mr)}`, job(sn.post.jobs)].filter(Boolean).join(' · ') })
    else if (it.mr && sn?.pipelineStatus === 'failed') failed.push({ what: 'Pipeline', subject: [`${it.mr.project.split('/').pop()} ${refOf(it.mr)}`, job(sn.jobs)].filter(Boolean).join(' · ') })
  }
  const lim = (w.cost?.limits ?? []).filter(l => l.kind === 'five_hour' || l.kind === 'seven_day').sort((a, b) => b.pct - a.pct)[0]
  const reset = (iso?: string) => resetText(iso, now)
  const fin = finished && now - finished.at < DONE_HOLD_MS && lv.bandShown !== finished.at ? finished : null
  if (fin) dropFinish($, fin.at).catch(() => {})
  const line = bandLine({
    hot: hot ? { level: hot.level, label: hot.label, detail: hot.detail } : null,
    waiting: kids.filter(k => k.state === 'waiting').map(k => ({ title: k.title, asks: k.report })),
    failed,
    prod: prodInfo(w.access, w.aws, kubeLately(w.used)),
    helpers,
    limit: lim ? { name: lim.kind === 'five_hour' ? '5-hour' : 'weekly', pct: lim.pct, detail: reset(lim.resetsAt) } : null,
    finished: fin ? { n: fin.n, mins: fin.mins } : null,
    meeting: meetingNow(w.links, w.calendar, w.layout.tabs.some(t => t.cards.includes('meetings')), w.settings.hideMeetingTitles === 'always', now),
  }, now)

  const showLine = w.settings.progressBand && !!line
  const showButton = OPT.paneButton && !lv.paneOpen
  // "show ›" only where it moves something: the pane open on another tab (live: on the tab already shown it did nothing).
  const kept = await readTab($)
  const onTab = w.demo?.tab && Date.now() - kept.at > 8_000 ? w.demo.tab : kept.id
  // The line's tab in this layout: the one holding its card (a meeting's: Meetings), else the tab by its id, else the first.
  const card = line?.kind === 'meeting' ? 'meetings' : line?.tab === 'usage' ? 'usage' : ''
  const goTab = (card && w.layout.tabs.find(t => t.cards.includes(card))) || w.layout.tabs.find(t => t.id === line?.tab) || w.layout.tabs[0]!
  const showGo = !showButton && lv.paneOpen && !!line && onTab !== goTab.id
  if (!showLine && !showButton) return next(e)
  const { Box, Text, Svg, Button } = $.ui.resolve(e) as any
  const open = showButton ? (
    <Button key="band-open" plain dimColor onPress={() => (line ? openOn($, goTab.id) : openPane($))}>
      ⬡ Hexa
    </Button>
  ) : null
  if (!showLine || !line) {
    return (
      <Box key="band" flexDirection="row" justifyContent="flex-end" paddingX={1}>
        {open}
      </Box>
    )
  }
  // Her face in the state's mood when Anime extras are on (frames loaded once; the dot until they are).
  const anime = w.settings.showAvatar
  if (anime) loadPet($).catch(() => {})
  // The details of the line's state, unfolded above it while the person keeps them open (live.bandOpen) and the line is
  // still that state; at most DETAIL_ROWS rows, the rest "+N in Hexa ›".
  const waitingKid = kids.find(k => k.state === 'waiting')
  const canUnfold = (line.kind === 'helpers' && nActive > 0) || (line.kind === 'waits' && !!waitingKid) || (line.kind === 'failed' && failedJobs.length > 0)
  const unfolded = canUnfold && lv.bandOpen === line.kind
  // Helpers show her own `delegating` frame: in the sister sets each head is a few pixels at this size.
  const face = anime ? (URIS[MOOD[line.kind] ?? 'idle'] ?? URIS.idle)?.[0] : undefined
  // A helper's row is the pane's Agents & sessions card row folded onto one line (one style for
  // the same helper wherever it shows): the card's mark, its title with what it does now after it, and its cells.
  const ui = paneUi($.ui.resolve(e), { defaults: {}, isOpen: () => false, flip: () => {} } as any, e.surface === 'terminal', w.settings.nerdFont)
  // Rows here take air above only (`more`): the band is capped at `maxRows` (about 280 px in a desktop window), and the
  // card's full air pushed the line out of it (live, with the room above "5 helpers").
  // An agent's title is a press where the surface has a main view; a session's opens it from the app's deep link.
  const one = (k: string, mark: any, title: any, detail: string, tone: string, cells: any[]) =>
    ui.Row(k, [
      ui.Col(`${k}-m`, 2, mark),
      ui.Flex(`${k}-f`, [title, detail ? <Box key={`${k}-dd`} flexShrink={1} minWidth={0}><Text size="footnote" color={tone} wrap="truncate-end">{detail}</Text></Box> : null]),
      ...cells,
    ], { pad: 0, hover: false, more: true })
  const rowsOf = (): any[] => {
    if (line.kind === 'helpers') {
      const all = [
        ...activeAgents.map((a, n) => {
          const k = `band-a${n}`
          const now = agentNow(a)
          const meta = agentMeta(a)
          return one(k, a.status === 'running' ? ui.Spin(`${k}-sp`, agSpin(), 'running') : ui.StatusCircle(`${k}-st`, 'pending'), agentTitle({ Button, T: ui.T }, k, plain(a.description) || a.type || 'agent', e.surface === 'desktop' ? null : () => (w.demo ? toast($, `In a real session this shows "${plain(a.description) || a.type}"'s transcript.`) : openAgent($, a.id, plain(a.description) || a.type || 'agent'))), now.detail, 'inactive', [
            meta ? <Box key={`${k}-me`} flexShrink={0}>{ui.T(`${k}-mt`, meta, { size: 'footnote', color: 'subtle' })}</Box> : null,
            now.ctx ? <Box key={`${k}-c`} flexShrink={0}>{ui.T(`${k}-ct`, now.ctx.text, { size: 'footnote', tabular: true, color: now.ctx.tone })}</Box> : null,
            ui.Age(`${k}-ag`, ago(a.startTime)),
          ])
        }),
        ...workingKids.map((s, n) => {
          const k = `band-s${n}`
          const detail = s.tool ? `${s.tool}${s.toolAt ? ` · ${ago(s.toolAt)}` : ''}` : ''
          return one(k, ui.Spin(`${k}-sp`, agSpin(), 'working'), agentTitle({ Button, T: ui.T }, k, plain(s.title), s.local ? () => (w.demo ? toast($, `In a real session this opens "${plain(s.title)}".`) : openSession($, s.local!, plain(s.title))) : null), detail, 'inactive', [
              <Box key={`${k}-g`} flexShrink={0}>{ui.S(`${k}-gi`, CHILD_GLYPH, 14, 14, 'child session')}</Box>,
              s.at ? ui.Age(`${k}-ag`, ago(s.at)) : null,
            ])
        }),
      ]
      // The newest six; each kind under its own label, as the card names them (the band has no card header to say it).
      const { rows, more } = capRows(all, 6)
      const firstS = rows.length - Math.min(rows.length, workingKids.length)
      const label = (k: string, word: string) => ui.Row(k, [ui.Col(`${k}-i`, 2, null), ui.T(`${k}-t`, word, { size: 'footnote', color: 'subtle' })], { pad: 0, hover: false, more: true })
      return [
        ...(firstS > 0 ? [label('band-al', 'Agents'), ...rows.slice(0, firstS)] : []),
        ...(firstS < rows.length ? [label('band-sl', 'Sessions'), ...rows.slice(firstS)] : []),
        more ? ui.Row('band-more', [ui.Col('band-more-i', 2, null), ui.T('band-more-t', `+${more} more · in ⬡ Hexa`, { size: 'footnote', color: 'subtle' })], { pad: 0, hover: false, more: true }) : null,
      ]
    }
    if (line.kind === 'waits' && waitingKid) {
      const ask = String(waitingKid.report ?? '').replace(/\s+/g, ' ').trim()
      const cut = Math.max(40, 2 * ((e.props?.bodyColumns ?? 80) - 6))
      return [
        <Box key="band-w0" flexDirection="row" columnGap={1} paddingLeft={3}>
          <Text size="footnote">{`⧉ ${waitingKid.title}`}</Text>
          <Text size="footnote" color={BAND.subtle}>{waitingKid.at ? `waiting ${Math.max(1, Math.round((now - waitingKid.at) / 60_000))}m` : 'waiting'}</Text>
        </Box>,
        ask ? <Box key="band-w1" paddingLeft={3}><Text size="footnote" wrap="wrap">{ask.length > cut ? `${ask.slice(0, cut - 1)}…` : ask}</Text></Box> : null,
      ]
    }
    if (line.kind === 'failed') {
      const bad = blockingJob(failedJobs)
      const strip = failedJobs.slice(0, 8).map(j => `${j.status === 'success' ? '✓' : j.status === 'failed' ? '✗' : '–'} ${j.name}`).join('  ')
      return [
        <Box key="band-f0" paddingLeft={3}><Text size="footnote" color={BAND.subtle} wrap="truncate-end">{strip}</Text></Box>,
        bad?.hint ? <Box key="band-f1" paddingLeft={3}><Text size="footnote" wrap="wrap"><Text color={BAND.red}>{bad.name}</Text>{` · ${bad.hint}`}</Text></Box> : null,
      ]
    }
    return []
  }
  const toggle = canUnfold ? (
    <Box key={`band-t-${unfolded ? 1 : 0}`} flexShrink={0}>
      <Button key="band-toggle" plain dimColor onPress={() => toggleDetails($, line.kind)}>
        {unfolded ? '▴ fold' : line.kind === 'helpers' ? `▸ all ${nActive}` : '▸ details'}
      </Button>
    </Box>
  ) : null
  const head = (
    <Box key="band-head" flexDirection="row" alignItems="center" columnGap={1}>
      <Box key={`band-l-${line.kind}`} flexDirection="row" alignItems="center" columnGap={1} flexGrow={1} flexShrink={1} minWidth={0}>
        {ui.term ? <Text key="band-light" color={line.color}>●</Text> : Svg ? <Svg key="band-light" source={lightSvg(line, face)} alt={line.word} width={20} height={20} /> : null}
        {/* The word never wraps: the subject gives way (live: "2 helpers" broke onto two lines). */}
        <Box key="band-word" flexShrink={0}><Text size="footnote" color={line.color} wrap="truncate-end">{line.word}</Text></Box>
        {line.meter != null && Svg && !ui.term ? <Svg key="band-meter" source={meterSvg(line.meter, line.color)} alt={`${Math.round(line.meter * 100)}%`} width={75} height={6} /> : null}
        <Box key="band-s" flexGrow={1} flexShrink={1} minWidth={0}>
          <Text size="footnote" wrap="truncate-end">{unfolded && line.kind === 'helpers' ? [activeAgents.length ? `${activeAgents.length} running` : '', workingKids.length ? `${workingKids.length} working` : ''].filter(Boolean).join(' · ') : line.subject}</Text>
        </Box>
      </Box>
      {line.also.length ? (
        <Box key="band-also" flexDirection="row" alignItems="center" columnGap={1} flexShrink={0}>
          {line.also.map((a, n) => (
            <Text key={`band-a${n}`} size="footnote" color={BAND.subtle}><Text color={a.color}>●</Text>{` ${a.text}`}</Text>
          ))}
        </Box>
      ) : null}
      {toggle}
      {open ?? (showGo && !toggle ? (
        // The pane is open on another tab and the line has nothing to unfold: "show ›" takes it to its tab.
        <Button key="band-show" plain dimColor onPress={() => openOn($, goTab.id)}>
          {`show in ${goTab.label} ›`}
        </Button>
      ) : null)}
    </Box>
  )
  const band = (
    // Unfolded, the line stands apart from the rows above it (more room above "5 helpers"). The room is under
    // the rows' box, not over the line: live, padding on the band's last box pushed the line out of the band's height.
    <Box key="band" flexDirection="column" paddingX={1}>
      {unfolded ? (
        <Box key="band-rows" flexDirection="column" paddingBottom={LOOK.edge}>
          {rowsOf().filter(Boolean)}
        </Box>
      ) : null}
      {head}
    </Box>
  )
  const theme = paneThemeOf(w.themes, w.settings.paneTheme)
  return ui.term ? themed(forTerminal(band), theme, { keepStates: statesKept(true) }) : forDesktop(themed(band, theme))
}
