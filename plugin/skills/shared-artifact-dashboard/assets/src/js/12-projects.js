/* projects: every task, version and log entry belongs to one project; entries with no project field belong to the first project */
var LOGO0 = (function () {
  var e = document.querySelector('.ovr-top .logo');
  return e ? e.getAttribute('src') : '';
})();
var PROJ0 = { id: CONFIG.project.id, name: CONFIG.project.name, symbol: CONFIG.project.symbol, icon: '' };
var curProj = readSetting('proj', PROJ0.id);
var projects = [],
  allItems = [],
  allReleases = [],
  allLogs = [],
  noDb = false;
function projOf(x) {
  return (x && x.project) || PROJ0.id;
}
function projList() {
  var map = {};
  map[PROJ0.id] = Object.assign({}, PROJ0);
  projects.forEach(function (q) {
    map[q.id] = Object.assign({}, map[q.id] || {}, q);
  });
  return Object.keys(map)
    .map(function (k) {
      return map[k];
    })
    .sort(function (a, b) {
      return a.id === PROJ0.id
        ? -1
        : b.id === PROJ0.id
          ? 1
          : String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });
}
function projById(id) {
  return (
    projList().filter(function (q) {
      return q.id === id;
    })[0] || Object.assign({}, PROJ0)
  );
}
function curP() {
  return projById(curProj);
}
function symOf(pid) {
  return projById(pid).symbol || PROJ0.symbol;
}
function genIcon(q) {
  var cols = ['#1c37b0', '#1f6f86', '#b3203a', '#8a6100', '#47632f', '#211d1b'],
    t = String(q.symbol || q.id || '?'),
    h = 0;
  for (var k = 0; k < t.length; k++) h = (h * 31 + t.charCodeAt(k)) >>> 0;
  var svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="' +
    cols[h % cols.length] +
    '"/><text x="32" y="' +
    (t.length > 2 ? 39 : 42) +
    '" font-family="Arial,Helvetica,sans-serif" font-size="' +
    (t.length > 3 ? 17 : t.length > 2 ? 21 : 26) +
    '" font-weight="700" fill="#fff" text-anchor="middle">' +
    esc(t.slice(0, 5)) +
    '</text></svg>';
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
function iconOf(q) {
  return /^data:image\//.test(q.icon) ? q.icon : q.id === PROJ0.id && LOGO0 ? LOGO0 : genIcon(q);
}
var FIELD = {
  status: [T('field.status'), ST],
  sev: [T('field.sev'), SEV],
  owner: [T('field.owner'), OWN],
  type: [T('field.type'), TYPE],
  release: [T('field.release')],
  reporters: [T('field.reporters')],
  note: [T('field.note')],
  due: [T('field.due')],
  archived: [T('field.archived')],
  answer: [T('field.answer')],
  files: [T('field.files')],
  title: [T('field.title')],
  desc: [T('field.desc')],
  labels: [T('field.labels')],
  branch: [T('field.branch')],
  blockedBy: [T('field.blockedBy')],
  targetDate: [T('field.targetDate')],
  name: [T('field.name')],
};
var AGENT = [
  T('guide.browser.1', { name: '%NAME%' }),
  T('guide.browser.2', { url: '%URL%' }),
  '',
  T('guide.browser.3'),
  T('guide.browser.4'),
  T('guide.browser.5'),
  T('guide.browser.6'),
  T('guide.browser.7', { privacy: T('hint.privacy') }),
  T('guide.browser.8', { sym: '%SYM%' }),
  T('guide.browser.9'),
].join('\n');
function agentText() {
  var P = curP();
  return AGENT.replace(/%(NAME|SYM|URL)%/g, function (m, k) {
    return k === 'NAME' ? P.name : k === 'SYM' ? P.symbol : BOARD_URL;
  });
}
