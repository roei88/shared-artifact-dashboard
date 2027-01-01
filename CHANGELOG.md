# Changelog

What is new in each version, with pictures: [0.1.6](docs/releases/0.1.6.md), [0.1.5](docs/releases/0.1.5.md), [0.1.4](docs/releases/0.1.4.md), [0.1.3](docs/releases/0.1.3.md), [0.1.2](docs/releases/0.1.2.md), [0.1.1](docs/releases/0.1.1.md), [0.1.0](docs/releases/0.1.0.md).

## 0.1.6 - not released yet

A board gets these when it is built and published again, a self-hosted board when it is deployed again. A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account.

Changed:

- Before it builds, the skill asks for approval to install the board as an Artifact, and names the other ways to host it, what each needs and what is worse with it. The tour has a new stop that says a self-hosted board exists.
- What was called a home is now called a self-hosted board. The command and the files keep their names.
- A new look, sky blue, light and dark, is the default. Green and the others can still be chosen. A board whose config names no look gets it when it is built again; to keep the earlier one write `"theme": "fields"`.
- A board that is filling up says so: from 80% of the documents it takes, the log's tab shows the numbers and offers to delete the oldest log entries. Nothing is deleted by itself.
- A new key of an agent ends after 90 days, unless its person chooses 30 days or no end date. Keys that exist do not change.
- In a self-hosted board, the page that asks for an invite link says that signing in is kept in one browser.
- The symbol of a project, other than the main one, can be changed. The board keeps the old letters: a key written before still finds its task in the search and for agents, and is not given to another task. No project can take the letters that another has or had, also not through a copy that is put back into a self-hosted board, and a backup that brings an earlier symbol back keeps the later one.
- Agents read and change the tasks of every project of a self-hosted board, not only the main one.
- On a narrow screen the page of versions starts with a row of the project, which opens the list of projects, then every version once. The chosen version is a card with its progress and Manage, Archive and Delete; "+ New release" and the archived versions are under the list. The name of the board is not shown there. A wide screen has the list of versions in a tab "Versions".
- The script that writes to an Artifact board (`board_write.py`) works on every project, not only the main one: read `projects` and pass `--projects`.
- The live demo opens in the look "sky", light, and the pictures of the README and of 0.1.6 are taken in it. The pictures of the earlier release pages are in the dark green look, each page from the code of its own version (0.1.0 had no green look, and one picture shows the editor look).

Fixed:

- Broken input to a self-hosted board gets an answer that says what is wrong, not a server error. An `action` over 200 characters, a title with a line break, and a `release` that is not text are refused, also by `board_write.py`.
- `home.py import` of a broken copy names the file and sends nothing; `run` under a name that has a board already does not open an empty one in another folder; `check` says how many documents the board has beyond the source.
- A new version after "v1" is offered the name "v1.1", after "beta" the name "beta 2"; until now the form offered no usable name.
- The buttons that copy the lines of an agent work also where the browser gives no clipboard.
- `board_write.py verify` finds two tasks with one number also when one of them names no project.
- A new project that is made while the form of a new task is open: the form offers the versions of the new project, not of the one before.
- In a self-hosted board, the page of people and agents inside the board was white with white text in the dark. It can be read now, and follows the light or dark of the board.
- The script of the sender of email, which holds a secret, is written for its owner only.
- `npm run lint` no longer reads the local folder of notes.
- A copy with a document over 256 KiB is refused whole when it is put back into a self-hosted board, like any other write of that size.

For developers:

- A Copilot agent in the cloud gets the developer packages before it starts, so that it can run the lint and the tests of a self-hosted board.

Known limits:

- A board lives in one place. A self-hosted board opens in a browser, at its own address, and is not in the list of artifacts in Claude. An Artifact board opens in Claude only, for people with a Claude account. One board that opens both ways does not exist yet. Signing in is kept in one browser.

## 0.1.5 - 2026-12-31

Repairs. A board gets them when it is built and published again, a home when it is deployed again. No data changes.

Fixed:

- A home put back from a copy keeps its people: everyone invited on the board is there again with the same role, and someone who was removed stays removed. Until now only the people of the config came back, all as editors, and the others were gone without a word. A copy now holds each person's name, role and email address; keys stay out. A copy made before 0.1.5 does not name its people.
- In a home the button "Send details for checking" is gone: what it sent stayed with the sender and nobody received it, while the page said it was sent. "Copy" stays.
- Deleting a version, keeping its tasks: when the tasks cannot be moved out of it, the version stays. Releasing a version and moving the open tasks on: when they cannot be moved, the version is not marked as released. Until now both went on.
- The form of a project keeps the Tab key inside it.
- `home.py owner-link` on a computer that did not set the home up says what to do: deploy with the same name and config, then ask again.

Changed:

- The owner of a home changes the role of a person on the page of people and agents: owner, editor or viewer. One owner always stays.

## 0.1.4 - 2026-12-31

Repairs, and the two dogs are on. Nothing to set up: a board gets them when it is built and published again, a home when it is deployed again. No data changes.

Changed:

