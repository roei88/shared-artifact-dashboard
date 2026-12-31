// Look and mode (light or dark), set before anything is drawn.
// classes on the root: dk = dark (what the viewer chose here, else in claude.ai, else what the computer says), ed = the
// look of a code editor, gr = the green look, sk = the sky blue one. The config names the look of the board, and each viewer may choose
// another one in this browser
var LOOK = readSetting('look', CONFIG.theme);
var MODE = readSetting('mode', CONFIG.mode);
var lookNow;
(function () {
  var root = document.documentElement;
  var darkQuery = matchMedia('(prefers-color-scheme:dark)');
  function f() {
    var theme = MODE;
    if (MODE === 'auto') {
      theme = root.dataset.theme;
    } else if (MODE === 'device') {
      theme = '';
    }
    var dark = theme === 'dark' || (theme !== 'light' && darkQuery.matches);
    root.classList.toggle('dk', dark);
    root.classList.toggle('gr', LOOK === 'green');
    root.classList.toggle('sk', LOOK === 'sky');
    root.classList.toggle('ed', LOOK === 'editor' || (!['fields', 'green', 'sky'].includes(LOOK) && dark));
  }
  lookNow = f;
  f();
  darkQuery.addEventListener('change', f);
  new MutationObserver(f).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
})();
