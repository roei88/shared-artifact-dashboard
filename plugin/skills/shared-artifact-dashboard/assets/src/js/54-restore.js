/* what a restore would change: only documents that are missing now or differ in a real field */
function diffBackup(d) {
  var out = [];
  var newer = 0;
  [
    ['projects', withUnsavedEdits('projects')],
    ['releases', withUnsavedEdits('releases')],
    ['items', withUnsavedEdits('items')],
  ].forEach(function (p) {
    var cur = {};
    var old = {};
    p[1].forEach(function (x) {
      cur[x.id] = x;
    });
    (d[p[0]] || []).forEach(function (x) {
      old[x.id] = x;
      var c = cur[x.id];
      if (!c) {
        out.push({ col: p[0], doc: x, gone: true });
        return;
      }
      var ch = fieldsToRestore(x, c);
      if (Object.keys(ch).length) {
        out.push({ col: p[0], doc: x, now: c, ch: ch });
      }
    });
    p[1].forEach(function (x) {
      if (!old[x.id]) {
        newer++;
      }
    });
  });
  return { rows: out, newer: newer };
}
function fieldsToRestore(x, c) {
  var ch = {};
  Object.keys(Object.assign({}, x, c)).forEach(function (k) {
    if (k === 'id' || k === 'updatedAt' || k === 'rank' || k.charAt(0) === '_') {
      return;
    }
    if (!isSameOrBothEmpty(x[k], c[k])) {
      ch[k] = x[k] === undefined ? '' : x[k];
    }
  });
  return ch;
}
function isSameOrBothEmpty(a, b) {
  return isSame(a, b) || (isEmptyValue(a) && isEmptyValue(b));
}
function isEmptyValue(v) {
  return v == null || v === '' || v === false || (Array.isArray(v) && !v.length);
}
/* the person chose from what the comparison showed. A chosen row that is no longer that (somebody changed one of its fields, deleted the document, or brought a missing one back) stops the restore: before anything is written, or right before its own turn.
     Not a change by somebody: this person's own that still waits to be saved, for it was in what they saw, and what an earlier try of this restore wrote */
