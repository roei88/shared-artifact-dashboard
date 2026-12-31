/* On a home the page is told where it stands, window.BOARD_HOME: who the people are, which of them looks, and the board's
   address. That stands in place of what was built in. In an Artifact there is no home, and nothing here does anything */
var HOME = window.BOARD_HOME || null;
if (HOME) {
  (function () {
    var members = {};
    var left = {};
    var ids = {};
    var names = HOME.members;
    var owner = HOME.me;
    names.forEach(function (person) {
      members[person.key] = person.name;
      ids[person.id] = person.key;
      if (person.left) {
        left[person.key] = person.name;
      } else if (person.role === 'owner' && HOME.me.role !== 'owner') {
        owner = person;
      }
    });
    function here(key) {
      return Object.prototype.hasOwnProperty.call(members, key) && !Object.prototype.hasOwnProperty.call(left, key);
    }
    CONFIG.members = members;
    CONFIG.left = left;
    CONFIG.userIds = ids;
    CONFIG.ownerKey = owner.key;
    CONFIG.ownerName = owner.name;
    ['defaultOwner', 'requestOwner'].forEach(function (name) {
      if (!here(CONFIG[name])) {
        CONFIG[name] = owner.key;
      }
    });
    // the tasks of a new release go to people who are here
    CONFIG.releaseTemplate = (CONFIG.releaseTemplate || []).map(function (row) {
      return here(row[3]) ? row : [row[0], row[1], row[2], 'none'];
    });
    CONFIG.boardUrl = HOME.address;
    // what one person typed here is theirs: another person, or another board at this address, does not see it
    CONFIG.storagePrefix += '_' + HOME.board + '_' + HOME.me.id;
  })();
}
// people and agents: a button that is always in the main frame, and their page inside the board, as the settings are
function peopleButton() {
  var button = el('button', 'set-btn');
  var panel = el('div', 'tpanel');
  var head = el('div', 'sec-head');
  var done = el('button', 'primary', T('settings.done'));
  var title = el('h2', null, T('home.users_title'));
  var frame = null;
  button.id = 'users-btn';
  button.type = done.type = 'button';
  button.title = T('home.users_title');
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-controls', 'lp-users');
  button.append(el('span', 'set-ico users-ico'));
  panel.id = 'lp-users';
  title.id = 'users-h';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-labelledby', title.id);
  head.append(title, done);
  panel.append(head);
  $('lp-set').after(panel);
  keepInFrame(button, function () {
    $('tt-set').before(button);
  });
  onClick(button, function () {
    if ($('pane-tasks').dataset.tt === 'users') {
      return setTasksTab('items');
    }
    if (!frame) {
      frame = el('iframe');
      frame.title = T('home.users_title');
      frame.allow = 'clipboard-write';
      frame.src = '/users?frame=1';
      panel.append(frame);
    }
    setTab('tasks');
    $('createbox').hidden = true;
    setTasksTab('users');
  });
  onClick(done, function () {
    setTasksTab('items');
    button.focus();
  });
}
// what a home adds to the settings and the tools
function homePage() {
  peopleButton();
  $('agent-db-text').previousElementSibling.textContent = T('guide.home.about');
  homeState();
  // someone was added since the page was opened: offer to load it again, at the same place
  window.addEventListener('board-people', function () {
    if ($('home-new')) {
      return;
    }
    var box = el('div', 'toast');
    var button = el('button', 'primary', T('home.reload'));
    box.id = 'home-new';
    box.setAttribute('role', 'status');
    button.type = 'button';
    onClick(button, function () {
      reloadInPlace(LANGUAGES[languageIndex][0]);
    });
    box.append(el('span', null, T('home.new_people')), ' ', button);
    document.body.append(box);
  });
}
// the line that says what is wrong with the home, as soon as the adapter knows
function homeState() {
  var line = el('div', 'sync-alert');
  line.id = 'home-state';
  line.setAttribute('role', 'alert');
  line.hidden = true;
  document.body.append(line);
  window.addEventListener('board-home', function (event) {
    var state = event.detail.state;
    line.hidden = state === 'ok';
    if (line.hidden) {
      return;
    }
    var texts = {
      lost: T('net.lost'),
      signed_out: T('net.signed_out'),
      resting: T('net.resting', { at: formatTime(event.detail.until) }),
    };
    line.textContent = texts[state];
    var logo = document.querySelector('.ovr-top .logo');
    if (logo) {
      logo.classList.add('stale');
    }
    showSyncState(T('sync.saved_copy'));
  });
}
// for an agent with a tool or a shell: a home has its own two tools, and nothing is written into a database by hand
function homeAgentText(project) {
  var url = HOME.address;
  var owners = Object.assign({}, OWNER_LABELS);
  Object.keys(CONFIG.left).forEach(function (key) {
    delete owners[key];
  });
  var lines = [
    T('guide.db.intro_home', { name: shortName(project) }),
    T('guide.home.link', { url: url }),
    T('guide.home.key', { url: url }),
    '',
    T('guide.home.tools', { url: url }),
    T('guide.home.plain', { url: url }),
    T('guide.home.data'),
    T('guide.db.values', { statuses: keysOf(STATUS_LABELS), owners: keysOf(owners), types: keysOf(TYPE_LABELS) }),
    T('guide.db.request'),
    '   ' + T('guide.db.branch', { branch_ex: T('hint.branch_example') }),
    T('guide.db.no_delete'),
    '',
    T('guide.home.report'),
  ];
  // the lines that an Artifact board shares with this one are numbered there
  return lines.join('\n').replace(/^\d+\. /gm, '');
}
