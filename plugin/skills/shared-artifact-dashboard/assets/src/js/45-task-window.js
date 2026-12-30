/* floating card window: opened from the card's title icon; closes the card on the board first; closing it does not reopen the card */
var floatId = null;
var pendingTaskWindow = false;
function openTaskWindow(i) {
  openDetails[i.id] = false;
  var bd = document.querySelector('#items .card.item[data-id="' + i.id + '"]>details');
  if (bd && bd.open) {
    bd.open = false;
  }
  floatId = i.id;
  renderTaskWindow(true);
}
var floatInert = [];
var floatDown = false;
function closeTaskWindow() {
  var b = $('fl-back');
  var a = document.activeElement;
  if (b && a && b.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) {
    a.blur();
  }
  var id = floatId;
  floatId = null;
  pendingTaskWindow = false;
  if (b) {
    b.remove();
  }
  document.body.classList.remove('fl-lock');
  floatInert.forEach(function (n) {
    n.inert = false;
  });
  floatInert = [];
  var btn = id && document.querySelector('#items .card.item[data-id="' + id + '"] .fl-open');
  if (btn) {
    btn.focus({ preventScroll: true });
  }
}
function floatEditing() {
  var b = $('fl-back');
  var a = document.activeElement;
  return !!(b && a && b.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
}
function renderTaskWindow(first) {
  if (!floatId) {
    return;
  }
  var it = items.filter(function (x) {
    return x.id === floatId;
  })[0];
  if (!it) {
    closeTaskWindow();
    return;
  }
  if (!first && floatEditing()) {
    pendingTaskWindow = true;
    return;
  }
  pendingTaskWindow = false;
  var back = $('fl-back');
  var old = back && back.querySelector('.fl-dlg');
  var st = old ? old.scrollTop : 0;
  if (!back) {
    back = el('div', 'fl-back');
    back.id = 'fl-back';
    back.addEventListener('pointerdown', function (e) {
      floatDown = e.target === back;
    });
    onClick(back, function (e) {
      if (e.target === back && floatDown) {
        closeTaskWindow();
      }
      floatDown = false;
    });
    document.body.appendChild(back);
    document.body.classList.add('fl-lock');
    Array.prototype.forEach.call(document.body.children, function (n) {
      if (n !== back && n.id !== 'toast' && !n.inert) {
        n.inert = true;
        floatInert.push(n);
      }
    });
  }
  back.textContent = '';
  var dlg = el('div', 'fl-dlg');
  dlg.setAttribute('role', 'dialog');
  dlg.setAttribute('aria-modal', 'true');
  dlg.setAttribute('aria-label', keyOf(it) + ' ' + (it.title || ''));
  var hd = el('div', 'fl-head');
  hd.appendChild(el('span', 'key', keyOf(it)));
  hd.appendChild(el('span', 'pill t-' + it.type, TYPE_LABELS[it.type] || it.type));
  hd.appendChild(
    el('span', 'pill st-' + it.status, it.archived ? T('card.archived') : STATUS_LABELS[it.status] || it.status),
  );
  var ttl = el('h3', 'fl-title', it.title || '');
  ttl.id = 'fl-title';
  ttl.tabIndex = -1;
  hd.appendChild(ttl);
  dlg.setAttribute('aria-labelledby', 'fl-title');
  var x = el('button', 'fl-x', '✕');
  x.setAttribute('aria-label', T('card.close_window'));
  onClick(x, closeTaskWindow);
  hd.appendChild(x);
  dlg.appendChild(hd);
  var card = createCard(it, true);
  Array.prototype.forEach.call(card.querySelectorAll('[id]'), function (e) {
    e.id = 'fl-' + e.id;
  });
  Array.prototype.forEach.call(card.querySelectorAll('label[for]'), function (l) {
    l.htmlFor = 'fl-' + l.htmlFor;
  });
  dlg.appendChild(card);
  back.appendChild(dlg);
  dlg.scrollTop = st;
  if (first) {
    ttl.focus({ preventScroll: true });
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
  function (e) {
    if (e.key === 'Escape' && $('fl-back')) {
      e.preventDefault();
      e.stopPropagation();
      closeTaskWindow();
    }
  },
  true,
);
