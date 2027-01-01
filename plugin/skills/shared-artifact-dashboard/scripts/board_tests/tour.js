// Board tests: the tour of a first visit.
const fs = require('fs');

module.exports = (t, tools) => {
  const { T, again, before, built, cards, data, ok, other, sleep } = tools;
  // ---- the tour: opens by itself on a first visit only, points at real controls, leaves nothing behind ----
  const page = fs.readFileSync(built, 'utf8');
  if (page.includes('.tour{')) {
    const STOPS = [
      'new',
      'card',
      'view',
      'filter',
      'inbox',
      'release',
      'log',
      'tools',
      'agent',
      'lang',
      'set',
      'display',
      'mine',
      'project',
      'hosting',
    ];
    // a narrow page has no choice between list and columns: that stop is passed over
    const stopsAt = (width) => STOPS.filter((s) => width > 960 || s !== 'view');
    const BOX = 'body>.vb-menu[role=dialog]';
    const words = (s) => T['tour.' + s];
    const isOpen = (p, ms = 3000) => p.until((b) => !!document.querySelector(b), [BOX], ms);
    // 0 next, 1 previous, 2 skip. A bubble that moved under the pointer on a busy machine is pressed again
    const where = (p) => p.run((b) => (document.querySelector(b + ' b') || {}).textContent, BOX);
    const press = async (p, k) => {
      const was = await where(p);
      for (let n = 0; n < 3 && was; n++) {
        await p.click(BOX + ' button', k);
        const moved = (b, w) => (document.querySelector(b + ' b') || {}).textContent !== w;
        if (await p.until(moved, [BOX, was], 1000)) {
          return;
        }
      }
    };
    const enter = async (p) => {
      for (const type of ['keyDown', 'keyUp']) {
        await p.send('Input.dispatchKeyEvent', {
          type,
          key: 'Enter',
          code: 'Enter',
          windowsVirtualKeyCode: 13,
          ...(type === 'keyDown' && { text: '\r' }),
        });
      }
      await sleep(80);
    };
    // the one control pointed at: on the screen, not under the bubble, and the bubble whole on the screen
    const look = (p) =>
      p.run((b) => {
        const box = document.querySelector(b);
        const at = [...document.querySelectorAll('[style*=outline]')].filter(
          (e) => getComputedStyle(e).outlineStyle === 'solid',
        );
        if (!box) {
          return { open: false, marks: at.length };
        }
        const e = at[0];
        const r = e && e.getBoundingClientRect();
        const q = box.getBoundingClientRect();
        // everything but the control is dimmed: the open part of the dimming is where the control is
        const dim = document.querySelector('.tour-dim');
        const side = (name) => parseFloat(dim.style['border' + name + 'Width']) || 0;
        const open = r && [r.top - 4, r.left - 4].map((v) => Math.max(0, v));
        const dimmed =
          !!open &&
          dim.getBoundingClientRect().width >= innerWidth - 1 &&
          Math.abs(side('Top') - open[0]) <= 2 &&
          Math.abs(side('Left') - open[1]) <= 2;
        const hit = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return {
          open: true,
          marks: at.length,
          dimmed,
          seen: !!hit && e.contains(hit),
          apart: !!r && (q.top >= r.bottom || q.bottom <= r.top),
          whole: q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight,
          text: box.querySelector('p').textContent,
        };
      }, BOX);
    const good = (x, s) =>
      x.open && x.dimmed && x.marks === 1 && x.seen && x.apart && x.whole && x.text.endsWith(words(s));
    const state = (p) =>
      p.run(() =>
        JSON.stringify([
          [...document.querySelectorAll('#fbar select, #q')].map((e) => e.value),
          document.getElementById('shell').dataset.tab,
          document.getElementById('pane-tasks').dataset.tt,
          document.getElementById('pane-tasks').scrollTop,
          document.querySelectorAll('#items details[open]').length,
          document.activeElement.id || document.activeElement.className || document.activeElement.tagName,
          Object.keys(localStorage)
            .filter((k) => !/_tour$|_cache1$|_bk_day$/.test(k))
            .sort(),
        ]),
      );
    // the daily backup is written by the board itself some seconds after it opens, however long the tour takes
    // not the daily copy, which the board makes by itself some 8 seconds after it opened
    const writeN = (p) => p.run(() => window.__m.writes.filter((w) => !/^(backup|board_state)/.test(w[1])).length);
    for (const [width, dark] of [
      [1280, false],
      [390, true],
    ]) {
      t('44', { width, dark, tour: true }, async (p) => {
        await p.until(cards);
        const opened = await isOpen(p);
        const was = (await state(p)).replace('"primary"', '"BODY"');
        const bad = []; // it opened over a page without focus
        for (const s of stopsAt(width)) {
          const x = await look(p);
          if (!good(x, s)) {
            bad.push([s, x]);
          }
          if (s === 'filter') {
            await press(p, 1);
            const y = await look(p);
            if (!good(y, width < 960 ? 'card' : 'view')) {
              bad.push(['back', y]);
            }
            await press(p, 0);
            await p.run((b) => document.querySelector(b + ' button').focus(), BOX);
          }
          await enter(p);
        }
        const end = await look(p);
        const now = await state(p);
        const n = await writeN(p);
        ok(
          opened && !bad.length && !end.open && !end.marks && n === 0 && now === was,
          '44 the tour at ' +
            width +
            ': opens on a first visit, every stop points at one control in sight, by keyboard, and it writes and changes nothing ' +
            JSON.stringify({ opened, bad, end, n, was, now }),
        );
      });
    }
    for (const width of [1280, 390]) {
      t('45', { width, height: 420 }, async (p) => {
        await p.until(cards);
        const none = !(await isOpen(p, 1500));
        const bad = [];
        const phone = width <= 960;
        const open = async () => {
          if (!phone) {
            return p.click('.tour');
          }
          await p.click('#tt-set');
          await p.click('#set-tour');
        }; // a phone has no "?", the settings open the tour
        const stops = stopsAt(width);
        for (let k = 0; k < stops.length; k++) {
          await open();
          await p.key('Escape', 27);
          await p.run(
            (y) => {
              document.getElementById('pane-tasks').scrollTop = y;
            },
            phone ? 0 : 60,
          );
          const was = await state(p);
          await open();
          for (let j = 0; j < k; j++) {
            await press(p, 0);
          }
          const x = await look(p);
          await p.key('Escape', 27);
          const end = await look(p);
          const now = await state(p);
          if (
            !x.open ||
            !x.text.endsWith(words(stops[k])) ||
            end.open ||
            end.marks ||
            now !== was ||
            !was.includes(phone ? '"tt-set"' : '"tour"')
          ) {
            bad.push([k, x, end, was, now]);
          }
        }
        ok(
          none && !bad.length,
          '45 at ' +
            width +
            ': a later visit opens no tour, "?" does, and Escape at any stop gives back the page and the focus ' +
            JSON.stringify({ none, bad }),
        );
      });
    }
    t('210', { tour: true }, async (p) => {
      await isOpen(p);
      // somebody who saw the tour before an update: only what is new, once
      await p.run(() => {
        const key = Object.keys(localStorage).find((k) => /_tour$/.test(k));
        localStorage.setItem(key, '1');
      });
      await again(p);
      await p.until(cards);
      const opened = await isOpen(p);
      const seen = [];
      for (let k = 0; k < 20; k++) {
        const x = await look(p);
        if (!x.open) {
          break;
        }
        seen.push(STOPS.find((s) => good(x, s)) || x);
        await press(p, 0);
      }
      await again(p);
      await p.until(cards);
      const closed = !(await isOpen(p, 1500));
      ok(
        opened && closed && seen.join() === 'card,lang,hosting',
        '210 after an update the tour shows only what is new, once ' + JSON.stringify({ opened, closed, seen }),
      );
    });
    t('46', { tour: true }, async (p) => {
      const first = await isOpen(p);
      await again(p);
      await p.until(cards);
      const second = !(await isOpen(p, 1500)); // reloaded in the middle of it
      await p.run(() => localStorage.clear());
      await before(p, () =>
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new Error('blocked');
          },
        }),
      );
      await p.until(cards);
      const blocked = !(await isOpen(p, 1500));
      ok(
        first && second && blocked,
        '46 the tour opens by itself once, also after a reload in the middle, and never where the browser keeps nothing ' +
          JSON.stringify({ first, second, blocked }),
      );
    });
    for (const what of ['#q', '#pp-btn']) {
      t('134', { tour: true, mute: true }, async (p) => {
        await p.click(what);
        await p.run(() => {
          window.__m.mute = false;
          ['items', 'releases', 'log', 'projects'].forEach((c) => window.__m.emit(c));
        });
        await p.until(cards);
        ok(
          !(await isOpen(p, 1500)) && !(await p.run(() => Object.keys(localStorage).some((k) => /_tour$/.test(k)))),
          '134 no tour by itself over what the person has started on: ' + what,
        );
      });
    }
    t('47', { tour: true, data: { ...data, items: {} } }, async (p) => {
      await isOpen(p);
      const seen = [];
      for (let k = 0; k < 20; k++) {
        const x = await look(p);
        if (!x.open) {
          break;
        }
        seen.push(STOPS.find((s) => good(x, s)) || x);
        await press(p, 0);
      }
      ok(
        seen.join() === STOPS.filter((s) => s !== 'card').join(),
        '47 the tour of an empty board passes over the card and ends ' + JSON.stringify(seen),
      );
    });
    t('135', { tour: true }, async (p) => {
      await isOpen(p);
      await press(p, 0);
      const id = Object.keys(data.items)[0];
      await other(p, id, { title: 'changed meanwhile' });
      await p.until(() => document.querySelector('#items').textContent.includes('changed meanwhile'));
      await sleep(500);
      const live = await look(p);
      await p.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 700,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(500);
      const small = await look(p);
      await press(p, 0);
      await p.run(() => {
        for (const i of ['fbar', 'flt-btn']) {
          document.getElementById(i).style.setProperty('display', 'none', 'important');
        }
      });
      await sleep(500);
      const moved = await look(p);
      ok(
        good(live, 'card') && good(small, 'card') && good(moved, 'inbox'),
        '135 the tour follows its control when the board is drawn again or resized, and moves on when it is gone ' +
          JSON.stringify({ live, small, moved }),
      );
    });
    if (page.includes('function makeEggs(')) {
      for (const less of [false, true]) {
        t('48', {}, async (p) => {
          await p.until(cards);
          if (!less) {
            await p.send('Emulation.setEmulatedMedia', {
              features: [
                { name: 'prefers-color-scheme', value: 'light' },
                { name: 'prefers-reduced-motion', value: 'no-preference' },
              ],
            });
          }
          await p.click('.tour');
          for (let k = 0; k < 30 && (await where(p)); k++) {
            await press(p, 0);
          }
          const egg = await p.until(() => !!document.querySelector('.egg-layer'), [], 1000);
          const n = await writeN(p);
          ok(
            egg === !less && n === 0,
            '48 the last button of the tour ' +
              (less ? 'plays nothing when less motion is asked' : 'plays an animation and changes no task') +
              ' ' +
              JSON.stringify({ egg, n }),
          );
        });
      }
    }
  }
  for (const width of [1280, 390]) {
    t('232', { tour: true, width }, async (p) => {
      const dogs = () =>
        [...document.querySelectorAll('.tour-dog')].filter((d) => d.offsetWidth && d.naturalWidth).length;
      const both = await p.until(
        () => [...document.querySelectorAll('.tour-dog')].filter((d) => d.offsetWidth).length === 2,
        [],
        8000,
      );
      await sleep(300);
      const seen = await p.run(dogs);
      ok(
        both && seen === 2,
        '232 at ' + width + ': the two dogs are in the tour of a board that does not turn them off ' + seen,
      );
    });
  }
};
