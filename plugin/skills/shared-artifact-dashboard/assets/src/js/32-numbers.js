/* two people (or a person and an automation) can create at the same moment and get the same number. The page of whoever created one of the
     two settles it: the earlier one keeps the number, the later one takes the next free one. Every page reaches the same answer. */
function fixNumbers(id) {
  if (!canWrite || !db || !liveFresh.items) {
    return;
  }
  var me = allItems.filter(function (x) {
    return x.id === id;
  })[0];
  if (!me || !me.num) {
    return;
  }
  var twins = allItems.filter(function (x) {
    return projOf(x) === projOf(me) && x.num === me.num;
  });
  if (twins.length < 2) {
    return;
  }
  twins.sort(function (a, b) {
    return (
      String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id).localeCompare(String(b.id))
    );
  });
  var top = topNum(projOf(me));
  twins.slice(1).forEach(function (x) {
    var old = keyOf(x);
    top++;
    numFloors[projOf(me)] = top;
    patch('items', x.id, { num: top }, T('log.renumbered', { old: old }));
    toast(
      T('msg.renumbered', { old: old, title: String(x.title || '').slice(0, 40), sym: symOf(projOf(me)), num: top }),
      7000,
    );
  });
}
/* that page can be gone before it settles it (closed, or reloaded by a new version of the board), and a script never does. So every open page looks
     for two tasks with one number, and after a wait that lets the others go first, settles it. Only when one of them is from the last week: people already
     know older tasks by their number. */
var twinT = null;
function twinIn(list) {
  var by = {};
  var weekAgo = new Date(Date.now() - 6048e5).toISOString();
  var id = '';
  list.forEach(function (x) {
    if (x.num) {
      var k = projOf(x) + ' ' + x.num;
      (by[k] = by[k] || []).push(x);
    }
  });
  Object.keys(by).some(function (k) {
    if (
      by[k].length > 1 &&
      by[k].some(function (x) {
        return String(x.createdAt || '') > weekAgo;
      })
    ) {
      id = by[k][0].id;
    }
    return id;
  });
  return id;
}
function settleTwins() {
  if (twinT || !twinIn(live.items || [])) {
    return;
  }
  twinT = setTimeout(
    function () {
      twinT = null;
      var id = twinIn(allItems);
      if (id) {
        fixNumbers(id);
        settleTwins();
      }
    },
    14000 + Math.random() * 10000,
  );
}
function sleep(ms) {
  return new Promise(function (r) {
    setTimeout(r, ms);
  });
}
async function retry(fn, tries) {
  var last;
  for (var k = 0; k < (tries || 3); k++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await sleep(700 * (k + 1));
    }
  }
  throw last;
}
async function createRelease(name, withTemplate) {
  var nm = String(name)
    .trim()
    .replace(/[^0-9A-Za-z._-]/g, '');
  if (!nm) {
    toast(T('rel.bad_name'));
    return;
  }
  var id = curProj === PROJ0.id ? nm : curProj + '~' + nm;
  if (
    releases.some(function (r) {
      return r.id === id || r.name === nm;
    })
  ) {
    toast(T('rel.exists'));
    return;
  }
  var maxO = 0;
  releases.forEach(function (r) {
    if ((r.order || 0) > maxO) {
      maxO = r.order;
    }
  });
  var r = {
    id: id,
    name: nm,
    project: curProj,
    status: 'planned',
    order: maxO + 1,
    targetDate: '',
    releasedAt: '',
    notes: '',
    createdAt: now(),
    updatedAt: now(),
  };
  (function () {
    var l = lsGet();
    if (l.deletedRel && l.deletedRel[id]) {
      delete l.deletedRel[id];
      lsSet(l);
    }
  })();
  try {
    var o = Object.assign({}, r);
    delete o.id;
    if ((await withTimeout(db.collection('releases').doc(id).get(), 15000)).exists) {
      toast(T('rel.exists'));
      return;
    }
    forget('releases', id); /* what still waited here was for a deleted version with this name */
    remember('releases', id, r, null);
    await retry(function () {
      return db.collection('releases').doc(id).set(o);
    });
    acked('releases', id, o);
    logEvent(T('action.rel_created'), 'releases', r, '');
  } catch (e) {
    forget('releases', id);
    refresh();
    toast(T('rel.create_failed'), 9000);
    step('release set failed ' + ((e && e.code) || ''));
    return;
  }
  selRel = id;
  if (withTemplate) {
    var tpl = CONFIG.releaseTemplate.map(function (t) {
      return [t[0], t[1].split('{v}').join(nm), t[2].split('{v}').join(nm), t[3]];
    });
    var made = 0;
    for (var k = 0; k < tpl.length; k++) {
      try {
        await createItem(
          { type: tpl[k][0], title: tpl[k][1], desc: tpl[k][2], owner: tpl[k][3], release: id, sev: 3 },
          T('action.from_template'),
        );
        made++;
      } catch (e) {
        step('template item failed ' + ((e && e.code) || ''));
      }
    }
    if (made < tpl.length) {
      refresh();
      scheduleMirror();
      toast(T('rel.created_partly', { name: id, made: made, total: tpl.length }), 9000);
      return;
    }
  }
  refresh();
  scheduleMirror();
  toast(T('rel.created', { name: id }));
}
async function releaseVersion(r, moveTo) {
  var open = itemsOf(r.id).filter(function (i) {
    return OPEN[i.status] && !i.archived;
  });
  await patch('releases', r.id, { status: 'released', releasedAt: today() }, T('action.rel_released'));
  if (moveTo) {
    for (var k = 0; k < open.length; k++) {
      await patch('items', open[k].id, { release: moveTo }, T('action.moved_next'));
    }
    var nx = releases.filter(function (x) {
      return x.id === moveTo;
    })[0];
    if (nx && nx.status === 'planned') {
      await patch('releases', nx.id, { status: 'active' }, T('action.rel_active'));
    }
  }
}
var ICON_DEL =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.6 6.8v4.4M9.4 6.8v4.4"/></svg>';
var ICON_ARC =
  '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="3.5" rx="1"/><path d="M2.8 6v7.5h10.4V6M6.3 8.8h3.4"/></svg>';
