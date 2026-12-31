// Board tests: texts that were typed and could not be saved, or were overtaken: kept and shown.

module.exports = (t, tools) => {
  const { LS, T, before, cards, change, data, failing, gone, hook, kept, ok, openCard, saved, sleep, told, val } =
    tools;
  const lines = (p) =>
    p.run(() => [...document.querySelectorAll('#aside:not([hidden]) .aside-row')].map((e) => e.textContent));
  // delete a task the way a person does: in its open card, "Delete", then "Yes"
  const remove = async (p, id) => {
    await openCard(p, 'e-note-' + id);
    await p.run((id2) => {
      let e = document.getElementById('e-note-' + id2);
      while (!e.querySelector('button.danger')) {
        e = e.parentElement;
      }
      e.querySelector('button.danger').click();
      e.querySelector('.confirm button.danger').click();
    }, id);
  };
  const LONG_NOTE = 'This note was typed while nothing could be saved. '.repeat(3) + 'And then the end of a long note';
  t('120', {}, async (p) => {
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-note-s2', LONG_NOTE);
    await sleep(300);
    await gone(p, 's2');
    await sleep(2000);
    const inBrowser = (await kept(p)).includes('the end of a long note');
    const said = await lines(p);
    const btns = await p.run(() =>
      ['.aside-copy', '.aside-del'].map((s) => !!document.querySelector('#aside ' + s)).join(),
    );
    await before(p, () => {
      delete window.__m.store.items.s2;
    });
    await p.until(cards);
    await sleep(500);
    const after = await lines(p);
    await p.run((d) => {
      window.__m.store.items.s2 = { v: 9, d };
      window.__m.emit('items');
    }, data.items.s2);
    const written = await p.until((v) => window.__m.store.items.s2.d.note === v, [LONG_NOTE], 40000);
    const cleared = await p.until(() => !document.querySelector('#aside .aside-row'), [], 5000);
    ok(
      LONG_NOTE.length > 140 &&
        inBrowser &&
        said.length === 1 &&
        said[0].includes(data.items.s2.title) &&
        btns === 'true,true' &&
        after.length === 1 &&
        written &&
        cleared,
      '120 a text whose task somebody else deleted is kept, shown also after a reload, and written when the task is back ' +
        JSON.stringify({ inBrowser, said, btns, after: after.length, written, cleared }),
    );
  });
  t('136', {}, async (p) => {
    await p.until(cards);
    await change(p, 'e-note-s1', 'already saved');
    await saved(p, 's1', 'note', 'already saved');
    await sleep(300);
    await gone(p, 's1');
    await failing(p, true);
    await change(p, 'e-status-s2', 'approved');
    await sleep(300);
    await gone(p, 's2');
    await sleep(1500);
    const quiet = (await lines(p)).length;
    await change(p, 'e-note-s3', 'waits on a task I delete');
    await sleep(300);
    await remove(p, 's3');
    await sleep(1000);
    const keptAfterFail = (await kept(p)).includes('waits on a task I delete');
    const still = await val(p, 'items', 's3');
    await failing(p, false);
    await p.until(cards);
    await remove(p, 's3');
    await p.until(() => !window.__m.store.items.s3);
    await sleep(1500);
    const mine = (await lines(p)).length;
    const left = (await kept(p)).includes('waits on a task I delete');
    ok(
      quiet === 0 && keptAfterFail && still && mine === 0 && !left,
      '136 no line for a change already saved, a status, or a task this person deleted; a deletion that fails keeps the waiting text ' +
        JSON.stringify({ quiet, keptAfterFail, still, mine, left }),
    );
  });
  t('137', {}, async (p) => {
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-note-s2', 'thrown away on purpose');
    await sleep(300);
    await gone(p, 's2');
    await sleep(1000);
    await p.click('#aside .aside-del');
    await p.click('.cf-dlg .danger.solid');
    await sleep(300);
    const none = (await lines(p)).length === 0;
    const left = await p.run((k) => {
      const l = JSON.parse(localStorage.getItem(k) || '{}');
      return JSON.stringify([l.aside, l.items]).includes('thrown away on purpose');
    }, LS);
    ok(
      none && !left,
      '137 "Delete" on the line throws the kept text away, after asking ' + JSON.stringify({ none, left }),
    );
  });
  t('138', {}, async (p) => {
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-note-s2', 'to copy by hand');
    await sleep(300);
    await gone(p, 's2');
    await sleep(1500);
    await p.run(() => {
      if (navigator.clipboard) {
        navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'));
      }
    });
    await p.click('#aside .aside-copy');
    await sleep(300);
    await p.run(() => {
      window.__box = document.querySelector('#aside textarea');
      window.__m.emit('items');
    });
    await sleep(800);
    const r = await p.run(() => ({
      box: !!window.__box,
      stays: !!window.__box && window.__box.isConnected,
      text: !!window.__box && window.__box.value.includes('to copy by hand'),
    }));
    ok(r.box && r.stays && r.text, '138 the box to copy by hand stays while the board redraws ' + JSON.stringify(r));
  });
  // an edit that 0.1.1 left waiting has no name of its task with it: one is taken from the log, and never the id is shown
  t(
    '139',
    {
      data: {
        ...data,
        log: {
          ...data.log,
          old8: {
            at: '2026-01-01T10:00:00.000Z',
            who: 'Dana',
            col: 'items',
            itemId: 'gone8',
            key: 'PRJ-9',
            title: 'An older task',
            action: 'x',
            details: '',
          },
        },
      },
    },
    async (p) => {
      await before(
        p,
        (k) => {
          const e = (text) => ({ t: Date.now(), d: { note: text }, b: { note: [''] }, s: {} });
          localStorage.setItem(k, JSON.stringify({ items: { gone8: e('first kept'), gone9: e('second kept') } }));
        },
        LS,
      );
      await p.until(cards);
      await p.until(() => document.querySelectorAll('#aside .aside-row').length === 2, [], 8000);
      const said = await lines(p);
      const all = said.join(' | ');
      ok(
        said.length === 2 &&
          all.includes('PRJ-9 An older task') &&
          all.includes(T['aside.unnamed']) &&
          !/gone[89]/.test(all),
        '139 a kept text of the version before names its task by the log, or says "a task" ' + JSON.stringify(said),
      );
    },
  );
  t('156', {}, async (p) => {
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-note-s2', 'the text that waits');
    await change(p, 'e-status-s2', 'closed');
    await sleep(300);
    await gone(p, 's2');
    await p.until(() => document.querySelector('#aside .aside-row'));
    await failing(p, false);
    await p.run((d) => {
      window.__m.store.items.s2 = { v: 9, d };
      window.__m.emit('items');
    }, data.items.s2);
    const written = await p.until(() => window.__m.store.items.s2.d.note === 'the text that waits', [], 40000);
    await sleep(1500);
    const s = await val(p, 'items', 's2', 'status');
    ok(
      written && s === data.items.s2.status,
      '156 a task that is back gets the text that was shown as waiting, and not an old status nobody was told about ' +
        JSON.stringify({ written, s }),
    );
  });
  for (const width of [390, 1280]) {
    t('157', { width, height: 720 }, async (p) => {
      await p.until(cards);
      await before(
        p,
        (k) => {
          const items = {};
          for (let n = 0; n < 9; n++) {
            items['gone' + n] = {
              t: Date.now(),
              name: 'PRJ-' + (20 + n) + ' A task with a title of a usual length',
              d: { note: 'kept ' + n },
              b: { note: [''] },
              s: {},
            };
          }
          localStorage.setItem(k, JSON.stringify({ items }));
        },
        LS,
      );
      await p.until(cards);
      await p.until(() => document.querySelectorAll('#aside .aside-row').length === 9, [], 8000);
      if (await p.run(() => !document.querySelector('#items.is-board'))) {
        await p.click('#view .opt:last-child').catch(() => {});
      }
      const h = await p.run(() => ({
        board: !!document.querySelector('#items.is-board'),
        items: Math.round(document.querySelector('#items').getBoundingClientRect().height),
        pane: Math.round(document.querySelector('#pane-tasks').getBoundingClientRect().height),
      }));
      const last = await p.click('#aside .aside-del', 8).then(
        () => p.run(() => !!document.querySelector('.cf-dlg')),
        (e) => e.message,
      );
      ok(
        last === true && h.items > h.pane * 0.35,
        '157 nine kept texts at ' +
          width +
          ' leave room for the tasks, and the last one can be reached ' +
          JSON.stringify({ ...h, last }),
      );
    });
  }
  t(
    '161',
    {
      data: {
        ...data,
        items: {
          ...data.items,
          s2: {
            ...data.items.s2,
            type: 'request',
            answer: 'old answer',
            answeredBy: 'Dana',
            answeredAt: '2026-01-01T10:00:00.000Z',
          },
        },
      },
    },
    async (p) => {
      await before(
        p,
        (k) => {
          window.__m.failWrites = true; // from the start: a slow machine sends the text before the test can stop it
          if (localStorage.getItem('r2')) {
            return;
          }
          localStorage.setItem('r2', '1');
          const t2 = Date.now() - 60000;
          localStorage.setItem(
            k,
            JSON.stringify({
              items: {
                s2: {
                  t: t2,
                  name: 'PRJ-2 x',
                  d: { answer: 'new answer', answeredBy: 'Omer', answeredAt: '2026-02-02T10:00:00.000Z' },
                  b: { answer: ['old answer'], answeredBy: ['Dana'], answeredAt: ['2026-01-01T10:00:00.000Z'] },
                  s: {},
                },
              },
            }),
          );
        },
        LS,
      );
      await p.until(cards);
      await gone(p, 's2');
      await p.until(() => document.querySelector('#aside .aside-row'));
      await failing(p, false);
      await p.run(
        (d) => {
          window.__m.store.items.s2 = { v: 9, d };
          window.__m.emit('items');
        },
        {
          ...data.items.s2,
          type: 'request',
          answer: 'old answer',
          answeredBy: 'Dana',
          answeredAt: '2026-01-01T10:00:00.000Z',
        },
      );
      await p.until(() => window.__m.store.items.s2.d.answer === 'new answer', [], 45000);
      const r = await p.run(() => {
        const d = window.__m.store.items.s2.d;
        return [d.answer, d.answeredBy, d.answeredAt.slice(0, 10)];
      });
      ok(
        r.join() === 'new answer,Omer,2026-02-02',
        '161 an answer that waited for its task comes back with the name and time of whoever wrote it ' +
          JSON.stringify(r),
      );
    },
  );
  t('164', {}, async (p) => {
    // the task comes back while the question "delete the kept text?" is open
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-note-s2', 'not to be written');
    await sleep(300);
    await gone(p, 's2');
    await p.until(() => document.querySelector('#aside .aside-del'));
    await failing(p, false);
    await p.click('#aside .aside-del');
    await p.run((d) => {
      window.__m.store.items.s2 = { v: 9, d };
      window.__m.emit('items');
    }, data.items.s2);
    await sleep(1500);
    await p.click('.cf-dlg .danger.solid');
    await sleep(33000);
    const v = await val(p, 'items', 's2', 'note');
    const left = (await kept(p)).includes('not to be written');
    ok(
      v === '' && !left,
      '164 a text the person deletes is not written when its task came back during the question ' +
        JSON.stringify({ v, left }),
    );
  });
  t('169', {}, async (p) => {
    await p.until(cards);
    await hook(p, 'items', (real, op, d) =>
      d && d.note === 'no room yet' && !window.__room ? Promise.reject({ code: 'quota_exceeded' }) : real(),
    );
    await change(p, 'e-note-s2', 'no room yet');
    await sleep(800);
    await gone(p, 's2');
    const line = await p.until(() => !!document.querySelector('#aside .aside-row'));
    await p.run((d) => {
      window.__room = 1;
      window.__m.store.items.s2 = { v: 9, d };
      window.__m.emit('items');
    }, data.items.s2);
    const written = await p.until(() => window.__m.store.items.s2.d.note === 'no room yet', [], 45000);
    ok(
      line && written,
      '169 a kept text that was refused before is also written when its task is back ' +
        JSON.stringify({ line, written }),
    );
  });
  // ---- found by the sixth review ----
  t('170', {}, async (p) => {
    // a note waits, and its task is being deleted by this person: nothing more is sent to it
    await before(
      p,
      (k) => {
        if (localStorage.getItem('r6')) {
          return;
        }
        localStorage.setItem('r6', '1');
        localStorage.setItem(
          k,
          JSON.stringify({
            items: {
              s2: { t: Date.now() - 60000, name: 'PRJ-2 x', d: { note: 'too late' }, b: { note: [''] }, s: {} },
            },
          }),
        );
        window.__m.failWrites = true;
      },
      LS,
    );
    await p.until(cards);
    await p.run(async () => {
      const db = await window.claude.use('db');
      const old = db.collection;
      db.collection = (c) => {
        const C = old(c);
        return c !== 'items'
          ? C
          : {
              ...C,
              doc: (id) => {
                const D = C.doc(id);
                return { ...D, delete: () => new Promise((ok2) => setTimeout(ok2, 7000)).then(() => D.delete()) };
              },
            };
      };
    });
    await remove(p, 's2');
    await failing(p, false);
    await p.run(() => window.dispatchEvent(new Event('online')));
    await sleep(5500);
    const sent = await p.run(() => window.__m.writes.filter((w) => w[0] === 'update' && w[2] === 's2').length);
    const dead = await p.until(() => !window.__m.store.items.s2, [], 6000);
    ok(
      sent === 0 && dead,
      '170 a waiting text is not sent to a task this person is deleting ' + JSON.stringify({ sent, dead }),
    );
  });
  t('173', {}, async (p) => {
    // a text is already kept for a deleted task, and another one was typed from an old saved copy
    await before(
      p,
      (k) => {
        if (localStorage.getItem('r7')) {
          return;
        }
        localStorage.setItem('r7', '1');
        const e = (note, t3) => ({ t: t3, name: 'PRJ-9 x', d: { note }, b: { note: [''] }, s: {} });
        localStorage.setItem(
          k,
          JSON.stringify({
            aside: { 'items/goneX': e('the first text', 1) },
            items: { goneX: e('the second text', Date.now()) },
          }),
        );
      },
      LS,
    );
    await p.until(cards);
    await sleep(1500);
    const k = await kept(p);
    const n = (await lines(p)).length;
    ok(
      n === 1 && k.includes('the first text') && k.includes('the second text'),
      '173 a second kept text for the same task does not replace the first ' + JSON.stringify({ n, k }),
    );
  });
  // ---- found by the eleventh review ----
  t('186', {}, async (p) => {
    // like the platform: the deletion shows at once, marked as pending, and is taken back when it fails
    await p.until(cards);
    await hook(p, 'items', async (real, op, d, id) => {
      const m = window.__m;
      if (window.__good) {
        return real();
      }
      if (op !== 'delete') {
        throw { code: 'unavailable' };
      }
      const s = m.snapOf(
        Object.keys(m.store.items)
          .filter((k) => k !== id)
          .map((k) => ({ id: k, d: m.store.items[k].d })),
      );
      s.metadata = { fromCache: false, hasPendingWrites: true };
      m.emit('items', false, s);
      await new Promise((r) => setTimeout(r, 500));
      window.__tried = 1;
      m.emit('items');
      throw { code: 'unavailable' };
    });
    await change(p, 'e-note-s2', 'waits for a save');
    await sleep(600);
    await remove(p, 's2');
    await p.until(() => window.__tried, [], 10000);
    await sleep(6000);
    await p.run(() => {
      window.__good = 1;
      window.dispatchEvent(new Event('online'));
    });
    const there = await saved(p, 's2', 'note', 'waits for a save', 40000);
    ok(
      there,
      '186 a waiting text stays when the person deletes its task and the deletion fails after it already showed',
    );
  });
  t('188', {}, async (p) => {
    // what is left of such a task has no version, so it is not in the version on the screen: look at what the page still holds
    await p.until(cards);
    const had = await p.run(() => Object.keys(window.__m.store.items));
    const rel = () =>
      p.run(() => [...document.querySelectorAll('#relpanel, #rels, [id^="rel"]')].map((e) => e.textContent).join('|'));
    const was = await rel();
    await p.click('#btn-create');
    await p.type('#f-title', 'short life');
    await p.click('#f-submit');
    const id = await p.until((had2) => Object.keys(window.__m.store.items).find((k) => !had2.includes(k)), [had]);
    await p.until(() => document.querySelector('#items').textContent.includes('short life'));
    await sleep(1200);
    await gone(p, id);
    await sleep(1500);
    const now = await rel();
    const local = await p.run(
      (k, id3) => {
        const e = (JSON.parse(localStorage.getItem(k) || '{}').items || {})[id3];
        return e ? Object.keys(e.d) : null;
      },
      LS,
      id,
    );
    ok(
      id && now === was && !local,
      '188 a new task that somebody deletes seconds later leaves nothing behind ' + JSON.stringify({ was, now, local }),
    );
  });
  // ---- found by the twelfth review ----
  const relId = Object.keys(data.releases)[0];
  const made10 = Date.now() - 5000;
  const again10 = {
    ...data,
    releases: {
      ...data.releases,
      [relId]: { ...data.releases[relId], targetDate: '', createdAt: new Date(made10).toISOString() },
    },
  };
  t('189', { data: again10 }, async (p) => {
    // this person deleted the version while a date for it waited; a teammate made a new one with the same name
    await before(
      p,
      (k, id, made) => {
        if (localStorage.getItem('r12')) {
          return;
        }
        localStorage.setItem('r12', '1');
        localStorage.setItem(
          k,
          JSON.stringify({
            releases: {
              [id]: { t: made - 55000, name: id, d: { targetDate: '2031-03-03' }, b: { targetDate: [''] }, s: {} },
            },
            deletedRel: { [id]: new Date(made - 15000).toISOString() },
          }),
        );
      },
      LS,
      relId,
      made10,
    );
    await p.until(cards);
    await p.until((k) => !(localStorage.getItem(k) || '').includes('2031-03-03'), [LS], 20000);
    await sleep(1000);
    const v = await val(p, 'releases', relId, 'targetDate');
    const left = (await kept(p)).includes('2031-03-03');
    ok(
      v === '' && !left,
      '189 a change that waited for a deleted version is not written to a new one with the same name ' +
        JSON.stringify({ v, left }),
    );
  });
  t('193', {}, async (p) => {
    // what waited for a deleted version, while the live connection is down, and a new version with its name
    await p.until(cards);
    await p.run(() => {
      const m = window.__m;
      const l = m.subs.releases;
      m.subs.releases = [];
      l.forEach((x) => x.err({ code: 'transform_error' }));
    });
    await p.run((k) => {
      const l = JSON.parse(localStorage.getItem(k) || '{}');
      l.releases = {
        9.9: {
          t: Date.now(),
          name: '9.9',
          d: { status: 'active', prevStatus: 'planned' },
          b: { status: ['planned'], prevStatus: [null] },
          s: {},
          log: [
            {
              ev: {
                id: 'lold',
                at: new Date().toISOString(),
                action: 'x',
                col: 'releases',
                itemId: '9.9',
                details: 'OLD-CHANGE',
              },
              parts: { status: 'OLD-CHANGE' },
              vals: {},
              done: [],
            },
          ],
        },
      };
      localStorage.setItem(k, JSON.stringify(l));
    }, LS);
    await p.click('#relpanel .vb-add');
    await p.until(() => !!document.getElementById('nr-name'));
    await p.run(() => {
      const n = document.getElementById('nr-name');
      n.value = '9.9';
      n.dispatchEvent(new Event('input'));
      document.getElementById('nr-tpl').click();
    });
    await p.click('#nr-pop .primary');
    await p.until(() => window.__m.store.releases['9.9'], [], 8000);
    await sleep(1500);
    const r = await p.run(() => window.__m.store.releases['9.9'].d);
    const l = await told(p, 'OLD-CHANGE');
    const left = (await kept(p)).includes('prevStatus');
    ok(
      r.status === 'planned' && !('prevStatus' in r) && !l.length && !left,
      '193 a new version with the name of a deleted one starts with nothing of the old one ' +
        JSON.stringify({ status: r.status, l, left }),
    );
  });
};
