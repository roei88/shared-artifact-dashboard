"""translate.py and the texts of a board's own."""

import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1] / "plugin" / "skills" / "shared-artifact-dashboard"
sys.path.insert(0, str(SKILL / "scripts"))
import board_config  # noqa: E402
import build_board  # noqa: E402
import texts  # noqa: E402

CONFIG = SKILL / "assets" / "board.config.example.json"
KOREAN = chr(0xAC00) + chr(0xB098)
HOSTILE = "</script> {{t:x}} $& \"a\" 'b'"


class Board(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir)
        self.addCleanup(lambda: setattr(texts, "OWN", None))
        self.raw = json.loads(CONFIG.read_text("utf-8"))

    def config(self, **more):
        p = self.dir / "board.config.json"
        p.write_text(json.dumps({**self.raw, **more}), "utf-8")
        return str(p)

    def own(self, name, data):
        (self.dir / "texts").mkdir(exist_ok=True)
        (self.dir / "texts" / (name + ".json")).write_text(json.dumps(data, ensure_ascii=False), "utf-8")

    def build(self, template=None, **more):
        cfg = board_config.load_config(self.config(**more))
        with contextlib.redirect_stderr(io.StringIO()):
            return build_board.build(cfg, template or board_config.read_source(cfg))

    def stops(self, template=None, **more):
        with self.assertRaises(SystemExit) as e:
            self.build(template, **more)
        return str(e.exception)

    def run_tool(self, *args, ok=True):
        r = subprocess.run(
            [sys.executable, str(SKILL / "scripts" / "translate.py"), *args], capture_output=True, encoding="utf-8"
        )
        self.assertEqual(r.returncode == 0, ok, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def test_a_replaced_text_stands_in_its_language_only(self):
        plain = self.build(texts="")
        self.assertEqual(self.build(texts="texts"), plain, "a folder that is not there changes nothing")
        self.own("en", {"count.files.other": "{n} attachments", "default.pkg.web": "Web site"})
        cfg = board_config.load_config(self.config(texts="texts"))
        self.assertIn("{n} attachments", self.build(texts="texts"))
        self.assertEqual(board_config.enums(cfg)["pkg"]["web"], "Web site")
        self.assertEqual(texts.fill(board_config.load_lang("en"), "count.files", "en", n=3), "3 attachments")
        self.assertNotIn("attachments", board_config.load_lang("he")["count.files.other"])

    def test_a_new_text_must_be_in_every_offered_language(self):
        source = board_config.read_source(board_config.load_config(self.config())) + "<!-- T('own.hello') -->"
        self.own("en", {"own.hello": "Hello"})
        self.assertIn("he: no text for own.hello", self.stops(source, texts="texts", languages=["he"]))
        self.own("he", {"own.hello": KOREAN})
        self.build(source, texts="texts", languages=["he"])

    def test_mistakes_stop_the_build(self):
        self.own("en", {"form.sav": "x"})
        self.assertRegex(self.stops(texts="texts"), "unknown key 'form.sav', did you mean")
        self.own("en", {"count.files.other": "files"})
        self.assertIn("a {name} of the English text was lost or added", self.stops(texts="texts"))
        self.own("en", {})
        self.own("xx", {"a": "b"})
        self.assertIn("'xx' is not a language", self.stops(texts="texts"))

    def test_hostile_text_is_shown_as_written(self):
        self.own("en", {"settings.lang": HOSTILE})
        page = self.build(texts="texts")
        self.assertNotIn("</script> {{t:x}}", page)
        self.assertIn('<\\/script> {{t:x}} $& \\"a\\"', page)

    def test_two_boards_do_not_mix_and_one_place_only(self):
        self.own("en", {"settings.lang": "Tongue"})
        board_config.load_config(self.config(texts="texts"))
        self.assertEqual(board_config.load_lang("en")["settings.lang"], "Tongue")
        board_config.load_config(str(CONFIG))
        self.assertEqual(board_config.load_lang("en")["settings.lang"], "Language")
        (self.dir / "src" / "lang").mkdir(parents=True)
        before = board_config.SRC_LANG
        self.addCleanup(setattr, board_config, "SRC_LANG", before)
        board_config.SRC_LANG = str(self.dir / "src" / "lang")
        with self.assertRaises(SystemExit) as e:
            board_config.load_config(self.config(texts="texts"))
        self.assertIn("move them into the folder", str(e.exception))

    def test_out_and_in(self):
        self.own("languages", {"ko": {"name": KOREAN, "dir": "ltr", "forms": {}}})
        args = ("--config", self.config(texts="texts"))
        out, back = str(self.dir / "ko.tsv"), self.dir / "ko.out.tsv"
        self.run_tool("out", "ko", out, *args)
        rows = [line.split("\t") for line in Path(out).read_text("utf-8").splitlines()]
        good = [(r[0], KOREAN + " " + " ".join(texts.VAR.sub("{\\1}", m) for m in self.keep(r[2]))) for r in rows]
        named = next(i for i, r in enumerate(rows) if "{" in r[2])

        def refused(lines, why):
            back.write_text("".join(f"{n}\t{t}\n" for n, t in lines), "utf-8")
            self.assertIn(why, self.run_tool("in", "ko", str(back), *args, ok=False))
            self.assertFalse((self.dir / "texts" / "ko.json").exists())

        refused(good[1:], f"number {rows[0][0]} ({rows[0][1]}) is missing")
        refused(good + good[:1], "is there twice")
        refused(good[:named] + [(good[named][0], KOREAN)] + good[named + 1 :], "a {name} of the English")
        refused([(good[0][0], " ")] + good[1:], "is empty")
        back.write_text("".join(f"{n}\t{t}\n" for n, t in good), "utf-8")
        self.run_tool("in", "ko", str(back), *args)
        self.run_tool("out", "ko", out, *args)
        self.assertEqual(Path(out).read_text("utf-8"), "")
        self.assertIn(KOREAN, self.build(texts="texts", languages=["ko"]))
        self.run_tool("set", "ko", "settings.lang", KOREAN, *args)
        self.assertIn("settings.lang", self.run_tool("find", "Language"))

    @staticmethod
    def keep(english):
        """every {name} and piece of code of the English, so that the made-up translation keeps them"""
        return [m.group() for m in texts.VAR.finditer(english)]


class SharedFolder(unittest.TestCase):
    def test_one_boards_language_files_are_not_written_over_another_s(self):
        with tempfile.TemporaryDirectory() as tmp:
            build = os.path.join(SKILL, "scripts", "build_board.py")
            example = os.path.join(SKILL, "assets", "board.config.example.json")
            os.makedirs(os.path.join(tmp, "own"))
            with open(os.path.join(tmp, "own", "fr.json"), "w", encoding="utf-8") as f:
                json.dump({"settings.lang": "Parler"}, f)
            with open(example, encoding="utf-8") as f:
                other = {**json.load(f), "texts": os.path.join(tmp, "own")}
            with open(os.path.join(tmp, "b.json"), "w", encoding="utf-8") as f:
                json.dump(other, f)

            def run(config, page):
                args = [sys.executable, build, config, os.path.join(tmp, page)]
                return subprocess.run(args, capture_output=True, text=True, env={**os.environ, "PYTHONUTF8": "1"})

            self.assertEqual(run(example, "a.html").returncode, 0)
            stopped = run(os.path.join(tmp, "b.json"), "b.html")
            self.assertNotEqual(stopped.returncode, 0)
            self.assertIn("its own folder", stopped.stderr)
            self.assertFalse(os.path.exists(os.path.join(tmp, "b.html")), "no page beside another board's files")
            self.assertEqual(run(example, "index.html").returncode, 0, "the same board under another name")


if __name__ == "__main__":
    unittest.main()
