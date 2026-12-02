import type { MrJob } from '../../types'
import { workItems } from '../shared/view'
import { ACTIVE } from '../shared/constants'
import { updateFold, updateTab } from '../engine/state'
import { askClaude, askClose, copyText, greet, openAgent, openSession, openUrl, reloadMod, toast } from './actions'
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
  const fit = (fixedCols: number, cells: number) => Math.max(8, Math.floor(((innerCols - fixedCols - (cells - 1) - 2) * 7.5) / 6.6) - 1)

  const defaults: Record<string, boolean> = {}
  const isOpen = (id: string, dflt = false) => folds[id] ?? dflt
  const flip = (id: string) => () => updateFold($, f => ({ ...f, [id]: !(f[id] ?? defaults[id] ?? false) }))
  // What a press does (actions.ts and the modules that own each): closures made here, in the render's own hook, so the
  // cards are handed no `$` and can sit in one table (cards.tsx).
  const act = {
    fold: flip,
    setFolds: (patch: Record<string, boolean>) => () => updateFold($, f => ({ ...f, ...patch })),
    tab: (id: string) => () => updateTab($, () => ({ id, at: Date.now() })),
    refresh: () => refreshNow($),
    reload: () => reloadMod($),
    update: () => applyUpdate($),
    channel: (to: Channel) => () => (demo ? toast($, 'Demo: nothing is changed') : switchChannel($, to)),
    toast: (text: string) => toast($, text),
    setOpt: (field: keyof Opts, value: boolean | string) => setOpt($, field, value),
    askClose: () => askClose($),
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
  }
  // On the terminal a link is a press that opens it: a terminal that draws no hyperlinks printed the address after it.
  const TermLink = (p: any) => (
    <Button key={`lnk-${p.key ?? ''}-${p.href}`} plain hover={LOOK.noChip} onPress={act.openUrl(p.href)}>
      <Text color="suggestion">{p.label ?? p.href}</Text>
    </Button>
  )
  const Link = term ? TermLink : RawLink
  const ui = paneUi(resolved, { defaults, isOpen, flip }, term, world.settings.nerdFont)
  const { Row, Col, StatusCircle, T } = ui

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
    world, act, canView, surface: e?.surface as string | undefined, bodyCols: Number((e?.props as any)?.bodyColumns ?? 0), cr, ag, kids, risks, tokens, subsAll, layout, live, demo, Box, Text, Button, Link, Progress, Raster, Image, Svg, themes: world.themes, avatars: world.avatars, list, snaps, work, workKeys, lnk, tix, order, acc, aws, u, c, pl, md, fc, prod, innerCols, fit, defaults, isOpen, flip,
    ...ui,
    stagesOf, PipeSummary, StatusRow, JobRow, blocks,
  }
}

export type Cx = Awaited<ReturnType<typeof paneContext>>