function confirmBox(o) {
  return new Promise(function (res) {
    var prev = document.activeElement;
    var back = el('div', 'cf-back');
    var dlg = el('div', 'cf-dlg');
    dlg.setAttribute('role', 'alertdialog');
    dlg.setAttribute('aria-modal', 'true');
    var h = el('h3', 'cf-title', o.title);
    h.id = 'cf-title';
    dlg.setAttribute('aria-labelledby', 'cf-title');
    dlg.appendChild(h);
    if (o.text) {
      var t = el('p', 'cf-text', o.text);
      t.id = 'cf-text';
      dlg.setAttribute('aria-describedby', 'cf-text');
      dlg.appendChild(t);
    }
    var row = el('div', 'cf-row');
    var yes = el('button', o.danger ? 'danger solid' : 'primary', o.ok || T('common.confirm'));
    var no = el('button', null, o.cancel || T('common.cancel'));
    row.appendChild(yes);
    row.appendChild(no);
    dlg.appendChild(row);
    back.appendChild(dlg);
    var done = function (v) {
      document.removeEventListener('keydown', key, true);
      back.remove();
      try {
        if (prev && prev.focus) {
          prev.focus({ preventScroll: true });
        }
      } catch (e) {}
      res(v);
    };
    var key = function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        done(false);
      } else if (e.key === 'Tab') {
        var f = [yes, no];
        var i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
      }
    };
    tap(yes, function () {
      done(true);
    });
    tap(no, function () {
      done(false);
    });
    tap(back, function (e) {
      if (e.target === back) {
        done(false);
      }
    });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(back);
    no.focus();
  });
}
async function archiveRelease(r, on) {
  if (!canWrite || !db) {
    toast(T('msg.no_permission'));
    return;
  }
  if (on) {
    var nIt = items.filter(function (i) {
      return i.release === r.id && !i.archived;
    }).length;
    if (
      !(await confirmBox({
        title: T('rel.archive_title', { name: r.name }),
        text: T('rel.archive_text', { n: nIt }),
        ok: T('common.archive_yes'),
        danger: true,
      }))
    ) {
      return;
    }
  }
  if (on) {
    if (selRel === r.id) {
      var a = activeRel();
      var nx = relSorted().filter(function (x) {
        return x.status !== 'archived' && x.id !== r.id;
      });
      selRel = NOREL;
      if (a && a.id !== r.id) {
        selRel = a.id;
      } else if (nx.length) {
        selRel = nx[nx.length - 1].id;
      }
    }
    var ok1 = await patch('releases', r.id, { status: 'archived', prevStatus: r.status }, T('action.rel_archived'));
    if (ok1 !== false) {
      toast(T('rel.archived', { name: r.name }), 8000);
    }
  } else {
    var back = r.prevStatus && r.prevStatus !== 'archived' ? r.prevStatus : 'released';
    var ok2 = await patch('releases', r.id, { status: back }, T('action.rel_restored'));
    if (ok2 !== false) {
      toast(T('rel.restored', { name: r.name, status: RST[back] }));
    }
  }
}
async function deleteRelease(r, withItems) {
  if (!canWrite || !db) {
    toast(T('msg.no_permission'));
    return;
  }
  var its = items.filter(function (i) {
    return i.release === r.id;
  });
  var n = its.length;
  if (withItems) {
    its.forEach(function (i) {
      tombstone(i.id);
    });
  }
  tombstoneRel(r.id);
  var a = activeRel();
  selRel = a && a.id !== r.id ? a.id : NOREL;
  if (!withItems) {
    for (var k = 0; k < its.length; k++) {
      await patch('items', its[k].id, { release: '' }, T('action.moved_none'));
    }
  }
  refresh();
  /* each log entry follows its own deletion, so the log is right also when it stops half way */
  try {
    if (withItems) {
      for (var j = 0; j < its.length; j++) {
        await db.collection('items').doc(its[j].id).delete();
        logEvent(T('action.deleted'), 'items', its[j], T('log.with_release', { name: r.name }));
      }
    }
    await db.collection('releases').doc(r.id).delete();
    var outcome = '';
    if (n) {
      outcome = withItems ? T('log.tasks_deleted', { n: n }) : T('log.tasks_moved', { n: n });
    }
    logEvent(T('action.rel_deleted'), 'releases', r, outcome);
    refresh();
    scheduleMirror();
    toast(T('rel.deleted', { name: r.name }));
  } catch (e) {
    if (withItems) {
      its.slice(j || 0).forEach(function (i) {
        untomb('items', i.id);
      });
    }
    untomb('releases', r.id);
    refresh();
    toast(T('rel.delete_failed', { why: (e && e.message) || T('common.error') }), 6000);
  }
}
async function removeItem(i) {
  if (!canWrite || !db) {
    toast(T('msg.no_permission'));
    return;
  }
  tombstone(i.id);
  refresh();
  try {
    await db.collection('items').doc(i.id).delete();
    logEvent(T('action.deleted'), 'items', i, '');
    scheduleMirror();
    toast(T('msg.deleted', { key: keyOf(i) }), 5000);
  } catch (e) {
    untomb('items', i.id);
    refresh();
    toast(T('msg.delete_failed', { key: keyOf(i) }), 6000);
  }
}
