// The home of a board: its requests, documents, people and files. scripts/build_home.py joins the modules of this folder
// into one worker.js, puts in BOARD_PAGE, LANGUAGE_FILES, LISTS, TEXTS and ABOUT, and imports DurableObject.
/* global DurableObject, BOARD_PAGE, LANGUAGE_FILES, ABOUT, LISTS, TEXTS, planChange, Refused, readTasks, guideText, mcp, needInvitePage, signInFirstPage, removedPage, usedPage, joinPage, usersPage, oauth, isOauthPath, OAUTH_OPEN, signin, emailOf, T */

const MAX_OPS = 50;
const MAX_DOC = 256 * 1024;
const MAX_BODY = 14 * 1024 * 1024;
const MAX_COPY = 64 * 1024 * 1024; // a board of years, put back
const MAX_FILE = 7000000;
// one member must not be able to stop the board for all: what a document may hold, and how much all of them together
const MAX_DEPTH = 32; // as the database of an Artifact; far deeper and no reader can write it out again
const MAX_DOCS = 100000; // the log only grows: a board of three years holds some 26,000
const MAX_LIVE = 40e6; // bytes of the documents that every opening of the board loads
const MAX_ALL = 500e6; // with the stored backups
const MAX_OWN_DOCS = 200; // of one person under data/users
const MAX_OWN = 2e6;
const MAX_FILES = 3e9; // all files together: a free Cloudflare account holds 5 GB
const MAX_OPEN_BODY = 64 * 1024; // of a request that needs no key
// how fast one member may go, so that an agent left to work on its own cannot use up the day of the whole board: calls
// and written documents a minute, written documents a day. All agents together have a day of their own
const PACE = {
  agent: { calls: 60, docs: 200, day: 2000 }, // a task with its log line is two documents
  person: { calls: 600, docs: 600, day: 8000 },
  agents: { calls: 300, docs: 400, day: 10000 },
};
const CHUNK = 1024 * 1024; // a row of Cloudflare's SQLite holds up to 2 MB
const LAZY = ['backups', 'backup_parts']; // never in the news: every opening would load all stored copies
const ROLES = ['viewer', 'editor', 'owner'];
const KEY = /^[a-z][a-z0-9_]{0,30}$/; // a short name on tasks, by the rule for keys of the config
const INVITE_MS = 7 * 864e5;
// the kinds a browser may show in place, by their whole name; anything else is downloaded
const SHOWN = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'text/plain',
  'application/pdf',
];
const RESERVED = ['__proto__', 'constructor', 'prototype'];

// walked with a list of its own: a value too deep for the call stack is found, not fallen into
function tooDeep(value) {
  const open = [[value, 1]];
  while (open.length) {
    const [v, depth] = open.pop();
    if (v !== null && typeof v === 'object') {
      if (depth > MAX_DEPTH) {
        return true;
      }
      for (const inner of Object.values(v)) {
        open.push([inner, depth + 1]);
      }
    }
  }
  return false;
}
// the addresses of the board's own page: its libraries and its fonts
const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "frame-src 'self'", // the page of people and agents opens inside the board
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');
const STATUS = {
  invalid_argument: 400,
  signed_out: 401,
  removed: 401,
  permission_denied: 403,
  conflict: 409,
  too_large: 413,
  resource_exhausted: 429,
  resting: 503,
  quota_exceeded: 507,
};
let boardId = null; // learned from the first answer of the object

class Refusal extends Error {
  constructor(code, message, more, status) {
    super(message);
    this.code = code;
    this.more = more;
    this.status = status || STATUS[code] || 500;
  }
}

function json(value, status = 200, headers = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

function refusalOf(e) {
  if (e instanceof Refused) {
    return new Refusal('invalid_argument', e.message);
  }
  if (e instanceof Refusal) {
    return e;
  }
  const text = String((e && e.message) || e);
  if (/free tier|exceeded allowed/i.test(text)) {
    const until = new Date();
    until.setUTCHours(24, 0, 0, 0);
    return new Refusal('resting', 'the free allowance of the day is used up; try again after the time in "until"', {
      until: until.toISOString(),
    });
  }
  if (/SQLITE_FULL/.test(text)) {
    return new Refusal('quota_exceeded', 'the self-hosted board is full; delete files or old copies');
  }
  if (e instanceof SyntaxError) {
    return new Refusal('invalid_argument', 'send a JSON body');
  }
  console.error(text);
  return new Refusal('unavailable', "something went wrong in the board's server; try again", undefined, 500);
}

// the lists of the board, with the people of this home as the owners of tasks
function listsFor(members) {
  return { ...LISTS, owner: { none: LISTS.owner.none, ...Object.fromEntries(members.map((m) => [m.key, m.name])) } };
}

// a tool that speaks MCP is told how to sign in
function signIn(response, request, env) {
  const url = new URL(request.url);
  if (response.status === 401) {
    const address = request.headers.get('x-address') || new URL(env.PUBLIC_URL || url).origin;
    const where = `${address}/.well-known/oauth-protected-resource/mcp`;
    response.headers.set('WWW-Authenticate', `Bearer resource_metadata="${where}"`);
  }
  return response;
}

function refuse(e) {
  const r = refusalOf(e);
  const answer = json({ code: r.code, message: r.message, ...r.more }, r.status);
  if (r.more?.retryAfter) {
    answer.headers.set('Retry-After', String(r.more.retryAfter));
  }
  return answer;
}

const random = (bytes) =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

async function sha256(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// the keys that came with a request: a bearer key, or the cookies of boards of this address
function keysOf(request) {
  const auth = request.headers.get('Authorization') || '';
  const bearer = auth.replace(/^Bearer\s+/i, '').trim();
  if (bearer) {
    return bearer.startsWith('brd_') ? [bearer] : [];
  }
  const cookies = request.headers.get('Cookie') || '';
  return [...cookies.matchAll(/(?:^|;\s*)board_[A-Za-z0-9_-]+=(brd_[A-Za-z0-9_-]+)/g)].map((m) => m[1]).slice(0, 30); // boards of one address share its cookies
}

const OPEN = ['/api/setup', '/join', '/signin']; // answered without a key
const PAGES = ['/', '/users', '/oauth/authorize']; // a stranger gets a page here, not JSON
const strangerPage = (path, env) => (path === '/oauth/authorize' ? signInFirstPage() : needInvitePage(!!env.MAILER));
const FOR_AGENTS = ['/mcp', '/api/tasks', '/api/change', '/api/guide'];

// Origin protects what a browser sends by itself, a cookie. A tool may come from anywhere, with its key in the header; the
// addresses where a sign-in starts are open to all
const fromAnywhere = (path, request) =>
  OAUTH_OPEN.test(path) ||
  (FOR_AGENTS.includes(path) && /^Bearer\s+brd_/i.test(request.headers.get('Authorization') || ''));

// what a browser asks before it sends a request to another site. It never sends the cookie along: that is not allowed here
function preflight(request) {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers':
        request.headers.get('Access-Control-Request-Headers') || 'Authorization, Content-Type',
      'Access-Control-Max-Age': '3600',
    },
  });
}
const isPreflight = (path, request) =>
  request.method === 'OPTIONS' && (OAUTH_OPEN.test(path) || FOR_AGENTS.includes(path));

// the request with its body read and counted: a length in a header is a claim, and a body sent in pieces says none
async function within(request, max) {
  const tooLarge = new Refusal('too_large', 'the request is too large');
  if (!request.body) {
    return request;
  }
  const reader = request.body.getReader();
  const read = [];
  let size = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.byteLength;
    if (size <= max) {
      read.push(next.value);
    } else if (size > MAX_COPY) {
      await reader.cancel();
      throw tooLarge;
    }
  }
  if (size > max) {
    throw tooLarge;
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const piece of read) {
    body.set(piece, at);
    at += piece.byteLength;
  }
  return new Request(request, { body });
}

