/* floating card window: opened from the card's title icon; closes the card on the board first; closing it does not reopen the card */
var floatId = null;
var pendingTaskWindow = false;
function openTaskWindow(i) {
  openDetails[i.id] = false;
  var bd = document.querySelector('#items .card.item[data-id="' + i.id + '"]>details');
  if (bd && bd.open) {
    bd.open = false;
  }
  floatId = i.id;
  renderTaskWindow(true);
}
var floatInert = [];
var floatDown = false;
function closeTaskWindow() {
  var b = $('fl-back');
  var a = document.activeElement;
  if (b && a && b.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) {
    a.blur();
  }
  var id = floatId;
  floatId = null;
  pendingTaskWindow = false;
  if (b) {
    b.remove();
  }
  document.body.classList.remove('fl-lock');
  floatInert.forEach(function (n) {
    n.inert = false;
  });
  floatInert = [];
  var btn = id && document.querySelector('#items .card.item[data-id="' + id + '"] .fl-open');
  if (btn) {
    btn.focus({ preventScroll: true });
  }
}
function floatEditing() {
  var b = $('fl-back');
  var a = document.activeElement;
  return !!(b && a && b.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
}
function renderTaskWindow(first) {
  if (!floatId) {
    return;
  }
  var it = items.filter(function (x) {
    return x.id === floatId;
  })[0];
  if (!it) {
    closeTaskWindow();
    return;
  }
  if (!first && floatEditing()) {
    pendingTaskWindow = true;
    return;
  }
  pendingTaskWindow = false;
  var back = $('fl-back');
  var old = back && back.querySelector('.fl-dlg');
  var st = old ? old.scrollTop : 0;
  if (!back) {
    back = el('div', 'fl-back');
    back.id = 'fl-back';
    back.addEventListener('pointerdown', function (e) {
      floatDown = e.target === back;
    });
    onClick(back, function (e) {
      if (e.target === back && floatDown) {
        closeTaskWindow();
      }
      floatDown = false;
    });
    document.body.appendChild(back);
    document.body.classList.add('fl-lock');
    Array.prototype.forEach.call(document.body.children, function (n) {
      if (n !== back && n.id !== 'toast' && !n.inert) {
        n.inert = true;
        floatInert.push(n);
      }
    });
  }
  back.textContent = '';
  var dlg = el('div', 'fl-dlg');
  dlg.setAttribute('role', 'dialog');
  dlg.setAttribute('aria-modal', 'true');
  dlg.setAttribute('aria-label', keyOf(it) + ' ' + (it.title || ''));
  var hd = el('div', 'fl-head');
  hd.appendChild(el('span', 'key', keyOf(it)));
  hd.appendChild(el('span', 'pill t-' + it.type, TYPE_LABELS[it.type] || it.type));
  hd.appendChild(
    el('span', 'pill st-' + it.status, it.archived ? T('card.archived') : STATUS_LABELS[it.status] || it.status),
  );
  var ttl = el('h3', 'fl-title', it.title || '');
  ttl.id = 'fl-title';
  ttl.tabIndex = -1;
  hd.appendChild(ttl);
  dlg.setAttribute('aria-labelledby', 'fl-title');
  var x = el('button', 'fl-x', '✕');
  x.setAttribute('aria-label', T('card.close_window'));
  onClick(x, closeTaskWindow);
  hd.appendChild(x);
  dlg.appendChild(hd);
  var card = createCard(it, true);
  Array.prototype.forEach.call(card.querySelectorAll('[id]'), function (e) {
    e.id = 'fl-' + e.id;
  });
  Array.prototype.forEach.call(card.querySelectorAll('label[for]'), function (l) {
    l.htmlFor = 'fl-' + l.htmlFor;
  });
  dlg.appendChild(card);
  back.appendChild(dlg);
  dlg.scrollTop = st;
  if (first) {
    ttl.focus({ preventScroll: true });
  }
}
document.addEventListener('focusout', function () {
  if (pendingTaskWindow) {
    setTimeout(function () {
      if (pendingTaskWindow && !floatEditing()) {
        renderTaskWindow();
      }
    }, 0);
  }
});
document.addEventListener(
  'keydown',
  function (e) {
    if (e.key === 'Escape' && $('fl-back')) {
      e.preventDefault();
      e.stopPropagation();
      closeTaskWindow();
    }
  },
  true,
);
function createCard(i, fl) {
  var c = el('div', 'card item' + (OPEN_STATUSES[i.status] ? '' : ' is-done'));
  c.dataset.sev = i.sev || 4;
  c.dataset.key = keyOf(i);
  c.dataset.id = i.id;
  if (i.id === lastNew) {
    c.classList.add('flash');
  }
  var tr = el('div', 'title-row');
  var t = el('div', 't');
  var kl = el('div', 'row tight');
  kl.appendChild(el('span', 'key', keyOf(i)));
  kl.appendChild(el('span', 'pill t-' + i.type, TYPE_LABELS[i.type] || i.type));
  if (query && releaseIdOf(i) !== selectedRelease) {
    kl.appendChild(el('span', 'pill', releaseName(releaseIdOf(i))));
  }
  t.appendChild(kl);
  var h3 = el('h3', 'ttl', i.title || '');
  h3.title = i.title || '';
  h3.dir = 'auto';
  t.appendChild(h3);
  tr.appendChild(t);
  var state = STATUS_LABELS[i.status] || i.status;
  if (i.archived) {
    state = T('card.archived');
  } else if (i.type === 'request' && i.answer && i.status === 'new') {
    state = T('req.answered');
  }
  tr.appendChild(el('span', 'pill st-' + i.status, state));
  c.appendChild(tr);
  var m = el('div', 'row tight small');
  if (i.type !== 'request') {
    m.appendChild(el('span', 'pill sev' + (i.sev || 4), SEVERITY_LABELS[i.sev] || ''));
  }
  if (i.owner && i.owner !== 'none') {
    var op0 = el('span', 'pill', OWNER_LABELS[i.owner]);
    op0.title = T('field.owner');
    m.appendChild(op0);
  }
  var opn = openedBy(i);
  if (opn) {
    var op1 = el('span', 'pill opener', T('card.opened_by', { name: opn }));
    op1.title = T('card.opened_tip');
    m.appendChild(op1);
  }
  var blk = joinKeys(blockersOf(i));
  if (blk) {
    m.appendChild(el('span', 'pill blk', T('card.blocked', { keys: blk })));
  }
  var brc = branchChip(i);
  if (brc) {
    m.appendChild(brc);
  }
  if (i.pkg && i.pkg !== 'general') {
    m.appendChild(el('span', 'pill', PACKAGE_LABELS[i.pkg]));
  }
  labelsOf(i).forEach(function (l) {
    m.appendChild(el('span', 'pill lbl', l));
  });
  if ((i.reporters || 1) > 1) {
    m.appendChild(el('span', 'pill', T('count.reports', { n: i.reporters })));
  }
  if (i.due) {
    m.appendChild(
      el(
        'span',
        'pill' + (isOverdue(i) ? ' late' : ''),
        (isOverdue(i) ? T('card.overdue') + ' · ' : T('card.due') + ' ') + formatDate(i.due),
      ),
    );
  }
  if ((i.files || []).length) {
    m.appendChild(el('span', 'pill', T('count.files', { n: i.files.length })));
  }
  c.appendChild(m);
  if (i.type === 'request' && i.answer) {
    var ans = el('div', 'answer' + (String(i.answer).length > 300 ? ' clamp' : ''));
    ans.textContent = i.answer;
    c.appendChild(ans);
    if (String(i.answer).length > 300) {
      var more = el('button', 'link', T('card.show_all'));
      onClick(more, function () {
        ans.classList.toggle('clamp');
        more.textContent = ans.classList.contains('clamp') ? T('card.show_all') : T('card.show_short');
      });
      c.appendChild(more);
    }
  }
  var d = document.createElement('details');
  if (fl) {
    d.open = true;
    c.classList.add('fl-card');
    d.addEventListener('toggle', function () {
      if (!d.open) {
        d.open = true;
      }
    });
  } else {
    if (openDetails[i.id]) {
      d.open = true;
      c.classList.add('is-open');
    }
    d.addEventListener('toggle', function () {
      openDetails[i.id] = d.open;
      c.classList.toggle('is-open', d.open);
      if (d.open) {
        closeOtherCards(i.id);
      }
    });
    var fo = el('button', 'fl-open', '⤢');
    fo.title = T('card.float');
    fo.setAttribute('aria-label', T('card.float_label', { key: keyOf(i) }));
    onClick(fo, function (e) {
      e.stopPropagation();
      openTaskWindow(i);
    });
    tr.appendChild(fo);
  }
  if (!fl) {
    tr.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('button,a,input,select,textarea,label')) {
        return;
      }
      fill();
      d.open = !d.open;
      if (d.open) {
        var sm = d.querySelector('summary');
        if (sm) {
          sm.focus({ preventScroll: true });
        }
      }
    });
  }
  tr.classList.add('ttl-toggle');
  tr.title = T('card.toggle_tip');
  var smy = el('summary', 'small', T('card.details'));
  onClick(smy, fill);
  d.addEventListener('toggle', fill);
  d.appendChild(smy);
  if (d.open) {
    fill();
  }
  c.appendChild(d);
  return c;
  /* the fields of a card are made when it opens: with hundreds of closed cards they were most of the page, and the browser measured them all again and again */
  function fill() {
    if (d.childNodes.length > 1) {
      return;
    }
    d.appendChild(cardInfo(i));
    var g = el('div', 'grid');
    g.style.marginTop = '8px';
    var mk = function (lbl, map, val, key) {
      var l = document.createElement('label');
      var id = 'e-' + key + '-' + i.id;
      l.htmlFor = id;
      l.textContent = lbl;
      var se = document.createElement('select');
      se.id = id;
      fillSelect(se, map, val);
      se.addEventListener('change', function () {
        var o = {};
        o[key] = se.value;
        if (key === 'sev') {
          o[key] = Number(se.value);
        } else if (key === 'release' && se.value === NO_RELEASE) {
          o[key] = '';
        }
        updateDoc('items', i.id, o);
      });
      l.appendChild(se);
      g.appendChild(l);
    };
    mk(T('field.status'), STATUS_LABELS, i.status, 'status');
    mk(T('field.type'), TYPE_LABELS, i.type, 'type');
    mk(T('field.release'), releaseChoices(i.release), releaseIdOf(i), 'release');
    mk(T('field.sev'), SEVERITY_LABELS, i.sev, 'sev');
    mk(T('field.owner'), OWNER_LABELS, i.owner || 'none', 'owner');
    var dl2 = document.createElement('label');
    dl2.htmlFor = 'e-due-' + i.id;
    dl2.textContent = T('field.due');
    dl2.appendChild(
      dateField('e-due-' + i.id, i.due, function (v) {
        updateDoc('items', i.id, { due: v });
        toast(T('card.due_set', { key: keyOf(i), date: v ? formatDate(v) : T('common.removed') }));
      }),
    );
    g.appendChild(dl2);
    var rl = document.createElement('label');
    rl.htmlFor = 'e-rep-' + i.id;
    rl.textContent = T('field.reporters');
    var ri = document.createElement('input');
    ri.type = 'number';
    ri.min = '1';
    ri.id = 'e-rep-' + i.id;
    ri.value = i.reporters || 1;
    ri.addEventListener('change', function () {
      updateDoc('items', i.id, { reporters: Math.max(1, Number(ri.value) || 1) });
    });
    rl.appendChild(ri);
    g.appendChild(rl);
    var ll = document.createElement('label');
    ll.htmlFor = 'e-lbl-' + i.id;
    ll.textContent = T('field.labels');
    var li = document.createElement('input');
    li.type = 'text';
    li.id = 'e-lbl-' + i.id;
    li.value = labelsOf(i).join(', ');
    li.addEventListener('change', function () {
      saveLabels(
        i,
        li.value
          .split(',')
          .map(function (s) {
            return s.trim();
          })
          .filter(Boolean),
      );
    });
    ll.appendChild(li);
    g.appendChild(ll);
    var bl = document.createElement('label');
    bl.htmlFor = 'e-br-' + i.id;
    bl.textContent = T('card.branch');
    var bi = document.createElement('input');
    bi.type = 'text';
    bi.id = 'e-br-' + i.id;
    bi.dir = 'ltr';
    bi.placeholder = T('hint.branch_example');
    bi.value = i.branch || '';
    bi.addEventListener('change', function () {
      var v = bi.value.trim().replace(/\s+/g, ' ');
      if (v !== (i.branch || '')) {
        updateDoc('items', i.id, { branch: v });
      }
    });
    bl.appendChild(bi);
    g.appendChild(bl);
    g.appendChild(blockField(i));
    d.appendChild(g);
    var tl = textField(i, 'title', 'e-title-' + i.id, T('field.title'));
    tl.style.marginTop = '8px';
    d.appendChild(tl);
    d.appendChild(textField(i, 'desc', 'e-desc-' + i.id, T('field.desc')));
    if (i.type === 'request') {
      d.appendChild(
        textField(i, 'answer', 'e-ans-' + i.id, T('field.answer'), T('action.answer_edited'), function () {
          return { answeredAt: nowIso(), answeredBy: viewerName() };
        }),
      );
    }
    d.appendChild(textField(i, 'note', 'e-note-' + i.id, T('field.notes'), T('action.note_added')));
    var r = el('div', 'row acts');
    r.style.marginTop = '10px';
    var cls = el('button', 'card-close', '✕ ' + T('card.close'));
    cls.setAttribute('aria-label', T('card.close_label', { key: keyOf(i) }));
    onClick(cls, function () {
      if (fl) {
        closeTaskWindow();
        return;
      }
      d.open = false;
      var sm = d.querySelector('summary');
      if (sm) {
        sm.focus({ preventScroll: true });
      }
    });
    if (i.type === 'request' && i.answer) {
      var cv = el('button', 'primary', T('card.task_from_answer'));
      onClick(cv, async function () {
        if (!canWrite || !db) {
          toast(T('msg.no_permission'));
          return;
        }
        var n = await createItem(
          {
            type: 'task',
            title: T('card.from', { key: keyOf(i), title: i.title || '' }),
            desc: i.answer,
            release: i.release || '',
            owner: CONFIG.defaultOwner,
          },
          T('action.from_answer'),
        );
        refresh();
        scheduleMirror();
        toast(T('card.created', { key: keyOf(n) }));
      });
      r.appendChild(cv);
    }
    r.appendChild(cls);
    r.appendChild(
      uploadButton(T('form.attach'), function (up) {
        addFiles(i, up);
      }),
    );
    var ab = el('button', null, i.archived ? T('card.restore') : T('card.archive'));
    onClick(ab, async function () {
      if (
        !i.archived &&
        !(await confirmBox({
          title: T('card.archive_title', { key: keyOf(i) }),
          text: T('card.archive_text', { title: i.title || '' }),
          ok: T('common.archive_yes'),
          danger: true,
        }))
      ) {
        return;
      }
      updateDoc('items', i.id, { archived: !i.archived }, i.archived ? T('action.restored') : T('action.archived'));
    });
    r.appendChild(ab);
    var del = el('button', 'danger', T('common.delete'));
    var conf = el('span', 'row confirm');
    conf.hidden = true;
    conf.appendChild(el('span', 'small', T('card.delete_title', { key: keyOf(i) })));
    var yes = el('button', 'danger solid', T('common.delete_yes'));
    onClick(yes, function () {
      removeItem(i);
    });
    var no = el('button', null, T('common.cancel'));
    onClick(no, function () {
      conf.hidden = true;
      del.hidden = false;
    });
    conf.appendChild(yes);
    conf.appendChild(no);
    onClick(del, function () {
      del.hidden = true;
      conf.hidden = false;
    });
    r.appendChild(del);
    r.appendChild(conf);
    d.appendChild(r);
    var hist = logs
      .filter(function (e) {
        return e.itemId === i.id;
      })
      .sort(function (a, b) {
        return String(b.at).localeCompare(String(a.at));
      })
      .slice(0, 12);
    if (hist.length) {
      var hb = el('div', 'hist');
      hb.appendChild(el('b', 'small', T('card.history')));
      hist.forEach(function (e) {
        hb.appendChild(
          el(
            'p',
            'small muted',
            formatTime(e.at) + ' · ' + authorOf(e) + ' · ' + e.action + (e.details ? ' · ' + e.details : ''),
          ),
        );
      });
      d.appendChild(hb);
    }
  }
}

