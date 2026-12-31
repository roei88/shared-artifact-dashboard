/* A task on the board: its card, its details, removing it. */
async function removeItem(item) {
  if (!canWrite || !db) {
    toast(T('msg.no_permission'));
    return;
  }
  markDeleted(item.id);
  refresh();
  try {
    await db.collection('items').doc(item.id).delete();
    logEvent(T('action.deleted'), 'items', item, '');
    scheduleMirror();
    toast(T('msg.deleted', { key: keyOf(item) }), 5000);
  } catch (error) {
    unmarkDeleted('items', item.id);
    refresh();
    toast(T('msg.delete_failed', { key: keyOf(item) }), 6000);
  }
}
function hasText(value) {
  return value != null && String(value).trim() !== '';
}
// a labelled part of the card's fields; nothing at all for an empty field
function addTextSection(box, label, text, classes) {
  if (!hasText(text)) {
    return;
  }
  var section = el('section', 'ci-sec ' + (classes || ''));
  section.appendChild(el('h4', 'ci-h', label));
  section.appendChild(bidiP('ci-b', String(text).trim()));
  box.appendChild(section);
}
// the short fields, as a table of name and value
function addFactGrid(box, item) {
  var facts = [
    [T('field.screen'), item.screen],
    [T('field.device'), item.device],
    [T('files.kind'), item.where, 'ltr'],
    [T('field.source'), (item.source && item.source !== 'other' && SOURCE_LABELS[item.source]) || ''],
  ].filter(function (fact) {
    return hasText(fact[1]);
  });
  if (!facts.length) {
    return;
  }
  var grid = el('dl', 'ci-grid');
  facts.forEach(function (fact) {
    grid.appendChild(el('dt', 'ci-h', fact[0]));
    var value = el('dd', 'ci-v', String(fact[1]).trim());
    if (fact[2]) {
      value.dir = fact[2];
    }
    grid.appendChild(value);
  });
  box.appendChild(grid);
}
// when the task was opened and last changed, and who answered it
function addDatesSection(box, item) {
  var dates = [
    item.createdAt &&
      T('card.opened', {
        at: formatTime(item.createdAt),
        by: openedBy(item) ? ' ' + T('common.by', { name: openedBy(item) }) : '',
      }),
    item.updatedAt && T('card.updated', { at: formatTime(item.updatedAt) }),
    realName(item.answeredBy) && T('card.answered_by', { name: item.answeredBy }),
  ].filter(Boolean);
  if (!dates.length) {
    return;
  }
  var section = el('section', 'ci-sec ci-dates ci-more');
  section.appendChild(el('h4', 'ci-h', T('card.dates')));
  section.appendChild(el('p', 'ci-b', dates.join(' · ')));
  box.appendChild(section);
}
// the button that shows the rest of the fields; the choice is remembered until the page is loaded again
function addFoldButton(box, item) {
  var unfolded = window.__ciUnf || (window.__ciUnf = {});
  var button = el('button', 'ci-tog');
  var setFolded = function (isFolded) {
    box.classList.toggle('ci-folded', isFolded);
    button.textContent = isFolded ? T('card.more') + ' ▾' : T('card.less') + ' ▴';
    button.setAttribute('aria-expanded', isFolded ? 'false' : 'true');
  };
  setFolded(!unfolded[item.id]);
  onClick(button, function (event) {
    event.stopPropagation();
    var isFolded = !box.classList.contains('ci-folded');
    unfolded[item.id] = !isFolded;
    setFolded(isFolded);
  });
  box.insertBefore(button, box.querySelector('.ci-note,.ci-more'));
}
// expanded card: the item's fields as bold-labelled sub-sections
function cardInfo(item) {
  var box = el('div', 'cinfo');
  addTextSection(box, T('field.desc'), item.desc, 'ci-desc');
  addFactGrid(box, item);
  addTextSection(box, T('field.notes'), item.note, 'ci-note');
  if (item.files && item.files.length) {
    var section = el('section', 'ci-sec ci-files ci-more');
    section.appendChild(el('h4', 'ci-h', T('card.files_n', { n: item.files.length })));
    section.appendChild(renderFiles(item.files, item));
    box.appendChild(section);
  }
  addDatesSection(box, item);
  addFoldButton(box, item);
  return box;
}
// the key, the type, the title and the status at the top of a card
function cardTitleRow(item) {
  var row = el('div', 'title-row');
  var main = el('div', 't');
  var keyLine = el('div', 'row tight');
  keyLine.appendChild(el('span', 'key', keyOf(item)));
  keyLine.appendChild(el('span', 'pill t-' + item.type, TYPE_LABELS[item.type] || item.type));
  if (query && releaseIdOf(item) !== selectedRelease) {
    keyLine.appendChild(el('span', 'pill', releaseName(releaseIdOf(item))));
  }
  main.appendChild(keyLine);
  var title = el('h3', 'ttl', item.title || '');
  title.title = item.title || '';
  title.dir = 'auto';
  main.appendChild(title);
  row.appendChild(main);
  var state = STATUS_LABELS[item.status] || item.status;
  if (item.archived) {
    state = T('card.archived');
  } else if (item.type === 'request' && item.answer && item.status === 'new') {
    state = T('req.answered');
  }
  row.appendChild(el('span', 'pill st-' + item.status, state));
  return row;
}
function addPill(line, classes, text, tip) {
  var pill = el('span', classes, text);
  if (tip) {
    pill.title = tip;
  }
  line.appendChild(pill);
}
// severity, owner, opener, what blocks it, branch, package, labels, reports, due date and files
function cardPills(item) {
  var line = el('div', 'row tight small');
  if (item.type !== 'request') {
    addPill(line, 'pill sev' + (item.sev || 4), SEVERITY_LABELS[item.sev] || '');
  }
  if (item.owner && item.owner !== 'none') {
    addPill(line, 'pill', OWNER_LABELS[item.owner], T('field.owner'));
  }
  var opener = openedBy(item);
  if (opener) {
    addPill(line, 'pill opener', T('card.opened_by', { name: opener }), T('card.opened_tip'));
  }
  var blockers = joinKeys(blockersOf(item));
  if (blockers) {
    addPill(line, 'pill blk', T('card.blocked', { keys: blockers }));
  }
  var branch = branchChip(item);
  if (branch) {
    line.appendChild(branch);
  }
  if (item.pkg && item.pkg !== 'general') {
    addPill(line, 'pill', PACKAGE_LABELS[item.pkg]);
  }
  labelsOf(item).forEach(function (label) {
    addPill(line, 'pill lbl', label);
  });
  if ((item.reporters || 1) > 1) {
    addPill(line, 'pill', T('count.reports', { n: item.reporters }));
  }
  if (item.due) {
    var lead = isOverdue(item) ? T('card.overdue') + ' · ' : T('card.due') + ' ';
    addPill(line, 'pill' + (isOverdue(item) ? ' late' : ''), lead + formatDate(item.due));
  }
  if ((item.files || []).length) {
    addPill(line, 'pill', T('count.files', { n: item.files.length }));
  }
  return line;
}
// the answer of a request; a long one is cut until it is asked for
function addAnswer(card, item) {
  var isLong = String(item.answer).length > 300;
  var answer = el('div', 'answer' + (isLong ? ' clamp' : ''));
  answer.textContent = item.answer;
  card.appendChild(answer);
  if (!isLong) {
    return;
  }
  var more = el('button', 'link', T('card.show_all'));
  onClick(more, function () {
    answer.classList.toggle('clamp');
    more.textContent = answer.classList.contains('clamp') ? T('card.show_all') : T('card.show_short');
  });
  card.appendChild(more);
}
// a choice that is saved as soon as it is made
function addChoice(grid, item, field, choices, current) {
  var label = document.createElement('label');
  var id = 'e-' + field.name + '-' + item.id;
  label.htmlFor = id;
  label.textContent = field.text;
  var select = document.createElement('select');
  select.id = id;
  fillSelect(select, choices, current);
  select.addEventListener('change', function () {
    var change = {};
    change[field.name] = select.value;
    if (field.name === 'sev') {
      change[field.name] = Number(select.value);
    } else if (field.name === 'release' && select.value === NO_RELEASE) {
      change[field.name] = '';
    }
    updateDoc('items', item.id, change);
  });
  label.appendChild(select);
  grid.appendChild(label);
}
function addInput(grid, id, text, type, value) {
  var label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = text;
  var input = document.createElement('input');
  input.type = type;
  input.id = id;
  input.value = value;
  label.appendChild(input);
  grid.appendChild(label);
  return input;
}
// the due date, the number of reports, the labels and the branch
function addTypedFields(grid, item) {
  var dueLabel = document.createElement('label');
  dueLabel.htmlFor = 'e-due-' + item.id;
  dueLabel.textContent = T('field.due');
  dueLabel.appendChild(
    dateField('e-due-' + item.id, item.due, async function (value) {
      var date = value ? formatDate(value) : T('common.removed');
      if (await updateDoc('items', item.id, { due: value })) {
        toast(T('card.due_set', { key: keyOf(item), date: date }));
      }
    }),
  );
  grid.appendChild(dueLabel);
  var reporters = addInput(grid, 'e-rep-' + item.id, T('field.reporters'), 'number', item.reporters || 1);
  reporters.min = '1';
  reporters.addEventListener('change', function () {
    updateDoc('items', item.id, { reporters: Math.max(1, Number(reporters.value) || 1) });
  });
  var labels = addInput(grid, 'e-lbl-' + item.id, T('field.labels'), 'text', labelsOf(item).join(', '));
  labels.addEventListener('change', function () {
    var names = labels.value
      .split(',')
      .map(function (name) {
        return name.trim();
      })
      .filter(Boolean);
    saveLabels(item, names);
  });
  var branch = addInput(grid, 'e-br-' + item.id, T('card.branch'), 'text', item.branch || '');
  branch.dir = 'ltr';
  branch.placeholder = T('hint.branch_example');
  branch.addEventListener('change', function () {
    var value = branch.value.trim().replace(/\s+/g, ' ');
    if (value !== (item.branch || '')) {
      updateDoc('items', item.id, { branch: value });
    }
  });
}
function editGrid(item) {
  var grid = el('div', 'grid');
  grid.style.marginTop = '8px';
  var owner = item.owner || 'none';
  addChoice(grid, item, { name: 'status', text: T('field.status') }, STATUS_LABELS, item.status);
  addChoice(grid, item, { name: 'type', text: T('field.type') }, TYPE_LABELS, item.type);
  var versions = releaseChoices(item.release);
  addChoice(grid, item, { name: 'release', text: T('field.release') }, versions, releaseIdOf(item));
  addChoice(grid, item, { name: 'sev', text: T('field.sev') }, SEVERITY_LABELS, item.sev);
  addChoice(grid, item, { name: 'owner', text: T('field.owner') }, OWNER_LABELS, owner);
  addTypedFields(grid, item);
  grid.appendChild(blockField(item));
  return grid;
}
// the title, the description, the answer of a request and the notes
function addLongFields(details, item) {
  var title = textField(item, 'title', 'e-title-' + item.id, T('field.title'));
  title.style.marginTop = '8px';
  details.appendChild(title);
  details.appendChild(textField(item, 'desc', 'e-desc-' + item.id, T('field.desc')));
  if (item.type === 'request') {
    details.appendChild(
      textField(item, 'answer', 'e-ans-' + item.id, T('field.answer'), T('action.answer_edited'), function () {
        return { answeredAt: nowIso(), answeredBy: viewerName() };
      }),
    );
  }
  details.appendChild(textField(item, 'note', 'e-note-' + item.id, T('field.notes'), T('action.note_added')));
}
function taskFromAnswerButton(item) {
  var button = el('button', 'primary', T('card.task_from_answer'));
  onClick(button, async function () {
    if (!canWrite || !db) {
      toast(T('msg.no_permission'));
      return;
    }
    // one press makes one task, and a task that was not made is said
    button.disabled = true;
    var created;
    try {
      created = await createItem(
        {
          type: 'task',
          title: T('card.from', { key: keyOf(item), title: item.title || '' }),
          desc: item.answer,
          release: item.release || '',
          owner: CONFIG.defaultOwner,
        },
        T('action.from_answer'),
      );
    } catch (error) {
      toast(T('form.not_saved', { why: (error && error.message) || T('common.error') }), 9000);
      return;
    } finally {
      button.disabled = false;
    }
    refresh();
    scheduleMirror();
    toast(T('card.created', { key: keyOf(created) }));
  });
  return button;
}
function archiveButton(item) {
  var button = el('button', null, item.archived ? T('card.restore') : T('card.archive'));
  onClick(button, async function () {
    if (
      !item.archived &&
      !(await confirmBox({
        title: T('card.archive_title', { key: keyOf(item) }),
        text: T('card.archive_text', { title: item.title || '' }),
        ok: T('common.archive_yes'),
        danger: true,
      }))
    ) {
      return;
    }
    var action = item.archived ? T('action.restored') : T('action.archived');
    updateDoc('items', item.id, { archived: !item.archived }, action);
  });
  return button;
}
// delete, and the question that is asked before it
function addDeleteButtons(row, item) {
  var remove = el('button', 'danger', T('common.delete'));
  var confirmation = el('span', 'row confirm');
  confirmation.hidden = true;
  confirmation.appendChild(el('span', 'small', T('card.delete_title', { key: keyOf(item) })));
  var yes = el('button', 'danger solid', T('common.delete_yes'));
  onClick(yes, function () {
    removeItem(item);
  });
  var no = el('button', null, T('common.cancel'));
  onClick(no, function () {
    confirmation.hidden = true;
    remove.hidden = false;
  });
  confirmation.appendChild(yes);
  confirmation.appendChild(no);
  onClick(remove, function () {
    remove.hidden = true;
    confirmation.hidden = false;
  });
  row.appendChild(remove);
  row.appendChild(confirmation);
}
function focusSummary(details) {
  var summary = details.querySelector('summary');
  if (summary) {
    summary.focus({ preventScroll: true });
  }
}
function actionRow(details, item, floating) {
  var row = el('div', 'row acts');
  row.style.marginTop = '10px';
  var close = el('button', 'card-close', '✕ ' + T('card.close'));
  close.setAttribute('aria-label', T('card.close_label', { key: keyOf(item) }));
  onClick(close, function () {
    if (floating) {
      closeTaskWindow();
      return;
    }
    details.open = false;
    focusSummary(details);
  });
  if (item.type === 'request' && item.answer) {
    row.appendChild(taskFromAnswerButton(item));
  }
  row.appendChild(close);
  row.appendChild(
    uploadButton(T('form.attach'), function (upload) {
      addFiles(item, upload);
    }),
  );
  row.appendChild(archiveButton(item));
  addDeleteButtons(row, item);
  return row;
}
// the last twelve changes of the task
function addHistory(details, item) {
  var entries = logs
    .filter(function (entry) {
      return entry.itemId === item.id;
    })
    .sort(function (first, second) {
      return String(second.at).localeCompare(String(first.at));
    })
    .slice(0, 12);
  if (!entries.length) {
    return;
  }
  var box = el('div', 'hist');
  box.appendChild(el('b', 'small', T('card.history')));
  entries.forEach(function (entry) {
    var said = formatTime(entry.at) + ' · ' + authorOf(entry) + ' · ' + entry.action;
    box.appendChild(el('p', 'small muted', said + (entry.details ? ' · ' + entry.details : '')));
  });
  details.appendChild(box);
}
// the fields are made when the card opens: with hundreds of closed cards they were most of the page,
// and the browser measured them all again and again
function fillDetails(details, item, floating) {
  if (details.childNodes.length > 1) {
    return;
  }
  details.appendChild(cardInfo(item));
  details.appendChild(editGrid(item));
  addLongFields(details, item);
  details.appendChild(actionRow(details, item, floating));
  addHistory(details, item);
}
// a card on the board remembers that it is open, closes the others, and has the button of the floating window
function addBoardBehaviour(card, titleRow, details, item) {
  if (openDetails[item.id]) {
    details.open = true;
    card.classList.add('is-open');
  }
  details.addEventListener('toggle', function () {
    openDetails[item.id] = details.open;
    card.classList.toggle('is-open', details.open);
    if (details.open) {
      closeOtherCards(item.id);
    }
  });
  var float = el('button', 'fl-open', '⤢');
  float.title = T('card.float');
  float.setAttribute('aria-label', T('card.float_label', { key: keyOf(item) }));
  onClick(float, function (event) {
    event.stopPropagation();
    openTaskWindow(item);
  });
  titleRow.appendChild(float);
}
// the card in the floating window stays open
function keepOpen(card, details) {
  details.open = true;
  card.classList.add('fl-card');
  details.addEventListener('toggle', function () {
    if (!details.open) {
      details.open = true;
    }
  });
}
function createCard(item, floating) {
  var card = el('div', 'card item' + (OPEN_STATUSES[item.status] ? '' : ' is-done'));
  card.dataset.sev = item.sev || 4;
  card.dataset.key = keyOf(item);
  card.dataset.id = item.id;
  if (item.id === lastNew) {
    card.classList.add('flash');
  }
  var titleRow = cardTitleRow(item);
  card.appendChild(titleRow);
  card.appendChild(cardPills(item));
  if (item.type === 'request' && item.answer) {
    addAnswer(card, item);
  }
  var details = document.createElement('details');
  var fill = function () {
    fillDetails(details, item, floating);
  };
  if (floating) {
    keepOpen(card, details);
  } else {
    addBoardBehaviour(card, titleRow, details, item);
    titleRow.addEventListener('click', function (event) {
      if (event.target.closest && event.target.closest('button,a,input,select,textarea,label')) {
        return;
      }
      fill();
      details.open = !details.open;
      if (details.open) {
        focusSummary(details);
      }
    });
  }
  titleRow.classList.add('ttl-toggle');
  titleRow.title = T('card.toggle_tip');
  var summary = el('summary', 'small', T('card.details'));
  onClick(summary, fill);
  details.addEventListener('toggle', fill);
  details.appendChild(summary);
  if (details.open) {
    fill();
  }
  card.appendChild(details);
  return card;
}
function closeOtherCards(keepId) {
  Object.keys(openDetails).forEach(function (id) {
    if (id !== keepId) {
      openDetails[id] = false;
    }
  });
  Array.prototype.forEach.call(document.querySelectorAll('#items .card.item>details[open]'), function (details) {
    var card = details.parentNode;
    if (card && card.dataset.id !== keepId) {
      details.open = false;
    }
  });
}
function openCardDetails() {
  return document.querySelector('#items .card.item>details[open]');
}
