"""Check that the published page is exactly your build (the platform only wraps it, and writes the artifact's name into <title>).

    py verify_live.py <build.html> <live index.html saved by read_file>
"""
import re, sys

b, l = (open(p, encoding='utf-8', newline='').read() for p in sys.argv[1:3])
plain = lambda s: re.sub(r'<title>[^<]*</title>', '<title></title>', s, count=1)
ok = plain(b).strip() in plain(l) and len(l) - len(b) < 5000
print('OK: the live page is this build' if ok else f'MISMATCH: build {len(b)} chars, live {len(l)} chars')
sys.exit(0 if ok else 1)
