// The board's own page on a real home, in Chrome: what two people see, over a socket and without one.
//   WORKERD=<program> node tests/test_home_page.js [part of a name]
const fs = require('fs');
const path = require('path');
/* global URLSearchParams */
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

// no tour over what the test clicks (on a home its key holds the board and the person, so it is closed as it appears), and
// the events that say a policy refused something
const SCRIPT = `new MutationObserver(() => document.querySelector('.tour-skip')?.click()).observe(document, { subtree: true, childList: true });
window.__refused = [];
document.addEventListener('securitypolicyviolation', (e) => window.__refused.push(e.violatedDirective + ' ' + e.blockedURI));`;

const sync = () => document.querySelector('#sync')?.textContent || '';

let browser; // a promise: tests that start together wait for the same one
function chrome(h) {
  if (!browser) {
    const file = path.join(h.folder, 'page.html');
    fs.writeFileSync(file, '"storagePrefix":"x"');
    browser = launch(file, {});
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
  // the tour opens a moment later and SCRIPT closes it: that click would also close a menu that the test has opened
  await p.until(
    () => Object.keys(localStorage).some((k) => k.endsWith('_tour')) && !document.querySelector('.tour-skip'),
    [],
    2000,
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

test(
  'the same page opens at computer and phone width, and a change reaches both in under 2 s',
  async (h) => {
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
  },
  { alone: true },
);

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

test(
  'with sockets blocked, waiting requests carry the changes in under 2 s',
  async (h) => {
    await fill(h);
    const script =
      'window.WebSocket = class { constructor() { setTimeout(() => this.onclose && this.onclose({}), 0); } send() {} close() {} };';
    const p = await open(h, await ownerLink(h), { script });
    await home.sleep(3000); // two failed sockets, then it waits
    await rename(h, 'Without a socket');
    assert.ok(await shows(p, 'Without a socket'));
  },
  { alone: true },
);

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

test('the page of people inside the board can be read in the dark and in the light', async (h) => {
  await fill(h);
  const p = await open(h, await ownerLink(h));
  for (const scheme of ['dark', 'light']) {
    await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    if (scheme === 'dark') {
      await p.click('#users-btn');
    }
    await p.until(
      () => !!document.querySelector('#lp-users iframe')?.contentDocument?.querySelector('#out'),
      [],
      10000,
    );
    // what is behind the text of the frame: the page's own ground, or what the board paints on the frame
    const seen = () =>
      p.run(() => {
        const frame = document.querySelector('#lp-users iframe');
        const style = (e) => frame.contentWindow.getComputedStyle(e);
        const own = style(frame.contentDocument.documentElement).backgroundColor;
        const ground = /, 0\)$/.test(own) ? getComputedStyle(frame).backgroundColor : own;
        const light = (c) => {
          const [r, g, b] = c
            .match(/[\d.]+/g)
            .slice(0, 3)
            .map((v) => (v / 255) ** 2.2);
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const [a, b] = [light(ground), light(style(frame.contentDocument.body).color)].sort((x, y) => y - x);
        return { ground, ratio: (a + 0.05) / (b + 0.05) };
      });
    const r = await seen();
    assert.ok(r.ratio >= 4.5, scheme + ' ' + JSON.stringify(r));
  }
});

test('the diagnostics of a home are copied, not sent: nobody there would receive them', async (h) => {
  await fill(h);
  const p = await open(h, await ownerLink(h));
  const r = await p.run(() => ({
    send: document.getElementById('diag-send').hidden,
    copy: document.getElementById('diag-copy').hidden,
  }));
  assert.deepEqual(r, { send: true, copy: false });
});

test('on a phone: an open question is answered, the answer changed twice, and two files attached', async (h) => {
  await fill(h);
  const p = await open(h, (await h.invite('Phone')).link, { width: 390 });
  const answer = async () => (await h.one('items/s4')).data;
  const saved = async (want) => {
    for (let i = 0; i < 50 && (await answer()).answer !== want; i++) {
      await home.sleep(100);
    }
    assert.equal((await answer()).answer, want);
  };
  await p.click('#tt-inbox');
  await p.type('#inb-s4', 'first answer');
  await p.click('.card.ask[data-id="s4"] .ask-acts button.primary');
  await saved('first answer');

  await p.click('#tt-items'); // an answered question leaves the list of open ones
  await p.click('#items [data-id="s4"] .fl-open');

  for (const text of ['second answer', 'third answer']) {
    await p.run((t) => {
      const field = document.getElementById('fl-e-ans-s4');
      field.focus();
      field.value = t;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      field.blur();
    }, text);
    await saved(text);
  }
  for (const [n, name] of ['one.png', 'two.pdf'].entries()) {
    // found and filled in one step: the window can be drawn again between two
    await p.run((called) => {
      const input = document.querySelector('#fl-back input[type=file]');
      const files = new DataTransfer();
      const isPicture = called.endsWith('png');
      // a real picture: a broken one is drawn, fails and is drawn again, and moves what is beside it
      const bytes = Uint8Array.from(
        atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg=='),
        (c) => c.charCodeAt(0),
      );
      files.items.add(
        new File([isPicture ? bytes : called], called, { type: isPicture ? 'image/png' : 'application/pdf' }),
      );
      input.files = files.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, name);
    const shown = (many) =>
      document.querySelectorAll('#fl-back .fwrap').length === many &&
      [...document.querySelectorAll('#fl-back .fwrap img')].every((image) => image.complete && image.naturalWidth);
    assert.ok(await p.until(shown, [n + 1], 8000), name + ' is shown in the window');
    for (let i = 0; i < 50 && ((await answer()).files || []).length <= n; i++) {
      await home.sleep(100);
    }
  }
  const got = await answer();
  assert.deepEqual(
    got.files.map((f) => f.name),
    ['one.png', 'two.pdf'],
  );
  assert.ok(got.answeredBy, 'the answer is signed');
  for (const f of got.files) {
    assert.equal((await h.call('', '/_blob/' + f.id)).status, 401);
  }
  // a file is deleted for good from the task window, after a yes
  const gone = got.files[1].id;
  const del = '#fl-back .fwrap:nth-child(2) .fdel';
  await p.click(del);
  await p.click('.cf-dlg button:not(.danger)');
  await home.sleep(500);
  assert.equal((await answer()).files.length, 2, 'a no deletes nothing');
  await p.click(del);
  await p.click('.cf-dlg button.danger');
  for (let i = 0; i < 50 && (await h.call(h.owner, '/_blob/' + gone)).status !== 404; i++) {
    await home.sleep(100);
  }
  assert.equal((await h.call(h.owner, '/_blob/' + gone)).status, 404);
  assert.equal((await answer()).files.length, 1);
  assert.deepEqual(await p.run(() => window.__refused), []);
});

test('people and agents, and the settings, are in the main frame at every width, and open inside the board', async (h) => {
  await fill(h);
  const link = await ownerLink(h);
  for (const width of [390, 1280]) {
    const p = await open(h, width === 390 ? link : await ownerLink(h), { width });
    for (const id of ['#users-btn', '#tt-set']) {
      assert.ok(await p.run((s) => document.querySelector(s).getClientRects().length, id), id + ' at ' + width);
    }
    if (width === 390) {
      await p.click('.tabs button'); // the other main tab: the two buttons stay
      assert.ok(await p.run(() => document.getElementById('users-btn').getClientRects().length));
    }
    await p.click('#users-btn');
    const inside = await p.until(
      () => !!document.querySelector('#lp-users iframe')?.contentDocument?.querySelector('#out'),
      [],
      10000,
    );
    assert.ok(inside, 'the page is inside the board at ' + width);
    assert.equal(await p.run(() => location.pathname), '/');
    assert.deepEqual(await p.run(() => window.__refused), []);
  }
});

test(
  'inviting: a link is warned about first and copies with a button; an email is not, and the list says which is which',
  async (h) => {
    await fill(h);
    const p = await open(h, await ownerLink(h));
    await p.run(() => (window.location.href = '/users'));
    assert.ok(await p.until(() => !!document.querySelector('#invite [name=email]'), [], 10000), 'the form has email');
    const invite = (name, email, yes) =>
      p.run(
        (n, e, y) => {
          window.__asked = [];
          window.confirm = (text) => (window.__asked.push(text), y);
          const f = document.getElementById('invite');
          f.elements.name.value = n;
          f.elements.email.value = e;
          f.querySelector('button.main').click();
        },
        name,
        email,
        yes,
      );
    const people = async () => (await h.call(h.owner, '/api/users')).json.map((x) => x.name);
    await invite('Lee', '', false);
    await home.sleep(500);
    const asked = await p.run(() => window.__asked.join());
    assert.ok(asked.includes('Lee') && asked.includes('7'), asked);
    assert.ok(!(await people()).includes('Lee'), 'a no makes nobody');
    await invite('Lee', '', true);
    assert.ok(await p.until(() => !!document.querySelector('#out .copy'), [], 5000));
    const link = await p.run(() => document.querySelector('#out code').textContent);
    assert.ok(link.includes('/join?code='), link);
    const label = await p.run(() => document.querySelector('#out .copy').textContent);
    await p.click('#out .copy');
    assert.ok(await p.until((w) => document.querySelector('#out .copy').textContent !== w, [label], 5000), 'copied');
    await invite('Mia', 'mia@example.com', false);
    assert.ok(await p.until(() => /mia@example\.com/.test(document.getElementById('out').textContent), [], 5000));
    assert.equal(await p.run(() => window.__asked.length), 0, 'nothing to warn about');
    await p.until(() => document.querySelectorAll('#list .mail').length === 1, [], 5000);
    const kinds = await p.run(() => [...document.querySelectorAll('#list .mail, #list .link')].map((e) => e.className));
    assert.equal(kinds.filter((k) => k.includes('mail')).length, 1);
    assert.ok(kinds.filter((k) => k.includes('link')).length >= 2, kinds.join());
  },
  { env: { MAILER: 'console', KIND: 'computer' } },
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

test('a language chosen on a home stays after "Load again"', async (h) => {
  await fill(h);
  const p = await open(h, await ownerLink(h));
  await p.click('#lang-btn');
  await p.click('#lang-menu [data-v="ar"]');
  assert.ok(await p.until(() => document.documentElement.lang === 'ar', [], 8000), 'Arabic did not come');
  await h.invite('Noa');
  assert.ok(await p.until(() => !!document.querySelector('#home-new button'), [], 8000), 'nothing was offered');
  await p.run(() => (window.before = true));
  await p.click('#home-new button');
  assert.ok(
    await p.until(() => !window.before && document.documentElement.lang === 'ar', [], 15000),
    'not Arabic after loading again',
  );
  assert.deepEqual(p.errors, []);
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
  // the names are there before the first data, and what was typed comes back with the data
  assert.ok(
    await p.until(() => document.querySelector('#f-title').value === 'half a title', [], 8000),
    'what was typed is gone',
  );
  assert.equal(await p.run(() => !!document.querySelector('#createbox').hidden), false);
  assert.deepEqual(p.errors, []);
});

const TEXT = JSON.parse(fs.readFileSync(path.join(home.SKILL, 'assets', 'lang', 'en.json'), 'utf8'));

const note = (p, text) =>
  p.run(
    (id, value) => {
      if (!document.getElementById('e-note-' + id)) {
        document.querySelector(`#items [data-id="${id}"] summary`).click();
      }
      const e = document.getElementById('e-note-' + id);
      e.value = value;
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
    },
    itemId,
    text,
  );
const inHome = async (h, text, ms = 60000) => {
  for (const end = Date.now() + ms; Date.now() < end; await home.sleep(500)) {
    if (String((await h.one(firstItem)).data.note).includes(text)) {
      return true;
    }
  }
  return false;
};
const line = (p) => p.run(() => document.querySelector('#home-state:not([hidden])')?.textContent || '');
const says = (p, text, ms = 2000) =>
  p.until((t) => (document.querySelector('#home-state:not([hidden])')?.textContent || '').includes(t), [text], ms);
const connected = (p) => p.run(() => document.querySelector('#sync').textContent.includes('synced'));
const tasks = (p) => p.run(() => document.querySelectorAll('#items .card.item').length);
const quiet = (p, ms = 20000) => p.until(() => !document.querySelector('#home-state:not([hidden])'), [], ms);
const gone = { timeout: 120000 };

// a board that is open through a middleman, for one test
async function through(h, fn, link) {
  await fill(h);
  const m = await home.middle(h.port);
  try {
    const p = await open(h, link ? await link() : await ownerLink(h), { base: m.base });
    assert.ok(await p.until(() => document.querySelector('#sync').textContent.includes('synced'), [], 8000));
    await fn(p, m);
    assert.deepEqual(p.errors, []);
  } finally {
    m.close();
  }
}

test(
  'gone: the address does not answer; it says so within 2 s, and an edit made then arrives',
  (h) =>
    through(h, async (p, m) => {
      m.down();
      assert.ok(await says(p, TEXT['net.lost']), await line(p));
      assert.ok(!(await connected(p)));
      await note(p, 'typed with no home');
      await home.sleep(3000);
      await m.up();
      assert.ok(await inHome(h, 'typed with no home'));
      assert.ok(await quiet(p));
      assert.ok(await p.until(() => document.querySelector('#sync').textContent.includes('synced'), [], 15000));
    }),
  gone,
);

test(
  'gone: something else answers in its place, and is never read as data',
  (h) =>
    through(h, async (p, m) => {
      const count = await tasks(p);
      m.answer(200, { 'Content-Type': 'application/json' }, '{"home":"x","seq":1,"reset":true,"docs":[]}');
      assert.ok(await says(p, TEXT['net.lost'], 5000), await line(p));
      await note(p, 'typed behind a sign-in page');
      await home.sleep(3000);
      assert.equal(await tasks(p), count);
      m.pass();
      assert.ok(await inHome(h, 'typed behind a sign-in page'));
    }),
  gone,
);

test(
  'gone: the home rests, and the line says until when in local time',
  (h) =>
    through(h, async (p, m) => {
      const until = new Date(Date.now() + 3600e3).toISOString();
      const headers = { 'Content-Type': 'application/json', 'x-board': 'unknown' };
      m.answer(503, headers, JSON.stringify({ code: 'resting', message: 'x', until }));
      const local = await p.run((t) => String(new Date(t).getMinutes()).padStart(2, '0'), until);
      assert.ok(await says(p, ':' + local, 8000), await line(p));
      await note(p, 'typed while it rests');
      await home.sleep(3000);
      m.pass();
      assert.ok(await inHome(h, 'typed while it rests'));
      assert.ok(await quiet(p));
    }),
  gone,
);

test(
  'gone: signed out keeps everything, asks for a new link, and sends after it',
  (h) =>
    through(h, async (p, m) => {
      const count = await tasks(p);
      await p.send('Network.clearBrowserCookies');
      m.down();
      await m.up();
      assert.ok(await says(p, TEXT['net.signed_out'], 10000), await line(p));
      await note(p, 'typed while signed out');
      await home.sleep(3000);
      assert.equal(await tasks(p), count);
      const link = (await ownerLink(h)).replace(h.base, m.base);
      const second = await (await chrome(h)).open({ url: link, ctx: p.ctx, script: SCRIPT, ready: 'button' });
      await second.click('button');
      await second.until(() => !!document.querySelector('#items'), [], 10000);
      await second.close();
      assert.ok(await inHome(h, 'typed while signed out'));
      assert.ok(await quiet(p));
    }),
  gone,
);

for (const [how, offline] of [
  ['while the page is open', false],
  ['while the page could not reach it', true],
]) {
  test(
    `gone: access removed ${how}: the tasks and what this browser kept go`,
    async (h) => {
      let tal;
      await through(
        h,
        async (p, m) => {
          const mine = `_${(await h.call(h.owner, '/api/home')).json.board}_${tal.id}_`;
          const kept = () => p.run((mark) => Object.keys(localStorage).filter((k) => k.includes(mark)).length, mine);
          await home.sleep(1500);
          if (offline) {
            m.down();
            await note(p, 'typed and never sent');
            await home.sleep(1000);
          }
          assert.ok((await kept()) > 0, 'nothing was kept to begin with');
          assert.equal((await h.call(h.owner, '/api/users', 'DELETE', { id: tal.id })).status, 200);
          if (offline) {
            await m.up();
          }
          assert.ok(
            await p.until(
              (title) => document.querySelector('h1')?.textContent === title,
              [TEXT['home.removed_title']],
              20000,
            ),
          );
          assert.equal(await tasks(p), 0);
          assert.equal(await kept(), 0);
        },
        async () => {
          tal = await h.invite('Tal');
          return tal.link;
        },
      );
    },
    gone,
  );
}

test(
  'gone: a copy was put back while the page was away: it starts over and keeps the unsent edit',
  (h) =>
    through(h, async (p, m) => {
      const copy = (await h.call(h.owner, '/api/copy')).json;
      await rename(h, 'Not in the copy');
      assert.ok(await shows(p, 'Not in the copy'));
      m.down();
      await note(p, 'typed before the copy came back');
      await h.call(h.owner, '/api/copy', 'POST', { ...copy, replace: true });
      await home.sleep(1000);
      await m.up();
      assert.ok(await inHome(h, 'typed before the copy came back'));
      assert.ok(!(await h.one(firstItem)).data.title.includes('Not in the copy'));
      assert.ok(!(await shows(p, 'Not in the copy', 500)));
    }),
  gone,
);

for (const [code, status] of [
  ['permission_denied', 403],
  ['too_large', 413],
]) {
  test(
    `gone: ${code} is said once and not sent again, and the text stays`,
    async (h) => {
      await fill(h);
      const script = `window.__sent = 0; window.__said = [];
        const real = window.fetch;
        window.fetch = (u, o) => {
          if (String(u).includes('/api/write') && o.body.includes('will be refused')) {
            window.__sent++;
            return Promise.resolve(new Response(JSON.stringify({ code: '${code}', message: 'x' }),
              { status: ${status}, headers: { 'x-board': 'unknown' } }));
          }
          return real(u, o);
        };
        new MutationObserver(() => {
          const t = document.querySelector('#toast:not([hidden])')?.textContent;
          if (t && t !== window.__said.at(-1)) window.__said.push(t);
        }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });`;
      const p = await open(h, await ownerLink(h), { script });
      await note(p, 'will be refused');
      await home.sleep(55000);
      const got = await p.run(() => ({ sent: window.__sent, said: window.__said }));
      assert.equal(got.sent, 1, JSON.stringify(got));
      assert.equal(
        got.said.filter((t) => t.includes(TEXT['net.' + (code === 'too_large' ? code : 'denied')])).length,
        1,
      );
      assert.equal(await p.run((id) => document.getElementById('e-note-' + id).value, itemId), 'will be refused');
      assert.ok(!String((await h.one(firstItem)).data.note).includes('will be refused'));
    },
    gone,
  );
}

// /users with a tool chosen; the answer reads what the page then offers
async function agentsPage(h) {
  await fill(h);
  const p = await open(h, (await h.invite('Tal')).link);
  await p.run(() => (window.location.href = '/users'));
  assert.ok(
    await p.until(() => !!document.querySelector('#agent-tool option'), [], 10000),
    'the list of tools is there',
  );
  const choose = (tool) =>
    p.run((t) => {
      const select = document.getElementById('agent-tool');
      select.value = t;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      const part = (id) => {
        const box = document.getElementById(id);
        return box && !box.hidden
          ? { text: box.innerText, codes: [...box.querySelectorAll('code')].map((c) => c.textContent) }
          : null;
      };
      const link = document.querySelector('#agent-sign-in a');
      return {
        signIn: part('agent-sign-in'),
        key: part('agent-key'),
        rules: part('agent-rules'),
        link: link && link.href,
      };
    }, tool);
  return { p, choose };
}

test('my agents: a line is copied also where the browser gives no clipboard', async (h) => {
  const { p, choose } = await agentsPage(h);
  await choose('codex');
  await p.run(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }));
  await p.click('#agent-sign-in button');
  assert.ok(
    await p.until(() => document.querySelector('#agent-sign-in button').textContent === 'Copied', [], 5000),
    await p.run(() => document.querySelector('#agent-sign-in button').textContent),
  );
  assert.deepEqual(p.errors, []);
});

test('my agents: the tools in their order, and signing in first, without a key', async (h) => {
  const { p, choose } = await agentsPage(h);
  const options = await p.run(() => [...document.querySelectorAll('#agent-tool option')].map((o) => o.textContent));
  assert.deepEqual(options, [
    'Cursor (Grok Build)',
    'Codex',
    'Claude Code',
    'Claude (web, desktop, phone)',
    'ChatGPT',
    'Another tool with MCP',
    'A shell',
  ]);
  const url = h.base + '/mcp';
  const name = 'board-' + CONFIG.project.symbol.toLowerCase();
  const cursor = await choose('cursor');
  assert.deepEqual(JSON.parse(cursor.signIn.codes[0]), { mcpServers: { [name]: { url } } });
  assert.match(cursor.signIn.text, /\.cursor\/mcp\.json/);
  assert.match(cursor.signIn.text, /\u2066\.cursor\/mcp\.json\u2069/, 'the path keeps its order in Hebrew too');
  assert.match(cursor.signIn.text, /cursor\.com\/agents/);
  const link = new URL(cursor.link);
  assert.equal(link.protocol + '//' + link.host + link.pathname, 'cursor://anysphere.cursor-deeplink/mcp/install');
  assert.equal(link.searchParams.get('name'), name);
  assert.deepEqual(JSON.parse(atob(link.searchParams.get('config'))), { url });
  assert.deepEqual((await choose('codex')).signIn.codes, [`codex mcp add ${name} --url ${url}`]);
  const code = await choose('claude');
  assert.deepEqual(code.signIn.codes, [`claude mcp add --transport http ${name} ${url}`]);
  assert.match(code.signIn.text, /type \u2066\/mcp\u2069/);
  assert.match(code.rules.text, /CLAUDE\.md/);
  assert.match(code.rules.text, /@AGENTS\.md/);
  for (const [tool, words] of [
    ['claude_app', [/Customize, Connectors, Add custom connector/, /owner/]],
    ['chatgpt', [/Plugins, Add custom MCP server/, /Business, Enterprise and Edu/, /Codex/]],
  ]) {
    const r = await choose(tool);
    assert.deepEqual(r.signIn.codes, [url]);
    words.forEach((w) => assert.match(r.signIn.text, w));
    assert.match(r.signIn.text, /needs an address on the internet/, 'this home is at 127.0.0.1');
    assert.equal(r.key, null, tool + ' has no way with a key here');
    assert.match(r.rules.text, /instructions of a project/);
  }
  const other = await choose('other');
  assert.deepEqual(other.signIn.codes, [url]);
  assert.match(other.rules.text, /AGENTS\.md/);
  assert.doesNotMatch(other.signIn.text, /needs an address on the internet/);
  assert.equal((await choose('shell')).signIn, null);
  const mine = await p.run(() => fetch('/api/users?mine=1').then((r) => r.json()));
  assert.deepEqual(mine, [], 'no key was made');
  assert.deepEqual(p.errors, []);
});

test('my agents: a key, a variable of its own, how to set it, the lines, and removing it', async (h) => {
  const { p, choose } = await agentsPage(h);
  const make = async (tool) => {
    await choose(tool);
    const n = await p.run(() => document.querySelectorAll('#agents li').length);
    await p.run((t) => {
      const form = document.getElementById('agent');
      form.elements.name.value = 'My ' + t;
      form.requestSubmit();
    }, tool);
    assert.ok(await p.until((k) => document.querySelectorAll('#agents li').length === k, [n + 1], 10000), 'listed');
    return p.run(() => [...document.querySelectorAll('#agent-out code')].map((c) => c.textContent));
  };
  const url = h.base + '/mcp';
  const symbol = CONFIG.project.symbol;
  const name = 'board-' + symbol.toLowerCase();
  const seen = [];
  for (const [tool, variable, expected] of [
    ['cursor', 'CURSOR', '"Authorization": "Bearer ${env:%}"'],
    ['codex', 'CODEX', `codex mcp add ${name} --url ${url} --bearer-token-env-var %`],
    ['claude', 'CLAUDE_CODE', `claude mcp add --transport http ${name} ${url} --header 'Authorization: Bearer \${%}'`],
    ['other', 'MCP', 'Authorization: Bearer <%>'],
    ['shell', 'SHELL', `curl.exe -s -H "Authorization: Bearer $env:%" ${h.base}/api/guide`],
    ['cursor', 'CURSOR_2', '"Authorization": "Bearer ${env:%}"'],
  ]) {
    const codes = await make(tool);
    const v = `BOARD_${symbol}_${variable}`;
    seen.push(v);
    assert.match(codes[0], /^brd_/);
    assert.ok(
      codes.some((c) => c.includes(expected.replaceAll('%', v))),
      v + '\n' + codes.slice(1).join('\n'),
    );
    assert.ok(
      codes.some((c) => c.includes('Read-Host') && c.includes(`'${v}'`)),
      'PowerShell',
    );
    assert.ok(codes.includes(`read -rs ${v} && export ${v}`), 'bash');
    assert.ok(
      codes.slice(1).every((c) => !c.includes(codes[0])),
      'the key stands in no command',
    );
    assert.equal(codes.includes('codex app-server daemon restart'), tool === 'codex');
    const guide = await h.call(codes[0], '/api/guide');
    assert.ok(guide.text.includes(`"Authorization: Bearer $${v}"`), 'the guide in bash');
    assert.ok(guide.text.includes(`"Authorization: Bearer $env:${v}"`), 'the guide in PowerShell');
  }
  assert.equal(new Set(seen).size, seen.length);
  assert.ok(seen.every((v) => !/_(KEY|TOKEN|SECRET)$/.test(v)));
  const last = await p.run(() => document.querySelector('#agent-out code').textContent);
  await p.run(() => {
    window.confirm = () => true;
    [...document.querySelectorAll('#agents button')].pop().click();
  });
  assert.ok(await p.until(() => document.querySelectorAll('#agents li').length === 5, [], 10000), 'removed');
  assert.equal((await h.call(last, '/api/tasks')).status, 401);
  assert.deepEqual(p.errors, []);
});

test('oauth in a real browser: the button on the consent page arrives at the address of the client', async (h) => {
  await fill(h);
  const seen = [];
  const client = require('node:http').createServer((q, r) => {
    seen.push(q.url);
    r.end('<button>done</button>');
  });
  await new Promise((r) => client.listen(0, '127.0.0.1', r));
  try {
    const back = `http://127.0.0.1:${client.address().port}/callback`;
    const made = await h.call('', '/oauth/register', 'POST', { client_name: 'ChatGPT', redirect_uris: [back] });
    const p = await open(h, await ownerLink(h));
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: made.json.client_id,
      redirect_uri: back,
      code_challenge: 'c'.repeat(43),
      code_challenge_method: 'S256',
      state: 'st',
    });
    await p.run((to) => (window.location.href = to), '/oauth/authorize?' + query);
    assert.ok(await p.until(() => !!document.querySelector('form button'), [], 10000), 'the consent page');
    await p.click('form button');
    assert.ok(await p.until(() => document.body.textContent === 'done', [], 10000), 'arrived: ' + p.errors.join());
    assert.match(seen[0], /^\/callback\?code=.+&state=st&iss=/);
  } finally {
    client.closeAllConnections();
    client.close();
  }
});

// a comparison of a copy on the screen, with the first task's title and one line chosen. The first write of the restore
// waits in the page until __go
async function heldRestore(h, missing) {
  await fill(h);
  const p = await open(h, await ownerLink(h));
  await p.click('#tt-tools');
  await p.click('#bk2-now');
  assert.ok(await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1, [], 10000), 'a copy');
  await h.write([
    missing ? { op: 'delete', path: firstItem } : { op: 'update', path: firstItem, data: { title: 'later' } },
  ]);
  await home.sleep(1000);
  await p.click('#bk2-list .bk-row button');
  assert.ok(await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 1, [], 10000), 'one line');
  await p.click('#bk2-all');
  await p.run((path2) => {
    const real = window.fetch;
    window.fetch = async (url, options) => {
      if (url === '/api/write' && !window.__held && options.body.includes(`"${path2}"`)) {
        window.__held = options.body;
        await new Promise((r) => (window.__go = r));
      }
      return real(url, options);
    };
  }, firstItem);
  await p.click('#bk2-diff .danger.solid');
  await p.click('.cf-dlg .danger.solid');
  assert.ok(await p.until(() => !!window.__go, [], 15000), 'the write is on its way');
  return p;
}
const said = (p) => p.run(() => document.getElementById('bk2-msg').textContent);
const saidNow = (p, key) =>
  p.until(
    (t) => document.getElementById('bk2-msg').textContent.includes(t),
    [TEXT[key].split('}').pop().trim()],
    15000,
  );

