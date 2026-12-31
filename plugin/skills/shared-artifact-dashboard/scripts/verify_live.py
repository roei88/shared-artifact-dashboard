"""Check that the published page is exactly your build (the platform only wraps it, and writes the artifact's name into <title>).

py verify_live.py <build.html> <live index.html saved by read_file> [<folder with the published lang/*.js files>]
"""  # noqa: E501

import os
import re
import sys

built, live = (open(p, encoding="utf-8", newline="").read() for p in sys.argv[1:3])


def plain(s):
    return re.sub(r"<title>[^<]*</title>", "<title></title>", s, count=1)


found = plain(built).strip() in plain(live)
# Around the build only what a wrapper is made of may stand, read from the left to the right with nothing left over.
# Anything
# else, whatever it looks like to a browser, is not the wrapper's. Of styles only the wrapper's own rules may stand,
# word for word:
# any other rule could hide the board or write over it. When claude.ai changes them, this says MISMATCH and shows
# them: read them, and add them here.
ATTR = r"""(?:\s+(?:%s)(?:=(?:"[^"<>]*"|'[^'<>]*'|[\w.,;:=/+-]+))?)*\s*"""
RULES = (
    ":root{color-scheme:light;box-sizing:border-box;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}",
    "html{scroll-padding-top:env(safe-area-inset-top,0px)}",
    "body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif;background:#fff;color:#000}",
    "img{max-width:100%}",
    "[hidden]:not([hidden=until-found i]){display:none!important}",
)
RULE = "|".join(map(re.escape, RULES))
PART = "|".join(
    (
        r"\s+",
        r"<!doctype html>",
        "<(?:html|head|body)" + ATTR % r"lang|dir|class|data-[\w-]+" + ">",
        r"</(?:html|head|body)>",
        "<meta" + ATTR % "charset|name|content" + "/?>",
        rf"<style>(?:{RULE}|\s)*</style>",
    )
)
added = []
if found:
    for around in plain(live).split(plain(built).strip(), 1):
        rest = around[re.match(f"(?:{PART})*", around, re.I).end() :]
        if rest:
            added.append(rest[:80])
ok = found and not added and len(live) - len(built) < 5000
other = []  # language files of the build that are not published as they were built
if len(sys.argv) > 3:
    beside = os.path.join(os.path.dirname(os.path.abspath(sys.argv[1])), "lang")
    for name in sorted(os.listdir(beside)) if os.path.isdir(beside) else []:
        published = os.path.join(sys.argv[3], name)
        with open(os.path.join(beside, name), "rb") as f:
            want = f.read()
        if not os.path.isfile(published):
            other.append(name + " is not there")
        else:
            with open(published, "rb") as f:
                if f.read().replace(b"\r\n", b"\n").strip() != want.strip():
                    other.append(name + " differs")
if other:
    print("MISMATCH in the language files: " + ", ".join(other))
    ok = False
print(
    "OK: the live page is this build"
    if ok or (other and found and not added)
    else f"MISMATCH: build {len(built)} chars, live {len(live)} chars"
    + (f"; added around the build: {ascii(added)}" if added else "")
)
sys.exit(0 if ok else 1)
