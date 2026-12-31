/* Sending again what was not saved. */
/* outbox: edits that never reached the database (a failed or lost write) stay in this browser's local copy.
     Resend them once live data is confirmed: item/version updates only if the database still holds the version they were
     based on (never overwrite someone else's newer change), log entries by id (idempotent). Fresh edits get 20s to land first. */
var flushBusy = false;
var flushDue = null;
var flushTicks = 0;
function pendingWrites() {
  var local = readUnsaved();
  var out = [];
  var now = Date.now();
  ['projects', 'releases', 'items', 'log'].forEach(function (col) {
    if (!isConfirmed[col]) {
      return;
    }
    var base = {};
    (liveDocs[col] || []).forEach(function (doc) {
      base[doc.id] = doc;
    });
    var waiting = local[col] || {};
    Object.keys(waiting).forEach(function (id) {
      var edit = waiting[id];
      var cur = base[id];
      if (now - (edit.t || 0) < 20000 || stuck[col + '/' + id] || isDeleting(col, id)) {
        return;
      }
      if (!cur) {
        if (edit.n && !edit.in && !edit.s['*']) {
          out.push({ col: col, id: id, data: Object.assign({}, edit.d), set: true, upto: lastHeldEntryId(edit) });
        }
        return;
      }
      var changed = unsaved(edit, cur);
      if (Object.keys(changed).length) {
        out.push({ col: col, id: id, data: changed, upto: lastHeldEntryId(edit) });
      }
    });
  });
  return out;
}
/* the fields of a local entry that still need saving over the current document: only where nobody else changed that field; text and lists are combined */
function unsaved(edit, cur) {
  var changed = {};
  Object.keys(edit.d).forEach(function (key) {
    if (key === 'updatedAt' || edit.s[key] || isSame(cur[key], edit.d[key])) {
      return;
    }
    if (isKnownValue(edit, key, cur[key])) {
      changed[key] = edit.d[key];
    } else if (canMerge(key, edit.d[key])) {
      changed[key] = mergeField(edit, key, cur[key]);
    }
  });
  return changed;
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
async function resend(write) {
  var ref = db.collection(write.col).doc(write.id);
  var edit = (readUnsaved()[write.col] || {})[write.id];
  if (!edit) {
    return false;
  }
  if (write.set) {
    if (edit.s['*']) {
      return false;
    }
    write.data = Object.assign({}, edit.d);
    delete write.data.id;
    write.upto = lastHeldEntryId(edit);
    await withTimeout(ref.set(write.data), 15000);
  } else {
    var snapshot = await withTimeout(ref.get(), 15000);
    edit = (readUnsaved()[write.col] || {})[write.id];
    if (!edit || !snapshot.exists || isDeleting(write.col, write.id)) {
      return false;
    }
    var cur = snapshot.data();
    var changed = unsaved(edit, cur);
    if (!Object.keys(changed).length) {
      return false;
    }
    Object.keys(changed).forEach(function (field) {
      if (!isKnownValue(edit, field, cur[field])) {
        tellBothKept(edit, field, cur[field]);
      }
    });
    write.upto = lastHeldEntryId(edit);
    write.data = changed;
    rememberEdit(write.col, write.id, changed, cur);
    readNow(write.col, write.id, cur, Object.keys(changed));
    if (!(Object.keys(changed).length === 1 && 'rank' in changed)) {
      changed.updatedAt = stampAfter(cur);
    }
    await withTimeout(ref.update(changed), 15000);
  }
  markSaved(write.col, write.id, write.data, write.upto);
  return true;
}
async function flushLocal(why) {
  if (flushBusy || !db || !canWrite) {
    return;
  }
  var writes = pendingWrites();
  if (!writes.length) {
    return;
  }
  flushBusy = true;
  logStep('resending ' + writes.length + ' unsaved change(s) (' + why + ')');
  var done = 0;
  /* in line with the other writes to the same document: a newer change waits its turn, and what is seen before the answer is not taken for saved */
  for (var i = 0; i < writes.length; i++) {
    var write = writes[i];
    try {
      if (await inOrder(write.col + '/' + write.id, resend.bind(null, write))) {
        done++;
      }
    } catch (error) {
      logStep('resend ' + write.col + ' ' + write.id + ' failed: ' + saveFailed(write.col, write.id, error));
      markRefused(write.col, write.id, write.data, write.upto);
    }
  }
  flushBusy = false;
  logStep('resent ' + done + '/' + writes.length);
  if (done) {
    toast(T('alert.resent', { n: done }), 4000);
  }
}
