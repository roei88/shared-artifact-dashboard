/* Helpers for the elements of the page: finding and making them, clicks, panels, the status line, small dialogs. */
var $ = function (id) {
  return document.getElementById(id);
};
function isTypingIn(id) {
  var ae = document.activeElement;
  var box = $(id);
  return !!(ae && box && box.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
}
function isTypingInTasks() {
  return isTypingIn('items');
}
function dateField(id, value, onSave) {
  var inp = document.createElement('input');
  inp.type = 'date';
  inp.id = id;
  inp.value = value || '';
  var t = null;
  var last = value || '';
  function plausible(v) {
    if (v === '') {
      return true;
    }
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    return !!m && +m[1] >= 2024 && +m[1] <= 2100;
  }
  function commit(final) {
    clearTimeout(t);
    t = null;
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
    clearTimeout(t);
    if (plausible(inp.value)) {
      t = setTimeout(function () {
        commit(false);
      }, 2500);
    }
  });
  inp.addEventListener('blur', function () {
    commit(true);
  });
  inp.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit(true);
    }
  });
  return inp;
}
/* ---------- helpers ---------- */
function el(tag, cls, text) {
  var e = document.createElement(tag);
  if (tag === 'button') {
    e.type = 'button';
  }
  if (cls) {
    e.className = cls;
  }
  if (text != null) {
    e.textContent = text;
  }
  return e;
}
function onClick(e, fn) {
  e.addEventListener('click', fn);
}
function fillSelect(select, map, def) {
  select.textContent = '';
  Object.keys(map).forEach(function (k) {
    var o = document.createElement('option');
    o.value = k;
    o.textContent = map[k];
    if (k === String(def)) {
      o.selected = true;
    }
    select.appendChild(o);
  });
}
var toastT;
function toast(msg, ms) {
  var t = $('toast');
  if (!t) {
    t = el('div', 'toast');
    t.id = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(function () {
    t.hidden = true;
  }, ms || 2600);
}
function setStatus(title, detail) {
  var s = $('status');
  if (!title) {
    s.hidden = true;
    s.textContent = '';
    return;
  }
  s.hidden = false;
  s.textContent = '';
  s.appendChild(el('b', null, title));
  if (detail) {
    s.appendChild(el('span', 'small muted', detail));
  }
}
function showSyncState(t) {
  var e = $('sync');
  if (e) {
    e.textContent = t;
  }
  var lg = document.querySelector('.ovr-top .logo');
  if (lg) {
    lg.title = T('sync.title', { state: t });
  }
}
function confirmBox(o) {
  return new Promise(function (res) {
    var prev = document.activeElement;
    var back = el('div', 'cf-back');
    var dlg = el('div', 'cf-dlg');
    dlg.setAttribute('role', 'alertdialog');
    dlg.setAttribute('aria-modal', 'true');
    var h = el('h3', 'cf-title', o.title);
    h.id = 'cf-title';
    dlg.setAttribute('aria-labelledby', 'cf-title');
    dlg.appendChild(h);
    if (o.text) {
      var t = el('p', 'cf-text', o.text);
      t.id = 'cf-text';
      dlg.setAttribute('aria-describedby', 'cf-text');
      dlg.appendChild(t);
    }
    var row = el('div', 'cf-row');
    var yes = el('button', o.danger ? 'danger solid' : 'primary', o.ok || T('common.confirm'));
    var no = el('button', null, o.cancel || T('common.cancel'));
    row.appendChild(yes);
    row.appendChild(no);
    dlg.appendChild(row);
    back.appendChild(dlg);
    var done = function (v) {
      document.removeEventListener('keydown', key, true);
      back.remove();
      try {
        if (prev && prev.focus) {
          prev.focus({ preventScroll: true });
        }
      } catch (e) {}
      res(v);
    };
    var key = function (e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        done(false);
      } else if (e.key === 'Tab') {
        var f = [yes, no];
        var i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
      }
    };
    onClick(yes, function () {
      done(true);
    });
    onClick(no, function () {
      done(false);
    });
    onClick(back, function (e) {
      if (e.target === back) {
        done(false);
      }
    });
    document.addEventListener('keydown', key, true);
    document.body.appendChild(back);
    no.focus();
  });
}
/* room between the edge of the window and the start (or end) of a button, for a panel placed with inset-inline */
function distanceFromSide(rc, end) {
  return !end !== RTL ? rc.left : innerWidth - rc.right;
}
/* a panel opens under its button, or above it when there is no room (in the editor look the version is at the bottom) */
function moveWithArrows(m, e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    var bs = Array.prototype.slice.call(m.querySelectorAll('button'));
    var k = bs.indexOf(document.activeElement);
    k = (k + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length;
    bs[k].focus();
  }
}
function placePanel(p, rc) {
  var h = p.offsetHeight;
  p.style.top = Math.round(rc.bottom + h + 8 < innerHeight ? rc.bottom + 4 : Math.max(8, rc.top - h - 4)) + 'px';
}
