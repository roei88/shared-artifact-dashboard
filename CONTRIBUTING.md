# Contributing

Bug reports and pull requests are welcome. For a security problem do not open an issue; see [SECURITY.md](SECURITY.md).

## Reporting a bug

Say what you did, what you expected and what happened, with the language of the board, the browser and the screen width. Use made-up data: no names, links, ids, images or ticket text of a real board. Read the diagnostics text before you paste it, because it holds the page address.

## Setting up

Python 3.9+, Node 22+ and Chrome, Edge or Chromium. No packages to install. On Mac and Linux use `python3` for `py`.

## Before a pull request

```
py tests/pick.py --run
```

It looks at what you changed and runs the tests that depend on it, side by side. `--since main` counts a whole branch, `--all` runs everything, and without `--run` it only says what it would run. With little free memory it runs fewer at the same time (`--jobs` sets the number). What does not end within ten minutes is stopped, with every browser it opened, and counts as failed. Which file needs which test stands in `RULES` at the top of `tests/pick.py`: a new test or script gets a line there, and a file without one runs everything.

GitHub makes the same choice for every push, counted from the last commit of the pull request that passed. A pull request can be merged into `main` only after the check "tests passed" is green.

To run a few numbered tests of the page, build it and name them: `node plugin/skills/shared-artifact-dashboard/scripts/test_board.js board.html --only 7,58`.

## Rules

- The plugin is generic. No real board's data in any file; `tests/test_repo_clean.py` checks part of this, so look yourself too.
- What differs between boards goes into the config, not the template.
- No text that people see stands in the source. Give it a key in every file of `assets/lang/`.
- A change of behaviour comes with a test that you saw fail without it. Do not loosen a test to make it pass.
- Size limits (`tests/test_size.py`): 48 KiB for a source file of the page, 192 KiB for any other file, 512 KiB for the built page (the platform takes 16 MiB; this keeps the page quick to load and to read), and 256 KiB more for the pictures of a ready egg.
- Layout changes: run `measure_layout.js`, look at 1280 to 1920 and at 390 px, light and dark, in both languages, and give the numbers before and after.
- No new dependency and no new outside host without saying why. A new outside host also goes under "Your data" in the README.
- Read `references/pitfalls.md` before you touch data code, menus, forms or layout.

## License

Contributions are under the MIT license of this repository. Do not copy code that has no clear license.
