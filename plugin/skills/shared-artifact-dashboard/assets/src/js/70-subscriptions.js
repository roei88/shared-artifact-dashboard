/* ---------- loading ---------- Listening to the database, and saying what arrived. */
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
