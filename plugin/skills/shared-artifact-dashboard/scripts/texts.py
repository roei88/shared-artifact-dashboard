"""The texts of a board: the plugin's languages (assets/lang/<code>.json) and the board's own folder over them. Loading,
the forms of a count and the checks live here; every script and test goes through this file."""

import difflib
import json
import os
import re
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
LANG = os.path.join(HERE, "..", "assets", "lang")
LANGUAGES = os.path.join(HERE, "..", "assets", "languages.json")
SAME = os.path.join(HERE, "..", "assets", "same_as_english.json")
OWN = None  # the folder of this board's own texts; load_config() sets it at every call
FORM = re.compile(r"\.(zero|one|two|few|many|other)$")
VAR = re.compile(r"\{(\w+)\}")
HINTS = (
    "title_example",
    "device_label",
    "device_example",
    "label_example",
    "branch_example",
    "no_release_example",
    "privacy",
)
NOT_LANGUAGES = ("languages", "same_as_english")
# a piece of the English that a script or a person has to find word for word
CODE = re.compile(
    r"`[^`]+`|<[A-Za-z_/][\w/.-]*>|https?://[^\s\"')]+|\b[\w.-]+@[\w.-]+\b|\b[\w/-]+\.(?:json|js|md|py|toml|txt|html)\b"
    r"|\b[A-Za-z0-9]+(?:_[A-Za-z0-9]+)+\b|\b[a-z]+[A-Z][A-Za-z]*\b"
)
NAMES = re.compile(
    r"\b(?:Claude Code|Claude|Markdown|PDF|GitHub|Google Docs|Grok Build|Cursor|ChatGPT|Codex|Cowork|PowerShell|OAuth"
    r"|Cloudflare|Railway|MCP|HTTP|JSON|ID|URL)\b"
)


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


def own_file(name):
    """<the board's own folder>/<name>.json, or nothing"""
    p = OWN and os.path.join(OWN, name + ".json")
    return read_json(p) if p and os.path.isfile(p) else {}


def languages():
    """code -> {"name": as its own speakers write it, "dir": "ltr" or "rtl", "forms": which numbers use which form of a
    count}. The board's own come last. Only scripts written in horizontal lines: the board has no layout for vertical
    ones."""
    added = own_file("languages")
    for code, v in added.items():
        if not (isinstance(v, dict) and v.get("name") and v.get("dir") in ("ltr", "rtl")):
            fail(f'{os.path.join(OWN, "languages.json")}: {code} needs "name", "dir" (ltr or rtl) and "forms"')
    return {**read_json(LANGUAGES), **added}


def known(code):
    if code not in languages():
        fail(f"lang {code!r} is not one of {', '.join(languages())}")


def plugin_texts(code):
    p = os.path.join(LANG, code + ".json")
    return {k: v for k, v in (read_json(p) if os.path.isfile(p) else {}).items() if v}


def board_texts(code):
    """only what the board's own folder says"""
    return {k: v for k, v in own_file(code).items() if v}


def own_texts(code):
    """only what is translated: the plugin's, and the board's own folder over it"""
    known(code)
    return {**plugin_texts(code), **board_texts(code)}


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


def form_of(code, n):
    """as Intl.PluralRules does in the page, from "forms" of the language; tests/test_lang_on_page.js compares them"""
    n = abs(int(n))
    if n >= 200:
        n = 100 + n % 100
    for form, ranges in languages()[code].get("forms", {}).items():
        for r in ranges.split(","):
            a, _, b = r.partition("-")
            if int(a) <= n <= int(b or a):
                return form
    return "other"


def fill(t, key, lang=None, **values):
    """a text of the board with its {names} filled in, for the scripts; T() in 10-language.js does it in the page"""
    if "n" in values and key + ".other" in t:
        form = form_of(lang, values["n"]) if lang else ("one" if values["n"] == 1 else "other")
        key += "." + (form if f"{key}.{form}" in t else "other")
    return VAR.sub(lambda m: str(values[m.group(1)]), t[key])


def many_numbers(code, form):
    return sum(form_of(code, n) == form for n in range(200)) > 1


def english():
    return plugin_texts("en")


def needed(code):
    """every key that a whole language has: those of en.json, a count in each form of the language"""
    en, out = english(), []
    forms = [f for f in ("zero", "one", "two", "few", "many") if f in languages()[code].get("forms", {})] + ["other"]
    for k in en:
        if not is_count(k, en):
            out.append(k)
        elif k.endswith(".other"):
            out += [FORM.sub("." + f, k) for f in forms]
    return out


def english_of(key, en):
    """the English text behind a key; a form that English does not have reads like "other" """
    if key in en:
        return en[key]
    other = FORM.sub(".other", key)
    return en.get(other) if other != key and is_count(other, en) else None


