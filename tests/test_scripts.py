"""Tests of the Python scripts.   py -m unittest discover -s tests"""
import contextlib, copy, datetime as dt, io, json, os, re, shutil, subprocess, sys, tempfile, time, unittest
from pathlib import Path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKILL = os.path.join(ROOT, 'plugin', 'skills', 'shared-artifact-dashboard')
SCRIPTS = os.path.join(SKILL, 'scripts')
CONFIG = os.path.join(SKILL, 'assets', 'board.config.example.json')
CONFIG_HE = os.path.join(SKILL, 'assets', 'board.config.example.he.json')
sys.path.insert(0, SCRIPTS)
import board_config, board_write, build_board, patch_util, validate_data  # noqa: E402

NOW = dt.datetime(2026, 3, 1, 10, 20, 30, 123000, dt.timezone.utc)


def docs(col, version=4):
    d = board_config.load_docs(os.path.join(SKILL, 'assets', 'sample-data', col))
    for x in d.values():
        x.update(version=version, updatedAt='2026-01-10T09:00:01.5Z')
    return d


class Write(unittest.TestCase):
    config, updated, details = CONFIG, 'Updated', 'Status: To do → In review · Branch: - → fix/login #7'
    claimed, taken_over = ('Taken', 'Status: To do → In progress · With Claude: No → Yes'), ('Taken over', 'Owner: Omer → Dana')
    blocked, waits = 'Blocked by: - → PRJ-2, PRJ-3', 'To do (Blocked by PRJ-2)'
    listed = ['PRJ-1 | To do | High | Dana | - | Login button does nothing on slow networks',
              'PRJ-4 | To do | Medium | Omer | 2026-03-02 | Decide the scope of version 1.1']

    def setUp(self):
        self.cfg = board_config.load_config(self.config)
        self.items, self.log, self.rel = docs('items'), docs('log', 1), docs('releases')

    def plan(self, *changes, **kw):
        self.p = board_write.Planner(self.cfg, self.items, self.log, self.rel, NOW, **kw)
        return self.p.plan({'changes': list(changes)})

    def refused(self, text, *changes, **kw):
        with self.assertRaises(board_write.Bad) as e:
            self.plan(*changes, **kw)
        self.assertIn(text, str(e.exception))

    def test_update(self):
        up, log = self.plan({'key': 'PRJ-1', 'set': {'status': 'fixed', 'branch': 'fix/login #7'}})['ops']
        self.assertEqual(up, {'op': 'update', 'path': 'items/s1', 'ifVersion': 4,
                              'data': {'status': 'fixed', 'branch': 'fix/login #7', 'updatedAt': '2026-03-01T10:20:30.123Z'}})
        d = log['data']
        self.assertEqual((d['at'], d['key'], d['itemId'], d['who'], d['action']), ('2026-03-01T10:20:30.123Z', 'PRJ-1', 's1', 'Claude', self.updated))
        self.assertEqual(d['details'], self.details)

    def test_document_from_the_future_stays_in_order(self):
        self.items['s1']['data']['updatedAt'] = '2026-03-01T10:40:00.000Z'
        up, log = self.plan({'key': 'PRJ-1', 'set': {'sev': 1}})['ops']
        self.assertEqual(up['data']['updatedAt'], '2026-03-01T10:40:00.001Z')
        self.assertEqual(log['data']['at'], '2026-03-01T10:20:30.123Z')
        self.assertTrue(self.p.warn)

    def test_text_is_appended_never_replaced(self):
        self.items['s1']['data']['note'] = 'written by a person'
        self.refused('append', {'key': 'PRJ-1', 'set': {'note': 'x'}})
        up = self.plan({'key': 'PRJ-1', 'append': {'note': 'more'}})['ops'][0]
        self.assertEqual(up['data']['note'], 'written by a person\nmore')

    def test_done_when_guards_the_review(self):
        t = self.items['s1']['data']
        move = lambda to, **text: {'key': 'PRJ-1', 'set': {'status': to}, **({'append': text} if text else {})}  # noqa: E731
        self.assertNotIn('proof', self.plan(move('fixed'))['ops'][0]['data'])  # a task without "done when": as before
        t['accept'] = 'the test passes'
        self.refused('"proof"', move('fixed'))
        self.refused('"proof"', move('fixed', note='done'))
        self.refused('nothing to append', move('fixed', proof='  '))
        self.assertEqual(self.plan(move('fixed', proof='ran it: passes'))['ops'][0]['data']['proof'], 'ran it: passes')
        t.pop('accept')
        self.refused('"proof"', {'key': 'PRJ-1', 'set': {'status': 'fixed', 'accept': 'x'}})
        t.update(accept='the test passes', status='fixed', proof='round one', back='first')
        self.refused('"back"', move('doing'))
        self.assertEqual(self.plan(move('doing', back='fails on\na phone'))['ops'][0]['data']['back'], 'first\nfails on a phone')
        self.assertEqual(self.plan(move('closed'))['ops'][0]['data']['status'], 'closed')
        t['status'] = 'doing'
        self.refused('"proof"', move('fixed'))  # what was checked last time does not count
        self.assertIn('(', self.p.open_tasks()[0].split(' | ')[1])

    def test_files_and_labels_are_added(self):
        a, b = ({'id': c * 32, 'name': c, 'type': 'image/png'} for c in 'ab')
        self.items['s1']['data']['files'] = [a]
        self.assertEqual(self.plan({'key': 'PRJ-1', 'append': {'files': [b]}})['ops'][0]['data']['files'], [a, b])

    def test_create(self):
        self.log['l9'] = {'data': {'key': 'PRJ-12'}, 'version': 1, 'updatedAt': ''}  # a deleted task: its number is never used again
        ops = self.plan({'create': {'title': 'A'}}, {'create': {'title': 'B', 'type': 'bug', 'release': ''}})['ops']
        self.assertEqual([o['data']['num'] for o in ops[::2]], [13, 14])
        self.assertEqual((ops[0]['data']['release'], ops[2]['data']['release']), ('1.0', ''))
        self.assertTrue(all('ifVersion' not in o for o in ops) and len({o['path'] for o in ops}) == 4)
        self.assertEqual(ops[1]['data']['key'], 'PRJ-13')

    def test_refusals(self):
        k = 'PRJ-1'
        for text, ch in [
            ('not one of', {'key': k, 'set': {'status': 'done'}}), ('not one of', {'key': k, 'set': {'owner': 'someone'}}),
            ('must be a number', {'key': k, 'set': {'sev': '2'}}), ('must be a number', {'key': k, 'set': {'sev': True}}),
            ('cannot be written', {'key': k, 'set': {'rank': 1}}), ('cannot be written', {'key': k, 'set': {'updatedAt': '2026-01-01T00:00:00Z'}}),
            ('cannot be written', {'key': k, 'set': {'num': 3}}), ('does not exist', {'key': k, 'set': {'release': '9.9'}}),
            ('YYYY-MM-DD', {'key': k, 'set': {'due': '1/2/26'}}), ('archive', {'key': k, 'set': {'archived': True}}),
            ('no such task', {'key': 'PRJ-99', 'set': {'sev': 1}}), ('nothing changes', {'key': k, 'set': {'sev': 2}}),
            ('either', {'delete': k}), ('title', {'create': {'desc': 'x'}}), ('empty title', {'create': {'title': ' '}}),
            ('32-character', {'key': k, 'append': {'files': [{'id': 'x'}]}}),
        ]:
            with self.subTest(ch):
                self.refused(text, ch)
        self.refused('twice', {'key': k, 'set': {'sev': 1}}, {'key': k, 'set': {'sev': 3}})
        self.refused('split', *[{'create': {'title': str(n)}} for n in range(26)])
        self.assertTrue(self.plan({'key': k, 'set': {'archived': True}}, allow_archive=True))

    def test_tasks_of_another_project_are_not_touched(self):
        self.items['x'] = {'data': {'project': 'other', 'num': 70}, 'version': 1, 'updatedAt': ''}
        self.refused('no such task', {'key': 'PRJ-70', 'set': {'sev': 1}})
        self.assertEqual(self.plan({'create': {'title': 'A'}})['ops'][0]['data']['num'], 6)

    def test_claim(self):
        up, log = self.plan({'claim': 'PRJ-1', 'owner': 'dana'})['ops']
        self.assertEqual(up, {'op': 'update', 'path': 'items/s1', 'ifVersion': 4, 'data': {'status': 'doing', 'agent': True, 'updatedAt': '2026-03-01T10:20:30.123Z'}})
        self.assertEqual((log['data']['action'], log['data']['details'], log['data']['itemId']), (*self.claimed, 's1'))
        for nobody in ('none', '', None):
            self.items['s1']['data'].update(owner=nobody, status='approved')
            self.assertEqual(self.plan({'claim': 'PRJ-1', 'owner': 'omer', 'takeover': False})['ops'][0]['data']['owner'], 'omer')

    def test_claim_is_refused(self):
        def one(text, status='new', owner='none', archived=False, **more):
            self.items['s1']['data'].update(status=status, owner=owner, archived=archived)
            ch = {'claim': 'PRJ-1', 'owner': 'dana', **more}
            with self.subTest(text, status=status, owner=owner, **more):
                self.refused(text, ch)
        one('already in progress', 'doing', 'omer')
        one('already in progress', 'doing', 'dana')  # another session of the same person
        one('already in progress', 'doing')
        one('belongs to omer', owner='omer')
        for more in ({}, {'takeover': True}):  # takeover never opens what is finished or waits for a person
            one('waits for review', 'fixed', 'dana', **more)
            one('is finished', 'closed', **more)
            one('is finished', 'wont', **more)
            one('in the archive', archived=True, **more)
        for text, ch in [
            ('name a person', {'claim': 'PRJ-1'}), ('name a person', {'claim': 'PRJ-1', 'owner': 'none'}), ('name a person', {'claim': 'PRJ-1', 'owner': 'someone'}),
            ('name a person', {'claim': 'PRJ-1', 'owner': ['dana']}), ('true or false', {'claim': 'PRJ-1', 'owner': 'dana', 'takeover': 'yes'}),
            ('no such task', {'claim': 'PRJ-99', 'owner': 'dana'}), ('takes only', {'claim': 'PRJ-1', 'owner': 'dana', 'set': {'sev': 1}}),
            ('either', {'key': 'PRJ-1', 'set': {'sev': 1}, 'takeover': True}),
        ]:
            with self.subTest(ch):
                self.refused(text, ch)
        self.items['s1']['data'].update(status='new', archived=False)
        self.refused('twice', {'claim': 'PRJ-1', 'owner': 'dana'}, {'key': 'PRJ-1', 'set': {'sev': 1}})

    def test_the_page_has_the_same_limits(self):
        js = Path(SKILL, 'assets/src/js/35-rows.js').read_text(encoding='utf-8')
        page = {k: int(v) for k, v in re.findall(r'(\w+):(\d+)', re.search(r'LIM=\{([^}]*)\}', js)[1])}
        src = Path(SCRIPTS, 'board_write.py').read_text(encoding='utf-8')
        script = {k: int(v) for k, v in re.findall(r"'(\w+)': (\d+)", re.search(r'LIMITS = \{([^}]*)\}', src)[1])}
        self.assertEqual({k: page[k] for k in script}, script)
        self.assertIn(f"<= {page['label']} and", src)
        self.assertIn(f"<= {page['means']} for", src)

    def test_takeover(self):
        take = {'claim': 'PRJ-2', 'owner': 'dana', 'takeover': True}
        up, log = self.plan(take)['ops']  # in progress, by someone else
        self.assertEqual((up['data']['owner'], up['ifVersion'], 'status' in up['data']), ('dana', 4, False))
        self.assertEqual((log['data']['action'], log['data']['details'].split(' · ')[0]), self.taken_over)
        self.items['s2']['data'].update(owner='dana', agent=True)  # a session of the same person that died: nothing changes but the time, and the log says so
        up, log = self.plan(take)['ops']
        self.assertEqual((list(up['data']), log['data']['action']), (['updatedAt'], self.taken_over[0]))
        self.items['s2']['data'].update(owner='omer', status='new')
        self.assertEqual(self.plan(take)['ops'][0]['data']['status'], 'doing')
        self.items['s2']['data']['owner'] = 'none'  # free anyway: an ordinary claim
        self.assertEqual(self.plan(take)['ops'][1]['data']['action'], self.claimed[0])

    def test_two_sessions_claim_from_the_same_read(self):
        self.items['s1']['data']['owner'] = 'none'
        first, second = (self.plan({'claim': 'PRJ-1', 'owner': o})['ops'][0] for o in ('dana', 'omer'))

        def write(op):  # what the database does with ifVersion
            d = self.items['s1']
            if d['version'] != op['ifVersion']:
                return False
            d['data'].update(op['data'])
            d['version'] += 1
            return True
        self.assertEqual((write(first), write(second)), (True, False))
        self.refused('already in progress', {'claim': 'PRJ-1', 'owner': 'omer'})  # the second one reads again
        self.assertEqual(self.items['s1']['data']['owner'], 'dana')

    def rows(self, *a, **kw):
        return board_write.Planner(self.cfg, self.items, {}, {}, NOW).open_tasks(*a, **kw)

    def test_list(self):
        self.items['s4']['data']['due'] = '2026-03-02'
        both = self.rows()
        self.assertEqual([r.split(' | ')[0] for r in both], ['PRJ-1', 'PRJ-4', 'PRJ-2', 'PRJ-3'])  # severity, then due date; PRJ-5 is done
        self.assertEqual(both[:2], self.listed)
        self.assertEqual([r[:5] for r in self.rows('omer')], ['PRJ-4', 'PRJ-2'])
        self.assertEqual(self.rows(free=True), [])
        self.items['s1']['data'].update(owner='none', title='two\nlines  | here')
        self.items['s2']['data']['owner'] = 'none'  # in progress: not free, whoever has it
        self.assertEqual([r[:5] for r in self.rows(free=True)], ['PRJ-1'])
        self.assertTrue(self.rows(free=True)[0].endswith('| two lines | here'))
        self.assertEqual([r[:5] for r in self.rows('omer', free=True)], ['PRJ-1', 'PRJ-4'])  # nobody's, or already theirs
        self.assertEqual([r[:5] for r in self.rows('none')], ['PRJ-1', 'PRJ-2'])
        self.items['s1']['data']['archived'] = True
        self.items['x'] = {'data': {'project': 'other', 'num': 70, 'status': 'new', 'title': 'x'}, 'version': 1, 'updatedAt': ''}
        self.assertEqual(self.rows(free=True), [])
        with self.assertRaises(board_write.Bad):
            self.rows('someone')

    def test_everything_free_can_be_claimed(self):
        """list --owner X --free and claim are the same rule"""
        for status in board_config.enums(self.cfg)['status']:
            for owner in ('none', 'dana', 'omer'):
                self.items['s1']['data'].update(status=status, owner=owner)
                free = any(r.startswith('PRJ-1 ') for r in self.rows('dana', free=True))
                with self.subTest(status=status, owner=owner):
                    if free:
                        self.assertTrue(self.plan({'claim': 'PRJ-1', 'owner': 'dana'}))
                    else:
                        self.refused('PRJ-1', {'claim': 'PRJ-1', 'owner': 'dana'})

    def test_blocked_by(self):
        up, log = self.plan({'key': 'PRJ-1', 'set': {'blockedBy': ['PRJ-2', 'PRJ-3', 'PRJ-2']}})['ops']
        self.assertEqual(up['data']['blockedBy'], ['s2', 's3'])  # ids: a number can change
        self.assertEqual(log['data']['details'], self.blocked)
        self.items['s1']['data']['blockedBy'] = ['s2', 'gone']
        self.assertEqual(self.plan({'key': 'PRJ-1', 'append': {'blockedBy': ['PRJ-3', 'PRJ-2']}})['ops'][0]['data']['blockedBy'], ['s2', 'gone', 's3'])
        self.assertEqual(self.plan({'key': 'PRJ-1', 'set': {'blockedBy': []}})['ops'][0]['data']['blockedBy'], [])
        self.refused('nothing changes', {'key': 'PRJ-1', 'append': {'blockedBy': ['PRJ-2']}})
        self.assertEqual(self.plan({'create': {'title': 'A', 'blockedBy': ['PRJ-1']}})['ops'][0]['data']['blockedBy'], ['s1'])
        self.assertNotIn('blockedBy', self.plan({'create': {'title': 'A'}})['ops'][0]['data'])

    def test_blocked_by_is_refused(self):
        self.items['x'] = {'data': {'project': 'other', 'num': 70}, 'version': 1, 'updatedAt': ''}
        on = lambda key, *keys: {'key': key, 'set': {'blockedBy': list(keys)}}  # noqa: E731
        for text, *ch in [('no such task', on('PRJ-1', 'PRJ-99')), ('no such task', on('PRJ-1', 'PRJ-70')), ('no such task', on('PRJ-1', 's2')),
                          ('waits for itself', on('PRJ-1', 'PRJ-1')), ('list of keys', {'key': 'PRJ-1', 'set': {'blockedBy': 'PRJ-2'}}),
                          ('list of keys', {'key': 'PRJ-1', 'append': {'blockedBy': [2]}}), ('no such task', {'create': {'title': 'A', 'blockedBy': ['PRJ-6']}}),
                          ('waits for itself', on('PRJ-1', 'PRJ-2'), on('PRJ-2', 'PRJ-1'))]:  # a loop made inside one request
            with self.subTest(ch):
                self.refused(text, *ch)
        self.items['s2']['data']['blockedBy'] = ['s3']
        self.items['s3']['data']['blockedBy'] = ['s1']
        self.refused('waits for itself', on('PRJ-1', 'PRJ-2'))
        self.items['s1']['data']['blockedBy'] = ['s2', 's4']  # two people closed a loop at the same moment: it can still be opened
        self.assertEqual(self.plan(on('PRJ-1', 'PRJ-2'))['ops'][0]['data']['blockedBy'], ['s2'])
        self.assertTrue(self.plan(on('PRJ-1'), on('PRJ-2', 'PRJ-1')))

    def test_blocked_tasks_are_not_free(self):
        self.items['s1']['data'].update(owner='none', blockedBy=['s2'])
        claim = {'claim': 'PRJ-1', 'owner': 'dana'}
        self.assertEqual(self.rows(free=True), [])
        self.assertIn(self.waits, next(r for r in self.rows() if r.startswith('PRJ-1 ')))
        self.assertTrue(self.plan(claim))  # allowed: the person may know better
        self.assertIn('PRJ-2', ' '.join(self.p.warn))
        done = [('s2', {'status': 'closed'}), ('s2', {'status': 'wont'}), ('s2', {'archived': True}), ('s2', {'project': 'other'}), ('s1', {'blockedBy': ['gone']}), ('s1', {'blockedBy': None}),
                ('s1', {'blockedBy': 'PRJ-2'}), ('s1', {'blockedBy': 5}), ('s1', {'blockedBy': [{}]})]  # written by hand, not a list of ids: ignored, as on the page
        for i, change in done:  # worked out from what the other task is now, never stored
            keep = copy.deepcopy(self.items)
            self.items[i]['data'].update(change)
            with self.subTest(change):
                self.assertEqual([r[:5] for r in self.rows(free=True)], ['PRJ-1'])
                self.plan(claim)
                self.assertEqual(self.p.warn, [])
            self.items = keep

    def test_open_means_the_same_as_on_the_page(self):
        page = board_config.re.search(r'var OPEN=\{(.*?)\}', board_config.read_source()).group(1)
        self.assertEqual({x.split(':')[0] for x in page.split(',')}, set(board_write.OPEN))

    def test_verify(self):
        plan = self.plan({'key': 'PRJ-1', 'set': {'sev': 1}}, {'create': {'title': 'A'}})
        items, log = copy.deepcopy(self.items), copy.deepcopy(self.log)
        for o in plan['ops']:
            col, i = o['path'].split('/')
            t = {'items': items, 'log': log}[col]
            t[i] = {'data': {**(t[i]['data'] if i in t else {}), **o['data']}, 'version': o.get('ifVersion', 0) + 1, 'updatedAt': '2026-03-01T10:20:40.5Z'}
        self.assertEqual(board_write.verify(plan, items, log, 'PRJ'), (['PRJ-1', 'PRJ-6'], []))
        for at, text in [('2026-03-01T10:15:00Z', 'later than the server'), ('2026-03-01T11:20:00Z', 'after it was planned')]:
            late = copy.deepcopy(items)
            late['s1']['updatedAt'] = at
            self.assertIn(text, board_write.verify(plan, late, log, 'PRJ')[1][0])
        items['s1']['data']['sev'] = 4
        items['s2']['data'].update(num=6, project='main')
        bad = board_write.verify(plan, items, {}, 'PRJ')[1]
        self.assertEqual(len(bad), 4)  # wrong value, a number used twice, two missing log entries
        self.assertIn('open board', ' '.join(bad))
        # an open board gave the new task another number: that is the new key, not a mismatch
        items['s1']['data']['sev'], made = 1, next(o['path'][6:] for o in plan['ops'] if o['op'] == 'set' and o['path'].startswith('items/'))
        items[made]['data'].update(num=7, updatedAt='2026-03-01T10:21:00.000Z')
        items[made]['version'] = 2
        self.assertEqual(board_write.verify(plan, items, log, 'PRJ'), (['PRJ-1', 'PRJ-7'], []))


