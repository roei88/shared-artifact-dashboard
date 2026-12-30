// The queue that runs the page tests side by side (scripts/test_queue.js), without a browser.
//   node tests/test_queue.js
const path = require('path');
const { makeQueue, defaults } = require(
  path.join(__dirname, '../plugin/skills/shared-artifact-dashboard/scripts/test_queue.js'),
);
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let fails = 0;
const ok = (c, m) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m);
  if (!c) {
    fails++;
  }
};
// work that says how many worked at the same time
const meter = () => {
  let n = 0;
  let most = 0;
  return {
    most: () => most,
    work: async (ms) => {
      most = Math.max(most, ++n);
      await nap(ms);
      n--;
    },
  };
};
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));

(async () => {
  {
    const q = makeQueue({ busy: 3, pages: 40 });
    const m = meter();
    let n = 0;
    await q.run(
      times(10, () => ({
        go: async () => {
          await m.work(20);
          n++;
        },
      })),
    );
    ok(m.most() === 3 && n === 10, `never more busy jobs than allowed: ${m.most()} of 3, ${n} ran`);
  }
  {
    const q = makeQueue({ busy: 1, pages: 40 });
    const t = Date.now();
    await q.run(times(5, () => ({ go: () => q.idle(() => nap(300)) })));
    const ms = Date.now() - t;
    ok(ms < 900 && q.peak() === 5, `a job that waits lets another one start: 5 waits of 300 ms took ${ms} ms`);
  }
  {
    const q = makeQueue({ busy: 1, pages: 4 });
    let n = 0;
    await q.run(
      times(10, () => ({
        go: async () => {
          await q.idle(() => nap(20));
          n++;
        },
      })),
    );
    ok(q.peak() === 4 && n === 10, `never more pages than allowed: ${q.peak()} of 4, ${n} ran`);
  }
  {
    const q = makeQueue({ busy: 1, pages: 40 });
    const m = meter();
    await q.run([
      { go: () => Promise.all([q.idle(() => nap(30)), q.idle(() => nap(60))]) },
      ...times(5, () => ({ go: () => m.work(30) })),
    ]);
    ok(m.most() === 1, `two waits in one job count once: ${m.most()} worked at the same time`);
  }
  {
    const q = makeQueue({ busy: 1, pages: 1 });
    let n = 0;
    let said = '';
    await q
      .run([
        {
          go: async () => {
            await q.idle(async () => {
              throw new Error('broken');
            });
          },
        },
        ...times(3, () => ({
          go: async () => {
            n++;
          },
        })),
      ])
      .catch((e) => {
        said = e.message;
      });
    ok(n === 3 && said === 'broken', `a job that fails gives its place back: ${n} others ran, then "${said}"`);
  }
  {
    const q = makeQueue({ busy: 1, pages: 40 });
    const m = meter(); // a job given up by a time limit, while it still waits
    await q.run([
      { go: () => Promise.race([q.idle(() => nap(80)), nap(20)]) },
      ...times(5, () => ({ go: () => m.work(30) })),
    ]);
    ok(m.most() === 1, `a job given up while it waits is not counted twice: ${m.most()} worked at the same time`);
  }
  {
    const q = makeQueue({ busy: 3, pages: 40 });
    const log = [];
    let inside = false;
    let beside = 0;
    await q.run([
      {
        alone: true,
        go: async () => {
          inside = true;
          await nap(60);
          inside = false;
          log.push('alone');
        },
      },
      ...times(6, (i) => ({
        go: async () => {
          if (inside) {
            beside++;
          }
          await nap(20);
          if (inside) {
            beside++;
          }
          log.push(i);
        },
      })),
    ]);
    ok(
      !beside && log[6] === 'alone',
      `alone runs with nobody busy: ${beside} worked beside it, order ${log.join(' ')}`,
    );
  }
  {
    const q = makeQueue({ busy: 1, pages: 40 });
    const log = [];
    await q.run([
      {
        go: async () => {
          log.push('a');
        },
      },
      {
        alone: true,
        go: async () => {
          log.push('z');
        },
      },
      {
        first: true,
        go: async () => {
          log.push('1');
        },
      },
      {
        go: async () => {
          log.push('b');
        },
      },
    ]);
    ok(same(log, ['1', 'a', 'b', 'z']), `first ones first, then as given, alone last: ${log.join(' ')}`);
  }
  {
    const q = makeQueue({ busy: 1, pages: 40 });
    await q.run([]);
    ok((await q.idle(async () => 7)) === 7, 'no jobs, and a wait outside a job, are fine');
  }
  ok(
    same(
      [defaults(16, 16), defaults(4, 16), defaults(16, 3)],
      [
        { busy: 8, pages: 40 },
        { busy: 4, pages: 40 },
        { busy: 8, pages: 12 },
      ],
    ),
    'defaults by the cores and the free memory',
  );
  console.log(fails ? 'FAILED ' + fails : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
