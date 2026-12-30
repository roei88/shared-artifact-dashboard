"""Build a publishable board page from the source (assets/src) and one config file.

    py build_board.py <board.config.json> <out.html> [--src <your copy of assets/src>]        (python3 on Mac/Linux)

The page is code only: tasks live in the artifact's shared database and never enter the file.
"""

import argparse
import base64
import html
import json
import os
import re
import sys

from board_config import (
    EGGS,
    check_calls,
    is_count,
    languages,
    load_config,
    load_lang,
    own_texts,
    read_source,
    symbol_icon,
    translate,
    use_source,
)


def escape_html(s):
    return html.escape(str(s), quote=True)


def to_js(v):
    return json.dumps(v, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def egg_rules(rules):
    """The rules as code. A picture of assets/eggs, named by its file, goes into the page once, however many rules use
    it."""
    names = [n for n in sorted(os.listdir(EGGS)) if n.endswith(".webp") and f'"img":"{n}"' in to_js(rules)]
    if not names:
        return to_js(rules)
    code = to_js(rules)
    for i, n in enumerate(names):
        code = code.replace(f'"img":"{n}"', f'"img":p[{i}]')
    pics = []
    for n in names:
        with open(os.path.join(EGGS, n), "rb") as f:
            pics.append("data:image/webp;base64," + base64.b64encode(f.read()).decode())
    return f"(function(p){{return {code}}})({to_js(pics)})"


def page_texts(cfg, code):
    """the texts of the page in one language. What the config says in its own words stands in place of the board's own
    text; what was left to the defaults is in the viewer's language."""
    first, t = load_lang(cfg["lang"]), load_lang(code)

    def put(group, values):
        t.update({group + k: v for k, v in values.items() if v != first.get(group + k)})

    put("default.pkg.", cfg["packages"])
    put("default.source.", cfg["sources"])
    put("hint.", cfg["hints"])
    eggs = cfg["eggs"]
    t["egg.label"] = eggs.get("label") or t["egg.dogs" if eggs.get("preset") == "dogs" else "egg.label"]
    t["page.search_tip"] = t["page.search_tip"].replace("{sym}", cfg["project"]["symbol"])
    t["backup.intro"] = t["backup.intro"].replace("{note}", t["backup.mirror_note"] if cfg["mirror_doc"] else "")
    return t


def used_texts(src, t, cfg):
    """only what this page shows: an optional part that stayed out takes its texts along"""
    keys = set(re.findall(r"\bT\(\s*'([\w.]+)'", src)) | set(re.findall(r"\{\{t:([\w.]+)\}\}", src))
    keys |= {"default.pkg." + k for k in cfg["packages"]} | {"default.source." + k for k in cfg["sources"]}
    return {k: v for k, v in sorted(t.items()) if k in keys or re.sub(r"\.\w+$", "", k) in keys}


def values(cfg, codes, texts, base):
    """what the placeholders of the page source stand for"""
    p, by, ms, known = cfg["project"], cfg["byline"], cfg["members"], languages()
    byline = ""
    if by.get("icon"):
        byline += f'<img src="{escape_html(by["icon"])}" alt="" width="14" height="14">'
    if by.get("text"):
        byline += escape_html(by["text"]) + " · "
    config = {
        "storagePrefix": cfg["storage_prefix"],
        "boardUrl": cfg["board_url"],
        "repoUrl": cfg["repo_url"].rstrip("/"),
        "mirrorDoc": cfg["mirror_doc"],
        "theme": cfg["theme"],
        "mode": cfg["mode"],
        "project": {k: p[k] for k in ("id", "name", "symbol")},
        "members": {m["key"]: m["name"] for m in ms},
        "userIds": {m["user_id"]: m["key"] for m in ms if m.get("user_id")},
        "ownerKey": cfg["owner_key"],
        "ownerName": next(m["name"] for m in ms if m["key"] == cfg["owner_key"]),
        "defaultOwner": cfg["default_owner"],
        "requestOwner": cfg["request_owner"],
        "packages": list(cfg["packages"]),
        "sources": list(cfg["sources"]),
        "releaseTemplate": cfg["release_template"],
        "namesOfNobody": sorted({own_texts(c).get("person.unknown", "") for c in known} - {""}),
    }
    return {
        "h:NAME": escape_html(p["name"]),
        "h:LOGO": escape_html(cfg["logo"] or symbol_icon(p["symbol"])),
        "BYLINE": byline,
        "DIR": known[cfg["lang"]]["dir"],
        "EGG_HIDDEN": "" if cfg["eggs"].get("rules") else " hidden",
        "js:CONFIG": to_js(config),
        "js:LANGUAGES": to_js([[c, known[c]["name"], known[c]["dir"]] for c in codes]),
        "js:TEXTS": to_js(texts),
        "js:BASE_LANGUAGE": str(base),
        "js:EGG_RULES": egg_rules(cfg["eggs"].get("rules", [])),
    }


MARKUP = re.compile(r'<div class="page".*?(?=<script id="app">)', re.S)


# the license asks that every copy says whose it is and under which terms; here and not in page.html, so that a board
# with its own source has it too
NOTICE = """<!--
Required Notice: Copyright (c) 2026 Roy Cohen (https://github.com/roei88/shared-artifact-dashboard)
The code of this page: PolyForm Noncommercial License 1.0.0, https://polyformproject.org/licenses/noncommercial/1.0.0
-->"""


def build(cfg, template):
    """The page in the language of the config, with the texts of every language that the config offers: each viewer
    chooses in the settings."""
    codes = [cfg["lang"]] + [c for c in languages() if c in cfg["languages"] and c != cfg["lang"]]
    texts = [used_texts(template, page_texts(cfg, c), cfg) for c in codes]
    check_calls(template, texts[0])
    # its texts are there in full; the others hold what differs from it, so a language that waits for its translation
    # weighs nothing
    base = codes.index("en") if "en" in codes else 0
    vs, used = (
        values(
            cfg,
            codes,
            [t if i == base else {k: v for k, v in t.items() if v != texts[base].get(k)} for i, t in enumerate(texts)],
            base,
        ),
        set(),
    )

    def put(m):
        used.add(m.group(1))
        if m.group(1) not in vs:
            sys.exit(f"the page source uses an unknown placeholder {m.group(0)}")
        return vs[m.group(1)]

    def fill_in(s):
        return re.sub(r"\{\{([A-Za-z:_]+)\}\}", put, s)  # one pass: text from the config is never expanded again

    head, code = template.split('<script id="app">')
    # the markup once more, with its {{t:key}}: 10-language.js puts the viewer's texts in. A page in one language needs
    # none
    vs["js:PAGE_MARKUP"] = to_js(fill_in(MARKUP.search(template).group())) if len(codes) > 1 else "''"
    out = translate(fill_in(head), texts[0]) + '<script id="app">' + fill_in(code)
    if set(vs) - used:
        sys.exit(f"the page source no longer uses {sorted(set(vs) - used)}")
    return out.replace("</title>", "</title>\n" + NOTICE, 1)


def progress(code):
    """'he: 579 of 579 texts'; the forms of a count are one text"""
    en, t = own_texts("en"), own_texts(code)
    keys = [k for k in en if not (is_count(k, en) and not k.endswith(".other"))]
    return f"{code}: {sum(k in t for k in keys)} of {len(keys)} texts"


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")  # a folder can have a name that the console of Windows cannot write
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("config")
    ap.add_argument("out")
    ap.add_argument("--src", help="your own copy of assets/src; without it, the plugin's")
    a = ap.parse_args()
    use_source(a.src)
    cfg = load_config(a.config)
    page = build(cfg, read_source(cfg))
    with open(a.out, "w", encoding="utf-8", newline="") as f:
        f.write(page)
    print("built", a.out, len(page.encode()), "bytes")
    half = [
        p for p in map(progress, dict.fromkeys([cfg["lang"], *cfg["languages"]])) if len({*re.findall(r"\d+", p)}) > 1
    ]
    if half:
        print("NOTE: not fully translated, the rest is in English: " + ", ".join(half), file=sys.stderr)
