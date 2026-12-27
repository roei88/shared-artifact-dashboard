# shared-artifact-dashboard

A shared task board for a small team, inside one claude.ai Artifact. Claude builds it for you and keeps its tickets up to date. The board itself is in English or Hebrew.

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

- **Tasks:** columns or a list, filters, search, drag and drop, files, "blocked by", and how we know that it is done.
- **Versions:** progress, and a list of tasks that every new version starts with.
- **Teamwork:** live updates, what changed since your last visit, one page with what waits for you, a change log.
- **Safety:** a daily backup with restore. An edit that was not saved is kept and sent again.
- **Your way:** language, light or dark, and look, for each viewer.
- **Claude as a teammate:** it lists what is open, claims a task and updates it. Choose "Give to Claude" where you choose the owner, and the request is written for you. What everyone should know about the project is kept on the board. It never deletes a task, and never overwrites a change someone made meanwhile.

## What you need

- A Claude plan that lets artifacts store data: Pro, Max, Ultra, Team or Enterprise.
- A Claude account for every person on the board.
- Python 3.9+. For the page tests also Node 22+ and Chrome, Edge or Chromium.

## Your data

Everything is stored in your own artifact, with a copy in each viewer's browser. There is no other server and no analytics. The page loads fonts from Google (`fonts.googleapis.com`) and three libraries (SortableJS, html2canvas, jsPDF) from `cdnjs.cloudflare.com`. A copy to a Google Doc is off unless you turn it on. [Everything about data and security](SECURITY.md)

## More

[Details, limits and troubleshooting](docs/details.md) · [Contributing](CONTRIBUTING.md) · [What is new, with pictures](docs/releases/0.2.0.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
