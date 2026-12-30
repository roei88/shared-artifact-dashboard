/* ---------- controls ---------- */
try {
  view =
    localStorage.getItem(CONFIG.storagePrefix + '_view2') ||
    (window.matchMedia && matchMedia('(max-width:960px)').matches ? 'list' : 'board');
} catch (e) {}
filter = view === 'board' ? 'all' : 'open';
$('items').addEventListener('focusout', function () {
  setTimeout(function () {
    if (pendingRender && !editing()) {
      renderItems();
    }
  }, 60);
});
$('inbox').addEventListener('focusout', function () {
  setTimeout(function () {
    if (pendingPanel.inbox && !editingIn('inbox')) {
      renderInbox();
    }
  }, 60);
});
$('relpanel').addEventListener('focusout', function () {
  setTimeout(function () {
    if (pendingPanel.relpanel && !editingIn('relpanel')) {
      renderRelPanel();
    }
  }, 60);
});
['f-title', 'f-desc'].forEach(function (id) {
  var e = $(id);
  e.value = drafts[id] || '';
  e.addEventListener('input', function () {
    saveDraft(id, e.value);
  });
});
tap($('tab-side'), function () {
  setTab('side');
});
$('keep-on').checked = keepOn();
$('keep-on').addEventListener('change', function () {
  saveSetting('keep', this.checked ? 'on' : 'off');
  if (!this.checked) {
    dropCache();
    try {
      localStorage.removeItem(CONFIG.storagePrefix + '_drafts');
    } catch (e) {}
  }
});
(function () {
  var c = $('egg-on');
  var b = $('egg-run');
  c.checked = eggOn();
  c.addEventListener('change', function () {
    saveSetting('egg', c.checked ? 'on' : 'off');
    if (!c.checked) {
      eggs.stop();
    }
  });
  tap(b, function () {
    eggs.run((EGG_RULES[0] || {}).id);
  });
})();
tap($('tt-items'), function () {
  setTasksTab('items');
});
tap($('tt-inbox'), function () {
  setTasksTab('inbox');
});
setTasksTab('items');
tap($('tab-tasks'), function () {
  setTab('tasks');
});
['log', 'tools', 'diag'].forEach(function (k) {
  tap($('tt-' + k), function () {
    setTasksTab(k);
    if (k === 'tools') {
      openBackups();
    }
  });
});

