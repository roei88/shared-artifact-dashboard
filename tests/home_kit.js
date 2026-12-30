// Builds a home, starts it on workerd on a free port with an empty folder, and talks to it. Stops only what it started.
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SKILL = path.join(ROOT, 'plugin', 'skills', 'shared-artifact-dashboard');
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

// the board page is not needed to try the server, and building it takes a while
function build(folder, page) {
  const config = path.join(SKILL, 'assets', 'board.config.example.json');
  const args = [path.join(SKILL, 'scripts', 'build_home.py'), config, path.join(folder, 'out')];
  if (page !== undefined) {
    const file = path.join(folder, 'page.html');
    fs.writeFileSync(file, page);
    args.push('--page', file);
  }
  execFileSync(PYTHON, args, { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, PYTHONUTF8: '1' } });
}

class Home {
  constructor(options = {}) {
    this.options = options;
    this.folder = fs.mkdtempSync(path.join(os.tmpdir(), 'board-home-'));
    this.code = crypto.randomBytes(24).toString('base64url');
    this.output = '';
    build(this.folder, 'page' in options ? options.page : '<title>test</title><p>board');
  }

  env() {
    const vars = { SETUP: hash(this.code), ...this.options.env };
    return Object.entries(vars)
      .map(([k, v]) => `${k}=${v}\n`)
      .join('');
  }

  async start() {
    this.port ||= await freePort();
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
    if (this.child && this.child.exitCode === null) {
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

  async person(name, role) {
    const r = await this.call(this.owner, '/api/people', 'POST', { name, role });
    if (r.status !== 200) {
      throw new Error('person: ' + r.status + ' ' + r.text);
    }
    return r.json.key;
  }

  async agent(of, name) {
    const r = await this.call(of, '/api/people', 'POST', { name, kind: 'agent', tool: name.toLowerCase() });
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

async function start(options) {
  const h = new Home(options);
  await h.start();
  return h;
}

// every test gets a home of its own that already has its owner, unless it asks for a bare one
async function run(tests, only, options = {}) {
  let failed = 0;
  let ran = 0;
  for (const [name, fn, own] of tests) {
    if (only && !name.includes(only)) {
      continue;
    }
    ran++;
    let h;
    try {
      h = await start({ ...options, ...own });
      if (!(own && own.bare)) {
        await h.setup();
      }
      await Promise.race([
        fn(h),
        sleep(30000).then(() => {
          throw new Error('took more than 30 s');
        }),
      ]);
      console.log('PASS ' + name);
    } catch (e) {
      failed++;
      console.log(
        'FAIL ' +
          name +
          '\n  ' +
          String((e && e.stack) || e)
            .split('\n')
            .slice(0, 4)
            .join('\n  '),
      );
    } finally {
      if (h) {
        await h.stop();
      }
    }
  }
  console.log(failed ? `${failed} of ${ran} FAILED` : `ALL ${ran} PASS`);
  process.exit(failed || !ran ? 1 : 0);
}

module.exports = { Home, start, run, sleep, hash, SKILL, ROOT, PYTHON };
