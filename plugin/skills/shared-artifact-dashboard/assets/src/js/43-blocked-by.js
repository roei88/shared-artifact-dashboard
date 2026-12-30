/* ---------- "blocked by" ----------
     items.blockedBy is an optional list of document ids, not keys: fixNumbers() can change a number.
     Whether a task is blocked is worked out here from what the other tasks are now. It is never stored, so it cannot go stale. */
function blockDocs(ids) {
  return (Array.isArray(ids) ? ids : [])
    .map(function (id) {
      return allItems.filter(function (other) {
        return other.id === id;
      })[0];
    })
    .filter(Boolean);
}
function joinKeys(list) {
  return list.map(keyOf).join(', ');
}
function blockersOf(item) {
  function counts(other) {
    return OPEN_STATUSES[other.status] && !other.archived && projectIdOf(other) === projectIdOf(item);
  }
  return counts(item) ? blockDocs(item.blockedBy).filter(counts) : [];
}
function isWaitingFor(item, id, seen) {
  if (item.id === id) {
    return true;
  }
  if (seen[item.id]) {
    return false;
  }
  seen[item.id] = 1;
  return blockDocs(item.blockedBy).some(function (other) {
    return isWaitingFor(other, id, seen);
  });
}
// the tasks that the typed keys name, or what is wrong with one of them
function readBlockers(item, typed, shownIds) {
  var found = [];
  var problem = '';
  typed
    .toUpperCase()
    .split(/[\s,]+/)
    .filter(Boolean)
    .forEach(function (key) {
      if (/^\d+$/.test(key)) {
        key = symbolOf(projectIdOf(item)) + '-' + key;
      }
      var task = items.filter(function (other) {
        return keyOf(other) === key;
      })[0];
      if (!task) {
        problem = T('msg.block_unknown', { key: key });
      } else if (shownIds.indexOf(task.id) < 0 && isWaitingFor(task, item.id, {})) {
        problem = T('msg.block_loop', { key: key });
      } else if (found.indexOf(task.id) < 0) {
        found.push(task.id);
      }
    });
  return { ids: found, problem: problem };
}
// the field shows keys. An id that it does not show (a deleted task) stays in the list;
// what someone else added meanwhile stays too
function blockField(item) {
  var label = document.createElement('label');
  var input = document.createElement('input');
  var shown = blockDocs(item.blockedBy).filter(function (other) {
    return projectIdOf(other) === projectIdOf(item);
  });
  var shownIds = shown.map(function (other) {
    return other.id;
  });
  label.textContent = T('field.blockedBy');
  label.htmlFor = input.id = 'e-blk-' + item.id;
  input.type = 'text';
  input.dir = 'ltr';
  input.value = joinKeys(shown);
  input.addEventListener('change', function () {
    var read = readBlockers(item, input.value, shownIds);
    if (read.problem) {
      toast(read.problem, 6000);
    } else {
      updateDoc('items', item.id, { blockedBy: mergeList(shownIds, read.ids, latestItem(item).blockedBy) });
    }
  });
  label.appendChild(input);
  return label;
}
