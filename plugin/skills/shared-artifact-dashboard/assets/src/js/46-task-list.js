/* The list of tasks: drawing it, sorting, dragging, and staying at the same place when it is drawn again. */
document.addEventListener(
  'click',
  function (e) {
    var t = e.target;
    if (!t || !document.contains(t)) {
      return;
    }
    var od = openCardDetails();
    if (!od) {
      return;
    }
    if (od.parentNode.contains(t)) {
      return;
    }
    if (t.closest && t.closest('#vb-menu,#pp-menu,.pp-back,.cf-back,#toast,#fl-back,#lb-back')) {
      return;
    }
    closeOtherCards(null);
  },
  true,
);
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape' || e.defaultPrevented) {
    return;
  }
  if ($('vb-menu') || $('pp-menu') || $('pp-form')) {
    return;
  }
  var od = openCardDetails();
  if (!od) {
    return;
  }
  var ae = document.activeElement;
  if (ae && ae.tagName === 'SELECT') {
    return;
  }
  od.open = false;
  var sm = od.querySelector('summary');
  if (sm) {
    sm.focus({ preventScroll: true });
  }
});
var sortableLoaded = false;
/* only the exact file that was checked may run: a changed one is refused by the browser */
function loadScript(src, sum) {
  return new Promise(function (res, rej) {
    var s = document.createElement('script');
    s.integrity = 'sha512-' + sum;
    s.crossOrigin = 'anonymous';
    s.referrerPolicy = 'no-referrer';
    s.src = src;
    s.onload = res;
    s.onerror = function () {
      rej(new Error('load ' + src));
    };
    document.head.appendChild(s);
  });
}
var sortables = [];
var dragging = false;
var lastViewKey = '';
function removeSortables() {
  sortables.forEach(function (s) {
    try {
      s.destroy();
    } catch (e) {}
  });
  sortables = [];
}
function renderCounts() {
  var tn = $('tab-tasks-n');
  var sn = $('tab-side-n');
  var ti = $('tt-items-n');
  var nIt = document.querySelectorAll('#items .item').length;
  var nW = document.querySelectorAll('#inbox .ask').length;
  if (tn) {
    tn.textContent = '(' + (nIt + nW) + ')';
  }
  if (ti) {
    ti.textContent = nIt;
  }
  if (sn) {
    sn.textContent = '';
  }
}
/* a render replaces the cards; whoever is reading or tabbing through them stays where they were */
function keepPlace(box) {
  var k = [viewKey(), sortBy].join('|');
  var st = { same: k === lastViewKey, cols: {}, left: 0, pane: 0, f: null };
  lastViewKey = k;
  Array.prototype.forEach.call(box.querySelectorAll('.col-b'), function (b) {
    st.cols[b.dataset.col] = b.scrollTop;
  });
  var bd = box.querySelector('.board');
  var pn = $('pane-tasks');
  var a = document.activeElement;
  if (bd) {
    st.left = bd.scrollLeft;
  }
  if (pn) {
    st.pane = pn.scrollTop;
  }
  if (a && box.contains(a) && a.closest) {
    var c = a.closest('[data-id]');
    if (c) {
      var sel = '';
      if (a.tagName === 'SUMMARY') {
        sel = 'summary';
      } else if (a.classList.length) {
        sel = '.' + a.classList[0];
      }
      st.f = { id: c.dataset.id, sel: sel };
    }
  }
  return st;
}
function restorePlace(box, st) {
  if (st.same) {
    Array.prototype.forEach.call(box.querySelectorAll('.col-b'), function (b) {
      if (st.cols[b.dataset.col]) {
        b.scrollTop = st.cols[b.dataset.col];
      }
    });
    var bd = box.querySelector('.board');
    var pn = $('pane-tasks');
    if (bd && st.left) {
      bd.scrollLeft = st.left;
    }
    if (pn && pn.scrollTop !== st.pane) {
      pn.scrollTop = st.pane;
    }
  }
  if (st.f && st.f.sel) {
    var c = box.querySelector('[data-id="' + st.f.id + '"]');
    var t = c && c.querySelector(st.f.sel);
    if (t) {
      t.focus({ preventScroll: true });
    }
  }
}
/* where a card was dropped = its rank: halfway between its new neighbours. One field, one write, the same order for everyone */
function dropCard(id, from, to, ids) {
  var cur = items.filter(function (x) {
    return x.id === id;
  })[0];
  if (!cur) {
    return;
  }
  var data = {};
  var by = {};
  items.forEach(function (x) {
    by[x.id] = x;
  });
  if (from !== to) {
    data.status = STATUS_OF_COLUMN[to];
  }
  if (sortBy === 'manual') {
    var k = ids.indexOf(id);
    var p = by[ids[k - 1]];
    var n = by[ids[k + 1]];
    var a = p ? rankOf(p) : null;
    var b = n ? rankOf(n) : null;
    var r = rankOf(cur);
    if (p && n && b - a < 1e-6) {
      var base = rankOf(by[ids[0]]);
      ids.forEach(function (x, j) {
        if (x !== id && by[x] && rankOf(by[x]) !== base + j) {
          updateDoc('items', x, { rank: base + j }, '', { quiet: true });
        }
      });
      r = base + k;
    } else if (p && n) {
      if (!(r > a && r < b)) {
        r = (a + b) / 2;
      }
    } else if (p) {
      if (!(r > a)) {
        r = a + 1;
      }
    } else if (n) {
      if (!(r < b)) {
        r = b - 1;
      }
    }
    if (r !== rankOf(cur)) {
      data.rank = r;
    }
  }
  if (data.status) {
    updateDoc('items', id, data, T('action.moved'));
  } else if ('rank' in data) {
    updateDoc('items', id, data, '', { quiet: true });
  } else {
    renderItems();
  }
}
function attachSorts(board) {
  var man = sortBy === 'manual';
  Array.prototype.forEach.call(board.querySelectorAll('.col-b'), function (b) {
    sortables.push(
      window.Sortable.create(b, {
        group: 'cols',
        sort: man,
        animation: 150,
        handle: '.title-row',
        draggable: '.item',
        delay: 180,
        delayOnTouchOnly: true,
        touchStartThreshold: 6 /* a finger that moves is scrolling; a finger that waits is dragging */,
        onStart: function () {
          dragging = true;
        },
        onEnd: function (ev) {
          var id = ev.item.dataset.id;
          var from = ev.from.dataset.col;
          var to = ev.to.dataset.col;
          var ids = Array.prototype.map.call(ev.to.querySelectorAll('.item'), function (n) {
            return n.dataset.id;
          });
          var moved = from !== to || ev.oldDraggableIndex !== ev.newDraggableIndex;
          /* let the library finish with the old cards before they are replaced */
          setTimeout(function () {
            dragging = false;
            if (moved && canWrite && db) {
              dropCard(id, from, to, ids);
            } else {
              if (moved) {
                toast(T('msg.no_connection'));
              }
              if (moved || pendingRender) {
                renderItems();
              }
            }
          }, 0);
        },
      }),
    );
  });
}
function renderItems() {
  if (isTypingInTasks() || dragging) {
    pendingRender = true;
    return;
  }
  pendingRender = false;
  var box = $('items');
  var place = keepPlace(box);
  removeSortables();
  box.textContent = '';
  box.classList.toggle('is-board', view === 'board'); /* search keeps the chosen view (columns stay columns) */
  var list = items.filter(passesFilters).sort(SORTS[sortBy] || SORTS.manual);
  if (view === 'board') {
    var board = el('div', 'board');
    COLUMNS.forEach(function (col) {
      var its = list.filter(function (i) {
        return col[2].indexOf(i.status) >= 0;
      });
      var c = el('div', 'col');
      var h = el('div', 'col-h');
      h.appendChild(el('b', null, col[1]));
      h.appendChild(el('span', 'muted small', String(its.length)));
      c.appendChild(h);
      var body = el('div', 'col-b');
      body.dataset.col = col[0];
      its.forEach(function (i) {
        var cd = createCard(i);
        cd.classList.add('mini');
        body.appendChild(cd);
      });
      if (!its.length) {
        body.appendChild(el('p', 'muted small empty-col', T('empty.column')));
      }
      c.appendChild(body);
      board.appendChild(c);
    });
    box.appendChild(board);
    restorePlace(box, place);
    renderCounts();
    if (window.Sortable) {
      attachSorts(board);
    } else if (!sortableLoaded) {
      sortableLoaded = true;
      loadScript(
        'https://cdnjs.cloudflare.com/ajax/libs/Sortable/1.15.2/Sortable.min.js',
        'TelkP3PCMJv+viMWynjKcvLsQzx6dJHvIGhfqzFtZKgAjKM1YPqcwzzDEoTc/BHjf43PcPzTQOjuTr4YdE8lNQ==',
      )
        .then(function () {
          renderItems();
        })
        .catch(function () {
          sortableLoaded = false;
          logStep('sortable load failed');
          box.onpointermove = function (e) {
            if (!window.Sortable && e.buttons && e.pointerType === 'mouse' && e.target.closest('.mini .title-row')) {
              toast(T('msg.no_drag'));
            }
          };
        });
    }
    return;
  }
  if (!list.length) {
    var nothing = T('empty.tasks');
    if (query) {
      nothing = T('empty.filter');
    } else if (filter === 'archive') {
      nothing = T('empty.archive');
    }
    box.appendChild(el('div', 'empty', nothing));
  } else {
    var l = el('div', 'list');
    list.forEach(function (i) {
      l.appendChild(createCard(i));
    });
    box.appendChild(l);
    restorePlace(box, place);
  }
  renderCounts();
}
