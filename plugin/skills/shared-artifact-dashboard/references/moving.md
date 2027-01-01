# Moving a board, or trying the new code beside a live one

Work on a copy. The live board is only read: no write, no publish, no `declare_capabilities` on it.

1. Read every collection of the live board with `db_list` (`items`, `log`, `releases`, `projects`) into one folder, a `.jsonl` file for each. Read its `index.html` too if its look must be kept.
2. Copy its config and change three fields before anything else:
   - `mirror_doc`: empty. A copy that keeps it writes over the Google Doc of the live board.
   - `storage_prefix`: a new one, so that the two boards never share unsent edits in one browser.
   - `board_url`: empty until the copy has a link of its own.
   Leave `project.id` as it is: it is stored in every document. An older config may have no `lang`: add it, or the board opens in English.
3. Build, compare with the live board at the same width, light and dark. An older look: try `"theme": "green"` first. What is still different goes into your own copy of `assets/src` (`--src`).
4. Publish the build as a new private artifact and declare the capabilities (`publish-protocol.md`), without `mcp`.
5. Copy the attached files with `copy_asset`, ten in a call, also those that `eggs` names. Each gets a new id: write them down as `{"old": "new"}`. A picture that is missing on the copy still has its old id.
6. `py import_board.py make <dumps> <out> --assets map.json`. Publish `index.html` and `import.json` from `<out>` on the copy, open it, press "Import" and wait for "Done". About 600 documents take two and a half minutes.
7. Put the new link and the new file ids in the config, build, publish the board again and remove `import.json` from the artifact.
8. Read the collections of the copy and run `py import_board.py check <dumps> <new dumps> --assets map.json`.

The backup's "restore" is not a way to move: it does not bring the change log back, and it writes a log entry for each task.

Moving for real: agree on a moment when nobody edits, repeat steps 1, 6 and 8 with fresh dumps on an empty copy, then share the new link. Keep the old board.

## Into a self-hosted board (`homes.md`)

A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account.

The self-hosted board is set up first. Then, with the dumps of step 1 and a folder with the attached files, each named by its id:

1. `py home.py import --name team --from <dumps> --files <folder>`. Ids stay, so no text changes. The people of the config get a link each. A file over 7 MB is named and left out. A self-hosted board that already has anything a person made (a task, a version, a request) is refused; `--replace` saves a copy of it first.
2. `py home.py check --name team --from <dumps>` compares every document.

Nothing is written to the board you come from. `py home.py copy --name team --out <folder>` makes a folder that `import` reads again, with the people and their roles.

The `lang/` files of the build are published with the page, at every publish. A board with its own texts: the folder `texts` moves together with `board.config.json`.
