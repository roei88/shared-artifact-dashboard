// The board in every language that is fully translated, and in a made-up left-to-right one ("xx", each text is its own key), which shows that nothing depends on the wording.
//   node tests/test_lang_on_page.js            (PYTHON=<command> if python is not "py" on Windows / "python3" elsewhere)
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
const source = path.join(__dirname, '../plugin/skills/shared-artifact-dashboard'), { launch, loadData, sleep } = require(path.join(source, 'scripts/board_browser.js'));
const py = process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-lang-')), f = n => path.join(dir, n), json = (n, v) => (fs.writeFileSync(f(n), JSON.stringify(v)), f(n)), read = n => JSON.parse(fs.readFileSync(n, 'utf8'));
for (const d of ['scripts', 'assets']) fs.cpSync(path.join(source, d), f(d), { recursive: true });
const python = (...a) => { const r = spawnSync(py, a, { encoding: 'utf8' }); if (r.error) { console.error(py + ' could not be run: install Python 3.9 or newer, or set PYTHON=<its command>'); process.exit(1); } if (r.status !== 0) throw new Error(a[0] + ': ' + r.stdout + r.stderr); return r.stdout; };
const languages = read(f('assets/languages.json')), en = read(f('assets/lang/en.json')), whole = Object.keys(languages).filter(c => { const t = read(f(`assets/lang/${c}.json`)); return Object.keys(en).every(k => t[k] || !(k in t)); });
fs.writeFileSync(f('assets/languages.json'), JSON.stringify({ ...languages, xx: { name: 'xx', dir: 'ltr' } }));
const texts = Object.fromEntries(Object.entries(read(f('assets/lang/he.json'))).filter(([, v]) => v)), fixed = { 'format.date': '{y}-{m}-{d}', 'format.time': '{y}-{m}-{d} {h}:{min}' };
json('assets/lang/xx.json', Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, fixed[k] || [k, ...new Set(v.match(/\{\w+\}/g))].join(' ')])));

const NOBODY = '\u05dc\u05d0 \u05e6\u05d5\u05d9\u05df';   // what a Hebrew board saved when nobody was named
const data = loadData(path.join(source, 'assets/sample-data'));
Object.assign(data.items.s1, { createdBy: NOBODY, where: 'src/a.py:7', desc: '123', files: ['a', 'b', 'c'].map(c => ({ id: c.repeat(32), name: c + '.png', type: 'image/png' })) });
Object.assign(data.items.s4, { status: 'closed', answer: 'yes', answeredBy: NOBODY, answeredAt: '2026-01-11T09:00:00Z' });
data.log.old = { at: '2026-01-10T09:00:00Z', who: NOBODY, by: '', col: 'items', itemId: 's1', key: 'PRJ-1', title: 'x', action: 'old', details: '' };
const change = { status: 'wont', type: 'bug', release: '0.9', sev: 1, owner: 'none', due: '2026-12-25', reporters: 3, labels: ['a', 'b'], branch: 'fix/x #7', title: 'New title '.repeat(9).trim(), archived: true };
process.exitCode = 1;   // until the last line says otherwise: Node ends quietly, with 0, when nothing is left to wait for
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

// a board built in English and turned to Hebrew by the viewer reads word for word like the same board built in Hebrew
async function turned() {
  const en = read(f('assets/board.config.example.json')), seen = []; delete en.packages; delete en.sources;   // left to the defaults, which turn with the language
  for (const lang of ['en', 'he']) {
    const page = f('turned-' + lang + '.html'); python(f('scripts/build_board.py'), json('turned-' + lang + '.json', { ...en, lang }), page);
    const b = await launch(page, data);
    try {
      const p = await b.open({}), there = () => document.querySelectorAll('#items .card.item').length; await p.until(there);
      if (lang === 'en') { await p.click('#tt-set'); await p.click('#set-lang [data-v="he"]'); await p.until(() => document.documentElement.lang === 'he' && document.querySelectorAll('#items .card.item').length); }
      await p.click('#tt-tools'); await sleep(300); await p.click('#tt-items'); await p.click('#relpanel .vb-pick');
      seen.push(await p.run(() => { const out = []; document.querySelectorAll('.page *, .vb-menu *').forEach(e => { if (e.closest('#diag,#set-lang,#bk2-list,#bk2-sum,#sync')) return; for (const n of e.childNodes) if (n.nodeType === 3 && n.data.trim()) out.push(n.data.trim()); for (const a of ['title', 'aria-label', 'placeholder', 'alt']) if (e.getAttribute(a)) out.push(a + '=' + e.getAttribute(a)); }); return out; }));
      ok(!p.errors.length, 'turned ' + lang + ': no page errors ' + (p.errors[0] || '')); await p.close();
    } finally { await b.close(); }
  }
  const [a, z] = seen, bad = a.findIndex((x, i) => x !== z[i]);
  ok(a.length > 200 && a.length === z.length && bad < 0, `turned: ${a.length} texts, the same as in a board built in Hebrew ${bad < 0 ? '' : JSON.stringify([a[bad], z[bad]])}`);
}

