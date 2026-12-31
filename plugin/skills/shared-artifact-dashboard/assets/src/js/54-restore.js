/* what a restore would change: only documents that are missing now or differ in a real field */
function diffBackup(copy) {
  var out = [];
  var newer = 0;
  [
    ['projects', withUnsavedEdits('projects')],
    ['releases', withUnsavedEdits('releases')],
    ['items', withUnsavedEdits('items')],
  ].forEach(function (pair) {
    var cur = {};
    var old = {};
    pair[1].forEach(function (doc) {
      cur[doc.id] = doc;
    });
    (copy[pair[0]] || []).forEach(function (doc) {
      old[doc.id] = doc;
      var now = cur[doc.id];
      if (!now) {
        out.push({ col: pair[0], doc: doc, gone: true });
        return;
      }
      var changes = pair[0] === 'projects' ? projectToRestore(doc, now) : fieldsToRestore(doc, now);
      if (Object.keys(changes).length) {
        out.push({ col: pair[0], doc: doc, now: now, ch: changes });
      }
    });
    pair[1].forEach(function (doc) {
      if (!old[doc.id]) {
        newer++;
      }
    });
  });
  return { rows: out, newer: newer };
}
function fieldsToRestore(saved, now) {
  var changes = {};
  Object.keys(Object.assign({}, saved, now)).forEach(function (key) {
    if (key === 'id' || key === 'updatedAt' || key === 'rank' || key.charAt(0) === '_') {
      return;
    }
    if (!isSameOrBothEmpty(saved[key], now[key])) {
      changes[key] = saved[key] === undefined ? '' : saved[key];
    }
  });
  return changes;
}
// a project keeps all the letters it had, also when an earlier symbol comes back: keys written since still find their tasks
function projectToRestore(saved, now) {
  var changes = fieldsToRestore(saved, now);
  var kept = lettersKept(now, { symbol: saved.symbol || now.symbol, aliases: saved.aliases });
  delete changes.aliases;
  if (!isSameOrBothEmpty(kept, now.aliases)) {
    changes.aliases = kept;
  }
  return changes;
}
function isSameOrBothEmpty(first, second) {
  return isSame(first, second) || (isEmptyValue(first) && isEmptyValue(second));
}
function isEmptyValue(value) {
  return value == null || value === '' || value === false || (Array.isArray(value) && !value.length);
}
/* the person chose from what the comparison showed. A chosen row that is no longer that (somebody changed one of its fields, deleted the document, or brought a missing one back) stops the restore: before anything is written, or right before its own turn.
     Not a change by somebody: this person's own that still waits to be saved, for it was in what they saw, and what an earlier try of this restore wrote */
