// Opens a built board in Chrome with a pretend database, for test_board.js and measure_layout.js. No packages to install:
// Node 22+ and an installed Chrome, Edge or Chromium (set CHROME=<path> if it is not found). Nothing leaves this computer.
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

// A missing tool is one line that says what to do, not a stack trace.
const need = (msg) => {
  console.error(msg);
  process.exit(1);
};
if (typeof WebSocket !== 'function') {
  need('Node 22 or newer is needed, this is ' + process.version + ': install a newer Node and run again');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wrap = (h) =>
  '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{box-sizing:border-box}body{margin:0}[hidden]{display:none!important}</style></head><body>' +
  h +
  '</body></html>';

function loadData(dir) {
  const out = {};
  for (const col of ['items', 'releases', 'log', 'projects']) {
    out[col] = {};
    const d = path.join(dir, col);
    if (fs.existsSync(d)) {
      for (const f of fs.readdirSync(d)) {
        if (f.endsWith('.json')) {
          out[col][f.slice(0, -5)] = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'));
        }
      }
    }
  }
  return out;
}

// What follows up to findChrome() runs in the page before its own code (see pretendScript), so it uses nothing of this file.

// window.__m is the test's handle on the pretend platform: what is stored, and ways to disturb it
function mockStore(data, opt) {
  const m = (window.__m = { store: {}, writes: [], subs: {}, subCount: 0, failWrites: false, mute: !!opt.mute });
  const col = (c) => m.store[c] || (m.store[c] = {});
  for (const c in data) {
    for (const id in data[c]) {
      col(c)[id] = { v: 1, d: data[c][id] };
    }
  }
  const freeze = (o) => {
    if (o && typeof o === 'object') {
      Object.values(o).forEach(freeze);
      Object.freeze(o);
    }
    return o;
  };
  const copy = (o) => freeze(JSON.parse(JSON.stringify(o))); // like the platform: data() is frozen
  const snap = (c, fromCache) => {
    const docs = Object.keys(col(c)).map((id) => {
      const d = copy(col(c)[id].d);
      return { id, exists: true, data: () => d };
    });
    return { docs, size: docs.length, metadata: { fromCache: !!fromCache, hasPendingWrites: false } };
  };
  m.emit = (c, fromCache, s) => {
    if (m.mute) {
      return;
    }
    (m.subs[c] || []).slice().forEach((x) => x.fn(s || snap(c, fromCache)));
  };
  mockControls(m, col, copy);
  return { m, col, copy, snap };
}

// what a test can do to the database from outside
function mockControls(m, col, copy) {
  m.snapOf = (docs, fromCache) => ({
    docs: docs.map((x) => {
      const d = copy(x.d);
      return { id: x.id, exists: true, data: () => d };
    }),
    size: docs.length,
    metadata: { fromCache: !!fromCache },
  });
  m.drop = (c) => {
    const l = m.subs[c] || [];
    m.subs[c] = [];
    l.forEach((x) => x.err && x.err({ code: 'unavailable' }));
  };
  m.apply = (ops) => {
    ops.forEach((o) => {
      const [c, id] = o.path.split('/');
      const cur = col(c)[id]; // the rules of db_write
      if (cur ? o.ifVersion !== cur.v : o.op === 'update' || o.ifVersion) {
        throw new Error('conflict ' + o.path);
      }
    });
    ops.forEach((o) => {
      const [c, id] = o.path.split('/');
      const cur = col(c)[id];
      col(c)[id] = { v: (cur ? cur.v : 0) + 1, d: o.op === 'set' ? o.data : Object.assign({}, cur.d, o.data) };
    });
    new Set(ops.map((o) => o.path.split('/')[0])).forEach((c) => m.emit(c));
  };
}

// one document: reading, and writes that answer a moment later and can be made to fail
function mockRef({ m, col, copy }, c, id) {
  const write = (op, d, fn) =>
    new Promise((ok, no) =>
      setTimeout(() => {
        if (m.failWrites) {
          m.writes.push(['failed', c, id]);
          return no(Object.assign(new Error('mock failure'), { code: 'unavailable' }));
        }
        if (op === 'update' && !col(c)[id]) {
          return no(Object.assign(new Error('missing'), { code: 'not-found' }));
        }
        m.writes.push([op, c, id, d ? JSON.parse(JSON.stringify(d)) : null]);
        fn();
        ok();
        setTimeout(() => m.emit(c), 5);
      }, 5),
    );
  return {
    id,
    get: async () => {
      const x = col(c)[id];
      const d = x && copy(x.d);
      return { id, exists: !!x, data: () => d };
    },
    set: (d) =>
      write('set', d, () => {
        col(c)[id] = { v: ((col(c)[id] || {}).v || 0) + 1, d: JSON.parse(JSON.stringify(d)) };
      }),
    update: (d) =>
      write('update', d, () => {
        const x = col(c)[id];
        col(c)[id] = { v: x.v + 1, d: Object.assign({}, x.d, JSON.parse(JSON.stringify(d))) };
      }),
    delete: () =>
      write('delete', null, () => {
        delete col(c)[id];
      }),
    acquire: async () => ({ acquired: true }),
  };
}

function mockDatabase(store) {
  const { m, snap } = store;
  let n = 0;
  return {
    collection: (c) => ({
      doc: (id) => mockRef(store, c, id),
      add: async (d) => {
        const id = 'new' + ++n;
        await mockRef(store, c, id).set(d);
        return { id };
      },
      get: () => (m.mute ? new Promise(() => {}) : Promise.resolve(snap(c))),
      onSnapshot: (fn, err) => {
        const x = { fn, err };
        m.subCount++;
        (m.subs[c] = m.subs[c] || []).push(x);
        setTimeout(() => {
          if (!m.mute) {
            fn(snap(c));
          }
        }, 5);
        return () => {
          m.subs[c] = m.subs[c].filter((y) => y !== x);
        };
      },
    }),
  };
}

function mock(data, opt) {
  // the tour opens by itself on a first visit and would lie over what a test clicks; open({ tour: true }) lets it
  if (!opt.tour && opt.tourKey) {
    try {
      localStorage.setItem(opt.tourKey, 'test');
    } catch (e) {}
  }
  const db = mockDatabase(mockStore(data, opt));
  window.claude = {
    use: async (k) => {
      if (k === 'db') {
        return opt.noDb ? null : db;
      }
      if (k === 'permissions') {
        return { state: async () => 'granted' };
      }
      if (k !== 'user') {
        return null;
      }
      return {
        id: async () => 'u_test',
        isOwner: async () => opt.owner !== false,
        can: async () => opt.canWrite !== false,
      };
    },
  };
}

// the script that the page gets: the functions above, closed off from the page's own names
function pretendScript(data, opt) {
  const parts = [mockStore, mockControls, mockRef, mockDatabase, mock].join('\n');
  return '(function () {\n' + parts + '\nmock(' + JSON.stringify(data) + ', ' + JSON.stringify(opt) + ');\n})();';
}

function findChrome() {
  // only the variables that say where a browser is
  const c = [process.env.CHROME];
  for (const r of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]) {
    if (r) {
      c.push(
        path.join(r, 'Google/Chrome/Application/chrome.exe'),
        path.join(r, 'Microsoft/Edge/Application/msedge.exe'),
      );
    }
  }
  c.push(
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  );
  const hit = c.find((p) => p && fs.existsSync(p));
  if (!hit) {
    need('Chrome, Edge or Chromium was not found: install one, or set CHROME=<path to it>');
  }
  return hit;
}

