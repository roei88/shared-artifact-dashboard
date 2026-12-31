/* Telling the person that what they see may not be what is saved. */
function docsToShow(col) {
  var live = liveDocs[col];
  var saved = CACHE[col] || [];
  if (!live) {
    return saved;
  }
  if (isConfirmed[col] || (snapshotCounts[col] || {}).confirmed) {
    return live;
  } /* once confirmed, never the older saved copy: it still holds what was deleted since */
  var newest = {};
  saved.forEach(function (doc) {
    newest[doc.id] = doc;
  });
  live.forEach(function (doc) {
    var held = newest[doc.id];
    if (!held || String(doc.updatedAt || doc.at || '') >= String(held.updatedAt || held.at || '')) {
      newest[doc.id] = doc;
    }
  });
  return Object.keys(newest).map(function (key) {
    return newest[key];
  });
}
function updateSyncState() {
  var fresh = !!(isConfirmed.items && isConfirmed.releases);
  var logo = document.querySelector('.ovr-top .logo');
  if (fresh) {
    if (isSynced()) {
      syncBad = 0;
    }
    if (staleShown) {
      staleShown = false;
      logStep('live data confirmed again');
    }
    if (logo) {
      logo.classList.remove('stale');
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
  var logo = document.querySelector('.ovr-top .logo');
  if (logo) {
    logo.classList.add('stale');
  }
  showSyncState(T('sync.saved_copy'));
  if (!staleShown) {
    staleShown = true;
    logStep('stale view (' + why + ')');
  }
}
/* sync alert: a persistent, non-blocking banner (role=alert) when no confirmed data has arrived for a full minute of visible time.
     Quiet time is not an error: once confirmed, the board stays "fresh" until a subscription actually fails. */
var SYNC_ALERT_MS = 60000;
var syncBad = 0;
var syncAlertOff = false;
var syncTimer = null;
function isSynced() {
  return !!(isConfirmed.items && isConfirmed.releases);
}
function cacheAtText() {
  return CACHE.at ? formatTime(CACHE.at) : '';
}
function checkSync() {
  if (++flushTicks >= 15) {
    flushTicks = 0;
    if (isSynced()) {
      flushLocal('periodic');
    }
  }
  if (isSynced()) {
    if (syncBad >= SYNC_ALERT_MS) {
      logStep('live data confirmed after ' + Math.round(syncBad / 1000) + 's');
    }
    syncBad = 0;
    syncAlertOff = false;
    hideSyncAlert(true);
    return;
  }
  if (document.visibilityState === 'hidden') {
    return;
  }
  syncBad += 2000;
  if (syncBad >= 10000) {
    showStale('no confirmed data for ' + Math.round(syncBad / 1000) + 's');
  }
  if (syncBad >= SYNC_ALERT_MS && !syncAlertOff) {
    showSyncAlert();
  }
}
function showSyncAlert() {
  var banner = $('sync-alert');
  if (!banner || !banner.hidden) {
    return;
  }
  banner.textContent = '';
  var off = navigator.onLine === false;
  banner.appendChild(el('b', null, off ? T('alert.offline') : T('alert.stale')));
  banner.appendChild(
    el('span', null, T('alert.text', { copy: cacheAtText() ? T('alert.copy', { at: cacheAtText() }) + ' ' : '' })),
  );
  var row = el('div', 'sa-act');
  var diagnostics = el('button', null, T('tab.diag'));
  var dismiss = el('button', null, T('alert.ok'));
  onClick(diagnostics, function () {
    var tab = $('tt-diag');
    if (tab) {
      tab.click();
      var send = $(HOME ? 'diag-copy' : 'diag-send');
      if (send) {
        send.scrollIntoView({ block: 'center' });
        send.focus({ preventScroll: true });
      }
    }
  });
  onClick(dismiss, function () {
    syncAlertOff = true;
    hideSyncAlert(false);
  });
  row.appendChild(diagnostics);
  row.appendChild(dismiss);
  banner.appendChild(row);
  banner.hidden = false;
  logStep('sync alert shown (' + (off ? 'offline' : 'no confirmed data for ' + Math.round(syncBad / 1000) + 's') + ')');
}
function hideSyncAlert(recovered) {
  var banner = $('sync-alert');
  if (!banner || banner.hidden) {
    return;
  }
  banner.hidden = true;
  banner.textContent = '';
  if (recovered) {
    toast(T('alert.back'), 4000);
    logStep('sync alert cleared');
  }
}
(function () {
  var banner = el('div', 'sync-alert');
  banner.id = 'sync-alert';
  banner.setAttribute('role', 'alert');
  banner.hidden = true;
  document.body.appendChild(banner);
})();
onClick($('diag-send'), sendDiag);
onClick($('diag-copy'), copyDiag);
// in a home what is sent stays with the sender, where nobody reads it: there the details are only copied
if (HOME) {
  $('diag-send').hidden = true;
}
