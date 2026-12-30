/* The panel of a release: its progress, its menu, and managing it. */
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
