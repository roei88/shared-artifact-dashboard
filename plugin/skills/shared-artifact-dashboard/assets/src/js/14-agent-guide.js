/* instructions for a Claude session that writes straight to the database (no browser); shown in the tools tab with a copy button */
var BOARD_URL = CONFIG.boardUrl;
function keysOf(m) {
  return Object.keys(m)
    .map(function (k) {
      return k + ' (' + m[k] + ')';
    })
    .join(', ');
}
function agentDbText() {
  var P = currentProject();
  return [
    T('guide.db.intro', { name: P.name }),
    T('guide.db.link', { url: BOARD_URL }),
    T('guide.db.skill'),
    '',
    T('guide.db.version'),
    '   ' + T('guide.db.text'),
    T('guide.db.time'),
    T('guide.db.values', { statuses: keysOf(STATUS_LABELS), owners: keysOf(OWNER_LABELS), types: keysOf(TYPE_LABELS) }),
    T('guide.db.log', { symbol: P.symbol }),
    T('guide.db.new', { project: P.id }),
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

var $ = function (id) {
  return document.getElementById(id);
};
