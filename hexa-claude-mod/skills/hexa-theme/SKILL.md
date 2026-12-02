---
name: hexa-theme
description: Make a colour theme for the Hexa pane (the Hexa plugin's session pane beside the chat). Use when someone asks for a Hexa theme, to recolour the Hexa pane, or to change its colours, plates, lines or state colours.
---

# Writing a Hexa pane theme

A Hexa theme is one JSON file: a name and colours by role. Hexa recolours its finished pane and the band above the
prompt with it, on the desktop and in the terminal; the layout never changes. A role the theme leaves out keeps
Hexa's colour, and Settings → Pane theme → Default puts all of Hexa's colours back. A theme is data, not code: Hexa
only reads it, so it needs no reload.

## Where the file goes

One file per theme, in Hexa's home (`~/.hexa`, or the folder `HEXA_HOME` names):

```
~/.hexa/themes/<name>.json
```

`<name>` is 2–31 lowercase letters, digits and dashes, starting with a letter; it becomes the theme's id. Themes live
here only: not in `~/.hexa/extensions`, and never in Hexa's own folder.

`/hexa themes add dusk` writes a finished example, `~/.hexa/themes/dusk.json`, to start from.

## The file

```json
{
  "label": "Harbour",
  "colors": {
    "plate": "rgba(60,140,190,0.10)",
    "line": "rgba(60,140,190,0.30)",
    "track": "rgba(60,140,190,0.30)",
    "accent": "#3a86c0",
    "success": "#3a9474",
    "warning": "#b07f22",
    "error": "#d05a58"
  }
}
```

- `label` is what Settings shows (the file's name when left out).
- Colours are `#rrggbb`. The fills (`plate`, `line`, `track`, `tip`) may also be `rgba(r,g,b,a)`; the text roles take hex
  alone (a terminal draws them as given). An unknown role or a colour in another form is left out, and `/hexa themes`
  names it.

## The roles

| Role | Where Hexa draws it |
|---|---|
| `plate` | tiles, insets and groups inside a card (a fill) |
| `line` | card borders |
| `track` | the empty part of a bar, a ring or a spinner |
| `tip` | a hover card's plate (opaque: it lies over rows) |
| `tipText`, `tipDim` | a hover card's text and its secondary text |
| `accent` | links, presses, running jobs, the open tab |
| `success`, `warning`, `error` | passed, waiting or risky, failed |
| `merged` | a merged request, a plan |
| `claude` | Claude's own mark and orange |
| `muted` | secondary text: ages, counts, hints |
| `text` | primary text (a text with no colour of its own takes it) |

Leave a role out unless you mean to change it. Leaving out `text` keeps the app's own text colour, which follows the
app's light or dark scheme by itself; set it only for a theme meant for one scheme.

## It must read on a light and a dark scheme

Hexa cannot tell which scheme the app shows, so one theme is drawn on both:

- `plate`, `line` and `track` see-through (`rgba(…, 0.08–0.30)`): they lighten a dark pane and darken a light one.
  An opaque plate puts dark text on a dark plate on one of the two schemes.
- State and accent colours as mid-tones: relative luminance about 0.14–0.30 reads at 3:1 or more on white and on
  near-black alike. Bright pastels vanish on white; deep colours vanish on black.
- `tip` stays a dark pop-up on both schemes, with light `tipText` and `tipDim`.
- In a terminal Hexa draws no fills, so only the text colours of the roles show; the terminal draws them as given.
- Under a daltonized terminal theme (`dark-daltonized`, `light-daltonized`) the states keep the terminal's own colours,
  blue and orange for those who need them: `success`, `warning`, `error` and running (with links, which share its
  colour there) are not taken from the theme. The theme still colours the rest. Do not try to work around it.

Check it, don't eyeball it. With Node:

```
node <this skill's folder>/contrast.mjs ~/.hexa/themes/<name>.json
```

It puts each colour over the light (`#ffffff`) and the dark (`#191919`) pane and prints every pair with its WCAG ratio:
text 4.5, muted, states and accent 3, lines and tracks 1.3. Fix every `LOW` line and run it again. Without Node, work
the same ratios out by the WCAG 2 formula, a see-through colour first blended over the pane.

## Pick it

1. `/hexa themes` lists the themes in the folder and what is wrong in any of them; fix what it names. Hexa reads the
   folder every few seconds by itself.
2. Settings (the More tab) → Pane theme → the theme's name. The choice is per account; Default brings Hexa's colours
   back.

Tell the person to look at the pane with the app's light and dark theme both, and in a terminal if they use one.
