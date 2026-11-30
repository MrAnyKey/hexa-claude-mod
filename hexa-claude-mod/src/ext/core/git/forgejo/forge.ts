import type { ForgeDef } from '../forges'

// Forgejo and Gitea: `/pulls/` on any other host (Codeberg, a team's own). Shown by their links alone: Hexa reads
// nothing from them yet. Kept as `gitea` in the session's state.
export const forgejoForge: ForgeDef = {
  id: 'gitea',
  request: /^https:\/\/([^/\s]+)\/([\w.-]+\/[\w.-]+)\/pulls\/(\d+)/,
  notMine: /github\.com|gitlab/i,
  ofHost: () => true,
  ref: '#',
  requestPath: 'pulls',
  commitPath: 'commit',
  readable: false,
}
