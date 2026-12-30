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
var db = null;
var assets = null;
var perms = null;
var myId = null;
var canWrite = false;
var cacheShown = false;
var loadNote = false;
var liveDocs = { items: null, releases: null, log: null };
var isConfirmed = {};
var livePending = {};
var staleShown = false;
function docsToShow(col) {
  var lv = liveDocs[col];
  var sd = CACHE[col] || [];
  if (!lv) {
    return sd;
  }
  if (isConfirmed[col] || (snapshotCounts[col] || {}).confirmed) {
    return lv;
  } /* once confirmed, never the older saved copy: it still holds what was deleted since */
  var m = {};
  sd.forEach(function (d) {
    m[d.id] = d;
  });
  lv.forEach(function (d) {
    var s = m[d.id];
    if (!s || String(d.updatedAt || d.at || '') >= String(s.updatedAt || s.at || '')) {
      m[d.id] = d;
    }
  });
  return Object.keys(m).map(function (k) {
    return m[k];
  });
}
function updateSyncState() {
  var fresh = !!(isConfirmed.items && isConfirmed.releases);
  var lg = document.querySelector('.ovr-top .logo');
  if (fresh) {
    if (isSynced()) {
      syncBad = 0;
    }
    if (staleShown) {
      staleShown = false;
      logStep('live data confirmed again');
    }
    if (lg) {
      lg.classList.remove('stale');
    }
    showSyncState(T('sync.ok'));
  }
}
function showStale(why) {
  if (isConfirmed.items && isConfirmed.releases) {
    return;
  }
  if (!cacheShown && !liveDocs.items && !loadNote) {
    loadNote = true;
    setStatus(T('load.waiting'), T('load.waiting_hint'));
  }
  var lg = document.querySelector('.ovr-top .logo');
  if (lg) {
    lg.classList.add('stale');
  }
  showSyncState(T('sync.saved_copy'));
  if (!staleShown) {
    staleShown = true;
    logStep('stale view (' + why + ')');
  }
}
var downloadsApi = null;
var USER_IDS = CONFIG.userIds;
var items = [];
var releases = [];
var logs = [];
var selectedRelease = '';
var selAuto = '';
var view = 'board';
var filter = 'open';
var special = '';
var typeFilter = '';
var extraFilters = { own: '', sev: '', pkg: '', src: '' };
var sortBy = 'manual';
var query = '';
var lastNew = null;
var sb0 = readSetting('sort');
if (/^(manual|key|urgency|sev|due|updated)$/.test(sb0 || '')) {
  sortBy = sb0;
}
var MIRROR_DOC = CONFIG.mirrorDoc;
var mcpApi = null;
var mirrorTimer = null;
var mirrorBusy = false;
var diagState = { start: new Date().toISOString(), steps: [] };
var openDetails = {};
var sticky = {};
var pendingRender = false;
var logWho = '';
function viewKey() {
  return [
    filter,
    special,
    typeFilter,
    extraFilters.own,
    extraFilters.sev,
    extraFilters.pkg,
    extraFilters.src,
    selectedRelease,
    query,
    view,
  ].join('|');
}
function filterValueOf(i, k) {
  if (k === 'own') {
    return i.owner || 'none';
  }
  if (k === 'sev') {
    return String(i.sev || 3);
  }
  if (k === 'pkg') {
    return i.pkg || 'general';
  }
  return i.source || 'other';
}
function countExtraFilters() {
  return ['own', 'sev', 'pkg', 'src'].filter(function (k) {
    return !!extraFilters[k];
  }).length;
}
function isTypingIn(id) {
  var ae = document.activeElement;
  var box = $(id);
  return !!(ae && box && box.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
}
function isTypingInTasks() {
  return isTypingIn('items');
}

var pendingPanel = { inbox: false, relpanel: false };
var inboxSeg = readSetting('inbox_seg') === 'done' ? 'done' : 'wait';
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
function dateField(id, value, onSave) {
  var inp = document.createElement('input');
  inp.type = 'date';
  inp.id = id;
  inp.value = value || '';
  var t = null;
  var last = value || '';
  function plausible(v) {
    if (v === '') {
      return true;
    }
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    return !!m && +m[1] >= 2024 && +m[1] <= 2100;
  }
  function commit(final) {
    clearTimeout(t);
    t = null;
    if (inp.value === last) {
      return;
    }
    if (!plausible(inp.value)) {
      if (final) {
        toast(T('msg.bad_date'));
        inp.value = last;
      }
      return;
    }
    last = inp.value;
    onSave(inp.value);
  }
  inp.addEventListener('change', function () {
    clearTimeout(t);
    if (plausible(inp.value)) {
      t = setTimeout(function () {
        commit(false);
      }, 2500);
    }
  });
  inp.addEventListener('blur', function () {
    commit(true);
  });
  inp.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit(true);
    }
  });
  return inp;
}

