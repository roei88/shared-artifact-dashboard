// floating card window: opened from the card's title icon; closes the card on the board first;
// closing it does not reopen the card
var floatId = null;
var pendingTaskWindow = false;
function openTaskWindow(item) {
  openDetails[item.id] = false;
  var details = document.querySelector('#items .card.item[data-id="' + item.id + '"]>details');
  if (details && details.open) {
    details.open = false;
  }
  floatId = item.id;
  renderTaskWindow(true);
}
var floatInert = [];
var floatDown = false;
function closeTaskWindow() {
  var back = $('fl-back');
  var focused = document.activeElement;
  if (back && focused && back.contains(focused) && /^(INPUT|TEXTAREA)$/.test(focused.tagName)) {
    focused.blur();
  }
  var id = floatId;
  floatId = null;
  pendingTaskWindow = false;
  if (back) {
    back.remove();
  }
  document.body.classList.remove('fl-lock');
  floatInert.forEach(function (node) {
    node.inert = false;
  });
  floatInert = [];
  var opener = id && document.querySelector('#items .card.item[data-id="' + id + '"] .fl-open');
  if (opener) {
    opener.focus({ preventScroll: true });
  }
}
function floatEditing() {
  var back = $('fl-back');
  var focused = document.activeElement;
  return !!(back && focused && back.contains(focused) && /^(INPUT|TEXTAREA|SELECT)$/.test(focused.tagName));
}
// the dark layer behind the window; the rest of the page cannot be reached while it is there
function addBackdrop() {
  var back = el('div', 'fl-back');
  back.id = 'fl-back';
  back.addEventListener('pointerdown', function (event) {
    floatDown = event.target === back;
  });
  onClick(back, function (event) {
    if (event.target === back && floatDown) {
      closeTaskWindow();
    }
    floatDown = false;
  });
  document.body.appendChild(back);
  document.body.classList.add('fl-lock');
  Array.prototype.forEach.call(document.body.children, function (node) {
    if (node !== back && node.id !== 'toast' && !node.inert) {
      node.inert = true;
      floatInert.push(node);
    }
  });
  return back;
}
function windowHead(item, title) {
  var head = el('div', 'fl-head');
  head.appendChild(el('span', 'key', keyOf(item)));
  head.appendChild(el('span', 'pill t-' + item.type, TYPE_LABELS[item.type] || item.type));
  var state = item.archived ? T('card.archived') : STATUS_LABELS[item.status] || item.status;
  head.appendChild(el('span', 'pill st-' + item.status, state));
  head.appendChild(title);
  var close = el('button', 'fl-x', '✕');
  close.setAttribute('aria-label', T('card.close_window'));
  onClick(close, closeTaskWindow);
  head.appendChild(close);
  return head;
}
// the ids of the card in the window must differ from those of the card on the board
function prefixIds(card) {
  Array.prototype.forEach.call(card.querySelectorAll('[id]'), function (node) {
    node.id = 'fl-' + node.id;
  });
  Array.prototype.forEach.call(card.querySelectorAll('label[for]'), function (label) {
    label.htmlFor = 'fl-' + label.htmlFor;
  });
}
function renderTaskWindow(isNew) {
  if (!floatId) {
    return;
  }
  var item = items.filter(function (other) {
    return other.id === floatId;
  })[0];
  if (!item) {
    closeTaskWindow();
    return;
  }
  if (!isNew && floatEditing()) {
    pendingTaskWindow = true;
    return;
  }
  pendingTaskWindow = false;
  var back = $('fl-back');
  var shown = back && back.querySelector('.fl-dlg');
  var scrolled = shown ? shown.scrollTop : 0;
  if (!back) {
    back = addBackdrop();
  }
  back.textContent = '';
  var dialog = el('div', 'fl-dlg');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', keyOf(item) + ' ' + (item.title || ''));
  var title = el('h3', 'fl-title', item.title || '');
  title.id = 'fl-title';
  title.tabIndex = -1;
  dialog.appendChild(windowHead(item, title));
  dialog.setAttribute('aria-labelledby', 'fl-title');
  var card = createCard(item, true);
  prefixIds(card);
  dialog.appendChild(card);
  back.appendChild(dialog);
  dialog.scrollTop = scrolled;
  if (isNew) {
    title.focus({ preventScroll: true });
  }
}
document.addEventListener('focusout', function () {
  if (pendingTaskWindow) {
    setTimeout(function () {
      if (pendingTaskWindow && !floatEditing()) {
        renderTaskWindow();
      }
    }, 0);
  }
});
document.addEventListener(
  'keydown',
  function (event) {
    if (event.key === 'Escape' && $('fl-back')) {
      event.preventDefault();
      event.stopPropagation();
      closeTaskWindow();
    }
  },
  true,
);
