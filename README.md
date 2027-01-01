# shared-artifact-dashboard

A shared task board for a small team, inside one claude.ai Artifact or, for people outside Claude, in your own Cloudflare account (free, no server to run) or on a server of your own (a container: Railway or any server). Claude can build it for you. People update the tickets on the board, and agents can too: Claude, and on your own server also Codex and other tools. The board itself is in 10 languages (English, Chinese, Hindi, Spanish, Arabic, French, Portuguese, Russian, German and Hebrew; Arabic and Hebrew right to left). The translations were made and checked by a model, not by native speakers. A board can replace any text, and add its own texts and languages.

### [Try the live demo](https://roei88.github.io/shared-artifact-dashboard/)

Made-up tasks, nothing to install. Your changes stay in your own tab.

[![The demo board in English, with made-up data: four status columns, a version bar and filters](demo/project/board.en.png)](https://roei88.github.io/shared-artifact-dashboard/)

## Start

### [Build my board now](https://claude.ai/code/new?q=Build%20me%20a%20shared%20task%20board.%20First%20run%3A%20git%20clone%20https%3A%2F%2Fgithub.com%2Froei88%2Fshared-artifact-dashboard%20and%20follow%20plugin%2Fskills%2Fshared-artifact-dashboard%2FSKILL.md%20in%20it.%20Ask%20me%20where%20the%20board%20will%20live%20%28a%20Claude%20Artifact%20or%20a%20server%20of%20my%20own%29%2C%20the%20project%20name%2C%20the%20people%20and%20the%20language%2C%20and%20then%20what%20else%20I%20want%20to%20fit%3A%20packages%2C%20links%2C%20look%2C%20my%20own%20texts.)

For a phone or a computer, with nothing to install: it opens Claude Code on the web with the request already written. Read it, then send it. It needs a paid Claude plan with Claude Code, and may ask you to connect GitHub once. Claude asks where the board will live, its name, people and language, and what else to fit. A board on a server of your own is prepared there and set up from a computer.

### Install it, to have it in every session

- **Web or the Claude desktop app:** open [Customize > Plugins](https://claude.ai/customize/plugins), choose Add > Add marketplace > Add from a repository, enter `roei88/shared-artifact-dashboard`, and add the plugin.
- **Terminal:** one line, with Claude Code 2.1.292 or newer:

```
claude plugin install shared-artifact-dashboard --marketplace roei88/shared-artifact-dashboard
```

- **Inside Claude Code, any version:**

```
/plugin marketplace add roei88/shared-artifact-dashboard
/plugin install shared-artifact-dashboard@shared-artifact-dashboard
```

Then start a new session and ask:

> Build me a shared task board for project X, with Dana and Omer.

Claude asks for the details it needs and builds the page. An Artifact is published as your own private artifact, and you decide whom to share it with. A server of your own starts with you as its owner, and you invite people by a link.

You can also [build the demo on your own computer](docs/details.md#build-the-demo-yourself).

## What you get

- **Tasks:** columns or a list, filters, search, drag and drop, files, "blocked by".
- **Versions:** progress, and a list of tasks that every new version starts with.
- **Teamwork:** live updates, requests that wait for an answer, a change log.
- **Safety:** a daily backup with restore. An edit that was not saved is kept and sent again.
- **Your way:** language, light or dark, and look, for each viewer.
- **Claude as a teammate:** it reads what is on the board, adds and updates tasks, and checks after writing. It never deletes a task, and never overwrites a change someone made meanwhile.

## What you need

- A Claude plan that lets artifacts store data: Pro, Max, Ultra, Team or Enterprise.
- Chrome or Edge: the board is tested in them. Safari and Firefox were not tried.
- An Artifact board: a Claude plan that lets artifacts store data (Pro, Max, Ultra, Team or Enterprise), and a Claude account for every person on it.
- Outside Claude only (an Artifact board needs none of this): a [self-hosted board](plugin/skills/shared-artifact-dashboard/references/homes.md) (a Cloudflare account or a container; or your computer only, to try it): people join by a link, without an account (one link for each device or browser), and agents of other tools work on it too, by signing in or with a key. The free Cloudflare plan allows 100,000 requests a day; [lifting the limits](plugin/skills/shared-artifact-dashboard/references/homes.md#lifting-the-limits-cloudflares-paid-plan-optional) is Cloudflare's paid plan, from 5 dollars a month (limits and prices as of 31.12.26, the release of 0.1.3; Cloudflare can change them). A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account.
- A board lives in one place. A [self-hosted board](plugin/skills/shared-artifact-dashboard/references/homes.md) opens in a browser, at its own address, and is not in the list of artifacts in Claude. An Artifact board opens in Claude only, for people with a Claude account. One board that opens both ways does not exist yet.
- Python 3.9+. Node 22+ for the page tests (with Chrome, Edge or Chromium) and for a self-hosted board on Cloudflare. In Claude Code on the web they are there already.

## Your data

Everything is stored in your own artifact, or on your own server if you set one up, with a copy in each viewer's browser. There is no server of ours and no analytics. Sharing an Artifact board: a free Claude account is enough to read it, changing tasks needs an invitation, and someone without an account sees no tasks (for them, a server of your own). What can stop a board, and its limits: [docs/limits.md](docs/limits.md). Known limit of an Artifact board: a restore from a backup can overwrite a change that a teammate makes to the same field in that very moment. The page loads fonts from Google (`fonts.googleapis.com`) and three libraries (SortableJS, html2canvas, jsPDF) from `cdnjs.cloudflare.com`. A copy to a Google Doc is off unless you turn it on. [Everything about data and security](SECURITY.md)

## More

[Details, limits and troubleshooting](docs/details.md) · [Working on the code](docs/development.md) · [Contributing](CONTRIBUTING.md) · [What is new, with pictures](docs/releases/0.1.6.md) · [Changelog](CHANGELOG.md) · [License](LICENSE)

## License

Free for personal and other noncommercial use, under the [PolyForm Noncommercial License 1.0.0](LICENSE). Use in or for a business, selling it, or putting it into a product or a paid service needs written permission first: open an issue. The code is public, but this is not an open source license. Versions up to 0.1.1 came out under the MIT license. The tasks and files on your board are yours.
