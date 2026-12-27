"""The demo project and its documents keep up with the code: names are read from the source, not typed here."""
import datetime as dt
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

SKILL = pathlib.Path(__file__).resolve().parents[1] / 'plugin' / 'skills' / 'shared-artifact-dashboard'
DEMO = pathlib.Path(__file__).resolve().parents[1] / 'demo' / 'project'
ENGINE = (SKILL / 'assets' / 'src' / 'js' / '20-eggs.js').read_text(encoding='utf-8')

sys.path.insert(0, str(SKILL / 'scripts'))
from board_config import enums, fill, load_config, load_docs, load_lang  # noqa: E402
from validate_data import validate  # noqa: E402
sys.path.insert(0, str(DEMO.parent))
from make_demo import make  # noqa: E402


def scene_names():
    scenes = ENGINE.split('var SCENES={', 1)[1].split('function drift', 1)[0]
    return re.findall(r'(\w+):function\(r,c\)', scenes)


class DemoConfig(unittest.TestCase):
    def test_every_trigger_and_scene_has_a_rule_in_both_languages(self):
        triggers = set(re.findall(r"kind===['\"](\w+)['\"]\)return", ENGINE)) | set(re.findall(r'!o\.(\w+)', ENGINE))
        self.assertEqual(len(triggers), 5, triggers)
        for lang in ('en', 'he'):
            rules = load_config(str(DEMO / ('board.config.%s.json' % lang)))['eggs']['rules']
            used = {k for r in rules for k in r['on']}
            self.assertEqual(triggers - used, set(), lang)
            self.assertEqual(set(scene_names()) - {r['scene'] for r in rules}, set(), lang)

class DemoData(unittest.TestCase):
    def test_demo_covers_everything(self):
        now = dt.datetime.now().astimezone()
        today = now.strftime('%Y-%m-%d')
        for lang in ('en', 'he'):
            cfg = load_config(str(DEMO / ('board.config.%s.json' % lang)))
            with tempfile.TemporaryDirectory() as out:
                make(lang, out, now)
                items, log, releases, projects = (load_docs(str(pathlib.Path(out, c))) for c in ('items', 'log', 'releases', 'projects'))
                kinds = set()
                for i in items.values():
                    for f in i['data']['files']:
                        self.assertTrue(pathlib.Path(out, 'assets', f['id'].split(':', 1)[1]).is_file(), f)
                        kinds.add(f['type'])
                self.assertEqual({'image/png', 'image/gif', 'text/plain'}, kinds, lang)  # no video: a binary file that is not a picture is held for review in the Claude directory
                # the board is found from its folder, and there is something to claim, someone's work and a waiting task to show
                def lines(*more):
                    r = subprocess.run([sys.executable, str(SKILL / 'scripts' / 'board_write.py'), 'list', '--items', 'items', *more],
                                       cwd=out, capture_output=True, text=True, encoding='utf-8')
                    self.assertEqual(r.returncode, 0, r.stderr)
                    return r.stdout.splitlines()[:-1]
                every, free = lines(), lines('--free')
                waiting = fill(load_lang(lang), 'card.blocked', keys='')
                self.assertTrue(free and len(free) < len(every), lang)
                self.assertTrue(any(waiting.strip() in row for row in every), lang)
            self.assertEqual(validate(cfg, items, log, releases, projects, dt.datetime.now(dt.timezone.utc)), ([], []), lang)
            docs = [d['data'] for d in items.values()]
            values = enums(cfg)
            for field in ('type', 'status', 'sev', 'owner', 'pkg', 'source'):
                self.assertEqual(set(values[field]) - {str(d[field]) for d in docs}, set(), (lang, field))
            self.assertEqual(set(values['release_status']) - {d['data']['status'] for d in releases.values()}, set(), lang)
            actions = {v for k, v in load_lang(lang).items() if k.startswith('action.')}
            self.assertEqual(actions - {d['data']['action'] for d in log.values()}, set(), lang)
            requests = [bool(d.get('answer')) for d in docs if d['type'] == 'request']
            self.assertEqual(set(requests), {True, False}, lang)
            self.assertEqual({(d['due'] > today) - (d['due'] < today) for d in docs if d['due']}, {-1, 0, 1}, lang)
            for field in ('due', 'labels', 'branch', 'screen', 'device', 'files', 'blockedBy', 'accept', 'proof', 'back', 'next', 'options', 'rec'):
                self.assertTrue(any(d.get(field) for d in docs), (lang, field))
            self.assertTrue(any(d['archived'] for d in docs) and any(d['reporters'] > 1 for d in docs))
            self.assertTrue(any(len(d['desc']) > 500 for d in docs))
            self.assertTrue(any(re.search('[א-ת]', d['title']) and re.search('[a-z]', d['title']) for d in docs))
            self.assertTrue(projects)

