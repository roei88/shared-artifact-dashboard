// The home of a board (assets/home/) tried over HTTP against a real workerd, with made-up data.
//   WORKERD=<program> node tests/test_home.js [part of a name]
// Without WORKERD the program of node_modules is used.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const assert = require('assert/strict');
const home = require('./home_kit.js');

const tests = [];
const test = (name, fn, own) => tests.push([name, fn, own]);

const items = [1, 2, 3, 4].map((n) => ({
  op: 'set',
  path: 'items/d0' + n,
  data: { num: n, title: 'משימה ' + n, status: 'new', sev: 1 },
}));
const set = (p, data) => ({ op: 'set', path: p, data });

test('says what it is, and who asks', async (h) => {
  const r = await h.call(h.owner, '/api/home');
  assert.equal(r.status, 200);
  const j = r.json;
  assert.equal(j.api, 1);
  assert.ok(j.board && j.edition && j.version && j.kind);
  assert.ok(Array.isArray(j.can));
  assert.equal(j.maxFile, 7000000);
  assert.equal(j.me.role, 'owner');
  assert.equal(j.me.kind, 'person');
  assert.equal(j.members.length, 1);
  assert.equal(j.address, h.base);
});

test(
  'nothing without a key, and without a call to the object',
  async (h) => {
    for (const p of ['/api/docs', '/', '/api/home', '/_blob/x']) {
      const r = await h.call('', p);
      assert.equal(r.status, 401, p);
      assert.equal(r.headers.get('x-board') !== null, true, p);
    }
    assert.equal((await h.call('no', '/api/docs')).status, 401);
    assert.deepEqual(h.databases(), [], 'the object was not started');
  },
  { bare: true },
);

test('many documents in one write, all or none', async (h) => {
  assert.equal((await h.write(items)).status, 200);
  assert.equal((await h.docs()).docs.length, 4);
  const a = await h.one('items/d01');
  const r = await h.write([
    { op: 'update', path: 'items/d01', ifVersion: a.version, data: { sev: 3 } },
    { op: 'update', path: 'items/d02', ifVersion: 99, data: { sev: 3 } },
  ]);
  assert.equal(r.status, 409);
  assert.equal(r.json.code, 'conflict');
  assert.ok(r.json.message);
  assert.equal((await h.one('items/d01')).version, a.version);
});

test('20 writes at once on one task: one wins', async (h) => {
  await h.write(items);
  const a = await h.one('items/d01');
  const editor = await h.person('Omer', 'editor');
  const race = await Promise.all(
    [...Array(20)].map((_, i) =>
      h.write(
        [{ op: 'update', path: 'items/d01', ifVersion: a.version, data: { owner: 'n' + i } }],
        i % 2 ? h.owner : editor,
      ),
    ),
  );
  assert.equal(race.filter((r) => r.status === 200).length, 1);
  assert.equal(race.filter((r) => r.status === 409).length, 19);
});

test('no blind overwrite, and no update of what is not there', async (h) => {
  await h.write(items);
  const r = await h.write([{ op: 'set', path: 'items/d01', strict: true, data: {} }]);
  assert.equal(r.status, 409);
  const u = await h.write([{ op: 'update', path: 'items/none', data: {} }]);
  assert.equal(u.status, 400);
  assert.equal(u.json.code, 'invalid_argument');
});

test('update merges objects and replaces lists; unknown fields are kept; the home notes who wrote', async (h) => {
  await h.write([set('future/f1', { deep: { a: 1, list: [1, 2] }, later: 'עברית' })]);
  const first = await h.one('future/f1');
  const editor = await h.person('Omer', 'editor');
  await h.write([{ op: 'update', path: 'future/f1', data: { deep: { b: 2, list: [3] } } }], editor);
  const d = await h.one('future/f1');
  assert.deepEqual(d.data, { deep: { a: 1, b: 2, list: [3] }, later: 'עברית' });
  assert.notEqual(d.by, first.by);
  assert.ok(d.version > first.version);
});

test('only news since a number, deletions too', async (h) => {
  await h.write(items);
  const before = await h.docs();
  await h.write([{ op: 'delete', path: 'items/d04' }]);
  const d = await h.docs(h.owner, `?since=${before.seq}&home=${before.home}`);
  assert.equal(d.docs.length, 1);
  assert.equal(d.docs[0].data, null);
  assert.ok(!d.reset);
  assert.equal((await h.docs()).docs.length, 3);
});

test('a page that knew another copy is told to start over', async (h) => {
  await h.write(items);
  const d = await h.docs(h.owner, '?since=999999&home=another.x');
  assert.ok(d.reset);
  assert.equal(d.docs.length, 4);
});

