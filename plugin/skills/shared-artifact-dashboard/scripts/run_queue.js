// Runs the tests of a page side by side. Most of a long test is waiting: for a second try, for a warning after a minute. A page that
// waits costs nothing, so a test that waits is not counted, and another one starts. Used by test_board.js; opens no browser itself.
const os = require('os');
const { AsyncLocalStorage } = require('async_hooks');

const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const SHORT = 1000; // ms: a shorter wait is not worth another test

// busy: tests that work at the same time. pages: all that are open, the waiting ones included; each takes about 100 MB
function defaults(cores = os.availableParallelism(), freeGiB = os.freemem() / 2 ** 30) {
  return { busy: Math.min(8, Math.max(4, Math.floor(cores / 2))), pages: freeGiB < 5 ? 12 : 40 };
}

// A job is { go, first, alone }. "first": a long one, started before the others. "alone": it measures time or load, so it starts
// when every other job has started and none is working, and nothing starts beside it.
// the state of one queue: what waits, how many work and how many are open
function newState(limit, pages) {
  return { limit, pages, current: new AsyncLocalStorage(), left: [], busy: 0, open: 0, peak: 0, lone: false };
}

function startNext(q) {
  while (q.left.length && !q.lone && q.open < q.pages && (q.left[0].alone ? q.busy === 0 : q.busy < q.limit)) {
    startJob(q, q.left.shift());
  }
}

function startJob(q, job) {
  const me = { waits: 0, over: false };
  q.busy++;
  q.open++;
  q.peak = Math.max(q.peak, q.open);
  q.lone = !!job.alone;
  q.current
    .run(me, async () => job.go())
    .catch((e) => {
      q.errors.push(e);
    })
    .then(() => {
      if (!me.waits) {
        q.busy--;
      } // given up while it waited: it was not counted any more
      me.over = true;
      q.open--;
      if (job.alone) {
        q.lone = false;
      }
      startNext(q);
      if (!q.open && !q.left.length) {
        q.done();
      }
    });
}

// Runs fn without counting the job that called it. The job goes on at once when fn ends, also when others took its place:
// a delay here would change what the test measures.
async function runIdle(q, fn) {
  const me = q.current.getStore();
  if (!me || me.over) {
    return fn();
  }
  if (me.waits++ === 0) {
    q.busy--;
    startNext(q);
  }
  try {
    return await fn();
  } finally {
    if (--me.waits === 0 && !me.over) {
      q.busy++;
    }
  }
}

// resolves when all have ended; an error of a job is thrown after the others have ended too
async function runAll(q, jobs) {
  const rank = (j) => {
    if (j.alone) {
      return 2;
    }
    return j.first ? 0 : 1;
  };
  q.left = [...jobs].sort((a, b) => rank(a) - rank(b));
  q.errors = [];
  q.peak = 0;
  if (q.left.length) {
    await new Promise((ok) => {
      q.done = ok;
      startNext(q);
    });
  }
  if (q.errors.length) {
    throw q.errors[0];
  }
}

// A job is { go, first, alone }. "first": a long one, started before the others. "alone": it measures time or load, so it starts
// when every other job has started and none is working, and nothing starts beside it.
function makeQueue({ busy: limit, pages }) {
  const q = newState(limit, pages);
  const idle = (fn) => runIdle(q, fn);
  const sleep = (ms) => (ms < SHORT ? nap(ms) : idle(() => nap(ms)));
  return { run: (jobs) => runAll(q, jobs), sleep, idle, peak: () => q.peak };
}
module.exports = { makeQueue, defaults, SHORT };
