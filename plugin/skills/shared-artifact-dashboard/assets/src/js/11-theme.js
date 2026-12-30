/* Look and mode (light or dark), set before anything is drawn. */
/* classes on the root: dk = dark (what the viewer chose here, else in claude.ai, else what the computer says), ed = the look of a code editor, gr = the green look.
     The config names the look of the board, and each viewer may choose another one in this browser */
var LOOK = readSetting('look', CONFIG.theme);
var MODE = readSetting('mode', CONFIG.mode);
var lookNow;
(function () {
  var r = document.documentElement;
  var q = matchMedia('(prefers-color-scheme:dark)');
  function f() {
    var t = MODE;
    if (MODE === 'auto') {
      t = r.dataset.theme;
    } else if (MODE === 'device') {
      t = '';
    }
    var d = t === 'dark' || (t !== 'light' && q.matches);
    r.classList.toggle('dk', d);
    r.classList.toggle('gr', LOOK === 'green');
    r.classList.toggle('ed', LOOK === 'editor' || (LOOK !== 'fields' && LOOK !== 'green' && d));
  }
  lookNow = f;
  f();
  q.addEventListener('change', f);
  new MutationObserver(f).observe(r, { attributes: true, attributeFilter: ['data-theme'] });
})();
