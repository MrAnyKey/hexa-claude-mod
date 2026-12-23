import type { ForgeDef } from '../forges'
import { forgejoMcpSnapshot } from './api'

// Forgejo and Gitea: `/pulls/` on any other host (Codeberg, a team's own). Hexa reads them only through the session's
// forge MCP server (`mcpReads`); without one they show by their links and what the session's own calls said. Kept as
// `gitea` in the session's state.
export const forgejoForge: ForgeDef = {
  id: 'gitea',
  request: /^https:\/\/([^/\s]+)\/([\w.-]+\/[\w.-]+)\/pulls\/(\d+)/,
  notMine: /github\.com|gitlab/i,
  ofHost: () => true,
  ref: '#',
  requestPath: 'pulls',
  commitPath: 'commit',
  readable: false,
  mcpReads: true,
  provider: { snapshot: forgejoMcpSnapshot },
}
