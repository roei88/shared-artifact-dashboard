# How the board works

## Files and build

`build_board.py` fills the `{{placeholders}}` of the source in `assets/src/` (`page.html`, with `css/*.css` and `js/*.js` joined in the order of their names) from one config. The build drops whole-line comments and indentation, and a part the config does not use (`OPTIONAL` in `board_config.py`) is replaced by its `.off` file. The code is in `<script id="app">`: plain ES5 style, strict mode, no libraries. The page holds no data and never publishes itself.

Config fields: `project` {id, name, symbol}, `members` [{key, name, user_id?, owner?}], `packages`, `sources`, `board_url`, `logo` (image data URL; without one the symbol is drawn), `byline` {icon, text}, `repo_url` (makes branch names links), `mirror_doc` (a Google Docs id for a readable copy), `release_template` ([type, title, description, owner]; `{v}` is the version), `eggs` (`{"preset": "dogs"}` or rules, see `easter-eggs.md`), `theme` (`fields`, `green`, `editor` or `auto`), `mode` (`auto`: as claude.ai is set; `device`: as the phone or computer is set; `light`; `dark`), `tour` (on unless `false`), `hints`, `default_owner`, `request_owner`, `storage_prefix`. **Never change `project.id` or `storage_prefix` of a live board:** the first is stored in every document, the second names each viewer's unsaved edits.

The build takes every text from `assets/lang/<lang>.json`; `lang` is a config field: `en` when it is missing, and the scripts say so. The same file sets the direction (`page.dir`: `rtl` or `ltr`) and how dates look (`format.date`, `format.time`). `board_write.py` takes its log wording from it too.

The page holds every language in that folder, and `lang` is the one it opens in. The code has each text in all of them (`LG` is the number of the viewer's language, 0 is the board's own); the markup of the others waits in the script. A choice in the settings is kept in the browser and loads the page again. Labels of packages, sources and hints that were left to the defaults turn too; what the config says in its own words stays. What a person saves, also a log entry, stays in the language they read the board in.

No side is fixed in the source: use `inset-inline-*`, `padding-inline`, `border-inline-*`, `text-align:start`. Where CSS has no such form, use `var(--start)` and `var(--end)` (`left` or `right`); in JS, `RTL` is the direction and `sideOf(rect)` gives the distance for a floating panel. To compare a saved name with "not named", use `named()`: it knows the wording of every language.

### Adding a feature

1. Give it its own source file, `js/NN-name.js` and if needed `css/NN-name.css`. The number sets where it is joined; a later CSS rule wins over an earlier one of the same weight. Change an existing rule where it stands instead of adding a second one lower down.
2. If a board can do without it, make it optional: a config field with a default in `DEFAULTS` that leaves it out, a line in `OPTIONAL`, and a `.off` file with the few empty functions the rest of the page calls.
3. No text that people see stands in the source. It gets a key in every file of `assets/lang/`, and the source says `T('key')`, `T('key',{name:code})` or, in `page.html`, `{{t:key}}`. `{name}` in the text marks where the value goes. For a count, write `key.one` and `key.other` and call `T('key',{n:count})`. The key is always a fixed string: the build replaces each call with the text itself, so the page carries no dictionary.
4. Create elements with `el(tag, class, text)`; it also sets `type="button"`.
5. Run every test in `CONTRIBUTING.md` of the repository. `tests/test_size.py` prints the room left: 48 KiB for a source file, 512 KiB for a built page, with and without the optional parts, and 256 KiB more for the pictures of a ready egg. The limits are this project's own: an artifact page may be up to 16 MiB.

The look "fields" asks Google Fonts for Assistant and Secular One; "editor" uses the fonts of the computer. When that is blocked it falls back to system fonts, which are a little wider; the tests run that way, so check a tight layout with the fonts loaded too.

## Collections

- `items`: project, num, type, status, sev, owner, pkg, source, release, title, desc, note, answer, labels[], files[], due, branch, blockedBy[] (optional; ids of tasks in the same project), accept (how we know it is done), proof (what was checked), back (why it came back), one thing in each line, agent (true: Claude works on it in the name of the owner), next (one line for whoever has the task; `patch()` empties it when the task changes hands, goes to review or ends), and on a request options[] ({label, means}), rec, choice, answer, answeredAt, answeredBy, recordedBy (who wrote down an answer given in a conversation), screen, device, reporters, archived, rank, by, createdBy, createdAt, updatedAt.
  Whether a task is blocked is never stored: `blockersOf()` works it out from the tasks it names. One that is closed, dropped, archived or deleted blocks nothing, and neither does a request that has an answer. The tab of requests shows every version of the project.
