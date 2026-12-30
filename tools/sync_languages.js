// The places for translations: one file for each language of assets/languages.json, with every key of en.json in the same order. An empty text waits for its translation.
//   node tools/sync_languages.js            adds what is missing, removes what English no longer has, and says how far each language is
//   node tools/sync_languages.js --check    writes nothing; exit code 1 when a file is not as this script writes it
const fs = require('fs');
const path = require('path');
const at = process.argv.indexOf('--in');
const assets =
  at > 0 ? process.argv[at + 1] : path.join(__dirname, '../plugin/skills/shared-artifact-dashboard/assets');
const check = process.argv.includes('--check');
const file = (c) => path.join(assets, 'lang', c + '.json');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const en = read(file('en'));
const languages = read(path.join(assets, 'languages.json'));
const stem = (k) => k.replace(/\.\w+$/, '');
const isCount = (k) => /\.(one|other)$/.test(k) && stem(k) + '.one' in en && stem(k) + '.other' in en;

// the forms of a count that whole numbers need in this language. A language the runtime does not know is treated like English, as on the page
function forms(code) {
  const rule = new Intl.PluralRules([code, 'en']);
  const seen = new Set(['other']);
  for (let n = 0; n <= 200; n++) {
    seen.add(rule.select(n));
  }
  return ['zero', 'one', 'two', 'few', 'many', 'other'].filter((f) => seen.has(f));
}

let old = 0;
for (const code of Object.keys(languages)) {
  const have = fs.existsSync(file(code)) ? read(file(code)) : {};
  const out = {};
  const need = forms(code);
  for (const k of Object.keys(en)) {
    if (!isCount(k)) {
      out[k] = have[k] || '';
    } else if (k.endsWith('.other')) {
      for (const f of need) {
        out[stem(k) + '.' + f] = have[stem(k) + '.' + f] || '';
      }
    }
  }
  const text =
    '{\n' +
    Object.entries(out)
      .map(([k, v]) => JSON.stringify(k) + ': ' + JSON.stringify(v))
      .join(',\n') +
    '\n}\n';
  const same = fs.existsSync(file(code)) && fs.readFileSync(file(code), 'utf8').replace(/\r\n/g, '\n') === text;
  if (!same) {
    old++;
    if (!check) {
      fs.writeFileSync(file(code), text);
    }
  }
  const gone = Object.keys(have).filter((k) => have[k] && !(k in out));
  const done = Object.keys(out).filter((k) => out[k]).length;
  let state = '';
  if (!same) {
    state = check ? '  OUT OF DATE' : '  written';
  }
  console.log(
    `${code.padEnd(4)} ${languages[code].dir}  ${done} of ${Object.keys(out).length} texts  forms: ${need.join(', ')}${state}${gone.length ? '  no longer used: ' + gone.join(', ') : ''}`,
  );
}
if (check && old) {
  console.log('run: node tools/sync_languages.js');
  process.exit(1);
}
