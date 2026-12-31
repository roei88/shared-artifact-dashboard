// Board tests: what stays on the device, what people without access see, and data that tries to run or to lead away.

module.exports = (t, tools) => {
  const { LS, T, again, before, cards, data, lang, many, ok, openCard, sleep } = tools;
  t('11', { canWrite: false, owner: false }, async (p) => {
    await p.until(cards);
    await sleep(300);
    await p
      .click('#btn-create')
      .then(() => p.type('#f-title', 'x'))
      .then(() => p.click('#f-submit'))
      .catch(() => {});
    await sleep(500);
    ok(await p.run(() => window.__m.writes.length === 0), '11 a view-only person writes nothing');
  });
  t('12', { noDb: true }, async (p) => {
    await sleep(300);
    ok(
      await p.run((s) => document.body.innerText.includes(s), T['load.no_access']),
      '12 without database access the page says so',
    );
    const box = () => p.run(() => [...document.querySelectorAll('.cf-dlg')].map((d) => d.innerText).join('|'));
    ok((await box()).includes(T['guest.title']), '12 and a message says why and what to do');
    await p.click('.cf-dlg button');
    ok(!(await box()) && !p.errors.length, '12 the message closes with its one button');
  });
  t('226', {}, async (p) => {
    await p.until(cards);
    const box = () => p.run(() => [...document.querySelectorAll('.cf-dlg')].map((d) => d.innerText).join('|'));
    ok(!(await box()), '226 a board that loads shows no message');
    await p.click('#tt-set');
    await p.click('#set-share');
    ok((await box()).includes(T['share.text']), '226 "Share this board" says who sees what');
    await p.click('.cf-dlg button');
    await p.click('#tt-tools');
    await p.click('#copy-agent');
    const url = await p.run(() => document.body.innerText);
    ok(
      (await box()).includes(T['share.no_url_title']) || /https:/.test(url),
      '226 copying for an agent with no link of the board says so',
    );
  });
  // text in the database is written by people: a value of a wrong form must stay text in the PDF too
  const evil = many(600);
  evil.items.s1 = {
    ...evil.items.s1,
    title: '<img src=x>',
    desc: '<b>bold</b>',
    sev: '"><img src=x onerror="window.__ran=1">',
  };
  t('58', { data: evil }, async (p) => {
    await before(p, () => {
      window.html2canvas = async (host, o) => {
        window.__xp = {
          tall: host.offsetHeight,
          scale: o.scale,
          foreign: host.querySelectorAll('img,b b,.xp-d b,script').length,
          text: host.textContent.includes('<img src=x>'),
        };
        const c = document.createElement('canvas');
        c.width = c.height = 10;
        return c;
      };
      window.jspdf = {
        jsPDF: function () {
          this.internal = { pageSize: { getWidth: () => 595, getHeight: () => 842 } };
          this.addImage = this.addPage = () => {};
          this.output = () => new ArrayBuffer(1);
        },
      };
    });
    await p.until(cards);
    await p.click('#tt-tools');
    await p.click('#xp-pdf');
    const r = (await p.until(() => window.__xp)) || {};
    await sleep(300);
    const ran = await p.run(() => !!window.__ran);
    ok(
      r.text && !r.foreign && !ran,
      '58 PDF: what people wrote stays text and is never run ' + JSON.stringify({ ...r, ran }),
    );
    ok(
      r.tall * r.scale <= 65535 && r.tall * 2 > 65535,
      '58 PDF of a long board: the picture stays under the 65,535 pixels a browser can draw, or it would be blank ' +
        JSON.stringify([r.tall, r.scale]),
    );
  });
  // ---- where the board's data may go: nothing written by people may make the page load, open or run something elsewhere ----
  const far = {
    ...data,
    projects: {
      ...(data.projects || {}),
      px: { name: 'Far', symbol: 'FAR', icon: 'http://127.0.0.1:9/track.png', createdAt: '2026-01-01T00:00:00.000Z' },
    },
    items: {
      ...data.items,
      s1: {
        ...data.items.s1,
        branch: '../../../someone/else',
        files: [{ id: '../../track', name: 'a.png', type: 'image/png' }],
      },
    },
  };
  t('62', { data: far }, async (p) => {
    await p.until(cards);
    await openCard(p, 'e-note-s1');
    await p.click('#pp-btn');
    await sleep(200);
    const r = await p.run(() => ({
      img: [...document.querySelectorAll('img')]
        .map((i) => i.getAttribute('src') || '')
        .filter((s) => /^https?:|\.\./.test(s)),
      link: [...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => /someone\/else/.test(h)),
    }));
    ok(
      !r.img.length && !r.link.length,
      '62 a picture address, file id or branch name in the data never leads outside the board ' + JSON.stringify(r),
    );
  });
  t('63', {}, async (p) => {
    await before(p, () => {
      window.__s = [];
      const add = Node.prototype.appendChild;
      Node.prototype.appendChild = function (n) {
        if (n && n.tagName === 'SCRIPT' && n.src) {
          window.__s.push([n.src, n.integrity, n.crossOrigin]);
          setTimeout(() => n.onerror && n.onerror(), 0);
          return n;
        }
        return add.call(this, n);
      };
    });
    await p.until(cards);
    await p.click('#tt-tools');
    await p.click('#xp-pdf');
    const s = (await p.until(() => window.__s.length && window.__s)) || [];
    ok(
      s.length && s.every((x) => /^sha512-.{86}==$/.test(x[1]) && x[2] === 'anonymous'),
      '63 a library from the internet runs only if it is the exact file that was checked ' + JSON.stringify(s),
    );
  });
  t('64', {}, async (p) => {
    const kept = () =>
      Object.keys(localStorage).filter((k) => /_(cache1|drafts)$/.test(k) && localStorage.getItem(k) !== '{}').length;
    await p.until(cards);
    const had = await p.until(kept, [], 6000);
    await p.click('#tt-set');
    await p.click('#keep-on');
    const gone = await p.run(kept);
    await p.run(() => window.__m.emit('items'));
    await sleep(3600);
    const later = await p.run(kept);
    await again(p);
    await p.until(cards);
    await sleep(3600);
    const after = await p.run(kept);
    ok(
      had && gone === 0 && later === 0 && after === 0,
      '64 "keep a copy in this browser" turned off: the copy goes at once and does not come back, also after a reload ' +
        JSON.stringify([had, gone, later, after]),
    );
  });
  t('65', {}, async (p) => {
    await p.until(cards);
    await p.until(() => Object.keys(localStorage).some((k) => /_cache1$/.test(k)), [], 6000);
    await p.run(() => {
      const k = Object.keys(localStorage).find((k2) => /_cache1$/.test(k2));
      const c = JSON.parse(localStorage.getItem(k));
      c.at = '2020-01-01T00:00:00.000Z';
      localStorage.setItem(k, JSON.stringify(c));
      window.__old = k;
    });
    await before(p, () => {
      const k = Object.keys(localStorage).find((k3) => /_cache1$/.test(k3));
      window.__was = k;
      window.claude = undefined;
      Object.defineProperty(window, 'claude', { value: undefined });
    });
    await sleep(800);
    const r = await p.run(() => ({
      n: document.querySelectorAll('#items .card.item').length,
      left: Object.keys(localStorage).some((k) => /_cache1$/.test(k)),
    }));
    ok(
      r.n === 0 && !r.left,
      '65 a copy in the browser that is older than two weeks is not shown and is removed ' + JSON.stringify(r),
    );
  });
  t('223', {}, async (p) => {
    // whatever stops an upload, a card says which file and why
    await before(p, () => {
      const use = window.claude.use;
      window.claude.use = async (k) =>
        k === 'assets'
          ? {
              list: async () => ({ assets: [] }),
              upload: async () => {
                throw Object.assign(new Error('x'), { code: window.__code });
              },
            }
          : use(k);
    });
    await p.until(cards);
    await p.click('#items .card.item summary');
    const cases = {
      too_large: T['files.why_big'].replace('{size}', '2.0'),
      permission_denied: T['files.no_permission'],
      signed_out: T['files.no_permission'],
      unavailable: T['files.why_offline'],
      quota_exceeded: T['files.why_limit'],
      resting: T['files.why_limit'],
      unsupported_type: T['files.not_accepted'],
      odd_thing: T['files.why_code'].replace('{why}', 'odd_thing'),
    };
    const wrong = [];
    for (const [code, why] of Object.entries(cases)) {
      const said = await p.run(async (c) => {
        window.__code = c;
        const toastBox = () => document.getElementById('toast');
        if (toastBox()) {
          toastBox().textContent = '';
        }
        const input = document.querySelector('#items .card.item input[type=file]');
        const d = new DataTransfer();
        d.items.add(new File([new Uint8Array(2e6)], 'big.txt', { type: 'text/plain' }));
        input.files = d.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        for (let i = 0; i < 40 && !(toastBox() && toastBox().textContent); i++) {
          await new Promise((f) => setTimeout(f, 50));
        }
        return (toastBox() || {}).textContent || '';
      }, code);
      if (!said.includes('big.txt') || !said.includes(why)) {
        wrong.push([code, said]);
      }
    }
    ok(!wrong.length, '223 an upload that is stopped says which file and why ' + JSON.stringify(wrong));
  });
  t('66', {}, async (p) => {
    await before(p, () => {
      window.__up = [];
      const use = window.claude.use;
      window.claude.use = async (k) =>
        k === 'assets'
          ? {
              list: async () => ({ assets: [] }),
              upload: async (b, o) => {
                window.__up.push({ size: b.size, type: o.type, secret: /GPS-SECRET/.test(await b.text()) });
                return { id: 'a'.repeat(32), contentType: o.type };
              },
            }
          : use(k);
    });
    await p.until(cards);
    const r = await p.run(async () => {
      const c = document.createElement('canvas');
      c.width = 40;
      c.height = 20;
      const b = await new Promise((f) => c.toBlob(f, 'image/jpeg'));
      const a = new Uint8Array(await b.arrayBuffer());
      const tag = new TextEncoder().encode('Exif\0\0GPS-SECRET');
      const f = new File([a.slice(0, 2), new Uint8Array([255, 225, 0, tag.length + 2]), tag, a.slice(2)], 'IMG_1.jpg', {
        type: 'image/jpeg',
      });
      const d = new DataTransfer();
      d.items.add(f);
      const i = document.getElementById('f-files');
      document.getElementById('btn-create').click();
      i.files = d.files;
      i.dispatchEvent(new Event('change', { bubbles: true }));
      return /GPS-SECRET/.test(await f.text());
    });
    await p.type('#f-title', 'with a photo');
    await p.click('#f-submit');
    const u = (await p.until(() => window.__up && window.__up[0])) || {};
    ok(
      r && u.size > 100 && u.type === 'image/jpeg' && !u.secret,
      '66 a photo is uploaded without the place and device details hidden in it ' + JSON.stringify(u),
    );
  });
  t('123', {}, async (p) => {
    // another site can name the window before it opens the board
    await p.until(cards);
    const far2 = lang === 'he' ? 'en' : 'he';
    const evil2 =
      'board:' +
      JSON.stringify({
        lang: far2,
        name: 'done',
        keep: {
          [LS]: JSON.stringify({
            items: {
              evil: {
                t: 0,
                n: 1,
                s: {},
                b: {},
                d: { title: 'written by another site', num: 99, type: 'task', status: 'new', sev: 3, owner: 'none' },
              },
            },
          }),
          another_sites_key: 'x',
        },
      });
    await before(
      p,
      (v) => {
        if (window.name !== 'done') {
          window.name = v;
        }
      },
      evil2,
    );
    await p.until(cards);
    await sleep(35000);
    const r = await p.run(() => ({
      written: !!window.__m.store.items.evil,
      key: localStorage.getItem('another_sites_key'),
      lang: document.documentElement.lang,
    }));
    await again(p);
    await p.until(cards);
    await sleep(3000);
    const lang2 = await p.run(() => document.documentElement.lang);
    ok(
      !r.written && r.key === null && r.lang === lang && lang2 === lang,
      '123 nothing that another site put in the name of the window reaches the board ' +
        JSON.stringify({ ...r, lang2 }),
    );
  });
  t('209', {}, async (p) => {
    await p.until(cards);
    await before(p, () => {
      const use = window.claude.use;
      window.__gone = [];
      window.claude.use = async (k) =>
        k !== 'assets'
          ? use(k)
          : {
              upload: async () => ({ id: 'f'.repeat(32), contentType: 'text/plain' }),
              delete: async (id) => {
                if (window.__refuse) {
                  throw { code: 'store_unavailable' };
                }
                window.__gone.push([id, window.__m.store.items.s1.d.files.map((f) => f.name).join()]);
                return { deleted: true };
              },
            };
    });
    await p.until(cards);
    const one = { id: 'a'.repeat(32), name: 'one.txt', type: 'text/plain' };
    const two = { id: 'b'.repeat(32), name: 'two.txt', type: 'text/plain' };
    const both = { id: 'c'.repeat(32), name: 'both.txt', type: 'text/plain' };
    await p.run(
      (a, b) => {
        return window.claude.use('db').then(async (d) => {
          await d.collection('items').doc('s1').update({ files: a });
          await d.collection('items').doc('s2').update({ files: b });
        });
      },
      [one, two, both],
      [both],
    );
    await p.until(() => document.querySelector('#items [data-id="s1"] .fdel'), [], 8000);
    await p.click('#items [data-id="s1"] .fl-open'); // the files of a card stand in the task window
    const files = () => p.run(() => window.__m.store.items.s1.d.files.map((f) => f.name).join());
    const press = async (name, yes) => {
      const at = await p.run(
        (n) => [...document.querySelectorAll('#fl-back .fdel')].findIndex((b) => b.title.includes(n)),
        name,
      );
      await p.click('#fl-back .fdel', at);
      await p.click(yes ? '.cf-dlg button.danger' : '.cf-dlg button:not(.danger)');
      await sleep(700);
    };
    await press('one.txt', false);
    const no = { files: await files(), gone: await p.run(() => window.__gone.length) };
    await press('one.txt', true);
    const yes = { files: await files(), gone: await p.run(() => window.__gone) };
    await press('both.txt', true);
    const shared = { files: await files(), gone: await p.run(() => window.__gone.length) };
    await p.run(() => (window.__refuse = true));
    await press('two.txt', true);
    const failed = await files();
    ok(
      no.files === 'one.txt,two.txt,both.txt' &&
        no.gone === 0 &&
        yes.files === 'two.txt,both.txt' &&
        yes.gone.length === 1 &&
        yes.gone[0][0] === one.id &&
        yes.gone[0][1] === 'two.txt,both.txt' &&
        shared.files === 'two.txt' &&
        shared.gone === 1 &&
        failed === 'two.txt',
      '209 a file is deleted only after a yes, first off its task; one that another task names stays stored; a refusal brings it back ' +
        JSON.stringify({ no, yes, shared, failed }),
    );
  });
  t('125', {}, async (p) => {
    await p.until(cards);
    // a place for files that refuses a .mov, and fails once for a passing reason on shot.pdf
    await before(p, () => {
      const use = window.claude.use;
      window.__up = [];
      window.claude.use = async (k) =>
        k !== 'assets'
          ? use(k)
          : {
              upload: async (b, o) => {
                window.__up.push(o.type);
                if (/quicktime/.test(o.type)) {
                  throw { code: 'unsupported_type' };
                }
                if (/pdf/.test(o.type) && !window.__once) {
                  window.__once = 1;
                  throw { code: 'store_unavailable' };
                }
                return { id: String(window.__up.length).repeat(32), contentType: o.type };
              },
            };
    });
    await p.until(cards);
    await p.click('#btn-create');
    await p.type('#f-title', 'with files');
    await p.run(() => {
      const dt = new DataTransfer();
      [
        ['good.txt', 'text/plain'],
        ['clip.mov', 'video/quicktime'],
        ['shot.pdf', 'application/pdf'],
      ].forEach(([n, type]) => dt.items.add(new File(['x'], n, { type })));
      const i = document.getElementById('f-files');
      i.files = dt.files;
      i.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await p.click('#f-submit');
    await sleep(800);
    const first = await p.run(() => ({
      open: !document.getElementById('createbox').hidden,
      title: document.getElementById('f-title').value,
      said: document.getElementById('f-result').textContent,
      made: window.__m.writes.filter((w) => w[0] === 'set' && w[1] === 'items').length,
    }));
    await p.click('#f-submit');
    await p.until(() => window.__m.writes.some((w) => w[0] === 'set' && w[1] === 'items'));
    await sleep(800);
    const r = await p.run(() => ({
      made: window.__m.writes
        .filter((w) => w[0] === 'set' && w[1] === 'items')
        .map((w) => w[3].files.map((f) => f.name)),
      sent: window.__up,
      said: document.getElementById('f-result').textContent,
    }));
    ok(
      first.open &&
        first.title === 'with files' &&
        first.made === 0 &&
        first.said.includes('clip.mov') &&
        first.said.includes('mp4') &&
        first.said.includes('shot.pdf') &&
        JSON.stringify(r.made) === '[["good.txt","shot.pdf"]]' &&
        r.sent.filter((x) => x === 'text/plain').length === 1 &&
        r.said.includes('clip.mov'),
      '125 a file that is refused keeps the form open with the reason; "Save" again makes one task without it, names it, and sends nothing twice ' +
        JSON.stringify({ first, r }),
    );
  });
};
