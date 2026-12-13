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
| Avatar art (`avatarArt`) | Hexa | with Anime extras on, your own art in Hexa's place, from `~/.hexa/avatars` ([below](#your-own-avatar-art)); shown in Settings once a folder is there; per account |
| Pane theme (`paneTheme`) | Default | the pane's colours: Default (Hexa's own) or a theme from `~/.hexa/themes` ([below](#pane-themes)); per account, on the desktop and in the terminal |

## `~/.hexa`

Hexa's own folder beside Claude's. It is shared by every Claude profile on the machine, and no Hexa update touches it.
`HEXA_HOME` moves it.

```
~/.hexa/
  config/
    layout.json          the tabs and their cards
  themes/
    dusk.json            a pane theme: its name and colours by role
  avatars/
    kira/                your own art in Hexa's place: frames by mood, avatar.json with its name
  extensions/
    bitbucket/           an extension: everything about it here
      index.ts           the extension (TypeScript)
      config.json        its settings
      token              its secret: Hexa reads it and sends it only to the extension's hosts
```

## Pane themes

A pane theme is one JSON file in `~/.hexa/themes`: `<name>.json`, its name the theme's id (2–31 lowercase letters,
digits and dashes, starting with a letter). Settings → Pane theme lists Default and every theme there (per account);
the picked one recolours the finished pane and the band above the prompt in one last pass, on the desktop and in the
terminal. A role the theme leaves out keeps Hexa's colour, and the layout never changes. A theme is data, not code:
Hexa only reads it, every few seconds, so a new or changed one needs no reload. `/hexa themes` lists them and says
what is wrong in any (an unknown role, a colour not `#rrggbb`, or `rgba()` outside the fills `plate`, `line`, `track` and
`tip`, broken JSON); `/hexa themes add dusk` writes an example that reads on both schemes.

```json
{ "label": "Dusk", "colors": { "plate": "rgba(150,110,200,0.10)", "accent": "#8a6fd6", "success": "#3a9474" } }
```

| Role | Where Hexa draws it |
|---|---|
| `plate` | tiles, insets and groups inside a card |
| `line` | card borders |
| `track` | the empty part of a bar, a ring or a spinner |
| `tip`, `tipText`, `tipDim` | a hover card's plate, its text and its secondary text |
| `accent` | links, presses, running, the open tab |
| `success`, `warning`, `error`, `merged`, `claude` | the states' colours, in text and inside pictures (pills, rings, bars) |
| `muted`, `text` | secondary and primary text |

Hexa cannot tell whether the app shows a light or a dark scheme, so one theme is drawn on both: plates, lines and
tracks see-through (`rgba`), state colours mid-tones, a hover card a dark pop-up. In a terminal there are no fills, and
the roles' text colours are drawn as given; under a daltonized terminal theme the states (success, warning, error,
running) keep the terminal's own colours. Ask Claude for one ("make me a Hexa theme"): the `hexa-theme` skill
shipped with Hexa writes it and checks its contrast.

## Your own avatar art

With Anime extras on, your own art can stand in Hexa's place: one folder in `~/.hexa/avatars/<name>/` (2–31 lowercase
letters, digits and dashes), picked in Settings → Avatar art, per account. Hexa reads the folder every few seconds,
no reload.

```
~/.hexa/avatars/kira/
  avatar.json          {"name": "Kira"}
  idle-1.webp          frames by mood, as Hexa's: <mood>-<n>.webp or .png, played in order
  idle-2.webp
  thinking-1.webp
  …
```

- **Moods**: `idle` (at least), `listening`, `thinking`, `working-terminal`, `reading`, `searching`, `editing`,
  `delegating`, `success`, `error`, `waiting-for-you`, `sleeping`, `prod`, `prod-read`, `agents`. A mood with no
  frames shows `idle`; with no `idle`, the first mood there stands in.
- **Size**: square frames, about 96 × 96; a mood's frames together under about 90 KB (the pane takes one picture of at
  most 128 KB), else every other frame is left out.
- **Name**: your art goes by the name in `avatar.json` (its greeting, the bubble by it, `/hexa-say`). Hexa's name is
  hers: art named Hexa, in any spelling, goes by no name, and `/hexa avatars` says so. No name: no bubble, and the
  greeting is a plain "hi".
- **Where**: the desktop draws it. A terminal shows no picture for your art (Hexa's terminal picture is drawn from her
  own art at build time); its words still show.
- `/hexa avatars` lists the folders, their names and moods, and what is wrong in any.

## The layout: tabs and cards

`config/layout.json` says which tabs the pane has and which cards each holds, in order. Hexa reads it again within
two seconds of a change; a broken file keeps the last good layout and says why in `/hexa layout`.

```json
{
  "tabs": [
    { "label": "Work", "cards": ["agents", "pipeline", "creative", "mrs", "jira", "docs", "slack", "meetings"] },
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
| `docs` | the Google documents the session read or edited, by their Drive folder |
| `meetings` | in a session that has to do with meetings: today's from your Google Calendar connector, the meetings of the session's documents and its Meet links, with their documents |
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
- `/hexa layout` shows it, `/hexa layout reset` writes the default;
- Settings → Layout, or `/hexa layout dev|manager|minimal`: the layouts Hexa ships. **Dev** is the default above;
  **Manager** is Day (Meetings, Docs, Jira, Links), Usage, More (the rest); **Minimal** is Work (helpers, pipelines,
  merge requests, Docs) and More (the rest). Each holds every card, only the order differs. Over a layout of your own, Settings asks for a second press before it replaces it.

With the Meetings card in the layout, Hexa reads today's events from your Google Calendar connector itself, read-only,
every three minutes, once for all your sessions; it keeps an event's time, title, Meet link and attached documents, never who is invited. The Now
card names the session's own meeting today (one it holds a document or the Meet link of), else the soonest; the band
warns of the soonest, amber two minutes either side of its start. The Meetings card shows only in a session that has
to do with meetings: it used the calendar, holds a Meet link or a meeting's document. A document of the session that
no meeting of today holds is looked up in the calendar, two weeks either side, and its meeting shows with its date.
While a meeting runs every meeting title reads "Meeting" (Settings → Hide meeting titles: In meetings | Always). Without the card (a layout of your own that leaves it out) nothing of the calendar is read; without a calendar
connector the card shows only the Meet links the session holds.

## Commands

| Command | What |
|---|---|
| `/hexa on` / `/hexa off` | the pane for this account |
| `/hexa refresh` | fetch everything now (also ↻ in the Now card) |
| `/hexa layout [dev \| manager \| minimal \| reset]` | the layout file; a shipped layout; or the default back |
| `/hexa themes [add dusk]` | the themes in `~/.hexa/themes` and what is wrong in any; write the example |
| `/hexa avatars` | the art in `~/.hexa/avatars`, its names and moods, and what is wrong in any |
| `/hexa extensions [add <name> \| sync]` | what is loaded; make an example; copy TypeScript ones in now |
| `/hexa debug on` / `off` | write what the pane does (every scroll move, render, press and focus move) to `~/.hexa/debug/pane.log`, to send with a bug report |
| `/hexa debug bisect` | a scroll check: the pane drawn with one kind of element left out at a time |
| `/hexa perf` | how long the pane's last renders took |
| `/hexa-say prod \| read \| ask \| <text>` | the avatar says a line (with Anime extras on) |
