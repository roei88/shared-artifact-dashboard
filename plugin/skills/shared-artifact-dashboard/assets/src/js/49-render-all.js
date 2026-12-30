/* Drawing the whole page again, and what is at its top. */
// a refresh draws everything again, so on a big board a burst of changes from others must leave room
// between two of them: three times what the last one took
var refreshTimer = null;
var lastRenderMs = 0;
function scheduleRefresh() {
  if (refreshTimer) {
    return;
  }
  refreshTimer = setTimeout(
    function () {
      refreshTimer = null;
      var started = performance.now();
      refresh();
      restoreAfterFirstData();
      lastRenderMs = performance.now() - started;
    },
    Math.max(40, Math.min(2000, lastRenderMs * 3)),
  );
}
function refresh() {
  allItems = withUnsavedEdits('items').filter(function (item) {
    return !item.migrated;
  });
  allReleases = withUnsavedEdits('releases');
  allLogs = withUnsavedEdits('log');
  projects = withUnsavedEdits('projects');
  if (
    !listProjects().some(function (project) {
      return project.id === currentProjectId;
    }) &&
    (liveDocs.projects || noDb)
  ) {
    currentProjectId = MAIN_PROJECT.id;
    selectedRelease = '';
  }
  var isHere = function (entry) {
    return projectIdOf(entry) === currentProjectId;
  };
  items = allItems.filter(isHere);
  releases = allReleases.filter(isHere);
  logs = allLogs.filter(isHere);
  if (
    !selectedRelease ||
    selectedRelease === selAuto ||
    (selectedRelease !== NO_RELEASE &&
      !releases.some(function (release) {
        return release.id === selectedRelease;
      }))
  ) {
    var active = activeRelease();
    selectedRelease = selAuto = active ? active.id : NO_RELEASE;
  }
  renderAll();
}
function renderHeader() {
  var active = activeRelease();
  var live = releasedRelease();
  var line = $('vline');
  line.textContent = '';
  line.appendChild(el('span', 'vchip dev', T('rel.in_dev', { name: active ? active.name : '-' })));
  line.appendChild(el('span', 'vchip pub', T('rel.live', { name: live ? live.name : '-' })));
  var project = currentProject();
  var heading = document.querySelector('.ovr-top h1');
  if (heading) {
    heading.textContent = T('board.title', { name: project.name });
    heading.title = heading.textContent;
  }
  var logo = document.querySelector('.ovr-top .logo');
  if (logo) {
    var source = iconOf(project);
    if (logo.getAttribute('src') !== source) {
      logo.setAttribute('src', source);
    }
    logo.alt = project.name;
  }
  var agentBox = $('agent-text');
  if (agentBox) {
    agentBox.textContent = agentText();
  }
  var databaseBox = $('agent-db-text');
  if (databaseBox) {
    databaseBox.textContent = agentDbText();
  }
  renderProjectButton();
}
function syncViewToggle() {
  var switcher = $('view');
  var pane = $('pane-tasks');
  if (!switcher || !pane) {
    return;
  }
  var isOff = (pane.dataset.tt || 'items') !== 'items';
  switcher.classList.toggle('is-off', isOff);
  switcher.title = isOff ? T('view.only_tasks') : '';
  Array.prototype.forEach.call(switcher.querySelectorAll('button'), function (button) {
    button.disabled = isOff;
    if (isOff) {
      button.setAttribute('aria-disabled', 'true');
    } else {
      button.removeAttribute('aria-disabled');
    }
  });
}
function setTab(tab) {
  var shell = $('shell');
  if (!shell) {
    return;
  }
  if (tab !== 'side') {
    tab = 'tasks';
  }
  shell.dataset.tab = tab;
  ['side', 'tasks'].forEach(function (name) {
    var button = $('tab-' + name);
    if (button) {
      button.setAttribute('aria-pressed', name === tab ? 'true' : 'false');
    }
  });
  saveSetting('tab', tab);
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
