// instructions for a Claude session that writes straight to the database (no browser); shown in the tools tab with a
// copy button
var AGENT = [
  T('guide.browser.1', { name: '%NAME%' }),
  HOME ? T('guide.home.browser', { url: '%URL%' }) : T('guide.browser.2', { url: '%URL%' }),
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
  var project = currentProject();
  return AGENT.replace(/%(NAME|SYM|URL)%/g, function (whole, word) {
    if (word === 'NAME') {
      return shortName(project);
    }
    return word === 'SYM' ? project.symbol : BOARD_URL;
  });
}
var BOARD_URL = CONFIG.boardUrl;
// a project's name goes into text that an agent is given: one short line, whatever was typed
function shortName(project) {
  return String(project.name).replace(/\s+/g, ' ').slice(0, 40);
}
function keysOf(map) {
  return Object.keys(map)
    .map(function (key) {
      return key + ' (' + map[key] + ')';
    })
    .join(', ');
}
function agentDbText() {
  var project = currentProject();
  if (HOME) {
    return homeAgentText(project);
  }
  return [
    T('guide.db.intro', { name: shortName(project) }),
    T('guide.db.link', { url: BOARD_URL }),
    T('guide.db.skill'),
    '',
    T('guide.db.version'),
    '   ' + T('guide.db.text'),
    T('guide.db.time'),
    T('guide.db.values', { statuses: keysOf(STATUS_LABELS), owners: keysOf(OWNER_LABELS), types: keysOf(TYPE_LABELS) }),
    T('guide.db.log', { symbol: project.symbol }),
    T('guide.db.new', { project: project.id }),
    '   ' +
      T('guide.db.release', {
        which: activeRelease()
          ? T('guide.db.release_active', { id: activeRelease().id })
          : T('guide.db.release_missing'),
      }),
    T('guide.db.files'),
    T('guide.db.request'),
    '   ' + T('guide.db.branch', { branch_ex: T('hint.branch_example') }),
    T('guide.db.check'),
    T('guide.db.no_publish'),
    '   ' + T('guide.db.backup'),
    T('guide.db.no_delete'),
    '',
    T('guide.db.report'),
  ].join('\n');
}
