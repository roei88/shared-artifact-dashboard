/* ---------- free text: drafts and parallel edits ----------
     A field remembers the text the person started from. If someone else (a person or an automation) changed it meanwhile:
     different lines are combined, the same lines open a choice, and nothing typed is thrown away. */
function saveText(i, k, mine, base, action, extra) {
  var cur = latestItem(i);
  var theirs = String(cur[k] || '');
  var dk = 'c:' + i.id + ':' + k;
  mine = String(mine);
  base = String(base || '');
  function put(v) {
    var data = Object.assign({}, extra || {});
    data[k] = v;
    saveDraft(dk, '');
    return updateDoc('items', i.id, data, action);
  }
  /* deleted meanwhile: the draft stays, and is there again if the task is restored */
  if (cur === i && allItems.indexOf(i) < 0) {
    return updateDoc('items', i.id, {});
  }
  if (mine === theirs || mine === base) {
    saveDraft(dk, '');
    return Promise.resolve(true);
  }
  if (!canWrite || !db) {
    saveDraft(dk, { v: mine, b: base, t: Date.now() });
    toast(T('msg.no_connection'));
    renderItems();
    return Promise.resolve(false);
  }
  if (theirs === base) {
    return put(mine);
  }
  var multi = !!MERGED_TEXT_FIELDS[k];
  var m = multi ? mergeThreeWays(base, mine, theirs) : { conflict: true };
  if (!m.conflict) {
    toast(T('merge.done', { field: LOGGED_FIELDS[k][0], key: keyOf(i) }), 6000);
    logStep('merged ' + keyOf(i) + '.' + k);
    return put(m.text);
  }
  logStep('conflict ' + keyOf(i) + '.' + k);
  return conflictBox(LOGGED_FIELDS[k][0], keyOf(i), mine, theirs, multi).then(function (c) {
    if (c === 'mine') {
      return put(mine);
    }
    if (c === 'both') {
      return put(m.text);
    }
    if (c === 'theirs') {
      saveDraft(dk, '');
      renderItems();
      return true;
    }
    saveDraft(dk, { v: mine, b: base, t: Date.now() });
    renderItems();
    return false;
  });
}
function conflictBox(name, key, mine, theirs, both) {
  return new Promise(function (res) {
    var prev = document.activeElement;
    var back = el('div', 'cf-back');
    var dlg = el('div', 'cf-dlg cf-wide');
    back.id = 'cf-conflict';
    dlg.setAttribute('role', 'alertdialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-labelledby', 'cfc-title');
    var h = el('h3', 'cf-title', T('merge.title', { field: name, key: key }));
    h.id = 'cfc-title';
    dlg.appendChild(h);
    dlg.appendChild(el('p', 'cf-text', T('merge.text')));
    var two = el('div', 'cf-two');
    [
      [T('merge.mine'), mine],
      [T('merge.theirs'), theirs],
    ].forEach(function (p) {
      var s = el('section');
      s.appendChild(el('b', null, p[0]));
      var t = el('div', 'cf-pre', p[1] || T('merge.empty'));
      t.dir = 'auto';
      s.appendChild(t);
      two.appendChild(s);
    });
    dlg.appendChild(two);
    var row = el('div', 'cf-row');
    var bs = [];
    (both ? [['both', T('merge.keep_both'), 'primary']] : [])
      .concat([
        ['mine', T('merge.keep_mine'), both ? null : 'primary'],
        ['theirs', T('merge.keep_theirs'), null],
        ['', T('merge.later'), null],
      ])
      .forEach(function (p) {
        var b = el('button', p[2], p[1]);
        b.dataset.pick = p[0];
        onClick(b, function () {
          done(p[0]);
        });
        bs.push(b);
        row.appendChild(b);
      });
    dlg.appendChild(row);
    back.appendChild(dlg);
    function done(v) {
      document.removeEventListener('keydown', key2, true);
      back.remove();
      try {
        if (prev && prev.focus && document.contains(prev)) {
          prev.focus({ preventScroll: true });
        }
      } catch (e) {}
      res(v);
    }
    function key2(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        done('');
      } else if (e.key === 'Tab') {
        var n = bs.indexOf(document.activeElement);
        e.preventDefault();
        bs[(n + (e.shiftKey ? bs.length - 1 : 1)) % bs.length].focus();
      }
    }
    document.addEventListener('keydown', key2, true);
    document.body.appendChild(back);
    bs[0].focus();
  });
}
function textField(i, k, id, label, action, extra) {
  var multi = !!MERGED_TEXT_FIELDS[k];
  var dk = 'c:' + i.id + ':' + k;
  var dr = drafts[dk];
  var cur = String(i[k] || '');
  var base = cur;
  var l = document.createElement('label');
  l.htmlFor = id;
  l.textContent = label;
  var t = document.createElement(multi ? 'textarea' : 'input');
  if (!multi) {
    t.type = 'text';
  }
  t.id = id;
  t.dir = 'auto';
  t.value = cur;
  function commit() {
    var v = multi ? t.value : t.value.trim();
    if (!multi && !v) {
      t.value = base;
      saveDraft(dk, '');
      return;
    }
    var b = base;
    base = v;
    saveText(i, k, v, b, action, extra ? extra() : null);
  }
  t.addEventListener('input', function () {
    saveDraft(dk, t.value === base ? '' : { v: t.value, b: base, t: Date.now() });
  });
  t.addEventListener('change', commit);
  l.appendChild(t);
  if (dr && typeof dr === 'object' && dr.v !== cur) {
    t.value = dr.v;
    base = dr.b;
    var n = el('span', 'draft-note', T('draft.unsaved'));
    var s = el('button', 'link', T('common.save'));
    var x = el('button', 'link', T('common.delete'));
    onClick(s, function (e) {
      e.preventDefault();
      commit();
    });
    onClick(x, function (e) {
      e.preventDefault();
      saveDraft(dk, '');
      t.value = cur;
      base = cur;
      n.remove();
    });
    n.appendChild(s);
    n.appendChild(x);
    l.appendChild(n);
  }
  return l;
}
function latestItem(i) {
  return (
    allItems.filter(function (x) {
      return x.id === i.id;
    })[0] || i
  );
}
function addFiles(i, up) {
  return updateDoc('items', i.id, { files: (latestItem(i).files || []).concat(up) }, T('action.files_added'));
}
function saveLabels(i, mine) {
  var was = labelsOf(i);
  var cur = labelsOf(latestItem(i));
  return updateDoc('items', i.id, { labels: mergeList(was, mine, cur) });
}
/* each line of free text follows its own language: a line with Hebrew or Arabic letters runs right to left, one with any other letters left to right, one without letters like the page */
function bidiP(cls, text) {
  var p = el('p', cls);
  String(text)
    .split('\n')
    .forEach(function (t) {
      var s = el('span', 'bidi-line', t);
      if (/[\u0590-\u08ff]/.test(t)) {
        s.dir = 'rtl';
      } else if (/\p{L}/u.test(t)) {
        s.dir = 'ltr';
      } else {
        s.dir = RTL ? 'rtl' : 'ltr';
      }
      p.appendChild(s);
    });
  return p;
}
