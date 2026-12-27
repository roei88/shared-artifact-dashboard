# Working on this repository

- `plugin/` is what people install. Tests, CI and notes stay outside it.
- A generic plugin: no names, ids, links, images or ticket text of any real board in tracked files. Real boards live in `boards/` and working notes in `local/`; git ignores both. Start with `local/NEXT-SESSION.md`, if there is one.
- What the skill does and the order of work: `plugin/skills/shared-artifact-dashboard/SKILL.md`. Tests: `py tests/pick.py --run` before a commit runs the ones that the change needs.
- What differs between boards goes into the config, not the template.
- Never write to a live board, publish one or push without an explicit request.