class WriteHebrew(Write):
    """everything above again, on a board in Hebrew"""
    config, updated, details = CONFIG_HE, 'עודכן', 'סטטוס: לטיפול ← לבדיקה · ענף: - ← fix/login #7'
    claimed, taken_over = ('נלקח לעבודה', 'סטטוס: לטיפול ← בעבודה · עם קלוד: לא ← כן'), ('נלקח מחדש', 'אחראי: עומר ← דנה')
    blocked, waits = 'חסום על ידי: - ← PRJ-2, PRJ-3', 'לטיפול (חסום על ידי PRJ-2)'
    listed = ['PRJ-1 | לטיפול | גבוה | דנה | - | Login button does nothing on slow networks',
              'PRJ-4 | לטיפול | בינוני | עומר | 02/03/26 | Decide the scope of version 1.1']


class Cli(unittest.TestCase):
    """the whole path, with files in the form db_list saves"""

    def run_it(self, *a):
        return subprocess.run([sys.executable, os.path.join(SCRIPTS, 'board_write.py'), *a], capture_output=True, text=True, encoding='utf-8')

    def test_plan_and_stale_dump(self):
        with tempfile.TemporaryDirectory() as d:
            f = {}
            for col in ('items', 'log', 'releases'):
                f[col] = os.path.join(d, col + '.jsonl')
                with open(f[col], 'w', encoding='utf-8') as h:
                    h.write('{"count": 1, "nextCursor": ""}\n<untrusted-document-1>\n')
                    for i, x in docs(col).items():
                        h.write(json.dumps({'id': i, **x}, ensure_ascii=False) + '\n')
            req, out = os.path.join(d, 'r.json'), os.path.join(d, 'plan.json')
            with open(req, 'w', encoding='utf-8') as h:
                json.dump({'changes': [{'key': 'PRJ-2', 'append': {'note': 'שורה'}}]}, h)
            args = ['plan', '--config', CONFIG, '--request', req, '--items', f['items'], '--log', f['log'], '--releases', f['releases'], '--out', out]
            r = self.run_it(*args)
            self.assertEqual(r.returncode, 0, r.stderr)
            with open(out, encoding='utf-8') as h:
                plan = json.load(h)
            gap = dt.datetime.now(dt.timezone.utc) - board_write.parse(plan['ops'][0]['data']['updatedAt'])
            self.assertTrue(0 <= gap.total_seconds() < 20)
            self.assertRegex(plan['idempotencyKey'], r'^[A-Za-z0-9_-]{16,128}$')
            v = ['verify', '--config', CONFIG, '--plan', out, '--items', f['items'], '--log', f['log']]
            self.assertIn('older than the plan', self.run_it(*v).stderr)
            os.remove(out)
            os.utime(f['log'], (time.time() - 3600,) * 2)
            r = self.run_it(*args)
            self.assertTrue(r.returncode and 'read it again' in r.stderr and not os.path.exists(out))
            r = self.run_it(*args, '--max-age', '90')
            self.assertEqual(r.returncode, 0, r.stderr)
            with open(req, 'w', encoding='utf-8') as h:
                json.dump({'changes': [{'key': 'PRJ-2', 'set': {'archived': True}}]}, h)
            os.remove(out)
            codes = [bool(self.run_it(*args, '--max-age', '90', *more).returncode) for more in ([], ['--allow-archive'])]
            self.assertEqual((codes, os.path.exists(out)), ([True, False], True))


    def test_list(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'items.jsonl')
            with open(p, 'w', encoding='utf-8') as h:
                h.write('\n'.join(json.dumps({'id': i, **x}) for i, x in docs('items').items()))
            args = ['list', '--config', CONFIG, '--items', p]
            r = self.run_it(*args, '--owner', 'dana')
            self.assertEqual((r.returncode, [x[:5] for x in r.stdout.splitlines()]), (0, ['PRJ-1', 'PRJ-3', '2 ope']), r.stderr)
            self.assertEqual(self.run_it(*args, '--free').stdout.strip(), '0 open tasks')
            self.assertIn('REFUSED', self.run_it(*args, '--owner', 'x').stderr)
            self.assertIn('only', self.run_it('verify', '--config', CONFIG, '--items', p, '--log', p, '--plan', p, '--free').stderr)
            self.assertEqual(os.listdir(d), ['items.jsonl'])  # it writes nothing
            os.utime(p, (time.time() - 3600,) * 2)
            self.assertIn('read it again', self.run_it(*args).stderr)


