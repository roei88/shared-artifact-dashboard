# A self-hosted board: for people without a Claude account

**Only for people who do not use the board inside claude.ai.** An Artifact board needs none of this page: no server, no Cloudflare account, no limits of theirs. A self-hosted board is for people without a Claude account and agents of other tools. A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account. `home.py` is the command for a self-hosted board.

**One place for each board.** A board lives in one place. A self-hosted board opens in a browser, at its own address, and is not in the list of artifacts in Claude. An Artifact board opens in Claude only, for people with a Claude account. One board that opens both ways does not exist yet.

**Correct as of the release of 0.1.3 (31.12.26).** What this page says about other companies (Cloudflare, Railway, Google, and the tools that connect): their prices, free limits, screens and terms. They change these without notice; before relying on one, or paying, check the company's own pages. This is not an offer or a promise on their behalf.

A self-hosted board has a server of its own, instead of a claude.ai Artifact. On Cloudflare that means: in your own account, with no server to run. A server you look after is only the container way. There are two kinds that others can reach: a Cloudflare account, and a container (Railway or a server of your own); it can also run on one computer only, to try it. It is one small program that serves the same board page and keeps the data itself. People join with a link, without an account. Agents of any tool read and change tasks: they sign in, or use a key of their own. Everything is set up with `scripts/home.py` (`python3` on Mac and Linux).

## Which server

- **Cloudflare, free account:** the usual choice. On the internet with https, nothing to keep running.
- **A service that runs containers** (Railway is the example): when Cloudflare is not wanted.
- **A server of your own with a domain:** full control; you keep it up to date.
- **This computer only** (`home.py run`): to try it, or for one person. Nobody else can reach it.
- **A static host, Notion, an Artifact of another tool:** they can hold a link to the board, not the board. Nothing there keeps data for people without an account.

**Set a self-hosted board up from Claude Code on a computer, not from a cloud session** (claude.ai/code, a phone). A cloud session does not reach Cloudflare or Railway by default, the page that claims the board opens in the browser of the machine that runs the command, and the owner's key is kept in `~/.shared-board/` there, which a cloud session loses. In a cloud session: fill in the config, build and show the board, give the person the config and the `texts` folder, and say that the rest is done on a computer.

## What is done by hand, and what is not

- Opening the Cloudflare account: only a person, once.
- The first deploy: one command, `home.py deploy`, run by you or by Claude on a computer.
- A new version of the board: never by itself. Run the same command again; data and people stay.
- Codes by email: optional, one set-up at Google, below.

## A Cloudflare account

Free, and no card was asked for when this was tried. Only the person opens it: the password, the confirmation mail and the check that they are human are theirs. Two ways:

- **Deploy first, then claim** (the shortest): steps 1 and 2 below with `--accept-terms`. The claim page creates the account, or signs in to one, and the board becomes theirs. It has to be done within 60 minutes.
- **Account first:** dash.cloudflare.com/sign-up, an email and a password, then the link in the mail that Cloudflare sends. Then `npx wrangler login` on the computer, "Allow" in the page that opens, and deploy.

After the first deploy the account may be asked to choose a `workers.dev` name; it becomes part of the board's address. Two-step sign-in in the Cloudflare account is worth turning on: whoever gets into the account gets the board.

## Cloudflare, three steps

1. `home.py deploy --config board.config.json --name team`. It needs Node.js with `npx`, and runs `npx wrangler@4.177.0`.
   - Signed in to wrangler (`npx wrangler login`): an ordinary deploy. Running it again updates the code and keeps data and people. `--domain board.example.com` uses a domain of yours, and is remembered for the next deploys.
   - Not signed in, a new board: it names Cloudflare's terms and privacy policy and stops. `--accept-terms` goes on with a temporary board: on the internet and **empty**, gone after 60 minutes unless claimed.
   - It refuses a permanent board while you are signed out (sign in first), and a temporary board once you are signed in (claim it, then `home.py claimed`).
2. A temporary board only: `home.py claim --name team` opens the page where it becomes yours. There the person does what only a person can: password, the mail to confirm, the check that they are human. Then `home.py claimed --name team`.
3. Copy the tasks in (`moving.md`), and send each person their link.

The claim link is worth the whole account to anyone who has it: never paste it into a chat. It is kept in a file for this person only and never printed.

## Railway, three steps

