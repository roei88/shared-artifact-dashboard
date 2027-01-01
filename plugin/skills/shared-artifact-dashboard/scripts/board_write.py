"""The one way to write tickets from outside the page: turns a short request into checked operations for db_write.

    py board_write.py plan   --request request.json --items items.jsonl --log log.jsonl --releases releases.jsonl --out plan.json
    py board_write.py verify --plan plan.json --items items2.jsonl --log log2.jsonl

For a project other than the main one, read `projects` too and add `--projects projects.jsonl` to `plan`. A key names its
project by its letters; a new task is made in another one by "project": "XYZ" in the request.

The board's config comes from .claude/board.json of the repository you run it in ({"url": "...", "config": "<relative path>"}), or from --config.
A board that is built with --src needs the same --src here: the lists of statuses, types and severities are in the source.

It never touches the network. The dumps are what db_list saves with as_file:true, limit:1000 (every page of it). `plan` takes the time from
this computer's clock, so nobody types a timestamp; it checks every value, pins every existing document to the version that was read,
writes the log entry for each change, and gives new tasks the next free number. Send plan.json's "ops" and "idempotencyKey" to db_write
exactly as they are, right away. Then read again and run `verify`.
An empty collection (a new board) gives no file: save the answer of db_list, {"docs":[],"nextCursor":""}, as the file.

request.json:
{ "who": "Claude",
  "changes": [
    { "key": "PRJ-5", "set": {"status": "fixed", "branch": "fix/login #7"}, "append": {"note": "What was done"} },
    { "create": {"type": "bug", "title": "...", "desc": "...", "sev": 2, "owner": "dana"} } ] }
Optional per change: "action" (the verb in the log). Moving to the archive needs --allow-archive. There is no delete.
"blockedBy" (in set, append or create) is a list of keys: ["PRJ-2"]. It is stored as document ids.
"""  # noqa: E501

import argparse
import datetime as dt
import json
import os
import re
import secrets
import sys
import time
import unicodedata

from board_config import enums, fill, find_board, load_config, load_docs, load_lang, read_json, use_source

LOGGED = (
    "status",
    "sev",
    "owner",
    "type",
    "release",
    "reporters",
    "note",
    "due",
    "archived",
    "answer",
    "files",
    "title",
    "desc",
    "labels",
    "branch",
    "blockedBy",
)
TEXT = ("note", "desc", "answer")
ENUM = ("type", "status", "owner", "pkg", "source")
SETTABLE = set(LOGGED) | {"pkg", "source", "screen", "device"}
OPS_MAX = 50
KEY = re.compile(r"^([A-Z][A-Z0-9]{1,4})-(\d+)$")


class RequestError(Exception):
    pass


def iso(t):
    return t.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{t.microsecond // 1000:03d}Z"


def parse(s):
    try:
        t = dt.datetime.fromisoformat(
            re.sub(r"\.(\d{1,6})\d*", lambda m: "." + m.group(1).ljust(6, "0"), str(s)).replace("Z", "+00:00")
        )
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)


def stamp_after(now, current):
    """real time, but never earlier than what the document already carries (another writer's clock may run ahead)"""
    c = parse(current) if current else None
    return iso(c + dt.timedelta(milliseconds=1)) if c and c >= now else iso(now)


def blocked_ids(d):
    """the ids in a document's blockedBy; what is not a list of ids counts as nothing"""
    v = d.get("blockedBy")
    return [i for i in v if isinstance(i, str)] if isinstance(v, list) else []


def waits_for(start, goal, blocked_by):
    """does the task `start` wait, directly or through others, for `goal`? blocked_by: id -> ids"""
    todo, seen = [start], set()
    while todo:
        i = todo.pop()
        if i == goal:
            return True
        if i not in seen:
            seen.add(i)
            todo += blocked_by.get(i, [])
    return False


