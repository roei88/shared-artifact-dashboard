"""Shared by build_board.py, board_write.py and validate_data.py: load a board config and the value lists the page
knows."""

import json
import os
import re
import sys
from urllib.parse import quote

if sys.version_info < (3, 9):  # noqa: UP036
    sys.exit(
        "Python 3.9 or newer is needed, this is %d.%d: install a newer Python and run again"  # noqa: UP031
        % tuple(sys.version_info[:2])
    )

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "assets", "src")
LANG = os.path.join(HERE, "..", "assets", "lang")
LANGUAGES = os.path.join(HERE, "..", "assets", "languages.json")
EGGS = os.path.join(HERE, "..", "assets", "eggs")
OWN_LANG = None
KEY = re.compile(r"^[a-z][a-z0-9_]{0,30}$")
BOARD_URL = re.compile(r"^https://claude\.ai/\S+$")
DEFAULTS = {
    "board_url": "",
    "storage_prefix": "",
    "logo": "",
    "byline": {},
    "repo_url": "",
    "mirror_doc": "",
    "lang": "en",
    "languages": ["en", "he"],
    "packages": {},
    "sources": {},
    "eggs": {},
    "tour": True,
    "theme": "fields",
    "mode": "auto",
    "release_template": [],
    "hints": {},
    "default_owner": "",
    "request_owner": "",
}
HINTS = (
    "title_example",
    "device_label",
    "device_example",
    "label_example",
    "branch_example",
    "no_release_example",
    "privacy",
)


def no_file(kind, e, tb, usual=sys.excepthook):
    """a mistyped path is one line, not a stack trace, in every script that uses this module"""
    if kind is FileNotFoundError and e.filename:
        print(f"{e.filename}: there is no such file or folder", file=sys.stderr)
    else:
        usual(kind, e, tb)


sys.excepthook = no_file


def fail(msg):
    sys.exit("config error: " + msg)


def read_json(path):
    """one object from a file that a person or Claude wrote: a mark at its start (Windows PowerShell 5 adds one) is
    fine, a mistake is one line"""
    try:
        with open(path, encoding="utf-8-sig") as f:
            v = json.load(f)
    except ValueError as e:
        sys.exit(f"{path} is not valid JSON: {e}")
    if not isinstance(v, dict):
        sys.exit(f"{path} must hold one JSON object, {{...}}")
    return v


def use_source(path):
    """--src: read the page, and the value lists in it, from this copy of assets/src instead of the plugin's.
    <path>/lang/<code>.json is optional: the texts in it replace the plugin's."""
    global SRC, OWN_LANG
    if not path:
        return
    missing = [n for n in ("page.html", "css", "js") if not os.path.exists(os.path.join(path, n))]
    if missing:
        fail(f"--src {path}: no {', '.join(missing)} there. It must be a copy of the folder {os.path.normpath(SRC)}")
    SRC, OWN_LANG = path, os.path.join(path, "lang")


def languages():
    """code -> {"name": as its own speakers write it, "dir": "ltr" or "rtl"}. Only scripts written in horizontal
    lines: the board has no layout for vertical ones."""
    return read_json(LANGUAGES)


FORM = re.compile(r"\.(zero|one|two|few|many|other)$")


def own_texts(code):
    """only what is translated: an empty text in assets/lang/<code>.json is a place that waits for its translation"""
    if code not in languages():
        fail(f"lang {code!r} is not one of {', '.join(languages())}")
    t = read_json(os.path.join(LANG, code + ".json"))
    own = OWN_LANG and os.path.join(OWN_LANG, code + ".json")
    if own and os.path.isfile(own):
        t.update(read_json(own))
    return {k: v for k, v in t.items() if v}


def is_count(key, t):
    """<key>.other beside <key>.one: the forms of a count {n}. "default.source.other" is a source, not a form"""
    return bool(FORM.search(key)) and FORM.sub(".one", key) in t


def load_lang(code):
    """key -> text. What is not translated yet is in English; a count is in one language, with all its forms."""
    en, t = own_texts("en"), own_texts(code)
    missing = [k for k in en if k not in t and not (is_count(k, en) and FORM.sub(".other", k) in t)]
    for k in missing:
        if is_count(k, en):  # no general form yet: the few that are translated would stand beside English ones
            t = {x: v for x, v in t.items() if FORM.sub("", x) != FORM.sub("", k)}
    for k in list(t):
        if k.endswith(".other") and is_count(k, en):
            t.setdefault(FORM.sub(".one", k), t[k])
    return {**{k: en[k] for k in missing}, **t}