EGGS_ON_PAGE = r"""
// Each rule of the demo board, set off the way a person would, in a fresh page: once with motion allowed, once with less motion asked.
const fs = require('fs'), path = require('path');
const [skill, out] = process.argv.slice(2), { launch, loadData, sleep } = require(path.join(skill, 'scripts/board_browser.js'));
(async () => {
  let fails = 0;
  await Promise.all(['en', 'he'].map(async lang => {
    const dir = path.join(out, lang), rules = JSON.parse(fs.readFileSync(path.join(dir, 'board.config.json'), 'utf8')).eggs.rules;
    const b = await launch(path.join(dir, 'index.html'), loadData(dir));
    try {
      const queue = rules.flatMap(rule => [[rule, false], [rule, true]]);   // each has its own page and storage, so four play at a time
      await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) { const [rule, less] = queue.shift();
        const p = await b.open({}), on = rule.on, id = 'e-' + rule.id;
        await p.until(() => document.querySelectorAll('#items .card.item').length);
        if (!less) await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
        const set = async (field, value) => {
          await p.run(i => { const s = document.querySelector('#items [data-id="' + i + '"] .fl-open'); if (s) s.click(); }, id);  // a task makes its fields when it opens
          if (!await p.run((f, i) => !!document.getElementById('e-' + f + '-' + i), field, id)) throw new Error(lang + ' ' + rule.id + ': no control for ' + id);
          await p.select('#e-' + field + '-' + id, value);
        };
        if (on.change) await set(on.change, on.to ? [].concat(on.to)[0] : 'noa');
        else if (on.complete) {   // the version of that task is picked first, as a person would
          await p.click('#relpanel .vb-pick'); await p.run(() => [...document.querySelectorAll('.vb-menu button.rel')].find(x => x.querySelector('b').textContent === '0.9').click()); await sleep(200);
          await set('status', 'closed');
        }
        else if (on.create) await p.run(() => { document.getElementById('f-title').value = 'x'; document.getElementById('addform').requestSubmit(); });
        else if (on.click) for (let n = 0; n < (on.times || 1); n++) await p.click(on.click);
        else { await p.run(() => document.activeElement && document.activeElement.blur()); for (const c of on.type) await p.key(c, 0); }
        const seen = () => { const l = document.querySelector('.egg-layer'); return !!l && [...l.children].some(e => { const r = e.getBoundingClientRect(); return r.width && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; }) && l.dataset.egg; };
        const got = less ? (await sleep(700), await p.run(() => !!document.querySelector('.egg-layer'))) : await p.until(seen, [], 6000);
        const good = (less ? got === false : got === rule.id) && !p.errors.length;
        console.log((good ? 'PASS ' : 'FAIL ') + lang + ' ' + rule.id + (less ? ' (less motion)' : '') + ': ' + got + ' ' + (p.errors[0] || ''));
        if (!good) fails++;
        await p.close();
      } }));
    } finally { await b.close(); }
  }));
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.message); process.exit(1); });
"""


@unittest.skipUnless(shutil.which('node'), 'needs Node and Chrome')
class DemoEggsOnPage(unittest.TestCase):
    def test_every_rule_plays_and_stays_off_with_less_motion(self):
        with tempfile.TemporaryDirectory() as out:
            for lang in ('en', 'he'):
                make(lang, os.path.join(out, lang))
            r = subprocess.run(['node', '-', str(SKILL), out], input=EGGS_ON_PAGE, capture_output=True, text=True, encoding='utf-8', timeout=300)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(r.stdout.count('PASS '), 28, r.stdout)


class EasterEggsDoc(unittest.TestCase):
    def setUp(self):
        self.doc = (SKILL / 'references' / 'easter-eggs.md').read_text(encoding='utf-8')

    def assert_named(self, names):
        self.assertTrue(names)
        self.assertEqual([n for n in names if '`%s`' % n not in self.doc], [])

    def test_every_rule_key_is_documented(self):
        base = re.search(r'var BASE=\{(.*?)\};', ENGINE, re.S).group(1)
        base = re.sub(r"\[[^\]]*\]|'[^']*'", '0', base)
        self.assert_named(re.findall(r'(\w+):', base) + ['id', 'on', 'where'])

    def test_every_scene_is_documented(self):
        self.assert_named(scene_names())


if __name__ == '__main__':
    unittest.main()
