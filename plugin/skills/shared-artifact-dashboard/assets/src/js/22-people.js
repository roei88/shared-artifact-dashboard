// Who the people of the board are, and how each is named.
function viewerKey() {
  return readSetting('me', '');
}
function nameOfUserId(id) {
  return Object.prototype.hasOwnProperty.call(USER_IDS, id) ? OWNER_LABELS[USER_IDS[id]] : '';
}
var REPO_URL = CONFIG.repoUrl;
function branchOf(item) {
  var text = String(item.branch || '').trim();
  if (!text) {
    return null;
  }
  var parts = text.match(/^(\S+)(?:\s+#(\d+))?$/);
  return parts ? { name: parts[1], pr: parts[2] || '', text: text } : { name: text, pr: '', text: text };
}
function branchChip(item) {
  var branch = branchOf(item);
  if (!branch) {
    return null;
  }
  var label = '⎇ ' + branch.name + (branch.pr ? ' · PR ' + branch.pr : '');
  var tip = T('branch.tip', { name: branch.name, pr: branch.pr ? ' (PR ' + branch.pr + ')' : '' });
  if (REPO_URL && !/\.\./.test(branch.name)) {
    var link = document.createElement('a');
    link.className = 'pill branch';
    link.textContent = label;
    link.href =
      REPO_URL +
      (branch.pr ? '/pull/' + branch.pr : '/tree/' + branch.name.split('/').map(encodeURIComponent).join('/'));
    link.target = '_blank';
    link.rel = 'noopener';
    link.title = tip;
    link.dir = 'ltr';
    return link;
  }
  var chip = el('span', 'pill branch', label);
  chip.title = tip;
  chip.dir = 'ltr';
  return chip;
}
// a saved name, or '' when it only says that nobody was named, in whatever language the board had then. The scripts
// sign as "Claude"; it is shown in the viewer's language
var NOBODY = CONFIG.namesOfNobody;
function realName(name) {
  name = String(name || '').trim();
  return NOBODY.indexOf(name) < 0 ? name.replace(/\bClaude\b/, T('person.claude')) : '';
}
function openedBy(item) {
  return realName(item.createdBy) || nameOfUserId(item.by) || '';
}
function viewerName() {
  var key = viewerKey();
  return key ? VIEWER_LABELS[key] : nameOfUserId(myId) || T('person.unknown');
}
function authorOf(entry) {
  return realName(entry && entry.who) || nameOfUserId(entry && entry.by) || T('person.unknown');
}
function labelsOf(item) {
  return Array.isArray(item.labels) ? item.labels : [];
}