test('restore: a teammate changes the same field between the read and the write; theirs stays', async (h) => {
  const p = await heldRestore(h);
  await rename(h, 'theirs');
  await p.run(() => window.__go());
  assert.ok(await saidNow(p, 'restore.changed'), await said(p));
  assert.equal((await h.one(firstItem)).data.title, 'theirs');
});

test('restore: a teammate brings the missing task back between the read and the write; theirs stays', async (h) => {
  const p = await heldRestore(h, true);
  await h.write([{ op: 'set', path: firstItem, data: { ...data.items[itemId], title: 'theirs' } }]);
  await p.run(() => window.__go());
  assert.ok(await saidNow(p, 'restore.changed'), await said(p));
  assert.equal((await h.one(firstItem)).data.title, 'theirs');
});

test('restore: a teammate changes another field in that moment; both stay', async (h) => {
  const p = await heldRestore(h);
  await h.write([{ op: 'update', path: firstItem, data: { note: 'theirs' } }]);
  await p.run(() => window.__go());
  assert.ok(await p.until(() => !document.querySelector('#bk2-diff .bk-d'), [], 15000), await said(p));
  const now = (await h.one(firstItem)).data;
  assert.deepEqual([now.title, now.note], [data.items[itemId].title, 'theirs']);
});

const pages = Number(process.env.HOME_PAGES) || 8;
home.run(tests, process.argv[2], { pages }, async () => browser && (await browser).close());