function hasRowChanged(r, c) {
  if (r.gone) {
    return !!c && !(r.tried && !Object.keys(fieldsToRestore(r.doc, c)).length);
  }
  if (!c) {
    return true;
  }
  var e = (readUnsaved()[r.col] || {})[r.doc.id];
  return Object.keys(r.ch).some(function (f) {
    var a = c[f];
    var b = r.now[f];
    return !(
      isSameOrBothEmpty(a, b) ||
      (r.tried && (isSameOrBothEmpty(a, r.ch[f]) || isSame(a, r.tried[f]))) ||
      (e && f in e.d && isSame(e.d[f], b) && isKnownValue(e, f, a))
    );
  });
}
async function readRowNow(r) {
  var sn = await withTimeout(db.collection(r.col).doc(r.doc.id).get(), 15000);
  return sn.exists ? sn.data() : null;
}
async function restoreRows(rows, at) {
  var n = 0;
  var k;
  var r;
  var c;
  function moved() {
    return {
      code: 'changed',
      message: n ? T('restore.stopped', { name: rowName(r), n: n }) : T('restore.changed', { name: rowName(r) }),
    };
  }
  for (k = 0; k < rows.length; k++) {
    r = rows[k];
    if (r.done) {
      n++;
    }
  }
  for (k = 0; k < rows.length; k++) {
    r = rows[k];
    if (!r.done && hasRowChanged(r, await readRowNow(r))) {
      throw moved();
    }
  }
  await makeBackup('before');
  for (k = 0; k < rows.length; k++) {
    r = rows[k];
    if (r.done) {
      continue;
    }
    c = await readRowNow(r);
    if (hasRowChanged(r, c)) {
      throw moved();
    }
    var ref = db.collection(r.col).doc(r.doc.id);
    var o = r.gone ? withoutViewFields(r.doc) : Object.assign({}, r.ch);
    delete o.id;
    o.updatedAt = stampAfter(c);
    r.tried = c || {};
    forgetEdits(r.col, r.doc.id);
    /* a document that is still there gets only the fields that were shown */
    await retry(
      (function (target, part, values) {
        return function () {
          return part ? target.update(values) : target.set(values);
        };
      })(ref, !r.gone, o),
    );
    r.done = true;
    n++;
    logEvent(
      T('action.from_backup'),
      r.col,
      Object.assign({}, r.doc),
      T('restore.from', { at: formatTime(at), gone: r.gone ? ' · ' + T('restore.was_deleted') : '' }),
    );
  }
  refresh();
  scheduleMirror();
  return n;
}
function backupMessage(t) {
  var m = $('bk2-msg');
  if (m) {
    m.textContent = t || '';
  }
}
function itemCountText(n, one) {
  return n === 1 ? one || T('count.items.one') : T('count.items.other', { n: n });
}
function backupKindName(k) {
  if (k === 'auto') {
    return T('backup.kind.auto');
  }
  return k === 'before' ? T('backup.kind.before') : T('backup.kind.manual');
}
function renderBackups() {
  var box = $('bk2-list');
  if (!box) {
    return;
  }
  box.textContent = '';
  var L = backupList || [];
  $('bk2-sum').textContent = L.length
    ? T('backup.last', { at: formatTime(L[0].at), copies: T('backup.copies', { n: L.length }) })
    : T('backup.none');
  L.forEach(function (m) {
    var on = backupOpen === m.id;
    var r = el('div', 'bk-row' + (on ? ' on' : ''));
    r.appendChild(el('b', null, formatTime(m.at)));
    r.appendChild(el('span', 'pill', backupKindName(m.kind)));
    r.appendChild(
      el(
        'span',
        'muted small',
        (m.counts ? T('count.tasks', { n: m.counts.items }) + ' · ' : '') +
          '\u2066' +
          Math.max(1, Math.round((m.size || 0) / 1024)) +
          ' KB\u2069' +
          (m.kind === 'manual' && m.by ? ' · ' + m.by : ''),
      ),
    );
    var b = el('button', null, on ? T('common.close') : T('restore.compare'));
    b.setAttribute('aria-expanded', on ? 'true' : 'false');
    onClick(b, async function () {
      if (backupOpen === m.id) {
        backupOpen = null;
        $('bk2-diff').textContent = '';
        renderBackups();
        return;
      }
      b.disabled = true;
      b.textContent = T('common.loading');
      try {
        var d = await loadBackup(m);
        backupOpen = m.id;
        renderBackups();
        renderDiff(d, m.at);
      } catch (e) {
        backupMessage(T('backup.load_failed', { why: (e && e.message) || (e && e.code) || T('common.error') }));
        renderBackups();
      }
    });
    r.appendChild(b);
    box.appendChild(r);
  });
}
function rowName(r) {
  if (r.col === 'items') {
    return keyOf(r.doc) + ' ' + (r.doc.title || '');
  }
  return r.col === 'releases'
    ? T('rel.name', { name: r.doc.name || r.doc.id })
    : T('project.name', { name: r.doc.name || r.doc.id });
}
function renderDiff(d, at) {
  var box = $('bk2-diff');
  box.textContent = '';
  var f = diffBackup(d);
  box.appendChild(el('b', null, T('restore.head', { at: formatTime(at) })));
  if (!f.rows.length) {
    box.appendChild(
      el(
        'p',
        'small muted',
        T('restore.same', {
          newer: f.newer ? ' ' + T('restore.since', { what: T('restore.added', { n: f.newer }) }) : '',
        }),
      ),
    );
    return;
  }
  box.appendChild(
    el(
      'p',
      'small muted',
      T('restore.intro', {
        what: T('restore.differ', { n: f.rows.length }),
        newer: f.newer ? ' ' + T('restore.added_note', { n: f.newer }) : '',
      }),
    ),
  );
  var boxes = [];
  var go = el('button', 'danger solid', T('restore.selected'));
  go.disabled = true;
  function upd() {
    var n = boxes.filter(function (c) {
      return c.checked;
    }).length;
    go.disabled = !n;
    go.textContent = n ? T('restore.do', { what: itemCountText(n) }) : T('restore.selected');
  }
  var allL = el('label', 'inline');
  var ac = document.createElement('input');
  ac.type = 'checkbox';
  ac.id = 'bk2-all';
  allL.appendChild(ac);
  allL.appendChild(document.createTextNode(T('restore.all')));
  ac.addEventListener('change', function () {
    boxes.forEach(function (c) {
      c.checked = ac.checked;
    });
    upd();
  });
  box.appendChild(allL);
  var ul = el('div', 'bk-diff');
  f.rows.forEach(function (r, n) {
    var l = el('label', 'bk-d');
    var c = document.createElement('input');
    c.type = 'checkbox';
    c.id = 'bk2-' + n;
    c.addEventListener('change', upd);
    boxes.push(c);
    l.appendChild(c);
    var t = el('span');
    t.appendChild(el('b', null, rowName(r)));
    t.appendChild(
      el(
        'span',
        'small muted',
        r.gone ? T('restore.deleted_since') : describeChanges(r.now, r.ch) || Object.keys(r.ch).join(', '),
      ),
    );
    l.appendChild(t);
    ul.appendChild(l);
  });
  box.appendChild(ul);
  onClick(go, async function () {
    var rows = f.rows.filter(function (r, n) {
      return boxes[n].checked;
    });
    if (
      !rows.length ||
      !(await confirmBox({
        title: T('restore.title', { what: itemCountText(rows.length) }),
        text: T('restore.text', { at: formatTime(at) }),
        ok: T('restore.yes'),
        danger: true,
      }))
    ) {
      return;
    }
    go.disabled = true;
    go.textContent = T('restore.working');
    try {
      var n = await restoreRows(rows, at);
      backupOpen = null;
      box.textContent = '';
      await listBackups();
      renderBackups();
      var m = T('restore.done', { n: n });
      backupMessage(m);
      toast(m);
    } catch (e) {
      if (e && e.code === 'changed') {
        try {
          await Promise.all(
            ['projects', 'releases', 'items'].map(async function (col) {
              applySnap(col, await withTimeout(db.collection(col).get(), 15000));
            }),
          );
        } catch (x) {}
        renderDiff(d, at);
        backupMessage(e.message);
        return;
      }
      backupMessage(T('restore.failed', { why: (e && e.message) || (e && e.code) || T('common.error') }));
      upd();
    }
  });
  box.appendChild(go);
}
async function openBackups() {
  if (!db) {
    return;
  }
  try {
    await listBackups();
    renderBackups();
  } catch (e) {
    backupMessage(T('backup.list_failed', { why: (e && e.code) || T('common.error') }));
  }
}

function renderAll() {
  setTimeout(renderTaskWindow, 0);
  renderAside();
  numberItems();
  renderHeader();
  renderReleasePanel();
  renderInbox();
  renderFilters();
  renderItems();
  renderLog();
  renderCounts();
  logStep('render ' + items.length);
}
