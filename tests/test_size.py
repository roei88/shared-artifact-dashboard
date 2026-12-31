"""Size limits: small source files, and a built page that stays quick to load and to read (it holds the texts of every
language). The Claude directory holds back files over 256 KiB."""

import os
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "plugin" / "skills" / "shared-artifact-dashboard"
sys.path.insert(0, str(SKILL / "scripts"))
import board_config  # noqa: E402
import build_board  # noqa: E402

KIB = 1024
SOURCE, OTHER, PAGE_GOAL, PAGE_LIMIT, PICTURES = (
    48 * KIB,
    192 * KIB,
    448 * KIB,
    512 * KIB,
    256 * KIB,
)  # PICTURES: what a ready egg may add
TOUR = 9216  # bytes the tour may add to a built page


def limit(name):
    return SOURCE if "/assets/src/" in name else OTHER


LANGUAGE_FILE = 96 * 1024


class Size(unittest.TestCase):
    def test_files(self):
        out = subprocess.run(
            ["git", "-C", str(ROOT), "ls-files", "-co", "--exclude-standard", "-z"], capture_output=True, check=True
        ).stdout.decode("utf-8")
        sizes = sorted(
            ((os.path.getsize(ROOT / n), n) for n in out.split("\0") if n and (ROOT / n).is_file()), reverse=True
        )
        self.assertTrue(sizes, "git listed no files")
        print("\nlargest files (bytes, room left):")
        for size, n in sizes[:10]:
            print(f"{size:8} {limit(n) - size:8}  {n}")
        self.assertEqual([(n, size) for size, n in sizes if size > limit(n)], [])

    def test_language_files(self):
        cfg = board_config.load_config(SKILL / "assets" / "board.config.example.json")
        files = build_board.language_files(cfg, board_config.read_source(cfg))
        sizes = {code: len(content.encode()) for code, content in files.items()}
        print(f"\nlanguage files, limit {LANGUAGE_FILE}: {sizes}")
        self.assertEqual({c: n for c, n in sizes.items() if n > LANGUAGE_FILE}, {})
        self.assertEqual(len(sizes), len(board_config.languages()) - 1)

    def test_built_page(self):
        def built(c):
            return len(build_board.build(c, board_config.read_source(c)).encode())

        for name in ("board.config.example.json", "board.config.example.he.json"):
            cfg = board_config.load_config(SKILL / "assets" / name)
            cfg["eggs"] = {}  # their pictures have a limit of their own, below
            size, full = built(cfg), built({**cfg, "mirror_doc": "doc1"})
            print(
                f"\nbuilt page, {cfg['lang']}: {size} bytes; goal {PAGE_GOAL} ({PAGE_GOAL - size:+}), limit "
                f"{PAGE_LIMIT} ({PAGE_LIMIT - size:+}); with every optional part: {full} ({PAGE_LIMIT - full:+})"
            )
            with self.subTest(cfg["lang"]):
                self.assertLessEqual(max(size, full), PAGE_LIMIT)
                tour = size - built({**cfg, "tour": False})
                print(f"the tour: {tour} bytes of it ({TOUR - tour:+})")
                self.assertTrue(0 < tour <= TOUR, tour)
                for f in sorted((SKILL / "assets" / "eggs").glob("*.json")):
                    ready = built({**cfg, "eggs": board_config.ready_eggs({"preset": f.stem})}) - size
                    print(f"the egg {f.stem}: {ready} bytes ({PICTURES - ready:+})")
                    self.assertLessEqual(ready, PICTURES)


if __name__ == "__main__":
    unittest.main()
