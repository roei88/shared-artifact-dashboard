/* ---------- settings ----------
     One page for what a person sets first. Everything here is kept in this browser, except the project, which is for everyone. */
(function () {
  var g = el('button', 'set-btn');
  g.id = 'tt-set';
  g.title = T('settings.tip');
  g.setAttribute('aria-controls', 'lp-set');
  g.append(el('span', 'set-ico'), el('span', null, T('settings.title')));
  $('btn-create').after(g);
  function leave() {
    setTasksTab('items');
  }
  tap(g, function () {
    if ($('pane-tasks').dataset.tt === 'set') {
      return leave();
    }
    setTab('tasks');
    $('createbox').hidden = true;
    setTasksTab('set');
  });
  tap($('set-done'), function () {
    leave();
    g.focus();
  });
  /* a row of choices: [value, words]; the chosen one is pressed */
  function choice(id, current, opts, set) {
    var box = $(id);
    opts.forEach(function (o) {
      var b = el('button', 'opt', o[1]);
      b.type = 'button';
      b.dataset.v = o[0];
      b.lang = o[2] || '';
      if (!o[2]) {
        b.removeAttribute('lang');
      }
      b.setAttribute('aria-pressed', o[0] === current);
      tap(b, function () {
        [].forEach.call(box.children, function (x) {
          x.setAttribute('aria-pressed', x === b);
        });
        set(o[0]);
      });
      box.append(b);
    });
  }
  function relook() {
    lookNow();
    window.dispatchEvent(new Event('resize'));
  }
  choice(
    'set-lang',
    LANGUAGES[LG][0],
    langList().map(function (l) {
      return [l[0], l[1], l[0]];
    }),
    setLang,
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
    function (v) {
      MODE = v;
      saveSetting('mode', v);
      relook();
    },
  );
  choice(
    'set-look',
    LOOK,
    [
      ['fields', T('look.fields')],
      ['green', T('look.green')],
      ['editor', T('look.editor')],
      ['auto', T('look.auto')],
    ],
    function (v) {
      LOOK = v;
      saveSetting('look', v);
      relook();
    },
  );
  tap($('set-proj'), function () {
    projForm(curP());
  });
  tap($('set-newproj'), function () {
    projForm(null);
  });
  var t = document.querySelector('.tour');
  var b = $('set-tour');
  b.hidden = !t;
  tap(b, function () {
    leave();
    g.focus();
    t.click();
  });
  tap($('set-diag'), function () {
    $('tt-diag').click();
  });
})();
