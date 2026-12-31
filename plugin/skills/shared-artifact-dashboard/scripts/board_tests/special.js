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
};
