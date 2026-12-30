/* ---------- rendering ---------- */
function numberItems() {
  var max = 0;
  items.forEach(function (i) {
    if (i.num > max) {
      max = i.num;
    }
  });
  items
    .filter(function (i) {
      return !i.num;
    })
    .sort(function (a, b) {
      return String(a.createdAt).localeCompare(String(b.createdAt));
    })
    .forEach(function (i) {
      i._n = ++max;
    });
  var seen = {};
  items
    .slice()
    .sort(function (a, b) {
      return String(a.createdAt).localeCompare(String(b.createdAt)) || String(a.id).localeCompare(String(b.id));
    })
    .forEach(function (i) {
      var n = i.num || i._n;
      seen[n] = (seen[n] || 0) + 1;
      i._dup = seen[n] > 1 ? seen[n] : 0;
    });
}
function keyOf(i) {
  return symbolOf(projectIdOf(i)) + '-' + (i.num || i._n || '?') + (i._dup ? '-' + i._dup : '');
}
function isOverdue(i) {
  return i.due && OPEN_STATUSES[i.status] && !i.archived && i.due < today();
}
function isAnswered(i) {
  return i.type === 'request' && !!(i.answer && String(i.answer).trim()) && !i.archived;
}
function isWaiting(i) {
  return (
    i.type === 'request' &&
    !(i.answer && String(i.answer).trim()) &&
    !i.archived &&
    i.status !== 'closed' &&
    i.status !== 'wont'
  );
}