class FindBoard(unittest.TestCase):
    """.claude/board.json: a session in the repository finds the board by itself"""

    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.root = os.path.realpath(t.name)
        self.repo = os.path.join(self.root, 'repo')
        self.deep = os.path.join(self.repo, 'src', 'deep')
        for d in (self.deep, os.path.join(self.repo, '.git'), os.path.join(self.repo, '.claude')):
            os.makedirs(d)
        with open(CONFIG, encoding='utf-8') as f:
            self.good = f.read()
        self.put('repo/boards/board.config.json', self.good)
        self.link = {'url': 'https://claude.ai/artifact/x', 'config': 'boards/board.config.json'}

    def put(self, name, text, encoding='utf-8'):
        p = os.path.join(self.root, name)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'w', encoding=encoding) as f:
            f.write(text if isinstance(text, str) else json.dumps(text))
        return p

    def verify(self, cwd, *more):
        """verify on an empty plan: the shortest way through the command that needs a config"""
        plan = self.put('plan.json', {'ops': []})
        dump = self.put('dump.jsonl', json.dumps({'id': 'a', 'data': {}}))
        os.utime(plan, (time.time() - 60,) * 2)
        return subprocess.run([sys.executable, os.path.join(SCRIPTS, 'board_write.py'), 'verify', '--plan', plan, '--items', dump, '--log', dump, *more],
                              capture_output=True, text=True, encoding='utf-8', cwd=cwd)

    def refused(self, text, r):
        self.assertNotEqual(r.returncode, 0)
        self.assertIn(text, r.stderr)
        self.assertNotIn('Traceback', r.stderr)

    def test_found_from_a_subfolder(self):
        for encoding in ('utf-8', 'utf-8-sig'):  # PowerShell 5 adds a mark at the start of the file
            self.put('repo/.claude/board.json', self.link, encoding)
            for cwd in (self.repo, self.deep):
                with self.subTest(encoding=encoding, cwd=cwd):
                    r = self.verify(cwd)
                    self.assertEqual((r.returncode, r.stdout.strip()), (0, 'VERIFIED:'), r.stderr)
                    self.assertIn(self.link['url'], r.stderr)  # says which board it took

    def test_config_beside_the_repository(self):
        self.put('private/c.json', self.good)
        self.put('repo/.claude/board.json', {**self.link, 'config': '../private/c.json'})
        self.assertEqual(self.verify(self.deep).returncode, 0)

    def test_explicit_config_wins(self):
        self.put('repo/.claude/board.json', '{broken')
        r = self.verify(self.deep, '--config', CONFIG)
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_missing_file_says_what_to_create(self):
        r = self.verify(self.deep)
        self.refused('--config', r)
        self.assertIn(os.path.join(self.repo, '.claude', 'board.json'), r.stderr)
        self.assertIn('"url"', r.stderr)

    def test_the_search_stays_in_the_repository(self):
        self.put('.claude/board.json', {**self.link, 'config': 'repo/boards/board.config.json'})
        self.refused('no board', self.verify(self.deep))
        os.rmdir(os.path.join(self.repo, '.git'))  # outside a repository only the current folder counts
        self.refused('no board', self.verify(self.deep))
        self.assertEqual(self.verify(self.root).returncode, 0)

    def test_bad_file_is_refused(self):
        for text, value in [
            ('not valid JSON', '{broken'), ('must hold', '[]'), ('must hold', {'url': self.link['url']}), ('must hold', {**self.link, 'config': 5}),
            ('must hold', {**self.link, 'token': 'x'}), ('claude.ai', {**self.link, 'url': 'http://example.com'}),
            ('does not exist', {**self.link, 'config': 'boards/other.json'}), ('does not exist', {**self.link, 'config': 'boards'}),
            ('relative', {**self.link, 'config': os.path.join(self.repo, 'boards', 'board.config.json')}),
        ]:
            with self.subTest(value):
                p = self.put('repo/.claude/board.json', value)
                r = self.verify(self.deep)
                self.refused(text, r)
                self.assertIn(p.replace('/', os.sep), r.stderr)