(function () {
  setTab(readSetting('tab', 'tasks'));
})();
$('agent-text').textContent = agentText();
$('agent-db-text').textContent = agentDbText();
fillSelect($('f-type'), TYPE, 'task');
fillSelect($('f-sev'), SEV, 3);
fillSelect($('f-pkg'), PKG, 'general');
fillSelect($('f-source'), SRC, 'other');
fillSelect($('f-owner'), OWN, 'none');
fillSelect(
  $('sort'),
  {
    manual: T('sort.rank'),
    key: T('sort.num'),
    urgency: T('sort.urgency'),
    sev: T('sort.sev'),
    due: T('sort.due'),
    updated: T('sort.updated'),
  },
  sortBy,
);
fillSelect($('me'), ME, meKey());
$('me').addEventListener('change', function () {
  saveSetting('me', this.value);
  renderInbox();
});
fillSelect($('flt-type'), Object.assign({ '': T('filter.all') }, TYPE), '');
fillSelect(
  $('flt-st'),
  {
    open: T('filter.open'),
    review: T('filter.review'),
    done: T('filter.done'),
    all: T('filter.all'),
    archive: T('filter.archive'),
  },
  filter,
);
(function () {
  var pane = document.querySelector('#frames>[data-frame="side"]>.pane');
  var th = document.querySelector('.tasks-head>.thead');
  var top = document.createElement('div');
  top.id = 'topacts';
  top.className = 'topacts';
  top.setAttribute('role', 'group');
  top.setAttribute('aria-label', T('view.controls'));
  if (pane) {
    pane.appendChild(top);
  }
  var mq = window.matchMedia('(min-width:1180px)');
  function place() {
    var ta = document.querySelector('.tasks-actions');
    var vw = $('view');
    if (!ta || !vw || !pane) {
      return;
    }
    var dest = mq.matches ? top : th;
    if (ta.parentNode !== dest) {
      dest.appendChild(ta);
      dest.appendChild(vw);
    }
  }
  place();
  if (mq.addEventListener) {
    mq.addEventListener('change', place);
  } else if (mq.addListener) {
    mq.addListener(place);
  }
})();
(function () {
  var pane = document.querySelector('#frames>[data-frame="side"]>.pane');
  if (!pane) {
    return;
  }
  ['a', 'b', 'c', 'd'].forEach(function (k) {
    var sp = document.createElement('span');
    sp.className = 'tsp tsp-' + k;
    sp.setAttribute('aria-hidden', 'true');
    pane.appendChild(sp);
  });
  var w = document.createElement('div');
  w.className = 'projpick';
  w.id = 'projpick';
  var b = document.createElement('button');
  b.type = 'button';
  b.id = 'pp-btn';
  b.className = 'pp-btn';
  b.setAttribute('aria-haspopup', 'menu');
  b.setAttribute('aria-expanded', 'false');
  tap(b, function (e) {
    e.stopPropagation();
    togglePP();
  });
  w.appendChild(b);
  pane.appendChild(w);
})();
function renderProjPick() {
  var b = $('pp-btn');
  if (!b) {
    return;
  }
  var P = curP();
  b.textContent = '';
  var im = document.createElement('img');
  im.src = iconOf(P);
  im.alt = '';
  b.appendChild(im);
  b.appendChild(el('span', 'pp-k', T('project.label')));
  b.appendChild(el('b', 'pp-sym', P.symbol));
  b.title = T('project.pick_tip', { name: P.name, symbol: P.symbol });
  b.setAttribute('aria-label', T('project.pick_label', { name: P.name, symbol: P.symbol }));
}
function closePP() {
  var m = $('pp-menu');
  if (m) {
    m.remove();
  }
  var b = $('pp-btn');
  if (b) {
    b.setAttribute('aria-expanded', 'false');
  }
}
function placePP() {
  var m = $('pp-menu');
  var b = $('pp-btn');
  if (!m || !b) {
    return;
  }
  var rc = b.getBoundingClientRect();
  m.style.top = Math.round(rc.bottom + 4) + 'px';
  m.style.insetInline =
    'auto ' + Math.max(8, Math.min(Math.round(sideOf(rc, 1)), innerWidth - m.offsetWidth - 8)) + 'px';
}
function togglePP() {
  if ($('pp-menu')) {
    closePP();
    return;
  }
  closeVerMenu();
  var m = el('div', 'vb-menu pp-menu');
  m.id = 'pp-menu';
  m.setAttribute('role', 'menu');
  m.setAttribute('aria-label', T('project.all'));
  projList().forEach(function (q) {
    var it = el('button', 'rel pp-it' + (q.id === curProj ? ' on' : ''));
    it.setAttribute('role', 'menuitemradio');
    it.setAttribute('aria-checked', q.id === curProj ? 'true' : 'false');
    var im = document.createElement('img');
    im.src = iconOf(q);
    im.alt = '';
    it.appendChild(im);
    it.appendChild(el('b', null, q.name));
    it.appendChild(
      el(
        'span',
        'rs',
        q.symbol +
          ' · ' +
          T('count.tasks', {
            n: allItems.filter(function (x) {
              return projOf(x) === q.id && !x.archived;
            }).length,
          }),
      ),
    );
    tap(it, function () {
      closePP();
      setProj(q.id);
    });
    m.appendChild(it);
  });
  var ad = el('button', 'rel add', T('project.add'));
  ad.setAttribute('role', 'menuitem');
  tap(ad, function () {
    closePP();
    projForm(null);
  });
  m.appendChild(ad);
  var ed = el('button', 'rel pp-edit', T('project.edit_name', { name: curP().name }));
  ed.setAttribute('role', 'menuitem');
  tap(ed, function () {
    closePP();
    projForm(curP());
  });
  m.appendChild(ed);
  document.body.appendChild(m);
  placePP();
  $('pp-btn').setAttribute('aria-expanded', 'true');
  var f = m.querySelector('.rel.on') || m.firstChild;
  if (f) {
    f.focus();
  }
}
document.addEventListener('click', function (e) {
  var m = $('pp-menu');
  if (m && !m.contains(e.target) && !(e.target.closest && e.target.closest('#pp-btn'))) {
    closePP();
  }
});
document.addEventListener('keydown', function (e) {
  var m = $('pp-menu');
  if (!m) {
    return;
  }
  if (e.key === 'Escape') {
    closePP();
    var b = $('pp-btn');
    if (b) {
      b.focus();
    }
    return;
  }
  arrows(m, e);
});
window.addEventListener('resize', placePP);
function setProj(id) {
  if (id === curProj) {
    return;
  }
  curProj = id;
  saveSetting('proj', id);
  selRel = '';
  newRel = null;
  typeFilter = '';
  special = '';
  xf = { own: '', sev: '', pkg: '', src: '' };
  query = '';
  var qq = $('q');
  if (qq) {
    qq.value = '';
  }
  var cb = $('createbox');
  if (cb) {
    cb.hidden = true;
  }
  refresh();
  toast(T('project.switched', { name: curP().name }));
}
function shrinkIcon(file) {
  return new Promise(function (res, rej) {
    var fr = new FileReader();
    fr.onerror = function () {
      rej(new Error('read'));
    };
    fr.onload = function () {
      var im = new Image();
      im.onerror = function () {
        rej(new Error('image'));
      };
      im.onload = function () {
        var S = 96;
        var c = document.createElement('canvas');
        c.width = S;
        c.height = S;
        var g = c.getContext('2d');
        var k = Math.max(S / im.width, S / im.height);
        var w = im.width * k;
        var h = im.height * k;
        g.drawImage(im, (S - w) / 2, (S - h) / 2, w, h);
        res(c.toDataURL('image/png'));
      };
      im.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
function projForm(q) {
  var old = $('pp-form');
  if (old) {
    old.remove();
  }
  var isNew = !q;
  var back = el('div', 'pp-back');
  back.id = 'pp-form';
  var f = el('form', 'pp-form');
  f.setAttribute('role', 'dialog');
  f.setAttribute('aria-modal', 'true');
  f.setAttribute('aria-label', isNew ? T('project.new') : T('project.edit'));
  f.appendChild(el('h3', null, isNew ? T('project.new') : T('project.edit_head')));
  var l1 = document.createElement('label');
  l1.textContent = T('project.name_label');
  var nm = document.createElement('input');
  nm.type = 'text';
  nm.id = 'pp-name';
  nm.maxLength = 40;
  nm.required = true;
  nm.value = q ? q.name : '';
  l1.appendChild(nm);
  f.appendChild(l1);
  var l2 = document.createElement('label');
  l2.textContent = T('project.symbol_label', { sym: CONFIG.project.symbol });
  var sy = document.createElement('input');
  sy.type = 'text';
  sy.id = 'pp-sym';
  sy.maxLength = 5;
  sy.dir = 'ltr';
  sy.value = q ? q.symbol : '';
  sy.disabled = !isNew;
  sy.addEventListener('input', function () {
    var v = sy.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (v !== sy.value) {
      sy.value = v;
    }
    prev();
  });
  l2.appendChild(sy);
  if (!isNew) {
    l2.appendChild(el('span', 'muted small', T('project.symbol_fixed')));
  }
  f.appendChild(l2);
  var l3 = document.createElement('label');
  l3.textContent = T('project.icon_label');
  var row = el('div', 'row pp-icrow');
  var pv = document.createElement('img');
  pv.className = 'pp-prev';
  pv.alt = '';
  var fi = document.createElement('input');
  fi.type = 'file';
  fi.id = 'pp-icon';
  fi.accept = 'image/*';
  var icon = q ? q.icon || '' : '';
  var clr = el('button', null, T('project.icon_remove'));
  tap(clr, function () {
    icon = '';
    fi.value = '';
    prev();
  });
  function prev() {
    pv.src = icon || (q && q.id === PROJ0.id && LOGO0 ? LOGO0 : genIcon({ symbol: sy.value || '?' }));
    clr.hidden = !icon;
  }
  fi.addEventListener('change', function () {
    var file = fi.files && fi.files[0];
    if (!file) {
      return;
    }
    shrinkIcon(file).then(
      function (d) {
        icon = d;
        prev();
      },
      function () {
        toast(T('project.icon_failed'));
      },
    );
  });
  row.appendChild(pv);
  row.appendChild(fi);
  row.appendChild(clr);
  l3.appendChild(row);
  f.appendChild(l3);
  prev();
  var msg = el('p', 'small pp-msg');
  msg.setAttribute('role', 'alert');
  f.appendChild(msg);
  var acts = el('div', 'row');
  var ok = el('button', 'primary', isNew ? T('project.create') : T('common.save'));
  ok.type = 'submit';
  var cn = el('button', null, T('common.cancel'));
  acts.appendChild(ok);
  acts.appendChild(cn);
  f.appendChild(acts);
  function close() {
    back.remove();
    var b = $('pp-btn');
    if (b) {
      b.focus();
    }
  }
  tap(cn, close);
  tap(back, function (e) {
    if (e.target === back) {
      close();
    }
  });
  f.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });
  f.addEventListener('submit', async function (e) {
    e.preventDefault();
    msg.textContent = '';
    if (!canWrite || !db) {
      msg.textContent = T('msg.no_connection');
      return;
    }
    var name = nm.value.trim();
    var sym = q ? q.symbol : sy.value.trim();
    if (!name) {
      msg.textContent = T('project.need_name');
      nm.focus();
      return;
    }
    if (isNew) {
      if (!/^[A-Z][A-Z0-9]{1,4}$/.test(sym)) {
        msg.textContent = T('project.bad_symbol');
        sy.focus();
        return;
      }
      if (
        projList().some(function (x) {
          return x.symbol === sym || x.id === sym.toLowerCase();
        })
      ) {
        msg.textContent = T('project.exists', { symbol: sym });
        sy.focus();
        return;
      }
    }
    var id = q ? q.id : sym.toLowerCase();
    var o = {
      name: name,
      symbol: sym,
      icon: icon,
      createdAt: (q && q.createdAt) || now(),
      updatedAt: now(),
      by: myId || '',
    };
    ok.disabled = true;
    ok.textContent = T('common.saving');
    var ref = db.collection('projects').doc(id);
    var there = false;
    try {
      there = (await withTimeout(ref.get(), 15000)).exists;
      if (isNew && there) {
        ok.disabled = false;
        ok.textContent = T('project.create');
        msg.textContent = T('project.exists', { symbol: sym });
        return;
      }
      if (there) {
        var ch = { updatedAt: o.updatedAt };
        ['name', 'icon'].forEach(function (k) {
          if (o[k] !== (q[k] || '')) {
            ch[k] = o[k];
          }
        });
        o = ch;
      }
      await retry(function () {
        return there ? ref.update(o) : ref.set(o);
      });
    } catch (err) {
      ok.disabled = false;
      ok.textContent = isNew ? T('project.create') : T('common.save');
      msg.textContent = T('project.save_failed');
      return;
    }
    remember('projects', id, o, q || null);
    acked('projects', id, o);
    close();
    if (isNew) {
      curProj = id;
      saveSetting('proj', id);
      selRel = '';
      newRel = null;
      typeFilter = '';
      special = '';
      xf = { own: '', sev: '', pkg: '', src: '' };
      query = '';
      $('q').value = '';
    }
    logEvent(
      isNew ? T('action.project_created') : T('action.project_updated'),
      'projects',
      { id: id },
      name + ' (' + sym + ')',
    );
    refresh();
    scheduleMirror();
    toast(isNew ? T('project.created', { name: name, symbol: sym }) : T('project.updated'));
  });
  back.appendChild(f);
  document.body.appendChild(back);
  nm.focus();
}
$('flt-type').addEventListener('change', function () {
  typeFilter = this.value;
  renderAll();
});
$('flt-st').addEventListener('change', function () {
  filter = this.value;
  special = '';
  renderAll();
});
fillSelect($('flt-own'), Object.assign({ '': T('filter.all') }, OWN), '');
fillSelect($('flt-sev'), Object.assign({ '': T('filter.all') }, SEV), '');
fillSelect($('flt-pkg'), Object.assign({ '': T('filter.all') }, PKG), '');
fillSelect($('flt-src'), Object.assign({ '': T('filter.all') }, SRC), '');
['own', 'sev', 'pkg', 'src'].forEach(function (k) {
  $('flt-' + k).addEventListener('change', function () {
    xf[k] = this.value;
    renderAll();
  });
});
/* on a phone the filters, the sorting and the view open under this button */
(function () {
  var b = el('button', 'flt-btn');
  b.type = 'button';
  b.id = 'flt-btn';
  b.title = b.ariaLabel = T('page.filter_sort');
  b.setAttribute('aria-expanded', 'false');
  b.setAttribute('aria-controls', 'fbar');
  b.append(el('span', 'flt-ico'));
  $('q').after(b);
  tap(b, function () {
    var o = document.querySelector('.thead').classList.toggle('flt-open');
    b.setAttribute('aria-expanded', o);
  });
})();
tap($('flt-clear'), function () {
  typeFilter = '';
  special = '';
  xf = { own: '', sev: '', pkg: '', src: '' };
  filter = defFilter();
  renderAll();
});
$('sort').addEventListener('change', function () {
  sortBy = this.value;
  saveSetting('sort', sortBy);
  renderItems();
  renderFilters();
});
$('q').addEventListener('input', function () {
  query = this.value.trim();
  setTab('tasks');
  setTasksTab('items');
  renderItems();
});
tap($('btn-create'), function () {
  var b = $('createbox');
  b.hidden = !b.hidden;
  if (!b.hidden) {
    setTab('tasks');
    setTasksTab('items');
    var pn = $('pane-tasks');
    if (pn) {
      pn.scrollTo({ top: 0 });
    }
    fillSelect($('f-rel'), relMap(), newTaskRel());
    $('f-result').textContent = '';
    $('f-title').focus();
  }
});
tap($('f-cancel'), function () {
  $('createbox').hidden = true;
});
$('f-type').addEventListener('change', function () {
  if (this.value === 'request' && $('f-owner').value === 'none') {
    $('f-owner').value = CONFIG.requestOwner;
  }
});
[
  ['copy-agent', 'copy-ok', 'agent-text', agentText],
  ['copy-agent-db', 'copy-db-ok', 'agent-db-text', agentDbText],
].forEach(function (c) {
  tap($(c[0]), function () {
    var ok = $(c[1]);
    function sel() {
      try {
        window.getSelection().selectAllChildren($(c[2]));
      } catch (e) {}
      ok.textContent = T('common.copy_manually');
    }
    try {
      navigator.clipboard.writeText(c[3]()).then(function () {
        ok.textContent = T('common.copied');
      }, sel);
    } catch (e) {
      sel();
    }
  });
});
tap($('xp-copy'), copyAll);
tap($('xp-md'), function () {
  saveFile(symOf(curProj).toLowerCase() + '-board_' + stamp() + '.md', exportMd(), 'xp-msg');
});
tap($('xp-txt'), function () {
  saveFile(symOf(curProj).toLowerCase() + '-board_' + stamp() + '.txt', exportTxt(), 'xp-msg');
});
tap($('xp-pdf'), exportPdf);
tap($('bk2-now'), async function () {
  var b = this;
  b.disabled = true;
  bkMsg(T('backup.saving'));
  try {
    await makeBackup('manual');
    await pruneBackups();
    renderBackups();
    bkMsg(T('backup.saved'));
  } catch (e) {
    bkMsg(T('backup.failed', { why: (e && e.message) || (e && e.code) || T('common.error') }));
  }
  b.disabled = false;
});
$('bk2-file').addEventListener('change', function () {
  var f = this.files && this.files[0];
  var inp = this;
  if (!f) {
    return;
  }
  f.text()
    .then(function (t) {
      var d = cleanBackup(JSON.parse(t));
      bkOpen = null;
      renderBackups();
      renderDiff(d, d.at);
      bkMsg('');
    })
    .catch(function (e) {
      bkMsg(T('backup.unreadable', { why: (e && e.message) || T('common.error') }));
    })
    .then(function () {
      inp.value = '';
    });
});
tap($('bk-json'), function () {
  var full = allFresh();
  saveFile('board-backup_' + stamp() + '.json', backupJson(), 'bk-msg').then(function () {
    if (!full) {
      $('bk-msg').textContent += ' · ' + T('load.not_confirmed');
    }
  });
});
tap($('bk-csv'), function () {
  saveFile(symOf(curProj).toLowerCase() + '-board-items_' + stamp() + '.csv', backupCsv(), 'bk-msg');
});
/* texts that could not be saved because their task was deleted: a line each, until the task comes back or the person throws the text away */
var asideSig = '';
var asideBox = el('div', 'aside-box');
asideBox.id = 'aside';
asideBox.hidden = true;
$('items').before(asideBox);
function renderAside() {
  var L = asideList();
  var sig = JSON.stringify(L);
  if (sig === asideSig) {
    return;
  }
  asideSig = sig;
  asideBox.hidden = !L.length;
  asideBox.textContent = '';
  L.forEach(function (a) {
    var r = el('div', 'aside-row');
    var c = el('button', 'aside-copy', T('aside.copy'));
    var d = el('button', 'aside-del danger', T('common.delete'));
    var all = a.texts
      .map(function (x) {
        return x[0] + ': ' + x[1];
      })
      .join('\n');
    function byHand() {
      var x = r.querySelector('textarea');
      if (!x) {
        x = el('textarea');
        x.readOnly = true;
        x.value = all;
        r.appendChild(x);
      }
      x.select();
      toast(T('common.copy_manually'));
    }
    r.appendChild(el('span', null, T('aside.gone', { name: a.title })));
    r.appendChild(c);
    r.appendChild(d);
    tap(c, function () {
      try {
        navigator.clipboard.writeText(all).then(function () {
          toast(T('common.copied'));
        }, byHand);
      } catch (e) {
        byHand();
      }
    });
    tap(d, async function () {
      asideAsked[a.key] = 1;
      var yes = await confirmBox({
        title: T('aside.delete_title'),
        text: T('aside.delete_text'),
        ok: T('common.delete_yes'),
        danger: true,
      });
      delete asideAsked[a.key];
      if (yes) {
        asideDrop(a.key);
      }
      refresh();
    });
    asideBox.appendChild(r);
  });
}
var pending = [];
$('f-files').addEventListener('change', function (e) {
  pending = Array.prototype.slice.call(e.target.files);
  $('f-files-n').textContent = pending.length ? T('form.files_picked', { n: pending.length }) : '';
});
$('addform').addEventListener('submit', async function (e) {
  e.preventDefault();
  if (!canWrite || !db) {
    $('f-result').textContent = T('form.not_saved_permission');
    return;
  }
  var title = $('f-title').value.trim();
  if (!title) {
    $('f-title').focus();
    return;
  }
  var btn = $('f-submit');
  btn.disabled = true;
  btn.textContent = T('common.saving');
  $('f-result').textContent = '';
  try {
    /* a file that did not go up keeps the form open and says why, once: the next "Save" tries it again and leaves it out if it fails again */
    var bad = [];
    var files = pending.length ? await uploadAll(pending, bad) : [];
    var news = bad.filter(function (x) {
      return !x.f.told;
    });
    if (news.length) {
      news.forEach(function (x) {
        x.f.told = true;
      });
      throw new Error(
        bad
          .map(function (x) {
            return x.f.name + ': ' + x.why;
          })
          .join('; ') +
          '. ' +
          T('files.save_again'),
      );
    }
    var rel = $('f-rel').value;
    var doc = await createItem({
      type: $('f-type').value,
      title: title,
      desc: $('f-desc').value.trim(),
      sev: Number($('f-sev').value),
      pkg: $('f-pkg').value,
      screen: $('f-screen').value.trim(),
      device: $('f-device').value.trim(),
      source: $('f-source').value,
      reporters: Math.max(1, Number($('f-rep').value) || 1),
      owner: $('f-owner').value,
      due: $('f-due').value || '',
      labels: $('f-labels')
        .value.split(',')
        .map(function (s) {
          return s.trim();
        })
        .filter(Boolean),
      release: rel === NOREL ? '' : rel,
      files: files,
    });
    saveDraft('f-title', '');
    saveDraft('f-desc', '');
    e.target.reset();
    pending = [];
    $('f-files-n').textContent = '';
    $('f-rep').value = 1;
    fillSelect($('f-type'), TYPE, 'task');
    $('createbox').hidden = true;
    query = '';
    $('q').value = '';
    selRel = rel;
    if (filter !== 'open' && filter !== 'all') {
      filter = 'open';
    }
    lastNew = doc.id;
    setTimeout(function () {
      lastNew = null;
    }, 4000);
    refresh();
    scheduleMirror();
    $('f-result').textContent =
      T('form.saved', {
        key: keyOf(doc),
        title: title,
        where: doc.type === 'request' ? ' ' + T('form.saved_request') : '',
      }) +
      (bad.length
        ? ' · ' +
          T('files.left_out', {
            names: bad
              .map(function (x) {
                return x.f.name;
              })
              .join(', '),
          })
        : '');
    setTimeout(function () {
      var card = document.querySelector('[data-id="' + doc.id + '"]');
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 200);
  } catch (err) {
    $('f-result').textContent = T('form.not_saved', { why: (err && err.message) || T('common.error') });
  }
  btn.disabled = false;
  btn.textContent = T('common.save');
});
