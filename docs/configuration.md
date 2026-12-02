# Configuration

Hexa is configured in three places, each for a different reach:

```mermaid
flowchart TB
  uc[userConfig in Claude's settings<br/>/config: the shared defaults] --> acc
  acc[$.store settings:account:&lt;org&gt;<br/>the Settings card, /hexa on / off] --> eff((what this account sees))
  home[~/.hexa/<br/>config/layout.json, extensions/] --> eff
```

## Settings, per account

`userConfig` (in `hexa-claude-mod/.claude-plugin/plugin.json`) is shared by every Claude that reads the same config folder. Two
accounts on one machine (a personal one and a company one in the desktop app) would share it, so the Settings card and
`/hexa on|off` write over it per account: `$.store` key `settings:account:<org>`. `loadOpts` layers them.

| Setting | Default | |
|---|---|---|
| Hexa pane (`sessionPane`) | off | the pane and everything it watches; `/hexa on|off` |
| Progress band | off | plan progress and cost above the prompt |
| Hexa button above the prompt | off | ⬡ Hexa, shown while the pane is closed |
| Anime extras | off | the avatar, her moods and speech; off removes all of it |
| Hexa speech | on | her speech clouds (needs Anime extras); `/hexa-say <line>` makes her say one |
| Hexa name | Hexa | |
| Channel | stable | stable (releases) or dev (every build to try); switches the installed copy, then `/reload-plugins` ([install.md](install.md#channels)) |
| Update automatically | off | puts in a new version as soon as the marketplace has one |
| Nerd Font icons (`nerdFont`) | off | in a terminal whose font is a Nerd Font (MesloLGS NF, Cascadia Code NF, JetBrains Mono NF...), the pane's icons come from it; shown in Settings in the terminal only (fonts: [install.md](install.md#requirements)) |
| Avatar size (`cliAvatar`) | auto | with Anime extras on, her picture in a terminal: `auto` (40 x 20 cells in a wide Now card, else 32 x 16), `large` (40 x 20 where it fits), `small` (32 x 16), `face` (her face as a kaomoji only); shown in Settings in the terminal only |

## `~/.hexa`

Hexa's own folder beside Claude's. It is shared by every Claude profile on the machine, and no Hexa update touches it.
`HEXA_HOME` moves it.

```
~/.hexa/
  config/
    layout.json          the tabs and their cards
  extensions/
    bitbucket/           an extension: everything about it here
      index.ts           the extension (TypeScript)
      config.json        its settings
      token              its secret: Hexa reads it and sends it only to the extension's hosts
```

## The layout: tabs and cards

`config/layout.json` says which tabs the pane has and which cards each holds, in order. Hexa reads it again within
two seconds of a change; a broken file keeps the last good layout and says why in `/hexa layout`.

```json
{
  "tabs": [
    { "label": "Work", "cards": ["agents", "pipeline", "creative", "mrs", "jira", "slack"] },
    { "label": "Usage", "cards": ["usage"] },
    { "label": "More", "cards": ["links", "status", "feedback", "settings"] }
  ]
}
```

| Card | What |
|---|---|
| `agents` | subagents and the sessions this one started |
| `pipeline` | Work in progress: commits, MRs, pipelines, deploys |
| `creative` | Blender, Resolve, renders |
| `mrs` | Merge requests |
| `jira` | Jira tickets |
| `slack` | Slack threads |
| `usage` | cost, cache, tokens |
| `links` | links |
| `status` | connectors and CLI logins |
| `feedback` | report a bug or request a feature: Hexa's site, its form filled in with your setup |
| `settings` | Settings |

A card in no tab is hidden; Settings always stays reachable (it is added to the last tab when left out). A tab you are
not on shows the counts and dots of its cards, so a card moved to another tab takes its signal along.

Changing it:
- by hand, in the file;
- from the chat: "move Jira to More", "put Usage first". Claude changes it through Hexa's deferred `layout` tool;
- `/hexa layout` shows it, `/hexa layout reset` writes the default.

## Commands

| Command | What |
|---|---|
| `/hexa on` / `/hexa off` | the pane for this account |
| `/hexa refresh` | fetch everything now (also ↻ in the Now card) |
| `/hexa layout [reset]` | the layout file, or the default back |
| `/hexa extensions [add <name> \| sync]` | what is loaded; make an example; copy TypeScript ones in now |
| `/hexa debug on` / `off` | write what the pane does (every scroll move, render, press and focus move) to `~/.hexa/debug/pane.log`, to send with a bug report |
