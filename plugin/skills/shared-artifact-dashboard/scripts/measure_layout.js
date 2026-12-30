// Row lines, gaps, clipped controls and screenshots of a built board, per width.
//   node measure_layout.js <built.html> [--widths 1280,1440,1600,1920,390] [--shots out/prefix] [--dark]
//        [--row "filters=#fbar>.glbl|#fbar .fdd"] [--clip "#relpanel .verbar"] [--data <folder>]
const path = require('path');
const { launch, loadData, sleep } = require('./board_browser.js');
const args = process.argv.slice(2);
const built = args[0];
const opt = (k, d) => {
  const out = args.flatMap((a, i) => (a === k ? [args[i + 1]] : []));
  return out.length ? out : d;
};
const rows = opt('--row', [
  'top=.ovr-top h1|#vline|#relpanel .verbar|#projpick|#topacts',
  'filters=#fbar>.glbl|#fbar .fdd',
]).map((r) => {
  const i = r.indexOf('=');
  return { n: r.slice(0, i), sels: r.slice(i + 1).split('|') };
});
const clip = opt('--clip', ['#relpanel .verbar']);
const widths = opt('--widths', ['1280,1440,1600,1920,390'])[0].split(',').map(Number);
const shots = opt('--shots', [''])[0];

(async () => {
  const b = await launch(built, loadData(opt('--data', [path.join(__dirname, '../assets/sample-data')])[0]));
  for (const width of widths) {
    for (const dark of args.includes('--dark') ? [false, true] : [false]) {
      const p = await b.open({ width, dark });
      await sleep(500);
      const r = await p.run(
        (wanted, area) => {
          const out = {};
          const cy = (x) => Math.round((x.top + x.bottom) / 2);
          wanted.forEach(({ n, sels }) => {
            const rs = sels
              .flatMap((s) => [...document.querySelectorAll(s)])
              .filter((e) => e.offsetWidth)
              .map((e) => e.getBoundingClientRect())
              .sort((first, second) => second.right - first.right); // visual order, right to left
            const lines = [...new Set(rs.map(cy))];
            out[n] = {
              lines: lines.length,
              gaps: lines
                .map((l) => rs.filter((x) => cy(x) === l))
                .map((l) => l.slice(1).map((x, i) => Math.round(l[i].left - x.right))),
            };
          });
          out.overflow = document.documentElement.scrollWidth > innerWidth;
          out.clipped = area.filter((s) => {
            const e = document.querySelector(s);
            return e && e.scrollWidth > e.clientWidth + 1;
          });
          out.squeezed = [...document.querySelectorAll('select')]
            .filter((s) => s.offsetWidth && s.scrollWidth > s.clientWidth + 1)
            .map((s) => s.id || s.name);
          return out;
        },
        rows,
        clip,
      );
      const mode = dark ? 'dark' : 'light';
      console.log(width, mode, JSON.stringify(r));
      if (shots) {
        await p.shot(`${shots}-${width}-${mode}.png`);
      }
      await p.close();
    }
  }
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
