import { CELLS, CELL_SIZES, FACES, FIRST, OWN_ART, PIXELS, PIXELS_OK, INTRO_MS, LOADED_AT, PET, SLEEP_MS, avatarName, introSvg, sistersSvg } from '../ui/avatar'
import type { SisterOf } from '../ui/avatar'
import { SPEAK_MS } from '../shared/constants'
import { LOGOS, V7_SPEECH, V7_SPIN, WIDE_VW, ago, clip, dur, esc, hm, wideSvg } from '../ui/draw'
import { rolePillSrc } from './icons'
import type { Cx } from './context'
import { PROD_IDLE_MS, kubeLately, splitProfile } from '../warn/prod'
import { money } from '../account/usage'
import { hotCount, hotRisk } from '../warn/risk'
import { demoQuiet } from '../world/demo'
import { BOX, LOOK } from './ui'
import { pictureWithBadge, withBadge } from './badge'
import { tileReset } from '../shared/band'
import { glyphOf } from './glyphs'
import { afterMeeting, hhmm, hidesTitles, isAmber, meetingsOf, nextMeeting, titleOf } from '../ext/core/meet/meetings'
import type { Meeting } from '../ext/core/meet/meetings'
import { sayPressOf, updateLine } from '../shared/update-flow'
import type { UpdatePress } from '../shared/update-flow'
// The tour's mark: a flag, in the orange the tour marks the pane with.
const TOUR_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16"><g fill="none" stroke="#d97757" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.5V2"/><path d="M4 2.5h8l-2 3 2 3H4"/></g></svg>'
// An update's mark: an arrow up out of a ring, in the grey of the other marks (the terminal draws its glyph).
const UPDATE_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16"><g fill="none" stroke="#a0a0a0" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="6.2"/><path d="M8 11V5M5.5 7.5 8 5l2.5 2.5"/></g></svg>'

const FONT = "'Segoe UI',-apple-system,system-ui,sans-serif"

function toolBadge(logo: string): string {
  const inner = logo.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11.4" fill="#1e1e1e" stroke="#3a3a3a" stroke-width="1.2"/><g transform="translate(5.5 5.5) scale(0.54)">${inner}</g></svg>`
}

// The most characters the pane takes in one Svg.
const SVG_MAX = 131_072

const FABLE_SHOWN_AT = 70

// Her entrance, drawn once per entrance and kept as it is: the renderer restarts SVG animations whenever the source
// changes, so redraws while she comes in (new data, her mood) keep the same picture and she rises in smoothly.
let shown: { at: number; svg: string } | null = null
function entrance(petState: string, loadedAt: number): string {
  if (shown?.at !== loadedAt)
    shown = { at: loadedAt, svg: introSvg(FIRST.sleeping ?? FIRST.idle!, (petState === 'sleeping' ? FIRST.sleeping : FIRST[petState]) ?? FIRST.idle!) }
  return shown.svg
}

