# Install

## Stable

In Claude Code:

```
/plugin marketplace add MrAnyKey/hexa-claude-mod
/plugin install hexa@hexa
```

Then turn the pane on (it is off until you do):

```
/hexa on
```

`/hexa off` turns the pane off again.

## Channels

The **stable** channel above gets releases only. The **dev** channel gets every build to try, from the `dev` branch:

```
/plugin marketplace add https://github.com/MrAnyKey/hexa-claude-mod.git#dev
/plugin install hexa@hexa-dev
```

Keep one channel enabled at a time (with both, only one copy's hooks load). The Channel row in Settings switches an
installed Hexa between them, settings included, and asks for `/reload-plugins`; by hand, `claude plugin disable` one and
`enable` the other. Never `plugin marketplace remove` to switch: it deletes the plugin's data and options.

## Updates

Hexa checks its marketplace every 30 minutes and offers a newer version in the Now card with one press; the
**Update automatically** setting puts it in without asking. Either way it asks for `/reload-plugins`.

## Requirements

- Claude Code with mods (2.1.330 or later).
- `glab` signed in for GitLab merge requests and pipelines, `gh` for GitHub pull requests and checks (each only if
  you use that forge). Forgejo and Gitea need nothing: with a Forgejo MCP server in the session their pull requests
  show their title, state and checks, without one they are shown as links.
- The Atlassian MCP connected for Jira titles and statuses.
- In a terminal (the CLI): a monospaced font with the common Unicode shapes the pane draws (✓ ✗ ● ○ ‖ ■ □ ◆ ↗ ↑ ›,
  box drawing, the blocks ▁ to █). Cascadia Code or Mono, Consolas, Menlo, SF Mono and DejaVu Sans Mono have them, or
  the terminal takes them from a fallback font. A link in the pane is a press in any terminal: it opens the address
  with the system's own opener (the default browser), so a terminal without hyperlinks prints no addresses.
- For icons in the terminal (the **Nerd Font icons** setting, off by default): a [Nerd Font](https://www.nerdfonts.com/)
  as the terminal's font, best its "Mono" variant so every icon takes one cell (MesloLGS NF, CaskaydiaCove Nerd Font
  Mono, JetBrains Mono Nerd Font Mono). Any patched version works: the pane uses the Font Awesome, Octicons and Devicons
  icons every Nerd Font carries. A terminal does not tell a program its font, so the setting is yours to turn on.

## Rolling it out to a whole company

Add the marketplace and enable the plugin in managed settings, so every Claude Code install gets it:

```json
{
  "extraKnownMarketplaces": { "hexa": { "source": { "source": "github", "repo": "MrAnyKey/hexa-claude-mod" } } },
  "enabledPlugins": { "hexa@hexa": true }
}
```

People still turn the pane on themselves with `/hexa on`.

## Develop

Running Hexa from a checkout, the tests and how a release is made: [development.md](development.md).

```
claude plugin validate hexa-claude-mod
claude plugin test hexa-claude-mod
```
