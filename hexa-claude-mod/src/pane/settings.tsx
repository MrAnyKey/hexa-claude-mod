import type { Cx } from './context'
import { OPT } from '../account/settings'
import { LOOK } from './ui'
import { themeChoices } from './theme'
import { namesHexa } from '../config/avatars'

// The plugin's options without /config; closed by default.
// Hide meeting titles: In meetings (the default), On (at all times), Off (never); On and Off in the column the other rows'
// On and Off stand in.
const TITLES_LABEL = { meetings: 'In meetings', always: 'On', never: 'Off' } as const

export function settingsCard(cx: Cx) {
  const { Box, Text, Button, defaults, isOpen, S, Col, Flex, T, Row, Card, Header, blocks } = cx
  const O = cx.world.settings
  // the picked theme, or Default when it is no longer in ~/.hexa/themes (the pane draws Default then too)
  const picked = (cx.themes ?? []).some(t => t.id === O.paneTheme) ? O.paneTheme : ''
  // the picked art, or Hexa when its folder is no longer in ~/.hexa/avatars
  const art = (cx.avatars ?? []).some(a => a.id === O.avatarArt) ? O.avatarArt : ''
  // /hexa demo: the scenario's switches (in the World), and presses that change nothing (demo.ts).
  const demoPress = () => cx.act.toast('Demo: nothing is changed')
  const ch = cx.world.channel
  const asking = Date.now() - cx.live.closeAskAt < 5000
  const own = cx.world.layoutOwn
  const resetAsk = own && Date.now() - (cx.live.resetAskAt ?? 0) < 5000
  // What each switch does: an ⓘ by its label shows it on hover (no grey line under every row), as the Usage
  // tab's tips do: a card opening upward over what is above, in the pane's raised fill.
  const TIP: Record<string, string> = {
    'set-pane': 'The Hexa pane for this account. Off turns it off here; /hexa on brings it back.',
    'set-avatar': 'Hexa the avatar: moods that follow the work, her face in the band, speech clouds. Off removes all of it.',
    'set-band': 'One line above the prompt with what needs a glance: a risky call, a waiting session, a failed pipeline, helpers at work, a limit near.',
    'set-button': 'A ⬡ Hexa button above the prompt while the pane is closed.',
    'set-channel': 'Stable gets releases only; Dev gets every build to try. A switch installs the other channel, carries your settings over, then asks for /reload-plugins.',
    'set-layout': 'The pane\'s tabs and cards. Custom is your own (ask in the chat, naming Hexa: \"in Hexa, move the Jira card to More\"; or edit ~/.hexa/config/layout.json); Default shows the default and keeps your own for later. Reset writes the default over your own. /hexa layout shows it.',
    'set-titles': 'In meetings: titles read "Meeting" while a meeting runs, so a shared screen shows none. On: at all times. Off: titles always show.',
    'set-update': 'Put a new version in by itself as soon as the marketplace has one (checked every 30 minutes). Off: the Now card offers it in green, one press.',
    'set-speech': 'Her speech clouds: prod commands, a question waiting for you, a new version. Needs Anime extras.',
    'set-nerd': 'In a terminal whose font is a Nerd Font (MesloLGS NF, Cascadia Code NF, JetBrains Mono NF...), the pane draws its icons from it. A terminal cannot tell which font it uses, so this is yours to switch.',
    'set-art': "Your own art in Hexa's place, from ~/.hexa/avatars, with its own name. The terminal shows no picture for it. /hexa avatars lists them.",
    'set-theme': "The pane's colours: Default, or a theme of yours, one JSON file in ~/.hexa/themes. /hexa themes lists them; ask Claude for one.",
  }
  const TIP_W = Math.max(24, cx.innerCols - 6)
  const INFO = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="5.75" fill="none" stroke="#8a8a8a" stroke-width="1.2"/><circle cx="7" cy="4.4" r="0.85" fill="#8a8a8a"/><path d="M7 6.3v4" stroke="#8a8a8a" stroke-width="1.3" stroke-linecap="round"/></svg>'
  const Label = (key: string, label: string, dim: boolean) => (
    <Box key={`${key}-lb`} position="relative" flexDirection="row" alignItems="center" columnGap={1} flexShrink={1} minWidth={0}>
      {T(`${key}-t`, label, { size: 'footnote', color: dim ? 'inactive' : 'text' })}
      {TIP[key] ? cx.TipRing(`${key}-tip`, key, () => S(`${key}-tr`, INFO, 14, 14, TIP[key]!)) : null}
      {TIP[key] && cx.overlays ? (
        <Box position="absolute" bottom={1} left={0} width={TIP_W} display="none" hover={{ display: 'flex' }} paddingX={1} paddingY={LOOK.air} backgroundColor={LOOK.raised}>
          <Text key={`${key}-tt`} size="footnote" color={LOOK.tipDim}>{TIP[key]}</Text>
        </Box>
      ) : null}
    </Box>
  )
  // `say`: a line under the row for a moment that matters (the pane's close confirm), not a description.
  const SRow = (key: string, label: string, right: any, dim = false, say?: string) => [
    Row(key, [Col(`${key}-i`, 2, null), Flex(`${key}-l`, Label(key, label, dim)), right], { hover: false }),
    // without overlays (VS Code) its tip, opened by a press on ⓘ, under the row
    TIP[key] ? cx.TipFlow(key, [{ text: TIP[key]! }]) : null,
    say ? Row(`${key}-sub`, [Col(`${key}-si`, 2, null), T(`${key}-st`, say, { size: 'caption', color: 'inactive' })], { hover: false }) : null,
  ]
  // On the terminal a choice is a radio pair, ● the one set: `[ On ] [ Off ]` did not say which.
  const Pick = (key: string, label: string, on: boolean, press: () => any) => (
    <Button key={key} plain hover={LOOK.noChip} onPress={on ? () => {} : press}>
      <Text key={`${key}-t`} color={on ? 'success' : 'inactive'} weight={on ? 'semibold' : undefined}>{`${on ? '●' : '○'} ${label}`}</Text>
    </Button>
  )
  const titlesNarrow = !cx.term && cx.innerCols < 60
  const titlesButtons = (
    <Box key="set-titles-t" flexShrink={0} flexDirection="row" alignItems="center" columnGap={cx.term ? 2 : 1}>
      {(['meetings', 'always', 'never'] as const).map(v =>
        cx.term ? (
          Pick(`set-titles-${v}`, TITLES_LABEL[v], O.hideMeetingTitles === v, cx.demo ? demoPress : () => cx.act.setOpt('hideMeetingTitles', v))
        ) : (
          <Button key={`set-titles-${v}`} variant={O.hideMeetingTitles === v ? 'primary' : 'secondary'} onPress={O.hideMeetingTitles === v ? () => {} : cx.demo ? demoPress : () => cx.act.setOpt('hideMeetingTitles', v)}>{TITLES_LABEL[v]}</Button>
        ),
      )}
    </Box>
  )
  // On | Off as two native buttons, the current one primary; `ask` swaps them for one confirm button.
  const Toggle = (key: string, isOn: boolean, press0: () => any, ask?: string) => {
    const press = cx.demo ? demoPress : press0
    if (cx.term && !ask)
      return (
        <Box key={key} flexShrink={0} flexDirection="row" alignItems="center" columnGap={2}>
          {Pick(`${key}-on`, 'On', isOn, press)}
          {Pick(`${key}-off`, 'Off', !isOn, press)}
        </Box>
      )
    return (
      <Box key={key} flexShrink={0} flexDirection="row" alignItems="center" columnGap={1}>
        {ask ? (
          <Button key={`${key}-ask`} variant="primary" onPress={press}>{ask}</Button>
        ) : (
          [
            <Button key={`${key}-on`} variant={isOn ? 'primary' : 'secondary'} onPress={isOn ? () => {} : press}>On</Button>,
            <Button key={`${key}-off`} variant={isOn ? 'secondary' : 'primary'} onPress={isOn ? press : () => {}}>Off</Button>,
          ]
        )}
      </Box>
    )
  }
  defaults['card-set'] = false
  const GEAR = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 16 16"><g fill="none" stroke="#a0a0a0" stroke-width="1.4" stroke-linejoin="round"><path d="M6.9 1.5h2.2l.4 1.8 1.3.6 1.6-1 1.5 1.5-1 1.6.6 1.3 1.8.4v2.2l-1.8.4-.6 1.3 1 1.6-1.5 1.5-1.6-1-1.3.6-.4 1.8H6.9l-.4-1.8-1.3-.6-1.6 1-1.5-1.5 1-1.6-.6-1.3-1.8-.4V6.9l1.8-.4.6-1.3-1-1.6 1.5-1.5 1.6 1 1.3-.6z"/><circle cx="8" cy="8" r="2.2"/></g></svg>`
  const head = Header('h-set', Col('h-set-m', 2, S('h-set-g', GEAR, 14, 14, 'settings')), 'Settings', [T('h-set-s', 'this account', { size: 'footnote', color: 'subtle' })])
  const rows: any[] = isOpen('card-set', false)
    ? [
        ...SRow(
          'set-pane',
          'Session pane',
          Toggle('set-pane-t', true, asking ? () => cx.act.setOpt('sessionPane', false) : cx.act.askClose, asking ? 'Close pane?' : undefined),
          false,
          asking ? 'turns the pane off · /hexa on brings it back' : undefined,
        ),
        ...SRow('set-avatar', 'Anime extras (Hexa)', Toggle('set-avatar-t', O.showAvatar, async () => {
            // Switching her on: she plays her entrance and greets once she wakes (actions.ts greet).
            await cx.act.greet()
            await cx.act.setOpt('showAvatar', !OPT.showAvatar)
          })),
        ...SRow('set-band', 'Progress band', Toggle('set-band-t', O.progressBand, () => cx.act.setOpt('progressBand', !OPT.progressBand))),
      ...SRow('set-button', 'Hexa button above the prompt', Toggle('set-button-t', O.paneButton, () => cx.act.setOpt('paneButton', !OPT.paneButton))),
        // The release channel: Stable | Dev as the switches are drawn; a folder-loaded Hexa has none to switch, and
        // the demo draws the scenario's (a press there only toasts).
        ...SRow(
          'set-channel',
          'Channel',
          ch ? (
            cx.term ? (
              <Box key="set-channel-t" flexShrink={0} flexDirection="row" alignItems="center" columnGap={2}>
                {Pick('set-ch-s', 'Stable', ch === 'stable', cx.act.channel('stable'))}
                {Pick('set-ch-d', 'Dev', ch === 'dev', cx.act.channel('dev'))}
              </Box>
            ) : (
              <Box key="set-channel-t" flexShrink={0} flexDirection="row" alignItems="center" columnGap={1}>
                <Button key="set-ch-s" variant={ch === 'stable' ? 'primary' : 'secondary'} onPress={ch === 'stable' ? () => {} : cx.act.channel('stable')}>Stable</Button>
                <Button key="set-ch-d" variant={ch === 'dev' ? 'primary' : 'secondary'} onPress={ch === 'dev' ? () => {} : cx.act.channel('dev')}>Dev</Button>
              </Box>
            )
          ) : T('set-channel-n', 'loaded from a folder', { size: 'caption', color: 'inactive' }),
          !ch,
        ),
        // Default or Custom (the person's own, kept in its file while Default is drawn); Reset, under it, writes the default
        // over the own one on a second press.
        ...SRow(
          'set-layout',
          'Layout',
          own ? (
            <Box key="set-layout-t" flexShrink={0} flexDirection="row" alignItems="center" columnGap={cx.term ? 2 : 1}>
              {(['default', 'custom'] as const).map(v =>
                cx.term ? (
                  Pick(`set-layout-${v}`, v === 'default' ? 'Default' : 'Custom', O.layoutChoice === v, cx.demo ? demoPress : () => cx.act.setOpt('layoutChoice', v))
                ) : (
                  <Button key={`set-layout-${v}`} variant={O.layoutChoice === v ? 'primary' : 'secondary'} onPress={O.layoutChoice === v ? () => {} : cx.demo ? demoPress : () => cx.act.setOpt('layoutChoice', v)}>{v === 'default' ? 'Default' : 'Custom'}</Button>
                ),
              )}
            </Box>
          ) : (
            T('set-layout-d', 'Default', { size: 'caption', color: 'inactive' })
          ),
        ),
        own
          ? Row('set-layout-sub', [
              Col('set-layout-si', 2, null),
              Flex('set-layout-sf', T('set-layout-st', resetAsk ? 'replaces your own layout with the default' : O.layoutChoice === 'default' ? 'yours is kept for later' : 'yours · ~/.hexa/config/layout.json', { size: 'caption', color: 'inactive' })),
              // a button like every other press in Settings; its confirm the primary one, as "Close pane?" is
              cx.term ? (
                <Button key="set-layout-reset" plain hover={LOOK.noChip} onPress={cx.act.resetLayout}>
                  {cx.Press(resetAsk ? 'Replace yours?' : 'Reset')}
                </Button>
              ) : (
                <Button key="set-layout-reset" variant={resetAsk ? 'primary' : 'secondary'} onPress={cx.act.resetLayout}>{resetAsk ? 'Replace yours?' : 'Reset'}</Button>
              ),
            ], { hover: false })
          : null,
        ...(titlesNarrow ? SRow('set-titles', 'Hide meeting titles', null) : SRow('set-titles', 'Hide meeting titles', titlesButtons)),
        titlesNarrow ? Row('set-titles-b', [Flex('set-titles-bf', null), titlesButtons], { hover: false }) : null,
        ...SRow('set-update', 'Update automatically', Toggle('set-update-t', O.autoUpdate, () => cx.act.setOpt('autoUpdate', !OPT.autoUpdate))),
        ...SRow(
          'set-speech',
          'Avatar speech',
          O.showAvatar ? Toggle('set-speech-t', O.avatarSpeech, () => cx.act.setOpt('avatarSpeech', !OPT.avatarSpeech)) : T('set-speech-n', 'needs anime extras', { size: 'caption', color: 'inactive' }),
          !O.showAvatar,
        ),
        // the terminal's alone: the desktop draws its own icons
        ...(cx.term ? SRow('set-nerd', 'Nerd Font icons', Toggle('set-nerd-t', O.nerdFont, () => cx.act.setOpt('nerdFont', !OPT.nerdFont))) : []),
        // the pane's colours: Default, or a theme from ~/.hexa/themes (Settings lists every one there)
        ...SRow(
          'set-theme',
          'Pane theme',
          <Box key="set-theme-t" flexShrink={0} flexDirection="row" alignItems="center" columnGap={cx.term ? 2 : 1} flexWrap="wrap">
            {themeChoices(cx.themes).map(th =>
              cx.term ? (
                Pick(`set-theme-${th.id || 'default'}`, th.label, picked === th.id, cx.demo ? demoPress : () => cx.act.setOpt('paneTheme', th.id))
              ) : (
                <Button key={`set-theme-${th.id || 'default'}`} variant={picked === th.id ? 'primary' : 'secondary'} onPress={picked === th.id ? () => {} : cx.demo ? demoPress : () => cx.act.setOpt('paneTheme', th.id)}>{th.label}</Button>
              ),
            )}
          </Box>,
        ),
        // whose art: Hexa's, or the person's own from ~/.hexa/avatars (with its own name; Hexa's name stays hers)
        ...((cx.avatars ?? []).length
          ? SRow(
              'set-art',
              'Avatar art',
              O.showAvatar ? (
                <Box key="set-art-t" flexShrink={0} flexDirection="row" alignItems="center" columnGap={cx.term ? 2 : 1} flexWrap="wrap">
                  {[{ id: '', label: 'Hexa' }, ...(cx.avatars ?? []).map(a => ({ id: a.id, label: a.name || (namesHexa(a.id) ? 'Your art' : a.id) }))].map(a =>
                    cx.term ? (
                      Pick(`set-art-${a.id || 'hexa'}`, a.label, art === a.id, cx.demo ? demoPress : () => cx.act.setOpt('avatarArt', a.id))
                    ) : (
                      <Button key={`set-art-${a.id || 'hexa'}`} variant={art === a.id ? 'primary' : 'secondary'} onPress={art === a.id ? () => {} : cx.demo ? demoPress : () => cx.act.setOpt('avatarArt', a.id)}>{a.label}</Button>
                    ),
                  )}
                </Box>
              ) : (
                T('set-art-n', 'needs anime extras', { size: 'caption', color: 'inactive' })
              ),
              !O.showAvatar,
            )
          : []),
        // her picture's size in the terminal, whoever finds which size handy
        ...(cx.term
          ? SRow(
              'set-cli',
              'Avatar size',
              O.showAvatar ? (
                <Box key="set-cli-t" flexShrink={0} flexDirection="row" alignItems="center" columnGap={2}>
                  {(['auto', 'large', 'small', 'face'] as const).map(v =>
                    Pick(`set-cli-${v}`, v[0]!.toUpperCase() + v.slice(1), (O.cliAvatar || 'auto') === v, cx.demo ? demoPress : () => cx.act.setOpt('cliAvatar', v)),
                  )}
                </Box>
              ) : (
                T('set-cli-n', 'needs anime extras', { size: 'caption', color: 'inactive' })
              ),
              !O.showAvatar,
            )
          : []),
      ].filter(Boolean)
    : []
  blocks.push([Card('c-set', rows, head)])
}
