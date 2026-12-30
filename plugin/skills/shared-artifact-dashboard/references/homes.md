# A home for the board: for people without a Claude account

A home is one small program that serves the same board page and keeps the data itself. People join with a link, without an account. Agents of any tool read and change tasks with a key of their own. Everything is set up with `scripts/home.py` (`python3` on Mac and Linux).

## Which home

- **Cloudflare, free account:** the usual choice. On the internet with https, nothing to keep running.
- **A service that runs containers** (Railway is the example): when Cloudflare is not wanted.
- **A server of your own with a domain:** full control; you keep it up to date.
- **This computer only** (`home.py run`): to try it, or for one person. Nobody else can reach it.
- **A static host, Notion, an Artifact of another tool:** they can hold a link to the board, not the board. Nothing there keeps data for people without an account.

## Cloudflare, three steps

1. `home.py deploy --config board.config.json --name team`. It runs `npx wrangler@4.177.0`.
   - Signed in to wrangler: an ordinary deploy. Running it again updates the code and keeps data and people. `--domain board.example.com` uses a domain of yours.
   - Not signed in: it names Cloudflare's terms and privacy policy and stops. `--accept-terms` goes on with a temporary home: on the internet and **empty**, gone after 60 minutes unless claimed.
2. A temporary home only: `home.py claim --name team` opens the page where it becomes yours. There the person does what only a person can: password, the mail to confirm, the check that they are human. Then `home.py claimed --name team`.
3. Copy the tasks in (`moving.md`), and send each person their link.

The claim link is worth the whole account to anyone who has it: never paste it into a chat. It is kept in a file for this person only and never printed.

## Railway, three steps

1. `home.py container --config board.config.json --name team --out ./box --railway`, with the Railway CLI installed. The sign-up page that opens is the person's.
2. `home.py owner-link --name team`.
3. Copy the tasks in.

The free plan gives 5 dollars of use a month, 0.5 GB of memory and one volume of 0.5 GB. It sleeps after some quiet minutes, so the first opening is slow, and it stops until next month when the money is used up. A domain of your own for a container needs a paid plan.

## A server of your own

`home.py container --config board.config.json --name team --out ./box --public-url https://board.example.com`, copy the folder to the server, put `DOMAIN`, `SETUP` and `PUBLIC_URL` in a file `.env` in that folder, and run `docker compose up -d`. Caddy gets the https certificate by itself. The command prints the `SETUP` value: it is a sum, not the code. Then `home.py owner-link --name team`.

The home never listens beyond this computer without `PUBLIC_URL`.

## People and agents

The owner invites on `/people`: a link works once, for 7 days. Each person makes a key for their own agent there, and gets the lines for their tool. ChatGPT and other tools with OAuth need only the address `<home>/mcp`: they ask to sign in, and the person presses "Allow". An agent never has more rights than its person, and ends with them.

## Limits and copies

- Cloudflare free: 100,000 requests, 5 million rows read and 100,000 written a day, 5 GB. Over it, operations fail until 00:00 UTC; nothing is charged.
- A file is up to 7 MB.
- Cloudflare can take a board back to any moment of the last 30 days. Elsewhere, run `home.py copy --name team --out <folder>` on a schedule of your own. The copy has the documents and files, never keys.
- A lost owner key: `home.py owner-link --name team` makes a new one.

## Not tried yet

A real Cloudflare account, Railway, a built container, a real phone, Safari, Cursor and ChatGPT.
