"""A missing or old tool gives one line that says what is missing and what to do, not a stack trace."""
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / 'plugin' / 'skills' / 'shared-artifact-dashboard' / 'scripts'


def run(*command, **env):
    r = subprocess.run(command, capture_output=True, text=True, encoding='utf-8', env={**os.environ, **env}, timeout=60)
    return r.returncode, [line for line in (r.stdout + r.stderr).split('\n') if line.strip()]


class Needs(unittest.TestCase):
    def one_line(self, result, *words):
        code, lines = result
        self.assertEqual((code, len(lines)), (1, 1), lines)
        for word in words:
            self.assertIn(word, lines[0])

    def test_old_python(self):
        code = "import sys; sys.path.insert(0, sys.argv[1]); sys.version_info = (3, 8, 0, 'final', 0); import board_config"
        self.one_line(run(sys.executable, '-c', code, str(SCRIPTS)), 'Python 3.9', 'this is 3.8', 'install')

    @unittest.skipUnless(shutil.which('node'), 'needs Node')
    def test_old_node(self):
        code = 'delete globalThis.WebSocket; require(process.argv[1])'
        self.one_line(run('node', '-e', code, str(SCRIPTS / 'board_browser.js')), 'Node 22', 'install')

    @unittest.skipUnless(shutil.which('node'), 'needs Node')
    def test_no_chrome(self):
        code = "require('fs').existsSync = () => false; require(process.argv[1]).launch('board.html', {})"
        self.one_line(run('node', '-e', code, str(SCRIPTS / 'board_browser.js')), 'Chrome', 'CHROME=')

    @unittest.skipUnless(shutil.which('node'), 'needs Node')
    def test_no_python_for_the_page_tests(self):
        for name in ('test_writer_on_page.js', 'test_lang_on_page.js'):
            with self.subTest(name), tempfile.TemporaryDirectory() as d:
                self.one_line(run('node', str(ROOT / 'tests' / name), PYTHON='no-such-python', TEMP=d, TMP=d, TMPDIR=d), 'no-such-python', 'PYTHON=')
                self.assertEqual(os.listdir(d), [], 'it left its folder behind')


STUCK = r"""
const [helper, page] = process.argv.slice(1), { launch } = require(helper);
(async () => {
  const b = await launch(page, {}, { limit: 8000 }), said = async f => { const start = Date.now(); try { await f(); return 'nothing'; } catch (e) { return e.message + (Date.now() - start > 20000 ? ' LATE' : ''); } };
  const p = await b.open({}), q = await b.open({});
  console.log(await said(() => p.run(() => new Promise(() => {}))));
  console.log(await said(() => Promise.all([q.run(() => new Promise(() => {})), q.send('Page.crash').catch(() => {})])));
  await b.close(); console.log(await said(() => p.run(() => 1)));
})();
"""


@unittest.skipUnless(shutil.which('node'), 'needs Node and Chrome')
class Stuck(unittest.TestCase):
    def test_a_browser_that_does_not_answer_is_an_error_and_not_a_wait(self):
        with tempfile.TemporaryDirectory() as d:
            page = Path(d, 'page.html')
            page.write_text('<div id="items"></div>', encoding='utf-8')
            code, lines = run('node', '-e', STUCK, str(SCRIPTS / 'board_browser.js'), str(page))
        self.assertEqual((code, len(lines)), (0, 3), lines)
        late = 'no answer from the browser in 8 s: Runtime.evaluate'
        # Chrome on Linux says nothing about a page that crashed (watched for 20 s, 28.12.26), so there the time limit is what ends the wait
        crashed = 'the page crashed' if os.name == 'nt' else f'the page crashed|{late}'
        for line, words in zip(lines, (late, crashed, 'closed')):
            self.assertRegex(line, words)
            self.assertNotIn('LATE', line)


if __name__ == '__main__':
    unittest.main()