def ready_eggs(eggs):
    """{"preset": "dogs"}: the rules of assets/eggs/dogs.json come after the board's own"""
    names = sorted(n[:-5] for n in os.listdir(EGGS) if n.endswith(".json"))
    if eggs.get("preset") is None:
        return eggs
    if eggs["preset"] not in names:
        fail(f"eggs.preset must be one of {', '.join(names)}")
    return {**eggs, "rules": eggs.get("rules", []) + read_json(os.path.join(EGGS, eggs["preset"] + ".json"))["rules"]}


def load_config(path):
    raw = read_json(path)
    unknown = set(raw) - set(DEFAULTS) - {"project", "members", "$comment"}
    if unknown:
        fail(f"unknown fields {sorted(unknown)}")
    if "lang" not in raw:
        print(
            'NOTE: no "lang" in the config, using English. For a board in another language add it, for example '
            '"lang": "he"',
            file=sys.stderr,
        )
    c = {**json.loads(json.dumps(DEFAULTS)), **raw}
    c["eggs"] = ready_eggs(c["eggs"])
    t = load_lang(c["lang"])
    if not isinstance(c["languages"], list) or [x for x in c["languages"] if x not in languages()]:
        fail(f"languages must be a list of codes from {', '.join(languages())}")
    for f, group in (("packages", "default.pkg."), ("sources", "default.source.")):
        c[f] = c[f] or {k[len(group) :]: v for k, v in t.items() if k.startswith(group)}
    p = c.get("project") or {}
    if not p.get("name") or not KEY.match(p.get("id", "")):
        fail("project needs a name and an id (lower-case letters, digits, _)")
    if not re.match(r"^[A-Z][A-Z0-9]{1,4}$", p.get("symbol", "")):
        fail("project.symbol must be 2-5 capital letters or digits, starting with a letter")
    ms = c.get("members") or []
    keys = [m.get("key", "") for m in ms]
    if not ms or any(not KEY.match(k) or k in ("none", "other") for k in keys) or len(set(keys)) != len(keys):
        fail('members needs a list of {key, name}; keys are unique, lower-case, and not "none" or "other"')
    if any(not m.get("name") for m in ms):
        fail("every member needs a name")
    owners = [m["key"] for m in ms if m.get("owner")]
    if len(owners) > 1:
        fail('only one member can have "owner": true')
    c["owner_key"] = owners[0] if owners else keys[0]
    for f in ("default_owner", "request_owner"):
        c[f] = c[f] or c["owner_key"]
        if c[f] not in keys:
            fail(f"{f} {c[f]!r} is not a member")
    if "general" not in c["packages"] or "other" not in c["sources"]:
        fail('packages must include "general" and sources must include "other" (the defaults of a new item)')
    if c["board_url"] and not BOARD_URL.match(c["board_url"]):
        fail("board_url must be a https://claude.ai/ link")
    c["storage_prefix"] = c["storage_prefix"] or p["id"]
    if not KEY.match(c["storage_prefix"]):
        fail("storage_prefix: lower-case letters, digits, _")
    if not isinstance(c["tour"], bool):
        fail("tour must be true or false, without quotes")
    if c["theme"] not in ("auto", "fields", "green", "editor"):
        fail("theme must be auto, fields, green or editor")
    if c["mode"] not in ("auto", "device", "light", "dark"):
        fail("mode must be auto (as in Claude), device, light or dark")
    bad = set(c["hints"]) - set(HINTS)
    if bad:
        fail(f"unknown hints {sorted(bad)}")
    c["hints"] = {**{h: t["hint." + h] for h in HINTS}, **c["hints"]}
    for t in c["release_template"]:
        if not isinstance(t, list) or len(t) != 4 or t[3] not in keys + ["none"]:
            fail(f"release_template rows are [type, title, description, owner key]: {t}")
    return c


BOARD_FILE = os.path.join(".claude", "board.json")


