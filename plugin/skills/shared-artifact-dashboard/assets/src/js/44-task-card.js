/* A task on the board: its card, its details, removing it. */
async function removeItem(i) {
  if (!canWrite || !db) {
    toast(T('msg.no_permission'));
    return;
  }
  markDeleted(i.id);
  refresh();
  try {
    await db.collection('items').doc(i.id).delete();
    logEvent(T('action.deleted'), 'items', i, '');
    scheduleMirror();
    toast(T('msg.deleted', { key: keyOf(i) }), 5000);
  } catch (e) {
    unmarkDeleted('items', i.id);
    refresh();
    toast(T('msg.delete_failed', { key: keyOf(i) }), 6000);
  }
}
/* expanded card: the item's fields as bold-labelled sub-sections; an empty field shows nothing, not even its label */
function cardInfo(i) {
  var box = el('div', 'cinfo');
  var has = function (v) {
    return v != null && String(v).trim() !== '';
  };
  var block = function (label, text, cls) {
    if (!has(text)) {
      return;
    }
    var s = el('section', 'ci-sec ' + (cls || ''));
    s.appendChild(el('h4', 'ci-h', label));
    s.appendChild(bidiP('ci-b', String(text).trim()));
    box.appendChild(s);
  };
  block(T('field.desc'), i.desc, 'ci-desc');
  var pairs = [
    [T('field.screen'), i.screen],
    [T('field.device'), i.device],
    [T('files.kind'), i.where, 'ltr'],
    [T('field.source'), (i.source && i.source !== 'other' && SOURCE_LABELS[i.source]) || ''],
  ].filter(function (p) {
    return has(p[1]);
  });
  if (pairs.length) {
    var g = el('dl', 'ci-grid');
    pairs.forEach(function (p) {
      g.appendChild(el('dt', 'ci-h', p[0]));
      var dd = el('dd', 'ci-v', String(p[1]).trim());
      if (p[2]) {
        dd.dir = p[2];
      }
      g.appendChild(dd);
    });
    box.appendChild(g);
  }
  block(T('field.notes'), i.note, 'ci-note');
  if (i.files && i.files.length) {
    var fs = el('section', 'ci-sec ci-files ci-more');
    fs.appendChild(el('h4', 'ci-h', T('card.files_n', { n: i.files.length })));
    fs.appendChild(renderFiles(i.files));
    box.appendChild(fs);
  }
  var dates = [
    i.createdAt &&
      T('card.opened', {
        at: formatTime(i.createdAt),
        by: openedBy(i) ? ' ' + T('common.by', { name: openedBy(i) }) : '',
      }),
    i.updatedAt && T('card.updated', { at: formatTime(i.updatedAt) }),
    realName(i.answeredBy) && T('card.answered_by', { name: i.answeredBy }),
  ].filter(Boolean);
  if (dates.length) {
    var ds = el('section', 'ci-sec ci-dates ci-more');
    ds.appendChild(el('h4', 'ci-h', T('card.dates')));
    ds.appendChild(el('p', 'ci-b', dates.join(' · ')));
    box.appendChild(ds);
  }
  var UNF = window.__ciUnf || (window.__ciUnf = {});
  var tg = el('button', 'ci-tog');
  var setF = function (f) {
    box.classList.toggle('ci-folded', f);
    tg.textContent = f ? T('card.more') + ' ▾' : T('card.less') + ' ▴';
    tg.setAttribute('aria-expanded', f ? 'false' : 'true');
  };
  setF(!UNF[i.id]);
  var flip = function (e) {
    e.stopPropagation();
    var f = !box.classList.contains('ci-folded');
    UNF[i.id] = !f;
    setF(f);
  };
  onClick(tg, flip);
  box.insertBefore(tg, box.querySelector('.ci-note,.ci-more'));
  return box;
}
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
