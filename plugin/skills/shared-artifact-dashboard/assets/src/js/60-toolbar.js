/* The controls above the list and in the tools tab: tabs, switches, filters, export. */
try {
  view =
    localStorage.getItem(CONFIG.storagePrefix + '_view2') ||
    (window.matchMedia && matchMedia('(max-width:960px)').matches ? 'list' : 'board');
} catch (e) {}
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
  var e = $(id);
  e.value = drafts[id] || '';
  e.addEventListener('input', function () {
    saveDraft(id, e.value);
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
  onClick(b, function () {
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
['log', 'tools', 'diag'].forEach(function (k) {
  onClick($('tt-' + k), function () {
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
  onClick(b, function (e) {
    e.stopPropagation();
    toggleProjectMenu();
  });
  w.appendChild(b);
  pane.appendChild(w);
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
['own', 'sev', 'pkg', 'src'].forEach(function (k) {
  $('flt-' + k).addEventListener('change', function () {
    extraFilters[k] = this.value;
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
  onClick(b, function () {
    var o = document.querySelector('.thead').classList.toggle('flt-open');
    b.setAttribute('aria-expanded', o);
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
].forEach(function (c) {
  onClick($(c[0]), function () {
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
onClick($('xp-copy'), copyAll);
onClick($('xp-md'), function () {
  saveFile(symbolOf(currentProjectId).toLowerCase() + '-board_' + timestampForFile() + '.md', exportMd(), 'xp-msg');
});
onClick($('xp-txt'), function () {
  saveFile(symbolOf(currentProjectId).toLowerCase() + '-board_' + timestampForFile() + '.txt', exportTxt(), 'xp-msg');
});
onClick($('xp-pdf'), exportPdf);
onClick($('bk2-now'), async function () {
  var b = this;
  b.disabled = true;
  backupMessage(T('backup.saving'));
  try {
    await makeBackup('manual');
    await pruneBackups();
    renderBackups();
    backupMessage(T('backup.saved'));
  } catch (e) {
    backupMessage(T('backup.failed', { why: (e && e.message) || (e && e.code) || T('common.error') }));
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
      backupOpen = null;
      renderBackups();
      renderDiff(d, d.at);
      backupMessage('');
    })
    .catch(function (e) {
      backupMessage(T('backup.unreadable', { why: (e && e.message) || T('common.error') }));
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
