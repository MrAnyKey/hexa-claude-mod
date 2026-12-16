import type { MrJob } from '../../types'
import { workItems } from '../shared/view'
import { ACTIVE } from '../shared/constants'
import { updateFold, updateTab } from '../engine/state'
import { askClaude, askClose, resetLayout, copyText, greet, openAgent, openSession, openUrl, reloadMod, toast, tourPress, tourStop } from './actions'
import { doneWhatsNew } from '../world/tour/tour'
import { refreshNow } from '../session/session'
import { applyUpdate } from '../config/update'
import { switchChannel } from '../config/channel'
import type { Channel } from '../shared/install'
import { setOpt } from '../account/settings'
import type { Opts } from '../account/settings'
import { keyOf } from '../ext/core/git/refs'
import { jobState } from './icons'
import { BOX, LOOK, paneUi } from './ui'
import { readWorld } from '../world/read'
import type { World } from '../world/read'
import { kubeLately, prodInfo } from '../warn/prod'

// Everything the cards draw with: the surface's elements, the session's data and the shared drawing helpers. `read`:
// a World the render already read (the pane reads it first, to tell whether anything but the scroll moved).
export async function paneContext($: any, e: any, read?: World) {
  const resolved = $.ui.resolve(e) as any
  const { Box, Text, Button, Link: RawLink, Progress, Raster, Image } = resolved
  // Whether an agent's transcript can be put in the main view: the desktop draws its own and has none (`$.ui.view`
  // answered "no main view here"), so there a title stays plain text.
  const canView = e?.surface !== 'desktop'
  const term = e?.surface === 'terminal'
  // Whether the surface draws a Box's position and hover: VS Code's webview drops position, top, left and hover, so
  // nothing there may lie over other rows or wait for a pointer (a tip opens on a press, her words are a line).
  const overlays = e?.surface !== 'vscode'
  const Svg = term ? null : resolved.Svg ?? null
  // The World: the session's own, or the demo's scenario (world/read.ts). The cards read it through these names.
  const world = read ?? (await readWorld($))
  const { targets: list, snaps, links: lnk, tickets: tix, ticketOrder: order, access: acc, aws, used: u, cost: c, plan: pl, made: md, focus: fc, commit: cp } = world
  const { folds, creative: cr, agents: ag, kids, risks, tokens, subs: subsAll, layout, live, demo } = world
  const prod = prodInfo(acc, aws, kubeLately(u))
  const work = workItems(list, snaps, cp, Date.now())
  const workKeys = new Set(work.flatMap(w => (w.mr ? [keyOf(w.mr)] : [])))
  // Columns inside a card: pane minus its padding (2) and the card frame (4).
  const innerCols = Math.max(20, ((e.props as any)?.bodyColumns ?? 56) - 6)
  // Characters that fit in what a row leaves after its fixed columns, gaps and padding.
  // How many characters a cell's text takes, so a title is cut with "…" and never mid-word by its cell (a Link cannot
  // say "…" itself). On the desktop the card's room is six columns under innerCols (its border and padding) and a
  // character of the body font about 8 px against a 7.5 px column: both measured on the layout shots at 42, 56 and 104.
  const textCols = innerCols - (term ? 0 : 6)
  const charPx = term ? 7.5 : 8
  const fit = (fixedCols: number, cells: number) => Math.max(4, Math.floor(((textCols - fixedCols - (cells - 1) - (term ? 2 : 0)) * 7.5) / charPx) - 1)

  const defaults: Record<string, boolean> = {}
  const isOpen = (id: string, dflt = false) => folds[id] ?? dflt
  const flip = (id: string) => () => updateFold($, f => ({ ...f, [id]: !(f[id] ?? defaults[id] ?? false) }))
  // What a press does (actions.ts and the modules that own each): closures made here, in the render's own hook, so the
  // cards are handed no `$` and can sit in one table (cards.tsx).
  const act = {
    fold: flip,
    setFolds: (patch: Record<string, boolean>) => () => updateFold($, f => ({ ...f, ...patch })),
    // A tip opened by a press (where hover is not drawn): one at a time, a press on the open one closes it. `card`: the
    // fold of the card whose header holds the ⓘ, opened with the tip (a folded card would hide it).
    tip: (id: string, card?: string) => () =>
      updateFold($, f => {
        const next: Record<string, boolean> = {}
        for (const [k, v] of Object.entries(f)) next[k] = k.startsWith('tip:') ? false : v
        next[`tip:${id}`] = !f[`tip:${id}`]
        if (card && next[`tip:${id}`]) next[card] = true
        return next
      }),
    tab: (id: string) => () => updateTab($, () => ({ id, at: Date.now() })),
    refresh: () => refreshNow($),
    reload: () => reloadMod($),
    update: () => applyUpdate($),
    channel: (to: Channel) => () => (demo ? toast($, 'Demo: nothing is changed') : switchChannel($, to)),
    toast: (text: string) => toast($, text),
    setOpt: (field: keyof Opts, value: boolean | string) => setOpt($, field, value),
    askClose: () => askClose($),
    resetLayout: () => (demo ? toast($, 'Demo: nothing is changed') : resetLayout($)),
    greet: () => greet($),
    // In the demo a press only says what it would do: nothing of a made-up session goes into the prompt box.
    // A subagent's title: its transcript in the main view; in the demo a toast, its ids being made up.
    // A started session's title: the app opens it from its deep link; in the demo a toast.
    openUrl: (url: string) => () => (demo ? toast($, `In a real session this opens ${url}.`) : openUrl($, url)),
    openSession: (local: string, title: string) => () => (demo ? toast($, `In a real session this opens "${title}".`) : openSession($, local, title)),
    openAgent: (id: string, title: string) => () => (demo ? toast($, `In a real session this shows "${title}"'s transcript.`) : openAgent($, id, title)),
    copy: (text: string) => (press: any) => (demo ? toast($, `In a real session this copies ${text}.`) : copyText($, text, press?.surface)),
    ask: (key: string, title: string, text: string) => (press: any) =>
      demo ? toast($, `In a real session this puts a prompt for "${title}" into the prompt box.`) : askClaude($, key, title, text, press?.surface),
    // Tour and What's new: the prompt copied for a new session (world/tour/tour.ts); `done` closes What's new.
    tour: (what: 'tour' | 'changes') => (press: any) => (demo ? toast($, 'In a real session this copies a tour for a new session.') : tourPress($, what, press?.surface)),
    whatsNewDone: () => (demo ? toast($, 'Demo: nothing is changed') : doneWhatsNew($)),
    // The tour's Stop (shown only while the tour shows a screen, so never in the demo).
    tourStop: () => tourStop($),
  }
  // On the terminal a link is a press that opens it: a terminal that draws no hyperlinks printed the address after it.
  const TermLink = (p: any) => (
    <Button key={`lnk-${p.key ?? ''}-${p.href}`} plain hover={LOOK.noChip} onPress={act.openUrl(p.href)}>
      <Text color="suggestion">{p.label ?? p.href}</Text>
    </Button>
  )
  const Link = term ? TermLink : RawLink
  // what the tour highlights on its screen: a row by its key (a card's border is set where the card is drawn)
  const ui = paneUi(resolved, { defaults, isOpen, flip }, term, world.settings.nerdFont, overlays, world.demo?.tour ? world.demo.mark ?? '' : '')
  const { Row, Col, StatusCircle, T } = ui
  // An ⓘ tip. With overlays its card lies over the rows above on hover (each card draws it); without them (VS Code)
  // the ⓘ is a press and the open tip is a block in the flow under its row (`TipFlow`), the pane's own colours.
  // The box around the press is keyed by whether it is open, so the focus goes with a redraw (see `Fold`).
  const tipOpen = (id: string) => !overlays && !!folds[`tip:${id}`]
  const TipRing = (key: string, id: string, ring: () => any, card?: string) =>
    overlays ? ring() : (
      <Box key={`${key}-p${tipOpen(id) ? 1 : 0}`} flexDirection="row" flexShrink={0}>
        <Button key={`${key}-b`} plain hover={LOOK.noChip} onPress={act.tip(id, card)}>
          <Text size="footnote" color={tipOpen(id) ? 'text' : 'subtle'}>ⓘ</Text>
        </Button>
      </Box>
    )
  type TipLine = { text: string; strong?: boolean; mono?: boolean }
  // A paragraph a line, a line of air between them; a formula's lines (mono, in a row) one block.
  const tipGroups = (lines: TipLine[]) =>
    lines.reduce<TipLine[][]>((gs, l) => (l.mono && gs.at(-1)?.[0]?.mono ? (gs.at(-1)!.push(l), gs) : [...gs, [l]]), [])
  const tipLine = (key: string, l: TipLine) => (
    <Text key={key} size="footnote" color={l.strong ? 'text' : 'subtle'} weight={l.strong ? 'semibold' : undefined} mono={l.mono}>{l.text}</Text>
  )
  const TipFlow = (id: string, lines: TipLine[]) =>
    !tipOpen(id) ? null : (
      <Box key={`tip-open-${id}`} flexDirection="column" rowGap={1} paddingX={LOOK.gutter + 1} paddingY={LOOK.air}>
        {tipGroups(lines).map((g, gi) =>
          g.length === 1 ? (
            tipLine(`tip-open-${id}-${gi}`, g[0]!)
          ) : (
            <Box key={`tip-open-${id}-${gi}`} flexDirection="column">{g.map((l, n) => tipLine(`tip-open-${id}-${gi}-${n}`, l))}</Box>
          ),
        )}
      </Box>
    )

  // A pipeline's stages in the order they first come, each with its jobs.
  const stagesOf = (jobs: MrJob[]) => [...new Set(jobs.map(j => j.stage))].map(name => ({ name, jobs: jobs.filter(j => j.stage === name) }))
  // "1 failed · 5 passed", "running 3/6" or "6 passed": the pipeline in words, once. Still running says so first;
  // failures so far ride along in red.
  const PipeSummary = (key: string, jobs: MrJob[]) => {
    const failed = jobs.filter(j => j.status === 'failed' && !j.allowFailure).length
    const soft = jobs.filter(j => j.status === 'failed' && j.allowFailure).length
    const passed = jobs.filter(j => j.status === 'success').length
    const red = { color: '#ef6a5f', weight: 'semibold' }
    const parts: [string, any][] = jobs.some(j => ACTIVE.test(j.status))
      ? [[`running ${jobs.filter(j => ['success', 'failed', 'skipped', 'canceled'].includes(j.status)).length}/${jobs.length}`, { color: '#4fc1c9' }], ...(failed ? [[` · ${failed} failed`, red] as [string, any]] : [])]
      : failed ? [[`${failed} failed`, red], [` · ${passed} passed`, { color: 'subtle' }]]
      : soft ? [[`${passed} passed · `, { color: 'subtle' }], [`${soft} allowed to fail`, { color: '#e5a54b', weight: 'semibold' }]]
      : []
    if (!parts.length) return T(key, `${passed} passed`, { size: 'footnote', color: 'subtle', tabular: true })
    return <Text key={key} size="footnote" tabular>{parts.map(([text, o]) => <Text {...o}>{text}</Text>)}</Text>
  }
  // A line by a status circle: its title with what sits beside it, what to do under it, and what sits at its right.
  const StatusRow = (key: string, st: string, title: string, beside: any, how: string, right: any[], opts: { pad?: number } = {}) =>
    Row(key, [
      Col(`${key}-i`, 2, StatusCircle(`${key}-c`, st)),
      <Box key={`${key}-f`} {...BOX.growCol}>
        <Box key={`${key}-l1`} {...BOX.line}>
          <Box key={`${key}-n`} {...BOX.shrink}>
            <Text wrap="truncate-end">{title}</Text>
          </Box>
          {beside}
        </Box>
        {how ? (
          <Text size="footnote" color="subtle" wrap="truncate-end">
            {how}
          </Text>
        ) : null}
      </Box>,
      ...right,
    ], { ...opts, top: term })
  // One job: circle, name, stage, log; a failed one says why and what to do: its forge's own words when it gave them
  // (MrJob.hint), else the cause as it came, or the log.
  const JobRow = (key: string, j: MrJob, showStage = true, pad?: number) => {
    const how = j.status === 'failed' && !j.allowFailure ? j.hint ?? (j.reason ? j.reason.replace(/_/g, ' ') : 'read the log') : j.status === 'manual' ? j.hint ?? 'manual · start it when ready' : ''
    const stage = showStage ? <Text size="footnote" color="subtle">{j.stage}</Text> : null
    return StatusRow(key, jobState(j), j.name, stage, how, [<Link key={`${key}-log`} href={j.url} label="log" />], { pad })
  }
  const blocks: any[][] = []
  return {
    world, act, canView, overlays, tipOpen, TipRing, TipFlow, surface: e?.surface as string | undefined, bodyCols: Number((e?.props as any)?.bodyColumns ?? 0), cr, ag, kids, risks, tokens, subsAll, layout, live, demo, Box, Text, Button, Link, Progress, Raster, Image, Svg, themes: world.themes, avatars: world.avatars, list, snaps, work, workKeys, lnk, tix, order, acc, aws, u, c, pl, md, fc, prod, innerCols, fit, defaults, isOpen, flip,
    ...ui,
    stagesOf, PipeSummary, StatusRow, JobRow, blocks,
  }
}

export type Cx = Awaited<ReturnType<typeof paneContext>>
