// Board tests: edits that are saved, sent again, merged, and numbers that are given out.

module.exports = (t, tools) => {
  const {
    LS,
    T,
    again,
    cards,
    change,
    changeNow,
    data,
    failing,
    hook,
    kept,
    ok,
    openCard,
    other,
    saved,
    sleep,
    toastText,
    two,
    val,
    writes,
  } = tools;
  t('2', {}, async (p) => {
    await p.until(cards);
    await p.click('#btn-create');
    await p.type('#f-title', 'test task');
    await p.click('#f-submit');
    const w = await p.until(() => window.__m.writes.filter((w2) => w2[1] === 'items' && w2[0] === 'set')[0]);
    await p.until(() => window.__m.writes.some((w3) => w3[1] === 'log'));
    const l = await p.run(writes, 'set', 'log');
    const max = Math.max(...Object.values(data.items).map((x) => x.num));
    const key = await p.until(() => {
      const c = [...document.querySelectorAll('#items .card.item')].find((x) => x.textContent.includes('test task'));
      return c && (/[A-Z][A-Z0-9]{1,4}-\d+/.exec(c.textContent) || [])[0];
    });
    ok(
      w && w[3].num === max + 1 && l.length === 1 && l[0][3].key === key,
      '2 new task: next number ' + (w && w[3].num) + ', shown as ' + key + ', one log entry',
    );
  });
  t('10', { first: true }, async (p) => {
    await p.until(cards);
    await p.click('#items .card.item summary');
    await p.run(() => {
      window.__m.failWrites = true;
    });
    const id = await p.run(() => {
      const c = document.querySelector('#items .card.item.is-open');
      const s = [...c.querySelectorAll('select')].find((s3) => [...s3.options].some((o) => o.value === 'doing'));
      s.value = 'doing';
      s.dispatchEvent(new Event('change', { bubbles: true }));
      return c.dataset.id;
    });
    await p.until(() => window.__m.writes.some((w) => w[0] === 'failed' && w[1] === 'items'));
    await sleep(300);
    const lost = await p.run((id2) => window.__m.store.items[id2].d.status, id);
    await p.run(() => {
      window.__m.failWrites = false;
    });
    const saved2 = await p.until((id3) => window.__m.store.items[id3].d.status === 'doing', [id], 75000);
    ok(lost !== 'doing' && saved2, '10 a save that failed is kept and sent again by itself');
  });
  const withNote = { ...data, items: { ...data.items, s2: { ...data.items.s2, note: 'a\nb' } } };
  t('17', { first: true }, async (p) => {
    await p.until(cards);
    // like the platform: the page's own write shows at once, marked as pending, and is taken back when it fails
    await hook(p, 'items', async (real, op, d, id) => {
      const m = window.__m;
      if (window.__good) {
        return real();
      }
      const all = Object.keys(m.store.items).map((k) => ({
        id: k,
        d: k === id ? { ...m.store.items[k].d, ...d } : m.store.items[k].d,
      }));
      const s = m.snapOf(all);
      s.metadata = { fromCache: false, hasPendingWrites: true };
      m.emit('items', false, s);
      await new Promise((r) => setTimeout(r, 400));
      m.emit('items');
      throw { code: 'unavailable' };
    });
    await change(p, 'e-status-s1', 'doing');
    await sleep(1200);
    await p.run(() => {
      window.__good = 1;
    });
    ok(
      await saved(p, 's1', 'status', 'doing'),
      '17 a change that showed as pending and then failed is still sent again',
    );
  });
  t('18', { first: true }, async (p) => {
    await p.until(cards);
    await hook(p, 'items', async (real) => {
      window.__n = (window.__n || 0) + 1;
      await new Promise((r) => setTimeout(r, 300));
      if (window.__n === 2) {
        throw { code: 'unavailable' };
      }
      return real();
    });
    await change(p, 'e-status-s1', 'doing');
    await change(p, 'e-status-s1', 'new');
    await sleep(1500);
    const mid = await val(p, 'items', 's1', 'status');
    ok(
      mid === 'doing' && (await saved(p, 's1', 'status', 'new')),
      '18 changed and changed back: when only the second save fails, it is sent again',
    );
  });
  t('21', {}, async (p) => {
    await p.until(cards);
    await hook(p, 'items', async (real) => {
      await real();
      if (!window.__lost) {
        window.__lost = 1;
        throw { code: 'unavailable' };
      }
    });
    await p.click('#btn-create');
    await p.type('#f-title', 'only once');
    await p.click('#f-submit');
    await sleep(2500);
    const n = await p.run(() => Object.values(window.__m.store.items).filter((x) => x.d.title === 'only once').length);
    ok(n === 1, '21 a new task whose answer was lost is not created twice (' + n + ')');
  });
  t('22', {}, async (p) => {
    await p.until(cards);
    await p.run(
      (k) =>
        localStorage.setItem(
          k,
          JSON.stringify({
            deleted: { s1: new Date(Date.now() - 120000).toISOString() },
            deletedRel: { 0.9: new Date(Date.now() - 120000).toISOString() },
          }),
        ),
      LS,
    );
    await again(p);
    await p.until(cards);
    await sleep(300);
    const item = await p.run(() => !!document.querySelector('#items [data-id="s1"]'));
    await p.click('#relpanel .vb-pick');
    const rel = await p.run(() => document.querySelector('#vb-menu').textContent.includes('0.9'));
    ok(
      item && rel,
      '22 a deletion that never reached the database does not hide the task or the version for good ' +
        JSON.stringify({ item, rel }),
    );
  });
  t('23', { canWrite: false, owner: false }, async (p) => {
    await p.until(cards);
    await sleep(300);
    await change(p, 'e-note-s1', 'typed without access');
    await sleep(200);
    await openCard(p, 'e-note-s1');
    const note = await p.run(() => document.getElementById('e-note-s1').value);
    await p.click('#tt-inbox');
    await p.type('#inb-s4', 'my answer');
    await p.click('#inbox .ask-acts .primary');
    await sleep(200);
    await again(p);
    await p.until(cards);
    await openCard(p, 'e-note-s1');
    const r = await p.run(() => ({
      note: document.getElementById('e-note-s1').value,
      ans: (document.getElementById('inb-s4') || {}).value,
    }));
    ok(
      note === 'typed without access' && r.note === note && r.ans === 'my answer',
      '23 text typed without access to save stays as a draft, also after a reload ' + JSON.stringify(r),
    );
  });
  t('24', { first: true }, async (p) => {
    await p.until(cards);
    await p.run((k) => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (a, b) {
        if (a === k) {
          throw new Error('QuotaExceededError');
        }
        return set.call(this, a, b);
      };
      window.__m.failWrites = true;
    }, LS);
    await change(p, 'e-status-s1', 'doing');
    await sleep(300);
    await p.run(() => {
      window.__m.failWrites = false;
    });
    ok(
      await saved(p, 's1', 'status', 'doing'),
      '24 with the browser storage blocked or full, a save that failed is still sent again',
    );
  });
  t('25', {}, async (p) => {
    await p.until(cards);
    await hook(p, 'items', (real) => {
      if (window.__hung) {
        return real();
      }
      window.__hung = 1;
      return new Promise((_, no) => {
        window.__release = () => no({ code: 'unavailable' });
      });
    });
    await change(p, 'e-status-s1', 'doing');
    await change(p, 'e-status-s1', 'fixed');
    const sent = await saved(p, 's1', 'status', 'fixed');
    await other(p, 's1', { status: 'closed' });
    await sleep(300);
    await p.run(() => window.__release());
    await sleep(700);
    const end = await val(p, 'items', 's1', 'status');
    ok(
      sent && end === 'closed',
      '25 a save that never answers does not hold back the next one, nor let it land later over a newer change (' +
        end +
        ')',
    );
  });
  t('26', { first: true, data: withNote }, async (p) => {
    await p.until(cards);
    await p.run(() => {
      window.__m.failWrites = true;
    });
    await change(p, 'e-note-s2', 'a\nb\nmine');
    await sleep(200);
    await other(p, 's2', { note: 'theirs 1\na\nb' });
    await p.until(() => window.__m.writes.filter((w) => w[0] === 'failed' && w[1] === 'items').length > 1, [], 60000);
    await other(p, 's2', { note: 'theirs 1\ntheirs 2\na\nb' });
    await sleep(200);
    await p.run(() => {
      window.__m.failWrites = false;
    });
    await p.until(() => window.__m.store.items.s2.d.note.includes('mine'), [], 75000);
    const v = await val(p, 'items', 's2', 'note');
    ok(
      v === 'theirs 1\ntheirs 2\na\nb\nmine',
      '26 two people write in one note while saving fails: every line is kept, once ' + JSON.stringify(v),
    );
  });
  t('27', { first: true }, async (p) => {
    await p.until(cards);
    await p.run(() => {
      window.__m.failWrites = true;
    });
    await change(p, 'e-lbl-s2', 'mine');
    await sleep(200);
    await other(p, 's2', { labels: ['theirs'] });
    await sleep(200);
    await p.run(() => {
      window.__m.failWrites = false;
    });
    ok(
      await saved(p, 's2', 'labels', ['theirs', 'mine']),
      '27 labels (and files) that two people added are both kept when a save is sent again ' +
        JSON.stringify(await val(p, 'items', 's2', 'labels')),
    );
  });
  t('28', { data: withNote }, async (p) => {
    await p.until(cards);
    await other(p, 's2', { note: 'theirs\na\nb', labels: ['theirs'] }, true);
    await openCard(p, 'e-note-s2');
    // both in one step of the page: on a slow machine the other label would reach the field between them, and be typed over
    await p.run(() => {
      for (const [id, v] of [
        ['e-note-s2', 'a\nb\nmine'],
        ['e-lbl-s2', 'mine'],
      ]) {
        const e = document.getElementById(id);
        e.value = v;
        for (const n of ['input', 'change']) {
          e.dispatchEvent(new Event(n, { bubbles: true }));
        }
      }
    });
    await sleep(1200);
    const r = [await val(p, 'items', 's2', 'note'), await val(p, 'items', 's2', 'labels')];
    ok(
      JSON.stringify(r) === JSON.stringify(['theirs\na\nb\nmine', ['theirs', 'mine']]),
      '28 a text or label save first reads what is there, so a change that is not on this screen yet survives ' +
        JSON.stringify(r),
    );
  });
  const put = (p, col, id, d) =>
    p.run(
      (col2, id4, d2) => {
        const m = window.__m;
        const x = (m.store[col2] || {})[id4];
        m.mute = true;
        m.apply([{ op: 'set', path: col2 + '/' + id4, ifVersion: x ? x.v : undefined, data: d2 }]);
        m.mute = false;
      },
      col,
      id,
      d,
    );
  t('29', { data: two }, async (p) => {
    await p.until(cards);
    await p.click('#pp-btn');
    await p.click('#pp-menu .pp-it', 1);
    await p.click('#pp-btn');
    await p.click('#pp-menu .pp-edit');
    await put(p, 'projects', 'abc', { ...two.projects.abc, icon: 'data:image/png;base64,AAAA' });
    await p.run(() => {
      document.getElementById('pp-name').value = 'Renamed';
    });
    await p.click('#pp-form .primary');
    await sleep(400);
    const r = [await val(p, 'projects', 'abc', 'name'), await val(p, 'projects', 'abc', 'icon')];
    ok(
      r[0] === 'Renamed' && r[1],
      '29 renaming a project leaves the icon that someone else just set ' + JSON.stringify(r),
    );
  });
  t('30', {}, async (p) => {
    await p.until(cards);
    await put(p, 'projects', 'xyz', { name: 'Theirs', symbol: 'XYZ', icon: '' });
    await p.click('#pp-btn');
    await p.click('#pp-menu .rel.add');
    await p.type('#pp-name', 'Mine');
    await p.type('#pp-sym', 'XYZ');
    await p.click('#pp-form .primary');
    await sleep(400);
    const proj = await val(p, 'projects', 'xyz', 'name');
    ok(proj === 'Theirs', '30 a new project never replaces one that already exists in the database (' + proj + ')');
  });
  t('237', { data: two }, async (p) => {
    await p.until(cards);
    await p.click('#pp-btn');
    await p.click('#pp-menu .pp-it', 1);
    await p.click('#pp-btn');
    await p.click('#pp-menu .pp-edit');
    await p.run(() => {
      document.getElementById('pp-sym').value = 'NEW';
    });
    await p.click('#pp-form .primary');
    await p.click('.cf-dlg button');
    await sleep(500);
    const r = [await val(p, 'projects', 'abc', 'symbol'), await val(p, 'projects', 'abc', 'aliases')];
    ok(
      r[0] === 'NEW' && r[1].join() === two.projects.abc.symbol,
      '237 the symbol of a project changes, and the old one is kept ' + JSON.stringify(r),
    );
  });
  t('239', { data: two }, async (p) => {
    await p.until(cards);
    await p.click('#pp-btn');
    await p.click('#pp-menu .pp-it', 1);
    await p.click('#pp-btn');
    await p.click('#pp-menu .pp-edit');
    // someone else changes the letters while the form is open
    await put(p, 'projects', 'abc', { ...two.projects.abc, symbol: 'ZZZ', aliases: [two.projects.abc.symbol] });
    await p.run(() => {
      document.getElementById('pp-sym').value = 'NEW';
    });
    await p.click('#pp-form .primary');
    await p.click('.cf-dlg button');
    await sleep(500);
    const had = await val(p, 'projects', 'abc', 'aliases');
    ok(
      had.includes('ZZZ') && had.includes(two.projects.abc.symbol),
      '239 letters that someone else gave meanwhile are kept too ' + JSON.stringify(had),
    );
  });
  t('241', { data: two }, async (p) => {
    await p.until(cards);
    await p.click('#tt-tools');
    await p.click('#bk2-now');
    await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    // the symbol changes after the backup
    await put(p, 'projects', 'abc', { ...two.projects.abc, symbol: 'NEW', aliases: [two.projects.abc.symbol] });
    await p.run(() => window.__m.emit('projects'));
    await sleep(300);
    await p.click('#bk2-list .bk-row button');
    await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 1);
    await p.click('#bk2-all');
    await p.click('#bk2-diff .danger.solid');
    await p.click('.cf-dlg .danger.solid');
    await sleep(1500);
    const r = [await val(p, 'projects', 'abc', 'symbol'), await val(p, 'projects', 'abc', 'aliases')];
    ok(
      r[0] === two.projects.abc.symbol && [].concat(r[1]).join() === 'NEW',
      '241 a backup brings an earlier symbol back, and the later one still finds its tasks ' + JSON.stringify(r),
    );
  });
  t('242', {}, async (p) => {
    await p.until(cards);
    await p.click('#btn-create');
    await p.type('#f-title', 'half written');
    await p.click('#pp-btn');
    await p.click('#pp-menu .add');
    await p.type('#pp-name', 'Two');
    await p.type('#pp-sym', 'TWO');
    await p.click('#pp-form .primary');
    await sleep(500);
    const r = await p.run(() => ({
      title: document.getElementById('f-title').value,
      releases: [...document.getElementById('f-rel').options].map((o) => o.value),
    }));
    ok(
      r.title === 'half written' && r.releases.join() === 'none',
      '242 a new project while the form is open: the text stays, the versions are those of the new project ' +
        JSON.stringify(r),
    );
  });
  const onlyV1 = { ...data, items: {}, releases: { v1: { name: 'v1', status: 'active', order: 1 } } };
  t('243', { data: onlyV1 }, async (p) => {
    const offered = async () => {
      await p.click('#relpanel .vb-add');
      return p.until(() => (document.getElementById('nr-name') || {}).value);
    };
    await p.until(() => !!document.querySelector('#relpanel .vb-add'));
    const first = await offered();
    await p.click('#nr-pop button:not(.primary)');
    await put(p, 'releases', 'beta', { name: 'beta', status: 'planned', order: 2 });
    await p.run(() => window.__m.emit('releases'));
    await sleep(300);
    const second = await offered();
    ok(
      first === 'v1.1' && second === 'beta 2',
      '243 the name offered for a new version ' + JSON.stringify([first, second]),
    );
  });
  const logged = (n, key, pid = 'main') => ({
    project: pid,
    at: '2026-01-' + String(n).padStart(2, '0') + 'T10:00:00.000Z',
    who: 'Dana',
    by: '',
    col: 'items',
    itemId: 'gone' + n,
    key,
    title: 'entry ' + n,
    action: 'changed',
    details: '',
  });
  // PRJ-99 and ABC-50 were deleted: only their old entries remember the numbers
  const full = {
    ...two,
    log: Object.fromEntries(
      [
        logged(1, 'PRJ-99'),
        logged(2, 'ABC-50', 'abc'),
        ...[3, 4, 5, 6, 7, 8, 9, 10].map((n) => logged(n, 'PRJ-1')),
      ].map((e, i) => ['l' + String(i + 1).padStart(2, '0'), e]),
    ),
  };
  const used = () =>
    ['items', 'releases', 'projects', 'log'].reduce((sum, col) => sum + Object.keys(window.__m.store[col]).length, 0);
  const room = async (p, share, more) => {
    const n = await p.run(used);
    await p.run((o) => (window.BOARD_ROOM = o), { limit: Math.round(n / share), keep: 3, ...more });
    await p.run(() => window.__m.emit('log'));
    await sleep(500);
  };
  t('244', { data: full }, async (p) => {
    await p.until(cards);
    const seen = () =>
      p.run(() => {
        const line = document.getElementById('room');
        return [line ? line.textContent : '', !!document.getElementById('room-del')];
      });
    await room(p, 0.5);
    const below = [...(await seen()), await toastText(p)];
    await room(p, 0.81);
    const above = [...(await seen()), await toastText(p)];
    ok(
      !below[0] && !below[1] && !below[2].includes('getting full'),
      '244 below 80% nothing is said ' + JSON.stringify(below),
    );
    ok(
      /\d+.*\d+/.test(above[0]) && above[1] && !!above[2],
      '244 from 80% a line, a button and a message ' + JSON.stringify(above),
    );
  });
  t('245', { data: full }, async (p) => {
    await p.until(cards);
    // the home says "too fast" for a while: the deleting waits and goes on
    await hook(p, 'log', (real, op) => {
      window.refused = window.refused || 0;
      if (op === 'delete' && window.refused < 3) {
        window.refused++;
        return Promise.reject(Object.assign(new Error('too fast'), { code: 'resource_exhausted' }));
      }
      return real();
    });
    await room(p, 0.9, { wait: 100 });
    await p.click('#tt-log');
    await p.click('#room-del');
    await p.click('.cf-dlg .danger.solid');
    await p.until(() => !document.querySelector('#room-del[disabled]') && window.refused === 3, [], 20000);
    await sleep(1500);
    const left = await p.run(() =>
      Object.values(window.__m.store.log)
        .map((x) => x.d.title)
        .sort(),
    );
    ok(
      left.join() === 'entry 1,entry 10,entry 2,entry 8,entry 9',
      '245 the oldest entries go; the newest and the highest number of each project stay ' + JSON.stringify(left),
    );
    await p.click('#btn-create');
    await p.type('#f-title', 'after the cleanup');
    await p.click('#f-submit');
    const num = await p.until(
      () => Object.values(window.__m.store.items).filter((x) => x.d.title === 'after the cleanup')[0]?.d.num,
    );
    ok(num === 100, '245 a new task takes a number above that of a deleted one (' + num + ')');
  });
  t('235', {}, async (p) => {
    await p.until(cards);
    await p.click('#pp-btn');
    await p.click('#pp-menu .rel.add');
    const seen = [];
    for (let i = 0; i < 9; i++) {
      for (const type of ['keyDown', 'keyUp']) {
        await p.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      }
      seen.push(await p.run(() => !!document.activeElement.closest('#pp-form')));
    }
    ok(seen.every(Boolean), '235 Tab stays inside the form of a project ' + JSON.stringify(seen));
  });
  t('37', {}, async (p) => {
    await p.until(cards);
    await put(p, 'releases', '2.0', { name: '2.0', status: 'released', order: 9, notes: 'theirs' });
    await p.click('#relpanel .vb-pick');
    await p.click('#vb-menu .rel.add');
    await sleep(100);
    await p.run(() => {
      const i = document.querySelector('#nr-pop input[type="text"], #nr-pop input:not([type])');
      i.value = '2.0';
      i.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await p.click('#nr-pop .primary');
    await sleep(500);
    const rel = await val(p, 'releases', '2.0', 'notes');
    ok(rel === 'theirs', '37 a new version never replaces one that already exists in the database (' + rel + ')');
  });
  const twins = (now) => {
    const c = JSON.parse(JSON.stringify(data));
    const at = (d) => new Date(now - d * 864e5).toISOString();
    const mk = (num, title, days) => ({ ...data.items.s1, num, title, createdAt: at(days), updatedAt: at(days) });
    Object.assign(c.items, {
      a1: mk(41, 'first', 2),
      a2: mk(41, 'second', 1),
      b1: mk(42, 'first', 2),
      b2: mk(42, 'second', 1),
      o1: mk(43, 'old', 30),
      o2: mk(43, 'old too', 29),
    });
    c.log.gone = { ...Object.values(data.log)[0], key: 'PRJ-50', itemId: 'gone', at: at(3) };
    return c;
  };
  t('41', { first: true, data: twins(Date.now()) }, async (p) => {
    await p.until(cards);
    await saved(p, 'b2', 'num', 42, 100);
    const end = Date.now() + 60000;
    const nums = () =>
      p.run(() =>
        Object.fromEntries(['a1', 'a2', 'b1', 'b2', 'o1', 'o2'].map((k) => [k, window.__m.store.items[k].d.num])),
      );
    let n;
    do {
      await sleep(500);
      n = await nums();
    } while ((n.a2 === 41 || n.b2 === 42) && Date.now() < end);
    await sleep(1000);
    n = await nums();
    const l = await p.run(writes, 'set', 'log');
    ok(
      n.a1 === 41 && n.b1 === 42 && [n.a2, n.b2].sort().join() === '51,52' && l.length === 2,
      '41 two tasks with one number, made elsewhere: the later one gets a number that was never used, once ' +
        JSON.stringify(n),
    );
    ok(n.o1 === 43 && n.o2 === 43, '41 tasks older than a week keep the number people know');
  });
  for (const code of ['invalid_argument', 'quota_exceeded']) {
    t('49', { first: true }, async (p) => {
      await p.until(cards);
      await hook(
        p,
        'items',
        (real, op, d, id, code2) => {
          window.__tries = (window.__tries || 0) + 1;
          if (window.__good) {
            return real();
          }
          throw { code: code2 };
        },
        code,
      );
      await change(p, 'e-note-s1', 'a long text');
      await sleep(600);
      const said = await toastText(p);
      await sleep(56000);
      const tries = await p.run(() => window.__tries);
      await again(p);
      await p.until(cards);
      await openCard(p, 'e-note-s1');
      const text = await p.run(() => document.getElementById('e-note-s1').value);
      ok(
        said === T['msg.not_saved'].replace('{why}', code) && tries <= 2 && text === 'a long text',
        '49 a save refused for good (' +
          code +
          '): said plainly, not sent again and again, and the text stays, also after a reload ' +
          JSON.stringify({ said, tries, text }),
      );
      await change(p, 'e-note-s1', 'shorter');
      ok(await saved(p, 's1', 'note', 'shorter', 3000), '49 the next change to that field is saved');
    });
  }
  t('50', {}, async (p) => {
    await p.until(cards);
    await p.run(() => {
      window.__m.failWrites = true;
    });
    await change(p, 'e-status-s1', 'doing');
    await sleep(300);
    await p.click('.ovr-top h1');
    await other(p, 's1', { status: 'fixed' });
    await sleep(500);
    const said = await toastText(p);
    await p.run(() => {
      window.__m.failWrites = false;
    });
    await sleep(300);
    const want = T['msg.not_kept'].replace('{name}', data.items.s1.title).replace('{field}', T['field.status']);
    ok(
      said === want &&
        (await val(p, 'items', 's1', 'status')) === 'fixed' &&
        (await p.run(() => document.querySelector('#items [data-id="s1"] .title-row>.pill').textContent)) ===
          T['status.fixed'],
      '50 an unsaved status that someone else changed meanwhile: theirs stays, and the person is told ' +
        JSON.stringify(said),
    );
  });
  t('131', {}, async (p) => {
    await p.until(cards);
    await hook(p, 'items', async (real) => {
      await new Promise((r) => setTimeout(r, 700));
      return real();
    });
    await change(p, 'e-status-s1', 'doing');
    await sleep(150);
    await other(p, 's1', { status: 'fixed' });
    await sleep(300);
    const early = await toastText(p);
    await sleep(1000);
    ok(
      !early && (await val(p, 'items', 's1', 'status')) === 'doing' && !(await toastText(p)),
      '131 no such message while the save is still on its way and then succeeds ' + JSON.stringify(early),
    );
  });
  t('51', {}, async (p) => {
    await p.until(cards);
    await openCard(p, 'e-note-s1');
    await p.click('#items .is-open .ci-tog').catch(() => {});
    await p.run(() => document.getElementById('e-note-s1').focus());
    await p.send('Input.insertText', { text: 'typed' });
    await p.run(() => {
      delete window.__m.store.items.s1;
      window.__m.emit('items');
    });
    await sleep(300);
    await p.run(() => document.activeElement.blur());
    await sleep(400);
    const r = await p.run(() => ({
      log: window.__m.writes.filter((w) => w[1] === 'log').length,
      card: !!document.querySelector('#items [data-id="s1"]'),
    }));
    const said = await toastText(p);
    await p.run((d) => {
      window.__m.apply([{ op: 'set', path: 'items/s1', data: d }]);
    }, data.items.s1);
    await p.until(() => !!document.querySelector('#items [data-id="s1"]'));
    await openCard(p, 'e-note-s1');
    const back = await p.run(() => document.getElementById('e-note-s1').value);
    ok(
      said === T['msg.gone'] && !r.log && !r.card && back.endsWith('typed'),
      '51 a task deleted while someone types in it: they are told, nothing is logged, and the text waits as a draft if the task comes back ' +
        JSON.stringify({ said, ...r, back }),
    );
  });
  const lost = { ...data, items: { ...data.items, s1: { ...data.items.s1, release: '7.7' } } };
  t('57', { data: lost }, async (p) => {
    await p.until(cards);
    await p.click('#relpanel .vb-pick');
    await p.click(
      '#vb-menu button',
      await p.run(
        (s) => [...document.querySelectorAll('#vb-menu button')].findIndex((b) => b.textContent.startsWith(s)),
        T['rel.none'],
      ),
    );
    const seen = await p.until(() => !!document.querySelector('#items [data-id="s1"]'));
    if (seen) {
      await openCard(p, 'e-release-s1');
    }
    const rel = await p.run(() => (document.getElementById('e-release-s1') || {}).value);
    ok(
      seen && rel === 'none',
      '57 a task whose version was deleted is under "no release", not hidden ' + JSON.stringify({ seen, rel }),
    );
  });
  t('133', {}, async (p) => {
    await p.until(cards);
    await p.click('#relpanel .mgr-btn');
    await p.select('#r-st', 'released');
    await p.click('.cf-dlg button');
    await sleep(400);
    const r = await p.run(() => window.__m.store.releases['1.0'].d);
    ok(
      r.status === 'released' && /^\d{4}-\d\d-\d\d$/.test(r.releasedAt),
      '133 a version set to released from the list gets its release date too ' +
        JSON.stringify([r.status, r.releasedAt]),
    );
  });
  const deleted = {
    ...data,
    log: { ...data.log, gone: { ...Object.values(data.log)[0], key: 'PRJ-50', itemId: 'gone' } },
  };
  for (const comes of [true, false]) {
    t('59', { data: deleted, mute: true }, async (p) => {
      await p.run(() => {
        const m = window.__m;
        m.mute = false;
        m.emit('items');
        m.emit('releases');
        m.mute = true;
      });
      await p.until(cards);
      await p.click('#btn-create');
      await p.type('#f-title', 'early');
      await p.click('#f-submit');
      await sleep(600);
      const early = (await p.run(writes, 'set', 'items')).length;
      if (comes) {
        await p.run(() => {
          window.__m.mute = false;
          window.__m.emit('log');
        });
      }
      const num = await p.until(
        () => (window.__m.writes.find((w) => w[0] === 'set' && w[1] === 'items') || [])[3]?.num,
        [],
        9000,
      );
      const next = Math.max(...Object.values(data.items).map((x) => x.num)) + 1;
      ok(
        !early && num === (comes ? 51 : next),
        comes
          ? '59 a task made before the log arrived waits for it, and does not take the number of a deleted task (' +
              num +
              ')'
          : '59 a log that never arrives does not stop a new task (' + num + ')',
      );
    });
  }
  // A saves a line, and B, who read before that, writes over it
  const overwrite = (p, ms, note) =>
    hook(
      p,
      'items',
      (real, op, d, id, ms2, note2) => {
        if (op !== 'update' || id !== 's2' || !d.note || window.__b) {
          return real();
        }
        window.__b = 1;
        return real().then(() => {
          setTimeout(() => {
            const m = window.__m;
            m.apply([
              {
                op: 'update',
                path: 'items/s2',
                ifVersion: m.store.items.s2.v,
                data: { note: note2, updatedAt: new Date().toISOString() },
              },
            ]);
            window.__over = 1;
          }, ms2);
        });
      },
      ms,
      note,
    );
  for (const ms of [0, 30, 150, 600, 2500]) {
    t('121', { data: withNote }, async (p) => {
      await p.until(cards);
      await overwrite(p, ms, 'a\nb\nline of B');
      await change(p, 'e-note-s2', 'a\nb\nline of A');
      const once = (n) => ['line of A', 'line of B'].every((x) => n.split(x).length === 2);
      await p.until(
        () => window.__over && ['line of A', 'line of B'].every((x) => window.__m.store.items.s2.d.note.includes(x)),
        [],
        40000,
      );
      const first = await val(p, 'items', 's2', 'note');
      await sleep(8000);
      const later = await val(p, 'items', 's2', 'note');
      ok(
        once(first) && first === later,
        '121 two people add to one note ' + ms + ' ms apart: both lines stay, once ' + JSON.stringify({ first, later }),
      );
    });
  }
  t('140', { data: withNote }, async (p) => {
    await p.until(cards);
    await overwrite(p, 8000, 'a\nb\nother');
    await change(p, 'e-note-s2', 'a\nb\nline of A');
    await p.until(() => window.__over, [], 20000);
    await sleep(25000);
    const v = await val(p, 'items', 's2', 'note');
    ok(v === 'a\nb\nother', '140 a line taken away 8 seconds later stays away ' + JSON.stringify(v));
  });
  t('141', {}, async (p) => {
    await p.until(cards);
    await p.click('#btn-create');
    await p.type('#f-title', 'made just now');
    await p.run(() => {
      document.getElementById('f-desc').value = 'first words';
    });
    await p.click('#f-submit');
    const id = await p.until(() => (window.__m.writes.find((w) => w[0] === 'set' && w[1] === 'items') || [])[2]);
    await sleep(300);
    await other(p, id, { desc: 'rewritten' });
    await sleep(25000);
    const v = await val(p, 'items', id, 'desc');
    ok(
      v === 'rewritten',
      '141 the description of a task made a second ago, rewritten by somebody else, is not glued to the first one ' +
        JSON.stringify(v),
    );
  });
  t('155', { data: withNote }, async (p) => {
    // saved, seen in the database, and then taken back by a teammate: that is their newer change
    await p.until(cards);
    await change(p, 'e-note-s2', 'a\nb\nmine');
    await saved(p, 's2', 'note', 'a\nb\nmine');
    await sleep(2000);
    await other(p, 's2', { note: 'a\nb' });
    await sleep(1500);
    const local = await kept(p);
    const v = await val(p, 'items', 's2', 'note');
    ok(
      v === 'a\nb' && !local.includes('mine'),
      '155 a line that a teammate takes back seconds later is not shown on ' + JSON.stringify({ v, local }),
    );
  });
  t('159', { data: withNote }, async (p) => {
    // the line that is written over was sent again after a failure, and was seen before its answer
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-note-s2', 'a\nb\nline of A');
    await sleep(500);
    await failing(p, false);
    await hook(p, 'items', (real, op, d) =>
      d && d.note === 'a\nb\nline of A' && !window.__sent
        ? ((window.__sent = 1), real().then(() => new Promise((ok2) => setTimeout(ok2, 1500))))
        : real(),
    );
    await p.until(() => window.__sent, [], 60000);
    await sleep(2200);
    await other(p, 's2', { note: 'a\nb\nline of B' });
    const both = await p.until(
      () => ['line of A', 'line of B'].every((x) => window.__m.store.items.s2.d.note.split(x).length === 2),
      [],
      30000,
    );
    ok(
      both,
      '159 a line that was sent again after a failure is also kept when somebody writes over it ' +
        JSON.stringify(await val(p, 'items', 's2', 'note')),
    );
  });
  // ---- found by the third review ----
  for (const [what, from, mine, theirs, want] of [
    ['a deleted line', 'a\nb\nc', 'a\nc', 'a\nc\nd', 'a\nc\nd'],
    ['an added line', 'a\nb', 'a\nb\nmine', 'a\nb\nmine\nmore', 'a\nb\nmine\nmore'],
    ['a changed line', 'a\nb', 'a\nB2', 'top\na\nB2', 'top\na\nB2'],
    ['one of two equal lines', 'x\nx\nb', 'x\nb', 'x\nb\nd', 'x\nb\nd'],
  ]) {
    t('162', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: from } } } }, async (p) => {
      // a teammate who already sees the saved text goes on from it within the seconds it is watched
      await p.until(cards);
      await change(p, 'e-note-s2', mine);
      await saved(p, 's2', 'note', mine);
      await sleep(1500);
      await other(p, 's2', { note: theirs });
      await sleep(7000);
      const v = await val(p, 'items', 's2', 'note');
      ok(
        v === want,
        '162 ' +
          what +
          ', and a teammate goes on from it a moment later: their text stays as it is ' +
          JSON.stringify(v),
      );
    });
  }
  t('166', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: 'a' } } } }, async (p) => {
    // this page wrote last; the other page combines the two and sends them, in its own order
    await p.until(cards);
    await hook(p, 'items', (real, op, d) => {
      if (op !== 'update' || d.note !== 'c' || window.__c) {
        return real();
      }
      window.__c = 1;
      const m = window.__m;
      const put2 = (note) =>
        m.apply([{ op: 'update', path: 'items/s2', ifVersion: m.store.items.s2.v, data: { note } }]);
      put2('b');
      return new Promise((ok3) => setTimeout(ok3, 600)).then(real).then(() => {
        setTimeout(() => put2('b\nc'), 1500);
      });
    });
    await change(p, 'e-note-s2', 'c');
    await sleep(30000);
    const v = await val(p, 'items', 's2', 'note');
    ok(
      v.split('\n').filter(Boolean).sort().join() === 'b,c',
      '166 two people change one line at the same moment: each version stays once ' + JSON.stringify(v),
    );
  });
  t('167', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: 'a\nb\nc' } } } }, async (p) => {
    // lines put in another order while nothing can be saved, and a teammate adds one
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-note-s2', 'c\na\nb');
    await sleep(500);
    await other(p, 's2', { note: 'a\nb\nc\nd' });
    await sleep(500);
    await failing(p, false);
    await p.until(() => /c\na\nb/.test(window.__m.store.items.s2.d.note), [], 40000);
    const v = await val(p, 'items', 's2', 'note');
    ok(
      v.includes('c\na\nb') && v.includes('d'),
      '167 another order of the lines is not lost when a teammate adds one ' + JSON.stringify(v),
    );
  });
  t('176', {}, async (p) => {
    await p.until(cards);
    await change(p, 'e-note-s2', 'p1\np2');
    await saved(p, 's2', 'note', 'p1\np2');
    await sleep(1500);
    await other(p, 's2', { note: 'p1\n\np2' });
    await sleep(7000);
    const v = await val(p, 'items', 's2', 'note');
    ok(
      v === 'p1\n\np2',
      '176 the first text of an empty note, and a teammate puts an empty line in it a moment later: the text stays once ' +
        JSON.stringify(v),
    );
  });
  for (const [what, from, mine, theirs, want] of [
    ['adds', 't1\nt2\ndone', 't1\ndone\nt2\ndone', 't1\nt2\ndone\ndone', 't1\ndone\nt2\ndone\ndone'],
    ['takes out', 't1\ndone\nt2\ndone', 't1\nt2\ndone', 't1\ndone\nt2', 't1\nt2'],
  ]) {
    t('177', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: from } } } }, async (p) => {
      // the same line in two places: each person changed another one
      await p.until(cards);
      await failing(p, true);
      await change(p, 'e-note-s2', mine);
      await sleep(500);
      await other(p, 's2', { note: theirs });
      await sleep(500);
      await failing(p, false);
      const both = await saved(p, 's2', 'note', want, 40000);
      ok(
        both,
        '177 each of two people ' +
          what +
          ' an equal line in another place: both changes stay ' +
          JSON.stringify(await val(p, 'items', 's2', 'note')),
      );
    });
  }
  // ---- found by the ninth review ----
  t('180', {}, async (p) => {
    // a text that was saved a moment ago goes on without a connection, and so does a teammate's
    await p.until(cards);
    await change(p, 'e-note-s2', 'A');
    await saved(p, 's2', 'note', 'A');
    await sleep(800);
    await p.run(() => window.dispatchEvent(new Event('offline')));
    await failing(p, true);
    await change(p, 'e-note-s2', 'A\nB');
    await sleep(300);
    await other(p, 's2', { note: 'A\nC' }, true);
    await failing(p, false);
    await p.run(() => window.dispatchEvent(new Event('online')));
    await p.until(
      () => {
        const v = window.__m.store.items.s2.d.note;
        return v.includes('B') && v.includes('C');
      },
      [],
      40000,
    );
    await sleep(1000);
    const v = await val(p, 'items', 's2', 'note');
    ok(
      v.split('\n').sort().join() === 'A,B,C',
      '180 a line that was saved before stays once when two people go on from it ' + JSON.stringify(v),
    );
  });
  const TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => 'line ' + n);
  const five = (x) => TEN.map((l, i) => (i === 4 ? x : l)).join('\n');
  t(
    '181',
    { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: TEN.join('\n') } } } },
    async (p) => {
      await p.until(cards);
      await change(p, 'e-note-s2', five('of A'));
      await saved(p, 's2', 'note', five('of A'));
      await sleep(1000);
      await other(p, 's2', { note: five('of B') });
      await sleep(8000);
      const v = await val(p, 'items', 's2', 'note');
      ok(
        v === five('of A\nof B'),
        '181 two people change one line of a long text at the same moment: both versions of that line, and the rest once ' +
          JSON.stringify(v),
      );
    },
  );
  t('187', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: 'A' } } } }, async (p) => {
    await p.until(cards);
    await openCard(p, 'e-note-s2');
    await other(p, 's2', { note: 'A\nT' }, true);
    await changeNow(p, 'e-note-s2', 'A\nM');
    await p.until(
      () => /T/.test(window.__m.store.items.s2.d.note) && /M/.test(window.__m.store.items.s2.d.note),
      [],
      20000,
    );
    await sleep(1000);
    await other(p, 's2', { note: 'A\nT\nE' });
    await sleep(7000);
    const v = await val(p, 'items', 's2', 'note');
    ok(
      v.split('\n').sort().join() === 'A,E,M,T',
      '187 three saves within a few seconds: each line stays once ' + JSON.stringify(v),
    );
  });
  // ---- found by the fifteenth review ----
  for (const late of [false, true]) {
    t(
      '195',
      { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: 'Dana:\nOmer:' } } } },
      async (p) => {
        // the same words, new to both, in two places
        await p.until(cards);
        if (late) {
          await failing(p, true);
        }
        await change(p, 'e-note-s2', 'Dana:\n- ok\nOmer:');
        if (late) {
          await sleep(500);
        } else {
          await saved(p, 's2', 'note', 'Dana:\n- ok\nOmer:');
          await sleep(800);
        }
        await other(p, 's2', { note: 'Dana:\nOmer:\n- ok' });
        await sleep(500);
        await failing(p, false);
        const both = await saved(p, 's2', 'note', 'Dana:\n- ok\nOmer:\n- ok', 40000);
        ok(
          both,
          '195 two people add the same words in two places' +
            (late ? ', one of them while nothing could be saved' : '') +
            ': both stay ' +
            JSON.stringify(await val(p, 'items', 's2', 'note')),
        );
      },
    );
  }
  // ---- 0.1.4 ----
  const fiveLines = { ...data, items: { ...data.items, s2: { ...data.items.s2, note: 'a\nb\nc\nd\ne' } } };
  for (const [theirs, want] of [
    ['a\nb\nC\nd\ne', 'A\nb\nC\nd\nE'],
    ['a2\nb\nc\nd\ne', 'A\na2\nb\nc\nd\nE'],
  ]) {
    t('227', { data: fiveLines }, async (p) => {
      // this person's change waits, and somebody else changes the same text: nobody is asked
      await p.until(cards);
      await failing(p, true);
      await change(p, 'e-note-s2', 'A\nb\nc\nd\nE');
      await sleep(500);
      await other(p, 's2', { note: theirs });
      const told = await p.until(
        (text) => {
          const box = document.getElementById('toast');
          return !!box && !box.hidden && box.textContent.includes(text);
        },
        [T['merge.done'].split('}').pop().trim()],
        3000,
      );
      await failing(p, false);
      const there = await saved(p, 's2', 'note', want, 40000);
      ok(
        there && !!told === want.includes('a2'),
        '227 two people change different lines of one text: each line once, and the person is told only when both ' +
          'versions of a line stay ' +
          JSON.stringify([await val(p, 'items', 's2', 'note'), !!told]),
      );
    });
  }
  t('228', {}, async (p) => {
    const second = await tools.b.open({ ctx: p.ctx });
    const type = async (page, id, text) => {
      await openCard(page, 'e-note-' + id);
      await page.until((i) => !!document.getElementById('e-note-' + i), [id]);
      await page.run(
        (i, v) => {
          const field = document.getElementById('e-note-' + i);
          field.value = v;
          field.dispatchEvent(new Event('input', { bubbles: true }));
        },
        id,
        text,
      );
    };
    await type(p, 's1', 'typed in the first tab');
    await type(second, 's2', 'typed in the second tab');
    await second.close();
    await again(p);
    await openCard(p, 'e-note-s1');
    const note = await p.until(() => (document.getElementById('e-note-s1') || {}).value);
    ok(
      note === 'typed in the first tab',
      '228 a text typed in one tab and not saved is not lost when another tab keeps one too ' + JSON.stringify(note),
    );
  });
  t('229', { canWrite: false }, async (p) => {
    await p.until(cards);
    await sleep(300);
    await openCard(p, 'e-due-s1');
    await p.run(() => {
      const field = document.getElementById('e-due-s1');
      field.value = '2027-05-05';
      field.dispatchEvent(new Event('change', { bubbles: true }));
      field.dispatchEvent(new Event('blur'));
    });
    await sleep(300);
    const said = await toastText(p);
    ok(
      said === T['msg.no_connection'],
      '229 a due date that was not saved is not said to be saved ' + JSON.stringify(said),
    );
  });
  const answered = { ...data, items: { ...data.items, s4: { ...data.items.s4, answer: 'do it', status: 'new' } } };
  for (const refused of [false, true]) {
    t('230', { data: answered }, async (p) => {
      await p.until(cards);
      await failing(p, refused);
      const before = await p.run(() => Object.keys(window.__m.store.items).length);
      await p.run(() => {
        [...document.querySelectorAll('#items [data-id="s4"] summary')].forEach((x) => x.click());
      });
      await p.until(
        (x) => [...document.querySelectorAll('.acts button')].some((y) => y.textContent === x),
        [T['card.task_from_answer']],
      );
      await p.run((x) => {
        const button = [...document.querySelectorAll('.acts button')].find((y) => y.textContent === x);
        button.click();
        button.click();
      }, T['card.task_from_answer']);
      const said = await p.until(
        () => {
          const box = document.getElementById('toast');
          return box && !box.hidden ? box.textContent : '';
        },
        [],
        9000,
      );
      const made = (await p.run(() => Object.keys(window.__m.store.items).length)) - before;
      const failure = T['form.not_saved'].split('{')[0];
      ok(
        refused ? made === 0 && said.startsWith(failure) : made === 1,
        '230 a task from an answer: two presses make one, and one that was refused is said ' +
          JSON.stringify([made, said]),
      );
    });
  }
};
