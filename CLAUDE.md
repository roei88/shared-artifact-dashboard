# Working on this repository

- `plugin/` is what people install. Tests, CI and notes stay outside it.
- A generic plugin: no names, ids, links, images or ticket text of any real board in tracked files. Everything that is not in git lives in `local/`, which git ignores: working notes, and real boards in `local/boards/`. Start with `local/NEXT-SESSION.md`, if there is one.
- What the skill does and the order of work: `plugin/skills/shared-artifact-dashboard/SKILL.md`. Tests: `CONTRIBUTING.md`. Run all of them before a commit.
- What differs between boards goes into the config, not the template.
- Never write to a live board, publish one or push without an explicit request.
- A language is in `languages.json` only when every text of it is translated and reviewed. After a new English text, run `scripts/translate.py out` and `in` for each language.
