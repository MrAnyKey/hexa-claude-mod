// Extensions Hexa ships as examples: `/hexa extensions add <name>` makes its folder, ~/.hexa/extensions/<name>/, with these
// files, to be read, copied and changed like any other extension (docs/extensions.md says how one is written). A file
// already there is kept: the person's settings and secrets are never written over.

// `{ copy }`: a file Hexa copies from its own folder (a TypeScript example, type-checked and tested with Hexa).
export const EXTENSION_EXAMPLES: Record<string, Record<string, unknown>> = {
  // Bitbucket Cloud as a TypeScript extension (ext/examples/bitbucket): Hexa's own reading of a request, a Status row.
  bitbucket: {
    'index.ts': { copy: 'src/ext/examples/bitbucket/index.ts' },
    'config.json': { email: '' },
    'README.md': [
      '# Bitbucket for Hexa',
      '',
      'Bitbucket Cloud pull requests in the Hexa pane: Merge requests and Work in progress, with their state, approvals and',
      'checks, and a Status row that says whether your token works.',
      '',
      '1. Put your Atlassian account email in `config.json` (`"email"`).',
      '2. Make an Atlassian API token with Bitbucket read scopes and put it alone in a file named `token` in this folder.',
      '3. Run `/reload-plugins` when Hexa says your extensions changed.',
      '',
      '`index.ts` is the extension, TypeScript like Hexa\'s own: change it here, never in Hexa\'s folder. Hexa copies it in',
      'at start (and on `/hexa extensions sync`), so an update of Hexa keeps it. It reads Bitbucket over https, GET only,',
      'from api.bitbucket.org alone; Hexa reads the token from its file and sends it there itself, so the code never sees it.',
      '',
    ].join('\n'),
  },
  // Sentry as a TypeScript extension with data and a card of its own (ext/examples/sentry): the issues the session works on.
  sentry: {
    'index.ts': { copy: 'src/ext/examples/sentry/index.ts' },
    'config.json': { api: 'https://sentry.io' },
    'README.md': [
      '# Sentry for Hexa',
      '',
      'The Sentry issues this session works on, in a card of their own: every Sentry issue link the session has, with its',
      'title, how often it happened, whether it is still open and when it was last seen. The tab shows a red dot while an',
      'error is open.',
      '',
      '1. If your Sentry is not sentry.io, put its address in `config.json` (`"api"`).',
      '2. Make a Sentry auth token with read scopes and put it alone in a file named `token` in this folder.',
      '3. Run `/reload-plugins` when Hexa says your extensions changed.',
      '',
      'The card is `sentry.issues` in the layout file; left out of it, it shows on the first tab. `index.ts` is the',
      "extension: change it here, never in Hexa's folder. It reads Sentry over https, GET only, from the host of `api`",
      'alone, and only the issues the session has links to; Hexa reads the token from its file and sends it itself.',
      '',
    ].join('\n'),
  },
}
