// From a short request of an agent to checked operations. It does what scripts/board_write.py does, and
// tests/change_cases.json holds both to the same results. Nothing here reads or writes: core.js gives the documents.
// core.js is joined after this file and uses both
/* eslint no-unused-vars: ["error", { "args": "none", "varsIgnorePattern": "^(planChange|Refused)$" }] */

const LOGGED = [
  'status',
  'sev',
  'owner',
  'type',
  'release',
  'reporters',
  'note',
  'due',
  'archived',
  'answer',
  'files',
  'title',
  'desc',
  'labels',
  'branch',
  'blockedBy',
];
const TEXT = ['note', 'desc', 'answer'];
const LISTED = ['type', 'status', 'owner', 'pkg', 'source'];
const SETTABLE = new Set([...LOGGED, 'pkg', 'source', 'screen', 'device']);
const AS_TEXT = [...TEXT, 'title', 'branch', 'screen', 'device', 'release'];
const PLAN_OPS = 50;

class Refused extends Error {}

// a key with letters that the project had before means the same task today
function currentKey(key, project) {
  const [, symbol, num] = /^([A-Z][A-Z0-9]{1,4})-(\d+)$/.exec(String(key || '')) || [];
  return (project.aliases || []).includes(symbol) ? `${project.symbol}-${num}` : key;
}

function refuseIf(bad, message) {
  if (bad) {
    throw new Refused(message);
  }
}

const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const texts = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const has = (o, k) => Object.hasOwn(o, k);
const same = (a, b) => canon(a) === canon(b);

// two values are the same whatever the order of their keys; what is missing is null
function canon(v) {
  return JSON.stringify(v ?? null, (k, x) =>
    object(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((n) => [n, x[n]]),
        )
      : x,
  );
}

function fill(t, key, values = {}, lang = 'en') {
  let form = key;
  if (has(t, key + '.other') && 'n' in values) {
    const of = key + '.' + new Intl.PluralRules([lang, 'en']).select(values.n);
    form = has(t, of) ? of : key + '.other';
  }
  return t[form].replace(/\{(\w+)\}/g, (all, name) => String(values[name]));
}

const blockedIds = (d) => (Array.isArray(d.blockedBy) ? d.blockedBy.filter((i) => typeof i === 'string') : []);

// does the task `start` wait, directly or through others, for `goal`?
function waitsFor(start, goal, blockedBy) {
  const todo = [start];
  const seen = new Set();
  while (todo.length) {
    const i = todo.pop();
    if (i === goal) {
      return true;
    }
    if (!seen.has(i)) {
      seen.add(i);
      todo.push(...(blockedBy.get(i) || []));
    }
  }
  return false;
}

function timeOf(s) {
  const text = String(s);
  return Date.parse(/(Z|[+-]\d\d:?\d\d)$/i.test(text) || !text.includes('T') ? text : text + 'Z');
}

// real time, but never earlier than what the document already carries
function stampAfter(now, current) {
  const c = current ? timeOf(current) : NaN;
  return new Date(c >= now.getTime() ? c + 1 : now.getTime()).toISOString();
}