function renderHeader() {
  var a = activeRelease();
  var l = releasedRelease();
  var v = $('vline');
  v.textContent = '';
  v.appendChild(el('span', 'vchip dev', T('rel.in_dev', { name: a ? a.name : '-' })));
  v.appendChild(el('span', 'vchip pub', T('rel.live', { name: l ? l.name : '-' })));
  var P = currentProject();
  var h1 = document.querySelector('.ovr-top h1');
  if (h1) {
    h1.textContent = T('board.title', { name: P.name });
    h1.title = h1.textContent;
  }
  var lg = document.querySelector('.ovr-top .logo');
  if (lg) {
    var src = iconOf(P);
    if (lg.getAttribute('src') !== src) {
      lg.setAttribute('src', src);
    }
    lg.alt = P.name;
  }
  var at = $('agent-text');
  if (at) {
    at.textContent = agentText();
  }
  var adb = $('agent-db-text');
  if (adb) {
    adb.textContent = agentDbText();
  }
  renderProjectButton();
}
function progressOf(rid) {
  var its = itemsOf(rid).filter(function (i) {
    return !i.archived;
  });
  var done = its.filter(function (i) {
    return i.status === 'closed' || i.status === 'wont';
  }).length;
  return { done: done, total: its.length };
}
var newRel = null;
var mgrOpenId = '';
/* room between the edge of the window and the start (or end) of a button, for a panel placed with inset-inline */
function distanceFromSide(rc, end) {
  return !end !== RTL ? rc.left : innerWidth - rc.right;
}
/* a panel opens under its button, or above it when there is no room (in the editor look the version is at the bottom) */
function moveWithArrows(m, e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    var bs = Array.prototype.slice.call(m.querySelectorAll('button'));
    var k = bs.indexOf(document.activeElement);
    k = (k + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length;
    bs[k].focus();
  }
}
function placePanel(p, rc) {
  var h = p.offsetHeight;
  p.style.top = Math.round(rc.bottom + h + 8 < innerHeight ? rc.bottom + 4 : Math.max(8, rc.top - h - 4)) + 'px';
}
function placeReleaseManager() {
  var d = document.querySelector('#relpanel details.mgr[open]');
  var g = document.querySelector('#relpanel .mgr-btn');
  if (!d) {
    return;
  }
  if (!g) {
    d.open = false;
    return;
  }
  var rc = g.getBoundingClientRect();
  placePanel(d, rc);
  d.style.insetInlineStart =
    Math.max(8, Math.min(Math.round(distanceFromSide(rc) - 140), innerWidth - d.offsetWidth - 8)) + 'px';
}
function closeReleaseManager() {
  var d = document.querySelector('#relpanel details.mgr[open]');
  if (d) {
    d.open = false;
  }
}
function closeNewRelease() {
  newRel = null;
  var np = $('nr-pop');
  if (np) {
    np.remove();
  }
  var ab = document.querySelector('#relpanel .vb-add');
  if (ab) {
    ab.focus();
  }
}
function placeNewRelease() {
  var np = $('nr-pop');
  if (!np) {
    return;
  }
  var a = document.querySelector('#relpanel .vb-add') || document.querySelector('#relpanel .vb-pick');
  if (!a) {
    return;
  }
  var rc = a.getBoundingClientRect();
  placePanel(np, rc);
  np.style.insetInlineStart =
    Math.max(8, Math.min(Math.round(distanceFromSide(rc) - 120), innerWidth - np.offsetWidth - 8)) + 'px';
}
function showNewRelease() {
  closeReleaseManager();
  var p = $('nr-pop');
  if (!p) {
    p = el('div', 'nr-pop');
    p.id = 'nr-pop';
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', T('rel.new'));
    document.body.appendChild(p);
  }
  p.textContent = '';
  var last = sortedReleases().slice(-1)[0];
  if (!newRel) {
    newRel = { name: nextName(last && last.name), tpl: true };
  }
  p.appendChild(el('h3', null, T('rel.new')));
  var g = el('div', 'row');
  var l1 = document.createElement('label');
  l1.htmlFor = 'nr-name';
  l1.textContent = T('field.name');
  var nm = document.createElement('input');
  nm.type = 'text';
  nm.id = 'nr-name';
  nm.value = newRel.name;
  nm.style.width = '7em';
  nm.addEventListener('input', function () {
    if (newRel) {
      newRel.name = nm.value;
    }
  });
  l1.appendChild(nm);
  g.appendChild(l1);
  var l2 = document.createElement('label');
  l2.className = 'inline';
  var cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.id = 'nr-tpl';
  cb.checked = newRel.tpl;
  cb.addEventListener('change', function () {
    if (newRel) {
      newRel.tpl = cb.checked;
    }
  });
  l2.htmlFor = 'nr-tpl';
  l2.appendChild(cb);
  l2.appendChild(document.createTextNode(T('rel.add_template')));
  g.appendChild(l2);
  p.appendChild(g);
  var r = el('div', 'row');
  var ok = el('button', 'primary', T('common.create'));
  onClick(ok, async function () {
    if (!canWrite || !db) {
      toast(T('msg.no_permission'));
      return;
    }
    if (ok.disabled) {
      return;
    }
    ok.disabled = true;
    ok.textContent = T('common.creating');
    var nmv = nm.value;
    var tpv = cb.checked;
    newRel = null;
    try {
      await createRelease(nmv, tpv);
    } finally {
      ok.disabled = false;
      ok.textContent = T('common.create');
      var np = $('nr-pop');
      if (np) {
        np.remove();
      }
    }
  });
  var cn = el('button', null, T('common.cancel'));
  onClick(cn, closeNewRelease);
  r.appendChild(ok);
  r.appendChild(cn);
  p.appendChild(r);
  placeNewRelease();
  setTimeout(function () {
    try {
      nm.focus();
      nm.select();
    } catch (e) {}
  }, 0);
}
function createReleaseButton(label) {
  var b = el('button', 'vb-name vb-pick', label + ' ▾');
  b.title = T('rel.pick_tip');
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-expanded', 'false');
  onClick(b, function (e) {
    e.stopPropagation();
    toggleReleaseMenu(b);
  });
  return b;
}
function createAddReleaseButton() {
  var b = el('button', 'vb-ico vb-add', '+');
  b.title = T('rel.new');
  b.setAttribute('aria-label', T('rel.new'));
  onClick(b, function () {
    closeReleaseMenu();
    showNewRelease();
  });
  return b;
}
function closeReleaseMenu() {
  var m = $('vb-menu');
  if (m) {
    m.remove();
  }
  Array.prototype.forEach.call(document.querySelectorAll('.vb-pick'), function (b) {
    b.setAttribute('aria-expanded', 'false');
  });
}
function toggleReleaseMenu(btn, keepFocus) {
  if ($('vb-menu')) {
    closeReleaseMenu();
    return;
  }
  var m = el('div', 'vb-menu');
  m.id = 'vb-menu';
  m.setAttribute('role', 'menu');
  m.setAttribute('aria-label', T('rel.all'));
  sortedReleases()
    .filter(function (r) {
      return r.status !== 'archived';
    })
    .concat([{ id: NO_RELEASE, name: T('rel.none'), status: '' }])
    .forEach(function (r) {
      var pr = progressOf(r.id);
      var b = el('button', 'rel' + (selectedRelease === r.id ? ' on' : '') + (r.status ? ' ' + r.status : ''));
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', selectedRelease === r.id ? 'true' : 'false');
      b.appendChild(el('b', null, r.id === NO_RELEASE ? T('rel.none') : r.name));
      b.appendChild(
        el(
          'span',
          'rs',
          r.id === NO_RELEASE
            ? T('rel.items', { n: pr.total })
            : RELEASE_STATUS_LABELS[r.status] + ' · ' + pr.done + '/' + pr.total,
        ),
      );
      var bar = el('span', 'rbar');
      var f = el('i');
      f.style.width = (pr.total ? Math.round((100 * pr.done) / pr.total) : 0) + '%';
      bar.appendChild(f);
      b.appendChild(bar);
      onClick(b, function () {
        closeReleaseMenu();
        newRel = null;
        selectedRelease = r.id;
        renderAll();
      });
      m.appendChild(b);
    });
  var arcs = sortedReleases().filter(function (r) {
    return r.status === 'archived';
  });
  if (arcs.length) {
    m.appendChild(el('div', 'vb-sec', T('rel.archived_head')));
    arcs.forEach(function (r) {
      var pr = progressOf(r.id);
      var b = el('button', 'rel archived' + (selectedRelease === r.id ? ' on' : ''));
      b.setAttribute('role', 'menuitemradio');
      b.setAttribute('aria-checked', selectedRelease === r.id ? 'true' : 'false');
      b.appendChild(el('b', null, r.name));
      b.appendChild(el('span', 'rs', T('rel.archived_progress', { done: pr.done, total: pr.total })));
      onClick(b, function () {
        closeReleaseMenu();
        newRel = null;
        selectedRelease = r.id;
        renderAll();
      });
      m.appendChild(b);
      var rb = el('button', 'rel restore', '↩ ' + T('rel.bring_back', { name: r.name }));
      rb.setAttribute('role', 'menuitem');
      onClick(rb, function () {
        closeReleaseMenu();
        selectedRelease = r.id;
        archiveRelease(r, false);
      });
      m.appendChild(rb);
    });
  }
  var ad = el('button', 'rel add', T('rel.add'));
  ad.setAttribute('role', 'menuitem');
  onClick(ad, function () {
    closeReleaseMenu();
    showNewRelease();
  });
  m.appendChild(ad);
  document.body.appendChild(m);
  placeReleaseMenu();
  btn.setAttribute('aria-expanded', 'true');
  if (!keepFocus) {
    var first = m.querySelector('.rel.on') || m.firstChild;
    if (first) {
      first.focus();
    }
  }
}
document.addEventListener('click', function (e) {
  var md = document.querySelector('#relpanel details.mgr[open]');
  if (md && !md.contains(e.target) && !(e.target.closest && e.target.closest('.mgr-btn,.vb-del'))) {
    md.open = false;
  }
  var np = $('nr-pop');
  if (np && !np.contains(e.target) && !(e.target.closest && e.target.closest('.vb-add,.rel.add'))) {
    closeNewRelease();
  }
});
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') {
    return;
  }
  var md = document.querySelector('#relpanel details.mgr[open]');
  if (md) {
    md.open = false;
    var gb = document.querySelector('#relpanel .mgr-btn');
    if (gb) {
      gb.focus();
    }
  }
  if ($('nr-pop')) {
    closeNewRelease();
  }
});
window.addEventListener('resize', function () {
  placeReleaseManager();
  placeNewRelease();
});
document.addEventListener('click', function (e) {
  var m = $('vb-menu');
  if (m && !m.contains(e.target) && !(e.target.closest && e.target.closest('.vb-pick'))) {
    closeReleaseMenu();
  }
});
document.addEventListener('keydown', function (e) {
  var m = $('vb-menu');
  if (!m) {
    return;
  }
  if (e.key === 'Escape') {
    closeReleaseMenu();
    var pk = document.querySelector('.vb-pick');
    if (pk) {
      pk.focus();
    }
    return;
  }
  moveWithArrows(m, e);
});
function placeReleaseMenu() {
  var m = $('vb-menu');
  var pk = document.querySelector('#relpanel .vb-pick');
  if (!m) {
    return;
  }
  if (!pk) {
    closeReleaseMenu();
    return;
  }
  var rc = pk.getBoundingClientRect();
  placePanel(m, rc);
  m.style.insetInlineStart = Math.max(8, Math.round(distanceFromSide(rc))) + 'px';
}
window.addEventListener('resize', placeReleaseMenu);
function renderReleasePanel() {
  var reopen = !!$('vb-menu');
  drawReleasePanel();
  setTimeout(placeReleaseManager, 0);
  if (reopen && !$('vb-menu')) {
    var pk = document.querySelector('#relpanel .vb-pick');
    if (pk) {
      toggleReleaseMenu(pk, true);
    }
  }
}
function drawReleasePanel() {
  if (isTypingIn('relpanel')) {
    pendingPanel.relpanel = true;
    return;
  }
  pendingPanel.relpanel = false;
  var p = $('relpanel');
  p.textContent = '';
  closeReleaseMenu();
  if (newRel && !$('nr-pop')) {
    setTimeout(showNewRelease, 0);
  }
  if (selectedRelease === NO_RELEASE) {
    var nt = el('div', 'title-row verbar st-none');
    nt.appendChild(createReleaseButton(T('rel.none')));
    nt.appendChild(
      el(
        'span',
        'vb-f',
        T('rel.none_note', {
          n: itemsOf(NO_RELEASE).filter(function (i) {
            return !i.archived;
          }).length,
          norel_ex: T('hint.no_release_example'),
        }),
      ),
    );
    nt.appendChild(createAddReleaseButton());
    p.appendChild(nt);
    return;
  }
  var r = releases.filter(function (x) {
    return x.id === selectedRelease;
  })[0];
  if (!r) {
    return;
  }
  var pr = progressOf(r.id);
  var its = itemsOf(r.id).filter(function (i) {
    return !i.archived;
  });
  var pct = pr.total ? Math.round((100 * pr.done) / pr.total) : 0;
  var top = el('div', 'title-row verbar st-' + r.status);
  top.style.setProperty('--p', pct + '%');
  top.setAttribute('role', 'group');
  top.setAttribute(
    'aria-label',
    T('rel.summary', {
      name: r.name,
      status: RELEASE_STATUS_LABELS[r.status],
      done: pr.done,
      total: pr.total,
      percent: pct,
    }),
  );
  top.appendChild(createReleaseButton(T('rel.name', { name: r.name })));
  top.appendChild(el('span', 'vb-st', RELEASE_STATUS_LABELS[r.status]));
  if (r.targetDate) {
    top.appendChild(el('span', 'vb-f', T('rel.due', { date: formatDate(r.targetDate) })));
  }
  if (r.releasedAt) {
    top.appendChild(el('span', 'vb-f', T('rel.released_on', { date: formatDate(r.releasedAt) })));
  }
  if (r.build) {
    top.appendChild(el('span', 'vb-f', T('rel.build', { build: r.build })));
  }
  top.appendChild(el('span', 'vb-f vb-prog', T('rel.progress', { done: pr.done, total: pr.total })));
  top.appendChild(el('b', 'vb-pct', pct + '%'));
  top.title = T('rel.progress_label', { name: r.name, done: pr.done, total: pr.total, percent: pct });
  var mgb = el('button', 'vb-ico mgr-btn');
  mgb.title = T('rel.manage_tip', { name: r.name });
  mgb.appendChild(document.createTextNode('⚙'));
  mgb.appendChild(el('span', 'sr', ' ' + T('rel.manage', { name: r.name })));
  mgb.setAttribute('aria-expanded', 'false');
  onClick(mgb, function () {
    closeReleaseMenu();
    d.open = !d.open;
    mgb.setAttribute('aria-expanded', d.open ? 'true' : 'false');
  });
  top.appendChild(mgb);
  top.appendChild(createAddReleaseButton());
  var isArc = r.status === 'archived';
  var arb = el('button', 'vb-ico vb-arc');
  arb.title = isArc ? T('rel.bring_back_label', { name: r.name }) : T('rel.archive_label', { name: r.name });
  arb.setAttribute('aria-label', arb.title);
  arb.innerHTML = ICON_ARC;
  if (isArc) {
    arb.classList.add('on');
  }
  onClick(arb, function () {
    closeReleaseMenu();
    archiveRelease(r, !isArc);
  });
  top.appendChild(arb);
  var dlb = el('button', 'vb-ico vb-del');
  dlb.title = T('rel.delete_tip', { name: r.name });
  dlb.setAttribute('aria-label', T('rel.delete_label', { name: r.name }));
  dlb.innerHTML = ICON_DEL;
  onClick(dlb, function () {
    closeReleaseMenu();
    d.open = true;
    mgb.setAttribute('aria-expanded', 'true');
    delb.click();
    try {
      dc.scrollIntoView({ block: 'nearest' });
    } catch (e) {}
  });
  top.appendChild(dlb);
  p.appendChild(top);
  var d = document.createElement('details');
  d.className = 'mgr';
  if (mgrOpenId === r.id) {
    d.open = true;
  }
  d.addEventListener('toggle', function () {
    mgrOpenId = d.open ? r.id : '';
    var gb = document.querySelector('#relpanel .mgr-btn');
    if (gb) {
      gb.setAttribute('aria-expanded', d.open ? 'true' : 'false');
    }
    if (d.open) {
      d.setAttribute('role', 'dialog');
      d.setAttribute('aria-label', T('rel.manage', { name: r.name }));
      setTimeout(function () {
        var f = d.querySelector('input,select');
        if (f && !d.contains(document.activeElement)) {
          f.focus({ preventScroll: true });
        }
      }, 0);
      placeReleaseManager();
      var x = d.querySelector('.mgr-x');
      if (!x) {
        x = el('button', 'mgr-x', '✕');
        x.setAttribute('aria-label', T('rel.manage_close'));
        onClick(x, function () {
          d.open = false;
          if (gb) {
            gb.focus();
          }
        });
        d.insertBefore(x, d.children[1] || null);
      }
    }
  });
  var sm = el('summary', 'mgr-sum', '⚙ ' + T('rel.manage', { name: r.name }));
  d.appendChild(sm);
  d.appendChild(el('b', 'mgr-h', T('rel.manage', { name: r.name })));
  var g = el('div', 'grid');
  g.style.marginTop = '8px';
  var l1 = document.createElement('label');
  l1.htmlFor = 'r-date';
  l1.textContent = T('field.due');
  l1.appendChild(
    dateField('r-date', r.targetDate, function (v) {
      updateDoc('releases', r.id, { targetDate: v });
      toast(T('rel.due_set', { name: r.name, date: v ? formatDate(v) : T('common.removed') }));
    }),
  );
  g.appendChild(l1);
  var l2 = document.createElement('label');
  l2.htmlFor = 'r-st';
  l2.textContent = T('rel.state');
  var se = document.createElement('select');
  se.id = 'r-st';
  fillSelect(se, RELEASE_STATUS_LABELS, r.status);
  se.addEventListener('change', async function () {
    var v = se.value;
    if (v === 'archived') {
      se.value = r.status;
      archiveRelease(r, true);
      return;
    }
    if (v === 'released') {
      if (
        await confirmBox({
          title: T('rel.release_title', { name: r.name }),
          text: T('rel.release_text'),
          ok: T('rel.release_yes'),
        })
      ) {
        releaseVersion(r);
      } else {
        se.value = r.status;
      }
      return;
    }
    updateDoc('releases', r.id, { status: v }, T('action.rel_state'));
  });
  l2.appendChild(se);
  g.appendChild(l2);
  d.appendChild(g);
  var acts = el('div', 'row');
  acts.style.marginTop = '8px';
  if (r.status === 'active' || r.status === 'planned') {
    var rb = el('button', 'primary', T('rel.release'));
    var conf = el('div', 'list confirm');
    conf.hidden = true;
    onClick(rb, function () {
      conf.textContent = '';
      var open = its.filter(function (i) {
        return OPEN_STATUSES[i.status];
      });
      var nxt = sortedReleases().filter(function (x) {
        return (x.order || 0) > (r.order || 0) && (x.status === 'planned' || x.status === 'active');
      })[0];
      conf.appendChild(el('p', 'small', open.length ? T('rel.open_left', { n: open.length }) : T('rel.all_done')));
      var row = el('div', 'row');
      if (open.length && nxt) {
        var m = el('button', 'primary', T('rel.release_move', { name: nxt.name }));
        onClick(m, function () {
          releaseVersion(r, nxt.id);
        });
        row.appendChild(m);
      }
      var k = el(
        'button',
        open.length && nxt ? null : 'primary',
        open.length ? T('rel.release_keep') : T('rel.release_do'),
      );
      onClick(k, function () {
        releaseVersion(r, null);
      });
      row.appendChild(k);
      var c = el('button', null, T('common.cancel'));
      onClick(c, function () {
        conf.hidden = true;
      });
      row.appendChild(c);
      if (open.length && !nxt) {
        conf.appendChild(el('p', 'small muted', T('rel.need_next')));
      }
      conf.appendChild(row);
      conf.hidden = false;
    });
    acts.appendChild(rb);
    d.appendChild(acts);
    d.appendChild(conf);
  }
  var wn = el('button', null, T('rel.notes_copy'));
  onClick(wn, function () {
    var done = its.filter(function (i) {
      return i.status === 'closed' && i.type !== 'request';
    });
    var txt = T('rel.notes', {
      name: r.name,
      list: done.length
        ? done
            .map(function (i) {
              return '- ' + i.title;
            })
            .join('\n')
        : T('rel.notes_empty'),
    });
    try {
      navigator.clipboard.writeText(txt).then(
        function () {
          toast(T('common.copied'));
        },
        function () {
          toast(txt);
        },
      );
    } catch (e) {
      toast(txt);
    }
  });
  acts.appendChild(wn);
  var allIts = items.filter(function (i) {
    return i.release === r.id;
  });
  var delb = el('button', 'danger', T('rel.delete'));
  var dc = el('div', 'list confirm');
  dc.hidden = true;
  onClick(delb, function () {
    dc.textContent = '';
    var row = el('div', 'row');
    dc.appendChild(
      el(
        'p',
        'small',
        allIts.length
          ? T('rel.delete_what', { name: r.name, n: allIts.length })
          : T('rel.delete_title', { name: r.name }),
      ),
    );
    if (allIts.length) {
      var mv = el('button', null, T('rel.delete_move'));
      onClick(mv, function () {
        deleteRelease(r, false);
      });
      row.appendChild(mv);
      var dl = el('button', 'danger solid', T('rel.delete_all', { n: allIts.length }));
      onClick(dl, function () {
        deleteRelease(r, true);
      });
      row.appendChild(dl);
    } else {
      var y = el('button', 'danger solid', T('common.delete_yes'));
      onClick(y, function () {
        deleteRelease(r, false);
      });
      row.appendChild(y);
    }
    var c2 = el('button', null, T('common.cancel'));
    onClick(c2, function () {
      dc.hidden = true;
    });
    row.appendChild(c2);
    dc.appendChild(row);
    dc.hidden = false;
  });
  acts.appendChild(delb);
  if (!acts.parentNode) {
    d.appendChild(acts);
  }
  d.appendChild(dc);
  p.appendChild(d);
}

