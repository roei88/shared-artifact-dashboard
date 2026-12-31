# How the board works

## Files and build

`build_board.py` fills the `{{placeholders}}` of the source in `assets/src/` (`page.html`, with `css/*.css` and `js/*.js` joined in the order of their names) from one config. The build drops whole-line comments and indentation, and a part the config does not use (`OPTIONAL` in `board_config.py`) is replaced by its `.off` file. The code is in `<script id="app">`: plain ES5 style, strict mode, no libraries. The page holds no data and never publishes itself.

Config fields: `project` {id, name, symbol}, `members` [{key, name, user_id?, owner?}], `packages`, `sources`, `board_url`, `logo` (image data URL; without one the symbol is drawn), `byline` {icon, text}, `repo_url` (makes branch names links), `mirror_doc` (a Google Docs id for a readable copy), `release_template` ([type, title, description, owner]; `{v}` is the version), `eggs` (`{"preset": "dogs"}` unless something else is named, `{}` for none, or rules of your own: `easter-eggs.md`), `theme` (`sky`, the default, `fields`, `green`, `editor` or `auto`), `mode` (`auto`: as claude.ai is set; `device`: as the phone or computer is set; `light`; `dark`), `tour` (on unless `false`), `languages` (codes the viewers can choose from), `texts` (a folder with the board's own texts), `hints`, `default_owner`, `request_owner`, `storage_prefix`. **Never change `project.id` or `storage_prefix` of a live board:** the first is stored in every document, the second names each viewer's unsaved edits.

The build takes every text from `assets/lang/<lang>.json`; `lang` is a config field: `en` when it is missing, and the scripts say so. `assets/languages.json` is the one table of the languages: the name as its own speakers write it, and the direction (`dir`: `rtl` or `ltr`). Every page and every test takes the direction from there. The text file says how dates look (`format.date`, `format.time`). `board_write.py` takes its log wording from it too.

A board offers the languages that the config names in `languages` (all of them when it is missing) and `lang`, the one it opens in. The page holds English and `lang`; every other language is the file `lang/<code>.js` beside it, loaded when chosen (`references/languages.md`). `TEXTS` in `10-language.js` has English in full and of the others only what differs, `null` for a file that was not loaded; `languageIndex` is the number of the viewer's language, 0 is the board's own. For another language the markup is filled again from its `{{t:key}}`. A choice, by the button beside the settings (`63-language-button.js`) or in the settings, is kept in the browser and loads the page again; drafts and unsent edits come along in `history.state`, never in `window.name`, which any site can set. Labels of packages, sources and hints that were left to the defaults turn too; what the config says in its own words stays. What a person saves, also a log entry, stays in the language they read the board in.

No side is fixed in the source: use `inset-inline-*`, `padding-inline`, `border-inline-*`, `text-align:start`. Where CSS has no such form, use `var(--start)` and `var(--end)` (`left` or `right`); in JS, `RTL` is the direction and `distanceFromSide(rect)` gives the distance for a floating panel. To compare a saved name with "not named", use `realName()`: it knows the wording of every language.

### Translating

A language is in `assets/languages.json` only when every text of it is translated and reviewed. After a new English text in `assets/lang/en.json`: `scripts/translate.py sync`, then `out` and `in` for each language, and `check`. Everything else about languages, and texts that a board changes or adds, is in `references/languages.md`.

### Adding a feature

1. Give it its own source file, `js/NN-name.js` and if needed `css/NN-name.css`. The number sets where it is joined; a later CSS rule wins over an earlier one of the same weight. Change an existing rule where it stands instead of adding a second one lower down. Write it by the standards of `docs/development.md` in the repository (`//` comments, one statement on a line) and run `npm run lint` there.
2. If a board can do without it, make it optional: a config field with a default in `DEFAULTS` that leaves it out, a line in `OPTIONAL`, and a `.off` file with the few empty functions the rest of the page calls.
3. No text that people see stands in the source. It gets a key in `assets/lang/en.json` and a translation in every other language (`references/languages.md`), and the source says `T('key')`, `T('key',{name:code})` or, in `page.html`, `{{t:key}}`. `{name}` in the text marks where the value goes. For a count, write `key.one` and `key.other` in English and call `T('key',{n:count})`; other languages may need more forms (`few`, `many`...), and `translate.py sync` makes a place for each. The key is always a fixed string: the build checks that each has a text, and leaves out the texts of parts that the board does not use.
4. Create elements with `el(tag, class, text)`; it also sets `type="button"`.
5. Run every test in `CONTRIBUTING.md` of the repository. `tests/test_size.py` prints the room left: 48 KiB for a source file, 512 KiB for a built page, with and without the optional parts, and 256 KiB more for the pictures of a ready egg. The limits are this project's own: an artifact page may be up to 16 MiB.

The looks "sky" and "green" ask Google Fonts for Assistant and Fredoka, "fields" for Assistant and Secular One; "editor" uses the fonts of the computer. When that is blocked it falls back to system fonts, which are a little wider; the tests run that way, so check a tight layout with the fonts loaded too.

## Collections

- `items`: project, num, type, status, sev, owner, pkg, source, release, title, desc, note, answer, labels[], files[], due, branch, blockedBy[] (optional; ids of tasks in the same project), screen, device, reporters, archived, rank, by, createdBy, createdAt, updatedAt.
  Whether a task is blocked is never stored: `blockersOf()` works it out from the tasks it names. One that is closed, dropped, archived or deleted blocks nothing.
- `releases`: project, name, status (planned, active, released, archived), prevStatus, order, targetDate, releasedAt, build, notes. The id is the name in the main project and `<project>~<name>` in others.
- `log`: project, at, who, by, col, itemId, key, title, action, details. `48-log-room.js`: from 80% of the documents a board takes (25,000; a self-hosted one 100,000) a person who may write can delete the oldest entries, at most 2,000 at a time, keeping the newest 5,000 and for each project the entry with its highest number.
- `projects`: name, symbol, icon, and `aliases` (the symbols it had). A document without `project` belongs to the main project, which is defined in the page (`MAIN_PROJECT`).
- `backups`, `backup_parts`, `board_state`: the board's own daily copies and the lease that lets only one open page make them.

## Loading

1. Draw this browser's saved copy, if any (`CACHE`), and say it is a saved copy.
2. `use('db')`, then `get()` and `onSnapshot()` per collection. `isConfirmed[col]` is true only after an answer that is not `fromCache`. An unconfirmed answer never replaces a confirmed one, and an empty unconfirmed one says nothing. According to the platform's types, a collection too large to read whole also stays `fromCache`; the size is not given. On a published board, 500 tasks and 2,000 log entries were confirmed.
3. A dropped subscription is opened again after 2, 4, 8... up to 30 seconds. The count resets on confirmed data, and it reconnects at once when the tab is shown or the network returns. claude.ai may report nothing while the network is gone, so `offline` marks all data as unconfirmed (what was confirmed stays on the screen, without the older saved copy), and `online` reads each collection until the answer is confirmed, or, for one that was never confirmed, until ten answers were saved copies.
4. A quiet mark after about 10 seconds without confirmed data; a banner after a visible minute.

## Edits

- `updateDoc()` keeps the edit in the browser field by field, draws it, then updates only those fields. The log entry waits beside the edit (`holdLogEntry()`, `settleLogEntry()`) and is written when the database is seen to have the change, also after a reload; a change that gave way, or was refused and then replaced, gets none. A refused change that is saved after a reload gets its entry then. It keeps the time of the change, not of the save. Writes to one document go one at a time.
- An edit stays in the browser until confirmed data shows it. `flushLocal()` sends it again after a failure, first reading what is there now, in line with the other writes to that document (`inOrder()`). Text that two people changed is merged by lines, each changed place by itself (`changedPlaces()`, `placesTogether()`). When both changed the same lines, a person who is saving sees both and chooses; in a change that waited both versions stay, and `tellBothKept()` says so.
- `invalid_argument`, `quota_exceeded` and `transform_error` cannot succeed on another try: `saveFailed()` says so, and `stuck` keeps `flushLocal()` from sending that document until it is changed again or the page is reloaded. The edit stays in the browser.
- Merged: free text (note, desc, answer) and lists (files, labels). In any other field the later change wins: `withUnsavedEdits()` drops an unsent one that someone else overtook, and says which. While its own save is still on the way it is kept. Before it saves text or a list, `updateDoc()` reads the document once.
- `updateDoc()` on a document that is gone writes nothing and logs nothing. What was typed stays as a draft.
- An edit that waits for a document somebody else deleted: its unsent text and lists (an answer with its name and time), and no other field, move to `aside` in the same browser storage, and `renderAside()` shows a line for each. They go back to the edits when the document is there again. A deletion by this person drops them, but only once the database is seen to have it.
- A text or list that was just saved is watched for 5 seconds (`TWICE_MS`): two pages that both read before they wrote would lose the earlier line. A value nobody here has seen is merged and sent again, unless it already holds this change (`isBuiltOn()`): then it was written on top of it. Two pages that combine the same two texts come to the same order, by the words and not by whose they are (`mergeThreeWays()`), or each would take the other's for something new; a return to the earlier value, after the saved one was seen in the database (`seen`), is a newer change and is kept. The price: a correction of your line by someone else within those seconds comes out as both lines.
- A deletion that is still not in the database after a minute did not get there: the document is shown again.
- `createItem()` takes the highest number over items, unsaved items and the log. Only the log remembers a deleted task, so the first task after the page opened waits for it, 4 seconds at most. If two were created at the same moment, `fixNumbers()` on the page that created one of them moves the later one. That page may be gone, or the writer may be a script: `scheduleTwinRepair()` on any open page does it after 14 to 24 seconds, only when one of the two is from the last week.
- `releaseIdOf()` says which version a task is shown under. A task whose version is not there (deleted while someone else added the task) is shown under "No release"; the document keeps the old id until someone picks a version.
- A refresh draws all tasks again, about 0.15 s for 500 tasks and 2,000 log entries. `scheduleRefresh()` waits three times what the last refresh took (2 s at most), so a burst of changes does not freeze the page.
- `createCard()` makes the fields of a card when it opens (`fillDetails()`). Do not count on `e-<field>-<id>` in a closed card.
- `stampAfter()` keeps `updatedAt` after the time already in the document.

## Backups

Once a day, by whichever page is open first, only if something changed. 14 daily and 8 weekly copies, plus manual ones, compressed next to the data. The parts are saved first and the entry that names them last; when that fails, the parts are removed. Restore shows what would change first, and reads the chosen documents again before it writes: if one is no longer what was shown, nothing is written. Each is read once more right before its own turn: a change made while the restore runs stops it there, and the page says how many were restored. After a failure the same button goes on with the rest. They live in the same artifact, so deleting the artifact deletes them: export a file now and then.

## Tour

`18-tour.js` says a few words beside five real controls and ends with the board's first egg. It opens by itself once per browser, marked in `localStorage` as it starts, when the first tasks arrive and the person has not started on anything; the "?" button in the bottom corner opens it again. It writes nothing to the database and gives back scroll and focus. The stops are one list of `[selector, text]`; a stop whose control is not on the screen is passed over. If you rename a control, tests 44 to 48 say which stop lost it. `"tour": false` keeps all of it out of the page. It may add 2,560 bytes at most (`tests/test_size.py`).

## Eggs

`makeEggs(rules)` plays short decorations on a person's own action. A rule: `{id, on: {change|create|complete|click|type}, scene, seconds, ...}`. Never on a timer, never in reply to live data, and off when the person asks for reduced motion.
