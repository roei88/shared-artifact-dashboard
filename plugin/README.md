# shared-artifact-dashboard

Gives Claude a skill for a small team's shared task board: tasks, bugs, versions and requests, live for everyone who has it open. It is one claude.ai Artifact, or, for people outside Claude, runs in your own Cloudflare account or container. The board is in 10 languages (English, Chinese, Hindi, Spanish, Arabic, French, Portuguese, Russian, German and Hebrew); Arabic and Hebrew are laid out from right to left. The translations were made and checked by a model, not by native speakers. A board can replace any text, and add its own texts and languages.

Ask, for example: "Build me a shared task board for project X, with Dana and Omer", or "What is open on the board? Add a bug for the login page". Claude fills in one config file with you, builds the page, tests it and publishes it, and later updates its tickets through one script that checks every change.

## Install

```
claude plugin install shared-artifact-dashboard --marketplace roei88/shared-artifact-dashboard
```

Needs Claude Code 2.1.292 or newer. Other ways: the README of the repository.

## What you need

For an Artifact board, a Claude plan with artifact data storage and an account for every person on it. For a self-hosted board (`skills/shared-artifact-dashboard/references/homes.md`), people need no account. Python 3.9 or newer for the scripts. Node 22 or newer with Chrome, Edge or Chromium for the page tests. There are no packages to add, no hooks and no MCP server in the plugin. A self-hosted board has an MCP server of its own. A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account.

## What runs, what is stored, what leaves your machine

- On your machine: the Python scripts that build the page and check ticket changes, and the page tests, which start a local headless browser with a pretend database.
- In the artifact: tasks, versions, projects, the log, backups and attached files. Diagnostics (browser name and version, page address, the page's recent steps) are added only when a person presses the button.
- On a self-hosted board, if you set one up: the same, on your own Cloudflare account, server or computer, with the names of the people and the sums of their keys, and their emails if you use sign-in by email.
- In each viewer's browser: a cached copy of the board, unsent edits, drafts and display choices.
- The published page loads fonts from Google Fonts (`fonts.googleapis.com`), and the libraries SortableJS, html2canvas and jsPDF from `cdnjs.cloudflare.com`.
- Off unless you turn it on: a copy of the main project in a Google Doc, through your own Google Docs connector. It replaces the whole content of that document.
- When Claude updates or lists tickets, their text is read into that conversation.

## What is here

- `skills/`: the skill, with its scripts, page source and references.
- `evals/`: example tasks with graders.

## License

Free for personal and other noncommercial use, under the [PolyForm Noncommercial License 1.0.0](LICENSE). Use in or for a business, selling it, or putting it into a product or a paid service needs written permission first: open an issue. The code is public, but this is not an open source license. Versions up to 0.1.1 came out under the MIT license. The tasks and files on your board are yours.