/* ---------- helpers ---------- */
function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (tag === 'button') {
    e.type = 'button';
  }
  if (cls) {
    e.className = cls;
  }
  if (text != null) {
    e.textContent = text;
  }
  return e;
}
function onClick(e, fn) {
  e.addEventListener('click', fn);
}
function nowIso() {
  return new Date().toISOString();
}
function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function formatTime(iso) {
  if (!iso) {
    return '';
  }
  var d = new Date(iso);
  if (isNaN(d)) {
    return '';
  }
  return T('format.time', {
    d: twoDigits(d.getDate()),
    m: twoDigits(d.getMonth() + 1),
    y: d.getFullYear(),
    yy: twoDigits(d.getFullYear() % 100),
    h: twoDigits(d.getHours()),
    min: twoDigits(d.getMinutes()),
  });
}
function twoDigits(n) {
  return String(n).padStart(2, '0');
}
function formatDate(ymd) {
  if (!ymd) {
    return '';
  }
  var p = String(ymd).split('-');
  return p.length === 3 ? T('format.date', { d: p[2], m: p[1], y: p[0], yy: p[0].slice(2) }) : ymd;
}
function today() {
  var d = new Date();
  return d.getFullYear() + '-' + twoDigits(d.getMonth() + 1) + '-' + twoDigits(d.getDate());
}
function fillSelect(select, map, def) {
  select.textContent = '';
  Object.keys(map).forEach(function (k) {
    var o = document.createElement('option');
    o.value = k;
    o.textContent = map[k];
    if (k === String(def)) {
      o.selected = true;
    }
    select.appendChild(o);
  });
}
var toastT;
function toast(msg, ms) {
  var t = $('toast');
  if (!t) {
    t = el('div', 'toast');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(function () {
    t.hidden = true;
  }, ms || 2600);
}
function setStatus(title, detail) {
  var s = $('status');
  if (!title) {
    s.hidden = true;
    s.textContent = '';
    return;
  }
  s.hidden = false;
  s.textContent = '';
  s.appendChild(el('b', null, title));
  if (detail) {
    s.appendChild(el('span', 'small muted', detail));
  }
}
var snapshotCounts = {};
function diagData() {
  var newest = '';
  (liveDocs.items || []).forEach(function (d) {
    var u = String(d.updatedAt || '');
    if (u > newest) {
      newest = u;
    }
  });
  return {
    opened: diagState.start,
    now: new Date().toISOString(),
    ua: navigator.userAgent.slice(0, 160),
    url: location.href.split('#')[0].slice(0, 80),
    live: { items: !!liveDocs.items, releases: !!liveDocs.releases, log: !!liveDocs.log },
    fresh: {
      items: !!isConfirmed.items,
      releases: !!isConfirmed.releases,
      log: !!isConfirmed.log,
      projects: !!isConfirmed.projects,
    },
    snaps: snapshotCounts,
    newestLiveItem: newest,
    cacheAt: CACHE.at,
    sort: sortBy,
    canWrite: canWrite,
    steps: diagState.steps.slice(-60),
  };
}
