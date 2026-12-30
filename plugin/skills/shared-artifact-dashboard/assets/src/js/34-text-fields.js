// free text: drafts and parallel edits. A field remembers the text the person started from. If someone else
// (a person or an automation) changed it meanwhile: different lines are combined, the same lines open a choice, and
// nothing typed is thrown away.
function saveText(item, field, mine, base, action, extra) {
  var cur = latestItem(item);
  var theirs = String(cur[field] || '');
  var draftKey = 'c:' + item.id + ':' + field;
  mine = String(mine);
  base = String(base || '');
  function put(value) {
    var data = Object.assign({}, extra || {});
    data[field] = value;
    saveDraft(draftKey, '');
    return updateDoc('items', item.id, data, action);
  }
  // deleted meanwhile: the draft stays, and is there again if the task is restored
  if (cur === item && allItems.indexOf(item) < 0) {
    return updateDoc('items', item.id, {});
  }
  if (mine === theirs || mine === base) {
    saveDraft(draftKey, '');
    return Promise.resolve(true);
  }
  if (!canWrite || !db) {
    saveDraft(draftKey, { v: mine, b: base, t: Date.now() });
    toast(T('msg.no_connection'));
    renderItems();
    return Promise.resolve(false);
  }
  if (theirs === base) {
    return put(mine);
  }
  var multi = !!MERGED_TEXT_FIELDS[field];
  var merged = multi ? mergeThreeWays(base, mine, theirs) : { conflict: true };
  if (!merged.conflict) {
    toast(T('merge.done', { field: LOGGED_FIELDS[field][0], key: keyOf(item) }), 6000);
    logStep('merged ' + keyOf(item) + '.' + field);
    return put(merged.text);
  }
  logStep('conflict ' + keyOf(item) + '.' + field);
  return conflictBox(LOGGED_FIELDS[field][0], keyOf(item), mine, theirs, multi).then(function (choice) {
    if (choice === 'mine') {
      return put(mine);
    }
    if (choice === 'both') {
      return put(merged.text);
    }
    if (choice === 'theirs') {
      saveDraft(draftKey, '');
      renderItems();
      return true;
    }
    saveDraft(draftKey, { v: mine, b: base, t: Date.now() });
    renderItems();
    return false;
  });
}
// the dialog that shows both texts and asks which to keep, not yet on the page
function conflictDialog(name, key, mine, theirs, both, pick) {
  var back = el('div', 'cf-back');
  var dialog = el('div', 'cf-dlg cf-wide');
  back.id = 'cf-conflict';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'cfc-title');
  var heading = el('h3', 'cf-title', T('merge.title', { field: name, key: key }));
  heading.id = 'cfc-title';
  dialog.appendChild(heading);
  dialog.appendChild(el('p', 'cf-text', T('merge.text')));
  var two = el('div', 'cf-two');
  [
    [T('merge.mine'), mine],
    [T('merge.theirs'), theirs],
  ].forEach(function (side) {
    var section = el('section');
    section.appendChild(el('b', null, side[0]));
    var text = el('div', 'cf-pre', side[1] || T('merge.empty'));
    text.dir = 'auto';
    section.appendChild(text);
    two.appendChild(section);
  });
  dialog.appendChild(two);
  var row = el('div', 'cf-row');
  var buttons = [];
  (both ? [['both', T('merge.keep_both'), 'primary']] : [])
    .concat([
      ['mine', T('merge.keep_mine'), both ? null : 'primary'],
      ['theirs', T('merge.keep_theirs'), null],
      ['', T('merge.later'), null],
    ])
    .forEach(function (choice) {
      var button = el('button', choice[2], choice[1]);
      button.dataset.pick = choice[0];
      onClick(button, function () {
        pick(choice[0]);
      });
      buttons.push(button);
      row.appendChild(button);
    });
  dialog.appendChild(row);
  back.appendChild(dialog);
  return { back: back, buttons: buttons };
}
// resolves 'both', 'mine', 'theirs', or '' for later
function conflictBox(name, key, mine, theirs, both) {
  return new Promise(function (resolve) {
    var before = document.activeElement;
    var parts = conflictDialog(name, key, mine, theirs, both, done);
    function done(answer) {
      document.removeEventListener('keydown', onKey, true);
      parts.back.remove();
      try {
        if (before && before.focus && document.contains(before)) {
          before.focus({ preventScroll: true });
        }
      } catch (error) {}
      resolve(answer);
    }
    function onKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        done('');
      } else if (event.key === 'Tab') {
        var count = parts.buttons.length;
        var index = parts.buttons.indexOf(document.activeElement);
        event.preventDefault();
        parts.buttons[(index + (event.shiftKey ? count - 1 : 1)) % count].focus();
      }
    }
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(parts.back);
    parts.buttons[0].focus();
  });
}
function textField(item, field, id, label, action, extra) {
  var multi = !!MERGED_TEXT_FIELDS[field];
  var draftKey = 'c:' + item.id + ':' + field;
  var draft = drafts[draftKey];
  var cur = String(item[field] || '');
  var base = cur;
  var box = document.createElement('label');
  box.htmlFor = id;
  box.textContent = label;
  var input = document.createElement(multi ? 'textarea' : 'input');
  if (!multi) {
    input.type = 'text';
  }
  input.id = id;
  input.dir = 'auto';
  input.value = cur;
  function commit() {
    var value = multi ? input.value : input.value.trim();
    if (!multi && !value) {
      input.value = base;
      saveDraft(draftKey, '');
      return;
    }
    var baseText = base;
    base = value;
    saveText(item, field, value, baseText, action, extra ? extra() : null);
  }
  input.addEventListener('input', function () {
    saveDraft(draftKey, input.value === base ? '' : { v: input.value, b: base, t: Date.now() });
  });
  input.addEventListener('change', commit);
  box.appendChild(input);
  if (draft && typeof draft === 'object' && draft.v !== cur) {
    input.value = draft.v;
    base = draft.b;
    var note = el('span', 'draft-note', T('draft.unsaved'));
    var saveButton = el('button', 'link', T('common.save'));
    var discardButton = el('button', 'link', T('common.delete'));
    onClick(saveButton, function (event) {
      event.preventDefault();
      commit();
    });
    onClick(discardButton, function (event) {
      event.preventDefault();
      saveDraft(draftKey, '');
      input.value = cur;
      base = cur;
      note.remove();
    });
    note.appendChild(saveButton);
    note.appendChild(discardButton);
    box.appendChild(note);
  }
  return box;
}
function latestItem(item) {
  return (
    allItems.filter(function (other) {
      return other.id === item.id;
    })[0] || item
  );
}
function addFiles(item, up) {
  return updateDoc('items', item.id, { files: (latestItem(item).files || []).concat(up) }, T('action.files_added'));
}
function saveLabels(item, mine) {
  var was = labelsOf(item);
  var cur = labelsOf(latestItem(item));
  return updateDoc('items', item.id, { labels: mergeList(was, mine, cur) });
}
// each line of free text follows its own language: a line with Hebrew or Arabic letters runs right to left, one with
// any other letters left to right, one without letters like the page
function bidiP(cls, text) {
  var line = el('p', cls);
  String(text)
    .split('\n')
    .forEach(function (input) {
      var save = el('span', 'bidi-line', input);
      if (/[\u0590-\u08ff]/.test(input)) {
        save.dir = 'rtl';
      } else if (/\p{L}/u.test(input)) {
        save.dir = 'ltr';
      } else {
        save.dir = RTL ? 'rtl' : 'ltr';
      }
      line.appendChild(save);
    });
  return line;
}
