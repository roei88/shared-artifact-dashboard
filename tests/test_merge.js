// Two people change one text: the page's own merge, on many made-up texts. No browser, under a second.
//   node tests/test_merge.js
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');

const SRC = '../plugin/skills/shared-artifact-dashboard/assets/src/js/29-merge.js';
const code = fs.readFileSync(path.join(__dirname, SRC), 'utf8');
const { mergeThreeWays, mergeField } = new Function(
  `var MERGED_TEXT_FIELDS = { note: 1 }; ${code}; return { mergeThreeWays, mergeField };`,
)();
const lines = (s) => s.split(' ').join('\n');

// [what, base, mine, theirs, the text, whether a person is asked]
for (const [what, base, mine, theirs, want, asks] of [
  ['two places and one between them', 'a b c d e', 'A b c d E', 'a b C d e', 'A b C d E', false],
  ['both took one line out, one adds', 'a b c', 'a c', 'a c d', 'a c d', false],
  ['the same change, and one more', 'a b c d', 'A b c d', 'A b c D', 'A b c D', false],
  ['one line changed by both', 'a b c d e', 'A b c d E', 'a2 b c d e', 'A a2 b c d E', true],
  ['one line changed by both, only that one', 'a b c', 'a B1 c', 'a B2 c', 'a B1 B2 c', true],
]) {
  for (const [x, y] of [
    [mine, theirs],
    [theirs, mine],
  ]) {
    const got = mergeThreeWays(lines(base), lines(x), lines(y));
    assert.deepEqual([got.text, !!got.conflict], [lines(want), asks], what);
  }
}

// the same numbers in every run
let seed = 7;
const random = (n) => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) % n;
};
const RUNS = 20000;
let unstable = 0;
for (let run = 0; run < RUNS; run++) {
  const base = Array.from({ length: 1 + random(8) }, (_, i) => 'line' + i);
  const apart = run % 2 === 1; // each line belongs to one of the two, who changes only their own
  const owner = base.map(() => random(2));
  const expected = base.map((line) => [line]);
  let made = 0;
  const side = (who) =>
    base.flatMap((line, i) => {
      if (apart && owner[i] !== who) {
        return [line];
      }
      const word = `w${who}.${made++}`;
      expected[i] = [[], [word], [line], [line], [line]][random(5)];
      return !apart && random(5) === 0 ? [...expected[i], word + '+'] : expected[i];
    });
  const [mine, theirs] = [side(0).join('\n'), side(1).join('\n')];
  const text = base.join('\n');
  const got = mergeThreeWays(text, mine, theirs);
  const out = got.text.split('\n').filter(Boolean);
  const say = JSON.stringify({ base, mine, theirs, out });
  assert.equal(new Set(out).size, out.length, 'a line is doubled ' + say);
  assert.equal(mergeThreeWays(text, theirs, mine).text, got.text, 'the order depends on whose text it is ' + say);
  for (const line of `${mine}\n${theirs}`.split('\n')) {
    assert.ok(!line || base.includes(line) || out.includes(line), 'a line that somebody wrote is lost ' + say);
  }
  if (apart) {
    assert.deepEqual([out, !!got.conflict], [expected.flat(), false], 'changes of different lines ' + say);
  }
  // the other page has sent the combined text already: combining again adds nothing
  unstable += mergeField({ b: { note: [text] }, d: { note: mine } }, 'note', got.text) !== got.text;
}
assert.ok(unstable < RUNS / 100, `${unstable} of ${RUNS} texts change when they are combined twice`);
console.log(`ALL PASSED (${RUNS} texts, ${unstable} not the same when combined twice)`);
