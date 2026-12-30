// The whole path, in English and in Hebrew: board_write.py plans a change, the pretend database accepts it by db_write's rules, and an open board shows it.
//   node tests/test_writer_on_page.js            (PYTHON=<command> if python is not "py" on Windows / "python3" elsewhere)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const skill = path.join(__dirname, '../plugin/skills/shared-artifact-dashboard');
const S = (f) => path.join(skill, 'scripts', f);
const { launch, loadData, sleep } = require(S('board_browser.js'));
const py = process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
const python = (...a) => {
  const r = spawnSync(py, a, { encoding: 'utf8' });
  if (r.error) {
    console.error(py + ' could not be run: install Python 3.9 or newer, or set PYTHON=<its command>');
    process.exit(1);
  }
  if (r.status !== 0) {
    throw new Error(a[0] + ' ' + a[1] + ': ' + r.stdout + r.stderr);
  }
  return r.stdout;
};
async function check(lang, example) {
  const config = path.join(skill, 'assets', example);
  const t = JSON.parse(fs.readFileSync(path.join(skill, 'assets/lang', lang + '.json'), 'utf8'));
  const dana = JSON.parse(fs.readFileSync(config, 'utf8')).members[0].name;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-e2e-'));
  const f = (n) => path.join(dir, n);
  const data = loadData(path.join(skill, 'assets/sample-data'));
  let b;
  let good = false;
  const dump = (store, tag) =>
    ['items', 'log', 'releases'].forEach((c) =>
      fs.writeFileSync(
        f(c + tag),
        Object.entries(store[c])
          .map(([id, x]) =>
            JSON.stringify({
              id,
              data: x.d,
              version: x.v,
              updatedAt: x.v > 1 || !data[c][id] ? new Date().toISOString() : '',
            }),
          )
          .join('\n'),
      ),
    );
  try {
    python(S('build_board.py'), config, f('board.html'));
    b = await launch(f('board.html'), data);
    const p = await b.open({});
    await sleep(300);
    dump(await p.run(() => window.__m.store), '1');
    fs.writeFileSync(
      f('request.json'),
      JSON.stringify({
        changes: [
          { key: 'PRJ-1', set: { status: 'fixed', branch: 'fix/login #7' }, append: { note: 'done' } },
          { create: { type: 'bug', title: 'Found on the way', owner: 'omer', blockedBy: ['PRJ-2'] } },
          { key: 'PRJ-2', set: { status: 'doing', owner: 'dana' } },
        ],
      }),
    );
    python(
      S('board_write.py'),
      'plan',
      '--config',
      config,
      '--request',
      f('request.json'),
      '--items',
      f('items1'),
      '--log',
      f('log1'),
      '--releases',
      f('releases1'),
      '--out',
      f('plan.json'),
    );
    const ops = JSON.parse(fs.readFileSync(f('plan.json'), 'utf8')).ops;
    await p.run((planned) => window.__m.apply(planned), ops);
    const seen = await p.until(
      (s, d, blocked) => {
        const shownText = document.querySelector('#items').textContent;
        return (
          shownText.includes('Found on the way') &&
          shownText.includes('PRJ-6') &&
          shownText.includes(blocked) &&
          document.querySelector('#items [data-id="s1"]').textContent.includes(s) &&
          [...document.querySelectorAll('#items [data-id="s2"] .pill')].some((x) => x.textContent === d)
        );
      },
      [t['status.fixed'], dana, t['card.blocked'].replace('{keys}', 'PRJ-2')],
    );
    const twice = await p.run((planned) => {
      try {
        window.__m.apply(planned);
        return 'accepted';
      } catch (e) {
        return e.message;
      }
    }, ops);
    await p.click('#tt-log');
    const line = t['log.change']
      .replace('{field}', t['field.status'])
      .replace('{old}', t['status.new'])
      .replace('{new}', t['status.fixed']);
    const log = await p.run(
      (s, a) => document.body.innerText.includes(s) && document.body.innerText.includes(a),
      line,
      t['action.updated'],
    );
    dump(await p.run(() => window.__m.store), '2');
    const v = python(
      S('board_write.py'),
      'verify',
      '--config',
      config,
      '--plan',
      f('plan.json'),
      '--items',
      f('items2'),
      '--log',
      f('log2'),
    ).trim();
    good = seen && log && /^conflict/.test(twice) && v === 'VERIFIED: PRJ-1, PRJ-6, PRJ-2' && !p.errors.length;
    console.log(
      (good ? 'PASS ' : 'FAIL ') +
        lang +
        ': written by the script, shown on an open board: ' +
        JSON.stringify({ seen, log, twice, v, errors: p.errors }),
    );
  } catch (e) {
    console.log('FAIL ' + lang + ': ' + e.message);
  }
  if (b) {
    await b.close();
  }
  fs.rmSync(dir, { recursive: true, force: true });
  return good;
}
(async () => {
  const all = [await check('en', 'board.config.example.json'), await check('he', 'board.config.example.he.json')];
  process.exit(all.every(Boolean) ? 0 : 1);
})();
