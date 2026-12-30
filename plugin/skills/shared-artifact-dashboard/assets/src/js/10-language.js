/* The viewer's language: which one it is, the texts in it, T(), and the markup of the page in it. */
/* languageIndex is the number of the language this viewer reads, in LANGUAGES. carriedState: what a change of language brought along */
var languageIndex = 0;
var carriedState = null;
/* a change of language loads the page again. A busy browser can load it before it has stored the last changes, so the choice, drafts and unsent edits come along in history.state: only this page can write it, the name of the window could be set by any site before it opened the board */
try {
  var hs = history.state;
  if (hs && hs.board) {
    carriedState = hs.board;
    history.replaceState(carriedState.was === undefined ? null : carriedState.was, '');
    for (var k0 in carriedState.keep) {
      if (k0.indexOf(CONFIG.storagePrefix + '_') === 0) {
        localStorage.setItem(k0, carriedState.keep[k0]);
      }
    }
  }
} catch (e) {}
var lang0 = carriedState ? carriedState.lang : readSetting('lang');
LANGUAGES.forEach(function (l, i) {
  if (l[0] === lang0) {
    languageIndex = i;
  }
});
var RTL = LANGUAGES[languageIndex][2] === 'rtl';
var texts = Object.assign({}, TEXTS[BASE_LANGUAGE], TEXTS[languageIndex]);
var pluralRules = new Intl.PluralRules([LANGUAGES[languageIndex][0], 'en']);
/* T gives the text of a key, and puts the values in place of its {names}. With a count {n} the text has a form for each kind of number that the language tells apart (one, two, few...), and "other" for the rest */
var T = function (key, values) {
  var s = key in texts ? texts[key] : texts[key + '.' + pluralRules.select(values.n)] || texts[key + '.other'];
  return values
    ? s.replace(/\{(\w+)\}/g, function (m, k) {
        return k in values ? values[k] : m;
      })
    : s;
};
if (languageIndex) {
  document.querySelector('.page').outerHTML = PAGE_MARKUP.replace(/\{\{t:([\w.]+)\}\}/g, function (m, k) {
    return texts[k].replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  });
  document.querySelector('.page').dir = LANGUAGES[languageIndex][2];
}
/* packages and sources: the config gives the keys, the texts have the names */
function labelsFor(group, keys) {
  var o = {};
  keys.forEach(function (k) {
    o[k] = texts['default.' + group + '.' + k];
  });
  return o;
}
document.documentElement.lang = LANGUAGES[languageIndex][0];
document.documentElement.dir = LANGUAGES[languageIndex][2];
