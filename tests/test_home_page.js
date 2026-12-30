// The board's own page on a real home, in Chrome: what two people see, over a socket and without one.
//   WORKERD=<program> node tests/test_home_page.js [part of a name]
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
const home = require('./home_kit.js');
const { launch, loadData } = require(path.join(home.SKILL, 'scripts', 'board_browser.js'));

const tests = [];
const test = (name, fn, own) => tests.push([name, fn, { page: undefined, ...own }]);

const CONFIG = JSON.parse(fs.readFileSync(path.join(home.SKILL, 'assets', 'board.config.example.json'), 'utf8'));
const data = loadData(path.join(home.SKILL, 'assets', 'sample-data'));
const seed = Object.entries(data).flatMap(([col, docs]) =>
  Object.entries(docs).map(([id, d]) => ({ op: 'set', path: col + '/' + id, data: d })),
);
const firstItem = seed.find((o) => o.path.startsWith('items/')).path;
const itemId = firstItem.slice('items/'.length);

// no tour over what the test clicks, and the events that say a policy refused something
const SCRIPT = `try { localStorage.setItem('${CONFIG.project.id}_tour', 'test') } catch (e) {}
window.__refused = [];
document.addEventListener('securitypolicyviolation', (e) => window.__refused.push(e.violatedDirective + ' ' + e.blockedURI));`;

const sync = () => document.querySelector('#sync')?.textContent || '';

let browser;
let chromeFile;
async function chrome(h) {
  if (!browser) {
    chromeFile = path.join(h.folder, 'page.html');
    fs.writeFileSync(chromeFile, '"storagePrefix":"x"');
    browser = await launch(chromeFile, {});
  }
  return browser;
}

// a person opens their invite link and presses the button; then the board is there
async function open(h, link, { width = 1280, base = h.base, script = '' } = {}) {
  const url = link.replace(h.base, base);
  const b = await chrome(h);
  const p = await b.open({ url, width, height: 800, script: SCRIPT + script, ready: 'button' });
  await p.click('button');
  assert.ok(
    await p.until((n) => document.querySelectorAll('#items .card.item').length >= n, [1], 15000),
    'the board opens: ' + p.errors.join(),
  );
  return p;
}

const ownerLink = async (h) => {
  const id = (await h.call(h.owner, '/api/home')).json.me.id;
  return (await h.call(h.owner, '/api/invites', 'POST', { id })).json.link;
};
const rename = (h, title) => h.write([{ op: 'update', path: firstItem, data: { title } }]);
const shows = (p, title, ms = 2000) =>
  p.until((id, t) => document.querySelector(`#items [data-id="${id}"]`)?.textContent.includes(t), [itemId, title], ms);
const fill = (h) => h.write(seed.slice(0, 50)).then(() => seed.length > 50 && h.write(seed.slice(50, 100)));

test('the same page opens at computer and phone width, and a change reaches both in under 2 s', async (h) => {
  await fill(h);
  const a = await open(h, await ownerLink(h));
  const b = await open(h, (await h.invite('Tal')).link, { width: 390 });
  const t = Date.now();
  await rename(h, 'Changed from outside');
  assert.ok(await shows(a, 'Changed from outside'));
  assert.ok(await shows(b, 'Changed from outside'));
  console.log(`  both in ${Date.now() - t} ms`);
  assert.ok(
    await a.until(() => /synced/i.test(document.querySelector('#sync').textContent), [], 5000),
    await a.run(sync),
  );
  assert.deepEqual([...a.errors, ...b.errors], []);
});

test('a copy that is put back reaches open screens, and changes after it too', async (h) => {
  await fill(h);
  const p = await open(h, await ownerLink(h));
  const copy = (await h.call(h.owner, '/api/copy')).json;
  await rename(h, 'After the backup');
  assert.ok(await shows(p, 'After the backup'));
  await h.call(h.owner, '/api/copy', 'POST', { ...copy, replace: true });
  assert.ok(
    await p.until(
      (id) => !document.querySelector(`#items [data-id="${id}"]`).textContent.includes('After the backup'),
      [itemId],
      8000,
    ),
  );
  await rename(h, 'After the restore');
  assert.ok(await shows(p, 'After the restore', 6000));
});

test('with sockets blocked, waiting requests carry the changes in under 2 s', async (h) => {
  await fill(h);
  const script =
    'window.WebSocket = class { constructor() { setTimeout(() => this.onclose && this.onclose({}), 0); } send() {} close() {} };';
  const p = await open(h, await ownerLink(h), { script });
  await home.sleep(3000); // two failed sockets, then it waits
  await rename(h, 'Without a socket');
  assert.ok(await shows(p, 'Without a socket'));
});