- `releases`: project, name, status (planned, active, released, archived), prevStatus, order, targetDate, releasedAt, build, notes. The id is the name in the main project and `<project>~<name>` in others.
- `log`: project, at, who, by, col, itemId, key, title, action, details.
- `agent_notes`: one document for each project, `{text, updatedAt, by}`: the standing instructions at the top of "Project notes". Only the owner of the board writes them (a database rule). A `mode` in an older document is ignored.
- A move to review or back is written at once; then `askAfter()` asks for `proof` or `back`. Nobody has to answer. A move back without a reason leaves a line `-`, because the number of lines is how many times it came back. `board_write.py` does require them on a task with `accept`.
- Limits of one line: `LIM` in `35-rows.js` and `LIMITS` in `board_write.py`, the same numbers. A line that is too long is refused, never cut; one that was there before, or a merge that made it, is left alone.
- `kb`: the notes of a project: project, title, text, when, where (what to check), from[] (ids of tasks), state (`proposed`, `current`, `old`), replaces, doubt, checkedAt, who, by, at, updatedAt. `board_write.py` only proposes; the page approves, confirms and retires, and never deletes. A note with a `doubt`, or not confirmed for 90 days, is shown as one to check and is not handed on. `kbFor()` picks at most three for a task that is given to Claude. That a person approves is a rule of the script, not of the database. The backups hold the notes too.
- `projects`: name, symbol, icon. A document without `project` belongs to the main project, which is defined in the page (`PROJ0`).
- `backups`, `backup_parts`, `board_state`: the board's own daily copies and the lease that lets only one open page make them.

## Loading

1. Draw this browser's saved copy, if any (`CACHE`), and say it is a saved copy.
2. `use('db')`, then `get()` and `onSnapshot()` per collection. `liveFresh[col]` is true only after an answer that is not `fromCache`. An unconfirmed answer never replaces a confirmed one, and an empty unconfirmed one says nothing. According to the platform's types, a collection too large to read whole also stays `fromCache`; the size is not given. On a published board, 500 tasks and 2,000 log entries were confirmed.
3. A dropped subscription is opened again after 2, 4, 8... up to 30 seconds. The count resets on confirmed data, and it reconnects at once when the tab is shown or the network returns.
4. A quiet mark after about 10 seconds without confirmed data; a banner after a visible minute.

## Edits

- `patch()` keeps the edit in the browser field by field, draws it, writes a log entry, then updates only those fields. Writes to one document go one at a time.
- An edit stays in the browser until confirmed data shows it. `flushLocal()` sends it again after a failure, first reading what is there now. Text that two people changed is merged by lines; when that is impossible the person sees both and chooses.
- `invalid_argument`, `quota_exceeded` and `transform_error` cannot succeed on another try: `saveFailed()` says so, and `stuck` keeps `flushLocal()` from sending that document until it is changed again or the page is reloaded. The edit stays in the browser.
- Merged: free text (note, desc, answer) and lists (files, labels). In any other field the later change wins: `merged()` drops an unsent one that someone else overtook, and says which. While its own save is still on the way it is kept. Before it saves text or a list, `patch()` reads the document once.
- `patch()` on a document that is gone writes nothing and logs nothing. What was typed stays as a draft.
- A deletion that is still not in the database after a minute did not get there: the document is shown again.
- `createItem()` takes the highest number over items, unsaved items and the log. Only the log remembers a deleted task, so the first task after the page opened waits for it, 4 seconds at most. If two were created at the same moment, `fixNumbers()` on the page that created one of them moves the later one. That page may be gone, or the writer may be a script: `settleTwins()` on any open page does it after 14 to 24 seconds, only when one of the two is from the last week.
- `relOf()` says which version a task is shown under. A task whose version is not there (deleted while someone else added the task) is shown under "No release"; the document keeps the old id until someone picks a version.
- A refresh draws all tasks again, about 0.15 s for 500 tasks and 2,000 log entries. `scheduleRefresh()` waits three times what the last refresh took (2 s at most), so a burst of changes does not freeze the page.
- `itemCard()` makes the fields of a card when it opens (`fill()`). Do not count on `e-<field>-<id>` in a closed card.
- `stampAfter()` keeps `updatedAt` after the time already in the document.

## What changed since the last visit

`68-since.js` reads the log that is already loaded and writes nothing to the database. `{{LS}}_seen` in the browser holds, for each project, the moment up to which all was seen. It moves on when the person presses "Seen", and when the page is hidden while nothing waits. A visit begins at a page load, or after ten minutes with the page hidden. The person's own entries are left out, so it waits until the page knows who is looking.

## Backups

Once a day, by whichever page is open first, only if something changed. 14 daily and 8 weekly copies, plus manual ones, compressed next to the data. The parts are saved first and the entry that names them last; when that fails, the parts are removed. Restore shows what would change first. They live in the same artifact, so deleting the artifact deletes them: export a file now and then.

## Tour

`18-tour.js` says a few words beside five real controls and ends with the board's first egg. It opens by itself once per browser, marked in `localStorage` as it starts, when the first tasks arrive and the person has not started on anything; the "?" button in the bottom corner opens it again. It writes nothing to the database and gives back scroll and focus. The stops are one list of `[selector, text]`; a stop whose control is not on the screen is passed over. If you rename a control, tests 44 to 48 say which stop lost it. `"tour": false` keeps all of it out of the page. It may add 2,560 bytes at most (`tests/test_size.py`).

## Eggs

`makeEggs(rules)` plays short decorations on a person's own action. A rule: `{id, on: {change|create|complete|click|type}, scene, seconds, ...}`. Never on a timer, never in reply to live data, and off when the person asks for reduced motion.
