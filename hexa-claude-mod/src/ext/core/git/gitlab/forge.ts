import { gitlabCommit, gitlabSnapshot } from './api'
import type { ForgeDef } from '../forges'

// GitLab's request path is its own on any host; a host is GitLab's where its name says so.
export const gitlabForge: ForgeDef = {
  id: 'gitlab',
  request: /^https:\/\/([^/\s]+)\/([\w.\-/]+?)\/-\/merge_requests\/(\d+)/,
  ofHost: host => /gitlab/i.test(host),
  ref: '!',
  requestPath: '-/merge_requests',
  commitPath: '-/commit',
  readable: true,
  provider: { snapshot: gitlabSnapshot, commit: gitlabCommit },
  mark: 'GitLab',
  // group/sub/repo/-/merge_requests/12: the part before `-`, else the last.
  repo: parts => parts[parts.indexOf('-') > 0 ? parts.indexOf('-') - 1 : parts.length - 1],
}