1. `home.py container --config board.config.json --name team --out ./box --railway`, with the Railway CLI installed. The sign-up page that opens is the person's.
2. `home.py owner-link --name team`.
3. Copy the tasks in.

The free plan gives 5 dollars of use a month, 0.5 GB of memory and one volume of 0.5 GB. It sleeps after some quiet minutes, so the first opening is slow, and it stops until next month when the money is used up. A domain of your own for a container needs a paid plan.

## A server of your own

`home.py container --config board.config.json --name team --out ./box --public-url https://board.example.com`, copy the folder to the server, put `DOMAIN`, `SETUP` and `PUBLIC_URL` in a file `.env` in that folder, and run `docker compose up -d`. Caddy gets the https certificate by itself. The command prints the `SETUP` value: it is a sum, not the code. Then `home.py owner-link --name team`.

The server never listens beyond this computer without `PUBLIC_URL`.

## People and agents

The owner invites on `/users`: a link works once, for 7 days. Signing in is kept in one browser: each other device or browser of the same person (also Chrome beside Safari on one phone, or a private window) needs a new link, opened there. Both stay signed in, as the same person. The owner makes it with "New link" in that person's row; for the owner's own second device: `home.py owner-link`. With codes by email each person does it alone. On `/users` the owner also changes a person's role (owner, editor, viewer); one owner always stays. Under "My agents" each person chooses a tool and gets its lines. An agent never has more rights than its person, and ends with them.

An agent works on every project of the board. A key names its project by its letters; to list or create in a project other than the main one, `read_tasks` and `change_tasks` (and `/api/tasks`, `/api/change`) take `project`, its letters. One request changes one project.

Signing in is the first way: the tool gets the address `<home>/mcp`, the browser opens, and the person presses "Allow". No key is made.

- Codex: `codex mcp add`, which opens the sign-in. Tried with 0.180.0 on a self-hosted board on the same computer.
- Claude Code: `claude mcp add --transport http`, then `/mcp`. Tried with 2.1.358 on a self-hosted board on the same computer, through `claude mcp login`.
- Cursor (Grok Build): the link "Add to Cursor", or the lines for its MCP file in the project. Cloud agents are set up at cursor.com/agents. Not tried.
- Claude on the web, desktop and phone: Customize, Connectors, Add custom connector. On Team and Enterprise an owner adds it. Needs a self-hosted board on the internet. Not tried.
- ChatGPT on the web: Plugins, Add custom MCP server. OpenAI names only Business, Enterprise and Edu for this; with another plan, use Codex. Needs a self-hosted board on the internet. Not tried.
- Another tool with MCP: the address. Not tried.

A key is the second way, for Cursor, Codex, Claude Code, another tool and a shell. It is shown once and belongs in a variable such as `BOARD_PRJ_CURSOR`; the page gives the name and the commands that set it. The shell lines were tried in bash and in PowerShell, not in zsh. A key made from 0.1.6 on ends after 90 days, unless its person chose 30 days or no end date; the page shows the day beside the agent, marked in the last week. To go on, make a new key on the same page: its variable has a new name, so set it and use it in the tool's lines. Keys made before do not end: make them again to give them an end.

- A firewall or bot protection in front of a domain of your own must let `/mcp`, `/oauth/` and `/.well-known/` through.
- A connection ends after 90 days. Allow it again then.

`board_url` stays empty for a self-hosted board: the board knows its own address. `.claude/board.json` is for Artifact boards only; a session finds such a board through its MCP connection or its key.

## Limits and copies

- Cloudflare free: 100,000 requests, 5 million rows read and 100,000 written a day, 5 GB stored, 10 ms of processor time a request. Over a daily limit, operations fail until 00:00 UTC; nothing is charged. The board shows no count of its own yet: the Cloudflare dashboard does.
- A file is up to 7 MB.
- The board's server holds each member to a pace and the board to a size (`429` with `Retry-After`, or `quota_exceeded`). What can stop a board, the numbers and the official pages: `docs/limits.md` of the repository.
- Cloudflare can take a board back to any moment of the last 30 days. Elsewhere, run `home.py copy --name team --out <folder>` on a schedule of your own. The copy has the documents, the files and the people (name, role, email address), never keys. `import` adds the people who are missing, with their roles, and prints a link for each one who signs in with a link. A copy in which two projects have or had the same letters is refused, and the board stays as it was: the message names both. Change `symbol` or `aliases` of one of them in the file board.json of the copy and import again.
- A lost owner key: `home.py owner-link --name team` makes a new one.
- A lost computer, or another one: what was kept in `~/.shared-board/` is not there. Sign in to wrangler with the same Cloudflare account and run `home.py deploy --config board.config.json --name team` with the same name and config. The board, its data and its people stay, you are the owner again, and a new link is printed. Tried on Cloudflare; not tried for a container.
- The details for a fault report are copied, not sent: ask the person to press "Copy" under the diagnostics and send you the text.

