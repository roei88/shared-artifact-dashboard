// The page that goes to GitHub Pages works on its own: made-up tasks, changes that stay in the tab, and nothing asked of any server.
//   node tests/test_live_demo.js            (PYTHON=<command> if python is not "py" on Windows / "python3" elsewhere)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const root = path.join(__dirname, '..');
const { launch, sleep } = require(path.join(root, 'plugin/skills/shared-artifact-dashboard/scripts/board_browser.js'));
const py = process.env.PYTHON || (process.platform === 'win32' ? 'py' : 'python3');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-live-'));
let fails = 0;
const ok = (c, m) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m);
  if (!c) {
    fails++;
  }
};
const cards = () => document.querySelectorAll('#items .card.item').length;

(async () => {
  const r = spawnSync(py, [path.join(root, 'demo/build.py'), dir], { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(
      r.error ? py + ' could not be run: install Python 3.9 or newer, or set PYTHON=<its command>' : r.stderr,
    );
    process.exit(1);
  }
  const b = await launch(path.join(dir, 'index.html'), {}); // the tests' own pretend database is empty, and must stay so
  try {
    const p = await b.open({});
    const titles = () =>
      p.run(() => [...document.querySelectorAll('#items .card.item h3')].map((e) => e.textContent).join('|'));
    const n = await p.until(cards);
    const late = await p.run(() => {
      const d = new Date();
      d.setDate(d.getDate() - 3);
      return document.body.innerText.includes(
        [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-'),
      );
    });
    ok(n > 8 && late, 'the demo opens with ' + n + ' cards, and its dates count from today');
    await p.click('#btn-create');
    await p.type('#f-title', 'my own task');
    await p.click('#f-submit');
    ok(
      await p.until(() =>
        [...document.querySelectorAll('#items .card.item h3')].some((e) => e.textContent.includes('my own task')),
      ),
      'a visitor can add a task',
    );
    await p
      .run(() => {
        window.__old = 1;
        location.reload();
      })
      .catch(() => {});
    await p.until(() => !window.__old && document.querySelectorAll('#items .card.item').length);
    await sleep(300);
    ok((await titles()).includes('my own task'), 'the task is still there after a reload');
    await p.click('#items [data-id="d01"] .fl-open');
    ok(
      await p.until(() => {
        const i = document.querySelectorAll('#fl-back .fimg img');
        return i.length && [...i].every((x) => x.naturalWidth > 0);
      }),
      'the pictures of a task are shown',
    );
    await p.key('Escape', 27);
    await p.click('#tt-set');
    await p.click('#set-lang [data-v="he"]');
    ok(
      (await p.until(
        () => document.documentElement.dir === 'rtl' && document.querySelectorAll('#items .card.item').length,
      )) && (await titles()).includes('my own task'),
      'Hebrew works, with the same tasks',
    );
    ok(
      (await p.run(() => window.__m.writes.length === 0)) && !p.errors.length,
      'nothing went to another database, no page errors ' + (p.errors[0] || ''),
    );
    const q = await b.open({ width: 390, height: 800 });
    await q.until(cards);
    ok(
      !(await q.run(() => [...document.querySelectorAll('h3')].some((e) => e.textContent.includes('my own task')))) &&
        !(await q.run(() => document.documentElement.scrollWidth > innerWidth)),
      'another visitor starts from the beginning; a phone has no sideways scroll',
    );
    if (process.argv[2]) {
      await q.shot(process.argv[2] + '-phone.png');
      const s = await b.open({ width: 1440 });
      await s.until(cards);
      await s.shot(process.argv[2] + '.png');
    }
  } finally {
    await b.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log(fails ? 'FAILED ' + fails : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
