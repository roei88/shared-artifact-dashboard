"""Build the demo board: the page, its documents with dates counted from today, and small made-up files to attach.

    py demo/make_demo.py --lang en --out <folder>

<folder> gets index.html, items/, releases/, projects/ and log/ (one <id>.json per document), assets/, and
board.config.json with .claude/board.json, so that board_write.py finds the demo board from inside <folder>.
A file of a task is written as "@asset:<name>": upload assets/<name> and put the id you get there.
The link in board.json is a placeholder: put the link of the published demo there.
After the documents are in the database, open the board and create one manual backup, so that the demo shows one.
"""

import argparse
import datetime as dt
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
DEMO = os.path.join(HERE, "project")
SCRIPTS = os.path.join(HERE, "..", "plugin", "skills", "shared-artifact-dashboard", "scripts")
REL = re.compile(r"^@(-?\d+)(!?)$")


def dated(v, now):
    """ "@-3" is the date three days ago, "@-3!" that moment as an ISO time."""
    if isinstance(v, dict):
        return {k: dated(x, now) for k, x in v.items()}
    if isinstance(v, list):
        return [dated(x, now) for x in v]
    m = REL.match(v) if isinstance(v, str) else None
    if not m:
        return v
    when = now + dt.timedelta(days=int(m.group(1)))
    return when.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if m.group(2) else when.strftime("%Y-%m-%d")


def png(width=160, height=100):
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))

    rows = b"".join(
        b"\0" + bytes(c for x in range(width) for c in ((38, 119, 122) if (x // 20 + y // 20) % 2 else (255, 194, 61)))
        for y in range(height)
    )
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows))
        + chunk(b"IEND", b"")
    )


def make(lang, out, now=None):
    now = now or dt.datetime.now().astimezone()
    with open(os.path.join(DEMO, f"data.{lang}.json"), encoding="utf-8") as f:
        data = dated(json.load(f), now - dt.timedelta(minutes=10))
    for col, docs in data.items():
        os.makedirs(os.path.join(out, col), exist_ok=True)
        for i, d in docs.items():
            with open(os.path.join(out, col, i + ".json"), "w", encoding="utf-8") as f:
                json.dump(d, f, ensure_ascii=False, indent=1)
    os.makedirs(os.path.join(out, "assets"), exist_ok=True)
    for name, body in (("screen.png", png()), ("steps.txt", b"1. Add a coupon\n2. Press pay\n")):
        with open(os.path.join(out, "assets", name), "wb") as f:
            f.write(body)
    shutil.copy(os.path.join(DEMO, "clip.gif"), os.path.join(out, "assets"))
    shutil.copy(os.path.join(DEMO, f"board.config.{lang}.json"), os.path.join(out, "board.config.json"))
    os.makedirs(os.path.join(out, ".claude"), exist_ok=True)
    with open(os.path.join(out, ".claude", "board.json"), "w", encoding="utf-8") as f:
        json.dump({"url": "https://claude.ai/artifact/demo", "config": "board.config.json"}, f)
    subprocess.run(
        [
            sys.executable,
            os.path.join(SCRIPTS, "build_board.py"),
            os.path.join(DEMO, f"board.config.{lang}.json"),
            os.path.join(out, "index.html"),
        ],
        check=True,
    )


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--lang", choices=("en", "he"), default="en")
    p.add_argument("--out", required=True)
    a = p.parse_args()
    make(a.lang, a.out)
