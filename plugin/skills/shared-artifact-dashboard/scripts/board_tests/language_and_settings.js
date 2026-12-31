// Board tests: the settings, the looks a viewer chooses, and the language.

module.exports = (t, tools) => {
  const { T, again, before, cards, data, lang, many, ok } = tools;
  t('68', { dark: true }, async (p) => {
    const look = () => ['ed', 'dk'].map((c) => document.documentElement.classList.contains(c)).join();
    await p.until(cards);
    const a = await p.run(look);
    await p.click('#tt-set');
    await p.click('#set-look [data-v="editor"]');
    const b = await p.run(look);
    await p.click('#set-look [data-v="auto"]');
    const e = await p.run(look);
    await p.click('#set-mode [data-v="light"]');
    const c = await p.run(look);
    await p.click('#set-done');
    const shut = await p.run(
      () =>
        !document.querySelector('#lp-set').offsetWidth &&
        document.querySelector('#items').offsetWidth > 0 &&
        document.activeElement.id === 'tt-set',
    );
    await again(p);
    await p.until(cards);
    const d = await p.run(look);
    ok(
      a === 'false,true' && b === 'true,true' && e === b && c === 'false,false' && d === c && shut,
      '68 the settings: a viewer chooses the look and light or dark; it changes at once and stays after a reload ' +
        JSON.stringify({ a, b, e, c, d, shut }),
    );
  });
  t('85', { data: { ...data, items: { ...data.items, s1: { ...data.items.s1, createdBy: 'Claude' } } } }, async (p) => {
    await p.until(cards);
    const by = await p.run(() => document.querySelector('#items [data-id="s1"] .opener').textContent);
    ok(
      by === T['card.opened_by'].replace('{name}', T['person.claude']),
      '85 what Claude wrote is signed in the language of the viewer ' + by,
    );
  });
  t('69', {}, async (p) => {
    await before(p, () => {
      window.claude.hot = { data: {}, snapshot() {} };
    }); // claude.ai hands over an empty state
    const now = () =>
      p.run(() => ({
        lang: document.documentElement.lang,
        dir: getComputedStyle(document.body).direction,
        tab: document.getElementById('pane-tasks').dataset.tt,
        on: [...document.querySelectorAll('#set-lang [aria-pressed="true"]')].map((b) => b.dataset.v).join(),
        type: document.getElementById('f-title').value,
      }));
    await p.until(cards);
    await p.click('#btn-create');
    await p.type('#f-title', 'half a title');
    await p.click('#tt-set');
    const a = await now();
    const codes = await p.run(() => [...document.querySelectorAll('#set-lang button')].map((b) => b.dataset.v));
    const other = lang === 'he' ? 'en' : 'he'; // one that turns the direction of the page
    await p.click(`#set-lang [data-v="${other}"]`);
    await p.until(
      (o) => document.documentElement.lang === o && document.querySelectorAll('#items .card.item').length,
      [other],
    );
    const b = await now();
    await again(p);
    await p.until(cards);
    const c = await now();
    await p.click('#tt-set');
    await p.click(`#set-lang [data-v="${lang}"]`);
    await p.until(
      (o) => document.documentElement.lang === o && document.querySelectorAll('#items .card.item').length,
      [lang],
    );
    const d = await now();
    ok(
      codes[0] === 'en' &&
        codes.includes(lang) &&
        codes.length > 1 &&
        a.lang === lang &&
        b.lang === other &&
        b.on === other &&
        b.tab === 'set' &&
        b.dir !== a.dir &&
        b.type === 'half a title' &&
        c.lang === other &&
        d.lang === lang &&
        d.dir === a.dir,
      '69 the settings: a viewer changes the language, the page turns with it, comes back to the same place with what was typed, and stays so after a reload ' +
        JSON.stringify({ a, b, c, d }),
    );
  });
  t('130', {}, async (p) => {
    // the page loads again and finds the storage as it was a moment ago: no choice, no draft, no unsent edit
    await before(p, () => {
      if (history.state && history.state.board) {
        Object.keys(localStorage).forEach((k) => {
          if (/_(lang|drafts|local3)$/.test(k)) {
            localStorage.removeItem(k);
          }
        });
      } else {
        window.name = 'frame';
      }
    });
    await p.until(cards);
    await p.run(() => {
      window.__m.failWrites = true;
    });
    await p.click('#btn-create');
    await p.type('#f-title', 'half a title');
    await p.click('#items [data-id="s2"] .fl-open');
    await p.select('#fl-e-status-s2', 'approved');
    await p.key('Escape', 27);
    const unsent = () =>
      Object.keys(localStorage).some((k) => /_local3$/.test(k) && localStorage.getItem(k).includes('"approved"'));
    const had = await p.until(unsent);
    await p.click('#tt-set');
    const other = await p.run(() => document.querySelectorAll('#set-lang button')[1].dataset.v);
    await p.click(`#set-lang [data-v="${other}"]`);
    const r = await p.until(
      (o) =>
        document.documentElement.lang === o &&
        document.querySelectorAll('#items .card.item').length && {
          tab: document.getElementById('pane-tasks').dataset.tt,
          on: document.querySelector('#set-lang [aria-pressed="true"]').dataset.v,
          name: window.name,
          title: document.getElementById('f-title').value,
        },
      [other],
    );
    const kept = await p.run(unsent);
    const shown = await p.run(() => !!document.querySelector('#items [data-id="s2"] .pill.st-approved'));
    ok(
      had &&
        r &&
        r.tab === 'set' &&
        r.on === other &&
        r.name === 'frame' &&
        r.title === 'half a title' &&
        kept &&
        shown,
      '130 a change of language in a browser that is slow to store: the language, a draft and an unsent edit all come along ' +
        JSON.stringify({ r, had, kept, shown }),
    );
  });
  t('231', { data: many(60), width: 1440 }, async (p) => {
    const top = () =>
      p.run(() => Math.max(...[...document.querySelectorAll('#items .col-b')].map((column) => column.scrollTop)));
    await p.until(cards);
    await p.run(() => {
      const long = [...document.querySelectorAll('#items .col-b')].sort((x, y) => y.scrollHeight - x.scrollHeight)[0];
      long.scrollTop = 500;
    });
    const was = await top();
    const other = lang === 'he' ? 'en' : 'he';
    await p.click('#lang-btn');
    await p.click(`#lang-menu [data-v="${other}"]`);
    await p.until(
      (o) => document.documentElement.lang === o && document.querySelectorAll('#items .card.item').length > 60,
      [other],
      15000,
    );
    await p.until(() => [...document.querySelectorAll('#items .col-b')].some((column) => column.scrollTop), [], 3000);
    const is = await top();
    ok(was > 300 && Math.abs(is - was) < 5, '231 a page that loads again shows each column where it was ' + [was, is]);
  });
};
