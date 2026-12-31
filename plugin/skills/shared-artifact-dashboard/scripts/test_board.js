// Tests of a built board in a real browser with a pretend database.
//   node test_board.js <built.html> [data folder] [--src <the folder the board was built from>] [--only 7,58]
// Without them: the skill's sample data and source, and every test. BOARD_PAGES=<n>: how many tests work at the same time.
// Add one numbered test per behaviour you change. A test must be able to fail: break the feature once and see it.
const fs = require('fs');
const path = require('path');
const { launch, loadData } = require('./board_browser.js');
const { makeQueue, defaults, SHORT } = require('./run_queue.js');
const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at < 0 ? '' : args.splice(at, 2)[1];
};
const own = option('--src');
const only = option('--only');
const built = args[0];
if (!built || own === undefined || only === undefined) {
  console.log('usage: node test_board.js <built.html> [data folder] [--src <folder>] [--only <numbers>]');
  process.exit(2);
}
// the page says which language it was built in; what the tests look for on it comes from that language's file
const lang = (/var LANGUAGES=\[\["([\w-]+)"/.exec(fs.readFileSync(built, 'utf8')) || [])[1] || 'en';
const texts = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const ownTexts = path.join(own, 'lang', lang + '.json');
const T = {
  ...texts(path.join(__dirname, '../assets/lang', lang + '.json')),
  ...(own && fs.existsSync(ownTexts) ? texts(ownTexts) : {}),
};
const data = loadData(args[1] || path.join(__dirname, '../assets/sample-data'));
const size = defaults();
const side = makeQueue({ busy: Math.max(1, parseInt(process.env.BOARD_PAGES, 10) || size.busy), pages: size.pages });
const sleep = side.sleep;
let fails = 0;
let passed = 0;
// the tests that loaded their page again. A browser on a Linux runner can lose what it stored at that moment, so there
// (BOARD_SOFT_RELOAD) a failure of one of them is written down and does not fail the run; on Windows it does
const reloaded = new Set();
let soft = 0;
const ok = (c, m) => {
  if (!c && process.env.BOARD_SOFT_RELOAD && reloaded.has((/^\d+/.exec(m) || [''])[0])) {
    console.log('SOFT ' + m);
    soft++;
    return;
  }
  console.log((c ? 'PASS ' : 'FAIL ') + m);
  c ? passed++ : fails++;
};
const cards = () => document.querySelectorAll('#items .card.item').length;
const writes = (op, col) => window.__m.writes.filter((w) => w[0] === op && w[1] === col);

const SUBJECTS = [
  'layout',
  'language_and_settings',
  'home',
  'saving',
  'kept_texts',
  'connection',
  'change_log',
  'backups',
  'blocked_by',
  'limits_and_keyboard',
  'privacy',
  'tour',
  'special',
];

process.exitCode = 1; // until the last line says otherwise: Node ends quietly, with 0, when nothing is left to wait for
(async () => {
  const b = await launch(built, data);
  // every test has its own browser profile and data, so they run side by side; one that waits lets another one start (test_queue.js).
  // { first: true } for a test of 30 s or more, { alone: true } for one that measures how busy the page is
  const queue = [];
  const t = (...a) => queue.push(a);
  // a test that takes longer than any of them should is a failure with a name, not a wait without an end
  const LIMIT = 180000;
  const tooLong = (ms, f) => {
    let t2;
    return Promise.race([
      f(),
      new Promise((_, no) => {
        t2 = setTimeout(() => no(new Error('not finished in ' + ms / 1000 + ' s')), ms);
      }),
    ]).finally(() => clearTimeout(t2));
  };
  const run = async ([name, { first, alone, ...opt }, fn]) => {
    let p;
    try {
      await tooLong(LIMIT, async () => {
        p = await b.open(opt);
        p.test = name;
        await p.run(() => {
          try {
            localStorage.setItem('test_mark', '1');
          } catch (e) {}
        });
        const until = p.until;
        p.until = async (f, a = [], ms = 5000) => {
          const v = await until(f, a, Math.min(ms, SHORT));
          return v || ms <= SHORT ? v : side.idle(() => until(f, a, ms - SHORT));
        };
        await fn(p);
      });
      if (p.errors.length) {
        ok(false, name + ': page error ' + p.errors[0].slice(0, 300));
      }
    } catch (e) {
      ok(false, name + ': ' + e.message.slice(0, 300));
    }
    if (p) {
      await tooLong(10000, p.close).catch(() => {});
    }
  };

  const tools = { b, built, data, T, lang, ok, sleep, cards, writes, side, own, reloaded };
  Object.assign(tools, require('./board_tests/helpers.js')(tools));
  // two tests with one number would both run for --only, and a failure would not say which one it is
  const numbers = new Set();
  for (const subject of SUBJECTS) {
    const code = fs.readFileSync(path.join(__dirname, 'board_tests', subject + '.js'), 'utf8');
    for (const [, number] of code.matchAll(/\bt\('(\d+)'/g)) {
      if (numbers.has(number)) {
        throw new Error('two tests have the number ' + number);
      }
      numbers.add(number);
    }
    require('./board_tests/' + subject + '.js')(t, tools);
  }

  if (only) {
    const want = only.split(',');
    const none = want.filter((n) => !queue.some((x) => x[0] === n));
    if (none.length) {
      console.log('there is no test ' + none.join(', '));
      await b.close();
      process.exit(2);
    }
    queue.splice(0, queue.length, ...queue.filter((x) => want.includes(x[0])));
  }
  queue.reverse(); // the newer tests wait longer and are last in the file: start them first
  const began = Date.now();
  await side.run(queue.map((q) => ({ go: () => run(q), first: q[1].first, alone: q[1].alone })));
  await b.close();
  console.log(Math.round((Date.now() - began) / 1000) + ' s, up to ' + side.peak() + ' pages at a time');
  if (soft) {
    console.log('NOT COUNTED ' + soft + ': failed after a reload on this runner');
  }
  console.log(fails ? 'FAILED ' + fails + ', passed ' + passed : 'ALL PASSED (' + passed + ', ' + lang + ')');
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
