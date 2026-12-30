# Testing a board

`node test_board.js <built.html>` opens the built page in the installed Chrome over a pretend database and acts like a person: real mouse clicks (a covered or hidden button fails), typing, writes, dropped connections, failed saves. It looks for the texts of the language the page was built in, so run it on a board in each language. Build that board from an example config (`board.config.example.json`, `board.config.example.he.json`): many expectations name its key prefix and fit its names, so on another config some tests fail without a fault in the page. Tests run side by side, and one that waits lets another one start (`run_queue.js`), so all of them take about a minute and a half: the longest waits for real timeouts. `--only 7,58` runs just those, and `BOARD_PAGES=<n>` sets how many work at the same time. `py -m unittest` in the repository's `tests/` covers the scripts, and `tests/test_writer_on_page.js` the way from a request to an open board. `tests/test_lang_on_page.js` opens the board in every language and in a made-up left-to-right one, and checks direction, menus, arrow keys, and that the page and `board_write.py` write the same log text.

## The pretend database (`board_browser.js`)

`open({width, dark, data, noDb, canWrite, owner, mute, tour})` gives a page with `run`, `until`, `click`, `type`, `key`, `select`, `shot`, `errors`. In the page, `window.__m` has `store`, `writes`, `failWrites`, `mute`, `emit(col, fromCache)`, `drop(col)` and `apply(ops)`, which follows the version rules of `db_write`. `data()` is frozen, as on the platform. The tour of a first visit stays closed unless `tour: true`.

It does not imitate: assets, downloads, the Google Docs copy, access rules, the claude.ai frame. Check those on a private test artifact. It also reaches no other site: SortableJS, html2canvas, jsPDF and the web fonts are missing, so test 52 puts a stand-in for SortableJS in the page and test 54 checks the page without them.

## Writing a test

- One numbered test per behaviour, its measured values in the message. It stands in the file of its subject in `scripts/board_tests/`; what more than one file uses is in `helpers.js` there. Two tests with one number stop the run.
- Check what a person sees, or what was written, not internal variables.
- Break the feature once and see the test fail. A test that cannot fail is worse than none.
- Measure layout with a filter on and a long project name, not only the clean start.
- Wait with `sleep` and `p.until` that the test is given, so that others run meanwhile. Wait for what should happen with `until`; a fixed `sleep` is only for showing that something does not happen.
- `{ first: true }` for a test of 30 seconds or more, `{ alone: true }` for one that measures time or how busy the page is.
- Never loosen a test to pass. When a design change was asked for, change the expectation and say so.

## Worth covering when you touch the area

- Data: two people edit the same text; an item deleted while open; numbers after a delete; a version template that fails half way; project switch.
- Menus: open menu during resize and data updates; Escape; focus returns.
- Files: preview, viewer keys, no links that open a new tab.
- Layout: 1280, 1440, 1600, 1920, 390; light and dark; contrast 4.5:1.
