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
function filterValueOf(item, name) {
  if (name === 'own') {
    return item.owner || 'none';
  }
  if (name === 'sev') {
    return String(item.sev || 3);
  }
  if (name === 'pkg') {
    return item.pkg || 'general';
  }
  return item.source || 'other';
}
function countExtraFilters() {
  return ['own', 'sev', 'pkg', 'src'].filter(function (name) {
    return !!extraFilters[name];
  }).length;
}
function isOverdue(item) {
  return item.due && OPEN_STATUSES[item.status] && !item.archived && item.due < today();
}
function isAnswered(item) {
  return item.type === 'request' && !!(item.answer && String(item.answer).trim()) && !item.archived;
}
function isWaiting(item) {
  return (
    item.type === 'request' &&
    !(item.answer && String(item.answer).trim()) &&
    !item.archived &&
    item.status !== 'closed' &&
    item.status !== 'wont'
  );
}
function defaultFilter() {
  return view === 'board' ? 'all' : 'open';
}
function renderFilters() {
  var typeBox = $('flt-type');
  var statusBox = $('flt-st');
  var sortBox = $('sort');
  if (typeBox.value !== typeFilter) {
    typeBox.value = typeFilter;
  }
  typeBox.parentNode.classList.toggle('on', !!typeFilter);
  if (statusBox.value !== filter) {
    statusBox.value = filter;
  }
  statusBox.parentNode.classList.toggle('on', filter !== defaultFilter() || !!special);
  if (sortBox.value !== sortBy) {
    sortBox.value = sortBy;
  }
  sortBox.parentNode.classList.toggle('on', sortBy !== 'manual');
  ['own', 'sev', 'pkg', 'src'].forEach(function (name) {
    var box = $('flt-' + name);
    if (box.value !== extraFilters[name]) {
      box.value = extraFilters[name];
    }
    box.parentNode.classList.toggle('on', !!extraFilters[name]);
  });
  var count = countExtraFilters();
  $('flt-clear').hidden = !(typeFilter || special || count || filter !== defaultFilter());
  var switcher = $('view');
  switcher.textContent = '';
  [
    ['list', T('view.list')],
    ['board', T('view.board')],
  ].forEach(function (choice) {
    var button = el('button', 'opt', choice[1]);
    button.setAttribute('aria-pressed', view === choice[0] ? 'true' : 'false');
    onClick(button, function () {
      if (button.disabled) {
        return;
      }
      if (view !== choice[0]) {
        view = choice[0];
        filter = view === 'board' ? 'all' : 'open';
        special = '';
      }
      saveSetting('view2', view);
      setTab('tasks');
      setTasksTab('items');
      renderAll();
    });
    switcher.appendChild(button);
  });
  syncViewToggle();
}
function matches(item, text) {
  if (!text) {
    return true;
  }
  text = text.toLowerCase();
  var earlier = symbolsOf(projectIdOf(item)).slice(1);
  return [
    keyOf(item),
    earlier
      .map(function (symbol) {
        return symbol + '-' + item.num;
      })
      .join(' '),
    item.title,
    item.desc,
    item.screen,
    item.device,
    item.note,
    item.answer,
    PACKAGE_LABELS[item.pkg],
    TYPE_LABELS[item.type],
    labelsOf(item).join(' '),
  ].some(function (value) {
    return (
      String(value || '')
        .toLowerCase()
        .indexOf(text) >= 0
    );
  });
}
function passesFilters(item) {
  if (sticky[item.id] && sticky[item.id] === viewKey() && !item.archived) {
    return true;
  }
  if (query) {
    if (!matches(item, query)) {
      return false;
    }
  } else if (releaseIdOf(item) !== selectedRelease) {
    return false;
  }
  if (typeFilter && item.type !== typeFilter) {
    return false;
  }
  if (
    ['own', 'sev', 'pkg', 'src'].some(function (name) {
      return extraFilters[name] && filterValueOf(item, name) !== extraFilters[name];
    })
  ) {
    return false;
  }
  if (special === 'blocker') {
    return !item.archived && OPEN_STATUSES[item.status] && Number(item.sev) === 1 && item.type !== 'request';
  }
  if (special === 'late') {
    return isOverdue(item);
  }
  if (filter === 'archive') {
    return !!item.archived;
  }
  if (item.archived) {
    return false;
  }
  if (isWaiting(item) && !query) {
    return false;
  }
  if (filter === 'all') {
    return true;
  }
  if (filter === 'open') {
    return item.status !== 'closed' && item.status !== 'wont';
  }
  if (filter === 'review') {
    return item.status === 'fixed';
  }
  return item.status === 'closed' || item.status === 'wont';
}
function numberOf(item) {
  return item.num || item._n || 0;
}
/* the shared manual order: rank is written when someone drags a card; until then a card stands by its number */
function rankOf(item) {
  return typeof item.rank === 'number' && isFinite(item.rank) ? item.rank : numberOf(item);
}
var SORTS = {
  manual: function (first, second) {
    return rankOf(first) - rankOf(second) || numberOf(first) - numberOf(second);
  },
  urgency: function (first, second) {
    return (
      (isOverdue(second) ? 1 : 0) - (isOverdue(first) ? 1 : 0) ||
      (first.sev || 4) - (second.sev || 4) ||
      String(first.due || '9999').localeCompare(String(second.due || '9999')) ||
      (second.reporters || 1) - (first.reporters || 1) ||
      (first.num || first._n) - (second.num || second._n)
    );
  },
  sev: function (first, second) {
    return (
      (first.sev || 4) - (second.sev || 4) ||
      (second.reporters || 1) - (first.reporters || 1) ||
      (first.num || first._n) - (second.num || second._n)
    );
  },
  due: function (first, second) {
    return (
      String(first.due || '9999').localeCompare(String(second.due || '9999')) ||
      (first.sev || 4) - (second.sev || 4) ||
      numberOf(first) - numberOf(second)
    );
  },
  updated: function (first, second) {
    return (
      String(second.updatedAt || '').localeCompare(String(first.updatedAt || '')) || numberOf(second) - numberOf(first)
    );
  },
  key: function (first, second) {
    return (first.num || first._n) - (second.num || second._n);
  },
};
