# Hexa documentation

Hexa is a Claude Code mod: a read-only pane beside the chat that shows everything the current session touches (its
plan, cost and limits, the agents and sessions it runs, the merge requests and pipelines it works on, tickets, threads,
links, connectors, prod roles and risky actions) and nothing else.

| Document | What it covers |
|---|---|
| [Install](install.md) | Channels (stable, dev), updates, requirements, rolling it out to a company |
| [Hexa internals](internals.md) · [українською](internals.uk.md) | How Hexa works end to end, with diagrams and a glossary of its terms; the same as one illustrated page: [internals.html](internals.html) |
| [Architecture](architecture.md) | How Hexa is built today: the engine it runs in, its layers, how data comes in, is kept, fetched and drawn |
| [Extensions](extensions.md) | How Hexa knows a service: its own extensions, yours in TypeScript, and how to write one |
| [Configuration](configuration.md) | Settings per account, `~/.hexa`, the layout file that sets tabs and cards |
| [Usage and cost](usage.md) | What the Usage tab counts, where each figure comes from, the formula |
| [Development](development.md) | Running Hexa from a checkout, tests, type checks, how a release is made |
| [Architecture: where it goes next](architecture-next.md) | Structural problems found in review, the target architecture and the steps to it |

The diagrams are [Mermaid](https://mermaid.js.org): GitLab and GitHub draw them in place.
