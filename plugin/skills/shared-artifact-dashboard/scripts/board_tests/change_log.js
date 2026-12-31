// Board tests: the log of changes has one entry for each change that was saved.

module.exports = (t, tools) => {
  const {
    T,
    again,
    before,
    cards,
    change,
    data,
    drag,
    failing,
    fakeSortable,
    gone,
    hook,
    kept,
    mirrors,
    ok,
    openCard,
    other,
    saved,
    sleep,
    told,
    val,
  } = tools;
  t('33', {}, async (p) => {
    await p.until(cards);
    await hook(p, 'items', async (real, op, d, id) => {
      if (op === 'delete' && id !== window.__first && (window.__first || !(window.__first = id))) {
        throw { code: 'unavailable' };
      }
      return real();
    });
    await p.click('#relpanel .vb-del');
    await p.click('#relpanel .mgr .confirm .danger.solid');
    await sleep(900);
    const r = await p.run(() => {
      const s = window.__m.store;
      return {
        left: Object.keys(s.items).length,
        rel: !!s.releases['1.0'],
        logged: Object.values(s.log)
          .map((x) => x.d.itemId)
          .filter((x) => x !== 's1' || window.__first === 's1'),
      };
    });
    const gone2 = await p.run(() => window.__first);
    ok(
      r.left === 4 && r.rel && r.logged.filter((x) => x !== gone2).length === 0,
      '33 a version deletion that stopped half way logs only what was really deleted ' +
        JSON.stringify({ ...r, gone: gone2 }),
    );
  });
  t('233', {}, async (p) => {
    await p.until(cards);
    await hook(p, 'items', (real, op, d) =>
      d && d.release === '' ? Promise.reject({ code: 'invalid_argument' }) : real(),
    );
    await p.click('#relpanel .mgr-btn');
    await p.click('#relpanel .mgr .danger:not(.solid)');
    await p.run((text) => {
      [...document.querySelectorAll('#relpanel .mgr .confirm button')].find((b) => b.textContent === text).click();
    }, T['rel.delete_move']);
    await sleep(900);
    const r = await p.run(() => ({ rel: !!window.__m.store.releases['1.0'] }));
    ok(r.rel, '233 a version stays when its tasks could not be moved out of it ' + JSON.stringify(r));
  });
  t('234', {}, async (p) => {
    await p.until(cards);
    await hook(p, 'items', (real, op, d) =>
      d && d.release === '1.1' ? Promise.reject({ code: 'invalid_argument' }) : real(),
    );
    await p.run(async () => {
      const db = await window.claude.use('db');
      await db.collection('releases').doc('1.1').set({ name: '1.1', project: 'main', status: 'planned', order: 9 });
    });
    await sleep(400);
    await p.click('#relpanel .mgr-btn');
    await p.run((text) => {
      [...document.querySelectorAll('#relpanel .mgr button')].find((b) => b.textContent === text).click();
    }, T['rel.release']);
    await p.click('#relpanel .mgr .confirm button.primary');
    await sleep(900);
    const r = await p.run(() => ({
      was: window.__m.store.releases['1.0'].d.status,
      next: window.__m.store.releases['1.1'].d.status,
    }));
    ok(
      r.was !== 'released' && r.next === 'planned',
      '234 a release whose open tasks could not move on is not marked as released ' + JSON.stringify(r),
    );
  });
  t('122', {}, async (p) => {
    await p.until(cards);
    await hook(p, 'items', (real, op, d) =>
      d && d.note === 'REFUSED' ? Promise.reject({ code: 'invalid_argument' }) : real(),
    );
    await change(p, 'e-note-s1', 'REFUSED');
    await sleep(1500);
    const refused = await told(p, 'REFUSED');
    await change(p, 'e-note-s2', 'AT-ONCE');
    await sleep(1500);
    const once = await told(p, 'AT-ONCE');
    await sleep(33000);
    const still = await told(p, 'REFUSED');
    ok(
      !refused.length && !still.length && once.length === 1,
      '122 the log says nothing about a change the database refused, and once about one saved at once ' +
        JSON.stringify({ refused, still, once }),
    );
  });
  t('142', {}, async (p) => {
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-note-s2', 'LATER');
    await sleep(800);
    const before0 = await told(p, 'LATER');
    await again(p);
    await p.until(cards);
    await p.until(() => window.__m.store.items.s2.d.note === 'LATER', [], 75000);
    await sleep(12000);
    const after = await told(p, 'LATER');
    ok(
      !before0.length && after.length === 1,
      '142 a change saved only later, also after a reload, has one entry in the log ' +
        JSON.stringify({ before0, after }),
    );
  });
  t('143', {}, async (p) => {
    // the write arrives, the answer does not
    await p.until(cards);
    await hook(p, 'items', (real, op, d) =>
      d && d.note === 'NO-ANSWER' ? real().then(() => Promise.reject({ code: 'unavailable' })) : real(),
    );
    await change(p, 'e-note-s2', 'NO-ANSWER');
    await sleep(3000);
    const v = await told(p, 'NO-ANSWER');
    ok(v.length === 1, '143 a change that was saved without an answer has one entry ' + JSON.stringify(v));
  });
  t('144', {}, async (p) => {
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-status-s2', 'approved');
    await sleep(500);
    await other(p, 's2', { status: 'closed' });
    await failing(p, false);
    await sleep(35000);
    const mine = await told(p, T['status.approved']);
    const v = await val(p, 'items', 's2', 'status');
    ok(
      !mine.length && v === 'closed',
      '144 a change that was not kept, because somebody else changed the field, is not in the log ' +
        JSON.stringify({ mine, v }),
    );
  });
  t('145', {}, async (p) => {
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-note-s2', 'first words');
    await sleep(500);
    await failing(p, false);
    // the resend of the first change is slow, and while it is on its way a second one is made, which the database then refuses
    await hook(p, 'items', (real, op, d) => {
      if (d && d.note === 'first words') {
        window.__resending = true;
        return new Promise((ok2) => setTimeout(ok2, 4000)).then(real);
      }
      if (d && d.note === 'second words') {
        return new Promise((ok3, no) => setTimeout(() => no({ code: 'invalid_argument' }), 8000));
      }
      return real();
    });
    await sleep(20500);
    await p.run(() => window.dispatchEvent(new Event('online')));
    const sent = await p.until(() => window.__resending, [], 45000);
    await change(p, 'e-note-s2', 'second words');
    await sleep(11000);
    const first = await told(p, 'first words');
    const second = await told(p, 'second words');
    ok(
      sent && first.length === 1 && second.length === 0,
      '145 a change made while an older one is being sent again is not in the log until it is saved itself ' +
        JSON.stringify({ sent, first, second }),
    );
  });
  t('152', {}, async (p) => {
    await p.until(cards);
    await hook(p, 'items', (real, op, d) =>
      d && d.note === 'NO-ROOM' ? Promise.reject({ code: 'quota_exceeded' }) : real(),
    );
    await change(p, 'e-note-s2', 'NO-ROOM');
    await sleep(1500);
    const refused = await told(p, 'NO-ROOM');
    await again(p);
    await p.until(cards);
    const written = await p.until(() => window.__m.store.items.s2.d.note === 'NO-ROOM', [], 60000);
    await sleep(1500);
    const after = await told(p, 'NO-ROOM');
    ok(
      !refused.length && written && after.length === 1,
      '152 a change that was refused, and saved after a reload when there was room again, has one entry ' +
        JSON.stringify({ refused, written, after }),
    );
  });
  t('153', {}, async (p) => {
    await p.until(cards);
    await hook(p, 'items', (real, op, d) =>
      d && d.note === 'TOO-LONG' ? Promise.reject({ code: 'invalid_argument' }) : real(),
    );
    await change(p, 'e-note-s2', 'TOO-LONG');
    await sleep(1000);
    await change(p, 'e-note-s2', 'shorter');
    await saved(p, 's2', 'note', 'shorter');
    await sleep(1000);
    const d = await told(p, 'shorter');
    const n = await p.run(() => Object.keys(window.__m.store.log).length);
    const was = Object.keys(data.log).length;
    ok(
      d.length === 1 && n === was + 1,
      '153 a refused text that was then replaced has no entry of its own ' + JSON.stringify({ d, added: n - was }),
    );
  });
  t('154', {}, async (p) => {
    // a move to another column writes the status and the order; somebody else's status wins, the order is saved
    await before(p, fakeSortable);
    await p.until(cards);
    await sleep(300);
    await failing(p, true);
    await p.run(() => {
      window.__n = Object.keys(window.__m.store.log).length;
    });
    await drag(p, 's2', 'todo', 0);
    await sleep(500);
    const moved = (await kept(p)).includes('"rank"') && (await kept(p)).includes('"status"');
    await other(p, 's2', { status: 'closed' });
    await failing(p, false);
    await sleep(36000);
    const r = await p.run(() => ({
      status: window.__m.store.items.s2.d.status,
      rank: window.__m.store.items.s2.d.rank,
      added: Object.values(window.__m.store.log)
        .slice(window.__n)
        .map((x) => x.d.action + ': ' + x.d.details),
    }));
    ok(
      moved && r.status === 'closed' && r.rank !== undefined && !r.added.length,
      '154 a move that was not kept is not in the log because its order was saved ' + JSON.stringify({ moved, r }),
    );
  });
  // ---- found by the second review ----
  t('158', {}, async (p) => {
    // the database shows a resent text before it answers; a second text is typed in between, and refused
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-note-s2', 'first one');
    await sleep(500);
    await failing(p, false);
    await hook(p, 'items', (real, op, d) => {
      if (d && d.note === 'first one') {
        return real().then(() => {
          window.__shown = true;
          return new Promise((ok4) => setTimeout(ok4, 4000));
        });
      }
      if (d && String(d.note).includes('second one')) {
        return Promise.reject({ code: 'invalid_argument' });
      }
      return real();
    });
    const shown = await p.until(() => window.__shown, [], 60000);
    await sleep(1200);
    await change(p, 'e-note-s2', 'second one');
    await sleep(7000);
    const l = await p.run(() => Object.values(window.__m.store.log).map((x) => String(x.d.details)));
    const first = l.filter((x) => /first one$/.test(x)).length;
    const second = l.filter((x) => /second one$/.test(x)).length;
    ok(
      shown && first === 1 && second === 0,
      '158 a text typed before the answer to a resent one came, and then refused, is not in the log ' +
        JSON.stringify({ shown, first, second }),
    );
  });
  // ---- found by the fourth review ----
  t('165', {}, async (p) => {
    // a teammate's status has arrived and is not drawn yet, and this person sets another one: it is written, so the log says so
    await p.until(cards);
    await openCard(p, 'e-status-s2');
    await sleep(300);
    await p.run(() => {
      const m = window.__m;
      m.apply([
        {
          op: 'update',
          path: 'items/s2',
          ifVersion: m.store.items.s2.v,
          data: { status: 'fixed', updatedAt: new Date().toISOString() },
        },
      ]);
      const e = document.getElementById('e-status-s2');
      e.value = 'closed';
      e.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await sleep(4000);
    const v = await val(p, 'items', 's2', 'status');
    const l = await told(p, T['status.closed']);
    ok(
      v === 'closed' && l.length === 1,
      '165 a change that was written over a value not drawn yet is in the log ' + JSON.stringify({ v, l }),
    );
  });
  // ---- found by the fifth review ----
  t('168', {}, async (p) => {
    // three changes to one task go out together, and the task is deleted a moment later
    await p.until(cards);
    await failing(p, true);
    await change(p, 'e-status-s2', 'approved');
    await change(p, 'e-note-s2', 'IN-BETWEEN');
    await change(p, 'e-status-s2', 'fixed');
    await sleep(500);
    await failing(p, false);
    const sent = await p.until(() => window.__m.store.items.s2.d.note === 'IN-BETWEEN', [], 60000);
    await sleep(400);
    await gone(p, 's2');
    await sleep(8000);
    const note = await told(p, 'IN-BETWEEN');
    const status = await told(p, T['status.fixed']);
    ok(
      sent && note.length === 1 && status.length === 1,
      '168 several changes to one task that are sent again together each have their entry ' +
        JSON.stringify({ sent, note, status }),
    );
  });
  if (mirrors) {
    t('171', {}, async (p) => {
      await before(p, () => {
        window.__docs = [];
        const use = window.claude.use;
        window.claude.use = async (k) =>
          k === 'mcp'
            ? {
                callTool: async (s, tool, a) => {
                  if (tool === 'update_doc') {
                    window.__docs.push(a.requests.map((r) => (r.insertText ? r.insertText.text : '')).join(''));
                  }
                  return { body: { content: [{ endIndex: 1 }] } };
                },
              }
            : use(k);
      });
      await p.until(cards);
      await failing(p, true);
      await change(p, 'e-note-s2', 'LATE-ENTRY');
      await sleep(9000);
      await failing(p, false);
      await p.until(() => window.__m.store.items.s2.d.note === 'LATE-ENTRY', [], 60000);
      const line = T['log.change'].split('{new}')[0].slice(-3) + 'LATE-ENTRY';
      const there = await p.until(
        (line2) => (window.__docs[window.__docs.length - 1] || '').includes(line2),
        [line],
        15000,
      );
      ok(
        there,
        '171 the copy in Google Docs has the log entry of a change that was saved late ' +
          JSON.stringify(await p.run(() => window.__docs.length)),
      );
    });
  }
  // ---- found by the tenth review ----
  for (const [what, steps, want] of [
    ['there and back', ['approved', 'doing'], []],
    ['twice', ['approved', 'closed'], [['doing', 'closed']]],
  ]) {
    t('183', {}, async (p) => {
      await p.until(cards);
      await failing(p, true);
      for (const s of steps) {
        await change(p, 'e-status-s2', s);
        await sleep(600);
      }
      await failing(p, false);
      await p.until((v) => window.__m.store.items.s2.d.status === v, [steps[1]], 60000);
      await sleep(2500);
      await p.run(() => window.__m.emit('items'));
      await sleep(9000);
      const d = await p.run(() =>
        Object.values(window.__m.store.log)
          .filter((x) => x.d.itemId === 's2' && x.d.at > new Date(Date.now() - 100000).toISOString())
          .map((x) => x.d.details),
      );
      const line = ([a, b]) =>
        T['log.change']
          .replace('{field}', T['field.status'])
          .replace('{old}', T['status.' + a])
          .replace('{new}', T['status.' + b]);
      ok(
        JSON.stringify(d) === JSON.stringify(want.map(line)),
        '183 a status changed ' +
          what +
          ' while nothing could be saved: the log has only what the database got ' +
          JSON.stringify(d),
      );
    });
  }
};
