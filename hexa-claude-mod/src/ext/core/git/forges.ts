import type { ForgeDef } from '../../types'
export type { ForgeDef } from '../../types'
import { forgejoForge } from './forgejo/forge'
import { githubForge } from './github/forge'
import { gitlabForge } from './gitlab/forge'

// In order: a URL or a host goes to the first forge that takes it; Forgejo last, since `/pulls/` is generic.
export const FORGES: ForgeDef[] = [gitlabForge, githubForge, forgejoForge]

export const forgeById = (id: string | undefined) => FORGES.find(f => f.id === id)

// A custom extension's forge goes in before Forgejo, which takes any host; taken again, it replaces itself.
export function addForge(def: ForgeDef) {
  const i = FORGES.findIndex(f => f.id === def.id)
  if (i >= 0 && !['gitlab', 'github', 'gitea'].includes(def.id)) FORGES.splice(i, 1)
  FORGES.splice(FORGES.length - 1, 0, def)
}
export const forgeOfUrl = (u: string) => FORGES.find(f => f.request.test(u) && !f.notMine?.test(u))
