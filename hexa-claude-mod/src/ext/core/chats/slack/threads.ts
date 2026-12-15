import { mcpText, serverOf } from '../../../../shared/text'
import { updateLinks } from '../../../../engine/state'
import { readerOf } from '../../../../engine/exec'

// The Slack MCP's tools Hexa reads with, and no other.
const SLACK_READS = ['slack_read_thread', 'slack_read_channel'] as const

// Slack's threads: a link to one reads as its first line, its author and its channel, through the Slack MCP.
export async function enrichSlack($: any, url: string) {
  const u = new URL(url)
  const channel = u.pathname.split('/')[2] ?? ''
  const raw = u.searchParams.get('thread_ts') ?? u.pathname.split('/')[3]?.replace(/^p(\d{10})(\d+)$/, '$1.$2') ?? ''
  const server = serverOf(await $.tool.list(), 'slack_read_thread')
  if (!server || !channel || !raw) return
  const res = await readerOf($, { mcp: SLACK_READS }).mcp(server, 'slack_read_thread', { channel_id: channel, message_ts: raw, limit: 1, response_format: 'concise' })
  if (res.isError) return
  const text = mcpText(res)
  const body = JSON.parse(text)?.messages ?? text
  // `THREAD: [author]` names who started the thread; the thread's own first message, when the answer carries it,
  // sits before the first reply (`> name:` lines). A reply is never taken for the thread's title.
  const lines = String(body).split('\n')
  const author = String(body).match(/THREAD:\s*\[([^<\]]+)/)?.[1]?.trim() ?? ''
  const head = lines.findIndex((l: string) => /THREAD:/.test(l))
  const firstReply = lines.findIndex((l: string, k: number) => k > head && /^>/.test(l))
  const root = lines
    .slice(head + 1, firstReply < 0 ? undefined : firstReply)
    .map((l: string) => l.trim())
    .filter(Boolean)
    .join(' ')
  const clean = root
    .replace(/<[^|>]+\|([^>]+)>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/:[\w+-]+:/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean && !author) return
  // The channel's name leads, when Slack gives it (`#name`), so the row says where the thread is.
  const chan = /^D[A-Z0-9]{6,}$/.test(channel) ? '' : await slackChannelName($, server, channel).catch(() => '')
  const what = clean ? clean.slice(0, 90) : `Thread by ${author}`
  const label = chan ? `#${chan} · ${what}` : what
  await updateLinks($, list => list.map(l => (l.url === url ? { ...l, label, sub: author } : l)))
}

// A channel's name from its id, read once per load: the Slack MCP's channel read names it (`#name`, or a
// `name` field), else ''.
const CHANNELS = new Map<string, string>()
export function channelNameIn(text: string): string {
  return (/"(?:channel_name|name)"\s*:\s*"#?([\w.-]{1,80})"/.exec(text)?.[1] ?? /(?:^|[\s[(])#([a-z0-9][\w.-]{1,79})\b/.exec(text)?.[1] ?? '').trim()
}
async function slackChannelName($: any, server: string, channel: string): Promise<string> {
  if (CHANNELS.has(channel)) return CHANNELS.get(channel)!
  const res = await readerOf($, { mcp: SLACK_READS }).mcp(server, 'slack_read_channel', { channel_id: channel, limit: 1, response_format: 'concise' })
  const name = res?.isError ? '' : channelNameIn(mcpText(res))
  CHANNELS.set(channel, name)
  return name
}
