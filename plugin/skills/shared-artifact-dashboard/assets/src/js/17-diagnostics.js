/* What the page did and how long it took, for the person who reports a fault; waiting and trying again. */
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
function logStep(s) {
  diagState.steps.push(new Date().toISOString().slice(11, 19) + ' ' + s);
  var d = $('diag');
  if (d) {
    d.textContent = JSON.stringify(diagData(), null, 1);
  }
}
function withTimeout(p, ms) {
  return Promise.race([
    p,
    new Promise(function (_, rej) {
      setTimeout(function () {
        rej({ code: 'timeout' });
      }, ms);
    }),
  ]);
}
function sleep(ms) {
  return new Promise(function (r) {
    setTimeout(r, ms);
  });
}
async function retry(fn, tries) {
  var last;
  for (var k = 0; k < (tries || 3); k++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await sleep(700 * (k + 1));
    }
  }
  throw last;
}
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
