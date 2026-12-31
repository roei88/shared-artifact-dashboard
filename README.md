# shared-artifact-dashboard

A shared task board for a small team, inside one claude.ai Artifact or on a server of your own: a Cloudflare account, or a container (Railway or any server). Claude builds it for you and keeps its tickets up to date. The board itself is in 10 languages (English, Chinese, Hindi, Spanish, Arabic, French, Portuguese, Russian, German and Hebrew; Arabic and Hebrew right to left). The translations were made and checked by a model, not by native speakers. A board can replace any text, and add its own texts and languages.

### [Try the live demo](https://roei88.github.io/shared-artifact-dashboard/)

Made-up tasks, nothing to install. Your changes stay in your own tab.

[![The demo board in English, with made-up data: four status columns, a version bar and filters](demo/project/board.en.png)](https://roei88.github.io/shared-artifact-dashboard/)

## Start

### [Build my board now](https://claude.ai/code/new?q=Build%20me%20a%20shared%20task%20board.%20First%20run%3A%20git%20clone%20https%3A%2F%2Fgithub.com%2Froei88%2Fshared-artifact-dashboard%20and%20follow%20plugin%2Fskills%2Fshared-artifact-dashboard%2FSKILL.md%20in%20it.%20Ask%20me%20for%20the%20project%20name%20and%20the%20people.)

For a phone or a computer, with nothing to install: it opens Claude Code with the request already written. Read it, then send it.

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

Claude asks for the few details it needs, builds the page and publishes it as your own private artifact. You decide whom to share it with.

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
- An Artifact board: a Claude account for every person on it. A board on [its own server, called a home](plugin/skills/shared-artifact-dashboard/references/homes.md) (a Cloudflare account or a container; or your computer only, to try it): people join by a link, without an account, and agents of any tool work on it with a key.
- Python 3.9+. For the page tests also Node 22+ and Chrome, Edge or Chromium.

## Your data

Everything is stored in your own artifact, or on your own server if you set one up, with a copy in each viewer's browser. There is no server of ours and no analytics. The page loads fonts from Google (`fonts.googleapis.com`) and three libraries (SortableJS, html2canvas, jsPDF) from `cdnjs.cloudflare.com`. A copy to a Google Doc is off unless you turn it on. [Everything about data and security](SECURITY.md)

## More

[Details, limits and troubleshooting](docs/details.md) · [Working on the code](docs/development.md) · [Contributing](CONTRIBUTING.md) · [What is new, with pictures](docs/releases/0.1.3.md) · [Changelog](CHANGELOG.md) · [License](LICENSE)

## License

Free for personal and other noncommercial use, under the [PolyForm Noncommercial License 1.0.0](LICENSE). Use in or for a business, selling it, or putting it into a product or a paid service needs written permission first: open an issue. The code is public, but this is not an open source license. Versions up to 0.1.1 came out under the MIT license. The tasks and files on your board are yours.
