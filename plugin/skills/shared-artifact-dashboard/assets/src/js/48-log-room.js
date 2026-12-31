/* How full the board is, and the way out: the oldest entries of the log can be deleted. Nothing is deleted by itself. */
var roomProgress = ''; // how far the deleting is, "120 / 2000"; '' when none is running
// the documents that count, and how many the board takes. `window.BOARD_ROOM` is set by the tests only
function boardRoom() {
  var set = window.BOARD_ROOM || {};
  var used = ['items', 'releases', 'projects', 'log'].reduce(function (sum, col) {
    return sum + (liveDocs[col] || []).length;
  }, 0);
  return { used: used, limit: set.limit || (HOME ? 100000 : 25000), keep: set.keep || 5000, wait: set.wait || 20000 };
}
// the ids of at most 2,000 entries, the oldest first. The newest stay, and for each project the entry with the highest
// number under any of its letters: the numbers of deleted tasks are known from the log only
function logToDelete() {
  var entries = (liveDocs.log || []).slice().sort(function (first, second) {
    return String(first.at).localeCompare(String(second.at));
  });
  var stay = {};
  listProjects().forEach(function (project) {
    var letters = symbolsOf(project.id).map(function (symbol) {
      return symbol.replace(/[^A-Za-z0-9]/g, '');
    });
    var pattern = new RegExp('^(?:' + letters.join('|') + ')-(\\d+)');
    var highest = null;
    var top = 0;
    entries.forEach(function (entry) {
      var match = pattern.exec(entry.key || '');
      if (match && +match[1] >= top) {
        top = +match[1];
        highest = entry.id;
      }
    });
    stay[highest] = true;
  });
  return entries
    .slice(0, Math.max(0, entries.length - boardRoom().keep))
    .filter(function (entry) {
      return !stay[entry.id];
    })
    .slice(0, 2000)
    .map(function (entry) {
      return entry.id;
    });
}
// a home that says "too fast" is waited for: its count starts anew every minute
async function deleteEntry(id) {
  for (var waits = 0; ; waits++) {
    try {
      return await retry(function () {
        return db.collection('log').doc(id).delete();
      });
    } catch (error) {
      if (!error || error.code !== 'resource_exhausted' || waits >= 4) {
        throw error;
      }
      await sleep(boardRoom().wait);
    }
  }
}
// stops at the first refusal, and says how many went
async function deleteOldLog() {
  var ids = logToDelete();
  if (roomProgress || !ids.length || !canWrite || !db || !isAllConfirmed()) {
    return;
  }
  var yes = await confirmBox({
    title: T('room.button', { n: ids.length }),
    text: T('room.ask', { n: ids.length }),
    ok: T('common.delete'),
    danger: true,
  });
  if (!yes) {
    return;
  }
  var done = 0;
  roomProgress = '0 / ' + ids.length;
  drawRoom();
  while (done < ids.length) {
    try {
      await deleteEntry(ids[done]);
    } catch (error) {
      logStep('log delete stopped: ' + ((error && error.code) || 'error'));
      break;
    }
    done++;
    roomProgress = done + ' / ' + ids.length;
    drawRoom();
  }
  roomProgress = '';
  drawRoom();
  toast(T('room.done', { n: done }));
}
// from 80% of the limit, to a person who may write: a line in the log's tab, and once a day a message
function drawRoom() {
  var panel = $('lp-log');
  if (!panel) {
    return;
  }
  var box = $('room');
  var room = boardRoom();
  if (!canWrite || !db || room.used < room.limit * 0.8) {
    if (box) {
      box.remove();
    }
    return;
  }
  if (!box) {
    box = el('div', 'room');
    box.id = 'room';
    panel.prepend(box);
  }
  box.textContent = '';
  box.appendChild(el('span', null, T('room.line', { used: room.used, limit: room.limit })));
  var ids = logToDelete();
  if (ids.length || roomProgress) {
    var button = el('button', 'danger', roomProgress || T('room.button', { n: ids.length }));
    button.id = 'room-del';
    button.disabled = !!roomProgress;
    onClick(button, deleteOldLog);
    box.appendChild(button);
  }
  var today = new Date().toISOString().slice(0, 10);
  if (readSetting('room_toast') !== today) {
    saveSetting('room_toast', today);
    toast(T('room.toast'), 6000);
  }
}
