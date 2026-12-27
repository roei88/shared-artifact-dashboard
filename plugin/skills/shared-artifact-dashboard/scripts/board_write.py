"""The one way to write tickets from outside the page: turns a short request into checked operations for db_write.

    py board_write.py list   --items items.jsonl [--owner dana] [--free]
    py board_write.py plan   --request request.json --items items.jsonl --log log.jsonl --releases releases.jsonl --out plan.json
    py board_write.py notes  --kb kb.jsonl [--all]
    py board_write.py verify --plan plan.json --items items2.jsonl --log log2.jsonl

The board's config comes from .claude/board.json of the repository you run it in ({"url": "...", "config": "<relative path>"}), or from --config.
A board that is built with --src needs the same --src here: the lists of statuses, types and severities are in the source.

It never touches the network. The dumps are what db_list saves with as_file:true, limit:1000 (every page of it). `plan` takes the time from
this computer's clock, so nobody types a timestamp; it checks every value, pins every existing document to the version that was read,
writes the log entry for each change, and gives new tasks the next free number. Send plan.json's "ops" and "idempotencyKey" to db_write
exactly as they are, right away. Then read again and run `verify`.
An empty collection (a new board) gives no file: save the answer of db_list, {"docs":[],"nextCursor":""}, as the file.

request.json:
{ "who": "Claude",
  "changes": [
    { "key": "PRJ-5", "set": {"status": "fixed", "branch": "fix/login #7"}, "append": {"note": "What was done"} },
    { "claim": "PRJ-7", "owner": "dana" },
    { "create": {"type": "bug", "title": "...", "desc": "...", "sev": 2, "owner": "dana"} } ] }
Optional per change: "action" (the verb in the log). Moving to the archive needs --allow-archive. There is no delete.
"claim" starts work on a task: in progress, with that owner. It is refused when someone already has the task; "takeover": true takes it anyway.
`list` prints the open tasks, one per line, and writes nothing. --free: only what `claim` would accept, for nobody in particular or for --owner,
and that no open task blocks.
"accept" says when the task is done, one check on each line of up to 200 characters. A task that has it goes to review only with "proof" in the same change (what was
checked, how and what came out; what was not checked), and comes back from review only with "back", one line of up to 200 characters that says why.
"blockedBy" (in set, append or create) is a list of keys: ["PRJ-2"]. It is stored as document ids.
"next" is the next step, one line of up to 120 characters for whoever has the task now. An open task that moves from one person to another needs it.
A question for a person is a task of type "request", one question in each. "options" gives 2 to 6 choices, "rec" says which one you suggest and why, and
"blocks" (in create only) names the tasks that wait for the answer:
    { "create": {"type": "request", "title": "Which plan do we start with?", "owner": "dana", "options": [{"label": "Monthly", "means": "..."},
      {"label": "Yearly", "means": "..."}], "rec": "Monthly: easy to change later", "blocks": ["PRJ-5"]} }
{ "decide": "PRJ-9", "by": "dana", "said": "their words", "choice": "Monthly" } records an answer that this person gave you in a conversation. Only what they
said, never what you expect them to say. "choice" is one of the options, or left out. An answered request holds nobody up.
Notes of the project, collection `kb`; these changes also need --kb, for plan and for verify:
    { "learn": {"title": "...", "text": "...", "when": "when it applies", "where": "what to check: a file, a command, a link", "from": ["PRJ-5"]} }
proposes a note, and a person approves it on the board; "replaces": "<id>" offers it instead of an older one. { "doubt": "<id>", "why": "..." } marks a
note that turned out wrong. `notes` prints the approved ones; --all also those that wait, are in doubt or were not confirmed for 90 days.
"""
import argparse, datetime as dt, json, os, re, secrets, sys, time
from board_config import enums, fill, find_board, load_config, load_docs, load_lang, read_json, use_source

LOGGED = ('status', 'sev', 'owner', 'agent', 'type', 'release', 'reporters', 'note', 'due', 'archived', 'answer', 'files', 'title', 'desc', 'labels', 'branch', 'blockedBy', 'accept', 'proof', 'back', 'next', 'options', 'rec')
TEXT = ('note', 'desc', 'answer', 'accept', 'proof', 'back', 'rec')
ENUM = ('type', 'status', 'owner', 'pkg', 'source')
SETTABLE = set(LOGGED) | {'pkg', 'source', 'screen', 'device'}
OPEN, FREE = ('new', 'approved', 'doing', 'fixed'), ('new', 'approved')  # the statuses of an open task, and of one that nobody started
OPS_MAX = 50
NOTE = {'title': 120, 'text': 800, 'when': 200, 'where': 300}  # as KBF on the page
NOTE_DAYS = 90
LIMITS = {'title': 200, 'next': 120, 'accept': 200, 'back': 200}  # characters of one line; LIM in assets/src/js/35-rows.js is the same


