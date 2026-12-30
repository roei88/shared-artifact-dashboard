/* what a restore would change: only documents that are missing now or differ in a real field */
function diffBackup(d) {
  var out = [];
  var newer = 0;
  [
    ['projects', merged('projects')],
    ['releases', merged('releases')],
    ['items', merged('items')],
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
      var ch = fieldsBack(x, c);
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
function fieldsBack(x, c) {
  var ch = {};
  Object.keys(Object.assign({}, x, c)).forEach(function (k) {
    if (k === 'id' || k === 'updatedAt' || k === 'rank' || k.charAt(0) === '_') {
      return;
    }
    if (!alike(x[k], c[k])) {
      ch[k] = x[k] === undefined ? '' : x[k];
    }
  });
  return ch;
}
function alike(a, b) {
  return same(a, b) || (emptyV(a) && emptyV(b));
}
function emptyV(v) {
  return v == null || v === '' || v === false || (Array.isArray(v) && !v.length);
}
/* the person chose from what the comparison showed. A chosen row that is no longer that (somebody changed one of its fields, deleted the document, or brought a missing one back) stops the restore: before anything is written, or right before its own turn.
     Not a change by somebody: this person's own that still waits to be saved, for it was in what they saw, and what an earlier try of this restore wrote */
function rowMoved(r, c) {
  if (r.gone) {
    return !!c && !(r.tried && !Object.keys(fieldsBack(r.doc, c)).length);
  }
  if (!c) {
    return true;
  }
  var e = (lsGet()[r.col] || {})[r.doc.id];
  return Object.keys(r.ch).some(function (f) {
    var a = c[f];
    var b = r.now[f];
    return !(
      alike(a, b) ||
      (r.tried && (alike(a, r.ch[f]) || same(a, r.tried[f]))) ||
      (e && f in e.d && same(e.d[f], b) && known(e, f, a))
    );
  });
}
async function rowNow(r) {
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
    if (!r.done && rowMoved(r, await rowNow(r))) {
      throw moved();
    }
  }
  await makeBackup('before');
  for (k = 0; k < rows.length; k++) {
    r = rows[k];
    if (r.done) {
      continue;
    }
    c = await rowNow(r);
    if (rowMoved(r, c)) {
      throw moved();
    }
    var ref = db.collection(r.col).doc(r.doc.id);
    var o = r.gone ? strip(r.doc) : Object.assign({}, r.ch);
    delete o.id;
    o.updatedAt = stampAfter(c);
    r.tried = c || {};
    forget(r.col, r.doc.id);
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
      T('restore.from', { at: fmt(at), gone: r.gone ? ' · ' + T('restore.was_deleted') : '' }),
    );
  }
  refresh();
  scheduleMirror();
  return n;
}
function bkMsg(t) {
  var m = $('bk2-msg');
  if (m) {
    m.textContent = t || '';
  }
}
function nItems(n, one) {
  return n === 1 ? one || T('count.items.one') : T('count.items.other', { n: n });
}
function kindName(k) {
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
  var L = bkList || [];
  $('bk2-sum').textContent = L.length
    ? T('backup.last', { at: fmt(L[0].at), copies: T('backup.copies', { n: L.length }) })
    : T('backup.none');
  L.forEach(function (m) {
    var on = bkOpen === m.id;
    var r = el('div', 'bk-row' + (on ? ' on' : ''));
    r.appendChild(el('b', null, fmt(m.at)));
    r.appendChild(el('span', 'pill', kindName(m.kind)));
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
    tap(b, async function () {
      if (bkOpen === m.id) {
        bkOpen = null;
        $('bk2-diff').textContent = '';
        renderBackups();
        return;
      }
      b.disabled = true;
      b.textContent = T('common.loading');
      try {
        var d = await loadBackup(m);
        bkOpen = m.id;
        renderBackups();
        renderDiff(d, m.at);
      } catch (e) {
        bkMsg(T('backup.load_failed', { why: (e && e.message) || (e && e.code) || T('common.error') }));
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
  box.appendChild(el('b', null, T('restore.head', { at: fmt(at) })));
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
    go.textContent = n ? T('restore.do', { what: nItems(n) }) : T('restore.selected');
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
        r.gone ? T('restore.deleted_since') : describe(r.now, r.ch) || Object.keys(r.ch).join(', '),
      ),
    );
    l.appendChild(t);
    ul.appendChild(l);
  });
  box.appendChild(ul);
  tap(go, async function () {
    var rows = f.rows.filter(function (r, n) {
      return boxes[n].checked;
    });
    if (
      !rows.length ||
      !(await confirmBox({
        title: T('restore.title', { what: nItems(rows.length) }),
        text: T('restore.text', { at: fmt(at) }),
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
      bkOpen = null;
      box.textContent = '';
      await listBackups();
      renderBackups();
      var m = T('restore.done', { n: n });
      bkMsg(m);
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
        bkMsg(e.message);
        return;
      }
      bkMsg(T('restore.failed', { why: (e && e.message) || (e && e.code) || T('common.error') }));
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
    bkMsg(T('backup.list_failed', { why: (e && e.code) || T('common.error') }));
  }
}

function renderAll() {
  setTimeout(renderFloat, 0);
  renderAside();
  numberItems();
  renderHeader();
  renderRelPanel();
  renderInbox();
  renderFilters();
  renderItems();
  renderLog();
  renderCounts();
  step('render ' + items.length);
}
