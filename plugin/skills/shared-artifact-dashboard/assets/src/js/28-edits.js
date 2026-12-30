/* ---------- local copy: field by field ----------
     Three writers share the database: people in this page, automation (Claude sessions, scripts) and other open copies of the page.
     So this device keeps only the FIELDS it changed, with what they were before:
       <storagePrefix>_local3 = {items:{id:{t,n,s:{field:ackTime},d:{field:new},b:{field:[known values]}}}, releases, log, projects, deleted, deletedRel}
     A change by someone else to another field is always shown and never overwritten. */
var UNSAVED_KEY = CONFIG.storagePrefix + '_local3';
var MERGED_TEXT_FIELDS = { note: 1, desc: 1, answer: 1 };
var ACK_MS = 15000;
var TWICE_MS = 5000;
/* storage that is full or blocked: the saved copy of the data makes room, and if that is not enough the edits stay in memory */
var unsavedInMemory = null;
function readUnsaved() {
  try {
    return JSON.parse(unsavedInMemory || localStorage.getItem(UNSAVED_KEY) || '{}');
  } catch (e) {
    return {};
  }
}
function writeUnsaved(v) {
  var j = JSON.stringify(v);
  function put() {
    localStorage.setItem(UNSAVED_KEY, j);
    unsavedInMemory = null;
  }
  try {
    put();
  } catch (e) {
    try {
      localStorage.removeItem(CACHE_KEY);
      put();
    } catch (x) {
      unsavedInMemory = j;
    }
  }
}
function isSame(a, b) {
  return canonicalText(a) === canonicalText(b);
}
function isKnownValue(e, k, v) {
  return (e.b[k] || []).some(function (x) {
    return isSame(x, v);
  });
}
/* free text and lists (files, labels) can hold the work of two people; in any other field the later change wins.
     b[k][0] is the last value the database was seen to have: what both sides started from */