export function nowCard(cx: Cx) {
  // When her frames were loaded: this load's start, or when she was switched on (live, so it redraws).
  const loadedAt = Math.max(cx.live.petAt, LOADED_AT)
  const { Box, Text, Button, Svg, Link, acc, aws, u, c, pl, fc, prod, innerCols, defaults, isOpen, S, Pill, Mark, Col, Flex, T, Row, TitleToggle, Tile, Card, blocks } = cx
  const kube = kubeLately(u) ? acc.find(a => a.name === 'kube') : undefined
  const latest = aws[0] ? splitProfile(aws[0].name) : null
  // Prod: a small pill by the title always; the avatar says more only when something happens.
  const dw = cx.demo?.world
  // Anime extras as the account set them, or as the scenario shows them; her name is Hexa in the demo.
  const avatarOn = cx.world.settings.showAvatar && !!Svg
  const sp0 = cx.world.speak
  const fresh = sp0 && Date.now() - sp0.at < SPEAK_MS ? sp0 : null
  // Her cloud with Anime extras on; with them off, the same words as one line under the tiles. The VS Code extension
  // draws no position, top or left (its webview lays every Box in the flow), so a cloud over the rows would fall under
  // the card there: VS Code gets the line too, while her speech is on (off, her words show nowhere, as on the desktop).
  const overlays = cx.overlays
  const speaking = avatarOn && overlays && cx.world.settings.avatarSpeech ? fresh : null
  const saying = !avatarOn || (!overlays && cx.world.settings.avatarSpeech) ? fresh : null
  // The title's pill: the worst of the prod context and the risky actions of the last minutes (risk.ts), red first,
  // with how many more there were. The pill (and her cloud) is the whole warning: no list of past ones.
  const hot = hotRisk(cx.risks)
  const more = hotCount(cx.risks) - 1
  const prodPill =
    hot && (hot.level === 'red' || !prod?.isWrite)
      ? Pill('now-prod', `${hot.level === 'red' ? 'DANGER' : 'CAUTION'} · ${hot.label}${more > 0 ? ` +${more}` : ''}`, hot.level === 'red' ? 'red' : 'amber')
      : prod
        ? Pill('now-prod', prod.isWrite ? 'PROD · write' : 'PROD · read', prod.isWrite ? 'red' : 'amber')
        : null
  let prodDialog: any = null
  // The press on the green offer: the line under the tiles and her green cloud about a version run the same thing.
  const upd = { newer: dw ? '' : cx.live.newer, update: cx.world.update, updating: cx.world.updating, step: cx.world.updateStep }
  const run = (p: UpdatePress | '') => (dw ? cx.act.toast('Demo: nothing is updated') : p === 'reload' ? cx.act.reload() : p ? cx.act.update() : undefined)
  const updatePress = () => run(updateLine(upd)?.press ?? '')
  // A press on what she says: about a version, what the line's press does (update or reload); a command she names is copied.
  // her words after an update (world/tour/tour.ts): a press opens What's new
  const isHere = (sp: { text: string; tone: string } | null) => !!sp && !dw && sp.tone === 'green' && /^Hexa \S+ is here$/.test(sp.text) && !!cx.live.whatsNew
  const offerSaid = (sp: { text: string; tone: string } | null) => !!sp && sp.tone === 'green' && !!sayPressOf(sp.text, upd)
  const sayPress = (sp: { text: string; tone: string; copy?: string }) => (press: any) => {
    if (sp.copy) cx.act.copy(sp.copy)(press)
    if (isHere(sp)) return cx.act.tour('changes')(press)
    if (offerSaid(sp)) run(sayPressOf(sp.text, upd))
  }
  if (speaking && Svg) {
    // Cloud under the tiles, tail up to the avatar; it takes its own place, so it covers nothing.
    const edge = speaking.tone === 'red' ? '#ef6a5f' : speaking.tone === 'amber' ? '#e5a54b' : speaking.tone === 'gold' ? '#e6d3a3' : speaking.tone === 'green' ? '#62c073' : '#c4c4c4'
    // A line set to start later (her greeting while she wakes) waits that long before typing in.
    const wait = Math.max(0, (speaking.at - Date.now()) / 1000)
    const maxW = Math.max(200, Math.round((innerCols - 14) * 7.5))
    const main = clip(speaking.text, Math.floor((maxW - 28) / 7.4))
    const sub = clip(speaking.sub, Math.floor((maxW - 28) / 6.4))
    const W = Math.min(maxW, Math.round(Math.max(main.length * 7.4, sub.length * 6.4) + 40))
    // its tail's height
    const t = 8
    const body = sub ? 42 : 26
    const H = t + body + 1
    const cloud =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
      `<g opacity="${wait ? 0 : 1}">${wait ? `<animate attributeName="opacity" from="0" to="1" begin="${wait}s" dur="0.05s" fill="freeze"/>` : ''}` +
      `<path d="M9 ${t} H12 L5 1 L24 ${t} H${W - 9} Q${W - 1} ${t} ${W - 1} ${t + 8} V${H - 9} Q${W - 1} ${H - 1} ${W - 9} ${H - 1} H9 Q1 ${H - 1} 1 ${H - 9} V${t + 8} Q1 ${t} 9 ${t} Z" fill="#232323" stroke="${edge}" stroke-width="1.5" stroke-linejoin="round"/>` +
      `<g>` +
      `<text x="${W / 2}" y="${t + (sub ? 18 : body / 2 + 5)}" text-anchor="middle" font-size="13" font-weight="600" font-family="${FONT}" fill="${edge}">${esc(main)}</text>` +
      (sub ? `<text x="${W / 2}" y="${t + 34}" text-anchor="middle" font-size="11.5" font-family="${FONT}" fill="#a0a0a0">${esc(sub)}</text>` : '') +
      `</g></g></svg>`
    prodDialog = (
      // Over the rows under the tiles, beside her, taking no room of its own (the card doesn't move when she speaks).
      <Box key="now-dialog" position="absolute" top={5} left={13}>
        {offerSaid(speaking) || speaking.copy ? (
          // Her cloud about a new version is the offer's press too: a picture cannot be pressed, a plain Button can.
          <Button key="now-dialog-b" plain hover={LOOK.noChip} onPress={sayPress(speaking)}>
            <Svg key="now-dialog-s" source={cloud} alt={`${speaking.text}${speaking.sub ? ` — ${speaking.sub}` : ''}`} width={W} height={H} />
          </Button>
        ) : (
          <Svg key="now-dialog-s" source={cloud} alt={`${speaking.text}${speaking.sub ? ` — ${speaking.sub}` : ''}`} width={W} height={H} />
        )}
      </Box>
    )
  }
  const doneN = pl.filter(x => x.status === 'completed').length
  const cur = pl.find(x => x.status === 'in_progress')
  const lastWrap = cx.world.recaps[0]?.at ?? 0
  const freshAsk = !cur && fc.at > lastWrap && lastWrap > 0
  const stepText = cur ? cur.content : freshAsk ? 'New request · not planned yet' : pl.length && doneN === pl.length ? 'All steps done' : pl.length ? `Paused · ${pl.find(x => x.status === 'pending')?.content ?? 'next step'}` : 'Nothing planned yet'
  const PAUSE = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16"><rect x="4" y="3" width="3" height="10" rx="1" fill="#8a8a8a"/><rect x="9" y="3" width="3" height="10" rx="1" fill="#8a8a8a"/></svg>'
  const CHECK = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16"><path d="M4.5 8.5l2.3 2.3 4.7-5.3" fill="none" stroke="#62c073" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  const ask = fc.prompt ? fc.prompt.replace(/\s+/g, ' ') : ''
  // Her mood, for the terminal's picture of her in cells.
  let mood: string | null = null
  // the tiles, for the terminal's layout beside her (two by two)
  let tileList: any[] = []
  // The title row. `beside`: it stands right of her picture (the head of the card on a surface that draws pictures),
  // so it keeps no room for her and no inset of its own; else it keeps 13 cells for her where she has tiles to stand by
  // (folded, or while her frames load) and none without them, with Anime extras off or on the terminal.
  const titleRow = (beside: boolean) =>
    Row('now-t', [
      // Room for the avatar's head beside the title.
      !beside && (avatarOn || !cx.term) ? <Box key="now-mark" width={c && avatarOn ? 13 : 0} {...BOX.fixed} /> : null,
      // Her name in a small speech bubble, its tail pointing back at her: a gold plate with dark letters, which reads on
      // a light and a dark theme alike (a dark plate stood out as a dark blot on a light one).
      // own art may go by no name (Hexa's name is hers): then no bubble
      c && avatarOn && Svg && (dw || avatarName())
        ? (() => {
            const nm = dw ? 'Hexa' : avatarName()
            // whole cells, so the layout adds no blank space after it
            const W = Math.ceil((nm.length * 7.4 + 22) / 7.5) * 7.5
            const src =
              `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="20" viewBox="0 0 ${W} 20">` +
              `<path d="M14 1.5 H${W - 8} Q${W - 1.5} 1.5 ${W - 1.5} 8 V12 Q${W - 1.5} 18.5 ${W - 8} 18.5 H14 Q8 18.5 8 13 L1.5 14 L8 8.5 Q8 1.5 14 1.5 Z" fill="#e6d3a3" stroke="#c9ad6a" stroke-width="1.2" stroke-linejoin="round"/>` +
              `<text x="${W / 2 + 3}" y="14" text-anchor="middle" font-size="11.5" font-weight="600" font-family="${FONT}" fill="#2a2218">${esc(nm)}</text></svg>`
            return <Svg key="now-name" source={src} alt={nm} width={W} height={20} />
          })()
        : null,
      <Box key="now-tb" width={0} flexGrow={1} flexShrink={1} minWidth={0} flexDirection="row">
        {TitleToggle('now-tt', fc.title || 'This session', 'card-now', 'heading')}
      </Box>,
      prodPill,
      <Button key="now-refresh" plain dimColor hover={LOOK.noChip} onPress={cx.act.refresh}>{cx.live.refreshing ? '…' : '↻'}</Button>,
      // in a narrow pane (beside her, 42 cells) the pill and ↻ go on a second line rather than past the edge
    ], { hover: false, wrap: true, ...(beside ? { pad: 0 } : {}) })
  // folded, the card shows its title row alone
  const folded = titleRow(false)
  const nowRows: any[] = [folded]
  if (c) {
    const LIMIT_NAME: Record<string, string> = { five_hour: '5-hour', seven_day: 'Weekly', seven_day_opus: 'Weekly Opus', seven_day_sonnet: 'Weekly Sonnet', seven_day_fable: 'Weekly Fable', spend_limit: 'Spend' }
    const tiles: any[] = []
    tileList = tiles
    // each tile's words, so the two beside her can be drawn again for a narrow pane and with ▸
    const tileArgs: [string, string, string, string, string?][] = []
    const addTile = (...a: [string, string, string, string, string?]) => {
      tileArgs.push(a)
      tiles.push(Tile(...a))
    }
    addTile('now-tile-session', 'Session', `$${c.usd.toFixed(2)} est.`, [dur(Date.now() - c.startedAt), c.plan].filter(Boolean).join(' · '))
    for (const l of c.limits ?? []) {
      // The weekly Fable limit shows only once it runs low (the warning level).
      if (l.kind === 'seven_day_fable' && l.pct < FABLE_SHOWN_AT) continue
      const reset = l.resetsAt ? new Date(l.resetsAt) : null
      // the day too when it is not today, as the band says it (desktop and terminal alike)
      const sub = tileReset(l.resetsAt, Date.now(), cx.term)
      addTile(`now-tile-${l.kind}`, LIMIT_NAME[l.kind] ?? l.kind.replace(/_/g, ' '), `${Math.round(l.pct)}% used`, sub, l.pct >= 90 ? 'error' : l.pct >= 70 ? 'warning' : undefined)
    }
    // Enterprise spend or extra usage: the month's spend against the org's limit
    const ex = c.extra
    if (ex && (ex.enabled || ex.used != null)) {
      const pct = ex.pct != null ? Math.round(ex.pct) : ex.limit ? Math.round(((ex.used ?? 0) / ex.limit) * 100) : null
      const value = ex.used != null ? (ex.limit ? `${money(ex.used, ex.currency)} of ${money(ex.limit, ex.currency)}` : money(ex.used, ex.currency)) : pct != null ? `${pct}% used` : 'on'
      addTile('now-tile-extra', /enterprise/i.test(c.plan ?? '') ? 'Monthly spend' : 'Extra usage', value, pct != null ? (cx.term ? `${pct}% of month` : `${pct}% of the month\u2019s limit`) : 'this month', pct != null && pct >= 90 ? 'error' : pct != null && pct >= 70 ? 'warning' : undefined)
    }
    // Hexa takes the first tile; idle after a quiet minute, asleep after ten.
    const md0 = cx.world.mood
    const quiet = Date.now() - (md0.at || 0)
    const base = quiet > SLEEP_MS ? 'sleeping' : ['success', 'error', 'listening'].includes(md0.state) && quiet > 60_000 ? 'idle' : md0.state
    // Any work while the session holds a production write role shows the careful pose.
    const working = ['working-terminal', 'editing', 'thinking', 'reading', 'searching', 'delegating'].includes(base)
    // Under a production role she is on guard (red aura for a write role, amber for read-only); while a subagent or a
    // session it started works, her sisters work beside her (a pending question and production still come first),
    // one per helper: subagents in teal, sessions it started in amber, each with her tool.
    const liveAg = cx.ag.filter(a => !a.endedAt && /^(pending|running|waiting|idle)$/.test(a.status))
    const workingKids = cx.kids.filter((k: any) => k.state === 'working')
    const agentsLive = liveAg.length > 0 || (!dw && cx.live.busyKids) || workingKids.length > 0
    // A risky action just now puts her on guard as prod work does: red aura for a dangerous one, amber for a write.
    const guard = hot ? (hot.level === 'red' ? 'prod' : PET['prod-read'] ? 'prod-read' : 'prod') : null
    const petState = guard ? guard : prod && working ? (prod.isWrite ? 'prod' : PET['prod-read'] ? 'prod-read' : base) : agentsLive && base !== 'waiting-for-you' && PET.agents ? 'agents' : PET[base] ? base : 'idle'
    const sisterList: SisterOf[] = [
      ...liveAg.map(a => ({ kind: 'agent' as const, ...(a.kind ? { tool: a.kind } : {}) })),
      ...workingKids.map((k: any) => ({ kind: 'session' as const, ...(k.kind ? { tool: k.kind } : {}) })),
    ]
    mood = petState
    const sisters = petState === 'agents' ? sistersSvg(sisterList, LOGOS) : null
    const intro = !dw && Date.now() - loadedAt < INTRO_MS
    // The tool she works with, a badge up by her head while she is on it.
    // Not while she comes in: a new element beside her picture restarts its animation, and she rose in again.
    const badgeTool = !intro && md0.tool && LOGOS[md0.tool] && !['idle', 'sleeping'].includes(petState) && quiet < 60_000 ? md0.tool : ''
    // Where a Box cannot be placed over her (VS Code), the badge is drawn into her picture instead of a box of its own.
    const her = (petState === 'agents' && sisters) || PET[petState] || PET.idle!
    // ...while the picture stays within the pane's 131072 characters an Svg may hold (her sisters' frames are fitted to
    // it without this badge): past it the badge is left out, never her.
    const withTool = !overlays && badgeTool ? pictureWithBadge(her, toolBadge(LOGOS[badgeTool]!), badgeTool) : ''
    const inPicture = !!withTool && withTool.length <= SVG_MAX
    const picture = () =>
      intro
        ? S('now-pet-s', entrance(petState, loadedAt), 100, 100, 'avatar: appears')
        : S('now-pet-s', inPicture ? withTool : her, 100, 100, `${petState === 'agents' ? `avatar: with ${sisterList.length} ${sisterList.length === 1 ? 'sister' : 'sisters'}` : `avatar: ${petState}`}${inPicture ? `, working with ${badgeTool}` : ''}`)
    if (avatarOn && PET.idle && !cx.term) {
      // Where pictures are drawn she stands in the flow, left of a column of the title and the tiles: the card holds her
      // whole height whatever a row measures (20 px on the desktop, ~18.5 in VS Code) and needs no offset to lift her
      // (VS Code drew her at a slot's top as if a negative offset were not there: nothing here may count on one). The
      // rows under the tiles start below her. Beside her two tiles, the session and the first limit (extra usage where
      // the report has no limit, and then nothing waits behind ▸); on a personal plan
      // the other limits are a row of tiles of their own under her, shown by ▸ on the second tile (an organisation's plan
      // has two tiles in all).
      const personal = !/enterprise/i.test(c.plan ?? '')
      const under = personal ? tiles.slice(2) : []
      const moreOpen = isOpen('now-tiles-more', false)
      // every tile in a box of one kind, so tiles and the room left in a row share one width
      const cellOf = (key: string, t: any) => (
        <Box key={`${key}-w`} position="relative" width={0} flexGrow={1} flexShrink={1} minWidth={0} flexDirection="row">
          {t}
        </Box>
      )
      // Narrower than 50 cells the two say it short ("$3.75", "36m", "49%"), and ▸ (more limits) stands on the second
      // one's name line in the flow, as in VS Code, which places no box over another; wider it is laid over that tile's
      // right edge half way down, where it moves nothing.
      const narrow = innerCols < 50
      const inFlow = narrow || !overlays
      const toggle = (
        <Button key="now-tile-more-b" plain hover={LOOK.noChip} onPress={cx.act.fold('now-tiles-more')}>
          <Text size="caption" color="subtle">{moreOpen ? '▾' : '▸'}</Text>
        </Button>
      )
      const beside = !personal
        ? [...tiles]
        : tileArgs.slice(0, 2).map(([key, label, value, sub, tone], i) => {
            const v = narrow ? value.replace(/ (used|est\.)$/, '') : value
            const u = narrow ? sub.split(' · ')[0]! : sub
            const more = i === 1 && under.length
            const head = more && inFlow ? (
              <Box key={`${key}-lb`} flexDirection="row" flexWrap="nowrap" alignItems="center" minWidth={0}>
                <Box key={`${key}-lt`} flexShrink={1} minWidth={0}><Text size="caption" color="subtle" wrap="truncate-end">{label}</Text></Box>
                <Box key={`${key}-lg`} {...BOX.spacer} />
                <Box key={`${key}-la`} {...BOX.fixed}>{toggle}</Box>
              </Box>
            ) : label
            return cellOf(key, [
              Tile(key, head, v, u, tone),
              more && !inFlow ? (
                <Box key="now-tile-more" position="absolute" top={1} right={0} flexDirection="row">
                  {toggle}
                </Box>
              ) : null,
            ])
          })
      nowRows[0] = (
        <Box key="now-head" flexDirection="row" alignItems="flex-start" columnGap={1} paddingLeft={LOOK.gutter}>
          <Box key="now-pet" position="relative" width={13} {...BOX.fixed} flexDirection="column">
            {picture()}
            {badgeTool && overlays ? (
              <Box key="now-pet-b" position="absolute" top={0} left={10}>
                {S('now-pet-bs', toolBadge(LOGOS[badgeTool]!), 24, 24, `working with ${badgeTool}`)}
              </Box>
            ) : null}
          </Box>
          <Box key="now-head-r" {...BOX.growCol}>
            {titleRow(true)}
            <Box key="now-tiles" {...BOX.section} paddingLeft={0} flexDirection="row" paddingTop="sm">
              {beside}
            </Box>
          </Box>
        </Box>
      )
      if (under.length && moreOpen) {
        // as many a row as hold their words (about 16 cells a tile: "Extra usage", "$207 of $500"), the rows of one width
        const per = Math.max(1, Math.min(under.length, Math.floor((innerCols - 1) / 16)))
        const rows = Array.from({ length: Math.ceil(under.length / per) }, (_, i) => under.slice(i * per, (i + 1) * per))
        nowRows.push(
          <Box key="now-tiles-under" {...BOX.section} flexDirection="column" rowGap="sm" paddingTop="sm">
            {rows.map((r, i) => (
              <Box key={`now-tiles-under-${i}`} flexDirection="row" flexWrap="nowrap" columnGap={LOOK.gap}>
                {r.map((t: any, j: number) => cellOf(`now-tiles-under-${i}-${j}`, t))}
                {r.length < per ? Array.from({ length: per - r.length }, (_, e) => cellOf(`now-tiles-under-${i}-e${e}`, null)) : null}
              </Box>
            ))}
          </Box>,
        )
      }
    } else
      // No picture here (Anime extras off, the terminal, which draws her beside the card's rows, or her frames not
      // loaded yet): the tiles.
      nowRows.push(
        <Box key="now-tiles" position="relative" {...BOX.section} {...(cx.term ? { columnGap: 2 } : {})} flexDirection="row" paddingTop={avatarOn ? 'sm' : 0}>
          {tiles}
        </Box>,
      )
  }
  // A line in its colour and its press as one plain word after it: the desktop drops the colour of a Button's label,
  // so a pressable green line would draw white. Body size, as the button's own: a footnote line sat higher than the word.
  const said = (key: string, text: string, color: string, act?: { label: string; press: (p?: any) => any }) => (
    <Box key={`${key}-l`} flexDirection="row" alignItems="center" columnGap={1} flexShrink={1} minWidth={0}>
      <Box key={`${key}-x`} flexShrink={1} minWidth={0}><Text color={color as any} wrap="truncate-end">{text}</Text></Box>
      {act ? <Button key={`${key}-b`} plain hover={LOOK.noChip} onPress={act.press}>{cx.Press(act.label)}</Button> : null}
    </Box>
  )
  // A newer version (update.ts, or on disk): one line in its state's words and one press (shared/update-flow.ts); once
  // installed, /reload-plugins waits in the prompt box for the person's Enter. In the demo a press updates nothing.
  const line = updateLine(upd)
  if (line)
    nowRows.push(
      Row(line.key, [
        Col(`${line.key}-m`, 2, S(`${line.key}-g`, UPDATE_ICON, 14, 14, 'update')),
        line.spin ? (
          <Box key={`${line.key}-i`} flexDirection="row" alignItems="center" columnGap={1}>
            {cx.Spin(`${line.key}-s`, V7_SPIN, 'updating')}
            <Text color="inactive">{line.text}</Text>
          </Box>
        ) : (
          said(line.key, line.text, line.tone, line.press ? { label: line.press, press: () => run(line.press!) } : undefined)
        ),
      ], { hover: false }),
    )
  // After a reload into a newer version: What's new, for a day (world/tour/tour.ts). A press copies a walk through
  // the changes for a new session; × closes it.
  // a tour screen shows its own (made-up) line; the demo none
  const wn = line ? undefined : dw ? dw.whatsNew : cx.live.whatsNew
  if (wn)
    nowRows.push(
      Row('now-whats', [
        Col('now-whats-m', 2, S('now-whats-g', UPDATE_ICON, 14, 14, 'update')),
        said('now-whats', `Now on Hexa ${wn.to}`, 'success', { label: "what's new", press: cx.act.tour('changes') }),
        <Box key="now-whats-sp" flexGrow={1} />,
        <Button key="now-whats-x" plain dimColor hover={LOOK.noChip} onPress={cx.act.whatsNewDone}>×</Button>,
      ], { hover: false }),
    )
  // What she says while Anime extras are off: one line in her tone, a press where it does something.
  // Her words about a version repeat the Now card's own update row (live in the promo's frames: two near-identical
  // green lines with Anime extras off): the row stays, her line goes; its press already puts /reload-plugins in the box.
  if (saying && !(line && /^Hexa \S+ /.test(saying.text)) && !(wn && isHere(saying))) {
    const tone = saying.tone === 'red' ? 'error' : saying.tone === 'amber' ? 'warning' : saying.tone === 'green' ? 'success' : 'subtle'
    const act = offerSaid(saying) ? { label: sayPressOf(saying.text, upd), press: sayPress(saying) } : saying.copy ? { label: 'copy', press: sayPress(saying) } : undefined
    nowRows.push(Row('now-say', [said('now-say', `${saying.text}${saying.sub ? ` · ${saying.sub}` : ''}`, tone, act)], { hover: false }))
  }
  if (pl.length && Svg && !freshAsk) {
    const pct = Math.round((doneN / pl.length) * WIDE_VW)
    const bar = wideSvg(8, `<rect x="0" y="2" width="${WIDE_VW}" height="4" fill="${LOOK.track}"/><rect x="0" y="2" width="${pct}" height="4" fill="${cur ? '#d97757' : doneN === pl.length ? '#62c073' : '#8a8a8a'}"/>`)
    nowRows.push(
      Row('now-bar', [
        <Box key="now-bar-b" {...BOX.fill}>
          <Svg key="now-bar" source={bar} alt={`${doneN} of ${pl.length} steps`} height={8} />
        </Box>,
      ], { hover: false }),
    )
  }
  nowRows.push(
    Row('now-s', [
      Col('now-sg', 2, cur ? cx.Spin('now-spin', V7_SPIN, 'running') : freshAsk ? cx.Spin('now-pause', V7_SPIN, stepText) : pl.length && doneN === pl.length ? (cx.term ? cx.StatusCircle('now-pause', 'success') : S('now-pause', CHECK, 14, 14, stepText)) : pl.length || !cx.term ? cx.Pause('now-pause', PAUSE, stepText) : cx.StatusCircle('now-pause', 'none')),
      Flex('now-sf', T('now-st', stepText, { color: 'inactive' })),
      pl.length && !freshAsk ? T('now-sn', `step ${cur ? pl.indexOf(cur) + 1 : doneN} of ${pl.length}`, { size: 'footnote', color: 'subtle', tabular: true }) : null,
    ], { hover: false }),
  )
  // The next meeting today, from a fresh calendar read while the layout holds Meetings: the session's own (one it holds
  // a document or the Meet link of), else the soonest; amber two minutes either side of its start.
  const meet = cx.layout.tabs.some(t => t.cards.includes('meetings'))
  const nowMs = Date.now()
  const ms = meet ? meetingsOf(cx.lnk, cx.world.calendar, nowMs) : []
  const next = meet ? nextMeeting(ms, cx.world.calendar, nowMs) : null
  // While that one runs, the one after it: where to go when it ends.
  const after = meet ? afterMeeting(ms, cx.world.calendar, nowMs, next) : null
  const hide = hidesTitles(ms, cx.world.settings.hideMeetingTitles)
  // A running meeting and the one after it carry a now / next pill, in one column so their times start on one line;
  // a meeting still to come, alone, carries none.
  const meetRow = (key: string, m: Meeting, then: boolean) => {
    const amber = isAmber(m, nowMs)
    const live = m.state === 'live'
    const left = Math.max(1, Math.ceil(((live ? m.end! : m.start!) - nowMs) / 60_000))
    const when = live ? `${left} min left` : `in ${left < 60 ? `${left} min` : `${Math.floor(left / 60)} h ${left % 60} min`}`
    const kind = live ? 'now' : then ? 'next' : ''
    const role = !kind ? null : cx.term ? T(`${key}-p`, kind, { size: 'footnote', color: kind === 'now' ? 'success' : 'subtle' }) : cx.S(`${key}-p`, rolePillSrc(kind as 'now' | 'next'), 37, 16, kind)
    return Row(key, [
      Col(`${key}-m`, 2, Mark(`${key}-g`, 'Google Meet')),
      role ? Col(`${key}-pc`, 5, role) : null,
      Flex(`${key}-f`, T(`${key}-t`, `${hhmm(m.start!)} ${titleOf(m, hide)}`, { size: 'footnote', color: amber ? 'warning' : 'inactive' })),
      T(`${key}-w`, when, { size: 'footnote', color: amber ? 'warning' : 'subtle', tabular: true }),
      // on the desktop at the line's own size, so Join sits on its baseline (the terminal's link is a press)
      m.join ? (cx.term ? <Link key={`${key}-j`} href={m.join} label="Join" /> : <Link key={`${key}-j`} href={m.join} label="Join"><Text size="footnote">Join</Text></Link>) : null,
    ], { hover: false })
  }
  if (next && next.start !== undefined) nowRows.push(meetRow('now-next', next, false))
  if (after) nowRows.push(meetRow('now-after', after, true))
  if (ask)
    nowRows.push(
      // Same inset and fill as the tiles above, so the card has one left edge.
      <Box key="now-a" {...BOX.section} paddingTop={LOOK.air}>
        <Box key="now-a-in" {...BOX.inset} {...(cx.term ? { paddingX: 0 } : {})} flexDirection="row">
          {Col('now-ab', 2, S('now-bub', V7_SPEECH, 14, 14, 'ask'))}
          <Box key="now-ab2" flexGrow={1} flexShrink={1} minWidth={0} flexDirection="column">
            <Text size="footnote" color="subtle" tabular>
              {fc.at ? `You asked · ${ago(fc.at)}` : 'You asked'}
            </Text>
            <Text size="footnote" color="inactive" wrap="truncate-end">
              {ask}
            </Text>
          </Box>
        </Box>
      </Box>,
    )
  // The AWS profile in use, while it is: it goes after the same quiet half hour a prod role lapses after.
  if (!prod && latest && Date.now() - aws[0]!.at < PROD_IDLE_MS)
    nowRows.push(Row('now-aws', [Col('now-aws-m', 2, Mark('now-aws', 'AWS')), Flex('now-aws-f', T('now-aws-t', [`${latest.account}${latest.id ? ` ${latest.id}` : ''}`, latest.role, `since ${ago(aws[0]!.at)}`].filter(Boolean).join(' · '), { size: 'footnote', mono: true, color: 'inactive' }))], { hover: false }))
  if (!prod && kube)
    nowRows.push(Row('now-kube', [Col('now-kube-m', 2, Mark('now-kube', 'Kube')), Flex('now-kube-f', T('now-kube-t', `${kube.detail} / ${kube.extra ?? 'default'}`, { size: 'footnote', mono: true, color: 'inactive' }))], { hover: false }))
  defaults['card-now'] = true
  // Which made-up scenario the pane shows (/hexa demo): below the tiles and her picture.
  if (cx.demo && !cx.demo.tour && !demoQuiet)
    nowRows.push(
      Row('now-demo', [T('now-demo-t', `Demo ${cx.demo.index + 1}/${cx.demo.count}${cx.demo.held ? ' held' : ''} · ${cx.demo.name} · /hexa demo stops it`, { size: 'footnote', color: 'warning' })], { hover: false }),
    )
  // The tour (world/tour/tour.ts): where it is, and its steps; each press puts its word into the prompt box for Enter.
  // On the desktop as buttons (the step forward the primary), their plates ending on the card's right line as the
  // Settings card's On | Off do: a plain Button's label, inset and white, read as text. On the terminal, which draws a
  // Button as its text, presses in the link colour after the words, as the Now card's other presses. A narrow pane puts
  // them on a line of their own, on the text column.
  if (cx.demo?.tour) {
    // Next and Back are Claude's question in the chat (one click there); a word put into the prompt box here would not
    // answer it. Stop alone stays: it ends the tour in the pane at once.
    const steps = [['stop', 'Stop', 'stop'] as const]
    // its room beside the words: "Tour 10 of 11", the button, the mark and the gaps
    const wide = innerCols >= 30
    const presses = (
      <Box key="now-tour-bs" flexShrink={0} flexDirection="row" alignItems="center" columnGap={1}>
        {cx.term
          ? steps.flatMap(([w, , label], i) => [
              i ? T(`now-tour-${w}-dot`, '·', { color: 'inactive' }) : null,
              <Button key={`now-tour-${w}`} plain hover={LOOK.noChip} onPress={cx.act.tourStop}>{cx.Press(label)}</Button>,
            ])
          : steps.map(([w, label]) => <Button key={`now-tour-${w}`} variant="secondary" onPress={cx.act.tourStop}>{label}</Button>)}
      </Box>
    )
    const where = T('now-tour-t', `Tour ${cx.demo.index + 1} of ${cx.demo.count}`, { color: 'claude', tabular: true })
    const mark = Col('now-tour-m', 2, cx.term ? <Text key="now-tour-g" color="claude">◆</Text> : S('now-tour-g', TOUR_ICON, 14, 14, 'tour'))
    nowRows.push(Row('now-tour', [mark, cx.term ? where : Flex('now-tour-f', where), wide ? presses : null], { hover: false }))
    if (!wide) nowRows.push(Row('now-tour-b', [Col('now-tour-bi', 2, null), presses], { hover: false, pad: cx.term ? 4 : 1 }))
  }
  // On the terminal, with Anime extras on, she sits left of the Now card's rows: an Image of her pixel art at 80 x 96
  // where the terminal draws pixels (kitty, Ghostty, iTerm2), else the same art in half-block pixels (a Raster); either
  // way 40 x 20 cells where the card has room, else 32 x 16 (Settings → Avatar size). With her sisters, her own
  // delegating face (their group picture cropped to a face shows pieces of several).
  const face = /^agents/.test(mood ?? '') ? 'delegating' : mood ?? 'idle'
  const faceColor = /^prod/.test(face) ? (face === 'prod' ? 'error' : 'warning') : 'claude'
  // own art has no picture in the terminal: the cells and pixels there are Hexa's alone
  const herOn = cx.term && cx.world.settings.showAvatar && !OWN_ART
  // the setting: auto (40 x 20 only in a wide card), large (40 x 20 where it fits), small (32 x 16), face (none)
  const pick = cx.world.settings.cliAvatar || 'auto'
  const sizes = pick === 'face' ? [] : pick === 'small' ? [32] : CELL_SIZES
  // the card's inner width each size needs beside her rows (measured: the text column 2 cells after her, at least 36)
  const roomFor = (n: number) => cx.innerCols >= (n === 32 ? 70 : pick === 'auto' ? 94 : 84)
  const png = herOn && pick !== 'face' && PIXELS_OK && cx.Image ? PIXELS[face] ?? PIXELS.idle : undefined
  // the tool she is on, as on the desktop: not while idle or asleep, gone a minute after the last call
  const md = cx.world.mood
  const toolNow = md.tool && !['idle', 'sleeping'].includes(face) && Date.now() - (md.at || 0) < 60_000 ? md.tool : ''
  const icon = toolNow ? glyphOf(toolNow, true) : null
  const tag = toolNow ? { text: cx.world.settings.nerdFont && icon ? `${icon.ch} ${toolNow}` : toolNow, color: icon?.color } : null
  // the largest size whose box and the rows beside it fit the card, for the picture of pixels and the cells alike
  const size = herOn ? sizes.find(n => roomFor(n) && (png || CELLS[n]![face] || CELLS[n]!.idle)) : undefined
  const grid = herOn && !png && cx.Raster && size ? CELLS[size]![face] ?? CELLS[size]!.idle : undefined
  // the tag is painted into the cells; a picture of pixels cannot take it, so there it is the line under her
  const her =
    size && (png || grid) ? (
      <Box key="now-her-p" {...BOX.fixed} flexDirection="column">
        {png ? (
          <cx.Image key="now-her-i" source={{ png }} columns={size} rows={size / 2} alt="Hexa" />
        ) : (
          <cx.Raster key="now-her-r" columns={grid!.columns} rows={grid!.rows} cells={tag ? withBadge(grid!, tag.text, tag.color) : grid!.cells} />
        )}
        {png && tag ? <Text key="now-her-tag" color={tag.color && /^#/.test(tag.color) ? tag.color : 'inactive'} wrap="truncate-end">{tag.text}</Text> : null}
      </Box>
    ) : null
  // As on the desktop, she sits left of the card's rows, which make one column beside her: the title, the tiles two
  // by two with a blank row between, then the plan, what was asked and her line; where the pane is too narrow for her
  // box, her face alone under the title.
  const pairs = (list: any[]) => list.reduce((acc: any[][], t, i) => (i % 2 ? acc[acc.length - 1]!.push(t) : acc.push([t]), acc), [])
  const besideHer = (rows: any[]) =>
    rows.map(r =>
      (r?.key ?? r?.props?.key) === 'now-tiles' && tileList.length > 2
        ? (
            <Box key="now-tiles" flexDirection="column" rowGap={1} paddingTop={1} paddingLeft={1}>
              {pairs(tileList).map((p, i) => (
                <Box key={`now-tiles-${i}`} flexDirection="row" columnGap={2}>
                  {p}
                  {p.length < 2 ? <Box key={`now-tiles-${i}-e`} width={0} {...BOX.growCol} /> : null}
                </Box>
              ))}
            </Box>
          )
        : r,
    )
  const withHer = (rows: any[]) =>
    her
      ? [
          <Box key="now-her" flexDirection="row" columnGap={2} paddingLeft={1}>
            {her}
            <Box key="now-her-rows" {...BOX.growCol} marginLeft={-1}>{besideHer(rows)}</Box>
          </Box>,
        ]
      : rows
  if (herOn && !her) nowRows.splice(1, 0, Row('now-face', [T('now-face-k', FACES[face] ?? FACES.idle!, { color: faceColor })], { hover: false }))
  blocks.push([
    <Box key="c-now-w" position="relative" flexDirection="column">
      {Card('c-now', isOpen('card-now', true) ? withHer(nowRows) : [folded])}
      {/* drawn after the card, so it sits over the rows under the tiles */}
      {isOpen('card-now', true) && avatarOn ? prodDialog : null}
    </Box>,
  ])
}
