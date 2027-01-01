// The rules for the JavaScript of the repository. The files of the page are one function, so tools/lint_page.js lints
// them joined, with the same rules.
const rules = {
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  curly: ['error', 'all'],
  'one-var': ['error', 'never'],
  'no-undef': 'error',
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
  'no-redeclare': 'error',
  'no-shadow': 'error',
  'no-nested-ternary': 'error',
  'no-use-before-define': ['error', { functions: false, variables: false }],
  'max-lines-per-function': ['warn', 60],
};
// Node, and the browser for what the tests run inside the page
const names = `require module exports __dirname process console Buffer setTimeout clearTimeout setInterval clearInterval
  URL WebSocket fetch window document localStorage sessionStorage history location navigator innerWidth innerHeight
  matchMedia getComputedStyle Event KeyboardEvent MouseEvent FocusEvent InputEvent File Blob DataTransfer crypto
  performance PerformanceObserver Node Storage TextEncoder atob Image HTMLAnchorElement`;
const globals = Object.fromEntries(names.split(/\s+/).map((name) => [name, 'readonly']));

module.exports = [
  {
    ignores: ['node_modules/', 'local/', 'plugin/skills/shared-artifact-dashboard/assets/src/'],
  },
  { files: ['**/*.js'], languageOptions: { ecmaVersion: 'latest', sourceType: 'commonjs', globals }, rules },
  // the home of a board: modules for workerd, joined into one worker.js by build_home.py
  {
    files: ['plugin/skills/shared-artifact-dashboard/assets/home/**/*.js'],
    // the pages are used by core.js, which is joined to them
    rules: {
      ...rules,
      'no-unused-vars': [
        'error',
        { args: 'none', caughtErrors: 'none', varsIgnorePattern: 'Page$|^signin$|^emailOf$' },
      ],
    },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: Object.fromEntries(
        [
          'Request',
          'Response',
          'Headers',
          'WebSocketPair',
          'WebSocketRequestResponsePair',
          'btoa',
          'atob',
          'structuredClone',
          'AbortController',
          'addEventListener',
          'document',
          'navigator',
        ].map((n) => [n, 'readonly']),
      ),
    },
  },
  // a file of board tests is a list of tests in one function
  { files: ['**/board_tests/*.js'], rules: { 'max-lines-per-function': 'off' } },
];
module.exports.rules = rules;
