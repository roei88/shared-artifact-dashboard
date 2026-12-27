"""The texts of the board: assets/lang/<code>.json, put into the page by the build."""
import contextlib
import io
import json
import os
import re
import sys
import tempfile
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1] / 'plugin' / 'skills' / 'shared-artifact-dashboard'
sys.path.insert(0, str(SKILL / 'scripts'))
import board_config, build_board  # noqa: E402

CONFIG = SKILL / 'assets' / 'board.config.example.json'
CONFIG_HE = SKILL / 'assets' / 'board.config.example.he.json'
LANGS = {p.stem: board_config.load_lang(p.stem) for p in sorted((SKILL / 'assets' / 'lang').glob('*.json'))}
SOURCE = {p.relative_to(SKILL).as_posix(): p.read_text('utf-8') for p in sorted((SKILL / 'assets' / 'src').rglob('*.*'))}
SCRIPTS = {n: (SKILL / 'scripts' / n).read_text('utf-8') for n in ('board_config.py', 'build_board.py', 'board_write.py')}
HEBREW = re.compile('[\u0590-\u05ff]')
FORMS = ('.one', '.other')


def base(key):
    return key[:key.rindex('.')] if key.endswith(FORMS) and not key.startswith('default.') else key


def variables(text):
    return set(board_config.VAR.findall(text))


class Lang(unittest.TestCase):
    def test_default_is_english(self):
        raw = json.loads(CONFIG.read_text('utf-8'))
        del raw['lang']
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'c.json')
            Path(p).write_text(json.dumps(raw), 'utf-8')
            said = io.StringIO()
            with contextlib.redirect_stderr(said):
                cfg = board_config.load_config(p)
        self.assertEqual(cfg['lang'], 'en')
        self.assertIn('NOTE: no "lang" in the config, using English', said.getvalue())
        said = io.StringIO()
        with contextlib.redirect_stderr(said):
            self.assertEqual([board_config.load_config(c)['lang'] for c in (CONFIG, CONFIG_HE)], ['en', 'he'])
        self.assertEqual(said.getvalue(), '')

    def test_the_two_examples_are_the_same_board(self):
        en, he = (json.loads(c.read_text('utf-8')) for c in (CONFIG, CONFIG_HE))

        def shape(c):
            return (list(c), c['project']['symbol'], [m['key'] for m in c['members']], list(c['packages']), list(c['sources']),
                    [(r[0], r[3]) for r in c['release_template']], c['eggs']['rules'])
        self.assertEqual(shape(en), shape(he))

    def test_same_keys(self):
        first = next(iter(LANGS.values()))
        for code, t in LANGS.items():
            with self.subTest(code):
                self.assertEqual(set(t), set(first))
                self.assertEqual([k for k in t if variables(t[k]) != variables(first[k]) and not k.endswith('.one') and not k.startswith('format.')], [])
                self.assertEqual([k for k in t if not t[k].strip() or t[k] != t[k].strip()], [], 'empty, or spaces around the text')
                pairs = [{k[:-len(f)] for k in t if k.endswith(f) and base(k) != k} for f in FORMS]
                self.assertEqual(pairs[0], pairs[1], 'a count needs both forms')
                self.assertEqual([k for k in t if k.endswith('.one') and base(k) != k and t[k] == t[base(k) + '.other']], [], 'one is worded like many')

    def test_every_key_exists_and_is_used(self):
        used = {base(k) for s in SOURCE.values() for k in re.findall(r"\bT\('([^']+)'", s) + re.findall(r'\{\{t:([\w.]+)', s)}
        used |= {k for s in SCRIPTS.values() for k in re.findall(r"(?:\bt|\bload_lang\(c\))\['([\w.]+)'\]", s)}
        used |= {'hint.' + h for h in board_config.HINTS}
        for code, t in LANGS.items():
            with self.subTest(code):
                have = {base(k) for k in t if not k.startswith('default.')}
                self.assertEqual((sorted(used - have), sorted(have - used)), ([], []), '(missing, never used)')

    def test_texts_stay_out_of_the_source(self):
        self.assertEqual([n for n, s in {**SOURCE, **SCRIPTS}.items() if HEBREW.search(s)], [])

    def test_no_side_is_fixed_in_the_source(self):
        fixed = re.compile(r"direction:rtl|text-align:right|(?:margin|border)-(?:left|right)\b|he-IL|direction:'RIGHT|style\.(?:left|right)=")
        self.assertEqual([(n, m) for n, s in SOURCE.items() for m in fixed.findall(s)], [])

    def test_unknown_language_is_refused(self):
        with self.assertRaises(SystemExit) as e:
            board_config.load_lang('xx')
        self.assertIn("lang 'xx' is not one of", str(e.exception))

    def test_a_built_page_has_no_calls_left(self):
        for code in LANGS:
            cfg = {**board_config.load_config(CONFIG), 'lang': code}
            page = build_board.build(cfg, board_config.read_source(cfg))
            with self.subTest(code):
                self.assertNotRegex(page, r"\bT\('|\{\{")

    def test_value_labels_come_from_the_language(self):
        for config in (CONFIG, CONFIG_HE):
            cfg = board_config.load_config(config)
            e, t = board_config.enums(cfg), LANGS[cfg['lang']]
            with self.subTest(cfg['lang']):
                self.assertEqual(e['status'], {k: t['status.' + k] for k in ('new', 'approved', 'doing', 'fixed', 'closed', 'wont')})
                self.assertEqual((e['sev']['1'], e['owner']['none']), (t['sev.1'], t['config.no_owner']))

    def test_a_label_can_hold_any_character(self):
        for label in ("Won't do", 'a "b" c', 'back\\slash', "\\'", '</b>', ''):
            with self.subTest(label):
                self.assertEqual(board_config.js_map("var ST={new:'" + board_config.js_text(label) + "','x-y':'z'};", 'ST'), {'new': label, 'x-y': 'z'})

    def test_a_page_in_english_shows_hebrew_only_as_a_choice(self):
        cfg = board_config.load_config(CONFIG)
        page = build_board.build(cfg, board_config.read_source(cfg))
        self.assertNotRegex(page.split('<script id="app">')[0], HEBREW)
        self.assertIn('var LANGS=[["en","English","ltr"],["he","' + LANGS['he']['lang.name'] + '","rtl"]]', page)

    def test_hebrew_writes_claude_in_hebrew(self):
        """the name stays in Latin letters only in what a script or a file reads"""
        text = {k: v.replace('who:"Claude"', '').replace('createdBy:"Claude"', '') for k, v in LANGS['he'].items()}
        self.assertEqual([k for k, v in text.items() if 'Claude' in v], [])
        self.assertEqual((LANGS['en']['person.claude'], LANGS['he']['person.claude']), ('Claude', 'קלוד'))

    def test_defaults_turn_with_the_language_and_own_words_stay(self):
        cfg = board_config.load_config(CONFIG)
        cfg['packages'] = {'general': LANGS['en']['default.pkg.general'], 'web': 'My site'}
        he = build_board.in_language(cfg, 'he')
        self.assertEqual(he['packages'], {'general': LANGS['he']['default.pkg.general'], 'web': 'My site'})


