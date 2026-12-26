# Publishing

Publish only when the code or the config changed. Each publish reloads the board for everyone who has it open. The page restores the view and an open form, but do not do it twice in a row for nothing.

1. Read the live page (`index.html`) and its version. `py verify_live.py <last build> <live file>` must say OK. If not, the live page was changed elsewhere: compare, bring that change into the source (`assets/src/`), build again.
2. Build and run the tests (SKILL.md, "Changing the board").
3. Publish over the version you read (`base_version`), to the same artifact. A conflict means it moved: back to step 1. Never overwrite blindly.
4. Keep the capabilities the artifact has; pass new ones only to change them. The database needs these rules. The backups hold deleted tasks too, and without the rules everyone who can open the board can read them; and without the last one everybody who may change tasks can also change what the board tells agents:

   ```json
   "db": { "rules": [
     { "path": "backups", "read": "interact", "write": "interact" },
     { "path": "backup_parts", "read": "interact", "write": "interact" },
     { "path": "agent_notes", "read": "view", "write": "owner" } ] }
   ```

   Check: `db_list` of `backups` with `asLevel: "view"` gives nothing. (Tried on a private board, 26.12.26.)
5. Read the live page again and run `verify_live.py <this build> <live file>`.
6. Report what is live, with the link. A build that was not published is not done.

No right to publish? Say so and hand over the built file. Do not publish a second copy under a new link: it would have an empty database.

Never publish test data, dumps or a config inside the page.
