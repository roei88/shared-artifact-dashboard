"""The documents match the repository: what the page loads is disclosed, and every file, script and option they name
exists."""

import json
import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLUGIN = ROOT / "plugin"  # what is installed
SKILL = PLUGIN / "skills" / "shared-artifact-dashboard"
READMES = ["README.md"]
DOCS = (
    [
        ROOT / n
        for n in READMES + ["CONTRIBUTING.md", "SECURITY.md", "CHANGELOG.md", "docs/details.md", "plugin/README.md"]
    ]
    + sorted((ROOT / "docs" / "releases").glob("*.md"))
    + [SKILL / n for n in ("SKILL.md", "SKILL_HE.md")]
    + sorted((SKILL / "references").glob("*.md"))
)
BASES = [
    ROOT,
    SKILL,
    SKILL / "scripts",
    SKILL / "scripts" / "board_tests",
    SKILL / "assets",
    SKILL / "assets" / "src",
    SKILL / "assets" / "src" / "js",
    SKILL / "assets" / "src" / "css",
    SKILL / "references",
    ROOT / "tests",
]
# files that a person or a script makes while working; the repository does not hold them
MADE = {
    "board.html",
    "board-he.html",
    "build/en/board.html",
    "build/he/board.html",
    "board.config.json",
    "request.json",
    "plan.json",
    "index.html",
    ".claude/board.json",
    "items.jsonl",
    "projects.jsonl",
    "import.json",
    "map.json",
    "items2.jsonl",
    "log.jsonl",
    "log2.jsonl",
    "releases.jsonl",
    "../boards/board.config.json",
    "src/",
    "shots/",
    "js/NN-name.js",
    "css/NN-name.css",
    "texts/en.json",  # in the folder of a board's own texts
    "texts/es.json",
    "texts/languages.json",
    "texts/ko.json",
    "texts/same_as_english.json",
    "en.json",
    "lang/",
}  # NN: a number to choose
PATH = re.compile(
    r"(?<![\w./<>{}*-])((?:\.{0,2}[\w.-]*/)*[\w.-]+\.(?:py|js|json|md|css|html|png|yaml)\b|(?:\.?[\w-]+/)+(?![\w<{*.-]))"
)


def code_parts(text):
    """the text of code blocks and inline code, one string per block line or span"""
    parts = []
    for block in re.findall(r"^ *```[\w]*\n(.*?)^ *```", text, re.S | re.M):
        parts += block.split("\n")
    return parts + re.findall(r"`([^`\n]+)`", re.sub(r"^ *```.*?^ *```", "", text, flags=re.S | re.M))


def exists(name, doc):
    return any((base / name).exists() for base in [doc.parent] + BASES)


def named_paths(doc):
    text = doc.read_text("utf-8")
    found = set()
    for part in code_parts(text):
        part = re.sub(r"https?://\S+", "", part)
        found.update(PATH.findall(part))
    found.update(t for t in re.findall(r"\]\(([^)#\s]+)\)", text) if not t.startswith("http"))
    return found


# what was called a "home" is a "self-hosted board" or "the board's server". The command, the files and the anchors keep
# their names: code and link targets are left out. These places keep the word, by name
OLD_WORD = re.compile(r"\bhomes?\b(?!-|\.py\b)|(?<![א-ת])[הבלו]{0,2}בית(?![א-ת])", re.I)
KEPT = {
    "CHANGELOG.md": ["What was called a home"],  # the line that says the word changed
    "docs/releases/0.1.6.md": ["What was called a home"],  # the same line
    "plugin/skills/shared-artifact-dashboard/SKILL.md": ["(home)"],  # people search by the old word
    "plugin/skills/shared-artifact-dashboard/SKILL_HE.md": ["(home)"],  # the same, in the Hebrew guide
}


