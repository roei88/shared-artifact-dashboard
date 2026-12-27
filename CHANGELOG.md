# Changelog

What is new in each version, with pictures: [0.2.0](docs/releases/0.2.0.md), [0.1.1](docs/releases/0.1.1.md), [0.1.0](docs/releases/0.1.0.md).

## 0.2.0 - not released yet

- One window for a task, to read and to edit. An empty field is one line that says what it is for, and a click opens it.
- Checks ("How we know it is done") and choices are rows, with buttons to add and to remove and with undo; a pasted list becomes rows. A title and a next step stay one line. A line that is too long is never cut: the page says by how much, and keeps it until it is shorter. `board_write.py` has the same limits.
- "Give to Claude" stands among the owners of a task: the person stays the owner, the card says "Dana, with Claude", and a ready request opens to read, change and copy.
- Work that goes to review or comes back moves at once, and one question beside the board asks what was checked, or why it came back. It can be left without an answer. Claude's script requires both when the task has checks.
- Four pages: tasks, waiting for you, project notes, change log. Backup, export and technical details are in the settings.
- "Waiting for you": requests of every version, your tasks that are due, work to look at and notes to approve. Until now a request of another version was not shown.
- Project notes: standing instructions that only the owner of the board can write, and notes that Claude proposes and a person approves. Up to three that fit go with a task, and one nobody confirmed for 90 days asks to be checked.
- A request can hold choices with a suggestion. An answer frees the tasks that waited for it, and one given in a conversation is recorded with `decide`.
- "What changed since your last visit": a line above the tasks with what others changed and which of your tasks are due soon, and a dot on each changed task.
- "What next": one line on a task that moved to another person. A filter "Ready to start".
- A long title on a card always shows its beginning, also in the other direction.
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
