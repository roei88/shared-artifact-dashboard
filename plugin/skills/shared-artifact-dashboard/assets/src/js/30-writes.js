/* ---------- writes ---------- */
function describeChanges(before, data) {
  return Object.keys(data)
    .filter(function (k) {
      return k !== 'updatedAt' && LOGGED_FIELDS[k];
    })
    .map(function (k) {
      return changeText(before, data, k);
    })
    .join(' · ');
}
function changeText(before, data, k) {
  var f = LOGGED_FIELDS[k];
  var map = f[1];
  var a = before ? before[k] : undefined;
  var b = data[k];
  function show(v) {
    if (k === 'archived') {
      return v ? T('common.yes') : T('common.no');
    }
    if (k === 'due' || k === 'targetDate') {
      return v ? formatDate(v) : T('common.none');
    }
    if (k === 'release') {
      return releaseName(v);
    }
    if (k === 'labels') {
      return (v || []).join(', ') || '-';
    }
    if (k === 'blockedBy') {
      return joinKeys(blockDocs(v)) || '-';
    }
    if (k === 'files') {
      return T('count.files', { n: (v || []).length });
    }
    if (map) {
      return map[v] || v || '-';
    }
    var t = String(v == null ? '' : v);
    return t.length > 60 ? t.slice(0, 60) + '...' : t || '-';
  }
  return T('log.change', { field: f[0], old: show(a), new: show(b) });
}
/* what the log calls the thing that was changed */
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
function logSend(e) {
  rememberEdit('log', e.id, e, null);
  if (db && canWrite) {
    var o = Object.assign({}, e);
    delete o.id;
    retry(function () {
      return db.collection('log').doc(e.id).set(o);
    })
      .then(function () {
        markSaved('log', e.id, o);
      })
      .catch(function () {
        logStep('log write failed');
      });
  }
}
/* entries whose change is saved: written now, and the copy outside the board gets them too */
function sendLogEntries(due) {
  due.forEach(logSend);
  if (due.length) {
    scheduleMirror();
  }
}
/* what a change says in the log waits beside it, field by field, until the database is seen to have it */
function holdLogEntry(col, id, ev, cur, data) {
  var l = readUnsaved();
  var e = (l[col] || {})[id];
  var parts = {};
  var vals = {};
  if (!e) {
    return false;
  }
  var ks = Object.keys(data).filter(function (k) {
    return k !== 'updatedAt';
  });
  var shown = ks.filter(function (k) {
    return LOGGED_FIELDS[k];
  });
  /* a move also writes the order: the log waits for the fields it names, and for the others only when it names none */
  (shown.length ? shown : ks).forEach(function (k) {
    parts[k] = LOGGED_FIELDS[k] ? changeText(cur, data, k) : '';
    vals[k] = [cur && cur[k] !== undefined ? cur[k] : null, data[k]];
  });
  if (!ks.length) {
    return false;
  }
  (e.log = e.log || []).push({ ev: ev, parts: parts, vals: vals, done: [] });
  writeUnsaved(l);
  return true;
}
/* the held changes that a write carried: those up to upto ('': none; none given: all). One that is no longer held was told when it was seen, and what waits now came after it.
     Worked out once per write, before any field is settled: settling takes entries away */
function coveredEntryIds(e, upto) {
  if (!upto && upto !== '') {
    return null;
  }
  var ids = (e.log || []).map(function (h) {
    return h.ev.id;
  });
  return ids.slice(0, ids.indexOf(upto) + 1);
}
/* field k is now known to be in the database (saved), or will never be. ids: only these changes. Entries with nothing left to wait for go to due.
     A change whose write failed (no) and that was changed again never got there: the one after it is told from the value before both, and not at all when that is the same value */