class Build(unittest.TestCase):
    def setUp(self):
        self.tpl = board_config.read_source()

    def test_odd_names_do_not_break_the_page(self):
        cfg = board_config.load_config(CONFIG)
        cfg['project']['name'] = 'O\'Neil "x" </script><b> {{LS}} \\'
        page = build_board.build(cfg, self.tpl)
        self.assertEqual(page.count('</script>'), self.tpl.count('</script>'))
        self.assertIn("name:'O\\'Neil \"x\" <\\/script><b> {{LS}} \\\\'", page)
        self.assertIn('O&#x27;Neil', page)

    def test_comments_and_indentation_stay_in_the_source(self):
        src = "  /* one\n     two */\n  var a='/* kept */'; /* kept too */\n\n    b();\n"
        self.assertEqual(board_config.compact(src), "var a='/* kept */'; /* kept too */\nb();\n")
        with self.assertRaises(SystemExit):
            board_config.compact('/* note */ code();\n')
        page = build_board.build(board_config.load_config(CONFIG), self.tpl)
        self.assertFalse([x for x in page.split('\n') if x.startswith('/*')])

    def test_optional_parts_follow_the_config(self):
        cfg = board_config.load_config(CONFIG)
        for eggs, doc in ((True, 'doc1'), (True, ''), (False, 'doc1'), (False, '')):
            c = {**cfg, 'eggs': cfg['eggs'] if eggs else {}, 'mirror_doc': doc}
            page = build_board.build(c, board_config.read_source(c))
            with self.subTest(eggs=eggs, doc=doc):
                self.assertEqual('function makeEggs(' in page, eggs)
                self.assertEqual('function mirrorNow(' in page, bool(doc))
                for name in ('eggOn', 'scheduleMirror', 'startMirror'):
                    self.assertEqual(page.count(f'function {name}('), 1, name)

    def test_tour_is_in_the_page_unless_the_config_says_no(self):
        cfg = board_config.load_config(CONFIG)
        for tour in (True, False):
            c = {**cfg, 'tour': tour}
            page = build_board.build(c, board_config.read_source(c))
            with self.subTest(tour):
                self.assertEqual([x in page for x in ('main_tour', '#relpanel .vb-pick,#tab-side', '.tour{')], [tour] * 3)
        self.assertIs(cfg['tour'], True)

    def test_every_key_of_the_config_reaches_the_page(self):
        cfg = board_config.load_config(CONFIG)
        base, seen = build_board.build(cfg, self.tpl), {
            'board_url': 'https://claude.ai/artifact/zz', 'storage_prefix': 'zz', 'logo': 'data:zz', 'byline': {'icon': 'data:zz', 'text': 'by zz'}, 'repo_url': 'https://example.com/zz',
            'mirror_doc': 'zz', 'packages': {**cfg['packages'], 'zz': 'Zz'}, 'sources': {**cfg['sources'], 'zz': 'Zz'}, 'eggs': {'label': 'Zz', 'rules': cfg['eggs']['rules']},
            'release_template': [['task', 'Zz {v}', '', 'none']], 'default_owner': 'omer', 'request_owner': 'omer', 'members': [*cfg['members'], {'key': 'zz', 'name': 'Zz', 'user_id': 'u_zz'}],
            'project': {'id': 'zz', 'name': 'Zz', 'symbol': 'ZZ'}, 'lang': 'he', 'tour': False, 'theme': 'editor', 'mode': 'device'}
        self.assertEqual(set(board_config.DEFAULTS) | {'project', 'members'}, set(seen) | {'hints'})
        for key, value in [*seen.items(), *(('hints', {**cfg['hints'], h: 'zz hint'}) for h in board_config.HINTS)]:
            with self.subTest(key):
                c = {**cfg, key: value}
                page = build_board.build(c, board_config.read_source(c))
                self.assertNotEqual(page, base)
                if 'zz' in json.dumps(value).lower():
                    self.assertGreater(page.lower().count('zz'), base.lower().count('zz'))

    def test_a_ready_egg_brings_its_pictures_once(self):
        with tempfile.TemporaryDirectory() as d:
            with open(CONFIG, encoding='utf-8') as f:
                raw = json.load(f)
            path = os.path.join(d, 'c.json')

            def load(eggs):
                with open(path, 'w', encoding='utf-8') as f:
                    json.dump({**raw, 'eggs': eggs}, f)
                return board_config.load_config(path)
            cfg = load({'preset': 'dogs', 'rules': raw['eggs']['rules']})
            page = build_board.build(cfg, board_config.read_source(cfg))
            self.assertEqual([r['id'] for r in cfg['eggs']['rules']], ['done', 'dogs-done', 'dogs-click'])
            self.assertEqual((page.count('data:image/webp;base64,'), page.count('"img":p[0]'), page.count('.webp')), (2, 2, 0))
            self.assertIn('Two dogs', page)
            with self.assertRaises(SystemExit):
                load({'preset': 'cats'})

    def test_bad_config_is_refused(self):
        with open(CONFIG, encoding='utf-8') as f:
            good = json.load(f)
        for change in ({'project': {'id': 'x', 'name': 'x', 'symbol': 'x1'}}, {'members': []}, {'typo': 1}, {'tour': 'false'}, {'packages': {'web': 'x'}},
                       {'request_owner': 'nobody'}, {'release_template': [['task', 'a', 'b', 'nobody']]}, {'board_url': 'http://example.com'}):
            with self.subTest(change), tempfile.TemporaryDirectory() as d:
                p = os.path.join(d, 'c.json')
                with open(p, 'w', encoding='utf-8') as f:
                    json.dump({**good, **change}, f)
                with self.assertRaises(SystemExit):
                    board_config.load_config(p)


