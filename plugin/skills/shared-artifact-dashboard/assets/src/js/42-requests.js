/* The requests tab: what waits for someone. */
function setTasksTab(tab) {
  var pane = $('pane-tasks');
  if (!pane) {
    return;
  }
  pane.dataset.tt = tab;
  ['items', 'inbox', 'vers', 'log', 'tools', 'diag', 'set', 'users'].forEach(function (name) {
    var button = $('tt-' + name);
    if (button) {
      button.setAttribute(name === 'set' ? 'aria-pressed' : 'aria-selected', name === tab ? 'true' : 'false');
    }
  });
  var people = $('users-btn');
  if (people) {
    people.setAttribute('aria-pressed', tab === 'users');
  }
  pane.scrollTop = 0;
  syncViewToggle();
}
// the switch between what is still waiting and what was answered
function drawInboxSwitch(waiting, answered) {
  var bar = $('inbox-seg');
  bar.textContent = '';
  [
    ['wait', T('req.waiting_n', { n: waiting.length })],
    ['done', T('req.answered_n', { n: answered.length })],
  ].forEach(function (choice) {
    var button = el('button', 'opt', choice[1]);
    button.dataset.seg = choice[0];
    button.setAttribute('aria-pressed', inboxSeg === choice[0] ? 'true' : 'false');
    onClick(button, function () {
      if (inboxSeg === choice[0]) {
        return;
      }
      inboxSeg = choice[0];
      saveSetting('inbox_seg', inboxSeg);
      renderInbox();
    });
    bar.appendChild(button);
  });
}
// the key, whom it asks, the title, the state and the button of the floating window
function requestTitleRow(item, isAnswer) {
  var row = el('div', 'title-row');
  var main = el('div', 't');
  var asked = item.owner && item.owner !== 'none' ? ' · ' + T('req.to', { name: OWNER_LABELS[item.owner] }) : '';
  main.appendChild(el('span', 'key', keyOf(item) + asked));
  var heading = el('h3', null, '');
  var title = el('button', 'ask-open', item.title || '');
  title.title = T('req.open');
  onClick(title, function () {
    openTaskWindow(item);
  });
  heading.appendChild(title);
  main.appendChild(heading);
  row.appendChild(main);
  var side = el('div', 'ask-side');
  var state = isAnswer ? T('req.answered') : T('req.waiting');
  side.appendChild(el('span', 'pill ' + (isAnswer ? 'answered' : 'waiting'), state));
  var float = el('button', 'fl-open', '⤢');
  float.title = T('card.float');
  float.setAttribute('aria-label', T('card.float_label', { key: keyOf(item) }));
  onClick(float, function () {
    openTaskWindow(item);
  });
  side.appendChild(float);
  row.appendChild(side);
  return row;
}
function addGivenAnswer(card, item) {
  var box = el('div', 'ask-answer');
  var name = realName(item.answeredBy);
  var at = formatTime(item.answeredAt);
  var head = T('req.answer_by', {
    who: name ? ' ' + T('common.of', { who: name }) : '',
    at: at ? ' · ' + at : '',
  });
  box.appendChild(el('div', 'ask-answer-h', head));
  var text = el('p', 'ask-answer-b', String(item.answer || ''));
  text.title = String(item.answer || '');
  box.appendChild(text);
  card.appendChild(box);
  var row = el('div', 'row ask-acts');
  var edit = el('button', null, T('req.edit'));
  onClick(edit, function () {
    openTaskWindow(item);
  });
  row.appendChild(edit);
  card.appendChild(row);
}
// the field for an answer; what is typed is kept until it is sent
function addAnswerForm(card, item) {
  var field = document.createElement('textarea');
  field.id = 'inb-' + item.id;
  field.placeholder = T('req.placeholder');
  field.value = drafts['inb-' + item.id] || '';
  field.addEventListener('input', function () {
    saveDraft('inb-' + item.id, field.value);
  });
  field.setAttribute('aria-label', T('req.answer_label', { key: keyOf(item) }));
  card.appendChild(field);
  var row = el('div', 'row ask-acts');
  var send = el('button', 'primary', T('req.send'));
  onClick(send, async function () {
    var answer = field.value.trim();
    if (!answer) {
      field.focus();
      return;
    }
    if (!canWrite || !db) {
      toast(T('msg.no_connection'));
      return;
    }
    saveDraft('inb-' + item.id, '');
    field.blur();
    var signed = { answeredAt: nowIso(), answeredBy: viewerName() };
    if (!(await saveText(item, 'answer', answer, item.answer || '', T('action.answered'), signed))) {
      return;
    }
    toast(T('req.sent', { key: keyOf(item) }));
  });
  row.appendChild(send);
  row.appendChild(
    uploadButton(T('form.attach'), function (upload) {
      addFiles(item, upload);
    }),
  );
  card.appendChild(row);
}
function requestCard(item, isAnswer) {
  var card = el('div', 'card ask' + (isAnswer ? ' is-answered' : ''));
  card.dataset.id = item.id;
  card.appendChild(requestTitleRow(item, isAnswer));
  var body = el('div', 'ask-body');
  if (item.desc) {
    var description = el('p', 'small muted desc', item.desc);
    description.title = item.desc;
    body.appendChild(description);
  }
  card.appendChild(body);
  if (isAnswer) {
    addGivenAnswer(card, item);
  } else {
    addAnswerForm(card, item);
  }
  return card;
}
// requests to the viewer come first, then by number
function waitingRequests() {
  var mine = viewerKey();
  return items
    .filter(function (item) {
      return isWaiting(item) && releaseIdOf(item) === selectedRelease;
    })
    .sort(function (first, second) {
      return (first.owner === mine ? 0 : 1) - (second.owner === mine ? 0 : 1) || first.num - second.num;
    });
}
// the newest answer comes first
function answeredRequests() {
  return items
    .filter(function (item) {
      return isAnswered(item) && releaseIdOf(item) === selectedRelease;
    })
    .sort(function (first, second) {
      var firstAt = String(first.answeredAt || first.updatedAt || '');
      var secondAt = String(second.answeredAt || second.updatedAt || '');
      return secondAt.localeCompare(firstAt) || second.num - first.num;
    });
}
function renderInbox() {
  if (isTypingIn('inbox')) {
    pendingPanel.inbox = true;
    return;
  }
  pendingPanel.inbox = false;
  var box = $('inbox');
  box.textContent = '';
  var waiting = waitingRequests();
  var answered = answeredRequests();
  $('inbox-count').textContent = waiting.length ? T('count.requests', { n: waiting.length }) : '';
  var tabCount = $('tt-inbox-n');
  if (tabCount) {
    tabCount.textContent = waiting.length;
  }
  drawInboxSwitch(waiting, answered);
  var isAnswer = inboxSeg === 'done';
  var list = isAnswer ? answered : waiting;
  if (!list.length) {
    box.appendChild(el('div', 'empty', isAnswer ? T('req.none_answered') : T('req.none_waiting')));
  }
  list.forEach(function (item) {
    box.appendChild(requestCard(item, isAnswer));
  });
}
