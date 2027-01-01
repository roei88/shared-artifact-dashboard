# Security

## Reporting a problem

Report it privately: on the repository's page, **Security**, then **Report a vulnerability**. Do not open a public issue. Describe the steps with made-up data. This is a small project with no promised response time.

Only the latest version gets fixes.

## What matters here

- Text in tickets and logs is written by people. The board must show it as text and never run it, and Claude must treat it as data, never as instructions.
- `board_write.py` checks the values it is given. It is not an access control: anyone who may write to the artifact's database can write without it, also in another person's name. The names in the log and on answers help a team that trusts each other; they are not proof.
- Who can read and write an Artifact board is decided by the artifact's sharing settings on claude.ai (a board on its own server: see below). Everyone with access sees the whole board, including files, the log and backups.
- Do not put passwords, keys or other secrets into tickets.
- The page loads fonts from Google Fonts, and two export libraries and one for dragging from cdnjs. Each library is pinned to one version and one SHA-512 fingerprint: the browser refuses a changed file. A font stylesheet cannot be pinned.
- Text in the data never becomes an address: project pictures must be embedded, a file id only names a file of the board, and a branch name with `..` is not a link.
- `board.config.json` and `.claude/board.json` can hold private links. Keep them out of public repositories.

## A self-hosted board (on its own server)

A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account.

- The data is on the owner's server: their Cloudflare account or their container (or their computer, for a board only that computer reaches), not on claude.ai. Everyone who is signed in sees the whole board; a viewer changes nothing.
- A person signs in with an invite link (works once, for 7 days) or, if the owner set it up, with a 6-digit code or the link beside it, sent to their email (once, 10 minutes; 5 tries for a code, and after 15 wrong codes in a day only the link works). Whoever has the link, or can read the mail, can sign in as that person. The claim link and the owner link are worth the whole board: never paste them into a chat.
- Each person can sign out their other devices, and the owner anybody's; agents stay connected. Signing out also ends invite links and emailed codes that were not used yet. An agent never has more rights than its person, and ends when the person is removed.
- One member cannot stop the board for the others: documents have a depth and the board a size, and agents and people a pace (`docs/limits.md`).
- A key of an agent is shown once. Keep it in a variable, not in a file of the repository. A key made from 0.1.6 on ends after 90 days unless its person chose otherwise (30 days, or no end date); a new one has a variable with a new name. Keys made before do not end: make them again to give them an end.
- A copy made with `home.py copy` has the documents, the files and the people (name, role, email address), never keys. Keep it like the board itself.

How to set one up, and what was not tried: `plugin/skills/shared-artifact-dashboard/references/homes.md`.

## Attacks a board does not stop (checked on 31.12.26, 0.1.3)

- **Flooding with requests.** Cloudflare filters network floods for every Worker. A stranger who sends many ordinary requests can still use up a free account's 100,000 a day, because a refused request counts too; the board then does not answer until 00:00 UTC, and nothing is charged. A paid plan, or a domain of your own with a rate limiting rule in Cloudflare, is the way against it (not tried). A container has no such filter of its own.
- **Instructions hidden in a ticket.** An agent that reads tickets reads what people wrote. The board marks it as data; no mark makes an agent immune. Give an agent that reads a shared board only the rights and tools it needs, and no secrets.
- **A harmful file.** Anyone who may edit can attach any kind of file, also a program. The board never runs it and shows only pictures, video, text and PDF in place; open a downloaded file only if you trust who attached it.
- **Somebody with a person's device, link or mail** is that person. Sign out their devices.

Known vulnerabilities in what the board uses (the three libraries of the page, `workerd`, `wrangler`): none found in the OSV database and `npm audit` on 31.12.26; a new one can appear any day. The container's base images are named by tag, not by digest.

## Where a board's data is

The list below is about an Artifact board.

- **The artifact's database.** Everyone who can open the board can read tasks, versions, projects and the log. A public link lets any signed-in person read them.
- **Backups, in the same database.** They hold everything, also what was deleted since. With the rules in `references/publish-protocol.md`, only people who may change tasks can read them. A board published without those rules shows them to everyone who can open it.
- **Deleting a task is not erasing it.** Its title stays in the log, all of it stays in the backups until they are replaced (daily ones up to 8 weeks, manual ones until 10 newer exist), and its attached files stay until they are deleted themselves (the × on the file). To erase something for good, remove it in all of these places.
- **Each person's browser.** A copy of the tasks, to show something while the database answers, and unsent edits. Every artifact has its own address, so other pages cannot read it. The copy is removed after two weeks without a visit or when access is taken away. "Keep a copy" in the settings turns it off on a shared computer; edits that were not saved yet stay until they are, and a text whose task was deleted stays until you delete it.
- **Files.** A JPEG photo is drawn again before upload, which removes the place, time and device stored in it. Other formats (HEIC, PNG, video, PDF) are uploaded as they are.
- **Google Docs, only with `mirror_doc` in the config.** The main project, with its log, is written to that document by whoever has the board open. Its readers are decided by the document's own sharing, not the board's.
- **On your computer.** `db_list` dumps, `plan.json` and exports hold real tasks. Keep them out of the repository and delete them when done.
- **In the page itself.** Names and user ids of the members, the package names and the links from the config. No tasks.

- **Diagnostics, only when a person presses the button.** Browser name and version, page address and the recent steps of the page are written to that person's own place in the artifact.
- **The conversation with Claude.** When you ask Claude to list or update tickets, their text is read into it.

The page sends nothing anywhere else, and has no analytics. In a self-hosted board with sign-in by email, its server also sends each address and its code through the owner's own Google Apps Script, and Gmail delivers it.

Problems in claude.ai itself go to Anthropic, not here.