class MissingFile(unittest.TestCase):
    def test_a_mistyped_path_is_one_line(self):
        for args in (['build_board.py', 'gone.json', 'x.html'], ['board_write.py', 'list', '--config', CONFIG, '--items', 'gone.jsonl'], ['validate_data.py', CONFIG, 'gone.jsonl', 'b', 'c']):
            with self.subTest(args[0]), tempfile.TemporaryDirectory() as d:
                r = subprocess.run([sys.executable, os.path.join(SCRIPTS, args[0]), *args[1:]], capture_output=True, text=True, encoding='utf-8', cwd=d)
                self.assertEqual((r.returncode, r.stderr.count('\n'), r.stderr[:4]), (1, 1, 'gone'), r.stderr)


class HandWrittenFile(unittest.TestCase):
    """board.config.json and request.json are written by a person or by Claude, in any editor"""

    def run_it(self, config, request, encoding='utf-8'):
        with tempfile.TemporaryDirectory() as d:
            for name, text in (('c.json', config), ('r.json', request)):
                Path(d, name).write_text(text, encoding=encoding)
            for col in ('items', 'log', 'releases'):
                Path(d, col).write_text(''.join(json.dumps({'id': i, **x}) + '\n' for i, x in docs(col).items()), encoding='utf-8')
            return subprocess.run([sys.executable, os.path.join(SCRIPTS, 'board_write.py'), 'plan', '--config', 'c.json', '--request', 'r.json', '--items', 'items', '--log', 'log',
                                   '--releases', 'releases', '--out', 'plan.json'], capture_output=True, text=True, encoding='utf-8', cwd=d)

    def test_a_mark_at_the_start_is_read(self):  # Windows PowerShell 5 and Notepad can add one
        r = self.run_it(Path(CONFIG).read_text('utf-8'), '{"changes": [{"claim": "PRJ-1", "owner": "dana"}]}', 'utf-8-sig')
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_broken_json_is_one_line_with_the_place(self):
        good = Path(CONFIG).read_text('utf-8')
        for name, config, request in (('c.json', '{"lang": "en",}', '{}'), ('r.json', good, '{"changes": [}'), ('r.json', good, '[]'), ('c.json', '[]', '{}')):
            with self.subTest(name):
                r = self.run_it(config, request)
                self.assertEqual((r.returncode, r.stderr.count('\n'), name in r.stderr), (1, 1, True), r.stderr)


def git_bash():
    """bash that can run the files here; on Windows the one of the system belongs to WSL"""
    p = shutil.which('bash')
    if os.name == 'nt':
        up = [str(x) for x in Path(shutil.which('git') or 'none').parents]
        p = next((x for x in (os.path.join(d, 'bin', 'bash.exe') for d in up) if os.path.exists(x)), None)
    return p if p and os.path.exists(p) else None


@unittest.skipUnless(git_bash(), 'needs bash')
class EvalFiles(unittest.TestCase):
    def test_the_files_of_every_eval_are_made(self):
        evals = os.path.join(ROOT, 'plugin', 'evals')
        made = {'spacing-tweak-with-measurements': ['board.config.json', 'src'], 'update-tickets': ['board.config.json', 'items.jsonl', 'log.jsonl', 'releases.jsonl']}
        self.assertEqual(sorted(n for n in os.listdir(evals) if os.path.exists(os.path.join(evals, n, 'place-files.sh'))), sorted(made))
        for name, files in made.items():
            with self.subTest(name), tempfile.TemporaryDirectory() as d:
                r = subprocess.run([git_bash(), os.path.join(evals, name, 'place-files.sh').replace(os.sep, '/')], capture_output=True, text=True, encoding='utf-8', errors='replace', cwd=d)
                self.assertEqual((r.returncode, sorted(os.listdir(d))), (0, files), r.stderr)
                if 'items.jsonl' in files:
                    sample = os.path.join(ROOT, 'plugin', 'skills', 'shared-artifact-dashboard', 'assets', 'sample-data')
                    for col in ('items', 'log', 'releases'):
                        ours, there = ({k: v['data'] for k, v in board_config.load_docs(p).items()} for p in (os.path.join(d, col + '.jsonl'), os.path.join(sample, col)))
                        self.assertTrue(there)
                        self.assertEqual(ours, there, col + ': write the sample data into place-files.sh again')


