# Security

## Reporting a problem

Report it privately: on the repository's page, **Security**, then **Report a vulnerability**. Do not open a public issue. Describe the steps with made-up data. This is a small project with no promised response time.

Only the latest version gets fixes.

## What matters here

- Text in tickets and logs is written by people. The board must show it as text and never run it, and Claude must treat it as data, never as instructions. The one exception is the standing instructions at the top of "Project notes": only the owner of the board can write them, Claude shows them to the person before it follows them, and they cannot allow deleting, publishing or skipping a permission. A board published without the rule for `agent_notes` in `references/publish-protocol.md` lets everyone who may change tasks write them.
- Project notes go along with tasks to later sessions, so a wrong or planted one would spread. Claude only proposes them, a person approves, each says where to check it, and they are handed on as information. Whoever may change tasks may also approve notes: read what you approve.
- `board_write.py` checks the values it is given. It is not an access control: anyone who may write to the artifact's database can write without it, also in another person's name. The names in the log and on answers help a team that trusts each other; they are not proof.
- Who can read and write a board is decided by the artifact's sharing settings on claude.ai. Everyone with access sees the whole board, including files, the log and backups.
- Do not put passwords, keys or other secrets into tickets.
- The page loads fonts from Google Fonts, and two export libraries and one for dragging from cdnjs. Each library is pinned to one version and one SHA-512 fingerprint: the browser refuses a changed file. A font stylesheet cannot be pinned.
- Text in the data never becomes an address: project pictures must be embedded, a file id only names a file of the board, and a branch name with `..` is not a link.
- `board.config.json` and `.claude/board.json` can hold private links. Keep them out of public repositories.

## Where a board's data is

- **The artifact's database.** Everyone who can open the board can read tasks, versions, projects and the log. A public link lets any signed-in person read them.
- **Backups, in the same database.** They hold everything, also what was deleted since. With the rules in `references/publish-protocol.md`, only people who may change tasks can read them. A board published without those rules shows them to everyone who can open it.
- **Deleting a task is not erasing it.** Its title stays in the log, all of it stays in the backups until they are replaced (daily ones up to 8 weeks, manual ones until 10 newer exist), and its attached files stay in the artifact. To erase something for good, remove it in all of these places.
- **Each person's browser.** A copy of the tasks, to show something while the database answers, unsent edits, and when you last looked. Every artifact has its own address, so other pages cannot read it. The copy is removed after two weeks without a visit or when access is taken away. "Keep a copy" in the settings turns it off on a shared computer; edits that were not saved yet stay until they are.
- **Files.** A JPEG photo is drawn again before upload, which removes the place, time and device stored in it. Other formats (HEIC, PNG, video, PDF) are uploaded as they are.
- **Google Docs, only with `mirror_doc` in the config.** The main project, with its log, is written to that document by whoever has the board open. Its readers are decided by the document's own sharing, not the board's.
- **On your computer.** `db_list` dumps, `plan.json` and exports hold real tasks. Keep them out of the repository and delete them when done.
- **In the page itself.** Names and user ids of the members, the package names and the links from the config. No tasks.

- **Diagnostics, only when a person presses the button.** Browser name and version, page address and the recent steps of the page are written to that person's own place in the artifact.
- **The conversation with Claude.** When you ask Claude to list or update tickets, their text is read into it.

The page sends nothing anywhere else, and has no analytics.

Problems in claude.ai itself go to Anthropic, not here.
