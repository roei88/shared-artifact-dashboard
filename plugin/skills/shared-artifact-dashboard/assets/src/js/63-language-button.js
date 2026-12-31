/* ---------- the language of this viewer ----------
     The texts are chosen while the page loads, so another language loads it again, at the same place */
// loads lang/<code>.js. A script and not fetch(), so that it also works on a page that is opened from the disk. When two
// are asked for, only the last one counts
var askedLanguage = '';
function loadLanguage(code, done) {
  var script = document.createElement('script');
  var arrived = null;
  askedLanguage = code;
  window.BOARD_LANGUAGE = function (file) {
    if (file[0] === code) {
      arrived = { code: file[0], version: file[1], texts: file[2] };
    }
  };
  script.onload = script.onerror = function () {
    script.remove();
    if (askedLanguage === code) {
      done(arrived);
    }
  };
  script.src = 'lang/' + code + '.js';
  document.head.append(script);
}
function setLanguage(code) {
  var index = LANGUAGES.findIndex(function (language) {
    return language[0] === code;
  });
  if (index === languageIndex) {
    askedLanguage = '';
    return;
  }
  if (TEXTS[index]) {
    saveSetting('lang', code);
    reloadInPlace(code);
    return;
  }
  loadLanguage(code, function (loaded) {
    if (!loaded) {
      toast(T('settings.lang_failed'));
      return;
    }
    saveSetting('lang', code);
    saveSetting('texts', JSON.stringify(loaded));
    reloadInPlace(code, loaded);
  });
}
// a language that was chosen before its texts were kept here, or whose texts are older than the page. The page loads again
// only when the browser really kept them, so this never goes round in circles
(function () {
  var code = missingLanguage || (keptTexts && keptTexts.version !== CONFIG.languageVersion ? keptTexts.code : '');
  if (!code) {
    // a browser can lose what was saved just before a page loads again: the texts came along, so keep them now
    if (keptTexts && !readSetting('texts', '')) {
      saveSetting('texts', JSON.stringify(keptTexts));
    }
    return;
  }
  loadLanguage(code, function (loaded) {
    if (!loaded || loaded.version !== CONFIG.languageVersion) {
      return;
    }
    var text = JSON.stringify(loaded);
    saveSetting('texts', text);
    if (readSetting('texts') === text) {
      reloadInPlace(code, loaded);
    }
  });
})();
// load the page again where the viewer was, with what they typed
function reloadInPlace(code, loaded) {
  var mine = {};
  try {
    Object.keys(localStorage).forEach(function (key) {
      if (
        key.indexOf(CONFIG.storagePrefix + '_') === 0 &&
        key !== CACHE_KEY &&
        key !== CONFIG.storagePrefix + '_texts'
      ) {
        mine[key] = localStorage.getItem(key);
      }
    });
  } catch (error) {}
  try {
    history.replaceState(
      { board: { lang: code, was: history.state, ui: uiState(), keep: mine, texts: loaded || keptTexts } },
      '',
    );
  } catch (error) {}
  location.reload();
}
/* the languages as they are listed: the ones from left to right together, then the ones from right to left, whichever is the board's own */
function languagesByDirection() {
  var writtenFrom = function (direction) {
    return LANGUAGES.filter(function (language) {
      return language[2] === direction;
    });
  };
  return writtenFrom('ltr').concat(writtenFrom('rtl'));
}
/* a button that is always in sight: beside the settings, or at the end of the two tabs where the page is narrow. Each language is written as its own speakers write it */
(function () {
  if (LANGUAGES.length < 2) {
    return;
  }
  var button = el('button', 'set-btn lang-btn');
  var tabs = document.querySelector('.tabs');
  var wide = matchMedia('(min-width:1180px)');
  button.id = 'lang-btn';
  button.append(el('span', 'set-ico lang-ico'));
  button.title = T('settings.lang') + ': ' + LANGUAGES[languageIndex][1];
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  function place() {
    if (wide.matches) {
      $('tt-set').before(button);
    } else {
      tabs.append(button);
    }
    put();
  }
  function put() {
    var menu = $('lang-menu');
    if (!menu) {
      return;
    }
    var rect = button.getBoundingClientRect();
    placePanel(menu, rect);
    menu.style.insetInlineEnd =
      Math.max(8, Math.min(Math.round(distanceFromSide(rect, 1)), innerWidth - menu.offsetWidth - 8)) + 'px';
  }
  function close() {
    var menu = $('lang-menu');
    if (menu) {
      menu.remove();
      button.setAttribute('aria-expanded', 'false');
    }
  }
  function open() {
    closeReleaseMenu();
    closeProjectMenu();
    var menu = el('div', 'vb-menu lang-menu');
    menu.id = 'lang-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', T('settings.lang'));
    languagesByDirection().forEach(function (language) {
      var isCurrent = language === LANGUAGES[languageIndex];
      var entry = el('button', 'rel' + (isCurrent ? ' on' : ''), language[1]);
      entry.lang = language[0];
      entry.dir = language[2];
      entry.dataset.v = language[0];
      entry.setAttribute('role', 'menuitemradio');
      entry.setAttribute('aria-checked', isCurrent ? 'true' : 'false');
      onClick(entry, function () {
        close();
        button.focus();
        setLanguage(language[0]);
      });
      menu.append(entry);
    });
    document.body.append(menu);
    put();
    button.setAttribute('aria-expanded', 'true');
    menu.querySelector('.on').focus();
  }
  onClick(button, function () {
    if ($('lang-menu')) {
      close();
    } else {
      open();
    }
  });
  document.addEventListener('click', function (event) {
    var menu = $('lang-menu');
    if (menu && !menu.contains(event.target) && !button.contains(event.target)) {
      close();
    }
  });
  document.addEventListener('keydown', function (event) {
    var menu = $('lang-menu');
    if (!menu) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      button.focus();
    } else if (event.key === 'Tab') {
      close();
    } else {
      moveWithArrows(menu, event);
    }
  });
  window.addEventListener('resize', put);
  wide.addEventListener('change', place);
  place();
})();
