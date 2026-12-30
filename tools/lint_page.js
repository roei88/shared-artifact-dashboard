// Lints the JavaScript of the page. Its files are joined into one function in the order of their names, so they are
// checked joined, and each finding is reported with its own file and line. Once with every optional part, once with the
// files that stand in their place.
const fs = require('fs');
const path = require('path');
const { Linter } = require('eslint');
const { rules } = require('../eslint.config.js');

const folder = path.join(__dirname, '../plugin/skills/shared-artifact-dashboard/assets/src/js');
const names = `window document localStorage history location navigator console setTimeout clearTimeout setInterval
  clearInterval requestAnimationFrame matchMedia getComputedStyle Intl URL Blob File FileReader Image DOMParser Event
  KeyboardEvent innerWidth innerHeight scrollX scrollY scrollTo scrollBy addEventListener removeEventListener crypto
  performance CSS ResizeObserver MutationObserver IntersectionObserver AbortController TextEncoder TextDecoder fetch createImageBitmap Response CompressionStream DecompressionStream btoa atob`;
const globals = Object.fromEntries(names.split(/\s+/).map((name) => [name, 'readonly']));

/** the names of the files of one build: the optional parts, or what stands in their place */
function filesOf(withOptional) {
  const all = fs.readdirSync(folder).sort();
  const parts = all.filter((name) => name.endsWith('.js') && !name.endsWith('.off.js'));
  if (withOptional) {
    return parts;
  }
  return parts.map((name) => {
    const off = name.replace(/\.js$/, '.off.js');
    return all.includes(off) ? off : name;
  });
}

/** the joined code, and for each of its lines the file and the line there */
function join(files) {
  const lines = ['(function () {', "'use strict';"];
  const places = [null, null];
  for (const name of files) {
    const text = fs.readFileSync(path.join(folder, name), 'utf8').replace(/\{\{js:\w+\}\}/g, '{}');
    text
      .replace(/\n$/, '')
      .split('\n')
      .forEach((line, at) => {
        lines.push(line);
        places.push({ name, line: at + 1 });
      });
  }
  lines.push('})();');
  return { code: lines.join('\n'), places };
}

const found = new Map();
// a variable that only an optional part uses is unused in the other build: it counts when both builds say it
const unused = new Map();
for (const withOptional of [true, false]) {
  const { code, places } = join(filesOf(withOptional));
  const config = { languageOptions: { ecmaVersion: 'latest', sourceType: 'script', globals }, rules };
  for (const message of new Linter().verify(code, config)) {
    const place = places[message.line - 1];
    // the one function around the whole page is as long as the page
    if (!place && message.ruleId === 'max-lines-per-function') {
      continue;
    }
    const where = place ? `${place.name}:${place.line}:${message.column}` : `joined:${message.line}`;
    const line = `${where} ${message.ruleId} ${message.message.replace(/ on line \d+ column \d+/, '')}`;
    if (message.ruleId === 'no-unused-vars') {
      unused.set(line, (unused.get(line) || 0) + 1);
      if (unused.get(line) < 2) {
        continue;
      }
    }
    found.set(line, message.severity);
  }
}
for (const [line, severity] of found) {
  console.log(`${severity === 2 ? 'error' : 'warning'} ${line}`);
}
const errors = [...found.values()].filter((severity) => severity === 2).length;
console.log(`page: ${errors} errors, ${found.size - errors} warnings`);
process.exitCode = errors ? 1 : 0;
