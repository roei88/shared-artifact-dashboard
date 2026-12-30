/* Which tasks are shown, and in what order. */
function viewKey() {
  return [
    filter,
    special,
    typeFilter,
    extraFilters.own,
    extraFilters.sev,
    extraFilters.pkg,
    extraFilters.src,
    selectedRelease,
    query,
    view,
  ].join('|');
}
function filterValueOf(i, k) {
  if (k === 'own') {
    return i.owner || 'none';
  }
  if (k === 'sev') {
    return String(i.sev || 3);
  }
  if (k === 'pkg') {
    return i.pkg || 'general';
  }
  return i.source || 'other';
}
function countExtraFilters() {
  return ['own', 'sev', 'pkg', 'src'].filter(function (k) {
    return !!extraFilters[k];
  }).length;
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
