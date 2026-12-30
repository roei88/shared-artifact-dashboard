function logStep(s) {
  diagState.steps.push(new Date().toISOString().slice(11, 19) + ' ' + s);
  var d = $('diag');
  if (d) {
    d.textContent = JSON.stringify(diagData(), null, 1);
  }
}
function withTimeout(p, ms) {
  return Promise.race([
    p,
    new Promise(function (_, rej) {
      setTimeout(function () {
        rej({ code: 'timeout' });
      }, ms);
    }),
  ]);
}
function viewerKey() {
  return readSetting('me', '');
}
function nameOfUserId(id) {
  return Object.prototype.hasOwnProperty.call(USER_IDS, id) ? OWNER_LABELS[USER_IDS[id]] : '';
}
var REPO_URL = CONFIG.repoUrl;
function branchOf(i) {
  var s = String(i.branch || '').trim();
  if (!s) {
    return null;
  }
  var m = s.match(/^(\S+)(?:\s+#(\d+))?$/);
  return m ? { name: m[1], pr: m[2] || '', text: s } : { name: s, pr: '', text: s };
}
function branchChip(i) {
  var b = branchOf(i);
  if (!b) {
    return null;
  }
  var t = '⎇ ' + b.name + (b.pr ? ' · PR ' + b.pr : '');
  var tip = T('branch.tip', { name: b.name, pr: b.pr ? ' (PR ' + b.pr + ')' : '' });
  if (REPO_URL && !/\.\./.test(b.name)) {
    var a = document.createElement('a');
    a.className = 'pill branch';
    a.textContent = t;
    a.href = REPO_URL + (b.pr ? '/pull/' + b.pr : '/tree/' + b.name.split('/').map(encodeURIComponent).join('/'));
    a.target = '_blank';
    a.rel = 'noopener';
    a.title = tip;
    a.dir = 'ltr';
    return a;
  }
  var sp = el('span', 'pill branch', t);
  sp.title = tip;
  sp.dir = 'ltr';
  return sp;
}
/* a saved name, or '' when it only says that nobody was named, in whatever language the board had then. The scripts sign as "Claude"; it is shown in the viewer's language */
var NOBODY = CONFIG.namesOfNobody;
function realName(n) {
  n = String(n || '').trim();
  return NOBODY.indexOf(n) < 0 ? n.replace(/\bClaude\b/, T('person.claude')) : '';
}
function openedBy(i) {
  return realName(i.createdBy) || nameOfUserId(i.by) || '';
}
function viewerName() {
  var k = viewerKey();
  return k ? VIEWER_LABELS[k] : nameOfUserId(myId) || T('person.unknown');
}
function authorOf(e) {
  return realName(e && e.who) || nameOfUserId(e && e.by) || T('person.unknown');
}
function showSyncState(t) {
  var e = $('sync');
  if (e) {
    e.textContent = t;
  }
  var lg = document.querySelector('.ovr-top .logo');
  if (lg) {
    lg.title = T('sync.title', { state: t });
  }
}
function withoutViewFields(o) {
  var c = Object.assign({}, o);
  delete c._n;
  delete c._dup;
  delete c._base;
  return c;
}
function labelsOf(i) {
  return Array.isArray(i.labels) ? i.labels : [];
}
