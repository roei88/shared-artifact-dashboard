/* Where the viewer was: kept across a reload of the page. */
/* a new version of the page reloads it for everyone who has it open: what this person was looking at and typing comes back */
var stateToRestore = null;
var started = false;
var FORM = [
  'f-type',
  'f-sev',
  'f-owner',
  'f-title',
  'f-desc',
  'f-pkg',
  'f-screen',
  'f-device',
  'f-source',
  'f-rep',
  'f-due',
  'f-labels',
];
function uiState() {
  var scrolls = {};
  var createBox = $('createbox');
  var form = null;
  Array.prototype.forEach.call(document.querySelectorAll('#items .col-b'), function (column) {
    if (column.scrollTop) {
      scrolls[column.dataset.col] = column.scrollTop;
    }
  });
  if (createBox && !createBox.hidden) {
    form = { rel: $('f-rel').value, v: {} };
    FORM.forEach(function (id) {
      form.v[id] = $(id).value;
    });
  }
  return {
    v: 1,
    at: Date.now(),
    selRel: selectedRelease === selAuto ? '' : selectedRelease,
    filter: filter,
    special: special,
    type: typeFilter,
    xf: extraFilters,
    query: query,
    tt: $('pane-tasks').dataset.tt || 'items',
    open: Object.keys(openDetails).filter(function (id) {
      return openDetails[id];
    }),
    unf: window.__ciUnf || {},
    float: floatId,
    cols: scrolls,
    form: form,
  };
}
function restoreUi(state) {
  if (!state || state.v !== 1) {
    return;
  }
  if (state.selRel) {
    selectedRelease = state.selRel;
  }
  if (/^(open|review|done|all|archive)$/.test(state.filter || '')) {
    filter = state.filter;
  }
  special = state.special || '';
  typeFilter = TYPE_LABELS[state.type] ? state.type : '';
  if (state.xf) {
    ['own', 'sev', 'pkg', 'src'].forEach(function (name) {
      extraFilters[name] = String(state.xf[name] || '');
    });
  }
  if (state.query) {
    query = String(state.query);
    $('q').value = query;
  }
  (state.open || []).forEach(function (id) {
    openDetails[id] = true;
  });
  window.__ciUnf = Object.assign({}, state.unf);
  if (/^(items|inbox|log|tools|diag|set)$/.test(state.tt || '')) {
    setTasksTab(state.tt);
  }
  stateToRestore = state;
  logStep('view restored after a page update');
}
function restoreAfterFirstData() {
  if (!stateToRestore || !liveDocs.items || !liveDocs.releases) {
    return;
  }
  var state = stateToRestore;
  stateToRestore = null;
  if (state.form) {
    $('createbox').hidden = false;
    fillSelect($('f-rel'), releaseChoices(), state.form.rel || releaseForNewTask());
    FORM.forEach(function (id) {
      if (state.form.v && state.form.v[id] != null) {
        $(id).value = state.form.v[id];
      }
    });
  }
  if (
    state.float &&
    items.some(function (item) {
      return item.id === state.float;
    })
  ) {
    floatId = state.float;
    renderTaskWindow(true);
  }
  /* last: the open form makes the columns shorter, and an earlier scroll is cut to the old height */
  Object.keys(state.cols || {}).forEach(function (name) {
    var column = document.querySelector('#items .col-b[data-col="' + name + '"]');
    if (column) {
      column.scrollTop = state.cols[name];
    }
  });
}