async function front(request, env) {
  const url = new URL(request.url);
  // behind a proxy the address of the request is not the one people use; X-Forwarded-* is never trusted
  const open = env.PUBLIC_URL && new URL(env.PUBLIC_URL);
  // a home of one computer that was not told its address takes no name from the request: the sign-in mail links to it
  if (!open && env.KIND === 'computer' && !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    return new Response('this board answers only on the computer that runs it', { status: 421 });
  }
  if (open && url.host !== open.host) {
    throw new Refusal('invalid_argument', 'this self-hosted board answers only at its public address', undefined, 421);
  }
  if (isPreflight(url.pathname, request)) {
    return preflight(request);
  }
  const address = (open || url).origin;
  const origin = request.headers.get('Origin');
  if (origin && origin !== address && !fromAnywhere(url.pathname, request)) {
    throw new Refusal('permission_denied', 'this request came from another site');
  }
  const keys = keysOf(request);
  if (!keys.length && !OPEN.includes(url.pathname) && !OAUTH_OPEN.test(url.pathname)) {
    if (PAGES.includes(url.pathname)) {
      return strangerPage(url.pathname, env);
    }
    throw new Refusal('signed_out', 'ask the owner of the board for a link');
  }
  // the body itself is read and counted behind the key, in the board
  if (Number(request.headers.get('Content-Length')) > (url.pathname === '/api/copy' ? MAX_COPY : MAX_BODY)) {
    throw new Refusal('too_large', 'the request is too large');
  }
  const headers = new Headers(request.headers);
  headers.set('x-keys', JSON.stringify(keys));
  headers.set('x-address', address);
  return env.BOARD.get(env.BOARD.idFromName('main')).fetch(new Request(request, { headers }));
}

