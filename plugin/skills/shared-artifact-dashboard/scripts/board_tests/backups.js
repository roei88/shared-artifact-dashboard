// Board tests: backups, restore and the export files.

module.exports = (t, tools) => {
  const {
    T,
    again,
    before,
    cards,
    change,
    data,
    failing,
    hook,
    ok,
    order,
    other,
    saved,
    sleep,
    toastText,
    val,
    waiting,
    writes,
  } = tools;
  t('31', {}, async (p) => {
    await p.until(cards);
    await p.click('#tt-tools');
    await p.click('#bk2-now');
    const made = await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    await other(p, 's1', { status: 'closed', title: 'broken title' });
    await p.run(() => {
      delete window.__m.store.items.s2;
      window.__m.emit('items');
    });
    await sleep(300);
    await p.click('#bk2-list .bk-row button');
    await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 2);
    await other(p, 's1', { note: 'written meanwhile', rank: 77 }, true);
    await p.click('#bk2-all');
    await p.click('#bk2-diff .danger.solid');
    await p.click('.cf-dlg .danger.solid');
    await p.until(() => window.__m.store.items.s2, [], 6000);
    await sleep(400);
    const r = await p.run(() => {
      const s = window.__m.store;
      const x = s.items.s1.d;
      return {
        title: x.title,
        status: x.status,
        note: x.note,
        rank: x.rank,
        back: s.items.s2 && s.items.s2.d.title,
        copies: Object.values(s.backups)
          .map((b) => b.d.kind)
          .sort(),
      };
    });
    ok(
      made &&
        r.title === data.items.s1.title &&
        r.status === 'new' &&
        r.note === 'written meanwhile' &&
        r.rank === 77 &&
        r.back === data.items.s2.title &&
        r.copies.join() === 'before,manual',
      '31 restore: brings back a changed and a deleted task, after a copy of the present state, and touches only the fields it showed ' +
        JSON.stringify(r),
    );
  });
  const big = {
    ...data,
    items: { ...data.items, s2: { ...data.items.s2, desc: '\u05d0\u05d1\u05d2 '.repeat(60000) } },
  };
  t('32', { data: big }, async (p) => {
    await before(p, () => {
      delete window.CompressionStream;
    });
    await p.until(cards);
    await p.click('#tt-tools');
    await p.click('#bk2-now');
    await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1, [], 8000);
    const max = await p.run(() =>
      Math.max(...Object.values(window.__m.store.backup_parts || {}).map((x) => new Blob([JSON.stringify(x.d)]).size)),
    );
    await other(p, 's2', { desc: 'short' });
    await sleep(200);
    await p.click('#bk2-list .bk-row button');
    const back = await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 1);
    ok(
      max > 0 && max <= 262144 && back,
      '32 a backup in a browser that cannot compress stays under the 256 KiB of one document, and opens again (' +
        max +
        ')',
    );
  });
  t('35', {}, async (p) => {
    await before(p, () => {
      window.__m.mute = true;
      const use = window.claude.use;
      window.claude.use = async (k) =>
        k === 'downloads'
          ? {
              save: async (f) => {
                window.__file = f;
              },
            }
          : use(k);
    });
    await p.click('#tt-tools');
    await p.click('#bk-json');
    await sleep(300);
    const r = await p.run(() => ({ file: !!window.__file, msg: document.getElementById('bk-msg').textContent }));
    ok(
      r.file && r.msg.includes(T['load.not_confirmed']),
      '35 a backup file taken before the data arrived says so ' + JSON.stringify(r),
    );
  });
  const starts = (text, key) => text.startsWith(T[key].split('{')[0]) && !!text;
  const xs = {
    ...waiting,
    items: {
      ...waiting.items,
      s2: {
        ...waiting.items.s2,
        title: 'a "quoted", title',
        desc: 'line 1\nline 2',
        due: '2020-01-20',
        labels: ['ios', 'web'],
      },
      s3: { ...waiting.items.s3, title: '=1+1' },
      s5: { ...waiting.items.s5, archived: true },
    },
  };
  t('53', { data: xs }, async (p) => {
    await before(p, () => {
      window.__files = {};
      const use = window.claude.use;
      window.claude.use = async (k) =>
        k === 'downloads'
          ? {
              save: async (f) => {
                window.__files[f.filename.split('.').pop()] = f.data;
              },
            }
          : use(k);
    });
    await p.until(cards);
    await sleep(300);
    await p.click('#tt-tools');
    for (const k of ['xp-md', 'xp-txt', 'bk-json', 'bk-csv']) {
      await p.click('#' + k);
    }
    await sleep(300);
    const f = await p.run(() => window.__files);
    const I = xs.items;
    const main = Object.keys(I).filter((k) => k !== 'abc1');
    const live = main.filter((k) => !I[k].archived);
    const has = (text, w) => text.includes(w);
    const lineOf = (text, k) =>
      text.split('\n').find((l) => new RegExp('^(- )?(\\[.\\] )?(\\*\\*)?PRJ-' + I[k].num + ' ').test(l)) || '';
    const md = f.md || '';
    const txt = f.txt || '';
    const bad = live.filter(
      (k) =>
        !lineOf(md, k).includes(I[k].title) ||
        !lineOf(txt, k).includes(I[k].title) ||
        (I[k].type !== 'request' &&
          !lineOf(md, k).startsWith(['closed', 'wont'].includes(I[k].status) ? '- [x] **' : '- [ ] **')),
    );
    ok(
      !bad.length &&
        has(md, '## ' + T['export.archive'].replace('{n}', 1) + '\n- PRJ-5 ') &&
        has(md, T['export.desc'].replace('{text}', 'line 1 line 2')) &&
        has(md, T['export.overdue']) &&
        has(md, T['field.blockedBy'] + ': PRJ-2, PRJ-3') &&
        has(md, '## ' + T['export.log']) &&
        !has(md, 'ABC-1 ') &&
        !/undefined|\[object|\{\w+\}/.test(md),
      '53 the Markdown file: every task of the project with its state, text, dates and links, the archive and the log ' +
        JSON.stringify(bad),
    );
    ok(
      !/\*\*|^#/m.test(txt) && has(txt, '[ ] PRJ-') && txt.split('\n').length === md.split('\n').length,
      '53 the text file: the same lines without the marks',
    );
    const rows = [];
    {
      let r = [''];
      let q = false;
      const s = f.csv.slice(1).replace(/\r\n/g, '\u0000');
      for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (q) {
          if (c === '"' && s[i + 1] === '"') {
            r[r.length - 1] += '"';
            i++;
          } else if (c === '"') {
            q = false;
          } else {
            r[r.length - 1] += c;
          }
        } else if (c === '"') {
          q = true;
        } else if (c === ',') {
          r.push('');
        } else if (c === '\u0000') {
          rows.push(r);
          r = [''];
        } else {
          r[r.length - 1] += c;
        }
      }
      rows.push(r);
    }
    const at = (k) => rows[0].indexOf(T[k]);
    const r2 = rows.find((r) => r[0] === 'PRJ-2') || [];
    ok(
      f.csv.charCodeAt(0) === 0xfeff &&
        rows.length === main.length + 1 &&
        rows.every((r) => r.length === rows[0].length) &&
        r2[at('field.title')] === I.s2.title &&
        r2[at('field.desc')] === I.s2.desc &&
        r2[at('field.labels')] === 'ios, web' &&
        rows.find((r) => r[0] === 'PRJ-1')[at('field.blockedBy')] === 'PRJ-2, PRJ-3' &&
        rows.find((r) => r[0] === 'PRJ-3')[at('field.title')] === "'=1+1",
      '53 the CSV file: a row for every task, quotes and line breaks kept, no text that a spreadsheet would run ' +
        JSON.stringify(r2.slice(0, 5)),
    );
    const j = JSON.parse(f.json);
    const s = j.items.find((x) => x.id === 's2');
    ok(
      j.format === 'board-backup/2' &&
        j.items.length === Object.keys(I).length &&
        s.key === 'PRJ-2' &&
        s.desc === I.s2.desc &&
        j.releases.length === Object.keys(xs.releases).length &&
        j.projects.length === 1 &&
        j.log.length === Object.keys(xs.log).length,
      '53 the backup file: every project, version, task and log entry',
    );
    // and back: the file is read again, and brings back what changed since
    await other(p, 's2', { title: 'broken' });
    await sleep(200);
    await p.run((t2) => {
      const d = new DataTransfer();
      d.items.add(new File([t2], 'b.json', { type: 'application/json' }));
      const i = document.getElementById('bk2-file');
      i.files = d.files;
      i.dispatchEvent(new Event('change', { bubbles: true }));
    }, f.json);
    await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length);
    const n = await p.run(() => document.querySelectorAll('#bk2-diff .bk-d').length);
    await p.click('#bk2-0');
    await p.click('#bk2-diff .danger.solid');
    await p.click('.cf-dlg .danger.solid');
    ok(
      n === 1 && (await saved(p, 's2', 'title', I.s2.title, 6000)),
      '53 the backup file is read again, shows the one task that changed and restores it (' + n + ')',
    );
  });
  t('54', {}, async (p) => {
    // the test browser reaches no other site: this is the page with the libraries blocked
    await p.until(cards);
    await sleep(500);
    const none = await p.run(() => !window.Sortable && !window.html2canvas);
    const before2 = await toastText(p);
    const r = await p.run(() => {
      const b = document.querySelector('#items .mini .title-row').getBoundingClientRect();
      return { x: b.x + 40, y: b.y + 8 };
    });
    await p.move(r.x, r.y);
    await p.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: r.x,
      y: r.y,
      button: 'left',
      buttons: 1,
      clickCount: 1,
    });
    await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + 30, y: r.y, button: 'left', buttons: 1 });
    await sleep(100);
    const said = await toastText(p);
    await p.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: r.x + 30,
      y: r.y,
      button: 'left',
      clickCount: 1,
    });
    await change(p, 'e-status-s1', 'doing');
    const st = await saved(p, 's1', 'status', 'doing', 3000);
    const col = await order(p, 'doing');
    await p.click('#tt-tools');
    await p.click('#xp-pdf');
    const pdf = await p.until(
      (s) => {
        const m = document.getElementById('xp-msg').textContent;
        return m && m !== s && m;
      },
      [T['export.making_pdf']],
      8000,
    );
    const left = await p.run(() => !!document.querySelector('.xp-host'));
    await p.click('#bk2-now');
    const bk = await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    ok(
      none &&
        !before2 &&
        said === T['msg.no_drag'] &&
        st &&
        col.includes('s1') &&
        starts(String(pdf), 'export.pdf_failed') &&
        !left &&
        bk,
      '54 with the outside libraries blocked: dragging and PDF say so, and status, export and backup work ' +
        JSON.stringify({ none, before: before2, said, col, pdf, left }),
    );
  });
  t('60', {}, async (p) => {
    await p.until(cards);
    await p.until(() => Object.keys(window.__m.store.backups || {}).length === 1, [], 15000);
    await p.click('#tt-tools'); // the daily copy is there first
    const count = () =>
      p.run(() => [Object.keys(window.__m.store.backups).length, Object.keys(window.__m.store.backup_parts).length]);
    const was = await count();
    await hook(p, 'backups', (real, op) => (op === 'set' ? Promise.reject({ code: 'quota_exceeded' }) : real()));
    await p.click('#bk2-now');
    const said = await p.until(
      (s) => {
        const x = document.getElementById('bk2-msg');
        return x && x.textContent.startsWith(s) && x.textContent;
      },
      [T['backup.failed'].split('{')[0]],
      12000,
    );
    const left = await count();
    const tried = (await p.run(writes, 'set', 'backup_parts')).length;
    ok(
      said && tried > was[1] && JSON.stringify(left) === JSON.stringify(was),
      '60 a backup that failed in the middle says so and leaves no parts behind ' +
        JSON.stringify({ said, was, left, tried }),
    );
  });
  // a comparison of a backup on the screen: s1 has another title since, s2 was deleted
  const compare = async (p) => {
    await p.until(cards);
    await p.click('#tt-tools');
    await p.click('#bk2-now');
    await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    await other(p, 's1', { title: 'changed after the copy' });
    await p.run(() => {
      delete window.__m.store.items.s2;
      window.__m.emit('items');
    });
    await sleep(300);
    await p.click('#bk2-list .bk-row button');
    await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 2);
    await p.click('#bk2-all');
  };
  const restore = async (p) => {
    await p.click('#bk2-diff .danger.solid');
    await p.click('.cf-dlg .danger.solid');
    await sleep(1500);
  };
  const state = (p) =>
    p.run(() => ({
      writes: window.__m.writes.filter((w) => w[1] === 'items' && w[0] !== 'failed').length,
      copies: Object.values(window.__m.store.backups).filter((b) => b.d.kind === 'before').length,
      rows: document.querySelectorAll('#bk2-diff .bk-d').length,
      said: document.getElementById('bk2-msg').textContent,
    }));
  for (const [what, id, meanwhile, rows] of [
    ['writes the same field', 's1', (p) => other(p, 's1', { title: 'written meanwhile' }, true), 2],
    [
      'deletes the task',
      's1',
      (p) =>
        p.run(() => {
          delete window.__m.store.items.s1;
        }),
      2,
    ],
    [
      'brings the missing task back',
      's2',
      (p) =>
        p.run((d) => {
          window.__m.store.items.s2 = { v: 9, d };
        }, data.items.s2),
      1,
    ],
  ]) {
    t('126', {}, async (p) => {
      await compare(p);
      await meanwhile(p);
      const was = await state(p);
      await restore(p);
      const now = await state(p);
      ok(
        now.writes === was.writes && now.copies === 0 && now.rows === rows && now.said.includes(data.items[id].title),
        '126 a teammate ' +
          what +
          ' after the comparison: nothing is written, and the comparison is drawn again ' +
          JSON.stringify({ was, now }),
      );
    });
  }
  t('148', {}, async (p) => {
    await compare(p);
    await other(p, 's1', { note: 'not in the comparison' }, true);
    await restore(p);
    await p.until(() => window.__m.store.items.s2, [], 6000);
    await sleep(400);
    const r = await p.run(() => {
      const s = window.__m.store.items;
      return { title: s.s1.d.title, note: s.s1.d.note, back: !!s.s2 };
    });
    ok(
      r.title === data.items.s1.title && r.note === 'not in the comparison' && r.back,
      '148 a change outside the comparison does not stop a restore ' + JSON.stringify(r),
    );
  });
  t('149', {}, async (p) => {
    // the comparison shows this person's own change that still waits to be saved: it is not somebody else's
    await p.until(cards);
    await p.click('#tt-tools');
    await p.click('#bk2-now');
    await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    await p.click('#tt-items');
    await failing(p, true);
    await change(p, 'e-note-s1', 'my note that waits');
    await sleep(500);
    await p.click('#tt-tools');
    await p.click('#bk2-list .bk-row button');
    await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 1);
    await p.click('#bk2-all');
    await failing(p, false);
    await restore(p);
    const r = await state(p);
    const note = await val(p, 'items', 's1', 'note');
    ok(
      r.copies === 1 && note === '',
      "149 this person's own waiting change does not stop a restore " + JSON.stringify({ r, note }),
    );
  });
  t('178', {}, async (p) => {
    // a teammate writes to the second row while the first one is being restored
    await compare(p);
    await hook(
      p,
      'items',
      async (real, op, d, id, s2) => {
        const r = await real();
        if (!window.__first) {
          window.__first = id;
          const m = window.__m;
          if (id === 's1') {
            m.store.items.s2 = { v: 9, d: { ...s2, title: 'theirs' } };
          } else {
            m.store.items.s1.d = { ...m.store.items.s1.d, title: 'theirs' };
          }
        }
        return r;
      },
      data.items.s2,
    );
    await restore(p);
    await sleep(1500);
    const r = await p.run(() => {
      const s = window.__m.store.items;
      const f = window.__first;
      const o = f === 's1' ? 's2' : 's1';
      return { f, first: s[f].d.title, other: s[o].d.title, said: document.getElementById('bk2-msg').textContent };
    });
    ok(
      r.f &&
        r.first === data.items[r.f].title &&
        r.other === 'theirs' &&
        r.said ===
          T['restore.stopped']
            .replace(
              '{name}',
              'PRJ-' +
                data.items[r.f === 's1' ? 's2' : 's1'].num +
                ' ' +
                (r.f === 's1' ? data.items.s2.title : data.items.s1.title),
            )
            .replace('{n}', '1'),
      '178 a teammate changes a task while the restore is running: it stops there, and says how many were restored ' +
        JSON.stringify(r),
    );
  });
  t('179', {}, async (p) => {
    // the second row is refused, and the button is pressed again
    await compare(p);
    await hook(p, 'items', (real, op, d, id) => {
      window.__first = window.__first || id;
      return id !== window.__first && !window.__good ? Promise.reject({ code: 'invalid_argument' }) : real();
    });
    await restore(p);
    await p.until(
      () => {
        const b = document.querySelector('#bk2-diff .danger.solid');
        return b && !b.disabled && document.getElementById('bk2-msg').textContent;
      },
      [],
      30000,
    );
    const half = (await state(p)).said;
    await p.run(() => {
      window.__good = true;
    });
    await restore(p);
    await p.until(() => window.__m.store.items.s2, [], 6000);
    await sleep(1000);
    const r = await p.run(
      (a) => ({
        s1: window.__m.store.items.s1.d.title,
        s2: !!window.__m.store.items.s2,
        logs: Object.values(window.__m.store.log).filter((x) => JSON.stringify(x.d).includes(a)).length,
        said: document.getElementById('bk2-msg').textContent,
      }),
      T['action.from_backup'],
    );
    ok(
      half && r.s1 === data.items.s1.title && r.s2 && r.logs === 2,
      '179 a restore that stopped half way goes on when the button is pressed again, and tells each task once ' +
        JSON.stringify({ half, r }),
    );
  });

  const kept = (p) =>
    p.run(() => {
      const k = Object.keys(localStorage).find((x) => x.endsWith('_local3'));
      const e = ((JSON.parse(localStorage.getItem(k) || '{}').items || {}).s1 || {}).d || {};
      return {
        waiting: e.note || '',
        stored: window.__m.store.items.s1.d.note || '',
        title: window.__m.store.items.s1.d.title,
      };
    });
  const typeNote = async (p) => {
    await compare(p);
    await p.click('#tt-items');
    await failing(p, true);
    await change(p, 'e-note-s1', 'my unrelated note');
    await sleep(500);
    await p.click('#tt-tools');
    await failing(p, false);
  };
  t('204', {}, async (p) => {
    await typeNote(p);
    const had = await kept(p);
    await restore(p);
    const r = await kept(p);
    ok(
      r.waiting === 'my unrelated note' || r.stored === 'my unrelated note',
      '204 what this person wrote in another field and is not saved yet stays after a restore ' +
        JSON.stringify({ had, r }),
    );
  });
  t('205', {}, async (p) => {
    await typeNote(p);
    const had = await kept(p);
    await hook(p, 'items', () => Promise.reject({ code: 'invalid_argument' }));
    await restore(p);
    await sleep(5000);
    const r = await kept(p);
    ok(
      r.waiting === 'my unrelated note',
      '205 a restore that is refused takes nothing away from what is not saved yet ' + JSON.stringify({ had, r }),
    );
  });
  t('206', {}, async (p) => {
    await compare(p);
    await hook(p, 'items', async (real, op, d, id) => {
      if (id === 's1' && !window.__x) {
        window.__x = 1;
        setTimeout(() => {
          const m = window.__m;
          m.store.items.s1.d = { ...m.store.items.s1.d, title: 'theirs' };
        }, 200);
        return Promise.reject({ code: 'unavailable' });
      }
      return real();
    });
    await restore(p);
    await sleep(4000);
    const r = await kept(p);
    ok(
      r.title === 'theirs',
      '206 a teammate changes the task before a second try: the restore stops there ' + JSON.stringify(r),
    );
  });

  // this person's note waits to be saved, stands in the comparison and is chosen
  const waitingNote = async (p) => {
    await p.until(cards);
    await p.click('#tt-tools');
    await p.click('#bk2-now');
    await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    await p.click('#tt-items');
    await failing(p, true);
    await change(p, 'e-note-s1', 'my note that waits');
    await sleep(500);
    await p.click('#tt-tools');
    await p.click('#bk2-list .bk-row button');
    await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 1);
    await p.click('#bk2-all');
    await failing(p, false);
  };
  t('207', {}, async (p) => {
    await waitingNote(p);
    await hook(p, 'items', () => Promise.reject({ code: 'invalid_argument' }));
    await restore(p);
    await p.until(() => document.getElementById('bk2-msg').textContent.includes('invalid_argument'), [], 10000);
    const r = await kept(p);
    await again(p);
    const sent = await saved(p, 's1', 'note', 'my note that waits', 60000);
    ok(
      r.waiting === 'my note that waits' && r.stored === '' && sent,
      '207 a refused restore of a field that waits to be saved: the text is there again, and is sent after a reload ' +
        JSON.stringify({ r, sent }),
    );
  });
  t('208', {}, async (p) => {
    await waitingNote(p);
    await hook(p, 'items', async (real, op, d) => {
      if ('note' in d && d.note === '') {
        window.__onItsWay = true;
        await new Promise((r) => setTimeout(r, 1500));
      }
      return Promise.reject({ code: 'invalid_argument' });
    });
    await p.click('#bk2-diff .danger.solid');
    await p.click('.cf-dlg .danger.solid');
    const onItsWay = await p.until(() => window.__onItsWay, [], 8000);
    await p.click('#tt-items');
    await change(p, 'e-note-s1', 'typed meanwhile');
    await p.until(() => document.getElementById('bk2-msg').textContent.includes('invalid_argument'), [], 15000);
    const r = await kept(p);
    ok(
      onItsWay && r.waiting === 'typed meanwhile',
      '208 what is typed in the field while the refused restore is on its way stays, not the older text ' +
        JSON.stringify({ onItsWay, r }),
    );
  });
};
