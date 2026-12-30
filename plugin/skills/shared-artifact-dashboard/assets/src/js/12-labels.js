/* What is shown for each stored value: the labels of types, statuses and people, the columns of the board, the logged fields. */
var TYPE_LABELS = {
  bug: T('type.bug'),
  feedback: T('type.feedback'),
  task: T('type.task'),
  improvement: T('type.improvement'),
  request: T('type.request'),
};
var SEVERITY_LABELS = { 1: T('sev.1'), 2: T('sev.2'), 3: T('sev.3'), 4: T('sev.4') };
var PACKAGE_LABELS = labelsFor('pkg', CONFIG.packages);
var SOURCE_LABELS = labelsFor('source', CONFIG.sources);
var STATUS_LABELS = {
  new: T('status.new'),
  approved: T('status.approved'),
  doing: T('status.doing'),
  fixed: T('status.fixed'),
  closed: T('status.closed'),
  wont: T('status.wont'),
};
var COLUMNS = [
  ['todo', T('col.todo'), ['new', 'approved']],
  ['doing', T('col.doing'), ['doing']],
  ['review', T('col.review'), ['fixed']],
  ['done', T('col.done'), ['closed', 'wont']],
];
var MEMBERS = CONFIG.members;
var OWNER_LABELS = Object.assign({ none: T('config.no_owner') }, MEMBERS);
var RELEASE_STATUS_LABELS = {
  planned: T('release_status.planned'),
  active: T('release_status.active'),
  released: T('release_status.released'),
  archived: T('release_status.archived'),
};
var VIEWER_LABELS = Object.assign({ '': T('config.pick_me') }, MEMBERS, { other: T('config.other_person') });
var OPEN_STATUSES = { new: 1, approved: 1, doing: 1, fixed: 1 };
var NO_RELEASE = 'none';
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
var STATUS_OF_COLUMN = { todo: 'new', doing: 'doing', review: 'fixed', done: 'closed' };