async function check(lang) {
  const t = read(f(`assets/lang/${lang}.json`)), dir = (languages[lang] || { dir: 'ltr' }).dir, rtl = dir === 'rtl', config = json(lang + '.config.json', { ...read(f(`assets/board.config.example${lang === 'he' ? '.he' : ''}.json`)), lang }), page = f(lang + '.html');
  python(f('scripts/build_board.py'), config, page);
  const b = await launch(page, data);
  try {
    let p = await b.open({}); await p.until(() => document.querySelectorAll('#items .card.item').length);
    const r = await p.run(() => ({ dir: getComputedStyle(document.body).direction, lang: document.documentElement.lang }));
    ok(r.dir === dir && r.lang === lang, `${lang}: direction ${r.dir}, language ${r.lang}`);

    await p.click('#relpanel .vb-pick');
    const m = await p.run(() => { const e = s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }; return [e('#relpanel .vb-pick'), e('#vb-menu')]; });
    ok(Math.abs(m[0][rtl ? 1 : 0] - m[1][rtl ? 1 : 0]) <= 1, `${lang}: the versions menu starts where its button starts (${JSON.stringify(m)})`);
    await p.key('Escape', 27);

    await p.click('#items [data-id="s1"] summary'); const card = await p.run(() => { const c = document.querySelector('#items [data-id="s1"]'), d = [...c.querySelectorAll('.ci-grid dd')].find(x => x.textContent === 'src/a.py:7'); return { text: c.textContent, where: d && d.dir, digits: (c.querySelector('.bidi-line') || {}).dir }; });
    await p.click('#tt-log'); const log = await p.run(() => document.body.innerText);
    ok((lang === 'he' || !(card.text + log).includes(NOBODY)) && card.where === 'ltr' && !card.text.includes(t['card.opened_by'].replace('{name}', NOBODY)), `${lang}: "nobody was named" is not shown as a name; a file path reads left to right`);
    ok(card.digits === dir, `${lang}: a line without letters follows the page (${card.digits})`);
    await p.close();

    p = await b.open({}); await p.until(() => document.querySelectorAll('#items .card.item').length);
    await p.click('#items [data-id="s1"] .fl-open'); await sleep(200);
    await p.run(() => document.querySelector('#fl-back .fimg').click()); await sleep(150);
    const at = () => p.run(() => document.querySelector('.lb-cnt').textContent), n = i => t['viewer.count'].replace('{i}', i).replace('{n}', 3), seen = [await at()];
    await p.key('ArrowLeft', 37); seen.push(await at()); await p.key('ArrowRight', 39); await p.key('ArrowRight', 39); seen.push(await at());
    ok(seen.join() === [n(1), n(rtl ? 2 : 3), n(rtl ? 3 : 2)].join(), `${lang}: the arrow keys follow the direction of the page (${seen.join(', ')})`);
    ok(!p.errors.length, `${lang}: no page errors ${p.errors[0] || ''}`); await p.close();

    // the same change made by hand on the page and by board_write.py must read the same in the log
    p = await b.open({}); await p.until(() => document.querySelectorAll('#items .card.item').length); await p.click('#items [data-id="s2"] .fl-open'); await sleep(200);
    const count = () => p.run(() => window.__m.writes.filter(w => w[1] === 'log').length);
    for (const [k, id] of [['status'], ['type'], ['release'], ['sev'], ['owner'], ['due'], ['reporters', 'rep'], ['labels', 'lbl'], ['branch', 'br'], ['title']]) {
      const was = await count();
      await p.run((id, v) => { const e = document.getElementById(id); e.focus(); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); }, `fl-e-${id || k}-s2`, String(change[k]));
      if (!await p.until(was => window.__m.writes.filter(w => w[1] === 'log').length > was, [was])) throw new Error('the page did not write ' + k);
    }
    const [byHand, action] = await p.run(() => { const l = window.__m.writes.filter(w => w[1] === 'log').map(w => w[3]); return [l.map(x => x.details), l[0].action]; });
    const dump = c => { const to = f(lang + '-' + c); fs.writeFileSync(to, Object.entries(data[c]).map(([id, d]) => JSON.stringify({ id, data: d, version: 1, updatedAt: '' })).join('\n')); return to; };
    const request = json(lang + '-request.json', { changes: [{ key: 'PRJ-2', set: change }] });
    python(f('scripts/board_write.py'), 'plan', '--config', config, '--request', request, '--items', dump('items'), '--log', dump('log'), '--releases', dump('releases'), '--out', f(lang + '-plan.json'), '--allow-archive');
    const e = read(f(lang + '-plan.json')).ops[1].data, sep = ' \u00b7 ', script = e.details.split(sep), archived = script.pop();
    ok(script.length === 10 && script.join('\n') === byHand.join('\n') && e.action === action, `${lang}: the script and the page write the same log text` + (script.join() === byHand.join() ? '' : '\n  page:   ' + byHand.join(sep) + '\n  script: ' + script.join(sep)));
    ok(archived === t['log.change'].replace('{field}', t['field.archived']).replace('{old}', t['common.no']).replace('{new}', t['common.yes']), `${lang}: archiving, in the script's log: ${archived}`);
  } finally { await b.close(); }
}
(async () => {
  const langs = [...whole, 'xx'];
  const part = (name, fn) => fn(name).catch(e => ok(false, name + ': ' + e.message.slice(0, 500)));
  await Promise.all([part('turned', turned), ...langs.map(l => part(l, check))]);   // each has its own browser and its own files
  fs.rmSync(dir, { recursive: true, force: true }); console.log(fails ? 'FAILED ' + fails : 'ALL PASSED: ' + langs.join(', ')); process.exit(fails ? 1 : 0);
})();
