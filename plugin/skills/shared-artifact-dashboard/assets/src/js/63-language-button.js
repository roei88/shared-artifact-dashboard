/* ---------- the language of this viewer ----------
     The texts are chosen while the page loads, so another language loads it again, at the same place */
function setLanguage(v) {
  if (v === LANGUAGES[languageIndex][0]) {
    return;
  }
  saveSetting('lang', v);
  var mine = {};
  try {
    Object.keys(localStorage).forEach(function (k) {
      if (k.indexOf(CONFIG.storagePrefix + '_') === 0 && k !== CACHE_KEY) {
        mine[k] = localStorage.getItem(k);
      }
    });
  } catch (e) {}
  try {
    history.replaceState({ board: { lang: v, was: history.state, ui: uiState(), keep: mine } }, '');
  } catch (e) {}
  location.reload();
}
/* the languages as they are listed: the ones from left to right together, then the ones from right to left, whichever is the board's own */
function languagesByDirection() {
  var by = function (d) {
    return LANGUAGES.filter(function (l) {
      return l[2] === d;
    });
  };
  return by('ltr').concat(by('rtl'));
}
/* a button that is always in sight: beside the settings, or at the end of the two tabs where the page is narrow. Each language is written as its own speakers write it */
(function () {
  if (LANGUAGES.length < 2) {
    return;
  }
  var b = el('button', 'set-btn lang-btn');
  var tabs = document.querySelector('.tabs');
  var wide = matchMedia('(min-width:1180px)');
  b.id = 'lang-btn';
  b.append(el('span', 'set-ico lang-ico'));
  b.title = T('settings.lang') + ': ' + LANGUAGES[languageIndex][1];
  b.setAttribute('aria-label', b.title);
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-expanded', 'false');
  function place() {
    if (wide.matches) {
      $('tt-set').before(b);
    } else {
      tabs.append(b);
    }
    put();
  }
  function put() {
    var m = $('lang-menu');
    if (!m) {
      return;
    }
    var rc = b.getBoundingClientRect();
    placePanel(m, rc);
    m.style.insetInlineEnd =
      Math.max(8, Math.min(Math.round(distanceFromSide(rc, 1)), innerWidth - m.offsetWidth - 8)) + 'px';
  }
  function close() {
    var m = $('lang-menu');
    if (m) {
      m.remove();
      b.setAttribute('aria-expanded', 'false');
    }
  }
  function open() {
    closeReleaseMenu();
    closeProjectMenu();
    var m = el('div', 'vb-menu lang-menu');
    m.id = 'lang-menu';
    m.setAttribute('role', 'menu');
    m.setAttribute('aria-label', T('settings.lang'));
    languagesByDirection().forEach(function (l) {
      var me = l === LANGUAGES[languageIndex];
      var o = el('button', 'rel' + (me ? ' on' : ''), l[1]);
      o.lang = l[0];
      o.dir = l[2];
      o.dataset.v = l[0];
      o.setAttribute('role', 'menuitemradio');
      o.setAttribute('aria-checked', me ? 'true' : 'false');
      onClick(o, function () {
        close();
        b.focus();
        setLanguage(l[0]);
      });
      m.append(o);
    });
    document.body.append(m);
    put();
    b.setAttribute('aria-expanded', 'true');
    m.querySelector('.on').focus();
  }
  onClick(b, function () {
    if ($('lang-menu')) {
      close();
    } else {
      open();
    }
  });
  document.addEventListener('click', function (e) {
    var m = $('lang-menu');
    if (m && !m.contains(e.target) && !b.contains(e.target)) {
      close();
    }
  });
  document.addEventListener('keydown', function (e) {
    var m = $('lang-menu');
    if (!m) {
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      b.focus();
    } else if (e.key === 'Tab') {
      close();
    } else {
      moveWithArrows(m, e);
    }
  });
  window.addEventListener('resize', put);
  wide.addEventListener('change', place);
  place();
})();