class FolderNames(unittest.TestCase):
    """a console that cannot write Hebrew, as on many Windows computers, does not turn a finished job into an error"""

    def test_a_folder_in_another_alphabet(self):
        env = {k: v for k, v in os.environ.items() if k != 'PYTHONUTF8'}
        env['PYTHONIOENCODING'] = 'ascii'
        with tempfile.TemporaryDirectory() as d:
            out = os.path.join(d, 'לוח')
            os.mkdir(out)
            css = os.path.join(out, 'a.css')
            with open(css, 'w', encoding='utf-8') as f:
                f.write('.a{top:0}\n')
            for col in ('items', 'log', 'releases', 'projects'):
                with open(os.path.join(out, col + '.jsonl'), 'w', encoding='utf-8') as f:
                    f.write('{"id": "x", "data": {"title": "One"}}\n')
            for args in ([os.path.join(SCRIPTS, 'build_board.py'), CONFIG, os.path.join(out, 'board.html')],
                         [os.path.join(SCRIPTS, 'import_board.py'), 'make', out, os.path.join(out, 'new')],
                         [os.path.join(ROOT, 'demo', 'make_demo.py'), '--out', os.path.join(out, 'demo')],
                         ['-c', 'import sys; sys.path.insert(0, sys.argv[1]); import patch_util; patch_util.Patch(sys.argv[2]).add_css("t", ".b{top:0}").save()', SCRIPTS, css]):
                with self.subTest(os.path.basename(args[0])):
                    r = subprocess.run([sys.executable, *args], capture_output=True, text=True, encoding='utf-8', env=env)
                    self.assertEqual(r.returncode, 0, r.stderr[-400:])
                    self.assertIn('לוח', r.stdout)


class PatchUtil(unittest.TestCase):
    """the helper for scripted edits of a copy of the source"""

    def test_checks_come_before_the_write(self):
        with tempfile.TemporaryDirectory() as d:
            js, css = os.path.join(d, 'a.js'), os.path.join(d, 'a.css')
            for p, text in ((js, 'a();\nb();\nb();\n'), (css, '.a{top:0}\n')):
                with open(p, 'w', encoding='utf-8', newline='') as f:
                    f.write(text)

            def read(p):
                with open(p, encoding='utf-8', newline='') as f:
                    return f.read()
            for wrong in (lambda p: p.rep('b();', 'c();'), lambda p: p.rep('x', 'y'), lambda p: p.rep_all('x', 'y'), lambda p: p.must_contain('x'),
                          lambda p: p.must_not_contain('z();'), lambda p: p.add_css('t', '.b{top:0}')):
                with self.assertRaises(AssertionError):
                    wrong(patch_util.Patch(js).rep('a();', 'z();')).save()
            self.assertEqual((read(js), sorted(os.listdir(d))), ('a();\nb();\nb();\n', ['a.css', 'a.js']))
            with contextlib.redirect_stdout(io.StringIO()):
                patch_util.Patch(js, 'v1').rep('b();', 'c();', 2).insert_before('a();', 'x();\n').must_contain('x();').save()
                patch_util.Patch(css).add_css('t', '.b{top:0}').save()
            self.assertEqual([read(js), read(js + '.v1.bak'), read(css)], ['x();\na();\nc();\nc();\n', 'a();\nb();\nb();\n', '.a{top:0}\n/* t */\n.b{top:0}\n'])


class EmptyBoard(unittest.TestCase):
    """a new board: db_list with as_file makes no file for an empty collection, it answers EMPTY"""
    EMPTY = '{"docs":[],"nextCursor":""}'
    DOC = {'id': 'a', 'data': {'num': 1}, 'version': 1, 'updatedAt': ''}

    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.dir = t.name

    def put(self, name, text):
        p = os.path.join(self.dir, name)
        with open(p, 'w', encoding='utf-8') as f:
            f.write(text if isinstance(text, str) else json.dumps(text))
        return p

    def run_it(self, mode, *a):
        return subprocess.run([sys.executable, os.path.join(SCRIPTS, 'board_write.py'), mode, '--config', CONFIG, *a], capture_output=True, text=True, encoding='utf-8')

    def test_first_task_from_plan_to_verify(self):
        f = {c: self.put(c, self.EMPTY + '\n') for c in ('items', 'log', 'releases')}
        req, out = self.put('r.json', {'changes': [{'create': {'title': 'First', 'release': ''}}]}), os.path.join(self.dir, 'plan.json')
        r = self.run_it('plan', '--request', req, '--items', f['items'], '--log', f['log'], '--releases', f['releases'], '--out', out)
        self.assertEqual(r.returncode, 0, r.stderr)
        with open(out, encoding='utf-8') as h:
            ops = json.load(h)['ops']
        self.assertEqual([(o['path'].split('/')[0], o['data'].get('num'), o['data'].get('key')) for o in ops], [('items', 1, None), ('log', None, 'PRJ-1')])
        os.utime(out, (time.time() - 5,) * 2)
        seen = {c: self.put(c, {'id': o['path'].split('/')[1], 'data': o['data'], 'version': 1, 'updatedAt': board_write.iso(dt.datetime.now(dt.timezone.utc))})
                for c, o in zip(('items', 'log'), ops)}
        r = self.run_it('verify', '--plan', out, '--items', seen['items'], '--log', seen['log'])
        self.assertEqual((r.returncode, r.stdout.strip()), (0, 'VERIFIED: PRJ-1'), r.stderr)

    def test_list_says_nothing_is_open(self):
        r = self.run_it('list', '--items', self.put('items', self.EMPTY))
        self.assertEqual((r.returncode, r.stdout.strip()), (0, '0 open tasks'), r.stderr)

    def test_what_is_not_a_whole_dump_is_refused(self):
        doc = json.dumps(self.DOC)
        for name, text, says in [
            ('nothing', '', 'save that answer'), ('blank', ' \n', 'save that answer'), ('text', 'no documents', 'save that answer'),
            ('summary only', '{"count":0,"nextCursor":""}', 'save that answer'), ('one array', f'[{doc}]', 'save that answer'),
            ('no id', doc + '\n{"data":{"num":2},"version":1}', 'line 2'), ('another form', '{"documents":[]}', 'line 1'),
            ('all in one object', '{"docs":[' + doc + '],"nextCursor":""}', 'line 1'), ('id is not text', '{"id":5,"data":{}}', 'line 1'),
            ('cut in a line', doc + '\n' + doc[:30], 'line 2'), ('cut between lines', '{"count":2,"nextCursor":""}\n' + doc, '2 documents'),
            ('more pages', '{"docs":[],"nextCursor":"x"}', 'next page'), ('no data', '{"id":"a","tooLarge":true}', 'db_get'),
        ]:
            with self.subTest(name):
                r = self.run_it('list', '--items', self.put('items', text))
                self.assertEqual((r.returncode, r.stdout), (1, ''))
                self.assertIn(says, r.stderr)
                self.assertNotIn('Traceback', r.stderr)

    def test_a_folder_without_documents_is_refused(self):
        for text in (None, '[]'):
            if text:
                self.put('a.json', text)
            with self.subTest(text), self.assertRaises(SystemExit):
                board_config.load_docs(self.dir)

    def test_joined_pages_are_read(self):
        doc = json.dumps(self.DOC)
        two = doc.replace('"a"', '"b"')
        for text in (doc + '\n' + two + '\n' + self.EMPTY, '\ufeff' + doc + '\n' + two, '{"count":1,"nextCursor":"x"}\n' + doc + '\n{"count":1,"nextCursor":""}\n' + two):
            self.assertEqual(sorted(board_config.load_docs(self.put('items', text))), ['a', 'b'])


