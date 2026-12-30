"""The texts of the board: assets/lang/<code>.json, put into the page by the build."""

import contextlib
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1] / "plugin" / "skills" / "shared-artifact-dashboard"
sys.path.insert(0, str(SKILL / "scripts"))
import board_config  # noqa: E402
import build_board  # noqa: E402

CONFIG = SKILL / "assets" / "board.config.example.json"
CONFIG_HE = SKILL / "assets" / "board.config.example.he.json"
LANGS = {c: board_config.load_lang(c) for c in board_config.languages()}  # with English where a translation is missing
OWN = {c: board_config.own_texts(c) for c in LANGS}
EN = OWN["en"]
SOURCE = {
    p.relative_to(SKILL).as_posix(): p.read_text("utf-8")
    for folder in ("src", "home")
    for p in sorted((SKILL / "assets" / folder).rglob("*.*"))
}
SCRIPTS = {
    n: (SKILL / "scripts" / n).read_text("utf-8") for n in ("board_config.py", "build_board.py", "board_write.py")
}
HEBREW = re.compile("[\u0590-\u05ff]")
STRING = re.compile(r"'((?:[^'\\\n]|\\.)*)'")


def base(key):
    """the forms of a count are one text"""
    return board_config.FORM.sub("", key) if board_config.is_count(key, EN) else key


def variables(text):
    return set(board_config.VAR.findall(text))


