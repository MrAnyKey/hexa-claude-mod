import type { MrTarget } from '../../../../types'
import { FORGES, forgeById, forgeOfUrl } from './forges'

// A merge or pull request's key, its forge and its links, whatever the forge: each forge's patterns and paths are its
// own (forges.ts, and an extension's).

export const isPrUrl = (u: string) => !!forgeOfUrl(u)

export const keyOf = (t: MrTarget) => `${t.host}/${t.project}!${t.iid}`

// The forge a host runs: the first forge that takes it (GitLab where its name says so, GitHub on github.com, else
// Forgejo or Gitea).
export const forgeOfHost = (host: string): string => FORGES.find(f => f.ofHost(host))!.id
export const forgeOf = (t: { forge?: string; host: string }): string => t.forge ?? forgeOfHost(t.host)
const defOf = (f: string) => forgeById(f)!
// How the forge writes a request's number: GitLab !12, the others #12.
export const refOf = (t: MrTarget) => `${defOf(forgeOf(t)).ref}${t.iid}`
export const prUrl = (t: MrTarget) => `https://${t.host}/${t.project}/${defOf(forgeOf(t)).requestPath}/${t.iid}`
export const commitUrl = (forge: string, host: string, project: string, sha: string) => `https://${host}/${project}/${defOf(forge).commitPath}/${sha}`