function uid(now) {
  const random = crypto.getRandomValues(new Uint8Array(4));
  return now.getTime().toString(16) + [...random].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function isDate(v) {
  const t = typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? Date.parse(v) : NaN;
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

// field -> [is it wrong?, what to say after the place]
const CHECKS = {
  sev: (v, p) => [
    !Number.isInteger(v) || !has(p.lists.sev, String(v)),
    `sev must be a number, one of ${Object.keys(p.lists.sev).join(', ')}`,
  ],
  release: (v, p) => [!!v && !(has(p.releases, v) && p.mine(p.releases[v].data)), `release '${v}' does not exist`],
  due: (v) => [!!v && !isDate(v), 'due must be YYYY-MM-DD'],
  reporters: (v) => [!Number.isInteger(v) || v < 1, 'reporters must be a positive number'],
  archived: (v) => [typeof v !== 'boolean', 'archived must be true or false'],
  labels: (v) => [!texts(v), 'labels must be a list of texts'],
  files: (v) => [
    !(
      Array.isArray(v) &&
      v.every(
        (x) =>
          object(x) &&
          typeof x.id === 'string' &&
          /^[A-Za-z0-9_-]{32}$/.test(x.id) &&
          Object.keys(x).every(
            (k) => ['id', 'name', 'type'].includes(k) && typeof x[k] === 'string' && x[k].length <= 300,
          ),
      )
    ),
    'files must be a list of {id, name, type} with the 32-character asset id',
  ],
};

class Plan {
  constructor(docs, about, now, archive) {
    this.items = docs.items;
    this.log = docs.log;
    this.releases = docs.releases;
    this.now = now;
    this.archive = archive;
    this.lists = about.lists;
    this.t = about.texts;
    this.lang = about.lang;
    this.project = about.project;
    this.who = about.who;
    this.by = about.by;
    this.notes = [];
    this.keys = [];
    this.waits = new Map(Object.entries(this.items).map(([i, d]) => [i, blockedIds(d.data)]));
  }

  mine(d) {
    // what names no project is of the main one, also while another project is worked on
    return (d.project || this.project.main || this.project.id) === this.project.id;
  }

  key(d) {
    return `${this.project.symbol}-${d.num}`;
  }

  find(asked) {
    const key = currentKey(asked, this.project);
    const hit = Object.keys(this.items).filter(
      (i) => this.mine(this.items[i].data) && this.key(this.items[i].data) === key,
    );
    refuseIf(hit.length !== 1, `${asked}: ${hit.length ? 'used by several tasks' : 'no such task'}`);
    return hit[0];
  }

  // keys -> document ids; refuses a loop. An entry that is already there is not checked again
  blockIds(keys, where, item) {
    refuseIf(!texts(keys), `${where}: blockedBy must be a list of keys, such as ["${this.project.symbol}-2"]`);
    const ids = [...new Set(keys.map((k) => this.find(k)))];
    for (const i of ids) {
      const added = item && !blockedIds(this.items[item].data).includes(i);
      const loop = added && waitsFor(i, item, this.waits);
      refuseIf(loop, `${where}: it waits for itself through ${this.key(this.items[i].data)}`);
    }
    return ids;
  }

  nextNum() {
    const nums = Object.values(this.items)
      .filter((d) => this.mine(d.data))
      .map((d) => d.data.num || 0);
    // also the letters the project had before: the number of a deleted task is not given out again
    const symbols = [this.project.symbol, ...(this.project.aliases || [])];
    const letters = symbols.map((s) => String(s).replace(/[^A-Za-z0-9]/g, '')).join('|');
    const logged = new RegExp(`^(?:${letters})-(\\d+)`);
    for (const d of Object.values(this.log)) {
      const m = logged.exec(String(d.data.key || ''));
      if (m) {
        nums.push(Number(m[1]));
      }
    }
    return nums.reduce((a, b) => Math.max(a, b), 0) + 1;
  }

  check(k, v, where) {
    refuseIf(
      k === 'archived' && !this.archive,
      `${where}: moving to the archive needs "archive": true in the request, only when a person asked for it`,
    );
    refuseIf(
      !SETTABLE.has(k),
      `${where}: field '${k}' cannot be written (allowed: ${[...SETTABLE].sort().join(', ')})`,
    );
    // first: nothing below turns a list or an object into text
    refuseIf(AS_TEXT.includes(k) && typeof v !== 'string', `${where}: ${k} must be text`);
    if (LISTED.includes(k)) {
      const known = typeof v === 'string' && has(this.lists[k], v);
      const what = typeof v === 'string' ? `${k}='${v}'` : k;
      refuseIf(!known, `${where}: ${what} is not one of ${Object.keys(this.lists[k]).join(', ')}`);
    }
    if (has(CHECKS, k)) {
      const [bad, message] = CHECKS[k](v, this);
      refuseIf(bad, `${where}: ${message}`);
    }
    refuseIf(k === 'title' && !v.trim(), `${where}: empty title`);
    // marks of direction are ordinary in Hebrew and Arabic: only control characters. A tab in a title was always taken
    refuseIf(k === 'title' && /(?!\t)\p{Cc}/u.test(v), `${where}: title has a line break or another control character`);
  }

  // the same wording the page writes in its own log entries
  show(k, v) {
    const special = {
      archived: () => this.t[v ? 'common.yes' : 'common.no'],
      due: () =>
        v
          ? fill(this.t, 'format.date', { d: v.slice(8, 10), m: v.slice(5, 7), y: v.slice(0, 4), yy: v.slice(2, 4) })
          : this.t['common.none'],
      release: () =>
        has(this.releases, v)
          ? fill(this.t, 'rel.name', { name: this.releases[v].data.name })
          : v || this.t['rel.none'],
      labels: () => (v || []).join(', ') || '-',
      blockedBy: () =>
        blockedIds({ blockedBy: v })
          .filter((i) => has(this.items, i))
          .map((i) => this.key(this.items[i].data))
          .join(', ') || '-',
      files: () => fill(this.t, 'count.files', { n: (v || []).length }, this.lang),
    };
    if (has(special, k)) {
      return special[k]();
    }
    if (has(this.lists, k)) {
      return this.lists[k][String(v)] || String(v || '-');
    }
    const all = Array.from(String(v ?? ''));
    return all.length > 60 ? all.slice(0, 60).join('') + '...' : all.join('') || '-';
  }

  logOp(itemId, doc, action, details) {
    const data = {
      project: this.project.id,
      at: this.now.toISOString(),
      who: this.who,
      by: this.by,
      col: 'items',
      itemId,
      key: this.key(doc),
      title: doc.title || '',
      action,
      details,
    };
    return { op: 'set', path: 'log/l' + uid(this.now), data };
  }

  append(key, id, cur, news, k, v) {
    refuseIf(![...TEXT, 'labels', 'files', 'blockedBy'].includes(k) || has(news, k), `${key}: cannot append to '${k}'`);
    if (TEXT.includes(k)) {
      refuseIf(typeof v !== 'string' || !v.trim(), `${key}: nothing to append to ${k}`);
      const old = String(cur[k] || '');
      news[k] = old.trim() ? old.replace(/\n+$/, '') + '\n' + v.trim() : v.trim();
      return;
    }
    refuseIf(!Array.isArray(v), `${key}: append ${k} needs a list${k === 'blockedBy' ? ' of keys' : ''}`);
    const added = k === 'blockedBy' ? this.blockIds(v, key, id) : v;
    const had = k === 'blockedBy' ? blockedIds(cur) : [...(cur[k] || [])];
    news[k] = [...had, ...added.filter((x) => !had.some((y) => same(x, y)))];
  }

  update(change) {
    const key = change.key;
    const id = this.find(key);
    const cur = this.items[id].data;
    const news = { ...change.set };
    if (has(news, 'blockedBy')) {
      news.blockedBy = this.blockIds(news.blockedBy, key, id);
    }
    for (const k of TEXT) {
      const written = has(news, k) && String(cur[k] || '').trim();
      refuseIf(written, `${key}: ${k} already has text; people edit it too. Use "append"`);
    }
    for (const [k, v] of Object.entries(change.append || {})) {
      this.append(key, id, cur, news, k, v);
    }
    Object.entries(news).forEach(([k, v]) => this.check(k, v, key));
    const nothing = Object.entries(news).every(([k, v]) => same(cur[k], v));
    refuseIf(nothing, `${key}: nothing changes, it already has these values`);
    this.waits.set(id, news.blockedBy || this.waits.get(id));
    return this.write(key, id, news, change.action || this.t['action.updated']);
  }

  // the operations for one existing task: the fields that change, and the log entry
  write(key, id, wanted, action) {
    const { data: cur, version } = this.items[id];
    const news = Object.fromEntries(Object.entries(wanted).filter(([k, v]) => !same(cur[k], v)));
    if (news.status === 'fixed' && !(news.branch || cur.branch)) {
      this.notes.push(`${key}: moved to review without a branch; the note should say what is waiting`);
    }
    const data = { ...news, updatedAt: stampAfter(this.now, cur.updatedAt) };
    if (data.updatedAt !== this.now.toISOString()) {
      const had = Date.parse(cur.updatedAt);
      const stored = Number.isFinite(had) ? new Date(had).toISOString() : 'unreadable';
      this.notes.push(`${key}: the task already carries a time in the future (${stored}); kept in order`);
    }
    const details = Object.entries(news)
      .filter(([k]) => LOGGED.includes(k))
      .map(([k, v]) =>
        fill(this.t, 'log.change', { field: this.t['field.' + k], old: this.show(k, cur[k]), new: this.show(k, v) }),
      )
      .join(' · ');
    this.keys.push(key);
    return [
      { op: 'update', path: 'items/' + id, data, ifVersion: version },
      this.logOp(id, { ...cur, ...news }, action, details),
    ];
  }

  activeRelease(where) {
    const active = Object.entries(this.releases)
      .filter(([, d]) => this.mine(d.data) && d.data.status === 'active')
      .map(([id, d]) => [d.data.order || 0, id])
      .sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
    refuseIf(!active.length, `${where}: no version is in development; name a "release" ("" = none)`);
    return active[active.length - 1][1];
  }

  create(change, num) {
    const f = { ...change.create };
    refuseIf(typeof f.title !== 'string', 'create: a title is required');
    const where = `create "${f.title.slice(0, 40)}"`;
    if (!has(f, 'release')) {
      f.release = this.activeRelease(where);
    }
    if (has(f, 'blockedBy')) {
      f.blockedBy = this.blockIds(f.blockedBy, where);
    }
    Object.entries(f).forEach(([k, v]) => this.check(k, v, where));
    const t = this.now.toISOString();
    const doc = {
      project: this.project.id,
      num,
      type: 'task',
      sev: 3,
      pkg: 'general',
      status: 'new',
      owner: 'none',
      labels: [],
      reporters: 1,
      archived: false,
      files: [],
      note: '',
      screen: '',
      device: '',
      source: 'other',
      due: '',
      desc: '',
      by: this.by,
      createdBy: this.who,
      ...f,
      createdAt: t,
      updatedAt: t,
    };
    const id = 'c' + uid(this.now);
    this.keys.push(this.key(doc));
    const details = `${this.lists.type[doc.type]} · ${this.show('release', doc.release)}`;
    return [
      { op: 'set', path: 'items/' + id, data: doc },
      this.logOp(id, doc, change.action || this.t['action.created'], details),
    ];
  }
}

function checkChange(change) {
  refuseIf(!object(change), 'each change is an object');
  const extra = Object.keys(change).filter((k) => !['key', 'set', 'append', 'create', 'action'].includes(k));
  const both = has(change, 'key') === has(change, 'create');
  const mixed = has(change, 'create') && (has(change, 'set') || has(change, 'append'));
  refuseIf(
    extra.length || both || mixed,
    `each change has either "key" (with set/append) or "create"; unknown: [${extra
      .sort()
      .map((k) => `'${k}'`)
      .join(', ')}]`,
  );
  refuseIf(has(change, 'key') && typeof change.key !== 'string', '"key" is text');
  const { action } = change;
  const short = typeof action === 'string' && action && Array.from(action).length <= 200;
  refuseIf(has(change, 'action') && !short, '"action" is a text of 1 to 200 characters');
  for (const k of ['set', 'append', 'create']) {
    refuseIf(has(change, k) && !object(change[k]), `"${k}" is an object`);
  }
}

// request: {changes, archive?}; docs: {items, log, releases}, each id -> {data, version}
// about: {project, lists, texts, who, by}
function planChange(request, docs, about, now) {
  const known = ['who', 'changes', 'archive'];
  const extra = object(request) ? Object.keys(request).filter((k) => !known.includes(k)) : [];
  const changes = object(request) ? request.changes : null;
  refuseIf(
    extra.length || !Array.isArray(changes) || !changes.length,
    `request needs "changes" and optionally "who"; unknown: [${extra
      .sort()
      .map((k) => `'${k}'`)
      .join(', ')}]`,
  );
  const plan = new Plan(docs, about, now, request.archive === true);
  const seen = new Set();
  const ops = [];
  let num = plan.nextNum();
  for (const change of changes) {
    checkChange(change);
    if (has(change, 'create')) {
      ops.push(...plan.create(change, num));
      num++;
    } else {
      refuseIf(seen.has(change.key), `${change.key} appears twice; join the changes`);
      seen.add(change.key);
      ops.push(...plan.update(change));
    }
  }
  refuseIf(
    ops.length > PLAN_OPS,
    `${ops.length} operations, one request takes ${PLAN_OPS}: split into requests of up to ${PLAN_OPS / 2} changes`,
  );
  return { ops, keys: plan.keys, notes: plan.notes };
}