class Lang(unittest.TestCase):
    def test_default_is_english(self):
        raw = json.loads(CONFIG.read_text("utf-8"))
        del raw["lang"]
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "c.json")
            Path(p).write_text(json.dumps(raw), "utf-8")
            said = io.StringIO()
            with contextlib.redirect_stderr(said):
                cfg = board_config.load_config(p)
        self.assertEqual(cfg["lang"], "en")
        self.assertIn('NOTE: no "lang" in the config, using English', said.getvalue())
        said = io.StringIO()
        with contextlib.redirect_stderr(said):
            self.assertEqual([board_config.load_config(c)["lang"] for c in (CONFIG, CONFIG_HE)], ["en", "he"])
        self.assertEqual(said.getvalue(), "")

    def test_the_two_examples_are_the_same_board(self):
        en, he = (json.loads(c.read_text("utf-8")) for c in (CONFIG, CONFIG_HE))

        def shape(c):
            return (
                list(c),
                c["project"]["symbol"],
                [m["key"] for m in c["members"]],
                list(c["packages"]),
                list(c["sources"]),
                [(r[0], r[3]) for r in c["release_template"]],
                c["eggs"]["rules"],
            )

        self.assertEqual(shape(en), shape(he))

    def test_the_languages(self):
        langs = board_config.languages()
        self.assertEqual(len(langs), 24)
        self.assertEqual(list(langs)[0], "en")
        self.assertEqual(
            [
                c
                for c, v in langs.items()
                if set(v) != {"name", "dir"} or v["dir"] not in ("ltr", "rtl") or not v["name"].strip()
            ],
            [],
        )
        self.assertEqual([c for c, v in langs.items() if v["dir"] == "rtl"], ["ar", "ur", "pnb", "he"])

    def test_every_language_has_a_place_for_every_text(self):
        r = subprocess.run(
            ["node", str(Path(__file__).resolve().parents[1] / "tools" / "sync_languages.js"), "--check"],
            capture_output=True,
            encoding="utf-8",
        )
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_translations(self):
        self.assertEqual(
            {c: sorted({base(k) for k in EN} - {base(k) for k in OWN[c]}) for c in ("en", "he")},
            {"en": [], "he": []},
            "these two are always whole",
        )
        for code, t in OWN.items():
            with self.subTest(code):
                self.assertEqual([k for k in t if t[k] != t[k].strip()], [], "spaces around the text")
                want = {k: variables(EN.get(k) or EN[base(k) + ".other"]) for k in t}
                # a form of a count may say the number in words
                self.assertEqual(
                    [
                        k
                        for k in t
                        if not k.startswith("format.")
                        and variables(t[k]) != want[k]
                        and not (base(k) != k and not k.endswith(".other") and variables(t[k]) == want[k] - {"n"})
                    ],
                    [],
                )
                self.assertEqual(
                    [k for k in t if base(k) != k and not t.get(base(k) + ".other")],
                    [],
                    'a count needs its general form, "other"',
                )

    def test_a_missing_translation_is_in_english(self):
        with tempfile.TemporaryDirectory() as d:
            for text, want in (
                ({}, {}),
                ({"count.files.few": "x {n}"}, {}),
                ({"count.files.other": "x {n}"}, {"count.files.one": "x {n}", "count.files.other": "x {n}"}),
            ):
                Path(d, "ru.json").write_text(json.dumps(text), "utf-8")
                board_config.OWN_LANG = d
                try:
                    self.assertEqual(board_config.load_lang("ru"), {**EN, **OWN["ru"], **want})
                finally:
                    board_config.OWN_LANG = None

    def test_languages_of_a_board(self):
        cfg = board_config.load_config(CONFIG)
        self.assertEqual(cfg["languages"], ["en", "he"])

        def offered(**c):
            page = build_board.build({**cfg, **c}, board_config.read_source(cfg))
            return [x[0] for x in json.loads(re.search(r"var LANGUAGES=(\[\[.*?\]\]);", page).group(1))]

        self.assertEqual(offered(), ["en", "he"])
        self.assertEqual(offered(lang="ar"), ["ar", "en", "he"])
        self.assertEqual(offered(lang="he", languages=[]), ["he"])
        self.assertEqual(offered(lang="he", languages=["pnb", "en"]), ["he", "en", "pnb"])
        for bad in ("he", ["xx"], [1]):
            with tempfile.TemporaryDirectory() as d, self.subTest(bad), self.assertRaises(SystemExit) as e:
                p = Path(d, "c.json")
                p.write_text(json.dumps({**json.loads(CONFIG.read_text("utf-8")), "languages": bad}), "utf-8")
                board_config.load_config(str(p))
            self.assertIn("languages must be a list of codes", str(e.exception))

    def test_every_key_exists_and_is_used(self):
        used = {
            base(k)
            for s in SOURCE.values()
            for k in re.findall(r"\bT\(\s*'([^']+)'", s) + re.findall(r"\{\{t:([\w.]+)", s)
        }
        used |= {
            k
            for s in SCRIPTS.values()
            for k in re.findall(r"""(?:\bt|\bself\.t)\[['"]([\w.]+)['"]\]""", s)
            + re.findall(r"""fill\(self\.t,\s*['"]([\w.]+)['"]""", s)
        } | {"egg.dogs", "person.unknown"}
        used |= {"hint." + h for h in board_config.HINTS}
        have = {base(k) for k in EN if not k.startswith("default.")}
        self.assertEqual((sorted(used - have), sorted(have - used)), ([], []), "(missing, never used)")

    def test_texts_stay_out_of_the_source(self):
        self.assertEqual([n for n, s in {**SOURCE, **SCRIPTS}.items() if HEBREW.search(s)], [])

    def test_no_side_is_fixed_in_the_source(self):
        fixed = re.compile(
            r"direction:\s*rtl|text-align:\s*right|(?:margin|border)-(?:left|right)\b|he-IL|direction:\s*'RIGHT|style\.(?:left|right)\s*="
        )
        self.assertEqual([(n, m) for n, s in SOURCE.items() for m in fixed.findall(s)], [])

    def test_unknown_language_is_refused(self):
        with self.assertRaises(SystemExit) as e:
            board_config.load_lang("xx")
        self.assertIn("lang 'xx' is not one of", str(e.exception))

    def test_every_language_builds(self):
        for code in LANGS:
            cfg = {**board_config.load_config(CONFIG), "lang": code}
            head, app = build_board.build(cfg, board_config.read_source(cfg)).split('<script id="app">')
            with self.subTest(code):
                self.assertNotIn("{{", head)
                self.assertEqual({x for x in re.findall(r"\{\{([^}]*)\}\}", app) if not x.startswith("t:")}, set())
                self.assertIn(f'<div class="page" dir="{board_config.languages()[code]["dir"]}">', head)

    def test_value_labels_come_from_the_language(self):
        for config in (CONFIG, CONFIG_HE):
            cfg = board_config.load_config(config)
            e, t = board_config.enums(cfg), LANGS[cfg["lang"]]
            with self.subTest(cfg["lang"]):
                self.assertEqual(
                    e["status"], {k: t["status." + k] for k in ("new", "approved", "doing", "fixed", "closed", "wont")}
                )
                self.assertEqual((e["sev"]["1"], e["owner"]["none"]), (t["sev.1"], t["config.no_owner"]))

    def test_a_label_can_hold_any_character(self):
        for label in ("Won't do", 'a "b" c', "back\\slash", "\\'", "</b>", ""):
            with self.subTest(label):
                self.assertEqual(
                    board_config.js_map("var ST={new:'" + board_config.js_text(label) + "','x-y':'z'};", "ST"),
                    {"new": label, "x-y": "z"},
                )

    def test_a_page_in_english_shows_hebrew_only_as_a_choice(self):
        cfg = board_config.load_config(CONFIG)
        page = build_board.build(cfg, board_config.read_source(cfg))
        self.assertNotRegex(page.split('<script id="app">')[0], HEBREW)
        self.assertIn(
            'var LANGUAGES=[["en","English","ltr"],["he","' + board_config.languages()["he"]["name"] + '","rtl"]]', page
        )

    def test_hebrew_writes_claude_in_hebrew(self):
        """the name stays in Latin letters only in what a script or a file reads"""
        text = {k: v.replace('who:"Claude"', "").replace('createdBy:"Claude"', "") for k, v in LANGS["he"].items()}
        self.assertEqual([k for k, v in text.items() if "Claude" in v], [])
        self.assertEqual((LANGS["en"]["person.claude"], LANGS["he"]["person.claude"]), ("Claude", "קלוד"))

    def test_defaults_turn_with_the_language_and_own_words_stay(self):
        cfg = board_config.load_config(CONFIG)
        cfg["packages"] = {"general": LANGS["en"]["default.pkg.general"], "web": "My site"}
        he = build_board.page_texts(cfg, "he")
        self.assertEqual(
            (he["default.pkg.general"], he["default.pkg.web"], he["hint.privacy"]),
            (LANGS["he"]["default.pkg.general"], "My site", LANGS["he"]["hint.privacy"]),
        )


