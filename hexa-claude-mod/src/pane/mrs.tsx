import { forgeById } from '../ext/core/git/forges'
import { freshness, mrDebugPrompt, mrDue } from '../shared/view'
import { ACTIVE } from '../shared/constants'
import { forgeOf, keyOf, prUrl, refOf } from '../ext/core/git/refs'
import { REPO_ICON, ago, clip, ruleSvg } from '../ui/draw'
import { MR_BUCKETS, mrBucket } from '../shared/view'
import type { Cx } from './context'
import { MR_ICON, PLAN_ICON, iconPillSrc } from './icons'
import { BOX, LOOK } from './ui'

const repoOf = (t: { project: string }) => t.project.split('/').pop() ?? t.project

export function mrsCard(cx: Cx) {
  const { Box, Text, Button, Link, Svg, list, snaps, workKeys, innerCols, isOpen, flip, S, Wide, Pill, IconPill, Dot, Mark, Col, Flex, T, Age, StatusCircle, stagesOf, PipeSummary, JobRow, Row, Folded, Card, Header, blocks } = cx
  const GROUP_DOT: Record<string, string> = { fix: '#ef6a5f', pipeline: '#4fc1c9', atlantis: '#a985f0', approval: '#e5a54b', ready: '#62c073', open: '#8a8a8a' }
  const GROUP_LABEL: Record<string, string> = { fix: 'Needs fixing', pipeline: 'Running', atlantis: 'Waiting for Atlantis apply', approval: 'Waiting for approval', ready: 'Ready to merge', open: 'Open' }
  const groups = MR_BUCKETS.map(b => ({ ...b, items: list.filter(t => mrBucket(snaps[keyOf(t)]) === b.id) })).filter(b => b.items.length)
  // Each MR stays in its own group; how recent it is shows on its row. The MRs the Work in progress card already
  // shows aren't listed again.
  const live = groups.filter(gr => gr.id !== 'done').map(gr => ({ ...gr, items: gr.items.filter(t => !workKeys.has(keyOf(t))) })).filter(gr => gr.items.length)
  const done = groups.find(gr => gr.id === 'done')
  // A merged request whose deploy Work in progress follows isn't listed again either.
  const closed = done && done.items.some(t => !workKeys.has(keyOf(t))) ? { ...done, items: done.items.filter(t => !workKeys.has(keyOf(t))) } : undefined
  if (!list.length) return
  // Requests on more than one forge: each repo row carries its forge's logo, in the repo icon's place and size
  // (the card's header then shows the plain request icon).
  const mixed = new Set(list.map(forgeOf)).size > 1
  const repoMark = (key: string, t: (typeof list)[number]) =>
    cx.ForgeMark(key, forgeById(forgeOf(t))?.mark ?? '', (mixed ? Mark(key, forgeById(forgeOf(t))?.mark ?? '') : null) ?? S(key, REPO_ICON, 14, 14, 'repository'))
  const repoForge = (key: string, t: (typeof list)[number]) => cx.Forge(key, forgeById(forgeOf(t))?.mark ?? '')
  const failing = live.find(gr => gr.id === 'fix')?.items.length ?? 0
  const rows: any[] = []
  const refCols = Math.max(...list.map(t => refOf(t).length)) + 1
  for (const gr of live) {
    rows.push(Row(`g-${gr.id}`, [Col(`g-${gr.id}-d`, 2, Dot(`g-${gr.id}-dot`, GROUP_DOT[gr.id] ?? '#8a8a8a')), T(`g-${gr.id}-l`, GROUP_LABEL[gr.id] ?? gr.title, { weight: 'semibold', color: 'inactive' }),
      ], { group: true }))
    // Within a group, MRs sit under their repo's row, as in Work in progress; repos in the order they first come.
    const order = [...new Set(gr.items.map(repoOf))]
    const items = [...gr.items].sort((a, b) => order.indexOf(repoOf(a)) - order.indexOf(repoOf(b)))
    for (const [ti, t] of items.entries()) {
      const k = keyOf(t)
      if (ti === 0 || repoOf(items[ti - 1]!) !== repoOf(t))
        rows.push(
          Row(`rp-${gr.id}-${k}`, [Col(`rp-${gr.id}-${k}-i`, 2, repoMark(`rp-${gr.id}-${k}-ic`, t)), T(`rp-${gr.id}-${k}-n`, repoOf(t), { weight: 'semibold' }), repoForge(`rp-${gr.id}-${k}-fw`, t)], { hover: false }),
        )
      else if (Svg)
        rows.push(
          <Box key={`hr-${k}`} paddingX={1}>
            {Wide(`hr-${k}-s`, ruleSvg(), 8, 'divider')}
          </Box>,
        )
      // A forge Hexa reads nothing from (Forgejo, Gitea without the session's forge MCP server) knows a request's title
      // and state from the session's own calls alone: no pills, no age, no "reading…". One read through that server does.
      const def = forgeById(forgeOf(t))
      const sn = snaps[k]
      const reads = !!def?.readable || (!!def?.mcpReads && (sn?.fetchedAt ?? 0) > 0)
      const rs = reads ? sn : undefined
      const bid = gr.id
      const url = sn?.url || prUrl(t)
      const ok = sn?.jobs.filter(j => j.status === 'success').length ?? 0
      // Up to three facts: what blocks it, approvals as the repo requires them, threads.
      const facts: any[] = []
      if (bid === 'fix' && sn?.pipelineStatus === 'failed') facts.push(Pill(`p-${k}-f`, 'failed', 'red'))
      else if (bid === 'pipeline') facts.push(Pill(`p-${k}-r`, `${ok} / ${sn?.jobs.length ?? 0}`, 'teal'))
      else if (bid === 'atlantis') facts.push(Pill(`p-${k}-a`, 'plan ready', 'purple'))
      const ap = sn?.approvals
      // Approvals and comments always show: amber while something is owed, green otherwise.
      // Required approvals count only eligible approvers: GitLab's approvals_left says how many remain.
      const apOwed = ap && ap.required > 0 && ap.left > 0
      const apText = apOwed ? `${Math.max(0, ap.required - ap.left)}/${ap.required}` : ''
      const apPill = !rs ? null : IconPill(`p-${k}-ap`, 'approve', apText, apOwed ? 'amber' : 'green')
      const ms = sn?.mergeStatus ?? ''
      const MERGE: Record<string, [string, string]> = { mergeable: ['mergeable', 'green'], conflict: ['conflict', 'red'], need_rebase: ['needs rebase', 'amber'], draft_status: ['draft', 'grey'], blocked_status: ['blocked', 'red'], requested_changes: ['changes requested', 'red'] }
      // Ready means mergeable and Waiting means not yet: say only what's out of the ordinary.
      const mp = ms === 'mergeable' || bid === 'ready' || bid === 'approval' ? (MERGE[ms] && ms !== 'mergeable' ? MERGE[ms] : null) : MERGE[ms] ?? null
      if (mp) facts.push(Pill(`p-${k}-m`, mp[0], mp[1]))
      const total = sn ? Math.max(sn.threadsTotal ?? 0, sn.threads.length) : 0
      const cmText = sn?.threads.length ? `${total - sn.threads.length}/${total}` : ''
      const cmPill = !rs ? null : IconPill(`p-${k}-t`, 'comment', cmText, cmText ? 'amber' : 'green')
      // Fixed slots so the icons line up in columns down the card; state pills sit left of them. A slot is never
      // narrower than its own pill (a count such as 10/12 is wider than the column), and in a narrow pane (a VS Code
      // panel of 42 cells) it is just its pill: the columns give way, no pill lies over another.
      const narrow = !cx.term && innerCols < 50
      const slot = (key: string, node: any, px: number) => (
        <Box key={key} width={narrow ? Math.ceil(px / 7.5) : Math.max(7, Math.ceil(px / 7.5))} flexShrink={0} flexDirection="row" justifyContent="flex-end">
          {node}
        </Box>
      )
      // Never read (its first read failed): no age, as nothing was ever read (0 would read as 1970).
      const age = rs && (rs.updatedAt || rs.fetchedAt) ? Age(`mr-${k}-age`, ago(rs.updatedAt || rs.fetchedAt)) : null
      // The age rides with the pills, so a narrow pane puts them on one line under the title; a block too wide even
      // there wraps inside itself rather than run past the edge.
      const pill = rs ? (
        <Box key={`p-${k}`} {...BOX.fixedRow} flexShrink={1} minWidth={0} flexWrap="wrap" rowGap={LOOK.air}>
          {facts}
          {slot(`p-${k}-s1`, apPill, iconPillSrc('approve', apText, 'amber').w)}
          {slot(`p-${k}-s2`, cmPill, iconPillSrc('comment', cmText, 'amber').w)}
          {age}
        </Box>
      ) : null
      // One line per MR; pressing its repo or title opens the pipeline and every job under it.
      const fresh = rs ? freshness(rs.fetchedAt, mrDue(rs), !!rs.error) : null
      // A request that could not be read shows a grey circle, never the last status as if it were current.
      const pst = fresh === 'failed' ? 'none' : sn?.jobs.length ? (ACTIVE.test(sn.pipelineStatus) && sn.pipelineStatus !== 'pending' ? 'running' : sn.pipelineStatus) : ''
      const open = isOpen(`mrjobs-${k}`)
      // in a narrow pane its pills and age go on a line under the title rather than past the edge
      rows.push(
        Row(`mr-${k}`, [
          Col(`mr-${k}-m`, 2, pst ? StatusCircle(`mr-${k}-pm`, pst) : S(`mr-${k}-pm`, MR_ICON('#a0a0a0'), 14, 14, 'merge request')),
          Col(`mr-${k}-r`, refCols, <Link key={`mr-${k}-l`} href={url} label={refOf(t)} />),
          <Box key={`mr-${k}-f${open ? 1 : 0}`} width={0} {...BOX.grow}>
            {sn?.jobs.length ? (
              <Button key={`mr-${k.replace(/[^A-Za-z0-9_-]/g, '_')}-tb`} plain hover={LOOK.noChip} onPress={flip(`mrjobs-${k}`)}>
                <Text>{clip(`${open ? '▾' : '▸'} ${sn.title || repoOf(t)}`, Math.max(12, innerCols - 8 - refCols - 24))}</Text>
              </Button>
            ) : (
              <Text key={`mr-${k}-t`} wrap="truncate-end">{sn?.title || repoOf(t)}</Text>
            )}
          </Box>,
          // Not read yet (just found, or put back from the transcript after a reload): say so, not a bare row.
          !reads ? null : !sn ? T(`mr-${k}-rd`, 'reading…', { size: 'footnote', color: 'subtle' }) : fresh === 'failed' ? (
            // A press hands Claude the error and where to look, to find out why.
            <Button key={`mr-${k}-un`} plain hover={LOOK.noChip} onPress={(p: any) => cx.act.ask(`mr-debug:${k}`, 'Why is it unavailable', mrDebugPrompt(sn!.url || url, sn!.error ?? ''))(p)}>
              <Text key={`mr-${k}-unt`} size="footnote" color="subtle">unavailable </Text>
              {cx.term ? cx.Press('why ›') : <Text key={`mr-${k}-why`} size="footnote">why ›</Text>}
            </Button>
          ) : fresh ? T(`mr-${k}-fr`, `read ${ago(sn!.fetchedAt)} ago`, { size: 'footnote', color: 'subtle' }) : pill,
          fresh ? age : null,
        ], { pad: 3, wrap: true }),
      )
      if (!sn) continue
      if (open && sn.jobs.length) {
        if (sn.branch) rows.push(Row(`ph-${k}-repo`, [Col(`ph-${k}-ri`, 2, null), T(`ph-${k}-rt`, `${sn.branch}${sn.target ? ` → ${sn.target}` : ''}`, { size: 'footnote', color: 'subtle' })], { hover: false, pad: 5 }))
        rows.push(
          Row(`ph-${k}`, [
            Col(`ph-${k}-i`, 2, StatusCircle(`ph-${k}-ic`, pst)),
            Col(`ph-${k}-r`, 8, <Link key={`ph-${k}-l`} href={sn.pipelineUrl || url} label="pipeline" />),
            Flex(`ph-${k}-f`, PipeSummary(`ph-${k}-s`, sn.jobs)),
          ], { pad: 5 }),
        )
        for (const st of stagesOf(sn.jobs)) {
          rows.push(Row(`jl-${k}-${st.name}`, [Col(`jl-${k}-${st.name}-i`, 2, null), T(`jl-${k}-${st.name}-t`, st.name, { size: 'footnote', weight: 'semibold', color: 'subtle' })], { hover: false, pad: 7 }))
          st.jobs.forEach((j, i) => rows.push(JobRow(`jr-${k}-${st.name}-${i}`, j, false, 7)))
        }
      }
      if (bid === 'atlantis' && sn.atlantis) {
        const a = sn.atlantis
        const risk = a.risk.match(/low|medium|high/i)?.[0]?.toLowerCase() ?? ''
        rows.push(
          Row(`pl-${k}`, [
            Col(`pl-${k}-i`, 2, S(`pl-${k}-ic`, PLAN_ICON, 14, 14, 'plan')),
            Col(`pl-${k}-r`, 8, <Link key={`pl-${k}-l`} href={url} label="plan" />),
            Flex(`pl-${k}-f`, [
              T(`pl-${k}-s`, a.status, { color: 'inactive' }),
              <Text key={`pl-${k}-c`} size="footnote" mono>
                <Text color="success">+{a.add}</Text> <Text color="warning">~{a.change}</Text> <Text color={a.destroy ? 'error' : 'subtle'}>−{a.destroy}</Text>
              </Text>,
            ]),
            risk ? Pill(`pl-${k}-p`, risk, risk === 'low' ? 'green' : risk === 'medium' ? 'amber' : 'red') : null,
          ], { pad: 5 }),
        )
      }
    }
  }
  if (closed) {
    // Under their repos too, each with its title.
    const sortedClosed = [...closed.items].sort((x, y) => x.project.localeCompare(y.project))
    rows.push(...Folded('closed', `Merged / closed · ${closed.items.length}`, 'mr-closed', () => sortedClosed.flatMap((t, ci) => {
      const k = keyOf(t)
      const sn = snaps[k]
      return [
        !ci || sortedClosed[ci - 1]!.project !== t.project ? Row(`clr-${k}`, [Col(`clr-${k}-i`, 2, repoMark(`clr-${k}-ic`, t)), T(`clr-${k}-n`, repoOf(t), { weight: 'semibold', color: 'inactive' }), repoForge(`clr-${k}-fw`, t)], { hover: false }) : null,
        Row(`cl-${k}`, [
          Col(`cl-${k}-m`, 2, S(`cl-${k}-mk`, MR_ICON(sn?.state === 'closed' ? '#8a8a8a' : '#a985f0'), 14, 14, 'merge request')),
          Col(`cl-${k}-r`, 8, <Link key={`cl-${k}-l`} href={sn?.url || prUrl(t)} label={refOf(t)} />),
          Flex(`cl-${k}-f`, T(`cl-${k}-t`, sn?.title ?? '', { color: 'subtle' })),
          Pill(`cl-${k}-p`, sn?.state === 'closed' ? 'closed' : 'merged', 'grey'),
        ], { pad: 3 }),
      ]
    })))
  }
  const openCount = live.reduce((n, gr) => n + gr.items.length, 0)
  const above = [...workKeys].filter(k => snaps[k]?.state === 'opened').length
  // Expand all: every listed request with jobs, once there are two.
  const foldKeys = live.flatMap(gr => gr.items).filter(t => snaps[keyOf(t)]?.jobs.length).map(t => `mrjobs-${keyOf(t)}`)
  const allOpen = foldKeys.every(id => isOpen(id))
  blocks.push([Card('c-mr', rows, Header('h-mr', Mark('h-mr-m', !mixed ? forgeById(forgeOf(list[0]!))?.mark ?? '' : '') ?? S('h-mr-g', MR_ICON('#a0a0a0'), 14, 14, 'merge requests'), 'Merge requests', [
      failing ? Pill('h-mr-f', `${failing} failing`, 'red') : null,
      T('h-mr-c', above ? `${openCount + above} open · ${above} shown above` : `${openCount} open`, { size: 'footnote', color: 'subtle' }),
      foldKeys.length < 2 ? null : (
        <Button key="h-mr-all" variant="secondary" onPress={cx.act.setFolds(Object.fromEntries(foldKeys.map(id => [id, !allOpen])))}>
          <Text size="footnote">{allOpen ? 'Collapse all' : 'Expand all'}</Text>
        </Button>
      ),
    ]))])
}
