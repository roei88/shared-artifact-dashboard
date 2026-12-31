/* Starting the board. */
/* what came along with a change of language goes before what claude.ai hands over, which can be empty or older */
async function startBoard(carried) {
  if (started) {
    return;
  }
  started = true;
  restoreUi(carriedState ? carriedState.ui : carried);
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
      // a visitor who is not signed in gets an empty board: say why, and what to do
      if (!HOME) {
        tellBox(T('guest.title'), T('guest.text'));
      }
    } else {
      showSyncState(T('load.view_copy', { at: cacheAtText() }));
    }
    return;
  }
  try {
    perms = await withTimeout(window.claude.use('permissions'), 3000);
  } catch (error) {
    perms = null;
  }
  loadBoard();
  useDownloads();
  useAssets();
  startMirror();
  useViewer();
}
function useDownloads() {
  window.claude.use('downloads').then(function (api) {
    downloadsApi = api;
    logStep('use downloads: ' + (api ? 'ok' : 'null'));
  });
}
// whether the browser already lets the page reach its storage, only for the diagnostics
function logStorageAccess() {
  try {
    if (document.hasStorageAccess) {
      document.hasStorageAccess().then(
        function (allowed) {
          logStep('storage access at load: ' + allowed);
        },
        function () {
          logStep('storage access at load: error');
        },
      );
    } else {
      logStep('storage access at load: n/a');
    }
  } catch (error) {}
}
// where each file is served from; when that differs from /_blob/<id>, the page is drawn again with the given addresses
function takeAssetList(answer) {
  var count = 0;
  var diff = 0;
  var form = '';
  ((answer && answer.assets) || []).forEach(function (asset) {
    if (asset && asset.id && asset.url) {
      assetUrl[asset.id] = asset.url;
      count++;
      if (asset.url !== '/_blob/' + asset.id) {
        diff++;
      }
      if (!form) {
        form = String(asset.url).split(asset.id).join('<id>').slice(0, 120);
      }
    }
  });
  logStep('assets list: ' + count + ' urls (' + diff + ' differ from /_blob/<id>), form ' + form);
  if (diff) {
    blobProbed = {};
    blobProbeN = 0;
    renderAll();
  }
}
function useAssets() {
  window.claude.use('assets').then(function (api) {
    assets = api;
    logStep('use assets: ' + (api ? 'ok' : 'null'));
    if (!api || !api.list) {
      return;
    }
    logStorageAccess();
    api.list().then(takeAssetList, function (error) {
      logStep('assets list failed: ' + ((error && error.code) || 'error'));
    });
  });
}
// who looks at the board, for "me", and whether they may write
function useViewer() {
  window.claude.use('user').then(async function (user) {
    if (!user) {
      return;
    }
    try {
      myId = await user.id();
    } catch (error) {}
    if (!viewerKey()) {
      var key = '';
      try {
        if (await user.isOwner()) {
          key = CONFIG.ownerKey;
        } else {
          key = USER_IDS[myId] || '';
        }
      } catch (error) {}
      if (key) {
        saveSetting('me', key);
        $('me').value = key;
        renderInbox();
      }
    }
    try {
      var allowed = await user.can('data.write');
      logStep('can write: ' + allowed);
      if (allowed === false) {
        canWrite = false;
        showSyncState(T('load.view_only'));
      }
    } catch (error) {}
  });
}
(function () {
  var hot = null;
  try {
    hot = window.claude && window.claude.hot;
  } catch (error) {}
  if (hot && hot.snapshot) {
    try {
      hot.snapshot(uiState);
    } catch (error) {}
  }
  if (hot && hot.ready) {
    try {
      hot.ready(function (carried) {
        startBoard(carried);
      });
    } catch (error) {}
    setTimeout(function () {
      startBoard();
    }, 4000);
  } else {
    startBoard(hot && hot.data);
  }
})();