function settleLogEntry(e, k, saved, ids, due) {
  if (!e.log) {
    return;
  }
  function mine(h) {
    return !ids || ids.indexOf(h.ev.id) >= 0;
  }
  var last = e.log
    .filter(function (h) {
      return mine(h) && k in h.parts;
    })
    .pop();
  var from = null;
  function words(h) {
    var v = (h.vals || {})[k];
    var a = {};
    var b = {};
    var f = from;
    from = null;
    if (!f || !v || !LOGGED_FIELDS[k]) {
      return h.parts[k];
    }
    if (isSameOrBothEmpty(f[0], v[1])) {
      return null;
    }
    a[k] = f[0];
    b[k] = v[1];
    return changeText(a, b, k);
  }
  e.log = e.log.filter(function (h) {
    if (!mine(h)) {
      return true;
    }
    if (k in h.parts) {
      if (saved) {
        if (!h.no || h === last) {
          var w = words(h);
          if (w !== null) {
            h.done.push(w);
          }
        } else {
          from = from || (h.vals || {})[k] || null;
        }
      }
      delete h.parts[k];
    }
    if (Object.keys(h.parts).length) {
      return true;
    }
    if (h.done.length) {
      due.push(Object.assign({}, h.ev, { details: h.done.filter(Boolean).join(' · ') }));
    }
    return false;
  });
}
/* the last change waiting beside this entry now: a write that is about to go out carries those, and none made after it */
function lastHeldEntryId(e) {
  var h = e && e.log;
  return h && h.length ? h[h.length - 1].ev.id : '';
}
/* one write at a time per document, in the order they were made */
var lanes = {};
var busyDocs = {};
function inOrder(key, fn) {
  busyDocs[key] = (busyDocs[key] || 0) + 1;
  var p = (lanes[key] || Promise.resolve()).then(fn);
  lanes[key] = p
    .catch(function () {})
    .then(function () {
      busyDocs[key]--;
    });
  return p;
}
/* text and lists: first read what is there now, so a change that has not reached this screen yet is combined and not overwritten */
async function sendUpdate(col, id, data) {
  var ref = db.collection(col).doc(id);
  var ks = Object.keys(data).filter(function (k) {
    return canMerge(k, data[k]);
  });
  if (ks.length) {
    var sn = await withTimeout(ref.get(), 15000);
    var e = (readUnsaved()[col] || {})[id];
    var d = {};
    if (sn.exists && e) {
      var cur = sn.data();
      ks.forEach(function (k) {
        if (!(k in e.d)) {
          return;
        }
        var v = isSame(cur[k], e.d[k]) || isKnownValue(e, k, cur[k]) ? e.d[k] : mergeField(e, k, cur[k]);
        if (!isSame(v, data[k])) {
          d[k] = v;
        }
      });
      if (Object.keys(d).length) {
        rememberEdit(col, id, d, cur);
        Object.assign(data, d);
      }
      readNow(col, id, cur, ks);
    }
  }
  await withTimeout(ref.update(data), 15000);
}
/* opt.quiet: a change of order only - no log entry and no new "updated" time */
/* a save that can never succeed (a document too big, a full database) is not sent again by itself: only after the next change to it, or a reload */
var stuck = {};
function saveFailed(col, id, e) {
  var c = (e && e.code) || 'error';
  var x = /^(inv|quota|tra)/.test(c);
  if (x) {
    stuck[col + '/' + id] = 1;
  }
  toast(x ? T('msg.not_saved', { why: c }) : T('msg.save_retry'), x ? 9000 : 5000);
  return c;
}
async function updateDoc(col, id, data, action, opt) {
  if (!canWrite || !db) {
    toast(T('msg.no_connection'));
    return false;
  }
  var quiet = !!(opt && opt.quiet);
  var cur = (col === 'items' ? allItems : allReleases).filter(function (x) {
    return x.id === id;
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
  /* in line before the page is drawn again: a change that is about to be written has not given way to anybody */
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
  } catch (e) {
    logStep('update ' + col + ' ' + saveFailed(col, id, e));
    if (told) {
      markRefused(col, id, data, told.id);
    }
    scheduleRefresh();
    return false;
  }
}
/* eggs answer only to this person's own action, so they start here and not from the live data */
function eggCheck(col, cur, data) {
  var next = Object.assign({}, cur, data);
  if (
    col === 'items' &&
    data.status &&
    data.status !== cur.status &&
    !OPEN_STATUSES[data.status] &&
    cur.release &&
    itemsOf(cur.release).every(function (x) {
      return x.archived || x.id === cur.id || !OPEN_STATUSES[x.status];
    }) &&
    eggs.fire('complete', { group: 'release', id: cur.release, item: next })
  ) {
    return;
  }
  Object.keys(data).some(function (k) {
    return (
      k !== 'updatedAt' &&
      k !== 'rank' &&
      !isSame(cur[k], data[k]) &&
      eggs.fire('change', { col: col, field: k, from: cur[k], to: data[k], item: next })
    );
  });
}
/* the highest number the project ever used, also by tasks that only the log remembers: numbers are not used again */
var numFloors = {};
function highestNumber(pid) {
  var top = numFloors[pid] || 0;
  var loc = readUnsaved().items || {};
  var rx = new RegExp('^' + symbolOf(pid).replace(/[^A-Za-z0-9]/g, '') + '-(\\d+)');
  function see(n) {
    if (n > top) {
      top = n;
    }
  }
  allItems.forEach(function (x) {
    if (projectIdOf(x) === pid) {
      see(x.num || 0);
    }
  });
  Object.keys(loc).forEach(function (k) {
    if (loc[k].d && projectIdOf(loc[k].d) === pid) {
      see(loc[k].d.num || 0);
    }
  });
  logs.concat(liveDocs.log || []).forEach(function (e) {
    var m = rx.exec(e.key || '');
    if (m) {
      see(+m[1]);
    }
  });
  return top;
}
async function createItem(doc, action) {
  /* the numbers of deleted tasks are only in the log: wait for it, 4 seconds at most */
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
  /* the id is chosen here, so a second try after a lost answer writes the same document again */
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
