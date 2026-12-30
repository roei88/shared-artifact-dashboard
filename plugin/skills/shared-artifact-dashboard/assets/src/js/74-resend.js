/* Sending again what was not saved. */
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
