/* Choosing a project, and the form that makes or edits one. */
function renderProjectButton() {
  var b = $('pp-btn');
  if (!b) {
    return;
  }
  var P = currentProject();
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
function closeProjectMenu() {
  var m = $('pp-menu');
  if (m) {
    m.remove();
  }
  var b = $('pp-btn');
  if (b) {
    b.setAttribute('aria-expanded', 'false');
  }
}
function placeProjectMenu() {
  var m = $('pp-menu');
  var b = $('pp-btn');
  if (!m || !b) {
    return;
  }
  var rc = b.getBoundingClientRect();
  m.style.top = Math.round(rc.bottom + 4) + 'px';
  m.style.insetInline =
    'auto ' + Math.max(8, Math.min(Math.round(distanceFromSide(rc, 1)), innerWidth - m.offsetWidth - 8)) + 'px';
}
function toggleProjectMenu() {
  if ($('pp-menu')) {
    closeProjectMenu();
    return;
  }
  closeReleaseMenu();
  var m = el('div', 'vb-menu pp-menu');
  m.id = 'pp-menu';
  m.setAttribute('role', 'menu');
  m.setAttribute('aria-label', T('project.all'));
  listProjects().forEach(function (q) {
    var it = el('button', 'rel pp-it' + (q.id === currentProjectId ? ' on' : ''));
    it.setAttribute('role', 'menuitemradio');
    it.setAttribute('aria-checked', q.id === currentProjectId ? 'true' : 'false');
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
              return projectIdOf(x) === q.id && !x.archived;
            }).length,
          }),
      ),
    );
    onClick(it, function () {
      closeProjectMenu();
      switchProject(q.id);
    });
    m.appendChild(it);
  });
  var ad = el('button', 'rel add', T('project.add'));
  ad.setAttribute('role', 'menuitem');
  onClick(ad, function () {
    closeProjectMenu();
    openProjectForm(null);
  });
  m.appendChild(ad);
  var ed = el('button', 'rel pp-edit', T('project.edit_name', { name: currentProject().name }));
  ed.setAttribute('role', 'menuitem');
  onClick(ed, function () {
    closeProjectMenu();
    openProjectForm(currentProject());
  });
  m.appendChild(ed);
  document.body.appendChild(m);
  placeProjectMenu();
  $('pp-btn').setAttribute('aria-expanded', 'true');
  var f = m.querySelector('.rel.on') || m.firstChild;
  if (f) {
    f.focus();
  }
}
document.addEventListener('click', function (e) {
  var m = $('pp-menu');
  if (m && !m.contains(e.target) && !(e.target.closest && e.target.closest('#pp-btn'))) {
    closeProjectMenu();
  }
});
document.addEventListener('keydown', function (e) {
  var m = $('pp-menu');
  if (!m) {
    return;
  }
  if (e.key === 'Escape') {
    closeProjectMenu();
    var b = $('pp-btn');
    if (b) {
      b.focus();
    }
    return;
  }
  moveWithArrows(m, e);
});
window.addEventListener('resize', placeProjectMenu);
function switchProject(id) {
  if (id === currentProjectId) {
    return;
  }
  currentProjectId = id;
  saveSetting('proj', id);
  selectedRelease = '';
  newRel = null;
  typeFilter = '';
  special = '';
  extraFilters = { own: '', sev: '', pkg: '', src: '' };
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
  toast(T('project.switched', { name: currentProject().name }));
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
function openProjectForm(q) {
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
  onClick(clr, function () {
    icon = '';
    fi.value = '';
    prev();
  });
  function prev() {
    pv.src =
      icon || (q && q.id === MAIN_PROJECT.id && defaultLogo ? defaultLogo : genIcon({ symbol: sy.value || '?' }));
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
  onClick(cn, close);
  onClick(back, function (e) {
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
        listProjects().some(function (x) {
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
      createdAt: (q && q.createdAt) || nowIso(),
      updatedAt: nowIso(),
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
    rememberEdit('projects', id, o, q || null);
    markSaved('projects', id, o);
    close();
    if (isNew) {
      currentProjectId = id;
      saveSetting('proj', id);
      selectedRelease = '';
      newRel = null;
      typeFilter = '';
      special = '';
      extraFilters = { own: '', sev: '', pkg: '', src: '' };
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