class OwnSource(unittest.TestCase):
    """--src: a board built from its own copy of the source, which an update of the plugin does not touch"""

    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.dir, self.src = t.name, os.path.join(t.name, 'src')
        shutil.copytree(os.path.join(SKILL, 'assets', 'src'), self.src)

    def edit(self, name, old, new):
        p = os.path.join(self.src, name)
        with open(p, encoding='utf-8', newline='') as f:
            s = f.read()
        self.assertEqual(s.count(old), 1, old)
        with open(p, 'w', encoding='utf-8', newline='') as f:
            f.write(s.replace(old, new))

    def run_it(self, script, *a):
        return subprocess.run([sys.executable, os.path.join(SCRIPTS, script), *a], capture_output=True, text=True, encoding='utf-8')

    def build(self, *a):
        out = os.path.join(self.dir, 'board.html')
        r = self.run_it('build_board.py', CONFIG, out, *a)
        self.assertEqual(r.returncode, 0, r.stderr)
        with open(out, 'rb') as f:
            return f.read()

    def test_a_change_in_the_copy_is_on_the_page(self):
        plain = self.build()
        self.assertEqual(self.build('--src', self.src), plain)  # an untouched copy gives the same page
        with open(os.path.join(self.src, 'css', '99-mine.css'), 'w', encoding='utf-8') as f:
            f.write('.mine{gap:9px}\n')
        self.assertIn(b'.mine{gap:9px}', self.build('--src', self.src))
        self.assertEqual(self.build(), plain)

    def test_texts_of_the_copy(self):
        os.mkdir(os.path.join(self.src, 'lang'))
        with open(os.path.join(self.src, 'lang', 'en.json'), 'w', encoding='utf-8') as f:
            json.dump({'status.new': 'Waiting room'}, f)
        self.assertIn(b'Waiting room', self.build('--src', self.src))
        self.assertNotIn(b'Waiting room', self.build())

    def test_values_come_from_the_copy(self):
        self.edit(os.path.join('js', '10-state.js'), "var SEV={", "var SEV={7:'Someday',")
        f = {}
        for c in ('items', 'log', 'releases'):
            f[c] = os.path.join(self.dir, c)
            with open(f[c], 'w', encoding='utf-8') as h:
                h.write('\n'.join(json.dumps({'id': i, **x}) for i, x in docs(c, 1).items()))
        req, out = os.path.join(self.dir, 'r.json'), os.path.join(self.dir, 'plan.json')
        with open(req, 'w', encoding='utf-8') as h:
            json.dump({'changes': [{'key': 'PRJ-1', 'set': {'sev': 7}}]}, h)
        plan = ['plan', '--config', CONFIG, '--request', req, '--items', f['items'], '--log', f['log'], '--releases', f['releases'], '--out', out]
        self.assertIn('sev must be', self.run_it('board_write.py', *plan).stderr)
        r = self.run_it('board_write.py', *plan, '--src', self.src)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('Someday', r.stdout)
        with open(f['items'], encoding='utf-8') as h:
            text = h.read().replace('"sev": 2', '"sev": 7')
        with open(f['items'], 'w', encoding='utf-8') as h:
            h.write(text)
        check = [CONFIG, f['items'], f['log'], f['releases']]
        self.assertIn('sev=7', self.run_it('validate_data.py', *check).stdout)
        self.assertEqual(self.run_it('validate_data.py', *check, '--src', self.src).returncode, 0)

    def test_a_folder_that_is_not_a_source_is_refused(self):
        for a in (['--src', self.dir], ['--src', os.path.join(self.dir, 'none')], ['--src']):
            r = self.run_it('build_board.py', CONFIG, os.path.join(self.dir, 'x.html'), *a)
            self.assertNotEqual(r.returncode, 0)
            self.assertNotIn('Traceback', r.stderr)
            self.assertFalse(os.path.exists(os.path.join(self.dir, 'x.html')))


class Live(unittest.TestCase):
    """the server wraps the page, and writes the artifact's name into <title>"""

    def check(self, live):
        with tempfile.TemporaryDirectory() as tmp:
            paths = [os.path.join(tmp, n) for n in ('build.html', 'live.html')]
            for p, text in zip(paths, ('<title>Board</title>\n<p>one</p>\n', live)):
                with open(p, 'w', encoding='utf-8') as f:
                    f.write(text)
            return subprocess.run([sys.executable, os.path.join(SCRIPTS, 'verify_live.py'), *paths], capture_output=True).returncode

    def test_renamed_artifact_is_still_the_build(self):
        self.assertEqual(self.check('<!doctype html><body>\n<title>My name for it</title>\n<p>one</p></body>'), 0)

    def test_changed_code_is_not(self):
        self.assertEqual(self.check('<!doctype html><body>\n<title>Board</title>\n<p>two</p></body>'), 1)


class Decisions(unittest.TestCase):
    ASK = {'type': 'request', 'title': 'Which plan?', 'owner': 'dana', 'release': '', 'options': [{'label': 'Monthly', 'means': 'easy to change'}, {'label': 'Yearly'}], 'rec': 'Monthly: easy to change'}

    def setUp(self):
        self.items = docs('items')

    def plan(self, *changes):
        self.p = board_write.Planner(board_config.load_config(CONFIG), self.items, docs('log', 1), docs('releases'), NOW)
        return self.p.plan({'changes': list(changes)})['ops']

    def refused(self, text, *changes):
        with self.assertRaises(board_write.Bad) as e:
            self.plan(*changes)
        self.assertIn(text, str(e.exception))

    def test_a_question_holds_its_tasks_until_it_is_answered(self):
        up, _, ask, _ = self.plan({'create': {**self.ASK, 'blocks': ['PRJ-1']}})
        i = ask['path'].split('/')[1]
        self.assertEqual((up['path'], up['ifVersion'], up['data']['blockedBy']), ('items/s1', 4, [i]))
        self.assertNotIn('blocks', ask['data'])
        self.items[i] = {'data': ask['data'], 'version': 1, 'updatedAt': ''}
        self.items['s1']['data']['blockedBy'] = [i]
        self.assertTrue(self.p.blockers(self.items['s1']['data']))
        key = self.p.key(ask['data'])
        op, log = self.plan({'decide': key, 'by': 'dana', 'said': 'go, from March', 'choice': 'Monthly'})
        self.assertEqual({k: op['data'][k] for k in ('answer', 'choice', 'answeredBy', 'recordedBy')},
                         {'answer': 'Monthly\ngo, from March', 'choice': 'Monthly', 'answeredBy': 'Dana', 'recordedBy': 'Claude'})
        self.assertEqual(log['data']['action'], 'Answer recorded')
        self.items[i]['data'].update(op['data'])
        self.assertFalse(self.p.blockers(self.items['s1']['data']))
        self.assertTrue([x for x in self.p.open_tasks() if x.startswith(key) and '(Answered)' in x])
        self.refused('has an answer already', {'decide': key, 'by': 'dana', 'said': 'no'})

    def test_what_is_refused(self):
        self.refused('2 to 6', {'create': {**self.ASK, 'options': [{'label': 'A'}]}})
        self.refused('2 to 6', {'create': {**self.ASK, 'options': [{'label': 'A'}, {'label': 'a '}]}})
        self.refused('type "request"', {'create': {**self.ASK, 'type': 'task'}})
        self.refused('no such task', {'create': {**self.ASK, 'blocks': ['PRJ-99']}})
        self.refused('twice', {'key': 'PRJ-1', 'set': {'sev': 1}}, {'create': {**self.ASK, 'blocks': ['PRJ-1']}})
        self.refused('not an open request', {'decide': 'PRJ-1', 'by': 'dana', 'said': 'x'})
        self.refused('the person who decided', {'decide': 'PRJ-4', 'by': 'someone', 'said': 'x'})
        self.refused('the words of that person', {'decide': 'PRJ-4', 'by': 'dana', 'said': ' '})
        self.refused('it has none', {'decide': 'PRJ-4', 'by': 'dana', 'said': 'x', 'choice': 'A'})
        self.plan({'create': {**self.ASK, 'desc': 'And when? Who pays?'}})
        self.assertIn('more than one question', self.p.warn[0])

    def test_a_task_that_changes_hands_says_what_comes_next(self):
        self.items['s1']['data'].update(owner='dana', status='doing')
        self.refused('"next"', {'key': 'PRJ-1', 'set': {'owner': 'omer'}})
        self.refused('one line', {'key': 'PRJ-1', 'set': {'owner': 'omer', 'next': 'x' * 121}})
        self.refused('one line', {'key': 'PRJ-1', 'set': {'title': 'two\nlines'}})
        self.refused('201 characters', {'key': 'PRJ-1', 'append': {'accept': 'short\n' + 'x' * 201}})
        self.items['s1']['data']['accept'] = 'o' * 300  # a long line from before is left alone
        self.assertTrue(self.plan({'key': 'PRJ-1', 'append': {'accept': 'x' * 200}})[0]['data']['accept'].startswith('o' * 300))
        self.items['s1']['data']['accept'] = ''
        self.assertEqual(self.plan({'key': 'PRJ-1', 'set': {'owner': 'omer', 'next': 'Run the login test'}})[0]['data']['next'], 'Run the login test')
        self.items['s1']['data'].update(next='old')
        self.assertEqual(self.plan({'key': 'PRJ-1', 'set': {'status': 'fixed', 'branch': 'x'}})[0]['data']['next'], '')
        self.assertNotIn('next', self.plan({'key': 'PRJ-1', 'set': {'sev': 1}})[0]['data'])
        self.items['s1']['data'].update(owner='none')
        self.assertNotIn('next', self.plan({'key': 'PRJ-1', 'set': {'sev': 1, 'owner': 'none'}})[0]['data'])
        self.assertTrue(self.plan({'key': 'PRJ-1', 'set': {'owner': 'omer'}}))


