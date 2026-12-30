/* Times and dates, as they are stored and as they are shown. */
function nowIso() {
  return new Date().toISOString();
}
function formatTime(iso) {
  if (!iso) {
    return '';
  }
  var d = new Date(iso);
  if (isNaN(d)) {
    return '';
  }
  return T('format.time', {
    d: twoDigits(d.getDate()),
    m: twoDigits(d.getMonth() + 1),
    y: d.getFullYear(),
    yy: twoDigits(d.getFullYear() % 100),
    h: twoDigits(d.getHours()),
    min: twoDigits(d.getMinutes()),
  });
}
function twoDigits(n) {
  return String(n).padStart(2, '0');
}
function formatDate(ymd) {
  if (!ymd) {
    return '';
  }
  var p = String(ymd).split('-');
  return p.length === 3 ? T('format.date', { d: p[2], m: p[1], y: p[0], yy: p[0].slice(2) }) : ymd;
}
function today() {
  var d = new Date();
  return d.getFullYear() + '-' + twoDigits(d.getMonth() + 1) + '-' + twoDigits(d.getDate());
}
