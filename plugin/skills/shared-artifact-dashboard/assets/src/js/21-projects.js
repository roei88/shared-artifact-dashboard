// projects: every task, version and log entry belongs to one project; entries with no project field belong to the first
// project
var defaultLogo = (function () {
  var image = document.querySelector('.ovr-top .logo');
  return image ? image.getAttribute('src') : '';
})();
var MAIN_PROJECT = { id: CONFIG.project.id, name: CONFIG.project.name, symbol: CONFIG.project.symbol, icon: '' };
var currentProjectId = readSetting('proj', MAIN_PROJECT.id);
function projectIdOf(record) {
  return (record && record.project) || MAIN_PROJECT.id;
}
function listProjects() {
  var map = {};
  map[MAIN_PROJECT.id] = Object.assign({}, MAIN_PROJECT);
  projects.forEach(function (project) {
    map[project.id] = Object.assign({}, map[project.id] || {}, project);
  });
  return Object.keys(map)
    .map(function (key) {
      return map[key];
    })
    .sort(function (first, second) {
      if (first.id === MAIN_PROJECT.id) {
        return -1;
      }
      if (second.id === MAIN_PROJECT.id) {
        return 1;
      }
      return String(first.createdAt || '').localeCompare(String(second.createdAt || ''));
    });
}
function projectById(id) {
  return (
    listProjects().filter(function (project) {
      return project.id === id;
    })[0] || Object.assign({}, MAIN_PROJECT)
  );
}
function currentProject() {
  return projectById(currentProjectId);
}
function symbolOf(pid) {
  return projectById(pid).symbol || MAIN_PROJECT.symbol;
}
// the letters a project has now, and those it had: a key written before a change still finds its task
function symbolsOf(pid) {
  return [symbolOf(pid)].concat(projectById(pid).aliases || []);
}
function genIcon(project) {
  var cols = ['#1c37b0', '#1f6f86', '#b3203a', '#8a6100', '#47632f', '#211d1b'];
  var label = String(project.symbol || project.id || '?');
  var sum = 0;
  for (var k = 0; k < label.length; k++) {
    sum = (sum * 31 + label.charCodeAt(k)) >>> 0;
  }
  var fontSize = 26;
  if (label.length > 3) {
    fontSize = 17;
  } else if (label.length > 2) {
    fontSize = 21;
  }
  var svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="' +
    cols[sum % cols.length] +
    '"/><text x="32" y="' +
    (label.length > 2 ? 39 : 42) +
    '" font-family="Arial,Helvetica,sans-serif" font-size="' +
    fontSize +
    '" font-weight="700" fill="#fff" text-anchor="middle">' +
    escapeHtml(label.slice(0, 5)) +
    '</text></svg>';
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
function iconOf(project) {
  if (/^data:image\//.test(project.icon)) {
    return project.icon;
  }
  return project.id === MAIN_PROJECT.id && defaultLogo ? defaultLogo : genIcon(project);
}
