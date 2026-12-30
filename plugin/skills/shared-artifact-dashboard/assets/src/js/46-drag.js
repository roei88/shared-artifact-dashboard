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

function renderLog() {
  var box = $('log');
  box.textContent = '';
  var all = logs.slice().sort(function (a, b) {
    return String(b.at).localeCompare(String(a.at));
  });
  var whos = {};
  all.forEach(function (e) {
    var w = authorOf(e);
    whos[w] = (whos[w] || 0) + 1;
  });
  var wf = $('logwho');
  wf.textContent = '';
  [['', T('log.all', { n: all.length })]]
    .concat(
      Object.keys(whos).map(function (w) {
        return [w, w + ' (' + whos[w] + ')'];
      }),
    )
    .forEach(function (p) {
      var bt = el('button', 'opt', p[1]);
      bt.setAttribute('aria-pressed', logWho === p[0] ? 'true' : 'false');
      onClick(bt, function () {
        logWho = p[0];
        renderLog();
      });
      wf.appendChild(bt);
    });
  var list = logWho
    ? all.filter(function (e) {
        return authorOf(e) === logWho;
      })
    : all;
  $('log-count').textContent = all.length || '';
  if (!list.length) {
    box.appendChild(el('p', 'muted', T('log.empty')));
    return;
  }
  list.slice(0, 300).forEach(function (e) {
    var row = el('div', 'log-row' + (e.key && e.col === 'items' ? ' link' : ''));
    if (e.key && e.col === 'items') {
      row.title = T('log.show', { key: e.key });
      onClick(row, function () {
        query = $('q').value = e.key;
        setTab('tasks');
        renderItems();
      });
    }
    row.appendChild(el('span', 'log-at', formatTime(e.at)));
    var txt = el('span', 'log-txt');
    txt.appendChild(el('b', null, authorOf(e) + ' · ' + e.action + ' '));
    if (e.key || e.title) {
      txt.appendChild(document.createTextNode((e.key ? e.key + ' ' : '') + (e.title ? '"' + e.title + '"' : '')));
    }
    if (e.details) {
      txt.appendChild(el('span', 'muted small', ' · ' + e.details));
    }
    row.appendChild(txt);
    box.appendChild(row);
  });
}
