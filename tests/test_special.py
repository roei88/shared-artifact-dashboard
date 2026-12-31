"""Special characters through the Python writer and the build of a page. The strings are those of the board tests."""

import json
import os
import re
import unittest

from test_scripts import CONFIG, SKILL, Write, board_config, build_board

with open(os.path.join(SKILL, "scripts", "board_tests", "special_strings.json"), encoding="utf-8") as f:
    STRINGS = [s for group in json.load(f).values() for s in group]


class SpecialTexts(Write):
    def test_the_script_writes_each_text_as_it_is(self):
        for text in STRINGS:
            with self.subTest(text[:60]):
                op = self.plan({"create": {"title": text, "desc": text, "release": ""}})["ops"][0]
                self.assertEqual((op["data"]["title"], op["data"]["desc"]), (text.strip(), text.strip()))
                up, log = self.plan({"key": "PRJ-1", "set": {"title": text}})["ops"]
                self.assertEqual(up["data"]["title"], text.strip())
                cut = text.strip()
                self.assertIn(cut[:60], log["data"]["details"])

    def test_names_from_the_config_do_not_end_the_page(self):
        cfg = board_config.load_config(CONFIG)
        for text in STRINGS:
            with self.subTest(text[:60]):
                members = [{**cfg["members"][0], "name": text[:40]}, *cfg["members"][1:]]
                named = {**cfg, "members": members, "project": {**cfg["project"], "name": text[:60]}}
                page = build_board.build(named, board_config.read_source(named))
                # one script element more than the page has of its own would mean a name broke out of the data
                self.assertEqual(len(re.findall("</script", page, re.I)), self.scripts)

    @classmethod
    def setUpClass(cls):
        cfg = board_config.load_config(CONFIG)
        cls.scripts = len(re.findall("</script", build_board.build(cfg, board_config.read_source(cfg)), re.I))


def load_tests(loader, tests, pattern):
    # only the tests of this file, not the ones it takes its set-up from
    names = [n for n in vars(SpecialTexts) if n.startswith("test_")]
    return unittest.TestSuite(SpecialTexts(n) for n in names)


if __name__ == "__main__":
    unittest.main()
