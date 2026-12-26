# shared-artifact-dashboard

A shared task board for a small team, inside one claude.ai Artifact. Claude builds it for you and keeps its tickets up to date. The board itself is in English or Hebrew.

### [Try the live demo](https://roei88.github.io/shared-artifact-dashboard/)

Made-up tasks, nothing to install. Your changes stay in your own tab.

[![The demo board in English, with made-up data: four status columns, a version bar and filters](plugin/skills/shared-artifact-dashboard/assets/demo/board.en.png)](https://roei88.github.io/shared-artifact-dashboard/)

## Start

In Claude Code:

```
/plugin marketplace add roei88/shared-artifact-dashboard
/plugin install shared-artifact-dashboard@shared-artifact-dashboard
```

Then ask:

> Build me a shared task board for project X, with Dana and Omer.

Claude asks for the few details it needs, builds the page and publishes it as your own private artifact. You decide whom to share it with.

You can also [build the demo on your own computer](docs/details.md#build-the-demo-yourself).

## What you get

- **Tasks:** columns or a list, filters, search, drag and drop, files, "blocked by".
- **Versions:** progress, and a list of tasks that every new version starts with.
- **Teamwork:** live updates, requests that wait for an answer, a change log.
- **Safety:** a daily backup with restore. An edit that was not saved is kept and sent again.
- **Your way:** language, light or dark, and look, for each viewer.
- **Claude as a teammate:** it lists what is open, claims a task and updates it. "Hand to Claude" on a task writes the request for you, and the owner can keep instructions for agents on the board. It never deletes a task, and never overwrites a change someone made meanwhile.

## What you need

- A Claude plan that lets artifacts store data: Pro, Max, Ultra, Team or Enterprise.
- A Claude account for every person on the board.
- Python 3.9+. For the page tests also Node 22+ and Chrome, Edge or Chromium.

## Good to know

- **Sharing between two real accounts was not tried yet.** On Pro, Max and Ultra, whoever may edit tasks may also change the page. [More on sharing](plugin/skills/shared-artifact-dashboard/references/sharing.md)
- It has no notifications, no permissions per task and no public API. If your team is happy with GitHub Issues, stay there.
- Developed on Windows, tested on Linux too. Not tried on Mac.

## Your data

Everything is stored in your own artifact, with a copy in each viewer's browser. There is no other server and no analytics. The page loads fonts from Google (`fonts.googleapis.com`) and three libraries (SortableJS, html2canvas, jsPDF) from `cdnjs.cloudflare.com`. A copy to a Google Doc is off unless you turn it on. [Everything about data and security](SECURITY.md)

## More

[Details, limits and troubleshooting](docs/details.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
