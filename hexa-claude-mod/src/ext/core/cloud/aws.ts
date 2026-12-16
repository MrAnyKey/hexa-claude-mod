import { mayHoldScript, shellSteps } from '../../../shared/shell'
import { svg } from '../../logo'
import type { Ext } from '../../types'

// AWS: the CLI's writes and deletes, console links, its MCP. The prod context (the latest profile, its role, the
// 30-minute lapse) is kept in prod.ts from `awsProfilesIn`.
export const aws: Ext = {
  id: 'aws',
  uses: /aws/i,
  connector: { name: 'AWS MCP', sign: /aws/i },
  serviceKinds: ['AWS'],
  link: (u, parts) => {
    if (!/(^|\.)aws\.amazon\.com$|awsapps\.com$/.test(u.hostname)) return null
    // The access portal's sign-in to an account (`/start/#/console?account_id=…&role_name=…`) names the role and the
    // account, not its address.
    if (/awsapps\.com$/.test(u.hostname)) {
      const q = new URLSearchParams(u.hash.replace(/^#\/?[^?]*\??/, ''))
      const acct = q.get('account_id') ?? ''
      const role = q.get('role_name') ?? ''
      return { kind: 'AWS', label: acct || role ? ['console', role, acct].filter(Boolean).join(' · ') : 'access portal' }
    }
    const region = u.searchParams.get('region') ?? ''
    return { kind: 'AWS', label: `${parts[0] ?? u.hostname}${region ? ' · ' + region : ''}${u.hash ? ' ' + u.hash.slice(1, 40) : ''}` }
  },
  shellBadge: steps => (steps.some(s => /^(aws|aws-vault|sam|cdk)$/.test(s.prog)) ? 'AWS' : undefined),
  risk: (prog, { a, sub, red, amber }) => {
    if (prog !== 'aws') return null
    const op = a.filter(w => !w.startsWith('-'))[1] ?? ''
    const has = (...f: string[]) => a.some(w => f.includes(w))
    if (/^(delete|terminate|remove|deregister|purge)/.test(op) || (sub === 's3' && op === 'rm' && has('--recursive')) || (sub === 's3' && op === 'rb')) return red(`aws ${sub} ${op}`)
    if (/^(put|update|create|modify|attach|detach|start|stop|reboot|run|invoke|tag|untag|set|enable|disable|import|restore|cp|mv|sync)/.test(op)) return amber(`aws ${sub} ${op}`)
    return null
  },
  logos: { AWS: svg('<path d="M3 15.5c5 3.2 13 3.2 18 0" stroke="#FF9900" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="m17.8 14.2 3.4 1.1-1 3.2" stroke="#FF9900" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/><text x="12" y="12.5" font-size="8.5" font-family="Arial,Helvetica,sans-serif" font-weight="700" text-anchor="middle" fill="#8A8F98">aws</text>') },
}

// The AWS profiles a command really uses: set for the step (`AWS_PROFILE=x cmd`, `export AWS_PROFILE=x`,
// `$env:AWS_PROFILE = 'x'`) or passed to the AWS CLI (`aws … --profile x`, `aws-vault exec x`, granted's
// `assume x`). A grep, an echo or a file written through a heredoc that merely names one is not use.
export function awsProfilesIn(command: string): string[] {
  if (mayHoldScript(command)) return []
  const found: string[] = []
  for (const { words, prog, env, text } of shellSteps(command)) {
    const exported = prog === 'export' ? words.slice(1).find(w => w.startsWith('AWS_PROFILE='))?.slice(12) : undefined
    const set = exported ?? /^\$env:AWS_PROFILE\s*=\s*["']?([\w./@-]+)/.exec(text)?.[1]
    if (set) {
      found.push(set)
      continue
    }
    if (env.AWS_PROFILE) found.push(env.AWS_PROFILE)
    if (prog === 'aws-vault' && words[1] === 'exec' && words[2]) found.push(words[2])
    else if (prog === 'assume' && words[1] && !words[1].startsWith('-')) found.push(words[1])
    else if (/^(aws|sam|cdk)$/.test(prog)) {
      const k = words.indexOf('--profile')
      const flag = k >= 0 ? words[k + 1] : words.find(w => w.startsWith('--profile='))?.slice(10)
      if (flag) found.push(flag)
    }
  }
  return found
}

// A profile named `account/id/role`.
export const splitProfile = (name: string) => {
  const [account, id, role] = name.split('/')
  return { account: account ?? name, id: id ?? '', role: role ?? '' }
}

// A role is taken to write unless its name says it reads; a profile without a role part (`prod`, `prod-admin`) is
// judged by its whole name, so a bare prod profile warns as write rather than under-warn.
export const isWriteRole = (role: string, name = '') => !/ReadOnly|ViewOnly|Read|Audit/i.test(role || name)