function syncViewToggle() {
  var v = $('view');
  var p = $('pane-tasks');
  if (!v || !p) {
    return;
  }
  var off = (p.dataset.tt || 'items') !== 'items';
  v.classList.toggle('is-off', off);
  v.title = off ? T('view.only_tasks') : '';
  Array.prototype.forEach.call(v.querySelectorAll('button'), function (b) {
    b.disabled = off;
    if (off) {
      b.setAttribute('aria-disabled', 'true');
    } else {
      b.removeAttribute('aria-disabled');
    }
  });
}
function setTasksTab(t) {
  var p = $('pane-tasks');
  if (!p) {
    return;
  }
  p.dataset.tt = t;
  ['items', 'inbox', 'log', 'tools', 'diag', 'set'].forEach(function (k) {
    var b = $('tt-' + k);
    if (b) {
      b.setAttribute(k === 'set' ? 'aria-pressed' : 'aria-selected', k === t ? 'true' : 'false');
    }
  });
  p.scrollTop = 0;
  syncViewToggle();
}
function setTab(t) {
  var sh = $('shell');
  if (!sh) {
    return;
  }
  if (t !== 'side') {
    t = 'tasks';
  }
  sh.dataset.tab = t;
  ['side', 'tasks'].forEach(function (k) {
    var b = $('tab-' + k);
    if (b) {
      b.setAttribute('aria-pressed', k === t ? 'true' : 'false');
    }
  });
  saveSetting('tab', t);
}
function renderInbox() {
  if (isTypingIn('inbox')) {
    pendingPanel.inbox = true;
    return;
  }
  pendingPanel.inbox = false;
  var box = $('inbox');
  box.textContent = '';
  var inRel = function (i) {
    return releaseIdOf(i) === selectedRelease;
  };
  var w = items.filter(function (i) {
    return isWaiting(i) && inRel(i);
  });
  var d = items.filter(function (i) {
    return isAnswered(i) && inRel(i);
  });
  var mine = viewerKey();
  w.sort(function (a, b) {
    return (a.owner === mine ? 0 : 1) - (b.owner === mine ? 0 : 1) || a.num - b.num;
  });
  d.sort(function (a, b) {
    return (
      String(b.answeredAt || b.updatedAt || '').localeCompare(String(a.answeredAt || a.updatedAt || '')) ||
      b.num - a.num
    );
  });
  $('inbox-count').textContent = w.length ? T('count.requests', { n: w.length }) : '';
  var tin = $('tt-inbox-n');
  if (tin) {
    tin.textContent = w.length;
  }
  var sg = $('inbox-seg');
  sg.textContent = '';
  [
    ['wait', T('req.waiting_n', { n: w.length })],
    ['done', T('req.answered_n', { n: d.length })],
  ].forEach(function (q) {
    var bt = el('button', 'opt', q[1]);
    bt.dataset.seg = q[0];
    bt.setAttribute('aria-pressed', inboxSeg === q[0] ? 'true' : 'false');
    onClick(bt, function () {
      if (inboxSeg === q[0]) {
        return;
      }
      inboxSeg = q[0];
      saveSetting('inbox_seg', inboxSeg);
      renderInbox();
    });
    sg.appendChild(bt);
  });
  var list = inboxSeg === 'done' ? d : w;
  if (!list.length) {
    box.appendChild(el('div', 'empty', inboxSeg === 'done' ? T('req.none_answered') : T('req.none_waiting')));
  }
  list.forEach(function (i) {
    var done = inboxSeg === 'done';
    var c = el('div', 'card ask' + (done ? ' is-answered' : ''));
    c.dataset.id = i.id;
    var tr = el('div', 'title-row');
    var t = el('div', 't');
    t.appendChild(
      el(
        'span',
        'key',
        keyOf(i) + (i.owner && i.owner !== 'none' ? ' · ' + T('req.to', { name: OWNER_LABELS[i.owner] }) : ''),
      ),
    );
    var h = el('h3', null, '');
    var hb = el('button', 'ask-open', i.title || '');
    hb.title = T('req.open');
    onClick(hb, function () {
      openTaskWindow(i);
    });
    h.appendChild(hb);
    t.appendChild(h);
    tr.appendChild(t);
    var side = el('div', 'ask-side');
    side.appendChild(
      el('span', 'pill ' + (done ? 'answered' : 'waiting'), done ? T('req.answered') : T('req.waiting')),
    );
    var fo = el('button', 'fl-open', '⤢');
    fo.title = T('card.float');
    fo.setAttribute('aria-label', T('card.float_label', { key: keyOf(i) }));
    onClick(fo, function () {
      openTaskWindow(i);
    });
    side.appendChild(fo);
    tr.appendChild(side);
    c.appendChild(tr);
    var body = el('div', 'ask-body');
    if (i.desc) {
      var dp = el('p', 'small muted desc', i.desc);
      dp.title = i.desc;
      body.appendChild(dp);
    }
    c.appendChild(body);
    if (done) {
      var an = el('div', 'ask-answer');
      var who = realName(i.answeredBy);
      var at = formatTime(i.answeredAt);
      an.appendChild(
        el(
          'div',
          'ask-answer-h',
          T('req.answer_by', { who: who ? ' ' + T('common.of', { who: who }) : '', at: at ? ' · ' + at : '' }),
        ),
      );
      var ab = el('p', 'ask-answer-b', String(i.answer || ''));
      ab.title = String(i.answer || '');
      an.appendChild(ab);
      c.appendChild(an);
      var r = el('div', 'row ask-acts');
      var ob = el('button', null, T('req.edit'));
      onClick(ob, function () {
        openTaskWindow(i);
      });
      r.appendChild(ob);
      c.appendChild(r);
    } else {
      var ta = document.createElement('textarea');
      ta.id = 'inb-' + i.id;
      ta.placeholder = T('req.placeholder');
      ta.value = drafts['inb-' + i.id] || '';
      ta.addEventListener('input', function () {
        saveDraft('inb-' + i.id, ta.value);
      });
      ta.setAttribute('aria-label', T('req.answer_label', { key: keyOf(i) }));
      c.appendChild(ta);
      var r2 = el('div', 'row ask-acts');
      var sv = el('button', 'primary', T('req.send'));
      onClick(sv, async function () {
        var v = ta.value.trim();
        if (!v) {
          ta.focus();
          return;
        }
        if (!canWrite || !db) {
          toast(T('msg.no_connection'));
          return;
        }
        saveDraft('inb-' + i.id, '');
        ta.blur();
        if (
          !(await saveText(i, 'answer', v, i.answer || '', T('action.answered'), {
            answeredAt: nowIso(),
            answeredBy: viewerName(),
          }))
        ) {
          return;
        }
        toast(T('req.sent', { key: keyOf(i) }));
      });
      r2.appendChild(sv);
      r2.appendChild(
        uploadButton(T('form.attach'), function (up) {
          addFiles(i, up);
        }),
      );
      c.appendChild(r2);
    }
    box.appendChild(c);
  });
}

