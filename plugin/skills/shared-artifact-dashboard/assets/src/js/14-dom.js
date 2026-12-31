// Helpers for the elements of the page: finding and making them, clicks, panels, the status line, small dialogs.
// a main control is in the main frame at every width: at its own place on a wide screen, beside the tabs on a narrow one
function keepInFrame(button, atWide) {
  var wide = matchMedia('(min-width:1180px)');
  function place() {
    if (wide.matches) {
      atWide();
    } else {
      document.querySelector('.tabs').append(button);
    }
  }
  wide.addEventListener('change', place);
  place();
}
var $ = function (id) {
  return document.getElementById(id);
};
function isTypingIn(id) {
  var focused = document.activeElement;
  var box = $(id);
  return !!(focused && box && box.contains(focused) && /^(INPUT|TEXTAREA|SELECT)$/.test(focused.tagName));
}
function isTypingInTasks() {
  return isTypingIn('items');
}
function dateField(id, value, onSave) {
  var inp = document.createElement('input');
  inp.type = 'date';
  inp.id = id;
  inp.value = value || '';
  var timer = null;
  var last = value || '';
  function plausible(typed) {
    if (typed === '') {
      return true;
    }
    var parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typed);
    return !!parts && +parts[1] >= 2024 && +parts[1] <= 2100;
  }
  function commit(final) {
    clearTimeout(timer);
    timer = null;
    if (inp.value === last) {
      return;
    }
    if (!plausible(inp.value)) {
      if (final) {
        toast(T('msg.bad_date'));
        inp.value = last;
      }
      return;
    }
    last = inp.value;
    onSave(inp.value);
  }
  inp.addEventListener('change', function () {
    clearTimeout(timer);
    if (plausible(inp.value)) {
      timer = setTimeout(function () {
        commit(false);
      }, 2500);
    }
  });
  inp.addEventListener('blur', function () {
    commit(true);
  });
  inp.addEventListener('keydown', function (event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit(true);
    }
  });
  return inp;
}
function el(tag, cls, text) {
  var element = document.createElement(tag);
  if (tag === 'button') {
    element.type = 'button';
  }
  if (cls) {
    element.className = cls;
  }
  if (text != null) {
    element.textContent = text;
  }
  return element;
}
function onClick(element, handler) {
  element.addEventListener('click', handler);
}
function fillSelect(select, map, def) {
  select.textContent = '';
  Object.keys(map).forEach(function (key) {
    // on a home: someone who left is not offered, only shown where they already are
    if (CONFIG.left && CONFIG.left[key] === map[key] && key !== String(def)) {
      return;
    }
    var option = document.createElement('option');
    option.value = key;
    option.textContent = map[key];
    if (key === String(def)) {
      option.selected = true;
    }
    select.appendChild(option);
  });
}
var toastT;
function toast(msg, ms) {
  var box = $('toast');
  if (!box) {
    box = el('div', 'toast');
    box.id = 'toast';
    box.setAttribute('role', 'status');
    document.body.appendChild(box);
  }
  box.textContent = msg;
  box.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(function () {
    box.hidden = true;
  }, ms || 2600);
}
function setStatus(title, detail) {
  var line = $('status');
  if (!title) {
    line.hidden = true;
    line.textContent = '';
    return;
  }
  line.hidden = false;
  line.textContent = '';
  line.appendChild(el('b', null, title));
  if (detail) {
    line.appendChild(el('span', 'small muted', detail));
  }
}
function showSyncState(state) {
  var box = $('sync');
  if (box) {
    box.textContent = state;
  }
  var logo = document.querySelector('.ovr-top .logo');
  if (logo) {
    logo.title = T('sync.title', { state: state });
  }
}
// the dialog that asks a question, not yet on the page
function confirmDialog(options) {
  var back = el('div', 'cf-back');
  var dialog = el('div', 'cf-dlg');
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-modal', 'true');
  var heading = el('h3', 'cf-title', options.title);
  heading.id = 'cf-title';
  dialog.setAttribute('aria-labelledby', 'cf-title');
  dialog.appendChild(heading);
  if (options.text) {
    var text = el('p', 'cf-text', options.text);
    text.id = 'cf-text';
    dialog.setAttribute('aria-describedby', 'cf-text');
    dialog.appendChild(text);
  }
  var row = el('div', 'cf-row');
  var yes = el('button', options.danger ? 'danger solid' : 'primary', options.ok || T('common.confirm'));
  var noButton = el('button', null, options.cancel || T('common.cancel'));
  row.appendChild(yes);
  if (options.cancel !== false) {
    row.appendChild(noButton); // a message that only tells has one button
  }
  dialog.appendChild(row);
  back.appendChild(dialog);
  return { back: back, yes: yes, no: noButton };
}
// a message that the person closes: what cannot be done here, and what can
function tellBox(title, text) {
  return confirmBox({ title: title, text: text, ok: T('common.close'), cancel: false });
}
// resolves true for yes; Escape, the no button and a click outside answer no
function confirmBox(options) {
  return new Promise(function (resolve) {
    var before = document.activeElement;
    var parts = confirmDialog(options);
    function done(answer) {
      document.removeEventListener('keydown', onKey, true);
      parts.back.remove();
      try {
        if (before && before.focus) {
          before.focus({ preventScroll: true });
        }
      } catch (error) {}
      resolve(answer);
    }
    function onKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        done(false);
      } else if (event.key === 'Tab') {
        var buttons = [parts.yes, parts.no].filter(function (button) {
          return button.isConnected;
        });
        var index = buttons.indexOf(document.activeElement);
        event.preventDefault();
        buttons[(index + (event.shiftKey ? buttons.length - 1 : 1)) % buttons.length].focus();
      }
    }
    onClick(parts.yes, function () {
      done(true);
    });
    onClick(parts.no, function () {
      done(false);
    });
    onClick(parts.back, function (event) {
      if (event.target === parts.back) {
        done(false);
      }
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(parts.back);
    parts.no.focus();
  });
}
// room between the edge of the window and the start (or end) of a button, for a panel placed with inset-inline
function distanceFromSide(rect, end) {
  return !end !== RTL ? rect.left : innerWidth - rect.right;
}
function moveWithArrows(menu, event) {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    var buttons = Array.prototype.slice.call(menu.querySelectorAll('button'));
    var index = buttons.indexOf(document.activeElement);
    index = (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
    buttons[index].focus();
  }
}
// a panel opens under its button, or above it when there is no room (in the editor look the version is at the bottom)
function placePanel(panel, rect) {
  var height = panel.offsetHeight;
  panel.style.top =
    Math.round(rect.bottom + height + 8 < innerHeight ? rect.bottom + 4 : Math.max(8, rect.top - height - 4)) + 'px';
}
