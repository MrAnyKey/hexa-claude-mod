import { svg } from '../../logo'
import type { Ext } from '../../types'

// git itself: history rewrites, force pushes, a push to main, work thrown away.
export const git: Ext = {
  id: 'git',
  shellBadge: steps => (steps.some(s => s.prog === 'git') ? 'Git' : undefined),
  risk: (prog, { a, sub, red, amber }) => {
    if (prog !== 'git') return null
    const has = (...f: string[]) => a.some(w => f.includes(w))
    const short = (ch: string) => a.some(w => /^-[A-Za-z]+$/.test(w) && w.includes(ch))
    if (sub === 'push' && (short('f') || has('--force') || a.some(w => w.startsWith('+')))) return red('force push')
    if (sub === 'push' && a.some(w => w.startsWith('--force-with-lease'))) return amber('force push (with lease)')
    if (sub === 'push' && a.some(w => /^(main|master)$|:(main|master)$|refs\/heads\/(main|master)$/.test(w))) return amber('push to main')
    if (sub === 'push' && has('--delete', '-d')) return red('delete remote branch')
    if (sub === 'reset' && has('--hard')) return red('git reset --hard')
    if (sub === 'clean' && short('f')) return red('git clean')
    if (sub === 'branch' && has('-D')) return red('delete branch')
    if (sub === 'checkout' && has('--', '.')) return amber('discard changes')
    if (sub === 'filter-branch' || sub === 'filter-repo') return red('rewrite history')
    return null
  },
  logos: { Git: svg('<path fill="#F05032" d="M23.5 10.9 13.1.5a1.5 1.5 0 0 0-2.2 0L8.7 2.7l2.7 2.7a1.8 1.8 0 0 1 2.3 2.3l2.6 2.6a1.8 1.8 0 1 1-1.1 1L12.8 8.9v6.4a1.8 1.8 0 1 1-1.5-.1V8.8a1.8 1.8 0 0 1-1-2.4L7.7 3.7.5 10.9a1.5 1.5 0 0 0 0 2.2l10.4 10.4a1.5 1.5 0 0 0 2.2 0l10.4-10.4a1.5 1.5 0 0 0 0-2.2Z"/>') },
}
