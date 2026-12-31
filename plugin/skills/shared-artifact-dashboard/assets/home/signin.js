// Signing in with a code by email, for a home that has a sender (home.py mailer). A person whose email the owner wrote
// down gets 6 digits and, with them, the same key and cookie that a join link gives. No password, and no link to lose
/* global sha256, codePage, signInPage, confirmPage, URLSearchParams */
// core.js calls signin and emailOf: the modules of a home are one program once built

const EMAIL_CODE_MS = 600000;
const EMAIL_CODE_TRIES = 5;
const EMAIL_GAP_MS = 60000;
const EMAILS_AN_HOUR = 5;
const EMAILS_A_DAY = 90; // all addresses together: a free Gmail account sends to 100 a day

const emailOf = (value) => {
  const email = String(value || '')
    .trim()
    .toLowerCase();
  return email.length <= 200 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(email) ? email : '';
};

function sixDigits() {
  const n = new Uint32Array(1);
  do {
    crypto.getRandomValues(n);
  } while (n[0] >= 4294000000); // above the last whole million, so that every code is as likely
  return String(n[0] % 1000000).padStart(6, '0');
}

async function sendCode(home, email, address) {
  const row = home.get('select person from emails where email=?', email);
  if (!row || !home.who(row.person) || !home.env.MAILER) {
    return;
  }
  const now = Date.now();
  home.sql.exec('delete from sends where at<?', now - 86400000);
  const count = (where, ...a) => home.get('select count(*) n from sends where ' + where, ...a).n;
  if (
    count('email=? and at>?', email, now - EMAIL_GAP_MS) ||
    count('email=? and at>?', email, now - 3600000) >= EMAILS_AN_HOUR ||
    count('1=1') >= EMAILS_A_DAY
  ) {
    return;
  }
  home.sql.exec('insert into sends values(?,?)', email, now);
  const code = sixDigits();
  home.sql.exec('insert or replace into codes values(?,?,?,0)', email, await sha256(email + ':' + code), now);
  // not waited for: an address that is known and one that is not are answered in the same time
  const link = address + '/signin?' + new URLSearchParams({ email, code });
  home.ctx.waitUntil(home.mail(email, code, link));
}

// the person of this email and code, or null; a code works once and takes only a few tries
async function checkCode(home, email, code) {
  const row = home.get('select hash,made,tries from codes where email=?', email);
  if (!row || row.made < Date.now() - EMAIL_CODE_MS || row.tries >= EMAIL_CODE_TRIES) {
    return null;
  }
  home.sql.exec('update codes set tries=tries+1 where email=?', email);
  if (row.hash !== (await sha256(email + ':' + code))) {
    return null;
  }
  home.sql.exec('delete from codes where email=?', email);
  const person = home.get('select person from emails where email=?', email);
  return person && home.who(person.person);
}

async function signin(home, request, address) {
  if (!home.env.MAILER || request.method !== 'POST') {
    const asked = new URL(request.url).searchParams;
    const email = emailOf(asked.get('email'));
    const code = String(asked.get('code') || '');
    return home.env.MAILER && email && /^\d{6}$/.test(code) ? confirmPage(email, code) : signInPage(!!home.env.MAILER);
  }
  const form = await request.formData();
  const email = emailOf(form.get('email'));
  const code = String(form.get('code') || '').trim();
  if (!email) {
    return signInPage(true);
  }
  if (!code) {
    await sendCode(home, email, address);
    return codePage(email, false);
  }
  const me = await checkCode(home, email, code);
  return me ? home.signedIn(await home.newKey(me.id), address) : codePage(email, true);
}
