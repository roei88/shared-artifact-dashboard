# Changelog

## 0.2.0 - not released yet

- "Hand to Claude" on a task: a ready request to read, change and copy.
- "Instructions for agents" in the settings, one text for each project. Only the owner of the board can write it.
- "Work with agents", a switch for each project, off at first: "Done when" on a task, what was checked when it goes to review, why when it comes back and how many times, a filter "Ready to start", and a request to Claude that asks its questions first.
- Requests of every version wait in one place: what holds up the most tasks first, then the oldest. Until now a request of another version was not shown.
- A request can hold choices with a suggestion. An answer frees the tasks that waited for it, and one given in a conversation is recorded with `decide`.
- "What changed since your last visit": a line above the tasks with what others changed and which of your tasks are due soon, and a dot on each changed task. It can be turned off.
- "Next step": one line on a task that moved to another person.
- Project notes, for a project that works with agents: Claude proposes what a later task needs, a person approves, up to three that fit go with a task, and a note nobody confirmed for 90 days asks to be checked.
- `board_write.py` moves a task that has "Done when" to review only with what was checked, and back only with a reason.
- An existing board needs one more database rule, for `agent_notes`: see `references/publish-protocol.md`.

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
