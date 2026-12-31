# Sharing a board

The person shares the artifact from claude.ai; you cannot. Tell them what follows before they rely on it.

## Who can change the tasks

From https://support.claude.com/en/articles/9547008-share-artifacts (read 26.12.26; read it again before you promise anything):

- **Contributor** changes the data but not the page. Team and Enterprise plans only.
- **Email invitation** (beta, paid plans): Viewer, Commenter or Editor. An Editor can also change the page itself. The invited person needs a Claude account.
- **Anyone with the link:** people outside the organization can read saved data once signed in and cannot change it. On Pro, Max and Ultra, "outside your organization" means anyone but the owner.

The board this skill grew from is shared by two people, each from their own account. What each permission allows differs between plans, so have the second person change one task before the team relies on the board.

## Who can read what

- Everyone who can open the board reads all of it: tasks, files, the log with the titles of deleted tasks. There is no private task.
- A public link lets any signed-in person read the board. Say this before the person makes one.
- Backups are readable only by people who may change tasks, if the board was published with the rules in `publish-protocol.md`. An older board: declare them before sharing it wider.
- A `mirror_doc` copy is read by whoever that Google document is shared with.

## People without a Claude account

With "Anyone with the link", claude.ai opens the page to them, but the tasks are in the database, which only someone signed in can read: they see a board with no tasks and a message that says why. A free account is enough to read; to change tasks the owner invites them by email as an editor (a Claude account, and in Team or Enterprise the organization's sharing settings). People who should use the board without any account need a self-hosted board: `references/homes.md`. Say this when someone asks for a link for such people. Source: support.claude.com/en/articles/9547008-share-artifacts (read on 31.12.26). A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account.

## After every publish

It was reported that a shared link can stay on the version from the moment of sharing (https://github.com/anthropics/claude-code/issues/82820). If the board is shared, ask the person to check in the share menu that the shared version is the new one.

The `lang/` files of the build are published with the page, at every publish. A board with its own texts: the folder `texts` moves together with `board.config.json`.

## Writes by someone who did not create the artifact

It was reported that Claude asks them to approve every write (https://github.com/anthropics/claude-code/issues/119849). Do not promise unattended or scheduled updates to anyone but the owner.