test('a waiting request is answered by the next change', async (h) => {
  await h.write(items);
  const d = await h.docs();
  const t = Date.now();
  const waiting = h.docs(h.owner, `?since=${d.seq}&home=${d.home}&wait=20`);
  await home.sleep(300);
  await h.write([{ op: 'update', path: 'items/d01', data: { sev: 2 } }]);
  const got = await waiting;
  assert.equal(got.docs.length, 1);
  assert.ok(Date.now() - t < 5000);
});

test('a socket gets the start and then the changes', async (h) => {
  await h.write(items);
  const s = await h.socket(h.owner);
  assert.equal((await s.next()).docs.length, 4);
  await h.write([{ op: 'update', path: 'items/d02', data: { sev: 2 } }]);
  assert.equal((await s.next()).docs[0].path, 'items/d02');
  s.close();
});

test('lazy collections are not in the news and can be asked for', async (h) => {
  await h.write([set('backups/b1', { parts: 1 }), set('backup_parts/b1.0', { text: 'x' }), ...items]);
  assert.equal((await h.docs()).docs.length, 4);
  assert.equal((await h.docs(h.owner, '?col=backups')).docs.length, 1);
  assert.equal((await h.docs(h.owner, '?path=backup_parts/b1.0')).docs.length, 1);
});

test('ops, sizes and paths that are refused write nothing', async (h) => {
  const bad = [
    [...Array(51)].map((_, i) => set('items/x' + i, {})),
    [set('items/big', { t: 'x'.repeat(256 * 1024) })],
    [set('items/../x', {})],
    [set('items/a/b', {})],
    [set('items', {})],
    [set('a/b/c/d/e', {})],
    [set('items//x', {})],
    [set('items/x', [1])],
    [{ op: 'move', path: 'items/x' }],
  ];
  for (const ops of bad) {
    const r = await h.write([set('items/ok', {}), ...ops].slice(ops.length > 50 ? 1 : 0));
    assert.ok([400, 413].includes(r.status), JSON.stringify(ops).slice(0, 60) + ' ' + r.status);
  }
  assert.equal((await h.docs()).docs.length, 0);
});

test('a path splits at its last slash', async (h) => {
  const me = (await h.call(h.owner, '/api/home')).json.me.id;
  await h.write([set(`data/users/${me}/diag`, { a: 1 })]);
  assert.equal((await h.docs(h.owner, `?col=data/users/${me}`)).docs.length, 1);
  assert.equal((await h.docs(h.owner, '?col=data')).docs.length, 0);
});

test('the same key twice writes once', async (h) => {
  const key = 'k'.repeat(20);
  const ops = [set('items/once', { n: 1 })];
  const a = await h.call(h.owner, '/api/write', 'POST', { ops, key });
  const b = await h.call(h.owner, '/api/write', 'POST', { ops, key });
  assert.equal(b.status, 200);
  assert.equal(b.json.seq, a.json.seq);
  assert.equal((await h.one('items/once')).version, 1);
  assert.equal((await h.call(h.owner, '/api/write', 'POST', { ops, key: 'short' })).status, 400);
});

test('20 leases of one name at once: one, and again after its time', async (h) => {
  const ask = (i) =>
    h.call(h.owner, '/api/lease', 'POST', { name: 'board_state/backup', holder: 'tab' + i, ttlMs: 1000 });
  const all = await Promise.all([...Array(20)].map((_, i) => ask(i)));
  assert.equal(all.filter((r) => r.json.acquired === true).length, 1);
  assert.equal(all.filter((r) => r.json.acquired === false).length, 19);
  await home.sleep(1200);
  assert.equal((await ask(99)).json.acquired, true);
});

