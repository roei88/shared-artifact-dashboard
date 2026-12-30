/* This file is code only. The data lives in the shared database and reaches every open page live; the page never republishes itself. */
/* LG is the number of the language this viewer reads, in LANGUAGES. CAME: what a change of language brought along */
var LG = 0;
var CAME = null;
/* a change of language loads the page again. A busy browser can load it before it has stored the last changes, so the choice, drafts and unsent edits come along in history.state: only this page can write it, the name of the window could be set by any site before it opened the board */
try {
  var hs = history.state;
  if (hs && hs.board) {
    CAME = hs.board;
    history.replaceState(CAME.was === undefined ? null : CAME.was, '');
    for (var k0 in CAME.keep) {
      if (k0.indexOf(CONFIG.storagePrefix + '_') === 0) {
        localStorage.setItem(k0, CAME.keep[k0]);
      }
    }
  }
} catch (e) {}
var lang0 = CAME ? CAME.lang : readSetting('lang');
LANGUAGES.forEach(function (l, i) {
  if (l[0] === lang0) {
    LG = i;
  }
});
var RTL = LANGUAGES[LG][2] === 'rtl';
var TX = Object.assign({}, TEXTS[BASE_LANGUAGE], TEXTS[LG]);
var PLURAL = new Intl.PluralRules([LANGUAGES[LG][0], 'en']);
/* T gives the text of a key, and puts the values in place of its {names}. With a count {n} the text has a form for each kind of number that the language tells apart (one, two, few...), and "other" for the rest */
var T = function (key, values) {
  var s = key in TX ? TX[key] : TX[key + '.' + PLURAL.select(values.n)] || TX[key + '.other'];
  return values
    ? s.replace(/\{(\w+)\}/g, function (m, k) {
        return k in values ? values[k] : m;
      })
    : s;
};
if (LG) {
  document.querySelector('.page').outerHTML = PAGE_MARKUP.replace(/\{\{t:([\w.]+)\}\}/g, function (m, k) {
    return TX[k].replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  });
  document.querySelector('.page').dir = LANGUAGES[LG][2];
}
/* packages and sources: the config gives the keys, the texts have the names */
function labels(group, keys) {
  var o = {};
  keys.forEach(function (k) {
    o[k] = TX['default.' + group + '.' + k];
  });
  return o;
}
document.documentElement.lang = LANGUAGES[LG][0];
document.documentElement.dir = LANGUAGES[LG][2];
var TYPE = {
  bug: T('type.bug'),
  feedback: T('type.feedback'),
  task: T('type.task'),
  improvement: T('type.improvement'),
  request: T('type.request'),
};
var SEV = { 1: T('sev.1'), 2: T('sev.2'), 3: T('sev.3'), 4: T('sev.4') };
var PKG = labels('pkg', CONFIG.packages);
var SRC = labels('source', CONFIG.sources);
var ST = {
  new: T('status.new'),
  approved: T('status.approved'),
  doing: T('status.doing'),
  fixed: T('status.fixed'),
  closed: T('status.closed'),
  wont: T('status.wont'),
};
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
var COLS = [
  ['todo', T('col.todo'), ['new', 'approved']],
  ['doing', T('col.doing'), ['doing']],
  ['review', T('col.review'), ['fixed']],
  ['done', T('col.done'), ['closed', 'wont']],
];
var MEMBERS = CONFIG.members;
var OWN = Object.assign({ none: T('config.no_owner') }, MEMBERS);
var RST = {
  planned: T('release_status.planned'),
  active: T('release_status.active'),
  released: T('release_status.released'),
  archived: T('release_status.archived'),
};
var ME = Object.assign({ '': T('config.pick_me') }, MEMBERS, { other: T('config.other_person') });
var OPEN = { new: 1, approved: 1, doing: 1, fixed: 1 };
var NOREL = 'none';
