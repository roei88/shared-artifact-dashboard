// Board tests: special characters in what people write. The strings: special_strings.json (templates and placeholders,
// markup, code, Hebrew and bidirectional text, other scripts, emoji and invisible characters, long ones).
const strings = Object.values(require('./special_strings.json')).flat();

module.exports = (t, tools) => {
  const { again, cards, data, ok } = tools;
  const item = (title, n) => ({
    ...data.items.s2,
    num: 500 + n,
    title,
    desc: title + '\nsecond line ' + title,
    files: [],
  });
  // whole letters: an emoji at the 60th place stays whole
  const logCut = (v) => (Array.from(v).length > 60 ? Array.from(v).slice(0, 60).join('') + '...' : v);
  strings.push('z'.repeat(59) + '\u{1F44D} tail');
  const many = { ...data, items: Object.fromEntries(strings.map((s, n) => ['sp' + n, item(s, n)])) };
  // no element was made of a text, and nothing in a text ran: what is found against that, or nothing
  const dirt = () => [
    ...(window.__pwned ? ['a script ran'] : []),
    ...[
      ...document.querySelectorAll(
        '#items img[src="x"], #items script, #items .ttl b, #items .ci-b b, #items a[href^="java"]',
      ),
    ]
      .slice(0, 3)
      .map((e) => e.outerHTML.slice(0, 80)),
  ];
  const clean = async (p) => [...(await p.run(dirt)), ...p.errors];
  t('220', { data: many }, async (p) => {
    await p.until((n) => document.querySelectorAll('#items .card.item').length === n, [strings.length]);
    const wrong = await p.run((list) => {
      const out = [];
      list.forEach((s, n) => {
        const card = document.querySelector('#items [data-id="sp' + n + '"]');
        if (card.querySelector('.ttl').textContent !== s) {
          out.push([s, card.querySelector('.ttl').textContent]);
        }
        card.querySelector('summary').click();
        const title = document.getElementById('e-title-sp' + n);
        const desc = document.getElementById('e-desc-sp' + n);
        // a one-line field keeps no tab of its own kind to lose; a text area turns CRLF into LF only
        if (!title || title.value !== s || desc.value !== s + '\nsecond line ' + s) {
          out.push([s, title && title.value, desc && desc.value]);
        }
      });
      return out;
    }, strings);
    const found = await clean(p);
    ok(
      !wrong.length && !found.length,
      '220 every special text is shown and edited as it is ' + JSON.stringify([wrong.slice(0, 5), found]),
    );
  });

  t('221', {}, async (p) => {
    await p.until(cards);
    const wrong = [];
    for (const s of strings) {
      await p.click('#btn-create');
      await p.run((v) => {
        document.getElementById('f-title').value = v;
        document.getElementById('f-desc').value = v;
      }, s);
      await p.click('#f-submit');
      const saved = await p.until(
        (v) => window.__m.writes.find((w) => w[0] === 'set' && w[1] === 'items' && w[3].title === v.trim()),
        [s],
        4000,
      );
      if (!saved || saved[3].desc !== s.trim()) {
        wrong.push([s, saved && saved[3].desc]);
      }
    }
    const found = await clean(p);
    ok(
      !wrong.length && !found.length,
      '221 a task made with each special text is saved as typed ' + JSON.stringify([wrong.slice(0, 5), found]),
    );
  });

  t('222', {}, async (p) => {
    await p.until(cards);
    const id = 's2';
    await p.click('#items [data-id="s2"] summary');
    const wrong = [];
    let before = data.items.s2.title;
    for (const s of strings) {
      await p.run(
        (v, i) => {
          for (const field of ['title', 'desc']) {
            const input = document.getElementById('e-' + field + '-' + i);
            input.value = v;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
          }
        },
        s,
        id,
      );
      const saved = await p.until(
        (v, i) => window.__m.store.items[i].d.title === v.trim() && window.__m.store.items[i].d.desc === v,
        [s, id],
        4000,
      );
      const logged = await p.until(
        (a, b) => window.__m.writes.some((w) => w[1] === 'log' && w[3].details.includes(a) && w[3].details.includes(b)),
        [logCut(before), logCut(s.trim())],
        4000,
      );
      if (!saved || !logged) {
        wrong.push([s, !!saved, !!logged]);
      }
      before = s.trim();
    }
    await again(p);
    await p.until(cards);
    const found = await clean(p);
    ok(
      !wrong.length && !found.length,
      '222 editing a task with each special text saves it, logs both texts as they are, and survives a reload ' +
        JSON.stringify([wrong.slice(0, 5), found]),
    );
  });

  // whatever one document holds, the board stands: each field of a task with values that do not belong there
  const bad = [null, 5, 'zz', { a: 1 }, [1, null, {}], [null], {}, true, 'y'.repeat(3000), '__proto__', 'constructor'];
  const fields = [
    'num',
    'title',
    'desc',
    'note',
    'answer',
    'status',
    'type',
    'sev',
    'owner',
    'release',
    'due',
    'pkg',
    'source',
    'reporters',
    'branch',
    'screen',
    'device',
    'labels',
    'files',
    'blockedBy',
    'project',
    'rank',
    'archived',
    'createdAt',
    'updatedAt',
    'createdBy',
    'where',
  ];
  const broken = Object.fromEntries(
    fields.flatMap((f, n) =>
      bad.map((v, m) => ['bad_' + n + '_' + m, { ...data.items.s2, num: 1000 + n * 20 + m, [f]: v }]),
    ),
  );
  t('224', { data: { ...data, items: { ...data.items, ...broken } } }, async (p) => {
    await p.until(cards);
    await p.run(() => document.querySelectorAll('#items .card.item summary').forEach((s) => s.click()));
    await p.click('#tt-log');
    await p.click('#tt-items');
    const shown = await p.run(() => !!document.querySelector('#items [data-id="s1"]'));
    ok(
      shown && !p.errors.length,
      '224 ' +
        Object.keys(broken).length +
        ' tasks with a wrong value in one field leave the board standing ' +
        JSON.stringify(p.errors.slice(0, 2)).slice(0, 300),
    );
  });

  // hostile texts in every place that holds one, and every screen opened: nothing runs, nothing is made of a text, and no
  // address comes out of the data
  const hostile = [
    ...strings.slice(0, 40),
    'photo\u202egpj.exe',
    'a\r\nb: =1+1',
    '../../..\\x',
    'javascript:window.__pwned=1',
  ];
  const pick = (n) => hostile[n % hostile.length];
  const id = (n) => String(n % 10).repeat(32);
  const filled = JSON.parse(JSON.stringify(data));
  hostile.forEach((s, n) => {
    filled.items['h' + n] = {
      ...data.items.s2,
      num: 700 + n,
      title: s,
      labels: [s, pick(n + 1)],
      branch: s,
      device: s,
      screen: s,
      where: s,
      createdBy: s,
      answer: s,
      note: s,
      files: [
        { id: id(n), name: s, type: n % 2 ? 'image/png' : 'text/plain' },
        { id: id(n + 1), name: pick(n + 2), type: s },
      ],
    };
    filled.log['h' + n] = { ...Object.values(data.log)[0], who: s, by: s, key: s, title: s, action: s, details: s };
  });
  Object.values(filled.releases).forEach((r, n) =>
    Object.assign(r, { name: pick(n), build: pick(n + 1), notes: pick(n + 2) }),
  );
  filled.projects = { main: { name: hostile[14], symbol: 'PRJ', icon: 'https://evil.example/i.png' } };
  t('225', { data: filled }, async (p) => {
    await p.until(cards);
    await p.run(async () => {
      const wait = () => new Promise((f) => setTimeout(f, 60));
      const press = async (selector, max) => {
        for (const e of [...document.querySelectorAll(selector)].slice(0, max || 1)) {
          e.click();
          await wait();
        }
      };
      const escape = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await press('#items .card.item summary', 60);
      await press('#items .card.item .fimg');
      escape();
      await press('#items .card.item .fdel');
      escape();
      for (const s of ['.vb-pick', '.mgr-btn', '#tt-inbox', '#tt-log', '#tt-tools', '#tt-set', '#set-proj']) {
        await press(s);
        await wait();
      }
      escape();
      await press('#tt-items');
    });
    const found = await p.run(() => ({
      ran: !!window.__pwned,
      made: [...document.querySelectorAll('img[src="x"], .ttl b, .ci-b b, script[src]:not([src^="https://cdnjs."])')]
        .slice(0, 3)
        .map((e) => e.outerHTML.slice(0, 90)),
      addresses: [...document.querySelectorAll('a[href], img[src], video[src], iframe[src]')]
        .map((e) => e.getAttribute('href') || e.getAttribute('src'))
        .filter((u) => /^(javascript|vbscript):|evil\.example/i.test(u)),
      turned: [...document.querySelectorAll('.files')].filter((e) => /[\u202a-\u202e\u2066-\u2069]/.test(e.textContent))
        .length,
    }));
    ok(
      !found.ran && !found.made.length && !found.addresses.length && !found.turned && !p.errors.length,
      '225 hostile texts in every field, every screen opened: nothing runs and no address comes of them ' +
        JSON.stringify([found, p.errors.slice(0, 2)]).slice(0, 400),
    );
  });
};