class Notes(unittest.TestCase):
    LEARN = {'title': 'Login on a slow network', 'text': 'The button waits for the token.', 'when': 'Changing the login', 'where': 'src/login.js, npm test login', 'from': ['PRJ-1']}

    def setUp(self):
        self.cfg = board_config.load_config(CONFIG)
        old = {'project': 'main', 'title': 'Old way', 'text': 'x', 'when': 'y', 'where': 'z', 'state': 'current', 'checkedAt': '2026-02-20T00:00:00Z', 'at': '2025-01-01T00:00:00Z', 'updatedAt': '2026-02-20T00:00:00Z'}
        self.kb = {'k1': {'data': old, 'version': 3, 'updatedAt': ''}, 'k2': {'data': {**old, 'title': 'No thanks', 'state': 'old'}, 'version': 1, 'updatedAt': ''},
                   'k3': {'data': {**old, 'title': 'Long ago', 'checkedAt': '2025-11-01T00:00:00Z'}, 'version': 1, 'updatedAt': ''}}

    def planner(self, kb=True):
        return board_write.Planner(self.cfg, docs('items'), docs('log', 1), docs('releases'), NOW, kb=self.kb if kb else None)

    def refused(self, text, ch, kb=True):
        with self.assertRaises(board_write.Bad) as e:
            self.planner(kb).plan({'changes': [ch]})
        self.assertIn(text, str(e.exception))

    def test_a_note_is_only_proposed(self):
        plan = self.planner().plan({'changes': [{'key': 'PRJ-1', 'set': {'sev': 1}}, {'learn': {**self.LEARN, 'replaces': 'k1'}}]})
        note, log = plan['ops'][2:]
        self.assertEqual((note['op'], note['data']['state'], note['data']['checkedAt'], note['data']['from'], note['data']['replaces']), ('set', 'proposed', '', ['s1'], 'k1'))
        self.assertEqual((log['data']['col'], log['data']['details']), ('kb', self.LEARN['title']))
        i = note['path'].split('/')[1]
        done = {i: {'data': note['data'], 'version': 1, 'updatedAt': note['data']['at']}}
        plan['ops'] = [note]
        self.assertEqual(board_write.verify(plan, {}, {}, 'PRJ', done), (['note ' + i], []))
        self.assertTrue(board_write.verify(plan, {}, {}, 'PRJ', {})[1])

    def test_what_is_refused(self):
        self.refused('--kb', {'learn': self.LEARN}, kb=False)
        self.refused('still true', {'learn': {**self.LEARN, 'where': ' '}})
        self.refused('the most is 800', {'learn': {**self.LEARN, 'text': 'x' * 801}})
        self.refused('"from"', {'learn': {**self.LEARN, 'from': []}})
        self.refused('not proposed again', {'learn': {**self.LEARN, 'title': ' no  THANKS'}})
        self.refused('only an approved note', {'learn': {**self.LEARN, 'replaces': 'k2'}})
        self.refused("['state']", {'learn': {**self.LEARN, 'state': 'current'}})
        self.refused('"why"', {'doubt': 'k1'})
        self.refused('no such note', {'doubt': 'k9', 'why': 'x'})

    def test_doubt_keeps_the_note_and_takes_it_off_the_list(self):
        op = self.planner().plan({'changes': [{'doubt': 'k1', 'why': 'the file is gone'}]})['ops'][0]
        self.assertEqual((op['op'], op['ifVersion'], op['data']['doubt']), ('update', 3, 'the file is gone'))
        self.assertEqual([x.split(' ')[0] for x in self.planner().notes()], ['k1'])
        self.kb['k1']['data']['doubt'] = 'gone'
        self.assertEqual(self.planner().notes(), [])
        self.assertEqual(len(self.planner().notes(True)), 2)


class ImportBoard(unittest.TestCase):
    OLD, NEW = 'a' * 32, 'b' * 32

    def run_it(self, *args):
        return subprocess.run([sys.executable, os.path.join(SCRIPTS, 'import_board.py'), *args], capture_output=True, text=True, encoding='utf-8')

    def dump(self, folder, file_id, title='One'):
        os.makedirs(folder)
        docs = {'items': [{'id': 'i1', 'data': {'title': title, 'files': [{'id': file_id, 'name': 'x.png'}]}}], 'log': [{'id': 'l1', 'data': {'key': 'A-1'}}], 'releases': [{'id': 'r1', 'data': {'name': '1.0'}}]}
        for c, rows in docs.items():
            with open(os.path.join(folder, c + '.jsonl'), 'w', encoding='utf-8') as f:
                f.write('\n'.join(map(json.dumps, rows)) + '\n')
        return folder

    def test_files_get_their_new_ids_and_the_copy_is_checked(self):
        with tempfile.TemporaryDirectory() as d:
            a, out, ids = self.dump(os.path.join(d, 'a'), self.OLD), os.path.join(d, 'out'), os.path.join(d, 'ids.json')
            r = self.run_it('make', a, out)
            self.assertEqual((r.returncode, os.path.exists(out)), (1, False), r.stdout)
            with open(ids, 'w', encoding='utf-8') as f:
                json.dump({self.OLD: self.NEW}, f)
            self.assertEqual(self.run_it('make', a, out, '--assets', ids).returncode, 0)
            with open(os.path.join(out, 'import.json'), encoding='utf-8') as f:
                docs = json.load(f)
            self.assertEqual([x['c'] for x in docs], ['releases', 'items', 'log'])
            self.assertEqual(docs[1]['d']['files'][0]['id'], self.NEW)
            same, other = self.dump(os.path.join(d, 'b'), self.NEW), self.dump(os.path.join(d, 'c'), self.NEW, 'Two')
            self.assertEqual(self.run_it('check', a, same, '--assets', ids).returncode, 0)
            r = self.run_it('check', a, other, '--assets', ids)
            self.assertEqual(r.returncode, 1)
            self.assertIn('items/i1', r.stderr)


class Validate(unittest.TestCase):
    def run_it(self, items=None, log=None):
        cfg = board_config.load_config(CONFIG)
        return validate_data.validate(cfg, items or docs('items'), log or docs('log', 1), docs('releases'), {}, NOW)

    def test_sample_is_clean(self):
        self.assertEqual(self.run_it(), ([], []))

    def test_finds_problems(self):
        i = docs('items')
        i['s1']['data']['status'] = 'done'
        i['s2']['data']['num'] = 3
        i['s3']['data']['updatedAt'] = '2027-01-01T00:00:00Z'
        i['s4']['data']['release'] = '7'
        self.assertEqual(len(self.run_it(i)[0]), 4)
        i = docs('items')
        i['s1']['data']['blockedBy'] = ['s2', 'gone']
        self.assertEqual([len(x) for x in self.run_it(i)], [0, 1])  # a deleted task blocks nothing
        i['s2']['data']['blockedBy'] = ['s1']
        i['s3']['data']['blockedBy'] = 'PRJ-1'
        i['s4']['data']['blockedBy'] = ['s5']
        i['s5']['data']['project'] = 'other'
        err = [e for e in self.run_it(i)[0] if 'blockedBy' in e]
        self.assertEqual([e.split(' ')[0] for e in err], ['items/s1', 'items/s2', 'items/s3', 'items/s4'])
        lg = docs('log', 1)
        lg['l1']['data']['at'] = '2026-01-10T09:10:00Z'
        self.assertEqual((len(self.run_it(log=lg)[0]), len(self.run_it(log=lg)[1])), (0, 1))


if __name__ == '__main__':
    unittest.main()