function startChrome(chrome, dir) {
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      // in a container that runs as root (a cloud session) Chrome starts only without its sandbox; the pages are our own
      ...(process.getuid && process.getuid() === 0 ? ['--no-sandbox'] : []),
      '--remote-debugging-port=0',
      '--user-data-dir=' + path.join(dir, 'profile'),
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const url = new Promise((ok, no) => {
    let s = '';
    const t = setTimeout(() => no(new Error('Chrome did not start: ' + s.slice(0, 300))), 20000);
    proc.stderr.on('data', (d) => {
      s += d;
      const m = /DevTools listening on (\S+)/.exec(s);
      if (m) {
        clearTimeout(t);
        ok(m[1]);
      }
    });
    proc.on('error', no);
  });
  return { proc, url };
}

// the connection to the browser: send() asks for one thing, on.set() takes what a page reports
async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((ok, no) => {
    ws.onopen = ok;
    ws.onerror = no;
  });
  let n = 0;
  const wait = new Map();
  const on = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const w = wait.get(m.id);
      wait.delete(m.id);
      if (typeof w === 'function') {
        w(m);
      }
    } else {
      const f = on.get(m.sessionId);
      if (typeof f === 'function') {
        f(m);
      }
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((ok, no) => {
      wait.set(++n, (m) => (m.error ? no(new Error(m.error.message)) : ok(m.result)));
      ws.send(JSON.stringify({ id: n, method, params, sessionId }));
    });
  return { send, on };
}

