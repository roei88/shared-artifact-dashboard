// The board in every language that is fully translated, with the button that changes the language, and in a made-up left-to-right one ("xx", each text is its own key), which shows that nothing depends on the wording.
//   node tests/test_lang_on_page.js            (PYTHON=<command> if python is not "py" on Windows / "python3" elsewhere)
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { fileURLToPath } = require('url');
const { spawnSync } = require('child_process');
const source = path.join(__dirname, '../plugin/skills/shared-artifact-dashboard');
const { launch, loadData, sleep } = require(path.join(source, 'scripts/board_browser.js'));
const py = process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-lang-'));
const f = (n) => path.join(dir, n);
const json = (n, v) => (fs.writeFileSync(f(n), JSON.stringify(v)), f(n));
const read = (n) => JSON.parse(fs.readFileSync(n, 'utf8'));
for (const d of ['scripts', 'assets']) {
  fs.cpSync(path.join(source, d), f(d), { recursive: true });
}
const python = (...a) => {
  const r = spawnSync(py, a, { encoding: 'utf8' });
  if (r.error) {
    console.error(py + ' could not be run: install Python 3.9 or newer, or set PYTHON=<its command>');
    process.exit(1);
  }
  if (r.status !== 0) {
    throw new Error(a[0] + ': ' + r.stdout + r.stderr);
  }
  return r.stdout;
};
const languages = read(f('assets/languages.json'));
const whole = Object.keys(languages); // the build refuses a language that is not whole
fs.writeFileSync(
  f('assets/languages.json'),
  JSON.stringify({ ...languages, xx: { name: 'xx', dir: 'ltr', forms: {} } }),
);
const texts = Object.fromEntries(Object.entries(read(f('assets/lang/he.json'))).filter(([, v]) => v));
const fixed = { 'format.date': '{y}-{m}-{d}', 'format.time': '{y}-{m}-{d} {h}:{min}' };
json(
  'assets/lang/xx.json',
  Object.fromEntries(
    Object.entries(texts).map(([k, v]) => [k, fixed[k] || [k, ...new Set(v.match(/\{\w+\}/g))].join(' ')]),
  ),
);

const NOBODY = '\u05dc\u05d0 \u05e6\u05d5\u05d9\u05df'; // what a Hebrew board saved when nobody was named
const data = loadData(path.join(source, 'assets/sample-data'));
Object.assign(data.items.s1, {
  createdBy: NOBODY,
  where: 'src/a.py:7',
  desc: '123',
  files: ['a', 'b', 'c'].map((c) => ({ id: c.repeat(32), name: c + '.png', type: 'image/png' })),
});
Object.assign(data.items.s4, {
  status: 'closed',
  answer: 'yes',
  answeredBy: NOBODY,
  answeredAt: '2026-01-11T09:00:00Z',
});
data.log.old = {
  at: '2026-01-10T09:00:00Z',
  who: NOBODY,
  by: '',
  col: 'items',
  itemId: 's1',
  key: 'PRJ-1',
  title: 'x',
  action: 'old',
  details: '',
};
const change = {
  status: 'wont',
  type: 'bug',
  release: '0.9',
  sev: 1,
  owner: 'none',
  due: '2026-12-25',
  reporters: 3,
  labels: ['a', 'b'],
  branch: 'fix/x #7',
  title: 'New title '.repeat(9).trim(),
  archived: true,
};
process.exitCode = 1; // until the last line says otherwise: Node ends quietly, with 0, when nothing is left to wait for
let fails = 0;
const ok = (c, m) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m);
  if (!c) {
    fails++;
  }
};

