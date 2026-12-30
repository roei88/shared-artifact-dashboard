/* The form for a new task. */
onClick($('btn-create'), function () {
  var b = $('createbox');
  b.hidden = !b.hidden;
  if (!b.hidden) {
    setTab('tasks');
    setTasksTab('items');
    var pn = $('pane-tasks');
    if (pn) {
      pn.scrollTo({ top: 0 });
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
$('f-files').addEventListener('change', function (e) {
  pending = Array.prototype.slice.call(e.target.files);
  $('f-files-n').textContent = pending.length ? T('form.files_picked', { n: pending.length }) : '';
});
$('addform').addEventListener('submit', async function (e) {
  e.preventDefault();
  if (!canWrite || !db) {
    $('f-result').textContent = T('form.not_saved_permission');
    return;
  }
  var title = $('f-title').value.trim();
  if (!title) {
    $('f-title').focus();
    return;
  }
  var btn = $('f-submit');
  btn.disabled = true;
  btn.textContent = T('common.saving');
  $('f-result').textContent = '';
  try {
    /* a file that did not go up keeps the form open and says why, once: the next "Save" tries it again and leaves it out if it fails again */
    var bad = [];
    var files = pending.length ? await uploadAll(pending, bad) : [];
    var news = bad.filter(function (x) {
      return !x.f.told;
    });
    if (news.length) {
      news.forEach(function (x) {
        x.f.told = true;
      });
      throw new Error(
        bad
          .map(function (x) {
            return x.f.name + ': ' + x.why;
          })
          .join('; ') +
          '. ' +
          T('files.save_again'),
      );
    }
    var rel = $('f-rel').value;
    var doc = await createItem({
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
      labels: $('f-labels')
        .value.split(',')
        .map(function (s) {
          return s.trim();
        })
        .filter(Boolean),
      release: rel === NO_RELEASE ? '' : rel,
      files: files,
    });
    saveDraft('f-title', '');
    saveDraft('f-desc', '');
    e.target.reset();
    pending = [];
    $('f-files-n').textContent = '';
    $('f-rep').value = 1;
    fillSelect($('f-type'), TYPE_LABELS, 'task');
    $('createbox').hidden = true;
    query = '';
    $('q').value = '';
    selectedRelease = rel;
    if (filter !== 'open' && filter !== 'all') {
      filter = 'open';
    }
    lastNew = doc.id;
    setTimeout(function () {
      lastNew = null;
    }, 4000);
    refresh();
    scheduleMirror();
    $('f-result').textContent =
      T('form.saved', {
        key: keyOf(doc),
        title: title,
        where: doc.type === 'request' ? ' ' + T('form.saved_request') : '',
      }) +
      (bad.length
        ? ' · ' +
          T('files.left_out', {
            names: bad
              .map(function (x) {
                return x.f.name;
              })
              .join(', '),
          })
        : '');
    setTimeout(function () {
      var card = document.querySelector('[data-id="' + doc.id + '"]');
      if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 200);
  } catch (err) {
    $('f-result').textContent = T('form.not_saved', { why: (err && err.message) || T('common.error') });
  }
  btn.disabled = false;
  btn.textContent = T('common.save');
});
