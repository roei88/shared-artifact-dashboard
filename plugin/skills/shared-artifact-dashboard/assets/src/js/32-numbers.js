/* two people (or a person and an automation) can create at the same moment and get the same number. The page of whoever created one of the
     two settles it: the earlier one keeps the number, the later one takes the next free one. Every page reaches the same answer. */
/* the highest number the project ever used, also by tasks that only the log remembers: numbers are not used again */
var numFloors = {};
function highestNumber(pid) {
  var top = numFloors[pid] || 0;
  var loc = readUnsaved().items || {};
  var rx = new RegExp('^' + symbolOf(pid).replace(/[^A-Za-z0-9]/g, '') + '-(\\d+)');
  function see(n) {
    if (n > top) {
      top = n;
    }
  }
  allItems.forEach(function (x) {
    if (projectIdOf(x) === pid) {
      see(x.num || 0);
    }
  });
  Object.keys(loc).forEach(function (k) {
    if (loc[k].d && projectIdOf(loc[k].d) === pid) {
      see(loc[k].d.num || 0);
    }
  });
  logs.concat(liveDocs.log || []).forEach(function (e) {
    var m = rx.exec(e.key || '');
    if (m) {
      see(+m[1]);
    }
  });
  return top;
}
function fixNumbers(id) {
  if (!canWrite || !db || !isConfirmed.items) {
    return;
  }
  var me = allItems.filter(function (x) {
    return x.id === id;
  })[0];
  if (!me || !me.num) {
    return;
  }
  var twins = allItems.filter(function (x) {
    return projectIdOf(x) === projectIdOf(me) && x.num === me.num;
  });
  if (twins.length < 2) {
    return;
  }
  twins.sort(function (a, b) {
    return (
      String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id).localeCompare(String(b.id))
    );
  });
  var top = highestNumber(projectIdOf(me));
  twins.slice(1).forEach(function (x) {
    var old = keyOf(x);
    top++;
    numFloors[projectIdOf(me)] = top;
    updateDoc('items', x.id, { num: top }, T('log.renumbered', { old: old }));
    toast(
      T('msg.renumbered', {
        old: old,
        title: String(x.title || '').slice(0, 40),
        sym: symbolOf(projectIdOf(me)),
        num: top,
      }),
      7000,
    );
  });
}
/* that page can be gone before it settles it (closed, or reloaded by a new version of the board), and a script never does. So every open page looks
     for two tasks with one number, and after a wait that lets the others go first, settles it. Only when one of them is from the last week: people already
     know older tasks by their number. */
var twinRepairTimer = null;
function findNumberTwin(list) {
  var by = {};
  var weekAgo = new Date(Date.now() - 6048e5).toISOString();
  var id = '';
  list.forEach(function (x) {
    if (x.num) {
      var k = projectIdOf(x) + ' ' + x.num;
      (by[k] = by[k] || []).push(x);
    }
  });
  Object.keys(by).some(function (k) {
    if (
      by[k].length > 1 &&
      by[k].some(function (x) {
        return String(x.createdAt || '') > weekAgo;
      })
    ) {
      id = by[k][0].id;
    }
    return id;
  });
  return id;
}
function scheduleTwinRepair() {
  if (twinRepairTimer || !findNumberTwin(liveDocs.items || [])) {
    return;
  }
  twinRepairTimer = setTimeout(
    function () {
      twinRepairTimer = null;
      var id = findNumberTwin(allItems);
      if (id) {
        fixNumbers(id);
        scheduleTwinRepair();
      }
    },
    14000 + Math.random() * 10000,
  );
}
function numberItems() {
  var max = 0;
  items.forEach(function (i) {
    if (i.num > max) {
      max = i.num;
    }
  });
  items
    .filter(function (i) {
      return !i.num;
    })
    .sort(function (a, b) {
      return String(a.createdAt).localeCompare(String(b.createdAt));
    })
    .forEach(function (i) {
      i._n = ++max;
    });
  var seen = {};
  items
    .slice()
    .sort(function (a, b) {
      return String(a.createdAt).localeCompare(String(b.createdAt)) || String(a.id).localeCompare(String(b.id));
    })
    .forEach(function (i) {
      var n = i.num || i._n;
      seen[n] = (seen[n] || 0) + 1;
      i._dup = seen[n] > 1 ? seen[n] : 0;
    });
}
function keyOf(i) {
  return symbolOf(projectIdOf(i)) + '-' + (i.num || i._n || '?') + (i._dup ? '-' + i._dup : '');
}
