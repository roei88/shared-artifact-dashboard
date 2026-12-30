/* The log of changes. */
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
