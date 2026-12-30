// Times and dates, as they are stored and as they are shown.
function nowIso() {
  return new Date().toISOString();
}
function formatTime(iso) {
  if (!iso) {
    return '';
  }
  var date = new Date(iso);
  if (isNaN(date)) {
    return '';
  }
  return T('format.time', {
    d: twoDigits(date.getDate()),
    m: twoDigits(date.getMonth() + 1),
    y: date.getFullYear(),
    yy: twoDigits(date.getFullYear() % 100),
    h: twoDigits(date.getHours()),
    min: twoDigits(date.getMinutes()),
  });
}
function twoDigits(number) {
  return String(number).padStart(2, '0');
}
function formatDate(ymd) {
  if (!ymd) {
    return '';
  }
  var parts = String(ymd).split('-');
  return parts.length === 3 ? T('format.date', { d: parts[2], m: parts[1], y: parts[0], yy: parts[0].slice(2) }) : ymd;
}
function today() {
  var date = new Date();
  return date.getFullYear() + '-' + twoDigits(date.getMonth() + 1) + '-' + twoDigits(date.getDate());
}
