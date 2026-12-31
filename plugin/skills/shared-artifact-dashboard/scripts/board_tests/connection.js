// Board tests: reading the database: first load, lost connections, and what the board says about them.

module.exports = (t, tools) => {
  const { T, again, before, cards, change, data, failing, gone, mirrors, ok, other, sleep, two } = tools;
  t('8', {}, async (p) => {
    await p.until(cards);
    const id = Object.keys(data.items).find((k) => data.items[k].status === 'new');
    await p.run(
      (id2) =>
        window.__m.apply([
          {
            op: 'update',
            path: 'items/' + id2,
            ifVersion: 1,
            data: { title: 'changed by someone else', updatedAt: new Date().toISOString() },
          },
        ]),
      id,
    );
    const live = await p.until(() => document.querySelector('#items').textContent.includes('changed by someone else'));
    await p.run(
      (id3, d) =>
        window.__m.emit('items', true, window.__m.snapOf([{ id: id3, d: { ...d, title: 'an old saved copy' } }], true)),
      id,
      data.items[id],
    );
    await sleep(700);
    const kept = await p.run(() => !document.querySelector('#items').textContent.includes('an old saved copy'));
    ok(live && kept, '8 a change from outside shows without a reload; an old saved copy never replaces confirmed data');
  });
  t('9', {}, async (p) => {
    await p.until(cards);
    const n = await p.run(() => window.__m.subCount);
    await p.run(() => window.__m.drop('items'));
    ok(
      await p.until((n2) => window.__m.subCount === n2 + 1, [n], 6000),
      '9 a dropped live connection comes back within seconds',
    );
  });
  t('13', { first: true, mute: true }, async (p) => {
    const shown = () =>
      p.run(() => {
        const a = document.getElementById('sync-alert');
        return !!a && !a.hidden;
      });
    await sleep(30000);
    const at30 = await shown();
    const at80 = await p.until(
      () => {
        const a = document.getElementById('sync-alert');
        return !!a && !a.hidden;
      },
      [],
      50000,
    );
    await p.run(() => {
      window.__m.mute = false;
      ['items', 'releases', 'log', 'projects'].forEach((c) => window.__m.emit(c));
    });
    const gone2 = await p.until(() => document.getElementById('sync-alert').hidden, [], 6000);
    ok(!at30 && at80 && gone2, '13 no data for a minute: a warning appears (not at 30 s), and hides when data arrives');
  });
  t('19', {}, async (p) => {
    await before(p, () => {
      const use = window.claude.use;
      window.claude.use = async (k) => {
        const db = await use(k);
        if (k !== 'db' || db.__slow) {
          return db;
        }
        db.__slow = 1;
        const old = db.collection;
        db.collection = (c) => {
          const C = old(c);
          return {
            ...C,
            get: async () => {
              const s = await C.get();
              await new Promise((r) => setTimeout(r, 1500));
              return s;
            },
          };
        };
        return db;
      };
    });
    await p.until(cards);
    await other(p, 's1', { title: 'newer title' });
    const shown = await p.until(() => document.querySelector('#items').textContent.includes('newer title'));
    await sleep(2200);
    ok(
      shown && (await p.run(() => document.querySelector('#items').textContent.includes('newer title'))),
      '19 a slow first answer does not replace what the live connection already brought',
    );
  });
  t('20', {}, async (p) => {
    await p.until(cards);
    await other(p, 's1', { title: 'newer title' });
    await p.until(() => document.querySelector('#items').textContent.includes('newer title'));
    await p.run((d) => {
      const m = window.__m;
      m.drop('items');
      m.subs.items = [{ fn: null }];
    }, 0);
    // the connection returns, and first hands over a copy saved earlier
    await p.run(() => {
      const m = window.__m;
      m.subs.items = [];
      m.mute = true;
    });
    await p.until(() => window.__m.subs.items.length, [], 8000);
    await p.run((d) => {
      const m = window.__m;
      const s = m.snapOf(
        Object.keys(d).map((id) => ({ id, d: d[id] })),
        true,
      );
      m.subs.items[0].fn(s);
    }, data.items);
    await sleep(400);
    ok(
      await p.run(() => document.querySelector('#items').textContent.includes('newer title')),
      '20 after a dropped connection too, a saved copy does not replace confirmed data',
    );
  });
  t('34', {}, async (p) => {
    await p.until(cards);
    const n = await p.run(() => {
      const m = window.__m;
      const l = m.subs.items;
      const n3 = m.subCount;
      m.subs.items = [];
      l.forEach((x) => x.err({ code: 'resource_exhausted' }));
      return n3;
    });
    ok(
      await p.until((n4) => window.__m.subCount === n4 + 1, [n], 6000),
      '34 a live connection that ended because of load comes back too',
    );
  });
  if (mirrors) {
    t('36', { data: two }, async (p) => {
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
        window.__m.mute = true;
      });
      await sleep(8000);
      const early = await p.run(() => window.__docs.length);
      await p.run(() => {
        window.__m.mute = false;
        ['items', 'releases', 'log', 'projects'].forEach((c) => window.__m.emit(c));
      });
      await p.until(cards);
      await p.until(() => window.__docs.length, [], 15000);
      const n = await p.run(() => window.__docs.length);
      await change(p, 'e-status-s1', 'doing');
      await sleep(200);
      await p.click('#pp-btn');
      await p.click('#pp-menu .pp-it', 1);
      await sleep(8000);
      const away = await p.run((n5) => window.__docs.slice(n5).filter((x) => x.includes('Second')).length, n);
      await p.click('#pp-btn');
      await p.click('#pp-menu .pp-it', 0);
      const last = await p.until((n6) => window.__docs.slice(n6).pop(), [n], 15000);
      ok(
        !early && !away && last && last.includes('PRJ-1'),
        '36 the copy in Google Docs is never written before the data arrived or with another project, and catches up later ' +
          JSON.stringify({ early, away, last: !!last }),
      );
    });
  }
  t('124', {}, async (p) => {
    const says = (k) => p.until((s) => document.getElementById('sync').textContent === s, [T[k]], 3000);
    await p.until(cards);
    const start = await says('sync.ok');
    const net = (offline) =>
      p.send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await p.send('Network.enable');
    await p.run(() => {
      window.__m.mute = true;
    });
    await net(true);
    const off = await says('sync.saved_copy');
    const n = await p.run(cards);
    await p.run(() => {
      window.__m.mute = false;
    });
    await net(false);
    const back = await says('sync.ok');
    ok(
      start && off && n > 0 && back,
      '124 without a network the board says it shows a saved copy, and "connected" again when it is back ' +
        JSON.stringify({ start, off, n, back }),
    );
  });
  // back online, what the database hands over may be a saved copy, or nothing for a while: the board asks until it has the real thing
  for (const [what, cached, failing_] of [
    ['a saved copy first', 1, 0],
    ['five failures first', 0, 5],
  ]) {
    t('146', {}, async (p) => {
      await p.until(cards);
      const says = (k) => p.until((s) => document.getElementById('sync').textContent === s, [T[k]], 45000);
      await says('sync.ok');
      await p.run(
        async (cached2, fails) => {
          const db = await window.claude.use('db');
          const old = db.collection;
          const n = {};
          db.collection = (c) => {
            const C = old(c);
            return {
              ...C,
              get: async () => {
                const k = (n[c] = (n[c] || 0) + 1);
                if (k <= fails) {
                  throw { code: 'unavailable' };
                }
                const s = await C.get();
                return k <= fails + cached2 ? { ...s, metadata: { fromCache: true } } : s;
              },
            };
          };
          window.dispatchEvent(new Event('offline'));
          window.dispatchEvent(new Event('online'));
        },
        cached,
        failing_,
      );
      const back = await says('sync.ok');
      ok(back, '146 back online with ' + what + ': the board ends up "connected"');
    });
  }
  t('147', {}, async (p) => {
    await p.until(cards);
    await p.run(async () => {
      const db = await window.claude.use('db');
      const old = db.collection;
      window.__gets = 0;
      db.collection = (c) => ({
        ...old(c),
        get: async () => {
          window.__gets++;
          throw { code: 'revoked' };
        },
      });
      window.dispatchEvent(new Event('offline'));
      window.dispatchEvent(new Event('online'));
    });
    await sleep(7000);
    const n = await p.run(() => window.__gets);
    ok(n === 4, '147 a refusal that will not change is not asked again and again ' + n);
  });
  // ---- found by the review of 0.1.2 ----
  t('150', {}, async (p) => {
    // the saved copy of the browser still holds a task that was deleted while the page was open
    await p.until(cards);
    await p.until(() => Object.keys(localStorage).some((k) => /_cache1$/.test(k)), [], 8000);
    await again(p);
    await p.until(cards);
    await sleep(500);
    await gone(p, 's2');
    const shown = () => p.run(() => !!document.querySelector('#items [data-id="s2"]'));
    await sleep(800);
    const online = await shown();
    await p.run(() => {
      window.__m.mute = true;
      window.dispatchEvent(new Event('offline'));
    });
    await failing(p, true);
    await change(p, 'e-note-s1', 'typed without a network');
    await sleep(800);
    const offline = await shown();
    ok(
      !online && !offline,
      '150 a deleted task does not come back when the network goes ' + JSON.stringify({ online, offline }),
    );
  });
  t('151', { noDb: true }, async (p) => {
    const said = () => p.run(() => document.getElementById('status').textContent);
    const was = await p.until(() => document.getElementById('status').textContent);
    await p.run(() => {
      window.dispatchEvent(new Event('offline'));
      window.dispatchEvent(new Event('online'));
    });
    await sleep(300);
    const now = await said();
    ok(
      was.includes(T['load.no_access']) && now === was,
      '151 without access the page goes on saying so after the network was gone ' + JSON.stringify({ was, now }),
    );
  });
  t('160', {}, async (p) => {
    // a collection too large to read whole is never confirmed, from the first load on
    await before(p, () => {
      const use = window.claude.use;
      window.__asked = 0;
      const cached = (s) => ({ ...s, metadata: { fromCache: true } });
      window.claude.use = async (k) => {
        const db = await use(k);
        if (k !== 'db' || db.__big) {
          return db;
        }
        db.__big = 1;
        const old = db.collection;
        db.collection = (c) => {
          const C = old(c);
          return c !== 'log'
            ? C
            : {
                ...C,
                get: async () => {
                  window.__asked++;
                  return cached(await C.get());
                },
                onSnapshot: (f, e) => C.onSnapshot((s) => f(cached(s)), e),
              };
        };
        return db;
      };
    });
    await p.until(cards);
    await p.run(() => {
      const real = window.setTimeout;
      window.setTimeout = (f, ms, ...a) => real(f, ms > 1500 && ms <= 30000 ? ms / 200 : ms, ...a);
      window.dispatchEvent(new Event('offline'));
      window.dispatchEvent(new Event('online'));
    });
    await sleep(3000);
    const a = await p.run(() => window.__asked);
    await sleep(3000);
    const b = await p.run(() => window.__asked);
    ok(
      a > 1 && a === b,
      '160 back online, a collection that is never confirmed is not read for ever ' + JSON.stringify({ a, b }),
    );
  });
  t('163', {}, async (p) => {
    // the network is back, but for a long while only saved copies come
    await p.until(cards);
    await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(async () => {
      const db = await window.claude.use('db');
      const old = db.collection;
      const real = window.setTimeout;
      const n = {};
      window.setTimeout = (f, ms, ...a) => real(f, ms > 1500 && ms <= 30000 ? ms / 200 : ms, ...a);
      db.collection = (c) => {
        const C = old(c);
        return {
          ...C,
          get: async () => {
            const s = await C.get();
            return (n[c] = (n[c] || 0) + 1) <= 14 ? { ...s, metadata: { fromCache: true } } : s;
          },
        };
      };
      window.dispatchEvent(new Event('offline'));
      window.dispatchEvent(new Event('online'));
    });
    const back = await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']], 15000);
    ok(back, '163 a board that was confirmed before goes on asking after many saved copies, until it is connected');
  });
  // ---- found by the seventh review ----
  t('172', {}, async (p) => {
    // the live connection of the tasks ended for good; after the network was gone the board is connected only if changes arrive again
    await p.until(cards);
    await p.run(() => {
      const m = window.__m;
      const l = m.subs.items;
      m.subs.items = [];
      l.forEach((x) => x.err({ code: 'transform_error' }));
    });
    await sleep(300);
    await p.run(() => {
      window.dispatchEvent(new Event('offline'));
      window.dispatchEvent(new Event('online'));
    });
    const back = await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']], 8000);
    await other(p, 's2', { title: 'renamed by a teammate' });
    const seen = await p.until(
      () => document.querySelector('#items').textContent.includes('renamed by a teammate'),
      [],
      5000,
    );
    ok(
      back && seen,
      '172 "connected" after the network was gone means that changes of others arrive ' +
        JSON.stringify({ back, seen }),
    );
  });
  // ---- found by the eighth review ----
  t('174', {}, async (p) => {
    // offline, this person's own change shows at once: that says nothing about what the others did meanwhile
    await p.until(cards);
    await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(() => {
      window.dispatchEvent(new Event('offline'));
      const m = window.__m;
      const all = Object.keys(m.store.items).map((id) => ({
        id,
        d: id === 's1' ? { ...m.store.items[id].d, note: 'mine' } : m.store.items[id].d,
      }));
      const s = m.snapOf(all);
      s.metadata = { fromCache: false, hasPendingWrites: true };
      m.emit('items', false, s);
    });
    await other(p, 's2', { title: 'renamed while away' }, true);
    await sleep(300);
    await p.run(() => window.dispatchEvent(new Event('online')));
    const back = await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']], 8000);
    const seen = await p.until(
      () => document.querySelector('#items').textContent.includes('renamed while away'),
      [],
      4000,
    );
    ok(
      back && seen,
      '174 a change made while offline does not hide what others did meanwhile ' + JSON.stringify({ back, seen }),
    );
  });
  t('175', {}, async (p) => {
    // the live connection ends for good while the tasks are being read again
    await p.until(cards);
    await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(async () => {
      const db = await window.claude.use('db');
      const old = db.collection;
      db.collection = (c) => {
        const C = old(c);
        return c !== 'items'
          ? C
          : {
              ...C,
              get: async () => {
                const s = await C.get();
                await new Promise((ok2) => setTimeout(ok2, 700));
                return s;
              },
            };
      };
      window.dispatchEvent(new Event('offline'));
      window.dispatchEvent(new Event('online'));
      setTimeout(() => {
        const m = window.__m;
        const l = m.subs.items;
        m.subs.items = [];
        l.forEach((x) => x.err({ code: 'transform_error' }));
      }, 200);
    });
    await sleep(1400);
    const early = await p.run((s) => document.getElementById('sync').textContent === s, T['sync.ok']);
    await other(p, 's2', { title: 'renamed by a teammate' });
    const seen = await p.until(
      () => document.querySelector('#items').textContent.includes('renamed by a teammate'),
      [],
      8000,
    );
    const back = await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']], 4000);
    ok(
      !early && seen && back,
      '175 a live connection that ends during the reading is opened again before the board says it is connected ' +
        JSON.stringify({ early, seen, back }),
    );
  });
  t('182', {}, async (p) => {
    // a slow start: part of the tasks from the platform's saved copy, then this person's own change comes back before the first real answer
    await before(p, () => {
      if (!localStorage.getItem('r9')) {
        return;
      }
      const use = window.claude.use;
      window.claude.use = async (k) => {
        const db = await use(k);
        if (k !== 'db' || db.__slow) {
          return db;
        }
        db.__slow = 1;
        const old = db.collection;
        db.collection = (c) =>
          c !== 'items'
            ? old(c)
            : {
                ...old(c),
                get: () => new Promise(() => {}),
                onSnapshot: (f) => {
                  const m = window.__m;
                  window.__say = (meta) => {
                    const s = m.snapOf([{ id: 's1', d: m.store.items.s1.d }]);
                    s.metadata = meta;
                    f(s);
                  };
                  setTimeout(() => window.__say({ fromCache: true }), 50);
                  return () => {};
                },
              };
        return db;
      };
    });
    await p.until(cards);
    const n = await p.run(() => document.querySelectorAll('#items .card.item').length);
    await sleep(3600);
    await p.run(() => localStorage.setItem('r9', '1'));
    await again(p);
    await p.until(() => window.__say);
    await sleep(500);
    const a = await p.run(() => document.querySelectorAll('#items .card.item').length);
    await p.run(() => window.__say({ fromCache: false, hasPendingWrites: true }));
    await sleep(800);
    const b = await p.run(() => document.querySelectorAll('#items .card.item').length);
    ok(
      n > 1 && a === n && b === n,
      '182 the first change after a slow start does not hide the tasks that are known from the saved copy ' +
        JSON.stringify([n, a, b]),
    );
  });
  for (const how of ['ends for a while', 'throws once']) {
    t('184', {}, async (p) => {
      // reading works, but the live connection does not
      await p.until(cards);
      await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']]);
      if (how === 'throws once') {
        await before(p, () => {
          const use = window.claude.use;
          window.claude.use = async (k) => {
            const db = await use(k);
            if (k !== 'db' || db.__th) {
              return db;
            }
            db.__th = 1;
            const old = db.collection;
            db.collection = (c) => {
              const C = old(c);
              return c !== 'items'
                ? C
                : {
                    ...C,
                    onSnapshot: (f, e) => {
                      if (!window.__threw) {
                        window.__threw = 1;
                        throw new Error('once');
                      }
                      return C.onSnapshot(f, e);
                    },
                  };
            };
            return db;
          };
        });
      } else {
        await p.run(async () => {
          const db = await window.claude.use('db');
          const old = db.collection;
          db.collection = (c) => {
            const C = old(c);
            return c !== 'items'
              ? C
              : {
                  ...C,
                  get: async () => {
                    const s = await C.get();
                    await new Promise((ok3) => setTimeout(ok3, 500));
                    return s;
                  },
                };
          };
          window.dispatchEvent(new Event('offline'));
          window.dispatchEvent(new Event('online'));
          setTimeout(() => {
            const m = window.__m;
            const l = m.subs.items;
            m.subs.items = [];
            l.forEach((x) => x.err({ code: 'unavailable' }));
          }, 100);
        });
      }
      await sleep(900);
      const early = await p.run((s) => document.getElementById('sync').textContent === s, T['sync.ok']);
      await other(p, 's2', { title: 'renamed by a teammate' });
      const seen = await p.until(
        () => document.querySelector('#items').textContent.includes('renamed by a teammate'),
        [],
        12000,
      );
      const back = await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']], 4000);
      ok(
        !early && seen && back,
        '184 the live connection ' +
          how +
          ': "connected" only when it is there again ' +
          JSON.stringify({ early, seen, back }),
      );
    });
  }
  t('185', {}, async (p) => {
    // connected again, and the first thing that comes holds this person's own change; nothing follows
    await p.until(cards);
    await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(() => {
      const m = window.__m;
      const l = m.subs.items;
      l.forEach((x) => x.err({ code: 'unavailable' }));
      m.subs.items = [];
    });
    await p.run(async () => {
      const db = await window.claude.use('db');
      const old = db.collection;
      db.collection = (c) => {
        const C = old(c);
        return c !== 'items'
          ? C
          : {
              ...C,
              onSnapshot: (f, e) => {
                const m = window.__m;
                const s = m.snapOf(Object.keys(m.store.items).map((id) => ({ id, d: m.store.items[id].d })));
                s.metadata = { fromCache: false, hasPendingWrites: true };
                setTimeout(() => {
                  f(s);
                  // the teammate's change comes right after it, and no answer brings it: the page has to ask
                  m.store.items.s2 = { v: 9, d: { ...m.store.items.s2.d, title: 'renamed by a teammate' } };
                }, 50);
                return () => {};
              },
            };
      };
    });
    const seen = await p.until(
      () => document.querySelector('#items').textContent.includes('renamed by a teammate'),
      [],
      15000,
    );
    ok(seen, "185 a connection that starts with this person's own change is asked again a moment later");
  });
  t('190', {}, async (p) => {
    // the network comes and goes: the answers are still on their way when it is gone again
    await p.until(cards);
    await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(async () => {
      const db = await window.claude.use('db');
      const old = db.collection;
      db.collection = (c) => {
        const C = old(c);
        return {
          ...C,
          get: async () => {
            const s = await C.get();
            await new Promise((ok4) => setTimeout(ok4, 500));
            return s;
          },
        };
      };
      window.dispatchEvent(new Event('offline'));
      window.dispatchEvent(new Event('online'));
      setTimeout(() => window.dispatchEvent(new Event('offline')), 150);
    });
    await sleep(3000);
    const off = await p.run((s) => document.getElementById('sync').textContent !== s, T['sync.ok']);
    await p.run(() => window.dispatchEvent(new Event('online')));
    const back = await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']], 8000);
    ok(
      off && back,
      '190 answers that arrive after the network is gone again do not make the board "connected" ' +
        JSON.stringify({ off, back }),
    );
  });
  // ---- found by the thirteenth review ----
  t('191', {}, async (p) => {
    // a device that says "offline" and is connected: no "online" ever comes, and the changes of others do
    await p.until(cards);
    await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(() => window.dispatchEvent(new Event('offline')));
    await sleep(3600);
    for (const c of ['items', 'releases']) {
      await p.run((c2) => window.__m.emit(c2), c);
    }
    const back = await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']], 6000);
    ok(back, '191 data that goes on arriving after the device said "offline" makes the board connected again');
  });
  t('192', {}, async (p) => {
    // two short drops: the answer to the first reading comes after the second one, with what was there before it
    await p.until(cards);
    await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(async () => {
      const db = await window.claude.use('db');
      const old = db.collection;
      window.__wait = 1500;
      db.collection = (c) => {
        const C = old(c);
        return {
          ...C,
          get: async () => {
            const w = window.__wait;
            const s = await C.get();
            const copy = {
              ...s,
              docs: s.docs.map((d) => {
                const v = JSON.parse(JSON.stringify(d.data()));
                return { id: d.id, data: () => v };
              }),
            };
            await new Promise((ok5) => setTimeout(ok5, w));
            return copy;
          },
        };
      };
      const ev = (n) => window.dispatchEvent(new Event(n));
      ev('offline');
      ev('online');
      await new Promise((ok6) => setTimeout(ok6, 200));
      ev('offline');
    });
    await other(p, 's2', { title: 'renamed in between' }, true);
    await p.run(() => {
      window.__wait = 2500;
      window.dispatchEvent(new Event('online'));
    });
    const back = await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']], 9000);
    await sleep(2500);
    const seen = await p.run(() => document.querySelector('#items').textContent.includes('renamed in between'));
    ok(
      back && seen,
      '192 after two short drops the board shows what the newest answer says ' + JSON.stringify({ back, seen }),
    );
  });
  // ---- found by the fourteenth review ----
  t('194', {}, async (p) => {
    // the device says "offline" and is connected, and nobody changes anything
    await p.until(cards);
    await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(() => {
      Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true });
      window.dispatchEvent(new Event('offline'));
    });
    await sleep(1500);
    const off = await p.run((s) => document.getElementById('sync').textContent !== s, T['sync.ok']);
    const back = await p.until((s) => document.getElementById('sync').textContent === s, [T['sync.ok']], 15000);
    ok(
      off && back,
      '194 a quiet board on a device that says "offline" and is connected: it asks by itself, and is connected again ' +
        JSON.stringify({ off, back }),
    );
  });
};