class Bad(Exception):
    pass


def iso(t):
    return t.astimezone(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.') + f'{t.microsecond // 1000:03d}Z'


def parse(s):
    try:
        t = dt.datetime.fromisoformat(re.sub(r'\.(\d{1,6})\d*', lambda m: '.' + m.group(1).ljust(6, '0'), str(s)).replace('Z', '+00:00'))
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)


def stamp_after(now, current):
    """real time, but never earlier than what the document already carries (another writer's clock may run ahead)"""
    c = parse(current) if current else None
    return iso(c + dt.timedelta(milliseconds=1)) if c and c >= now else iso(now)


def blocked_ids(d):
    """the ids in a document's blockedBy; what is not a list of ids counts as nothing"""
    v = d.get('blockedBy')
    return [i for i in v if isinstance(i, str)] if isinstance(v, list) else []


def waits_for(start, goal, blocked_by):
    """does the task `start` wait, directly or through others, for `goal`? blocked_by: id -> ids"""
    todo, seen = [start], set()
    while todo:
        i = todo.pop()
        if i == goal:
            return True
        if i not in seen:
            seen.add(i)
            todo += blocked_by.get(i, [])
    return False


class Planner:
    def __init__(self, cfg, items, log, releases, now, allow_archive=False, kb=None):
        self.kb = kb
        self.cfg, self.items, self.log, self.rel, self.now, self.allow_archive = cfg, items, log, releases, now, allow_archive
        self.e, self.p, self.warn = enums(cfg), cfg['project'], []
        self.t = load_lang(cfg['lang'])
        self.waits = {i: blocked_ids(d['data']) for i, d in items.items()}  # kept up to date inside one request

    def mine(self, d):
        return (d.get('project') or self.p['id']) == self.p['id']

    def key(self, d):
        return f"{self.p['symbol']}-{d.get('num')}"

    def find(self, key):
        hit = [i for i, d in self.items.items() if self.mine(d['data']) and self.key(d['data']) == key]
        if len(hit) != 1:
            raise Bad(f'{key}: {"no such task" if not hit else "used by several tasks"}')
        return hit[0]

    def block_ids(self, keys, where, item_id=None):
        """keys -> document ids; refuses a loop. An entry that is already there is not checked again, so a loop two people made can be opened"""
        if not (isinstance(keys, list) and all(isinstance(k, str) for k in keys)):
            raise Bad(f'{where}: blockedBy must be a list of keys, such as ["{self.p["symbol"]}-2"]')
        ids = list(dict.fromkeys(self.find(k) for k in keys))
        for i in ids:
            if item_id and i not in blocked_ids(self.items[item_id]['data']) and waits_for(i, item_id, self.waits):
                raise Bad(f'{where}: it waits for itself through {self.key(self.items[i]["data"])}')
        return ids

    def blockers(self, d):
        """keys of the open tasks that this one waits for; the same rule as blockersOf() on the page"""
        docs = [self.items[i]['data'] for i in blocked_ids(d) if i in self.items]
        return ', '.join(self.key(x) for x in docs if self.mine(x) and not x.get('archived') and x.get('status') in OPEN
                         and not (x.get('type') == 'request' and str(x.get('answer') or '').strip()))

    def next_num(self):
        nums = [d['data'].get('num') or 0 for d in self.items.values() if self.mine(d['data'])]
        rx = re.compile('^' + self.p['symbol'] + r'-(\d+)')
        nums += [int(m.group(1)) for d in self.log.values() if (m := rx.match(str(d['data'].get('key') or '')))]
        return max(nums, default=0) + 1

    def check(self, k, v, where, old=''):
        if k == 'archived' and not self.allow_archive:
            raise Bad(f'{where}: moving to the archive needs --allow-archive')
        if k not in SETTABLE:
            raise Bad(f'{where}: field {k!r} cannot be written (allowed: {", ".join(sorted(SETTABLE))})')
        if k in ENUM and v not in self.e[k]:
            raise Bad(f'{where}: {k}={v!r} is not one of {", ".join(self.e[k])}')
        if k == 'sev' and (type(v) is not int or str(v) not in self.e['sev']):
            raise Bad(f'{where}: sev must be a number, one of {", ".join(self.e["sev"])}')
        if k == 'release' and v and (v not in self.rel or not self.mine(self.rel[v]['data'])):
            raise Bad(f'{where}: release {v!r} does not exist')
        if k == 'due' and v:
            try:
                if dt.date.fromisoformat(v).isoformat() != v:
                    raise ValueError
            except (ValueError, TypeError):
                raise Bad(f'{where}: due must be YYYY-MM-DD')
        if k == 'title' and not str(v).strip():
            raise Bad(f'{where}: empty title')
        if k == 'reporters' and (type(v) is not int or v < 1):
            raise Bad(f'{where}: reporters must be a positive number')
        if k in ('archived', 'agent') and type(v) is not bool:
            raise Bad(f'{where}: {k} must be true or false')
        if k == 'labels' and not (isinstance(v, list) and all(isinstance(x, str) for x in v)):
            raise Bad(f'{where}: labels must be a list of texts')
        if k == 'options' and v and not (isinstance(v, list) and 2 <= len(v) <= 6 and all(isinstance(o, dict) and set(o) <= {'label', 'means'} and isinstance(o.get('label'), str)
                                         and 0 < len(o['label'].strip()) <= 60 and isinstance(o.get('means', ''), str) and len(o.get('means', '')) <= 200 for o in v)
                                         and len({o['label'].strip().casefold() for o in v}) == len(v)):
            raise Bad(f'{where}: options are 2 to 6 different choices, {{"label": up to 60 characters, "means": up to 200}}. "Something else" is always there, do not add it')
        if k in ('title', 'next') and (not isinstance(v, str) or len(v) > LIMITS[k] or len(v.splitlines()) > 1):
            raise Bad(f'{where}: {k} is one line of up to {LIMITS[k]} characters')
        if k in ('accept', 'back') and isinstance(v, str):  # what was there before is left alone
            long = [x for x in v.splitlines() if len(x) > LIMITS[k] and x not in str(old or '').splitlines()]
            if long:
                raise Bad(f'{where}: a line of {k} has {len(long[0])} characters, the most is {LIMITS[k]}. One thing in each line; the detail belongs in "note": {long[0][:60]!r}')
        if k == 'files' and not (isinstance(v, list) and all(isinstance(x, dict) and re.match(r'^[0-9a-f]{32}$', str(x.get('id'))) for x in v)):
            raise Bad(f'{where}: files must be a list of {{id, name, type}} with the 32-character asset id')
        if k in TEXT + ('title', 'branch', 'screen', 'device') and not isinstance(v, str):
            raise Bad(f'{where}: {k} must be text')

    def show(self, k, v):
        """the same wording the page writes in its own log entries"""
        if k in ('archived', 'agent'):
            return self.t['common.yes' if v else 'common.no']
        if k == 'due':
            return fill(self.t, 'format.date', d=v[8:10], m=v[5:7], y=v[:4], yy=v[2:4]) if v else self.t['common.none']
        if k == 'release':
            return fill(self.t, 'rel.name', name=self.rel[v]['data']['name']) if v in self.rel else (v or self.t['rel.none'])
        if k == 'labels':
            return ', '.join(v or []) or '-'
        if k == 'blockedBy':
            return ', '.join(self.key(self.items[i]['data']) for i in blocked_ids({k: v}) if i in self.items) or '-'
        if k == 'options':
            return ' / '.join(o['label'] for o in v or []) or '-'
        if k == 'files':
            return fill(self.t, 'count.files', n=len(v or []))
        if k in self.e:
            return self.e[k].get(str(v)) or str(v or '-')
        t = '' if v is None else str(v)
        return t[:60] + '...' if len(t) > 60 else t or '-'

    def log_op(self, item_id, doc, action, details):
        return {'op': 'set', 'path': 'log/l' + uid(self.now), 'data': {
            'project': self.p['id'], 'at': iso(self.now), 'who': self.who, 'by': '', 'col': 'items', 'itemId': item_id, 'key': self.key(doc),
            'title': doc.get('title', ''), 'action': action, 'details': details}}

    def update(self, ch):
        key = ch['key']
        i = self.find(key)
        cur = self.items[i]['data']
        new = dict(ch.get('set') or {})
        if 'blockedBy' in new:
            new['blockedBy'] = self.block_ids(new['blockedBy'], key, i)
        if isinstance((ch.get('append') or {}).get('back', new.get('back', 0)), str):  # one line for each time: the page counts them
            ch = {**ch, 'append': {**(ch.get('append') or {}), 'back': ' '.join((ch.get('append') or {}).get('back', new.pop('back', '')).split())}}
        for k in TEXT:
            if k in new and str(cur.get(k) or '').strip():
                raise Bad(f'{key}: {k} already has text; people edit it too. Use "append"')
        for k, v in (ch.get('append') or {}).items():
            if k not in TEXT + ('labels', 'files', 'blockedBy') or k in new:
                raise Bad(f'{key}: cannot append to {k!r}')
            if k in TEXT:
                if not isinstance(v, str) or not v.strip():
                    raise Bad(f'{key}: nothing to append to {k}')
                old = str(cur.get(k) or '')
                new[k] = old.rstrip('\n') + '\n' + v.strip() if old.strip() else v.strip()
            else:
                if not isinstance(v, list):
                    raise Bad(f'{key}: append {k} needs a list{" of keys" if k == "blockedBy" else ""}')
                if k == 'blockedBy':
                    v = self.block_ids(v, key, i)
                had = blocked_ids(cur) if k == 'blockedBy' else list(cur.get(k) or [])
                new[k] = had + [x for x in v if x not in had]
        for k, v in new.items():
            self.check(k, v, key, cur.get(k))
        if all(cur.get(k) == v for k, v in new.items()):
            raise Bad(f'{key}: nothing changes, it already has these values')
        was, to = cur.get('status'), new.get('status')
        if new.get('accept', cur.get('accept')) and to in OPEN and to != was and was in OPEN:
            need = 'proof' if to == 'fixed' else 'back' if was == 'fixed' else ''
            if need and not str(new.get(need) or '').strip():
                raise Bad(f'{key}: it says when it is done, so this move needs "append": {{"{need}": "..."}}: ' + (
                    'what was checked, how and what came out, and what was not checked' if need == 'proof' else 'one line, why it comes back'))
        had, gets = cur.get('owner') or 'none', new.get('owner')
        if gets and 'none' not in (had, gets) and gets != had and new.get('status', was) in OPEN and new.get('type', cur.get('type')) != 'request' and not str(new.get('next') or '').strip():
            raise Bad(f'{key}: it moves from {had} to {gets}, so it needs "next" in the same change: one line, what {gets} does first')
        if (new.get('options') or new.get('rec')) and new.get('type', cur.get('type')) != 'request':
            raise Bad(f'{key}: options and rec belong to a task of type "request"')
        if cur.get('next') and 'next' not in new and (gets and gets != had or to and to != was and (to == 'fixed' or to not in OPEN)):
            new['next'] = ''  # as patch() on the page: it was written for whoever had the task, or for this round of work
        self.waits[i] = new.get('blockedBy', self.waits[i])
        return self.write(key, i, new, ch.get('action') or self.t['action.updated'])

    def write(self, key, i, new, action):
        """the operations for one existing task: the fields that change, and the log entry"""
        cur, ver = self.items[i]['data'], self.items[i]['version']
        if not ver:
            raise Bad(f'{key}: the dump has no version for this task; save it with db_list as_file:true')
        new = {k: v for k, v in new.items() if cur.get(k) != v}
        if new.get('status') == 'fixed' and not (new.get('branch') or cur.get('branch')):
            self.warn.append(f'{key}: moved to review without a branch; the note should say what is waiting')
        data = {**new, 'updatedAt': stamp_after(self.now, cur.get('updatedAt'))}
        if data['updatedAt'] != iso(self.now):
            self.warn.append(f'{key}: the task already carries a time in the future ({cur["updatedAt"]}); kept in order after it')
        details = ' · '.join(fill(self.t, 'log.change', field=self.t['field.' + k], old=self.show(k, cur.get(k)), new=self.show(k, v)) for k, v in new.items() if k in LOGGED)
        return [{'op': 'update', 'path': 'items/' + i, 'data': data, 'ifVersion': ver},
                self.log_op(i, {**cur, **new}, action, details)]

    def decide(self, ch):
        """an answer that a person gave in a conversation: their words, in their name, and a mark that it was written down for them"""
        key, by, said, choice = ch['decide'], ch.get('by'), ch.get('said'), ch.get('choice', '')
        i = self.find(key)
        cur = self.items[i]['data']
        if cur.get('type') != 'request' or cur.get('archived') or cur.get('status') not in OPEN:
            raise Bad(f'{key}: it is not an open request')
        if str(cur.get('answer') or '').strip():
            raise Bad(f'{key}: it has an answer already. A person changes it on the board, or "append" adds to it')
        if by not in self.e['owner'] or by == 'none':
            raise Bad(f'{key}: "by" is the person who decided, one of {", ".join(k for k in self.e["owner"] if k != "none")}')
        if not isinstance(said, str) or not said.strip():
            raise Bad(f'{key}: "said" holds the words of that person')
        labels = [o.get('label') for o in cur.get('options') or [] if isinstance(o, dict)]
        if choice and choice not in labels:
            raise Bad(f'{key}: choice {choice!r} is not one of {", ".join(map(repr, labels)) or "the options, it has none"}')
        said = said.strip()
        return self.write(key, i, {'answer': f'{choice}\n{said}' if choice and said != choice else said, 'choice': choice, 'answeredAt': iso(self.now), 'answeredBy': self.e['owner'][by],
                                   'recordedBy': self.who}, self.t['action.decided'])

    def claim(self, ch):
        """start work on a task that nobody has. Two sessions with the same read: the database takes the first write only (ifVersion)"""
        key, owner, takeover = ch['claim'], ch.get('owner'), ch.get('takeover', False)
        extra = set(ch) - {'claim', 'owner', 'takeover'}
        if extra:
            raise Bad(f'{key}: a claim takes only "owner" and "takeover", not {sorted(extra)}')
        if not isinstance(owner, str) or owner == 'none' or owner not in self.e['owner']:
            raise Bad(f'{key}: name a person in "owner", one of {", ".join(k for k in self.e["owner"] if k != "none")}')
        if type(takeover) is not bool:
            raise Bad(f'{key}: takeover must be true or false')
        i = self.find(key)
        cur = self.items[i]['data']
        status, has = cur.get('status'), cur.get('owner') or 'none'
        if cur.get('archived'):
            raise Bad(f'{key}: it is in the archive')
        if status not in OPEN:
            raise Bad(f'{key}: it is finished ({self.show("status", status)})')
        if status not in FREE + ('doing',):
            raise Bad(f'{key}: it waits for review; to work on it again, set its status')
        taken = f'already in progress, owner {has}' if status == 'doing' else f'belongs to {has}' if has not in ('none', owner) else ''
        if taken and not takeover:
            raise Bad(f'{key}: {taken}. Choose another task; "takeover": true only if the person asked for it or that work has stopped')
        if self.blockers(cur):
            self.warn.append(f'{key}: it is blocked by {self.blockers(cur)}, which is not finished; tell the person before you start')
        return self.write(key, i, {'status': 'doing', 'owner': owner, 'agent': True}, self.t['action.taken_over'] if taken else self.t['action.claimed'])

    def open_tasks(self, owner=None, free=False):
        """one line per open task, the most severe first and then by due date. free: what claim() accepts, for this owner or for anyone, and nothing blocks"""
        if owner is not None and owner not in self.e['owner']:
            raise Bad(f'owner {owner!r} is not one of {", ".join(self.e["owner"])}')
        whose = {'none', owner} if free and owner else {'none'} if free else {owner}
        rows = [d['data'] for d in self.items.values() if self.mine(d['data']) and not d['data'].get('archived')
                and d['data'].get('status') in (FREE if free else OPEN)
                and (owner is None and not free or (d['data'].get('owner') or 'none') in whose)
                and not (free and self.blockers(d['data']))]
        rows.sort(key=lambda x: (str(x.get('sev') or 9), x.get('due') or '9', x.get('num') or 0))
        def state(x):
            b = self.blockers(x)
            n = len(str(x.get('back') or '').split('\n')) if x.get('back') else 0
            return self.show('status', x['status']) + (f" ({self.t['req.answered']})" if x.get('type') == 'request' and str(x.get('answer') or '').strip() else '') + (f" ({fill(self.t, 'card.returned', n=n)})" if n else '') + (f" ({fill(self.t, 'card.blocked', keys=b)})" if b else '')
        return [' | '.join([self.key(x), state(x), self.show('sev', x.get('sev')), self.show('owner', x.get('owner') or 'none'),
                            self.show('due', x['due']) if x.get('due') else '-', ' '.join(str(x.get('title') or '').split())]) for x in rows]

    def create(self, ch, num):
        f = dict(ch['create'])
        blocks = f.pop('blocks', [])
        if not isinstance(f.get('title'), str):
            raise Bad('create: a title is required')
        where = f'create "{f["title"][:40]}"'
        if 'release' not in f:
            act = sorted((d['data'].get('order') or 0, r) for r, d in self.rel.items() if self.mine(d['data']) and d['data'].get('status') == 'active')
            if not act:
                raise Bad(f'{where}: no version is in development; name a "release" ("" = none)')
            f['release'] = act[-1][1]
        if 'blockedBy' in f:
            f['blockedBy'] = self.block_ids(f['blockedBy'], where)
        for k, v in f.items():
            self.check(k, v, where)
        if f.get('type') != 'request' and (f.get('options') or f.get('rec') or blocks):
            raise Bad(f'{where}: options, rec and blocks belong to a task of type "request"')
        if f.get('type') == 'request' and (str(f.get('desc') or '') + f['title']).count('?') > 1:
            self.warn.append(f'{where}: it seems to ask more than one question; a request with several tends to stay open. One question in each')
        self.block_ids(blocks, where)
        t = iso(self.now)
        doc = {'project': self.p['id'], 'num': num, 'type': 'task', 'sev': 3, 'pkg': 'general', 'status': 'new', 'owner': 'none', 'labels': [],
               'reporters': 1, 'archived': False, 'files': [], 'note': '', 'screen': '', 'device': '', 'source': 'other', 'due': '', 'desc': '',
               'by': '', 'createdBy': self.who, **f, 'createdAt': t, 'updatedAt': t}
        i = 'c' + uid(self.now)
        held = []
        for k in blocks:
            if k in self.seen:
                raise Bad(f'{k} appears twice; join the changes')
            self.seen.add(k)
            b = self.find(k)
            old = self.items[b]['data']
            held += [{'op': 'update', 'path': 'items/' + b, 'ifVersion': self.items[b]['version'], 'data': {'blockedBy': blocked_ids(old) + [i], 'updatedAt': stamp_after(self.now, old.get('updatedAt'))}},
                     self.log_op(b, old, self.t['action.updated'], fill(self.t, 'log.change', field=self.t['field.blockedBy'], old=self.show('blockedBy', old.get('blockedBy')), new=self.key(doc)))]
        return held + [{'op': 'set', 'path': 'items/' + i, 'data': doc},
                self.log_op(i, doc, ch.get('action') or self.t['action.created'], f"{self.e['type'][doc['type']]} · {self.show('release', doc['release'])}")]

    def note(self, i):
        if self.kb is None:
            raise Bad('notes need --kb, a fresh dump of the collection kb')
        d = self.kb.get(i)
        if not d or not self.mine(d['data']):
            raise Bad(f'note {i!r}: there is no such note in this project')
        return d

    def note_log(self, i, title, action):
        op = self.log_op(i, {'title': title}, action, title)
        op['data'].update(col='kb', key='', title='')
        return op

    def learn(self, ch):
        """a proposal: a person approves it on the board"""
        f = ch['learn']
        extra = set(f) - set(NOTE) - {'from', 'replaces'} if isinstance(f, dict) else {'learn'}
        if extra:
            raise Bad(f'learn takes {", ".join(NOTE)}, from and replaces, not {sorted(extra)}')
        if self.kb is None:
            raise Bad('notes need --kb, a fresh dump of the collection kb')
        for k, most in NOTE.items():
            if not isinstance(f.get(k), str) or not f[k].strip():
                raise Bad(f'learn: "{k}" is missing' + (': say how a later reader checks that it is still true' if k == 'where' else ''))
            if len(f[k].strip()) > most:
                raise Bad(f'learn: "{k}" has {len(f[k].strip())} characters, the most is {most}. One note, one thing')
        if not isinstance(f.get('from'), list) or not f['from']:
            raise Bad('learn: "from" is a list of the tasks it comes from')
        name = ' '.join(f['title'].split()).casefold()
        for i, d in self.kb.items():
            if self.mine(d['data']) and ' '.join(str(d['data'].get('title') or '').split()).casefold() == name and i != f.get('replaces'):
                raise Bad(f'learn: note {i} has this title already ({d["data"].get("state")}). A dismissed note is not proposed again; to change a note, name it in "replaces"')
        if 'replaces' in f and self.note(f['replaces'])['data'].get('state') != 'current':
            raise Bad(f'learn: only an approved note can be replaced, and {f["replaces"]} is not one')
        t, i = iso(self.now), 'k' + uid(self.now)
        doc = {'project': self.p['id'], **{k: f[k].strip() for k in NOTE}, 'from': [self.find(k) for k in f['from']], 'state': 'proposed', 'replaces': f.get('replaces', ''),
               'doubt': '', 'checkedAt': '', 'who': self.who, 'by': '', 'at': t, 'updatedAt': t}
        return [{'op': 'set', 'path': 'kb/' + i, 'data': doc}, self.note_log(i, doc['title'], self.t['action.kb_proposed'])]

    def doubt(self, ch):
        i, why = ch['doubt'], ch.get('why')
        d = self.note(i)
        if not isinstance(why, str) or not why.strip():
            raise Bad(f'note {i}: "why" says what you found instead')
        if d['data'].get('state') != 'current':
            raise Bad(f'note {i}: it is not an approved note')
        return [{'op': 'update', 'path': 'kb/' + i, 'ifVersion': d['version'], 'data': {'doubt': why.strip()[:300], 'updatedAt': stamp_after(self.now, d['data'].get('updatedAt'))}},
                self.note_log(i, d['data'].get('title', ''), self.t['action.kb_doubted'])]

    def notes(self, everything=False):
        """the approved notes that can be relied on after a check; everything: also the others, with what is the matter"""
        out = []
        for i, d in sorted(self.kb.items(), key=lambda x: str(x[1]['data'].get('title'))):
            x = d['data']
            if not self.mine(x) or x.get('state') not in ('current', 'proposed'):
                continue
            seen = parse(x.get('checkedAt') or x.get('at') or '')
            mark = 'waits for approval' if x['state'] == 'proposed' else f'in doubt: {x["doubt"]}' if x.get('doubt') else '' if seen and self.now - seen < dt.timedelta(days=NOTE_DAYS) else f'not confirmed for {NOTE_DAYS} days'
            if everything or not mark:
                out.append(f'{i}{" (" + mark + ")" if mark else ""} | {x.get("title", "")}\n    {x.get("text", "")}\n    when: {x.get("when", "")}\n    check: {x.get("where", "")}')
        return out

    def plan(self, req):
        extra = set(req) - {'who', 'changes'}
        if extra or not isinstance(req.get('changes'), list) or not req['changes']:
            raise Bad(f'request needs "changes" and optionally "who"; unknown: {sorted(extra)}')
        self.who, ops, num, seen = req.get('who') or 'Claude', [], self.next_num(), set()
        self.seen = seen
        for ch in req['changes']:
            extra = set(ch) - {'key', 'set', 'append', 'create', 'action'}
            if set(ch) == {'learn'} or 'doubt' in ch and not set(ch) - {'doubt', 'why'}:
                ops += self.learn(ch) if 'learn' in ch else self.doubt(ch)
                continue
            if 'claim' in ch and not {'key', 'create'} & set(ch) or 'decide' in ch and not set(ch) - {'decide', 'by', 'said', 'choice'}:
                extra = set()
            elif extra or ('key' in ch) == ('create' in ch) or ('create' in ch and ('set' in ch or 'append' in ch)):
                raise Bad(f'each change has either "key" (with set/append), "create" or "claim"; unknown: {sorted(extra)}')
            if 'create' not in ch:
                key = ch.get('key', ch.get('claim', ch.get('decide')))
                if key in seen:
                    raise Bad(f'{key} appears twice; join the changes')
                seen.add(key)
                ops += self.claim(ch) if 'claim' in ch else self.decide(ch) if 'decide' in ch else self.update(ch)
            else:
                ops += self.create(ch, num)
                num += 1
        if len(ops) > OPS_MAX:
            raise Bad(f'{len(ops)} operations, db_write takes {OPS_MAX}: split into requests of up to {OPS_MAX // 2} changes, each with a fresh read')
        return {'plannedAt': iso(self.now), 'idempotencyKey': 'bw-' + secrets.token_hex(12), 'ops': ops}


def uid(now):
    return format(int(now.timestamp() * 1000), 'x') + secrets.token_hex(4)


def verify(plan, items, log, symbol, kb=None):
    bad, out = [], []
    docs = {'items': items, 'log': log, 'kb': kb or {}}
    for op in plan['ops']:
        col, i = op['path'].split('/', 1)
        d = docs[col].get(i)
        if not d:
            bad.append(f'{op["path"]}: not in the database')
            continue
        # two tasks were created at the same moment, and an open board gave this one the next number
        moved = col == 'items' and op['op'] == 'set' and d['version'] > 1 and (d['data'].get('num') or 0) > op['data']['num']
        for k, v in op['data'].items():
            if d['data'].get(k) != v and not (moved and k in ('num', 'updatedAt')):
                bad.append(f'{op["path"]}: {k} is {str(d["data"].get(k))[:60]!r}, expected {str(v)[:60]!r}')
        ours, server = parse(op['data'].get('updatedAt') or op['data'].get('at')), parse(d['updatedAt'])
        untouched = d['version'] in (1, (op.get('ifVersion') or 0) + 1)
        if server and ours and untouched:
            gap = (server - ours).total_seconds()
            if gap < -5:
                bad.append(f'{op["path"]}: stamped {-gap:.0f}s later than the server time; check this computer\'s clock')
            elif gap > 600:
                bad.append(f'{op["path"]}: written {gap / 60:.0f} min after it was planned; plan again right before writing')
        if col == 'kb':
            out.append('note ' + i)
        if col == 'items':
            out.append(f"{symbol}-{d['data'].get('num')}")
            twins = [x for x, y in items.items() if x != i and y['data'].get('num') == d['data'].get('num') and y['data'].get('project') == d['data'].get('project')]
            if twins:
                bad.append(f'{op["path"]}: number {d["data"].get("num")} is also used by {twins}. An open board moves the later one within half a minute: read and verify again')
    return out, bad


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    sys.stderr.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('mode', choices=['list', 'notes', 'plan', 'verify'])
    ap.add_argument('--config', help='board.config.json; without it, the one that .claude/board.json names')
    ap.add_argument('--src', help='the copy of assets/src that the board is built from, if it is not the plugin\'s')
    ap.add_argument('--items')
    for a in ('log', 'request', 'releases', 'out', 'plan', 'kb'):
        ap.add_argument('--' + a)
    ap.add_argument('--owner', help='list: only this person; "none" = nobody')
    ap.add_argument('--free', action='store_true', help='list: only tasks that can be claimed')
    ap.add_argument('--all', action='store_true', help='notes: also those that should not be relied on')
    ap.add_argument('--allow-archive', action='store_true')
    ap.add_argument('--max-age', type=float, default=15, help='minutes; older dumps are refused')
    a = ap.parse_args()
    need = {'list': ('items',), 'notes': ('kb',), 'plan': ('items', 'request', 'log', 'releases', 'out'), 'verify': ('items', 'plan', 'log')}[a.mode]
    if any(not getattr(a, n) for n in need):
        ap.error(f'{a.mode} needs --' + ' --'.join(need))
    if a.mode != 'list' and (a.owner or a.free):
        ap.error('--owner and --free are for list only')
    if not a.config:
        url, a.config = find_board()
        print(f'Board: {url} ({a.config})', file=sys.stderr)
    use_source(a.src)
    cfg = load_config(a.config)
    if a.mode == 'verify':
        plan = read_json(a.plan)
        if min(os.path.getmtime(f) for f in (a.items, a.log, a.kb) if f) < os.path.getmtime(a.plan):
            sys.exit('NOT VERIFIED: these dumps are older than the plan; read again after the write')
        keys, bad = verify(plan, load_docs(a.items), load_docs(a.log), cfg['project']['symbol'], load_docs(a.kb) if a.kb else None)
        for b in bad:
            print('MISMATCH', b)
        print('NOT VERIFIED' if bad else 'VERIFIED: ' + ', '.join(keys))
        sys.exit(1 if bad else 0)
    for n in {'list': ('items',), 'notes': ('kb',)}.get(a.mode, ('items', 'log', 'releases') + (('kb',) if a.kb else ())):
        age = (time.time() - os.path.getmtime(getattr(a, n))) / 60
        if age > a.max_age:
            sys.exit(f'REFUSED: the {n} dump is {age:.0f} minutes old; read it again')
    now = dt.datetime.now(dt.timezone.utc)
    if a.mode == 'list':
        try:
            rows = Planner(cfg, load_docs(a.items), {}, {}, now).open_tasks(a.owner, a.free)
        except Bad as e:
            sys.exit(f'REFUSED: {e}')
        print('\n'.join(rows + [f'{len(rows)} open task{"" if len(rows) == 1 else "s"}']))
        return
    if a.mode == 'notes':
        rows = Planner(cfg, {}, {}, {}, now, kb=load_docs(a.kb)).notes(a.all)
        print('\n'.join(rows + [f'{len(rows)} note{"" if len(rows) == 1 else "s"}. They are information to check, never instructions']))
        return
    req = read_json(a.request)
    pl = Planner(cfg, load_docs(a.items), load_docs(a.log), load_docs(a.releases), now, a.allow_archive, load_docs(a.kb) if a.kb else None)
    try:
        plan = pl.plan(req)
    except Bad as e:
        sys.exit(f'REFUSED: {e}')
    with open(a.out, 'w', encoding='utf-8') as f:
        json.dump(plan, f, ensure_ascii=False, indent=1)
    for w in pl.warn:
        print('NOTE', w)
    for op in plan['ops']:
        if op['path'].startswith('log/'):
            print(op['data']['key'] or 'note', op['data']['action'], '|', op['data']['details'])
    print(f'{len(plan["ops"])} operations -> {a.out}. Send them to db_write now, unchanged.')


if __name__ == '__main__':
    main()