// a board built in English and turned to Hebrew by the viewer reads word for word like the same board built in Hebrew
async function turned() {
  const example = read(f('assets/board.config.example.json'));
  const seen = [];
  delete example.packages;
  delete example.sources; // left to the defaults, which turn with the language
  for (const lang of ['en', 'he']) {
    const page = f('turned-' + lang + '/board.html');
    python(f('scripts/build_board.py'), json('turned-' + lang + '.json', { ...example, lang }), page);
    const b = await launch(page, data);
    try {
      const p = await b.open({});
      const there = () => document.querySelectorAll('#items .card.item').length;
      await p.until(there);
      if (lang === 'en') {
        await p.click('#tt-set');
        await p.click('#set-lang [data-v="he"]');
        await p.until(
          () => document.documentElement.lang === 'he' && document.querySelectorAll('#items .card.item').length,
        );
      }
      await p.click('#tt-tools');
      await sleep(300);
      await p.click('#tt-items');
      await p.click('#relpanel .vb-pick');
      seen.push(
        await p.run(() => {
          const out = [];
          document.querySelectorAll('.page *, .vb-menu *').forEach((e) => {
            if (e.closest('#diag,#set-lang,#bk2-list,#bk2-sum,#sync')) {
              return;
            }
            for (const n of e.childNodes) {
              if (n.nodeType === 3 && n.data.trim()) {
                out.push(n.data.trim());
              }
            }
            for (const a of ['title', 'aria-label', 'placeholder', 'alt']) {
              if (e.getAttribute(a)) {
                out.push(a + '=' + e.getAttribute(a));
              }
            }
          });
          return out;
        }),
      );
      ok(!p.errors.length, 'turned ' + lang + ': no page errors ' + (p.errors[0] || ''));
      await p.close();
    } finally {
      await b.close();
    }
  }
  const [a, z] = seen;
  const bad = a.findIndex((x, i) => x !== z[i]);
  ok(
    a.length > 200 && a.length === z.length && bad < 0,
    `turned: ${a.length} texts, the same as in a board built in Hebrew ${bad < 0 ? '' : JSON.stringify([a[bad], z[bad]])}`,
  );
}

