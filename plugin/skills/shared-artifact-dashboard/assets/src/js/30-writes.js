// Writing to the database: the log entry of a change, one write after the other for a document, and what happens when
// a write fails.
function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function describeChanges(before, data) {
  return Object.keys(data)
    .filter(function (key) {
      return key !== 'updatedAt' && LOGGED_FIELDS[key];
    })
    .map(function (key) {
      return changeText(before, data, key);
    })
    .join(' · ');
}
function changeText(before, data, field) {
  var logged = LOGGED_FIELDS[field];
  var map = logged[1];
  var previous = before ? before[field] : undefined;
  var after = data[field];
  function show(value) {
    if (field === 'archived') {
      return value ? T('common.yes') : T('common.no');
    }
    if (field === 'due' || field === 'targetDate') {
      return value ? formatDate(value) : T('common.none');
    }
    if (field === 'release') {
      return releaseName(value);
    }
    if (field === 'labels') {
      return (value || []).join(', ') || '-';
    }
    if (field === 'blockedBy') {
      return joinKeys(blockDocs(value)) || '-';
    }
    if (field === 'files') {
      return T('count.files', { n: (value || []).length });
    }
    if (map) {
      return map[value] || value || '-';
    }
    // by whole letters, as the script and a home cut it: an emoji is not cut in half
    var all = Array.from(String(value == null ? '' : value));
    return all.length > 60 ? all.slice(0, 60).join('') + '...' : all.join('') || '-';
  }
  return T('log.change', { field: logged[0], old: show(previous), new: show(after) });
}
// what the log calls the thing that was changed
function logKey(col, doc) {
  if (col === 'items' && doc && doc.id) {
    return keyOf(doc);
  }
  return col === 'releases' && doc ? T('rel.name', { name: doc.name }) : '';
}
function logEntry(action, col, doc, details) {
  return {
    id: 'l' + newId(),
    project: (doc && col !== 'projects' && doc.project) || currentProjectId,
    at: nowIso(),
    who: viewerName(),
    by: myId || '',
    col: col,
    itemId: doc ? doc.id : '',
    key: logKey(col, doc),
    title: doc && col === 'items' ? doc.title || '' : '',
    action: action,
    details: details || '',
  };
}
function logEvent(action, col, doc, details) {
  logSend(logEntry(action, col, doc, details));
}
function logSend(entry) {
  rememberEdit('log', entry.id, entry, null);
  if (db && canWrite) {
    var fields = Object.assign({}, entry);
    delete fields.id;
    retry(function () {
      return db.collection('log').doc(entry.id).set(fields);
    })
      .then(function () {
        markSaved('log', entry.id, fields);
      })
      .catch(function () {
        logStep('log write failed');
      });
  }
}
// entries whose change is saved: written now, and the copy outside the board gets them too
function sendLogEntries(due) {
  due.forEach(logSend);
  if (due.length) {
    scheduleMirror();
  }
}
// what a change says in the log waits beside it, field by field, until the database is seen to have it
function holdLogEntry(col, id, event, cur, data) {
  var stored = readUnsaved();
  var entry = (stored[col] || {})[id];
  var parts = {};
  var vals = {};
  if (!entry) {
    return false;
  }
  var fields = Object.keys(data).filter(function (key) {
    return key !== 'updatedAt';
  });
  var shown = fields.filter(function (field) {
    return LOGGED_FIELDS[field];
  });
  // a move also writes the order: the log waits for the fields it names, and for the others only when it names none
  (shown.length ? shown : fields).forEach(function (field) {
    parts[field] = LOGGED_FIELDS[field] ? changeText(cur, data, field) : '';
    vals[field] = [cur && cur[field] !== undefined ? cur[field] : null, data[field]];
  });
  if (!fields.length) {
    return false;
  }
  (entry.log = entry.log || []).push({ ev: event, parts: parts, vals: vals, done: [] });
  writeUnsaved(stored);
  return true;
}
// the held changes that a write carried: those up to upto ('': none; none given: all). One that is no longer held was
// told when it was seen, and what waits now came after it. Worked out once per write, before any field is settled:
// settling takes entries away
function coveredEntryIds(entry, upto) {
  if (!upto && upto !== '') {
    return null;
  }
  var ids = (entry.log || []).map(function (held) {
    return held.ev.id;
  });
  return ids.slice(0, ids.indexOf(upto) + 1);
}
// field k is now known to be in the database (saved), or will never be. ids: only these changes. Entries with nothing
// left to wait for go to due. A change whose write failed (no) and that was changed again never got there: the one
// after it is told from the value before both, and not at all when that is the same value
function settleLogEntry(entry, field, saved, ids, due) {
  if (!entry.log) {
    return;
  }
  function mine(held) {
    return !ids || ids.indexOf(held.ev.id) >= 0;
  }
  var last = entry.log
    .filter(function (held) {
      return mine(held) && field in held.parts;
    })
    .pop();
  var from = null;
  function words(held) {
    var value = (held.vals || {})[field];
    var previous = {};
    var after = {};
    var logged = from;
    from = null;
    if (!logged || !value || !LOGGED_FIELDS[field]) {
      return held.parts[field];
    }
    if (isSameOrBothEmpty(logged[0], value[1])) {
      return null;
    }
    previous[field] = logged[0];
    after[field] = value[1];
    return changeText(previous, after, field);
  }
  entry.log = entry.log.filter(function (held) {
    if (!mine(held)) {
      return true;
    }
    if (field in held.parts) {
      if (saved) {
        if (!held.no || held === last) {
          var said = words(held);
          if (said !== null) {
            held.done.push(said);
          }
        } else {
          from = from || (held.vals || {})[field] || null;
        }
      }
      delete held.parts[field];
    }
    if (Object.keys(held.parts).length) {
      return true;
    }
    if (held.done.length) {
      due.push(Object.assign({}, held.ev, { details: held.done.filter(Boolean).join(' · ') }));
    }
    return false;
  });
}
// the last change waiting beside this entry now: a write that is about to go out carries those, and none made after it
function lastHeldEntryId(entry) {
  var held = entry && entry.log;
  return held && held.length ? held[held.length - 1].ev.id : '';
}
// one write at a time per document, in the order they were made
var lanes = {};
var busyDocs = {};
function inOrder(key, task) {
  busyDocs[key] = (busyDocs[key] || 0) + 1;
  var promise = (lanes[key] || Promise.resolve()).then(task);
  lanes[key] = promise
    .catch(function () {})
    .then(function () {
      busyDocs[key]--;
    });
  return promise;
}
// text and lists: first read what is there now, so a change that has not reached this screen yet is combined and not
// overwritten
async function sendUpdate(col, id, data) {
  var ref = db.collection(col).doc(id);
  var fields = Object.keys(data).filter(function (key) {
    return canMerge(key, data[key]);
  });
  if (fields.length) {
    var snapshot = await withTimeout(ref.get(), 15000);
    var entry = (readUnsaved()[col] || {})[id];
    var doc = {};
    if (snapshot.exists && entry) {
      var cur = snapshot.data();
      fields.forEach(function (field) {
        if (!(field in entry.d)) {
          return;
        }
        var isMine = isSame(cur[field], entry.d[field]) || isKnownValue(entry, field, cur[field]);
        var value = isMine ? entry.d[field] : mergeField(entry, field, cur[field]);
        if (!isMine) {
          tellBothKept(entry, field, cur[field]);
        }
        if (!isSame(value, data[field])) {
          doc[field] = value;
        }
      });
      if (Object.keys(doc).length) {
        rememberEdit(col, id, doc, cur);
        Object.assign(data, doc);
      }
      readNow(col, id, cur, fields);
    }
  }
  await withTimeout(ref.update(data), 15000);
}
// opt.quiet: a change of order only - no log entry and no new "updated" time
// a save that can never succeed (a document too big, a full database) is not sent again by itself: only after the next
// change to it, or a reload
var stuck = {};
function saveFailed(col, id, entry) {
  var code = (entry && entry.code) || 'error';
  var other = /^(inv|quota|tra|per|too)/.test(code);
  if (other) {
    stuck[col + '/' + id] = 1;
  }
  var said = { permission_denied: T('net.denied'), too_large: T('net.too_large') }[code];
  toast(other ? T('msg.not_saved', { why: said || code }) : T('msg.save_retry'), other ? 9000 : 5000);
  return code;
}
async function updateDoc(col, id, data, action, opt) {
  if (!canWrite || !db) {
    toast(T('msg.no_connection'));
    return false;
  }
  var quiet = !!(opt && opt.quiet);
  var cur = (col === 'items' ? allItems : allReleases).filter(function (other) {
    return other.id === id;
  })[0];
  if (!cur) {
    toast(T('msg.gone'), 9000);
    return false;
  }
  if (!quiet) {
    data.updatedAt = stampAfter(cur);
  }
  var details = describeChanges(cur, data);
  rememberEdit(col, id, data, cur);
  if (col === 'items' && !('archived' in data) && !quiet) {
    sticky[id] = viewKey();
  }
  var told = !quiet && logEntry(action || T('action.updated'), col, cur, details);
  if (told && !holdLogEntry(col, id, told, cur, data)) {
    logSend(told);
    told = null;
  }
  // in line before the page is drawn again: a change that is about to be written has not given way to anybody
  var sent = inOrder(col + '/' + id, function () {
    return sendUpdate(col, id, data);
  });
  refresh();
  if (!quiet) {
    scheduleMirror();
  }
  eggCheck(col, cur, data);
  try {
    await sent;
    markSaved(col, id, data, told && told.id);
    setTimeout(function () {
      if ((readUnsaved()[col] || {})[id]) {
        scheduleRefresh();
      }
    }, ACK_MS + 500);
    return true;
  } catch (error) {
    logStep('update ' + col + ' ' + saveFailed(col, id, error));
    if (told) {
      markRefused(col, id, data, told.id);
    }
    scheduleRefresh();
    return false;
  }
}
// eggs answer only to this person's own action, so they start here and not from the live data
function eggCheck(col, cur, data) {
  var next = Object.assign({}, cur, data);
  if (
    col === 'items' &&
    data.status &&
    data.status !== cur.status &&
    !OPEN_STATUSES[data.status] &&
    cur.release &&
    itemsOf(cur.release).every(function (item) {
      return item.archived || item.id === cur.id || !OPEN_STATUSES[item.status];
    }) &&
    eggs.fire('complete', { group: 'release', id: cur.release, item: next })
  ) {
    return;
  }
  Object.keys(data).some(function (key) {
    return (
      key !== 'updatedAt' &&
      key !== 'rank' &&
      !isSame(cur[key], data[key]) &&
      eggs.fire('change', { col: col, field: key, from: cur[key], to: data[key], item: next })
    );
  });
}
async function createItem(doc, action) {
  // the numbers of deleted tasks are only in the log: wait for it, 4 seconds at most
  var pid = currentProjectId;
  for (var k = 0; k < 20 && !liveDocs.log && !numFloors[pid]; k++) {
    await sleep(200);
  }
  var maxNum = highestNumber(pid);
  numFloors[pid] = maxNum + 1;
  doc = Object.assign(
    {
      project: pid,
      num: maxNum + 1,
      type: 'task',
      sev: 3,
      pkg: 'general',
      status: 'new',
      owner: 'none',
      release: selectedRelease === NO_RELEASE ? '' : selectedRelease,
      labels: [],
      reporters: 1,
      archived: false,
      files: [],
      note: '',
      screen: '',
      device: '',
      source: 'other',
      due: '',
      desc: '',
      by: myId || '',
      createdBy: viewerName(),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    },
    doc,
  );
  // the id is chosen here, so a second try after a lost answer writes the same document again
  var id = 'i' + newId();
  await retry(function () {
    return db.collection('items').doc(id).set(doc);
  });
  doc.id = id;
  rememberEdit('items', doc.id, doc, null);
  markSaved('items', doc.id, doc);
  logEvent(
    action || T('action.created'),
    'items',
    doc,
    TYPE_LABELS[doc.type] + ' · ' + releaseName(doc.release || NO_RELEASE),
  );
  if (!action) {
    eggs.fire('create', { col: 'items', item: doc });
  }
  [2500, 12000].forEach(function (ms) {
    setTimeout(function () {
      fixNumbers(doc.id);
    }, ms);
  });
  return doc;
}
