// What the page did and how long it took, for the person who reports a fault; waiting and trying again.
function diagData() {
  var newest = '';
  (liveDocs.items || []).forEach(function (doc) {
    var updated = String(doc.updatedAt || '');
    if (updated > newest) {
      newest = updated;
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
function logStep(text) {
  diagState.steps.push(new Date().toISOString().slice(11, 19) + ' ' + text);
  var box = $('diag');
  if (box) {
    box.textContent = JSON.stringify(diagData(), null, 1);
  }
}
function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise(function (_, rej) {
      setTimeout(function () {
        rej({ code: 'timeout' });
      }, ms);
    }),
  ]);
}
function sleep(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}
async function retry(task, tries) {
  var last;
  for (var k = 0; k < (tries || 3); k++) {
    try {
      return await task();
    } catch (error) {
      last = error;
      await sleep(700 * (k + 1));
    }
  }
  throw last;
}
async function sendDiag() {
  var message = $('diag-msg');
  if (!db || !myId) {
    message.textContent = T('diag.no_connection');
    return;
  }
  message.textContent = T('diag.sending');
  try {
    var report = diagData();
    await withTimeout(
      db
        .collection('data/users/' + myId)
        .doc('diag')
        .set({ at: report.now, json: JSON.stringify(report) }),
      15000,
    );
    message.textContent = T('diag.sent');
    logStep('diagnostics sent');
  } catch (error) {
    message.textContent = T('diag.failed', {
      why: (error && error.code) || (error && error.message) || T('common.error'),
    });
    logStep('diagnostics send failed: ' + ((error && error.code) || 'error'));
  }
}
function copyDiag() {
  var report = JSON.stringify(diagData(), null, 1);
  var message = $('diag-msg');
  try {
    navigator.clipboard.writeText(report).then(
      function () {
        message.textContent = T('diag.copied');
      },
      function () {
        message.textContent = T('diag.copy_blocked');
      },
    );
  } catch (error) {
    message.textContent = T('diag.copy_blocked');
  }
}