def same_as_english(code):
    plugin = read_json(SAME) if os.path.isfile(SAME) else {}
    return set(plugin.get(code, [])) | set(own_file("same_as_english").get(code, []))


def scripts_of(text):
    # \u00aa and \u00ba are the small raised letters of "No." in Spanish
    return {unicodedata.name(c, "?").split()[0] for c in text if c.isalpha() and c not in "\u00aa\u00ba"}


def wording(code, key, text, en):
    """why this text is not right for this English one; None when it is"""
    want, have = set(VAR.findall(en)), set(VAR.findall(text))
    if key.startswith("format."):
        if not have <= want | {"y", "yy", "m", "d", "h", "min"}:
            return "lost or new {name}"
    elif have != want and not (  # a form of a count may say the number in words, or in place of a written "1"
        FORM.search(key) and not key.endswith(".other") and have - {"n"} == want - {"n"}
    ):
        return "lost or new {name}"
    # a form that more than one number uses (Russian "one" is also 21) must hold the number
    form = FORM.search(key)
    stem = english().get(FORM.sub(".other", key), "") if form and form.group(1) != "other" else ""
    if "{n}" in stem and "{n}" not in text and many_numbers(code, form.group(1)):
        return "lost or new {name}"
    if text != text.strip():
        return "spaces at its ends"
    if any(piece not in text for piece in CODE.findall(en)):
        return "changed code"
    words = scripts_of(NAMES.sub("", CODE.sub("", VAR.sub("", en))))
    if key.startswith("format.") or key == "hint.branch_example" or not words:
        return None
    script = scripts_of(languages()[code]["name"])
    there = scripts_of(text)
    if "LATIN" in script:
        if code != "en" and text == en and key not in same_as_english(code):
            return "still English"
    elif not script & there and (text == en or scripts_of(VAR.sub("", text))):
        return "not in its own script"
    if "CJK" not in script and there - script - {"LATIN"}:
        return "foreign letter"
    return None


def problems(code, texts, en):
    """[(key, why)] for one language: texts is what there is of it, en the English"""
    out = []
    for key in needed(code):
        text = texts.get(key, "")
        if not text.strip():
            out.append((key, "missing"))
        else:
            why = wording(code, key, text, english_of(key, en))
            if why:
                out.append((key, why))
    return out


def label_key(key):
    """a label that a config gives in its own words"""
    return (
        key.startswith(("default.pkg.", "default.source."))
        or key == "egg.label"
        or (key.startswith("hint.") and key[5:] in HINTS)
    )


def file_codes():
    """the languages that have a file in the board's own folder"""
    if not OWN or not os.path.isdir(OWN):
        return []
    return sorted(n[:-5] for n in os.listdir(OWN) if n.endswith(".json") and n[:-5] not in NOT_LANGUAGES)


def own_keys():
    """the new texts of this board, in any of its languages"""
    return sorted({k for c in file_codes() for k in board_texts(c) if k.startswith("own.")})


def board_stops(codes, checked_folder):
    """what keeps a board that offers these languages from being built. checked_folder: the folder is named by the
    config, so every key in it must be known; a lang/ folder of a --src copy may hold the keys of its own source"""
    en, stops = english(), []
    listed = languages()
    for code in file_codes() if checked_folder else []:
        if code not in listed:
            stops.append(f"{code}.json: {code!r} is not a language; add it with translate.py add")
            continue
        for key, text in board_texts(code).items():
            english_text = english_of(key, en)
            if english_text is None and not label_key(key) and not key.startswith("own."):
                near = difflib.get_close_matches(key, list(en), 1)
                stops.append(f"{code}.json: unknown key {key!r}" + (f", did you mean {near[0]!r}?" if near else ""))
            elif english_text is not None and wording(code, key, text, english_text) == "lost or new {name}":
                stops.append(f"{code}.json: {key}: a {{name}} of the English text was lost or added")
    new = own_keys()
    for code in codes:
        texts = own_texts(code)
        missing = [k for k in needed(code) if not texts.get(k, "").strip()]
        if missing:
            stops.append(f"{code}: {len(missing)} texts are missing, for example {', '.join(missing[:3])}")
        gone = [k for k in new if not texts.get(k)]
        if gone:
            stops.append(f"{code}: no text for {', '.join(gone[:5])}")
        for k in new:
            first = next(filter(None, (board_texts(c).get(k) for c in ("en", *codes))), "")
            if texts.get(k) and set(VAR.findall(texts[k])) != set(VAR.findall(first)):
                stops.append(f"{code}: {k}: the {{names}} differ between the languages")
    return stops
