import type { AwsUse, SpAccess } from '../../types'
import { isProdName } from '../shared/constants'
import { readAccess, readAwsProfiles, readUsed, updateAwsProfiles, updateUsed } from '../engine/state'
import { awsProfilesIn, isWriteRole, splitProfile } from '../ext/core/cloud/aws'
import { KUBE_USE } from '../ext/core/cloud/kube'
import { mayHoldScript, shellSteps } from '../shared/shell'

export async function prodNow($: any) {
  const [acc, aws, u] = await Promise.all([readAccess($), readAwsProfiles($), readUsed($)])
  const prod = prodInfo(acc, aws, kubeLately(u))
  const latest = aws[0] ? splitProfile(aws[0].name) : null
  // A team-prefixed role reads as its permission: "AcmeTeamAdminAccess" → "Admin".
  const role = latest ? latest.role.replace(/^[A-Z][A-Za-z]*Team(?=[A-Z])/, '').replace(/Access$/, '') || latest.role : ''
  return prod ? { isWrite: prod.isWrite, where: [latest?.account ?? prod.title, role].filter(Boolean).join(' · ') } : null
}

export function noteUsage($: any, command: string) {
  // A file written through a heredoc runs nothing it names; quoted text (a regex, a message) is no command either.
  // Only a command that runs the tool: the program of a pipeline step, after any VAR=value prefixes. A grep for
  // "kubectl" is not kube use.
  if (mayHoldScript(command) || !shellSteps(command).some(s => KUBE_USE.test(s.prog))) return Promise.resolve()
  const now = Date.now()
  return updateUsed($, u => ({ ...u, kube: now }))
}

export { awsProfilesIn, isWriteRole, splitProfile }

export function noteAwsProfiles($: any, command: string) {
  const found = awsProfilesIn(command)
  if (!found.length) return Promise.resolve()
  const now = Date.now()
  // Most recent first, each with when it was last used: a profile in use keeps the prod warning up.
  return updateAwsProfiles($, list => {
    const latest = found[found.length - 1]!
    return [{ name: latest, at: now }, ...list.filter(x => x.name !== latest)].slice(0, 8)
  })
}

// Production is the latest AWS profile used, or the current kube context.
// A prod role counts while it is in use: 30 minutes without an AWS command and it lapses.
export const PROD_IDLE_MS = 30 * 60_000
// kube counts for PROD_IDLE_MS after the session last ran it, as an AWS role does.
export const kubeLately = (u: Record<string, number>) => !!u.kube && Date.now() - u.kube < PROD_IDLE_MS

export function prodInfo(acc: SpAccess[], aws: AwsUse[], usedKube: boolean): { title: string; isWrite: boolean } | null {
  const latest = aws[0]
  const p = latest ? splitProfile(latest.name) : null
  const awsProd = !!p && isProdName(p.account) && Date.now() - (latest?.at ?? 0) < PROD_IDLE_MS
  const kube = usedKube ? acc.find(a => a.name === 'kube') : undefined
  const kubeProd = !!kube?.isProd
  if (!awsProd && !kubeProd) return null
  if (awsProd && p) return { title: p.account, isWrite: isWriteRole(p.role, latest!.name) || kubeProd }
  return { title: kube!.detail, isWrite: true }
}