class Compile(unittest.TestCase):
    T = {'a': "it's\nhere", 'b': '{x} of {y}', 'c': 'to {x}!', 'n.one': 'one task', 'n.other': '{n} tasks', 'same.one': '{n} x', 'same.other': '{n} x', 'q': 'say "<b>"', 'two': '{x}{y}'}

    def js(self, src):
        return board_config.translate(src, self.T)

    def test_calls_become_text(self):
        for src, out in [
            ("f(T('a'))", r"f('it\'s\nhere')"),
            ("T('b',{x:i+1,y:n})", "((i+1)+' of '+n)"),
            ("T('c',{x:'%NAME%'})", "'to %NAME%!'"),
            ("T('c',{x:f(a,{b:'}'})||T('a')})", r"('to '+(f(a,{b:'}'})||'it\'s\nhere')+'!')"),
            ("T('n',{n:L.length})", "((L.length)===1?'one task':(L.length+' tasks'))"),
            ("T('same',{n:k})", "(k+' x')"),
            ("T('two',{x:1,y:2})", "(''+1+2)"),
            ("START(1);T=2", "START(1);T=2"),
            ('<p title="{{t:q}}">{{t:c|x=h:NAME}}</p>', '<p title="say &quot;&lt;b&gt;&quot;">to {{h:NAME}}!</p>'),
        ]:
            with self.subTest(src):
                self.assertEqual(self.js(src), out)

    def test_code_holds_every_language(self):
        other = {**self.T, 'a': 'x', 'b': '{y}/{x}'}
        out = board_config.translate("f(T('a'),T('b',{x:T('a'),y:n}),T('q'))", self.T, [(self.T, str), (other, str)])
        self.assertEqual(out, r"""f((LG===1?'x':'it\'s\nhere'),(LG===1?(n+'/'+((LG===1?'x':'it\'s\nhere'))):(((LG===1?'x':'it\'s\nhere'))+' of '+n)),'say "<b>"')""")

    def test_mistakes_stop_the_build(self):
        for src in ("T('zz')", "T(key)", "T('c')", "T('c',{y:1})", "T('c',{x:1}", '{{t:zz}}', '{{t:c}}'):
            with self.subTest(src), self.assertRaises(SystemExit):
                self.js(src)


if __name__ == '__main__':
    unittest.main()