function defaultFilter() {
  return view === 'board' ? 'all' : 'open';
}
function renderFilters() {
  var ts = $('flt-type');
  var ss = $('flt-st');
  var so = $('sort');
  if (ts.value !== typeFilter) {
    ts.value = typeFilter;
  }
  ts.parentNode.classList.toggle('on', !!typeFilter);
  if (ss.value !== filter) {
    ss.value = filter;
  }
  ss.parentNode.classList.toggle('on', filter !== defaultFilter() || !!special);
  if (so.value !== sortBy) {
    so.value = sortBy;
  }
  so.parentNode.classList.toggle('on', sortBy !== 'manual');
  ['own', 'sev', 'pkg', 'src'].forEach(function (k) {
    var e = $('flt-' + k);
    if (e.value !== extraFilters[k]) {
      e.value = extraFilters[k];
    }
    e.parentNode.classList.toggle('on', !!extraFilters[k]);
  });
  var xn = countExtraFilters();
  $('flt-clear').hidden = !(typeFilter || special || xn || filter !== defaultFilter());
  var v = $('view');
  v.textContent = '';
  [
    ['list', T('view.list')],
    ['board', T('view.board')],
  ].forEach(function (p) {
    var b = el('button', 'opt', p[1]);
    b.setAttribute('aria-pressed', view === p[0] ? 'true' : 'false');
    onClick(b, function () {
      if (b.disabled) {
        return;
      }
      if (view !== p[0]) {
        view = p[0];
        filter = view === 'board' ? 'all' : 'open';
        special = '';
      }
      saveSetting('view2', view);
      setTab('tasks');
      setTasksTab('items');
      renderAll();
    });
    v.appendChild(b);
  });
  syncViewToggle();
}
function matches(i, q) {
  if (!q) {
    return true;
  }
  q = q.toLowerCase();
  return [
    keyOf(i),
    i.title,
    i.desc,
    i.screen,
    i.device,
    i.note,
    i.answer,
    PACKAGE_LABELS[i.pkg],
    TYPE_LABELS[i.type],
    labelsOf(i).join(' '),
  ].some(function (v) {
    return (
      String(v || '')
        .toLowerCase()
        .indexOf(q) >= 0
    );
  });
}
function passesFilters(i) {
  if (sticky[i.id] && sticky[i.id] === viewKey() && !i.archived) {
    return true;
  }
  if (query) {
    if (!matches(i, query)) {
      return false;
    }
  } else if (releaseIdOf(i) !== selectedRelease) {
    return false;
  }
  if (typeFilter && i.type !== typeFilter) {
    return false;
  }
  if (
    ['own', 'sev', 'pkg', 'src'].some(function (k) {
      return extraFilters[k] && filterValueOf(i, k) !== extraFilters[k];
    })
  ) {
    return false;
  }
  if (special === 'blocker') {
    return !i.archived && OPEN_STATUSES[i.status] && Number(i.sev) === 1 && i.type !== 'request';
  }
  if (special === 'late') {
    return isOverdue(i);
  }
  if (filter === 'archive') {
    return !!i.archived;
  }
  if (i.archived) {
    return false;
  }
  if (isWaiting(i) && !query) {
    return false;
  }
  if (filter === 'all') {
    return true;
  }
  if (filter === 'open') {
    return i.status !== 'closed' && i.status !== 'wont';
  }
  if (filter === 'review') {
    return i.status === 'fixed';
  }
  return i.status === 'closed' || i.status === 'wont';
}
function numberOf(i) {
  return i.num || i._n || 0;
}
/* the shared manual order: rank is written when someone drags a card; until then a card stands by its number */
function rankOf(i) {
  return typeof i.rank === 'number' && isFinite(i.rank) ? i.rank : numberOf(i);
}
var SORTS = {
  manual: function (a, b) {
    return rankOf(a) - rankOf(b) || numberOf(a) - numberOf(b);
  },
  urgency: function (a, b) {
    return (
      (isOverdue(b) ? 1 : 0) - (isOverdue(a) ? 1 : 0) ||
      (a.sev || 4) - (b.sev || 4) ||
      String(a.due || '9999').localeCompare(String(b.due || '9999')) ||
      (b.reporters || 1) - (a.reporters || 1) ||
      (a.num || a._n) - (b.num || b._n)
    );
  },
  sev: function (a, b) {
    return (a.sev || 4) - (b.sev || 4) || (b.reporters || 1) - (a.reporters || 1) || (a.num || a._n) - (b.num || b._n);
  },
  due: function (a, b) {
    return (
      String(a.due || '9999').localeCompare(String(b.due || '9999')) ||
      (a.sev || 4) - (b.sev || 4) ||
      numberOf(a) - numberOf(b)
    );
  },
  updated: function (a, b) {
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || numberOf(b) - numberOf(a);
  },
  key: function (a, b) {
    return (a.num || a._n) - (b.num || b._n);
  },
};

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
