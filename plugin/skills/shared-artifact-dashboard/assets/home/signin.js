// Signing in with a code by email, for a home that has a sender (home.py mailer). A person whose email the owner wrote
// down gets 6 digits and, with them, the same key and cookie that a join link gives. No password, and no link to lose
/* global sha256, random, codePage, signInPage, confirmPage, Refusal */
// core.js calls signin and emailOf: the modules of a home are one program once built

const EMAIL_CODE_MS = 600000;
const EMAIL_CODE_TRIES = 5; // for one code
const EMAIL_FAILS_A_DAY = 15; // over all codes of one address: then only the link of a mail signs in
const EMAIL_GAP_MS = 60000;
const EMAILS_AN_HOUR = 5;
const EMAILS_AN_ADDRESS_A_DAY = 10;
const EMAILS_A_CALLER_A_DAY = 20; // where the platform says who asks (CF-Connecting-IP)
const EMAILS_A_CALLER_AN_ADDRESS_A_DAY = 4; // so that one stranger does not use up the day of a person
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

function mayAsk(home, email, caller) {
  const now = Date.now();
  home.sql.exec('delete from sends where at<?', now - 86400000);
  const count = (where, ...a) => home.get('select count(*) n from sends where ' + where, ...a).n;
  if (count("email not like 'caller:%' and email not like 'pair:%'") >= EMAILS_A_DAY) {
    console.log('sign-in: the daily limit of mails is reached');
    return false;
  }
  return !(
    count('email=? and at>?', email, now - EMAIL_GAP_MS) ||
    count('email=? and at>?', email, now - 3600000) >= EMAILS_AN_HOUR ||
    count('email=?', email) >= EMAILS_AN_ADDRESS_A_DAY ||
    (caller && count('email=?', 'caller:' + caller) >= EMAILS_A_CALLER_A_DAY) ||
    (caller && count('email=?', 'pair:' + caller + ' ' + email) >= EMAILS_A_CALLER_AN_ADDRESS_A_DAY)
  );
}

async function sendCode(home, email, caller, address) {
  const row = home.get('select person from emails where email=?', email);
  if (!row || !home.who(row.person) || !home.env.MAILER || !mayAsk(home, email, caller)) {
    return;
  }
  const now = Date.now();
  home.sql.exec('insert into sends values(?,?)', email, now);
  if (caller) {
    home.sql.exec('insert into sends values(?,?)', 'caller:' + caller, now);
    home.sql.exec('insert into sends values(?,?)', 'pair:' + caller + ' ' + email, now);
  }
  const code = sixDigits();
  const token = random(24);
  home.sql.exec('insert or replace into codes values(?,?,?,0)', email, await sha256(email + ':' + code), now);
  // the link of the mail has a secret of its own: wrong guesses at the digits do not end it
  home.sql.exec('delete from links where made<? or email=?', now - EMAIL_CODE_MS, email);
  home.sql.exec('insert into links values(?,?,?)', await sha256(token), email, now);
  await home.mail(email, code, address + '/signin?t=' + token);
}

function personOfEmail(home, email) {
  home.sql.exec('delete from codes where email=?', email);
  home.sql.exec('delete from links where email=?', email);
  home.sql.exec('delete from fails where email=?', email);
  const person = home.get('select person from emails where email=?', email);
  return person && home.who(person.person);
}

// the person of this email and code, or null; a code works once and takes only a few tries
async function checkCode(home, email, code) {
  const row = home.get('select hash,made,tries from codes where email=?', email);
  home.sql.exec('delete from fails where at<?', Date.now() - 86400000);
  const failed = home.get('select count(*) n from fails where email=?', email).n;
  if (!row || row.made < Date.now() - EMAIL_CODE_MS || row.tries >= EMAIL_CODE_TRIES || failed >= EMAIL_FAILS_A_DAY) {
    return null;
  }
  home.sql.exec('update codes set tries=tries+1 where email=?', email);
  if (row.hash !== (await sha256(email + ':' + code))) {
    home.sql.exec('insert into fails values(?,?)', email, Date.now());
    return null;
  }
  return personOfEmail(home, email);
}

async function checkLink(home, token) {
  const hash = await sha256(token);
  const row = home.get('select email from links where hash=? and made>?', hash, Date.now() - EMAIL_CODE_MS);
  return row ? personOfEmail(home, row.email) : null;
}

// some keyboards type the digits of their own script: Arabic, Persian, Devanagari, full width
const westernDigits = (text) =>
  text.replace(/[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f\uff10-\uff19]/g, (c) => {
    const n = c.charCodeAt(0);
    return String(n - [0xff10, 0x966, 0x6f0, 0x660].find((zero) => n >= zero));
  });

async function signin(home, request, address) {
  if (!home.env.MAILER || request.method !== 'POST') {
    const token = String(new URL(request.url).searchParams.get('t') || '');
    return home.env.MAILER && /^[A-Za-z0-9_-]{16,64}$/.test(token) ? confirmPage(token) : signInPage(!!home.env.MAILER);
  }
  let form;
  try {
    form = await request.formData();
  } catch (e) {
    throw new Refusal('invalid_argument', 'this address takes a form');
  }
  const token = String(form.get('t') || '');
  const email = emailOf(form.get('email'));
  const code = westernDigits(String(form.get('code') || '').trim());
  if (!token && !email) {
    return signInPage(true);
  }
  if (!token && !code) {
    // answered at once, the work after: an address that is known takes no longer than one that is not
    home.ctx.waitUntil(sendCode(home, email, request.headers.get('CF-Connecting-IP'), address));
    return codePage(email, false);
  }
  const me = token ? await checkLink(home, token) : await checkCode(home, email, code);
  if (me) {
    return home.signedIn(await home.newKey(me.id), address);
  }
  return token ? signInPage(true, true) : codePage(email, true); // a link holds no email: ask for it again
}
