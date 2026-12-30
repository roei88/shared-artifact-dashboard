/* projects: every task, version and log entry belongs to one project; entries with no project field belong to the first project */
var defaultLogo = (function () {
  var e = document.querySelector('.ovr-top .logo');
  return e ? e.getAttribute('src') : '';
})();
var MAIN_PROJECT = { id: CONFIG.project.id, name: CONFIG.project.name, symbol: CONFIG.project.symbol, icon: '' };
var currentProjectId = readSetting('proj', MAIN_PROJECT.id);
var projects = [];
var allItems = [];
var allReleases = [];
var allLogs = [];
var noDb = false;
function projectIdOf(x) {
  return (x && x.project) || MAIN_PROJECT.id;
}
function listProjects() {
  var map = {};
  map[MAIN_PROJECT.id] = Object.assign({}, MAIN_PROJECT);
  projects.forEach(function (q) {
    map[q.id] = Object.assign({}, map[q.id] || {}, q);
  });
  return Object.keys(map)
    .map(function (k) {
      return map[k];
    })
    .sort(function (a, b) {
      if (a.id === MAIN_PROJECT.id) {
        return -1;
      }
      if (b.id === MAIN_PROJECT.id) {
        return 1;
      }
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });
}
function projectById(id) {
  return (
    listProjects().filter(function (q) {
      return q.id === id;
    })[0] || Object.assign({}, MAIN_PROJECT)
  );
}
function currentProject() {
  return projectById(currentProjectId);
}
function symbolOf(pid) {
  return projectById(pid).symbol || MAIN_PROJECT.symbol;
}
function genIcon(q) {
  var cols = ['#1c37b0', '#1f6f86', '#b3203a', '#8a6100', '#47632f', '#211d1b'];
  var t = String(q.symbol || q.id || '?');
  var h = 0;
  for (var k = 0; k < t.length; k++) {
    h = (h * 31 + t.charCodeAt(k)) >>> 0;
  }
  var fontSize = 26;
  if (t.length > 3) {
    fontSize = 17;
  } else if (t.length > 2) {
    fontSize = 21;
  }
  var svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="' +
    cols[h % cols.length] +
    '"/><text x="32" y="' +
    (t.length > 2 ? 39 : 42) +
    '" font-family="Arial,Helvetica,sans-serif" font-size="' +
    fontSize +
    '" font-weight="700" fill="#fff" text-anchor="middle">' +
    escapeHtml(t.slice(0, 5)) +
    '</text></svg>';
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
function iconOf(q) {
  if (/^data:image\//.test(q.icon)) {
    return q.icon;
  }
  return q.id === MAIN_PROJECT.id && defaultLogo ? defaultLogo : genIcon(q);
}
var LOGGED_FIELDS = {
  status: [T('field.status'), STATUS_LABELS],
  sev: [T('field.sev'), SEVERITY_LABELS],
  owner: [T('field.owner'), OWNER_LABELS],
  type: [T('field.type'), TYPE_LABELS],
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
  var P = currentProject();
  return AGENT.replace(/%(NAME|SYM|URL)%/g, function (m, k) {
    if (k === 'NAME') {
      return P.name;
    }
    return k === 'SYM' ? P.symbol : BOARD_URL;
  });
}