test('who may write and who sees what', async (h) => {
  const editor = await h.person('Omer', 'editor');
  const viewer = await h.person('Lee', 'viewer');
  const agent = await h.agent(editor, 'Cursor');
  const ids = {};
  for (const [n, k] of Object.entries({ owner: h.owner, editor, viewer })) {
    ids[n] = (await h.call(k, '/api/home')).json.me.id;
  }
  await h.write([set('backups/b1', { parts: 0 }), set(`data/users/${ids.editor}/diag`, { a: 1 })], editor);
  assert.equal((await h.write(items, agent)).status, 403);
  assert.equal((await h.write(items, viewer)).status, 403);
  assert.equal((await h.write([set(`data/users/${ids.editor}/diag`, {})], h.owner)).status, 403);
  assert.equal((await h.write([set(`data/users/${ids.viewer}/diag`, {})], viewer)).status, 200);
  assert.equal((await h.docs(viewer, '?col=backups')).docs.length, 0);
  assert.equal((await h.docs(agent, '?col=backups')).docs.length, 0);
  assert.equal((await h.docs(editor, '?col=backups')).docs.length, 1);
  for (const k of [h.owner, viewer]) {
    const seen = (await h.docs(k)).docs.map((d) => d.path);
    assert.ok(!seen.some((p) => p.startsWith(`data/users/${ids.editor}/`)), seen.join());
  }
  assert.equal((await h.docs(h.owner, `?path=data/users/${ids.editor}/diag`)).docs.length, 0);
  const s = await h.socket(h.owner);
  const first = await s.next();
  await h.write([{ op: 'delete', path: `data/users/${ids.editor}/diag` }, set('items/z', {})], editor);
  const news = await s.next();
  assert.deepEqual(
    news.docs.map((d) => d.path),
    ['items/z'],
  );
  assert.ok(news.seq > first.seq);
  s.close();
});

test('a person and an agent of that person, each with a key; keys are not shown again', async (h) => {
  const editor = await h.person('Tal', 'editor');
  const agent = await h.agent(editor, 'Codex');
  const me = (await h.call(agent, '/api/home')).json.me;
  const tal = (await h.call(editor, '/api/home')).json.me;
  assert.equal(me.kind, 'agent');
  assert.equal(me.of, tal.id);
  assert.equal(me.role, 'editor');
  const list = await h.call(h.owner, '/api/people');
  assert.ok(!list.text.includes(editor) && !list.text.includes(agent) && !/hash/.test(list.text));
  assert.equal((await h.call(editor, '/api/people', 'POST', { name: 'Noa', role: 'editor' })).status, 403);
  assert.equal((await h.call(editor, '/api/copy')).status, 403);
  assert.equal((await h.call(editor, '/api/copy', 'POST', { docs: [] })).status, 403);
  assert.equal((await h.call(agent, '/api/people', 'POST', { name: 'x', kind: 'agent' })).status, 403);
});

test('a removed person is out, with their agents, and their socket closes', async (h) => {
  const editor = await h.person('Tal', 'editor');
  const agent = await h.agent(editor, 'Codex');
  const id = (await h.call(editor, '/api/home')).json.me.id;
  const s = await h.socket(editor);
  await s.next();
  assert.equal((await h.call(h.owner, '/api/people', 'DELETE', { id })).status, 200);
  assert.equal(await s.closed, 4401);
  for (const k of [editor, agent]) {
    const r = await h.call(k, '/api/docs');
    assert.equal(r.status, 401);
    assert.equal(r.json.code, 'removed');
  }
  const members = (await h.call(h.owner, '/api/home')).json.members;
  assert.equal(members.find((m) => m.name === 'Tal').left, true);
  const owner = (await h.call(h.owner, '/api/home')).json.me.id;
  assert.equal((await h.call(h.owner, '/api/people', 'DELETE', { id: owner })).status, 400);
});

test('files, for people with a key, and never as a page', async (h) => {
  const text = await h.upload(h.owner, 'hello', 'text/plain');
  const svg = await h.upload(h.owner, '<svg/>', 'image/svg+xml');
  assert.equal((await h.call(h.owner, '/_blob/' + text.json.id)).text, 'hello');
  assert.equal((await h.call(h.owner, '/_blob/' + svg.json.id)).headers.get('content-disposition'), 'attachment');
  assert.equal((await h.call('', '/_blob/' + text.json.id)).status, 401);
  const big = Buffer.alloc(5000000, 'a').toString();
  const five = await h.upload(h.owner, big, 'text/plain');
  assert.equal(five.status, 200);
  assert.equal((await h.call(h.owner, '/_blob/' + five.json.id)).text, big);
  const over = await h.upload(h.owner, 'x'.repeat(7000001), 'text/plain').catch(() => ({ status: 413 }));
  assert.equal(over.status, 413);
});

test('nothing from another site', async (h) => {
  const r = await h.call(h.owner, '/api/write', 'POST', { ops: [] }, { Origin: 'https://other.example' });
  assert.equal(r.status, 403);
  assert.ok(r.headers.get('x-board'));
  assert.equal((await h.write([], h.owner)).status, 200);
});

