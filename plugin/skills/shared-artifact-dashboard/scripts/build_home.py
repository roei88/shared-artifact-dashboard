"""Build the home of a board: one worker.js with the board's page in it, and its wrangler.jsonc.

    py build_home.py <board.config.json> <folder> [--page <built page>] [--src <assets/src copy>]

The same file runs on Cloudflare, in a container and on one computer (workerd).
"""

import argparse
import json
import os
import re
import sys

import build_board
from board_config import enums, languages, load_config, load_lang, read_source, use_source

SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOME = os.path.join(SKILL, "assets", "home")
# in this order: a module may use what is above it
MODULES = ["pages.js", "changes.js", "agents.js", "oauth.js", "signin.js", "core.js"]
ADAPTER = "net.js"  # runs in the page, before the board
COMPATIBILITY = "2026-12-01"


def read(path):
    with open(path, encoding="utf-8", newline="") as f:
        return f.read()


def wrap(cfg, page):
    """the page as a whole document, with the adapter before it"""
    adapter = os.path.join(HOME, ADAPTER)
    net = "<script>window.BOARD_HOME=/*BOARD_HOME*/null;</script>"
    if os.path.exists(adapter):
        net += "<script>" + read(adapter).replace("</", "<\\/") + "</script>"
    return (
        f'<!doctype html><html lang="{cfg["lang"]}"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">'
        "<style>:root{box-sizing:border-box}body{margin:0}[hidden]{display:none!important}</style></head><body>"
        f"{net}{page}</body></html>"
    )


def version():
    plugin = os.path.join(SKILL, "..", "..", ".claude-plugin", "plugin.json")
    return json.loads(read(plugin))["version"]


def constants(cfg, page):
    about = {
        "project": {k: cfg["project"][k] for k in ("id", "name", "symbol")},
        "version": version(),
        "lang": cfg["lang"],
        "dir": languages()[cfg["lang"]]["dir"],
        "packages": cfg["packages"],
        "sources": cfg["sources"],
    }
    values = {
        "BOARD_PAGE": wrap(cfg, page),
        "LANGUAGE_FILES": build_board.language_files(cfg, read_source(cfg)),
        "LISTS": enums(cfg),
        "TEXTS": load_lang(cfg["lang"]),
        "ABOUT": about,
    }
    return "".join(f"const {k} = {json.dumps(v, ensure_ascii=False)};\n" for k, v in values.items())


def worker(cfg, page):
    notice = build_board.NOTICE.replace("<!--", "/*").replace("-->", "*/")
    parts = [notice, "\nimport { DurableObject } from 'cloudflare:workers';\n\n", constants(cfg, page)]
    parts += [read(os.path.join(HOME, m)) for m in MODULES]
    return "".join(parts)


def wrangler(cfg, name=None):
    name = name or "board-" + re.sub(r"[^a-z0-9]+", "-", cfg["project"]["id"]).strip("-")
    return {
        "name": name,
        "main": "worker.js",
        "no_bundle": True,
        "compatibility_date": COMPATIBILITY,
        "durable_objects": {"bindings": [{"name": "BOARD", "class_name": "Board"}]},
        "migrations": [{"tag": "v1", "new_sqlite_classes": ["Board"]}],
    }


def build_home(cfg, out, page=None):
    """writes out/worker.js and out/wrangler.jsonc"""
    if page is None:
        page = build_board.build(cfg, read_source(cfg))
    os.makedirs(out, exist_ok=True)
    files = {"worker.js": worker(cfg, page), "wrangler.jsonc": json.dumps(wrangler(cfg), indent=2) + "\n"}
    for name, text in files.items():
        with open(os.path.join(out, name), "w", encoding="utf-8", newline="") as f:
            f.write(text)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("config")
    ap.add_argument("out")
    ap.add_argument("--page", help="a built page to use in place of building it")
    ap.add_argument("--src", help="your own copy of assets/src")
    a = ap.parse_args()
    use_source(a.src)
    build_home(load_config(a.config), a.out, read(a.page) if a.page else None)
    print("built", os.path.join(a.out, "worker.js"), os.path.getsize(os.path.join(a.out, "worker.js")), "bytes")
