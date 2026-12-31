// one document that somebody wrote wrongly must not stop the page for everybody: what the page walks as a list of files
// is one, of entries that name a file
function cleanDoc(data) {
  if ('files' in data) {
    data.files = (Array.isArray(data.files) ? data.files : [])
      .filter(function (file) {
        return file && typeof file.id === 'string';
      })
      .map(function (file) {
        return 'name' in file ? Object.assign({}, file, { name: cleanFileName(file.name) }) : file;
      });
  }
  return data;
}
/* ---------- loading ---------- Listening to the database, and saying what arrived. */
// how many answers were saved copies and how many were confirmed, for the diagnostics and for the rules below
function countSnapshot(col, isCached, metadata) {
  var count = (snapshotCounts[col] = snapshotCounts[col] || { saved: 0, confirmed: 0, last: '' });
  if (isCached) {
    count.saved++;
  } else if (isConfirmed[col] || !metadata || !metadata.hasPendingWrites) {
    count.confirmed++;
    count.last = new Date().toISOString().slice(11, 19);
  }
  return count;
}
function applySnap(col, snapshot) {
  var isCached = !!(snapshot.metadata && snapshot.metadata.fromCache);
  var count = countSnapshot(col, isCached, snapshot.metadata);
  if (isCached && !snapshot.docs.length) {
    return;
  } /* an unconfirmed empty answer says nothing */
  if (isCached && (isConfirmed[col] || count.confirmed)) {
    return;
  } /* confirmed data is newer than any saved copy, also after the connection dropped */
  var first = !liveDocs[col];
  var docs;
  try {
    docs = snapshot.docs.map(function (doc) {
      var data = Object.assign({}, doc.data() || {});
      data.id = doc.id;
      return cleanDoc(data);
    });
  } catch (error) {
    logStep('live ' + col + ' could not be read: ' + (error && error.message));
    return;
  }
  liveDocs[col] = docs;
  livePending[col] = !!(snapshot.metadata && snapshot.metadata.hasPendingWrites);
  /* confirmed: not by this page's own change that is still on its way, not by a reading while nobody's changes arrive, and not by an answer that was on its way when the network went */
  isConfirmed[col] =
    !isCached && !(Date.now() - netGone < 3000) && !subscriptionDead[col] && (!livePending[col] || !!isConfirmed[col]);
  if (first || !isCached) {
    logStep('live ' + col + ': ' + liveDocs[col].length + (isCached ? ' (saved copy)' : ''));
  }
  if (col === 'items' && loadNote) {
    loadNote = false;
    setStatus(null);
  }
  if (!isCached) {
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
  if (!isCached) {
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
  var state = null;
  if (perms) {
    try {
      state = await withTimeout(perms.state('db'), 4000);
    } catch (error) {
      state = 'unknown';
    }
    logStep('permission db: ' + state);
  }
  if (state === 'denied') {
    dropCache();
    setStatus(T('load.blocked'), T('load.blocked_hint'));
    return;
  }
  var asked = dropCount;
  ['items', 'releases', 'log', 'projects'].forEach(function (col) {
    withTimeout(db.collection(col).get(), 15000).then(
      function (snapshot) {
        logStep('get ' + col + ': ' + snapshot.size);
        acceptSnapshot(col, snapshot, asked);
      },
      function (error) {
        logStep('get ' + col + ': ' + ((error && error.code) || 'error'));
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
function subscribe(col, attempt) {
  subscribeAttempts[col] = attempt;
  subscriptionDead[col] = 0;
  clearTimeout(subTimer[col]);
  subTimer[col] = null;
  try {
    db.collection(col).onSnapshot(function (snapshot) {
      if (!(snapshot.metadata && snapshot.metadata.fromCache)) {
        subscribeAttempts[col] = 0;
      }
      applySnap(col, snapshot);
      /* it began with this page's own change, and perhaps nothing follows: ask */
      if (!(snapshot.metadata && snapshot.metadata.fromCache) && !isConfirmed[col]) {
        clearTimeout(resubscribeTimers[col]);
        resubscribeTimers[col] = setTimeout(function () {
          if (!isConfirmed[col]) {
            readAgain(col, 0);
          }
        }, 2000);
      }
    }, ended);
  } catch (error) {
    ended(error);
  }
  function ended(error) {
    var code = (error && error.code) || 'error';
    logStep('live ' + col + ' error: ' + code);
    if (code === 'revoked') {
      dropCache();
    }
    isConfirmed[col] = false;
    subscriptionDead[col] = 1;
    if (!FINAL.test(code)) {
      var tries = subscribeAttempts[col] || 0;
      var wait = Math.min(30000, 2000 * Math.pow(2, tries)) + Math.floor(Math.random() * 1000);
      clearTimeout(subTimer[col]);
      subTimer[col] = setTimeout(function () {
        subTimer[col] = null;
        logStep('live ' + col + ' resubscribe #' + (tries + 1));
        subscribe(col, tries + 1);
      }, wait);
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
function acceptSnapshot(col, snapshot, askedDrop) {
  if (!isConfirmed[col]) {
    applySnap(col, askedDrop === dropCount ? snapshot : { docs: snapshot.docs, metadata: { fromCache: true } });
  }
}
function readAgain(col, attempt, cached) {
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
            readAgain(col, attempt + 1, cached);
          }
        },
        navigator.onLine === false ? 30000 : Math.min(30000, 2000 * (attempt + 1)),
      );
    }
  }
  var asked = dropCount;
  withTimeout(db.collection(col).get(), 15000).then(
    function (snapshot) {
      acceptSnapshot(col, snapshot, asked);
      if (asked !== dropCount) {
        return;
      }
      if ((cached = (cached || 0) + 1) < 10 || (snapshotCounts[col] || {}).confirmed) {
        again();
      }
    },
    function (error) {
      var code = (error && error.code) || 'error';
      logStep('get ' + col + ': ' + code);
      if (asked === dropCount && !FINAL.test(code)) {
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
