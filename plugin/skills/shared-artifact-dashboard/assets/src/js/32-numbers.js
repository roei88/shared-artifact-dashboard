// two people (or a person and an automation) can create at the same moment and get the same number. The page of whoever
// created one of the two settles it: the earlier one keeps the number, the later one takes the next free one. Every
// page reaches the same answer.
// the highest number the project ever used, also by tasks that only the log remembers: numbers are not used again
var numFloors = {};
function highestNumber(pid) {
  var top = numFloors[pid] || 0;
  var loc = readUnsaved().items || {};
  var letters = symbolsOf(pid).map(function (symbol) {
    return symbol.replace(/[^A-Za-z0-9]/g, '');
  });
  var pattern = new RegExp('^(?:' + letters.join('|') + ')-(\\d+)');
  function see(number) {
    if (number > top) {
      top = number;
    }
  }
  allItems.forEach(function (item) {
    if (projectIdOf(item) === pid) {
      see(item.num || 0);
    }
  });
  Object.keys(loc).forEach(function (key) {
    if (loc[key].d && projectIdOf(loc[key].d) === pid) {
      see(loc[key].d.num || 0);
    }
  });
  logs.concat(liveDocs.log || []).forEach(function (entry) {
    var match = pattern.exec(entry.key || '');
    if (match) {
      see(+match[1]);
    }
  });
  return top;
}
function fixNumbers(id) {
  if (!canWrite || !db || !isConfirmed.items) {
    return;
  }
  var mine = allItems.filter(function (item) {
    return item.id === id;
  })[0];
  if (!mine || !mine.num) {
    return;
  }
  var twins = allItems.filter(function (item) {
    return projectIdOf(item) === projectIdOf(mine) && item.num === mine.num;
  });
  if (twins.length < 2) {
    return;
  }
  twins.sort(function (first, second) {
    return (
      String(first.createdAt || '').localeCompare(String(second.createdAt || '')) ||
      String(first.id).localeCompare(String(second.id))
    );
  });
  var top = highestNumber(projectIdOf(mine));
  twins.slice(1).forEach(function (item) {
    var old = keyOf(item);
    top++;
    numFloors[projectIdOf(mine)] = top;
    updateDoc('items', item.id, { num: top }, T('log.renumbered', { old: old }));
    toast(
      T('msg.renumbered', {
        old: old,
        title: String(item.title || '').slice(0, 40),
        sym: symbolOf(projectIdOf(mine)),
        num: top,
      }),
      7000,
    );
  });
}
// that page can be gone before it settles it (closed, or reloaded by a new version of the board), and a script never
// does. So every open page looks for two tasks with one number, and after a wait that lets the others go first, settles
// it. Only when one of them is from the last week: people already know older tasks by their number.
var twinRepairTimer = null;
function findNumberTwin(list) {
  var taken = {};
  var weekAgo = new Date(Date.now() - 6048e5).toISOString();
  var id = '';
  list.forEach(function (item) {
    if (item.num) {
      var key = projectIdOf(item) + ' ' + item.num;
      (taken[key] = taken[key] || []).push(item);
    }
  });
  Object.keys(taken).some(function (key) {
    if (
      taken[key].length > 1 &&
      taken[key].some(function (item) {
        return String(item.createdAt || '') > weekAgo;
      })
    ) {
      id = taken[key][0].id;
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
  items.forEach(function (item) {
    if (item.num > max) {
      max = item.num;
    }
  });
  items
    .filter(function (item) {
      return !item.num;
    })
    .sort(function (first, second) {
      return String(first.createdAt).localeCompare(String(second.createdAt));
    })
    .forEach(function (item) {
      item._n = ++max;
    });
  var seen = {};
  items
    .slice()
    .sort(function (first, second) {
      return (
        String(first.createdAt).localeCompare(String(second.createdAt)) ||
        String(first.id).localeCompare(String(second.id))
      );
    })
    .forEach(function (item) {
      var number = item.num || item._n;
      seen[number] = (seen[number] || 0) + 1;
      item._dup = seen[number] > 1 ? seen[number] : 0;
    });
}
function keyOf(item) {
  return symbolOf(projectIdOf(item)) + '-' + (item.num || item._n || '?') + (item._dup ? '-' + item._dup : '');
}
