"""Build the live demo of GitHub Pages: the real board page in one file, with made-up tasks and a database that lives in the visitor's tab.

    py demo/build.py <out folder>        (python3 on Mac/Linux)

.github/workflows/pages.yml runs this and puts the result online. Nothing that is built is kept in the repository.
"""

import base64
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILL = ROOT / "plugin" / "skills" / "shared-artifact-dashboard"
sys.path.insert(0, str(SKILL / "scripts"))
import board_config  # noqa: E402
import build_board  # noqa: E402
import make_demo  # noqa: E402

HEAD = (
    '<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    '<meta name="description" content="Live demo of shared-artifact-dashboard: a shared task board for a small team, with made-up tasks. Changes stay in your tab.">'
    "<style>:root{box-sizing:border-box}body{margin:0}[hidden]{display:none!important}</style></head>\n<body>\n"
)


def build():
    demo = ROOT / "demo" / "project"
    data = (demo / "data.en.json").read_text("utf-8")
    made = {
        "clip.gif": ("image/gif", (demo / "clip.gif").read_bytes()),
        "screen.png": ("image/png", make_demo.png()),
        "steps.txt": ("text/plain", b"1. Add a coupon\n2. Press pay\n"),
    }
    files = {}
    for name, (kind, body) in made.items():
        i = hashlib.sha256(name.encode()).hexdigest()[:32]
        data = data.replace("@asset:" + name, i)
        files[i] = f"data:{kind};base64," + base64.b64encode(body).decode()
    if "@asset:" in data:
        sys.exit("the demo data names a file that is not made here")
    script = (ROOT / "demo" / "database.js").read_text("utf-8")
    for mark, value in (("/*DATA*/ {}", json.loads(data)), ("/*FILES*/ {}", files)):
        if script.count(mark) != 1:
            sys.exit(f"demo/database.js needs {mark} once")
        script = script.replace(mark, build_board.to_js(value))
    cfg = board_config.load_config(demo / "board.config.en.json")
    page = build_board.build(cfg, board_config.read_source(cfg))
    return HEAD + "<script>\n" + script + "</script>\n" + page + "\n</body>\n</html>\n"


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    page = build()
    (out / "index.html").write_bytes(page.encode("utf-8"))
    cfg = board_config.load_config(ROOT / "demo" / "project" / "board.config.en.json")
    build_board.write_language_files(cfg, board_config.read_source(cfg), str(out))
    print("built", out / "index.html", len(page.encode()), "bytes")
