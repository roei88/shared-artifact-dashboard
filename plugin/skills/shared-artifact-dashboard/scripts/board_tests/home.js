// Board tests: what a home tells the page about itself (window.BOARD_HOME), in place of what was built into it.
const fs = require('fs');

module.exports = (t, tools) => {
  const { T, before, built, cards, change, data, failing, ok, openCard, sleep } = tools;
  const PREFIX = /"storagePrefix":"(\w+)"/.exec(fs.readFileSync(built, 'utf8'))[1];
  const ADDRESS = 'http://127.0.0.1:8787';
  const person = (id, key, name, role, left = false) => ({ id, key, name, role, left });
  const MEMBERS = [
    person('u_olive', 'olive', 'Olive', 'owner'),
    person('u_test', 'tal', 'Tal', 'editor'),
    person('u_noa', 'noa', 'Noa', 'editor'),
    person('u_gil', 'gil', 'Gil', 'editor', true),
  ];
  const homeOf = (id, board = 'b1') => {
    const m = MEMBERS.find((x) => x.id === id);
    const me = { id, key: m.key, name: m.name, role: m.role, kind: 'person', of: '' };
    return { api: 1, board, address: ADDRESS, members: MEMBERS, people: '4.1', me };
  };
  // the page as a home serves it, for this person
  const arrive = (p, home) =>
    before(
      p,
      (h, key) => {
        window.BOARD_HOME = h;
        localStorage.setItem(key, 'test'); // no tour over what the test clicks
      },
      home,
      `${PREFIX}_${home.board}_${home.me.id}_tour`,
    );
  const offered = (p, id) => p.run((i) => [...document.getElementById(i).options].map((o) => o.value), id);
  const own = { ...data, items: { ...data.items, s1: { ...data.items.s1, owner: 'gil' } } };

  t('201', { data: own, owner: false }, async (p) => {
    await arrive(p, homeOf('u_test'));
    await p.until(cards);
    const card = await p.run(() => document.querySelector('#items [data-id="s1"]').textContent);
    const lists = {};
    for (const id of ['f-owner', 'flt-own', 'me']) {
      lists[id] = await offered(p, id);
    }
    await openCard(p, 'e-owner-s1');
    const ofTask = await p.run(() => document.getElementById('e-owner-s1').value);
    await openCard(p, 'e-owner-s2');
    const ofOther = await offered(p, 'e-owner-s2');
    const me = await p.until(() => document.getElementById('me').value === 'tal');
    ok(
      card.includes('Gil') &&
        ofTask === 'gil' &&
        me &&
        [...Object.values(lists), ofOther].every((l) => l.includes('noa') && !l.includes('gil')),
      '201 on a home its people are offered, one who left shows on their old task and is not offered, and "I am" is known ' +
        JSON.stringify({ lists, ofTask, ofOther, me }),
    );
  });
  t('202', { owner: false }, async (p) => {
    await p.until(cards);
    const read = () =>
      p.run(() => ({
        link: document.getElementById('users-btn')?.title || '',
        db: document.getElementById('agent-db-text').textContent,
        browser: document.getElementById('agent-text').textContent,
        about: document.getElementById('agent-db-text').previousElementSibling.textContent,
      }));
    const without = await read();
    await arrive(p, homeOf('u_test'));
    await p.until(cards);
    const on = await read();
    ok(
      !without.link &&
        without.db.includes('db_write') &&
        !without.db.includes('read_tasks') &&
        on.link === T['home.users_title'] &&
        on.db.includes(ADDRESS + '/mcp') &&
        on.db.includes('read_tasks') &&
        on.db.includes('change_tasks') &&
        !/db_write|Artifact/.test(on.db + on.about) &&
        on.browser.includes(ADDRESS) &&
        !on.browser.includes('Claude account'),
      '202 a home offers its page of people, on a button and its own instructions for an agent; without a home there is neither ' +
        JSON.stringify({ without: without.link, on }),
    );
  });
  t('203', { owner: false }, async (p) => {
    const seen = () =>
      p.run(() => ({
        written: JSON.stringify(window.__m.writes),
        shown: document.querySelector('#aside:not([hidden])')?.textContent || '',
        note: window.__m.store.items.s2.d.note || '',
      }));
    const type = async (mark) => {
      await p.until(cards);
      await failing(p, true);
      await change(p, 'e-note-s2', mark);
      await sleep(600);
    };
    const mine = 'typed by the first person';
    const theirs = 'typed by the second person';
    await arrive(p, homeOf('u_test'));
    await type(mine);
    await arrive(p, homeOf('u_noa'));
    await p.until(cards);
    await sleep(1500);
    const second = await seen();
    await type(theirs);
    await arrive(p, homeOf('u_test', 'b2'));
    await p.until(cards);
    await sleep(1500);
    const elsewhere = await seen();
    await arrive(p, homeOf('u_test'));
    await p.until(cards);
    const back = await p.until((v) => window.__m.store.items.s2.d.note === v, [mine], 40000);
    const first = await seen();
    const none = (s) => !JSON.stringify(s).includes('typed by');
    ok(
      none(second) && none(elsewhere) && back && !JSON.stringify(first).includes(theirs),
      '203 what one person typed is neither seen nor sent by another, or on another board, and waits for its writer ' +
        JSON.stringify({ second, elsewhere, back }),
    );
  });
};
