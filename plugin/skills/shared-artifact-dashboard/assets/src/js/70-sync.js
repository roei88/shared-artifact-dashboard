/* ---------- loading ---------- */
async function sendDiag() {
  var m = $('diag-msg');
  if (!db || !myId) {
    m.textContent = T('diag.no_connection');
    return;
  }
  m.textContent = T('diag.sending');
  try {
    var d = diagData();
    await withTimeout(
      db
        .collection('data/users/' + myId)
        .doc('diag')
        .set({ at: d.now, json: JSON.stringify(d) }),
      15000,
    );
    m.textContent = T('diag.sent');
    logStep('diagnostics sent');
  } catch (e) {
    m.textContent = T('diag.failed', { why: (e && e.code) || (e && e.message) || T('common.error') });
    logStep('diagnostics send failed: ' + ((e && e.code) || 'error'));
  }
}
function copyDiag() {
  var t = JSON.stringify(diagData(), null, 1);
  var m = $('diag-msg');
  try {
    navigator.clipboard.writeText(t).then(
      function () {
        m.textContent = T('diag.copied');
      },
      function () {
        m.textContent = T('diag.copy_blocked');
      },
    );
  } catch (e) {
    m.textContent = T('diag.copy_blocked');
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
/* outbox: edits that never reached the database (a failed or lost write) stay in this browser's local copy.
     Resend them once live data is confirmed: item/version updates only if the database still holds the version they were
     based on (never overwrite someone else's newer change), log entries by id (idempotent). Fresh edits get 20s to land first. */
var flushBusy = false;
var flushDue = null;
var flushTicks = 0;
function pendingWrites() {
  var l = readUnsaved();
  var out = [];
  var t = Date.now();
  ['projects', 'releases', 'items', 'log'].forEach(function (col) {
    if (!isConfirmed[col]) {
      return;
    }
    var base = {};
    (liveDocs[col] || []).forEach(function (d) {
      base[d.id] = d;
    });
    var m = l[col] || {};
    Object.keys(m).forEach(function (id) {
      var e = m[id];
      var cur = base[id];
      if (t - (e.t || 0) < 20000 || stuck[col + '/' + id] || isDeleting(col, id)) {
        return;
      }
      if (!cur) {
        if (e.n && !e.in && !e.s['*']) {
          out.push({ col: col, id: id, data: Object.assign({}, e.d), set: true, upto: lastHeldEntryId(e) });
        }
        return;
      }
      var d = unsaved(e, cur);
      if (Object.keys(d).length) {
        out.push({ col: col, id: id, data: d, upto: lastHeldEntryId(e) });
      }
    });
  });
  return out;
}
/* the fields of a local entry that still need saving over the current document: only where nobody else changed that field; text and lists are combined */
function unsaved(e, cur) {
  var d = {};
  Object.keys(e.d).forEach(function (k) {
    if (k === 'updatedAt' || e.s[k] || isSame(cur[k], e.d[k])) {
      return;
    }
    if (isKnownValue(e, k, cur[k])) {
      d[k] = e.d[k];
    } else if (canMerge(k, e.d[k])) {
      d[k] = mergeField(e, k, cur[k]);
    }
  });
  return d;
}
function scheduleFlush(why, ms) {
  clearTimeout(flushDue);
  flushDue = setTimeout(
    function () {
      flushLocal(why);
    },
    ms == null ? 1500 : ms,
  );
}
async function resend(w) {
  var ref = db.collection(w.col).doc(w.id);
  var e = (readUnsaved()[w.col] || {})[w.id];
  if (!e) {
    return false;
  }
  if (w.set) {
    if (e.s['*']) {
      return false;
    }
    w.data = Object.assign({}, e.d);
    delete w.data.id;
    w.upto = lastHeldEntryId(e);
    await withTimeout(ref.set(w.data), 15000);
  } else {
    var sn = await withTimeout(ref.get(), 15000);
    e = (readUnsaved()[w.col] || {})[w.id];
    if (!e || !sn.exists || isDeleting(w.col, w.id)) {
      return false;
    }
    var cur = sn.data();
    var d = unsaved(e, cur);
    if (!Object.keys(d).length) {
      return false;
    }
    w.upto = lastHeldEntryId(e);
    w.data = d;
    rememberEdit(w.col, w.id, d, cur);
    readNow(w.col, w.id, cur, Object.keys(d));
    if (!(Object.keys(d).length === 1 && 'rank' in d)) {
      d.updatedAt = stampAfter(cur);
    }
    await withTimeout(ref.update(d), 15000);
  }
  markSaved(w.col, w.id, w.data, w.upto);
  return true;
}
async function flushLocal(why) {
  if (flushBusy || !db || !canWrite) {
    return;
  }
  var p = pendingWrites();
  if (!p.length) {
    return;
  }
  flushBusy = true;
  logStep('resending ' + p.length + ' unsaved change(s) (' + why + ')');
  var done = 0;
  /* in line with the other writes to the same document: a newer change waits its turn, and what is seen before the answer is not taken for saved */
  for (var i = 0; i < p.length; i++) {
    var w = p[i];
    try {
      if (await inOrder(w.col + '/' + w.id, resend.bind(null, w))) {
        done++;
      }
    } catch (er) {
      logStep('resend ' + w.col + ' ' + w.id + ' failed: ' + saveFailed(w.col, w.id, er));
      markRefused(w.col, w.id, w.data, w.upto);
    }
  }
  flushBusy = false;
  logStep('resent ' + done + '/' + p.length);
  if (done) {
    toast(T('alert.resent', { n: done }), 4000);
  }
}
var backupDue = null;
function applySnap(col, s) {
  var fc = !!(s.metadata && s.metadata.fromCache);
  var sn = (snapshotCounts[col] = snapshotCounts[col] || { saved: 0, confirmed: 0, last: '' });
  if (fc) {
    sn.saved++;
  } else if (isConfirmed[col] || !s.metadata || !s.metadata.hasPendingWrites) {
    sn.confirmed++;
    sn.last = new Date().toISOString().slice(11, 19);
  }
  if (fc && !s.docs.length) {
    return;
  } /* an unconfirmed empty answer says nothing */
  if (fc && (isConfirmed[col] || sn.confirmed)) {
    return;
  } /* confirmed data is newer than any saved copy, also after the connection dropped */
  var first = !liveDocs[col];
  var docs;
  try {
    docs = s.docs.map(function (d) {
      var o = Object.assign({}, d.data() || {});
      o.id = d.id;
      return o;
    });
  } catch (e) {
    logStep('live ' + col + ' could not be read: ' + (e && e.message));
    return;
  }
  liveDocs[col] = docs;
  livePending[col] = !!(s.metadata && s.metadata.hasPendingWrites);
  /* confirmed: not by this page's own change that is still on its way, not by a reading while nobody's changes arrive, and not by an answer that was on its way when the network went */
  isConfirmed[col] =
    !fc && !(Date.now() - netGone < 3000) && !subscriptionDead[col] && (!livePending[col] || !!isConfirmed[col]);
  if (first || !fc) {
    logStep('live ' + col + ': ' + liveDocs[col].length + (fc ? ' (saved copy)' : ''));
  }
  if (col === 'items' && loadNote) {
    loadNote = false;
    setStatus(null);
  }
  if (!fc) {
    migrateLocal();
  }
  if (first) {
    refresh();
  } else {
    scheduleRefresh();
  }
  if (first) {
    restoreAfterFirstData();
  }
  updateSyncState();
  if (!fc) {
    if (col === 'items') {
      scheduleTwinRepair();
    }
    scheduleFlush('confirmed data');
    saveCache();
    clearTimeout(backupDue);
    backupDue = setTimeout(dailyBackup, 8000);
  }
}
async function loadBoard() {
  var st = null;
  if (perms) {
    try {
      st = await withTimeout(perms.state('db'), 4000);
    } catch (e) {
      st = 'unknown';
    }
    logStep('permission db: ' + st);
  }
  if (st === 'denied') {
    dropCache();
    setStatus(T('load.blocked'), T('load.blocked_hint'));
    return;
  }
  var asked = dropCount;
  ['items', 'releases', 'log', 'projects'].forEach(function (col) {
    withTimeout(db.collection(col).get(), 15000).then(
      function (s) {
        logStep('get ' + col + ': ' + s.size);
        acceptSnapshot(col, s, asked);
      },
      function (e) {
        logStep('get ' + col + ': ' + ((e && e.code) || 'error'));
        if (!cacheShown && !liveDocs.items && col === 'items') {
          loadNote = true;
          setStatus(T('load.failed'), T('load.failed_hint', { owner_name: CONFIG.ownerName }));
        }
      },
    );
    subscribe(col, 0);
  });
  countUnanswered();
  clearInterval(syncTimer);
  syncTimer = setInterval(checkSync, 2000);
}
var subscribeAttempts = {};
var subTimer = {};
var subscriptionDead = {};
var FINAL = /^(invalid_argument|revoked|not_granted|capability_|transform_error)/;
function subscribe(col, n) {
  subscribeAttempts[col] = n;
  subscriptionDead[col] = 0;
  clearTimeout(subTimer[col]);
  subTimer[col] = null;
  try {
    db.collection(col).onSnapshot(function (s) {
      if (!(s.metadata && s.metadata.fromCache)) {
        subscribeAttempts[col] = 0;
      }
      applySnap(col, s);
      /* it began with this page's own change, and perhaps nothing follows: ask */
      if (!(s.metadata && s.metadata.fromCache) && !isConfirmed[col]) {
        clearTimeout(resubscribeTimers[col]);
        resubscribeTimers[col] = setTimeout(function () {
          if (!isConfirmed[col]) {
            readAgain(col, 0);
          }
        }, 2000);
      }
    }, ended);
  } catch (e) {
    ended(e);
  }
  function ended(e) {
    var c = (e && e.code) || 'error';
    logStep('live ' + col + ' error: ' + c);
    if (c === 'revoked') {
      dropCache();
    }
    isConfirmed[col] = false;
    subscriptionDead[col] = 1;
    if (!FINAL.test(c)) {
      var k = subscribeAttempts[col] || 0;
      var d = Math.min(30000, 2000 * Math.pow(2, k)) + Math.floor(Math.random() * 1000);
      clearTimeout(subTimer[col]);
      subTimer[col] = setTimeout(function () {
        subTimer[col] = null;
        logStep('live ' + col + ' resubscribe #' + (k + 1));
        subscribe(col, k + 1);
      }, d);
    }
  }
}
function resubscribeNow(why) {
  scheduleFlush(why, 3000);
  Object.keys(subTimer).forEach(function (col) {
    if (subTimer[col]) {
      clearTimeout(subTimer[col]);
      subTimer[col] = null;
      logStep('live ' + col + ' resubscribe now (' + why + ')');
      subscribe(col, subscribeAttempts[col] || 0);
    }
  });
}
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible') {
    resubscribeNow('tab visible');
  }
});
/* claude.ai may say nothing while the network is gone (its contract), so the device is asked: offline, what is shown is a saved copy; back online, each collection is read until the answer is confirmed. For one that was never confirmed, perhaps too large to read whole, ten saved copies are enough */
/* netGone: when the event said the network is gone. For 3 seconds an answer can still be one that was on its way; what the subscription brings later is real, also on a device that says "offline" although it is connected.
     drops: an answer to a reading that was asked before the last drop is shown at most as a saved copy */
