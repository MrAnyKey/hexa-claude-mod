# Security policy

## Reporting a vulnerability

Please report a vulnerability through the feedback form on the website:
[hexa.mranykey.com/#feedback](https://hexa.mranykey.com/#feedback), **Report a bug**, with "Security" at the start of the
title. What you send there is not public. This repository takes no issues or pull requests.

Say what is affected (the version from `hexa-claude-mod/.claude-plugin/plugin.json`, the card or extension), how to reproduce it,
and what an attacker could do with it.

## Supported versions

Only the latest release on the stable channel (`main`, marketplace `hexa`) and the latest build on the dev channel
(`dev`, marketplace `hexa-dev`) get fixes.

## What Hexa does and does not do

Hexa is read-only against the services it shows: it reads through `glab`/`gh` GET requests, HTTPS GETs to hosts an
extension declares, and MCP tools whose names carry no write verb; everything else is refused before it runs
(`hexa-claude-mod/src/engine/exec.ts`, `hexa-claude-mod/src/ext/reader.ts`). A way around that rule is a vulnerability; please report it.
