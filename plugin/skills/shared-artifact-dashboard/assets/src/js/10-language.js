// The viewer's language: which one it is, the texts in it, T(), and the markup of the page in it.
// languageIndex is the number of the language this viewer reads, in LANGUAGES. carriedState: what a change of language
// brought along
var languageIndex = 0;
var carriedState = null;
// a change of language loads the page again. A busy browser can load it before it has stored the last changes, so the
// choice, drafts and unsent edits come along in history.state: only this page can write it, the name of the window
// could be set by any site before it opened the board
try {
  var past = history.state;
  if (past && past.board) {
    carriedState = past.board;
    history.replaceState(carriedState.was === undefined ? null : carriedState.was, '');
    for (var storedKey in carriedState.keep) {
      if (storedKey.indexOf(CONFIG.storagePrefix + '_') === 0) {
        localStorage.setItem(storedKey, carriedState.keep[storedKey]);
      }
    }
  }
} catch (error) {}
var lang0 = carriedState ? carriedState.lang : readSetting('lang');
LANGUAGES.forEach(function (language, index) {
  if (language[0] === lang0) {
    languageIndex = index;
  }
});
// The page holds English and the board's own language; another one is the file lang/<code>.js. What was loaded is kept in
// this browser as {code, version, texts}, so the next visit starts in it at once
var missingLanguage = '';
var keptTexts = null;
if (!TEXTS[languageIndex]) {
  try {
    keptTexts = (carriedState && carriedState.texts) || JSON.parse(readSetting('texts', 'null'));
  } catch (error) {}
  if (keptTexts && keptTexts.code === LANGUAGES[languageIndex][0]) {
    TEXTS[languageIndex] = keptTexts.texts;
  } else {
    missingLanguage = LANGUAGES[languageIndex][0];
    keptTexts = null;
    languageIndex = 0;
  }
}
var RTL = LANGUAGES[languageIndex][2] === 'rtl';
var texts = Object.assign({}, TEXTS[BASE_LANGUAGE], TEXTS[languageIndex]);
var pluralRules = new Intl.PluralRules([LANGUAGES[languageIndex][0], 'en']);
// T gives the text of a key, and puts the values in place of its {names}. With a count {n} the text has a form for each
// kind of number that the language tells apart (one, two, few...), and "other" for the rest
var T = function (key, values) {
  var text = key in texts ? texts[key] : texts[key + '.' + pluralRules.select(values.n)] || texts[key + '.other'];
  return values
    ? text.replace(/\{(\w+)\}/g, function (whole, name) {
        return name in values ? values[name] : whole;
      })
    : text;
};
if (languageIndex) {
  document.querySelector('.page').outerHTML = PAGE_MARKUP.replace(/\{\{t:([\w.]+)\}\}/g, function (whole, key) {
    return texts[key].replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  });
  document.querySelector('.page').dir = LANGUAGES[languageIndex][2];
}
// packages and sources: the config gives the keys, the texts have the names
function labelsFor(group, keys) {
  var labels = {};
  keys.forEach(function (key) {
    labels[key] = texts['default.' + group + '.' + key];
  });
  return labels;
}
document.documentElement.lang = LANGUAGES[languageIndex][0];
document.documentElement.dir = LANGUAGES[languageIndex][2];