def js_args(src, i):
    """src[i:] follows the { of T('key',{name:code,...}) -> the names"""
    names, name, start, depth = set(), None, i, 0
    while i < len(src):
        c = src[i]
        if c == "'":
            i = STRING.match(src, i).end()
            continue
        if c == ":" and name is None:
            name = src[start:i].strip()
        elif c in "([{":
            depth += 1
        elif depth and c in ")]}":
            depth -= 1
        elif not depth and c in ",}":
            if name is not None or src[start:i].strip():  # not after a comma that ends the list
                names.add(name)
            name, start = None, i + 1
            if c == "}":
                return names
        i += 1
    raise ValueError("a T(...) call is not closed")


class Calls(unittest.TestCase):
    def test_every_call_gives_what_its_text_needs(self):
        """T('key',{name:code}): the same names as in the English text"""
        bad, seen = [], 0
        for n, s in SOURCE.items():
            for m in re.finditer(r"\bT\(\s*'([\w.]+)'(,\s*\{)?", s):
                key = m.group(1)
                want = variables(EN[key]) if key in EN else variables(EN[key + ".other"]) | {"n"}
                seen += 1
                given = js_args(s, m.end()) if m.group(2) else set()
                if given != want and not (
                    key.startswith("format.") and given > want
                ):  # a language picks the parts of a date it needs
                    bad.append((n, key))
        self.assertGreater(seen, 400)
        self.assertEqual(bad, [])

    def test_mistakes_stop_the_build(self):
        for src in ("T('zz')", "T(key)"):
            with self.subTest(src), self.assertRaises(SystemExit):
                board_config.check_calls(src, EN)
        with self.assertRaises(SystemExit):
            board_config.translate("{{t:zz}}", EN)
        board_config.check_calls("START(1);T=2;T('count.files',{n:1})", EN)

    def test_markup(self):
        self.assertEqual(
            board_config.translate('<p title="{{t:q}}">{{h:NAME}}</p>', {"q": 'say "<b>"'}),
            '<p title="say &quot;&lt;b&gt;&quot;">{{h:NAME}}</p>',
        )


if __name__ == "__main__":
    unittest.main()
