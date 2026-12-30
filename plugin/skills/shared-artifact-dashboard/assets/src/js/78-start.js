/* Starting the board. */
/* what came along with a change of language goes before what claude.ai hands over, which can be empty or older */
async function startBoard(d) {
  if (started) {
    return;
  }
  started = true;
  restoreUi(carriedState ? carriedState.ui : d);
  if (CACHE.items.length) {
    cacheShown = true;
    refresh();
    showSyncState(T('load.connecting', { at: cacheAtText() }));
  }
  logStep('device copy: ' + CACHE.items.length + ' items' + (CACHE.at ? ', at ' + CACHE.at : ''));
  if (!window.claude || !window.claude.use) {
    logStep('no window.claude');
    if (!cacheShown) {
      setStatus(T('load.no_database'), T('load.no_database_hint'));
    }
    return;
  }
  canWrite = true;
  db = await window.claude.use('db');
  logStep('use db: ' + (db ? 'ok' : 'null'));
  if (!db) {
    noDb = true;
    canWrite = false;
    if (!cacheShown) {
      setStatus(T('load.no_access'), T('load.no_access_hint'));
    } else {
      showSyncState(T('load.view_copy', { at: cacheAtText() }));
    }
    return;
  }
  try {
    perms = await withTimeout(window.claude.use('permissions'), 3000);
  } catch (e) {
    perms = null;
  }
  loadBoard();
  window.claude.use('downloads').then(function (api) {
    downloadsApi = api;
    logStep('use downloads: ' + (api ? 'ok' : 'null'));
  });
  window.claude.use('assets').then(function (a) {
    assets = a;
    logStep('use assets: ' + (a ? 'ok' : 'null'));
    if (!a || !a.list) {
      return;
    }
    try {
      if (document.hasStorageAccess) {
        document.hasStorageAccess().then(
          function (v) {
            logStep('storage access at load: ' + v);
          },
          function () {
            logStep('storage access at load: error');
          },
        );
      } else {
        logStep('storage access at load: n/a');
      }
    } catch (e) {}
    a.list().then(
      function (r) {
        var n = 0;
        var diff = 0;
        var form = '';
        ((r && r.assets) || []).forEach(function (x) {
          if (x && x.id && x.url) {
            assetUrl[x.id] = x.url;
            n++;
            if (x.url !== '/_blob/' + x.id) {
              diff++;
            }
            if (!form) {
              form = String(x.url).split(x.id).join('<id>').slice(0, 120);
            }
          }
        });
        logStep('assets list: ' + n + ' urls (' + diff + ' differ from /_blob/<id>), form ' + form);
        if (diff) {
          blobProbed = {};
          blobProbeN = 0;
          renderAll();
        }
      },
      function (e) {
        logStep('assets list failed: ' + ((e && e.code) || 'error'));
      },
    );
  });
  startMirror();
  window.claude.use('user').then(async function (u) {
    if (!u) {
      return;
    }
    try {
      myId = await u.id();
    } catch (e) {}
    if (!viewerKey()) {
      var k = '';
      try {
        if (await u.isOwner()) {
          k = CONFIG.ownerKey;
        } else {
          k = USER_IDS[myId] || '';
        }
      } catch (e) {}
      if (k) {
        saveSetting('me', k);
        $('me').value = k;
        renderInbox();
      }
    }
    try {
      var c = await u.can('data.write');
      logStep('can write: ' + c);
      if (c === false) {
        canWrite = false;
        showSyncState(T('load.view_only'));
      }
    } catch (e) {}
  });
}
(function () {
  var h = null;
  try {
    h = window.claude && window.claude.hot;
  } catch (e) {}
  if (h && h.snapshot) {
    try {
      h.snapshot(uiState);
    } catch (e) {}
  }
  if (h && h.ready) {
    try {
      h.ready(function (d) {
        startBoard(d);
      });
    } catch (e) {}
    setTimeout(function () {
      startBoard();
    }, 4000);
  } else {
    startBoard(h && h.data);
  }
})();
