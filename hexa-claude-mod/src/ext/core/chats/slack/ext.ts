import { svg } from '../../../logo'
import type { Ext } from '../../../types'

// Slack: the threads the session reads or writes through the Slack MCP (a thread, not a whole channel). A thread's
// title and channel are read in threads.ts (`enrichSlack`).
export const slack: Ext = {
  id: 'slack',
  label: 'Slack',
  server: /slack/i,
  shared: true,
  uses: /slack/i,
  connector: { name: 'Slack MCP', sign: /__slack_read_channel$/ },
  service: /slack/i,
  serviceKinds: ['Slack'],
  keepFromService: url => /\/p\d{10}|thread_ts=/.test(url),
  link: (u, parts) => {
    if (!u.hostname.endsWith('slack.com')) return null
    const ch = parts[1] ?? ''
    const ts = parts[2]?.replace(/^p(\d{10})(\d+)/, '$1.$2')
    const when = ts ? new Date(Number(ts.split('.')[0]) * 1000).toISOString().slice(0, 16).replace('T', ' ') : ''
    // A direct message's id (D…) names no one: it reads as a direct message, not as a channel called D04….
    if (/^D[A-Z0-9]{6,}$/.test(ch)) return { kind: 'Slack', label: `Direct message${when ? ' · ' + when : ''}` }
    return { kind: 'Slack', label: `#${ch}${when ? ' · thread ' + when : ''}` }
  },
  mcpBadge: tool => (/^mcp__.*slack/i.test(tool) ? 'Slack' : undefined),
  logos: { Slack: svg('<rect x="8.5" y="1.5" width="3.6" height="9" rx="1.8" fill="#36C5F0"/><rect x="1.5" y="8.5" width="7" height="3.6" rx="1.8" fill="#36C5F0"/><rect x="13.5" y="8.5" width="9" height="3.6" rx="1.8" fill="#2EB67D"/><rect x="13.5" y="1.5" width="3.6" height="7" rx="1.8" fill="#2EB67D"/><rect x="11.9" y="13.5" width="3.6" height="9" rx="1.8" fill="#ECB22E"/><rect x="15.5" y="11.9" width="7" height="3.6" rx="1.8" fill="#ECB22E"/><rect x="1.5" y="11.9" width="9" height="3.6" rx="1.8" fill="#E01E5A"/><rect x="6.9" y="15.5" width="3.6" height="7" rx="1.8" fill="#E01E5A"/>') },
}
