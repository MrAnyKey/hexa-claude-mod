import type { SpApp, SpFrom, SpJob } from '../../types'
import { base, leftMs, shownJob } from '../ext/core/creative/renders'
import { ago, ruleSvg } from '../ui/draw'
import type { Cx } from './context'
import { ic } from './icons'
import { BOX } from './ui'

const APP: Record<SpJob['app'], string> = { blender: 'Blender', hyperframes: 'HyperFrames', resolve: 'Resolve' }

// "12 / 240 · ~8 min left", "frame 57", "42%", or how it ended.
export function jobLine(j: SpJob, now = Date.now()): string {
  if (j.status === 'done') return j.total && j.app !== 'resolve' ? `${j.total} frames · done` : 'done'
  if (j.status === 'failed') return 'stopped'
  const left = leftMs(j, now)
  const eta = left == null ? '' : left < 60_000 ? ' · <1 min left' : ` · ~${Math.round(left / 60_000)} min left`
  if (j.app === 'resolve') return `${Math.round(j.done)}%${eta}`
  if (!j.total) return j.frame != null ? `frame ${j.frame}` : 'starting'
  return `${j.done} / ${j.total}${eta}`
}

// A session this one started: an arrow into a small window, a step greyer than the card marks.
export const CHILD_GLYPH =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16"><g fill="none" stroke="#8a8a8a" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 2.5v5.5a2 2 0 0 0 2 2h2.5"/><rect x="8.5" y="7" width="5.5" height="6" rx="1.5"/></g></svg>'

export function creativeCard(cx: Cx) {
  const { cr: c, Box, Svg, Progress, Mark, S, Wide, Col, Flex, T, Age, Row, Card, Header, innerCols, blocks } = cx
  const apps = (c.apps ?? []).filter(a => a.file || a.scene || a.project || a.timeline)
  // a render script that has not printed progress is no render yet (`shownJob`)
  const jobs = c.jobs.filter(shownJob)
  if (!apps.length && !jobs.length) return
  // A clapperboard, in the grey of the other card titles' marks.
  const CLAP = ic('<g fill="none" stroke="#a0a0a0" stroke-width="1.4" stroke-linejoin="round"><rect x="2" y="6.5" width="12" height="7.5" rx="1"/><path d="M2.3 6.4 13 3.3l-.6-2-10.7 3.1Z"/><path d="m5.2 3.5 1.6 2.1M8.6 2.5l1.6 2.1"/></g>')
  const now = Date.now()
  const appRow = (k: string, a: SpApp, pad: number) =>
    Row(k, [
      Col(`${k}-m`, 2, Mark(`${k}-mk`, a.app === 'blender' ? 'Blender' : 'Resolve')),
      Flex(`${k}-f`, T(`${k}-t`, (a.app === 'blender' ? [a.file ? base(a.file) : '', a.scene] : [a.project, a.timeline]).filter(Boolean).join(' · '))),
      Age(`${k}-a`, ago(a.at)),
    ], { pad })
  const jobRows = (k: string, j: SpJob, pad: number) => {
    const tone = j.status === 'done' ? 'success' : j.status === 'failed' ? 'error' : 'subtle'
    const rows = [
      Row(k, [
        Col(`${k}-m`, 2, Mark(`${k}-mk`, APP[j.app])),
        Flex(`${k}-f`, T(`${k}-t`, j.label)),
        <Box key={`${k}-s`} {...BOX.fixed}>
          {T(`${k}-st`, jobLine(j, now), { size: 'footnote', color: tone, tabular: true })}
        </Box>,
      ], { pad }),
    ]
    if (j.status === 'running')
      rows.push(
        Row(`${k}-p`, [
          Col(`${k}-pi`, 2, null),
          <Box key={`${k}-pb`} {...BOX.fill}>
            <Progress key={`${k}-pg`} label={`${APP[j.app]} render: ${j.label}`} {...(j.total ? { value: j.done, max: j.total } : {})} valueText={jobLine(j, now)} />
          </Box>,
        ], { hover: false, pad }),
      )
    return rows
  }
  const rows: any[] = []
  // This session's own items first, as they were.
  apps.filter(a => !a.from).forEach((a, i) => rows.push(appRow(`cr-a${i}`, a, 1)))
  jobs.filter(j => !j.from).forEach((j, i) => rows.push(...jobRows(`cr-j${i}`, j, 1)))
  // Then one group per child session, the most recently active first: a rule, its title, its items indented.
  const kids = new Map<string, { from: SpFrom; at: number }>()
  for (const x of [...apps, ...jobs]) {
    if (!x.from) continue
    const at = 'updatedAt' in x ? x.updatedAt : x.at
    const k = kids.get(x.from.id)
    if (!k || at > k.at) kids.set(x.from.id, { from: x.from, at })
  }
  ;[...kids.values()].sort((a, b) => b.at - a.at).forEach((k, g) => {
    if (rows.length && Svg)
      rows.push(
        <Box key={`cs${g}-rule`} {...BOX.section}>
          {Wide(`cs${g}-rule-s`, ruleSvg(), 8, 'divider')}
        </Box>,
      )
    rows.push(
      Row(`cs${g}`, [
        Col(`cs${g}-m`, 2, S(`cs${g}-g`, CHILD_GLYPH, 14, 14, 'child session')),
        Flex(`cs${g}-f`, T(`cs${g}-t`, k.from.title, { size: 'footnote', color: 'subtle' })),
        Age(`cs${g}-a`, ago(k.at)),
      ], { pad: 1, hover: false }),
    )
    apps.filter(a => a.from?.id === k.from.id).forEach((a, i) => rows.push(appRow(`cs${g}-a${i}`, a, 3)))
    jobs.filter(j => j.from?.id === k.from.id).forEach((j, i) => rows.push(...jobRows(`cs${g}-j${i}`, j, 3)))
  })
  const running = jobs.filter(j => j.status === 'running').length
  blocks.push([Card('c-creative', rows, Header('h-creative', S('h-creative-m', CLAP, 14, 14, 'creative apps'), 'Creative apps', [T('h-creative-c', running ? `${running} rendering` : '', { size: 'footnote', color: 'subtle' })]))])
}
