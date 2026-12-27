"""Which tests a change needs, and a run of just those.

    py tests/pick.py                 what the changes that are not committed yet need
    py tests/pick.py --since main    what everything since that commit needs
    py tests/pick.py --run           run them side by side (add --all for every test)

RULES says what each file can change. The first rule that fits counts, and a file without a rule needs every test.
On GitHub (--ci) a change is counted from the last commit of the pull request that passed, not from its beginning.
"""
import argparse, json, os, re, signal, subprocess, sys, tempfile, time
from urllib.parse import quote
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SKILL = 'plugin/skills/shared-artifact-dashboard/'
ALWAYS = ('docs', 'repo_clean', 'size', 'pick')                 # three seconds together: they read every file
PYTHON = ('lang', 'needs', 'demo', 'scripts')                   # tests/test_<name>.py
NODE = ('writer_on_page', 'lang_on_page', 'live_demo')          # tests/test_<name>.js
PAGE = ('page',)                                                # test_board.js, on a board in each language
ALL = PYTHON + NODE + PAGE
IN_BROWSER = ('demo', 'needs') + NODE + PAGE

# Made by watching which files each test opens (27.12.26). tests/test_pick.py checks that a test which names a script is run for it.
RULES = [
    (r'(tests/pick\.py|\.github/workflows/ci\.yml|\.gitattributes)$', ALL),
    (r'plugin/\.claude-plugin/plugin\.json$', ALL),              # a new version number: once everything, before a release
    (SKILL + r'references/easter-eggs\.md$', ('demo',)),
    (r'(.*\.md|(plugin/)?LICENSE|\.gitignore|\.claude-plugin/.*|plugin/\.claude-plugin/icon\.png|demo/project/board\.en\.png|docs/releases/images/.*\.png|\.github/(?!workflows/ci).*)$', ()),
    (SKILL + r'metadata\.json$', ()),
    (r'plugin/evals/', ('scripts',)),
    (SKILL + r'assets/src/', ('lang', 'demo', 'scripts') + NODE + PAGE),
    (SKILL + r'assets/lang/', ALL),
    (SKILL + r'assets/eggs/', ('scripts',)),
    (SKILL + r'assets/sample-data/', ('needs', 'scripts', 'writer_on_page', 'lang_on_page') + PAGE),
    (SKILL + r'assets/board\.config\.example(\.he)?\.json$', ('lang', 'needs', 'scripts', 'writer_on_page', 'lang_on_page') + PAGE),
    (SKILL + r'scripts/(board_config|build_board)\.py$', ALL),
    (SKILL + r'scripts/board_write\.py$', ('lang', 'demo', 'scripts', 'writer_on_page', 'lang_on_page')),
    (SKILL + r'scripts/validate_data\.py$', ('demo', 'scripts')),
    (SKILL + r'scripts/(import_board|patch_util|verify_live)\.py$', ('scripts',)),
    (SKILL + r'scripts/board_browser\.js$', IN_BROWSER),
    (SKILL + r'scripts/test_board\.js$', PAGE),
    (SKILL + r'scripts/measure_layout\.js$', ()),                # a tool to look with; no test runs it
    (r'demo/make_demo\.py$', ('demo', 'scripts', 'live_demo')),
    (r'demo/project/', ('demo', 'scripts', 'live_demo')),
    (r'demo/', ('live_demo',)),
    (r'tests/test_(docs|repo_clean|size|pick)\.py$', ()),
    *[(rf'tests/test_{n}\.(py|js)$', (n,)) for n in PYTHON + NODE],
]


def needs(path):
    for rule, tests in RULES:
        if re.match(rule, path):
            return tests
    return ALL


def pick(paths):
    want = {t for p in paths for t in needs(p)}
    return [t for t in ALL if t in want]


def git(*args):
    return subprocess.run(['git', '-C', str(ROOT), *args], capture_output=True, check=True).stdout.decode('utf-8')


def names(*args):
    return [n for n in git(*args, '-z').split('\0') if n]


def changed(since):
    return sorted(set(names('diff', '--name-only', '--no-renames', since)) | set(names('ls-files', '-o', '--exclude-standard')))


# ---- GitHub ----

def api(path):
    return json.loads(subprocess.run(['gh', 'api', path], capture_output=True, check=True, timeout=60).stdout)


def last_green(event, repo):
    """The newest commit of this pull request that passed, or for a push to main the last one of the pull request that was merged.
    A run that passed covered every change up to it, so what differs from it is all that is left to test, a moved base included."""
    pr = event.get('pull_request')
    if not pr:
        merged = [p for p in api(f'repos/{repo}/commits/{event["after"]}/pulls') if p.get('merged_at')]
        if not merged:
            return None
        pr = merged[0]
    if (pr['head'].get('repo') or {}).get('full_name') != repo:
        return None                                             # from a fork: everything since its base
    runs = api(f'repos/{repo}/actions/workflows/ci.yml/runs?event=pull_request&status=success&per_page=30&branch={quote(pr["head"]["ref"], safe="")}')['workflow_runs']
    return next((r['head_sha'] for r in runs if any(p['number'] == pr['number'] for p in r['pull_requests']) or r['head_sha'] == pr['head']['sha']), None)


