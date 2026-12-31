// Builds a home, starts it on workerd on a free port with an empty folder, and talks to it. Stops only what it started.
const fs = require('fs');
const os = require('os');
const net = require('net');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SKILL = path.join(ROOT, 'plugin', 'skills', 'shared-artifact-dashboard');
const { makeQueue } = require(path.join(SKILL, 'scripts', 'run_queue.js'));
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex');

function workerd() {
  const windows = process.platform === 'win32';
  const name = windows ? 'workerd-windows-64' : 'workerd-linux-64';
  const own = path.join(ROOT, 'node_modules', '@cloudflare', name, 'bin', windows ? 'workerd.exe' : 'workerd');
  const program = process.env.WORKERD || own;
  if (!fs.existsSync(program)) {
    throw new Error('workerd is needed: run "npm ci" in the repository, or set WORKERD to the program');
  }
  return program;
}

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

// every home with the same page and config is the same program: built once in a run, and copied for each test
const built = new Map();
function build(folder, page, name) {
  const key = JSON.stringify([page, name]);
  if (!built.has(key)) {
    const first = fs.mkdtempSync(path.join(os.tmpdir(), 'board-home-build-'));
    buildOnce(first, page, name);
    built.set(key, first);
  }
  fs.cpSync(path.join(built.get(key), 'out'), path.join(folder, 'out'), { recursive: true });
}
process.on('exit', () => built.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })));

// the board page is not needed to try the server, and building it takes a while
function buildOnce(folder, page, name = 'board.config.example.json') {
  const config = path.join(SKILL, 'assets', name);
  const args = [path.join(SKILL, 'scripts', 'build_home.py'), config, path.join(folder, 'out')];
  if (page !== undefined) {
    const file = path.join(folder, 'page.html');
    fs.writeFileSync(file, page);
    args.push('--page', file);
  }
  execFileSync(PYTHON, args, {
    stdio: ['ignore', 'ignore', 'inherit'],
    timeout: 60000,
    env: { ...process.env, PYTHONUTF8: '1' },
  });
}

class Home {
  constructor(options = {}) {
    this.options = options;
    this.folder = fs.mkdtempSync(path.join(os.tmpdir(), 'board-home-'));
    this.code = crypto.randomBytes(24).toString('base64url');
    this.output = '';
    build(this.folder, 'page' in options ? options.page : '<title>test</title><p>board', options.config);
  }

  env() {
    const vars = { SETUP: hash(this.code), ...this.options.env };
    return Object.entries(vars)
      .map(([k, v]) => `${k}=${v}\n`)
      .join('');
  }

  async start() {
    // a port that was free a moment ago can be taken by now: another one, unless this home had an address already
    for (let tries = this.port ? 1 : 5; ; tries--) {
      const port = this.port || (await freePort());
      try {
        await this.startAt(port);
        return;
      } catch (e) {
        await this.kill();
        if (tries < 2) {
          throw e;
        }
        this.port = 0;
      }
    }
  }

  async startAt(port) {
    this.port = port;
    this.base = `http://127.0.0.1:${this.port}`;
    const out = path.join(this.folder, 'out');
    fs.writeFileSync(path.join(out, '.env'), this.env());
    const data = path.join(this.folder, 'data');
    fs.mkdirSync(data, { recursive: true });
    const args = ['serve', '.', '--experimental', '--env-file', '.env', '--data-dir', data];
    this.child = spawn(workerd(), [...args, '-s', `http=127.0.0.1:${this.port}`], { cwd: out });
    this.child.stdout.on('data', (d) => (this.output += d));
    this.child.stderr.on('data', (d) => (this.output += d));
    for (let i = 0; i < 200; i++) {
      if (this.child.exitCode !== null) {
        break;
      }
      try {
        await fetch(this.base + '/nothing');
        return;
      } catch (e) {
        await sleep(50);
      }
    }
    throw new Error('the home did not start:\n' + this.output.slice(-2000));
  }

