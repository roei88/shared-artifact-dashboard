// Sign in without a key to copy, for ChatGPT and other tools that speak OAuth: the two documents that say where to go,
// registration of a client, consent of a signed-in person, a code with PKCE, and tokens. The token is the key of an
// agent of that person, so it is listed, removed and limited like every agent.
/* global URLSearchParams, Refusal, json, random, sha256, consentPage, refusedConsentPage */
/* eslint no-unused-vars: ["error", { "args": "none", "varsIgnorePattern": "^(oauth|isOauthPath|OAUTH_OPEN)$" }] */

const OAUTH_OPEN =
  /^\/(\.well-known\/oauth-(protected-resource|authorization-server)(\/mcp)?|oauth\/(register|token))$/;
const isOauthPath = (path) => OAUTH_OPEN.test(path) || path === '/oauth/authorize';

const CODE_MS = 10 * 60000;
const CLIENT_MS = 3600000;
const ALLOWED_MS = 365 * 864e5; // from the last consent
const TOKEN_MS = 90 * 864e5;
const GRACE_MS = 60000; // tools refresh twice at the same moment
const MAX_CLIENTS = 50;
// an app of its own comes back by its own scheme: a known one, or one named after a domain as apps should. Others, as
// "ms-msdt:", would open a program of the computer
const APP = /^([a-z][a-z0-9+-]*\.[a-z0-9.+-]+|cursor|vscode|vscode-insiders|windsurf|claude|codex|zed):$/;