def on_github():
    """the files to test for; None when that cannot be told, and then everything runs"""
    with open(os.environ['GITHUB_EVENT_PATH'], encoding='utf-8') as f:
        event = json.load(f)
    if os.environ['GITHUB_EVENT_NAME'] == 'workflow_dispatch':
        return None
    try:
        green = last_green(event, os.environ['GITHUB_REPOSITORY'])
        if green:
            git('fetch', '--quiet', '--no-tags', '--depth=1', 'origin', green)
            print('since the last commit that passed:', green)
            return names('diff', '--name-only', '--no-renames', green, 'HEAD')
    except Exception as e:  # noqa: BLE001 - no answer from GitHub is no reason to test less
        print('the last commit that passed was not found:', type(e).__name__)
    base = 'HEAD^1' if event.get('pull_request') else event.get('before', '')
    try:
        print('since', base)
        return names('diff', '--name-only', '--no-renames', base, 'HEAD')
    except subprocess.CalledProcessError:
        return None


# ---- running ----

def commands(tests, folder):
    node, py = 'node', sys.executable
    out = [('docs and sizes', [[py, '-m', 'unittest', *[f'tests/test_{n}.py' for n in ALWAYS]]])]
    out += [(n, [[py, '-m', 'unittest', f'tests/test_{n}.py']]) for n in PYTHON if n in tests]
    out += [(n, [[node, f'tests/test_{n}.js']]) for n in NODE if n in tests]
    if 'page' in tests:
        for lang, config in (('English', 'board.config.example.json'), ('Hebrew', 'board.config.example.he.json')):
            built = os.path.join(folder, lang + '.html')
            out.append((f'page, {lang}', [[py, SKILL + 'scripts/build_board.py', SKILL + 'assets/' + config, built], [node, SKILL + 'scripts/test_board.js', built]]))
    return out


LIMIT = 600  # seconds for one step: far more than any of them needs, so what reaches it is stuck


def stop(p):
    """ends a process and all it started: a browser left behind slows the computer and every later run"""
    if os.name == 'nt':
        subprocess.run(['taskkill', '/PID', str(p.pid), '/T', '/F'], capture_output=True)
    else:
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    p.wait()


def step_of(command, env, limit=LIMIT):
    """(exit code, output); a step that does not end by itself is stopped, and what it said until then is kept"""
    with tempfile.TemporaryFile() as out:
        p = subprocess.Popen(command, cwd=ROOT, env=env, stdin=subprocess.DEVNULL, stdout=out, stderr=subprocess.STDOUT, start_new_session=os.name != 'nt')
        RUNNING.add(p)
        try:
            code, more = p.wait(limit), ''
        except subprocess.TimeoutExpired:
            stop(p)
            code, more = 1, f'\nFAIL stopped: not finished in {limit} s'
        finally:
            RUNNING.discard(p)
        out.seek(0)
        return code, out.read().decode('utf-8', 'replace') + more


RUNNING = set()


def free_memory():
    """in GiB; None when this system does not say"""
    try:
        if os.name == 'nt':
            import ctypes
            state = (ctypes.c_ulonglong * 8)()
            ctypes.cast(state, ctypes.POINTER(ctypes.c_ulong))[0] = ctypes.sizeof(state)
            return state[2] / 2 ** 30 if ctypes.windll.kernel32.GlobalMemoryStatusEx(state) else None
        return int(re.search(r'MemAvailable:\s+(\d+)', Path('/proc/meminfo').read_text()).group(1)) / 2 ** 20
    except (OSError, AttributeError):
        return None


def side_by_side(free):
    """how many groups at once: each browser takes about 1 GiB, and without room for them everything together is slower than one after the other"""
    return 4 if free is None or free >= 8 else 3 if free >= 5 else 2


def run(tests, jobs=0):
    from concurrent.futures import ThreadPoolExecutor
    env, bad = {**os.environ, 'PYTHON': sys.executable, 'PYTHONUTF8': '1'}, []

    def one(job):
        name, steps = job
        start = time.time()
        for step in steps:
            code, text = step_of(step, env)
            if code:
                break
        text = text.splitlines()
        print(f'{"FAILED" if code else "passed"}  {name}  {time.time() - start:.0f} s', flush=True)
        if code:
            bad.append(name)
            print('\n'.join([x for x in text if x.startswith('FAIL')] or text[-30:]), flush=True)

    with tempfile.TemporaryDirectory() as folder, ThreadPoolExecutor(jobs or side_by_side(free_memory())) as pool:
        try:
            list(pool.map(one, sorted(commands(tests, folder), key=lambda j: not j[0].startswith('page'))))   # the longest first
        except KeyboardInterrupt:
            pool.shutdown(wait=False, cancel_futures=True)
            for p in list(RUNNING):
                stop(p)
            raise
    return 1 if bad else 0


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--since', default='HEAD')
    p.add_argument('--run', action='store_true')
    p.add_argument('--all', action='store_true')
    p.add_argument('--jobs', type=int, default=0, help='groups at the same time; without it, by the free memory')
    p.add_argument('--ci', action='store_true', help='on GitHub: write the choice for the other jobs')
    a = p.parse_args()
    sys.stdout.reconfigure(encoding='utf-8')
    files = on_github() if a.ci else None if a.all else changed(a.since)
    tests = list(ALL) if files is None else pick(files)
    for f in files or []:
        print(f'{f}: {" ".join(needs(f)) or "-"}')
    print('always:', ' '.join(ALWAYS), '| for this change:', ' '.join(tests) or 'nothing more')
    if a.ci:
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as f:
            f.write(f'python={" ".join(f"tests/test_{n}.py" for n in PYTHON if n in tests)}\nnode={" ".join(n for n in NODE if n in tests)}\npage={"yes" if "page" in tests else ""}\n')
    return run(tests, a.jobs) if a.run else 0


if __name__ == '__main__':
    sys.exit(main())
