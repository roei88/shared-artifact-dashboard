// Board tests: tasks that wait for other tasks.

module.exports = (t, tools) => {
  const { T, cards, change, ok, openCard, other, saved, sleep, val, waiting, writes } = tools;
  const chip = (p, id) =>
    p.run((id2) => {
      const e = document.querySelector('#items [data-id="' + id2 + '"] .pill.blk');
      return e && e.textContent;
    }, id);
  // a refresh is put off while the page is busy, so wait for the text and not for a time; what is there in the end is what gets checked
  const chipIs = async (p, id, v) => {
    await p.until(
      (id3, v2) => {
        const e = document.querySelector('#items [data-id="' + id3 + '"] .pill.blk');
        return v2 ? e && e.textContent === v2 : !e;
      },
      [id, v],
    );
    return chip(p, id);
  };
  t('38', { data: waiting }, async (p) => {
    const B = T['card.blocked'].replace('{keys}', '');
    await p.until(cards);
    const a = await chip(p, 's1');
    const none = await chip(p, 's2');
    await openCard(p, 'e-blk-s1');
    const field = await p.run(() => document.getElementById('e-blk-s1').value);
    await other(p, 's2', { num: 12 });
    const moved = await chipIs(p, 's1', B + 'PRJ-12, PRJ-3');
    await other(p, 's2', { status: 'closed' });
    const one = await chipIs(p, 's1', B + 'PRJ-3');
    await other(p, 's3', { archived: true });
    const free = await chipIs(p, 's1', '');
    await other(p, 's3', { archived: false });
    await chipIs(p, 's1', B + 'PRJ-3');
    await other(p, 's1', { status: 'closed' });
    const done = await chipIs(p, 's1', '');
    const w = await p.run(writes, 'update', 'items');
    ok(
      a === B + 'PRJ-2, PRJ-3' &&
        !none &&
        field === 'PRJ-2, PRJ-3, PRJ-5' &&
        moved === B + 'PRJ-12, PRJ-3' &&
        one === B + 'PRJ-3' &&
        !free &&
        !done &&
        !w.length,
      '38 blocked by: shown on the card only while the other task is open, follows its number, and writes nothing ' +
        JSON.stringify({ a, none, field, moved, one, free, done, w: w.length }),
    );
  });
  t('39', { data: waiting }, async (p) => {
    await p.until(cards);
    const toast = () => p.run(() => (document.getElementById('toast') || {}).textContent);
    const list = () => val(p, 'items', 's1', 'blockedBy');
    await change(p, 'e-blk-s1', 'prj-2  5,PRJ-4');
    await sleep(400);
    const set = await list();
    const l = await p.run(writes, 'set', 'log');
    const bad = [];
    for (const [id, v] of [
      ['s1', 'PRJ-99'],
      ['s1', 'PRJ-2, PRJ-1'],
      ['s2', 'PRJ-1'],
      ['s2', 'ABC-1'],
    ]) {
      await p.run(() => {
        const e = document.getElementById('toast');
        if (e) {
          e.textContent = '';
        }
      });
      await change(p, 'e-blk-' + id, v);
      await sleep(200);
      bad.push(
        !!(await toast()) &&
          JSON.stringify((await val(p, 'items', id, 'blockedBy')) || null) === JSON.stringify(id === 's1' ? set : null),
      );
    }
    await other(p, 's1', { blockedBy: [...set, 's3'] }, true);
    await change(p, 'e-blk-s1', 'PRJ-4');
    await sleep(500);
    const both = await list();
    ok(
      JSON.stringify([...set].sort()) === JSON.stringify(['abc1', 'gone', 's2', 's4', 's5']),
      '39 blocked by: typed as keys, kept as ids, and an entry that is not shown is not lost ' + JSON.stringify(set),
    );
    ok(
      l.length === 1 && l[0][3].details.startsWith(T['field.blockedBy'] + ': PRJ-2, PRJ-3, PRJ-5, ABC-1 '),
      '39 blocked by: one log entry, with keys ' + JSON.stringify(l.map((x) => x[3].details)),
    );
    ok(
      bad.every(Boolean),
      '39 blocked by: an unknown key, the task itself, a loop and another project are refused with a message ' +
        JSON.stringify(bad),
    );
    ok(
      JSON.stringify([...both].sort()) === JSON.stringify(['abc1', 'gone', 's3', 's4']),
      '39 blocked by: a removal here keeps what someone else added meanwhile ' + JSON.stringify(both),
    );
  });
  t('40', { data: waiting }, async (p) => {
    await p.until(cards);
    await p.click('#tt-tools');
    await p.click('#bk2-now');
    await p.until(() => document.querySelectorAll('#bk2-list .bk-row').length === 1);
    await other(p, 's1', { blockedBy: [] });
    await chipIs(p, 's1', '');
    await p.click('#bk2-list .bk-row button');
    await p.until(() => document.querySelectorAll('#bk2-diff .bk-d').length === 1);
    const text = await p.run(() => document.querySelector('#bk2-diff .bk-d').textContent);
    await p.click('#bk2-all');
    await p.click('#bk2-diff .danger.solid');
    await p.click('.cf-dlg .danger.solid');
    const back = await saved(p, 's1', 'blockedBy', waiting.items.s1.blockedBy, 6000);
    await chipIs(p, 's1', T['card.blocked'].replace('{keys}', 'PRJ-2, PRJ-3'));
    await p.run(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (t2) => {
            window.__md = t2;
          },
        },
      });
    });
    await p.click('#xp-copy');
    const md = (await p.until(() => window.__md)) || '';
    ok(
      back && text.includes('PRJ-2') && md.includes(T['field.blockedBy'] + ': PRJ-2, PRJ-3 |'),
      '40 blocked by: in the backup comparison, restored, and in the export ' +
        JSON.stringify({ back, text, md: md.split('\n').filter((x) => x.includes(T['field.blockedBy'])) }),
    );
  });
};
