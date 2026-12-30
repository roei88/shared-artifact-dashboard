# Pitfalls

Each of these happened on a real board.

## Data

- **Frozen snapshot data.** `var o=d.data(); o.id=...` throws in strict mode, and every live answer was silently lost for a day. Copy first. The pretend database freezes data too (test 1 and 8).
- **Times from the future.** Hand-written `updatedAt` values ahead of the clock made people's own edits look older, and they were dropped. Only `board_write.py` sets times.
- **Page that publishes itself.** An earlier design kept a copy of the data in the page and republished it. Every publish reloaded every open board, and one bad condition made 240 versions in an afternoon. The page now holds no data and never publishes.
- **Saved on my screen only.** A failed save that is only announced is lost. Unsaved edits stay in the browser and are sent again (test 10).
- **Saved copy treated as current.** `fromCache` data must never replace confirmed data (test 8).
- **Reconnect wait that only grows.** It must reset on confirmed data and be cut short when the tab is shown (test 9).
- **Text and lists saved over someone else's.** Free text (note, desc, answer) and lists (files, labels) are merged by `updateDoc()`, which reads the document before it saves one of them. Every other field: the later change wins.
- **A deletion that never arrived hid the document for good.** After a minute without the deletion in the database, the document is shown again.
- **Reused numbers.** Count deleted items through the log, and wait for the log to arrive (test 59).
- **A list filtered by project used for backup or export.** Use the `all...` arrays.
- **Ids changed.** Renaming `project.id` or `storage_prefix` on a live board orphans documents or unsaved edits.
- **A value taken for safe because the page only writes numbers there.** Anyone with write access can put any text in any field. Use `el()` and `textContent`; where HTML is built as text (`exportHtml()`), every value goes through `escapeHtml()` or is made a number (test 58).
- **Question hidden in a note.** Nobody saw it. Assign it and move it to review.

## Menus, forms, files

- Menus must not close on `resize`: the claude.ai frame changes size as the mouse moves (test 3).
- Do not rebuild a `<select>`'s options on refresh: it closes an open list.
- Keep form text in a variable and redraw from it; wait with redraws while someone types.
- "Click outside closes": listen in the capture phase and ignore targets that left the document.
- Links with `target=_blank` to assets are blocked in claude.ai: show images in the page, save files through `downloads`.
- "This browser isn't supported" instead of the board: Safari, and other browsers that block cookies of other sites, can refuse an Artifact. On a Mac, turning off "Prevent cross-site tracking" (Safari, Settings, Privacy) helped several people. On an iPhone it did not, so the board may not open there at all. Open issue: https://github.com/anthropics/claude-code/issues/108712

## Layout

- Controls 2 px taller than the rest: missing `box-sizing:border-box`.
- A row that fits at 1280 wraps when "clear" appears. Test with a filter on (test 5).
- `space-between` makes huge gaps. Use capped spacers.
- On a phone, `overflow:hidden` cut off buttons nobody missed for weeks. Click them in a test.
- `flex-wrap` in a tall panel spreads lines apart: `align-content:flex-start`.
- Before a new class name, search `assets/src/` for it.

## Work

- A change that was built but not published was reported as done. Say first what is live.
- A patch that fails half way. Check everything, then write once (`patch_util.py`).
