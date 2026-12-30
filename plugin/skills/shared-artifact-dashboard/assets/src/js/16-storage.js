/* last confirmed data, kept in this browser only: something to show while the database answers. Never part of the page.
     Gone after two weeks without a visit, when access was taken away, and when the person turned it off (a shared computer). */
var CACHE_KEY = CONFIG.storagePrefix + '_cache1';
var cacheT = null;
var CACHE = { items: [], releases: [], projects: [], at: '' };
try {
  CACHE = Object.assign(CACHE, JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'));
  if (CACHE.at && Date.now() - Date.parse(CACHE.at) > 1209600000) {
    CACHE = { items: [], releases: [], projects: [], at: '' };
    dropCache();
  }
} catch (e) {}
function keepOn() {
  return readSetting('keep') !== 'off';
}
/* a setting of this viewer in this browser. Both never throw: a browser can refuse to store anything */
function readSetting(name, fallback) {
  try {
    return localStorage.getItem(CONFIG.storagePrefix + '_' + name) || fallback;
  } catch (e) {
    return fallback;
  }
}
function saveSetting(name, value) {
  try {
    localStorage.setItem(CONFIG.storagePrefix + '_' + name, value);
  } catch (e) {}
}
function dropCache() {
  clearTimeout(cacheT);
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch (e) {}
}
function saveCache() {
  clearTimeout(cacheT);
  if (!keepOn()) {
    return;
  }
  cacheT = setTimeout(function () {
    if (!isConfirmed.items || !isConfirmed.releases || !isConfirmed.projects) {
      return;
    }
    try {
      var j = JSON.stringify({
        at: nowIso(),
        items: liveDocs.items,
        releases: liveDocs.releases,
        projects: liveDocs.projects,
      });
      if (j.length < 1500000) {
        localStorage.setItem(CACHE_KEY, j);
      }
    } catch (e) {
      try {
        localStorage.removeItem(CACHE_KEY);
      } catch (x) {}
    }
  }, 3000);
}
var drafts = (function () {
  try {
    return JSON.parse(readSetting('drafts', '{}'));
  } catch (e) {
    return {};
  }
})();
Object.keys(drafts).forEach(function (k) {
  var d = drafts[k];
  if (d && typeof d === 'object' && Date.now() - (d.t || 0) > 1209600000) {
    delete drafts[k];
  }
});
function saveDraft(k, v) {
  if (v) {
    drafts[k] = v;
  } else {
    delete drafts[k];
  }
  if (keepOn()) {
    saveSetting('drafts', JSON.stringify(drafts));
  }
}
