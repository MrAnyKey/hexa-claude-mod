# Development

## Layout of the plugin

```
hexa-claude-mod/
  .claude-plugin/plugin.json   the manifest and userConfig
  hooks/hooks.json             names the hooks module: ../src/register.tsx
  src/                         the code (register.tsx the one entry point)
  types/index.d.ts             the $.state contract: every atom and its type
  art/                         the avatar's frames
```

## Running a checkout

Point a Claude profile at the checkout's `hexa-claude-mod/` folder with `CLAUDE_CODE_PLUGIN_DIRS` (in that profile's
`settings.json` `env`), and turn off the installed `hexa@hexa` there. An interactive CLI session reloads the mod at
the end of each turn that edits it; a desktop session reads it at start, so run `/reload-plugins` there (it works only
while the session is idle).

## Checks

```
claude plugin test hexa-claude-mod        # the test suites, against the engine itself
claude plugin validate hexa-claude-mod    # the manifest, the engine's rules, and a type check
claude plugin validate .         # the marketplace
python3 scripts/check-cycles.py  # no import cycles among the modules
python3 scripts/check-layers.py  # the shared layer reaches no engine (--map: which modules are pure, and why not)
python3 scripts/check-shipped.py # what git holds imports nothing git does not hold (release/publish.sh runs it too)
```

- Tests erase types, so they cannot see a wrong type import: keep `validate` at no `error TS`.
- `test/services.test.tsx` checks every extension rule against a fixed corpus (`test/services.golden.ts`). A move that changes
  an answer fails it; a deliberate change rewrites the golden file.
- A test drives Hexa through the engine: it mounts the pane, presses by key, raises tool calls and commands, and
  answers what Hexa asks of the engine (`process.run`, `fs.read`, `env.get`…) with mocks.

```mermaid
flowchart LR
  edit[edit src/] --> test[claude plugin test hexa-claude-mod]
  test --> validate[claude plugin validate hexa-claude-mod<br/>no error TS]
  validate --> reload[/reload-plugins in a dev profile/]
  reload --> look[look at the pane]
```

## The shared layer

The plugin folder is what installs, and the engine loads only the mod's own files, so the parts another program can
run are a layer inside `hexa-claude-mod/src`, kept honest by `scripts/check-layers.py`: no `$` call, nothing from `claude-code`,
nothing under `engine/`, no `.tsx`. Such a program runs that layer under Node 23.6 or later, which strips the types
itself, with a resolve hook for the extensionless imports the engine accepts. Import a type with `import type`: Node
keeps a plain import of a type and fails on it. A module with both kinds keeps its pure part in a leaf (`text.ts`,
`names.ts`).

```mermaid
flowchart LR
  subgraph shared [hexa-claude-mod/src, shared layer]
    names[names.ts<br/>said, take, pin] --- calls[calls.ts] --- tr[transcript.ts<br/>scanTranscript] --- ext[ext/ rules] --- sum[usage-sum.ts]
  end
  mod[the mod<br/>intake.ts, the engine's $] --> shared
  other[another program<br/>Node, node:fs] --> shared
```

## Engine rules to keep

- `$` is passed only into function declarations named at the call; never into a function held in a table.
- An atom is read or written only in its own file (`readX`/`updateX` accessors).
- A module's `let` is reassigned only inside that module, and the render never reads one: what a card shows is in an
  atom (`live` for Hexa's own doings). Never flip a value only to force a redraw.
- A card takes `cx` alone, never `$`: it reads the World through `cx` and presses through `cx.act`. A new card is a
  line in `pane/card-list.ts` and in `CARDS` (`pane/cards.tsx`).
- Never name a variable `h` (the JSX factory).
- No `flexBasis`, no `maxLines`; Svg sizes in whole pixels; absolute positions in whole cells.
- A Button draws its own font and insets its label: keep labels that must line up as Text.
- A hidden hover card (`display: "none"`) has no `key`.

## Releases

Work goes to a release-candidate branch and is tried locally first. A release folds it into `main`; a CI pipeline then
publishes only the paths on a fixed include list to the public repository, as one commit.

```mermaid
flowchart LR
  feat[feature/N-slug<br/>tested locally] -- merge --> rc[rc<br/>features together]
  rc -- merge --> dev[dev] --> devrel[semantic-release<br/>X.Y.Z-dev.N, tag on dev] --> pubdev[(public repo, dev)]
  dev -- merge --> main[main] --> stable[semantic-release<br/>X.Y.Z, Hexa X.Y.Z, tag] --> public[(public repo, main)]
```

**The publish pipeline** runs the checks first (layers, cycles, shipped files, the shared layer's tests under Node, and
`claude plugin validate`/`test` where the runner has Claude Code). A change is a `feature/N-slug` branch, tested locally, then
merged into rc, where features meet; rc publishes nothing. A merge of rc into dev publishes a dev build; a merge of dev
into main a stable release, and dev and rc take the release commit (a fast-forward, or a merge when one moved on). The first stable release, while the public repo has no stable tag, also starts the public history over.

**semantic-release** reads the commits since the last release tag as Conventional Commits: `feat` bumps the minor,
`fix`, `perf` and `refactor` the patch, a breaking change (`type!:`, `BREAKING CHANGE:`) the minor while the version is
0.x; anything else releases nothing. dev is a prerelease branch (`X.Y.Z-dev.N`, tags `vX.Y.Z-dev.N`), main the release
branch (`vX.Y.Z`). Its exec step sets the version in `plugin.json` (for stable also the changelog's heading) and runs
the publish script with `VERSION`; a stable release commits `Hexa X.Y.Z`. A dry run belongs in a clone of its own:
semantic-release fetches its branches into the local `main` and `rc` refs, and in a worktree those are the main
checkout's own branches.

Two channels: `main` is stable (marketplace `hexa`), the public `dev` branch is dev (marketplace `hexa-dev`). A dev
build is the same public paths with the marketplace renamed `hexa-dev` and the version `X.Y.Z-dev.N`, so
`claude plugin update hexa@hexa-dev` takes every one. Every change goes out on dev before it is released on main, and
each release also lands on dev, so dev is never behind stable. Hexa reads its channel from where it was installed (`channelOf`
in shared/install.ts) and switches it from Settings (config/channel.ts): add the other marketplace if missing, install,
hand the settings over through `<hexa home>/channel/handoff.json` (each copy has its own store and options), enable it,
disable this one.

**The public repo's checks** (structure, the shared layer's tests, a secret scan, `claude plugin validate`/`test`) run
in the pipeline before anything is published and reach GitHub as commit statuses on the published commit
(`hexa/structure`, `hexa/leaks`, …): the publish script lists the ones the pipeline noted as `Check: <context> |
<description>` lines in the commit's message, and a workflow in `.github/` posts them. Only what needs GitHub itself
runs there: CodeQL and OpenSSF Scorecard. The commit the publish script pushes is signed with an SSH key, and the
signature is checked first, so GitHub shows it Verified. Each build also pushes its signed tag `vX.Y.Z`, and a workflow in
`.github/` makes a GitHub release of it (a prerelease for a dev build).
