/* The requests tab: what waits for someone. */
function setTasksTab(t) {
  var p = $('pane-tasks');
  if (!p) {
    return;
  }
  p.dataset.tt = t;
  ['items', 'inbox', 'log', 'tools', 'diag', 'set'].forEach(function (k) {
    var b = $('tt-' + k);
    if (b) {
      b.setAttribute(k === 'set' ? 'aria-pressed' : 'aria-selected', k === t ? 'true' : 'false');
    }
  });
  p.scrollTop = 0;
  syncViewToggle();
}
function renderInbox() {
  if (isTypingIn('inbox')) {
    pendingPanel.inbox = true;
    return;
  }
  pendingPanel.inbox = false;
  var box = $('inbox');
  box.textContent = '';
  var inRel = function (i) {
    return releaseIdOf(i) === selectedRelease;
  };
  var w = items.filter(function (i) {
    return isWaiting(i) && inRel(i);
  });
  var d = items.filter(function (i) {
    return isAnswered(i) && inRel(i);
  });
  var mine = viewerKey();
  w.sort(function (a, b) {
    return (a.owner === mine ? 0 : 1) - (b.owner === mine ? 0 : 1) || a.num - b.num;
  });
  d.sort(function (a, b) {
    return (
      String(b.answeredAt || b.updatedAt || '').localeCompare(String(a.answeredAt || a.updatedAt || '')) ||
      b.num - a.num
    );
  });
  $('inbox-count').textContent = w.length ? T('count.requests', { n: w.length }) : '';
  var tin = $('tt-inbox-n');
  if (tin) {
    tin.textContent = w.length;
  }
  var sg = $('inbox-seg');
  sg.textContent = '';
  [
    ['wait', T('req.waiting_n', { n: w.length })],
    ['done', T('req.answered_n', { n: d.length })],
  ].forEach(function (q) {
    var bt = el('button', 'opt', q[1]);
    bt.dataset.seg = q[0];
    bt.setAttribute('aria-pressed', inboxSeg === q[0] ? 'true' : 'false');
    onClick(bt, function () {
      if (inboxSeg === q[0]) {
        return;
      }
      inboxSeg = q[0];
      saveSetting('inbox_seg', inboxSeg);
      renderInbox();
    });
    sg.appendChild(bt);
  });
  var list = inboxSeg === 'done' ? d : w;
  if (!list.length) {
    box.appendChild(el('div', 'empty', inboxSeg === 'done' ? T('req.none_answered') : T('req.none_waiting')));
  }
  list.forEach(function (i) {
    var done = inboxSeg === 'done';
    var c = el('div', 'card ask' + (done ? ' is-answered' : ''));
    c.dataset.id = i.id;
    var tr = el('div', 'title-row');
    var t = el('div', 't');
    t.appendChild(
      el(
        'span',
        'key',
        keyOf(i) + (i.owner && i.owner !== 'none' ? ' · ' + T('req.to', { name: OWNER_LABELS[i.owner] }) : ''),
      ),
    );
    var h = el('h3', null, '');
    var hb = el('button', 'ask-open', i.title || '');
    hb.title = T('req.open');
    onClick(hb, function () {
      openTaskWindow(i);
    });
    h.appendChild(hb);
    t.appendChild(h);
    tr.appendChild(t);
    var side = el('div', 'ask-side');
    side.appendChild(
      el('span', 'pill ' + (done ? 'answered' : 'waiting'), done ? T('req.answered') : T('req.waiting')),
    );
    var fo = el('button', 'fl-open', '⤢');
    fo.title = T('card.float');
    fo.setAttribute('aria-label', T('card.float_label', { key: keyOf(i) }));
    onClick(fo, function () {
      openTaskWindow(i);
    });
    side.appendChild(fo);
    tr.appendChild(side);
    c.appendChild(tr);
    var body = el('div', 'ask-body');
    if (i.desc) {
      var dp = el('p', 'small muted desc', i.desc);
      dp.title = i.desc;
      body.appendChild(dp);
    }
    c.appendChild(body);
    if (done) {
      var an = el('div', 'ask-answer');
      var who = realName(i.answeredBy);
      var at = formatTime(i.answeredAt);
      an.appendChild(
        el(
          'div',
          'ask-answer-h',
          T('req.answer_by', { who: who ? ' ' + T('common.of', { who: who }) : '', at: at ? ' · ' + at : '' }),
        ),
      );
      var ab = el('p', 'ask-answer-b', String(i.answer || ''));
      ab.title = String(i.answer || '');
      an.appendChild(ab);
      c.appendChild(an);
      var r = el('div', 'row ask-acts');
      var ob = el('button', null, T('req.edit'));
      onClick(ob, function () {
        openTaskWindow(i);
      });
      r.appendChild(ob);
      c.appendChild(r);
    } else {
      var ta = document.createElement('textarea');
      ta.id = 'inb-' + i.id;
      ta.placeholder = T('req.placeholder');
      ta.value = drafts['inb-' + i.id] || '';
      ta.addEventListener('input', function () {
        saveDraft('inb-' + i.id, ta.value);
      });
      ta.setAttribute('aria-label', T('req.answer_label', { key: keyOf(i) }));
      c.appendChild(ta);
      var r2 = el('div', 'row ask-acts');
      var sv = el('button', 'primary', T('req.send'));
      onClick(sv, async function () {
        var v = ta.value.trim();
        if (!v) {
          ta.focus();
          return;
        }
        if (!canWrite || !db) {
          toast(T('msg.no_connection'));
          return;
        }
        saveDraft('inb-' + i.id, '');
        ta.blur();
        if (
          !(await saveText(i, 'answer', v, i.answer || '', T('action.answered'), {
            answeredAt: nowIso(),
            answeredBy: viewerName(),
          }))
        ) {
          return;
        }
        toast(T('req.sent', { key: keyOf(i) }));
      });
      r2.appendChild(sv);
      r2.appendChild(
        uploadButton(T('form.attach'), function (up) {
          addFiles(i, up);
        }),
      );
      c.appendChild(r2);
    }
    box.appendChild(c);
  });
}