class Planner:
    def __init__(self, cfg, items, log, releases, now, allow_archive=False, projects=None):
        self.cfg, self.items, self.log, self.rel, self.now, self.allow_archive = (
            cfg,
            items,
            log,
            releases,
            now,
            allow_archive,
        )
        self.e, self.p, self.warn = enums(cfg), cfg["project"], []
        self.t = load_lang(cfg["lang"])
        self.waits = {i: blocked_ids(d["data"]) for i, d in items.items()}  # kept up to date inside one request
        self.projects = projects or {}

    def mine(self, d):
        # what names no project is of the main one, also while another project is worked on
        return (d.get("project") or self.cfg["project"]["id"]) == self.p["id"]

    def key(self, d):
        return f"{self.p['symbol']}-{d.get('num')}"

    def symbols(self):
        return [self.p["symbol"], *(self.p.get("aliases") or [])]

    def pick(self, req):
        """the project a request means: by "project", or the letters of its keys; without either, the main one"""
        keys = [c.get("key") for c in req["changes"] if isinstance(c, dict)]
        said = [req.get("project")] + [m.group(1) for k in keys if (m := KEY.match(str(k or "")))]
        found = {}
        for symbol in filter(None, said):
            main = self.cfg["project"]
            if symbol == main["symbol"]:
                found[main["id"]] = main
                continue
            rows = [(i, d["data"]) for i, d in self.projects.items()]
            hit = [r for r in rows if r[1].get("symbol") == symbol] or [
                r for r in rows if symbol in (r[1].get("aliases") or [])
            ]
            if not hit:
                raise RequestError(f"there is no project {symbol!r}: read the projects and pass --projects")
            found[hit[0][0]] = {**hit[0][1], "id": hit[0][0]}
        if len(found) > 1:
            raise RequestError("one request changes one project: send one for each")
        self.p = next(iter(found.values()), self.cfg["project"])

    def find(self, asked):
        m = KEY.match(str(asked))
        key = f"{self.p['symbol']}-{m.group(2)}" if m and m.group(1) in self.symbols() else asked
        hit = [i for i, d in self.items.items() if self.mine(d["data"]) and self.key(d["data"]) == key]
        if len(hit) != 1:
            raise RequestError(f"{asked}: {'no such task' if not hit else 'used by several tasks'}")
        return hit[0]

    def block_ids(self, keys, where, item_id=None):
        """keys -> document ids; refuses a loop. An entry that is already there is not checked again, so a loop two
        people made can be opened"""
        if not (isinstance(keys, list) and all(isinstance(k, str) for k in keys)):
            raise RequestError(f'{where}: blockedBy must be a list of keys, such as ["{self.p["symbol"]}-2"]')
        ids = list(dict.fromkeys(self.find(k) for k in keys))
        for i in ids:
            if item_id and i not in blocked_ids(self.items[item_id]["data"]) and waits_for(i, item_id, self.waits):
                raise RequestError(f"{where}: it waits for itself through {self.key(self.items[i]['data'])}")
        return ids

    def next_num(self):
        nums = [d["data"].get("num") or 0 for d in self.items.values() if self.mine(d["data"])]
        # also the letters the project had before: the number of a deleted task is not given out again
        rx = re.compile("^(?:" + "|".join(map(re.escape, self.symbols())) + r")-(\d+)")
        nums += [int(m.group(1)) for d in self.log.values() if (m := rx.match(str(d["data"].get("key") or "")))]
        return max(nums, default=0) + 1

    def check(self, k, v, where):
        if k == "archived" and not self.allow_archive:
            raise RequestError(f"{where}: moving to the archive needs --allow-archive")
        if k not in SETTABLE:
            raise RequestError(f"{where}: field {k!r} cannot be written (allowed: {', '.join(sorted(SETTABLE))})")
        if k in TEXT + ("title", "branch", "screen", "device", "release") and not isinstance(v, str):
            raise RequestError(f"{where}: {k} must be text")
        if k in ENUM and (not isinstance(v, str) or v not in self.e[k]):
            what = f"{k}={v!r}" if isinstance(v, str) else k
            raise RequestError(f"{where}: {what} is not one of {', '.join(self.e[k])}")
        if k == "sev" and (type(v) is not int or str(v) not in self.e["sev"]):
            raise RequestError(f"{where}: sev must be a number, one of {', '.join(self.e['sev'])}")
        if k == "release" and v and (v not in self.rel or not self.mine(self.rel[v]["data"])):
            raise RequestError(f"{where}: release {v!r} does not exist")
        if k == "due" and v:
            try:
                if dt.date.fromisoformat(v).isoformat() != v:
                    raise ValueError
            except (ValueError, TypeError):
                raise RequestError(f"{where}: due must be YYYY-MM-DD") from None
        if k == "title" and not v.strip():
            raise RequestError(f"{where}: empty title")
        if k == "title" and any(c != "\t" and unicodedata.category(c) == "Cc" for c in v):
            raise RequestError(f"{where}: title has a line break or another control character")
        if k == "reporters" and (type(v) is not int or v < 1):
            raise RequestError(f"{where}: reporters must be a positive number")
        if k == "archived" and type(v) is not bool:
            raise RequestError(f"{where}: archived must be true or false")
        if k == "labels" and not (isinstance(v, list) and all(isinstance(x, str) for x in v)):
            raise RequestError(f"{where}: labels must be a list of texts")
        if k == "files" and not (
            isinstance(v, list)
            and all(
                isinstance(x, dict) and isinstance(x.get("id"), str) and re.match(r"^[0-9a-f]{32}$", x["id"]) for x in v
            )
        ):
            raise RequestError(f"{where}: files must be a list of {{id, name, type}} with the 32-character asset id")

    def show(self, k, v):
        """the same wording the page writes in its own log entries"""
        if k == "archived":
            return self.t["common.yes" if v else "common.no"]
        if k == "due":
            return fill(self.t, "format.date", d=v[8:10], m=v[5:7], y=v[:4], yy=v[2:4]) if v else self.t["common.none"]
        if k == "release":
            return (
                fill(self.t, "rel.name", name=self.rel[v]["data"]["name"])
                if v in self.rel
                else (v or self.t["rel.none"])
            )
        if k == "labels":
            return ", ".join(v or []) or "-"
        if k == "blockedBy":
            return ", ".join(self.key(self.items[i]["data"]) for i in blocked_ids({k: v}) if i in self.items) or "-"
        if k == "files":
            return fill(self.t, "count.files", self.cfg["lang"], n=len(v or []))
        if k in self.e:
            return self.e[k].get(str(v)) or str(v or "-")
        t = "" if v is None else str(v)
        return t[:60] + "..." if len(t) > 60 else t or "-"

    def log_op(self, item_id, doc, action, details):
        return {
            "op": "set",
            "path": "log/l" + uid(self.now),
            "data": {
                "project": self.p["id"],
                "at": iso(self.now),
                "who": self.who,
                "by": "",
                "col": "items",
                "itemId": item_id,
                "key": self.key(doc),
                "title": doc.get("title", ""),
                "action": action,
                "details": details,
            },
        }

    def update(self, ch):
        key = ch["key"]
        i = self.find(key)
        cur = self.items[i]["data"]
        new = dict(ch.get("set") or {})
        if "blockedBy" in new:
            new["blockedBy"] = self.block_ids(new["blockedBy"], key, i)
        for k in TEXT:
            if k in new and str(cur.get(k) or "").strip():
                raise RequestError(f'{key}: {k} already has text; people edit it too. Use "append"')
        for k, v in (ch.get("append") or {}).items():
            if k not in TEXT + ("labels", "files", "blockedBy") or k in new:
                raise RequestError(f"{key}: cannot append to {k!r}")
            if k in TEXT:
                if not isinstance(v, str) or not v.strip():
                    raise RequestError(f"{key}: nothing to append to {k}")
                old = str(cur.get(k) or "")
                new[k] = old.rstrip("\n") + "\n" + v.strip() if old.strip() else v.strip()
            else:
                if not isinstance(v, list):
                    raise RequestError(f"{key}: append {k} needs a list{' of keys' if k == 'blockedBy' else ''}")
                if k == "blockedBy":
                    v = self.block_ids(v, key, i)
                had = blocked_ids(cur) if k == "blockedBy" else list(cur.get(k) or [])
                new[k] = had + [x for x in v if x not in had]
        for k, v in new.items():
            self.check(k, v, key)
        if all(cur.get(k) == v for k, v in new.items()):
            raise RequestError(f"{key}: nothing changes, it already has these values")
        self.waits[i] = new.get("blockedBy", self.waits[i])
        return self.write(key, i, new, ch.get("action") or self.t["action.updated"])

    def write(self, key, i, new, action):
        """the operations for one existing task: the fields that change, and the log entry"""
        cur, ver = self.items[i]["data"], self.items[i]["version"]
        if not ver:
            raise RequestError(f"{key}: the dump has no version for this task; save it with db_list as_file:true")
        new = {k: v for k, v in new.items() if cur.get(k) != v}
        if new.get("status") == "fixed" and not (new.get("branch") or cur.get("branch")):
            self.warn.append(f"{key}: moved to review without a branch; the note should say what is waiting")
        data = {**new, "updatedAt": stamp_after(self.now, cur.get("updatedAt"))}
        if data["updatedAt"] != iso(self.now):
            self.warn.append(
                f"{key}: the task already carries a time in the future ({iso(parse(cur['updatedAt']))}); "
                "kept in order after it"
            )
        details = " · ".join(
            fill(self.t, "log.change", field=self.t["field." + k], old=self.show(k, cur.get(k)), new=self.show(k, v))
            for k, v in new.items()
            if k in LOGGED
        )
        return [
            {"op": "update", "path": "items/" + i, "data": data, "ifVersion": ver},
            self.log_op(i, {**cur, **new}, action, details),
        ]

    def create(self, ch, num):
        f = dict(ch["create"])
        if not isinstance(f.get("title"), str):
            raise RequestError("create: a title is required")
        where = f'create "{f["title"][:40]}"'
        if "release" not in f:
            act = sorted(
                (d["data"].get("order") or 0, r)
                for r, d in self.rel.items()
                if self.mine(d["data"]) and d["data"].get("status") == "active"
            )
            if not act:
                raise RequestError(f'{where}: no version is in development; name a "release" ("" = none)')
            f["release"] = act[-1][1]
        if "blockedBy" in f:
            f["blockedBy"] = self.block_ids(f["blockedBy"], where)
        for k, v in f.items():
            self.check(k, v, where)
        t = iso(self.now)
        doc = {
            "project": self.p["id"],
            "num": num,
            "type": "task",
            "sev": 3,
            "pkg": "general",
            "status": "new",
            "owner": "none",
            "labels": [],
            "reporters": 1,
            "archived": False,
            "files": [],
            "note": "",
            "screen": "",
            "device": "",
            "source": "other",
            "due": "",
            "desc": "",
            "by": "",
            "createdBy": self.who,
            **f,
            "createdAt": t,
            "updatedAt": t,
        }
        i = "c" + uid(self.now)
        return [
            {"op": "set", "path": "items/" + i, "data": doc},
            self.log_op(
                i,
                doc,
                ch.get("action") or self.t["action.created"],
                f"{self.e['type'][doc['type']]} · {self.show('release', doc['release'])}",
            ),
        ]

    def plan(self, req):
        extra = set(req) - {"who", "changes", "project"}
        if extra or not isinstance(req.get("changes"), list) or not req["changes"]:
            raise RequestError(f'request needs "changes" and optionally "who"; unknown: {sorted(extra)}')
        self.pick(req)
        self.who, ops, num, seen = req.get("who") or "Claude", [], self.next_num(), set()
        for ch in req["changes"]:
            extra = set(ch) - {"key", "set", "append", "create", "action"}
            if extra or ("key" in ch) == ("create" in ch) or ("create" in ch and ("set" in ch or "append" in ch)):
                raise RequestError(
                    f'each change has either "key" (with set/append) or "create"; unknown: {sorted(extra)}'
                )
            if "key" in ch and not isinstance(ch["key"], str):
                raise RequestError('"key" is text')
            action = ch.get("action")
            if "action" in ch and not (isinstance(action, str) and 1 <= len(action) <= 200):
                raise RequestError('"action" is a text of 1 to 200 characters')
            if "create" not in ch:
                key = ch.get("key")
                if key in seen:
                    raise RequestError(f"{key} appears twice; join the changes")
                seen.add(key)
                ops += self.update(ch)
            else:
                ops += self.create(ch, num)
                num += 1
        if len(ops) > OPS_MAX:
            raise RequestError(
                f"{len(ops)} operations, db_write takes {OPS_MAX}: split into requests of up to {OPS_MAX // 2} "
                f"changes, each with a fresh read"
            )
        return {
            "plannedAt": iso(self.now),
            "idempotencyKey": "bw-" + secrets.token_hex(12),
            "symbol": self.p["symbol"],
            "ops": ops,
        }