## Lifting the limits: Cloudflare's paid plan (optional)

Your own account, your own card; Claude never does this step. Read from Cloudflare's documentation on 31.12.26 (the release date of 0.1.3); prices can change: developers.cloudflare.com/workers/platform/pricing and developers.cloudflare.com/durable-objects/platform/pricing.

- Workers Paid costs at least 5 US dollars a month, for the whole account.
- Requests: no daily limit. Workers includes 10 million a month, then 0.30 dollars a million. Durable Objects, which hold the board, include 1 million a month, then 0.15 dollars a million; the time they run is billed too.
- The database: 25 billion rows read and 50 million written a month included, then 0.001 and 1 dollar a million. 5 GB stored included, then 0.20 dollars a GB a month.
- A paid plan has no hard stop: heavy use is billed. Set a budget alert in the Cloudflare dashboard (Billing).

How: in the dashboard, the plans of "Workers & Pages", choose "Workers Paid" and add a card. The board needs no change. The limits of the board itself stay: a file up to 7 MB, and at most 90 sign-in mails a day.

## Sign in with email (optional)

Without it, people get one-time links. With it, the owner writes down each person's email, and the person signs in with a 6-digit code sent to it, from any device. No link, no password. The mail goes out of your own Gmail account through a small Google Apps Script; no card and no domain. The sender does not change by itself: after another person became the owner, codes still leave from the Gmail that holds the script, until that person sets it up again with their own account (the steps below) and the board is deployed.

The owner finds the same steps, in the board's language, at the bottom of `/users`. The names of Google's buttons are as on its English screens.

1. On the computer where the board was set up: `home.py mailer --name team`. It writes `~/.shared-board/mailer/team.gs`, the script with a secret of its own. Copy all of it; never paste it into a chat.
2. Open script.google.com with the Gmail that will send the codes, and press "New project".
3. Replace everything in `Code.gs` with what you copied, and save.
4. "Deploy", "New deployment", type "Web app". "Execute as": "Me". "Who has access": "Anyone" (not "Anyone with Google account"). "Deploy". "Description" may stay empty.
5. "Authorize access", the same account. A warning follows, "Google hasn't verified this app": it is your own script. If there is no red box, press "Advanced". In the red box press the underlined line at its bottom, "Go to Untitled project (unsafe)" (the project's name), not the email address. On the next screen press "Continue" (on some screens "Allow"). The permission is "Send email as you".
6. Copy the web app's address (it ends with `/exec`): `home.py mailer --name team --url <that address>`, then deploy or run the board again. On Railway the same `home.py container --railway`; on a server of your own set `MAILER` and `MAILER_SECRET` in `.env` (in `~/.shared-board/team.mailer`: `MAILER` is its `url` and `MAILER_SECRET` its `secret`).
7. Check: on `/users` give yourself an email ("Set email"), then sign in from a private window with the code that arrives. With no code, the owner sees on `/users` that the sender refused.

Limits: a free Gmail account sends to 100 addresses a day (1,500 on Workspace); the board's server sends at most 90 a day, and for one address one a minute, 5 an hour and 10 a day (on Cloudflare also 20 a day for one asker, 4 of them for one address). A code works once, for 10 minutes, with 5 tries, and after 15 wrong codes in a day only the link of a mail signs that address in. Somebody who knows an address and asks from several places can still use up its mails for a day; a link from the owner works then. Whoever can read the person's mail can sign in as them.

## Not tried yet

Tried so far: a temporary Cloudflare board that was then claimed, a phone on it, and the container built and run with Docker on one computer (Linux, x64), and sign-in by email through a real Google Apps Script. Not tried: Railway, the container behind a real https address or on arm64, Safari, Cursor, ChatGPT and Claude on the web.