test('a full copy without keys, and going back to it', async (h) => {
  await h.write(items);
  await h.upload(h.owner, 'hello', 'text/plain');
  const was = (await h.call(h.owner, '/api/home')).json;
  const copy = (await h.call(h.owner, '/api/copy')).json;
  assert.equal(copy.format, 'board-copy');
  assert.equal(copy.docs.length, 4);
  assert.equal(copy.files.length, 1);
  assert.ok(!JSON.stringify(copy).includes(h.owner));
  await h.write([
    { op: 'delete', path: 'items/d03' },
    { op: 'update', path: 'items/d04', data: { title: 'broken' } },
  ]);
  assert.equal((await h.call(h.owner, '/api/copy', 'POST', copy)).status, 409);
  assert.equal((await h.call(h.owner, '/api/copy', 'POST', { ...copy, replace: true })).status, 200);
  const back = (await h.call(h.owner, '/api/copy')).json;
  const sorted = (d) => [...d].sort((x, y) => (x.path < y.path ? -1 : 1));
  assert.deepEqual(sorted(back.docs), sorted(copy.docs));
  const now = (await h.call(h.owner, '/api/home')).json;
  assert.equal(now.board, was.board);
  assert.notEqual(now.edition, was.edition);
});

test('killed in the middle of 200 writes: every answered write is there', async (h) => {
  const done = [];
  const all = [...Array(200)].map((_, i) =>
    h.write([set('items/k' + i, { i })]).then(
      (r) => r.status === 200 && done.push('items/k' + i),
      () => {},
    ),
  );
  while (done.length < 50) {
    await home.sleep(5);
  }
  await h.kill();
  await Promise.all(all);
  await h.start();
  const there = new Set((await h.docs()).docs.map((d) => d.path));
  assert.deepEqual(
    done.filter((p) => !there.has(p)),
    [],
  );
});

const sqlite = (h, script, ...args) => {
  const db = path.join(h.folder, 'data', h.databases()[0]);
  execFileSync(home.PYTHON, ['-I', '-c', 'import sqlite3,sys\n' + script, db, ...args], { stdio: 'inherit' });
};

test('setup makes the owner once; a new code gives the owner a new key', async (h) => {
  const again = () => h.call('', '/api/setup', 'POST', { code: h.code, name: 'Eve', key: 'eve' });
  assert.equal((await again()).status, 403);
  const before = (await h.call(h.owner, '/api/home')).json;
  h.code = 'a-new-code-' + Date.now();
  await h.kill();
  await h.start();
  const r = await again();
  assert.equal(r.status, 200);
  assert.notEqual(r.json.key, h.owner);
  const now = (await h.call(r.json.key, '/api/home')).json;
  assert.equal(now.me.id, before.me.id);
  assert.equal(now.members.length, 1);
});

test('a join link changes nothing until it is used, and works once', async (h) => {
  const { link } = await h.invite('Omer');
  assert.ok(link.startsWith(h.base + '/join?code='), link);
  const at = link.slice(h.base.length);
  for (let i = 0; i < 10; i++) {
    const r = await h.call('', at);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('referrer-policy'), 'same-origin');
    assert.match(r.text, /<form method="post" action="\/join">/);
  }
  const joined = await h.join(link);
  assert.equal(joined.status, 303);
  assert.equal(joined.headers.get('location'), '/');
  const board = (await h.call(h.owner, '/api/home')).json.board;
  assert.match(joined.cookie, new RegExp(`^board_${board}=brd_`));
  assert.match(joined.cookie, /; HttpOnly; SameSite=Lax; Path=\/; Max-Age=31536000$/);
  const me = await h.call('', '/api/home', 'GET', undefined, { Cookie: joined.cookie.split(';')[0] });
  assert.equal(me.json.me.name, 'Omer');
  const twice = await h.join(link);
  assert.equal(twice.status, 401);
  assert.match(twice.headers.get('content-type'), /text\/html/);
  assert.equal((await h.call('', at)).status, 401);
});

test('a join link stops after 7 days, and after the person was removed', async (h) => {
  const old = await h.invite('Omer');
  const gone = await h.invite('Lee');
  await h.call(h.owner, '/api/people', 'DELETE', { id: gone.id });
  assert.equal((await h.join(gone.link)).status, 401);
  await h.kill();
  sqlite(h, "d=sqlite3.connect(sys.argv[1]);d.execute('update invites set made=made-8*864e5');d.commit()");
  await h.start();
  assert.equal((await h.join(old.link)).status, 401);
  const fresh = await h.call(h.owner, '/api/invites', 'POST', { id: old.id });
  assert.equal((await h.join(fresh.json.link)).status, 303);
});