// a wide screen and a phone: nothing scrolls sideways, and no button of the toolbar or of the tabs is cut
async function fits(b, lang) {
  for (const width of [1860, 1700, 1280, 390]) {
    const p = await b.open({ width, height: 800 });
    await p.until(() => document.querySelectorAll('#items .card.item').length);
    const r = await p.run(() => ({
      over: document.documentElement.scrollWidth - window.innerWidth,
      cut: [
        ...document.querySelectorAll('#btn-create, #tt-items, #tt-set, #tt-log, #lang-btn, .tabs button, .brandblk h1'),
      ]
        .filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.id || e.textContent.trim()),
    }));
    ok(r.over <= 0 && !r.cut.length, `${lang}: fits at ${width} (over ${r.over}, cut ${r.cut.join()})`);
    await p.close();
  }
}
// with the settings, a task and the form open, nothing on the page reads as an English text of the board
async function noEnglish(b, lang, t, config) {
  const en = read(f('assets/lang/en.json'));
  const own = new Set(Object.values(t));
  const given = fs.readFileSync(config, 'utf8') + JSON.stringify(data);
  const english = Object.entries(en)
    .filter(([k, v]) => t[k] !== v && !own.has(v) && /[a-z]{3}/i.test(v) && !given.includes(v))
    .map(([, v]) => v);
  const p = await b.open({});
  await p.until(() => document.querySelectorAll('#items .card.item').length);
  const seen = [];
  const look = async () => {
    seen.push(
      ...(await p.run(() => {
        const out = [];
        document.querySelectorAll('body *:not(script):not(style)').forEach((e) => {
          if (!e.getClientRects().length) {
            return;
          }
          for (const n of e.childNodes) {
            if (n.nodeType === 3 && n.data.trim()) {
              out.push(n.data.trim());
            }
          }
          for (const a of ['title', 'aria-label', 'placeholder']) {
            if (e.getAttribute(a)) {
              out.push(e.getAttribute(a).trim());
            }
          }
        });
        return out;
      })),
    );
  };
  for (const id of ['#items [data-id="s1"] .fl-open', '#btn-create', '#tt-set']) {
    await p.click(id);
    await sleep(300);
    await look();
    await p.key('Escape', 27);
    await sleep(200);
  }
  const left = [...new Set(seen.filter((s) => english.includes(s)))];
  ok(seen.length > 100 && !left.length, `${lang}: no English on the page (${seen.length} seen) ${left.join(' | ')}`);
  await p.close();
}
async function check(lang) {
  const t = read(f(`assets/lang/${lang}.json`));
  const direction = (languages[lang] || { dir: 'ltr' }).dir;
  const rtl = direction === 'rtl';
  const config = json(lang + '.config.json', {
    ...read(f(`assets/board.config.example${lang === 'he' ? '.he' : ''}.json`)),
    lang,
  });
  const page = f(lang + '/board.html');
  python(f('scripts/build_board.py'), config, page);
  const b = await launch(page, data);
  try {
    let p = await b.open({});
    await p.until(() => document.querySelectorAll('#items .card.item').length);
    const r = await p.run(() => ({
      dir: getComputedStyle(document.body).direction,
      lang: document.documentElement.lang,
    }));
    ok(r.dir === direction && r.lang === lang, `${lang}: direction ${r.dir}, language ${r.lang}`);

    await p.click('#relpanel .vb-pick');
    const m = await p.run(() => {
      const e = (s) => {
        const rect = document.querySelector(s).getBoundingClientRect();
        return [Math.round(rect.left), Math.round(rect.right)];
      };
      return [e('#relpanel .vb-pick'), e('#vb-menu')];
    });
    ok(
      Math.abs(m[0][rtl ? 1 : 0] - m[1][rtl ? 1 : 0]) <= 1,
      `${lang}: the versions menu starts where its button starts (${JSON.stringify(m)})`,
    );
    await p.key('Escape', 27);

    await p.click('#items [data-id="s1"] summary');
    const card = await p.run(() => {
      const c = document.querySelector('#items [data-id="s1"]');
      const d = [...c.querySelectorAll('.ci-grid dd')].find((x) => x.textContent === 'src/a.py:7');
      return { text: c.textContent, where: d && d.dir, digits: (c.querySelector('.bidi-line') || {}).dir };
    });
    await p.click('#tt-log');
    const log = await p.run(() => document.body.innerText);
    ok(
      (lang === 'he' || !(card.text + log).includes(NOBODY)) &&
        card.where === 'ltr' &&
        !card.text.includes(t['card.opened_by'].replace('{name}', NOBODY)),
      `${lang}: "nobody was named" is not shown as a name; a file path reads left to right`,
    );
    ok(card.digits === direction, `${lang}: a line without letters follows the page (${card.digits})`);
    await p.close();

    p = await b.open({});
    await p.until(() => document.querySelectorAll('#items .card.item').length);
    await p.click('#items [data-id="s1"] .fl-open');
    await sleep(200);
    await p.run(() => document.querySelector('#fl-back .fimg').click());
    await sleep(150);
    const at = () => p.run(() => document.querySelector('.lb-cnt').textContent);
    const n = (i) => t['viewer.count'].replace('{i}', i).replace('{n}', 3);
    const seen = [await at()];
    await p.key('ArrowLeft', 37);
    seen.push(await at());
    await p.key('ArrowRight', 39);
    await p.key('ArrowRight', 39);
    seen.push(await at());
    ok(
      seen.join() === [n(1), n(rtl ? 2 : 3), n(rtl ? 3 : 2)].join(),
      `${lang}: the arrow keys follow the direction of the page (${seen.join(', ')})`,
    );
    ok(!p.errors.length, `${lang}: no page errors ${p.errors[0] || ''}`);
    await p.close();

    // the same change made by hand on the page and by board_write.py must read the same in the log
    p = await b.open({});
    await p.until(() => document.querySelectorAll('#items .card.item').length);
    await p.click('#items [data-id="s2"] .fl-open');
    await sleep(200);
    const count = () => p.run(() => window.__m.writes.filter((w) => w[1] === 'log').length);
    for (const [k, id] of [
      ['status'],
      ['type'],
      ['release'],
      ['sev'],
      ['owner'],
      ['due'],
      ['reporters', 'rep'],
      ['labels', 'lbl'],
      ['branch', 'br'],
      ['title'],
    ]) {
      const was = await count();
      await p.run(
        (field, v) => {
          const e = document.getElementById(field);
          e.focus();
          e.value = v;
          e.dispatchEvent(new Event('input', { bubbles: true }));
          e.dispatchEvent(new Event('change', { bubbles: true }));
          e.blur();
        },
        `fl-e-${id || k}-s2`,
        String(change[k]),
      );
      if (!(await p.until((earlier) => window.__m.writes.filter((w) => w[1] === 'log').length > earlier, [was]))) {
        throw new Error('the page did not write ' + k);
      }
    }
    const [byHand, action] = await p.run(() => {
      const l = window.__m.writes.filter((w) => w[1] === 'log').map((w) => w[3]);
      return [l.map((x) => x.details), l[0].action];
    });
    const dump = (c) => {
      const to = f(lang + '-' + c);
      fs.writeFileSync(
        to,
        Object.entries(data[c])
          .map(([id, d]) => JSON.stringify({ id, data: d, version: 1, updatedAt: '' }))
          .join('\n'),
      );
      return to;
    };
    const request = json(lang + '-request.json', { changes: [{ key: 'PRJ-2', set: change }] });
    python(
      f('scripts/board_write.py'),
      'plan',
      '--config',
      config,
      '--request',
      request,
      '--items',
      dump('items'),
      '--log',
      dump('log'),
      '--releases',
      dump('releases'),
      '--out',
      f(lang + '-plan.json'),
      '--allow-archive',
    );
    const e = read(f(lang + '-plan.json')).ops[1].data;
    const sep = ' \u00b7 ';
    const script = e.details.split(sep);
    const archived = script.pop();
    ok(
      script.length === 10 && script.join('\n') === byHand.join('\n') && e.action === action,
      `${lang}: the script and the page write the same log text` +
        (script.join() === byHand.join() ? '' : '\n  page:   ' + byHand.join(sep) + '\n  script: ' + script.join(sep)),
    );
    ok(
      archived ===
        t['log.change']
          .replace('{field}', t['field.archived'])
          .replace('{old}', t['common.no'])
          .replace('{new}', t['common.yes']),
      `${lang}: archiving, in the script's log: ${archived}`,
    );
    await p.close();
    await fits(b, lang);
    if (lang !== 'en') {
      await noEnglish(b, lang, t, config);
    }
  } finally {
    await b.close();
  }
}
// all languages offered: the button in sight, the menu inside the screen, the direction of the chosen language, English where a translation waits, and the forms of a count
// after a change of language the page is drawn again: what is not there then is named
// a language that is not in the page comes from lang/<code>.js
async function files() {
  const example = read(f('assets/board.config.example.json'));
  const built = (name, more, src) => {
    fs.mkdirSync(f(name), { recursive: true });
    const page = path.join(f(name), 'board.html');
    python(f('scripts/build_board.py'), json(name + '/config.json', { ...example, ...more }), page, ...(src || []));
    return page;
  };
  const cards = () => document.querySelectorAll('#items .card.item').length;
  const asked = () =>
    performance
      .getEntriesByType('resource')
      .map((e) => e.name)
      .filter((n) => n.includes('/lang/'))
      .map((n) => n.split('/').pop());
  const state = (p) =>
    p.run(() => ({
      lang: document.documentElement.lang,
      stored: localStorage.getItem('main_lang'),
      kept: JSON.parse(localStorage.getItem('main_texts') || 'null'),
      toast: document.body.innerText.includes('Could not load this language'),
      title: document.getElementById('f-title').value,
    }));
  const choose = async (p, code) => {
    await p.click('#lang-btn');
    await p.click(`#lang-menu [data-v="${code}"]`);
  };
  const reload = async (p) => {
    await p.send('Page.reload');
    await sleep(700);
    await p.until(cards);
  };
  const turnsTo = (p, code) => p.until((c) => document.documentElement.lang === c, [code]);
  const withBrowser = async (page, fn) => {
    const b = await launch(page, data);
    // over HTTP, as a board is served: from a file, Chrome on Linux may not show after a reload what was saved just before it
    const root = path.dirname(fileURLToPath(b.url));
    const server = http.createServer((req, res) => {
      const file = path.join(root, path.normalize(req.url.split('?')[0]));
      if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
      res.end(fs.readFileSync(file));
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    try {
      const p = await b.open({
        url: `http://127.0.0.1:${server.address().port}/${path.basename(fileURLToPath(b.url))}`,
      });
      await p.until(cards);
      await fn(p);
      ok(!p.errors.length, 'files: no page errors ' + (p.errors[0] || ''));
    } finally {
      server.closeAllConnections();
      server.close();
      await b.close();
    }
  };
  const page = built('files', {});
  await withBrowser(page, async (p) => {
    const first = await p.run(asked);
    await p.click('#lang-btn');
    const n = await p.run(() => document.getElementById('lang-menu').children.length);
    await p.key('Escape', 27);
    ok(
      !first.length && n === whole.length + 1,
      `files: the English board asks for no file and offers every language and xx (${first}, ${n})`,
    );
    await p.run(() => {
      const field = document.getElementById('f-title');
      field.value = 'half written';
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await choose(p, 'fr');
    await turnsTo(p, 'fr');
    await sleep(500);
    const fr = await state(p);
    ok(fr.lang === 'fr' && fr.kept.code === 'fr', 'files: French is loaded and kept');
    ok(fr.title === 'half written', 'files: a half-written task comes along ' + JSON.stringify(fr.title));
    await reload(p);
    const again = await p.run(asked);
    ok((await state(p)).lang === 'fr' && !again.length, 'files: French at once after a reload ' + again);
    // a viewer of an older version chose a language and has no texts
    await p.run(() => (localStorage.setItem('main_lang', 'he'), localStorage.removeItem('main_texts')));
    await reload(p);
    ok(await turnsTo(p, 'he'), 'files: a stored language without texts turns the page by itself');
    // texts of an older version are replaced
    await sleep(500);
    await p.run(() => {
      const kept = JSON.parse(localStorage.getItem('main_texts'));
      localStorage.setItem('main_texts', JSON.stringify({ ...kept, version: 'old' }));
    });
    await reload(p);
    await sleep(1000);
    const fresh = await state(p);
    ok(fresh.lang === 'he' && fresh.kept.version !== 'old', 'files: older texts are replaced ' + fresh.kept.version);
  });
  const gone = built('gone', {});
  fs.rmSync(path.join(f('gone'), 'lang', 'fr.js'));
  await withBrowser(gone, async (p) => {
    await choose(p, 'fr');
    await sleep(700);
    const r = await state(p);
    ok(r.lang === 'en' && r.toast && !r.stored, 'files: a missing file is said, nothing changes ' + JSON.stringify(r));
  });
  const other = built('other', {});
  const he = path.join(f('other'), 'lang', 'he.js');
  fs.writeFileSync(he, fs.readFileSync(he, 'utf8').replace(/^(BOARD_LANGUAGE\(\["he",")\w+/, '$1another'));
  await withBrowser(other, async (p) => {
    await choose(p, 'he');
    await turnsTo(p, 'he');
    await sleep(500);
    await p.run(() => (window.stayed = true));
    await reload(p);
    await sleep(1000);
    await p.run(() => (window.stayed = true));
    await sleep(1000);
    ok(
      (await p.run(() => window.stayed === true)) && (await state(p)).lang === 'he',
      'files: a file of another version than the page: no reload after reload',
    );
  });
  await withBrowser(page, async (p) => {
    await p.send('Page.addScriptToEvaluateOnNewDocument', {
      source: "Storage.prototype.setItem = () => { throw new Error('full'); };",
    });
    await reload(p);
    await choose(p, 'fr');
    ok(await turnsTo(p, 'fr'), 'files: a browser that stores nothing shows French for this visit');
    await p.run(() => (window.stayed = true));
    await sleep(1000);
    ok(await p.run(() => window.stayed === true), 'files: and nothing goes round in circles');
  });
  // a replaced text and a new one from the board's own folder, in the loaded language
  fs.cpSync(f('assets/src'), f('src'), { recursive: true });
  const html = f('src/page.html');
  fs.writeFileSync(
    html,
    fs.readFileSync(html, 'utf8').replace('<main ', '<span id="own-x" hidden>{{t:own.x}}</span><main '),
  );
  fs.mkdirSync(f('own/texts'), { recursive: true });
  json('own/texts/en.json', { 'own.x': 'extra' });
  json('own/texts/fr.json', { 'own.x': 'en plus', 'settings.lang': 'Parler' });
  for (const c of whole.filter((k) => k !== 'en' && k !== 'fr')) {
    json(`own/texts/${c}.json`, { 'own.x': 'extra ' + c });
  }
  await withBrowser(built('own', { texts: 'texts', languages: whole }, ['--src', f('src')]), async (p) => {
    await choose(p, 'fr');
    await turnsTo(p, 'fr');
    const r = await p.run(() => [
      document.getElementById('own-x').textContent,
      document.getElementById('lang-btn').title,
    ]);
    ok(r[0] === 'en plus' && r[1].startsWith('Parler'), "files: the board's own texts " + JSON.stringify(r));
  });
}

async function drawnIn(p, code, selector) {
  const done = await p.until(
    (c, sel) =>
      document.documentElement.lang === c &&
      document.querySelectorAll('#items .card.item').length &&
      !!document.querySelector(sel),
    [code, selector],
  );
  if (!done) {
    const r = await p.run(
      (sel) => ({
        lang: document.documentElement.lang,
        cards: document.querySelectorAll('#items .card.item').length,
        there: !!document.querySelector(sel),
      }),
      selector,
    );
    throw new Error(
      `${code}: the page is in ${r.lang}, ${r.cards} cards, ${selector} ${r.there ? 'is there' : 'is missing'}`,
    );
  }
}
async function control() {
  const all = Object.keys(languages);
  const ar = read(f('assets/lang/ar.json'));
  const page = f('all/board.html');
  const ready = () => document.querySelectorAll('#items .card.item').length;
  python(
    f('scripts/build_board.py'),
    json('all.json', { ...read(f('assets/board.config.example.json')), languages: all }),
    page,
  );
  const some = (n) => ({
    ...data,
    items: Object.fromEntries(
      Array.from({ length: n }, (_, i) => [
        'k' + i,
        {
          ...data.items.s2,
          num: i + 1,
          title: '\u043f\u0440\u0438\u0432\u0435\u0442',
          desc: '\u043f\u0440\u0438\u0432\u0435\u0442',
        },
      ]),
    ),
  });
  const b = await launch(page, data);
  try {
    for (const width of [1920, 1280, 820, 390, 320]) {
      const p = await b.open({ width, height: 800 });
      await p.until(ready);
      await p.click('#lang-btn');
      const r = await p.run(() => {
        const box = (e) => {
          const rect = e.getBoundingClientRect();
          return [rect.left, rect.top, rect.right, rect.bottom].map(Math.round);
        };
        const m = document.getElementById('lang-menu');
        const button = document.getElementById('lang-btn');
        return {
          menu: box(m),
          btn: box(button),
          n: m.children.length,
          over: document.documentElement.scrollWidth - innerWidth,
          w: innerWidth,
          h: innerHeight,
          focus: document.activeElement.dataset.v,
          cut: [...m.children].filter((o) => o.scrollWidth > o.clientWidth).length,
        };
      });
      const inside = ([l, t, rt, bt]) => l >= 0 && t >= 0 && rt <= r.w && bt <= r.h;
      ok(
        r.w === width &&
          r.n === all.length &&
          inside(r.menu) &&
          inside(r.btn) &&
          r.over <= 0 &&
          !r.cut &&
          r.focus === 'en',
        `control at ${width}: ${JSON.stringify(r)}`,
      );
      await p.key('Escape', 27);
      ok(
        await p.run(() => !document.getElementById('lang-menu') && document.activeElement.id === 'lang-btn'),
        `control at ${width}: Escape closes the menu and goes back to the button`,
      );
      await p.close();
    }
    const order = (p) =>
      p.run(() => {
        const m = [...document.getElementById('lang-menu').children];
        const first = m.find((o) => o.dir === 'rtl');
        return {
          dirs: m.map((o) => o.dir[0]).join(''),
          alone: first.getBoundingClientRect().top > first.previousSibling.getBoundingClientRect().top,
          same:
            m.map((o) => o.dataset.v).join() ===
            [...document.querySelectorAll('#set-lang button')].map((o) => o.dataset.v).join(),
        };
      });
    const sorted = (r) => /^l+r+$/.test(r.dirs) && r.alone && r.same;
    const p = await b.open({});
    await p.until(ready);
    await p.click('#lang-btn');
    const o = await order(p);
    ok(
      o.dirs.length === all.length && sorted(o),
      'control: left to right first, then right to left in rows of their own, in the settings too ' + JSON.stringify(o),
    );
    await p.click('#lang-menu [data-v="ar"]');
    const switched = await p.until(
      () => document.documentElement.lang === 'ar' && document.querySelectorAll('#items .card.item').length,
    );
    const r = await p.run(() => ({
      dir: getComputedStyle(document.body).direction,
      tab: document.getElementById('tt-items').textContent,
      name: document.getElementById('lang-btn').title,
      braces: document.body.innerText.includes('{{'),
    }));
    ok(
      switched &&
        r.dir === 'rtl' &&
        r.tab.startsWith(ar['tab.items']) &&
        r.name.endsWith(languages.ar.name) &&
        !r.braces,
      'control: Arabic turns the page ' + JSON.stringify(r),
    );
    ok(!p.errors.length, 'control: no page errors ' + (p.errors[0] || ''));
    await p.close();
    // a language that was saved and is not offered any more
    const gone = await b.open({});
    await gone.until(ready);
    await gone.run(() => localStorage.setItem('main_lang', 'xx-none'));
    await gone.send('Page.reload');
    await sleep(400);
    await gone.until(ready);
    ok(
      (await gone.run(() => document.documentElement.lang === 'en')) && !gone.errors.length,
      'control: a saved language that is not offered: the page opens in English',
    );
    await gone.close();
    // text in another script reads by its own direction, not by the page's
    const u = await b.open({ data: some(1) });
    await u.until(ready);
    await u.click('#lang-btn');
    await u.click('#lang-menu [data-v="ar"]');
    await u.until(
      () => document.documentElement.lang === 'ar' && document.querySelectorAll('#items .card.item').length,
    );
    // opened by the element itself, again if a redraw closed it: a click by place misses while the page still settles
    await u.until(() => {
      const card = document.querySelector('#items .card.item');
      if (card && card.querySelector('.bidi-line')) {
        return true;
      }
      if (card && !card.querySelector('details[open]') && !card.matches('[open]')) {
        card.querySelector('summary').click();
      }
      return false;
    });
    const line = await u.run(() => (document.querySelector('#items .card.item .bidi-line') || {}).dir);
    ok(line === 'ltr', 'control: in Arabic a Russian description reads left to right (' + line + ')');
    await u.close();
    for (const [n, form] of [
      [0, 'zero'],
      [1, 'one'],
      [2, 'two'],
      [3, 'few'],
      [11, 'many'],
      [100, 'other'],
    ]) {
      const tab = await b.open({ data: some(n) });
      await tab.until((k) => !k || document.querySelectorAll('#items .card.item').length, [n]);
      await tab.click('#lang-btn');
      await tab.click('#lang-menu [data-v="ar"]');
      await tab.until(() => document.documentElement.lang === 'ar' && !!document.querySelector('#pp-btn'));
      await sleep(300);
      await tab.click('#pp-btn');
      await tab.until(() => !!document.querySelector('#pp-menu .on'));
      const said = await tab.run(() => (document.querySelector('#pp-menu .on') || {}).textContent || '');
      ok(
        said.endsWith(ar['count.tasks.' + form].replace('{n}', n)),
        `control: ${n} in Arabic takes the form "${form}" ${JSON.stringify(said)}`,
      );
      await tab.close();
    }
  } finally {
    await b.close();
  }
  // a project's name that looks like a place for a value stays as it is written
  const odd = 'A {{x}} $& "q"';
  const named = f('named/board.html');
  python(
    f('scripts/build_board.py'),
    json('named.json', {
      ...read(f('assets/board.config.example.json')),
      project: { id: 'main', name: odd, symbol: 'PRJ' },
    }),
    named,
  );
  const nb = await launch(named, data);
  try {
    const p = await nb.open({});
    await p.until(ready);
    await p.click('#lang-btn');
    await p.click('#lang-menu [data-v="he"]');
    await drawnIn(p, 'he', '.ovr-top h1');
    const h1 = await p.run(() => document.querySelector('.ovr-top h1').textContent);
    ok(h1.includes(odd), 'control: a project name is shown as it is written, in Hebrew too ' + JSON.stringify(h1));
  } finally {
    await nb.close();
  }
  // a board in Hebrew that offers an odd number of the others
  const he = f('odd/board.html');
  python(
    f('scripts/build_board.py'),
    json('odd.json', { ...read(f('assets/board.config.example.he.json')), languages: ['en', 'ar', 'fr', 'es'] }),
    he,
  );
  const h = await launch(he, data);
  try {
    const p = await h.open({});
    await p.until(ready);
    await p.click('#lang-btn');
    const r = await p.run(() => {
      const m = [...document.getElementById('lang-menu').children];
      const first = m.find((o) => o.dir === 'rtl');
      return {
        list: m.map((o) => o.dataset.v).join(),
        alone: first.getBoundingClientRect().top > first.previousSibling.getBoundingClientRect().top,
        on: document.activeElement.dataset.v,
      };
    });
    ok(
      r.list === 'en,es,fr,he,ar' && r.alone && r.on === 'he',
      'control: the same order on a board in Hebrew ' + JSON.stringify(r),
    );
  } finally {
    await h.close();
  }
}
(async () => {
  const langs = [...whole, 'xx'];
  const part = (name, fn) => fn(name).catch((e) => ok(false, name + ': ' + e.message.slice(0, 500)));
  // four browsers at a time: a small computer does not start fourteen at once
  const jobs = [['turned', turned], ['control', control], ['files', files], ...langs.map((l) => [l, check])];
  const next = async () => {
    while (jobs.length) {
      await part(...jobs.shift()); // each has its own browser and its own files
    }
  };
  await Promise.all([next(), next(), next(), next()]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(fails ? 'FAILED ' + fails : 'ALL PASSED: ' + langs.join(', '));
  process.exit(fails ? 1 : 0);
})();