def find_board():
    """-> (url, config path) from .claude/board.json: in this folder or one above it, up to the root of the repository.
    Outside a repository only this folder counts, so that a file of something else is never picked up."""
    here = os.getcwd()
    dirs = [here]
    while os.path.dirname(dirs[-1]) != dirs[-1]:
        dirs.append(os.path.dirname(dirs[-1]))
    root = next((i for i, d in enumerate(dirs) if os.path.exists(os.path.join(d, ".git"))), 0)
    path = next((p for p in (os.path.join(d, BOARD_FILE) for d in dirs[: root + 1]) if os.path.isfile(p)), None)
    if not path:
        fail(
            f"no board is set for {here}. Give --config, or create {os.path.join(dirs[root], BOARD_FILE)} with "
            '{"url": "<link of the board>", "config": "<path of its board.config.json, relative to the folder '
            'that holds .claude>"}'
        )
    try:
        with open(path, encoding="utf-8-sig") as f:
            b = json.load(f)
    except ValueError as e:
        fail(f"{path} is not valid JSON: {e}")
    if not isinstance(b, dict) or set(b) != {"url", "config"} or not all(isinstance(v, str) and v for v in b.values()):
        fail(f'{path} must hold "url" and "config", two texts, and nothing else')
    if not BOARD_URL.match(b["url"]):
        fail(f"{path}: url must be a https://claude.ai/ link")
    if os.path.isabs(b["config"]) or b["config"][0] in "/\\":
        fail(
            f"{path}: config must be relative to the folder that holds .claude; a full path works on one computer only"
        )
    config = os.path.normpath(os.path.join(os.path.dirname(os.path.dirname(path)), b["config"]))
    if not os.path.isfile(config):
        fail(f"{path}: the config {config} does not exist")
    return b["url"], config


def js_text(s):
    """text inside a single-quoted JS string"""
    return json.dumps(str(s), ensure_ascii=False)[1:-1].replace('\\"', '"').replace("'", "\\'").replace("</", "<\\/")


VAR = re.compile(r"\{(\w+)\}")
STRING = re.compile(r"'((?:[^'\\\n]|\\.)*)'")


CALL = re.compile(r"\bT\((?:\s*'([^'\\]+)')?")


def check_calls(src, t):
    """every T('key') of the page has a text. T() itself is in 10-language.js and reads the texts of the viewer's
    language."""
    for m in CALL.finditer(src):
        if not m.group(1):
            fail(f"T() needs a fixed key: {src[m.start() : m.start() + 60]!r}")
        if m.group(1) not in t and m.group(1) + ".other" not in t:
            fail(f"no text for {m.group(1)!r}")


def escape(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def translate(markup, t):
    """{{t:key}} -> its text; 10-language.js does the same when the viewer reads another language"""
    return re.sub(
        r"\{\{t:([\w.]+)\}\}",
        lambda m: escape(t[m.group(1)]) if m.group(1) in t else fail(f"no text for {m.group(1)!r}"),
        markup,
    )


def fill(t, key, **values):
    """a text of the board with its {names} filled in, for the scripts; T() in 10-language.js does it in the page"""
    if key + ".one" in t:
        key += ".one" if values["n"] == 1 else ".other"
    return VAR.sub(lambda m: str(values[m.group(1)]), t[key])


def js_map(src, name):
    """var NAME = {key: 'text', ...}; -> {key: text}"""
    m = re.search(r"var " + name + r"\s*=\s*\{(.*?)\};", src, re.S)
    if not m:
        sys.exit(f"the source has no {name} list")
    pairs = re.findall(
        r"""(?:'([^']*)'|"([^"]*)"|([A-Za-z0-9_]+)):\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")""", m.group(1)
    )
    # the way back from js_text; a text in double quotes reads like JSON already
    return {
        one or two or bare: json.loads(
            '"' + (single.replace("\\'", "'").replace('"', '\\"') if single else double) + '"'
        )
        for one, two, bare, single, double in pairs
    }


# source files that enter the page only when the config uses them; otherwise <name>.off.<kind> takes their place
OPTIONAL = {
    "18-tour.js": lambda c: c["tour"],
    "90-tour.css": lambda c: c["tour"],
    "20-eggs.js": lambda c: c["eggs"].get("rules"),
    "26-mirror-doc.js": lambda c: c["mirror_doc"],
}


def compact(src):
    """Drop comments that take whole lines, empty lines and the spaces before each line. The code itself stays as
    written."""
    out, inside = [], False
    for line in src.split("\n"):
        line = line.lstrip()
        if inside or line.startswith("/*"):
            head, end, rest = line.partition("*/")
            inside = not end
            if rest.strip():
                fail(f"code after a comment, put it on a line of its own: {line[:80]}")
        elif line and not line.startswith("//"):
            out.append(line)
    if inside:
        fail("a comment is not closed")
    return "\n".join(out) + "\n"


def read_source(cfg=None):
    """The page before the config is filled in: src/page.html with css/*.css and js/*.js put in, in the order of their
    names.
    With a config, the optional parts it does not use stay out."""

    def text(*parts):
        with open(os.path.join(SRC, *parts), encoding="utf-8", newline="") as f:
            return f.read()

    def joined(kind):
        off = ".off." + kind
        names = [
            n for n in sorted(os.listdir(os.path.join(SRC, kind))) if n.endswith("." + kind) and not n.endswith(off)
        ]
        if cfg:
            names = [n if OPTIONAL.get(n, bool)(cfg) else n[: -len(kind) - 1] + off for n in names]
        return "".join(compact(text(kind, n)) for n in names)

    return text("page.html").replace("@@CSS@@", joined("css")).replace("@@JS@@", joined("js"))


def enums(cfg):
    """field -> {allowed value: label}. Statuses, types and severities are wired into the page code, so they come from
    the source."""
    t = load_lang(cfg["lang"])
    src = re.sub(r"\bT\(\s*'([\w.]+)'\s*\)", lambda m: "'" + js_text(t.get(m.group(1), "")) + "'", read_source())
    maps = {"type": "TYPE", "sev": "SEVERITY", "status": "STATUS", "release_status": "RELEASE_STATUS"}
    e = {k: js_map(src, f"{v}_LABELS") for k, v in maps.items()}
    e["owner"] = {"none": t["config.no_owner"], **{m["key"]: m["name"] for m in cfg["members"]}}
    e["pkg"] = cfg["packages"]
    e["source"] = cfg["sources"]
    return e


def symbol_icon(symbol):
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" '
        'fill="#1c37b0"/>'
        f'<text x="32" y="41" font-family="Arial" font-size="{22 if len(symbol) < 4 else 17}" font-weight="700" '
        f'fill="#fff" text-anchor="middle">{symbol}</text></svg>'
    )
    return "data:image/svg+xml," + quote(svg)


