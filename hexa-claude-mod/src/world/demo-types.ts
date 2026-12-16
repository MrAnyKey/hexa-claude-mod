// The demo's types, shared by world/demo.ts and the public build's stub of it (release/public/), so both give the
// World the same shape.
import type { SpAgent, SpCost, SpCreative, SpKid } from '../../types'
import type { World } from './read'

// Everything the pane draws from, in place of the session's own (the World's fields, world/read.ts); risks, tokens,
// extensions' data and the switches only where a scenario shows them, and `open`: the folds it opens over the person's.
export type DemoWorld = Pick<World, 'focus' | 'plan' | 'made' | 'targets' | 'snaps' | 'commit' | 'links' | 'tickets' | 'ticketOrder' | 'access' | 'aws' | 'used' | 'mood' | 'speak' | 'update' | 'updating' | 'updateStep' | 'channel'>
  & Partial<Pick<World, 'risks' | 'tokens' | 'items' | 'settings' | 'folders' | 'parents' | 'calendar' | 'layout'>>
  & { cost: SpCost; open: Record<string, boolean>; whatsNew?: { from: string; to: string; at: number } }

// `hint`: the pane as a session that touched nothing shows it.
// `card`: the card the scenario is about; `tab`, the tab holding it in the layout drawn (world/read.ts, the first when
// it is about the Now card), shown by pane/tabs.tsx; a press holds another one through the scenario.
// `tour`: a screen of the tour (world/tour/tour.ts), not the demo; `mark`: what it highlights (a card id or a row's key).
export type DemoScene = { name: string; ag: SpAgent[]; kids: SpKid[]; cr: SpCreative; world: DemoWorld; live?: boolean; hint?: boolean; card?: string; tab?: string; topics?: string[]; tour?: boolean; mark?: string }
