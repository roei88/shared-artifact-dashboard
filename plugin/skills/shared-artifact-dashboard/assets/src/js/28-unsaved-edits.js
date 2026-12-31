// local copy, field by field. Three writers share the database: people in this page, automation (Claude
// sessions, scripts) and other open copies of the page. So this device keeps only the FIELDS it changed, with what they
// were before: <storagePrefix>_local3 = {items:{id:{t,n,s:{field:ackTime},d:{field:new},b:{field:[known values]}}},
// releases, log, projects, deleted, deletedRel} A change by someone else to another field is always shown and never
// overwritten.
var UNSAVED_KEY = CONFIG.storagePrefix + '_local3';
var MERGED_TEXT_FIELDS = { note: 1, desc: 1, answer: 1 };
var ACK_MS = 15000;
var TWICE_MS = 5000;
// storage that is full or blocked: the saved copy of the data makes room, and if that is not enough the edits stay in
// memory
var unsavedInMemory = null;
function readUnsaved() {
  try {
    return JSON.parse(unsavedInMemory || localStorage.getItem(UNSAVED_KEY) || '{}');
  } catch (error) {
    return {};
  }
}
function writeUnsaved(value) {
  var json = JSON.stringify(value);
  function put() {
    localStorage.setItem(UNSAVED_KEY, json);
    unsavedInMemory = null;
  }
  try {
    put();
  } catch (error) {
    try {
      localStorage.removeItem(CACHE_KEY);
      put();
    } catch (ignored) {
      unsavedInMemory = json;
    }
  }
}
// real time, but never earlier than what the document already carries (another writer's clock may run ahead)
function stampAfter(cur) {
  var count = nowIso();
  var updated = cur && cur.updatedAt ? Date.parse(cur.updatedAt) : NaN;
  return !isNaN(updated) && updated >= Date.parse(count) ? new Date(updated + 1).toISOString() : count;
}
function rememberEdit(col, id, data, cur) {
  var stored = readUnsaved();
  var inCollection = (stored[col] = stored[col] || {});
  var edit = inCollection[id] || { d: {}, b: {}, s: {} };
  Object.keys(data).forEach(function (key) {
    if (key === 'id' || key.charAt(0) === '_') {
      return;
    }
    // a further change to what was saved a moment ago starts from the saved value
    var was = [];
    if (edit.s[key]) {
      edit.b[key] = [edit.d[key]].concat((edit.seen || {})[key] ? [] : edit.b[key] || []);
    } else if (key in edit.d) {
      was.push(edit.d[key]);
    }
    was.push(cur && cur[key] !== undefined ? cur[key] : null);
    if (key !== 'updatedAt') {
      edit.b[key] = (edit.b[key] || []).concat(was);
    }
    edit.d[key] = data[key];
    delete edit.s[key];
    if (edit.seen) {
      delete edit.seen[key];
    }
  });
  edit.t = Date.now();
  delete stuck[col + '/' + id];
  if (!cur) {
    edit.n = 1;
  } else if (col !== 'log') {
    edit.name = col === 'items' ? keyOf(Object.assign({ id: id }, cur)) + ' ' + (cur.title || '') : cur.name;
  }
  inCollection[id] = edit;
  writeUnsaved(stored);
}
// the database was just read: what it has now is what both sides start from next time
function readNow(col, id, cur, fields) {
  var stored = readUnsaved();
  var edit = (stored[col] || {})[id];
  if (!edit) {
    return;
  }
  fields.forEach(function (field) {
    if (field in edit.d && !isSame(cur[field], edit.d[field]) && !isSame((edit.b[field] || [])[0], cur[field])) {
      edit.b[field] = [cur[field] === undefined ? null : cur[field]].concat(edit.b[field] || []);
    }
  });
  writeUnsaved(stored);
}
function markSaved(col, id, data, upto) {
  var stored = readUnsaved();
  var edit = (stored[col] || {})[id];
  var due = [];
  if (!edit) {
    return;
  }
  var ids = coveredEntryIds(edit, upto);
  Object.keys(data).forEach(function (key) {
    if (key in edit.d && isSame(edit.d[key], data[key])) {
      edit.s[key] = Date.now();
    }
    settleLogEntry(edit, key, true, ids, due);
  });
  if (edit.n) {
    edit.s['*'] = Date.now();
  }
  writeUnsaved(stored);
  sendLogEntries(due);
}
// refused: the change stays here and may still be saved after a reload, so its words for the log stay too, marked: they
// are not said when another change takes its place
// what still waits from an earlier visit has no answer to come
function countUnanswered() {
  var stored = readUnsaved();
  var count = 0;
  ['items', 'releases', 'projects'].forEach(function (col) {
    Object.keys(stored[col] || {}).forEach(function (id) {
      (stored[col][id].log || []).forEach(function (held) {
        held.no = 1;
        count++;
      });
    });
  });
  if (count) {
    writeUnsaved(stored);
  }
}
function markRefused(col, id, data, upto) {
  var stored = readUnsaved();
  var edit = (stored[col] || {})[id];
  if (!edit || !edit.log) {
    return;
  }
  var ids = coveredEntryIds(edit, upto);
  edit.log.forEach(function (held) {
    if (
      (!ids || ids.indexOf(held.ev.id) >= 0) &&
      Object.keys(data).some(function (key) {
        return key in held.parts;
      })
    ) {
      held.no = 1;
    }
  });
  writeUnsaved(stored);
}
function forgetEdits(col, id) {
  var stored = readUnsaved();
  if (stored[col]) {
    delete stored[col][id];
  }
  if (col === 'items' && stored.deleted) {
    delete stored.deleted[id];
  }
  if (col === 'releases' && stored.deletedRel) {
    delete stored.deletedRel[id];
  }
  writeUnsaved(stored);
}
// takes the unsaved edits of these fields away, because something else is about to be written there; the others stay. The
// answer puts them back, for when that write fails: except a field that was typed in again meanwhile
function setAsideEdits(col, id, fields) {
  var stored = readUnsaved();
  var edit = (stored[col] || {})[id];
  if (!edit) {
    return function () {};
  }
  var before = JSON.parse(JSON.stringify(edit));
  var due = [];
  fields.forEach(function (field) {
    ['d', 'b', 's', 'seen'].forEach(function (part) {
      if (edit[part]) {
        delete edit[part][field];
      }
    });
    settleLogEntry(edit, field, false, undefined, due);
  });
  if (!Object.keys(edit.d).some(isRealField)) {
    delete stored[col][id];
  }
  writeUnsaved(stored);
  sendLogEntries(due);
  return function () {
    var again = readUnsaved();
    var inCollection = (again[col] = again[col] || {});
    var now = inCollection[id] || Object.assign({}, before, { d: {}, b: {}, s: {}, log: [] });
    fields.concat('updatedAt').forEach(function (field) {
      if (field in before.d && !(field in now.d)) {
        ['d', 'b', 's'].forEach(function (part) {
          if (field in before[part]) {
            now[part][field] = before[part][field];
          }
        });
      }
    });
    var old = before.log || [];
    now.log = old.concat(
      (now.log || []).filter(function (held) {
        return !old.some(function (other) {
          return other.ev.id === held.ev.id;
        });
      }),
    );
    inCollection[id] = now;
    writeUnsaved(again);
  };
}
function isRealField(field) {
  return field !== 'updatedAt';
}
// a deletion hides the document at once; what still waits for it stays until the deletion is seen in the database, so a
// deletion that fails loses nothing
function markReleaseDeleted(id) {
  var stored = readUnsaved();
  stored.deletedRel = stored.deletedRel || {};
  stored.deletedRel[id] = nowIso();
  writeUnsaved(stored);
}
function markDeleted(id) {
  var stored = readUnsaved();
  stored.deleted = stored.deleted || {};
  stored.deleted[id] = nowIso();
  writeUnsaved(stored);
}
function isDeleting(col, id) {
  var stored = readUnsaved();
  var marks = { items: stored.deleted, releases: stored.deletedRel }[col];
  return !!(marks || {})[id];
}
function unmarkDeleted(col, id) {
  var stored = readUnsaved();
  var marks = col === 'items' ? stored.deleted : stored.deletedRel;
  if (marks) {
    delete marks[id];
  }
  writeUnsaved(stored);
}
// a text or list that waited for a document somebody else deleted: put aside, shown to the person, written if the
// document comes back
function unsentTexts(edit) {
  return Object.keys(edit.d).filter(function (key) {
    return canMerge(key, edit.d[key]) && !edit.s[key] && String(edit.d[key]).length;
  });
}
// only those wait for the document, an answer with its name and time: an old status would come back with it, and nobody
// was told
function keptTextOf(edit, due) {
  var keep = unsentTexts(edit);
  if (keep.indexOf('answer') >= 0) {
    keep.push('answeredBy', 'answeredAt');
  }
  var count = { t: edit.t, name: edit.name || edit.d.title || edit.d.name, d: {}, b: {}, s: {} };
  Object.keys(edit.d).forEach(function (key) {
    if (keep.indexOf(key) < 0) {
      settleLogEntry(edit, key, !!edit.s[key], undefined, due);
    } else {
      count.d[key] = edit.d[key];
      count.b[key] = edit.b[key];
    }
  });
  if (edit.log) {
    count.log = edit.log;
  }
  return count;
}
function logName(id) {
  var edit = logs.concat(liveDocs.log || []).filter(function (entry) {
    return entry.itemId === id && (entry.key || entry.title);
  })[0];
  return edit ? ((edit.key || '') + ' ' + (edit.title || '')).trim() : '';
}
// a kept value as the person reads it
function keptValueText(field, value) {
  if (!Array.isArray(value)) {
    return String(value);
  }
  if (field === 'files') {
    return value
      .map(function (other) {
        return other.name;
      })
      .join(', ');
  }
  return field === 'blockedBy' ? joinKeys(blockDocs(value)) : value.join(', ');
}
function keptTextList() {
  var stored = readUnsaved().aside || {};
  return Object.keys(stored).map(function (key) {
    var edit = stored[key];
    return {
      key: key,
      title: edit.name || edit.d.title || edit.d.name || logName(key.slice(key.indexOf('/') + 1)) || T('aside.unnamed'),
      at: edit.t,
      texts: unsentTexts(edit).map(function (field) {
        var value = edit.d[field];
        return [LOGGED_FIELDS[field] ? LOGGED_FIELDS[field][0] : field, keptValueText(field, value)];
      }),
    };
  });
}
// the person is being asked whether to delete it: it stays where it is until the answer
var keptTextAsked = {};
function keptTextDrop(key) {
  var stored = readUnsaved();
  if (stored.aside) {
    delete stored.aside[key];
  }
  writeUnsaved(stored);
}
// a deletion that is still not in the database after a minute did not get there: show the document again
function isLostDeletion(pass, at) {
  return pass.fresh && pass.now - Date.parse(at) > 60000;
}
// texts that were kept for a document that is back are put into it again
function restoreKeptTexts(pass) {
  var kept = pass.all.aside;
  if (!pass.fresh || !kept) {
    return;
  }
  Object.keys(kept).forEach(function (key) {
    var id = key.slice(pass.col.length + 1);
    if (key.indexOf(pass.col + '/') === 0 && pass.docs[id] && !pass.edits[id] && !keptTextAsked[key]) {
      pass.edits[id] = kept[key];
      delete kept[key];
      delete stuck[key];
      pass.changed = true;
    }
  });
}
// the edit of a document that is not among the answers: a new document, a deleted one, or one not read yet
function applyToMissing(pass, id) {
  var edit = pass.edits[id];
  if (pass.fresh && pass.off[id]) {
    // this person's own deletion shows before it is confirmed, and can still fail
    if (!livePending[pass.col] || isLostDeletion(pass, pass.off[id])) {
      delete pass.edits[id];
      pass.changed = true;
    }
  } else if (edit.n && !edit.in && !(pass.fresh && edit.s['*'] && pass.now - edit.s['*'] > ACK_MS)) {
    pass.docs[id] = Object.assign({ id: id }, edit.d);
  } else if (pass.fresh) {
    if (unsentTexts(edit).length) {
      var key = pass.col + '/' + id;
      pass.all.aside = pass.all.aside || {};
      pass.all.aside[key] = joinKeptTexts(pass.all.aside[key], keptTextOf(edit, pass.due));
    }
    delete pass.edits[id];
    pass.changed = true;
  }
}
// two people who both read and then both wrote: the later write took the other one's line away. A saved text or list is
// watched for a few seconds, and a value that nobody here has seen is combined with it and sent again. Not for a document
// made just now: nobody could have read it before
function wasWrittenOver(pass, edit, field, there) {
  var isNew =
    edit.n &&
    (edit.b[field] || []).every(function (before) {
      return before === null;
    });
  return (
    pass.fresh &&
    edit.s[field] &&
    canMerge(field, edit.d[field]) &&
    pass.now - edit.s[field] < TWICE_MS &&
    !isSame(there, edit.d[field]) &&
    !isKnownValue(edit, field, there) &&
    !isBuiltOn((edit.b[field] || [])[0], edit.d[field], there) &&
    !isNew
  );
}
// compares one unsaved field with what the database answered; 'discard' when the edit of it is over, 'lost' when it is
// over without having been kept, '' when it stays
function settleField(pass, id, field, current) {
  var edit = pass.edits[id];
  var there = current[field];
  var key = pass.col + '/' + id;
  if (isSame(there, edit.d[field])) {
    var discard = edit.s[field]
      ? !(canMerge(field, edit.d[field]) && pass.now - edit.s[field] < TWICE_MS)
      : !(livePending[pass.col] || busyDocs[key]);
    if (!discard && edit.s[field] && !(edit.seen || {})[field]) {
      (edit.seen = edit.seen || {})[field] = 1;
      pass.changed = true;
    }
    return discard ? 'discard' : '';
  }
  // this page's own write shows before it is confirmed, and can still fail
  var answered = pass.now - edit.s[field] > ACK_MS || !isKnownValue(edit, field, there) || (edit.seen || {})[field];
  if (edit.s[field] && answered) {
    return 'discard';
  }
  // it was saved, and later someone changed it again, or took it back
  if (isKnownValue(edit, field, there)) {
    if (!isSame(edit.b[field][0], there)) {
      edit.b[field].unshift(there);
      pass.changed = true;
    }
  } else if (!edit.s[field] && canMerge(field, edit.d[field])) {
    var merged = mergeField(edit, field, there);
    tellBothKept(edit, field, there);
    edit.b[field] = [there === undefined ? null : there, edit.d[field]];
    edit.d[field] = merged;
    pass.changed = true;
  } else if (!edit.s[field] && !busyDocs[key]) {
    logStep('not kept: ' + pass.col + ' ' + id + '.' + field + ' was changed by someone else');
    if (LOGGED_FIELDS[field]) {
      toast(T('msg.not_kept', { field: LOGGED_FIELDS[field][0], name: current.title || current.name }), 9000);
    }
    return 'lost';
  }
  return '';
}
// true when the document shows the unsaved value of this field
function applyField(pass, id, field, current) {
  var edit = pass.edits[id];
  if (wasWrittenOver(pass, edit, field, current[field])) {
    delete edit.s[field];
    if (edit.seen) {
      delete edit.seen[field];
    }
    edit.t = 0;
    pass.changed = true;
    scheduleFlush('two at once');
  }
  var outcome = pass.fresh ? settleField(pass, id, field, current) : '';
  if (outcome) {
    settleLogEntry(edit, field, outcome !== 'lost', undefined, pass.due);
    delete edit.d[field];
    delete edit.b[field];
    delete edit.s[field];
    pass.changed = true;
    return false;
  }
  current[field] = edit.d[field];
  return true;
}
// puts the unsaved fields of one document on top of the answer
function applyToDocument(pass, id) {
  var edit = pass.edits[id];
  var current = pass.docs[id];
  // a new version with the name of one this person deleted: the change was meant for the old one
  if (current && pass.col === 'releases' && pass.off[id] && String(current.createdAt || '') > String(pass.off[id])) {
    delete pass.edits[id];
    pass.changed = true;
    return;
  }
  // the new document was there: when it is missing later, somebody deleted it
  if (current && pass.fresh && !livePending[pass.col] && edit.n && !edit.in) {
    edit.in = 1;
    pass.changed = true;
  }
  if (!current) {
    applyToMissing(pass, id);
    return;
  }
  var shown = false;
  Object.keys(edit.d).forEach(function (field) {
    if (field !== 'updatedAt' && applyField(pass, id, field, current)) {
      shown = true;
    }
  });
  var left = Object.keys(edit.d).some(function (field) {
    return field !== 'updatedAt';
  });
  if (!left) {
    delete pass.edits[id];
    pass.changed = true;
  } else if (shown && String(edit.d.updatedAt || '') > String(current.updatedAt || '')) {
    current.updatedAt = edit.d.updatedAt;
  }
}
// a task that this person deleted is not shown, until the database has the deletion or it is lost
function hideDeletedTasks(pass, deleted) {
  Object.keys(deleted).forEach(function (id) {
    var gone = pass.fresh && !livePending[pass.col] && !pass.docs[id];
    if (gone || isLostDeletion(pass, deleted[id])) {
      delete deleted[id];
      pass.changed = true;
    } else {
      delete pass.docs[id];
    }
  });
}
function hideDeletedReleases(pass, deleted) {
  Object.keys(deleted).forEach(function (id) {
    var current = pass.docs[id];
    var madeAgain = current && String(current.createdAt || '') > String(deleted[id] || '');
    var gone = pass.fresh && !livePending[pass.col] && !current;
    if (gone || isLostDeletion(pass, deleted[id]) || madeAgain) {
      delete deleted[id];
      pass.changed = true;
    } else {
      delete pass.docs[id];
    }
  });
}
// the documents of a collection as the person has them: the last answer with the unsaved edits on top. What an answer
// settles is dropped from the unsaved edits on the way
function withUnsavedEdits(col) {
  var all = readUnsaved();
  var deleted = all.deleted || {};
  var pass = {
    col: col,
    all: all,
    docs: {},
    edits: all[col] || {},
    fresh: !!isConfirmed[col],
    now: Date.now(),
    off: { items: deleted, releases: all.deletedRel }[col] || {},
    due: [],
    changed: false,
  };
  docsToShow(col).forEach(function (doc) {
    pass.docs[doc.id] = Object.assign({}, doc);
  });
  restoreKeptTexts(pass);
  Object.keys(pass.edits).forEach(function (id) {
    applyToDocument(pass, id);
  });
  if (col === 'items') {
    hideDeletedTasks(pass, deleted);
  }
  var deletedReleases = all.deletedRel || {};
  if (col === 'releases') {
    hideDeletedReleases(pass, deletedReleases);
  }
  if (pass.changed) {
    all[col] = pass.edits;
    all.deleted = deleted;
    all.deletedRel = deletedReleases;
    writeUnsaved(all);
  }
  sendLogEntries(pass.due);
  return Object.keys(pass.docs).map(function (id) {
    return pass.docs[id];
  });
}
// edits left behind by the previous version of this page (whole documents in <storagePrefix>_local2) become field edits
// once, then the old key goes away
function migrateLocal() {
  var raw = readSetting('local2', null);
  if (!raw || !isConfirmed.items || !isConfirmed.releases || !isConfirmed.log) {
    return;
  }
  var merged = {};
  var count = 0;
  try {
    merged = JSON.parse(raw) || {};
  } catch (error) {}
  ['items', 'releases'].forEach(function (col) {
    var base = {};
    (liveDocs[col] || []).forEach(function (doc) {
      base[doc.id] = doc;
    });
    Object.keys(merged[col] || {}).forEach(function (id) {
      var mine = merged[col][id];
      var cur = base[id];
      if (
        !cur ||
        String(cur.updatedAt || '') !== String(mine._base || '') ||
        !(String(mine.updatedAt || '') > String(cur.updatedAt || ''))
      ) {
        return;
      }
      var doc = {};
      Object.keys(mine).forEach(function (key) {
        if (key !== 'id' && key.charAt(0) !== '_' && !isSame(mine[key], cur[key])) {
          doc[key] = mine[key];
        }
      });
      if (Object.keys(doc).length) {
        rememberEdit(col, id, doc, cur);
        count++;
      }
    });
  });
  var have = {};
  (liveDocs.log || []).forEach(function (doc) {
    have[doc.id] = 1;
  });
  Object.keys(merged.log || {}).forEach(function (id) {
    if (!have[id]) {
      rememberEdit('log', id, withoutViewFields(merged.log[id]), null);
      count++;
    }
  });
  try {
    localStorage.removeItem(CONFIG.storagePrefix + '_local2');
  } catch (error) {}
  logStep('local copy moved to field level (' + count + ' unsaved)');
}
