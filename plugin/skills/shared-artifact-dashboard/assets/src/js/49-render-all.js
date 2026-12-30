/* Drawing the whole page again, and what is at its top. */
/* a refresh draws everything again, so on a big board a burst of changes from others must leave room between two of them: three times what the last one took */
var refreshTimer = null;
var lastRenderMs = 0;
function scheduleRefresh() {
  if (refreshTimer) {
    return;
  }
  refreshTimer = setTimeout(
    function () {
      refreshTimer = null;
      var t = performance.now();
      refresh();
      restoreAfterFirstData();
      lastRenderMs = performance.now() - t;
    },
    Math.max(40, Math.min(2000, lastRenderMs * 3)),
  );
}
function refresh() {
  allItems = withUnsavedEdits('items').filter(function (i) {
    return !i.migrated;
  });
  allReleases = withUnsavedEdits('releases');
  allLogs = withUnsavedEdits('log');
  projects = withUnsavedEdits('projects');
  if (
    !listProjects().some(function (q) {
      return q.id === currentProjectId;
    }) &&
    (liveDocs.projects || noDb)
  ) {
    currentProjectId = MAIN_PROJECT.id;
    selectedRelease = '';
  }
  var inP = function (x) {
    return projectIdOf(x) === currentProjectId;
  };
  items = allItems.filter(inP);
  releases = allReleases.filter(inP);
  logs = allLogs.filter(inP);
  if (
    !selectedRelease ||
    selectedRelease === selAuto ||
    (selectedRelease !== NO_RELEASE &&
      !releases.some(function (r) {
        return r.id === selectedRelease;
      }))
  ) {
    var a = activeRelease();
    selectedRelease = selAuto = a ? a.id : NO_RELEASE;
  }
  renderAll();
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
function renderAll() {
  setTimeout(renderTaskWindow, 0);
  renderAside();
  numberItems();
  renderHeader();
  renderReleasePanel();
  renderInbox();
  renderFilters();
  renderItems();
  renderLog();
  renderCounts();
  logStep('render ' + items.length);
}