// the name a tool chose stands in a sentence of the consent page: no line breaks and nothing that turns the order around
const clientName = (name) =>
  Array.from(String(name || '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' '))
    .slice(0, 60)
    .join('')
    .trim() || 'agent';

const save = (home, kind, id, data, until) =>
  home.sql.exec('insert or replace into oauth values(?,?,?,?)', kind, id, JSON.stringify(data), until);

function load(home, kind, id) {
  const row = home.get('select data,until from oauth where kind=? and id=?', kind, id);
  return row && row.until > Date.now() ? { ...JSON.parse(row.data), until: row.until } : null;
}

const drop = (home, kind, id) => home.sql.exec('delete from oauth where kind=? and id=?', kind, id);

// a client waits as "client" until a person allows it; then it is "allowed", and tools use the same id again for months
const clientOf = (home, id) => load(home, 'allowed', String(id)) || load(home, 'client', String(id));

const NEAR = ['127.0.0.1', 'localhost', '[::1]'];

// an address that a browser may be sent back to: https, this computer, or the own scheme of an app
function returnAddress(text) {
  let url;
  try {
    url = new URL(String(text));
  } catch {
    return null;
  }
  // a host of other characters would be read as part of the page's own policy
  if (url.hostname && !/^([a-z0-9.-]+|\[::1\])$/i.test(url.hostname)) {
    return null;
  }
  const near = NEAR.includes(url.hostname);
  const fine = url.protocol === 'http:' ? near : url.protocol === 'https:' || APP.test(url.protocol);
  return fine && !url.hash && !url.username && String(text).length <= 500 ? url : null;
}

// equal to one that was registered. A tool on this computer opens another port each time, so there the port is free
function isRegistered(client, uri) {
  if (client.redirect_uris.includes(uri)) {
    return true;
  }
  const asked = returnAddress(uri);
  const local = (url) => url.protocol === 'http:' && NEAR.includes(url.hostname);
  return (
    !!asked &&
    local(asked) &&
    client.redirect_uris
      .map(returnAddress)
      .some((url) => local(url) && url.pathname === asked.pathname && url.search === asked.search)
  );
}

const oauthJson = (body, status = 200) => json(body, status, { 'Access-Control-Allow-Origin': '*' });
const wrong = (error, status = 400) => oauthJson({ error }, status);

function metadata(path, address) {
  if (path.includes('protected-resource')) {
    const resource = address + '/mcp';
    return oauthJson({ resource, authorization_servers: [address], bearer_methods_supported: ['header'] });
  }
  return oauthJson({
    issuer: address,
    authorization_endpoint: address + '/oauth/authorize',
    token_endpoint: address + '/oauth/token',
    registration_endpoint: address + '/oauth/register',
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    authorization_response_iss_parameter_supported: true,
    scopes_supported: ['offline_access'],
  });
}

// nobody is signed in yet, so it is limited: a few clients wait, each for an hour. Those that a person allowed do not count
async function register(home, request) {
  const text = await request.text();
  const asked = text.length <= 4000 ? JSON.parse(text) : null;
  const uris = asked && asked.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 5 || !uris.every(returnAddress)) {
    return wrong('invalid_redirect_uri');
  }
  home.sql.exec('delete from oauth where until<?', Date.now());
  // the list stays small: the one that waits longest gives its place, so that a flood stops no real tool
  home.sql.exec(
    "delete from oauth where kind='client' and id not in (select id from oauth where kind='client' order by until desc, rowid desc limit ?)",
    MAX_CLIENTS - 1,
  );
  const id = 'c_' + random(24);
  const client = { redirect_uris: uris, name: clientName(asked.client_name) };
  save(home, 'client', id, client, Date.now() + CLIENT_MS);
  return oauthJson(
    {
      client_id: id,
      client_name: client.name,
      redirect_uris: uris,
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    },
    201,
  );
}

const forThisHome = (resource, address) => !resource || resource === address || resource === address + '/mcp';

// what was asked, when all of it is right; a redirect goes only to what the client registered
function checked(home, asked, address) {
  const client = clientOf(home, asked.get('client_id'));
  const uri = asked.get('redirect_uri');
  const right =
    client &&
    isRegistered(client, uri) &&
    asked.get('response_type') === 'code' &&
    asked.get('code_challenge_method') === 'S256' &&
    /^[A-Za-z0-9_-]{43,128}$/.test(asked.get('code_challenge') || '') &&
    forThisHome(asked.get('resource'), address);
  return right ? { client, back: new URL(uri) } : null;
}

async function authorize(home, request, me, address) {
  const posted = request.method === 'POST';
  // consent is given on a page of this home, never by another site
  if (posted && request.headers.get('Origin') !== address) {
    throw new Refusal('permission_denied', 'this request came from another site');
  }
  const asked = posted ? new URLSearchParams(await request.text()) : new URL(request.url).searchParams;
  const ok = me.kind === 'person' && me.role !== 'viewer' && checked(home, asked, address);
  if (!ok) {
    return refusedConsentPage();
  }
  if (!posted) {
    return consentPage(ok.client.name, ok.back, [...asked]);
  }
  drop(home, 'client', asked.get('client_id'));
  save(home, 'allowed', asked.get('client_id'), ok.client, Date.now() + ALLOWED_MS);
  const code = random(32);
  const grant = {
    person: me.id,
    client: asked.get('client_id'),
    redirect: asked.get('redirect_uri'),
    challenge: asked.get('code_challenge'),
    name: ok.client.name,
  };
  save(home, 'code', await sha256(code), grant, Date.now() + CODE_MS);
  ok.back.searchParams.set('code', code);
  if (asked.has('state')) {
    ok.back.searchParams.set('state', asked.get('state'));
  }
  ok.back.searchParams.set('iss', address);
  return new Response(null, { status: 302, headers: { Location: ok.back.href, 'Cache-Control': 'no-store' } });
}

// a new pair; the refresh token knows its key, so the next refresh ends that one and no other
async function pair(home, agent, client, until) {
  const access = 'brd_' + random(32);
  const refresh = 'ref_' + random(32);
  const [hash, next] = [await sha256(access), await sha256(refresh)];
  home.sql.exec('insert into keys values(?,?,?,?,?)', hash, agent, new Date().toISOString(), '', until);
  save(home, 'refresh', next, { agent, client, key: hash }, until);
  return oauthJson({
    access_token: access,
    token_type: 'Bearer',
    expires_in: Math.floor((until - Date.now()) / 1000),
    refresh_token: refresh,
  });
}

// the agent of this person for this client: signing in again keeps it, and ends the tokens it had
function agentOf(home, person, grant) {
  const id = person.id + ' ' + grant.client;
  const before = load(home, 'agent', id);
  let agent = before && home.who(before.agent) ? before.agent : null;
  if (agent) {
    home.sql.exec('update people set role=? where id=?', person.role, agent);
    home.sql.exec('delete from keys where person=?', agent);
    home.sql.exec("delete from oauth where kind in ('refresh','used') and json_extract(data,'$.agent')=?", agent);
  } else {
    const made = { name: grant.name, key: '', role: person.role, kind: 'agent', tool: 'oauth', of: person.id };
    agent = home.addPerson(made);
  }
  save(home, 'agent', id, { agent }, Date.now() + ALLOWED_MS);
  return agent;
}

async function byCode(home, asked) {
  const id = await sha256(asked.get('code') || '');
  const grant = load(home, 'code', id);
  drop(home, 'code', id);
  const bytes = new TextEncoder().encode(asked.get('code_verifier') || '');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const challenge = btoa(String.fromCharCode(...digest))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
  const person = grant && home.who(grant.person);
  const right =
    person &&
    grant.challenge === challenge &&
    grant.redirect === asked.get('redirect_uri') &&
    grant.client === asked.get('client_id');
  if (!right) {
    return wrong('invalid_grant');
  }
  const agent = agentOf(home, person, grant);
  return pair(home, agent, grant.client, Date.now() + TOKEN_MS);
}

async function byRefresh(home, asked) {
  const id = await sha256(asked.get('refresh_token') || '');
  const used = load(home, 'used', id);
  if (used && Date.now() - used.at < GRACE_MS && used.client === asked.get('client_id') && home.who(used.agent)) {
    return pair(home, used.agent, used.client, used.until);
  }
  if (used) {
    // somebody else holds a copy of it: the connection ends
    home.sql.exec('update people set left=1 where id=?', used.agent);
    home.sql.exec('delete from keys where person=?', used.agent);
    home.news();
    return wrong('invalid_grant');
  }
  const grant = load(home, 'refresh', id);
  if (!grant || grant.client !== asked.get('client_id') || !home.who(grant.agent)) {
    return wrong('invalid_grant');
  }
  drop(home, 'refresh', id);
  home.sql.exec('delete from keys where hash=?', grant.key);
  save(home, 'used', id, { agent: grant.agent, client: grant.client, at: Date.now() }, grant.until);
  return pair(home, grant.agent, grant.client, grant.until);
}

async function token(home, request, address) {
  const asked = new URLSearchParams(await request.text());
  if (!forThisHome(asked.get('resource'), address)) {
    return wrong('invalid_target');
  }
  if (!clientOf(home, asked.get('client_id'))) {
    return wrong('invalid_client', 401);
  }
  const grants = { authorization_code: byCode, refresh_token: byRefresh };
  const type = asked.get('grant_type');
  return Object.hasOwn(grants, type) ? grants[type](home, asked) : wrong('unsupported_grant_type');
}

// me is there only for /oauth/authorize
async function oauth(home, request, path, me) {
  const address = request.headers.get('x-address');
  if (path.startsWith('/.well-known/')) {
    return metadata(path, address);
  }
  if (path === '/oauth/authorize') {
    return authorize(home, request, me, address);
  }
  if (request.method !== 'POST') {
    throw new Refusal('invalid_argument', 'send this with POST', undefined, 405);
  }
  return path === '/oauth/register' ? register(home, request) : token(home, request, address);
}
