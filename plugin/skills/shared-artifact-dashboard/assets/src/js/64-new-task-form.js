/* The form for a new task. */
onClick($('btn-create'), function () {
  var box = $('createbox');
  box.hidden = !box.hidden;
  if (!box.hidden) {
    setTab('tasks');
    setTasksTab('items');
    var pane = $('pane-tasks');
    if (pane) {
      pane.scrollTo({ top: 0 });
    }
    fillSelect($('f-rel'), releaseChoices(), releaseForNewTask());
    $('f-result').textContent = '';
    $('f-title').focus();
  }
});
onClick($('f-cancel'), function () {
  $('createbox').hidden = true;
});
$('f-type').addEventListener('change', function () {
  if (this.value === 'request' && $('f-owner').value === 'none') {
    $('f-owner').value = CONFIG.requestOwner;
  }
});
var pending = [];
$('f-files').addEventListener('change', function (event) {
  pending = Array.prototype.slice.call(event.target.files);
  $('f-files-n').textContent = pending.length ? T('form.files_picked', { n: pending.length }) : '';
});
// a file that did not go up keeps the form open and says why, once: the next "Save" tries it again
// and leaves it out if it fails again
async function uploadFormFiles() {
  var failed = [];
  var files = pending.length ? await uploadAll(pending, failed) : [];
  var untold = failed.filter(function (failure) {
    return !failure.f.told;
  });
  if (untold.length) {
    untold.forEach(function (failure) {
      failure.f.told = true;
    });
    var reasons = failed
      .map(function (failure) {
        return failure.f.name + ': ' + failure.why;
      })
      .join('; ');
    throw new Error(reasons + '. ' + T('files.save_again'));
  }
  return { files: files, failed: failed };
}
function newTaskFields(title, files) {
  var release = $('f-rel').value;
  var labels = $('f-labels')
    .value.split(',')
    .map(function (label) {
      return label.trim();
    })
    .filter(Boolean);
  return {
    type: $('f-type').value,
    title: title,
    desc: $('f-desc').value.trim(),
    sev: Number($('f-sev').value),
    pkg: $('f-pkg').value,
    screen: $('f-screen').value.trim(),
    device: $('f-device').value.trim(),
    source: $('f-source').value,
    reporters: Math.max(1, Number($('f-rep').value) || 1),
    owner: $('f-owner').value,
    due: $('f-due').value || '',
    labels: labels,
    release: release === NO_RELEASE ? '' : release,
    files: files,
  };
}
function emptyTaskForm(form) {
  saveDraft('f-title', '');
  saveDraft('f-desc', '');
  form.reset();
  pending = [];
  $('f-files-n').textContent = '';
  $('f-rep').value = 1;
  fillSelect($('f-type'), TYPE_LABELS, 'task');
  $('createbox').hidden = true;
}
// the board is set so that the new task is in sight, and marked for a moment
function showNewTask(doc, release) {
  query = '';
  $('q').value = '';
  selectedRelease = release;
  if (filter !== 'open' && filter !== 'all') {
    filter = 'open';
  }
  lastNew = doc.id;
  setTimeout(function () {
    lastNew = null;
  }, 4000);
  refresh();
  scheduleMirror();
}
function savedText(doc, title, failed) {
  var where = doc.type === 'request' ? ' ' + T('form.saved_request') : '';
  var text = T('form.saved', { key: keyOf(doc), title: title, where: where });
  if (!failed.length) {
    return text;
  }
  var names = failed
    .map(function (failure) {
      return failure.f.name;
    })
    .join(', ');
  return text + ' · ' + T('files.left_out', { names: names });
}
async function saveNewTask(form, title) {
  var uploaded = await uploadFormFiles();
  var release = $('f-rel').value;
  var doc = await createItem(newTaskFields(title, uploaded.files));
  emptyTaskForm(form);
  showNewTask(doc, release);
  $('f-result').textContent = savedText(doc, title, uploaded.failed);
  setTimeout(function () {
    var card = document.querySelector('[data-id="' + doc.id + '"]');
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, 200);
}
$('addform').addEventListener('submit', async function (event) {
  event.preventDefault();
  if (!canWrite || !db) {
    $('f-result').textContent = T('form.not_saved_permission');
    return;
  }
  var title = $('f-title').value.trim();
  if (!title) {
    $('f-title').focus();
    return;
  }
  var button = $('f-submit');
  button.disabled = true;
  button.textContent = T('common.saving');
  $('f-result').textContent = '';
  try {
    await saveNewTask(event.target, title);
  } catch (error) {
    $('f-result').textContent = T('form.not_saved', { why: (error && error.message) || T('common.error') });
  }
  button.disabled = false;
  button.textContent = T('common.save');
});
