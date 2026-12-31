// What more than one file of board tests uses.
const fs = require('fs');

module.exports = (tools) => {
  const { built, data, sleep } = tools;
  // ---- writing, merging, backup and restore: what must not get lost ----
  // before(): runs in the page ahead of its code, after the pretend database; then the page is loaded again
  const before = async (p, fn, ...a) => {
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + fn + ')(...' + JSON.stringify(a) + ')' });
    await again(p);
  };
  // On a busy machine Chrome now and then empties the whole storage of a private test profile at a reload, also keys the page knows nothing of.
  // A mark of the test's own is left there before every reload (an earlier emptying can have taken the one of run()). The mark is gone after the reload: the browser did it, so what was there is put back and the page loaded again.
  // The mark is there: whatever is missing, the page lost it, and the test fails.
  const again = async (p) => {
    const loaded = () =>
      p.until(
        () => !window.__old && document.readyState === 'complete' && !!document.querySelector('#items'),
        [],
        10000,
      );
    const had = await p.run(() => {
      window.__old = 1;
      try {
        localStorage.setItem('test_mark', '1');
        return { ...localStorage };
      } catch (e) {
        return {};
      }
    });
    // A runner's browser sometimes comes back from a reload with its storage empty, or with the last values gone back to
    // older ones. The page writes nothing on leaving, so what stood here now is what the next load has to find: it is put
    // back before the page's own code runs
    const keep = had.test_mark
      ? await p.send('Page.addScriptToEvaluateOnNewDocument', {
          source: `(${(was) => {
            try {
              const mine = (key) => key === 'test_mark' || key.endsWith('_local3');
              const lost = Object.keys(was).filter((key) => mine(key) && localStorage.getItem(key) !== was[key]);
              const back = Object.keys(localStorage).filter((key) => mine(key) && !(key in was));
              lost.forEach((key) => localStorage.setItem(key, was[key]));
              back.forEach((key) => localStorage.removeItem(key));
              if (lost.length || back.length) {
                console.log('NOTE the browser lost storage at a reload: put back before the page ran');
              }
            } catch (e) {}
          }})(${JSON.stringify(had)})`,
        })
      : null;
    await p.send('Page.reload');
    await loaded();
    if (keep) {
      await p.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: keep.identifier });
    }
    await sleep(300);
  };
  // hook(): fn(real, op, data) stands in for every write to one collection; real() does the write
  const hook = (p, col, fn, ...a) =>
    p.run(
      async (col2, fn2, a2) => {
        const db = await window.claude.use('db');
        const old = db.collection;
        const f = (0, eval)('(' + fn2 + ')');
        db.collection = (c) => {
          const C = old(c);
          if (c !== col2) {
            return C;
          }
          const wrap = (r) => {
            const R = { ...r };
            for (const op of ['set', 'update', 'delete']) {
              R[op] = (d) => f(() => r[op](d), op, d, r.id, ...a2);
            }
            return R;
          };
          return {
            ...C,
            doc: (id) => wrap(C.doc(id)),
            add: async (d) => {
              const id = 'add' + Math.random().toString(36).slice(2);
              await wrap(C.doc(id)).set(d);
              return { id };
            },
          };
        };
      },
      col,
      String(fn),
      a,
    );
  // the fields of a card exist only after it was opened: open it the way a person does
  const openCard = (p, id) =>
    p.run((id2) => {
      const c = document.getElementById(id2)
        ? null
        : [...document.querySelectorAll('#items .card.item')].find((c2) => id2.endsWith('-' + c2.dataset.id));
      if (c) {
        c.querySelector('summary').click();
      }
    }, id);
  // opens the card and writes in one call, so nothing is drawn again in between; what is missing is named
  const change = (p, id, v) =>
    p.run(
      (id2, v2) => {
        const all = [...document.querySelectorAll('#items .card.item')];
        const card = all.find((c) => id2.endsWith('-' + c.dataset.id));
        if (!document.getElementById(id2) && card) {
          card.querySelector('summary').click();
        }
        const e = document.getElementById(id2);
        if (!e) {
          const there = all.map((c) => c.dataset.id).join();
          const open = card ? card.querySelector('details').open : 'no such card';
          throw new Error(`no field ${id2}; cards: ${there || 'none'}; its card is open: ${open}`);
        }
        e.value = v2;
        e.dispatchEvent(new Event('input', { bubbles: true }));
        e.dispatchEvent(new Event('change', { bubbles: true }));
      },
      id,
      v,
    );
  const changeNow = (p, id, v) =>
    p.run(
      (id3, v2) => {
        const e = document.getElementById(id3);
        e.value = v2;
        e.dispatchEvent(new Event('input', { bubbles: true }));
        e.dispatchEvent(new Event('change', { bubbles: true }));
      },
      id,
      v,
    );
  const other = (p, id, d, quiet) =>
    p.run(
      (id4, d2, quiet2) => {
        const m = window.__m;
        const x = m.store.items[id4];
        m.mute = !!quiet2;
        m.apply([
          { op: 'update', path: 'items/' + id4, ifVersion: x.v, data: { ...d2, updatedAt: new Date().toISOString() } },
        ]);
        m.mute = false;
      },
      id,
      d,
      quiet,
    );
  const val = (p, col, id, k) =>
    p.run(
      (c, id5, k3) => {
        const x = window.__m.store[c][id5];
        if (!x) {
          return null;
        }
        return k3 ? x.d[k3] : true;
      },
      col,
      id,
      k,
    );
  const saved = (p, id, k, v, ms = 75000) =>
    p.until((id6, k4, v3) => JSON.stringify(window.__m.store.items[id6].d[k4]) === JSON.stringify(v3), [id, k, v], ms);
  const prefix = (/"storagePrefix":"(\w+)"/.exec(fs.readFileSync(built, 'utf8')) || [])[1];
  const LS = prefix + '_local3';
  const mirrors = fs.readFileSync(built, 'utf8').includes("callTool('Google Docs'");
  const two = {
    ...data,
    projects: {
      abc: {
        name: 'Second',
        symbol: 'ABC',
        icon: '',
        createdAt: '2026-01-10T09:00:00Z',
        updatedAt: '2026-01-10T09:00:00Z',
      },
    },
  };
  // ---- blocked by: a list of document ids; whether a task is blocked is worked out on the screen ----
  const waiting = {
    ...two,
    items: {
      ...data.items,
      s1: { ...data.items.s1, blockedBy: ['s2', 's3', 's5', 'gone', 'abc1'] },
      abc1: { ...data.items.s2, project: 'abc', num: 1 },
    },
  };
  const many = (n = 400) => {
    const c = JSON.parse(JSON.stringify(data));
    for (let k = 0; k < n; k++) {
      c.items['m' + k] = { ...data.items.s1, num: 1000 + k, title: 'Task ' + k };
    }
    return c;
  };
  // ---- saves that cannot succeed, edges of dragging and export, no outside libraries, keyboard only ----
  const toastText = (p) =>
    p.run(() => {
      const t = document.getElementById('toast');
      return t && !t.hidden ? t.textContent : '';
    });
  const fakeSortable = () => {
    window.__sorts = [];
    window.Sortable = {
      create: (el, o) => {
        const s = {
          el,
          o,
          destroy() {
            window.__sorts = window.__sorts.filter((x) => x !== s);
          },
        };
        window.__sorts.push(s);
        return s;
      },
    };
  };
  // what the library does when a card is let go: moves the element, then calls back
  const drag = (p, id, to, at) =>
    p.run(
      (id7, to2, at2) => {
        const item = document.querySelector('#items [data-id="' + id7 + '"]');
        const from = item.parentNode;
        const box = document.querySelector('#items .col-b[data-col="' + to2 + '"]');
        const idx = () => [...item.parentNode.querySelectorAll('.item')].indexOf(item);
        const oldDraggableIndex = idx();
        const o = window.__sorts.find((s) => s.el === from).o;
        o.onStart({});
        window.__m.emit('items');
        item.remove();
        box.insertBefore(item, box.querySelectorAll('.item')[at2] || null);
        o.onEnd({ item, from, to: box, oldDraggableIndex, newDraggableIndex: idx() });
      },
      id,
      to,
      at,
    );
  const order = (p, col) =>
    p.run(
      (col3) => [...document.querySelectorAll('#items .col-b[data-col="' + col3 + '"] .item')].map((c) => c.dataset.id),
      col,
    );
  // ---- 0.1.2: faults that were already out ----
  const kept = (p) => p.run((k) => localStorage.getItem(k) || '', LS);
  const gone = (p, id) =>
    p.run((id8) => {
      delete window.__m.store.items[id8];
      window.__m.emit('items');
    }, id);
  const failing = (p, on) =>
    p.run((on2) => {
      window.__m.failWrites = on2;
    }, on);
  // what the database's log says, only the entries that hold this text
  const told = (p, mark) =>
    p.run(
      (mark2) =>
        Object.values(window.__m.store.log || {})
          .map((x) => x.d.details)
          .filter((d) => String(d).includes(mark2)),
      mark,
    );
  return {
    before,
    again,
    hook,
    openCard,
    change,
    changeNow,
    other,
    val,
    saved,
    prefix,
    LS,
    mirrors,
    two,
    waiting,
    many,
    toastText,
    fakeSortable,
    drag,
    order,
    kept,
    gone,
    failing,
    told,
  };
};
