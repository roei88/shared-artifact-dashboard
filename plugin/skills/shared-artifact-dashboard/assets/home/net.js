// The adapter: on a home it answers where claude.ai would, window.claude.use(name). It runs in the page before the board.
(() => {
  const home = window.BOARD_HOME;
  if (!home) {
    return;
  }
  const LAZY = ['backups', 'backup_parts'];
  const store = new Map(); // collection -> Map(id -> data)
  const subs = new Map(); // collection -> Set of {fn, err}
  const arrivals = new Set(); // writes that wait for their news
  let seq = 0;
  let edition = '';
  let fresh = false;
  let connection = null; // {stop()}
  let failures = 0;
  let socketFails = 0;
  let socketTried = 0;
  let timer = 0;
  let roster = home.people;

  const colOf = (path) => path.slice(0, path.lastIndexOf('/'));
  const backoff = () => Math.min(8000, 500 * 2 ** failures++) + Math.random() * 300;
  const newId = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  const failure = (code, message) => Object.assign(new Error(message || code), { code });

  function freeze(value) {
    if (value && typeof value === 'object') {
      Object.values(value).forEach(freeze);
      Object.freeze(value);
    }
    return value;
  }
  const document_ = (id, data) => {
    const copy = data && freeze(structuredClone(data));
    return { id, exists: !!data, data: () => copy };
  };
  function snapshot(entries, fromCache) {
    const docs = entries.map(([id, data]) => document_(id, data));
    return { docs, size: docs.length, metadata: { fromCache, hasPendingWrites: false } };
  }
  const stored = (col) => snapshot([...(store.get(col) || [])], !fresh);
  const tell = (col) => (subs.get(col) || []).forEach((s) => s.fn(stored(col)));

  // an answer of the home says so in a header: what does not is never taken for data
  async function ask(path, options) {
    let response;
    try {
      response = await fetch(path, options);
    } catch (e) {
      if (e.name === 'AbortError') {
        throw e;
      }
      throw failure('unavailable');
    }
    if (!response.headers.get('x-board')) {
      throw failure('unavailable');
    }
    if (response.ok) {
      return response.json();
    }
    const body = await response.json().catch(() => ({}));
    throw failure(body.code || 'unavailable', body.message);
  }

  function take(news) {
    const changed = new Set();
    if (news.reset) {
      for (const col of store.keys()) {
        changed.add(col);
      }
      store.clear();
      seq = 0;
    }
    edition = news.home;
    for (const d of news.docs) {
      const col = colOf(d.path);
      const id = d.path.slice(col.length + 1);
      if (!store.has(col)) {
        store.set(col, new Map());
      }
      if (d.data === null) {
        store.get(col).delete(id);
      } else {
        store.get(col).set(id, d.data);
      }
      changed.add(col);
    }
    seq = Math.max(seq, news.seq);
    return changed;
  }

  function receive(news) {
    const first = !fresh;
    fresh = true;
    failures = 0;
    const changed = take(news);
    (first || news.reset ? new Set([...subs.keys(), ...changed]) : changed).forEach(tell);
    arrivals.forEach((wake) => wake());
    // the names of the people stand in the page: it offers to load again
    if (news.people !== roster) {
      roster = news.people;
      window.dispatchEvent(new Event('board-people'));
    }
  }

  // the board asks again by itself after an error of a subscription
  function lose() {
    if (!fresh) {
      return;
    }
    fresh = false;
    for (const [col, set] of subs) {
      subs.set(col, new Set());
      set.forEach((s) => s.err && s.err({ code: 'unavailable' }));
    }
  }

  function stop() {
    clearTimeout(timer);
    const old = connection;
    connection = null;
    if (old) {
      old.stop();
    }
  }
  function later(ms) {
    clearTimeout(timer);
    timer = setTimeout(go, ms);
  }
  const news = () => `/api/docs?since=${seq}&home=${encodeURIComponent(edition)}`;

  async function go() {
    clearTimeout(timer);
    if (connection) {
      return;
    }
    const abort = new AbortController();
    const mine = (connection = { stop: () => abort.abort() });
    try {
      const answer = await ask(news(), { signal: abort.signal });
      if (connection !== mine) {
        return;
      }
      receive(answer);
      connection = null;
      if (socketFails < 2 || Date.now() - socketTried > 300000) {
        openSocket();
      } else {
        poll();
      }
    } catch (e) {
      if (connection !== mine) {
        return;
      }
      connection = null;
      lose();
      later(backoff());
    }
  }

  function openSocket() {
    socketTried = Date.now();
    const url = location.origin.replace(/^http/, 'ws') + `/api/live?since=${seq}&home=${encodeURIComponent(edition)}`;
    const socket = new WebSocket(url);
    let opened = false;
    let beat = 0;
    let deadline = 0;
    const mine = (connection = {
      stop() {
        clearInterval(beat);
        clearTimeout(deadline);
        socket.onopen = socket.onmessage = socket.onclose = null;
        socket.close();
      },
    });
    // the socket ended, or it stays silent
    const ended = () => {
      if (connection !== mine) {
        return;
      }
      stop();
      if (opened) {
        lose();
        later(200);
      } else {
        socketFails++;
        later(backoff());
      }
    };
    mine.ping = () => {
      if (socket.readyState === 1) {
        socket.send('ping');
        clearTimeout(deadline);
        deadline = setTimeout(ended, 5000);
      }
    };
    deadline = setTimeout(ended, 10000);
    socket.onopen = () => {
      opened = true;
      socketFails = 0;
      beat = setInterval(mine.ping, 25000);
    };
    socket.onmessage = (event) => {
      clearTimeout(deadline);
      if (event.data !== 'pong') {
        receive(JSON.parse(event.data));
      }
    };
    socket.onclose = ended;
  }

  // where sockets do not pass, the home answers when there is news; every 5 minutes a socket is tried again
  async function poll() {
    const abort = new AbortController();
    const mine = (connection = { stop: () => abort.abort() });
    try {
      while (connection === mine) {
        const answer = await ask(news() + '&wait=25&people=' + roster, { signal: abort.signal });
        if (connection === mine && (answer.docs.length || answer.reset || answer.people !== roster || !fresh)) {
          receive(answer);
        }
        if (connection === mine && Date.now() - socketTried > 300000) {
          connection = null;
          openSocket();
        }
      }
    } catch (e) {
      if (connection === mine) {
        connection = null;
        lose();
        later(backoff());
      }
    }
  }

  // a write is done when its change is here too, as on claude.ai
  function arrived(n) {
    if (seq >= n) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const done = () => {
        if (seq >= n) {
          clearTimeout(limit);
          arrivals.delete(done);
          resolve();
        }
      };
      const limit = setTimeout(() => {
        arrivals.delete(done);
        resolve();
      }, 1500);
      arrivals.add(done);
    });
  }

  const post = (path, value) =>
    ask(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });

  async function send(ops) {
    const answer = await post('/api/write', { ops, key: newId() });
    if (ops.some((o) => !LAZY.includes(colOf(o.path)))) {
      await arrived(answer.seq);
    }
  }

  const query = (name, value) => ask(`/api/docs?${name}=${encodeURIComponent(value)}`);

  function ref(col, id) {
    const path = col + '/' + id;
    return {
      id,
      get: async () => {
        const found = (await query('path', path)).docs[0];
        return document_(id, found && found.data);
      },
      set: (data) => send([{ op: 'set', path, data }]),
      update: (data) => send([{ op: 'update', path, data }]),
      delete: () => send([{ op: 'delete', path }]),
      acquire: ({ holder, ttlMs, data } = {}) => post('/api/lease', { name: path, holder, ttlMs, data }),
    };
  }

  function collection(col) {
    return {
      doc: (id) => ref(col, id),
      add: async (data) => {
        const id = newId();
        await ref(col, id).set(data);
        return { id };
      },
      get: async () => {
        const answer = await query('col', col);
        return snapshot(
          answer.docs.map((d) => [d.path.slice(col.length + 1), d.data]),
          false,
        );
      },
      onSnapshot(fn, err) {
        const sub = { fn, err };
        if (!subs.has(col)) {
          subs.set(col, new Set());
        }
        subs.get(col).add(sub);
        if (fresh) {
          setTimeout(() => fn(stored(col)), 0);
        }
        return () => subs.get(col).delete(sub);
      },
    };
  }

  const me = home.me;
  const user = {
    id: async () => me.id,
    isOwner: async () => me.role === 'owner',
    can: async () => me.role !== 'viewer',
  };
  const assets = {
    upload: (blob, options) =>
      ask('/api/files', {
        method: 'POST',
        headers: { 'Content-Type': (options && options.type) || blob.type || 'application/octet-stream' },
        body: blob,
      }),
  };
  const downloads = {
    save: async ({ filename, data }) => {
      const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
      const link = Object.assign(document.createElement('a'), { href: url, download: filename });
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    },
  };

  addEventListener('offline', () => {
    stop();
    lose();
  });
  addEventListener('online', () => {
    failures = 0;
    later(0);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      failures = 0;
      if (connection && connection.ping) {
        connection.ping();
      } else if (!connection) {
        later(0);
      }
    }
  });
  later(0);

  const parts = { db: { collection }, user, assets, downloads };
  window.claude = { use: async (name) => parts[name] || null };
})();
