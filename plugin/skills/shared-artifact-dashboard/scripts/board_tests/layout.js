// Board tests: how the board looks: looks, widths, cards and the menus.

module.exports = (t, tools) => {
  const { T, again, before, cards, data, drag, fakeSortable, ok, order, other, sleep, toastText, val, writes } = tools;
  t('1', {}, async (p) => {
    const n = await p.until(cards);
    const r = await p.run(() => ({
      h1: document.querySelector('.ovr-top h1').textContent,
      code: /\{\{|%(NAME|SYM|URL)%|undefined|\[object/.test(document.body.innerText),
    }));
    ok(
      n > 0 && r.h1 && !r.code,
      '1 loads from the database: ' + n + ' cards, title "' + r.h1 + '", no leftover placeholders',
    );
  });
  t('3', {}, async (p) => {
    await p.until(cards);
    await p.click('#relpanel .vb-pick');
    const r = await p.run(() => {
      const r2 = document.querySelector('#vb-menu .rel.add').getBoundingClientRect();
      return { x: r2.x, y: r2.y + r2.height / 2 };
    });
    for (let k = 0; k < 8; k++) {
      await p.move(r.x + 8 + k * 10, r.y);
      await p.run(() => {
        window.dispatchEvent(new Event('resize'));
      });
      await sleep(25);
    }
    await p.run(() => window.__m.emit('items'));
    await sleep(500);
    ok(
      await p.run(() => !!document.querySelector('#vb-menu .rel.add')),
      '3 the versions menu stays open through resizes and a data update',
    );
  });
  t('4', {}, async (p) => {
    await p.until(cards);
    await p.select('#flt-type', 'bug');
    const a = await p.run(() => ({
      on: document.querySelector('#flt-type').parentNode.classList.contains('on'),
      clr: !document.querySelector('#flt-clear').hidden,
      n: document.querySelectorAll('#items .card.item').length,
    }));
    await p.click('#flt-clear');
    const z = await p.run(() => ({
      v: document.querySelector('#flt-type').value,
      hid: document.querySelector('#flt-clear').hidden,
      n: document.querySelectorAll('#items .card.item').length,
    }));
    ok(
      a.on && a.clr && a.n < z.n && z.v === '' && z.hid,
      '4 filter: highlighted, ' + z.n + ' -> ' + a.n + ' cards, "clear" resets it',
    );
  });
  // the look "editor": areas at the side, search in the title bar, the version at the bottom. The example configs open in "fields", so the test chooses it
  for (const width of [1280, 1440, 1920]) {
    t('67', { width, dark: true }, async (p) => {
      await p.until(cards);
      await p.click('#tt-set');
      await p.click('#set-look [data-v="editor"]');
      await p.click('#set-done');
      await p.select('#flt-type', 'bug');
      const r = await p.run(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect();
        const all = (s) =>
          [...document.querySelectorAll(s)].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect());
        const mid = (l) => new Set(l.map((x) => Math.round((x.top + x.bottom) / 2))).size;
        const tabs = all('.thead .ltab');
        const bar = box('#relpanel .verbar');
        const cols = box('#items');
        const q = box('#q');
        return {
          ed: document.documentElement.classList.contains('ed'),
          top: mid(all('.ovr-top h1, #q, #btn-create, #tt-set, #view')),
          row: mid(all('#fbar .fdd, #flt-clear')),
          tabs: tabs.length === 6 && new Set(tabs.map((t2) => t2.left)).size === 1,
          clear:
            tabs.every((t3) => t3.right <= cols.left + 1 || t3.left >= cols.right - 1) && cols.bottom <= bar.top + 1,
          bar: Math.round(innerHeight - bar.bottom),
          mid: Math.abs((q.left + q.right) / 2 - innerWidth / 2) < innerWidth * 0.12,
          over: document.documentElement.scrollWidth > innerWidth,
        };
      });
      await p.click('#relpanel .vb-pick');
      const m = await p.run(() => {
        const b = document.querySelector('#vb-menu').getBoundingClientRect();
        return b.top >= 0 && b.bottom <= innerHeight;
      });
      ok(
        r.ed && r.top === 1 && r.row === 1 && r.tabs && r.clear && r.bar === 0 && r.mid && !r.over && m,
        '67 editor look at ' +
          width +
          ': nothing covers the tasks, and the menu of the bottom bar opens inside the window ' +
          JSON.stringify({ ...r, m }),
      );
    });
  }
  t('78', {}, async (p) => {
    await p.until(cards);
    await p.click('#tt-set');
    await p.click('#set-look [data-v="green"]');
    await p.click('#set-done');
    if (await p.run(() => !document.querySelector('#items.is-board'))) {
      await p.click('#view .opt:last-child');
    }
    const see = () =>
      p.run(() => {
        const c = [...document.querySelectorAll('.col')].map((e) => getComputedStyle(e));
        const n = (f) => new Set(c.map(f)).size;
        return {
          cls: ['gr', 'ed'].map((k) => document.documentElement.classList.contains(k)).join(),
          cols: c.length,
          fields: n((x) => x.backgroundColor),
          lines: n((x) => x.borderTopColor),
          drawn:
            c.every((x) => x.backgroundImage.startsWith('url(')) &&
            getComputedStyle(document.body).backgroundImage.startsWith('url('),
        };
      });
    const a = await see();
    await p.click('#tt-set');
    await p.click('#set-mode [data-v="dark"]');
    await p.click('#set-done');
    const b = await see();
    ok(
      [a, b].every((r) => r.cls === 'true,false' && r.cols === 4 && r.drawn) && a.fields === 4 && b.lines === 4,
      '78 the green look: a drawing behind everything, and every column keeps the colour of its stage, light and dark ' +
        JSON.stringify({ a, b }),
    );
  });
  t('79', { dark: true }, async (p) => {
    const dk = () => p.run(() => document.documentElement.classList.contains('dk'));
    await p.until(cards);
    await p.run(() => {
      document.documentElement.dataset.theme = 'light';
    });
    await sleep(50);
    const a = await dk();
    await p.click('#tt-set');
    await p.click('#set-mode [data-v="device"]');
    const b = await dk();
    ok(
      a === false && b === true,
      '79 a dark device while claude.ai is light: the board follows claude.ai, or the device when the viewer says so ' +
        JSON.stringify({ a, b }),
    );
  });
  for (const dark of [false, true]) {
    t('70', { dark }, async (p) => {
      await p.until(cards);
      await p.click('#tt-set');
      await p.click('#set-look [data-v="fields"]');
      await p.click('#set-done');
      await p.click('#view .opt', 0);
      await p.until(cards);
      const low = await p.run(() => {
        const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgb = (v) => {
          c.clearRect(0, 0, 1, 1);
          c.fillStyle = v;
          c.fillRect(0, 0, 1, 1);
          return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
        };
        const lum = (v) =>
          rgb(v)
            .map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
            .reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
        return [...document.querySelectorAll('#items .card.item')]
          .map((e) => {
            const [a, b] = [
              lum(getComputedStyle(e).backgroundColor),
              lum(getComputedStyle(e.querySelector('h3')).color),
            ].sort((x, y) => y - x);
            return (a + 0.05) / (b + 0.05);
          })
          .sort((x, y) => x - y)[0];
      });
      ok(
        low >= 7,
        '70 the titles in the list are easy to read on their cards, ' +
          (dark ? 'dark' : 'light') +
          ': contrast ' +
          low.toFixed(1),
      );
    });
  }
  for (const [width, look] of [
    [1280, ''],
    [1440, ''],
    [1600, ''],
    [1920, ''],
    [1280, 'fields'],
  ]) {
    t('5', { width }, async (p) => {
      await p.until(cards);
      if (look) {
        await p.click('#tt-set');
        await p.click(`#set-look [data-v="${look}"]`);
        await p.click('#set-done');
      }
      await p.select('#flt-type', 'bug'); // with a filter on, so "clear" takes room too
      const r = await p.run(() => {
        const see = (s) =>
          [...document.querySelectorAll(s)].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect());
        const mid = (l) => new Set(l.map((x) => Math.round((x.top + x.bottom) / 2))).size;
        return {
          top: mid(see('.ovr-top h1, #relpanel .verbar, #q, #view')),
          row2: mid(see('#fbar .fdd, #flt-clear, #tt-items')),
          heights: [...new Set(see('#fbar .fdd, #q, #btn-create, #view').map((x) => Math.round(x.height)))],
          over: document.documentElement.scrollWidth > innerWidth,
        };
      });
      ok(
        r.top === 1 && r.row2 === 1 && r.heights.length === 1 && !r.over,
        '5 at ' + width + ': both rows on one line, one control height ' + JSON.stringify(r),
      );
    });
  }
  t('236', { width: 390 }, async (p) => {
    await p.until(() => !!document.querySelector('#relpanel .vpage .rel'));
    await p.click('#tab-side');
    const listed = await p.run(() => document.querySelectorAll('#relpanel .pp-it').length);
    await p.click('#pp-row');
    const r = await p.run(() => ({
      versions: document.querySelectorAll('#relpanel .vpage .rel:not(.add), #relpanel .vcard').length,
      projects: document.querySelectorAll('#pp-menu .pp-it').length,
    }));
    ok(
      !listed && r.versions >= 2 && r.projects >= 1,
      '236 the page of versions of a narrow screen lists every version, and the projects are in the menu of its row ' +
        JSON.stringify({ listed, ...r }),
    );
  });
  t('240', { width: 390 }, async (p) => {
    await p.until(() => document.querySelectorAll('#relpanel .vpage .rel').length > 1);
    await p.click('#tab-side');
    const label = () => (document.activeElement.querySelector('b') || document.activeElement).textContent;
    await p.run(() => document.querySelectorAll('#relpanel .vpage .rel')[1].focus());
    const was = await p.run(label);
    await other(p, 's1', { title: 'changed elsewhere' });
    await sleep(500);
    const r = await p.run(() => ({
      menus: document.querySelectorAll('.vpage[role="menu"], .vpage [role^="menuitem"]').length,
    }));
    const after = await p.run(label);
    ok(
      was === after && !r.menus,
      '240 the page of versions keeps the focus when it is drawn again, and is a list, not a menu ' +
        JSON.stringify({ was, after, ...r }),
    );
  });
  t('238', { width: 1440 }, async (p) => {
    await p.until(cards);
    await p.click('#tt-vers');
    const r = await p.run(() => {
      const shown = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.checkVisibility()).length;
      return {
        versions: shown('#lp-vers .vpage .rel'),
        projects: shown('#lp-vers .pp-it, #relpanel .pp-row'),
        bar: shown('#relpanel .vpage'),
        selected: document.querySelector('#tt-vers').getAttribute('aria-selected'),
      };
    });
    ok(
      r.versions >= 2 && !r.projects && !r.bar && r.selected === 'true',
      '238 a wide screen has the versions in a tab of their own, and the projects in the top line only ' +
        JSON.stringify(r),
    );
  });
  // the page of versions of a narrow screen
  const long = 'A release with a very long name that does not fit in one line of a phone';
  const manyProjects = Object.fromEntries(
    Array.from({ length: 11 }, (_, i) => [
      'p' + i,
      { name: 'Project number ' + i + ' with a name of sixty characters, to the letter', symbol: 'PR' + i },
    ]),
  );
  const crowded = {
    ...data,
    projects: manyProjects,
    releases: {
      ...data.releases,
      long: { name: long, status: 'planned', order: 3 },
      old: { name: '0.1', status: 'archived', order: 0, prevStatus: 'released' },
    },
  };
  const onPage = async (p) => {
    await p.until(() => !!document.querySelector('#relpanel .vpage .rel'));
    await p.click('#tab-side');
  };
  for (const width of [390, 320]) {
    t('246', { width, data: crowded }, async (p) => {
      await onPage(p);
      const r = await p.run(() => {
        const row = document.getElementById('pp-row');
        const list = document.querySelector('#relpanel .vpage');
        const names = [...list.querySelectorAll('.rel > b, .vcard .vb-name')].map((e) => e.textContent);
        return {
          above: !!row && row.getBoundingClientRect().bottom <= list.getBoundingClientRect().top,
          twice: names.length - new Set(names).size,
          picks: document.querySelectorAll('.vb-pick').length,
          over: document.documentElement.scrollWidth > innerWidth,
          title: document.querySelector('.side .brandblk h1').checkVisibility(),
        };
      });
      ok(
        r.above && !r.twice && !r.picks && !r.over && !r.title,
        '246 at ' + width + ': the project row, then each version once ' + JSON.stringify(r),
      );
    });
    t('247', { width, data: crowded }, async (p) => {
      await onPage(p);
      await p.click('#pp-row');
      const m = await p.run(() => {
        const menu = document.getElementById('pp-menu');
        const box = menu.getBoundingClientRect();
        const sym = document.querySelector('#pp-row .pp-sym');
        return {
          scrolls: menu.scrollHeight > menu.clientHeight && box.height <= innerHeight * 0.71,
          wide: box.width > innerWidth - 32 && box.right <= innerWidth,
          sym: sym.scrollWidth <= sym.clientWidth,
        };
      });
      await p.click('#pp-menu .pp-it', 2);
      await sleep(300);
      const r = await p.run(() => ({
        focus: document.activeElement.id,
        shown: document.querySelector('#pp-row .pp-name').textContent,
        open: !!document.getElementById('pp-menu'),
      }));
      ok(
        m.scrolls && m.wide && m.sym && r.focus === 'pp-row' && r.shown.startsWith('Project number') && !r.open,
        '247 at ' +
          width +
          ': the menu of projects scrolls inside, and gives the focus back ' +
          JSON.stringify({ m, r }),
      );
    });
    t('248', { width, data: crowded }, async (p) => {
      await onPage(p);
      const rowOf = (name) =>
        p.run(
          (n) => [...document.querySelectorAll('#relpanel .vpage .rel')].findIndex((e) => e.textContent.includes(n)),
          name,
        );
      const cut = await p.run((n) => {
        const b = [...document.querySelectorAll('#relpanel .vpage .rel > b')].find((e) => e.textContent === n);
        return b.scrollWidth > b.clientWidth;
      }, long);
      await p.click('#relpanel .vpage .rel', await rowOf(long));
      await sleep(300);
      const r = await p.run(() => {
        const h = document.querySelector('#relpanel .vcard .vb-name');
        return {
          head: h.tagName,
          whole: h.scrollWidth <= h.clientWidth && h.textContent,
          focus: document.activeElement.classList.contains('vcard'),
          over: document.documentElement.scrollWidth > innerWidth,
        };
      });
      ok(
        cut && r.head === 'H3' && r.whole.includes(long) && r.focus && !r.over,
        '248 at ' + width + ': a long name is cut in a row and whole in the card ' + JSON.stringify({ cut, ...r }),
      );
    });
  }
  t('249', { width: 390, data: crowded }, async (p) => {
    await onPage(p);
    await p.click('#relpanel .vcard .mgr-btn');
    const managed = await p.until(() => !!document.querySelector('#relpanel details.mgr[open] #r-date'));
    await p.click('#relpanel details.mgr .mgr-x');
    await p.click('#relpanel .vcard .vb-arc');
    await p.click('.cf-dlg .danger.solid');
    await p.until(() =>
      Object.values(window.__m.store.releases).some((x) => x.d.name === '1.0' && x.d.status === 'archived'),
    );
    await sleep(500);
    const closed = await p.run(() => document.querySelector('#relpanel .vb-arch-toggle').getAttribute('aria-expanded'));
    if (closed === 'false') {
      await p.click('#relpanel .vb-arch-toggle');
    }
    await p.click('#relpanel .vpage .restore');
    const back = await p.until(
      () => Object.values(window.__m.store.releases).filter((x) => x.d.status === 'archived').length === 1,
    );
    await sleep(500);
    await p.click('#relpanel .vcard .vb-del');
    const asked = await p.until(() => !!document.querySelector('#relpanel details.mgr[open] .confirm:not([hidden])'));
    await p.click('#relpanel details.mgr .mgr-x');
    await p.click('#relpanel .vpage .rel.add');
    const made = await p.until(() => !!document.getElementById('nr-name'));
    ok(
      managed && back && asked && made,
      '249 manage, archive, bring back, delete and a new version from the page ' +
        JSON.stringify({ managed, back, asked, made }),
    );
  });
  t('250', { width: 390 }, async (p) => {
    await onPage(p);
    await p.run(() => (window.__m.failWrites = true));
    await p.click('#relpanel .vcard .vb-arc');
    await p.click('.cf-dlg .danger.solid');
    const said = await p.until(
      () => {
        const toast = document.getElementById('toast');
        return toast && toast.checkVisibility() && !toast.hidden && toast.textContent;
      },
      [],
      10000,
    );
    ok(!!said, '250 a failed save is still announced on this page ' + JSON.stringify(said));
  });
  t('6', { width: 390 }, async (p) => {
    await sleep(500);
    const r = await p.run(() => ({
      over: document.documentElement.scrollWidth > innerWidth,
      squeezed: [...document.querySelectorAll('#fbar select')].filter(
        (s) => s.offsetWidth && s.scrollWidth > s.clientWidth + 1,
      ).length,
    }));
    ok(!r.over && !r.squeezed, '6 phone: no sideways scroll, nothing squeezed ' + JSON.stringify(r));
  });
  t('7', {}, async (p) => {
    await p.until(cards);
    const list = await p.run(
      (s) => [...document.querySelectorAll('#view button')].findIndex((x) => x.textContent.includes(s)),
      T['view.list'],
    );
    await p.click('#view button', list);
    const isOpen = () => p.run(() => !!document.querySelector('#items .card.item>details[open]'));
    const S = '#items .card.item summary';
    await p.click(S);
    const a = await isOpen();
    await p.click(
      '#items .card.item.is-open button',
      await p.run(
        (s) =>
          [...document.querySelectorAll('#items .card.item.is-open button')].findIndex((x) =>
            x.textContent.includes(s),
          ),
        T['card.more'],
      ),
    ); // the edit fields are folded
    await p.click('#items .card.item.is-open textarea');
    const inside = await isOpen();
    await p.click('.ovr-top h1');
    const outside = !(await isOpen());
    await p.click(S);
    await p.key('Escape', 27);
    const esc = !(await isOpen());
    ok(
      a && inside && outside && esc,
      '7 card: opens, a click inside keeps it open, a click outside and Escape close it',
    );
  });
  // titles in both directions, and enough on the cards to fill their last line
  const LONG = [
    'Login button does nothing on slow networks and the spinner never stops',
    '\u05db\u05e4\u05ea\u05d5\u05e8 \u05d4\u05db\u05e0\u05d9\u05e1\u05d4 \u05dc\u05d0 \u05de\u05d2\u05d9\u05d1 \u05d1\u05e8\u05e9\u05ea \u05d0\u05d9\u05d8\u05d9\u05ea \u05d5\u05d4\u05e1\u05de\u05df \u05de\u05e1\u05ea\u05d5\u05d1\u05d1 \u05d1\u05dc\u05d9 \u05d4\u05e4\u05e1\u05e7\u05d4',
  ];
  const full = {
    ...data,
    items: Object.fromEntries(
      Object.entries(data.items)
        .map(([k, x], i) => [
          k,
          {
            ...x,
            title: LONG[i % 2],
            due: i % 2 ? '2020-01-20' : '2099-01-20',
            labels: i % 3 ? [] : ['ios'],
            reporters: 1 + (i % 2),
            blockedBy: i % 2 ? [] : ['s2', 's4', 'bs1', 'bs2', 'bs3', 'bs4'].filter((b) => b !== k),
          },
        ])
        .concat(
          Object.entries(data.items).map(([k, x]) => [
            'b' + k,
            { ...x, num: x.num + 50, title: x.num % 2 ? LONG[1].slice(0, 5) : x.title },
          ]),
        ),
    ),
  };
  for (const width of [390, 1280, 1440]) {
    t('14', { width, data: full }, async (p) => {
      await p.until(cards);
      const r = await p.run(() => {
        const box = (e) => {
          const g = document.createRange();
          g.selectNodeContents(e);
          return g.getBoundingClientRect();
        };
        const all = [...document.querySelectorAll('#items .card.item')];
        return {
          n: all.length,
          out: all.filter((c) => {
            const o = c.getBoundingClientRect();
            return [...c.querySelectorAll('.pill, .fl-open, summary, h3.ttl')].some((e) => {
              const q = e.getBoundingClientRect();
              return q.width && (q.left < o.left || q.right > o.right);
            });
          }).length,
          over: all.filter((c) => {
            const s = box(c.querySelector('summary'));
            return [...c.querySelectorAll('.pill')].some((e) => {
              const q = box(e);
              return (
                q.width &&
                Math.min(s.right, q.right) - Math.max(s.left, q.left) > 1 &&
                Math.min(s.bottom, q.bottom) - Math.max(s.top, q.top) > 3
              );
            });
          }).length,
          side: all.filter((c) => {
            const h = c.querySelector('h3.ttl');
            const b = h.getBoundingClientRect();
            const q = box(h);
            return (
              h.scrollWidth <= h.clientWidth &&
              (getComputedStyle(document.body).direction === 'rtl' ? b.right - q.right : q.left - b.left) > 1
            );
          }).length,
          noStart: all.filter((c) => {
            const h = c.querySelector('h3.ttl');
            const g = document.createRange();
            const b = h.getBoundingClientRect();
            g.setStart(h.firstChild, 0);
            g.setEnd(h.firstChild, 3);
            const q = g.getBoundingClientRect();
            return q.left < b.left - 1 || q.right > b.right + 1;
          }).length,
        };
      });
      ok(
        r.n > 0 && !r.out && !r.over && !r.side && !r.noStart,
        '14 at ' +
          width +
          ': nothing sticks out of a card or sits under the details link of a card, a cut title keeps its first words and its side in both directions ' +
          JSON.stringify(r),
      );
    });
  }
  // the looks differ mostly in colour: every one at the widths where the layout breaks, one in turn at each other width
  const looksAt = (i, key) => {
    const all = ['fields', 'green', 'editor', 'sky'];
    return key ? all : [all[i % 4]];
  };
  // every other size, from half a screen to a very wide one: no control leaves the screen or is cut, and the tasks start high
  for (const [i, [width, height]] of [
    [1000, 700],
    [1024, 768],
    [1100, 800],
    [1179, 820],
    [1180, 820],
    [1280, 600],
    [1366, 768],
    [1536, 864],
    [2560, 1440],
    [3440, 1440],
  ].entries()) {
    for (const look of looksAt(i, width === 1179 || width === 1180)) {
      t('72', { width, height, dark: look === 'editor' }, async (p) => {
        await p.until(cards);
        await p.click('#tt-set');
        await p.click(`#set-look [data-v="${look}"]`);
        await p.click('#set-done');
        await p.select('#flt-type', 'bug'); // with "clear" in the row too
        const r = await p.run(() => {
          const R = (e) => e.getBoundingClientRect();
          const all = [
            ...document.querySelectorAll(
              '.tasks-actions>*, #view .opt, #fbar .fdd, #flt-clear, .thead .ltab, .verbar button, .pp-btn, .ovr-top h1',
            ),
          ].filter((e) => e.offsetWidth);
          return {
            over: document.documentElement.scrollWidth > innerWidth,
            out: all.filter((e) => R(e).left < -1 || R(e).right > innerWidth + 1).map((e) => e.id || e.className),
            hit: all
              .filter((e) => {
                const b = R(e);
                const t4 = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
                return !t4 || !(e.contains(t4) || t4.contains(e));
              })
              .map((e) => e.id || e.className),
            top: Math.round(R(document.querySelector('#items .card.item')).top),
            view: !!document.querySelector('#view').offsetWidth,
          };
        });
        ok(
          !r.over && !r.out.length && !r.hit.length && r.top <= 215 && r.view,
          '72 at ' +
            width +
            'x' +
            height +
            ', ' +
            look +
            ': every control is whole and in reach, and the tasks start near the top ' +
            JSON.stringify(r),
        );
      });
    }
  }
  // phones and tablets: little stands before the first task, everything is on the screen and big enough for a finger
  for (const [i, width] of [320, 360, 393, 430, 600, 768, 960].entries()) {
    for (const look of looksAt(i, width === 320 || width === 600)) {
      t('71', { width, height: 800, dark: look === 'fields', data: full }, async (p) => {
        await p.until(cards);
        await p.click('#tt-set');
        await p.click(`#set-look [data-v="${look}"]`);
        await p.click('#set-done');
        const tasks = await p.run(cards);
        const bad = [];
        const see = () =>
          p.run(() => {
            const all = [
              ...document.querySelectorAll(
                '.shell>.tabs .opt, .tasks-head button, .tasks-head select, .tasks-head input',
              ),
            ].filter((e) => e.offsetWidth && !e.closest('#createbox'));
            const R = (e) => e.getBoundingClientRect();
            return {
              over: document.documentElement.scrollWidth > innerWidth,
              out: all.filter((e) => R(e).left < 0 || R(e).right > innerWidth + 1).map((e) => e.id),
              small: all.filter((e) => R(e).height < 36).map((e) => e.id || e.className),
              zoom: all
                .filter((e) => /INPUT|SELECT/.test(e.tagName) && parseFloat(getComputedStyle(e).fontSize) < 16)
                .map((e) => e.id),
              top: Math.round(R(document.querySelector('#items .card.item')).top),
            };
          });
        const fine = (r, name, top) => {
          if (r.over || r.out.length || r.small.length || r.zoom.length || r.top > top) {
            bad.push([name, r]);
          }
        };
        fine(await see(), 'list', 170);
        await p.click('#flt-btn');
        fine(await see(), 'filters', 460);
        await p.select('#flt-type', 'bug');
        await p.click('#flt-btn');
        fine(await see(), 'filtered', 170);
        const dot = await p.run(() => getComputedStyle(document.getElementById('flt-btn'), '::after').width);
        const less = await p.run(cards);
        for (const k of ['set', 'inbox']) {
          await p.click('#tt-' + k);
          const o = await p.run(() => {
            const P = document.getElementById('pane-tasks');
            return P.scrollWidth - P.clientWidth;
          });
          if (o > 1) {
            bad.push([k, o]);
          }
        }
        ok(
          !bad.length && dot === '8px' && less > 0 && less < tasks,
          '71 at ' +
            width +
            ', ' +
            look +
            ': two rows of controls, all on the screen; the filters open under one button, which shows that one is on ' +
            JSON.stringify({ bad, dot, tasks, less }),
        );
      });
    }
  }
  for (const width of [390, 1280, 1440, 1600, 1920]) {
    t('15', { width }, async (p) => {
      await p.until(cards);
      const r = await p.run(() => {
        const h = document.querySelector('.ovr-top h1');
        return {
          title: h.offsetWidth ? h.scrollWidth - h.clientWidth : 0,
          tabsOut: [...document.querySelectorAll('.thead .ltab')]
            .filter((e) => {
              const b = e.getBoundingClientRect();
              return b.width && (b.left < 0 || b.right > innerWidth);
            })
            .map((e) => e.id),
        };
      });
      ok(
        r.title <= 1 && !r.tabsOut.length,
        '15 at ' + width + ': the board title is whole and every tab is on the screen ' + JSON.stringify(r),
      );
    });
  }
  for (const dark of [false, true]) {
    t('16', { dark, data: full }, async (p) => {
      await p.until(cards);
      const low = await p.run(() => {
        const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgb = (s) => {
          c.clearRect(0, 0, 1, 1);
          c.fillStyle = s;
          c.fillRect(0, 0, 1, 1);
          return [...c.getImageData(0, 0, 1, 1).data];
        };
        const lum = (s) => {
          const [r, g, b] = rgb(s).map((v) => {
            v /= 255;
            return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const bg = (e) => {
          while (e && rgb(getComputedStyle(e).backgroundColor)[3] < 250) {
            e = e.parentElement;
          }
          return e ? getComputedStyle(e).backgroundColor : '#fff';
        };
        return [
          ...document.querySelectorAll(
            '#items .card.item:not(.is-done) :is(.key,.pill), .vb-pct, .vb-st, .vchip, #btn-create',
          ),
        ]
          .filter((e) => e.offsetWidth)
          .map((e) => {
            const a = lum(getComputedStyle(e).color);
            const b = lum(bg(e));
            return [e.textContent, +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(1)];
          })
          .filter((x) => x[1] < 4.5);
      });
      ok(
        !low.length,
        '16 ' +
          (dark ? 'dark' : 'light') +
          ': small text on the cards and in the top line is readable (4.5:1) ' +
          JSON.stringify(low.slice(0, 6)),
      );
    });
  }
  t('43', {}, async (p) => {
    await p.until(cards);
    const n = () => p.run(() => document.querySelectorAll('#items .card.item select').length);
    const c = '#items .card.item';
    const none = await n();
    await p.click(c + ' summary');
    const one = await n();
    await p.click(c + ' .title-row');
    await p.click(c + ' .title-row');
    const again2 = await n();
    const s = await p.run((c2) => {
      const e = document.querySelector(c2);
      const h = (x) => Math.round(x.getBoundingClientRect().height);
      const d = e.querySelector('details');
      return {
        open: d.open,
        title: h(e.querySelector('.title-row')),
        out: Math.round(d.getBoundingClientRect().bottom - e.getBoundingClientRect().bottom),
      };
    }, c);
    ok(
      none === 0 && one === 5 && again2 === 5 && s.open,
      '43 the fields of a card are made once, when it opens ' + JSON.stringify({ none, one, again: again2 }),
    );
    ok(
      s.title < 80 && s.out <= 0,
      '43 an open card has no empty room under its title and holds all its details ' + JSON.stringify(s),
    );
  });
  const row = {
    ...data,
    items: Object.fromEntries(
      ['k1', 'k2', 'k3'].map((k, i) => [k, { ...data.items.s1, num: i + 1, title: k, status: 'new' }]),
    ),
  };
  t('52', { data: row }, async (p) => {
    await before(p, fakeSortable);
    await p.until(cards);
    const a = await order(p, 'todo');
    await drag(p, 'k3', 'todo', 1);
    await sleep(400);
    const up = await order(p, 'todo');
    const quiet = (await p.run(writes, 'set', 'log')).length;
    await drag(p, 'k3', 'doing', 0);
    await sleep(400);
    const there = [await order(p, 'doing'), await val(p, 'items', 'k3', 'status')];
    await drag(p, 'k3', 'todo', 0);
    await sleep(400);
    const back = [await order(p, 'todo'), await val(p, 'items', 'k3', 'status')];
    const l = (await p.run(writes, 'set', 'log')).map((w) => w[3].action);
    await again(p);
    await p.until(cards);
    ok(
      a.join() === 'k1,k2,k3' && up.join() === 'k1,k3,k2' && !quiet,
      '52 dragging inside a column changes the order only, without a log entry ' + JSON.stringify({ a, up, quiet }),
    );
    ok(
      there[0].join() === 'k3' &&
        there[1] === 'doing' &&
        back[0].join() === 'k3,k1,k2' &&
        back[1] === 'new' &&
        l.join() === [T['action.moved'], T['action.moved']].join(),
      '52 dragging to another column and back changes the status, the place and the log ' +
        JSON.stringify({ there, back, l }),
    );
  });
  t('132', { data: row, canWrite: false, owner: false }, async (p) => {
    await before(p, fakeSortable);
    await p.until(cards);
    await sleep(300);
    await drag(p, 'k3', 'doing', 0);
    await sleep(400);
    ok(
      (await order(p, 'todo')).length === 3 &&
        (await toastText(p)) === T['msg.no_connection'] &&
        (await p.run(() => !window.__m.writes.length)),
      '132 without edit access a dragged card goes back to its place, with a message',
    );
  });
  t(
    '56',
    { data: { ...data, items: { ...data.items, s4: { ...data.items.s4, answer: 'A long answer. '.repeat(40) } } } },
    async (p) => {
      await p.until(cards);
      await p.click('#items [data-id="s4"] summary');
      const h = () =>
        p.run(() => {
          const e = document.querySelector('#items [data-id="s4"] .answer');
          return e.scrollHeight - e.clientHeight;
        });
      const cut = await h();
      await p.click('#items [data-id="s4"]>button.link');
      const whole = await h();
      await p.click(
        '#items .is-open .acts button',
        await p.run(
          (s) => [...document.querySelectorAll('#items .is-open .acts button')].findIndex((b) => b.textContent === s),
          T['card.archive'],
        ),
      );
      await p.click('.cf-dlg button', 1);
      const stays = await p.run(
        () => !!document.querySelector('#items [data-id="s4"] details[open]') && !document.querySelector('.cf-dlg'),
      );
      ok(
        cut > 0 && whole <= 1 && stays,
        '56 in columns too, an open card shows a long answer whole, and saying no to a question about the card leaves it open ' +
          JSON.stringify({ cut, whole, stays }),
      );
    },
  );
  for (const width of [1280, 390]) {
    t(
      '61',
      {
        width,
        data: { ...data, items: { ...data.items, s1: { ...data.items.s1, title: 'A long title '.repeat(12) } } },
      },
      async (p) => {
        await p.until(cards);
        const r = await p.run(() => {
          const c = document.querySelector('#items [data-id="s1"]');
          const q = (s) => c.querySelector('.title-row ' + s).getBoundingClientRect();
          const row3 = c.querySelector('.title-row').getBoundingClientRect();
          const t5 = q('h3');
          const top = [q('.key'), q('.pill'), q('.pill[class*=st-]'), q('.fl-open')];
          return {
            lost: Math.round(row3.width - t5.width),
            under: top.every((x) => x.bottom - 4 <= t5.top + 1),
            apart: top.every((x, i) => top.every((y, j) => i === j || x.right <= y.left + 1 || y.right <= x.left + 1)),
            // on one line, or on the two that "sky" gives a title in the columns
            cut:
              c.querySelector('h3').scrollWidth > c.querySelector('h3').clientWidth ||
              c.querySelector('h3').scrollHeight > c.querySelector('h3').clientHeight,
          };
        });
        ok(
          !r.lost && r.under && r.apart && r.cut,
          '61 at ' + width + ': the title of a card has the whole line under its key and status ' + JSON.stringify(r),
        );
      },
    );
  }
  // the look "sky": words on what is behind them, light and dark. 4.5:1, large words 3:1, the edges of controls 3:1
  const contrasts = () => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = (colour) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = colour;
      canvas.fillRect(0, 0, 1, 1);
      return canvas.getImageData(0, 0, 1, 1).data;
    };
    const over = (top, under) => [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * (255 - top[3])) / 255);
    const behind = (e) => {
      const layers = [];
      for (let n = e; n; n = n.parentElement) {
        const c = rgba(getComputedStyle(n).backgroundColor);
        if (c[3]) {
          layers.unshift(c);
        }
        if (c[3] === 255) {
          break;
        }
      }
      // what reaches the page itself lies on the sky: its middle colour
      const sky = rgba(getComputedStyle(document.documentElement).getPropertyValue('--app-bg'));
      return layers.reduce((under, layer) => over(layer, under), [sky[0], sky[1], sky[2]]);
    };
    const light = (c) => {
      const [r, g, b] = [0, 1, 2].map((i) => {
        const v = c[i] / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (one, two) => {
      const [hi, lo] = [light(one), light(two)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const bad = [];
    const name = (e) => e.tagName + (e.id ? '#' + e.id : '') + '.' + [...e.classList].join('.');
    for (const e of document.querySelectorAll('body *')) {
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const field = /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) && !/checkbox|radio|file/.test(e.type);
      if ((!own && !field) || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
        continue;
      }
      const box = e.getBoundingClientRect();
      if (box.width < 2 || box.height < 2 || e.closest('[disabled], [aria-disabled="true"], .sr, option')) {
        continue;
      }
      const style = getComputedStyle(e);
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 700);
      const ground = behind(e);
      const got = ratio(over(rgba(style.color), ground), ground);
      if (got < (large ? 3 : 4.5)) {
        bad.push(name(e) + ' ' + got.toFixed(2));
      }
    }
    for (const e of document.querySelectorAll('.fdd, .verbar:not(.vcard .verbar), #pp-btn, #q, #tt-set, #view')) {
      if (!e.checkVisibility()) {
        continue;
      }
      const ground = behind(e.parentElement);
      const got = ratio(over(rgba(getComputedStyle(e).borderTopColor), ground), ground);
      if (got < 3) {
        bad.push('edge ' + name(e) + ' ' + got.toFixed(2));
      }
    }
    return [...new Set(bad)];
  };
  for (const dark of [false, true]) {
    for (const width of [1440, 390]) {
      t('251', { width, dark, data: full }, async (p) => {
        await p.until(cards);
        const bad = {};
        const see = async (where) => {
          await sleep(350);
          const found = await p.run(contrasts);
          if (found.length) {
            bad[where] = found;
          }
        };
        const press = (s) => p.run((s2) => document.querySelector(s2)?.click(), s);
        await see('tasks');
        await press('#view button:not([aria-pressed="true"])');
        await see('the other view');
        await press('#items .card.item summary');
        await see('an open card');
        for (const tab of ['inbox', 'vers', 'log', 'tools', 'diag', 'set']) {
          await press('#tt-' + tab);
          await see(tab);
        }
        await press('#set-done');
        await press('#tt-items');
        await press('#btn-create');
        await see('a new task');
        await press('#f-cancel');
        if (width > 1180) {
          await press('#relpanel .vb-pick');
          await see('menu of versions');
          await press('#relpanel .mgr-btn');
          await see('managing');
          await press('#pp-btn');
        } else {
          await press('#tab-side');
          await see('page of versions');
          await press('#relpanel .vcard .mgr-btn');
          await see('managing');
          await press('#pp-row');
        }
        await see('menu of projects');
        await press('#pp-menu .add');
        await see('form of a project');
        ok(
          !Object.keys(bad).length,
          '251 sky, ' +
            (dark ? 'dark' : 'light') +
            ' at ' +
            width +
            ': words and edges are readable ' +
            JSON.stringify(bad),
        );
      });
    }
  }
};
