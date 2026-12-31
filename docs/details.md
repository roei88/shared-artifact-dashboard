# Details

What the [README](../README.md) leaves out.

## Build the demo yourself

From the root of a local copy of this repository. Nothing is published.

```
py demo/make_demo.py --lang en --out ../board-demo
node plugin/skills/shared-artifact-dashboard/scripts/measure_layout.js ../board-demo/index.html --data ../board-demo --widths 1280 --shots ../board-demo/shot
```

The first command builds a made-up board, the second saves a picture of it to `../board-demo/shot-1280-light.png`. On Mac and Linux write `python3` for `py`.

The [live demo](https://roei88.github.io/shared-artifact-dashboard/) is the same page with a small database that lives in your tab (`demo/database.js`). It takes no uploaded files. `demo/build.py` builds it, and a workflow puts it on GitHub Pages after every change.

## How Claude updates tickets

- Claude updates tickets through one script. It checks every value against the board's lists and the version that was read, writes the log entry, and reads the result again before it reports it as done. A change to a task that someone edited meanwhile is refused, and Claude starts over.
- Text that people wrote is added to, not replaced. There is no delete, and moving to the archive needs your explicit request.
- Claude reads the board, adds and updates tasks, and checks after writing. Asked to take a task, it sets the status to in progress and names the person.
- A repository can name its board in `.claude/board.json`, so that a new session finds it. Claude writes it only if you agree. In a public repository the link is visible to everyone, so add the file to `.gitignore` there.

The plugin has no hooks and no MCP server. A self-hosted board has its own: see below. A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account.

## Limits

- On an Artifact the database cannot refuse a write when somebody changed the same field in the same moment, so the last one stays. When restoring a backup, ask others not to edit those tasks. A self-hosted board does refuse it.
- A file is deleted for good with the × beside it (editors and the owner). Copies that were downloaded or backed up stay, and on Cloudflare the database can be restored up to 30 days back. Restoring a backup of the board does not bring the file back. A restore reads each task again just before it writes and stops if somebody changed it; on an Artifact, whose database has no conditional write, a change made in that fraction of a second can still be overwritten (a self-hosted board refuses it).
- There are no notifications and no permissions per task. An Artifact board has no public API; a self-hosted board has MCP (sign in, or a key) and HTTP (a key).
- A self-hosted board: files up to 7 MB, roles are owner, editor and viewer, and Cloudflare's free quota applies ([how to set one up](../plugin/skills/shared-artifact-dashboard/references/homes.md)).
- On Pro, Max and Ultra, whoever may edit tasks may also change the page: [more on sharing](../plugin/skills/shared-artifact-dashboard/references/sharing.md).
- Claude writes to the main project of the config only. Projects added from the board itself are edited on the board.
- If two people change the same single-value field, such as status or owner, the later change stays. An unsent change to such a field is dropped, with a message, when someone else changed it meanwhile.
- If two people change the same line of a note or description within about 5 seconds, both versions of the line stay, one under the other, and the board says that two updates were joined. The same happens to a change that waited for a connection. Lines that only one of you changed are there once. Delete the version you do not want.
- A save that can never succeed, for example because the database is full, is not sent again by itself. The page says so, and the change stays only in that browser.
- If a task is deleted while you type in it, you are told that it was not saved. The text waits as a draft in your browser for two weeks and shows again only if the task is restored from a backup.
- If a task is deleted while a text you already saved is still waiting to be sent, a line above the board lets you copy or delete that text. It stays in your browser until you do, or until the task is back.
- The status, type and severity lists are fixed in the page. People, packages and sources are yours to set.
- The board translates its own words only. Tasks stay as they were written, and a log entry stays in the language of the person who made the change.
- The log gets one document per change, when the change is saved, and nothing is deleted from it by itself. From 80% of what the board takes, someone who may write can delete the oldest entries from the log's tab: at most 2,000 at a time, never one of the newest 5,000, nor the entry that keeps a project's highest task number. Save a JSON file first to keep them. If the page is closed in the moment between a save and its answer, the entry is written on the next visit from the same browser; if someone else changed the same field before that, it is missing. By default an artifact holds up to 25,000 documents and 100 MB ([help page](https://support.claude.com/en/articles/17153992-create-and-use-artifacts)). The log view shows the latest 300 entries.
- Tried with 500 tasks and 2,000 log entries: about 1 second to load on a desktop.
- Two tasks created at the same moment can share a number for up to half a minute. An open board then gives the later one the next number.
- The daily backup is made by an open board. On a day when nobody opens it there is none.
- The PDF is a picture: its text cannot be searched, and a very long board comes out less sharp.

## Troubleshooting

The scripts and tests say in one line what is missing:

- `py` is not found: try `python` or `python3`. If there is none, install Python 3.9 or newer.
- "Python 3.9 or newer is needed", "Node 22 or newer is needed": install a newer version.
- "Chrome, Edge or Chromium was not found": install one, or set `CHROME=<path to it>`.
- The page tests cannot run Python: set `PYTHON=<its command>`.

Reported by others about Claude itself:

- After a new publish, people with a shared link may still see the old version until the owner moves the shared version forward in the share menu ([report](https://github.com/anthropics/claude-code/issues/82820)).
- For someone who did not create the artifact, Claude may ask to approve every write, so unattended updates are not guaranteed ([report](https://github.com/anthropics/claude-code/issues/119849)).
- On Windows, installing or updating a plugin may fail with `EPERM`. Run the same command again ([report](https://github.com/anthropics/claude-code/issues/52435)).

## What is in the repository

A self-hosted board is built from `assets/home/` by `scripts/build_home.py` and set up by `scripts/home.py`.

`plugin/` is what gets installed: the skill, its evals, a short README and the license. The tests and the CI stay outside it. `plugin/evals/` holds example tasks with graders. `demo/` holds the made-up demo project and what builds it.

The other paths are inside `plugin/skills/shared-artifact-dashboard/`.

- `SKILL.md`: what Claude reads.
- `assets/src/`: the board's page, styles and code, with placeholders.
- `assets/board.config.example.json`: the one file you fill in per board; `assets/board.config.example.he.json` is the same in Hebrew.
- `scripts/`: build, write, check and measure. To change the look or behaviour of one board, copy `assets/src/` and pass the copy with `--src`.
- `assets/home/`: the code of a self-hosted board. `assets/lang/`: every text of the board, a file per language.
- `references/`: how it works, sharing, publishing, moving, self-hosted boards, languages, pitfalls, UI patterns, testing, easter eggs.
