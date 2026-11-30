// The contract an extension written outside Hexa is checked against: the person's TypeScript extensions in
// ~/.hexa/extensions/<name>/index.ts import from here (`../../sdk`), and say the version they were written for
// (`sdk: SDK_VERSION` on their `ext`). A change that breaks an extension raises the version; Hexa refuses an extension
// written for another one, with a message, rather than loading it half right.
//
// What an extension can do (docs/extensions.md): rules over what the session does (links, risks, badges, what a call
// says it works on), a forge (`forge.provider`), a Status row (`status(r, ctx)`), data of its own (`items`) and cards
// of its own (`cards`). It never gets `$`: what reads outside takes `r`, a Reader (ext/reader.ts): `r.http` GETs over
// https to the hosts it declares (`hosts`), its secret read by Hexa from a file in its folder; `r.run` read-only
// `glab`/`gh api` and `kubectl config`.
//
// sdk 2 (Hexa 0.17): curl and every other process are gone from extensions; `r.http` with `auth` and `hosts` reads in
// their place. An sdk 1 extension is refused with a message saying so.

export const SDK_VERSION = 2

export type { CardRow, CardView, Ext, ExtCard, ForgeDef, Holds, Item, ItemKind, Risk, Said, StepArgs, Tone } from './types'
export type { HttpAnswer, HttpAuth, HttpOpts, Ran, Reader } from './reader'
export { McpUnavailable, NoSecret, Offline, Refused } from './reader'
export type { MergeState, MrJob, MrSnapshot, MrTarget, SpAccess, SpLink } from '../../types'
