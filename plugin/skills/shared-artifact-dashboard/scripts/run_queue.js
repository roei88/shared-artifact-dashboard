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
function makeQueue({ busy: limit, pages }) {
  const current = new AsyncLocalStorage();
  let left = [];
  let busy = 0;
  let open = 0;
  let peak = 0;
  let lone = false;
  let done = () => {};
  let errors = [];

  function next() {
    while (left.length && !lone && open < pages && (left[0].alone ? busy === 0 : busy < limit)) {
      start(left.shift());
    }
  }

  function start(job) {
    const me = { waits: 0, over: false };
    busy++;
    open++;
    peak = Math.max(peak, open);
    lone = !!job.alone;
    current
      .run(me, async () => job.go())
      .catch((e) => {
        errors.push(e);
      })
      .then(() => {
        if (!me.waits) {
          busy--;
        } // given up while it waited: it was not counted any more
        me.over = true;
        open--;
        if (job.alone) {
          lone = false;
        }
        next();
        if (!open && !left.length) {
          done();
        }
      });
  }

  // Runs fn without counting the job that called it. The job goes on at once when fn ends, also when others took its place:
  // a delay here would change what the test measures.
  async function idle(fn) {
    const me = current.getStore();
    if (!me || me.over) {
      return fn();
    }
    if (me.waits++ === 0) {
      busy--;
      next();
    }
    try {
      return await fn();
    } finally {
      if (--me.waits === 0 && !me.over) {
        busy++;
      }
    }
  }

  const sleep = (ms) => (ms < SHORT ? nap(ms) : idle(() => nap(ms)));

  // resolves when all have ended; an error of a job is thrown after the others have ended too
  async function run(jobs) {
    const rank = (j) => {
      if (j.alone) {
        return 2;
      }
      return j.first ? 0 : 1;
    };
    left = [...jobs].sort((a, b) => rank(a) - rank(b));
    errors = [];
    peak = 0;
    if (left.length) {
      await new Promise((ok) => {
        done = ok;
        next();
      });
    }
    if (errors.length) {
      throw errors[0];
    }
  }

  return { run, sleep, idle, peak: () => peak };
}
module.exports = { makeQueue, defaults, SHORT };
