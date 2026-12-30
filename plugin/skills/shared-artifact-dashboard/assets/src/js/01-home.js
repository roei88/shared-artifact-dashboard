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
    CONFIG.members = members;
    CONFIG.left = left;
    CONFIG.userIds = ids;
    CONFIG.ownerKey = owner.key;
    CONFIG.ownerName = owner.name;
    ['defaultOwner', 'requestOwner'].forEach(function (name) {
      if (!Object.prototype.hasOwnProperty.call(members, CONFIG[name])) {
        CONFIG[name] = owner.key;
      }
    });
    CONFIG.boardUrl = HOME.address;
    // what one person typed here is theirs: another person, or another board at this address, does not see it
    CONFIG.storagePrefix += '_' + HOME.board + '_' + HOME.me.id;
  })();
}
// what a home adds to the settings and the tools
function homePage() {
  var link = el('a', 'btn', T('home.people_title'));
  link.id = 'set-people';
  link.href = '/people';
  $('set-diag').parentElement.append(link);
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
    T('guide.db.intro_home', { name: project.name }),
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
