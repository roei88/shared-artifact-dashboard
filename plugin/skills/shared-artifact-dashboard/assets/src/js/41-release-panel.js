/* The panel of a release: its progress, its menu, and managing it. */
function progressOf(rid) {
  var its = itemsOf(rid).filter(function (i) {
    return !i.archived;
  });
  var done = its.filter(function (i) {
    return i.status === 'closed' || i.status === 'wont';
  }).length;
  return { done: done, total: its.length };
}
var newRel = null;
var mgrOpenId = '';
var showArchived = false; // the archived versions are open on the page of versions
var narrowScreen = window.matchMedia('(max-width: 1179px)');
narrowScreen.addEventListener('change', function () {
  closeProjectMenu();
  closeReleaseManager();
  renderReleasePanel();
});
// the button that makes a new version: in the bar, or under the list on the page of versions
var ADD_VERSION = '#relpanel .vb-add, #relpanel .vpage .rel.add';
function placeReleaseManager() {
  var d = document.querySelector('#relpanel details.mgr[open]');
  var g = document.querySelector('#relpanel .mgr-btn');
  if (!d) {
    return;
  }
  if (!g) {
    d.open = false;
    return;
  }
  var rc = g.getBoundingClientRect();
  placePanel(d, rc);
  d.style.insetInlineStart =
    Math.max(8, Math.min(Math.round(distanceFromSide(rc) - 140), innerWidth - d.offsetWidth - 8)) + 'px';
}
function closeReleaseManager() {
  var d = document.querySelector('#relpanel details.mgr[open]');
  if (d) {
    d.open = false;
  }
}
function closeNewRelease() {
  newRel = null;
  var np = $('nr-pop');
  if (np) {
    np.remove();
  }
  var ab = document.querySelector(ADD_VERSION);
  if (ab) {
    ab.focus();
  }
}
function placeNewRelease() {
  var np = $('nr-pop');
  if (!np) {
    return;
  }
  var a = document.querySelector(ADD_VERSION) || document.querySelector('#relpanel .vb-pick');
  if (!a) {
    return;
  }
  var rc = a.getBoundingClientRect();
  placePanel(np, rc);
  np.style.insetInlineStart =
    Math.max(8, Math.min(Math.round(distanceFromSide(rc) - 120), innerWidth - np.offsetWidth - 8)) + 'px';
}
// the field for the name of a new version and the switch for the tasks of the template
function newReleaseFields() {
  var row = el('div', 'row');
  var nameLabel = document.createElement('label');
  nameLabel.htmlFor = 'nr-name';
  nameLabel.textContent = T('field.name');
  var nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.id = 'nr-name';
  nameInput.value = newRel.name;
  nameInput.style.width = '7em';
  nameInput.addEventListener('input', function () {
    if (newRel) {
      newRel.name = nameInput.value;
    }
  });
  nameLabel.appendChild(nameInput);
  row.appendChild(nameLabel);
  var templateLabel = document.createElement('label');
  templateLabel.className = 'inline';
  var template = document.createElement('input');
  template.type = 'checkbox';
  template.id = 'nr-tpl';
  template.checked = newRel.tpl;
  template.addEventListener('change', function () {
    if (newRel) {
      newRel.tpl = template.checked;
    }
  });
  templateLabel.htmlFor = 'nr-tpl';
  templateLabel.appendChild(template);
  templateLabel.appendChild(document.createTextNode(T('rel.add_template')));
  row.appendChild(templateLabel);
  return { row: row, name: nameInput, template: template };
}
function newReleaseButtons(fields) {
  var row = el('div', 'row');
  var create = el('button', 'primary', T('common.create'));
  onClick(create, async function () {
    if (!canWrite || !db) {
      toast(T('msg.no_permission'));
      return;
    }
    if (create.disabled) {
      return;
    }
    create.disabled = true;
    create.textContent = T('common.creating');
    var name = fields.name.value;
    var withTemplate = fields.template.checked;
    newRel = null;
    try {
      await createRelease(name, withTemplate);
    } finally {
      create.disabled = false;
      create.textContent = T('common.create');
      var panel = $('nr-pop');
      if (panel) {
        panel.remove();
      }
    }
  });
  var cancel = el('button', null, T('common.cancel'));
  onClick(cancel, closeNewRelease);
  row.appendChild(create);
  row.appendChild(cancel);
  return row;
}
function showNewRelease() {
  closeReleaseManager();
  var panel = $('nr-pop');
  if (!panel) {
    panel = el('div', 'nr-pop');
    panel.id = 'nr-pop';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', T('rel.new'));
    document.body.appendChild(panel);
  }
  panel.textContent = '';
  var last = sortedReleases().slice(-1)[0];
  if (!newRel) {
    newRel = { name: nextName(last && last.name), tpl: true };
  }
  panel.appendChild(el('h3', null, T('rel.new')));
  var fields = newReleaseFields();
  panel.appendChild(fields.row);
  panel.appendChild(newReleaseButtons(fields));
  placeNewRelease();
  setTimeout(function () {
    try {
      fields.name.focus();
      fields.name.select();
    } catch (error) {}
  }, 0);
}
function createReleaseButton(label) {
  var button = el('button', 'vb-name vb-pick', label + ' ▾');
  button.title = T('rel.pick_tip');
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  onClick(button, function (event) {
    event.stopPropagation();
    toggleReleaseMenu(button);
  });
  return button;
}
function createAddReleaseButton() {
  var button = el('button', 'vb-ico vb-add', '+');
  button.title = T('rel.new');
  button.setAttribute('aria-label', T('rel.new'));
  onClick(button, function () {
    closeReleaseMenu();
    showNewRelease();
  });
  return button;
}
function closeReleaseMenu() {
  var menu = $('vb-menu');
  if (menu) {
    menu.remove();
  }
  Array.prototype.forEach.call(document.querySelectorAll('.vb-pick'), function (button) {
    button.setAttribute('aria-expanded', 'false');
  });
}
// a version in the menu; choosing it shows it
function releaseMenuEntry(release, classes) {
  var button = el('button', 'rel' + classes);
  button.setAttribute('role', 'menuitemradio');
  button.setAttribute('aria-checked', selectedRelease === release.id ? 'true' : 'false');
  onClick(button, function () {
    var onPage = !!button.closest('#relpanel .vpage');
    closeReleaseMenu();
    newRel = null;
    selectedRelease = release.id;
    renderAll();
    var card = onPage && document.querySelector('#relpanel .vcard');
    if (card) {
      card.focus({ preventScroll: true });
    }
  });
  return button;
}
function openReleaseEntry(release) {
  var progress = progressOf(release.id);
  var chosen = selectedRelease === release.id ? ' on' : '';
  var button = releaseMenuEntry(release, chosen + (release.status ? ' ' + release.status : ''));
  var none = release.id === NO_RELEASE;
  if (none) {
    button.classList.add('norel');
  }
  var name = el('b', null, none ? T('rel.none') : release.name);
  name.dir = 'auto'; // a long name is cut at its own end
  button.appendChild(name);
  var said = none
    ? T('rel.items', { n: progress.total })
    : RELEASE_STATUS_LABELS[release.status] + ' · ' + progress.done + '/' + progress.total;
  button.appendChild(el('span', 'rs', said));
  var bar = el('span', 'rbar');
  var filled = el('i');
  filled.style.width = (progress.total ? Math.round((100 * progress.done) / progress.total) : 0) + '%';
  bar.appendChild(filled);
  button.appendChild(bar);
  return button;
}
// an archived version, and the button that brings it back
function addArchivedEntry(menu, release) {
  var progress = progressOf(release.id);
  var button = releaseMenuEntry(release, ' archived' + (selectedRelease === release.id ? ' on' : ''));
  button.appendChild(el('b', null, release.name));
  button.appendChild(el('span', 'rs', T('rel.archived_progress', { done: progress.done, total: progress.total })));
  menu.appendChild(button);
  var restore = el('button', 'rel restore', '↩ ' + T('rel.bring_back', { name: release.name }));
  restore.setAttribute('role', 'menuitem');
  onClick(restore, function () {
    closeReleaseMenu();
    selectedRelease = release.id;
    archiveRelease(release, false);
  });
  menu.appendChild(restore);
}
function releaseMenu() {
  var menu = el('div', 'vb-menu');
  menu.id = 'vb-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', T('rel.all'));
  sortedReleases()
    .filter(function (release) {
      return release.status !== 'archived';
    })
    .concat([{ id: NO_RELEASE, name: T('rel.none'), status: '' }])
    .forEach(function (release) {
      menu.appendChild(openReleaseEntry(release));
    });
  var archived = sortedReleases().filter(function (release) {
    return release.status === 'archived';
  });
  if (archived.length) {
    menu.appendChild(el('div', 'vb-sec', T('rel.archived_head')));
    archived.forEach(function (release) {
      addArchivedEntry(menu, release);
    });
  }
  var add = el('button', 'rel add', T('rel.add'));
  add.setAttribute('role', 'menuitem');
  onClick(add, function () {
    closeReleaseMenu();
    showNewRelease();
  });
  menu.appendChild(add);
  return menu;
}
function toggleReleaseMenu(opener, keepFocus) {
  if ($('vb-menu')) {
    closeReleaseMenu();
    return;
  }
  var menu = releaseMenu();
  document.body.appendChild(menu);
  placeReleaseMenu();
  opener.setAttribute('aria-expanded', 'true');
  if (!keepFocus) {
    var first = menu.querySelector('.rel.on') || menu.firstChild;
    if (first) {
      first.focus();
    }
  }
}
document.addEventListener('click', function (event) {
  var manager = document.querySelector('#relpanel details.mgr[open]');
  var onItsButton = event.target.closest && event.target.closest('.mgr-btn,.vb-del');
  if (manager && !manager.contains(event.target) && !onItsButton) {
    manager.open = false;
  }
  var panel = $('nr-pop');
  var onAdd = event.target.closest && event.target.closest('.vb-add,.rel.add');
  if (panel && !panel.contains(event.target) && !onAdd) {
    closeNewRelease();
  }
});
document.addEventListener('keydown', function (event) {
  if (event.key !== 'Escape') {
    return;
  }
  var manager = document.querySelector('#relpanel details.mgr[open]');
  if (manager) {
    manager.open = false;
    var button = document.querySelector('#relpanel .mgr-btn');
    if (button) {
      button.focus();
    }
  }
  if ($('nr-pop')) {
    closeNewRelease();
  }
});
window.addEventListener('resize', function () {
  placeReleaseManager();
  placeNewRelease();
});
document.addEventListener('click', function (event) {
  var menu = $('vb-menu');
  if (menu && !menu.contains(event.target) && !(event.target.closest && event.target.closest('.vb-pick'))) {
    closeReleaseMenu();
  }
});
document.addEventListener('keydown', function (event) {
  var menu = $('vb-menu');
  if (!menu) {
    return;
  }
  if (event.key === 'Escape') {
    closeReleaseMenu();
    var opener = document.querySelector('.vb-pick');
    if (opener) {
      opener.focus();
    }
    return;
  }
  moveWithArrows(menu, event);
});
function placeReleaseMenu() {
  var menu = $('vb-menu');
  var opener = document.querySelector('#relpanel .vb-pick');
  if (!menu) {
    return;
  }
  if (!opener) {
    closeReleaseMenu();
    return;
  }
  var rect = opener.getBoundingClientRect();
  placePanel(menu, rect);
  menu.style.insetInlineStart = Math.max(8, Math.round(distanceFromSide(rect))) + 'px';
}
window.addEventListener('resize', placeReleaseMenu);
function renderReleasePanel() {
  var reopen = !!$('vb-menu');
  var held = pageFocus();
  drawReleasePanel();
  restorePageFocus(held);
  setTimeout(placeReleaseManager, 0);
  if (reopen && !$('vb-menu')) {
    var opener = document.querySelector('#relpanel .vb-pick');
    if (opener) {
      toggleReleaseMenu(opener, true);
    }
  }
}
// the bar that is shown for the tasks that belong to no version; `card`: as a card of the page of versions
function noReleaseBar(card) {
  var bar = el('div', 'title-row verbar st-none');
  bar.appendChild(card ? el('h3', 'vb-name', T('rel.none')) : createReleaseButton(T('rel.none')));
  var count = itemsOf(NO_RELEASE).filter(function (item) {
    return !item.archived;
  }).length;
  bar.appendChild(el('span', 'vb-f', T('rel.none_note', { n: count, norel_ex: T('hint.no_release_example') })));
  if (!card) {
    bar.appendChild(createAddReleaseButton());
  }
  return bar;
}
// name, status, dates and progress of a version
function releaseFacts(release, card) {
  var progress = progressOf(release.id);
  var percent = progress.total ? Math.round((100 * progress.done) / progress.total) : 0;
  var bar = el('div', 'title-row verbar st-' + release.status);
  var status = RELEASE_STATUS_LABELS[release.status];
  var name = release.name;
  var done = progress.done;
  var total = progress.total;
  bar.style.setProperty('--p', percent + '%');
  bar.setAttribute('role', 'group');
  bar.setAttribute(
    'aria-label',
    T('rel.summary', { name: name, status: status, done: done, total: total, percent: percent }),
  );
  var title = T('rel.name', { name: release.name });
  bar.appendChild(card ? el('h3', 'vb-name', title) : createReleaseButton(title));
  bar.appendChild(el('span', 'vb-st', status));
  if (release.targetDate) {
    bar.appendChild(el('span', 'vb-f', T('rel.due', { date: formatDate(release.targetDate) })));
  }
  if (release.releasedAt) {
    bar.appendChild(el('span', 'vb-f', T('rel.released_on', { date: formatDate(release.releasedAt) })));
  }
  if (release.build) {
    bar.appendChild(el('span', 'vb-f', T('rel.build', { build: release.build })));
  }
  if (card) {
    var line = el('span', 'vb-bar');
    line.appendChild(el('i'));
    line.firstChild.style.width = percent + '%';
    bar.appendChild(line);
  }
  bar.appendChild(el('span', 'vb-f vb-prog', T('rel.progress', { done: progress.done, total: progress.total })));
  bar.appendChild(el('b', 'vb-pct', percent + '%'));
  bar.title = T('rel.progress_label', { name: name, done: done, total: total, percent: percent });
  return bar;
}
// the buttons of the bar: manage, a new version, archive and delete. On a card they are three, with words
function addReleaseButtons(bar, release, manager, card) {
  var manage = el('button', 'vb-ico mgr-btn', card ? T('rel.do_manage') : null);
  manage.title = T('rel.manage_tip', { name: release.name });
  if (card) {
    manage.setAttribute('aria-label', T('rel.manage', { name: release.name }));
  } else {
    manage.appendChild(document.createTextNode('⚙'));
    manage.appendChild(el('span', 'sr', ' ' + T('rel.manage', { name: release.name })));
  }
  manage.setAttribute('aria-expanded', 'false');
  onClick(manage, function () {
    closeReleaseMenu();
    manager.box.open = !manager.box.open;
    manage.setAttribute('aria-expanded', manager.box.open ? 'true' : 'false');
  });
  bar.appendChild(manage);
  if (!card) {
    bar.appendChild(createAddReleaseButton());
  }
  var archived = release.status === 'archived';
  var archive = el('button', 'vb-ico vb-arc');
  var name = release.name;
  archive.title = archived ? T('rel.bring_back_label', { name: name }) : T('rel.archive_label', { name: name });
  archive.setAttribute('aria-label', archive.title);
  if (card) {
    archive.textContent = archived ? T('rel.do_back') : T('rel.do_archive');
  } else {
    archive.innerHTML = ICON_ARC;
  }
  if (archived) {
    archive.classList.add('on');
  }
  onClick(archive, function () {
    closeReleaseMenu();
    archiveRelease(release, !archived);
  });
  bar.appendChild(archive);
  var remove = el('button', 'vb-ico vb-del');
  remove.title = T('rel.delete_tip', { name: release.name });
  remove.setAttribute('aria-label', T('rel.delete_label', { name: release.name }));
  if (card) {
    remove.textContent = T('common.delete');
  } else {
    remove.innerHTML = ICON_DEL;
  }
  onClick(remove, function () {
    closeReleaseMenu();
    manager.box.open = true;
    manage.setAttribute('aria-expanded', 'true');
    manager.deleteButton.click();
    try {
      manager.confirmDelete.scrollIntoView({ block: 'nearest' });
    } catch (error) {}
  });
  bar.appendChild(remove);
}
// what happens when the managing panel opens or closes
function managerToggled(box, release) {
  mgrOpenId = box.open ? release.id : '';
  var opener = document.querySelector('#relpanel .mgr-btn');
  if (opener) {
    opener.setAttribute('aria-expanded', box.open ? 'true' : 'false');
  }
  if (!box.open) {
    return;
  }
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', T('rel.manage', { name: release.name }));
  setTimeout(function () {
    var field = box.querySelector('input,select');
    if (field && !box.contains(document.activeElement)) {
      field.focus({ preventScroll: true });
    }
  }, 0);
  placeReleaseManager();
  if (!box.querySelector('.mgr-x')) {
    var close = el('button', 'mgr-x', '✕');
    close.setAttribute('aria-label', T('rel.manage_close'));
    onClick(close, function () {
      box.open = false;
      if (opener) {
        opener.focus();
      }
    });
    box.insertBefore(close, box.children[1] || null);
  }
}
// the target date and the status of a version
function releaseStateFields(release) {
  var grid = el('div', 'grid');
  grid.style.marginTop = '8px';
  var dateLabel = document.createElement('label');
  dateLabel.htmlFor = 'r-date';
  dateLabel.textContent = T('field.due');
  dateLabel.appendChild(
    dateField('r-date', release.targetDate, async function (value) {
      var date = value ? formatDate(value) : T('common.removed');
      if (await updateDoc('releases', release.id, { targetDate: value })) {
        toast(T('rel.due_set', { name: release.name, date: date }));
      }
    }),
  );
  grid.appendChild(dateLabel);
  var stateLabel = document.createElement('label');
  stateLabel.htmlFor = 'r-st';
  stateLabel.textContent = T('rel.state');
  var select = document.createElement('select');
  select.id = 'r-st';
  fillSelect(select, RELEASE_STATUS_LABELS, release.status);
  select.addEventListener('change', function () {
    changeReleaseState(release, select);
  });
  stateLabel.appendChild(select);
  grid.appendChild(stateLabel);
  return grid;
}
async function changeReleaseState(release, select) {
  var value = select.value;
  if (value === 'archived') {
    select.value = release.status;
    archiveRelease(release, true);
    return;
  }
  if (value !== 'released') {
    updateDoc('releases', release.id, { status: value }, T('action.rel_state'));
    return;
  }
  var yes = await confirmBox({
    title: T('rel.release_title', { name: release.name }),
    text: T('rel.release_text'),
    ok: T('rel.release_yes'),
  });
  if (yes) {
    releaseVersion(release);
  } else {
    select.value = release.status;
  }
}
// the question before a release: what happens to the tasks that are still open
function askAboutOpenTasks(box, release, tasks) {
  box.textContent = '';
  var open = tasks.filter(function (item) {
    return OPEN_STATUSES[item.status];
  });
  var following = sortedReleases().filter(function (other) {
    return (other.order || 0) > (release.order || 0) && (other.status === 'planned' || other.status === 'active');
  })[0];
  box.appendChild(el('p', 'small', open.length ? T('rel.open_left', { n: open.length }) : T('rel.all_done')));
  var row = el('div', 'row');
  if (open.length && following) {
    var move = el('button', 'primary', T('rel.release_move', { name: following.name }));
    onClick(move, function () {
      releaseVersion(release, following.id);
    });
    row.appendChild(move);
  }
  var keep = el(
    'button',
    open.length && following ? null : 'primary',
    open.length ? T('rel.release_keep') : T('rel.release_do'),
  );
  onClick(keep, function () {
    releaseVersion(release, null);
  });
  row.appendChild(keep);
  var cancel = el('button', null, T('common.cancel'));
  onClick(cancel, function () {
    box.hidden = true;
  });
  row.appendChild(cancel);
  if (open.length && !following) {
    box.appendChild(el('p', 'small muted', T('rel.need_next')));
  }
  box.appendChild(row);
  box.hidden = false;
}
// copies the titles of what was done, for the notes of the release
function copyReleaseNotes(release, tasks) {
  var done = tasks
    .filter(function (item) {
      return item.status === 'closed' && item.type !== 'request';
    })
    .map(function (item) {
      return '- ' + item.title;
    });
  var notes = T('rel.notes', { name: release.name, list: done.length ? done.join('\n') : T('rel.notes_empty') });
  try {
    navigator.clipboard.writeText(notes).then(
      function () {
        toast(T('common.copied'));
      },
      function () {
        toast(notes);
      },
    );
  } catch (error) {
    toast(notes);
  }
}
// the question before a deletion; every task of the version counts, also an archived one
function askAboutDeletion(box, release) {
  var tasks = items.filter(function (item) {
    return item.release === release.id;
  });
  box.textContent = '';
  var row = el('div', 'row');
  var name = release.name;
  var question = tasks.length
    ? T('rel.delete_what', { name: name, n: tasks.length })
    : T('rel.delete_title', { name: name });
  box.appendChild(el('p', 'small', question));
  function choice(classes, text, withItems) {
    var button = el('button', classes, text);
    onClick(button, function () {
      deleteRelease(release, withItems);
    });
    row.appendChild(button);
  }
  if (tasks.length) {
    choice(null, T('rel.delete_move'), false);
    choice('danger solid', T('rel.delete_all', { n: tasks.length }), true);
  } else {
    choice('danger solid', T('common.delete_yes'), false);
  }
  var cancel = el('button', null, T('common.cancel'));
  onClick(cancel, function () {
    box.hidden = true;
  });
  row.appendChild(cancel);
  box.appendChild(row);
  box.hidden = false;
}
// the panel that manages a version: date, status, release, notes and deletion
function releaseManager(release) {
  var box = document.createElement('details');
  box.className = 'mgr';
  if (mgrOpenId === release.id) {
    box.open = true;
  }
  box.addEventListener('toggle', function () {
    managerToggled(box, release);
  });
  box.appendChild(el('summary', 'mgr-sum', '⚙ ' + T('rel.manage', { name: release.name })));
  box.appendChild(el('b', 'mgr-h', T('rel.manage', { name: release.name })));
  box.appendChild(releaseStateFields(release));
  var tasks = itemsOf(release.id).filter(function (item) {
    return !item.archived;
  });
  var actions = el('div', 'row');
  actions.style.marginTop = '8px';
  if (release.status === 'active' || release.status === 'planned') {
    var releaseButton = el('button', 'primary', T('rel.release'));
    var confirmRelease = el('div', 'list confirm');
    confirmRelease.hidden = true;
    onClick(releaseButton, function () {
      askAboutOpenTasks(confirmRelease, release, tasks);
    });
    actions.appendChild(releaseButton);
    box.appendChild(actions);
    box.appendChild(confirmRelease);
  }
  var notes = el('button', null, T('rel.notes_copy'));
  onClick(notes, function () {
    copyReleaseNotes(release, tasks);
  });
  actions.appendChild(notes);
  var deleteButton = el('button', 'danger', T('rel.delete'));
  var confirmDelete = el('div', 'list confirm');
  confirmDelete.hidden = true;
  onClick(deleteButton, function () {
    askAboutDeletion(confirmDelete, release);
  });
  actions.appendChild(deleteButton);
  if (!actions.parentNode) {
    box.appendChild(actions);
  }
  box.appendChild(confirmDelete);
  return { box: box, deleteButton: deleteButton, confirmDelete: confirmDelete };
}
/* the page of versions. A wide screen has the list in a tab of its own, the chosen one marked. A narrow one has the row of
   the project, then the list; the chosen version is not a row: its card stands in its place */