var resubscribeTimers = {};
var netGone = 0;
var dropCount = 0;
function acceptSnapshot(col, s, d) {
  if (!isConfirmed[col]) {
    applySnap(col, d === dropCount ? s : { docs: s.docs, metadata: { fromCache: true } });
  }
}
function readAgain(col, n, cached) {
  clearTimeout(resubscribeTimers[col]);
  if (subscriptionDead[col]) {
    subscribe(col, 0);
    return;
  } /* reading alone would say "connected" while nobody's changes arrive */
  function again() {
    if (!isConfirmed[col]) {
      clearTimeout(resubscribeTimers[col]);
      resubscribeTimers[col] = setTimeout(
        function () {
          if (!isConfirmed[col]) {
            readAgain(col, n + 1, cached);
          }
        },
        navigator.onLine === false ? 30000 : Math.min(30000, 2000 * (n + 1)),
      );
    }
  }
  var asked = dropCount;
  withTimeout(db.collection(col).get(), 15000).then(
    function (s) {
      acceptSnapshot(col, s, asked);
      if (asked !== dropCount) {
        return;
      }
      if ((cached = (cached || 0) + 1) < 10 || (snapshotCounts[col] || {}).confirmed) {
        again();
      }
    },
    function (e) {
      var c = (e && e.code) || 'error';
      logStep('get ' + col + ': ' + c);
      if (asked === dropCount && !FINAL.test(c)) {
        again();
      }
    },
  );
}
window.addEventListener('offline', function () {
  netGone = Date.now();
  dropCount++;
  if (!syncTimer) {
    return;
  } /* never loaded: the page already says why */
  ['items', 'releases', 'log', 'projects'].forEach(function (col) {
    isConfirmed[col] = false;
    /* some devices say so although they are connected: a confirmed answer tells. Without a network there is none */
    clearTimeout(resubscribeTimers[col]);
    resubscribeTimers[col] = setTimeout(function () {
      if (!isConfirmed[col]) {
        readAgain(col, 0);
      }
    }, 10000);
  });
  showStale('the device is offline');
});
window.addEventListener('online', function () {
  netGone = 0;
  resubscribeNow('back online');
  if (syncTimer) {
    ['items', 'releases', 'log', 'projects'].forEach(function (col) {
      readAgain(col, 0);
    });
  }
});
(function () {
  var a = el('div', 'sync-alert');
  a.id = 'sync-alert';
  a.setAttribute('role', 'alert');
  a.hidden = true;
  document.body.appendChild(a);
})();

