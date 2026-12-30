/* ---------- "blocked by" ----------
     items.blockedBy is an optional list of document ids, not keys: fixNumbers() can change a number.
     Whether a task is blocked is worked out here from what the other tasks are now. It is never stored, so it cannot go stale. */
function blockDocs(ids) {
  return (Array.isArray(ids) ? ids : [])
    .map(function (id) {
      return allItems.filter(function (x) {
        return x.id === id;
      })[0];
    })
    .filter(Boolean);
}
function joinKeys(l) {
  return l.map(keyOf).join(', ');
}
function blockersOf(i) {
  function on(x) {
    return OPEN_STATUSES[x.status] && !x.archived && projectIdOf(x) === projectIdOf(i);
  }
  return on(i) ? blockDocs(i.blockedBy).filter(on) : [];
}
function isWaitingFor(i, id, seen) {
  if (i.id === id) {
    return true;
  }
  if (seen[i.id]) {
    return false;
  }
  seen[i.id] = 1;
  return blockDocs(i.blockedBy).some(function (x) {
    return isWaitingFor(x, id, seen);
  });
}
/* the field shows keys. An id that it does not show (a deleted task) stays in the list; what someone else added meanwhile stays too */
function blockField(i) {
  var l = document.createElement('label');
  var n = document.createElement('input');
  var was = blockDocs(i.blockedBy).filter(function (x) {
    return projectIdOf(x) === projectIdOf(i);
  });
  var ids = was.map(function (x) {
    return x.id;
  });
  l.textContent = T('field.blockedBy');
  l.htmlFor = n.id = 'e-blk-' + i.id;
  n.type = 'text';
  n.dir = 'ltr';
  n.value = joinKeys(was);
  n.addEventListener('change', function () {
    var mine = [];
    var bad = '';
    n.value
      .toUpperCase()
      .split(/[\s,]+/)
      .filter(Boolean)
      .forEach(function (k) {
        if (/^\d+$/.test(k)) {
          k = symbolOf(projectIdOf(i)) + '-' + k;
        }
        var x = items.filter(function (y) {
          return keyOf(y) === k;
        })[0];
        if (!x) {
          bad = T('msg.block_unknown', { key: k });
        } else if (ids.indexOf(x.id) < 0 && isWaitingFor(x, i.id, {})) {
          bad = T('msg.block_loop', { key: k });
        } else if (mine.indexOf(x.id) < 0) {
          mine.push(x.id);
        }
      });
    if (bad) {
      toast(bad, 6000);
    } else {
      updateDoc('items', i.id, { blockedBy: mergeList(ids, mine, latestItem(i).blockedBy) });
    }
  });
  l.appendChild(n);
  return l;
}
