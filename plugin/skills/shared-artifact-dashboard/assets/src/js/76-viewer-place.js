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
  var sc = {};
  var cb = $('createbox');
  var f = null;
  Array.prototype.forEach.call(document.querySelectorAll('#items .col-b'), function (b) {
    if (b.scrollTop) {
      sc[b.dataset.col] = b.scrollTop;
    }
  });
  if (cb && !cb.hidden) {
    f = { rel: $('f-rel').value, v: {} };
    FORM.forEach(function (k) {
      f.v[k] = $(k).value;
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
    open: Object.keys(openDetails).filter(function (k) {
      return openDetails[k];
    }),
    unf: window.__ciUnf || {},
    float: floatId,
    cols: sc,
    form: f,
  };
}
function restoreUi(d) {
  if (!d || d.v !== 1) {
    return;
  }
  if (d.selRel) {
    selectedRelease = d.selRel;
  }
  if (/^(open|review|done|all|archive)$/.test(d.filter || '')) {
    filter = d.filter;
  }
  special = d.special || '';
  typeFilter = TYPE_LABELS[d.type] ? d.type : '';
  if (d.xf) {
    ['own', 'sev', 'pkg', 'src'].forEach(function (k) {
      extraFilters[k] = String(d.xf[k] || '');
    });
  }
  if (d.query) {
    query = String(d.query);
    $('q').value = query;
  }
  (d.open || []).forEach(function (k) {
    openDetails[k] = true;
  });
  window.__ciUnf = Object.assign({}, d.unf);
  if (/^(items|inbox|log|tools|diag|set)$/.test(d.tt || '')) {
    setTasksTab(d.tt);
  }
  stateToRestore = d;
  logStep('view restored after a page update');
}
function restoreAfterFirstData() {
  if (!stateToRestore || !liveDocs.items || !liveDocs.releases) {
    return;
  }
  var d = stateToRestore;
  stateToRestore = null;
  if (d.form) {
    $('createbox').hidden = false;
    fillSelect($('f-rel'), releaseChoices(), d.form.rel || releaseForNewTask());
    FORM.forEach(function (k) {
      if (d.form.v && d.form.v[k] != null) {
        $(k).value = d.form.v[k];
      }
    });
  }
  if (
    d.float &&
    items.some(function (x) {
      return x.id === d.float;
    })
  ) {
    floatId = d.float;
    renderTaskWindow(true);
  }
  /* last: the open form makes the columns shorter, and an earlier scroll is cut to the old height */
  Object.keys(d.cols || {}).forEach(function (k) {
    var b = document.querySelector('#items .col-b[data-col="' + k + '"]');
    if (b) {
      b.scrollTop = d.cols[k];
    }
  });
}