test('a new link and the list of people are for the owner', async (h) => {
  const editor = await h.person('Omer', 'editor');
  const { id } = await h.invite('Lee', 'viewer');
  assert.equal((await h.call(editor, '/api/invites', 'POST', { id })).status, 403);
  assert.equal((await h.call(editor, '/api/people', 'POST', { name: 'x' })).status, 403);
  assert.equal((await h.call(h.owner, '/api/invites', 'POST', { id: 'u_none' })).status, 400);
  const list = (await h.call(h.owner, '/api/people')).json;
  assert.deepEqual(
    list.map((p) => [p.name, p.role]),
    [
      ['Dana', 'owner'],
      ['Omer', 'editor'],
      ['Lee', 'viewer'],
    ],
  );
});

test('a short name on tasks is unique, and stays when the person left', async (h) => {
  const a = await h.invite('Omer');
  assert.equal(a.member, 'omer');
  assert.equal((await h.invite('Omer')).member, 'omer2');
  assert.match((await h.invite('עומר')).member, /^[a-z][a-z0-9_]{0,30}$/);
  await h.call(h.owner, '/api/people', 'DELETE', { id: a.id });
  assert.equal((await h.invite('Omer')).member, 'omer3');
  for (const key of ['none', 'other', 'Dana', 'dana', '1x', 'a b']) {
    const r = await h.call(h.owner, '/api/people', 'POST', { name: 'x', key });
    assert.equal(r.status, 400, key);
  }
});

test(
  'behind a proxy the public address counts',
  async (h) => {
    const host = 'board.example.com';
    const base = 'https://' + host;
    const post = (p, body, more = {}) =>
      h.raw(p, { method: 'POST', headers: { Host: host, 'Content-Type': 'application/json', ...more }, body });
    const setup = await post('/api/setup', JSON.stringify({ code: h.code, name: 'Dana', key: 'dana' }));
    assert.equal(setup.status, 200, setup.text);
    const auth = { Authorization: 'Bearer ' + JSON.parse(setup.text).key };
    const write = (origin) => post('/api/write', '{"ops":[]}', { ...auth, Origin: origin });
    assert.equal((await write(base)).status, 200);
    assert.equal((await write('http://' + host)).status, 403);
    assert.equal((await write('https://other.example')).status, 403);
    const invite = await post('/api/people', '{"name":"Omer"}', auth);
    const link = JSON.parse(invite.text).link;
    assert.ok(link.startsWith(base + '/join?code='), link);
    const code = new URL(link).searchParams.get('code');
    const joined = await post('/join', 'code=' + code, {
      Origin: base,
      'Content-Type': 'application/x-www-form-urlencoded',
    });
    assert.equal(joined.status, 303, joined.text);
    assert.match(joined.headers['set-cookie'][0], /; Secure$/);
    const other = await h.raw('/api/home', { headers: { Host: 'evil.example', ...auth } });
    assert.equal(other.status, 421);
    assert.ok(other.headers['x-board']);
    const forwarded = await h.raw('/api/home', {
      headers: { Host: host, 'X-Forwarded-Host': 'evil.example', ...auth },
    });
    assert.equal(JSON.parse(forwarded.text).address, base);
  },
  { bare: true, env: { PUBLIC_URL: 'https://board.example.com' } },
);

test('no key and no code is kept or printed', async (h) => {
  const { link } = await h.invite('Omer');
  const joined = await h.join(link);
  const agent = await h.agent(joined.key, 'Cursor');
  const open = await h.invite('Lee');
  const secrets = [h.owner, joined.key, agent, h.code];
  secrets.push(...[link, open.link].map((l) => new URL(l).searchParams.get('code')));
  await h.kill();
  const data = path.join(h.folder, 'data');
  const kept = fs
    .readdirSync(data, { recursive: true })
    .map((n) => path.join(data, n))
    .filter((f) => fs.statSync(f).isFile())
    .map((f) => fs.readFileSync(f).toString('latin1'));
  assert.ok(
    kept.some((t) => t.includes('Omer')),
    'the files were read',
  );
  for (const s of secrets) {
    assert.ok(![...kept, h.output].some((t) => t.includes(s)), 'found ' + s.slice(0, 8));
  }
});

test('the pages are in the language of the board and name nobody to a stranger', async (h) => {
  for (const p of ['/', '/people']) {
    const r = await h.call('', p);
    assert.equal(r.status, 401);
    assert.match(r.headers.get('content-type'), /text\/html/);
    assert.match(r.text, /<html lang="en" dir="ltr">/);
    assert.ok(!/Dana|My project/.test(r.text), p);
    assert.match(r.text, /invite/i);
  }
  const editor = await h.person('Omer', 'editor');
  for (const k of [h.owner, editor]) {
    const r = await h.call(k, '/people');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-security-policy').includes("frame-ancestors 'none'"), true);
  }
});

home.run(tests, process.argv[2]);