function closeOtherCards(keep) {
  Object.keys(openDetails).forEach(function (k) {
    if (k !== keep) {
      openDetails[k] = false;
    }
  });
  Array.prototype.forEach.call(document.querySelectorAll('#items .card.item>details[open]'), function (dd) {
    var cc = dd.parentNode;
    if (cc && cc.dataset.id !== keep) {
      dd.open = false;
    }
  });
}
function openCardDetails() {
  return document.querySelector('#items .card.item>details[open]');
}
document.addEventListener(
  'click',
  function (e) {
    var t = e.target;
    if (!t || !document.contains(t)) {
      return;
    }
    var od = openCardDetails();
    if (!od) {
      return;
    }
    if (od.parentNode.contains(t)) {
      return;
    }
    if (t.closest && t.closest('#vb-menu,#pp-menu,.pp-back,.cf-back,#toast,#fl-back,#lb-back')) {
      return;
    }
    closeOtherCards(null);
  },
  true,
);
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape' || e.defaultPrevented) {
    return;
  }
  if ($('vb-menu') || $('pp-menu') || $('pp-form')) {
    return;
  }
  var od = openCardDetails();
  if (!od) {
    return;
  }
  var ae = document.activeElement;
  if (ae && ae.tagName === 'SELECT') {
    return;
  }
  od.open = false;
  var sm = od.querySelector('summary');
  if (sm) {
    sm.focus({ preventScroll: true });
  }
});
var sortableLoaded = false;
/* only the exact file that was checked may run: a changed one is refused by the browser */
function loadScript(src, sum) {
  return new Promise(function (res, rej) {
    var s = document.createElement('script');
    s.integrity = 'sha512-' + sum;
    s.crossOrigin = 'anonymous';
    s.referrerPolicy = 'no-referrer';
    s.src = src;
    s.onload = res;
    s.onerror = function () {
      rej(new Error('load ' + src));
    };
    document.head.appendChild(s);
  });
}
var sortables = [];
var dragging = false;
var lastViewKey = '';
var STATUS_OF_COLUMN = { todo: 'new', doing: 'doing', review: 'fixed', done: 'closed' };
function removeSortables() {
  sortables.forEach(function (s) {
    try {
      s.destroy();
    } catch (e) {}
  });
  sortables = [];
}
function renderCounts() {
  var tn = $('tab-tasks-n');
  var sn = $('tab-side-n');
  var ti = $('tt-items-n');
  var nIt = document.querySelectorAll('#items .item').length;
  var nW = document.querySelectorAll('#inbox .ask').length;
  if (tn) {
    tn.textContent = '(' + (nIt + nW) + ')';
  }
  if (ti) {
    ti.textContent = nIt;
  }
  if (sn) {
    sn.textContent = '';
  }
}
/* a render replaces the cards; whoever is reading or tabbing through them stays where they were */
function keepPlace(box) {
  var k = [viewKey(), sortBy].join('|');
  var st = { same: k === lastViewKey, cols: {}, left: 0, pane: 0, f: null };
  lastViewKey = k;
  Array.prototype.forEach.call(box.querySelectorAll('.col-b'), function (b) {
    st.cols[b.dataset.col] = b.scrollTop;
  });
  var bd = box.querySelector('.board');
  var pn = $('pane-tasks');
  var a = document.activeElement;
  if (bd) {
    st.left = bd.scrollLeft;
  }
  if (pn) {
    st.pane = pn.scrollTop;
  }
  if (a && box.contains(a) && a.closest) {
    var c = a.closest('[data-id]');
    if (c) {
      var sel = '';
      if (a.tagName === 'SUMMARY') {
        sel = 'summary';
      } else if (a.classList.length) {
        sel = '.' + a.classList[0];
      }
      st.f = { id: c.dataset.id, sel: sel };
    }
  }
  return st;
}
function restorePlace(box, st) {
  if (st.same) {
    Array.prototype.forEach.call(box.querySelectorAll('.col-b'), function (b) {
      if (st.cols[b.dataset.col]) {
        b.scrollTop = st.cols[b.dataset.col];
      }
    });
    var bd = box.querySelector('.board');
    var pn = $('pane-tasks');
    if (bd && st.left) {
      bd.scrollLeft = st.left;
    }
    if (pn && pn.scrollTop !== st.pane) {
      pn.scrollTop = st.pane;
    }
  }
  if (st.f && st.f.sel) {
    var c = box.querySelector('[data-id="' + st.f.id + '"]');
    var t = c && c.querySelector(st.f.sel);
    if (t) {
      t.focus({ preventScroll: true });
    }
  }
}
