/* Telling the person that what they see may not be what is saved. */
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
  var a = $('sync-alert');
  if (!a || !a.hidden) {
    return;
  }
  a.textContent = '';
  var off = navigator.onLine === false;
  a.appendChild(el('b', null, off ? T('alert.offline') : T('alert.stale')));
  a.appendChild(
    el('span', null, T('alert.text', { copy: cacheAtText() ? T('alert.copy', { at: cacheAtText() }) + ' ' : '' })),
  );
  var row = el('div', 'sa-act');
  var d = el('button', null, T('tab.diag'));
  var c = el('button', null, T('alert.ok'));
  onClick(d, function () {
    var t = $('tt-diag');
    if (t) {
      t.click();
      var s = $('diag-send');
      if (s) {
        s.scrollIntoView({ block: 'center' });
        s.focus({ preventScroll: true });
      }
    }
  });
  onClick(c, function () {
    syncAlertOff = true;
    hideSyncAlert(false);
  });
  row.appendChild(d);
  row.appendChild(c);
  a.appendChild(row);
  a.hidden = false;
  logStep('sync alert shown (' + (off ? 'offline' : 'no confirmed data for ' + Math.round(syncBad / 1000) + 's') + ')');
}
function hideSyncAlert(recovered) {
  var a = $('sync-alert');
  if (!a || a.hidden) {
    return;
  }
  a.hidden = true;
  a.textContent = '';
  if (recovered) {
    toast(T('alert.back'), 4000);
    logStep('sync alert cleared');
  }
}
(function () {
  var a = el('div', 'sync-alert');
  a.id = 'sync-alert';
  a.setAttribute('role', 'alert');
  a.hidden = true;
  document.body.appendChild(a);
})();
onClick($('diag-send'), sendDiag);
onClick($('diag-copy'), copyDiag);
