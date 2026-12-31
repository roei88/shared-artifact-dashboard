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
  // a document that was read from the home also carries its version, for a write that depends on it
  const document_ = (id, data, version) => {
    const copy = data && freeze(structuredClone(data));
    return { id, exists: !!data, data: () => copy, version };
  };
  function snapshot(entries, fromCache) {
    const docs = entries.map(([id, data, version]) => document_(id, data, version));
    return { docs, size: docs.length, metadata: { fromCache, hasPendingWrites: false } };
  }
  const stored = (col) => snapshot([...(store.get(col) || [])], !fresh);
  const tell = (col) => (subs.get(col) || []).forEach((s) => s.fn(stored(col)));

  // what the line on the screen says of the home: ok, lost, resting (until), signed_out
  let state = 'ok';
  function say(now, until) {
    if (state !== now) {
      state = now;
      window.dispatchEvent(new window.CustomEvent('board-home', { detail: { state, until } }));
    }
  }

  // access ended: what this browser kept of the board for this person goes, then the home says why
  function removed() {
    const mark = `_${home.board}_${home.me.id}_`;
    stop();
    try {
      Storage.prototype.setItem = () => {}; // nothing of the board that is still on the screen is kept again
      Object.keys(localStorage)
        .filter((k) => k.includes(mark))
        .forEach((k) => localStorage.removeItem(k));
    } catch (e) {
      // a browser that keeps nothing
    }
    location.replace('/');
  }

  // an answer of the home says so in a header: what does not is never taken for data
  async function ask(path, options = {}) {
    let response;
    try {
      // the page says who it was opened for: after somebody else signed in here, nothing is sent in their name
      response = await fetch(path, { ...options, headers: { ...options.headers, 'x-as': home.me.id } });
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
    if (body.code === 'removed') {
      removed();
    } else if (body.code === 'signed_out' || body.code === 'resting') {
      say(body.code, body.until);
    }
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
    if (first) {
      say('ok');
    }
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

  // after a request that failed: what is wrong, and when to ask again
  function failed(e) {
    lose();
    if (e.code !== 'signed_out' && e.code !== 'resting') {
      say('lost');
    }
    later(e.code === 'resting' ? 20000 : backoff());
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
      failed(e);
    }
  }

  function openSocket() {
    socketTried = Date.now();
    const url =
      location.origin.replace(/^http/, 'ws') +
      `/api/live?since=${seq}&home=${encodeURIComponent(edition)}&as=${home.me.id}`;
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
    const ended = (event) => {
      if (connection !== mine) {
        return;
      }
      stop();
      if (event && event.code === 4401) {
        removed();
      } else if (opened) {
        lose();
        say('lost');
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
        failed(e);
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
    if (state === 'resting' || state === 'signed_out') {
      say('ok');
    }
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
        return document_(id, found && found.data, found && found.version);
      },
      // only on a home, a second argument: {ifVersion} or {strict: true}, and the home refuses with "conflict"
      set: (data, only) => send([{ op: 'set', path, data, ...only }]),
      update: (data, only) => send([{ op: 'update', path, data, ...only }]),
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
          answer.docs.map((d) => [d.path.slice(col.length + 1), d.data, d.version]),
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
    delete: (id) => ask('/api/files/' + encodeURIComponent(id), { method: 'DELETE' }),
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
    say('lost');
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
