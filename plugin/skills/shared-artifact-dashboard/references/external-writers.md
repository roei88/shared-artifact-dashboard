# Changing tickets from outside the page

Use `scripts/board_write.py`: it applies every rule below by itself. The rules are here so you know why it refuses, and for a session that cannot run it.

The board and its config come from `.claude/board.json` of the repository you are in (see "New board" in `SKILL.md`); `--config` overrides it. The search goes up from the current folder and stops at the root of the repository.

A board built from its own copy of the source (`build_board.py --src <folder>`) needs the same `--src` here: the lists of statuses, types and severities are read from the source.

## What the dumps may hold

- The file that `db_list` saves with `as_file: true`: one document per line. More than one page: join the files.
- An empty collection: `db_list` makes no file and answers `{"docs":[],"nextCursor":""}`. Save that answer as the file. An empty file is refused, because a read that failed looks the same.
- Refused, with the line number: a line that is cut, a document without an `id` or without its data, another format. Read again; do not repair the file by hand.
- First task on a new board: there is no version yet, so `create` needs `"release": ""`.

## request.json

```json
{ "who": "Claude",
  "changes": [
    { "key": "PRJ-5", "set": { "status": "fixed", "branch": "fix/login #7" }, "append": { "note": "What was done and how it was checked" } },
    { "create": { "type": "bug", "title": "Short title", "desc": "Steps", "sev": 2, "owner": "dana" } } ] }
```

- `set`: status, sev (a number), owner, type, pkg, source, release, due (`YYYY-MM-DD`, or `""`), title, branch, reporters, labels, files, screen, device, blockedBy. `note`, `desc`, `answer`, `accept` and `proof` only while they are empty.
- `next`, and on a request `options` and `rec`: see the top of `board_write.py`.
- `append`: note, desc, answer, accept, proof, back (added as new lines), labels, blockedBy, files (`{id, name, type}`, where `id` is the 32-character asset id).
- `create`: `title` is required. Without `release` it goes to the version in development; `""` means no version.
- `blockedBy`: the tasks this one waits for, as a list of keys: `["PRJ-2"]`. `set` replaces the list (`[]` empties it), `append` adds. The script stores document ids, because a number can change; without the script, write ids and not keys. Refused: a key that does not exist in the project, and a task that would wait for itself, also through others. A task created in the same request has no key yet: link it in the next request.
- `claim` with `owner` (a person): starts work on a task. It becomes `doing` with that owner, with one log entry. Nothing else goes into the same change.
- `action`: another verb for the log entry. Up to 25 changes per request.

## Who works on what

- `list` prints key, status, severity, owner, due date and title of every open task. `--owner dana`: only Dana's. `--free`: not started and nobody's; with `--owner dana`, also those already assigned to Dana. Tasks that wait for an open task are marked, and `--free` leaves them out. It needs only the `items` dump and writes nothing.
- `claim` is refused when the task is in progress (also by the same person: it may be another session), belongs to someone else, waits for review, is finished or is archived.
- `claim` on a blocked task is accepted with a NOTE that names what it waits for: tell the person before you start.
- `"takeover": true` passes the first two only, and the log says "Taken over".
- Two sessions that read at the same moment: the database accepts the first write and refuses the second (`ifVersion`). The second reads again, and then the claim itself is refused.
- A claim does not expire. A session that stopped leaves its task in progress until someone takes it over, or moves it on the board.

## The rules

1. Time is the real UTC time of the write, never typed, rounded or in the future. If the document already carries a later time, use that plus 1 ms, so the order holds.
2. Every existing document is pinned to the version that was read. If it moved, read again and plan again.
3. Only the changed fields are sent.
4. People edit note, desc and answer at the same time: add lines, never rewrite theirs. `rank` (the manual order in a column) belongs to people.
5. Values come from the board's lists: owners, packages and sources from the config; type, status and severity from the source (`assets/src/`, or the board's `--src` copy).
6. Every change has a log entry in the same call, in the page's own wording: `field: old ← new`.
7. A new number is the highest in the project plus one, counting numbers that only the log remembers. Numbers are never reused. Two writers at the same moment can still take the same number: `verify` says so, and any open board gives the later task the next number within half a minute (tasks of the last week only). Read and verify again, and report the key that `verify` prints then. If no board is open, it happens when someone opens it.
8. Read again after writing.
9. No publish after a data change.

## What to say in a ticket

- Work done and pushed: `status: fixed` (for review) with `branch`, in one write. `fixed` without a branch means a decision is waiting: say which in the note.
- The task has `accept` (how we know it is done, one check of up to 200 characters in each line): the script takes the move to review only with `proof` in the same change, and a move back from review only with `back`.
- The ticket moves to another person: `next`, one line with the details in it.
- Something a later task needs and nobody can see in the code: propose a note (`learn`, with `--kb` for plan and verify), at most one or two for a task. `where` names what a reader checks before relying on it.
- Someone must answer: create a `request` with choices that `blocks` the ticket. A note alone is not seen: closed cards do not show it.
- Screenshots: upload as an asset of the artifact, then `append` to `files`.

## Limits

The script writes tasks of the config's main project only. Versions and additional projects are changed on the board. It checks this computer's clock only at `verify`, against the server's time: more than 5 seconds ahead is reported as a mismatch.
