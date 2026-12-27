"""The choice of tests for a change (tests/pick.py) leaves nothing out."""
import contextlib, io, json, os, re, subprocess, sys, tempfile, time, unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pick  # noqa: E402

FILES = pick.names('ls-files', '-co', '--exclude-standard')


class Rules(unittest.TestCase):
    def test_every_test_is_known(self):
        found = {re.fullmatch(r'tests/test_(\w+)\.(py|js)', f).group(1) for f in FILES if f.startswith('tests/test_') and (pick.ROOT / f).exists()}
        self.assertEqual(found, set(pick.ALWAYS + pick.PYTHON + pick.NODE))

    def test_every_rule_fits_a_file(self):
        first = {next((r for r, _ in pick.RULES if re.match(r, f)), None) for f in FILES}
        self.assertEqual([r for r, _ in pick.RULES if r not in first], [], 'a rule that no file reaches')

    def test_a_test_that_names_a_script_runs_when_it_changes(self):
        scripts = [f for f in FILES if f.startswith(pick.SKILL + 'scripts/') or f.startswith('demo/') and f.count('/') == 1]
        for name in pick.PYTHON + pick.NODE:
            text = (pick.ROOT / 'tests' / f'test_{name}.{"py" if name in pick.PYTHON else "js"}').read_text('utf-8')
            for f in scripts:
                stem, full = Path(f).stem, Path(f).name
                if full in text or f.endswith('.py') and re.search(rf'\b(import|from)\b[^\n]*\b{stem}\b', text):
                    with self.subTest(test=name, file=f):
                        self.assertIn(name, pick.needs(f))

    def test_choices(self):
        s = pick.SKILL
        for paths, want in (([], []), (['README.md', s + 'SKILL.md'], []), (['something/new.txt'], list(pick.ALL)), (['.github/workflows/ci.yml'], list(pick.ALL)),
                            ([s + 'scripts/import_board.py'], ['scripts']), ([s + 'scripts/test_board.js'], ['page']), (['demo/database.js', 'README.md'], ['live_demo'])):
            self.assertEqual(pick.pick(paths), want, paths)
        self.assertIn('page', pick.pick([s + 'assets/src/css/10-base.css']))


class OnGitHub(unittest.TestCase):
    PR = {'number': 7, 'head': {'ref': 'fix/a&b', 'sha': 'new', 'repo': {'full_name': 'me/it'}}}

    def files(self, event, answers, name='pull_request', diff=('README.md',)):
        asked = []

        def api(path):
            asked.append(path)
            a = next((v for k, v in answers.items() if k in path), None)
            if a is None:
                raise OSError('no answer')
            return a
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'event.json')
            with open(path, 'w', encoding='utf-8') as f:
                json.dump(event, f)
            env = {'GITHUB_EVENT_PATH': path, 'GITHUB_EVENT_NAME': name, 'GITHUB_REPOSITORY': 'me/it'}
            with mock.patch.dict(os.environ, env), mock.patch.object(pick, 'api', api), mock.patch.object(pick, 'git', lambda *a: asked.append(a) or ''), \
                    mock.patch.object(pick, 'names', lambda *a: asked.append(a) or list(diff)), contextlib.redirect_stdout(io.StringIO()):
                return pick.on_github(), asked[-1], asked

    def test_from_the_last_commit_that_passed(self):
        run = {'head_sha': 'old', 'pull_requests': [{'number': 7}]}
        other = {'head_sha': 'no', 'pull_requests': [{'number': 8}]}
        files, last, asked = self.files({'pull_request': self.PR}, {'/runs': {'workflow_runs': [other, run]}})
        self.assertEqual((files, last[-2:]), (['README.md'], ('old', 'HEAD')))
        self.assertIn('branch=fix%2Fa%26b', asked[0])

    def test_everything_since_the_base_when_there_is_none(self):
        fork = {**self.PR, 'head': {**self.PR['head'], 'repo': {'full_name': 'you/it'}}}
        for pr, answers in ((self.PR, {'/runs': {'workflow_runs': []}}), (self.PR, {}), (fork, {'/runs': {'workflow_runs': [{'head_sha': 'x', 'pull_requests': [{'number': 7}]}]}})):
            self.assertEqual(self.files({'pull_request': pr}, answers)[1][-2:], ('HEAD^1', 'HEAD'))

    def test_after_a_merge(self):
        runs = {'workflow_runs': [{'head_sha': 'new', 'pull_requests': []}]}
        event = {'after': 'm', 'before': 'b'}
        self.assertEqual(self.files(event, {'/pulls': [{**self.PR, 'merged_at': 'x'}], '/runs': runs}, 'push')[1][-2:], ('new', 'HEAD'))
        self.assertEqual(self.files(event, {'/pulls': []}, 'push')[1][-2:], ('b', 'HEAD'))

    def test_by_hand_runs_everything(self):
        event = {}
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, 'e.json')
            Path(path).write_text(json.dumps(event), encoding='utf-8')
            with mock.patch.dict(os.environ, {'GITHUB_EVENT_PATH': path, 'GITHUB_EVENT_NAME': 'workflow_dispatch', 'GITHUB_REPOSITORY': 'me/it'}):
                self.assertIsNone(pick.on_github())


class Command(unittest.TestCase):
    def test_it_says_what_and_why(self):
        r = subprocess.run([sys.executable, str(pick.ROOT / 'tests' / 'pick.py'), '--all'], capture_output=True, text=True, encoding='utf-8')
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('page', r.stdout)


class Stuck(unittest.TestCase):
    def test_a_step_that_does_not_end_is_stopped_with_all_it_started(self):
        child = "import subprocess, sys, time; p = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(90)']); print('child', p.pid, flush=True); time.sleep(90)"
        start = time.time()
        code, text = pick.step_of([sys.executable, '-c', child], dict(os.environ), limit=5)
        self.assertEqual(code, 1)
        self.assertIn('FAIL stopped: not finished in 5 s', text)
        self.assertLess(time.time() - start, 40)
        pid = int(re.search(r'child (\d+)', text).group(1))
        if os.name == 'nt':
            alive = str(pid) in subprocess.run(['tasklist', '/FI', f'PID eq {pid}'], capture_output=True, text=True).stdout
        else:
            alive = subprocess.run(['ps', '-o', 'stat=', '-p', str(pid)], capture_output=True, text=True).stdout.strip()[:1] not in ('', 'Z')
        self.assertFalse(alive, 'the process it started is still there')

    def test_fewer_side_by_side_when_memory_is_short(self):
        self.assertEqual([pick.side_by_side(x) for x in (None, 16, 6, 2)], [4, 4, 3, 2])
        free = pick.free_memory()
        self.assertTrue(free is None or 0 < free < 4096, free)

    def test_a_step_that_ends_keeps_its_answer(self):
        self.assertEqual(pick.step_of([sys.executable, '-c', "print('hi'); raise SystemExit(3)"], dict(os.environ))[0], 3)


if __name__ == '__main__':
    unittest.main()