EMPTY = '{"docs":[],"nextCursor":""}'


def load_doc_folder(path):
    """id -> document, from a folder of <id>.json files; anything else in it is left alone."""
    out = {}
    for n in sorted(os.listdir(path)):
        if n.endswith(".json") and not n.startswith("."):
            with open(os.path.join(path, n), encoding="utf-8") as f:
                data = json.load(f)
            if not isinstance(data, dict):
                sys.exit(f"{os.path.join(path, n)}: not a document")
            out[n[:-5]] = {"data": data, "version": None, "updatedAt": ""}
    if not out:
        sys.exit(f"{path}: no <id>.json files in this folder. For an empty collection give a file that holds {EMPTY}")
    return out


def read_doc_line(path, n, line):
    """the object of one line of a saved collection; None for the text around documents."""
    line = line.strip()
    if not line.startswith("{"):
        return None  # the text around documents that were shown and not saved as a file
    try:
        return json.loads(line)
    except ValueError:
        sys.exit(
            f"{path}: line {n} is not whole JSON; the file was cut or changed. Read the collection again "
            f"with as_file:true"
        )


def take_doc(path, n, o):
    """one document of a saved collection, checked."""
    if not isinstance(o.get("id"), str) or not o["id"]:
        sys.exit(
            f'{path}: line {n} is not a document with an "id". Give the file that db_list saves with '
            f"as_file:true, unchanged"
        )
    if not isinstance(o.get("data"), dict):
        sys.exit(f"{path}: document {o['id']} came without its data (too large?): read it with db_get")
    return {"data": o["data"], "version": o.get("version"), "updatedAt": o.get("updatedAt", "")}


def load_docs(path):
    """id -> {'data', 'version', 'updatedAt'}. Reads the file db_list / db_query save with as_file:true (one JSON
    object per line, pages joined),
    or a folder of <id>.json files (then there is no version). For an empty collection the tools make no file and
    answer EMPTY: a file that
    holds this answer is an empty collection. Anything else without documents is refused, so that a failed read never
    looks like an empty board."""
    if os.path.isdir(path):
        return load_doc_folder(path)
    out = {}
    empty, said, found = False, 0, 0
    with open(path, encoding="utf-8-sig") as f:
        for n, line in enumerate(f, 1):
            o = read_doc_line(path, n, line)
            if o is None:
                continue
            if "id" not in o and o.get("docs") == []:
                if o.get("nextCursor"):
                    sys.exit(
                        f"{path}: line {n} says that there is a next page. Read it with this cursor and join the files"
                    )
                empty = True
                continue
            if "id" not in o and type(o.get("count")) is int:
                said += o["count"]
                continue
            out_doc = take_doc(path, n, o)
            found += 1
            out[o["id"]] = out_doc
    if said > found and found:
        sys.exit(
            f"{path}: {said} documents were read and only {found} are in the file. Read the collection again with "
            f"as_file:true"
        )
    if not out and not empty:
        sys.exit(
            f"{path}: no documents found. Save the collection with as_file:true. If the tool made no file and "
            f"answered {EMPTY}, "
            "the collection is empty: save that answer as the file"
        )
    return out