def uid(now):
    return format(int(now.timestamp() * 1000), "x") + secrets.token_hex(4)


def verify(plan, items, log, symbol, main="main"):
    bad, out = [], []
    docs = {"items": items, "log": log}
    for op in plan["ops"]:
        col, i = op["path"].split("/", 1)
        d = docs[col].get(i)
        if not d:
            bad.append(f"{op['path']}: not in the database")
            continue
        # two tasks were created at the same moment, and an open board gave this one the next number
        moved = (
            col == "items"
            and op["op"] == "set"
            and d["version"] > 1
            and (d["data"].get("num") or 0) > op["data"]["num"]
        )
        for k, v in op["data"].items():
            if d["data"].get(k) != v and not (moved and k in ("num", "updatedAt")):
                bad.append(f"{op['path']}: {k} is {str(d['data'].get(k))[:60]!r}, expected {str(v)[:60]!r}")
        ours, server = parse(op["data"].get("updatedAt") or op["data"].get("at")), parse(d["updatedAt"])
        untouched = d["version"] in (1, (op.get("ifVersion") or 0) + 1)
        if server and ours and untouched:
            gap = (server - ours).total_seconds()
            if gap < -5:
                bad.append(f"{op['path']}: stamped {-gap:.0f}s later than the server time; check this computer's clock")
            elif gap > 600:
                bad.append(
                    f"{op['path']}: written {gap / 60:.0f} min after it was planned; plan again right before writing"
                )
        if col == "items":
            out.append(f"{symbol}-{d['data'].get('num')}")
            twins = [
                x
                for x, y in items.items()
                if x != i
                and y["data"].get("num") == d["data"].get("num")
                and (y["data"].get("project") or main) == (d["data"].get("project") or main)
            ]
            if twins:
                bad.append(
                    f"{op['path']}: number {d['data'].get('num')} is also used by {twins}. An open board moves "
                    f"the later one within half a minute: read and verify again"
                )
    return out, bad


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mode", choices=["plan", "verify"])
    ap.add_argument("--config", help="board.config.json; without it, the one that .claude/board.json names")
    ap.add_argument("--src", help="the copy of assets/src that the board is built from, if it is not the plugin's")
    ap.add_argument("--items", required=True)
    for a in ("log", "request", "releases", "projects", "out", "plan"):
        ap.add_argument("--" + a)
    ap.add_argument("--allow-archive", action="store_true")
    ap.add_argument("--max-age", type=float, default=15, help="minutes; older dumps are refused")
    a = ap.parse_args()
    need = {"plan": ("request", "log", "releases", "out"), "verify": ("plan", "log")}[a.mode]
    if any(not getattr(a, n) for n in need):
        ap.error(f"{a.mode} needs --" + " --".join(need))
    if not a.config:
        url, a.config = find_board()
        print(f"Board: {url} ({a.config})", file=sys.stderr)
    use_source(a.src)
    cfg = load_config(a.config)
    if a.mode == "verify":
        plan = read_json(a.plan)
        if min(os.path.getmtime(a.items), os.path.getmtime(a.log)) < os.path.getmtime(a.plan):
            sys.exit("NOT VERIFIED: these dumps are older than the plan; read again after the write")
        symbol = plan.get("symbol") or cfg["project"]["symbol"]
        keys, bad = verify(plan, load_docs(a.items), load_docs(a.log), symbol, cfg["project"]["id"])
        for b in bad:
            print("MISMATCH", b)
        print("NOT VERIFIED" if bad else "VERIFIED: " + ", ".join(keys))
        sys.exit(1 if bad else 0)
    for n in ("items", "log", "releases"):
        age = (time.time() - os.path.getmtime(getattr(a, n))) / 60
        if age > a.max_age:
            sys.exit(f"REFUSED: the {n} dump is {age:.0f} minutes old; read it again")
    now = dt.datetime.now(dt.timezone.utc)
    req = read_json(a.request)
    projects = load_docs(a.projects) if a.projects else None
    pl = Planner(cfg, load_docs(a.items), load_docs(a.log), load_docs(a.releases), now, a.allow_archive, projects)
    try:
        plan = pl.plan(req)
    except RequestError as e:
        sys.exit(f"REFUSED: {e}")
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(plan, f, ensure_ascii=False, indent=1)
    for w in pl.warn:
        print("NOTE", w)
    for op in plan["ops"]:
        if op["path"].startswith("log/"):
            print(op["data"]["key"], op["data"]["action"], "|", op["data"]["details"])
    print(f"{len(plan['ops'])} operations -> {a.out}. Send them to db_write now, unchanged.")


if __name__ == "__main__":
    main()
