/* ---------- the language of this viewer ----------
     The texts are chosen while the page loads, so another language loads it again, at the same place */
function setLanguage(code) {
  if (code === LANGUAGES[languageIndex][0]) {
    return;
  }
  saveSetting('lang', code);
  reloadInPlace(code);
}
// load the page again where the viewer was, with what they typed
function reloadInPlace(code) {
  var mine = {};
  try {
    Object.keys(localStorage).forEach(function (key) {
      if (key.indexOf(CONFIG.storagePrefix + '_') === 0 && key !== CACHE_KEY) {
        mine[key] = localStorage.getItem(key);
      }
    });
  } catch (error) {}
  try {
    history.replaceState({ board: { lang: code, was: history.state, ui: uiState(), keep: mine } }, '');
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
