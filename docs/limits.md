# What can stop a board

Read on 31.12.26, the release of 0.1.3. The numbers of claude.ai and Cloudflare are theirs and can change without notice: the linked pages are what counts.

## A board that is an Artifact

- The database holds up to 100 MB and 25,000 documents. Full: new and growing writes fail until something is deleted. From 80% of the documents, the log's tab offers to delete old log entries (by a person who may write); nothing is deleted by itself.
- A document is up to 256 KiB and 32 levels deep.
- Calls are limited per viewer; too many are refused for a while. The number is not published.
- Uploaded files are counted apart, with a size per file and a total per artifact.
- Storage needs a paid Claude plan (Pro, Max, Ultra, Team or Enterprise).

Official: [What are artifacts](https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them).

## A self-hosted board on Cloudflare, free plan

A self-hosted board runs at its own web address, in your Cloudflare account or on your server, and opens in any browser without a Claude account.

- 100,000 requests, 5 million rows read and 100,000 rows written a day; 5 GB stored.
- Over a daily limit the board can stop answering, for everybody, until 00:00 UTC. Nothing is charged.
- One board is one Durable Object: about 1,000 requests a second at most, then it answers "overloaded".

Official: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/), [prices and the paid plan](https://developers.cloudflare.com/durable-objects/platform/pricing/).

## What a self-hosted board holds back itself (0.1.3)

So that one member or agent cannot stop the board for the others:

- Each agent: 60 calls and 200 written documents a minute, 2,000 documents a day. All agents together: 300 calls and 400 documents a minute, 10,000 a day. Each person: 600 calls and documents a minute, 8,000 documents a day. Above that: HTTP 429 with `Retry-After`.
- Documents: 32 levels, 256 KiB each, 100,000 in all, 40 MB without the backups, 500 MB with them. From 80,000 documents the log's tab offers to delete old log entries. Files: 7 MB each, 3 GB in all. One person's own documents: 200 and 2 MB.

The pace is counted in the board's memory, so it starts over after the board has slept. A refused request still counts in Cloudflare's daily requests: the pace keeps the storage and the rows written safe, not the request count from a program that ignores the refusal. The board has not been tried at these sizes on Cloudflare itself.