def people_words(text):
    text = re.sub(r"^ *```.*?^ *```", "", text, flags=re.S | re.M)
    text = re.sub(r"`[^`\n]+`", "", text)
    return re.sub(r"\]\([^)]*\)|https?://\S+", "]", text)


class Docs(unittest.TestCase):
    def test_the_instructions_of_the_skill_are_in_english(self):
        """another language stands beside the English only as a whole translation (SKILL_HE.md, the language files):
        no part of SKILL.md, its description included, and no reference is in it"""
        skill = (SKILL / "SKILL.md").read_text("utf-8")
        texts = [skill, *(p.read_text("utf-8") for p in sorted((SKILL / "references").glob("*.md")))]
        self.assertEqual([t[:60] for t in texts if re.search("[\u0590-\u05ff]", t)], [])

    def test_the_old_word_for_a_self_hosted_board_is_gone(self):
        changelog = (ROOT / "CHANGELOG.md").read_text("utf-8")
        texts = {"CHANGELOG.md": changelog[changelog.index("## 0.1.6") : changelog.index("## 0.1.5")]}
        names = ["README.md", "SECURITY.md", "CONTRIBUTING.md", "docs/details.md", "docs/development.md"]
        names += ["docs/limits.md", "docs/releases/0.1.6.md", "plugin/README.md"]
        names += [f"{SKILL.relative_to(ROOT).as_posix()}/{n}" for n in ("SKILL.md", "SKILL_HE.md")]
        names += [p.relative_to(ROOT).as_posix() for p in sorted((SKILL / "references").glob("*.md"))]
        names.append("plugin/.claude-plugin/plugin.json")
        texts.update({n: (ROOT / n).read_text("utf-8") for n in names})
        for p in sorted((SKILL / "assets" / "lang").glob("*.json")):
            texts[p.name] = "\n".join(json.loads(p.read_text("utf-8")).values())
        bad = []
        for name, text in texts.items():
            left = people_words(text)
            for kept in KEPT.get(name, []):
                left = left.replace(kept, "", 1)
            bad += [f"{name}: {line.strip()[:90]}" for line in left.splitlines() if OLD_WORD.search(line)]
        self.assertEqual(bad, [])

    def test_every_named_path_exists(self):
        bad = [
            f"{d.relative_to(ROOT).as_posix()}: {p}"
            for d in DOCS
            for p in sorted(named_paths(d))
            if p not in MADE and not p.startswith("../board-demo") and not exists(p, d)
        ]
        self.assertEqual(bad, [])

    def test_every_named_function_exists(self):
        sources = [
            *sorted((SKILL / "assets" / "src" / "js").glob("*.js")),
            *sorted((SKILL / "scripts").glob("*.[jp][sy]")),
        ]
        code = "".join(p.read_text("utf-8") for p in sources)
        defined = set(re.findall(r"(?:function|def) ([\w$]+)\(", code))
        defined |= set(
            re.findall(r"(?:var |const |let )?\b([\w$]+) *[=:] *(?:async )?(?:function\b|\([^()\n]*\) =>)", code)
        )
        platform = {"data", "get", "onSnapshot"}  # of the database and its answers
        named = [SKILL / "references" / n.name for n in sorted((SKILL / "references").glob("*.md"))]
        bad = [
            f"{d.relative_to(ROOT).as_posix()}: {name}()"
            for d in [*named, ROOT / "CONTRIBUTING.md", ROOT / "docs" / "details.md"]
            for name in re.findall(r"`([\w$]+)\(\)`", d.read_text("utf-8"))
            if name not in defined | platform
        ]
        self.assertEqual(bad, [])

    def test_every_version_has_notes_whose_pictures_exist(self):
        notes = ROOT / "docs" / "releases"
        versions = re.findall(r"^## (\d+\.\d+\.\d+) - ", (ROOT / "CHANGELOG.md").read_text("utf-8"), re.M)
        self.assertEqual(sorted(p.stem for p in notes.glob("*.md")), sorted(versions))
        named = {
            n for p in notes.glob("*.md") for n in re.findall(r'(?:\]\(|src=")(images/[^)"]+)', p.read_text("utf-8"))
        }
        self.assertEqual(named, {p.relative_to(notes).as_posix() for p in notes.glob("images/*/*")})

    def test_every_option_of_a_command_exists(self):
        sources = {p.name: p.read_text("utf-8") for p in (SKILL / "scripts").iterdir() if p.suffix in (".py", ".js")}
        bad, seen = [], 0
        for doc in DOCS:
            for part in code_parts(doc.read_text("utf-8")):
                scripts = [n for n in sources if re.search(r"(?<![\w-])" + re.escape(n), part)]
                if not scripts:
                    continue
                for flag in re.findall(r"(?<!\S)--[a-z][\w-]*", part):
                    seen += 1
                    if not any(flag in sources[n] for n in scripts):
                        bad.append(f"{doc.name}: {flag} is not in {', '.join(scripts)}")
        self.assertTrue(seen, "no command with an option was found")
        self.assertEqual(bad, [])

    def test_the_plugin_is_installed_by_its_name(self):
        name = json.loads((PLUGIN / ".claude-plugin" / "plugin.json").read_text("utf-8"))["name"]
        market = json.loads((ROOT / ".claude-plugin" / "marketplace.json").read_text("utf-8"))["name"]
        for readme in READMES:
            self.assertIn(f"/plugin install {name}@{market}", (ROOT / readme).read_text("utf-8"))

    def test_the_skill_can_be_listed(self):
        """what catalogs of skills check: the description says when to use it, and the Hebrew text follows the English
        one part by part"""
        en, he = ((SKILL / n).read_text("utf-8") for n in ("SKILL.md", "SKILL_HE.md"))
        description = re.search(r"(?m)^description: (.*)$", en).group(1)
        self.assertIn("Use when", description)
        self.assertLessEqual(len(description), 1000)
        self.assertNotRegex(en.split("---")[1], r"[<>]|: .*: ")
        self.assertLess(len(en.split()), 5000)
        levels = [[len(m) for m in re.findall(r"(?m)^(#+) ", re.sub(r"(?ms)^ *```.*?^ *```", "", x))] for x in (en, he)]
        self.assertEqual(*levels)

    def test_only_the_plugin_folder_is_installed(self):
        (entry,) = json.loads((ROOT / ".claude-plugin" / "marketplace.json").read_text("utf-8"))["plugins"]
        self.assertEqual((ROOT / entry["source"]).resolve(), PLUGIN)
        self.assertFalse((ROOT / ".claude-plugin" / "plugin.json").exists())
        out = subprocess.run(
            ["git", "-C", str(PLUGIN), "ls-files", "-co", "--exclude-standard", "-z"], capture_output=True, check=True
        ).stdout.decode("utf-8")
        tops = {n.split("/")[0] for n in out.split("\0") if n and (PLUGIN / n).is_file()}
        self.assertEqual(tops, {".claude-plugin", "skills", "evals", "README.md", "LICENSE"})
        self.assertEqual((PLUGIN / "LICENSE").read_text("utf-8"), (ROOT / "LICENSE").read_text("utf-8"))

    def test_one_license_everywhere(self):
        text = (ROOT / "LICENSE").read_text("utf-8")
        self.assertTrue(text.startswith("Required Notice: Copyright"))
        self.assertIn("# PolyForm Noncommercial License 1.0.0", text)
        for folder in (PLUGIN, SKILL):  # a tool that takes only the skill folder must get the terms too
            self.assertEqual((folder / "LICENSE").read_text("utf-8"), text)
        name = "PolyForm-Noncommercial-1.0.0"
        self.assertEqual(json.loads((PLUGIN / ".claude-plugin" / "plugin.json").read_text("utf-8"))["license"], name)
        self.assertIn(f"\nlicense: {name}\n", (SKILL / "SKILL.md").read_text("utf-8"))

    def test_the_built_page_carries_the_notice(self):
        sys.path.insert(0, str(SKILL / "scripts"))
        import board_config
        import build_board

        cfg = board_config.load_config(SKILL / "assets" / "board.config.example.json")
        page = build_board.build(cfg, board_config.read_source(cfg))
        self.assertEqual(page.count((ROOT / "LICENSE").read_text("utf-8").split("\n")[0]), 1)
        self.assertEqual(page.count("https://polyformproject.org/licenses/noncommercial/1.0.0"), 1)

    def test_evals_are_where_the_tool_looks(self):
        self.assertTrue(list((PLUGIN / "evals").glob("*/case.yaml")))
        self.assertEqual(list(SKILL.rglob("case.yaml")), [])
        for script in (PLUGIN / "evals").glob("*/*.sh"):
            up = re.search(r'dirname "\$0"\)/([^"]+)"', script.read_text("utf-8")).group(1)
            self.assertEqual((script.parent / up).resolve(), SKILL, script)

    def test_every_outside_address_of_the_page_is_disclosed(self):
        urls = set()
        for p in (SKILL / "assets" / "src").rglob("*"):
            if p.is_file():
                urls.update(re.findall(r'https?://[^\s\'"()<>]+', p.read_text("utf-8")))
        urls = {u for u in urls if not u.startswith("http://www.w3.org/")}  # names of XML namespaces, never loaded
        self.assertTrue(urls, "no address was found in the page source")
        need = {u.split("/")[2] for u in urls} | {u.split("/libs/")[1].split("/")[0] for u in urls if "/libs/" in u}
        for readme in READMES + ["plugin/README.md"]:
            text = (ROOT / readme).read_text("utf-8").lower()
            self.assertEqual(sorted(n for n in need if n.lower() not in text), [], readme)

    def test_the_documents_name_the_languages_there_are(self):
        skill = ROOT / "plugin" / "skills" / "shared-artifact-dashboard"
        codes = set(json.loads((skill / "assets" / "languages.json").read_text(encoding="utf-8")))
        for name in ("SKILL.md", "SKILL_HE.md"):
            line = next(x for x in (skill / name).read_text(encoding="utf-8").splitlines() if "(`lang`:" in x)
            self.assertEqual(set(re.findall(r"`([a-z]{2})`", line.split(";")[0])), codes, name)
        first = (skill / "references" / "languages.md").read_text(encoding="utf-8").splitlines()[2]
        self.assertEqual(set(re.findall(r"\(`([a-z]{2})`\)", first)), codes)
        for name in (ROOT / "README.md", skill / "references" / "languages.md"):
            self.assertIn(f"{len(codes)} ", name.read_text(encoding="utf-8"), name.name)

    def test_the_egg_examples_can_fire(self):
        """a rule with a field or a value that no task has never plays, and nothing says why"""
        sys.path.insert(0, str(SKILL / "scripts"))
        import board_config

        known = board_config.enums(board_config.load_config(SKILL / "assets" / "board.config.example.json"))
        fields = {
            k
            for f in (SKILL / "assets" / "sample-data" / "items").glob("*.json")
            for k in json.loads(f.read_text("utf-8"))
        }
        seen, bad = 0, []
        for line in (SKILL / "references" / "easter-eggs.md").read_text("utf-8").split("\n"):
            for span in re.findall(r"`(\{.*?\})`", line):
                o = json.loads(span)
                pairs = (
                    [(o["change"], v) for v in (o.get("to"), o.get("from"))]
                    if "change" in o
                    else list(o.items())
                    if line.startswith("- `where`")
                    else []
                )
                seen += len(pairs)
                bad += [(k, v) for k, v in pairs if k not in fields or (k in known and str(v) not in known[k])]
        self.assertTrue(seen > 3, "the examples were not found")
        self.assertEqual(bad, [])


if __name__ == "__main__":
    unittest.main()
