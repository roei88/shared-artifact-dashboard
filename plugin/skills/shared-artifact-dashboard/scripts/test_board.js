// Tests of a built board in a real browser with a pretend database.
//   node test_board.js <built.html> [data folder] [--src <the folder the board was built from>] [--only 7,58]
// Without them: the skill's sample data and source, and every test. BOARD_PAGES=<n>: how many tests work at the same time.
// Add one numbered test per behaviour you change. A test must be able to fail: break the feature once and see it.
const fs = require('fs'); const path = require('path');
const { launch, loadData } = require('./board_browser.js');
const { makeQueue, defaults, SHORT } = require('./test_queue.js');
const args = process.argv.slice(2); const option = name => { const at = args.indexOf(name); return at < 0 ? '' : args.splice(at, 2)[1]; }; const own = option('--src'); const only = option('--only'); const built = args[0];
if (!built || own === undefined || only === undefined) { console.log('usage: node test_board.js <built.html> [data folder] [--src <folder>] [--only <numbers>]'); process.exit(2); }
// the page says which language it was built in; what the tests look for on it comes from that language's file
const lang = (/var LANGUAGES=\[\["([\w-]+)"/.exec(fs.readFileSync(built, 'utf8')) || [])[1] || 'en';
const texts = f => JSON.parse(fs.readFileSync(f, 'utf8')); const ownTexts = path.join(own, 'lang', lang + '.json');
const T = { ...texts(path.join(__dirname, '../assets/lang', lang + '.json')), ...(own && fs.existsSync(ownTexts) ? texts(ownTexts) : {}) };
const data = loadData(args[1] || path.join(__dirname, '../assets/sample-data'));
const size = defaults(); const side = makeQueue({ busy: Math.max(1, parseInt(process.env.BOARD_PAGES, 10) || size.busy), pages: size.pages }); const sleep = side.sleep;
let fails = 0; let passed = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); c ? passed++ : fails++; };
const cards = () => document.querySelectorAll('#items .card.item').length;
const writes = (op, col) => window.__m.writes.filter(w => w[0] === op && w[1] === col);

