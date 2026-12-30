// The live demo runs outside claude.ai, so this file stands in for what claude.ai gives a board: the database, files and the user.
// Everything stays in this tab (session storage): a reload keeps the changes, a new tab starts over. Nothing is sent anywhere.
// demo/build.py puts the made-up documents in DATA and their files in FILES.
(function () {
  'use strict';
  const DATA = /*DATA*/ {};
  const FILES = /*FILES*/ {};
  const KEY = 'board_live_demo';
  // "@-3" is the date three days ago, "@-3!" that moment, so the demo never looks old
  const dated = (v) => {
    if (Array.isArray(v)) {
      return v.map(dated);
    }
    if (v && typeof v === 'object') {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dated(x)]));
    }
    const m = typeof v === 'string' && /^@(-?\d+)(!?)$/.exec(v);
    if (!m) {
      return v;
    }
    const t = new Date(Date.now() - 600000 + m[1] * 86400000);
    const two = (n) => String(n).padStart(2, '0');
    return m[2]
      ? t.toISOString().slice(0, 19) + 'Z'
      : t.getFullYear() + '-' + two(t.getMonth() + 1) + '-' + two(t.getDate());
  };
  let store = null;
  try {
    store = JSON.parse(sessionStorage.getItem(KEY));
  } catch (e) {}
  if (!store) {
    store = dated(DATA);
    // what an earlier visit left in this browser belongs to tasks that are gone; the choices made in the settings stay
    try {
      ['cache1', 'local3', 'drafts', 'bk_day', 'proj'].forEach((k) => localStorage.removeItem('demo_' + k));
    } catch (e) {}
  }
  const keep = () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(store));
    } catch (e) {}
  };
  const col = (c) => store[c] || (store[c] = {});
  const copy = (o) => JSON.parse(JSON.stringify(o));
  const subs = {};
  const freeze = (o) => {
    if (o && typeof o === 'object') {
      Object.values(o).forEach(freeze);
      Object.freeze(o);
    }
    return o;
  };
  const doc = (c, id) => {
    const x = col(c)[id];
    const d = x && freeze(copy(x));
    return { id, exists: !!x, data: () => d };
  };
  const snap = (c) => {
    const docs = Object.keys(col(c)).map((id) => doc(c, id));
    return { docs, size: docs.length, metadata: { fromCache: false, hasPendingWrites: false } };
  };
  const later = (f) =>
    new Promise((ok, no) =>
      setTimeout(() => {
        try {
          ok(f());
        } catch (e) {
          no(e);
        }
      }, 30),
    );
  const write = (c, change) =>
    later(() => {
      change();
      keep();
      (subs[c] || []).forEach((fn) => setTimeout(() => fn(snap(c)), 0));
    });
  const newId = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  const ref = (c, id) => ({
    id,
    get: () => later(() => doc(c, id)),
    set: (d) =>
      write(c, () => {
        col(c)[id] = copy(d);
      }),
    update: (d) =>
      write(c, () => {
        if (!col(c)[id]) {
          throw Object.assign(new Error('missing'), { code: 'not-found' });
        }
        Object.assign(col(c)[id], copy(d));
      }),
    delete: () =>
      write(c, () => {
        delete col(c)[id];
      }),
    acquire: async () => ({ acquired: true }),
  });
  const db = {
    collection: (c) => ({
      doc: (id) => ref(c, id),
      add: async (d) => {
        const id = newId();
        await ref(c, id).set(d);
        return { id };
      },
      get: () => later(() => snap(c)),
      onSnapshot: (fn) => {
        (subs[c] = subs[c] || []).push(fn);
        setTimeout(() => fn(snap(c)), 0);
        return () => {
          subs[c] = subs[c].filter((x) => x !== fn);
        };
      },
    }),
  };
  const assets = {
    list: async () => ({ assets: Object.entries(FILES).map(([id, url]) => ({ id, url })) }),
    upload: async () => {
      throw Object.assign(new Error('the demo takes no files'), { code: 'demo' });
    },
  };
  const downloads = {
    save: async (o) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(o.data instanceof Blob ? o.data : new Blob([o.data]));
      a.download = o.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    },
  };
  const user = { id: async () => 'demo_visitor', isOwner: async () => true, can: async () => true };
  const parts = { db, assets, downloads, user, permissions: { state: async () => 'granted' } };
  window.claude = { use: async (name) => parts[name] || null };
})();
