/* The controls above the list and in the tools tab: tabs, switches, filters, export. */
try {
  view =
    localStorage.getItem(CONFIG.storagePrefix + '_view2') ||
    (window.matchMedia && matchMedia('(max-width:960px)').matches ? 'list' : 'board');
} catch (error) {}
filter = view === 'board' ? 'all' : 'open';
$('items').addEventListener('focusout', function () {
  setTimeout(function () {
    if (pendingRender && !isTypingInTasks()) {
      renderItems();
    }
  }, 60);
});
$('inbox').addEventListener('focusout', function () {
  setTimeout(function () {
    if (pendingPanel.inbox && !isTypingIn('inbox')) {
      renderInbox();
    }
  }, 60);
});
$('relpanel').addEventListener('focusout', function () {
  setTimeout(function () {
    if (pendingPanel.relpanel && !isTypingIn('relpanel')) {
      renderReleasePanel();
    }
  }, 60);
});
['f-title', 'f-desc'].forEach(function (id) {
  var field = $(id);
  field.value = drafts[id] || '';
  field.addEventListener('input', function () {
    saveDraft(id, field.value);
  });
});
onClick($('tab-side'), function () {
  setTab('side');
});
$('keep-on').checked = keepOn();
$('keep-on').addEventListener('change', function () {
  saveSetting('keep', this.checked ? 'on' : 'off');
  if (!this.checked) {
    dropCache();
    try {
      localStorage.removeItem(CONFIG.storagePrefix + '_drafts');
    } catch (error) {}
  }
});
(function () {
  var box = $('egg-on');
  var button = $('egg-run');
  box.checked = eggOn();
  box.addEventListener('change', function () {
    saveSetting('egg', box.checked ? 'on' : 'off');
    if (!box.checked) {
      eggs.stop();
    }
  });
  onClick(button, function () {
    eggs.run((EGG_RULES[0] || {}).id);
  });
})();
onClick($('tt-items'), function () {
  setTasksTab('items');
});
onClick($('tt-inbox'), function () {
  setTasksTab('inbox');
});
setTasksTab('items');
onClick($('tab-tasks'), function () {
  setTab('tasks');
});
['vers', 'log', 'tools', 'diag'].forEach(function (name) {
  onClick($('tt-' + name), function () {
    setTasksTab(name);
    if (name === 'tools') {
      openBackups();
    }
  });
});
(function () {
  setTab(readSetting('tab', 'tasks'));
})();
$('agent-text').textContent = agentText();
$('agent-db-text').textContent = agentDbText();
fillSelect($('f-type'), TYPE_LABELS, 'task');
fillSelect($('f-sev'), SEVERITY_LABELS, 3);
fillSelect($('f-pkg'), PACKAGE_LABELS, 'general');
fillSelect($('f-source'), SOURCE_LABELS, 'other');
fillSelect($('f-owner'), OWNER_LABELS, 'none');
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
fillSelect($('me'), VIEWER_LABELS, viewerKey());
$('me').addEventListener('change', function () {
  saveSetting('me', this.value);
  renderInbox();
});
fillSelect($('flt-type'), Object.assign({ '': T('filter.all') }, TYPE_LABELS), '');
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
  var head = document.querySelector('.tasks-head>.thead');
  var top = document.createElement('div');
  top.id = 'topacts';
  top.className = 'topacts';
  top.setAttribute('role', 'group');
  top.setAttribute('aria-label', T('view.controls'));
  if (pane) {
    pane.appendChild(top);
  }
  var wide = window.matchMedia('(min-width:1180px)');
  function place() {
    var actions = document.querySelector('.tasks-actions');
    var switcher = $('view');
    if (!actions || !switcher || !pane) {
      return;
    }
    var dest = wide.matches ? top : head;
    if (actions.parentNode !== dest) {
      dest.appendChild(actions);
      dest.appendChild(switcher);
    }
  }
  place();
  if (wide.addEventListener) {
    wide.addEventListener('change', place);
  } else if (wide.addListener) {
    wide.addListener(place);
  }
})();
(function () {
  var pane = document.querySelector('#frames>[data-frame="side"]>.pane');
  if (!pane) {
    return;
  }
  ['a', 'b', 'c', 'd'].forEach(function (name) {
    var spacer = document.createElement('span');
    spacer.className = 'tsp tsp-' + name;
    spacer.setAttribute('aria-hidden', 'true');
    pane.appendChild(spacer);
  });
  var picker = document.createElement('div');
  picker.className = 'projpick';
  picker.id = 'projpick';
  var button = document.createElement('button');
  button.type = 'button';
  button.id = 'pp-btn';
  button.className = 'pp-btn';
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  onClick(button, function (event) {
    event.stopPropagation();
    toggleProjectMenu(button);
  });
  picker.appendChild(button);
  pane.appendChild(picker);
})();
$('flt-type').addEventListener('change', function () {
  typeFilter = this.value;
  renderAll();
});
$('flt-st').addEventListener('change', function () {
  filter = this.value;
  special = '';
  renderAll();
});
fillSelect($('flt-own'), Object.assign({ '': T('filter.all') }, OWNER_LABELS), '');
fillSelect($('flt-sev'), Object.assign({ '': T('filter.all') }, SEVERITY_LABELS), '');
fillSelect($('flt-pkg'), Object.assign({ '': T('filter.all') }, PACKAGE_LABELS), '');
fillSelect($('flt-src'), Object.assign({ '': T('filter.all') }, SOURCE_LABELS), '');
['own', 'sev', 'pkg', 'src'].forEach(function (name) {
  $('flt-' + name).addEventListener('change', function () {
    extraFilters[name] = this.value;
    renderAll();
  });
});
/* on a phone the filters, the sorting and the view open under this button */
(function () {
  var button = el('button', 'flt-btn');
  button.type = 'button';
  button.id = 'flt-btn';
  button.title = button.ariaLabel = T('page.filter_sort');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'fbar');
  button.append(el('span', 'flt-ico'));
  $('q').after(button);
  onClick(button, function () {
    var isOpen = document.querySelector('.thead').classList.toggle('flt-open');
    button.setAttribute('aria-expanded', isOpen);
  });
})();
onClick($('flt-clear'), function () {
  typeFilter = '';
  special = '';
  extraFilters = { own: '', sev: '', pkg: '', src: '' };
  filter = defaultFilter();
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
[
  ['copy-agent', 'copy-ok', 'agent-text', agentText],
  ['copy-agent-db', 'copy-db-ok', 'agent-db-text', agentDbText],
].forEach(function (copier) {
  onClick($(copier[0]), function () {
    var ok = $(copier[1]);
    // instructions without the board's own link would send an agent nowhere
    if (!HOME && !BOARD_URL) {
      tellBox(T('share.no_url_title'), T('share.no_url_text'));
      return;
    }
    function sel() {
      try {
        window.getSelection().selectAllChildren($(copier[2]));
      } catch (error) {}
      ok.textContent = T('common.copy_manually');
    }
    try {
      navigator.clipboard.writeText(copier[3]()).then(function () {
        ok.textContent = T('common.copied');
      }, sel);
    } catch (error) {
      sel();
    }
  });
});
onClick($('xp-copy'), copyAll);
onClick($('xp-md'), function () {
  saveFile(symbolOf(currentProjectId).toLowerCase() + '-board_' + timestampForFile() + '.md', exportMd(), 'xp-msg');
});
onClick($('xp-txt'), function () {
  saveFile(symbolOf(currentProjectId).toLowerCase() + '-board_' + timestampForFile() + '.txt', exportTxt(), 'xp-msg');
});
onClick($('xp-pdf'), exportPdf);
onClick($('bk2-now'), async function () {
  var button = this;
  button.disabled = true;
  backupMessage(T('backup.saving'));
  try {
    await makeBackup('manual');
    await pruneBackups();
    renderBackups();
    backupMessage(T('backup.saved'));
  } catch (error) {
    backupMessage(T('backup.failed', { why: (error && error.message) || (error && error.code) || T('common.error') }));
  }
  button.disabled = false;
});
$('bk2-file').addEventListener('change', function () {
  var file = this.files && this.files[0];
  var inp = this;
  if (!file) {
    return;
  }
  file
    .text()
    .then(function (text) {
      var copy = cleanBackup(JSON.parse(text));
      backupOpen = null;
      renderBackups();
      renderDiff(copy, copy.at);
      backupMessage('');
    })
    .catch(function (error) {
      backupMessage(T('backup.unreadable', { why: (error && error.message) || T('common.error') }));
    })
    .then(function () {
      inp.value = '';
    });
});
onClick($('bk-json'), function () {
  var full = isAllConfirmed();
  saveFile('board-backup_' + timestampForFile() + '.json', backupJson(), 'bk-msg').then(function () {
    if (!full) {
      $('bk-msg').textContent += ' · ' + T('load.not_confirmed');
    }
  });
});
onClick($('bk-csv'), function () {
  saveFile(
    symbolOf(currentProjectId).toLowerCase() + '-board-items_' + timestampForFile() + '.csv',
    backupCsv(),
    'bk-msg',
  );
});
