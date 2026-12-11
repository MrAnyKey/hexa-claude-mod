import { mrBucket } from '../shared/view'
import { agentsCard } from './agents'
import type { CardId } from './card-list'
import { isCardId } from './card-list'
import type { Cx } from './context'
import { creativeCard } from './creative'
import { jiraCard } from './jira'
import { linksCard } from './links'
import { mrsCard } from './mrs'
import { pipelineCard } from './pipeline'
import { settingsCard } from './settings'
import { feedbackCard } from './feedback'
import { slackCard } from './slack'
import { docsCard } from './docs'
import { meetingsCard } from './meetings'
import { statusCard } from './status'
import { usageCard } from './usage'
import { drawExtCard, extMark } from './ext-card'
import { extCards } from '../work/items'
import type { ExtCardOf } from '../work/items'
import type { MrTarget, SpLayout } from '../../types'
import { keyOf } from '../ext/core/git/refs'

// Each card once: how it draws (from `cx` alone: no `$`, its presses through cx.act) and what it says on its tab when
// that tab is not open (a count, and a dot: red when something failed, teal while a helper works). No amber dot: a
// session waiting or a connector down said little anyone acted on, so it was dropped (the card itself still shows
// both). The layout picks which cards show where; a tab adds up its cards' marks, so a card moved to another tab takes
// its signal along. Typed by CardId, so a card in card-list.ts without a line here does not compile.

export const RED = '#ef6a5f'
export const TEAL = '#4fc1c9'
export type Mark = { n?: number; dot?: string }
type CardSpec = { draw: (cx: Cx) => unknown; mark?: (cx: Cx) => Mark }

const snapOf = (cx: Cx, t: MrTarget) => cx.snaps[keyOf(t)]

export const CARDS: Record<CardId, CardSpec> = {
  agents: {
    draw: agentsCard,
    mark: cx => (cx.ag.some(a => !a.endedAt) || cx.kids.some(k => k.state === 'working') ? { dot: TEAL } : {}),
  },
  pipeline: { draw: pipelineCard, mark: cx => (cx.list.some(t => snapOf(cx, t)?.post?.status === 'failed') ? { dot: RED } : {}) },
  creative: { draw: creativeCard },
  mrs: {
    draw: mrsCard,
    mark: cx => {
      const open = cx.list.filter(t => snapOf(cx, t)?.state === 'opened').length
      const fix = cx.list.some(t => mrBucket(snapOf(cx, t)) === 'fix')
      return { ...(open ? { n: open } : {}), ...(fix ? { dot: RED } : {}) }
    },
  },
  jira: { draw: jiraCard },
  slack: { draw: slackCard },
  meetings: { draw: meetingsCard },
  docs: { draw: docsCard },
  usage: { draw: usageCard },
  links: { draw: linksCard },
  status: { draw: statusCard },
  feedback: { draw: feedbackCard },
  settings: { draw: settingsCard },
}

// A card by its layout id: Hexa's own, or an extension's (`<ext id>.<card id>`, pane/ext-card.tsx).
export function cardSpec(id: string): CardSpec | undefined {
  if (isCardId(id)) return CARDS[id]
  const c = extCards().find(x => x.id === id)
  return c ? { draw: cx => drawExtCard(cx, c), mark: cx => extMark(cx, c) } : undefined
}
// The cards a tab draws: the layout's, then every extension card the layout does not place whose `tab` is this one
// (or, when no tab has that id, the first tab).
export function tabCards(layout: SpLayout, tabId: string, cards: ExtCardOf[] = extCards()): string[] {
  const tab = layout.tabs.find(t => t.id === tabId)
  if (!tab) return []
  const placed = new Set(layout.tabs.flatMap(t => t.cards))
  const ids = new Set(layout.tabs.map(t => t.id))
  const home = (want?: string) => (want && ids.has(want) ? want : layout.tabs[0]!.id)
  return [...tab.cards, ...cards.filter(c => !placed.has(c.id) && home(c.card.tab) === tabId).map(c => c.id)]
}
