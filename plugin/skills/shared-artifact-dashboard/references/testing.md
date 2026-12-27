# Testing a board

`node test_board.js <built.html>` opens the built page in the installed Chrome over a pretend database and acts like a person: real mouse clicks (a covered or hidden button fails), typing, writes, dropped connections, failed saves. It looks for the texts of the language the page was built in, so run it on a board in each language. Build that board from an example config (`board.config.example.json`, `board.config.example.he.json`): many expectations name its key prefix and fit its names, so on another config some tests fail without a fault in the page. Tests run side by side and take about a minute, because two of them wait for real timeouts. `py -m unittest` in the repository's `tests/` covers the scripts, and `tests/test_writer_on_page.js` the way from a request to an open board. `tests/test_lang_on_page.js` opens the board in every language and in a made-up left-to-right one, and checks direction, menus, arrow keys, and that the page and `board_write.py` write the same log text.

While you work on one thing, `--only 7,58` runs just the tests with these numbers. Run all of them before you publish.

## The pretend database (`board_browser.js`)

`open({width, dark, data, noDb, canWrite, owner, mute, tour})` gives a page with `run`, `until`, `click`, `type`, `key`, `select`, `shot`, `errors`. In the page, `window.__m` has `store`, `writes`, `failWrites`, `mute`, `emit(col, fromCache)`, `drop(col)` and `apply(ops)`, which follows the version rules of `db_write`. `data()` is frozen, as on the platform. The tour of a first visit stays closed unless `tour: true`.

It does not imitate: assets, downloads, the Google Docs copy, access rules, the claude.ai frame. Check those on a private test artifact. It also reaches no other site: SortableJS, html2canvas, jsPDF and the web fonts are missing, so test 52 puts a stand-in for SortableJS in the page and test 54 checks the page without them.

## Writing a test

- One numbered test per behaviour, its measured values in the message.
- Check what a person sees, or what was written, not internal variables.
- Break the feature once and see the test fail. A test that cannot fail is worse than none.
- Measure layout with a filter on and a long project name, not only the clean start.
- Never loosen a test to pass. When a design change was asked for, change the expectation and say so.

## Worth covering when you touch the area

- Data: two people edit the same text; an item deleted while open; numbers after a delete; a version template that fails half way; project switch.
- One line and rows: Enter, a pasted list, undo, a line that is too long, an old long line, leaving in the middle.
- Menus: open menu during resize and data updates; Escape; focus returns.
- Files: preview, viewer keys, no links that open a new tab.
- Layout: 1280, 1440, 1600, 1920, 390; light and dark; contrast 4.5:1.