  async kill() {
    if (this.child && this.child.exitCode === null && this.child.signalCode === null) {
      const gone = new Promise((r) => this.child.once('exit', r));
      this.child.kill('SIGKILL');
      await gone;
    }
  }

  async stop() {
    await this.kill();
    fs.rmSync(this.folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }

  databases() {
    const all = fs.readdirSync(path.join(this.folder, 'data'), { recursive: true });
    return all.filter((n) => /[0-9a-f]{64}\.sqlite$/.test(n));
  }

  async call(key, p, method = 'GET', body, headers = {}) {
    const raw = headers['Content-Type'] !== undefined;
    const r = await fetch(this.base + p, {
      method,
      redirect: 'manual',
      headers: {
        ...(key && { Authorization: 'Bearer ' + key }),
        ...(body !== undefined && !raw && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined || raw ? body : JSON.stringify(body),
    });
    const text = await r.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (e) {
      json = null;
    }
    return { status: r.status, headers: r.headers, text, json };
  }

  async setup() {
    const r = await this.call('', '/api/setup', 'POST', { code: this.code, name: 'Dana', key: 'dana' });
    if (r.status !== 200) {
      throw new Error('setup: ' + r.status + ' ' + r.text);
    }
    this.owner = r.json.key;
  }

  async invite(name, role = 'editor', key = this.owner) {
    const r = await this.call(key, '/api/users', 'POST', { name, role });
    if (r.status !== 200) {
      throw new Error('invite: ' + r.status + ' ' + r.text);
    }
    return r.json;
  }

  // what the button of a join page sends; the key is in the cookie of the answer
  async join(link) {
    const code = new URL(link).searchParams.get('code');
    const r = await this.call('', '/join', 'POST', 'code=' + encodeURIComponent(code), {
      'Content-Type': 'application/x-www-form-urlencoded',
    });
    const cookie = r.headers.get('set-cookie') || '';
    return { ...r, cookie, key: (/=(brd_[A-Za-z0-9_-]+)/.exec(cookie) || [])[1] };
  }

  async person(name, role) {
    return (await this.join((await this.invite(name, role)).link)).key;
  }

  // a request that names the host it is meant for, as one behind a proxy does
  raw(p, { method = 'GET', headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
      const options = { host: '127.0.0.1', port: this.port, path: p, method, headers };
      const req = http.request(options, (res) => {
        let text = '';
        res.on('data', (d) => (text += d));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
      });
      req.on('error', reject);
      req.end(body);
    });
  }

  async agent(of, name) {
    const r = await this.call(of, '/api/users', 'POST', { name, kind: 'agent', tool: name.toLowerCase() });
    if (r.status !== 200) {
      throw new Error('agent: ' + r.status + ' ' + r.text);
    }
    return r.json.key;
  }

  write(ops, key = this.owner) {
    return this.call(key, '/api/write', 'POST', { ops });
  }

  async docs(key = this.owner, query = '') {
    return (await this.call(key, '/api/docs' + query)).json;
  }

  async one(p) {
    return (await this.docs()).docs.find((d) => d.path === p);
  }

  upload(key, body, type) {
    return this.call(key, '/api/files', 'POST', body, { 'Content-Type': type });
  }

  // a socket with the messages it got: next() gives one at a time, closed gives the code of the end
  async socket(key, query = '') {
    const url = this.base.replace('http', 'ws') + '/api/live' + query;
    const ws = new WebSocket(url, { headers: { Authorization: 'Bearer ' + key } });
    const got = [];
    const waiting = [];
    ws.onmessage = (e) => (waiting.length ? waiting.shift()(e.data) : got.push(e.data));
    const closed = new Promise((r) => (ws.onclose = (e) => r(e.code)));
    await new Promise((r, no) => {
      ws.onopen = r;
      ws.onerror = () => no(new Error('the socket did not open'));
    });
    const next = async () => {
      const data = got.length ? got.shift() : await new Promise((r) => waiting.push(r));
      return JSON.parse(data);
    };
    return { next, closed, close: () => ws.close() };
  }
}

// a middleman between a page and a home: freeze() leaves the open connections open and silent
// down() and up(): the address stops answering and answers again; answer(): something else answers in the home's place
async function middle(port) {
  const open = new Set();
  let fake = null;
  const server = net.createServer((a) => {
    if (fake) {
      a.on('error', () => {});
      a.once('data', () => a.end(fake));
      return;
    }
    const b = net.connect(port, '127.0.0.1');
    const pair = { a, b };
    open.add(pair);
    a.on('data', (d) => pair.frozen || b.write(d));
    b.on('data', (d) => pair.frozen || a.write(d));
    for (const [x, y] of [
      [a, b],
      [b, a],
    ]) {
      x.on('error', () => y.destroy());
      x.on('close', () => {
        y.destroy();
        open.delete(pair);
      });
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const at = server.address().port;
  const drop = () => open.forEach((p) => p.a.destroy());
  const close = () => {
    drop();
    server.close();
  };
  return {
    base: `http://127.0.0.1:${at}`,
    freeze: () => open.forEach((p) => (p.frozen = true)),
    close,
    down: close,
    up: () => new Promise((r) => server.listen(at, '127.0.0.1', r)),
    answer: (status, headers, body) => {
      const lines = Object.entries({ ...headers, 'Content-Length': Buffer.byteLength(body), Connection: 'close' });
      fake = `HTTP/1.1 ${status} X\r\n${lines.map((l) => l.join(': ')).join('\r\n')}\r\n\r\n${body}`;
      drop();
    },
    pass: () => {
      fake = null;
    },
  };
}

// one test: a home of its own that already has its owner, unless it asks for a bare one. -> its lines and whether it passed
async function runOne([name, fn, own = {}], options) {
  let h;
  let timer;
  let at = 'start';
  const attempt = async () => {
    h = new Home({ ...options, ...own });
    await h.start();
    if (!own.bare) {
      at = 'setup';
      await h.setup();
    }
    at = 'test';
    await fn(h);
  };
  try {
    // the timer also keeps node running while a request has no handle of its own
    const limit = own.timeout || 30000;
    const late = new Promise(
      (_, no) => (timer = setTimeout(() => no(new Error(`over ${limit / 1000} s, at ${at}`)), limit)),
    );
    await Promise.race([attempt(), late]);
    console.log('PASS ' + name);
    return true;
  } catch (e) {
    const lines = String((e && e.stack) || e).split('\n');
    console.log(['FAIL ' + name, ...lines.slice(0, 4)].join('\n  '));
    return false;
  } finally {
    clearTimeout(timer);
    if (h) {
      await h.stop();
    }
  }
}

// options.pages: how many tests run side by side (1 when not given). A test with { alone: true } measures time: nothing
// runs beside it
async function run(tests, only, { pages = 1, ...options } = {}, end = () => {}) {
  process.exitCode = 1; // a run that ends early is not a pass
  const wanted = tests.filter(([name]) => !only || name.includes(only));
  const began = Date.now();
  let failed = 0;
  // the long ones wait for something: first, so that the short ones run beside them
  const jobs = wanted.map((one) => ({
    go: async () => {
      const passed = await runOne(one, options);
      failed += passed ? 0 : 1; // not "failed += await": tests that end together would each add to the same old number
    },
    first: ((one[2] && one[2].timeout) || 0) > 30000,
    alone: !!(one[2] && one[2].alone),
  }));
  await makeQueue({ busy: pages, pages }).run(jobs);
  await end();
  console.log(`${Math.round((Date.now() - began) / 1000)} s, ${pages} at a time`);
  console.log(failed ? `${failed} of ${wanted.length} FAILED` : `ALL ${wanted.length} PASS`);
  process.exit(failed || !wanted.length ? 1 : 0);
}

module.exports = { Home, run, middle, sleep, hash, SKILL, ROOT, PYTHON };
