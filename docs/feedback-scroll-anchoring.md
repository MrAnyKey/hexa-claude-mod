A plugin pane creeps up by itself after a press on a link in it (desktop; scroll anchoring on the pane's scroller)

After a press on a `Link` in a mod's `Pane` (a long pane, scrolled down), the pane's window moves up 15–22 px at each
drawing of the pane, and since a move draws the pane again, it keeps creeping by itself until the top. The same with an
interactive `Svg` and a pressed `Button` (earlier reports below).

Cause, measured in the desktop's DevTools (Developer Mode, the renderer of claude.ai/epitaxy):

- the desktop makes the pane's DOM anew at every drawing, the mod's tree unchanged (the focused link gets `focusout`
  with `relatedTarget` null, the element is gone), and gives the focus back to the new link with
  `focus({ preventScroll: true })` — that call itself moves nothing;
- the pane's scroller (`div.pointer-events-auto.isolate…`, computed `overflow-anchor: auto`) is anchored by the
  browser's scroll anchoring, whose priority candidate is the focused element: each time the focused node is replaced,
  the browser shifts `scrollTop` (-15…-22 px, one row) between the `focusout` and the refocus.

Proof: with `overflow-anchor: none` set on that scroller by hand, eight refocusings in a row and `scrollTop` did not
move (2456 throughout); without it, each one moved it.

Suggested fix (either): `overflow-anchor: none` on the scroller of a pane whose scroll the engine drives (`ui.scroll`);
or keep the DOM nodes of a drawing whose tree did not change (the refocus then lands on the same node, and nothing is
re-anchored).

Repro: a Pane long enough to scroll, with a `Link` in a row near its end; scroll to the end, press the link (it opens),
leave the pointer off the pane. The pane creeps up a row at a time.

Earlier (same scroller): an interactive `Svg` 84 px tall pulled the wheel scroll back (282 of 1562 moves; 1 of 413 with
`overflow-anchor: none`); a pressed `Button` kept the focus and pulled the scroll back (a mod works around it by drawing
the pressed button under another key).