function canMerge(k, v) {
  return !!MERGED_TEXT_FIELDS[k] || Array.isArray(v);
}
function mergeList(base, mine, theirs) {
  function has(l, x) {
    return l.some(function (y) {
      return isSame(y, x);
    });
  }
  if (!Array.isArray(base)) {
    base = [];
  }
  if (!Array.isArray(theirs)) {
    theirs = [];
  }
  return theirs
    .filter(function (x) {
      return !has(base, x) || has(mine, x);
    })
    .concat(
      mine.filter(function (x) {
        return !has(base, x) && !has(theirs, x);
      }),
    );
}
/* theirs already holds what this person changed (every line or entry added is there, every one taken out is not): it was written on top of it, and nothing is to be combined */
function isBuiltOn(base, mine, theirs) {
  function parts(v) {
    return Array.isArray(v) ? v.map(canonicalText) : splitLines(v || '');
  }
  function n(l, x) {
    return l.filter(function (y) {
      return y === x;
    }).length;
  }
  var B = parts(base);
  var M = parts(mine);
  var H = parts(theirs);
  var moved = true;
  var at = 0;
  var x = changedRange(B, M);
  var y = changedRange(B, H);
  /* a text that is still the common start where this person changed it: they did not see the change, also when they added the same words elsewhere */
  if (!Array.isArray(mine) && rangesAreApart(x, y)) {
    return false;
  }
  if (
    !B.concat(M).every(function (entry) {
      var m = n(M, entry);
      var d = m - n(B, entry);
      if (d) {
        moved = false;
      }
      return !d || (d > 0 ? n(H, entry) >= m : n(H, entry) <= m);
    })
  ) {
    return false;
  }
  /* only the order was changed: theirs has to follow it */
  if (moved) {
    H.forEach(function (entry) {
      if (entry === M[at]) {
        at++;
      }
    });
  }
  return !moved || at === M.length;
}
function mergeField(e, k, theirs) {
  var b = (e.b[k] || [])[0];
  if (isBuiltOn(b, e.d[k], theirs)) {
    return theirs;
  }
  return MERGED_TEXT_FIELDS[k]
    ? mergeThreeWays(String(b || ''), String(e.d[k] || ''), String(theirs || '')).text
    : mergeList(b, e.d[k], theirs);
}
/* real time, but never earlier than what the document already carries (another writer's clock may run ahead) */
function stampAfter(cur) {
  var n = nowIso();
  var u = cur && cur.updatedAt ? Date.parse(cur.updatedAt) : NaN;
  return !isNaN(u) && u >= Date.parse(n) ? new Date(u + 1).toISOString() : n;
}
function rememberEdit(col, id, data, cur) {
  var l = readUnsaved();
  var m = (l[col] = l[col] || {});
  var e = m[id] || { d: {}, b: {}, s: {} };
  Object.keys(data).forEach(function (k) {
    if (k === 'id' || k.charAt(0) === '_') {
      return;
    }
    var was = []; /* a further change to what was saved a moment ago starts from the saved value */
    if (e.s[k]) {
      e.b[k] = [e.d[k]].concat((e.seen || {})[k] ? [] : e.b[k] || []);
    } else if (k in e.d) {
      was.push(e.d[k]);
    }
    was.push(cur && cur[k] !== undefined ? cur[k] : null);
    if (k !== 'updatedAt') {
      e.b[k] = (e.b[k] || []).concat(was);
    }
    e.d[k] = data[k];
    delete e.s[k];
    if (e.seen) {
      delete e.seen[k];
    }
  });
  e.t = Date.now();
  delete stuck[col + '/' + id];
  if (!cur) {
    e.n = 1;
  } else if (col !== 'log') {
    e.name = col === 'items' ? keyOf(Object.assign({ id: id }, cur)) + ' ' + (cur.title || '') : cur.name;
  }
  m[id] = e;
  writeUnsaved(l);
}
/* the database was just read: what it has now is what both sides start from next time */
function readNow(col, id, cur, ks) {
  var l = readUnsaved();
  var e = (l[col] || {})[id];
  if (!e) {
    return;
  }
  ks.forEach(function (k) {
    if (k in e.d && !isSame(cur[k], e.d[k]) && !isSame((e.b[k] || [])[0], cur[k])) {
      e.b[k] = [cur[k] === undefined ? null : cur[k]].concat(e.b[k] || []);
    }
  });
  writeUnsaved(l);
}
function markSaved(col, id, data, upto) {
  var l = readUnsaved();
  var e = (l[col] || {})[id];
  var due = [];
  if (!e) {
    return;
  }
  var ids = coveredEntryIds(e, upto);
  Object.keys(data).forEach(function (k) {
    if (k in e.d && isSame(e.d[k], data[k])) {
      e.s[k] = Date.now();
    }
    settleLogEntry(e, k, true, ids, due);
  });
  if (e.n) {
    e.s['*'] = Date.now();
  }
  writeUnsaved(l);
  sendLogEntries(due);
}
/* refused: the change stays here and may still be saved after a reload, so its words for the log stay too, marked: they are not said when another change takes its place */
/* what still waits from an earlier visit has no answer to come */
function countUnanswered() {
  var l = readUnsaved();
  var n = 0;
  ['items', 'releases', 'projects'].forEach(function (c) {
    Object.keys(l[c] || {}).forEach(function (id) {
      (l[c][id].log || []).forEach(function (h) {
        h.no = 1;
        n++;
      });
    });
  });
  if (n) {
    writeUnsaved(l);
  }
}
function markRefused(col, id, data, upto) {
  var l = readUnsaved();
  var e = (l[col] || {})[id];
  if (!e || !e.log) {
    return;
  }
  var ids = coveredEntryIds(e, upto);
  e.log.forEach(function (h) {
    if (
      (!ids || ids.indexOf(h.ev.id) >= 0) &&
      Object.keys(data).some(function (k) {
        return k in h.parts;
      })
    ) {
      h.no = 1;
    }
  });
  writeUnsaved(l);
}
function forgetEdits(col, id) {
  var l = readUnsaved();
  if (l[col]) {
    delete l[col][id];
  }
  if (col === 'items' && l.deleted) {
    delete l.deleted[id];
  }
  if (col === 'releases' && l.deletedRel) {
    delete l.deletedRel[id];
  }
  writeUnsaved(l);
}
/* a deletion hides the document at once; what still waits for it stays until the deletion is seen in the database, so a deletion that fails loses nothing */
function markReleaseDeleted(id) {
  var l = readUnsaved();
  l.deletedRel = l.deletedRel || {};
  l.deletedRel[id] = nowIso();
  writeUnsaved(l);
}
function markDeleted(id) {
  var l = readUnsaved();
  l.deleted = l.deleted || {};
  l.deleted[id] = nowIso();
  writeUnsaved(l);
}
function isDeleting(col, id) {
  var l = readUnsaved();
  var marks = { items: l.deleted, releases: l.deletedRel }[col];
  return !!(marks || {})[id];
}
function unmarkDeleted(col, id) {
  var l = readUnsaved();
  var m = col === 'items' ? l.deleted : l.deletedRel;
  if (m) {
    delete m[id];
  }
  writeUnsaved(l);
}
/* a text or list that waited for a document somebody else deleted: put aside, shown to the person, written if the document comes back */
function unsentTexts(e) {
  return Object.keys(e.d).filter(function (k) {
    return canMerge(k, e.d[k]) && !e.s[k] && String(e.d[k]).length;
  });
}
/* only those wait for the document, an answer with its name and time: an old status would come back with it, and nobody was told */
function keptTextOf(e, due) {
  var keep = unsentTexts(e);
  if (keep.indexOf('answer') >= 0) {
    keep.push('answeredBy', 'answeredAt');
  }
  var n = { t: e.t, name: e.name || e.d.title || e.d.name, d: {}, b: {}, s: {} };
  Object.keys(e.d).forEach(function (k) {
    if (keep.indexOf(k) < 0) {
      settleLogEntry(e, k, !!e.s[k], undefined, due);
    } else {
      n.d[k] = e.d[k];
      n.b[k] = e.b[k];
    }
  });
  if (e.log) {
    n.log = e.log;
  }
  return n;
}
/* a text is already kept for this document: the two are combined */
function joinKeptTexts(was, n) {
  if (!was) {
    return n;
  }
  Object.keys(was.d).forEach(function (k) {
    if (!(k in n.d)) {
      n.d[k] = was.d[k];
      n.b[k] = was.b[k];
    } else if (canMerge(k, n.d[k])) {
      n.d[k] = mergeField(was, k, n.d[k]);
      n.b[k] = (was.b[k] || []).concat(n.b[k] || []);
    }
  });
  if (was.log) {
    n.log = was.log.concat(n.log || []);
  }
  n.name = n.name || was.name;
  return n;
}
function logName(id) {
  var e = logs.concat(liveDocs.log || []).filter(function (x) {
    return x.itemId === id && (x.key || x.title);
  })[0];
  return e ? ((e.key || '') + ' ' + (e.title || '')).trim() : '';
}
/* a kept value as the person reads it */
function keptValueText(field, value) {
  if (!Array.isArray(value)) {
    return String(value);
  }
  if (field === 'files') {
    return value
      .map(function (x) {
        return x.name;
      })
      .join(', ');
  }
  return field === 'blockedBy' ? joinKeys(blockDocs(value)) : value.join(', ');
}
function keptTextList() {
  var a = readUnsaved().aside || {};
  return Object.keys(a).map(function (p) {
    var e = a[p];
    return {
      key: p,
      title: e.name || e.d.title || e.d.name || logName(p.slice(p.indexOf('/') + 1)) || T('aside.unnamed'),
      at: e.t,
      texts: unsentTexts(e).map(function (k) {
        var v = e.d[k];
        return [LOGGED_FIELDS[k] ? LOGGED_FIELDS[k][0] : k, keptValueText(k, v)];
      }),
    };
  });
}
var keptTextAsked = {}; /* the person is being asked whether to delete it: it stays where it is until the answer */
function keptTextDrop(key) {
  var l = readUnsaved();
  if (l.aside) {
    delete l.aside[key];
  }
  writeUnsaved(l);
}
function withUnsavedEdits(col) {
  var map = {};
  var all = readUnsaved();
  var dead = all.deleted || {};
  var l = all[col] || {};
  var fresh = !!isConfirmed[col];
  var changed = false;
  var t = Date.now();
  var due = [];
  /* a deletion that is still not in the database after a minute did not get there: show the document again */
  function over(at) {
    return fresh && t - Date.parse(at) > 60000;
  }
  var off = { items: dead, releases: all.deletedRel }[col] || {};
  docsToShow(col).forEach(function (d) {
    map[d.id] = Object.assign({}, d);
  });
  if (fresh && all.aside) {
    Object.keys(all.aside).forEach(function (p) {
      var id = p.slice(col.length + 1);
      if (p.indexOf(col + '/') === 0 && map[id] && !l[id] && !keptTextAsked[p]) {
        l[id] = all.aside[p];
        delete all.aside[p];
        delete stuck[p];
        changed = true;
      }
    });
  }
  Object.keys(l).forEach(function (id) {
    var e = l[id];
    var cur = map[id];
    /* a new version with the name of one this person deleted: the change was meant for the old one */
    if (cur && col === 'releases' && off[id] && String(cur.createdAt || '') > String(off[id])) {
      delete l[id];
      changed = true;
      return;
    }
    if (cur && fresh && !livePending[col] && e.n && !e.in) {
      e.in = 1;
      changed = true;
    } /* the new document was there: when it is missing later, somebody deleted it */
    if (!cur) {
      if (fresh && off[id]) {
        if (!livePending[col] || over(off[id])) {
          delete l[id];
          changed = true;
        }
      } /* this person's own deletion shows before it is confirmed, and can still fail */
      else if (e.n && !e.in && !(fresh && e.s['*'] && t - e.s['*'] > ACK_MS)) {
        map[id] = Object.assign({ id: id }, e.d);
      } else if (fresh) {
        if (unsentTexts(e).length) {
          all.aside = all.aside || {};
          all.aside[col + '/' + id] = joinKeptTexts(all.aside[col + '/' + id], keptTextOf(e, due));
        }
        delete l[id];
        changed = true;
      }
      return;
    }
    var shown = false;
    Object.keys(e.d).forEach(function (k) {
      if (k === 'updatedAt') {
        return;
      }
      var discard = false;
      var lost = false;
      var v = cur[k];
      /* two people who both read and then both wrote: the later write took the other one's line away. A saved text or list is watched
           for a few seconds, and a value that nobody here has seen is combined with it and sent again. Not for a document made just now: nobody could have read it before */
      if (
        fresh &&
        e.s[k] &&
        canMerge(k, e.d[k]) &&
        t - e.s[k] < TWICE_MS &&
        !isSame(v, e.d[k]) &&
        !isKnownValue(e, k, v) &&
        !isBuiltOn((e.b[k] || [])[0], e.d[k], v) &&
        !(
          e.n &&
          (e.b[k] || []).every(function (x) {
            return x === null;
          })
        )
      ) {
        delete e.s[k];
        if (e.seen) {
          delete e.seen[k];
        }
        e.t = 0;
        changed = true;
        scheduleFlush('two at once');
      }
      if (fresh) {
        if (isSame(v, e.d[k])) {
          discard = e.s[k]
            ? !(canMerge(k, e.d[k]) && t - e.s[k] < TWICE_MS)
            : !(livePending[col] || busyDocs[col + '/' + id]);
          if (!discard && e.s[k] && !(e.seen || {})[k]) {
            (e.seen = e.seen || {})[k] = 1;
            changed = true;
          }
        } /* this page's own write shows before it is confirmed, and can still fail */
        else if (e.s[k] && (t - e.s[k] > ACK_MS || !isKnownValue(e, k, v) || (e.seen || {})[k])) {
          discard = true;
        } /* it was saved, and later someone changed it again, or took it back */
        else if (isKnownValue(e, k, v)) {
          if (!isSame(e.b[k][0], v)) {
            e.b[k].unshift(v);
            changed = true;
          }
        } else if (!e.s[k] && canMerge(k, e.d[k])) {
          var m = mergeField(e, k, v);
          e.b[k] = [v === undefined ? null : v, e.d[k]];
          e.d[k] = m;
          changed = true;
        } else if (!e.s[k] && !busyDocs[col + '/' + id]) {
          discard = lost = true;
          logStep('not kept: ' + col + ' ' + id + '.' + k + ' was changed by someone else');
          if (LOGGED_FIELDS[k]) {
            toast(T('msg.not_kept', { field: LOGGED_FIELDS[k][0], name: cur.title || cur.name }), 9000);
          }
        }
      }
      if (discard) {
        settleLogEntry(e, k, !lost, undefined, due);
        delete e.d[k];
        delete e.b[k];
        delete e.s[k];
        changed = true;
        return;
      }
      cur[k] = e.d[k];
      shown = true;
    });
    if (
      !Object.keys(e.d).some(function (k) {
        return k !== 'updatedAt';
      })
    ) {
      delete l[id];
      changed = true;
    } else if (shown && String(e.d.updatedAt || '') > String(cur.updatedAt || '')) {
      cur.updatedAt = e.d.updatedAt;
    }
  });
  if (col === 'items') {
    Object.keys(dead).forEach(function (id) {
      if ((fresh && !livePending[col] && !map[id]) || over(dead[id])) {
        delete dead[id];
        changed = true;
      } else {
        delete map[id];
      }
    });
  }
  var deadR = all.deletedRel || {};
  if (col === 'releases') {
    Object.keys(deadR).forEach(function (id) {
      var cur = map[id];
      if (
        (fresh && !livePending[col] && !cur) ||
        over(deadR[id]) ||
        (cur && String(cur.createdAt || '') > String(deadR[id] || ''))
      ) {
        delete deadR[id];
        changed = true;
      } else {
        delete map[id];
      }
    });
  }
  if (changed) {
    all[col] = l;
    all.deleted = dead;
    all.deletedRel = deadR;
    writeUnsaved(all);
  }
  sendLogEntries(due);
  return Object.keys(map).map(function (k) {
    return map[k];
  });
}
/* edits left behind by the previous version of this page (whole documents in <storagePrefix>_local2) become field edits once, then the old key goes away */
function migrateLocal() {
  var raw = readSetting('local2', null);
  if (!raw || !isConfirmed.items || !isConfirmed.releases || !isConfirmed.log) {
    return;
  }
  var o = {};
  var n = 0;
  try {
    o = JSON.parse(raw) || {};
  } catch (e) {}
  ['items', 'releases'].forEach(function (col) {
    var base = {};
    (liveDocs[col] || []).forEach(function (d) {
      base[d.id] = d;
    });
    Object.keys(o[col] || {}).forEach(function (id) {
      var mine = o[col][id];
      var cur = base[id];
      if (
        !cur ||
        String(cur.updatedAt || '') !== String(mine._base || '') ||
        !(String(mine.updatedAt || '') > String(cur.updatedAt || ''))
      ) {
        return;
      }
      var d = {};
      Object.keys(mine).forEach(function (k) {
        if (k !== 'id' && k.charAt(0) !== '_' && !isSame(mine[k], cur[k])) {
          d[k] = mine[k];
        }
      });
      if (Object.keys(d).length) {
        rememberEdit(col, id, d, cur);
        n++;
      }
    });
  });
  var have = {};
  (liveDocs.log || []).forEach(function (d) {
    have[d.id] = 1;
  });
  Object.keys(o.log || {}).forEach(function (id) {
    if (!have[id]) {
      rememberEdit('log', id, withoutViewFields(o.log[id]), null);
      n++;
    }
  });
  try {
    localStorage.removeItem(CONFIG.storagePrefix + '_local2');
  } catch (e) {}
  logStep('local copy moved to field level (' + n + ' unsaved)');
}
/* line merge of two edits of one text. Different places: both are kept. Same lines: conflict:true, and a person decides */
function changedRange(a, b) {
  var p = 0;
  var s = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) {
    p++;
  }
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) {
    s++;
  }
  return { from: p, to: a.length - s, put: b.slice(p, b.length - s) };
}
function splitLines(t) {
  t = String(t == null ? '' : t);
  return t === '' ? [] : t.split('\n');
}
function rangesAreApart(x, y) {
  return x.to < y.from || y.to < x.from;
}
/* two pages that combine the same two texts must come to the same order, or each takes the other's for something new: by the words, not by whose they are */
function mergeThreeWays(base, mine, theirs) {
  var B = splitLines(base);
  var x = changedRange(B, splitLines(mine));
  var y = changedRange(B, splitLines(theirs));
  mine = String(mine);
  theirs = String(theirs);
  if (mine === theirs) {
    return { text: mine };
  }
  if (mine === String(base)) {
    return { text: theirs };
  }
  if (theirs === String(base)) {
    return { text: mine };
  }
  /* one side was written on top of the other: it already holds the lines the other one added */
  function holds(t, put) {
    var j = '\n' + t.join('\n') + '\n';
    var p = '\n' + put.join('\n') + '\n';
    return put.join('').trim() !== '' && j.indexOf(p) >= 0 && ('\n' + B.join('\n') + '\n').indexOf(p) < 0;
  }
  if (!rangesAreApart(x, y)) {
    if (holds(splitLines(theirs), x.put)) {
      return { text: theirs };
    }
    if (holds(splitLines(mine), y.put)) {
      return { text: mine };
    }
  }
  function first(a, b) {
    return a.join('\n') < b.join('\n');
  }
  /* both changed the same lines: one version of those lines, and the other under it */
  if (!(x.to <= y.from || y.to <= x.from)) {
    var f = Math.min(x.from, y.from);
    var to = Math.max(x.to, y.to);
    var part = function (h) {
      return B.slice(f, h.from).concat(h.put, B.slice(h.to, to));
    };
    var v = part(x);
    var w = part(y);
    var vf = first(v, w);
    return {
      conflict: true,
      text: B.slice(0, f)
        .concat(vf ? v : w, vf ? w : v, B.slice(to))
        .join('\n'),
    };
  }
  var yFirst = y.from < x.from || (y.from === x.from && y.to <= x.from && (x.to > x.from || first(y.put, x.put)));
  var a = yFirst ? y : x;
  var b = yFirst ? x : y;
  return { text: B.slice(0, a.from).concat(a.put, B.slice(a.to, b.from), b.put, B.slice(b.to)).join('\n') };
}
/* a refresh draws everything again, so on a big board a burst of changes from others must leave room between two of them: three times what the last one took */
var refreshTimer = null;
var lastRenderMs = 0;
function scheduleRefresh() {
  if (refreshTimer) {
    return;
  }
  refreshTimer = setTimeout(
    function () {
      refreshTimer = null;
      var t = performance.now();
      refresh();
      restoreAfterFirstData();
      lastRenderMs = performance.now() - t;
    },
    Math.max(40, Math.min(2000, lastRenderMs * 3)),
  );
}
function refresh() {
  allItems = withUnsavedEdits('items').filter(function (i) {
    return !i.migrated;
  });
  allReleases = withUnsavedEdits('releases');
  allLogs = withUnsavedEdits('log');
  projects = withUnsavedEdits('projects');
  if (
    !listProjects().some(function (q) {
      return q.id === currentProjectId;
    }) &&
    (liveDocs.projects || noDb)
  ) {
    currentProjectId = MAIN_PROJECT.id;
    selectedRelease = '';
  }
  var inP = function (x) {
    return projectIdOf(x) === currentProjectId;
  };
  items = allItems.filter(inP);
  releases = allReleases.filter(inP);
  logs = allLogs.filter(inP);
  if (
    !selectedRelease ||
    selectedRelease === selAuto ||
    (selectedRelease !== NO_RELEASE &&
      !releases.some(function (r) {
        return r.id === selectedRelease;
      }))
  ) {
    var a = activeRelease();
    selectedRelease = selAuto = a ? a.id : NO_RELEASE;
  }
  renderAll();
}
