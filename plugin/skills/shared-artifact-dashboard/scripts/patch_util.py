"""Safe, scripted edits to a board source file.

Usage inside a patch script (write the script to a file, then run it):

    import sys; sys.path.insert(0, '<skill>/scripts')
    from patch_util import Patch
    p = Patch('src/js/60-controls.js', backup_tag='v12')   # copies to 60-controls.js.v12.bak first
    p.rep("old exact text", "new text")             # asserts the text occurs exactly once (count=1)
    p.rep("x", "y", count=3)                        # or exactly N times
    p.save()                                        # nothing is written until save()
    Patch('src/css/60-toolbar.css').add_css('compact toolbar', '.fbar{gap:8px}').save()     # a rule at the end of a style file

All checks run before save(), so a failed assertion never leaves a half-patched file.
"""  # noqa: E501

import os
import shutil
import sys


class Patch:
    def __init__(self, path, backup_tag=None):
        self.path = path
        if backup_tag:
            shutil.copyfile(path, f"{path}.{backup_tag}.bak")
        with open(path, encoding="utf-8", newline="") as f:
            self.s = f.read()

    def rep(self, old, new, count=1):
        c = self.s.count(old)
        if c != count:
            raise AssertionError(f"expected {count} match(es), found {c}: {old[:90]!r}")
        self.s = self.s.replace(old, new)
        return self

    def rep_all(self, old, new):
        if old not in self.s:
            raise AssertionError(f"not found: {old[:90]!r}")
        self.s = self.s.replace(old, new)
        return self

    def insert_before(self, anchor, text, count=1):
        return self.rep(anchor, text + anchor, count)

    def add_css(self, label, css):
        """Append a commented block at the end of a style file."""
        if not self.path.endswith(".css"):
            raise AssertionError(f"add_css is for a .css file, not {self.path}")
        self.s = self.s.rstrip() + f"\n/* {label} */\n{css.strip()}\n"
        return self

    def must_contain(self, *texts):
        for t in texts:
            if t not in self.s:
                raise AssertionError(f"missing after patch: {t[:90]!r}")
        return self

    def must_not_contain(self, *texts):
        for t in texts:
            if t in self.s:
                raise AssertionError(f"still present after patch: {t[:90]!r}")
        return self

    def save(self):
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8", newline="") as f:
            f.write(self.s)
        os.replace(tmp, self.path)
        if hasattr(sys.stdout, "reconfigure"):
            sys.stdout.reconfigure(encoding="utf-8")
        print("patched", self.path, len(self.s), "chars")
