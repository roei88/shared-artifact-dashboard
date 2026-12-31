/* The log of changes. */
// the buttons that show the changes of one person only
function drawLogFilter(entries) {
  var counts = {};
  entries.forEach(function (entry) {
    var author = authorOf(entry);
    counts[author] = (counts[author] || 0) + 1;
  });
  var bar = $('logwho');
  bar.textContent = '';
  [['', T('log.all', { n: entries.length })]]
    .concat(
      Object.keys(counts).map(function (author) {
        return [author, author + ' (' + counts[author] + ')'];
      }),
    )
    .forEach(function (choice) {
      var button = el('button', 'opt', choice[1]);
      button.setAttribute('aria-pressed', logWho === choice[0] ? 'true' : 'false');
      onClick(button, function () {
        logWho = choice[0];
        renderLog();
      });
      bar.appendChild(button);
    });
}
// one change; a change of a task leads to the task
function logRow(entry) {
  var isTask = entry.key && entry.col === 'items';
  var row = el('div', 'log-row' + (isTask ? ' link' : ''));
  if (isTask) {
    row.title = T('log.show', { key: entry.key });
    onClick(row, function () {
      query = $('q').value = entry.key;
      setTab('tasks');
      renderItems();
    });
  }
  row.appendChild(el('span', 'log-at', formatTime(entry.at)));
  var text = el('span', 'log-txt');
  text.appendChild(el('b', null, authorOf(entry) + ' · ' + entry.action + ' '));
  if (entry.key || entry.title) {
    var named = (entry.key ? entry.key + ' ' : '') + (entry.title ? '"' + entry.title + '"' : '');
    text.appendChild(document.createTextNode(named));
  }
  if (entry.details) {
    text.appendChild(el('span', 'muted small', ' · ' + entry.details));
  }
  row.appendChild(text);
  return row;
}
function renderLog() {
  drawRoom();
  var box = $('log');
  box.textContent = '';
  var entries = logs.slice().sort(function (first, second) {
    return String(second.at).localeCompare(String(first.at));
  });
  drawLogFilter(entries);
  var list = logWho
    ? entries.filter(function (entry) {
        return authorOf(entry) === logWho;
      })
    : entries;
  $('log-count').textContent = entries.length || '';
  if (!list.length) {
    box.appendChild(el('p', 'muted', T('log.empty')));
    return;
  }
  list.slice(0, 300).forEach(function (entry) {
    box.appendChild(logRow(entry));
  });
}
