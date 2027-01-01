# Working on the code

This repository is a Claude skill that builds one HTML page: a task board that runs as a claude.ai Artifact over the artifact's own database, or on a server of one's own (a self-hosted board). The page holds code only; tasks, versions and the change log are documents in that database. Python scripts build the page from one config and check or write the data. A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account.

More detail: [architecture](../plugin/skills/shared-artifact-dashboard/references/architecture.md), [testing](../plugin/skills/shared-artifact-dashboard/references/testing.md), [pitfalls](../plugin/skills/shared-artifact-dashboard/references/pitfalls.md).

## The way of one edit

Someone changes the status of a task. The files are in `plugin/skills/shared-artifact-dashboard/assets/src/js/`.

1. The field calls `updateDoc()` (`44-task-card.js`).
2. `updateDoc()` keeps the edit in the browser with `rememberEdit()` (`28-unsaved-edits.js`), prepares the log entry, draws the page again and writes the changed fields (`30-writes.js`).
3. If the write fails, the edit stays in the browser and `flushLocal()` sends it again (`74-resend.js`).
4. The database tells every open board: `applySnap()` (`70-subscriptions.js`).
5. That board lays its own unsent edits over the answer (`withUnsavedEdits()`, `28-unsaved-edits.js`) and draws again: `refresh()` and `renderAll()` (`49-render-all.js`), then `renderItems()` (`46-task-list.js`).

## Where things are

- `plugin/` is what people install. `tests/`, `tools/`, `demo/`, `docs/` and the CI stay outside it.
- `plugin/skills/shared-artifact-dashboard/scripts/`: `build_board.py` (config and source to one page), `texts.py` (languages and texts, and what stops a build), `translate.py` (check, hand out and take in translations), `board_write.py`, `validate_data.py`, `verify_live.py`, and the tests of a built board (`test_board.js`, `board_tests/`).
- `assets/src/`: `page.html`, `css/` and `js/`. The files of `css/` and `js/` are joined in the order of their names into one page:
  - `00`-`19`: the config, language, look, shared variables, element helpers, dates, storage, diagnostics, tour and eggs.
  - `20`-`39`: projects, people, releases, unsaved edits, merging, writes, numbers, text fields, files.
  - `40`-`49`: filters, the release panel, requests, cards, the task window, the list, the log, drawing everything.
  - `50`-`69`: export, backups, restore, toolbar, projects menu, settings, language button, new task.
  - `70`-`79`: listening to the database, sync warning, resending, the viewer's place, start.
- A file named `*.off.js` takes the place of a part that the config leaves out.
- `assets/lang/`: every text that people see, one file for each language.
- `assets/home/`: a self-hosted board. `net.js` runs in the page in place of claude.ai; `pages.js`, `changes.js`, `agents.js`, `oauth.js`, `signin.js` and `core.js` are joined, in that order, into one `worker.js` (`scripts/build_home.py`), so their top names must differ. `mailer.gs` is the script that sends the sign-in emails. `changes.js` does what `board_write.py` does; `tests/change_cases.json` holds both to it. The tests of a self-hosted board (`tests/test_home.js`, `tests/test_home_page.js`, `tests/test_home_scripts.py`) need `workerd`, which `npm ci` brings.

## The first ten minutes

Python 3.9+, Node 22+ and Chrome, Edge or Chromium. On Mac and Linux use `python3` for `py`.

```
npm ci --ignore-scripts
pip install ruff==0.17.8
py plugin/skills/shared-artifact-dashboard/scripts/build_board.py plugin/skills/shared-artifact-dashboard/assets/board.config.example.json board.html
node plugin/skills/shared-artifact-dashboard/scripts/measure_layout.js board.html --widths 1280 --shots shots/a
```

The last command saves a picture of the board. Then change a text in `assets/lang/en.json`, build again, and:

```
node plugin/skills/shared-artifact-dashboard/scripts/test_board.js board.html --only 7,58
npm run lint
```

The packages are only for developers: the formatter and the linter. The board and the scripts need none. Everything to run before a pull request is in [CONTRIBUTING](../CONTRIBUTING.md).

## Coding standards

1. One statement on a line, 2 spaces, braces everywhere, 120 columns, single quotes. Prettier decides (`npm run format`).
2. One variable per declaration. The page uses `var` and `function name()`.
3. A name says what the thing is. One letter only for a short loop index. A function starts with a verb; a yes-or-no value with `is`, `has` or `can`. Labels end in `_LABELS`, times in `Ms`, elements in `Box`, `Button` or `Menu`.
4. A file begins with a comment: what it is for and what others use. A function has a comment only for the why. No history in comments.
5. A function does one thing, in about 50 lines. No `?:` inside `?:`, and no code in an `if` line that a reader has to search for.
6. What is written twice becomes one function. A function that is used once and says less than its body goes back into its caller.
7. Python: Ruff at 120 columns; a `"""what it returns"""` line on what other files import; no one-letter names outside a comprehension.