export default {
  async fetch(request, env) {
    let response;
    try {
      response = await front(request, env);
    } catch (e) {
      response = signIn(refuse(e), request, env);
    }
    const known = response.headers.get('x-board');
    boardId = known || boardId;
    const path = new URL(request.url).pathname;
    const shared = isPreflight(path, request) || (request.headers.get('Origin') && fromAnywhere(path, request));
    if (known && !shared) {
      return response;
    }
    const out = new Response(response.body, response);
    out.headers.set('x-board', boardId || 'unknown');
    if (shared) {
      out.headers.set('Access-Control-Allow-Origin', '*');
      out.headers.set('Access-Control-Expose-Headers', 'WWW-Authenticate');
    }
    return out;
  },
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// the JSON of a request: always an object
async function objectOf(request) {
  const body = await request.json();
  if (!isObject(body)) {
    throw new Refusal('invalid_argument', 'send a JSON object');
  }
  return body;
}

// a request whose fields are plain values: a list or an object is refused, a null counts as not sent
function plainFields(body) {
  const fields = Object.entries(body).filter(([, v]) => v !== null);
  const odd = fields.find(([, v]) => typeof v === 'object');
  if (odd) {
    throw new Refusal('invalid_argument', `"${odd[0].slice(0, 20)}" is not a list or an object`);
  }
  return Object.fromEntries(fields);
}

// objects merge, lists and values are replaced
function merge(old, news) {
  const added = Object.entries(news).map(([k, v]) => [
    k,
    isObject(v) && Object.hasOwn(old, k) && isObject(old[k]) ? merge(old[k], v) : v,
  ]);
  return Object.fromEntries([...Object.entries(old), ...added]);
}

const colOf = (path) => path.slice(0, path.lastIndexOf('/'));

function checkPath(path) {
  const parts = typeof path === 'string' && path.length <= 512 ? path.split('/') : [];
  if (
    ![2, 4].includes(parts.length) ||
    parts.some((p) => !p || p === '.' || RESERVED.includes(p)) ||
    path.includes('..')
  ) {
    throw new Refusal('invalid_argument', 'a path is <collection>/<id>, of 2 or 4 parts');
  }
}

function visible(path, me) {
  const [first, second, third] = path.split('/');
  if (LAZY.includes(first)) {
    return me.kind === 'person' && me.role !== 'viewer';
  }
  if (first === 'data' && second === 'users') {
    return me.kind === 'person' && third === me.id;
  }
  return true;
}

function allowed(op, me) {
  if (me.kind !== 'person') {
    return false;
  }
  const [first, second, third] = op.path.split('/');
  if (first === 'data' && second === 'users') {
    return third === me.id;
  }
  return me.role !== 'viewer';
}

function checkOps(ops) {
  if (!Array.isArray(ops) || ops.length > MAX_OPS) {
    throw new Refusal('invalid_argument', `"ops" is a list of up to ${MAX_OPS}`);
  }
  for (const o of ops) {
    if (!isObject(o) || !['set', 'update', 'delete'].includes(o.op)) {
      throw new Refusal('invalid_argument', 'an op is "set", "update" or "delete"');
    }
    checkPath(o.path);
    if (o.op !== 'delete' && !isObject(o.data)) {
      throw new Refusal('invalid_argument', '"data" is an object');
    }
    if (o.op !== 'delete' && tooDeep(o.data)) {
      throw new Refusal('invalid_argument', `"data" is nested more than ${MAX_DEPTH} levels`);
    }
  }
}

const SCHEMA = [
  'create table if not exists about(k text primary key, v text)',
  `create table if not exists docs(path text primary key, col text, data text, v integer, at text, seq integer,
    by text)`,
  'create index if not exists docs_seq on docs(seq)',
  'create index if not exists docs_col on docs(col)',
  'create table if not exists people(id text primary key, key text, name text, role text, kind text, tool text, of text, left integer)',
  'create table if not exists keys(hash text primary key, person text, made text, used text, ends integer)',
  'create table if not exists emails(email text primary key, person text)',
  'create table if not exists codes(email text primary key, hash text, made integer, tries integer)',
  'create table if not exists sends(email text, at integer)',
  'create table if not exists links(hash text primary key, email text, made integer)',
  'create table if not exists fails(email text, at integer)',
  'create table if not exists writes(person text, key text, seq integer, at text, primary key(person, key))',
  'create table if not exists files(id text primary key, type text, size integer, at text, by text)',
  'create table if not exists parts(id text, n integer, body blob, primary key(id, n))',
  'create table if not exists invites(hash text primary key, person text, made integer, used integer)',
  'create table if not exists leases(name text primary key, holder text, until integer)',
  'create table if not exists oauth(kind text, id text, data text, until integer, primary key(kind, id))',
  'create table if not exists requests(person text, id text, result text, at text, primary key(person, id))',
];

export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    SCHEMA.forEach((s) => this.sql.exec(s));
    this.sql.exec('insert or ignore into about values(?,?)', 'board', random(12));
    this.sql.exec('insert or ignore into about values(?,?)', 'edition', random(6));
    this.board = this.about('board');
    this.waiting = new Set();
    this.paces = new Map(); // in memory: it starts over when the board sleeps, which a flood does not let it do
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  all(query, ...values) {
    return this.sql.exec(query, ...values).toArray();
  }

  get(query, ...values) {
    return this.all(query, ...values)[0];
  }

  about(k) {
    return this.get('select v from about where k=?', k)?.v;
  }

  // the person or agent with this id as they are now; an agent never has more than the person it belongs to
  who(id) {
    const p = this.get('select id,key,name,role,kind,tool,of,left from people where id=?', id);
    const of = p && p.of ? this.who(p.of) : null;
    if (!p || p.left || (p.of && !of)) {
      return null;
    }
    const role = of ? ROLES[Math.min(ROLES.indexOf(p.role), ROLES.indexOf(of.role))] : p.role;
    return { id: p.id, key: p.key, name: p.name, role, kind: p.kind, of: p.of || null };
  }

  async authenticate(keys) {
    let gone = false;
    let ended = false;
    for (const key of keys) {
      const row = this.get('select person,used,ends from keys where hash=?', await sha256(key));
      if (row && row.ends && row.ends < Date.now()) {
        // a token of OAuth that ran out, or the key of an agent past its end. The row stays, to say which
        const agent = this.who(row.person);
        ended = ended || (!!agent && agent.kind === 'agent' && agent.tool !== 'oauth');
        continue;
      }
      const me = row && this.who(row.person);
      if (me) {
        // which key this is, to end the others and to see that this one still stands; never sent out
        Object.defineProperty(me, 'hash', { value: await sha256(key) });
        const today = new Date().toISOString().slice(0, 10);
        if (row.used !== today) {
          this.sql.exec('update keys set used=? where hash=?', today, await sha256(key));
        }
        return me;
      }
      gone = gone || (row && row.person);
    }
    if (gone) {
      const refusal = new Refusal('removed', 'your access to this board ended');
      refusal.person = gone;
      throw refusal;
    }
    const why = ended
      ? 'this key ended: its person makes a new one on the page of people and agents'
      : 'ask the owner of the board for a link';
    throw new Refusal('signed_out', why);
  }

  top() {
    return this.get('select coalesce(max(seq),0) n from docs').n;
  }

  homeOf(me) {
    return `${this.board}.${this.about('edition')}${me.role[0]}`;
  }

  doc(row) {
    return { path: row.path, data: row.data && JSON.parse(row.data), version: row.v, updatedAt: row.at, by: row.by };
  }

  // changes when a person is added or leaves
  roster() {
    const r = this.get("select count(*) n, sum(left) gone from people where kind='person'");
    return `${r.n}.${r.gone || 0}`;
  }

  since(n, home, me) {
    const current = this.homeOf(me);
    const reset = !!home && home !== current;
    const from = reset ? 0 : n;
    const docs = this.all('select path,col,data,v,at,by from docs where seq>? order by seq', from)
      .filter((r) => !LAZY.includes(r.col) && visible(r.path, me) && (from || r.data))
      .map((r) => this.doc(r))
      .filter((d) => !tooDeep(d));
    return { home: current, reset, seq: this.top(), people: this.roster(), docs };
  }

  // the documents of one collection or one path, the lazy ones too
  read(column, value, me) {
    const rows = this.all(`select path,data,v,at,by from docs where ${column}=? and data is not null`, value);
    return {
      home: this.homeOf(me),
      seq: this.top(),
      docs: rows.filter((r) => visible(r.path, me)).map((r) => this.doc(r)),
    };
  }

  // all of it or none; a transaction that is taken back takes the count of the stored with it
  transaction(run) {
    try {
      return this.ctx.storage.transactionSync(run);
    } catch (e) {
      this.usage = null;
      throw e;
    }
  }

  // counts a call or written documents of a member, and refuses above the pace with the seconds to wait
  pace(me, what, n = 1) {
    const now = Date.now();
    const agent = me.kind !== 'person';
    for (const [key, limit] of [
      [me.id, PACE[agent ? 'agent' : 'person']],
      ...(agent ? [['agents', PACE.agents]] : []),
    ]) {
      const used = this.paces.get(key) || { minute: 0, day: 0, calls: 0, docs: 0, today: 0 };
      this.paces.set(key, used);
      const minute = Math.floor(now / 60000);
      const day = Math.floor(now / 864e5);
      if (used.minute !== minute) {
        Object.assign(used, { minute, calls: 0, docs: 0 });
      }
      if (used.day !== day) {
        Object.assign(used, { day, today: 0 });
      }
      const overDay = what === 'docs' && used.today + n > limit.day;
      if (overDay || used[what] + n > limit[what]) {
        const retryAfter = Math.ceil((overDay ? (day + 1) * 864e5 - now : (minute + 1) * 60000 - now) / 1000);
        throw new Refusal('resource_exhausted', `too fast: wait ${retryAfter} seconds`, { retryAfter });
      }
      used[what] += n;
      used.today += what === 'docs' ? n : 0;
    }
  }

  // how much is stored; counted once and then kept, so that a write does not read every document again
  stored() {
    if (!this.usage) {
      const row = this.get(
        `select count(*) docs, coalesce(sum(length(cast(data as blob))),0) bytes,
          coalesce(sum(case when col in ('backups','backup_parts') then 0 else length(cast(data as blob)) end),0) live
          from docs where data is not null`,
      );
      this.usage = { docs: row.docs, bytes: row.bytes, live: row.live };
    }
    return this.usage;
  }

  // refused only when a write adds: whatever is over can still be made smaller or removed
  checkRoom(before, ops, me) {
    const now = this.stored();
    const over = (key, max) => now[key] > max && now[key] > before[key];
    if (over('docs', MAX_DOCS) || over('live', MAX_LIVE) || over('bytes', MAX_ALL)) {
      throw new Refusal('quota_exceeded', 'the board is full: delete something first');
    }
    const prefix = 'data/users/' + me.id + '/';
    if (ops.some((o) => o.op !== 'delete' && o.path.startsWith(prefix))) {
      const own = this.get(
        'select count(*) docs, coalesce(sum(length(cast(data as blob))),0) bytes from docs where data is not null and path>=? and path<?',
        prefix,
        prefix + '\uffff',
      );
      if (own.docs > MAX_OWN_DOCS || own.bytes > MAX_OWN) {
        throw new Refusal('quota_exceeded', 'your own documents are full');
      }
    }
  }

  // one operation inside a transaction
  // the letters of a key mean one project: no project takes those that another has or had. A change that keeps the
  // letters as they were is not asked
  checkLetters(path, now, before) {
    const fresh = lettersOf(now).filter((s) => !lettersOf(before).includes(s));
    if (!fresh.length) {
      return;
    }
    const others = Object.entries(this.collection('projects'))
      .filter(([id]) => 'projects/' + id !== path)
      .flatMap(([, d]) => lettersOf(d.data));
    if (path !== 'projects/' + ABOUT.project.id) {
      others.push(ABOUT.project.symbol);
    }
    const taken = fresh.find((s) => others.includes(s));
    if (taken) {
      throw new Refusal('invalid_argument', `another project has or had the letters "${String(taken).slice(0, 20)}"`);
    }
  }

  apply(o, seq, by) {
    const row = this.get('select data,v from docs where path=?', o.path);
    const have = !!row && row.data !== null;
    if (('ifVersion' in o && (!have || row.v !== o.ifVersion)) || (o.strict && have && !('ifVersion' in o))) {
      throw new Refusal('conflict', `"${o.path}" was changed meanwhile; read it again`);
    }
    if (o.op === 'update' && !have) {
      throw new Refusal('invalid_argument', `there is no "${o.path}" to update`);
    }
    if (o.op === 'delete' && !have) {
      return false;
    }
    let data = null;
    if (o.op !== 'delete') {
      data = JSON.stringify(o.op === 'update' ? merge(JSON.parse(row.data), o.data) : o.data);
      if (new TextEncoder().encode(data).length > MAX_DOC) {
        throw new Refusal('too_large', `"${o.path}" is over ${MAX_DOC / 1024} KiB`);
      }
    }
    if (data !== null && colOf(o.path) === 'projects') {
      this.checkLetters(o.path, JSON.parse(data), have ? JSON.parse(row.data) : {});
    }
    const size = (text) => (text === null || text === undefined ? 0 : new TextEncoder().encode(text).length);
    const change = size(data) - size(row && row.data);
    const usage = this.stored();
    usage.docs += (data === null ? 0 : 1) - (have ? 1 : 0);
    usage.bytes += change;
    usage.live += LAZY.includes(colOf(o.path)) ? 0 : change;
    this.sql.exec(
      'insert or replace into docs values(?,?,?,?,?,?,?)',
      o.path,
      colOf(o.path),
      data,
      (row ? row.v : 0) + 1,
      new Date().toISOString(),
      seq,
      by,
    );
    return true;
  }

  // all of a call or none of it; an object runs one request at a time, so nobody comes in between
  write(ops, me, key) {
    checkOps(ops);
    if (ops.some((o) => !allowed(o, me))) {
      throw new Refusal('permission_denied', 'you may not write this');
    }
    this.pace(me, 'docs', ops.length);
    const seq = this.transaction(() => {
      const done = key && this.get('select seq from writes where person=? and key=?', me.id, key);
      if (done) {
        return done.seq;
      }
      let n = this.top();
      const before = { ...this.stored() };
      for (const o of ops) {
        if (this.apply(o, n + 1, me.id)) {
          n++;
        }
      }
      this.checkRoom(before, ops, me);
      if (key) {
        this.sql.exec('insert into writes values(?,?,?,?)', me.id, key, n, new Date().toISOString());
        this.sql.exec('delete from writes where at<?', new Date(Date.now() - 864e5).toISOString());
      }
      return n;
    });
    this.news();
    return seq;
  }

  // a collection as planChange reads it
  collection(col) {
    const rows = this.all('select path,data,v,at from docs where col=? and data is not null', col);
    return Object.fromEntries(
      rows.map((r) => [r.path.slice(col.length + 1), { data: JSON.parse(r.data), version: r.v, updatedAt: r.at }]),
    );
  }

  // who makes a change, and what the lists say at this moment
  aboutFor(me) {
    const of = me.of && this.who(me.of);
    return {
      project: ABOUT.project,
      lists: listsFor(this.all("select key,name from people where kind='person' and not left")),
      texts: TEXTS,
      lang: ABOUT.lang,
      who: of ? `${of.name} (${me.name})` : me.name,
      by: me.id,
    };
  }

  // the project an agent means: by the letters it gave, or those of a key; without either, the main one
  projectFor(symbol) {
    if (!symbol || symbol === ABOUT.project.symbol) {
      return ABOUT.project;
    }
    const projects = Object.entries(this.collection('projects'));
    const hit =
      projects.find(([, d]) => d.data.symbol === symbol) ||
      projects.find(([, d]) => (d.data.aliases || []).includes(symbol));
    if (!hit) {
      throw new Refusal('invalid_argument', `there is no project "${String(symbol).slice(0, 20)}"`);
    }
    return { ...hit[1].data, id: hit[0], main: ABOUT.project.id };
  }

  tasks({ project, ...args }) {
    return readTasks(args, this.collection('items'), this.projectFor(project || symbolOf(args.key)));
  }

  // what the MCP tools run on, for the one who asked
  toolsOf(me) {
    return {
      lists: () => this.aboutFor(me).lists,
      read: (args) => this.tasks(args),
      change: (args) => this.change(args, me),
      refusal: (e) => {
        const r = refusalOf(e);
        return `Refused (${r.code}): ${r.message}`;
      },
    };
  }

  // the addresses that only an agent uses
  agentRoute(request, url, me) {
    if (url.pathname === '/mcp') {
      return mcp(request, this.toolsOf(me));
    }
    if (url.pathname === '/api/tasks') {
      return json(this.tasks(Object.fromEntries(url.searchParams)));
    }
    const headers = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' };
    const text = guideText(request.headers.get('x-address'), this.aboutFor(me).lists, this.variableOf(me.id));
    return new Response(text, { headers });
  }

  // a change by an agent: read, planned, numbered, written and logged in one step
  change({ requestId, project, ...request }, me) {
    if (me.role === 'viewer') {
      throw new Refusal('permission_denied', 'a viewer only looks');
    }
    requestId = requestId ?? undefined;
    if (requestId !== undefined && (typeof requestId !== 'string' || !/^[A-Za-z0-9_.-]{1,128}$/.test(requestId))) {
      throw new Refusal('invalid_argument', '"requestId" is up to 128 letters, digits, _ . or -');
    }
    if ((project ?? undefined) !== undefined && typeof project !== 'string') {
      throw new Refusal('invalid_argument', '"project" is the letters of a project');
    }
    const answer = this.transaction(() => {
      const creates = Array.isArray(request.changes) && request.changes.some((c) => c && c.create);
      const docs = {
        items: this.collection('items'),
        log: creates ? this.collection('log') : {},
        releases: this.collection('releases'),
      };
      const changes = Array.isArray(request.changes) ? request.changes : [];
      const symbols = new Set([project, ...changes.map((c) => symbolOf(c && c.key))].filter(Boolean));
      const named = [...symbols].map((symbol) => this.projectFor(symbol));
      if (new Set(named.map((p) => p.id)).size > 1) {
        throw new Refusal('invalid_argument', 'one request changes one project: send one for each');
      }
      const about = { ...this.aboutFor(me), project: named[0] || ABOUT.project };
      // a request sent twice is written once; the same id on another project is another request
      if (requestId !== undefined && about.project.id !== ABOUT.project.id) {
        requestId = about.project.id + '/' + requestId;
      }
      const done = requestId && this.get('select result from requests where person=? and id=?', me.id, requestId);
      if (done) {
        return JSON.parse(done.result);
      }
      const { ops, keys, notes } = planChange(request, docs, about, new Date());
      let seq = this.top();
      const before = { ...this.stored() };
      // the plan is made from what people wrote: what it writes is held to the same shape
      checkOps(ops);
      this.pace(me, 'docs', ops.length);
      for (const o of ops) {
        if (this.apply(o, seq + 1, me.id)) {
          seq++;
        }
      }
      this.checkRoom(before, ops, me);
      const result = { keys, notes, seq };
      if (requestId) {
        const now = new Date().toISOString();
        this.sql.exec('insert into requests values(?,?,?,?)', me.id, requestId, JSON.stringify(result), now);
        this.sql.exec('delete from requests where at<?', new Date(Date.now() - 864e5).toISOString());
      }
      return result;
    });
    this.news();
    return answer;
  }

  // tell the open boards and the waiting requests
  news() {
    for (const wake of this.waiting) {
      wake();
    }
    for (const socket of this.ctx.getWebSockets()) {
      this.tell(socket);
    }
  }

  tell(socket) {
    const seen = socket.deserializeAttachment();
    const me = seen && this.who(seen.person);
    try {
      if (!me) {
        socket.close(4401, 'removed');
        return;
      }
      if (!this.hasKey(seen.key, me)) {
        socket.close(4402, 'signed out'); // not removed: what this browser kept stays, and the next request says so
        return;
      }
      const news = this.since(seen.seq, seen.home, me);
      if (news.docs.length || news.reset || news.people !== seen.people) {
        socket.send(JSON.stringify(news));
        socket.serializeAttachment({
          person: me.id,
          key: seen.key,
          seq: news.seq,
          home: news.home,
          people: news.people,
        });
      }
    } catch (e) {
      // the socket is closing
    }
  }

  live(url, me) {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [me.id]);
    const start = this.since(Number(url.searchParams.get('since')) || 0, url.searchParams.get('home'), me);
    server.serializeAttachment({ person: me.id, key: me.hash, seq: start.seq, home: start.home, people: start.people });
    server.send(JSON.stringify(start));
    return new Response(null, { status: 101, webSocket: client, headers: { 'x-board': this.board } });
  }

  async docsRequest(url, me) {
    const col = url.searchParams.get('col');
    const one = url.searchParams.get('path');
    if (col || one) {
      return this.read(col ? 'col' : 'path', col || one, me);
    }
    const n = Number(url.searchParams.get('since')) || 0;
    const home = url.searchParams.get('home');
    const seconds = Math.min(25, Number(url.searchParams.get('wait')) || 0);
    let out = this.since(n, home, me);
    const known = url.searchParams.get('people');
    if (seconds && !out.docs.length && !out.reset && (known === null || known === out.people)) {
      let wake;
      const change = new Promise((r) => (wake = r));
      const timer = setTimeout(wake, seconds * 1000);
      this.waiting.add(wake);
      await change;
      clearTimeout(timer);
      this.waiting.delete(wake);
      if (!this.hasKey(me.hash, me)) {
        throw new Refusal('signed_out', 'you were signed out on this device');
      }
      const still = this.who(me.id);
      if (!still) {
        throw new Refusal('removed', 'your access to this board ended');
      }
      out = this.since(n, home, still);
    }
    return out;
  }

  async lease({ name, holder, ttlMs, data }, me) {
    checkPath(name);
    if (typeof holder !== 'string' || !holder || !allowed({ path: name }, me)) {
      throw new Refusal('permission_denied', 'you may not take this');
    }
    const now = Date.now();
    const held = this.get('select holder,until from leases where name=?', name);
    if (held && held.until > now && held.holder !== holder) {
      return { acquired: false };
    }
    const ttl = Math.min(600000, Math.max(1000, Number(ttlMs) || 0));
    this.sql.exec('insert or replace into leases values(?,?,?)', name, holder, now + ttl);
    if (isObject(data) && Object.keys(data).length) {
      const have = this.get('select 1 from docs where path=? and data is not null', name);
      this.write([{ op: have ? 'update' : 'set', path: name, data }], me);
    }
    return { acquired: true };
  }

  home(me, address) {
    return {
      api: 1,
      version: ABOUT.version,
      kind: this.env.KIND || 'cloudflare',
      board: this.board,
      edition: this.homeOf(me).slice(this.board.length + 1),
      address,
      can: ['people', 'agents', 'files', 'copy', 'wait'],
      maxFile: MAX_FILE,
      members: this.all("select id,key,name,role,left from people where kind='person'").map((m) => ({
        ...m,
        left: !!m.left,
      })),
      people: this.roster(),
      me,
    };
  }

  // `days`: after how many days the key ends; 0 for one that does not
  async newKey(person, days = 0) {
    const key = 'brd_' + random(32);
    const now = new Date().toISOString();
    const ends = days ? Date.now() + days * 864e5 : null;
    this.sql.exec('insert into keys values(?,?,?,?,?)', await sha256(key), person, now, '', ends);
    return key;
  }

  addPerson({ name, key, role, kind, tool, of }) {
    const id = (kind === 'agent' ? 'a_' : 'u_') + random(8);
    this.sql.exec('insert into people values(?,?,?,?,?,?,?,0)', id, key || '', name, role, kind, tool || '', of || '');
    return id;
  }

  // the owner of a new home, and a new key for an owner who lost theirs: SETUP holds the hash of a one-time code
  async setup({ code, name, key }) {
    const hash = typeof code === 'string' && (await sha256(code));
    if (!hash || hash !== this.env.SETUP || this.about('setup') === hash) {
      throw new Refusal('permission_denied', 'this setup code was used, or is not the one of this self-hosted board');
    }
    this.sql.exec('insert or replace into about values(?,?)', 'setup', hash);
    let owner = this.get("select id from people where role='owner' and kind='person' and not left order by rowid");
    if (!owner) {
      const short = typeof key === 'string' && KEY.test(key) ? key : String(key || 'owner').slice(0, 20);
      owner = { id: this.addPerson({ name: cleanName(name), key: short, role: 'owner', kind: 'person' }) };
    }
    return { id: owner.id, key: await this.newKey(owner.id) };
  }

  // a short name that nobody had, also nobody who left: their name stays on old tasks
  memberKey(wanted, name) {
    const taken = new Set([
      'none',
      'other',
      ...this.all("select key from people where kind='person'").map((p) => p.key),
    ]);
    if (wanted !== undefined) {
      if (!KEY.test(wanted) || taken.has(wanted)) {
        throw new Refusal(
          'invalid_argument',
          'a short name is new, lower-case letters, digits or _, and starts with a letter',
        );
      }
      return wanted;
    }
    const base =
      name
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '')
        .replace(/^[^a-z]+/, '')
        .slice(0, 20) || 'p';
    let key = base;
    for (let n = 2; taken.has(key); n++) {
      key = base + n;
    }
    return key;
  }

  // a new link for a person; it works once, for 7 days
  async newLink(person, address) {
    const code = random(24);
    this.sql.exec('insert into invites values(?,?,?,null)', await sha256(code), person, Date.now());
    return `${address}/join?code=${code}`;
  }

  async invitation(code) {
    const hash = await sha256(String(code || ''));
    const row = this.get('select person,made from invites where hash=? and used is null', hash);
    const me = row && row.made > Date.now() - INVITE_MS && this.who(row.person);
    return me ? { hash, me } : null;
  }

  // opening the link changes nothing: chat apps open links for a preview. The button uses it up
  async join(request, url, address) {
    if (request.method !== 'POST') {
      const code = url.searchParams.get('code');
      const found = await this.invitation(code);
      return found ? joinPage(found.me.name, code) : usedPage();
    }
    let form;
    try {
      form = await request.formData();
    } catch (e) {
      return usedPage(); // not the form of the page
    }
    const found = await this.invitation(form.get('code'));
    const used =
      found && this.sql.exec('update invites set used=? where hash=? and used is null', Date.now(), found.hash);
    if (!used || !used.rowsWritten) {
      return usedPage();
    }
    return this.signedIn(await this.newKey(found.me.id), address);
  }

  // a sign-in in use does not run out: each visit of the board gives the cookie its year again
  renewed(page, request, address) {
    const found = new RegExp(`board_${this.board}=(brd_[A-Za-z0-9_-]+)`).exec(request.headers.get('Cookie') || '');
    if (!found) {
      return page;
    }
    const again = new Response(page.body, page);
    again.headers.append('Set-Cookie', this.cookie(found[1], address));
    return again;
  }

  cookie(key, address) {
    const secure = address.startsWith('https:') ? '; Secure' : '';
    return `board_${this.board}=${key}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${secure}`;
  }

  // the board, with the key of this device in a cookie
  signedIn(key, address) {
    return new Response(null, {
      status: 303,
      headers: {
        Location: '/',
        'Referrer-Policy': 'same-origin',
        'Set-Cookie': this.cookie(key, address),
      },
    });
  }

  // to the sender of the owner; its secret and the code are never written to a log
  async mail(to, code, link) {
    const body = {
      secret: this.env.MAILER_SECRET,
      to,
      subject: T('home.mail_subject'),
      text: T('home.mail_text', { code: code, link: link }),
    };
    // on one computer only, for a trial without a sender: the mail is shown in the terminal of the home
    if (this.env.MAILER === 'console' && this.env.KIND === 'computer') {
      console.log('MAIL ' + JSON.stringify({ ...body, secret: undefined }));
      return;
    }
    let failed = '';
    try {
      const answer = await fetch(this.env.MAILER, { method: 'POST', body: JSON.stringify(body) });
      const said = (await answer.text()).trim();
      failed = answer.ok && said === 'ok' ? '' : 'it answered ' + answer.status; // never the answer itself
    } catch (e) {
      failed = String((e && e.message) || e);
    }
    if (failed) {
      console.log('the sender of email did not send: ' + failed);
      this.sql.exec('insert or replace into about values(?,?)', 'mailfail', new Date().toISOString());
    } else {
      this.sql.exec("delete from about where k='mailfail'");
    }
  }

  // one address is one person; an empty one takes the address away
  setEmail(id, value) {
    const email = emailOf(value);
    if (value && !email) {
      throw new Refusal('invalid_argument', 'this is not an email address');
    }
    const other = email && this.get('select person from emails where email=?', email);
    if (other && other.person !== id && this.who(other.person)) {
      throw new Refusal('invalid_argument', 'this email belongs to somebody else');
    }
    this.sql.exec('delete from emails where person=? or email=?', id, email);
    if (email) {
      this.sql.exec('insert into emails values(?,?)', email, id);
    }
  }

  emailRequest({ id, email }, me) {
    if (me.kind !== 'person' || me.role !== 'owner') {
      throw new Refusal('permission_denied', 'only the owner writes down an email');
    }
    const target = this.who(String(id));
    if (!target || target.kind !== 'person') {
      throw new Refusal('invalid_argument', 'there is no such person');
    }
    this.setEmail(target.id, email);
    return { ok: true };
  }

  // a key that stands: still there, and not past its end. A token of OAuth is refused only where it is shown
  hasKey(hash, me) {
    const row = this.get('select ends from keys where hash=?', hash || '');
    return !!row && !(me.tool !== 'oauth' && row.ends && row.ends < Date.now());
  }

  // every key of a person ends, and every link not used yet; the device that asks stays. Their agents are their own
  // people and stay: each is removed by itself
  signOut({ id }, me) {
    if (me.kind !== 'person' || (me.role !== 'owner' && String(id) !== me.id)) {
      throw new Refusal('permission_denied', 'only the owner signs somebody else out');
    }
    const target = this.who(String(id));
    if (!target || target.kind !== 'person') {
      throw new Refusal('invalid_argument', 'there is no such person');
    }
    this.sql.exec('delete from keys where person=? and hash<>?', target.id, me.hash || '');
    this.sql.exec('delete from invites where person=? and used is null', target.id);
    // a consent given a moment before, whose code was not exchanged yet, is a way in too
    this.sql.exec("delete from oauth where kind='code' and data like ?", '%"person":"' + target.id + '"%');
    // a mail that waits is a way in too
    this.sql.exec('delete from codes where email in (select email from emails where person=?)', target.id);
    this.sql.exec('delete from links where email in (select email from emails where person=?)', target.id);
    this.news();
    return { ok: true };
  }

  async inviteRequest({ id }, me, address) {
    const target = this.who(String(id));
    if (me.kind !== 'person' || me.role !== 'owner') {
      throw new Refusal('permission_denied', 'only the owner makes links');
    }
    if (!target || target.kind !== 'person') {
      throw new Refusal('invalid_argument', 'there is no such person');
    }
    return { link: await this.newLink(target.id, address) };
  }

  async addRequest({ name, key, role, kind, tool, email, days = 90 }, me, address) {
    const agent = kind === 'agent';
    if (me.kind !== 'person' || me.role === 'viewer' || (!agent && me.role !== 'owner')) {
      throw new Refusal('permission_denied', 'only the owner adds people');
    }
    if (agent && ![30, 90, 0].includes(days)) {
      throw new Refusal('invalid_argument', '"days" is 30, 90 or 0 (no end)');
    }
    const fallback = agent ? me.role : 'editor';
    const clean = cleanName(name);
    const member = agent ? '' : this.memberKey(key, clean);
    if (email && !agent && !this.env.MAILER) {
      throw new Refusal('invalid_argument', 'this self-hosted board has no sender of email');
    }
    if (email && !agent && !emailOf(email)) {
      throw new Refusal('invalid_argument', 'this is not an email address');
    }
    const owned = email && this.get('select person from emails where email=?', emailOf(email));
    if (owned && this.who(owned.person)) {
      throw new Refusal('invalid_argument', 'this email belongs to somebody else');
    }
    const id = this.addPerson({
      name: clean,
      key: member,
      role: ROLES.includes(role) ? role : fallback,
      kind: agent ? 'agent' : 'person',
      tool: String(tool || '').slice(0, 30),
      of: agent ? me.id : '',
    });
    if (agent) {
      const secret = await this.newKey(id, days);
      return { id, key: secret, variable: this.variableOf(id), ends: this.endsOf().get(id) || null };
    }
    if (email) {
      this.setEmail(id, email);
      this.news();
      return { id, member, email: emailOf(email), address };
    }
    const link = await this.newLink(id, address);
    this.news();
    return { id, member, link };
  }

  // person -> when their key ends; who is not here has no end
  endsOf() {
    const rows = this.all('select person,max(ends) ends from keys where ends is not null group by person');
    return new Map(rows.map((r) => [r.person, new Date(r.ends).toISOString()]));
  }

  // the variable of the environment that holds the key of an agent: for each tool of a person its own, also after one was
  // removed. Cursor hides variables that end in _KEY, _TOKEN or _SECRET, so only a known tool gives its name
  variableOf(id) {
    const labels = { cursor: 'CURSOR', codex: 'CODEX', claude: 'CLAUDE_CODE', shell: 'SHELL' };
    const label = (tool) => (Object.hasOwn(labels, tool) ? labels[tool] : 'MCP');
    const agent = this.get("select tool,of from people where id=? and kind='agent'", id);
    if (!agent) {
      return `BOARD_${ABOUT.project.symbol}_SHELL`;
    }
    const before = this.all("select id,tool from people where kind='agent' and of=? order by rowid", agent.of)
      .filter((p) => label(p.tool) === label(agent.tool))
      .findIndex((p) => p.id === id);
    return `BOARD_${ABOUT.project.symbol}_${label(agent.tool)}${before ? '_' + (before + 1) : ''}`;
  }

  // the owner gives a person another role; their agents never have more than they do. One owner always stays
  changeRole({ id, role }, me) {
    if (me.kind !== 'person' || me.role !== 'owner') {
      throw new Refusal('permission_denied', 'only the owner changes roles');
    }
    const target = this.who(String(id));
    if (!target || target.kind !== 'person' || !ROLES.includes(role)) {
      throw new Refusal('invalid_argument', 'there is no such person or role');
    }
    const owners = this.get("select count(*) n from people where role='owner' and kind='person' and not left").n;
    if (target.role === 'owner' && role !== 'owner' && owners < 2) {
      throw new Refusal('invalid_argument', 'the last owner stays an owner');
    }
    this.sql.exec('update people set role=? where id=?', role, target.id);
    this.news();
    return { ok: true };
  }

  // the owner removes anyone but the last owner; a person removes their own agents
  remove({ id }, me) {
    const target = this.get('select id,role,kind,of from people where id=?', String(id));
    const own = target && target.kind === 'agent' && target.of === me.id;
    if (me.kind !== 'person' || (me.role !== 'owner' && !own)) {
      throw new Refusal('permission_denied', 'only the owner removes people');
    }
    const owners = this.get("select count(*) n from people where role='owner' and kind='person' and not left").n;
    if (!target || (target.role === 'owner' && target.kind === 'person' && owners < 2)) {
      throw new Refusal('invalid_argument', 'there is no such person, or they are the last owner');
    }
    this.sql.exec('update people set left=1 where id=? or of=?', target.id, target.id);
    // their address and the ways in that wait go with them; their keys stay, to tell "removed" from "signed out"
    this.sql.exec('delete from codes where email in (select email from emails where person=?)', target.id);
    this.sql.exec('delete from links where email in (select email from emails where person=?)', target.id);
    this.sql.exec('delete from emails where person=?', target.id);
    this.sql.exec('delete from invites where person=? and used is null', target.id);
    this.news();
    return { ok: true };
  }

  async upload(request, me, id) {
    if (me.kind !== 'person' || me.role === 'viewer') {
      throw new Refusal('permission_denied', 'you may not add files');
    }
    const tooLarge = new Refusal('too_large', `a file is up to ${MAX_FILE / 1e6} MB`);
    if (Number(request.headers.get('Content-Length')) > MAX_FILE) {
      throw tooLarge;
    }
    const body = new Uint8Array(await request.arrayBuffer());
    if (body.length > MAX_FILE) {
      throw tooLarge;
    }
    // the kind alone, without what follows it: "image/png,text/html" is not a picture
    const type = (request.headers.get('Content-Type') || 'application/octet-stream')
      .split(/[;,]/)[0]
      .trim()
      .toLowerCase()
      .slice(0, 100);
    if (this.get('select coalesce(sum(size),0) n from files where id<>?', id).n + body.length > MAX_FILES) {
      throw new Refusal('quota_exceeded', 'the storage of files is full: delete some first');
    }
    this.transaction(() => {
      this.sql.exec('delete from parts where id=?', id);
      for (let n = 0; n * CHUNK < body.length || n === 0; n++) {
        this.sql.exec('insert into parts values(?,?,?)', id, n, body.slice(n * CHUNK, (n + 1) * CHUNK));
      }
      this.sql.exec(
        'insert or replace into files values(?,?,?,?,?)',
        id,
        type,
        body.length,
        new Date().toISOString(),
        me.id,
      );
    });
    return { id, contentType: type };
  }

  // for good: the bytes and their row. Not while a task still names the file
  deleteFile(id, me) {
    if (me.kind !== 'person' || me.role === 'viewer') {
      throw new Refusal('permission_denied', 'you may not delete files');
    }
    let deleted = false;
    this.transaction(() => {
      if (this.get("select 1 from docs where col='items' and data like ? limit 1", '%"' + id + '"%')) {
        throw new Refusal('conflict', 'a task still has this file');
      }
      deleted = !!this.get('select 1 from files where id=?', id);
      this.sql.exec('delete from parts where id=?', id);
      this.sql.exec('delete from files where id=?', id);
    });
    return { deleted };
  }

  blob(id, range) {
    const file = this.get('select type,size from files where id=?', id);
    if (!file) {
      throw new Refusal('invalid_argument', 'there is no such file', undefined, 404);
    }
    const body = new Uint8Array(file.size);
    let at = 0;
    for (const part of this.all('select body from parts where id=? order by n', id)) {
      body.set(new Uint8Array(part.body), at);
      at += part.body.byteLength;
    }
    const shown = SHOWN.includes(file.type);
    let type = shown ? file.type : 'application/octet-stream';
    if (type === 'text/plain') {
      type += '; charset=utf-8';
    }
    // one range, as a video player asks: Safari plays nothing without it
    const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range || '') || [];
    let status = 200;
    let start = 0;
    let end = file.size - 1;
    if (from || to) {
      start = from ? Number(from) : Math.max(file.size - Number(to), 0);
      end = from && to ? Math.min(Number(to), end) : end;
      status = start > end ? 416 : 206;
    }
    return new Response(status === 416 ? null : body.subarray(start, end + 1), {
      status,
      headers: {
        'Accept-Ranges': 'bytes',
        ...(status === 206 && { 'Content-Range': `bytes ${start}-${end}/${file.size}` }),
        ...(status === 416 && { 'Content-Range': `bytes */${file.size}` }),
        'Content-Type': type,
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Cache-Control': 'private, no-cache', // a deleted file is not shown again from the browser's memory
        ...(!shown && { 'Content-Disposition': 'attachment' }),
      },
    });
  }

  copy(me) {
    const rows = this.all('select path,data,v,at,by from docs where data is not null order by path');
    return {
      format: 'board-copy',
      api: 1,
      board: this.board,
      docs: rows.filter((r) => visible(r.path, me)).map((r) => this.doc(r)),
      files: this.all('select id,type,size from files order by id'),
    };
  }

  // a copy that was put back starts a new edition: every open board starts over
  restore({ docs, replace }, me) {
    if (!Array.isArray(docs)) {
      throw new Refusal('invalid_argument', '"docs" is a list');
    }
    docs.forEach((d) => checkOps([{ op: 'set', path: d && d.path, data: d && d.data }]));
    // the same size as any other write, and all of them before anything is deleted
    const large = docs.find((d) => new TextEncoder().encode(JSON.stringify(d.data)).length > MAX_DOC);
    if (large) {
      throw new Refusal('too_large', `"${large.path}" is over ${MAX_DOC / 1024} KiB`);
    }
    checkCopiedLetters(docs);
    this.transaction(() => {
      // what a copy does not carry stays: each person's own documents and the stored backups
      const carried = "path not like 'data/users/%' and path not like 'backups/%' and path not like 'backup_parts/%'";
      if (!replace && this.get('select 1 from docs where data is not null and ' + carried + ' limit 1')) {
        throw new Refusal('conflict', 'the board has documents; send "replace": true to put the copy in their place');
      }
      let seq = this.top();
      this.sql.exec('delete from docs where ' + carried);
      for (const d of docs) {
        this.sql.exec(
          'insert or replace into docs values(?,?,?,?,?,?,?)',
          d.path,
          colOf(d.path),
          JSON.stringify(d.data),
          Number(d.version) || 1,
          String(d.updatedAt || ''),
          ++seq,
          String(d.by || me.id),
        );
      }
      this.sql.exec("update about set v=? where k='edition'", random(6));
      this.usage = null;
      this.checkRoom({ docs: 0, bytes: 0, live: 0 }, [], me);
    });
    this.news();
    return { docs: docs.length };
  }

  page(me, address) {
    const data = JSON.stringify(this.home(me, address)).replaceAll('<', '\\u003c');
    return new Response(
      BOARD_PAGE.replace('/*BOARD_HOME*/null', () => data),
      {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'same-origin',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': POLICY,
        },
      },
    );
  }

  // the texts of one language, beside the page; after the key was checked, since they hold the board's own names
  language(path) {
    const code = path.slice(6, -3);
    if (!path.endsWith('.js') || !Object.hasOwn(LANGUAGE_FILES, code)) {
      throw new Refusal('invalid_argument', 'there is no such address', undefined, 404);
    }
    return new Response(LANGUAGE_FILES[code], {
      headers: {
        'Content-Type': 'text/javascript; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  }

  async route(request) {
    const url = new URL(request.url);
    const path = url.pathname;
    const address = request.headers.get('x-address');
    const method = request.method;
    if (OPEN.includes(path) || OAUTH_OPEN.test(path)) {
      request = await within(request, MAX_OPEN_BODY);
    }
    if (path === '/api/setup' && method === 'POST') {
      return json(await this.setup(plainFields(await objectOf(request))));
    }
    if (path === '/join') {
      return this.join(request, url, address);
    }
    if (path === '/signin') {
      return signin(this, request, address);
    }
    if (isOauthPath(path) && path !== '/oauth/authorize') {
      return oauth(this, request, path);
    }
    const me = await this.authenticate(JSON.parse(request.headers.get('x-keys') || '[]'));
    this.pace(me, 'calls');
    // an open page says whom it was opened for
    const as = request.headers.get('x-as') || url.searchParams.get('as');
    if (as && as !== me.id) {
      throw new Refusal('signed_out', 'somebody else signed in to this board here');
    }
    if (!OPEN.includes(path) && !OAUTH_OPEN.test(path)) {
      const owner = me.kind === 'person' && me.role === 'owner';
      request = await within(request, path === '/api/copy' && owner ? MAX_COPY : MAX_BODY);
    }
    if (path === '/' && method === 'GET') {
      return this.renewed(await this.page(me, address), request, address);
    }
    if (path === '/oauth/authorize') {
      return oauth(this, request, path, me);
    }
    if (path === '/users' && method === 'GET') {
      return usersPage(me, url.searchParams.has('frame'), !!this.env.MAILER, !!this.about('mailfail'));
    }
    if (path.startsWith('/lang/') && method === 'GET') {
      return this.language(path);
    }
    if (['/mcp', '/api/tasks', '/api/guide'].includes(path)) {
      return this.agentRoute(request, url, me);
    }
    if (path === '/api/home') {
      return json(this.home(me, address));
    }
    if (path === '/api/docs') {
      return json(await this.docsRequest(url, me));
    }
    if (path === '/api/live') {
      return this.live(url, me);
    }
    if (path.startsWith('/_blob/')) {
      return this.blob(path.slice(7), request.headers.get('Range'));
    }
    return this.act(request, url, me);
  }

  async act(request, url, me) {
    const address = request.headers.get('x-address');
    const path = url.pathname;
    const method = request.method;
    const body = () => objectOf(request);
    const fields = async () => plainFields(await objectOf(request));
    if (path === '/api/write' && method === 'POST') {
      const { ops, key } = await body();
      if (key !== undefined && (typeof key !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(key))) {
        throw new Refusal('invalid_argument', '"key" is 16 to 128 letters, digits, _ or -');
      }
      return json({ seq: this.write(ops, me, key) });
    }
    if (path === '/api/change' && method === 'POST') {
      return json(this.change(await body(), me));
    }
    if (path === '/api/lease' && method === 'POST') {
      return json(await this.lease(await body(), me));
    }
    if (path === '/api/files' && method === 'POST') {
      return json(await this.upload(request, me, random(24)));
    }
    if (path === '/api/users') {
      return this.users(method, fields, me, url, address);
    }
    if (path === '/api/email' && method === 'POST') {
      return json(this.emailRequest(await fields(), me));
    }
    if (path === '/api/signout' && method === 'POST') {
      return json(this.signOut(await fields(), me));
    }
    if (path === '/api/invites' && method === 'POST') {
      return json(await this.inviteRequest(await fields(), me, address));
    }
    if (method === 'DELETE' && /^\/api\/files\/[A-Za-z0-9_-]{8,64}$/.test(path)) {
      return json(this.deleteFile(path.slice(11), me));
    }
    if (path === '/api/copy' || path.startsWith('/api/files/')) {
      return this.copies(request, path, me);
    }
    throw new Refusal('invalid_argument', 'there is no such address', undefined, 404);
  }

  async users(method, body, me, url, address) {
    if (method === 'POST') {
      return json(await this.addRequest(await body(), me, address));
    }
    if (method === 'DELETE') {
      return json(this.remove(await body(), me));
    }
    if (method === 'PATCH') {
      return json(this.changeRole(await body(), me));
    }
    if (method !== 'GET') {
      throw new Refusal('invalid_argument', 'this address does not take that method', undefined, 405);
    }
    const mine = me.kind === 'person' && url.searchParams.has('mine');
    if (me.kind !== 'person' || (me.role !== 'owner' && !mine)) {
      throw new Refusal('permission_denied', 'only the owner sees the people');
    }
    let rows = this.all('select id,key,name,role,kind,tool,of,left from people');
    if (mine) {
      rows = rows.filter((p) => p.kind === 'agent' && p.of === me.id && !p.left);
    }
    const emails = new Map(this.all('select person,email from emails').map((r) => [r.person, r.email]));
    const ends = this.endsOf();
    const shown = (p) => ({
      ...p,
      left: !!p.left,
      ...(emails.has(p.id) && { email: emails.get(p.id) }),
      // an agent with a key of its own; the tokens of a tool that signed in renew themselves
      ...(p.kind === 'agent' && p.tool !== 'oauth' && { ends: ends.get(p.id) || null }),
    });
    return json(rows.map(shown));
  }

  async copies(request, path, me) {
    if (me.kind !== 'person' || me.role !== 'owner') {
      throw new Refusal('permission_denied', 'copies are for the owner only');
    }
    if (path === '/api/copy' && request.method === 'GET') {
      return json(this.copy(me));
    }
    if (path === '/api/copy' && request.method === 'POST') {
      return json(this.restore(await objectOf(request), me));
    }
    if (request.method === 'PUT' && /^\/api\/files\/[A-Za-z0-9_-]{8,64}$/.test(path)) {
      return json(await this.upload(request, me, path.slice(11)));
    }
    throw new Refusal('invalid_argument', 'there is no such address', undefined, 404);
  }

  async fetch(request) {
    let response;
    try {
      response = await this.route(request);
    } catch (e) {
      const refusal = refusalOf(e);
      const page = PAGES.includes(new URL(request.url).pathname) && refusal.status === 401;
      if (!page) {
        response = signIn(refuse(refusal), request, this.env);
      } else {
        response = refusal.person
          ? removedPage(this.board, refusal.person)
          : strangerPage(new URL(request.url).pathname, this.env);
      }
    }
    if (response.status !== 101) {
      response = new Response(response.body, response);
      response.headers.set('x-board', this.board);
    }
    return response;
  }

  webSocketClose(socket) {
    try {
      socket.close();
    } catch (e) {
      // closed already
    }
  }
}

// the letters of a key: "PRJ" of "PRJ-3"
const symbolOf = (key) => (/^([A-Z][A-Z0-9]{1,4})-\d+$/.exec(typeof key === 'string' ? key : '') || [])[1];

// all the letters a project has or had
const lettersOf = (d) => [d.symbol, ...(Array.isArray(d.aliases) ? d.aliases : [])].filter(Boolean);

// a copy is held to the rule of checkLetters, over all its projects together
function checkCopiedLetters(docs) {
  const owner = new Map([[ABOUT.project.symbol, ABOUT.project.id]]);
  for (const d of docs.filter((other) => colOf(other.path) === 'projects')) {
    const id = d.path.slice('projects/'.length);
    for (const letters of lettersOf(d.data)) {
      if (owner.has(letters) && owner.get(letters) !== id) {
        const both = `"${String(letters).slice(0, 20)}": "${owner.get(letters)}" and "${id}"`;
        throw new Refusal('invalid_argument', `two projects of the copy have or had the letters ${both}`);
      }
      owner.set(letters, id);
    }
  }
}

function cleanName(name) {
  const clean = String(name || '')
    .replace(/[\p{Cc}]/gu, ' ')
    .trim();
  const cut = Array.from(clean).slice(0, 60).join(''); // whole letters: an emoji is not cut in half
  if (!cut) {
    throw new Refusal('invalid_argument', 'a name is needed');
  }
  return cut;
}
