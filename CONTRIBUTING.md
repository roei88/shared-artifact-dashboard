# Contributing

Bug reports and pull requests are welcome. For a security problem do not open an issue; see [SECURITY.md](SECURITY.md).

## Reporting a bug

Say what you did, what you expected and what happened, with the language of the board, the browser and the screen width. Use made-up data: no names, links, ids, images or ticket text of a real board. Read the diagnostics text before you paste it, because it holds the page address.

## Setting up

How the code is built, what you need, the first ten minutes and the coding standards: [docs/development.md](docs/development.md). The board and its scripts need no packages. Before the tests run `npm ci --ignore-scripts` once: the tests of a self-hosted board need `workerd`, and `npm run lint` needs the other tools of `package.json` and Ruff. A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account.
The tests on GitHub run on Python 3.9, the oldest that is supported (the python3 of the macOS Command Line Tools). Before a release, run them once on a recent Python as well.

## Before a pull request, run all of these

```
npm run lint
py -m unittest discover -s tests
node tests/test_queue.js
node tests/test_merge.js
node tests/test_writer_on_page.js
node tests/test_lang_on_page.js
node tests/test_live_demo.js
node tests/test_home.js
node tests/test_home_page.js
py plugin/skills/shared-artifact-dashboard/scripts/build_board.py plugin/skills/shared-artifact-dashboard/assets/board.config.example.json build/en/board.html
node plugin/skills/shared-artifact-dashboard/scripts/test_board.js build/en/board.html
py plugin/skills/shared-artifact-dashboard/scripts/build_board.py plugin/skills/shared-artifact-dashboard/assets/board.config.example.he.json build/he/board.html
node plugin/skills/shared-artifact-dashboard/scripts/test_board.js build/he/board.html
```

While you work, run only the numbered tests you need: `node plugin/skills/shared-artifact-dashboard/scripts/test_board.js build/en/board.html --only 7,58`. The two boards can be tested at the same time; then give each `BOARD_PAGES=5`.

For a change of Markdown files only, it is enough to run `py -m unittest tests/test_docs.py tests/test_demo.py tests/test_repo_clean.py tests/test_size.py`. A pull request can be merged into `main` only after the check "tests passed" is green.

## Rules

- The plugin is generic. No real board's data in any file; `tests/test_repo_clean.py` checks part of this, so look yourself too.
- What differs between boards goes into the config, not the template.
- The coding standards are in [docs/development.md](docs/development.md).
- No text that people see stands in the source. Give it a key in `assets/lang/en.json` and a translation in every other language: `references/languages.md` of the skill says how.
- A change of behaviour comes with a test that you saw fail without it. Do not loosen a test to make it pass.
- Size limits (`tests/test_size.py`): 48 KiB for a source file of the page, 192 KiB for any other file, 512 KiB for the built page (the platform takes 16 MiB; this keeps the page quick to load and to read), and 256 KiB more for the pictures of a ready egg.
- Layout changes: run `measure_layout.js`, look at 1280 to 1920 and at 390 px, light and dark, in English and Hebrew, and give the numbers before and after.
- No new dependency and no new outside host without saying why. A new outside host also goes under "Your data" in the README.
- Read `references/pitfalls.md` before you touch data code, menus, forms or layout.

## License

The repository is under the [PolyForm Noncommercial License 1.0.0](LICENSE). By opening a pull request you confirm that the work is yours, and you give Roy Cohen a permanent, worldwide, free right to use, change, publish and license it under any terms, commercial ones too. You keep your copyright. Do not copy code that has no clear license.
