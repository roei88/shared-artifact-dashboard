/* Choosing a project, and the form that makes or edits one. */
function renderProjectButton() {
  var button = $('pp-btn');
  if (!button) {
    return;
  }
  var project = currentProject();
  button.textContent = '';
  var image = document.createElement('img');
  image.src = iconOf(project);
  image.alt = '';
  button.appendChild(image);
  button.appendChild(el('span', 'pp-k', T('project.label')));
  button.appendChild(el('b', 'pp-sym', project.symbol));
  button.title = T('project.pick_tip', { name: project.name, symbol: project.symbol });
  button.setAttribute('aria-label', T('project.pick_label', { name: project.name, symbol: project.symbol }));
}
/* two buttons open the menu: that of the top line, and on a narrow screen the row of the page of versions. Kept by id:
   the page draws the row anew */
var menuOpenerId = 'pp-btn';
function closeProjectMenu() {
  var menu = $('pp-menu');
  if (menu) {
    menu.remove();
  }
  var button = $(menuOpenerId);
  if (button) {
    button.setAttribute('aria-expanded', 'false');
  }
}
function placeProjectMenu() {
  var menu = $('pp-menu');
  var button = $(menuOpenerId);
  if (!menu || !button) {
    return;
  }
  var rect = button.getBoundingClientRect();
  menu.style.top = Math.round(rect.bottom + 4) + 'px';
  if (narrowScreen.matches) {
    // as wide as the page, and scrolls inside
    menu.style.insetInline = '8px';
    menu.style.maxHeight = Math.round(Math.min(innerHeight * 0.7, innerHeight - rect.bottom - 12)) + 'px';
    return;
  }
  menu.style.maxHeight = '';
  menu.style.insetInline =
    'auto ' + Math.max(8, Math.min(Math.round(distanceFromSide(rect, 1)), innerWidth - menu.offsetWidth - 8)) + 'px';
}
/* the row of the project on the page of versions of a narrow screen */
function projectRow() {
  var project = currentProject();
  var row = el('button', 'pp-row');
  row.type = 'button';
  row.id = 'pp-row';
  var image = document.createElement('img');
  image.src = iconOf(project);
  image.alt = '';
  row.append(
    image,
    el('span', 'pp-name', project.name),
    el('b', 'pp-sym', project.symbol),
    el('span', 'pp-arrow', '▾'),
  );
  row.setAttribute('aria-haspopup', 'menu');
  row.setAttribute('aria-expanded', $('pp-menu') && menuOpenerId === 'pp-row' ? 'true' : 'false');
  row.setAttribute('aria-label', T('project.pick_label', { name: project.name, symbol: project.symbol }));
  onClick(row, function (event) {
    event.stopPropagation();
    toggleProjectMenu(row);
  });
  return row;
}
/* an entry for each project, then new and edit: the menu of either button */
function fillProjects(menu) {
  listProjects().forEach(function (project) {
    var entry = el('button', 'rel pp-it' + (project.id === currentProjectId ? ' on' : ''));
    entry.setAttribute('role', 'menuitemradio');
    entry.setAttribute('aria-checked', project.id === currentProjectId ? 'true' : 'false');
    var image = document.createElement('img');
    image.src = iconOf(project);
    image.alt = '';
    entry.appendChild(image);
    entry.appendChild(el('b', null, project.name));
    entry.appendChild(
      el(
        'span',
        'rs',
        project.symbol +
          ' · ' +
          T('count.tasks', {
            n: allItems.filter(function (item) {
              return projectIdOf(item) === project.id && !item.archived;
            }).length,
          }),
      ),
    );
    onClick(entry, function () {
      closeProjectMenu();
      switchProject(project.id);
      var opener = $(menuOpenerId);
      if (opener) {
        opener.focus();
      }
    });
    menu.appendChild(entry);
  });
  var addButton = el('button', 'rel add', T('project.add'));
  addButton.setAttribute('role', 'menuitem');
  onClick(addButton, function () {
    closeProjectMenu();
    openProjectForm(null);
  });
  menu.appendChild(addButton);
  var editButton = el('button', 'rel pp-edit', T('project.edit_name', { name: currentProject().name }));
  editButton.setAttribute('role', 'menuitem');
  onClick(editButton, function () {
    closeProjectMenu();
    openProjectForm(currentProject());
  });
  menu.appendChild(editButton);
}
function toggleProjectMenu(opener) {
  if ($('pp-menu')) {
    closeProjectMenu();
    return;
  }
  closeReleaseMenu();
  menuOpenerId = opener.id;
  var menu = el('div', 'vb-menu pp-menu');
  menu.id = 'pp-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', T('project.all'));
  fillProjects(menu);
  document.body.appendChild(menu);
  placeProjectMenu();
  opener.setAttribute('aria-expanded', 'true');
  var first = menu.querySelector('.rel.on') || menu.firstChild;
  if (first) {
    first.focus();
  }
}
document.addEventListener('click', function (event) {
  var menu = $('pp-menu');
  if (menu && !menu.contains(event.target) && !(event.target.closest && event.target.closest('#pp-btn, #pp-row'))) {
    closeProjectMenu();
  }
});
document.addEventListener('keydown', function (event) {
  var menu = $('pp-menu');
  if (!menu) {
    return;
  }
  if (event.key === 'Escape') {
    closeProjectMenu();
    var button = $(menuOpenerId);
    if (button) {
      button.focus();
    }
    return;
  }
  moveWithArrows(menu, event);
});
window.addEventListener('resize', placeProjectMenu);
function switchProject(id) {
  if (id === currentProjectId) {
    return;
  }
  currentProjectId = id;
  saveSetting('proj', id);
  selectedRelease = '';
  newRel = null;
  typeFilter = '';
  special = '';
  extraFilters = { own: '', sev: '', pkg: '', src: '' };
  query = '';
  var search = $('q');
  if (search) {
    search.value = '';
  }
  var createBox = $('createbox');
  if (createBox) {
    createBox.hidden = true;
  }
  refresh();
  toast(T('project.switched', { name: currentProject().name }));
}
function shrinkIcon(file) {
  return new Promise(function (res, rej) {
    var reader = new FileReader();
    reader.onerror = function () {
      rej(new Error('read'));
    };
    reader.onload = function () {
      var image = new Image();
      image.onerror = function () {
        rej(new Error('image'));
      };
      image.onload = function () {
        var side = 96;
        var canvas = document.createElement('canvas');
        canvas.width = side;
        canvas.height = side;
        var context = canvas.getContext('2d');
        var scale = Math.max(side / image.width, side / image.height);
        var width = image.width * scale;
        var height = image.height * scale;
        context.drawImage(image, (side - width) / 2, (side - height) / 2, width, height);
        res(canvas.toDataURL('image/png'));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
function addFormLabel(form, text) {
  var label = document.createElement('label');
  label.textContent = text;
  form.appendChild(label);
  return label;
}
function addNameField(form, project) {
  var name = document.createElement('input');
  name.type = 'text';
  name.id = 'pp-name';
  name.maxLength = 40;
  name.required = true;
  name.value = project ? project.name : '';
  addFormLabel(form, T('project.name_label')).appendChild(name);
  return name;
}
// the symbol stands at the start of every key. That of the main project comes from the board's settings
function addSymbolField(form, project) {
  var label = addFormLabel(form, T('project.symbol_label', { sym: CONFIG.project.symbol }));
  var symbol = document.createElement('input');
  symbol.type = 'text';
  symbol.id = 'pp-sym';
  symbol.maxLength = 5;
  symbol.dir = 'ltr';
  symbol.value = project ? project.symbol : '';
  symbol.disabled = !!project && project.id === MAIN_PROJECT.id;
  symbol.addEventListener('input', function () {
    var clean = symbol.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean !== symbol.value) {
      symbol.value = clean;
    }
  });
  label.appendChild(symbol);
  if (symbol.disabled) {
    label.appendChild(el('span', 'muted small', T('project.symbol_main')));
  }
  return symbol;
}
// the icon: its preview, the file and the button that removes it
function addIconField(form, project, symbol) {
  var label = addFormLabel(form, T('project.icon_label'));
  var row = el('div', 'row pp-icrow');
  var preview = document.createElement('img');
  preview.className = 'pp-prev';
  preview.alt = '';
  var file = document.createElement('input');
  file.type = 'file';
  file.id = 'pp-icon';
  file.accept = 'image/*';
  var kept = project ? String(project.icon || '') : '';
  var chosen = { icon: /^data:image\//.test(kept) ? kept : '' };
  var remove = el('button', null, T('project.icon_remove'));
  function showPreview() {
    var isMain = project && project.id === MAIN_PROJECT.id && defaultLogo;
    preview.src = chosen.icon || (isMain ? defaultLogo : genIcon({ symbol: symbol.value || '?' }));
    remove.hidden = !chosen.icon;
  }
  onClick(remove, function () {
    chosen.icon = '';
    file.value = '';
    showPreview();
  });
  file.addEventListener('change', function () {
    var picked = file.files && file.files[0];
    if (!picked) {
      return;
    }
    shrinkIcon(picked).then(
      function (url) {
        chosen.icon = url;
        showPreview();
      },
      function () {
        toast(T('project.icon_failed'));
      },
    );
  });
  symbol.addEventListener('input', showPreview);
  row.appendChild(preview);
  row.appendChild(file);
  row.appendChild(remove);
  label.appendChild(row);
  showPreview();
  return chosen;
}
// what is wrong with the name or the symbol, and the field to go back to; null when they will do
function projectFormProblem(fields, project, name, symbol) {
  if (!name) {
    return { text: T('project.need_name'), field: fields.name };
  }
  if (project && symbol === project.symbol) {
    return null;
  }
  if (!/^[A-Z][A-Z0-9]{1,4}$/.test(symbol)) {
    return { text: T('project.bad_symbol'), field: fields.symbol };
  }
  // taken also when another project had these letters before: its old keys must go on meaning its tasks
  var isTaken = listProjects().some(function (other) {
    var had = (other.aliases || []).concat(other.symbol);
    return !(project && other.id === project.id) && (had.indexOf(symbol) >= 0 || other.id === symbol.toLowerCase());
  });
  return isTaken ? { text: T('project.exists', { symbol: symbol }), field: fields.symbol } : null;
}
// all the letters the project had, also those someone else gave it while the form was open
function lettersKept(stored, changes) {
  return [].concat(stored.aliases || [], stored.symbol || [], changes.aliases || []).filter(function (had, at, all) {
    return had !== changes.symbol && all.indexOf(had) === at;
  });
}
// writes the project and gives back what was written; null when someone made it meanwhile
async function writeProject(id, project, data) {
  var ref = db.collection('projects').doc(id);
  var found = await withTimeout(ref.get(), 15000);
  var isThere = found.exists;
  if (!project && isThere) {
    return null;
  }
  if (isThere) {
    var changes = { updatedAt: data.updatedAt };
    ['name', 'icon', 'symbol', 'aliases'].forEach(function (key) {
      if (key in data && data[key] !== (project[key] || '')) {
        changes[key] = data[key];
      }
    });
    if (changes.symbol) {
      changes.aliases = lettersKept(found.data() || {}, changes);
    }
    data = changes;
  }
  await retry(function () {
    return isThere ? ref.update(data) : ref.set(data);
  });
  return data;
}
// the new project is chosen, and nothing of the old one stays filtered
function openNewProject(id) {
  currentProjectId = id;
  saveSetting('proj', id);
  selectedRelease = '';
  newRel = null;
  typeFilter = '';
  special = '';
  extraFilters = { own: '', sev: '', pkg: '', src: '' };
  query = '';
  $('q').value = '';
}
// every task of the project gets another key: said, with how many, before it happens
function confirmSymbol(project, symbol) {
  var tasks = allItems.filter(function (item) {
    return projectIdOf(item) === project.id;
  }).length;
  return confirmBox({
    title: T('project.symbol_change_title', { old: project.symbol, new: symbol }),
    text: T('project.symbol_change_text', { n: tasks, old: project.symbol }),
    ok: T('common.save'),
  });
}
async function saveProject(form, project, close) {
  var isNew = !project;
  form.message.textContent = '';
  if (!canWrite || !db) {
    form.message.textContent = T('msg.no_connection');
    return;
  }
  var name = form.name.value.trim();
  var symbol = form.symbol.disabled ? project.symbol : form.symbol.value.trim();
  var problem = projectFormProblem(form, project, name, symbol);
  if (problem) {
    form.message.textContent = problem.text;
    problem.field.focus();
    return;
  }
  var id = project ? project.id : symbol.toLowerCase();
  // the letters may be new, the project is the same one
  var data = {
    name: name,
    symbol: symbol,
    icon: form.icon.icon,
    createdAt: (project && project.createdAt) || nowIso(),
    updatedAt: nowIso(),
    by: myId || '',
  };
  if (project && symbol !== project.symbol) {
    if (!(await confirmSymbol(project, symbol))) {
      return;
    }
    data.aliases = (project.aliases || []).concat(project.symbol).filter(function (had) {
      return had !== symbol;
    });
  }
  var again = function (text) {
    form.submit.disabled = false;
    form.submit.textContent = isNew ? T('project.create') : T('common.save');
    form.message.textContent = text;
  };
  form.submit.disabled = true;
  form.submit.textContent = T('common.saving');
  try {
    data = await writeProject(id, project, data);
  } catch (error) {
    again(T('project.save_failed'));
    return;
  }
  if (!data) {
    again(T('project.exists', { symbol: symbol }));
    return;
  }
  rememberEdit('projects', id, data, project || null);
  markSaved('projects', id, data);
  close();
  if (isNew) {
    openNewProject(id);
  }
  var action = isNew ? T('action.project_created') : T('action.project_updated');
  logEvent(action, 'projects', { id: id }, name + ' (' + symbol + ')');
  refresh();
  if (isNew) {
    // a task form that is open goes on in the new project, with the versions of that one
    fillSelect($('f-rel'), releaseChoices(), releaseForNewTask());
  }
  scheduleMirror();
  toast(isNew ? T('project.created', { name: name, symbol: symbol }) : T('project.updated'));
}
// a modal form: Tab goes round inside it, and never to the page behind
function keepTabInside(form, event) {
  var parts = Array.prototype.filter.call(form.querySelectorAll('button, input, select, textarea'), function (part) {
    return !part.disabled && part.getClientRects().length;
  });
  var at = parts.indexOf(document.activeElement);
  if (event.shiftKey ? at <= 0 : at === parts.length - 1) {
    event.preventDefault();
    parts[event.shiftKey ? parts.length - 1 : 0].focus();
  }
}
function openProjectForm(project) {
  var old = $('pp-form');
  if (old) {
    old.remove();
  }
  var heading = project ? T('project.edit') : T('project.new');
  var back = el('div', 'pp-back');
  back.id = 'pp-form';
  var form = el('form', 'pp-form');
  form.setAttribute('role', 'dialog');
  form.setAttribute('aria-modal', 'true');
  form.setAttribute('aria-label', heading);
  form.appendChild(el('h3', null, project ? T('project.edit_head') : T('project.new')));
  var fields = { name: addNameField(form, project), symbol: addSymbolField(form, project) };
  fields.icon = addIconField(form, project, fields.symbol);
  fields.message = el('p', 'small pp-msg');
  fields.message.setAttribute('role', 'alert');
  form.appendChild(fields.message);
  var row = el('div', 'row');
  fields.submit = el('button', 'primary', project ? T('common.save') : T('project.create'));
  fields.submit.type = 'submit';
  var cancel = el('button', null, T('common.cancel'));
  row.appendChild(fields.submit);
  row.appendChild(cancel);
  form.appendChild(row);
  function close() {
    back.remove();
    // the button that is shown at this width
    var opener = $(narrowScreen.matches ? 'pp-row' : 'pp-btn');
    if (opener) {
      opener.focus();
    }
  }
  onClick(cancel, close);
  onClick(back, function (event) {
    if (event.target === back) {
      close();
    }
  });
  form.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      keepTabInside(form, event);
    }
  });
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    saveProject(fields, project, close);
  });
  back.appendChild(form);
  document.body.appendChild(back);
  fields.name.focus();
}
