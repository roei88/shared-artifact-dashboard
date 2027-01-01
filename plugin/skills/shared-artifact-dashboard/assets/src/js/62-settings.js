/* ---------- settings ----------
     One page for what a person sets first. Everything here is kept in this browser, except the project, which is for everyone. */
(function () {
  var settingsButton = el('button', 'set-btn');
  settingsButton.id = 'tt-set';
  settingsButton.title = T('settings.tip');
  settingsButton.setAttribute('aria-controls', 'lp-set');
  settingsButton.append(el('span', 'set-ico'), el('span', null, T('settings.title')));
  keepInFrame(settingsButton, function () {
    $('btn-create').after(settingsButton);
  });
  function leave() {
    setTasksTab('items');
  }
  onClick(settingsButton, function () {
    if ($('pane-tasks').dataset.tt === 'set') {
      return leave();
    }
    setTab('tasks');
    $('createbox').hidden = true;
    setTasksTab('set');
  });
  onClick($('set-done'), function () {
    leave();
    settingsButton.focus();
  });
  /* a row of choices: [value, words]; the chosen one is pressed */
  function choice(id, current, opts, set) {
    var box = $(id);
    opts.forEach(function (option) {
      var button = el('button', 'opt', option[1]);
      button.type = 'button';
      button.dataset.v = option[0];
      button.lang = option[2] || '';
      if (!option[2]) {
        button.removeAttribute('lang');
      }
      button.setAttribute('aria-pressed', option[0] === current);
      onClick(button, function () {
        [].forEach.call(box.children, function (other) {
          other.setAttribute('aria-pressed', other === button);
        });
        set(option[0]);
      });
      box.append(button);
    });
  }
  function relook() {
    lookNow();
    window.dispatchEvent(new Event('resize'));
  }
  choice(
    'set-lang',
    LANGUAGES[languageIndex][0],
    languagesByDirection().map(function (language) {
      return [language[0], language[1], language[0]];
    }),
    setLanguage,
  );
  choice(
    'set-mode',
    MODE,
    [
      ['light', T('look.light')],
      ['dark', T('look.dark')],
      ['auto', T('look.same')],
      ['device', T('look.device')],
    ],
    function (value) {
      MODE = value;
      saveSetting('mode', value);
      relook();
    },
  );
  choice(
    'set-look',
    LOOK,
    [
      ['sky', T('look.sky')],
      ['fields', T('look.fields')],
      ['green', T('look.green')],
      ['editor', T('look.editor')],
      ['auto', T('look.auto')],
    ],
    function (value) {
      LOOK = value;
      saveSetting('look', value);
      relook();
    },
  );
  onClick($('set-proj'), function () {
    openProjectForm(currentProject());
  });
  onClick($('set-newproj'), function () {
    openProjectForm(null);
  });
  var tour = document.querySelector('.tour');
  var tourButton = $('set-tour');
  tourButton.hidden = !tour;
  onClick(tourButton, function () {
    leave();
    settingsButton.focus();
    tour.click();
  });
  // the page cannot make a link: who opens which link and sees what is claude.ai's sharing, and this says so
  $('set-share').hidden = !!HOME;
  onClick($('set-share'), function () {
    tellBox(T('share.title'), T('share.text'));
  });
  onClick($('set-diag'), function () {
    $('tt-diag').click();
  });
  if (HOME) {
    homePage();
  }
})();
