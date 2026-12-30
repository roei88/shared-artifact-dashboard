"""The repository is generic: no file that git would take holds personal data."""

import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PERSONAL = {
    "email address": re.compile(r"[A-Za-z0-9._+-]+@(?!example\.)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}"),
    "Windows user path": re.compile(r"[A-Za-z]:[\\/]+Users[\\/]", re.I),
    "user id": re.compile(r"\bu_[A-Za-z0-9]{12,}"),
    "artifact link": re.compile(r"claude\.ai/(?:code/)?artifacts?/[A-Za-z0-9-]{8,}"),
    "embedded image": re.compile(r"data:image/[a-z+.-]+;base64,[A-Za-z0-9+/]{20}"),
}


def findings(text):
    return [
        (n, kind)
        for n, line in enumerate(text.split("\n"), 1)
        for kind, pattern in PERSONAL.items()
        if pattern.search(line)
    ]


class RepoCleanTest(unittest.TestCase):
    def test_no_personal_data(self):
        out = subprocess.run(
            ["git", "-C", str(ROOT), "ls-files", "-co", "--exclude-standard", "-z"], capture_output=True, check=True
        ).stdout.decode("utf-8")
        files = [ROOT / name for name in out.split("\0") if name]
        self.assertTrue(files, "git listed no files")
        bad = [
            f"{path.relative_to(ROOT).as_posix()}:{n} {kind}"
            for path in files
            if path.is_file()
            for n, kind in findings(path.read_text("utf-8", "replace"))
        ]
        self.assertEqual(bad, [])

    def test_each_pattern_matches(self):
        # samples are put together here, so that this file passes its own check
        samples = {
            "email address": "a.person" + "@" + "mail.co.il",
            "Windows user path": "C:" + "\\Users\\someone",
            "user id": "u_" + "A1b2C3d4E5f6",
            "artifact link": "https://claude.ai/" + "artifact/0a1b2c3d-4e5f",
            "embedded image": "data:image/png;" + "base64," + "iVBORw0KGgo" * 3,
        }
        self.assertEqual(sorted(samples), sorted(PERSONAL))
        for kind, sample in samples.items():
            self.assertEqual(findings(sample), [(1, kind)])


if __name__ == "__main__":
    unittest.main()