- The two dogs are on in every board whose config does not name `eggs`: in the tour, and when a task is done. Until now a board had them only when its config asked for them, so the tour of a new board and of the live demo had none. They add about 230 KB to the page. `"eggs": {}` in the config leaves them out; each viewer can turn them off in the settings.

Fixed:

- Two people who change different lines of one note, description or answer: every line is there once. Until now, when one of them changed two places and the other a place between them, a save that waited (no connection, or the same few seconds) wrote the whole part twice, without asking. Lines that both changed still stay in both versions, and now the board says so. Also "Keep both", when both had taken out the same line.
- The board open in two tabs of one browser: a text that was typed and not saved yet in one tab is no longer lost when something is typed in the other.
- "Create task from answer": two quick presses make one task, and when it could not be made the board says so. Until now it said nothing.
- A due date, of a task or of a version, is said to be set only after it was saved.
- When the page loads again (a new version, another language), each column of the board is where it was.
- `home.py copy`, `import` and `check` of a home with hundreds of files wait when the home says "too fast", and go on. Until now they stopped in the middle.

For developers:

- The board tests open the page from an address, not from a file: from a file, Chrome on Linux lost everything it stored at about every second reload. Tests that load the page again count on Linux too.
- The tests of a home's page run side by side, and the checks on GitHub are three jobs for each system.
- `tests/test_merge.js`: 20,000 made-up texts through the merge, in under a second.

## 0.1.3 - 2026-12-31