function versionList() {
  var list = el('div', 'vb-menu vpage');
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', T('rel.all'));
  return list;
}
function versionsOf(archived) {
  return sortedReleases().filter(function (release) {
    return (release.status === 'archived') === archived;
  });
}
function versionsTab(panel) {
  var list = versionList();
  versionsOf(false)
    .concat([{ id: NO_RELEASE, name: T('rel.none'), status: '' }])
    .forEach(function (release) {
      list.appendChild(openReleaseEntry(release));
    });
  asList(list);
  panel.appendChild(list);
}
function versionCard(release) {
  var card = el('div', 'vcard');
  card.tabIndex = -1;
  if (release.id === NO_RELEASE) {
    card.appendChild(noReleaseBar(true));
    return card;
  }
  var bar = releaseFacts(release, true);
  var manager = releaseManager(release);
  addReleaseButtons(bar, release, manager, true);
  card.append(bar, manager.box);
  return card;
}
// "Archived (n)" opens and closes them in place; a chosen one is shown also when they are closed
function addArchived(list) {
  var archived = versionsOf(true);
  if (!archived.length) {
    return;
  }
  var chosen = archived.some(function (release) {
    return release.id === selectedRelease;
  });
  var open = showArchived || chosen;
  var toggle = el('button', 'rel vb-arch-toggle', T('rel.archived_n', { n: archived.length }));
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  onClick(toggle, function () {
    showArchived = !open;
    renderReleasePanel();
  });
  list.appendChild(toggle);
  if (!open) {
    return;
  }
  archived.forEach(function (release) {
    if (release.id === selectedRelease) {
      list.appendChild(versionCard(release));
    } else {
      addArchivedEntry(list, release);
    }
  });
}
function narrowVersions(panel) {
  var list = versionList();
  versionsOf(false)
    .concat([{ id: NO_RELEASE, name: T('rel.none'), status: '' }])
    .forEach(function (release) {
      list.appendChild(release.id === selectedRelease ? versionCard(release) : openReleaseEntry(release));
    });
  var add = el('button', 'rel add', T('rel.add'));
  onClick(add, function () {
    closeReleaseMenu();
    showNewRelease();
  });
  list.appendChild(add);
  addArchived(list);
  asList(list);
  panel.append(projectRow(), list);
}
// the entries are those of the menus; on a page they are buttons that Tab reaches, and the chosen one is marked
function asList(list) {
  Array.prototype.forEach.call(list.children, function (entry) {
    if (entry.getAttribute('aria-checked') === 'true') {
      entry.setAttribute('aria-current', 'true');
    }
    entry.removeAttribute('role');
    entry.removeAttribute('aria-checked');
  });
}
var PAGE_LISTS = '#relpanel .vpage > button, #lp-vers .vpage > button';
function entryName(entry) {
  return (entry.querySelector('b') || entry).textContent;
}
// what of the page of versions has the focus: found again after the page is drawn anew
function pageFocus() {
  var at = document.activeElement;
  if (!at || !at.closest) {
    return null;
  }
  if (at.id === 'pp-row') {
    return { selector: '#pp-row' };
  }
  if (at.closest('.vcard')) {
    if (at.classList.contains('vcard')) {
      return { selector: '#relpanel .vcard' };
    }
    var own = ['mgr-btn', 'vb-arc', 'vb-del'].filter(function (name) {
      return at.classList.contains(name);
    })[0];
    return own ? { selector: '#relpanel .vcard .' + own } : null;
  }
  var box = at.closest('.vpage');
  return box ? { box: box.parentElement.id, name: entryName(at) } : null;
}
function restorePageFocus(held) {
  if (!held) {
    return;
  }
  var again = held.selector
    ? document.querySelector(held.selector)
    : Array.prototype.filter.call(document.querySelectorAll(PAGE_LISTS), function (entry) {
        return entry.closest('.vpage').parentElement.id === held.box && entryName(entry) === held.name;
      })[0];
  if (again) {
    again.focus({ preventScroll: true });
  }
}
function drawReleasePanel() {
  if (isTypingIn('relpanel')) {
    pendingPanel.relpanel = true;
    return;
  }
  pendingPanel.relpanel = false;
  var panel = $('relpanel');
  panel.textContent = '';
  closeReleaseMenu();
  $('lp-vers').textContent = '';
  versionsTab($('lp-vers'));
  if (newRel && !$('nr-pop')) {
    setTimeout(showNewRelease, 0);
  }
  if (narrowScreen.matches) {
    narrowVersions(panel);
    return;
  }
  if (selectedRelease === NO_RELEASE) {
    panel.appendChild(noReleaseBar());
    return;
  }
  var release = releases.filter(function (other) {
    return other.id === selectedRelease;
  })[0];
  if (!release) {
    return;
  }
  var bar = releaseFacts(release);
  var manager = releaseManager(release);
  addReleaseButtons(bar, release, manager);
  panel.appendChild(bar);
  panel.appendChild(manager.box);
}