onClick($('diag-send'), sendDiag);
onClick($('diag-copy'), copyDiag);
/* a new version of the page reloads it for everyone who has it open: what this person was looking at and typing comes back */
var stateToRestore = null;
var started = false;
var FORM = [
  'f-type',
  'f-sev',
  'f-owner',
  'f-title',
  'f-desc',
  'f-pkg',
  'f-screen',
  'f-device',
  'f-source',
  'f-rep',
  'f-due',
  'f-labels',
];
function uiState() {
  var sc = {};
  var cb = $('createbox');
  var f = null;
  Array.prototype.forEach.call(document.querySelectorAll('#items .col-b'), function (b) {
    if (b.scrollTop) {
      sc[b.dataset.col] = b.scrollTop;
    }
  });
  if (cb && !cb.hidden) {
    f = { rel: $('f-rel').value, v: {} };
    FORM.forEach(function (k) {
      f.v[k] = $(k).value;
    });
  }
  return {
    v: 1,
    at: Date.now(),
    selRel: selectedRelease === selAuto ? '' : selectedRelease,
    filter: filter,
    special: special,
    type: typeFilter,
    xf: extraFilters,
    query: query,
    tt: $('pane-tasks').dataset.tt || 'items',
    open: Object.keys(openDetails).filter(function (k) {
      return openDetails[k];
    }),
    unf: window.__ciUnf || {},
    float: floatId,
    cols: sc,
    form: f,
  };
}
function restoreUi(d) {
  if (!d || d.v !== 1) {
    return;
  }
  if (d.selRel) {
    selectedRelease = d.selRel;
  }
  if (/^(open|review|done|all|archive)$/.test(d.filter || '')) {
    filter = d.filter;
  }
  special = d.special || '';
  typeFilter = TYPE_LABELS[d.type] ? d.type : '';
  if (d.xf) {
    ['own', 'sev', 'pkg', 'src'].forEach(function (k) {
      extraFilters[k] = String(d.xf[k] || '');
    });
  }
  if (d.query) {
    query = String(d.query);
    $('q').value = query;
  }
  (d.open || []).forEach(function (k) {
    openDetails[k] = true;
  });
  window.__ciUnf = Object.assign({}, d.unf);
  if (/^(items|inbox|log|tools|diag|set)$/.test(d.tt || '')) {
    setTasksTab(d.tt);
  }
  stateToRestore = d;
  logStep('view restored after a page update');
}
function restoreAfterFirstData() {
  if (!stateToRestore || !liveDocs.items || !liveDocs.releases) {
    return;
  }
  var d = stateToRestore;
  stateToRestore = null;
  if (d.form) {
    $('createbox').hidden = false;
    fillSelect($('f-rel'), releaseChoices(), d.form.rel || releaseForNewTask());
    FORM.forEach(function (k) {
      if (d.form.v && d.form.v[k] != null) {
        $(k).value = d.form.v[k];
      }
    });
  }
  if (
    d.float &&
    items.some(function (x) {
      return x.id === d.float;
    })
  ) {
    floatId = d.float;
    renderTaskWindow(true);
  }
  /* last: the open form makes the columns shorter, and an earlier scroll is cut to the old height */
  Object.keys(d.cols || {}).forEach(function (k) {
    var b = document.querySelector('#items .col-b[data-col="' + k + '"]');
    if (b) {
      b.scrollTop = d.cols[k];
    }
  });
}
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
