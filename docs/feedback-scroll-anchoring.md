A plugin pane's wheel scroll is pulled back while it holds an interactive Svg (desktop, Windows)

A mod's Pane that draws `<Svg isInteractive>` gets its wheel scroll pulled back against the person's move: in a
15 s record, 282 of 1562 scroll moves of the pane's scroller went the other way. It stops after any click
anywhere, and does not happen with the same picture drawn without `isInteractive` (about 1%).

Cause, measured in the desktop's DevTools: the browser's scroll anchoring on the pane's scroller (the element
with classes `pointer-events-auto isol…`, computed `overflow-anchor: auto`). With `overflow-anchor: none` set on
that element by hand and the picture still interactive, 1 of 413 and 1 of 370 moves went back.

Ruled out in the same DOM: no script sets the scroll position (no scrollTop, scrollTo, scrollBy or
scrollIntoView call during the pull-backs); no iframe is created, removed or loaded; no focus move happens.

Suggested fix: `overflow-anchor: none` on the scroller of a pane whose scroll the engine drives (`ui.scroll`).

Repro: a Pane long enough to scroll, an interactive Svg (84 px tall) a little below the first screen, other
cards above and below it; switch to that view, then turn the wheel up and down over the picture without
clicking.
