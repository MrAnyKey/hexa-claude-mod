# Security policy

## Reporting a vulnerability

Please report a vulnerability privately through GitHub: the repository's **Security** tab → **Report a
vulnerability** (private vulnerability reporting). Do not open a public issue for it.

Say what is affected (the version from `plugin/.claude-plugin/plugin.json`, the card or extension), how to reproduce it,
and what an attacker could do with it.

## Supported versions

Only the latest release on the stable channel (`main`, marketplace `hexa`) and the latest build on the dev channel
(`dev`, marketplace `hexa-dev`) get fixes.

## What Hexa does and does not do

Hexa is read-only against the services it shows: it reads through `glab`/`gh` GET requests, HTTPS GETs to hosts an
extension declares, and MCP tools whose names carry no write verb; everything else is refused before it runs
(`plugin/src/engine/exec.ts`, `plugin/src/ext/reader.ts`). A way around that rule is a vulnerability; please report it.
