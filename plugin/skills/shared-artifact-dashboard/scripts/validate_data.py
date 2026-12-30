"""Check a whole board's data against the board's own rules.

    py validate_data.py <board.config.json> <items.jsonl> <log.jsonl> <releases.jsonl> [projects.jsonl] [--src <your copy of assets/src>]

Errors (exit 1): a value the board does not know, a missing release, a number used twice, a time in the future or of a wrong form.
A "blockedBy" that is not a list of ids, names a task of another project, or makes a task wait for itself.
Warnings: a "blockedBy" that names a task that is not there (it was deleted, or a key was written instead of an id); past log entries stamped later than the server received them (the count only; history is not rewritten).
Tasks of other projects on the same board are checked for values but not for owner names of this config.
"""  # noqa: E501

import argparse
import datetime as dt
import re
import sys

from board_config import enums, load_config, load_docs, use_source
from board_write import parse, waits_for

ISO = re.compile(r"^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$")


def validate(cfg, items, log, releases, projects, now):
    e, err, warn, nums = enums(cfg), [], [], {}
    pid = cfg["project"]["id"]
    known = {pid} | set(projects)
    blocks = {
        i: b
        for i, d in items.items()
        if isinstance(b := d["data"].get("blockedBy"), list) and all(isinstance(x, str) for x in b)
    }

    def when(v, w):
        t = parse(v) if v and ISO.match(str(v)) else None
        if v and not t:
            err.append(f"{w}: time is not ISO UTC: {v!r}")
        elif t and t > now + dt.timedelta(minutes=5):
            err.append(f"{w}: time in the future: {v}")
        return t

    for i, d in items.items():
        x = d["data"]
        p = x.get("project") or pid
        w = f"items/{i} (#{x.get('num')})"
        for f in ("type", "status", "owner", "pkg", "source", "sev"):
            if x.get(f) not in (None, "") and str(x[f]) not in e[f]:
                err.append(f"{w}: {f}={x[f]!r} is not one of {sorted(e[f])}")
        if p not in known:
            err.append(f"{w}: project {p!r} does not exist")
        r = x.get("release")
        if r and (r not in releases or (releases[r]["data"].get("project") or pid) != p):
            err.append(f"{w}: release {r!r} does not exist in this project")
        if type(x.get("num")) is not int or x["num"] < 1:
            err.append(f"{w}: bad number")
        elif nums.setdefault((p, x["num"]), i) != i:
            err.append(f"{w}: number also used by {nums[(p, x['num'])]}")
        if not str(x.get("title") or "").strip():
            err.append(f"{w}: empty title")
        if x.get("blockedBy") and i not in blocks:
            err.append(f"{w}: blockedBy is not a list of ids")
        there = [b for b in blocks.get(i, []) if b in items]
        if any((items[b]["data"].get("project") or pid) != p for b in there):
            err.append(f"{w}: blockedBy names a task of another project")
        if any(waits_for(b, i, blocks) for b in there):
            err.append(f"{w}: blockedBy makes it wait for itself")
        if len(there) < len(blocks.get(i, [])):
            warn.append(f"{w}: blockedBy names {len(blocks[i]) - len(there)} task(s) that are not there")
        a, b = when(x.get("createdAt"), w), when(x.get("updatedAt"), w)
        if a and b and b < a:
            err.append(f"{w}: updated before it was created")
    for r, d in releases.items():
        if d["data"].get("status") not in e["release_status"]:
            err.append(f"releases/{r}: status {d['data'].get('status')!r}")
    late = {}
    for i, d in log.items():
        t, s = when(d["data"].get("at"), f"log/{i}"), parse(d["updatedAt"]) if d["updatedAt"] else None
        if t and s and d["version"] == 1 and (t - s).total_seconds() > 60:
            who = d["data"].get("who") or "?"
            late[who] = late.get(who, 0) + 1
    for who, n in late.items():
        warn.append(f"{n} log entries by {who} are stamped more than a minute after the server received them")
    return err, warn


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for name in ("config", "items", "log", "releases"):
        ap.add_argument(name)
    ap.add_argument("projects", nargs="?")
    ap.add_argument("--src", help="the copy of assets/src that the board is built from, if it is not the plugin's")
    a = ap.parse_args()
    use_source(a.src)
    cfg = load_config(a.config)
    it, lg, rl = map(load_docs, (a.items, a.log, a.releases))
    er, wa = validate(cfg, it, lg, rl, load_docs(a.projects) if a.projects else {}, dt.datetime.now(dt.timezone.utc))
    for m in er:
        print("ERROR", m)
    for m in wa:
        print("WARN", m)
    print(f"items {len(it)}, log {len(lg)}, releases {len(rl)}: {len(er)} errors, {len(wa)} warnings")
    sys.exit(1 if er else 0)
