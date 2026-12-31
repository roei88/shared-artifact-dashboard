"""Check, fill and change the texts of the board.      (python3 on Mac/Linux)

    py translate.py check [--all]                    every language: how many texts, and what is wrong
    py translate.py sync                             a place for each key of en.json in each language file
    py translate.py out <code> <file>                what is missing: number, key, English, numbers that use a form
    py translate.py in <code> <file> [--fixes]       lines "number<TAB>text" go in
    py translate.py review <code> <file>             everything: number, key, English, translation
    py translate.py set <code> <key> "<text>"        replace one text of a board          (with --config)
    py translate.py find "<words>"                   the keys whose text holds the words
    py translate.py add <code> --name <own name> --dir ltr|rtl [--forms JSON]     a new language (with --config)

Without --config the commands work on the plugin's own files (for developers); with --config <board.config.json> on the
folder that "texts" names there.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys

import board_config
import build_board
import texts

FORMS_JS = (
    "const r=new Intl.PluralRules([process.argv[1],'en']),by={};"
    "for(let n=0;n<200;n++){const f=r.select(n);if(f!=='other')(by[f]=by[f]||[]).push(n)}"
    "const out={};for(const f of ['zero','one','two','few','many'])if(by[f]){const s=[];"
    "for(const n of by[f]){const l=s[s.length-1];if(l&&l[1]===n-1)l[1]=n;else s.push([n,n])}"
    "out[f]=s.map(([a,b])=>a===b?''+a:a+'-'+b).join(',')}console.log(JSON.stringify(out))"
)


def node():
    """node of the computer, never one that lies in the folder one stands in: Windows looks there first"""
    os.environ.setdefault("NoDefaultCurrentDirectoryInExePath", "1")
    found = shutil.which("node")
    if found and os.path.dirname(os.path.abspath(found)) == os.getcwd():
        raise SystemExit(
            "a file named like node lies in this folder and would run instead of it; run from another folder"
        )
    return found or "node"


def write_texts(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    lines = [f"{json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in data.items()]
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("{\n" + ",\n".join(lines) + "\n}\n")


class Board:
    """what the commands work on: the plugin's files, or one board's own folder"""

    def __init__(self, config, src=None):
        board_config.use_source(src)
        self.cfg = board_config.load_config(config) if config else None
        if not self.cfg:
            texts.OWN = None

    def folder(self):
        if not self.cfg or not self.cfg["texts"]:
            sys.exit('this needs --config with a board.config.json that has "texts": "texts"')
        return texts.OWN

    def path(self, code):
        return os.path.join(self.folder() if self.cfg else texts.LANG, code + ".json")

    def labels(self):
        """the labels that the config gives in its own words -> those words"""
        if not self.cfg:
            return {}
        first = texts.plugin_texts(self.cfg["lang"])
        given = {
            f"default.{group}.{k}": v
            for group, field in (("pkg", "packages"), ("source", "sources"))
            for k, v in self.cfg[field].items()
        }
        return {k: v for k, v in sorted(given.items()) if v != first.get(k)}

    def english(self, code, key):
        en = texts.english()
        if key.startswith("own."):
            langs = ["en", self.cfg["lang"], *texts.file_codes()]
            return next((texts.board_texts(c)[key] for c in langs if key in texts.board_texts(c)), "")
        return self.labels().get(key) or texts.english_of(key, en) or ""

    def keys(self, code):
        """numbered from 1; the numbers of "out", "review" and "in" are these"""
        extra = sorted(set(self.labels()) | set(texts.own_keys())) if self.cfg else []
        return texts.needed(code) + [k for k in extra if k not in texts.needed(code)]

    def has(self, code):
        """key -> text, as the board would show it in this language, without English in the gaps"""
        t = texts.own_texts(code)
        if self.cfg and code == self.cfg["lang"]:
            t = {**t, **self.labels(), **texts.board_texts(code)}
        elif self.cfg:  # a label of the config that only the plugin's default stands behind is still to be translated
            own = texts.board_texts(code)
            t = {k: v for k, v in t.items() if k not in self.labels() or k in own}
        return t

    def lacking(self, code):
        t = self.has(code)
        return [k for k in self.keys(code) if not t.get(k)]

    def put(self, code, new):
        path = self.path(code)
        have = texts.read_json(path) if os.path.isfile(path) else {}
        have.update(new)
        if not self.cfg:
            have = {k: have.get(k, "") for k in texts.needed(code)}
        write_texts(path, have)


def samples(code, key):
    form = texts.FORM.search(key)
    if not form or not texts.is_count(texts.FORM.sub(".other", key), texts.english()):
        return ""
    return ", ".join([str(n) for n in range(200) if texts.form_of(code, n) == form.group(1)][:5])


def flat(s):
    return s.replace("\n", "\\n").replace("\t", "\\t")


def table(path, rows):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("".join("\t".join(flat(str(x)) for x in row).rstrip("\t") + "\n" for row in rows))
    print(len(rows), "lines in", path)


def take(board, code, path, fixes):
    keys = board.keys(code)
    got, wrong = {}, []
    with open(path, encoding="utf-8-sig") as f:
        for line in f.read().split("\n"):
            if not line.strip():
                continue
            number, _, text = line.partition("\t")
            number = int(number) if number.strip().isdigit() else 0
            if not 0 < number <= len(keys):
                wrong.append(f"unknown number in: {line[:60]}")
            elif keys[number - 1] in got:
                wrong.append(f"number {number} is there twice")
            else:
                got[keys[number - 1]] = text.rstrip("\r").replace("\\n", "\n").replace("\\t", "\t")
    if not fixes:
        lacking = board.lacking(code)
        wrong += [f"number {keys.index(k) + 1} ({k}) is missing" for k in lacking if k not in got]
        wrong += [f"number {keys.index(k) + 1} ({k}) was not asked for" for k in got if k not in lacking]
    wrong += [f"number {keys.index(k) + 1} ({k}) is empty" for k, v in got.items() if not v.strip()]
    wrong += [
        f"number {keys.index(k) + 1} ({k}): a {{name}} of the English was lost or added"
        for k, v in got.items()
        if v.strip() and texts.wording(code, k, v, board.english(code, k)) == "lost or new {name}"
    ]
    if wrong:
        sys.exit("nothing was written:\n  " + "\n  ".join(wrong[:20]))
    board.put(code, got)
    print(len(got), "texts written to", board.path(code))
    have = board.has(code)
    for k in got:
        why = texts.wording(code, k, have[k], board.english(code, k))
        if why:
            print(f"{keys.index(k) + 1}\t{k}\t{why}")


def check(board, show_all):
    en, bad = texts.english(), False
    if not board.cfg:
        for code in texts.languages():
            have = texts.plugin_texts(code)
            found = texts.problems(code, have, en)
            gone = [k for k in have if k not in texts.needed(code)]
            found += [(k, "no longer in English") for k in gone]
            need = texts.needed(code)
            print(f"{code}: {sum(k in have for k in need)} of {len(need)} texts")
            for k, why in found if show_all else found[:5]:
                print(f"  {k}: {why}")
            bad = bad or bool(found)
    else:
        codes = build_board.offered(board.cfg)
        stops = texts.board_stops(codes, bool(board.cfg["texts"]))
        for s in stops:
            print("STOP:", s)
        for note in build_board.notes(board.cfg, board_config.read_source(board.cfg)):
            print("NOTE:", note)
        for code in texts.file_codes() if not stops else []:
            for k, text in texts.board_texts(code).items():
                why = texts.english_of(k, en) and texts.wording(code, k, text, texts.english_of(k, en))
                if why:
                    print(f"NOTE: {code}.json: {k}: {why}")
        print(", ".join(codes) + (": a build would stop" if stops else ": ready"))
        bad = bool(stops)
    sys.exit(1 if bad else 0)


def set_text(board, code, key, text):
    board.folder()
    en = texts.english()
    if not (key.startswith("own.") or texts.label_key(key) or texts.english_of(key, en) is not None):
        sys.exit(f'unknown key {key!r}; look for it with: translate.py find "<words>"')
    texts.known(code)
    if not text.strip():
        sys.exit("the text is empty")
    english = board.english(code, key)
    if english and texts.wording(code, key, text, english) == "lost or new {name}":
        sys.exit(f"a {{name}} of the English was lost or added: {english}")
    old = board.has(code).get(key, "")
    board.put(code, {key: text})
    print("old:", old or "(none)")
    print("new:", text)
    others = [c for c in build_board.offered(board.cfg) if c != code]
    if others:
        print("check these too, they still say what they said: " + ", ".join(others))


def add(board, code, name, direction, forms):
    folder = board.folder()
    if code in texts.languages():
        sys.exit(f"{code} is there already")
    if "MONGOLIAN" in texts.scripts_of(name):
        sys.exit("a script that is written from top to bottom is not supported")
    if not forms:
        try:
            forms = subprocess.run(
                [node(), "-e", FORMS_JS, code], capture_output=True, encoding="utf-8", check=True
            ).stdout
        except (OSError, subprocess.CalledProcessError):
            sys.exit('Node was not found: give --forms, for example --forms "{\\"one\\": \\"1\\"}"')
    path = os.path.join(folder, "languages.json")
    have = texts.read_json(path) if os.path.isfile(path) else {}
    have[code] = {"name": name, "dir": direction, "forms": json.loads(forms)}
    write_texts(path, have)
    print(f"{code} added to {path}; now: translate.py out {code} <file>")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("command", choices=("check", "sync", "out", "in", "review", "set", "find", "add"))
    ap.add_argument("args", nargs="*")
    ap.add_argument("--config", help="a board.config.json: work on this board's own texts")
    ap.add_argument("--src", help="your own copy of assets/src")
    ap.add_argument("--all", action="store_true", help="check: every problem, not the first five")
    ap.add_argument("--fixes", action="store_true", help="in: the file holds only the lines to change")
    ap.add_argument("--name")
    ap.add_argument("--dir", choices=("ltr", "rtl"))
    ap.add_argument("--forms")
    a = ap.parse_args()
    wanted = {"out": 2, "in": 2, "review": 2, "set": 3, "find": 1, "add": 1}.get(a.command, 0)
    if len(a.args) != wanted:
        ap.error(f"{a.command} takes {wanted} values")
    board = Board(a.config, a.src)
    if a.command == "check":
        check(board, a.all)
    elif a.command == "sync":
        if board.cfg:
            sys.exit("sync is for the plugin's own files")
        for code in texts.languages():
            if code != "en":
                board.put(code, {})
        print("synced")
    elif a.command == "set":
        set_text(board, *a.args)
    elif a.command == "find":
        words = a.args[0].casefold()
        for code in texts.languages():
            for k, v in texts.own_texts(code).items():
                if words in v.casefold():
                    print(f"{k}\t{code}: {v}")
    elif a.command == "add":
        if not a.name or not a.dir:
            ap.error("add needs --name and --dir")
        add(board, a.args[0], a.name, a.dir, a.forms)
    else:
        code, path = a.args
        texts.known(code)
        if board.cfg:
            board.folder()
        keys = board.keys(code)
        if a.command == "in":
            take(board, code, path, a.fixes)
        elif a.command == "out":
            table(path, [(keys.index(k) + 1, k, board.english(code, k), samples(code, k)) for k in board.lacking(code)])
        else:
            have = board.has(code)
            table(path, [(i, k, board.english(code, k), have[k]) for i, k in enumerate(keys, 1) if have.get(k)])


if __name__ == "__main__":
    main()
