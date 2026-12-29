"""Check that the published page is exactly your build (the platform only wraps it, and writes the artifact's name into <title>).

    py verify_live.py <build.html> <live index.html saved by read_file>
"""
import re, sys

b, l = (open(p, encoding='utf-8', newline='').read() for p in sys.argv[1:3])
plain = lambda s: re.sub(r'<title>[^<]*</title>', '<title></title>', s, count=1)
found = plain(b).strip() in plain(l)
# Around the build only what a wrapper is made of may stand, read from the left to the right with nothing left over. Anything
# else, whatever it looks like to a browser, is not the wrapper's. A style may not load anything either.
ATTR = r"""(?:\s+(?:%s)(?:=(?:"[^"<>]*"|'[^'<>]*'|[\w.,;:=/+-]+))?)*\s*"""
PART = '|'.join((r'\s+', r'<!doctype html>', '<(?:html|head|body)' + ATTR % r'lang|dir|class|data-[\w-]+' + '>', r'</(?:html|head|body)>',
                 '<meta' + ATTR % 'charset|name|content' + '/?>', r'<style>(?:(?!\\|@import|url\(|image-set\()[^<])*</style>'))
added = []
if found:
    for around in plain(l).split(plain(b).strip(), 1):
        rest = around[re.match(f'(?:{PART})*', around, re.I).end():]
        if rest:
            added.append(rest[:80])
ok = found and not added and len(l) - len(b) < 5000
print('OK: the live page is this build' if ok else f'MISMATCH: build {len(b)} chars, live {len(l)} chars' + (f'; added around the build: {ascii(added)}' if added else ''))
sys.exit(0 if ok else 1)
