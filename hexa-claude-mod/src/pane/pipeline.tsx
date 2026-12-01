import type { MrJob, SpCommitPipe } from '../../types'
import { ACTIVE } from '../shared/constants'
import { forgeOf, keyOf, refOf } from '../ext/core/git/refs'
import { forgeById } from '../ext/core/git/forges'
import { G_COMMIT, REPO_ICON, ago } from '../ui/draw'
import type { Cx } from './context'
import { MR_ICON, PIPE_ICON, jobState } from './icons'
import { BOX, LOOK } from './ui'

const attention = (j: MrJob) => j.status === 'failed' || ACTIVE.test(j.status) || j.status === 'manual'

// Work in progress: the agent's last commit, then what blocks each open MR and how to clear it.
export function pipelineCard(cx: Cx) {
  const { Box, Text, Link, snaps, work, S, Forge, ForgeMark, Pill, Col, Flex, T, Age, StatusCircle, stagesOf, PipeSummary, StatusRow, JobRow, Row, Card, Header, blocks } = cx
  const BLOCK: Record<string, [string, string, string]> = {
    conflict: ['Merge conflict', 'rebase onto the target branch and resolve the conflicts', 'red'],
    need_rebase: ['Behind the target branch', 'rebase the branch', 'amber'],
    ci_must_pass: ['Pipeline must pass', 'fix the failing job first', 'red'],
    ci_still_running: ['Pipeline still running', 'wait for it to finish', 'teal'],
    draft_status: ['Draft', 'mark it as ready', 'grey'],
    blocked_status: ['Blocked by another MR', 'merge the MR it depends on first', 'red'],
    requested_changes: ['Changes requested', 'address the review and re-request it', 'red'],
    jira_association_missing: ['No Jira key', 'add the ticket key to the title', 'amber'],
    not_approved: ['Needs approval', 'ask a reviewer', 'amber'],
    discussions_not_resolved: ['Open threads', 'reply and resolve them', 'amber'],
  }
  const TONE_ST: Record<string, string> = { red: 'failed', amber: 'warning', green: 'success', purple: 'planned', teal: 'running', grey: 'pending' }
  const issue = (key: string, tone: string, ref: any, title: string, how: string, right?: any, cause?: string) =>
    StatusRow(key, TONE_ST[tone] ?? 'none', title, cause ? Pill(`${key}-cp`, cause, tone) : null, how, [right ?? null, ref ?? null], { pad: 5 })
  // Every job as one circle in a row, stages set apart; the name, stage and state show on hover.
  const JobStrip = (key: string, jobs: MrJob[]) => (
    <Box key={key} flexDirection="row" flexWrap="wrap" alignItems="center" columnGap={1} flexShrink={1} minWidth={0}>
      {stagesOf(jobs).flatMap((st, si) => [
        si ? <Text key={`${key}-s${si}`} size="footnote" color="#4a4a4a">│</Text> : null,
        ...st.jobs.map((j, ji) => (
          <Box key={`${key}-${si}-${ji}`} position="relative" flexShrink={0}>
            {StatusCircle(`${key}-${si}-${ji}-c`, jobState(j))}
            <Box position="absolute" top={-1} left={2} display="none" hover={{ display: 'flex' }} backgroundColor={LOOK.raised} paddingX={1}>
              <Text size="footnote" wrap="truncate-end" color={LOOK.tipText}>{`${j.name} · ${st.name} · ${jobState(j)}`}</Text>
            </Box>
          </Box>
        )),
      ])}
    </Box>
  )
  const rows: any[] = []
  let problems = 0
  let answerN = 0
  let waitN = 0
  // Items of one repo sit under one repo row, repos in the order their newest item comes.
  const projectOf = (w: (typeof work)[number]) => (w.commit ?? w.mr)!.project
  const items = [...new Set(work.map(projectOf))].flatMap(p => work.filter(w => projectOf(w) === p))
  items.forEach((w, wi) => {
    const x = `w${wi}`
    const cpReal = w.commit ?? null
    const mrT = w.mr
    const sn = mrT ? snaps[keyOf(mrT)] : undefined
    const fromMr = !cpReal ? sn : undefined
    // A merged request shows the pipeline its merge started on the target branch (the deploy), not its own.
    const post = fromMr?.state === 'merged' ? fromMr.post : undefined
    const cpv: SpCommitPipe | null = cpReal ?? (fromMr && mrT ? (post ? { host: mrT.host, project: mrT.project, sha: post.sha, branch: post.ref, at: post.updatedAt, title: fromMr.title, url: fromMr.url, status: post.status, pipelineUrl: post.url, jobs: post.jobs, fetchedAt: fromMr.fetchedAt } : { host: mrT.host, project: mrT.project, sha: '', branch: fromMr.branch ?? '', at: fromMr.updatedAt, title: fromMr.title, url: fromMr.url, status: fromMr.pipelineStatus, pipelineUrl: fromMr.pipelineUrl, jobs: fromMr.jobs, fetchedAt: fromMr.fetchedAt }) : null)
    if (!cpv) return
    // The first item of a repo names it; the rest of that repo's items follow under the same row.
    const firstOfRepo = !wi || projectOf(items[wi - 1]!) !== cpv.project
    if (wi && firstOfRepo) rows.push(<Box key={`${x}-gap`} {...BOX.gap} />)
    const target = sn?.target
    const forge = forgeById(forgeOf(cpv))?.mark ?? ''
    if (firstOfRepo)
      rows.push(
        Row(`${x}-repo`, [
          Col(`${x}-repo-i`, 2, ForgeMark(`${x}-repo-fg`, forge, S(`${x}-repo-ic`, REPO_ICON, 14, 14, 'repository'))),
          T(`${x}-repo-n`, cpv.project.split('/').pop() ?? cpv.project, { weight: 'semibold' }),
          Forge(`${x}-repo-fw`, forge),
          cpv.branch ? Flex(`${x}-repo-b`, T(`${x}-repo-bt`, `${cpv.branch}${target && !/^(main|master)$/.test(target) ? ` → ${target}` : ''}`, { size: 'footnote', color: 'subtle' })) : null,
        ], { hover: false, pad: 1 }),
      )
    // A second item of the same repo carries its own branch on its title line.
    const ownBranch = !firstOfRepo && cpv.branch ? ` · ${cpv.branch}` : ''
    rows.push(
      Row(`${x}-cp`, [
        Col(`${x}-cp-m`, 2, cpReal ? S(`${x}-cp-i`, G_COMMIT, 14, 14, 'commit') : S(`${x}-cp-i`, MR_ICON(post ? '#a985f0' : '#a0a0a0'), 14, 14, post ? 'merged request' : 'merge request')),
        Col(`${x}-cp-r`, cpReal || !cpv.url ? 8 : refOf(mrT!).length + 1, cpv.url ? <Link key={`${x}-cp-l`} href={cpv.url} label={cpReal ? cpv.sha : refOf(mrT!)} /> : T(`${x}-cp-rt`, cpv.sha, { mono: true, size: 'footnote', color: 'subtle' })),
        <Box key={`${x}-cp-f`} {...BOX.growCol}>
          <Text color="inactive" wrap="truncate-end">{`${cpv.title || cpv.project.split('/').pop() || ''}${ownBranch}`}</Text>
          {cpReal && mrT && sn ? (
            <Box key={`${x}-cp-mr`} flexDirection="row" columnGap={1} minWidth={0}>
              <Text size="footnote" color="subtle">in</Text>
              <Link key={`${x}-cp-mr-l`} href={sn.url} label={refOf(mrT)} />
              <Box key={`${x}-cp-mr-t`} {...BOX.shrink}>
                <Text size="footnote" color="subtle" wrap="truncate-end">{`· ${sn.title}`}</Text>
              </Box>
            </Box>
          ) : null}
        </Box>,
        post ? Pill(`${x}-cp-mg`, 'merged', 'purple') : null,
        cpv.at ? Age(`${x}-cp-a`, ago(cpv.at)) : null,
      ], { pad: 3, top: cx.term }),
    )
    if (cpv.jobs.length || cpv.pipelineUrl)
      rows.push(
        Row(`${x}-cpp-row`, [
          Col(`${x}-cpp-i`, 2, StatusCircle(`${x}-cpp-c`, ACTIVE.test(cpv.status) && cpv.status !== 'pending' ? 'running' : cpv.status)),
          Col(`${x}-cpp-r`, post ? Math.min(16, post.ref.length + 2) : 8, cpv.pipelineUrl ? <Link key={`${x}-cpp-l`} href={cpv.pipelineUrl} label={post ? post.ref || 'deploy' : 'pipeline'} /> : T(`${x}-cpp-t`, 'pipeline', { color: 'subtle' })),
          JobStrip(`${x}-cpp-js`, cpv.jobs),
          <Box key={`${x}-cpp-sp`} {...BOX.spacer} />,
          PipeSummary(`${x}-cpp-s`, cpv.jobs),
        ], { pad: 5 }),
      )
    // Only the jobs that need a look get a row of their own: failed (with why), manual, running.
    cpv.jobs.forEach((j: MrJob, i: number) => {
      if (j.status === 'failed' && !j.allowFailure) problems++
      else if (j.status === 'manual') waitN++
      if (attention(j)) rows.push(JobRow(`jr-${x}-${i}`, j, true, 7))
    })
    if (cpv.error) rows.push(issue(`${x}-cp-err`, 'grey', null, 'Could not read the pipeline', cpv.error))
    // The MR this work goes to (nothing left to do once merged): why it can't merge yet, and what to do.
    if (!sn || post) return
    // Terraform repos: where Atlantis is, and what it found.
    const a = sn.atlantis
    const planRef = <Link key={`${x}-cpf-a-l`} href={sn.url} label="atlantis" />
    const risk = a?.risk ? Pill(`${x}-cpf-a-r`, a.risk.replace(/[^\w ]/g, '').trim().toLowerCase(), /high/i.test(a.risk) ? 'red' : /medium/i.test(a.risk) ? 'amber' : 'green') : undefined
    if (a?.status === 'failed') problems++
    const plan =
      a?.status === 'failed' ? issue(`${x}-cpf-a`, 'red', planRef, 'Atlantis', a.note ? `${a.note} · fix and push again` : 'open the Atlantis comment for the error, fix, push again', undefined, 'plan failed')
      : a?.status === 'planned' ? issue(`${x}-cpf-a`, a.destroy ? 'red' : 'purple', planRef, `Atlantis +${a.add} ~${a.change} −${a.destroy}`, a.destroy ? 'destroys resources · check the plan before anyone applies' : 'review the plan · comment `atlantis apply` after approval', risk, a.destroy ? 'destroys' : 'planned')
      : a?.status === 'no changes' ? issue(`${x}-cpf-a`, 'green', planRef, 'Atlantis', 'plan shows no changes', undefined, 'no changes')
      : a?.status === 'applied' ? issue(`${x}-cpf-a`, 'green', planRef, `Atlantis +${a.add} ~${a.change} −${a.destroy}`, 'applied · merge the MR', undefined, 'applied')
      : null
    if (plan) rows.push(plan)
    if (sn.threads.length) {
      answerN++
      rows.push(issue(`${x}-cpf-t`, 'amber', <Link key={`${x}-cpf-t-l`} href={sn.threads[0]!.url} label="thread" />, sn.threads.map(th => th.author).slice(0, 2).join(', '), sn.threads.every(th => th.replied) ? 'replied · resolve the thread' : 'reply and resolve', undefined, `comments ${Math.max(sn.threadsTotal ?? 0, sn.threads.length) - sn.threads.length}/${Math.max(sn.threadsTotal ?? 0, sn.threads.length)}`))
    }
    const b = BLOCK[sn.mergeStatus]
    if (b && sn.mergeStatus !== 'discussions_not_resolved' && !(sn.mergeStatus === 'ci_must_pass' && cpv.jobs.some(j => j.status === 'failed' && !j.allowFailure))) {
      const left = sn.approvals?.left ?? 1
      const how = sn.mergeStatus === 'not_approved' ? `${left > 1 ? `${left} approvals · ` : ''}${sn.reviewers?.length ? `reviewer ${sn.reviewers.slice(0, 2).join(', ')}` : 'no reviewer assigned'}` : b[1]
      if (b[2] === 'red') problems++
      else waitN++
      rows.push(issue(`${x}-cpf-m`, b[2], null, 'Merge', how, undefined, b[0].toLowerCase()))
    } else if (sn.mergeStatus === 'mergeable') {
      rows.push(issue(`${x}-cpf-m`, 'green', null, 'Merge', 'ready to merge', undefined, 'mergeable'))
    }
  })
  if (!rows.length) return
  blocks.push([
    Card(
      'c-pipe',
      rows,
      Header('h-pipe', S('h-pipe-m', PIPE_ICON('#a0a0a0'), 14, 14, 'pipeline'), 'Work in progress', [
        problems ? Pill('h-pipe-n', `${problems} to fix`, 'red') : null,
        answerN ? Pill('h-pipe-a', `${answerN} to answer`, 'amber') : null,
        waitN ? T('h-pipe-w', `${waitN} waiting`, { size: 'footnote', color: 'subtle' }) : null,
      ]),
    ),
  ])
}