function hasRowChanged(row, now) {
  if (row.gone) {
    return !!now && !(row.tried && !Object.keys(fieldsToRestore(row.doc, now)).length);
  }
  if (!now) {
    return true;
  }
  var edit = (readUnsaved()[row.col] || {})[row.doc.id];
  return Object.keys(row.ch).some(function (field) {
    var current = now[field];
    var shown = row.now[field];
    return !(
      isSameOrBothEmpty(current, shown) ||
      (row.tried && (isSameOrBothEmpty(current, row.ch[field]) || isSame(current, row.tried[field]))) ||
      (edit && field in edit.d && isSame(edit.d[field], shown) && isKnownValue(edit, field, current))
    );
  });
}
async function readRowNow(row) {
  var snapshot = await withTimeout(db.collection(row.col).doc(row.doc.id).get(), 15000);
  row.version = snapshot.version;
  return snapshot.exists ? snapshot.data() : null;
}
// a home refuses the write when the document is no longer the one that was compared; an Artifact has no such condition
function writeCompared(ref, op, values, row, now) {
  if (!HOME) {
    return ref[op](values);
  }
  return ref[op](values, now ? { ifVersion: row.version } : { strict: true });
}
// a file that was deleted for good stays off the task. Only a clear "not found" counts: anything else keeps the file
async function filesThatExist(files, kept) {
  var out = [];
  for (var i = 0; i < files.length; i++) {
    var file = files[i];
    var there = kept.some(function (other) {
      return other.id === file.id;
    });
    if (!there) {
      try {
        there = (await fetch(blobUrl(file.id), { headers: { Range: 'bytes=0-0' } })).status !== 404;
      } catch (error) {
        there = true;
      }
    }
    if (there) {
      out.push(file);
    }
  }
  return out;
}
// writes one chosen row; a document that is still there gets only the fields that were shown. Before a second try it is read
// and compared again: seconds have passed
async function writeRow(row, now, at, moved) {
  var ref = db.collection(row.col).doc(row.doc.id);
  var values = row.gone ? withoutViewFields(row.doc) : Object.assign({}, row.ch);
  delete values.id;
  if (Array.isArray(values.files)) {
    values.files = await filesThatExist(values.files, (now && now.files) || []);
  }
  var tries = 0;
  var stop = null;
  if (row.gone) {
    unmarkDeleted(row.col, row.doc.id);
  }
  var putBack = setAsideEdits(row.col, row.doc.id, Object.keys(values));
  try {
    await inOrder(row.col + '/' + row.doc.id, function () {
      return retry(async function () {
        if (tries++) {
          now = await readRowNow(row);
          if (hasRowChanged(row, now)) {
            stop = moved();
            return;
          }
        }
        row.tried = now || {};
        values.updatedAt = stampAfter(now);
        await writeCompared(ref, row.gone ? 'set' : 'update', values, row, now);
      });
    });
    if (stop) {
      throw stop;
    }
  } catch (error) {
    putBack();
    throw error;
  }
  row.done = true;
  var deleted = row.gone ? ' · ' + T('restore.was_deleted') : '';
  var details = T('restore.from', { at: formatTime(at), gone: deleted });
  logEvent(T('action.from_backup'), row.col, Object.assign({}, row.doc), details);
}
async function restoreRows(rows, at) {
  var done = rows.filter(function (row) {
    return row.done;
  }).length;
  var row;
  var i;
  function moved() {
    var name = rowName(row);
    return {
      code: 'changed',
      message: done ? T('restore.stopped', { name: name, n: done }) : T('restore.changed', { name: name }),
    };
  }
  for (i = 0; i < rows.length; i++) {
    row = rows[i];
    if (!row.done && hasRowChanged(row, await readRowNow(row))) {
      throw moved();
    }
  }
  await makeBackup('before');
  for (i = 0; i < rows.length; i++) {
    row = rows[i];
    if (row.done) {
      continue;
    }
    var now = await readRowNow(row);
    if (hasRowChanged(row, now)) {
      throw moved();
    }
    await writeRow(row, now, at, moved);
    done++;
  }
  refresh();
  scheduleMirror();
  return done;
}
function backupMessage(text) {
  var box = $('bk2-msg');
  if (box) {
    box.textContent = text || '';
  }
}
function itemCountText(count, one) {
  return count === 1 ? one || T('count.items.one') : T('count.items.other', { n: count });
}
function backupKindName(kind) {
  if (kind === 'auto') {
    return T('backup.kind.auto');
  }
  return kind === 'before' ? T('backup.kind.before') : T('backup.kind.manual');
}
function renderBackups() {
  var box = $('bk2-list');
  if (!box) {
    return;
  }
  box.textContent = '';
  var copies = backupList || [];
  $('bk2-sum').textContent = copies.length
    ? T('backup.last', { at: formatTime(copies[0].at), copies: T('backup.copies', { n: copies.length }) })
    : T('backup.none');
  copies.forEach(function (copy) {
    var on = backupOpen === copy.id;
    var line = el('div', 'bk-row' + (on ? ' on' : ''));
    line.appendChild(el('b', null, formatTime(copy.at)));
    line.appendChild(el('span', 'pill', backupKindName(copy.kind)));
    line.appendChild(
      el(
        'span',
        'muted small',
        (copy.counts ? T('count.tasks', { n: copy.counts.items }) + ' · ' : '') +
          '\u2066' +
          Math.max(1, Math.round((copy.size || 0) / 1024)) +
          ' KB\u2069' +
          (copy.kind === 'manual' && copy.by ? ' · ' + copy.by : ''),
      ),
    );
    var button = el('button', null, on ? T('common.close') : T('restore.compare'));
    button.setAttribute('aria-expanded', on ? 'true' : 'false');
    onClick(button, async function () {
      if (backupOpen === copy.id) {
        backupOpen = null;
        $('bk2-diff').textContent = '';
        renderBackups();
        return;
      }
      button.disabled = true;
      button.textContent = T('common.loading');
      try {
        var data = await loadBackup(copy);
        backupOpen = copy.id;
        renderBackups();
        renderDiff(data, copy.at);
      } catch (error) {
        backupMessage(
          T('backup.load_failed', { why: (error && error.message) || (error && error.code) || T('common.error') }),
        );
        renderBackups();
      }
    });
    line.appendChild(button);
    box.appendChild(line);
  });
}
function rowName(row) {
  if (row.col === 'items') {
    return keyOf(row.doc) + ' ' + (row.doc.title || '');
  }
  return row.col === 'releases'
    ? T('rel.name', { name: row.doc.name || row.doc.id })
    : T('project.name', { name: row.doc.name || row.doc.id });
}
// a line of the comparison: what differs, and a box to choose it
function diffLine(row, i, onChange) {
  var line = el('label', 'bk-d');
  var box = document.createElement('input');
  box.type = 'checkbox';
  box.id = 'bk2-' + i;
  box.addEventListener('change', onChange);
  line.appendChild(box);
  var text = el('span');
  text.appendChild(el('b', null, rowName(row)));
  var what = row.gone ? T('restore.deleted_since') : describeChanges(row.now, row.ch) || Object.keys(row.ch).join(', ');
  text.appendChild(el('span', 'small muted', what));
  line.appendChild(text);
  return { line: line, box: box };
}
// the lines, a box for all of them and the button that restores the chosen ones
function diffChoices(rows) {
  var boxes = [];
  var button = el('button', 'danger solid', T('restore.selected'));
  button.disabled = true;
  function update() {
    var count = boxes.filter(function (box) {
      return box.checked;
    }).length;
    button.disabled = !count;
    button.textContent = count ? T('restore.do', { what: itemCountText(count) }) : T('restore.selected');
  }
  var allLabel = el('label', 'inline');
  var all = document.createElement('input');
  all.type = 'checkbox';
  all.id = 'bk2-all';
  allLabel.appendChild(all);
  allLabel.appendChild(document.createTextNode(T('restore.all')));
  all.addEventListener('change', function () {
    boxes.forEach(function (box) {
      box.checked = all.checked;
    });
    update();
  });
  var list = el('div', 'bk-diff');
  rows.forEach(function (row, i) {
    var line = diffLine(row, i, update);
    boxes.push(line.box);
    list.appendChild(line.line);
  });
  return { allLabel: allLabel, list: list, boxes: boxes, button: button, update: update };
}
async function readProjectsAgain() {
  try {
    await Promise.all(
      ['projects', 'releases', 'items'].map(async function (col) {
        applySnap(col, await withTimeout(db.collection(col).get(), 15000));
      }),
    );
  } catch (error) {}
}
// restores the chosen lines after a question; when the data changed meanwhile, the comparison is made again
async function restoreChosen(choices, rows, copy, at) {
  var chosen = rows.filter(function (row, i) {
    return choices.boxes[i].checked;
  });
  if (
    !chosen.length ||
    !(await confirmBox({
      title: T('restore.title', { what: itemCountText(chosen.length) }),
      text: T('restore.text', { at: formatTime(at) }),
      ok: T('restore.yes'),
      danger: true,
    }))
  ) {
    return;
  }
  choices.button.disabled = true;
  choices.button.textContent = T('restore.working');
  try {
    var count = await restoreRows(chosen, at);
    backupOpen = null;
    $('bk2-diff').textContent = '';
    await listBackups();
    renderBackups();
    var done = T('restore.done', { n: count });
    backupMessage(done);
    toast(done);
  } catch (error) {
    if (error && error.code === 'changed') {
      await readProjectsAgain();
      renderDiff(copy, at);
      backupMessage(error.message);
      return;
    }
    var why = (error && error.message) || (error && error.code) || T('common.error');
    backupMessage(T('restore.failed', { why: why }));
    choices.update();
  }
}
function renderDiff(copy, at) {
  var box = $('bk2-diff');
  box.textContent = '';
  var diff = diffBackup(copy);
  box.appendChild(el('b', null, T('restore.head', { at: formatTime(at) })));
  if (!diff.rows.length) {
    var since = diff.newer ? ' ' + T('restore.since', { what: T('restore.added', { n: diff.newer }) }) : '';
    box.appendChild(el('p', 'small muted', T('restore.same', { newer: since })));
    return;
  }
  var intro = T('restore.intro', {
    what: T('restore.differ', { n: diff.rows.length }),
    newer: diff.newer ? ' ' + T('restore.added_note', { n: diff.newer }) : '',
  });
  box.appendChild(el('p', 'small muted', intro));
  var choices = diffChoices(diff.rows);
  box.appendChild(choices.allLabel);
  box.appendChild(choices.list);
  onClick(choices.button, function () {
    return restoreChosen(choices, diff.rows, copy, at);
  });
  box.appendChild(choices.button);
}
async function openBackups() {
  if (!db) {
    return;
  }
  try {
    await listBackups();
    renderBackups();
  } catch (error) {
    backupMessage(T('backup.list_failed', { why: (error && error.code) || T('common.error') }));
  }
}