// run, until and shot: reading what the page shows
function addReading(p, S) {
  p.run = async (fn, ...a) => {
    const r = await S('Runtime.evaluate', {
      expression: '(' + fn + ')(...' + JSON.stringify(a) + ')',
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    }
    return r.result.value;
  };
  p.until = async (fn, a = [], ms = 5000) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await p.run(fn, ...a).catch(() => null);
      if (v) {
        return v;
      }
      if (Date.now() > end) {
        return v;
      }
      await sleep(40);
    }
  };
  p.shot = async (f) => {
    fs.mkdirSync(path.dirname(path.resolve(f)), { recursive: true });
    fs.writeFileSync(f, Buffer.from((await S('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  };
}

// a real mouse click: fails when the element is hidden or covered, as it would for a person. The board can be drawn again
// between the press and the release: then the click reaches nothing, and it is pressed again, as a person would
async function clickElement(p, S, sel, at) {
  for (let tries = 0; tries < 4; tries++) {
    await pressElement(p, S, sel, at);
    // undefined: the click has loaded another page
    if ((await p.run(() => window.__clicked).catch(() => undefined)) !== false) {
      return;
    }
  }
}

async function pressElement(p, S, sel, at) {
  const r = await p.run(
    async (s, i) => {
      // a person presses what stands still: a picture that loads, or fails to, moves what is under it
      const frame = () => new Promise((next) => setTimeout(next, 20));
      let e;
      let b = null;
      for (let n = 0; n < 25; n++) {
        const was = b;
        e = document.querySelectorAll(s)[i];
        if (!e) {
          return { why: 'missing' };
        }
        e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        b = e.getBoundingClientRect();
        if (was && was.x === b.x && was.y === b.y && was.width === b.width) {
          break;
        }
        await frame();
      }
      const x = b.x + b.width / 2;
      const y = b.y + b.height / 2;
      const t = document.elementFromPoint(x, y);
      if (!(b.width && t && (e.contains(t) || t.contains(e)))) {
        return { why: 'hidden or covered by ' + (t ? t.tagName + '.' + t.className : 'nothing') };
      }
      // only when what lies there is taken away under the pointer was the click lost
      window.__clicked = undefined;
      const reached = ({ target }) => {
        // what was there, or its successor at the same place
        window.__clicked = t.contains(target) || !!(target.closest && target.closest(s));
      };
      window.addEventListener('click', reached, { capture: true, once: true });
      window.addEventListener(
        'mouseup',
        () =>
          setTimeout(() => {
            window.removeEventListener('click', reached, true);
            window.__clicked = window.__clicked ?? t.isConnected;
          }, 0),
        { capture: true, once: true },
      );
      return { x, y };
    },
    sel,
    at,
  );
  if (r.why) {
    throw new Error('click ' + sel + ': ' + r.why);
  }
  await S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
  for (const type of ['mousePressed', 'mouseReleased']) {
    await S('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
  }
  await sleep(80);
}

// click, move, type, key and select: what a person does
function addInput(p, S) {
  p.click = (sel, at = 0) => clickElement(p, S, sel, at);
  p.move = (x, y) => S('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  p.type = async (sel, text) => {
    await p.click(sel);
    await S('Input.insertText', { text });
  };
  p.key = async (key, code) => {
    for (const type of ['keyDown', 'keyUp']) {
      await S('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code });
    }
    await sleep(80);
  };
  p.select = async (sel, value) => {
    await p.run(
      (s, v) => {
        const e = document.querySelector(s);
        e.value = v;
        e.dispatchEvent(new Event('change', { bubbles: true }));
      },
      sel,
      value,
    );
    await sleep(120);
  };
}

// the size and the colours of the page, and the pretend platform before the board's own code
async function prepare(S, { width, height, dark }, script) {
  await S('Page.enable');
  await S('Runtime.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' },
      { name: 'prefers-reduced-motion', value: 'reduce' },
    ],
  });
  await S('Page.addScriptToEvaluateOnNewDocument', { source: script });
}

async function openPage(browser, { width = 1440, height = 900, dark = false, ctx, ...opt } = {}) {
  const { send, on } = browser;
  const own = !ctx;
  if (own) {
    ctx = (await send('Target.createBrowserContext')).browserContextId;
  }
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId: ctx });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  const errors = [];
  on.set(sessionId, (m) => {
    if (m.method === 'Runtime.exceptionThrown') {
      errors.push((m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text);
    }
  });
  // opt.url, opt.script and opt.ready: a page that brings its own platform, such as a home, in place of the pretend one
  const script = opt.script ?? pretendScript(opt.data || browser.data, { tourKey: browser.tourKey, ...opt });
  await prepare(S, { width, height, dark }, script);
  await S('Page.navigate', { url: opt.url || browser.url });
  const p = { errors, ctx, send: S };
  addReading(p, S);
  addInput(p, S);
  p.close = async () => {
    await send('Target.closeTarget', { targetId });
    if (own) {
      await send('Target.disposeBrowserContext', { browserContextId: ctx });
    }
  };
  await p.until(
    (sel) => document.readyState === 'complete' && !!document.querySelector(sel),
    [opt.ready || '#items'],
    10000,
  );
  await sleep(400);
  return p;
}

async function closeChrome(proc, send, dir) {
  const ended = new Promise((r) => (proc.exitCode === null ? proc.on('exit', r) : r()));
  send('Browser.close').catch(() => {});
  await Promise.race([ended, sleep(5000)]); // its answer can get lost when it closes: wait for the end, not for the answer
  if (proc.exitCode === null) {
    proc.kill();
  }
  for (let k = 0; k < 10; k++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      break;
    } catch (e) {
      await sleep(300);
    }
  }
}

// The page comes from an address, as on claude.ai and in a home. From a file, Chrome on Linux comes back from about every
// second reload with its storage empty (35 of 72; from an address 0 of 72)
function servePage(files) {
  const server = http.createServer((request, response) => {
    const body = files.get(request.url.split('?')[0]);
    const type = request.url.includes('.js') ? 'text/javascript' : 'text/html';
    response.writeHead(body ? 200 : 404, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
    response.end(body);
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function launch(builtFile, data) {
  const chrome = findChrome(); // first: without Chrome that is the one line to say, whatever else is wrong
  const prefix = (/"storagePrefix":"(\w+)"/.exec(fs.readFileSync(builtFile, 'utf8')) || [])[1];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-test-'));
  const files = new Map([['/page.html', wrap(fs.readFileSync(builtFile, 'utf8'))]]);
  // the files of the other languages stand beside the built page
  const lang = path.join(path.dirname(path.resolve(builtFile)), 'lang');
  for (const name of fs.existsSync(lang) ? fs.readdirSync(lang) : []) {
    files.set('/lang/' + name, fs.readFileSync(path.join(lang, name)));
  }
  const started = startChrome(chrome, dir);
  const { send, on } = await connect(await started.url);
  const server = await servePage(files);
  const url = `http://127.0.0.1:${server.address().port}/page.html`;
  const browser = { send, on, data, url, tourKey: prefix && prefix + '_tour' };
  const close = async () => {
    await closeChrome(started.proc, send, dir);
    server.closeAllConnections();
    server.close();
  };
  return { url, open: (opt) => openPage(browser, opt), close };
}
module.exports = { launch, loadData, sleep };
