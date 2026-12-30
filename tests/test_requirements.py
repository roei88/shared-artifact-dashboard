"""A missing or old tool gives one line that says what is missing and what to do, not a stack trace."""

import os
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "plugin" / "skills" / "shared-artifact-dashboard" / "scripts"


def run(*command, **env):
    r = subprocess.run(command, capture_output=True, text=True, encoding="utf-8", env={**os.environ, **env}, timeout=60)
    return r.returncode, [line for line in (r.stdout + r.stderr).split("\n") if line.strip()]


class Needs(unittest.TestCase):
    def one_line(self, result, *words):
        code, lines = result
        self.assertEqual((code, len(lines)), (1, 1), lines)
        for word in words:
            self.assertIn(word, lines[0])

    def test_old_python(self):
        code = (
            "import sys; sys.path.insert(0, sys.argv[1]); sys.version_info = (3, 8, 0, 'final', 0); import board_config"
        )
        self.one_line(run(sys.executable, "-c", code, str(SCRIPTS)), "Python 3.9", "this is 3.8", "install")

    @unittest.skipUnless(shutil.which("node"), "needs Node")
    def test_old_node(self):
        code = "delete globalThis.WebSocket; require(process.argv[1])"
        self.one_line(run("node", "-e", code, str(SCRIPTS / "board_browser.js")), "Node 22", "install")

    @unittest.skipUnless(shutil.which("node"), "needs Node")
    def test_no_chrome(self):
        code = "require('fs').existsSync = () => false; require(process.argv[1]).launch('board.html', {})"
        self.one_line(run("node", "-e", code, str(SCRIPTS / "board_browser.js")), "Chrome", "CHROME=")

    @unittest.skipUnless(shutil.which("node"), "needs Node")
    def test_no_python_for_the_page_tests(self):
        for name in ("test_writer_on_page.js", "test_lang_on_page.js"):
            with self.subTest(name):
                self.one_line(
                    run("node", str(ROOT / "tests" / name), PYTHON="no-such-python"), "no-such-python", "PYTHON="
                )


if __name__ == "__main__":
    unittest.main()
