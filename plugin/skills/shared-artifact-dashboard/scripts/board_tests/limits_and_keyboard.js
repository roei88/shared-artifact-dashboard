// Board tests: a big board, and work by keyboard only.

module.exports = (t, tools) => {
  const { cards, data, many, ok, saved, sleep } = tools;
  t('42', { alone: true, data: many() }, async (p) => {
    await p.until(cards);
    await sleep(1500);
    const r = await p.run(async () => {
      let busy = 0;
      const o = new PerformanceObserver((l) =>
        l.getEntries().forEach((e) => {
          busy += e.duration;
        }),
      );
      const t2 = performance.now();
      o.observe({ type: 'longtask' });
      while (performance.now() - t2 < 4000) {
        window.__m.emit('projects');
        await new Promise((r2) => setTimeout(r2, 20));
      }
      await new Promise((r3) => setTimeout(r3, 100));
      return { busy: Math.round(busy), of: Math.round(performance.now() - t2) };
    });
    ok(
      r.busy > 0 && r.busy < r.of / 2,
      '42 a big board stays usable while many changes arrive: busy ' + r.busy + ' of ' + r.of + ' ms',
    );
  });
  t('55', {}, async (p) => {
    await p.until(cards);
    const press = async (key, code, shift, text) => {
      for (const type of ['keyDown', 'keyUp']) {
        await p.send('Input.dispatchKeyEvent', {
          type,
          key,
          code: key === ' ' ? 'Space' : key,
          windowsVirtualKeyCode: code,
          modifiers: shift ? 8 : 0,
          ...(type === 'keyDown' && text && { text }),
        });
      }
      await sleep(60);
    };
    const bad = [];
    const at = () =>
      p.run(() => {
        const e = document.activeElement;
        const b = e.getBoundingClientRect();
        const ring = (e2) => {
          const s = getComputedStyle(e2);
          return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
        };
        return {
          id: e.id,
          cls: e.className,
          tag: e.tagName,
          card: ((e.closest && e.closest('[data-id]')) || { dataset: {} }).dataset.id,
          seen:
            ring(e) ||
            e.type === 'date' /* the browser marks its own calendar button inside it */ ||
            (e.parentElement.matches('.fdd,.upl') && ring(e.parentElement)),
          on: b.width > 0 && b.bottom > 0 && b.top < innerHeight,
        };
      });
    const tabTo = async (test, max, shift) => {
      for (let k = 0; k < max; k++) {
        await press('Tab', 9, shift);
        const x = await at();
        if (x.tag !== 'BODY' && x.tag !== 'HTML' && !(x.seen && x.on)) {
          bad.push(x);
        }
        if (test(x)) {
          return x;
        }
      }
      return null;
    };
    const sum = await tabTo((x) => x.tag === 'SUMMARY' && x.card === 's1', 80);
    await press('Enter', 13, false, '\r');
    const open = await p.run(() => !!document.querySelector('#items [data-id="s1"] details[open]'));
    await tabTo((x) => x.cls === 'ci-tog', 5);
    await press('Enter', 13, false, '\r');
    const note = await tabTo((x) => x.id === 'e-note-s1', 40);
    await p.send('Input.insertText', { text: 'by keyboard' });
    await press('Tab', 9);
    const kept = await saved(
      p,
      's1',
      'note',
      data.items.s1.note ? data.items.s1.note + 'by keyboard' : 'by keyboard',
      3000,
    );
    await press('Escape', 27);
    const shut = await p.run(() => !document.querySelector('#items details[open]'));
    const home = await at();
    const fl = await tabTo((x) => x.cls === 'fl-open' && x.card === 's1', 3, true);
    await press('Enter', 13, false, '\r');
    const win = await p.run(() => !!document.querySelector('#fl-back'));
    await tabTo((x) => /card-close/.test(x.cls), 60);
    await press('Enter', 13, false, '\r');
    const gone = await p.run(() => !document.querySelector('#fl-back'));
    const ret = await at();
    ok(
      sum &&
        open &&
        note &&
        kept &&
        shut &&
        home.tag === 'SUMMARY' &&
        home.card === 's1' &&
        fl &&
        win &&
        gone &&
        ret.cls === 'fl-open' &&
        ret.card === 's1' &&
        !bad.length,
      '55 by keyboard only: a card is found, opened, changed, saved and closed, on the board and in its window, and the focus is always in sight ' +
        JSON.stringify({
          sum: !!sum,
          open,
          note: !!note,
          kept,
          shut,
          home,
          fl: !!fl,
          win,
          gone,
          ret,
          bad: bad.slice(0, 4),
        }),
    );
  });
};
