/* The list of tasks: drawing it, sorting, dragging, and staying at the same place when it is drawn again. */
document.addEventListener(
  'click',
  function (event) {
    var target = event.target;
    if (!target || !document.contains(target)) {
      return;
    }
    var open = openCardDetails();
    if (!open) {
      return;
    }
    if (open.parentNode.contains(target)) {
      return;
    }
    if (target.closest && target.closest('#vb-menu,#pp-menu,.pp-back,.cf-back,#toast,#fl-back,#lb-back')) {
      return;
    }
    closeOtherCards(null);
  },
  true,
);
document.addEventListener('keydown', function (event) {
  if (event.key !== 'Escape' || event.defaultPrevented) {
    return;
  }
  if ($('vb-menu') || $('pp-menu') || $('pp-form')) {
    return;
  }
  var open = openCardDetails();
  if (!open) {
    return;
  }
  var focused = document.activeElement;
  if (focused && focused.tagName === 'SELECT') {
    return;
  }
  open.open = false;
  focusSummary(open);
});
var sortableLoaded = false;
// only the exact file that was checked may run: a changed one is refused by the browser
function loadScript(src, sum) {
  return new Promise(function (resolve, reject) {
    var script = document.createElement('script');
    script.integrity = 'sha512-' + sum;
    script.crossOrigin = 'anonymous';
    script.referrerPolicy = 'no-referrer';
    script.src = src;
    script.onload = resolve;
    script.onerror = function () {
      reject(new Error('load ' + src));
    };
    document.head.appendChild(script);
  });
}
var sortables = [];
var dragging = false;
var lastViewKey = '';
function removeSortables() {
  sortables.forEach(function (sortable) {
    try {
      sortable.destroy();
    } catch (error) {}
  });
  sortables = [];
}
function renderCounts() {
  var tasksTab = $('tab-tasks-n');
  var sideTab = $('tab-side-n');
  var itemsTab = $('tt-items-n');
  var shown = document.querySelectorAll('#items .item').length;
  var waiting = document.querySelectorAll('#inbox .ask').length;
  if (tasksTab) {
    tasksTab.textContent = '(' + (shown + waiting) + ')';
  }
  if (itemsTab) {
    itemsTab.textContent = shown;
  }
  if (sideTab) {
    sideTab.textContent = '';
  }
}
// a render replaces the cards; whoever is reading or tabbing through them stays where they were
function keepPlace(box) {
  var key = [viewKey(), sortBy].join('|');
  var place = { same: key === lastViewKey, cols: {}, left: 0, pane: 0, focus: null };
  lastViewKey = key;
  Array.prototype.forEach.call(box.querySelectorAll('.col-b'), function (column) {
    place.cols[column.dataset.col] = column.scrollTop;
  });
  var board = box.querySelector('.board');
  var pane = $('pane-tasks');
  var focused = document.activeElement;
  if (board) {
    place.left = board.scrollLeft;
  }
  if (pane) {
    place.pane = pane.scrollTop;
  }
  if (focused && box.contains(focused) && focused.closest) {
    var card = focused.closest('[data-id]');
    if (card) {
      var selector = '';
      if (focused.tagName === 'SUMMARY') {
        selector = 'summary';
      } else if (focused.classList.length) {
        selector = '.' + focused.classList[0];
      }
      place.focus = { id: card.dataset.id, selector: selector };
    }
  }
  return place;
}
function restorePlace(box, place) {
  if (place.same) {
    Array.prototype.forEach.call(box.querySelectorAll('.col-b'), function (column) {
      if (place.cols[column.dataset.col]) {
        column.scrollTop = place.cols[column.dataset.col];
      }
    });
    var board = box.querySelector('.board');
    var pane = $('pane-tasks');
    if (board && place.left) {
      board.scrollLeft = place.left;
    }
    if (pane && pane.scrollTop !== place.pane) {
      pane.scrollTop = place.pane;
    }
  }
  if (place.focus && place.focus.selector) {
    var card = box.querySelector('[data-id="' + place.focus.id + '"]');
    var target = card && card.querySelector(place.focus.selector);
    if (target) {
      target.focus({ preventScroll: true });
    }
  }
}
// the rank halfway between the new neighbours. When there is no room left between them,
// every card of the column gets a whole number again
function rankAtDrop(current, id, ids) {
  var itemById = {};
  items.forEach(function (item) {
    itemById[item.id] = item;
  });
  var place = ids.indexOf(id);
  var before = itemById[ids[place - 1]];
  var after = itemById[ids[place + 1]];
  var low = before ? rankOf(before) : null;
  var high = after ? rankOf(after) : null;
  var rank = rankOf(current);
  if (before && after && high - low < 1e-6) {
    var base = rankOf(itemById[ids[0]]);
    ids.forEach(function (other, i) {
      if (other !== id && itemById[other] && rankOf(itemById[other]) !== base + i) {
        updateDoc('items', other, { rank: base + i }, '', { quiet: true });
      }
    });
    return base + place;
  }
  if (before && after) {
    return rank > low && rank < high ? rank : (low + high) / 2;
  }
  if (before) {
    return rank > low ? rank : low + 1;
  }
  if (after) {
    return rank < high ? rank : high - 1;
  }
  return rank;
}
// where a card was dropped = its rank. One field, one write, the same order for everyone
function dropCard(id, from, to, ids) {
  var current = items.filter(function (item) {
    return item.id === id;
  })[0];
  if (!current) {
    return;
  }
  var data = {};
  if (from !== to) {
    data.status = STATUS_OF_COLUMN[to];
  }
  if (sortBy === 'manual') {
    var rank = rankAtDrop(current, id, ids);
    if (rank !== rankOf(current)) {
      data.rank = rank;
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
function afterDrag(move) {
  var id = move.item.dataset.id;
  var from = move.from.dataset.col;
  var to = move.to.dataset.col;
  var ids = Array.prototype.map.call(move.to.querySelectorAll('.item'), function (node) {
    return node.dataset.id;
  });
  var moved = from !== to || move.oldDraggableIndex !== move.newDraggableIndex;
  // let the library finish with the old cards before they are replaced
  setTimeout(function () {
    dragging = false;
    if (moved && canWrite && db) {
      dropCard(id, from, to, ids);
      return;
    }
    if (moved) {
      toast(T('msg.no_connection'));
    }
    if (moved || pendingRender) {
      renderItems();
    }
  }, 0);
}
function attachSorts(board) {
  var isManual = sortBy === 'manual';
  Array.prototype.forEach.call(board.querySelectorAll('.col-b'), function (column) {
    sortables.push(
      window.Sortable.create(column, {
        group: 'cols',
        sort: isManual,
        animation: 150,
        handle: '.title-row',
        draggable: '.item',
        delay: 180,
        delayOnTouchOnly: true,
        touchStartThreshold: 6 /* a finger that moves is scrolling; a finger that waits is dragging */,
        onStart: function () {
          dragging = true;
        },
        onEnd: afterDrag,
      }),
    );
  });
}
function boardColumns(list) {
  var board = el('div', 'board');
  COLUMNS.forEach(function (column) {
    var cards = list.filter(function (item) {
      return column[2].indexOf(item.status) >= 0;
    });
    var box = el('div', 'col');
    var head = el('div', 'col-h');
    head.appendChild(el('b', null, column[1]));
    head.appendChild(el('span', 'muted small', String(cards.length)));
    box.appendChild(head);
    var body = el('div', 'col-b');
    body.dataset.col = column[0];
    cards.forEach(function (item) {
      var card = createCard(item);
      card.classList.add('mini');
      body.appendChild(card);
    });
    if (!cards.length) {
      body.appendChild(el('p', 'muted small empty-col', T('empty.column')));
    }
    box.appendChild(body);
    board.appendChild(box);
  });
  return board;
}
// the library for dragging comes once, when the board is first shown
function loadSortable(box) {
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
      box.onpointermove = function (event) {
        var isDrag = !window.Sortable && event.buttons && event.pointerType === 'mouse';
        if (isDrag && event.target.closest('.mini .title-row')) {
          toast(T('msg.no_drag'));
        }
      };
    });
}
function emptyText() {
  if (query) {
    return T('empty.filter');
  }
  return filter === 'archive' ? T('empty.archive') : T('empty.tasks');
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
  box.classList.toggle('is-board', view === 'board'); // search keeps the chosen view (columns stay columns)
  var list = items.filter(passesFilters).sort(SORTS[sortBy] || SORTS.manual);
  if (view === 'board') {
    var board = boardColumns(list);
    box.appendChild(board);
    restorePlace(box, place);
    renderCounts();
    if (window.Sortable) {
      attachSorts(board);
    } else if (!sortableLoaded) {
      loadSortable(box);
    }
    return;
  }
  if (!list.length) {
    box.appendChild(el('div', 'empty', emptyText()));
  } else {
    var rows = el('div', 'list');
    list.forEach(function (item) {
      rows.appendChild(createCard(item));
    });
    box.appendChild(rows);
    restorePlace(box, place);
  }
  renderCounts();
}
