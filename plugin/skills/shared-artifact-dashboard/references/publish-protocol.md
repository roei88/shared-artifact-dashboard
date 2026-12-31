# Publishing

Publish only when the code or the config changed. Each publish reloads the board for everyone who has it open. The page restores the view and an open form, but do not do it twice in a row for nothing.

1. Read the live page (`index.html`) and its version. `py verify_live.py <last build> <live file>` must say OK. If not, the live page was changed elsewhere: compare, bring that change into the source (`assets/src/`), build again.
2. Build and run the tests (SKILL.md, "Changing the board").
3. Publish over the version you read (`base_version`), to the same artifact: the page as `index.html` **together with** every `lang/*.js` of the build, from files, in one publish. `verify_live.py <build> <live file> <folder with the published lang files>` compares those too. A conflict means it moved: back to step 1. Never overwrite blindly.
4. Keep the capabilities the artifact has; pass new ones only to change them. The backups hold deleted tasks too, so the database needs these rules; without them everyone who can open the board can read the backups:

   ```json
   "db": { "rules": [
     { "path": "backups", "read": "interact", "write": "interact" },
     { "path": "backup_parts", "read": "interact", "write": "interact" } ] }
   ```

   Check: `db_list` of `backups` with `asLevel: "view"` gives nothing.
5. Read the live page again and run `verify_live.py <this build> <live file>`.
6. Report what is live, with the link. A build that was not published is not done.

No right to publish? Say so and hand over the built file. Do not publish a second copy under a new link: it would have an empty database.

Never publish test data, dumps or a config inside the page.
