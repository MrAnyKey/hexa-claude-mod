import { mcpText, serverOf } from '../../../../shared/text'
import { updateLinks } from '../../../../engine/state'
import { readerOf } from '../../../../engine/exec'

// The Slack MCP's tools Hexa reads with, and no other.
const SLACK_READS = ['slack_read_thread', 'slack_read_channel', 'slack_read_user_profile'] as const

const isDm = (channel: string) => /^D[A-Z0-9]{6,}$/.test(channel)

// What a thread read says: where it is, who started it and its first words. The Slack MCP answers in this shape:
//   Channel: #name (C…)                      or  Channel: Group DM (C…)
//   Participants: Name (ID: U…), Name (ID: U…)   (a group DM only)
//   === THREAD PARENT MESSAGE ===
//   From: Name <address> (U…)
//   Time: … / Message TS: …
//   > the message, line by line
//   > Reactions: …
//   No thread messsages                      (its own words when nobody replied: never a title)
// A direct message (D…) has no Channel or Participants line.
export type SlackThread = { channel: string; group: boolean; people: { id: string; name: string }[]; author: string; authorId: string; text: string }

export function parseSlackThread(raw: string): SlackThread {
  let body = raw
  try {
    const j = JSON.parse(raw)
    if (typeof j?.messages === 'string') body = j.messages
  } catch {}
  const head = /^Channel:\s*(.+?)\s*\((?:[CDG][A-Z0-9]+)\)\s*$/m.exec(body)?.[1] ?? ''
  const channel = /^#([\w.-]+)$/.exec(head)?.[1] ?? ''
  const group = /^Group DM$/i.test(head)
  const plist = /^Participants:\s*(.+)$/m.exec(body)?.[1] ?? ''
  const people = [...plist.matchAll(/\s*([^,(]+?)\s*\(ID:\s*(U[A-Z0-9]+)\)/g)].map(m => ({ name: m[1]!.trim(), id: m[2]! }))
  const parent = body.split(/^=== THREAD PARENT MESSAGE ===\s*$/m)[1] ?? ''
  const from = /^From:\s*([^<(\n]+?)\s*(?:<[^>\n]*>)?\s*(?:\((U[A-Z0-9]+)\))?\s*$/m.exec(parent)
  const lines: string[] = []
  for (const l of parent.split('\n').slice(1)) {
    if (/^(From|Time|Message TS):/.test(l)) continue
    if (!/^>/.test(l)) {
      if (lines.length) break
      continue
    }
    const t = l.replace(/^>\s?/, '')
    if (/^Reactions:|^Files?:/.test(t)) continue
    lines.push(t)
  }
  return { channel, group, people, author: from?.[1]?.trim() ?? '', authorId: from?.[2] ?? '', text: slackPlain(lines.join(' ')) }
}

// Slack's markup as plain words: a link reads as its text, a mention as @Name, a channel as #name; a bare link,
// emoji codes, bold, code and strike marks are dropped.
export function slackPlain(s: string): string {
  return s
    .replace(/<@[A-Z0-9]+\|([^>]+)>/g, '@$1')
    .replace(/<#[A-Z0-9]+\|([^>]+)>/g, '#$1')
    .replace(/<![^>|]+\|([^>]+)>/g, '$1')
    .replace(/<[^>|]+\|([^>]+)>/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/:[\w+-]+:/g, '')
    .replace(/[*`~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const first = (name: string) => name.split(/\s+/)[0] ?? name
const hhmm = (ts: string) => {
  const d = new Date(Number(ts.split('.')[0]) * 1000)
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// A row's words: where the thread is, then what it says. Where: `#channel`; for a direct message the other person
// (known only when they wrote the first message); for a group DM its people other than me, by first name. What: the
// first message's words, or its time when they could not be read.
export function slackRowLabel(t: SlackThread, o: { channelId: string; ts: string; meId: string; channelName?: string }): string {
  const others = t.people.filter(p => p.id !== o.meId)
  let where: string
  if (isDm(o.channelId)) where = o.meId && t.authorId && t.authorId !== o.meId ? t.author : 'Direct message'
  else if (t.group || others.length) {
    const names = others.map(p => (others.length > 1 ? first(p.name) : p.name))
    where = names.length ? (names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ')) : 'Group message'
  } else {
    const name = t.channel || o.channelName || ''
    where = name ? `#${name}` : `#${o.channelId}`
  }
  const what = t.text ? t.text.slice(0, 90) : hhmm(o.ts)
  return what ? `${where} · ${what}` : where
}

// Slack's threads: a link to one reads as where it is and its first words, through the Slack MCP.
export async function enrichSlack($: any, url: string) {
  const u = new URL(url)
  const channel = u.pathname.split('/')[2] ?? ''
  const ts = u.searchParams.get('thread_ts') ?? u.pathname.split('/')[3]?.replace(/^p(\d{10})(\d+)$/, '$1.$2') ?? ''
  const server = serverOf(await $.tool.list(), 'slack_read_thread')
  if (!server || !channel || !ts) return
  const read = readerOf($, { mcp: SLACK_READS })
  const res = await read.mcp(server, 'slack_read_thread', { channel_id: channel, message_ts: ts })
  if (res.isError) return
  const t = parseSlackThread(mcpText(res))
  const meId = isDm(channel) || t.people.length ? await slackMe($, server).catch(() => '') : ''
  const seen = isDm(channel) || t.channel || t.group ? null : await slackChannelName($, server, channel).catch(() => null)
  if (seen?.group) t.group = true
  const label = slackRowLabel(t, { channelId: channel, ts, meId, channelName: seen?.name ?? '' })
  await updateLinks($, list => list.map(l => (l.url === url ? { ...l, label, ...(t.author ? { sub: t.author } : {}) } : l)))
}

// A channel's name from its id, read once per load: the Slack MCP's channel read names it (`Channel: #name`, a
// `name` field, or a `#name` in its text), else ''. A group DM has no name.
const CHANNELS = new Map<string, { name: string; group: boolean }>()
export function channelNameIn(text: string): string {
  return (
    /Channel:\s*#([\w.-]{1,80})/.exec(text)?.[1] ??
    /"(?:channel_name|name)"\s*:\s*"#?([\w.-]{1,80})"/.exec(text)?.[1] ??
    (/Channel:\s*Group DM/i.test(text) ? '' : /(?:^|[\s[(])#([a-z0-9][\w.-]{1,79})\b/.exec(text)?.[1]) ??
    ''
  ).trim()
}
async function slackChannelName($: any, server: string, channel: string): Promise<{ name: string; group: boolean }> {
  if (CHANNELS.has(channel)) return CHANNELS.get(channel)!
  const res = await readerOf($, { mcp: SLACK_READS }).mcp(server, 'slack_read_channel', { channel_id: channel, limit: 1 })
  const text = res?.isError ? '' : mcpText(res)
  const seen = { name: channelNameIn(text), group: /Channel:\s*Group DM/i.test(text) }
  CHANNELS.set(channel, seen)
  return seen
}

// The person's own Slack id, read once per load (a profile read with no user names the one signed in), so a DM and a
// group DM leave them out.
let ME: Promise<string> | null = null
export function slackIdIn(text: string): string {
  // Only a field that names the id as the user's: a bare U… elsewhere in the answer may be anyone's.
  return /(?:"(?:user_?id|id)"\s*:\s*"|User ID:\s*|^ID:\s*)(U[A-Z0-9]{6,})\b/im.exec(text)?.[1] ?? ''
}
function slackMe($: any, server: string): Promise<string> {
  ME ??= readerOf($, { mcp: SLACK_READS })
    .mcp(server, 'slack_read_user_profile', {})
    .then((res: any) => (res?.isError ? '' : slackIdIn(mcpText(res))))
    .catch(() => '')
  return ME!
}
