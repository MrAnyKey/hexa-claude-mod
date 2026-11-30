import { githubCommit, githubSnapshot } from './api'
import type { ForgeDef } from '../forges'

// GitHub: pull requests on github.com.
export const githubForge: ForgeDef = {
  id: 'github',
  request: /^https:\/\/(github\.com)\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)/,
  ofHost: host => /(^|\.)github\.com$/i.test(host),
  ref: '#',
  requestPath: 'pull',
  commitPath: 'commit',
  readable: true,
  provider: { snapshot: githubSnapshot, commit: githubCommit },
  mark: 'GitHub',
}