process.exitCode = 1;   // until the last line says otherwise: Node ends quietly, with 0, when nothing is left to wait for
(async () => {
  const b = await launch(built, data);
  // every test has its own browser profile and data, so they run side by side; one that waits lets another one start (test_queue.js).
  // { first: true } for a test of 30 s or more, { alone: true } for one that measures how busy the page is
  const queue = []; const t = (...a) => queue.push(a);
  // a test that takes longer than any of them should is a failure with a name, not a wait without an end
  const LIMIT = 180000; const tooLong = (ms, f) => { let t; return Promise.race([f(), new Promise((_, no) => { t = setTimeout(() => no(new Error('not finished in ' + ms / 1000 + ' s')), ms); })]).finally(() => clearTimeout(t)); };
  const run = async ([name, { first, alone, ...opt }, fn]) => {
    let p;
    try {
      await tooLong(LIMIT, async () => {
        p = await b.open(opt); await p.run(() => { try { localStorage.setItem('test_mark', '1'); } catch (e) {} });
        const until = p.until; p.until = async (f, a = [], ms = 5000) => { const v = await until(f, a, Math.min(ms, SHORT)); return v || ms <= SHORT ? v : side.idle(() => until(f, a, ms - SHORT)); };
        await fn(p);
      });
      if (p.errors.length) {ok(false, name + ': page error ' + p.errors[0].slice(0, 300));}
    } catch (e) { ok(false, name + ': ' + e.message.slice(0, 300)); }
    if (p) {await tooLong(10000, p.close).catch(() => {});}
  };

  t('1', {}, async p => {
    const n = await p.until(cards); const r = await p.run(() => ({ h1: document.querySelector('.ovr-top h1').textContent, code: /\{\{|%(NAME|SYM|URL)%|undefined|\[object/.test(document.body.innerText) }));
    ok(n > 0 && r.h1 && !r.code, '1 loads from the database: ' + n + ' cards, title "' + r.h1 + '", no leftover placeholders');
  });
  t('2', {}, async p => {
    await p.until(cards);
    await p.click('#btn-create'); await p.type('#f-title', 'test task'); await p.click('#f-submit');
    const w = await p.until(() => window.__m.writes.filter(w => w[1] === 'items' && w[0] === 'set')[0]);
    await p.until(() => window.__m.writes.some(w => w[1] === 'log'));
    const l = await p.run(writes, 'set', 'log'); const max = Math.max(...Object.values(data.items).map(x => x.num));
    const key = await p.until(() => { const c = [...document.querySelectorAll('#items .card.item')].find(x => x.textContent.includes('test task')); return c && (/[A-Z][A-Z0-9]{1,4}-\d+/.exec(c.textContent) || [])[0]; });
    ok(w && w[3].num === max + 1 && l.length === 1 && l[0][3].key === key, '2 new task: next number ' + (w && w[3].num) + ', shown as ' + key + ', one log entry');
  });
  t('3', {}, async p => {
    await p.until(cards); await p.click('#relpanel .vb-pick');
    const r = await p.run(() => { const r = document.querySelector('#vb-menu .rel.add').getBoundingClientRect(); return { x: r.x, y: r.y + r.height / 2 }; });
    for (let k = 0; k < 8; k++) { await p.move(r.x + 8 + k * 10, r.y); await p.run(() => { window.dispatchEvent(new Event('resize')); }); await sleep(25); }
    await p.run(() => window.__m.emit('items')); await sleep(500);
    ok(await p.run(() => !!document.querySelector('#vb-menu .rel.add')), '3 the versions menu stays open through resizes and a data update');
  });
  t('4', {}, async p => {
    await p.until(cards); await p.select('#flt-type', 'bug');
    const a = await p.run(() => ({ on: document.querySelector('#flt-type').parentNode.classList.contains('on'), clr: !document.querySelector('#flt-clear').hidden, n: document.querySelectorAll('#items .card.item').length }));
    await p.click('#flt-clear');
    const z = await p.run(() => ({ v: document.querySelector('#flt-type').value, hid: document.querySelector('#flt-clear').hidden, n: document.querySelectorAll('#items .card.item').length }));
    ok(a.on && a.clr && a.n < z.n && z.v === '' && z.hid, '4 filter: highlighted, ' + z.n + ' -> ' + a.n + ' cards, "clear" resets it');
  });
  // the look "editor": areas at the side, search in the title bar, the version at the bottom. The example configs open in "fields", so the test chooses it
  for (const width of [1280, 1440, 1920]) {t('67', { width, dark: true }, async p => {
    await p.until(cards); await p.click('#tt-set'); await p.click('#set-look [data-v="editor"]'); await p.click('#set-done'); await p.select('#flt-type', 'bug');
    const r = await p.run(() => {
      const box = s => document.querySelector(s).getBoundingClientRect(); const all = s => [...document.querySelectorAll(s)].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect()); const mid = l => new Set(l.map(x => Math.round((x.top + x.bottom) / 2))).size;
      const tabs = all('.thead .ltab'); const bar = box('#relpanel .verbar'); const cols = box('#items'); const q = box('#q');
      return { ed: document.documentElement.classList.contains('ed'), top: mid(all('.ovr-top h1, #q, #btn-create, #tt-set, #view')), row: mid(all('#fbar .fdd, #flt-clear')), tabs: tabs.length === 5 && new Set(tabs.map(t => t.left)).size === 1,
        clear: tabs.every(t => t.right <= cols.left + 1 || t.left >= cols.right - 1) && cols.bottom <= bar.top + 1, bar: Math.round(innerHeight - bar.bottom), mid: Math.abs((q.left + q.right) / 2 - innerWidth / 2) < innerWidth * .12, over: document.documentElement.scrollWidth > innerWidth };
    });
    await p.click('#relpanel .vb-pick'); const m = await p.run(() => { const b = document.querySelector('#vb-menu').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; });
    ok(r.ed && r.top === 1 && r.row === 1 && r.tabs && r.clear && r.bar === 0 && r.mid && !r.over && m, '67 editor look at ' + width + ': nothing covers the tasks, and the menu of the bottom bar opens inside the window ' + JSON.stringify({ ...r, m }));
  });}
  t('68', { dark: true }, async p => {
    const look = () => ['ed', 'dk'].map(c => document.documentElement.classList.contains(c)).join();
    await p.until(cards); const a = await p.run(look); await p.click('#tt-set'); await p.click('#set-look [data-v="editor"]'); const b = await p.run(look); await p.click('#set-look [data-v="auto"]'); const e = await p.run(look); await p.click('#set-mode [data-v="light"]'); const c = await p.run(look);
    await p.click('#set-done'); const shut = await p.run(() => !document.querySelector('#lp-set').offsetWidth && document.querySelector('#items').offsetWidth > 0 && document.activeElement.id === 'tt-set'); await again(p); await p.until(cards); const d = await p.run(look);
    ok(a === 'false,true' && b === 'true,true' && e === b && c === 'false,false' && d === c && shut, '68 the settings: a viewer chooses the look and light or dark; it changes at once and stays after a reload ' + JSON.stringify({ a, b, e, c, d, shut }));
  });
  t('78', {}, async p => {
    await p.until(cards); await p.click('#tt-set'); await p.click('#set-look [data-v="green"]'); await p.click('#set-done'); if (await p.run(() => !document.querySelector('#items.is-board'))) {await p.click('#view .opt:last-child');}
    const see = () => p.run(() => { const c = [...document.querySelectorAll('.col')].map(e => getComputedStyle(e)); const n = f => new Set(c.map(f)).size; return { cls: ['gr', 'ed'].map(k => document.documentElement.classList.contains(k)).join(), cols: c.length, fields: n(x => x.backgroundColor), lines: n(x => x.borderTopColor), drawn: c.every(x => x.backgroundImage.startsWith('url(')) && getComputedStyle(document.body).backgroundImage.startsWith('url(') }; });
    const a = await see(); await p.click('#tt-set'); await p.click('#set-mode [data-v="dark"]'); await p.click('#set-done'); const b = await see();
    ok([a, b].every(r => r.cls === 'true,false' && r.cols === 4 && r.drawn) && a.fields === 4 && b.lines === 4, '78 the green look: a drawing behind everything, and every column keeps the colour of its stage, light and dark ' + JSON.stringify({ a, b }));
  });
  t('85', { data: { ...data, items: { ...data.items, s1: { ...data.items.s1, createdBy: 'Claude' } } } }, async p => {
    await p.until(cards); const by = await p.run(() => document.querySelector('#items [data-id="s1"] .opener').textContent);
    ok(by === T['card.opened_by'].replace('{name}', T['person.claude']), '85 what Claude wrote is signed in the language of the viewer ' + by);
  });
  t('79', { dark: true }, async p => {
    const dk = () => p.run(() => document.documentElement.classList.contains('dk'));
    await p.until(cards); await p.run(() => { document.documentElement.dataset.theme = 'light'; }); await sleep(50); const a = await dk(); await p.click('#tt-set'); await p.click('#set-mode [data-v="device"]'); const b = await dk();
    ok(a === false && b === true, '79 a dark device while claude.ai is light: the board follows claude.ai, or the device when the viewer says so ' + JSON.stringify({ a, b }));
  });
  t('69', {}, async p => {
    await before(p, () => { window.claude.hot = { data: {}, snapshot() {} }; });   // claude.ai hands over an empty state
    const now = () => p.run(() => ({ lang: document.documentElement.lang, dir: getComputedStyle(document.body).direction, tab: document.getElementById('pane-tasks').dataset.tt, on: [...document.querySelectorAll('#set-lang [aria-pressed="true"]')].map(b => b.dataset.v).join(), type: document.getElementById('f-title').value }));
    await p.until(cards); await p.click('#btn-create'); await p.type('#f-title', 'half a title'); await p.click('#tt-set'); const a = await now(); const codes = await p.run(() => [...document.querySelectorAll('#set-lang button')].map(b => b.dataset.v)); const other = codes.find(c => c !== lang);
    await p.click(`#set-lang [data-v="${other}"]`); await p.until(o => document.documentElement.lang === o && document.querySelectorAll('#items .card.item').length, [other]); const b = await now();
    await again(p); await p.until(cards); const c = await now(); await p.click('#tt-set'); await p.click(`#set-lang [data-v="${lang}"]`); await p.until(o => document.documentElement.lang === o && document.querySelectorAll('#items .card.item').length, [lang]); const d = await now();
    ok(codes[0] === 'en' && codes.includes(lang) && codes.length > 1 && a.lang === lang && b.lang === other && b.on === other && b.tab === 'set' && b.dir !== a.dir && b.type === 'half a title' && c.lang === other && d.lang === lang && d.dir === a.dir, '69 the settings: a viewer changes the language, the page turns with it, comes back to the same place with what was typed, and stays so after a reload ' + JSON.stringify({ a, b, c, d }));
  });
  t('69', {}, async p => {
    // the page loads again and finds the storage as it was a moment ago: no choice, no draft, no unsent edit
    await before(p, () => { if (history.state && history.state.board) {Object.keys(localStorage).forEach(k => { if (/_(lang|drafts|local3)$/.test(k)) {localStorage.removeItem(k);} });} else {window.name = 'frame';} });
    await p.until(cards); await p.run(() => { window.__m.failWrites = true; }); await p.click('#btn-create'); await p.type('#f-title', 'half a title');
    await p.click('#items [data-id="s2"] .fl-open'); await p.select('#fl-e-status-s2', 'approved'); await p.key('Escape', 27); const unsent = () => Object.keys(localStorage).some(k => /_local3$/.test(k) && localStorage.getItem(k).includes('"approved"')); const had = await p.until(unsent);
    await p.click('#tt-set'); const other = await p.run(() => document.querySelectorAll('#set-lang button')[1].dataset.v); await p.click(`#set-lang [data-v="${other}"]`);
    const r = await p.until(o => document.documentElement.lang === o && document.querySelectorAll('#items .card.item').length && { tab: document.getElementById('pane-tasks').dataset.tt, on: document.querySelector('#set-lang [aria-pressed="true"]').dataset.v, name: window.name, title: document.getElementById('f-title').value }, [other]);
    const kept = await p.run(unsent); const shown = await p.run(() => !!document.querySelector('#items [data-id="s2"] .pill.st-approved'));
    ok(had && r && r.tab === 'set' && r.on === other && r.name === 'frame' && r.title === 'half a title' && kept && shown, '69 a change of language in a browser that is slow to store: the language, a draft and an unsent edit all come along ' + JSON.stringify({ r, had, kept, shown }));
  });
  for (const dark of [false, true]) {t('70', { dark }, async p => {
    await p.until(cards); await p.click('#tt-set'); await p.click('#set-look [data-v="fields"]'); await p.click('#set-done'); await p.click('#view .opt', 0); await p.until(cards);
    const low = await p.run(() => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const rgb = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); }; const lum = v => rgb(v).map(x => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4).reduce((s, x, i) => s + x * [.2126, .7152, .0722][i], 0);
      return [...document.querySelectorAll('#items .card.item')].map(e => { const [a, b] = [lum(getComputedStyle(e).backgroundColor), lum(getComputedStyle(e.querySelector('h3')).color)].sort((x, y) => y - x); return (a + .05) / (b + .05); }).sort((x, y) => x - y)[0]; });
    ok(low >= 7, '70 the titles in the list are easy to read on their cards, ' + (dark ? 'dark' : 'light') + ': contrast ' + low.toFixed(1));
  });}
  for (const width of [1280, 1440, 1600, 1920]) {t('5', { width }, async p => {
    await p.until(cards); await p.select('#flt-type', 'bug');   // with a filter on, so "clear" takes room too
    const r = await p.run(() => {
      const see = s => [...document.querySelectorAll(s)].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect()); const mid = l => new Set(l.map(x => Math.round((x.top + x.bottom) / 2))).size;
      return { top: mid(see('.ovr-top h1, #relpanel .verbar, #q, #view')), row2: mid(see('#fbar .fdd, #flt-clear, #tt-items')), heights: [...new Set(see('#fbar .fdd, #q, #btn-create, #view').map(x => Math.round(x.height)))], over: document.documentElement.scrollWidth > innerWidth };
    });
    ok(r.top === 1 && r.row2 === 1 && r.heights.length === 1 && !r.over, '5 at ' + width + ': both rows on one line, one control height ' + JSON.stringify(r));
  });}
  t('6', { width: 390 }, async p => {
    await sleep(500);
    const r = await p.run(() => ({ over: document.documentElement.scrollWidth > innerWidth, squeezed: [...document.querySelectorAll('#fbar select')].filter(s => s.offsetWidth && s.scrollWidth > s.clientWidth + 1).length }));
    ok(!r.over && !r.squeezed, '6 phone: no sideways scroll, nothing squeezed ' + JSON.stringify(r));
  });
  t('7', {}, async p => {
    await p.until(cards); const list = await p.run(s => [...document.querySelectorAll('#view button')].findIndex(x => x.textContent.includes(s)), T['view.list']); await p.click('#view button', list);
    const isOpen = () => p.run(() => !!document.querySelector('#items .card.item>details[open]')); const S = '#items .card.item summary';
    await p.click(S); const a = await isOpen();
    await p.click('#items .card.item.is-open button', await p.run(s => [...document.querySelectorAll('#items .card.item.is-open button')].findIndex(x => x.textContent.includes(s)), T['card.more']));   // the edit fields are folded
    await p.click('#items .card.item.is-open textarea'); const inside = await isOpen();
    await p.click('.ovr-top h1'); const outside = !(await isOpen()); await p.click(S); await p.key('Escape', 27); const esc = !(await isOpen());
    ok(a && inside && outside && esc, '7 card: opens, a click inside keeps it open, a click outside and Escape close it');
  });
  t('8', {}, async p => {
    await p.until(cards); const id = Object.keys(data.items).find(k => data.items[k].status === 'new');
    await p.run(id => window.__m.apply([{ op: 'update', path: 'items/' + id, ifVersion: 1, data: { title: 'changed by someone else', updatedAt: new Date().toISOString() } }]), id);
    const live = await p.until(() => document.querySelector('#items').textContent.includes('changed by someone else'));
    await p.run((id, d) => window.__m.emit('items', true, window.__m.snapOf([{ id, d: { ...d, title: 'an old saved copy' } }], true)), id, data.items[id]); await sleep(700);
    const kept = await p.run(() => !document.querySelector('#items').textContent.includes('an old saved copy'));
    ok(live && kept, '8 a change from outside shows without a reload; an old saved copy never replaces confirmed data');
  });
  t('9', {}, async p => {
    await p.until(cards); const n = await p.run(() => window.__m.subCount); await p.run(() => window.__m.drop('items'));
    ok(await p.until(n => window.__m.subCount === n + 1, [n], 6000), '9 a dropped live connection comes back within seconds');
  });
  t('10', { first: true }, async p => {
    await p.until(cards); await p.click('#items .card.item summary'); await p.run(() => { window.__m.failWrites = true; });
    const id = await p.run(() => { const c = document.querySelector('#items .card.item.is-open'); const s = [...c.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'doing')); s.value = 'doing'; s.dispatchEvent(new Event('change', { bubbles: true })); return c.dataset.id; });
    await p.until(() => window.__m.writes.some(w => w[0] === 'failed' && w[1] === 'items')); await sleep(300); const lost = await p.run(id => window.__m.store.items[id].d.status, id);
    await p.run(() => { window.__m.failWrites = false; });
    const saved = await p.until(id => window.__m.store.items[id].d.status === 'doing', [id], 75000);
    ok(lost !== 'doing' && saved, '10 a save that failed is kept and sent again by itself');
  });
  t('11', { canWrite: false, owner: false }, async p => {
    await p.until(cards); await sleep(300); await p.click('#btn-create').then(() => p.type('#f-title', 'x')).then(() => p.click('#f-submit')).catch(() => {}); await sleep(500);
    ok(await p.run(() => window.__m.writes.length === 0), '11 a view-only person writes nothing');
  });
  t('12', { noDb: true }, async p => { await sleep(300); ok(await p.run(s => document.body.innerText.includes(s), T['load.no_access']), '12 without database access the page says so'); });
  t('13', { first: true, mute: true }, async p => {
    const shown = () => p.run(() => { const a = document.getElementById('sync-alert'); return !!a && !a.hidden; });
    await sleep(30000); const at30 = await shown(); const at80 = await p.until(() => { const a = document.getElementById('sync-alert'); return !!a && !a.hidden; }, [], 50000);
    await p.run(() => { window.__m.mute = false; ['items', 'releases', 'log', 'projects'].forEach(c => window.__m.emit(c)); });
    const gone = await p.until(() => document.getElementById('sync-alert').hidden, [], 6000);
    ok(!at30 && at80 && gone, '13 no data for a minute: a warning appears (not at 30 s), and hides when data arrives');
  });
  // titles in both directions, and enough on the cards to fill their last line
  const LONG = ['Login button does nothing on slow networks and the spinner never stops', '\u05db\u05e4\u05ea\u05d5\u05e8 \u05d4\u05db\u05e0\u05d9\u05e1\u05d4 \u05dc\u05d0 \u05de\u05d2\u05d9\u05d1 \u05d1\u05e8\u05e9\u05ea \u05d0\u05d9\u05d8\u05d9\u05ea \u05d5\u05d4\u05e1\u05de\u05df \u05de\u05e1\u05ea\u05d5\u05d1\u05d1 \u05d1\u05dc\u05d9 \u05d4\u05e4\u05e1\u05e7\u05d4'];
  const full = { ...data, items: Object.fromEntries(Object.entries(data.items).map(([k, x], i) => [k, { ...x, title: LONG[i % 2], due: i % 2 ? '2020-01-20' : '2099-01-20', labels: i % 3 ? [] : ['ios'], reporters: 1 + i % 2, blockedBy: i % 2 ? [] : ['s2', 's4', 'bs1', 'bs2', 'bs3', 'bs4'].filter(b => b !== k) }]).concat(Object.entries(data.items).map(([k, x]) => ['b' + k, { ...x, num: x.num + 50, title: x.num % 2 ? LONG[1].slice(0, 5) : x.title }]))) };
  for (const width of [390, 1280, 1440]) {t('14', { width, data: full }, async p => {
    await p.until(cards);
    const r = await p.run(() => {
      const box = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }; const all = [...document.querySelectorAll('#items .card.item')];
      return { n: all.length, out: all.filter(c => { const o = c.getBoundingClientRect(); return [...c.querySelectorAll('.pill, .fl-open, summary, h3.ttl')].some(e => { const q = e.getBoundingClientRect(); return q.width && (q.left < o.left || q.right > o.right); }); }).length, over: all.filter(c => { const s = box(c.querySelector('summary')); return [...c.querySelectorAll('.pill')].some(e => { const q = box(e); return q.width && Math.min(s.right, q.right) - Math.max(s.left, q.left) > 1 && Math.min(s.bottom, q.bottom) - Math.max(s.top, q.top) > 3; }); }).length,
        side: all.filter(c => { const h = c.querySelector('h3.ttl'); const b = h.getBoundingClientRect(); const q = box(h); return h.scrollWidth <= h.clientWidth && (getComputedStyle(document.body).direction === 'rtl' ? b.right - q.right : q.left - b.left) > 1; }).length,
        noStart: all.filter(c => { const h = c.querySelector('h3.ttl'); const g = document.createRange(); const b = h.getBoundingClientRect(); g.setStart(h.firstChild, 0); g.setEnd(h.firstChild, 3); const q = g.getBoundingClientRect(); return q.left < b.left - 1 || q.right > b.right + 1; }).length };
    });
    ok(r.n > 0 && !r.out && !r.over && !r.side && !r.noStart, '14 at ' + width + ': nothing sticks out of a card or sits under the details link of a card, a cut title keeps its first words and its side in both directions ' + JSON.stringify(r));
  });}
  // the looks differ mostly in colour: every one at the widths where the layout breaks, one in turn at each other width
  const looksAt = (i, key) => { const all = ['fields', 'green', 'editor']; return key ? all : [all[i % 3]]; };
  // every other size, from half a screen to a very wide one: no control leaves the screen or is cut, and the tasks start high
  for (const [i, [width, height]] of [[1000, 700], [1024, 768], [1100, 800], [1179, 820], [1180, 820], [1280, 600], [1366, 768], [1536, 864], [2560, 1440], [3440, 1440]].entries()) {for (const look of looksAt(i, width === 1179 || width === 1180)) {t('72', { width, height, dark: look === 'editor' }, async p => {
    await p.until(cards); await p.click('#tt-set'); await p.click(`#set-look [data-v="${look}"]`); await p.click('#set-done'); await p.select('#flt-type', 'bug');   // with "clear" in the row too
    const r = await p.run(() => { const R = e => e.getBoundingClientRect(); const all = [...document.querySelectorAll('.tasks-actions>*, #view .opt, #fbar .fdd, #flt-clear, .thead .ltab, .verbar button, .pp-btn, .ovr-top h1')].filter(e => e.offsetWidth);
      return { over: document.documentElement.scrollWidth > innerWidth, out: all.filter(e => R(e).left < -1 || R(e).right > innerWidth + 1).map(e => e.id || e.className), hit: all.filter(e => { const b = R(e); const t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return !t || !(e.contains(t) || t.contains(e)); }).map(e => e.id || e.className), top: Math.round(R(document.querySelector('#items .card.item')).top), view: !!document.querySelector('#view').offsetWidth }; });
    ok(!r.over && !r.out.length && !r.hit.length && r.top <= 215 && r.view, '72 at ' + width + 'x' + height + ', ' + look + ': every control is whole and in reach, and the tasks start near the top ' + JSON.stringify(r));
  });}}
  // phones and tablets: little stands before the first task, everything is on the screen and big enough for a finger
  for (const [i, width] of [320, 360, 393, 430, 600, 768, 960].entries()) {for (const look of looksAt(i, width === 320 || width === 600)) {t('71', { width, height: 800, dark: look === 'fields', data: full }, async p => {
    await p.until(cards); await p.click('#tt-set'); await p.click(`#set-look [data-v="${look}"]`); await p.click('#set-done'); const tasks = await p.run(cards); const bad = [];
    const see = () => p.run(() => { const all = [...document.querySelectorAll('.shell>.tabs .opt, .tasks-head button, .tasks-head select, .tasks-head input')].filter(e => e.offsetWidth && !e.closest('#createbox')); const R = e => e.getBoundingClientRect();
      return { over: document.documentElement.scrollWidth > innerWidth, out: all.filter(e => R(e).left < 0 || R(e).right > innerWidth + 1).map(e => e.id), small: all.filter(e => R(e).height < 36).map(e => e.id || e.className), zoom: all.filter(e => /INPUT|SELECT/.test(e.tagName) && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => e.id), top: Math.round(R(document.querySelector('#items .card.item')).top) }; });
    const fine = (r, name, top) => { if (r.over || r.out.length || r.small.length || r.zoom.length || r.top > top) {bad.push([name, r]);} };
    fine(await see(), 'list', 170); await p.click('#flt-btn'); fine(await see(), 'filters', 460); await p.select('#flt-type', 'bug'); await p.click('#flt-btn'); fine(await see(), 'filtered', 170);
    const dot = await p.run(() => getComputedStyle(document.getElementById('flt-btn'), '::after').width); const less = await p.run(cards);
    for (const k of ['set', 'inbox']) { await p.click('#tt-' + k); const o = await p.run(() => { const P = document.getElementById('pane-tasks'); return P.scrollWidth - P.clientWidth; }); if (o > 1) {bad.push([k, o]);} }
    ok(!bad.length && dot === '8px' && less > 0 && less < tasks, '71 at ' + width + ', ' + look + ': two rows of controls, all on the screen; the filters open under one button, which shows that one is on ' + JSON.stringify({ bad, dot, tasks, less }));
  });}}
  for (const width of [390, 1280, 1440, 1600, 1920]) {t('15', { width }, async p => {
    await p.until(cards);
    const r = await p.run(() => { const h = document.querySelector('.ovr-top h1'); return { title: h.offsetWidth ? h.scrollWidth - h.clientWidth : 0, tabsOut: [...document.querySelectorAll('.thead .ltab')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.left < 0 || b.right > innerWidth); }).map(e => e.id) }; });
    ok(r.title <= 1 && !r.tabsOut.length, '15 at ' + width + ': the board title is whole and every tab is on the screen ' + JSON.stringify(r));
  });}
  for (const dark of [false, true]) {t('16', { dark, data: full }, async p => {
    await p.until(cards);
    const low = await p.run(() => {
      const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const rgb = s => { c.clearRect(0, 0, 1, 1); c.fillStyle = s; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
      const lum = s => { const [r, g, b] = rgb(s).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
      const bg = e => { while (e && rgb(getComputedStyle(e).backgroundColor)[3] < 250) {e = e.parentElement;} return e ? getComputedStyle(e).backgroundColor : '#fff'; };
      return [...document.querySelectorAll('#items .card.item:not(.is-done) :is(.key,.pill), .vb-pct, .vb-st, .vchip, #btn-create')].filter(e => e.offsetWidth).map(e => { const a = lum(getComputedStyle(e).color); const b = lum(bg(e)); return [e.textContent, +((Math.max(a, b) + .05) / (Math.min(a, b) + .05)).toFixed(1)]; }).filter(x => x[1] < 4.5);
    });
    ok(!low.length, '16 ' + (dark ? 'dark' : 'light') + ': small text on the cards and in the top line is readable (4.5:1) ' + JSON.stringify(low.slice(0, 6)));
  });}
  // ---- writing, merging, backup and restore: what must not get lost ----
  // before(): runs in the page ahead of its code, after the pretend database; then the page is loaded again
  const before = async (p, fn, ...a) => { await p.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + fn + ')(...' + JSON.stringify(a) + ')' }); await again(p); };
  // On a busy machine Chrome now and then empties the whole storage of a private test profile at a reload, also keys the page knows nothing of.
  // A mark of the test's own is left there before every reload (an earlier emptying can have taken the one of run()). The mark is gone after the reload: the browser did it, so what was there is put back and the page loaded again.
  // The mark is there: whatever is missing, the page lost it, and the test fails.
  const again = async p => {
    const loaded = () => p.until(() => !window.__old && document.readyState === 'complete' && !!document.querySelector('#items'), [], 10000);
    const had = await p.run(() => { window.__old = 1; try { localStorage.setItem('test_mark', '1'); return { ...localStorage }; } catch (e) { return {}; } }); await p.send('Page.reload'); await loaded();
    for (let k = 0; k < 3 && had.test_mark && await p.run(() => { try { return !localStorage.getItem('test_mark'); } catch (e) { return false; } }); k++) {
      console.log('NOTE the browser emptied its storage at a reload: put back, loaded again');
      await p.run(had => { window.__old = 1; localStorage.clear(); for (const k in had) {localStorage.setItem(k, had[k]);} location.reload(); }, had).catch(() => {}); await loaded();
    }
    await sleep(300);
  };
  // hook(): fn(real, op, data) stands in for every write to one collection; real() does the write
  const hook = (p, col, fn, ...a) => p.run(async (col, fn, a) => {
    const db = await window.claude.use('db'); const old = db.collection; const f = (0, eval)('(' + fn + ')');
    db.collection = c => { const C = old(c); if (c !== col) {return C;} const wrap = r => { const R = { ...r }; for (const op of ['set', 'update', 'delete']) {R[op] = d => f(() => r[op](d), op, d, r.id, ...a);} return R; };
      return { ...C, doc: id => wrap(C.doc(id)), add: async d => { const id = 'add' + Math.random().toString(36).slice(2); await wrap(C.doc(id)).set(d); return { id }; } }; };
  }, col, String(fn), a);
  // the fields of a card exist only after it was opened: open it the way a person does
  const openCard = (p, id) => p.run(id => { const c = document.getElementById(id) ? null : [...document.querySelectorAll('#items .card.item')].find(c => id.endsWith('-' + c.dataset.id)); if (c) {c.querySelector('summary').click();} }, id);
  const change = async (p, id, v) => { await openCard(p, id); return changeNow(p, id, v); };
  const changeNow = (p, id, v) => p.run((id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, id, v);
  const other = (p, id, d, quiet) => p.run((id, d, quiet) => { const m = window.__m; const x = m.store.items[id]; m.mute = !!quiet; m.apply([{ op: 'update', path: 'items/' + id, ifVersion: x.v, data: { ...d, updatedAt: new Date().toISOString() } }]); m.mute = false; }, id, d, quiet);
  const val = (p, col, id, k) => p.run((c, id, k) => { const x = window.__m.store[c][id]; return x ? (k ? x.d[k] : true) : null; }, col, id, k);
  const saved = (p, id, k, v, ms = 75000) => p.until((id, k, v) => JSON.stringify(window.__m.store.items[id].d[k]) === JSON.stringify(v), [id, k, v], ms);
  const prefix = (/"storagePrefix":"(\w+)"/.exec(fs.readFileSync(built, 'utf8')) || [])[1]; const LS = prefix + '_local3'; const mirrors = fs.readFileSync(built, 'utf8').includes("callTool('Google Docs'");
  const withNote = { ...data, items: { ...data.items, s2: { ...data.items.s2, note: 'a\nb' } } };

  t('17', { first: true }, async p => {
    await p.until(cards);
    // like the platform: the page's own write shows at once, marked as pending, and is taken back when it fails
    await hook(p, 'items', async (real, op, d, id) => { const m = window.__m; if (window.__good) {return real();} const all = Object.keys(m.store.items).map(k => ({ id: k, d: k === id ? { ...m.store.items[k].d, ...d } : m.store.items[k].d })); const s = m.snapOf(all); s.metadata = { fromCache: false, hasPendingWrites: true }; m.emit('items', false, s); await new Promise(r => setTimeout(r, 400)); m.emit('items'); throw { code: 'unavailable' }; });
    await change(p, 'e-status-s1', 'doing'); await sleep(1200); await p.run(() => { window.__good = 1; });
    ok(await saved(p, 's1', 'status', 'doing'), '17 a change that showed as pending and then failed is still sent again');
  });
  t('18', { first: true }, async p => {
    await p.until(cards); await hook(p, 'items', async (real) => { window.__n = (window.__n || 0) + 1; await new Promise(r => setTimeout(r, 300)); if (window.__n === 2) {throw { code: 'unavailable' };} return real(); });
    await change(p, 'e-status-s1', 'doing'); await change(p, 'e-status-s1', 'new'); await sleep(1500);
    const mid = await val(p, 'items', 's1', 'status');
    ok(mid === 'doing' && await saved(p, 's1', 'status', 'new'), '18 changed and changed back: when only the second save fails, it is sent again');
  });
  t('19', {}, async p => {
    await before(p, () => { const use = window.claude.use; window.claude.use = async k => { const db = await use(k); if (k !== 'db' || db.__slow) {return db;} db.__slow = 1; const old = db.collection; db.collection = c => { const C = old(c); return { ...C, get: async () => { const s = await C.get(); await new Promise(r => setTimeout(r, 1500)); return s; } }; }; return db; }; });
    await p.until(cards); await other(p, 's1', { title: 'newer title' }); const shown = await p.until(() => document.querySelector('#items').textContent.includes('newer title')); await sleep(2200);
    ok(shown && await p.run(() => document.querySelector('#items').textContent.includes('newer title')), '19 a slow first answer does not replace what the live connection already brought');
  });
  t('20', {}, async p => {
    await p.until(cards); await other(p, 's1', { title: 'newer title' }); await p.until(() => document.querySelector('#items').textContent.includes('newer title'));
    await p.run(d => { const m = window.__m; m.drop('items'); m.subs.items = [{ fn: null }]; }, 0);
    // the connection returns, and first hands over a copy saved earlier
    await p.run(() => { const m = window.__m; m.subs.items = []; m.mute = true; });
    await p.until(() => window.__m.subs.items.length, [], 8000);
    await p.run(d => { const m = window.__m; const s = m.snapOf(Object.keys(d).map(id => ({ id, d: d[id] })), true); m.subs.items[0].fn(s); }, data.items); await sleep(400);
    ok(await p.run(() => document.querySelector('#items').textContent.includes('newer title')), '20 after a dropped connection too, a saved copy does not replace confirmed data');
  });
  t('21', {}, async p => {
    await p.until(cards); await hook(p, 'items', async (real) => { await real(); if (!window.__lost) { window.__lost = 1; throw { code: 'unavailable' }; } });
    await p.click('#btn-create'); await p.type('#f-title', 'only once'); await p.click('#f-submit'); await sleep(2500);
    const n = await p.run(() => Object.values(window.__m.store.items).filter(x => x.d.title === 'only once').length);
    ok(n === 1, '21 a new task whose answer was lost is not created twice (' + n + ')');
  });
  t('22', {}, async p => {
    await p.until(cards); await p.run(k => localStorage.setItem(k, JSON.stringify({ deleted: { s1: new Date(Date.now() - 120000).toISOString() }, deletedRel: { '0.9': new Date(Date.now() - 120000).toISOString() } })), LS); await again(p); await p.until(cards); await sleep(300);
    const item = await p.run(() => !!document.querySelector('#items [data-id="s1"]')); await p.click('#relpanel .vb-pick'); const rel = await p.run(() => document.querySelector('#vb-menu').textContent.includes('0.9'));
    ok(item && rel, '22 a deletion that never reached the database does not hide the task or the version for good ' + JSON.stringify({ item, rel }));
  });
  t('23', { canWrite: false, owner: false }, async p => {
    await p.until(cards); await sleep(300); await change(p, 'e-note-s1', 'typed without access'); await sleep(200);
    await openCard(p, 'e-note-s1'); const note = await p.run(() => document.getElementById('e-note-s1').value);
    await p.click('#tt-inbox'); await p.type('#inb-s4', 'my answer'); await p.click('#inbox .ask-acts .primary'); await sleep(200); await again(p); await p.until(cards);
    await openCard(p, 'e-note-s1'); const r = await p.run(() => ({ note: document.getElementById('e-note-s1').value, ans: (document.getElementById('inb-s4') || {}).value }));
    ok(note === 'typed without access' && r.note === note && r.ans === 'my answer', '23 text typed without access to save stays as a draft, also after a reload ' + JSON.stringify(r));
  });
  t('24', { first: true }, async p => {
    await p.until(cards); await p.run(k => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (a, b) { if (a === k) {throw new Error('QuotaExceededError');} return set.call(this, a, b); }; window.__m.failWrites = true; }, LS);
    await change(p, 'e-status-s1', 'doing'); await sleep(300); await p.run(() => { window.__m.failWrites = false; });
    ok(await saved(p, 's1', 'status', 'doing'), '24 with the browser storage blocked or full, a save that failed is still sent again');
  });
  t('25', {}, async p => {
    await p.until(cards); await hook(p, 'items', (real) => { if (window.__hung) {return real();} window.__hung = 1; return new Promise((_, no) => { window.__release = () => no({ code: 'unavailable' }); }); });
    await change(p, 'e-status-s1', 'doing'); await change(p, 'e-status-s1', 'fixed');
    const sent = await saved(p, 's1', 'status', 'fixed'); await other(p, 's1', { status: 'closed' }); await sleep(300); await p.run(() => window.__release()); await sleep(700);
    const end = await val(p, 'items', 's1', 'status');
    ok(sent && end === 'closed', '25 a save that never answers does not hold back the next one, nor let it land later over a newer change (' + end + ')');
  });
  t('26', { first: true, data: withNote }, async p => {
    await p.until(cards); await p.run(() => { window.__m.failWrites = true; }); await change(p, 'e-note-s2', 'a\nb\nmine'); await sleep(200); await other(p, 's2', { note: 'theirs 1\na\nb' });
    await p.until(() => window.__m.writes.filter(w => w[0] === 'failed' && w[1] === 'items').length > 1, [], 60000);
    await other(p, 's2', { note: 'theirs 1\ntheirs 2\na\nb' }); await sleep(200); await p.run(() => { window.__m.failWrites = false; });
    await p.until(() => window.__m.store.items.s2.d.note.includes('mine'), [], 75000); const v = await val(p, 'items', 's2', 'note');
    ok(v === 'theirs 1\ntheirs 2\na\nb\nmine', '26 two people write in one note while saving fails: every line is kept, once ' + JSON.stringify(v));
  });
  t('27', { first: true }, async p => {
    await p.until(cards); await p.run(() => { window.__m.failWrites = true; }); await change(p, 'e-lbl-s2', 'mine'); await sleep(200); await other(p, 's2', { labels: ['theirs'] }); await sleep(200); await p.run(() => { window.__m.failWrites = false; });
    ok(await saved(p, 's2', 'labels', ['theirs', 'mine']), '27 labels (and files) that two people added are both kept when a save is sent again ' + JSON.stringify(await val(p, 'items', 's2', 'labels')));
  });
  t('28', { data: withNote }, async p => {
    await p.until(cards); await other(p, 's2', { note: 'theirs\na\nb', labels: ['theirs'] }, true); await openCard(p, 'e-note-s2');
    // both in one step of the page: on a slow machine the other label would reach the field between them, and be typed over
    await p.run(() => { for (const [id, v] of [['e-note-s2', 'a\nb\nmine'], ['e-lbl-s2', 'mine']]) { const e = document.getElementById(id); e.value = v; for (const n of ['input', 'change']) {e.dispatchEvent(new Event(n, { bubbles: true }));} } }); await sleep(1200);
    const r = [await val(p, 'items', 's2', 'note'), await val(p, 'items', 's2', 'labels')];
    ok(JSON.stringify(r) === JSON.stringify(['theirs\na\nb\nmine', ['theirs', 'mine']]), '28 a text or label save first reads what is there, so a change that is not on this screen yet survives ' + JSON.stringify(r));
  });
  const two = { ...data, projects: { abc: { name: 'Second', symbol: 'ABC', icon: '', createdAt: '2026-01-10T09:00:00Z', updatedAt: '2026-01-10T09:00:00Z' } } };
  const put = (p, col, id, d) => p.run((col, id, d) => { const m = window.__m; const x = (m.store[col] || {})[id]; m.mute = true; m.apply([{ op: 'set', path: col + '/' + id, ifVersion: x ? x.v : undefined, data: d }]); m.mute = false; }, col, id, d);
  t('29', { data: two }, async p => {
    await p.until(cards); await p.click('#pp-btn'); await p.click('#pp-menu .pp-it', 1); await p.click('#pp-btn'); await p.click('#pp-menu .pp-edit'); await put(p, 'projects', 'abc', { ...two.projects.abc, icon: 'data:image/png;base64,AAAA' });
    await p.run(() => { document.getElementById('pp-name').value = 'Renamed'; }); await p.click('#pp-form .primary'); await sleep(400);
    const r = [await val(p, 'projects', 'abc', 'name'), await val(p, 'projects', 'abc', 'icon')];
    ok(r[0] === 'Renamed' && r[1], '29 renaming a project leaves the icon that someone else just set ' + JSON.stringify(r));
  });
  t('30', {}, async p => {
    await p.until(cards); await put(p, 'projects', 'xyz', { name: 'Theirs', symbol: 'XYZ', icon: '' });
    await p.click('#pp-btn'); await p.click('#pp-menu .rel.add'); await p.type('#pp-name', 'Mine'); await p.type('#pp-sym', 'XYZ'); await p.click('#pp-form .primary'); await sleep(400); const proj = await val(p, 'projects', 'xyz', 'name');
    ok(proj === 'Theirs', '30 a new project never replaces one that already exists in the database (' + proj + ')');
  });
  t('37', {}, async p => {
    await p.until(cards); await put(p, 'releases', '2.0', { name: '2.0', status: 'released', order: 9, notes: 'theirs' }); await p.click('#relpanel .vb-pick'); await p.click('#vb-menu .rel.add'); await sleep(100);
    await p.run(() => { const i = document.querySelector('#nr-pop input[type="text"], #nr-pop input:not([type])'); i.value = '2.0'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await p.click('#nr-pop .primary'); await sleep(500); const rel = await val(p, 'releases', '2.0', 'notes');
    ok(rel === 'theirs', '37 a new version never replaces one that already exists in the database (' + rel + ')');
  });
  t('31', {}, async p => {
    await p.until(cards); await p.click('#tt-tools'); await p.click('#bk2-now'); const made = await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    await other(p, 's1', { status: 'closed', title: 'broken title' }); await p.run(() => { delete window.__m.store.items.s2; window.__m.emit('items'); }); await sleep(300);
    await p.click('#bk2-list .bk-row button'); await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 2); await other(p, 's1', { note: 'written meanwhile', rank: 77 }, true);
    await p.click('#bk2-all'); await p.click('#bk2-diff .danger.solid'); await p.click('.cf-dlg .danger.solid'); await p.until(() => window.__m.store.items.s2, [], 6000); await sleep(400);
    const r = await p.run(() => { const s = window.__m.store; const x = s.items.s1.d; return { title: x.title, status: x.status, note: x.note, rank: x.rank, back: s.items.s2 && s.items.s2.d.title, copies: Object.values(s.backups).map(b => b.d.kind).sort() }; });
    ok(made && r.title === data.items.s1.title && r.status === 'new' && r.note === 'written meanwhile' && r.rank === 77 && r.back === data.items.s2.title && r.copies.join() === 'before,manual', '31 restore: brings back a changed and a deleted task, after a copy of the present state, and touches only the fields it showed ' + JSON.stringify(r));
  });
  const big = { ...data, items: { ...data.items, s2: { ...data.items.s2, desc: '\u05d0\u05d1\u05d2 '.repeat(60000) } } };
  t('32', { data: big }, async p => {
    await before(p, () => { delete window.CompressionStream; }); await p.until(cards); await p.click('#tt-tools'); await p.click('#bk2-now'); await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1, [], 8000);
    const max = await p.run(() => Math.max(...Object.values(window.__m.store.backup_parts || {}).map(x => new Blob([JSON.stringify(x.d)]).size)));
    await other(p, 's2', { desc: 'short' }); await sleep(200); await p.click('#bk2-list .bk-row button'); const back = await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 1);
    ok(max > 0 && max <= 262144 && back, '32 a backup in a browser that cannot compress stays under the 256 KiB of one document, and opens again (' + max + ')');
  });
  t('33', {}, async p => {
    await p.until(cards); await hook(p, 'items', async (real, op, d, id) => { if (op === 'delete' && id !== window.__first && (window.__first || !(window.__first = id))) {throw { code: 'unavailable' };} return real(); });
    await p.click('#relpanel .vb-del'); await p.click('#relpanel .mgr .confirm .danger.solid'); await sleep(900);
    const r = await p.run(() => { const s = window.__m.store; return { left: Object.keys(s.items).length, rel: !!s.releases['1.0'], logged: Object.values(s.log).map(x => x.d.itemId).filter(x => x !== 's1' || window.__first === 's1') }; }); const gone = await p.run(() => window.__first);
    ok(r.left === 4 && r.rel && r.logged.filter(x => x !== gone).length === 0, '33 a version deletion that stopped half way logs only what was really deleted ' + JSON.stringify({ ...r, gone }));
  });
  t('34', {}, async p => {
    await p.until(cards); const n = await p.run(() => { const m = window.__m; const l = m.subs.items; const n = m.subCount; m.subs.items = []; l.forEach(x => x.err({ code: 'resource_exhausted' })); return n; });
    ok(await p.until(n => window.__m.subCount === n + 1, [n], 6000), '34 a live connection that ended because of load comes back too');
  });
  t('35', {}, async p => {
    await before(p, () => { window.__m.mute = true; const use = window.claude.use; window.claude.use = async k => k === 'downloads' ? { save: async f => { window.__file = f; } } : use(k); });
    await p.click('#tt-tools'); await p.click('#bk-json'); await sleep(300);
    const r = await p.run(() => ({ file: !!window.__file, msg: document.getElementById('bk-msg').textContent }));
    ok(r.file && r.msg.includes(T['load.not_confirmed']), '35 a backup file taken before the data arrived says so ' + JSON.stringify(r));
  });
  if (mirrors) {t('36', { data: two }, async p => {
    await before(p, () => { window.__docs = []; const use = window.claude.use; window.claude.use = async k => k === 'mcp' ? { callTool: async (s, tool, a) => { if (tool === 'update_doc') {window.__docs.push(a.requests.map(r => r.insertText ? r.insertText.text : '').join(''));} return { body: { content: [{ endIndex: 1 }] } }; } } : use(k); window.__m.mute = true; });
    await sleep(8000); const early = await p.run(() => window.__docs.length); await p.run(() => { window.__m.mute = false; ['items', 'releases', 'log', 'projects'].forEach(c => window.__m.emit(c)); });
    await p.until(cards); await p.until(() => window.__docs.length, [], 15000); const n = await p.run(() => window.__docs.length);
    await change(p, 'e-status-s1', 'doing'); await sleep(200); await p.click('#pp-btn'); await p.click('#pp-menu .pp-it', 1); await sleep(8000);
    const away = await p.run(n => window.__docs.slice(n).filter(x => x.includes('Second')).length, n); await p.click('#pp-btn'); await p.click('#pp-menu .pp-it', 0); const last = await p.until(n => window.__docs.slice(n).pop(), [n], 15000);
    ok(!early && !away && last && last.includes('PRJ-1'), '36 the copy in Google Docs is never written before the data arrived or with another project, and catches up later ' + JSON.stringify({ early, away, last: !!last }));
  });}
  // ---- blocked by: a list of document ids; whether a task is blocked is worked out on the screen ----
  const waiting = { ...two, items: { ...data.items, s1: { ...data.items.s1, blockedBy: ['s2', 's3', 's5', 'gone', 'abc1'] }, abc1: { ...data.items.s2, project: 'abc', num: 1 } } };
  const chip = (p, id) => p.run(id => { const e = document.querySelector('#items [data-id="' + id + '"] .pill.blk'); return e && e.textContent; }, id);
  // a refresh is put off while the page is busy, so wait for the text and not for a time; what is there in the end is what gets checked
  const chipIs = async (p, id, v) => { await p.until((id, v) => { const e = document.querySelector('#items [data-id="' + id + '"] .pill.blk'); return v ? e && e.textContent === v : !e; }, [id, v]); return chip(p, id); };
  t('38', { data: waiting }, async p => {
    const B = T['card.blocked'].replace('{keys}', '');
    await p.until(cards); const a = await chip(p, 's1'); const none = await chip(p, 's2'); await openCard(p, 'e-blk-s1'); const field = await p.run(() => document.getElementById('e-blk-s1').value);
    await other(p, 's2', { num: 12 }); const moved = await chipIs(p, 's1', B + 'PRJ-12, PRJ-3');
    await other(p, 's2', { status: 'closed' }); const one = await chipIs(p, 's1', B + 'PRJ-3');
    await other(p, 's3', { archived: true }); const free = await chipIs(p, 's1', '');
    await other(p, 's3', { archived: false }); await chipIs(p, 's1', B + 'PRJ-3'); await other(p, 's1', { status: 'closed' }); const done = await chipIs(p, 's1', '');
    const w = await p.run(writes, 'update', 'items');
    ok(a === B + 'PRJ-2, PRJ-3' && !none && field === 'PRJ-2, PRJ-3, PRJ-5' && moved === B + 'PRJ-12, PRJ-3' && one === B + 'PRJ-3' && !free && !done && !w.length, '38 blocked by: shown on the card only while the other task is open, follows its number, and writes nothing ' + JSON.stringify({ a, none, field, moved, one, free, done, w: w.length }));
  });
  t('39', { data: waiting }, async p => {
    await p.until(cards); const toast = () => p.run(() => (document.getElementById('toast') || {}).textContent); const list = () => val(p, 'items', 's1', 'blockedBy');
    await change(p, 'e-blk-s1', 'prj-2  5,PRJ-4'); await sleep(400); const set = await list(); const l = await p.run(writes, 'set', 'log');
    const bad = []; for (const [id, v] of [['s1', 'PRJ-99'], ['s1', 'PRJ-2, PRJ-1'], ['s2', 'PRJ-1'], ['s2', 'ABC-1']]) { await p.run(() => { const e = document.getElementById('toast'); if (e) {e.textContent = '';} }); await change(p, 'e-blk-' + id, v); await sleep(200); bad.push(!!(await toast()) && JSON.stringify(await val(p, 'items', id, 'blockedBy') || null) === JSON.stringify(id === 's1' ? set : null)); }
    await other(p, 's1', { blockedBy: [...set, 's3'] }, true); await change(p, 'e-blk-s1', 'PRJ-4'); await sleep(500); const both = await list();
    ok(JSON.stringify([...set].sort()) === JSON.stringify(['abc1', 'gone', 's2', 's4', 's5']), '39 blocked by: typed as keys, kept as ids, and an entry that is not shown is not lost ' + JSON.stringify(set));
    ok(l.length === 1 && l[0][3].details.startsWith(T['field.blockedBy'] + ': PRJ-2, PRJ-3, PRJ-5, ABC-1 '), '39 blocked by: one log entry, with keys ' + JSON.stringify(l.map(x => x[3].details)));
    ok(bad.every(Boolean), '39 blocked by: an unknown key, the task itself, a loop and another project are refused with a message ' + JSON.stringify(bad));
    ok(JSON.stringify([...both].sort()) === JSON.stringify(['abc1', 'gone', 's3', 's4']), '39 blocked by: a removal here keeps what someone else added meanwhile ' + JSON.stringify(both));
  });
  t('40', { data: waiting }, async p => {
    await p.until(cards); await p.click('#tt-tools'); await p.click('#bk2-now'); await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    await other(p, 's1', { blockedBy: [] }); await chipIs(p, 's1', ''); await p.click('#bk2-list .bk-row button'); await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 1);
    const text = await p.run(() => document.querySelector('#bk2-diff .bk-d').textContent); await p.click('#bk2-all'); await p.click('#bk2-diff .danger.solid'); await p.click('.cf-dlg .danger.solid');
    const back = await saved(p, 's1', 'blockedBy', waiting.items.s1.blockedBy, 6000); await chipIs(p, 's1', T['card.blocked'].replace('{keys}', 'PRJ-2, PRJ-3'));
    await p.run(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__md = t; } } }); }); await p.click('#xp-copy'); const md = await p.until(() => window.__md) || '';
    ok(back && text.includes('PRJ-2') && md.includes(T['field.blockedBy'] + ': PRJ-2, PRJ-3 |'), '40 blocked by: in the backup comparison, restored, and in the export ' + JSON.stringify({ back, text, md: md.split('\n').filter(x => x.includes(T['field.blockedBy'])) }));
  });
  const twins = now => { const c = JSON.parse(JSON.stringify(data)); const at = d => new Date(now - d * 864e5).toISOString(); const mk = (num, title, days) => ({ ...data.items.s1, num, title, createdAt: at(days), updatedAt: at(days) });
    Object.assign(c.items, { a1: mk(41, 'first', 2), a2: mk(41, 'second', 1), b1: mk(42, 'first', 2), b2: mk(42, 'second', 1), o1: mk(43, 'old', 30), o2: mk(43, 'old too', 29) });
    c.log.gone = { ...Object.values(data.log)[0], key: 'PRJ-50', itemId: 'gone', at: at(3) }; return c; };
  t('41', { first: true, data: twins(Date.now()) }, async p => {
    await p.until(cards); await saved(p, 'b2', 'num', 42, 100); const end = Date.now() + 60000; const nums = () => p.run(() => Object.fromEntries(['a1', 'a2', 'b1', 'b2', 'o1', 'o2'].map(k => [k, window.__m.store.items[k].d.num])));
    let n; do { await sleep(500); n = await nums(); } while ((n.a2 === 41 || n.b2 === 42) && Date.now() < end); await sleep(1000); n = await nums();
    const l = await p.run(writes, 'set', 'log');
    ok(n.a1 === 41 && n.b1 === 42 && [n.a2, n.b2].sort().join() === '51,52' && l.length === 2, '41 two tasks with one number, made elsewhere: the later one gets a number that was never used, once ' + JSON.stringify(n));
    ok(n.o1 === 43 && n.o2 === 43, '41 tasks older than a week keep the number people know');
  });
  const many = (n = 400) => { const c = JSON.parse(JSON.stringify(data)); for (let k = 0; k < n; k++) {c.items['m' + k] = { ...data.items.s1, num: 1000 + k, title: 'Task ' + k };} return c; };
  t('42', { alone: true, data: many() }, async p => {
    await p.until(cards); await sleep(1500);
    const r = await p.run(async () => { let busy = 0; const o = new PerformanceObserver(l => l.getEntries().forEach(e => { busy += e.duration; })); const t = performance.now(); o.observe({ type: 'longtask' });
      while (performance.now() - t < 4000) { window.__m.emit('projects'); await new Promise(r => setTimeout(r, 20)); } await new Promise(r => setTimeout(r, 100)); return { busy: Math.round(busy), of: Math.round(performance.now() - t) }; });
    ok(r.busy > 0 && r.busy < r.of / 2, '42 a big board stays usable while many changes arrive: busy ' + r.busy + ' of ' + r.of + ' ms');
  });
  t('43', {}, async p => {
    await p.until(cards); const n = () => p.run(() => document.querySelectorAll('#items .card.item select').length); const c = '#items .card.item'; const none = await n();
    await p.click(c + ' summary'); const one = await n(); await p.click(c + ' .title-row'); await p.click(c + ' .title-row'); const again = await n();
    const s = await p.run(c => { const e = document.querySelector(c); const h = x => Math.round(x.getBoundingClientRect().height); const d = e.querySelector('details'); return { open: d.open, title: h(e.querySelector('.title-row')), out: Math.round(d.getBoundingClientRect().bottom - e.getBoundingClientRect().bottom) }; }, c);
    ok(none === 0 && one === 5 && again === 5 && s.open, '43 the fields of a card are made once, when it opens ' + JSON.stringify({ none, one, again }));
    ok(s.title < 80 && s.out <= 0, '43 an open card has no empty room under its title and holds all its details ' + JSON.stringify(s));
  });
  // ---- saves that cannot succeed, edges of dragging and export, no outside libraries, keyboard only ----
  const toastText = p => p.run(() => { const t = document.getElementById('toast'); return t && !t.hidden ? t.textContent : ''; });
  const starts = (text, key) => text.startsWith(T[key].split('{')[0]) && !!text;
  for (const code of ['invalid_argument', 'quota_exceeded']) {t('49', { first: true }, async p => {
    await p.until(cards); await hook(p, 'items', (real, op, d, id, code) => { window.__tries = (window.__tries || 0) + 1; if (window.__good) {return real();} throw { code }; }, code);
    await change(p, 'e-note-s1', 'a long text'); await sleep(600); const said = await toastText(p); await sleep(56000);
    const tries = await p.run(() => window.__tries); await again(p); await p.until(cards); await openCard(p, 'e-note-s1'); const text = await p.run(() => document.getElementById('e-note-s1').value);
    ok(said === T['msg.not_saved'].replace('{why}', code) && tries <= 2 && text === 'a long text', '49 a save refused for good (' + code + '): said plainly, not sent again and again, and the text stays, also after a reload ' + JSON.stringify({ said, tries, text }));
    await change(p, 'e-note-s1', 'shorter'); ok(await saved(p, 's1', 'note', 'shorter', 3000), '49 the next change to that field is saved');
  });}
  t('50', {}, async p => {
    await p.until(cards); await p.run(() => { window.__m.failWrites = true; }); await change(p, 'e-status-s1', 'doing'); await sleep(300);
    await p.click('.ovr-top h1'); await other(p, 's1', { status: 'fixed' }); await sleep(500); const said = await toastText(p); await p.run(() => { window.__m.failWrites = false; }); await sleep(300);
    const want = T['msg.not_kept'].replace('{name}', data.items.s1.title).replace('{field}', T['field.status']);
    ok(said === want && await val(p, 'items', 's1', 'status') === 'fixed' && await p.run(() => document.querySelector('#items [data-id="s1"] .title-row>.pill').textContent) === T['status.fixed'], '50 an unsaved status that someone else changed meanwhile: theirs stays, and the person is told ' + JSON.stringify(said));
  });
  t('50', {}, async p => {
    await p.until(cards); await hook(p, 'items', async real => { await new Promise(r => setTimeout(r, 700)); return real(); });
    await change(p, 'e-status-s1', 'doing'); await sleep(150); await other(p, 's1', { status: 'fixed' }); await sleep(300); const early = await toastText(p); await sleep(1000);
    ok(!early && await val(p, 'items', 's1', 'status') === 'doing' && !(await toastText(p)), '50 no such message while the save is still on its way and then succeeds ' + JSON.stringify(early));
  });
  t('51', {}, async p => {
    await p.until(cards); await openCard(p, 'e-note-s1'); await p.click('#items .is-open .ci-tog').catch(() => {}); await p.run(() => document.getElementById('e-note-s1').focus()); await p.send('Input.insertText', { text: 'typed' });
    await p.run(() => { delete window.__m.store.items.s1; window.__m.emit('items'); }); await sleep(300); await p.run(() => document.activeElement.blur()); await sleep(400);
    const r = await p.run(() => ({ log: window.__m.writes.filter(w => w[1] === 'log').length, card: !!document.querySelector('#items [data-id="s1"]') })); const said = await toastText(p);
    await p.run(d => { window.__m.apply([{ op: 'set', path: 'items/s1', data: d }]); }, data.items.s1); await p.until(() => !!document.querySelector('#items [data-id="s1"]')); await openCard(p, 'e-note-s1');
    const back = await p.run(() => document.getElementById('e-note-s1').value);
    ok(said === T['msg.gone'] && !r.log && !r.card && back.endsWith('typed'), '51 a task deleted while someone types in it: they are told, nothing is logged, and the text waits as a draft if the task comes back ' + JSON.stringify({ said, ...r, back }));
  });
  const fakeSortable = () => { window.__sorts = []; window.Sortable = { create: (el, o) => { const s = { el, o, destroy() { window.__sorts = window.__sorts.filter(x => x !== s); } }; window.__sorts.push(s); return s; } }; };
  // what the library does when a card is let go: moves the element, then calls back
  const drag = (p, id, to, at) => p.run((id, to, at) => { const item = document.querySelector('#items [data-id="' + id + '"]'); const from = item.parentNode; const box = document.querySelector('#items .col-b[data-col="' + to + '"]'); const idx = () => [...item.parentNode.querySelectorAll('.item')].indexOf(item); const oldDraggableIndex = idx(); const o = window.__sorts.find(s => s.el === from).o;
    o.onStart({}); window.__m.emit('items'); item.remove(); box.insertBefore(item, box.querySelectorAll('.item')[at] || null); o.onEnd({ item, from, to: box, oldDraggableIndex, newDraggableIndex: idx() }); }, id, to, at);
  const order = (p, col) => p.run(col => [...document.querySelectorAll('#items .col-b[data-col="' + col + '"] .item')].map(c => c.dataset.id), col);
  const row = { ...data, items: Object.fromEntries(['k1', 'k2', 'k3'].map((k, i) => [k, { ...data.items.s1, num: i + 1, title: k, status: 'new' }])) };
  t('52', { data: row }, async p => {
    await before(p, fakeSortable); await p.until(cards); const a = await order(p, 'todo');
    await drag(p, 'k3', 'todo', 1); await sleep(400); const up = await order(p, 'todo'); const quiet = (await p.run(writes, 'set', 'log')).length;
    await drag(p, 'k3', 'doing', 0); await sleep(400); const there = [await order(p, 'doing'), await val(p, 'items', 'k3', 'status')];
    await drag(p, 'k3', 'todo', 0); await sleep(400); const back = [await order(p, 'todo'), await val(p, 'items', 'k3', 'status')]; const l = (await p.run(writes, 'set', 'log')).map(w => w[3].action);
    await again(p); await p.until(cards);
    ok(a.join() === 'k1,k2,k3' && up.join() === 'k1,k3,k2' && !quiet, '52 dragging inside a column changes the order only, without a log entry ' + JSON.stringify({ a, up, quiet }));
    ok(there[0].join() === 'k3' && there[1] === 'doing' && back[0].join() === 'k3,k1,k2' && back[1] === 'new' && l.join() === [T['action.moved'], T['action.moved']].join(), '52 dragging to another column and back changes the status, the place and the log ' + JSON.stringify({ there, back, l }));
  });
  t('52', { data: row, canWrite: false, owner: false }, async p => {
    await before(p, fakeSortable); await p.until(cards); await sleep(300); await drag(p, 'k3', 'doing', 0); await sleep(400);
    ok((await order(p, 'todo')).length === 3 && await toastText(p) === T['msg.no_connection'] && await p.run(() => !window.__m.writes.length), '52 without edit access a dragged card goes back to its place, with a message');
  });
  const xs = { ...waiting, items: { ...waiting.items, s2: { ...waiting.items.s2, title: 'a "quoted", title', desc: 'line 1\nline 2', due: '2020-01-20', labels: ['ios', 'web'] }, s3: { ...waiting.items.s3, title: '=1+1' }, s5: { ...waiting.items.s5, archived: true } } };
  t('53', { data: xs }, async p => {
    await before(p, () => { window.__files = {}; const use = window.claude.use; window.claude.use = async k => k === 'downloads' ? { save: async f => { window.__files[f.filename.split('.').pop()] = f.data; } } : use(k); });
    await p.until(cards); await sleep(300); await p.click('#tt-tools'); for (const k of ['xp-md', 'xp-txt', 'bk-json', 'bk-csv']) {await p.click('#' + k);} await sleep(300);
    const f = await p.run(() => window.__files); const I = xs.items; const main = Object.keys(I).filter(k => k !== 'abc1'); const live = main.filter(k => !I[k].archived); const has = (text, w) => text.includes(w);
    const lineOf = (text, k) => text.split('\n').find(l => new RegExp('^(- )?(\\[.\\] )?(\\*\\*)?PRJ-' + I[k].num + ' ').test(l)) || ''; const md = f.md || ''; const txt = f.txt || '';
    const bad = live.filter(k => !lineOf(md, k).includes(I[k].title) || !lineOf(txt, k).includes(I[k].title) || (I[k].type !== 'request' && !lineOf(md, k).startsWith(['closed', 'wont'].includes(I[k].status) ? '- [x] **' : '- [ ] **')));
    ok(!bad.length && has(md, '## ' + T['export.archive'].replace('{n}', 1) + '\n- PRJ-5 ') && has(md, T['export.desc'].replace('{text}', 'line 1 line 2')) && has(md, T['export.overdue']) && has(md, T['field.blockedBy'] + ': PRJ-2, PRJ-3') && has(md, '## ' + T['export.log']) && !has(md, 'ABC-1 ') && !/undefined|\[object|\{\w+\}/.test(md), '53 the Markdown file: every task of the project with its state, text, dates and links, the archive and the log ' + JSON.stringify(bad));
    ok(!/\*\*|^#/m.test(txt) && has(txt, '[ ] PRJ-') && txt.split('\n').length === md.split('\n').length, '53 the text file: the same lines without the marks');
    const rows = []; { let r = ['']; let q = false; const s = f.csv.slice(1).replace(/\r\n/g, '\u0000'); for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"' && s[i + 1] === '"') { r[r.length - 1] += '"'; i++; } else if (c === '"') {q = false;} else {r[r.length - 1] += c;} } else if (c === '"') {q = true;} else if (c === ',') {r.push('');} else if (c === '\u0000') { rows.push(r); r = ['']; } else {r[r.length - 1] += c;} } rows.push(r); }
    const at = k => rows[0].indexOf(T[k]); const r2 = rows.find(r => r[0] === 'PRJ-2') || [];
    ok(f.csv.charCodeAt(0) === 0xfeff && rows.length === main.length + 1 && rows.every(r => r.length === rows[0].length) && r2[at('field.title')] === I.s2.title && r2[at('field.desc')] === I.s2.desc && r2[at('field.labels')] === 'ios, web' && rows.find(r => r[0] === 'PRJ-1')[at('field.blockedBy')] === 'PRJ-2, PRJ-3' && rows.find(r => r[0] === 'PRJ-3')[at('field.title')] === "'=1+1", '53 the CSV file: a row for every task, quotes and line breaks kept, no text that a spreadsheet would run ' + JSON.stringify(r2.slice(0, 5)));
    const j = JSON.parse(f.json); const s = j.items.find(x => x.id === 's2');
    ok(j.format === 'board-backup/2' && j.items.length === Object.keys(I).length && s.key === 'PRJ-2' && s.desc === I.s2.desc && j.releases.length === Object.keys(xs.releases).length && j.projects.length === 1 && j.log.length === Object.keys(xs.log).length, '53 the backup file: every project, version, task and log entry');
    // and back: the file is read again, and brings back what changed since
    await other(p, 's2', { title: 'broken' }); await sleep(200); await p.run(t => { const d = new DataTransfer(); d.items.add(new File([t], 'b.json', { type: 'application/json' })); const i = document.getElementById('bk2-file'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); }, f.json);
    await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length); const n = await p.run(() => document.querySelectorAll('#bk2-diff .bk-d').length); await p.click('#bk2-0'); await p.click('#bk2-diff .danger.solid'); await p.click('.cf-dlg .danger.solid');
    ok(n === 1 && await saved(p, 's2', 'title', I.s2.title, 6000), '53 the backup file is read again, shows the one task that changed and restores it (' + n + ')');
  });
  t('54', {}, async p => {   // the test browser reaches no other site: this is the page with the libraries blocked
    await p.until(cards); await sleep(500); const none = await p.run(() => !window.Sortable && !window.html2canvas); const before = await toastText(p);
    const r = await p.run(() => { const b = document.querySelector('#items .mini .title-row').getBoundingClientRect(); return { x: b.x + 40, y: b.y + 8 }; }); await p.move(r.x, r.y);
    await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 }); await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + 30, y: r.y, button: 'left', buttons: 1 }); await sleep(100); const said = await toastText(p); await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x + 30, y: r.y, button: 'left', clickCount: 1 });
    await change(p, 'e-status-s1', 'doing'); const st = await saved(p, 's1', 'status', 'doing', 3000); const col = await order(p, 'doing');
    await p.click('#tt-tools'); await p.click('#xp-pdf'); const pdf = await p.until(s => { const m = document.getElementById('xp-msg').textContent; return m && m !== s && m; }, [T['export.making_pdf']], 8000); const left = await p.run(() => !!document.querySelector('.xp-host'));
    await p.click('#bk2-now'); const bk = await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    ok(none && !before && said === T['msg.no_drag'] && st && col.includes('s1') && starts(String(pdf), 'export.pdf_failed') && !left && bk, '54 with the outside libraries blocked: dragging and PDF say so, and status, export and backup work ' + JSON.stringify({ none, before, said, col, pdf, left }));
  });
  t('55', {}, async p => {
    await p.until(cards); const press = async (key, code, shift, text) => { for (const type of ['keyDown', 'keyUp']) {await p.send('Input.dispatchKeyEvent', { type, key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: code, modifiers: shift ? 8 : 0, ...(type === 'keyDown' && text && { text }) });} await sleep(60); };
    const bad = []; const at = () => p.run(() => { const e = document.activeElement; const b = e.getBoundingClientRect(); const ring = e => { const s = getComputedStyle(e); return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none'; }; return { id: e.id, cls: e.className, tag: e.tagName, card: ((e.closest && e.closest('[data-id]')) || { dataset: {} }).dataset.id, seen: ring(e) || e.type === 'date' /* the browser marks its own calendar button inside it */ || (e.parentElement.matches('.fdd,.upl') && ring(e.parentElement)), on: b.width > 0 && b.bottom > 0 && b.top < innerHeight }; });
    const tabTo = async (test, max, shift) => { for (let k = 0; k < max; k++) { await press('Tab', 9, shift); const x = await at(); if (x.tag !== 'BODY' && x.tag !== 'HTML' && !(x.seen && x.on)) {bad.push(x);} if (test(x)) {return x;} } return null; };
    const sum = await tabTo(x => x.tag === 'SUMMARY' && x.card === 's1', 80); await press('Enter', 13, false, '\r'); const open = await p.run(() => !!document.querySelector('#items [data-id="s1"] details[open]'));
    await tabTo(x => x.cls === 'ci-tog', 5); await press('Enter', 13, false, '\r');
    const note = await tabTo(x => x.id === 'e-note-s1', 40); await p.send('Input.insertText', { text: 'by keyboard' }); await press('Tab', 9); const kept = await saved(p, 's1', 'note', data.items.s1.note ? data.items.s1.note + 'by keyboard' : 'by keyboard', 3000);
    await press('Escape', 27); const shut = await p.run(() => !document.querySelector('#items details[open]')); const home = await at();
    const fl = await tabTo(x => x.cls === 'fl-open' && x.card === 's1', 3, true); await press('Enter', 13, false, '\r'); const win = await p.run(() => !!document.querySelector('#fl-back')); await tabTo(x => /card-close/.test(x.cls), 60); await press('Enter', 13, false, '\r'); const gone = await p.run(() => !document.querySelector('#fl-back')); const ret = await at();
    ok(sum && open && note && kept && shut && home.tag === 'SUMMARY' && home.card === 's1' && fl && win && gone && ret.cls === 'fl-open' && ret.card === 's1' && !bad.length, '55 by keyboard only: a card is found, opened, changed, saved and closed, on the board and in its window, and the focus is always in sight ' + JSON.stringify({ sum: !!sum, open, note: !!note, kept, shut, home, fl: !!fl, win, gone, ret, bad: bad.slice(0, 4) }));
  });
  t('56', { data: { ...data, items: { ...data.items, s4: { ...data.items.s4, answer: 'A long answer. '.repeat(40) } } } }, async p => {
    await p.until(cards); await p.click('#items [data-id="s4"] summary'); const h = () => p.run(() => { const e = document.querySelector('#items [data-id="s4"] .answer'); return e.scrollHeight - e.clientHeight; });
    const cut = await h(); await p.click('#items [data-id="s4"]>button.link'); const whole = await h();
    await p.click('#items .is-open .acts button', await p.run(s => [...document.querySelectorAll('#items .is-open .acts button')].findIndex(b => b.textContent === s), T['card.archive'])); await p.click('.cf-dlg button', 1);
    const stays = await p.run(() => !!document.querySelector('#items [data-id="s4"] details[open]') && !document.querySelector('.cf-dlg'));
    ok(cut > 0 && whole <= 1 && stays, '56 in columns too, an open card shows a long answer whole, and saying no to a question about the card leaves it open ' + JSON.stringify({ cut, whole, stays }));
  });
  const lost = { ...data, items: { ...data.items, s1: { ...data.items.s1, release: '7.7' } } };
  t('57', { data: lost }, async p => {
    await p.until(cards); await p.click('#relpanel .vb-pick'); await p.click('#vb-menu button', await p.run(s => [...document.querySelectorAll('#vb-menu button')].findIndex(b => b.textContent.startsWith(s)), T['rel.none']));
    const seen = await p.until(() => !!document.querySelector('#items [data-id="s1"]')); if (seen) {await openCard(p, 'e-release-s1');} const rel = await p.run(() => (document.getElementById('e-release-s1') || {}).value);
    ok(seen && rel === 'none', '57 a task whose version was deleted is under "no release", not hidden ' + JSON.stringify({ seen, rel }));
  });
  t('57', {}, async p => {
    await p.until(cards); await p.click('#relpanel .mgr-btn'); await p.select('#r-st', 'released'); await p.click('.cf-dlg button'); await sleep(400);
    const r = await p.run(() => window.__m.store.releases['1.0'].d); ok(r.status === 'released' && /^\d{4}-\d\d-\d\d$/.test(r.releasedAt), '57 a version set to released from the list gets its release date too ' + JSON.stringify([r.status, r.releasedAt]));
  });
  // text in the database is written by people: a value of a wrong form must stay text in the PDF too
  const evil = many(600); evil.items.s1 = { ...evil.items.s1, title: '<img src=x>', desc: '<b>bold</b>', sev: '"><img src=x onerror="window.__ran=1">' };
  t('58', { data: evil }, async p => {
    await before(p, () => {
      window.html2canvas = async (host, o) => { window.__xp = { tall: host.offsetHeight, scale: o.scale, foreign: host.querySelectorAll('img,b b,.xp-d b,script').length, text: host.textContent.includes('<img src=x>') }; const c = document.createElement('canvas'); c.width = c.height = 10; return c; };
      window.jspdf = { jsPDF: function () { this.internal = { pageSize: { getWidth: () => 595, getHeight: () => 842 } }; this.addImage = this.addPage = () => {}; this.output = () => new ArrayBuffer(1); } };
    });
    await p.until(cards); await p.click('#tt-tools'); await p.click('#xp-pdf'); const r = await p.until(() => window.__xp) || {}; await sleep(300); const ran = await p.run(() => !!window.__ran);
    ok(r.text && !r.foreign && !ran, '58 PDF: what people wrote stays text and is never run ' + JSON.stringify({ ...r, ran }));
    ok(r.tall * r.scale <= 65535 && r.tall * 2 > 65535, '58 PDF of a long board: the picture stays under the 65,535 pixels a browser can draw, or it would be blank ' + JSON.stringify([r.tall, r.scale]));
  });
  for (const width of [1280, 390]) {t('61', { width, data: { ...data, items: { ...data.items, s1: { ...data.items.s1, title: 'A long title '.repeat(12) } } } }, async p => {
    await p.until(cards);
    const r = await p.run(() => { const c = document.querySelector('#items [data-id="s1"]'); const q = s => c.querySelector('.title-row ' + s).getBoundingClientRect(); const row = c.querySelector('.title-row').getBoundingClientRect(); const t = q('h3'); const top = [q('.key'), q('.pill'), q('.pill[class*=st-]'), q('.fl-open')];
      return { lost: Math.round(row.width - t.width), under: top.every(x => x.bottom - 4 <= t.top + 1), apart: top.every((x, i) => top.every((y, j) => i === j || x.right <= y.left + 1 || y.right <= x.left + 1)), cut: c.querySelector('h3').scrollWidth > c.querySelector('h3').clientWidth }; });
    ok(!r.lost && r.under && r.apart && r.cut, '61 at ' + width + ': the title of a card has the whole line under its key and status ' + JSON.stringify(r));
  });}
  const deleted = { ...data, log: { ...data.log, gone: { ...Object.values(data.log)[0], key: 'PRJ-50', itemId: 'gone' } } };
  for (const comes of [true, false]) {t('59', { data: deleted, mute: true }, async p => {
    await p.run(() => { const m = window.__m; m.mute = false; m.emit('items'); m.emit('releases'); m.mute = true; }); await p.until(cards);
    await p.click('#btn-create'); await p.type('#f-title', 'early'); await p.click('#f-submit'); await sleep(600); const early = (await p.run(writes, 'set', 'items')).length;
    if (comes) {await p.run(() => { window.__m.mute = false; window.__m.emit('log'); });}
    const num = await p.until(() => (window.__m.writes.find(w => w[0] === 'set' && w[1] === 'items') || [])[3]?.num, [], 9000); const next = Math.max(...Object.values(data.items).map(x => x.num)) + 1;
    ok(!early && num === (comes ? 51 : next), comes ? '59 a task made before the log arrived waits for it, and does not take the number of a deleted task (' + num + ')' : '59 a log that never arrives does not stop a new task (' + num + ')');
  });}
  t('60', {}, async p => {
    await p.until(cards); await p.until(() => Object.keys(window.__m.store.backups || {}).length === 1, [], 15000); await p.click('#tt-tools');   // the daily copy is there first
    const count = () => p.run(() => [Object.keys(window.__m.store.backups).length, Object.keys(window.__m.store.backup_parts).length]); const was = await count();
    await hook(p, 'backups', (real, op) => op === 'set' ? Promise.reject({ code: 'quota_exceeded' }) : real()); await p.click('#bk2-now');
    const said = await p.until(s => { const x = document.getElementById('bk2-msg'); return x && x.textContent.startsWith(s) && x.textContent; }, [T['backup.failed'].split('{')[0]], 12000); const left = await count(); const tried = (await p.run(writes, 'set', 'backup_parts')).length;
    ok(said && tried > was[1] && JSON.stringify(left) === JSON.stringify(was), '60 a backup that failed in the middle says so and leaves no parts behind ' + JSON.stringify({ said, was, left, tried }));
  });
  // ---- where the board's data may go: nothing written by people may make the page load, open or run something elsewhere ----
  const far = { ...data, projects: { ...(data.projects || {}), px: { name: 'Far', symbol: 'FAR', icon: 'http://127.0.0.1:9/track.png', createdAt: '2026-01-01T00:00:00.000Z' } },
    items: { ...data.items, s1: { ...data.items.s1, branch: '../../../someone/else', files: [{ id: '../../track', name: 'a.png', type: 'image/png' }] } } };
  t('62', { data: far }, async p => {
    await p.until(cards); await openCard(p, 'e-note-s1'); await p.click('#pp-btn'); await sleep(200);
    const r = await p.run(() => ({ img: [...document.querySelectorAll('img')].map(i => i.getAttribute('src') || '').filter(s => /^https?:|\.\./.test(s)), link: [...document.querySelectorAll('a[href]')].map(a => a.href).filter(h => /someone\/else/.test(h)) }));
    ok(!r.img.length && !r.link.length, '62 a picture address, file id or branch name in the data never leads outside the board ' + JSON.stringify(r));
  });
  t('63', {}, async p => {
    await before(p, () => { window.__s = []; const add = Node.prototype.appendChild; Node.prototype.appendChild = function (n) { if (n && n.tagName === 'SCRIPT' && n.src) { window.__s.push([n.src, n.integrity, n.crossOrigin]); setTimeout(() => n.onerror && n.onerror(), 0); return n; } return add.call(this, n); }; });
    await p.until(cards); await p.click('#tt-tools'); await p.click('#xp-pdf'); const s = await p.until(() => window.__s.length && window.__s) || [];
    ok(s.length && s.every(x => /^sha512-.{86}==$/.test(x[1]) && x[2] === 'anonymous'), '63 a library from the internet runs only if it is the exact file that was checked ' + JSON.stringify(s));
  });
  t('64', {}, async p => {
    const kept = () => Object.keys(localStorage).filter(k => /_(cache1|drafts)$/.test(k) && localStorage.getItem(k) !== '{}').length;
    await p.until(cards); const had = await p.until(kept, [], 6000);
    await p.click('#tt-set'); await p.click('#keep-on'); const gone = await p.run(kept);
    await p.run(() => window.__m.emit('items')); await sleep(3600); const later = await p.run(kept); await again(p); await p.until(cards); await sleep(3600); const after = await p.run(kept);
    ok(had && gone === 0 && later === 0 && after === 0, '64 "keep a copy in this browser" turned off: the copy goes at once and does not come back, also after a reload ' + JSON.stringify([had, gone, later, after]));
  });
  t('65', {}, async p => {
    await p.until(cards); await p.until(() => Object.keys(localStorage).some(k => /_cache1$/.test(k)), [], 6000);
    await p.run(() => { const k = Object.keys(localStorage).find(k => /_cache1$/.test(k)); const c = JSON.parse(localStorage.getItem(k)); c.at = '2020-01-01T00:00:00.000Z'; localStorage.setItem(k, JSON.stringify(c)); window.__old = k; });
    await before(p, () => { const k = Object.keys(localStorage).find(k => /_cache1$/.test(k)); window.__was = k; window.claude = undefined; Object.defineProperty(window, 'claude', { value: undefined }); });
    await sleep(800); const r = await p.run(() => ({ n: document.querySelectorAll('#items .card.item').length, left: Object.keys(localStorage).some(k => /_cache1$/.test(k)) }));
    ok(r.n === 0 && !r.left, '65 a copy in the browser that is older than two weeks is not shown and is removed ' + JSON.stringify(r));
  });
  t('66', {}, async p => {
    await before(p, () => { window.__up = []; const use = window.claude.use; window.claude.use = async k => k === 'assets' ? { list: async () => ({ assets: [] }), upload: async (b, o) => { window.__up.push({ size: b.size, type: o.type, secret: /GPS-SECRET/.test(await b.text()) }); return { id: 'a'.repeat(32), contentType: o.type }; } } : use(k); });
    await p.until(cards);
    const r = await p.run(async () => { const c = document.createElement('canvas'); c.width = 40; c.height = 20; const b = await new Promise(f => c.toBlob(f, 'image/jpeg')); const a = new Uint8Array(await b.arrayBuffer()); const tag = new TextEncoder().encode('Exif\0\0GPS-SECRET');
      const f = new File([a.slice(0, 2), new Uint8Array([255, 225, 0, tag.length + 2]), tag, a.slice(2)], 'IMG_1.jpg', { type: 'image/jpeg' }); const d = new DataTransfer(); d.items.add(f); const i = document.getElementById('f-files'); document.getElementById('btn-create').click(); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); return /GPS-SECRET/.test(await f.text()); });
    await p.type('#f-title', 'with a photo'); await p.click('#f-submit'); const u = await p.until(() => window.__up && window.__up[0]) || {};
    ok(r && u.size > 100 && u.type === 'image/jpeg' && !u.secret, '66 a photo is uploaded without the place and device details hidden in it ' + JSON.stringify(u));
  });
  // ---- the tour: opens by itself on a first visit only, points at real controls, leaves nothing behind ----
  const page = fs.readFileSync(built, 'utf8');
  if (page.includes('.tour{')) {
    const STOPS = ['new', 'card', 'filter', 'release', 'log']; const BOX = 'body>.vb-menu[role=dialog]'; const words = s => T['tour.' + s];
    const isOpen = (p, ms = 3000) => p.until(b => !!document.querySelector(b), [BOX], ms); const press = (p, k) => p.click(BOX + ' button', k);   // 0 next, 1 previous, 2 close
    const enter = async p => { for (const type of ['keyDown', 'keyUp']) {await p.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' && { text: '\r' }) });} await sleep(80); };
    // the one control pointed at: on the screen, not under the bubble, and the bubble whole on the screen
    const look = p => p.run(b => { const box = document.querySelector(b); const at = [...document.querySelectorAll('[style*=outline]')].filter(e => getComputedStyle(e).outlineStyle === 'solid'); if (!box) {return { open: false, marks: at.length };}
      const e = at[0]; const r = e && e.getBoundingClientRect(); const q = box.getBoundingClientRect(); const hit = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { open: true, marks: at.length, seen: !!hit && e.contains(hit), apart: !!r && (q.top >= r.bottom || q.bottom <= r.top), whole: q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight, text: box.querySelector('p').textContent }; }, BOX);
    const good = (x, s) => x.open && x.marks === 1 && x.seen && x.apart && x.whole && x.text.endsWith(words(s));
    const state = p => p.run(() => JSON.stringify([[...document.querySelectorAll('#fbar select, #q')].map(e => e.value), document.getElementById('shell').dataset.tab, document.getElementById('pane-tasks').dataset.tt, document.getElementById('pane-tasks').scrollTop, document.querySelectorAll('#items details[open]').length, document.activeElement.id || document.activeElement.className || document.activeElement.tagName, Object.keys(localStorage).filter(k => !/_tour$|_cache1$|_bk_day$/.test(k)).sort()]));
    const writeN = p => p.run(() => window.__m.writes.length);
    for (const [width, dark] of [[1280, false], [390, true]]) {t('44', { width, dark, tour: true }, async p => {
      await p.until(cards); const opened = await isOpen(p); const was = (await state(p)).replace('"primary"', '"BODY"'); const bad = [];   // it opened over a page without focus
      for (const s of STOPS) { const x = await look(p); if (!good(x, s)) {bad.push([s, x]);} if (s === 'filter') { await press(p, 1); const y = await look(p); if (!good(y, 'card')) {bad.push(['back', y]);} await press(p, 0); await p.run(b => document.querySelector(b + ' button').focus(), BOX); } await enter(p); }
      const end = await look(p); const now = await state(p); const n = await writeN(p);
      ok(opened && !bad.length && !end.open && !end.marks && n === 0 && now === was, '44 the tour at ' + width + ': opens on a first visit, every stop points at one control in sight, by keyboard, and it writes and changes nothing ' + JSON.stringify({ opened, bad, end, n, was, now }));
    });}
    for (const width of [1280, 390]) {t('45', { width, height: 420 }, async p => {
      await p.until(cards); const none = !(await isOpen(p, 1500)); const bad = []; const phone = width <= 960; const open = async () => { if (!phone) {return p.click('.tour');} await p.click('#tt-set'); await p.click('#set-tour'); };   // a phone has no "?", the settings open the tour
      for (let k = 0; k < STOPS.length; k++) {
        await open(); await p.key('Escape', 27); await p.run(y => { document.getElementById('pane-tasks').scrollTop = y; }, phone ? 0 : 60); const was = await state(p);
        await open(); for (let j = 0; j < k; j++) {await press(p, 0);} const x = await look(p); await p.key('Escape', 27); const end = await look(p); const now = await state(p);
        if (!x.open || !x.text.endsWith(words(STOPS[k])) || end.open || end.marks || now !== was || !was.includes(phone ? '"tt-set"' : '"tour"')) {bad.push([k, x, end, was, now]);}
      }
      ok(none && !bad.length, '45 at ' + width + ': a later visit opens no tour, "?" does, and Escape at any stop gives back the page and the focus ' + JSON.stringify({ none, bad }));
    });}
    t('46', { tour: true }, async p => {
      const first = await isOpen(p); await again(p); await p.until(cards); const second = !(await isOpen(p, 1500));   // reloaded in the middle of it
      await p.run(() => localStorage.clear()); await before(p, () => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } })); await p.until(cards); const blocked = !(await isOpen(p, 1500));
      ok(first && second && blocked, '46 the tour opens by itself once, also after a reload in the middle, and never where the browser keeps nothing ' + JSON.stringify({ first, second, blocked }));
    });
    for (const what of ['#q', '#pp-btn']) {t('46', { tour: true, mute: true }, async p => {
      await p.click(what); await p.run(() => { window.__m.mute = false; ['items', 'releases', 'log', 'projects'].forEach(c => window.__m.emit(c)); }); await p.until(cards);
      ok(!(await isOpen(p, 1500)) && !(await p.run(() => Object.keys(localStorage).some(k => /_tour$/.test(k)))), '46 no tour by itself over what the person has started on: ' + what);
    });}
    t('47', { tour: true, data: { ...data, items: {} } }, async p => {
      await isOpen(p); const seen = []; for (let k = 0; k < 9; k++) { const x = await look(p); if (!x.open) {break;} seen.push(STOPS.find(s => good(x, s)) || x); await press(p, 0); }
      ok(seen.join() === 'new,filter,release,log', '47 the tour of an empty board passes over the card and ends ' + JSON.stringify(seen));
    });
    t('47', { tour: true }, async p => {
      await isOpen(p); await press(p, 0); const id = Object.keys(data.items)[0]; await other(p, id, { title: 'changed meanwhile' }); await p.until(() => document.querySelector('#items').textContent.includes('changed meanwhile')); await sleep(500); const live = await look(p);
      await p.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 700, deviceScaleFactor: 1, mobile: false }); await sleep(500); const small = await look(p);
      await press(p, 0); await p.run(() => { for (const i of ['fbar', 'flt-btn']) {document.getElementById(i).style.setProperty('display', 'none', 'important');} }); await sleep(500); const moved = await look(p);
      ok(good(live, 'card') && good(small, 'card') && good(moved, 'release'), '47 the tour follows its control when the board is drawn again or resized, and moves on when it is gone ' + JSON.stringify({ live, small, moved }));
    });
    if (page.includes('function makeEggs(')) {for (const less of [false, true]) {t('48', {}, async p => {
      await p.until(cards); if (!less) {await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });}
      await p.click('.tour'); for (let k = 0; k < STOPS.length; k++) {await press(p, 0);}
      const egg = await p.until(() => !!document.querySelector('.egg-layer'), [], 1000); const n = await writeN(p);
      ok(egg === !less && n === 0, '48 the last button of the tour ' + (less ? 'plays nothing when less motion is asked' : 'plays an animation and changes no task') + ' ' + JSON.stringify({ egg, n }));
    });}}
  }
  // ---- 0.1.2: faults that were already out ----
  const kept = p => p.run(k => localStorage.getItem(k) || '', LS);
  const gone = (p, id) => p.run(id => { delete window.__m.store.items[id]; window.__m.emit('items'); }, id);
  const lines = p => p.run(() => [...document.querySelectorAll('#aside:not([hidden]) .aside-row')].map(e => e.textContent));
  const failing = (p, on) => p.run(on => { window.__m.failWrites = on; }, on);
  // delete a task the way a person does: in its open card, "Delete", then "Yes"
  const remove = async (p, id) => { await openCard(p, 'e-note-' + id); await p.run(id => { let e = document.getElementById('e-note-' + id); while (!e.querySelector('button.danger')) {e = e.parentElement;} e.querySelector('button.danger').click(); e.querySelector('.confirm button.danger').click(); }, id); };
  const LONG_NOTE = 'This note was typed while nothing could be saved. '.repeat(3) + 'And then the end of a long note';

  t('120', {}, async p => {
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', LONG_NOTE); await sleep(300);
    await gone(p, 's2'); await sleep(2000);
    const inBrowser = (await kept(p)).includes('the end of a long note'); const said = await lines(p);
    const btns = await p.run(() => ['.aside-copy', '.aside-del'].map(s => !!document.querySelector('#aside ' + s)).join());
    await before(p, () => { delete window.__m.store.items.s2; }); await p.until(cards); await sleep(500); const after = await lines(p);
    await p.run(d => { window.__m.store.items.s2 = { v: 9, d }; window.__m.emit('items'); }, data.items.s2);
    const written = await p.until(v => window.__m.store.items.s2.d.note === v, [LONG_NOTE], 40000);
    const cleared = await p.until(() => !document.querySelector('#aside .aside-row'), [], 5000);
    ok(LONG_NOTE.length > 140 && inBrowser && said.length === 1 && said[0].includes(data.items.s2.title) && btns === 'true,true' && after.length === 1 && written && cleared,
      '120 a text whose task somebody else deleted is kept, shown also after a reload, and written when the task is back ' + JSON.stringify({ inBrowser, said, btns, after: after.length, written, cleared }));
  });
  t('120', {}, async p => {
    await p.until(cards); await change(p, 'e-note-s1', 'already saved'); await saved(p, 's1', 'note', 'already saved'); await sleep(300); await gone(p, 's1');
    await failing(p, true); await change(p, 'e-status-s2', 'approved'); await sleep(300); await gone(p, 's2'); await sleep(1500);
    const quiet = (await lines(p)).length;
    await change(p, 'e-note-s3', 'waits on a task I delete'); await sleep(300); await remove(p, 's3'); await sleep(1000);
    const keptAfterFail = (await kept(p)).includes('waits on a task I delete'); const still = await val(p, 'items', 's3');
    await failing(p, false); await p.until(cards); await remove(p, 's3'); await p.until(() => !window.__m.store.items.s3); await sleep(1500);
    const mine = (await lines(p)).length; const left = (await kept(p)).includes('waits on a task I delete');
    ok(quiet === 0 && keptAfterFail && still && mine === 0 && !left, '120 no line for a change already saved, a status, or a task this person deleted; a deletion that fails keeps the waiting text ' + JSON.stringify({ quiet, keptAfterFail, still, mine, left }));
  });
  t('120', {}, async p => {
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', 'thrown away on purpose'); await sleep(300); await gone(p, 's2'); await sleep(1000);
    await p.click('#aside .aside-del'); await p.click('.cf-dlg .danger.solid'); await sleep(300);
    const none = (await lines(p)).length === 0; const left = await p.run(k => { const l = JSON.parse(localStorage.getItem(k) || '{}'); return JSON.stringify([l.aside, l.items]).includes('thrown away on purpose'); }, LS);
    ok(none && !left, '120 "Delete" on the line throws the kept text away, after asking ' + JSON.stringify({ none, left }));
  });
  t('120', {}, async p => {
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', 'to copy by hand'); await sleep(300); await gone(p, 's2'); await sleep(1500);
    await p.run(() => { if (navigator.clipboard) {navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'));} });
    await p.click('#aside .aside-copy'); await sleep(300);
    await p.run(() => { window.__box = document.querySelector('#aside textarea'); window.__m.emit('items'); }); await sleep(800);
    const r = await p.run(() => ({ box: !!window.__box, stays: !!window.__box && window.__box.isConnected, text: !!window.__box && window.__box.value.includes('to copy by hand') }));
    ok(r.box && r.stays && r.text, '120 the box to copy by hand stays while the board redraws ' + JSON.stringify(r));
  });
  // an edit that 0.1.1 left waiting has no name of its task with it: one is taken from the log, and never the id is shown
  t('120', { data: { ...data, log: { ...data.log, old8: { at: '2026-01-01T10:00:00.000Z', who: 'Dana', col: 'items', itemId: 'gone8', key: 'PRJ-9', title: 'An older task', action: 'x', details: '' } } } }, async p => {
    await before(p, k => { const e = text => ({ t: Date.now(), d: { note: text }, b: { note: [''] }, s: {} }); localStorage.setItem(k, JSON.stringify({ items: { gone8: e('first kept'), gone9: e('second kept') } })); }, LS);
    await p.until(cards); await p.until(() => document.querySelectorAll('#aside .aside-row').length === 2, [], 8000);
    const said = await lines(p); const all = said.join(' | ');
    ok(said.length === 2 && all.includes('PRJ-9 An older task') && all.includes(T['aside.unnamed']) && !/gone[89]/.test(all), '120 a kept text of the version before names its task by the log, or says "a task" ' + JSON.stringify(said));
  });

  // A saves a line, and B, who read before that, writes over it
  const overwrite = (p, ms, note) => hook(p, 'items', (real, op, d, id, ms, note) => {
    if (op !== 'update' || id !== 's2' || !d.note || window.__b) {return real();} window.__b = 1;
    return real().then(() => { setTimeout(() => { const m = window.__m; m.apply([{ op: 'update', path: 'items/s2', ifVersion: m.store.items.s2.v, data: { note, updatedAt: new Date().toISOString() } }]); window.__over = 1; }, ms); });
  }, ms, note);
  for (const ms of [0, 30, 150, 600, 2500]) {t('121', { data: withNote }, async p => {
    await p.until(cards); await overwrite(p, ms, 'a\nb\nline of B'); await change(p, 'e-note-s2', 'a\nb\nline of A');
    const once = n => ['line of A', 'line of B'].every(x => n.split(x).length === 2);
    await p.until(() => window.__over && ['line of A', 'line of B'].every(x => window.__m.store.items.s2.d.note.includes(x)), [], 40000); const first = await val(p, 'items', 's2', 'note'); await sleep(8000); const later = await val(p, 'items', 's2', 'note');
    ok(once(first) && first === later, '121 two people add to one note ' + ms + ' ms apart: both lines stay, once ' + JSON.stringify({ first, later }));
  });}
  t('121', { data: withNote }, async p => {
    await p.until(cards); await overwrite(p, 8000, 'a\nb\nother'); await change(p, 'e-note-s2', 'a\nb\nline of A'); await p.until(() => window.__over, [], 20000); await sleep(25000);
    const v = await val(p, 'items', 's2', 'note');
    ok(v === 'a\nb\nother', '121 a line taken away 8 seconds later stays away ' + JSON.stringify(v));
  });
  t('121', {}, async p => {
    await p.until(cards); await p.click('#btn-create'); await p.type('#f-title', 'made just now'); await p.run(() => { document.getElementById('f-desc').value = 'first words'; }); await p.click('#f-submit');
    const id = await p.until(() => (window.__m.writes.find(w => w[0] === 'set' && w[1] === 'items') || [])[2]); await sleep(300); await other(p, id, { desc: 'rewritten' }); await sleep(25000);
    const v = await val(p, 'items', id, 'desc');
    ok(v === 'rewritten', '121 the description of a task made a second ago, rewritten by somebody else, is not glued to the first one ' + JSON.stringify(v));
  });

  // what the database's log says, only the entries that hold this text
  const told = (p, mark) => p.run(mark => Object.values(window.__m.store.log || {}).map(x => x.d.details).filter(d => String(d).includes(mark)), mark);
  t('122', {}, async p => {
    await p.until(cards); await hook(p, 'items', (real, op, d) => d && d.note === 'REFUSED' ? Promise.reject({ code: 'invalid_argument' }) : real());
    await change(p, 'e-note-s1', 'REFUSED'); await sleep(1500); const refused = await told(p, 'REFUSED');
    await change(p, 'e-note-s2', 'AT-ONCE'); await sleep(1500); const once = await told(p, 'AT-ONCE');
    await sleep(33000); const still = await told(p, 'REFUSED');
    ok(!refused.length && !still.length && once.length === 1, '122 the log says nothing about a change the database refused, and once about one saved at once ' + JSON.stringify({ refused, still, once }));
  });
  t('122', {}, async p => {
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', 'LATER'); await sleep(800); const before0 = await told(p, 'LATER');
    await again(p); await p.until(cards); await p.until(() => window.__m.store.items.s2.d.note === 'LATER', [], 75000); await sleep(12000); const after = await told(p, 'LATER');
    ok(!before0.length && after.length === 1, '122 a change saved only later, also after a reload, has one entry in the log ' + JSON.stringify({ before0, after }));
  });
  t('122', {}, async p => {
    // the write arrives, the answer does not
    await p.until(cards); await hook(p, 'items', (real, op, d) => d && d.note === 'NO-ANSWER' ? real().then(() => Promise.reject({ code: 'unavailable' })) : real());
    await change(p, 'e-note-s2', 'NO-ANSWER'); await sleep(3000); const v = await told(p, 'NO-ANSWER');
    ok(v.length === 1, '122 a change that was saved without an answer has one entry ' + JSON.stringify(v));
  });
  t('122', {}, async p => {
    await p.until(cards); await failing(p, true); await change(p, 'e-status-s2', 'approved'); await sleep(500); await other(p, 's2', { status: 'closed' }); await failing(p, false); await sleep(35000);
    const mine = await told(p, T['status.approved']); const v = await val(p, 'items', 's2', 'status');
    ok(!mine.length && v === 'closed', '122 a change that was not kept, because somebody else changed the field, is not in the log ' + JSON.stringify({ mine, v }));
  });

  t('122', {}, async p => {
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', 'first words'); await sleep(500); await failing(p, false);
    // the resend of the first change is slow, and while it is on its way a second one is made, which the database then refuses
    await hook(p, 'items', (real, op, d) => {
      if (d && d.note === 'first words') { window.__resending = true; return new Promise(ok => setTimeout(ok, 4000)).then(real); }
      if (d && d.note === 'second words') {return new Promise((ok, no) => setTimeout(() => no({ code: 'invalid_argument' }), 8000));}
      return real();
    });
    await sleep(20500); await p.run(() => window.dispatchEvent(new Event('online')));
    const sent = await p.until(() => window.__resending, [], 45000); await change(p, 'e-note-s2', 'second words'); await sleep(11000);
    const first = await told(p, 'first words'); const second = await told(p, 'second words');
    ok(sent && first.length === 1 && second.length === 0, '122 a change made while an older one is being sent again is not in the log until it is saved itself ' + JSON.stringify({ sent, first, second }));
  });
  t('123', {}, async p => {
    // another site can name the window before it opens the board
    await p.until(cards); const far = lang === 'he' ? 'en' : 'he';
    const evil = 'board:' + JSON.stringify({ lang: far, name: 'done', keep: { [LS]: JSON.stringify({ items: { evil: { t: 0, n: 1, s: {}, b: {}, d: { title: 'written by another site', num: 99, type: 'task', status: 'new', sev: 3, owner: 'none' } } } }), another_sites_key: 'x' } });
    await before(p, v => { if (window.name !== 'done') {window.name = v;} }, evil); await p.until(cards); await sleep(35000);
    const r = await p.run(() => ({ written: !!window.__m.store.items.evil, key: localStorage.getItem('another_sites_key'), lang: document.documentElement.lang }));
    await again(p); await p.until(cards); await sleep(3000); const lang2 = await p.run(() => document.documentElement.lang);
    ok(!r.written && r.key === null && r.lang === lang && lang2 === lang, '123 nothing that another site put in the name of the window reaches the board ' + JSON.stringify({ ...r, lang2 }));
  });

  t('124', {}, async p => {
    const says = k => p.until(s => document.getElementById('sync').textContent === s, [T[k]], 3000);
    await p.until(cards); const start = await says('sync.ok');
    const net = offline => p.send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await p.send('Network.enable'); await p.run(() => { window.__m.mute = true; }); await net(true);
    const off = await says('sync.saved_copy'); const n = await p.run(cards);
    await p.run(() => { window.__m.mute = false; }); await net(false); const back = await says('sync.ok');
    ok(start && off && n > 0 && back, '124 without a network the board says it shows a saved copy, and "connected" again when it is back ' + JSON.stringify({ start, off, n, back }));
  });

  // back online, what the database hands over may be a saved copy, or nothing for a while: the board asks until it has the real thing
  for (const [what, cached, failing_] of [['a saved copy first', 1, 0], ['five failures first', 0, 5]]) {t('124', {}, async p => {
    await p.until(cards); const says = k => p.until(s => document.getElementById('sync').textContent === s, [T[k]], 45000);
    await says('sync.ok');
    await p.run(async (cached, fails) => {
      const db = await window.claude.use('db'); const old = db.collection; const n = {};
      db.collection = c => { const C = old(c); return { ...C, get: async () => { const k = n[c] = (n[c] || 0) + 1; if (k <= fails) {throw { code: 'unavailable' };} const s = await C.get(); return k <= fails + cached ? { ...s, metadata: { fromCache: true } } : s; } }; };
      window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online'));
    }, cached, failing_);
    const back = await says('sync.ok');
    ok(back, '124 back online with ' + what + ': the board ends up "connected"');
  });}
  t('124', {}, async p => {
    await p.until(cards);
    await p.run(async () => {
      const db = await window.claude.use('db'); const old = db.collection; window.__gets = 0;
      db.collection = c => ({ ...old(c), get: async () => { window.__gets++; throw { code: 'revoked' }; } });
      window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online'));
    });
    await sleep(7000); const n = await p.run(() => window.__gets);
    ok(n === 4, '124 a refusal that will not change is not asked again and again ' + n);
  });

  t('125', {}, async p => {
    await p.until(cards);
    // a place for files that refuses a .mov, and fails once for a passing reason on shot.pdf
    await before(p, () => { const use = window.claude.use; window.__up = []; window.claude.use = async k => k !== 'assets' ? use(k) : { upload: async (b, o) => { window.__up.push(o.type); if (/quicktime/.test(o.type)) {throw { code: 'unsupported_type' };} if (/pdf/.test(o.type) && !window.__once) { window.__once = 1; throw { code: 'store_unavailable' }; } return { id: String(window.__up.length).repeat(32), contentType: o.type }; } }; });
    await p.until(cards); await p.click('#btn-create'); await p.type('#f-title', 'with files');
    await p.run(() => { const dt = new DataTransfer(); [['good.txt', 'text/plain'], ['clip.mov', 'video/quicktime'], ['shot.pdf', 'application/pdf']].forEach(([n, type]) => dt.items.add(new File(['x'], n, { type }))); const i = document.getElementById('f-files'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); });
    await p.click('#f-submit'); await sleep(800);
    const first = await p.run(() => ({ open: !document.getElementById('createbox').hidden, title: document.getElementById('f-title').value, said: document.getElementById('f-result').textContent, made: window.__m.writes.filter(w => w[0] === 'set' && w[1] === 'items').length }));
    await p.click('#f-submit'); await p.until(() => window.__m.writes.some(w => w[0] === 'set' && w[1] === 'items')); await sleep(800);
    const r = await p.run(() => ({ made: window.__m.writes.filter(w => w[0] === 'set' && w[1] === 'items').map(w => w[3].files.map(f => f.name)), sent: window.__up, said: document.getElementById('f-result').textContent }));
    ok(first.open && first.title === 'with files' && first.made === 0 && first.said.includes('clip.mov') && first.said.includes('mp4') && first.said.includes('shot.pdf')
      && JSON.stringify(r.made) === '[["good.txt","shot.pdf"]]' && r.sent.filter(x => x === 'text/plain').length === 1 && r.said.includes('clip.mov'),
      '125 a file that is refused keeps the form open with the reason; "Save" again makes one task without it, names it, and sends nothing twice ' + JSON.stringify({ first, r }));
  });

  // a comparison of a backup on the screen: s1 has another title since, s2 was deleted
  const compare = async p => {
    await p.until(cards); await p.click('#tt-tools'); await p.click('#bk2-now'); await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    await other(p, 's1', { title: 'changed after the copy' }); await p.run(() => { delete window.__m.store.items.s2; window.__m.emit('items'); }); await sleep(300);
    await p.click('#bk2-list .bk-row button'); await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 2); await p.click('#bk2-all');
  };
  const restore = async p => { await p.click('#bk2-diff .danger.solid'); await p.click('.cf-dlg .danger.solid'); await sleep(1500); };
  const state = p => p.run(() => ({ writes: window.__m.writes.filter(w => w[1] === 'items' && w[0] !== 'failed').length, copies: Object.values(window.__m.store.backups).filter(b => b.d.kind === 'before').length, rows: document.querySelectorAll('#bk2-diff .bk-d').length, said: document.getElementById('bk2-msg').textContent }));
  for (const [what, id, meanwhile, rows] of [
    ['writes the same field', 's1', p => other(p, 's1', { title: 'written meanwhile' }, true), 2],
    ['deletes the task', 's1', p => p.run(() => { delete window.__m.store.items.s1; }), 2],
    ['brings the missing task back', 's2', p => p.run(d => { window.__m.store.items.s2 = { v: 9, d }; }, data.items.s2), 1]
  ]) {t('126', {}, async p => {
    await compare(p); await meanwhile(p); const was = await state(p); await restore(p); const now = await state(p);
    ok(now.writes === was.writes && now.copies === 0 && now.rows === rows && now.said.includes(data.items[id].title), '126 a teammate ' + what + ' after the comparison: nothing is written, and the comparison is drawn again ' + JSON.stringify({ was, now }));
  });}
  t('126', {}, async p => {
    await compare(p); await other(p, 's1', { note: 'not in the comparison' }, true); await restore(p); await p.until(() => window.__m.store.items.s2, [], 6000); await sleep(400);
    const r = await p.run(() => { const s = window.__m.store.items; return { title: s.s1.d.title, note: s.s1.d.note, back: !!s.s2 }; });
    ok(r.title === data.items.s1.title && r.note === 'not in the comparison' && r.back, '126 a change outside the comparison does not stop a restore ' + JSON.stringify(r));
  });
  t('126', {}, async p => {
    // the comparison shows this person's own change that still waits to be saved: it is not somebody else's
    await p.until(cards); await p.click('#tt-tools'); await p.click('#bk2-now'); await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    await p.click('#tt-items'); await failing(p, true); await change(p, 'e-note-s1', 'my note that waits'); await sleep(500);
    await p.click('#tt-tools'); await p.click('#bk2-list .bk-row button'); await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 1); await p.click('#bk2-all'); await failing(p, false); await restore(p);
    const r = await state(p); const note = await val(p, 'items', 's1', 'note');
    ok(r.copies === 1 && note === '', '126 this person\'s own waiting change does not stop a restore ' + JSON.stringify({ r, note }));
  });

  // ---- found by the review of 0.1.2 ----
  t('124', {}, async p => {
    // the saved copy of the browser still holds a task that was deleted while the page was open
    await p.until(cards); await p.until(() => Object.keys(localStorage).some(k => /_cache1$/.test(k)), [], 8000); await again(p); await p.until(cards); await sleep(500);
    await gone(p, 's2'); const shown = () => p.run(() => !!document.querySelector('#items [data-id="s2"]')); await sleep(800); const online = await shown();
    await p.run(() => { window.__m.mute = true; window.dispatchEvent(new Event('offline')); }); await failing(p, true); await change(p, 'e-note-s1', 'typed without a network'); await sleep(800); const offline = await shown();
    ok(!online && !offline, '124 a deleted task does not come back when the network goes ' + JSON.stringify({ online, offline }));
  });
  t('124', { noDb: true }, async p => {
    const said = () => p.run(() => document.getElementById('status').textContent); const was = await p.until(() => document.getElementById('status').textContent);
    await p.run(() => { window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); }); await sleep(300); const now = await said();
    ok(was.includes(T['load.no_access']) && now === was, '124 without access the page goes on saying so after the network was gone ' + JSON.stringify({ was, now }));
  });
  t('122', {}, async p => {
    await p.until(cards); await hook(p, 'items', (real, op, d) => d && d.note === 'NO-ROOM' ? Promise.reject({ code: 'quota_exceeded' }) : real());
    await change(p, 'e-note-s2', 'NO-ROOM'); await sleep(1500); const refused = await told(p, 'NO-ROOM');
    await again(p); await p.until(cards); const written = await p.until(() => window.__m.store.items.s2.d.note === 'NO-ROOM', [], 60000); await sleep(1500); const after = await told(p, 'NO-ROOM');
    ok(!refused.length && written && after.length === 1, '122 a change that was refused, and saved after a reload when there was room again, has one entry ' + JSON.stringify({ refused, written, after }));
  });
  t('122', {}, async p => {
    await p.until(cards); await hook(p, 'items', (real, op, d) => d && d.note === 'TOO-LONG' ? Promise.reject({ code: 'invalid_argument' }) : real());
    await change(p, 'e-note-s2', 'TOO-LONG'); await sleep(1000); await change(p, 'e-note-s2', 'shorter'); await saved(p, 's2', 'note', 'shorter'); await sleep(1000);
    const d = await told(p, 'shorter'); const n = await p.run(() => Object.keys(window.__m.store.log).length); const was = Object.keys(data.log).length;
    ok(d.length === 1 && n === was + 1, '122 a refused text that was then replaced has no entry of its own ' + JSON.stringify({ d, added: n - was }));
  });
  t('122', {}, async p => {
    // a move to another column writes the status and the order; somebody else's status wins, the order is saved
    await before(p, fakeSortable); await p.until(cards); await sleep(300); await failing(p, true); await p.run(() => { window.__n = Object.keys(window.__m.store.log).length; });
    await drag(p, 's2', 'todo', 0); await sleep(500); const moved = (await kept(p)).includes('"rank"') && (await kept(p)).includes('"status"'); await other(p, 's2', { status: 'closed' }); await failing(p, false); await sleep(36000);
    const r = await p.run(() => ({ status: window.__m.store.items.s2.d.status, rank: window.__m.store.items.s2.d.rank, added: Object.values(window.__m.store.log).slice(window.__n).map(x => x.d.action + ': ' + x.d.details) }));
    ok(moved && r.status === 'closed' && r.rank !== undefined && !r.added.length, '122 a move that was not kept is not in the log because its order was saved ' + JSON.stringify({ moved, r }));
  });
  t('121', { data: withNote }, async p => {
    // saved, seen in the database, and then taken back by a teammate: that is their newer change
    await p.until(cards); await change(p, 'e-note-s2', 'a\nb\nmine'); await saved(p, 's2', 'note', 'a\nb\nmine'); await sleep(2000); await other(p, 's2', { note: 'a\nb' }); await sleep(1500);
    const local = await kept(p); const v = await val(p, 'items', 's2', 'note');
    ok(v === 'a\nb' && !local.includes('mine'), '121 a line that a teammate takes back seconds later is not shown on ' + JSON.stringify({ v, local }));
  });
  t('120', {}, async p => {
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', 'the text that waits'); await change(p, 'e-status-s2', 'closed'); await sleep(300); await gone(p, 's2'); await p.until(() => document.querySelector('#aside .aside-row')); await failing(p, false);
    await p.run(d => { window.__m.store.items.s2 = { v: 9, d }; window.__m.emit('items'); }, data.items.s2); const written = await p.until(() => window.__m.store.items.s2.d.note === 'the text that waits', [], 40000); await sleep(1500);
    const s = await val(p, 'items', 's2', 'status');
    ok(written && s === data.items.s2.status, '120 a task that is back gets the text that was shown as waiting, and not an old status nobody was told about ' + JSON.stringify({ written, s }));
  });
  for (const width of [390, 1280]) {t('120', { width, height: 720 }, async p => {
    await p.until(cards); await before(p, k => { const items = {}; for (let n = 0; n < 9; n++) {items['gone' + n] = { t: Date.now(), name: 'PRJ-' + (20 + n) + ' A task with a title of a usual length', d: { note: 'kept ' + n }, b: { note: [''] }, s: {} };} localStorage.setItem(k, JSON.stringify({ items })); }, LS);
    await p.until(cards); await p.until(() => document.querySelectorAll('#aside .aside-row').length === 9, [], 8000); if (await p.run(() => !document.querySelector('#items.is-board'))) {await p.click('#view .opt:last-child').catch(() => {});}
    const h = await p.run(() => ({ board: !!document.querySelector('#items.is-board'), items: Math.round(document.querySelector('#items').getBoundingClientRect().height), pane: Math.round(document.querySelector('#pane-tasks').getBoundingClientRect().height) }));
    const last = await p.click('#aside .aside-del', 8).then(() => p.run(() => !!document.querySelector('.cf-dlg')), e => e.message);
    ok(last === true && h.items > h.pane * .35, '120 nine kept texts at ' + width + ' leave room for the tasks, and the last one can be reached ' + JSON.stringify({ ...h, last }));
  });}

  // ---- found by the second review ----
  t('122', {}, async p => {
    // the database shows a resent text before it answers; a second text is typed in between, and refused
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', 'first one'); await sleep(500); await failing(p, false);
    await hook(p, 'items', (real, op, d) => {
      if (d && d.note === 'first one') {return real().then(() => { window.__shown = true; return new Promise(ok => setTimeout(ok, 4000)); });}
      if (d && String(d.note).includes('second one')) {return Promise.reject({ code: 'invalid_argument' });}
      return real();
    });
    const shown = await p.until(() => window.__shown, [], 60000); await sleep(1200); await change(p, 'e-note-s2', 'second one'); await sleep(7000);
    const l = await p.run(() => Object.values(window.__m.store.log).map(x => String(x.d.details)));
    const first = l.filter(x => /first one$/.test(x)).length; const second = l.filter(x => /second one$/.test(x)).length;
    ok(shown && first === 1 && second === 0, '122 a text typed before the answer to a resent one came, and then refused, is not in the log ' + JSON.stringify({ shown, first, second }));
  });
  t('121', { data: withNote }, async p => {
    // the line that is written over was sent again after a failure, and was seen before its answer
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', 'a\nb\nline of A'); await sleep(500); await failing(p, false);
    await hook(p, 'items', (real, op, d) => d && d.note === 'a\nb\nline of A' && !window.__sent ? (window.__sent = 1, real().then(() => new Promise(ok => setTimeout(ok, 1500)))) : real());
    await p.until(() => window.__sent, [], 60000); await sleep(2200); await other(p, 's2', { note: 'a\nb\nline of B' });
    const both = await p.until(() => ['line of A', 'line of B'].every(x => window.__m.store.items.s2.d.note.split(x).length === 2), [], 30000);
    ok(both, '121 a line that was sent again after a failure is also kept when somebody writes over it ' + JSON.stringify(await val(p, 'items', 's2', 'note')));
  });
  t('124', {}, async p => {
    // a collection too large to read whole is never confirmed, from the first load on
    await before(p, () => { const use = window.claude.use; window.__asked = 0; const cached = s => ({ ...s, metadata: { fromCache: true } }); window.claude.use = async k => { const db = await use(k); if (k !== 'db' || db.__big) {return db;} db.__big = 1; const old = db.collection;
      db.collection = c => { const C = old(c); return c !== 'log' ? C : { ...C, get: async () => { window.__asked++; return cached(await C.get()); }, onSnapshot: (f, e) => C.onSnapshot(s => f(cached(s)), e) }; }; return db; }; });
    await p.until(cards);
    await p.run(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms > 1500 && ms <= 30000 ? ms / 200 : ms, ...a); window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); });
    await sleep(3000); const a = await p.run(() => window.__asked); await sleep(3000); const b = await p.run(() => window.__asked);
    ok(a > 1 && a === b, '124 back online, a collection that is never confirmed is not read for ever ' + JSON.stringify({ a, b }));
  });
  t('120', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, type: 'request', answer: 'old answer', answeredBy: 'Dana', answeredAt: '2026-01-01T10:00:00.000Z' } } } }, async p => {
    await before(p, k => { if (localStorage.getItem('r2')) {return;} localStorage.setItem('r2', '1'); const t = Date.now() - 60000; localStorage.setItem(k, JSON.stringify({ items: { s2: { t, name: 'PRJ-2 x', d: { answer: 'new answer', answeredBy: 'Omer', answeredAt: '2026-02-02T10:00:00.000Z' }, b: { answer: ['old answer'], answeredBy: ['Dana'], answeredAt: ['2026-01-01T10:00:00.000Z'] }, s: {} } } })); }, LS);
    await failing(p, true); await p.until(cards); await gone(p, 's2'); await p.until(() => document.querySelector('#aside .aside-row')); await failing(p, false);
    await p.run(d => { window.__m.store.items.s2 = { v: 9, d }; window.__m.emit('items'); }, { ...data.items.s2, type: 'request', answer: 'old answer', answeredBy: 'Dana', answeredAt: '2026-01-01T10:00:00.000Z' });
    await p.until(() => window.__m.store.items.s2.d.answer === 'new answer', [], 45000); const r = await p.run(() => { const d = window.__m.store.items.s2.d; return [d.answer, d.answeredBy, d.answeredAt.slice(0, 10)]; });
    ok(r.join() === 'new answer,Omer,2026-02-02', '120 an answer that waited for its task comes back with the name and time of whoever wrote it ' + JSON.stringify(r));
  });

  // ---- found by the third review ----
  for (const [what, from, mine, theirs, want] of [
    ['a deleted line', 'a\nb\nc', 'a\nc', 'a\nc\nd', 'a\nc\nd'], ['an added line', 'a\nb', 'a\nb\nmine', 'a\nb\nmine\nmore', 'a\nb\nmine\nmore'], ['a changed line', 'a\nb', 'a\nB2', 'top\na\nB2', 'top\na\nB2'], ['one of two equal lines', 'x\nx\nb', 'x\nb', 'x\nb\nd', 'x\nb\nd']
  ]) {t('121', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: from } } } }, async p => {
    // a teammate who already sees the saved text goes on from it within the seconds it is watched
    await p.until(cards); await change(p, 'e-note-s2', mine); await saved(p, 's2', 'note', mine); await sleep(1500); await other(p, 's2', { note: theirs }); await sleep(7000);
    const v = await val(p, 'items', 's2', 'note'); ok(v === want, '121 ' + what + ', and a teammate goes on from it a moment later: their text stays as it is ' + JSON.stringify(v));
  });}
  t('124', {}, async p => {
    // the network is back, but for a long while only saved copies come
    await p.until(cards); await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(async () => {
      const db = await window.claude.use('db'); const old = db.collection; const real = window.setTimeout; const n = {};
      window.setTimeout = (f, ms, ...a) => real(f, ms > 1500 && ms <= 30000 ? ms / 200 : ms, ...a);
      db.collection = c => { const C = old(c); return { ...C, get: async () => { const s = await C.get(); return (n[c] = (n[c] || 0) + 1) <= 14 ? { ...s, metadata: { fromCache: true } } : s; } }; };
      window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online'));
    });
    const back = await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']], 15000);
    ok(back, '124 a board that was confirmed before goes on asking after many saved copies, until it is connected');
  });
  t('120', {}, async p => {
    // the task comes back while the question "delete the kept text?" is open
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', 'not to be written'); await sleep(300); await gone(p, 's2'); await p.until(() => document.querySelector('#aside .aside-del')); await failing(p, false);
    await p.click('#aside .aside-del'); await p.run(d => { window.__m.store.items.s2 = { v: 9, d }; window.__m.emit('items'); }, data.items.s2); await sleep(1500);
    await p.click('.cf-dlg .danger.solid'); await sleep(33000); const v = await val(p, 'items', 's2', 'note'); const left = (await kept(p)).includes('not to be written');
    ok(v === '' && !left, '120 a text the person deletes is not written when its task came back during the question ' + JSON.stringify({ v, left }));
  });

  // ---- found by the fourth review ----
  t('122', {}, async p => {
    // a teammate's status has arrived and is not drawn yet, and this person sets another one: it is written, so the log says so
    await p.until(cards); await openCard(p, 'e-status-s2'); await sleep(300);
    await p.run(() => { const m = window.__m; m.apply([{ op: 'update', path: 'items/s2', ifVersion: m.store.items.s2.v, data: { status: 'fixed', updatedAt: new Date().toISOString() } }]);
      const e = document.getElementById('e-status-s2'); e.value = 'closed'; e.dispatchEvent(new Event('change', { bubbles: true })); });
    await sleep(4000); const v = await val(p, 'items', 's2', 'status'); const l = await told(p, T['status.closed']);
    ok(v === 'closed' && l.length === 1, '122 a change that was written over a value not drawn yet is in the log ' + JSON.stringify({ v, l }));
  });
  t('121', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: 'a' } } } }, async p => {
    // this page wrote last; the other page combines the two and sends them, in its own order
    await p.until(cards); await hook(p, 'items', (real, op, d) => {
      if (op !== 'update' || d.note !== 'c' || window.__c) {return real();} window.__c = 1; const m = window.__m; const put = note => m.apply([{ op: 'update', path: 'items/s2', ifVersion: m.store.items.s2.v, data: { note } }]);
      put('b'); return new Promise(ok => setTimeout(ok, 600)).then(real).then(() => { setTimeout(() => put('b\nc'), 1500); });
    });
    await change(p, 'e-note-s2', 'c'); await sleep(30000); const v = await val(p, 'items', 's2', 'note');
    ok(v.split('\n').filter(Boolean).sort().join() === 'b,c', '121 two people change one line at the same moment: each version stays once ' + JSON.stringify(v));
  });
  t('121', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: 'a\nb\nc' } } } }, async p => {
    // lines put in another order while nothing can be saved, and a teammate adds one
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', 'c\na\nb'); await sleep(500); await other(p, 's2', { note: 'a\nb\nc\nd' }); await sleep(500); await failing(p, false);
    await p.until(() => /c\na\nb/.test(window.__m.store.items.s2.d.note), [], 40000); const v = await val(p, 'items', 's2', 'note');
    ok(v.includes('c\na\nb') && v.includes('d'), '121 another order of the lines is not lost when a teammate adds one ' + JSON.stringify(v));
  });

  // ---- found by the fifth review ----
  t('122', {}, async p => {
    // three changes to one task go out together, and the task is deleted a moment later
    await p.until(cards); await failing(p, true); await change(p, 'e-status-s2', 'approved'); await change(p, 'e-note-s2', 'IN-BETWEEN'); await change(p, 'e-status-s2', 'fixed'); await sleep(500); await failing(p, false);
    const sent = await p.until(() => window.__m.store.items.s2.d.note === 'IN-BETWEEN', [], 60000); await sleep(400); await gone(p, 's2'); await sleep(8000);
    const note = await told(p, 'IN-BETWEEN'); const status = await told(p, T['status.fixed']);
    ok(sent && note.length === 1 && status.length === 1, '122 several changes to one task that are sent again together each have their entry ' + JSON.stringify({ sent, note, status }));
  });
  t('120', {}, async p => {
    await p.until(cards); await hook(p, 'items', (real, op, d) => d && d.note === 'no room yet' && !window.__room ? Promise.reject({ code: 'quota_exceeded' }) : real());
    await change(p, 'e-note-s2', 'no room yet'); await sleep(800); await gone(p, 's2'); const line = await p.until(() => !!document.querySelector('#aside .aside-row'));
    await p.run(d => { window.__room = 1; window.__m.store.items.s2 = { v: 9, d }; window.__m.emit('items'); }, data.items.s2);
    const written = await p.until(() => window.__m.store.items.s2.d.note === 'no room yet', [], 45000);
    ok(line && written, '120 a kept text that was refused before is also written when its task is back ' + JSON.stringify({ line, written }));
  });

  // ---- found by the sixth review ----
  t('120', {}, async p => {
    // a note waits, and its task is being deleted by this person: nothing more is sent to it
    await before(p, k => { if (localStorage.getItem('r6')) {return;} localStorage.setItem('r6', '1'); localStorage.setItem(k, JSON.stringify({ items: { s2: { t: Date.now() - 60000, name: 'PRJ-2 x', d: { note: 'too late' }, b: { note: [''] }, s: {} } } })); window.__m.failWrites = true; }, LS);
    await p.until(cards); await p.run(async () => { const db = await window.claude.use('db'); const old = db.collection; db.collection = c => { const C = old(c); return c !== 'items' ? C : { ...C, doc: id => { const D = C.doc(id); return { ...D, delete: () => new Promise(ok => setTimeout(ok, 7000)).then(() => D.delete()) }; } }; }; });
    await remove(p, 's2'); await failing(p, false); await p.run(() => window.dispatchEvent(new Event('online'))); await sleep(5500);
    const sent = await p.run(() => window.__m.writes.filter(w => w[0] === 'update' && w[2] === 's2').length); const dead = await p.until(() => !window.__m.store.items.s2, [], 6000);
    ok(sent === 0 && dead, '120 a waiting text is not sent to a task this person is deleting ' + JSON.stringify({ sent, dead }));
  });
  if (mirrors) {t('122', {}, async p => {
    await before(p, () => { window.__docs = []; const use = window.claude.use; window.claude.use = async k => k === 'mcp' ? { callTool: async (s, tool, a) => { if (tool === 'update_doc') {window.__docs.push(a.requests.map(r => r.insertText ? r.insertText.text : '').join(''));} return { body: { content: [{ endIndex: 1 }] } }; } } : use(k); });
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', 'LATE-ENTRY'); await sleep(9000); await failing(p, false);
    await p.until(() => window.__m.store.items.s2.d.note === 'LATE-ENTRY', [], 60000); const line = T['log.change'].split('{new}')[0].slice(-3) + 'LATE-ENTRY';
    const there = await p.until(line => (window.__docs[window.__docs.length - 1] || '').includes(line), [line], 15000);
    ok(there, '122 the copy in Google Docs has the log entry of a change that was saved late ' + JSON.stringify(await p.run(() => window.__docs.length)));
  });}

  // ---- found by the seventh review ----
  t('124', {}, async p => {
    // the live connection of the tasks ended for good; after the network was gone the board is connected only if changes arrive again
    await p.until(cards); await p.run(() => { const m = window.__m; const l = m.subs.items; m.subs.items = []; l.forEach(x => x.err({ code: 'transform_error' })); }); await sleep(300);
    await p.run(() => { window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); }); const back = await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']], 8000);
    await other(p, 's2', { title: 'renamed by a teammate' }); const seen = await p.until(() => document.querySelector('#items').textContent.includes('renamed by a teammate'), [], 5000);
    ok(back && seen, '124 "connected" after the network was gone means that changes of others arrive ' + JSON.stringify({ back, seen }));
  });
  t('120', {}, async p => {
    // a text is already kept for a deleted task, and another one was typed from an old saved copy
    await before(p, k => { if (localStorage.getItem('r7')) {return;} localStorage.setItem('r7', '1'); const e = (note, t) => ({ t, name: 'PRJ-9 x', d: { note }, b: { note: [''] }, s: {} }); localStorage.setItem(k, JSON.stringify({ aside: { 'items/goneX': e('the first text', 1) }, items: { goneX: e('the second text', Date.now()) } })); }, LS);
    await p.until(cards); await sleep(1500); const k = await kept(p); const n = (await lines(p)).length;
    ok(n === 1 && k.includes('the first text') && k.includes('the second text'), '120 a second kept text for the same task does not replace the first ' + JSON.stringify({ n, k }));
  });

  // ---- found by the eighth review ----
  t('124', {}, async p => {
    // offline, this person's own change shows at once: that says nothing about what the others did meanwhile
    await p.until(cards); await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(() => { window.dispatchEvent(new Event('offline')); const m = window.__m; const all = Object.keys(m.store.items).map(id => ({ id, d: id === 's1' ? { ...m.store.items[id].d, note: 'mine' } : m.store.items[id].d })); const s = m.snapOf(all); s.metadata = { fromCache: false, hasPendingWrites: true }; m.emit('items', false, s); });
    await other(p, 's2', { title: 'renamed while away' }, true); await sleep(300); await p.run(() => window.dispatchEvent(new Event('online')));
    const back = await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']], 8000); const seen = await p.until(() => document.querySelector('#items').textContent.includes('renamed while away'), [], 4000);
    ok(back && seen, '124 a change made while offline does not hide what others did meanwhile ' + JSON.stringify({ back, seen }));
  });
  t('124', {}, async p => {
    // the live connection ends for good while the tasks are being read again
    await p.until(cards); await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(async () => { const db = await window.claude.use('db'); const old = db.collection; db.collection = c => { const C = old(c); return c !== 'items' ? C : { ...C, get: async () => { const s = await C.get(); await new Promise(ok => setTimeout(ok, 700)); return s; } }; };
      window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); setTimeout(() => { const m = window.__m; const l = m.subs.items; m.subs.items = []; l.forEach(x => x.err({ code: 'transform_error' })); }, 200); });
    await sleep(1400); const early = await p.run(s => document.getElementById('sync').textContent === s, T['sync.ok']); await other(p, 's2', { title: 'renamed by a teammate' });
    const seen = await p.until(() => document.querySelector('#items').textContent.includes('renamed by a teammate'), [], 8000); const back = await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']], 4000);
    ok(!early && seen && back, '124 a live connection that ends during the reading is opened again before the board says it is connected ' + JSON.stringify({ early, seen, back }));
  });
  t('121', {}, async p => {
    await p.until(cards); await change(p, 'e-note-s2', 'p1\np2'); await saved(p, 's2', 'note', 'p1\np2'); await sleep(1500); await other(p, 's2', { note: 'p1\n\np2' }); await sleep(7000);
    const v = await val(p, 'items', 's2', 'note'); ok(v === 'p1\n\np2', '121 the first text of an empty note, and a teammate puts an empty line in it a moment later: the text stays once ' + JSON.stringify(v));
  });
  for (const [what, from, mine, theirs, want] of [
    ['adds', 't1\nt2\ndone', 't1\ndone\nt2\ndone', 't1\nt2\ndone\ndone', 't1\ndone\nt2\ndone\ndone'], ['takes out', 't1\ndone\nt2\ndone', 't1\nt2\ndone', 't1\ndone\nt2', 't1\nt2']
  ]) {t('121', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: from } } } }, async p => {
    // the same line in two places: each person changed another one
    await p.until(cards); await failing(p, true); await change(p, 'e-note-s2', mine); await sleep(500); await other(p, 's2', { note: theirs }); await sleep(500); await failing(p, false);
    const both = await saved(p, 's2', 'note', want, 40000); ok(both, '121 each of two people ' + what + ' an equal line in another place: both changes stay ' + JSON.stringify(await val(p, 'items', 's2', 'note')));
  });}
  t('126', {}, async p => {
    // a teammate writes to the second row while the first one is being restored
    await compare(p); await hook(p, 'items', async (real, op, d, id, s2) => { const r = await real(); if (!window.__first) { window.__first = id; const m = window.__m; if (id === 's1') {m.store.items.s2 = { v: 9, d: { ...s2, title: 'theirs' } };} else {m.store.items.s1.d = { ...m.store.items.s1.d, title: 'theirs' };} } return r; }, data.items.s2);
    await restore(p); await sleep(1500); const r = await p.run(() => { const s = window.__m.store.items; const f = window.__first; const o = f === 's1' ? 's2' : 's1'; return { f, first: s[f].d.title, other: s[o].d.title, said: document.getElementById('bk2-msg').textContent }; });
    ok(r.f && r.first === data.items[r.f].title && r.other === 'theirs' && r.said === T['restore.stopped'].replace('{name}', 'PRJ-' + data.items[r.f === 's1' ? 's2' : 's1'].num + ' ' + (r.f === 's1' ? data.items.s2.title : data.items.s1.title)).replace('{n}', '1'), '126 a teammate changes a task while the restore is running: it stops there, and says how many were restored ' + JSON.stringify(r));
  });
  t('126', {}, async p => {
    // the second row is refused, and the button is pressed again
    await compare(p); await hook(p, 'items', (real, op, d, id) => { window.__first = window.__first || id; return id !== window.__first && !window.__good ? Promise.reject({ code: 'invalid_argument' }) : real(); });
    await restore(p); await p.until(() => { const b = document.querySelector('#bk2-diff .danger.solid'); return b && !b.disabled && document.getElementById('bk2-msg').textContent; }, [], 30000); const half = (await state(p)).said; await p.run(() => { window.__good = true; }); await restore(p); await p.until(() => window.__m.store.items.s2, [], 6000); await sleep(1000);
    const r = await p.run(a => ({ s1: window.__m.store.items.s1.d.title, s2: !!window.__m.store.items.s2, logs: Object.values(window.__m.store.log).filter(x => JSON.stringify(x.d).includes(a)).length, said: document.getElementById('bk2-msg').textContent }), T['action.from_backup']);
    ok(half && r.s1 === data.items.s1.title && r.s2 && r.logs === 2, '126 a restore that stopped half way goes on when the button is pressed again, and tells each task once ' + JSON.stringify({ half, r }));
  });

  // ---- found by the ninth review ----
  t('121', {}, async p => {
    // a text that was saved a moment ago goes on without a connection, and so does a teammate's
    await p.until(cards); await change(p, 'e-note-s2', 'A'); await saved(p, 's2', 'note', 'A'); await sleep(800);
    await p.run(() => window.dispatchEvent(new Event('offline'))); await failing(p, true); await change(p, 'e-note-s2', 'A\nB'); await sleep(300); await other(p, 's2', { note: 'A\nC' }, true); await failing(p, false); await p.run(() => window.dispatchEvent(new Event('online')));
    await p.until(() => { const v = window.__m.store.items.s2.d.note; return v.includes('B') && v.includes('C'); }, [], 40000); await sleep(1000); const v = await val(p, 'items', 's2', 'note');
    ok(v.split('\n').sort().join() === 'A,B,C', '121 a line that was saved before stays once when two people go on from it ' + JSON.stringify(v));
  });
  const TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => 'line ' + n); const five = x => TEN.map((l, i) => i === 4 ? x : l).join('\n');
  t('121', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: TEN.join('\n') } } } }, async p => {
    await p.until(cards); await change(p, 'e-note-s2', five('of A')); await saved(p, 's2', 'note', five('of A')); await sleep(1000); await other(p, 's2', { note: five('of B') }); await sleep(8000);
    const v = await val(p, 'items', 's2', 'note'); ok(v === five('of A\nof B'), '121 two people change one line of a long text at the same moment: both versions of that line, and the rest once ' + JSON.stringify(v));
  });
  t('124', {}, async p => {
    // a slow start: part of the tasks from the platform's saved copy, then this person's own change comes back before the first real answer
    await before(p, () => { if (!localStorage.getItem('r9')) {return;} const use = window.claude.use; window.claude.use = async k => { const db = await use(k); if (k !== 'db' || db.__slow) {return db;} db.__slow = 1; const old = db.collection;
      db.collection = c => c !== 'items' ? old(c) : { ...old(c), get: () => new Promise(() => {}), onSnapshot: f => { const m = window.__m; window.__say = meta => { const s = m.snapOf([{ id: 's1', d: m.store.items.s1.d }]); s.metadata = meta; f(s); }; setTimeout(() => window.__say({ fromCache: true }), 50); return () => {}; } }; return db; }; });
    await p.until(cards); const n = await p.run(() => document.querySelectorAll('#items .card.item').length); await sleep(3600); await p.run(() => localStorage.setItem('r9', '1')); await again(p); await p.until(() => window.__say); await sleep(500);
    const a = await p.run(() => document.querySelectorAll('#items .card.item').length); await p.run(() => window.__say({ fromCache: false, hasPendingWrites: true })); await sleep(800); const b = await p.run(() => document.querySelectorAll('#items .card.item').length);
    ok(n > 1 && a === n && b === n, '124 the first change after a slow start does not hide the tasks that are known from the saved copy ' + JSON.stringify([n, a, b]));
  });

  // ---- found by the tenth review ----
  for (const [what, steps, want] of [['there and back', ['approved', 'doing'], []], ['twice', ['approved', 'closed'], [['doing', 'closed']]]]) {t('122', {}, async p => {
    await p.until(cards); await failing(p, true); for (const s of steps) { await change(p, 'e-status-s2', s); await sleep(600); } await failing(p, false);
    await p.until(v => window.__m.store.items.s2.d.status === v, [steps[1]], 60000); await sleep(2500); await p.run(() => window.__m.emit('items')); await sleep(9000);
    const d = await p.run(() => Object.values(window.__m.store.log).filter(x => x.d.itemId === 's2' && x.d.at > new Date(Date.now() - 100000).toISOString()).map(x => x.d.details)); const line = ([a, b]) => T['log.change'].replace('{field}', T['field.status']).replace('{old}', T['status.' + a]).replace('{new}', T['status.' + b]);
    ok(JSON.stringify(d) === JSON.stringify(want.map(line)), '122 a status changed ' + what + ' while nothing could be saved: the log has only what the database got ' + JSON.stringify(d));
  });}
  for (const how of ['ends for a while', 'throws once']) {t('124', {}, async p => {
    // reading works, but the live connection does not
    await p.until(cards); await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    if (how === 'throws once') {await before(p, () => { const use = window.claude.use; window.claude.use = async k => { const db = await use(k); if (k !== 'db' || db.__th) {return db;} db.__th = 1; const old = db.collection; db.collection = c => { const C = old(c); return c !== 'items' ? C : { ...C, onSnapshot: (f, e) => { if (!window.__threw) { window.__threw = 1; throw new Error('once'); } return C.onSnapshot(f, e); } }; }; return db; }; });}
    else {await p.run(async () => { const db = await window.claude.use('db'); const old = db.collection; db.collection = c => { const C = old(c); return c !== 'items' ? C : { ...C, get: async () => { const s = await C.get(); await new Promise(ok => setTimeout(ok, 500)); return s; } }; };
      window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); setTimeout(() => { const m = window.__m; const l = m.subs.items; m.subs.items = []; l.forEach(x => x.err({ code: 'unavailable' })); }, 100); });}
    await sleep(900); const early = await p.run(s => document.getElementById('sync').textContent === s, T['sync.ok']); await other(p, 's2', { title: 'renamed by a teammate' });
    const seen = await p.until(() => document.querySelector('#items').textContent.includes('renamed by a teammate'), [], 12000); const back = await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']], 4000);
    ok(!early && seen && back, '124 the live connection ' + how + ': "connected" only when it is there again ' + JSON.stringify({ early, seen, back }));
  });}
  t('124', {}, async p => {
    // connected again, and the first thing that comes holds this person's own change; nothing follows
    await p.until(cards); await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(() => { const m = window.__m; const l = m.subs.items; l.forEach(x => x.err({ code: 'unavailable' })); m.subs.items = []; });
    await p.run(async () => { const db = await window.claude.use('db'); const old = db.collection; db.collection = c => { const C = old(c); return c !== 'items' ? C : { ...C, onSnapshot: (f, e) => { const m = window.__m; const s = m.snapOf(Object.keys(m.store.items).map(id => ({ id, d: m.store.items[id].d }))); s.metadata = { fromCache: false, hasPendingWrites: true }; setTimeout(() => f(s), 50); return () => {}; } }; }; });
    await sleep(3600); await other(p, 's2', { title: 'renamed by a teammate' }); const seen = await p.until(() => document.querySelector('#items').textContent.includes('renamed by a teammate'), [], 6000);
    ok(seen, '124 a connection that starts with this person\'s own change is asked again a moment later');
  });

  // ---- found by the eleventh review ----
  t('120', {}, async p => {
    // like the platform: the deletion shows at once, marked as pending, and is taken back when it fails
    await p.until(cards); await hook(p, 'items', async (real, op, d, id) => { const m = window.__m; if (window.__good) {return real();} if (op !== 'delete') {throw { code: 'unavailable' };}
      const s = m.snapOf(Object.keys(m.store.items).filter(k => k !== id).map(k => ({ id: k, d: m.store.items[k].d }))); s.metadata = { fromCache: false, hasPendingWrites: true }; m.emit('items', false, s); await new Promise(r => setTimeout(r, 500)); window.__tried = 1; m.emit('items'); throw { code: 'unavailable' }; });
    await change(p, 'e-note-s2', 'waits for a save'); await sleep(600); await remove(p, 's2'); await p.until(() => window.__tried, [], 10000); await sleep(6000);
    await p.run(() => { window.__good = 1; window.dispatchEvent(new Event('online')); }); const there = await saved(p, 's2', 'note', 'waits for a save', 40000);
    ok(there, '120 a waiting text stays when the person deletes its task and the deletion fails after it already showed');
  });
  t('121', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: 'A' } } } }, async p => {
    await p.until(cards); await openCard(p, 'e-note-s2'); await other(p, 's2', { note: 'A\nT' }, true); await changeNow(p, 'e-note-s2', 'A\nM'); await p.until(() => /T/.test(window.__m.store.items.s2.d.note) && /M/.test(window.__m.store.items.s2.d.note), [], 20000); await sleep(1000); await other(p, 's2', { note: 'A\nT\nE' }); await sleep(7000);
    const v = await val(p, 'items', 's2', 'note'); ok(v.split('\n').sort().join() === 'A,E,M,T', '121 three saves within a few seconds: each line stays once ' + JSON.stringify(v));
  });
  t('120', {}, async p => {
    // what is left of such a task has no version, so it is not in the version on the screen: look at what the page still holds
    await p.until(cards); const had = await p.run(() => Object.keys(window.__m.store.items)); const rel = () => p.run(() => [...document.querySelectorAll('#relpanel, #rels, [id^="rel"]')].map(e => e.textContent).join('|')); const was = await rel();
    await p.click('#btn-create'); await p.type('#f-title', 'short life'); await p.click('#f-submit');
    const id = await p.until(had => Object.keys(window.__m.store.items).find(k => !had.includes(k)), [had]); await p.until(() => document.querySelector('#items').textContent.includes('short life')); await sleep(1200); await gone(p, id); await sleep(1500);
    const now = await rel(); const local = await p.run((k, id) => { const e = ((JSON.parse(localStorage.getItem(k) || '{}').items) || {})[id]; return e ? Object.keys(e.d) : null; }, LS, id);
    ok(id && now === was && !local, '120 a new task that somebody deletes seconds later leaves nothing behind ' + JSON.stringify({ was, now, local }));
  });

  // ---- found by the twelfth review ----
  const relId = Object.keys(data.releases)[0]; const made10 = Date.now() - 5000; const again10 = { ...data, releases: { ...data.releases, [relId]: { ...data.releases[relId], targetDate: '', createdAt: new Date(made10).toISOString() } } };
  t('120', { data: again10 }, async p => {
    // this person deleted the version while a date for it waited; a teammate made a new one with the same name
    await before(p, (k, id, made) => { if (localStorage.getItem('r12')) {return;} localStorage.setItem('r12', '1'); localStorage.setItem(k, JSON.stringify({ releases: { [id]: { t: made - 55000, name: id, d: { targetDate: '2031-03-03' }, b: { targetDate: [''] }, s: {} } }, deletedRel: { [id]: new Date(made - 15000).toISOString() } })); }, LS, relId, made10);
    await p.until(cards); await p.until(k => !(localStorage.getItem(k) || '').includes('2031-03-03'), [LS], 20000); await sleep(1000); const v = await val(p, 'releases', relId, 'targetDate'); const left = (await kept(p)).includes('2031-03-03');
    ok(v === '' && !left, '120 a change that waited for a deleted version is not written to a new one with the same name ' + JSON.stringify({ v, left }));
  });
  t('124', {}, async p => {
    // the network comes and goes: the answers are still on their way when it is gone again
    await p.until(cards); await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(async () => { const db = await window.claude.use('db'); const old = db.collection; db.collection = c => { const C = old(c); return { ...C, get: async () => { const s = await C.get(); await new Promise(ok => setTimeout(ok, 500)); return s; } }; };
      window.dispatchEvent(new Event('offline')); window.dispatchEvent(new Event('online')); setTimeout(() => window.dispatchEvent(new Event('offline')), 150); });
    await sleep(3000); const off = await p.run(s => document.getElementById('sync').textContent !== s, T['sync.ok']); await p.run(() => window.dispatchEvent(new Event('online'))); const back = await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']], 8000);
    ok(off && back, '124 answers that arrive after the network is gone again do not make the board "connected" ' + JSON.stringify({ off, back }));
  });

  // ---- found by the thirteenth review ----
  t('124', {}, async p => {
    // a device that says "offline" and is connected: no "online" ever comes, and the changes of others do
    await p.until(cards); await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']]); await p.run(() => window.dispatchEvent(new Event('offline'))); await sleep(3600);
    for (const c of ['items', 'releases']) {await p.run(c => window.__m.emit(c), c);} const back = await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']], 6000);
    ok(back, '124 data that goes on arriving after the device said "offline" makes the board connected again');
  });
  t('124', {}, async p => {
    // two short drops: the answer to the first reading comes after the second one, with what was there before it
    await p.until(cards); await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(async () => { const db = await window.claude.use('db'); const old = db.collection; window.__wait = 1500; db.collection = c => { const C = old(c); return { ...C, get: async () => { const w = window.__wait; const s = await C.get(); const copy = { ...s, docs: s.docs.map(d => { const v = JSON.parse(JSON.stringify(d.data())); return { id: d.id, data: () => v }; }) }; await new Promise(ok => setTimeout(ok, w)); return copy; } }; };
      const ev = n => window.dispatchEvent(new Event(n)); ev('offline'); ev('online'); await new Promise(ok => setTimeout(ok, 200)); ev('offline'); });
    await other(p, 's2', { title: 'renamed in between' }, true); await p.run(() => { window.__wait = 2500; window.dispatchEvent(new Event('online')); });
    const back = await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']], 9000); await sleep(2500); const seen = await p.run(() => document.querySelector('#items').textContent.includes('renamed in between'));
    ok(back && seen, '124 after two short drops the board shows what the newest answer says ' + JSON.stringify({ back, seen }));
  });
  t('120', {}, async p => {
    // what waited for a deleted version, while the live connection is down, and a new version with its name
    await p.until(cards); await p.run(() => { const m = window.__m; const l = m.subs.releases; m.subs.releases = []; l.forEach(x => x.err({ code: 'transform_error' })); });
    await p.run(k => { const l = JSON.parse(localStorage.getItem(k) || '{}'); l.releases = { '9.9': { t: Date.now(), name: '9.9', d: { status: 'active', prevStatus: 'planned' }, b: { status: ['planned'], prevStatus: [null] }, s: {}, log: [{ ev: { id: 'lold', at: new Date().toISOString(), action: 'x', col: 'releases', itemId: '9.9', details: 'OLD-CHANGE' }, parts: { status: 'OLD-CHANGE' }, vals: {}, done: [] }] } }; localStorage.setItem(k, JSON.stringify(l)); }, LS);
    await p.click('#relpanel .vb-add'); await p.until(() => !!document.getElementById('nr-name')); await p.run(() => { const n = document.getElementById('nr-name'); n.value = '9.9'; n.dispatchEvent(new Event('input')); document.getElementById('nr-tpl').click(); }); await p.click('#nr-pop .primary'); await p.until(() => window.__m.store.releases['9.9'], [], 8000); await sleep(1500); const r = await p.run(() => window.__m.store.releases['9.9'].d); const l = await told(p, 'OLD-CHANGE'); const left = (await kept(p)).includes('prevStatus');
    ok(r.status === 'planned' && !('prevStatus' in r) && !l.length && !left, '120 a new version with the name of a deleted one starts with nothing of the old one ' + JSON.stringify({ status: r.status, l, left }));
  });

  // ---- found by the fourteenth review ----
  t('124', {}, async p => {
    // the device says "offline" and is connected, and nobody changes anything
    await p.until(cards); await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']]);
    await p.run(() => { Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true }); window.dispatchEvent(new Event('offline')); }); await sleep(1500);
    const off = await p.run(s => document.getElementById('sync').textContent !== s, T['sync.ok']); const back = await p.until(s => document.getElementById('sync').textContent === s, [T['sync.ok']], 15000);
    ok(off && back, '124 a quiet board on a device that says "offline" and is connected: it asks by itself, and is connected again ' + JSON.stringify({ off, back }));
  });

  // ---- found by the fifteenth review ----
  for (const late of [false, true]) {t('121', { data: { ...data, items: { ...data.items, s2: { ...data.items.s2, note: 'Dana:\nOmer:' } } } }, async p => {
    // the same words, new to both, in two places
    await p.until(cards); if (late) {await failing(p, true);} await change(p, 'e-note-s2', 'Dana:\n- ok\nOmer:'); if (late) {await sleep(500);} else { await saved(p, 's2', 'note', 'Dana:\n- ok\nOmer:'); await sleep(800); }
    await other(p, 's2', { note: 'Dana:\nOmer:\n- ok' }); await sleep(500); await failing(p, false); const both = await saved(p, 's2', 'note', 'Dana:\n- ok\nOmer:\n- ok', 40000);
    ok(both, '121 two people add the same words in two places' + (late ? ', one of them while nothing could be saved' : '') + ': both stay ' + JSON.stringify(await val(p, 'items', 's2', 'note')));
  });}

  if (only) { const want = only.split(','); const none = want.filter(n => !queue.some(x => x[0] === n)); if (none.length) { console.log('there is no test ' + none.join(', ')); await b.close(); process.exit(2); } queue.splice(0, queue.length, ...queue.filter(x => want.includes(x[0]))); }
  queue.reverse();   // the newer tests wait longer and are last in the file: start them first
  const began = Date.now();
  await side.run(queue.map(q => ({ go: () => run(q), first: q[1].first, alone: q[1].alone })));
  await b.close();
  console.log(Math.round((Date.now() - began) / 1000) + ' s, up to ' + side.peak() + ' pages at a time');
  console.log(fails ? 'FAILED ' + fails + ', passed ' + passed : 'ALL PASSED (' + passed + ', ' + lang + ')'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