test(
  'a silent socket is opened again',
  async (h) => {
    await fill(h);
    const m = await home.middle(h.port);
    try {
      const p = await open(h, await ownerLink(h), { base: m.base });
      await home.sleep(1000);
      m.freeze();
      await rename(h, 'Behind a silent socket');
      assert.ok(await shows(p, 'Behind a silent socket', 45000));
    } finally {
      m.close();
    }
  },
  { timeout: 70000 },
);

test('a file goes up and shows, and a download gives a file', async (h) => {
  await fill(h);
  const p = await open(h, await ownerLink(h));
  const got = await p.run(async () => {
    const assets = await window.claude.use('assets');
    const png = Uint8Array.from(
      atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='),
      (c) => c.charCodeAt(0),
    );
    const up = await assets.upload(new Blob([png], { type: 'image/png' }), { type: 'image/png' });
    const image = new Image();
    image.src = '/_blob/' + up.id;
    await image.decode();
    const video = document.createElement('video');
    video.src = '/_blob/' + up.id;
    document.body.append(video);
    await new Promise((r) => setTimeout(r, 300));
    const made = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      made.push([this.download, this.href.slice(0, 5)]);
    };
    await (await window.claude.use('downloads')).save({ filename: 'a.txt', data: 'hello' });
    HTMLAnchorElement.prototype.click = click;
    return { width: image.naturalWidth, type: up.contentType, made, refused: window.__refused };
  });
  assert.equal(got.width, 1);
  assert.equal(got.type, 'image/png');
  assert.deepEqual(got.made, [['a.txt', 'blob:']]);
  assert.deepEqual(got.refused, []);
});

test('the page asks nothing of another address than an Artifact page does, and no policy refuses it', async (h) => {
  await fill(h);
  const p = await open(h, await ownerLink(h));
  const asked = [];
  await p.send('Network.enable');
  // the libraries of dragging and of the PDF are asked for; this computer reaches no network, so only the policy is tried
  await p.run(async () => {
    const libs = [
      'Sortable/1.15.2/Sortable.min.js',
      'html2canvas/1.4.1/html2canvas.min.js',
      'jspdf/4.2.1/jspdf.umd.min.js',
    ];
    for (const src of libs.map((l) => 'https://cdnjs.cloudflare.com/ajax/libs/' + l)) {
      const s = document.createElement('script');
      s.src = src;
      document.body.append(s);
      await new Promise((r) => (s.onload = s.onerror = r));
    }
  });
  const others = await p.run(() =>
    performance
      .getEntriesByType('resource')
      .map((e) => new URL(e.name).origin)
      .filter((o) => o !== location.origin),
  );
  asked.push(...others);
  assert.deepEqual(
    asked.filter((o) => !['https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com'].includes(o)),
    [],
  );
  assert.deepEqual(await p.run(() => window.__refused), []);
});

test(
  'a board of three years opens, and a change shows',
  async (h) => {
    const logs = seed.filter((o) => o.path.startsWith('log/'));
    const items = seed.filter((o) => o.path.startsWith('items/'));
    const docs = seed.filter((o) => !o.path.startsWith('log/')).map((o) => ({ path: o.path, data: o.data }));
    for (let i = 0; i < 1800; i++) {
      const o = items[i % items.length];
      const status = i % 30 ? 'closed' : o.data.status;
      docs.push({ path: 'items/x' + i, data: { ...o.data, num: 100 + i, status, archived: !!(i % 30) && i % 3 > 0 } });
    }
    for (let i = 0; i < 24000; i++) {
      docs.push({
        path: 'log/y' + i,
        data: { ...logs[i % logs.length].data, at: new Date(Date.UTC(2026, 11, 28) - i * 39e5).toISOString() },
      });
    }
    const r = await h.call(h.owner, '/api/copy', 'POST', { docs, replace: true });
    assert.equal(r.status, 200, r.text);
    const t = Date.now();
    const p = await open(h, await ownerLink(h), { width: 390 });
    console.log(`  opens in ${Date.now() - t} ms`);
    await rename(h, 'Three years');
    assert.ok(await shows(p, 'Three years', 15000));
  },
  { timeout: 120000 },
);

test('someone invited while the board is open: it offers to load again, and keeps the view and what was typed', async (h) => {
  await fill(h);
  const p = await open(h, await ownerLink(h));
  await p.click('#btn-create');
  await p.run(() => (document.querySelector('#f-title').value = 'half a title'));
  await h.invite('Noa');
  assert.ok(await p.until(() => !!document.querySelector('#home-new button'), [], 8000), 'nothing was offered');
  await p.click('#home-new button');
  assert.ok(
    await p.until(
      () => [...document.querySelectorAll('#f-owner option')].some((o) => o.textContent === 'Noa'),
      [],
      15000,
    ),
    'the new person is not offered',
  );
  assert.equal(await p.run(() => document.querySelector('#f-title').value), 'half a title');
  assert.equal(await p.run(() => !!document.querySelector('#createbox').hidden), false);
  assert.deepEqual(p.errors, []);
});

home.run(tests, process.argv[2], {}, () => browser && browser.close());