A board can run on a server of your own (a "home") instead of an Artifact, for people without a Claude account and agents of any tool. A board that is an Artifact needs nothing. A home on the free Cloudflare plan has daily limits (100,000 requests); `references/homes.md` says what the paid plan changes, and what it costs (as of 31.12.26; prices and limits are Cloudflare's and can change).

New:

- A home: the same board page on Cloudflare or in a container (or on one computer only, to try it). People join by a link. Set up with `home.py` (`references/homes.md`).
- Any tool connects. Signing in comes first, without a key to copy: Cursor, Codex, Claude Code, Claude on the web, desktop and phone, and ChatGPT (which connects a server of your own only on the Business, Enterprise and Edu plans, on the web). A key is the second way, over MCP or plain HTTP.
- An existing board moves in with `home.py import`; `home.py copy` takes it out again.
- 10 whole languages: English, Chinese, Hindi, Spanish, Arabic, French, Portuguese, Russian, German and Hebrew. A file for each, loaded when a viewer chooses it. They were translated and reviewed by a model, not by native speakers; Portuguese, Russian and German were reviewed by the same model that translated them.
- Texts of your own: a board can replace any text, add new ones and add a whole language, in a folder that an update does not touch (`"texts"` in the config, `scripts/translate.py`). A missing text stops the build.
- The 16 places for languages without a translation left; a config that names one stops with the list of those there are. A new board offers all 10.
- An Artifact board that is built again is published together with its `lang/` files.
- A home can sign people in with a code sent to their email (Google Apps Script in your Gmail; `home.py mailer`; the steps are on the owner's `/users` page, in every language). Links stay the default, and are warned about before one is made.
- A home: "Sign out my other devices" for every person, and the owner can sign somebody's devices out. For a lost or shared device.
- A file can be deleted for good: the × beside it takes it off the task and deletes it from the storage, after a yes. Editors and the owner.
- On a home, people and agents open from a button at the top, inside the board (`/users`); settings and language are in the same place.

- The tour of a first visit says that it is a tour: a title, the rest of the page dimmed, an arrow to the control, a "Skip the tour" button in plain sight, and movement (not when the device asks for less motion). The dimming is drawn as the screen's borders, which phones show. It also covers the whole board: list or columns, requests, versions, backup, agents, language, people, and each part of the settings. After an update, who saw it before gets only what is new, once.

Fixed:

- Restoring from a backup no longer drops what you typed in other fields and was not saved yet, also when the restore fails. Before a second try it looks again whether somebody changed the task. A board of 0.1.2 and before gets this only when it is built and published again.
- An emoji at the place where a long name or log value is cut is kept whole, not cut in half.
- The page tests start Chrome in a container that runs as root, as a cloud session does.
- A home holds a request to its size limit also when no length is given: the body is counted while it is read.
- A file that does not go up is named with the reason: too large, no permission, no connection, a limit reached, or a kind that is not accepted.
- The owner sees every agent on the page of people, with whose it is, and can remove it; signing a person out also ends a consent that was not finished.
- Security: programs are not taken from the folder one stands in; a tool's name and return address on the consent page are checked; a flood of tool registrations pushes out the oldest instead of stopping new ones.
- An Artifact board tells a visitor who is not signed in why it has no tasks; "Share this board" in the settings says who sees what; copying instructions for an agent with no link of the board says so instead of copying an empty one.
- With the dogs easter egg on, the two dogs stand beside what the tour shows and trot to the next.
- A file's name is shown without control characters and without the marks that reverse the order of letters, so that a program cannot pass for a picture.
- A home holds each agent and each person to a pace (`429` with `Retry-After`). What can stop a board, on claude.ai and on Cloudflare: `docs/limits.md`.
- Security, a home: one write could stop the board for everybody (a document nested very deeply). Documents have a depth and the board a size limit, so that no member can fill or break it for the others.
- Security: kinds of files are matched by their whole name; bodies are read only after the key was checked; text for agents that is not a known value is marked as written by somebody; the spreadsheet export quotes every cell; a task with a damaged list of files no longer stops the page.
- Restoring a task from a backup leaves out a file that was deleted for good, instead of bringing back a name with nothing behind it.
- On a home, somebody who left is not the default owner of a new task.
- Signing somebody's devices out also ends an emailed code or link that was not used yet; a video plays on Safari (byte ranges); digits of another script are accepted in the sign-in code.
- `home.py`: a second `--railway` run finishes, a domain is remembered, and a deploy no longer replaces the record of another home.

Known limit: on an Artifact, a restore can overwrite a change made to the same field in that very moment (its database has no conditional write).

Not tried yet: Railway, the container behind a real https address or on arm64, Safari, Cursor, ChatGPT and Claude on the web.

## 0.1.2 - 2026-12-30

**The license changes.** From this version the skill is free for personal and other noncommercial use, under the PolyForm Noncommercial License 1.0.0. Using it in or for a business, selling it, or building a product or service from it needs a written permission. Versions up to 0.1.1 are MIT and stay so.

A board that was already built has what follows after it is built and published again.

New:

- A language button, always in sight. The board has a place for 24 languages: English and Hebrew are translated; the other 22 show English until someone translates them, and are offered only when the config names them.

  Later: the 22 languages without a translation left again. 0.1.3 has 10 whole ones.

Gone until 0.2.0:

- `board_write.py list`, `claim` and `takeover`. Meanwhile, set the status and the owner of a ticket with `plan`.

For developers: the code of the page was renamed and split by subject, and has a formatter, a linter and a guide in `docs/development.md`. Whoever has an own copy of `assets/src` copies it again and repeats the change.

Fixed:

- A text that waited to be saved could be lost until now: it was thrown away when somebody else deleted its task. It is kept, a line above the board lets you copy or delete it, and it is written when the task is back. A deletion that fails also keeps it.
- Two people who add to one note or list at the same moment both keep their line.
- The change log tells only what was saved.
- Another site can no longer put data into the board before it opens (the language switch carried it in the name of the window).
- The board no longer says "Connected, synced" while the device is offline, and a task that was deleted no longer comes back on the screen while there is no connection.
- A file that is refused keeps the form of a new task open and says why, instead of making the task without it.
- `verify_live.py` says MISMATCH when anything that claude.ai's own wrapper is not made of was added around the build.
- Restoring from a backup writes nothing when a chosen item changed after the comparison was shown, and stops at an item that somebody changes while it runs. After a failure the same button goes on with the rest.
- What to try when Safari shows "This browser isn't supported" is in `references/pitfalls.md`.

## 0.1.1 - 2026-12-27

- A link that opens Claude Code with the request already written, on a phone or a computer, and steps to install without a terminal.
- A one-line install command, and what to do when Windows answers `EPERM`.
- A ready easter egg: `"eggs": {"preset": "dogs"}`, two dogs that run when a task is done.
- A third look, "green": white panels on a drawn background.
- Light or dark can follow the device, not only claude.ai (`mode` in the config, and in the settings).
- `import_board.py` and `references/moving.md`: copy a live board into a new one without touching it, and check that every document arrived.
- The Hebrew texts write Claude in Hebrew letters, also in the change log.
- The built page may now grow to 512 KiB.
- Easier with a screen reader: names for the file buttons, the right roles for tabs and buttons, and two labels that were hard to read.
- On Windows, building a board in a folder with a Hebrew name no longer ends with an error.
- The demo project moved out of the plugin, to `demo/`.
- PDF export uses jsPDF 4.2.1. The version before it had known security problems, none in what the board uses.
- What is known about sharing a board, said more exactly. The limits moved from the README to `docs/details.md`.

## 0.1.0 - 2026-12-26

First public version.

- Shared task board in one claude.ai Artifact: tasks, bugs, versions with a task template, requests, change log, files, several projects.
- English (default) and Hebrew from right to left.
- Daily and manual backups with comparison and restore.
- Line merge of concurrent edits; unsent edits are sent again. An edit that cannot be saved, or that gave way to someone else's, is reported.
- "Blocked by" links between tasks.
- `board_write.py`: list open tasks, claim one, plan and verify ticket changes.
- `.claude/board.json` connects a repository to its board.
- A short tour of the board on the first visit.
- Two looks, each light and dark: "fields" (a flat colour for each stage; charcoal and green in dark) and "editor" (after a code editor). The board has a default and each viewer can choose.
- Fits a phone, a tablet, half a screen and a very wide one.
- A settings page: language, light or dark, look, who is using the page, the copy in the browser, and the project. Every board holds English and Hebrew.
- Libraries from the internet run only if they match a fixed SHA-512 fingerprint, JPEG photos are uploaded without hidden place and device details, and the copy of the board in the browser can be turned off.
- Demo project, also as a live demo on GitHub Pages, and optional easter eggs.
