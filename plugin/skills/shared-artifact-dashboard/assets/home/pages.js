// The plain pages of a home: an invite is needed, join, and the people of the board. In the board's language, both
// directions, without a library.
/* global TEXTS, ABOUT */
/* exported signInFirstPage, consentPage, refusedConsentPage */

const escapeHtml = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const T = (key, values = {}) => (TEXTS[key] || key).replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);

const STYLE = `:root{color-scheme:light dark;--line:#8886;--accent:#1c5b37}
body{font:17px/1.6 system-ui,sans-serif;max-width:40rem;margin:0 auto;padding:6vh 20px}
h1{font-size:1.35rem}h2{font-size:1.1rem;margin-block-start:2rem}
button,input,select{font:inherit;padding:.4rem .8rem;border:1px solid var(--line);border-radius:8px;background:transparent;color:inherit}
button{cursor:pointer}button.main{background:var(--accent);border-color:var(--accent);color:#fff}
form,.row{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
ul{list-style:none;padding:0}li{padding:.6rem 0;border-block-end:1px solid var(--line)}
li .name{flex:1 1 10rem}.left{opacity:.55}.note{opacity:.75}
code{display:block;word-break:break-all;background:#8882;padding:.6rem;border-radius:8px;margin-block:.5rem}
@media(prefers-color-scheme:dark){:root{--accent:#2e7d52}}`;

function htmlPage(title, body, { status = 200, policy = '', sendsTo = '' } = {}) {
  const html = `<!doctype html><html lang="${ABOUT.lang}" dir="${ABOUT.dir}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body><h1>${escapeHtml(title)}</h1>${body}</body></html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'${sendsTo}; frame-ancestors 'none'; base-uri 'none'${policy}`,
    },
  });
}

const paragraph = (text) => `<p>${escapeHtml(text)}</p>`;

// says nothing of the board or its people
const needInvitePage = () =>
  htmlPage(T('home.invite_needed_title'), paragraph(T('home.invite_needed_text')), { status: 401 });

// a tool sent the person here, in a browser where they are not signed in
const signInFirstPage = () =>
  htmlPage(T('home.sign_in_first_title'), paragraph(T('home.sign_in_first_text')), { status: 401 });

const usedPage = () => htmlPage(T('home.used_title'), paragraph(T('home.used_text')), { status: 401 });

const joinPage = (name, code) =>
  htmlPage(
    T('home.join_title'),
    paragraph(T('home.join_text', { name: name })) +
      `<form method="post" action="/join"><input type="hidden" name="code" value="${escapeHtml(code)}">
<button class="main">${escapeHtml(T('home.join_button'))}</button></form>`,
  );

// the form answers with a redirect to the client, so the policy names that one address
function consentPage(name, back, fields) {
  const web = back.protocol === 'https:' || back.protocol === 'http:';
  const hidden = fields.map(([k, v]) => `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}">`);
  return htmlPage(
    T('home.consent_title'),
    paragraph(T('home.consent_text', { name: name, host: web ? back.host : back.protocol })) +
      `<form method="post" action="/oauth/authorize">${hidden.join('')}
<button class="main">${escapeHtml(T('home.consent_button'))}</button></form>`,
    { sendsTo: ' ' + (web ? back.origin : back.protocol) },
  );
}

const refusedConsentPage = () =>
  htmlPage(T('home.consent_title'), paragraph(T('home.consent_refused')), { status: 400 });

// for a person whose access ended: what this browser kept of the board for them goes
function forget(mark) {
  Object.keys(localStorage)
    .filter((k) => k.includes(mark))
    .forEach((k) => localStorage.removeItem(k));
}
const removedPage = (board, person) => {
  const mark = JSON.stringify(`_${board}_${person}_`).replaceAll('<', '\\u003c');
  const body = `${paragraph(T('home.removed_text'))}<script>(${forget})(${mark});</script>`;
  return htmlPage(T('home.removed_title'), body, { status: 401, policy: "; script-src 'unsafe-inline'" });
};

// what to paste into each tool; the key stays in a variable of the environment, never in a file of a project
function agentLines(address, symbol) {
  const mcpUrl = `${address}/mcp`;
  const server = { url: mcpUrl, headers: { Authorization: 'Bearer ${env:BOARD_KEY}' } };
  const curl = 'curl -s -H "Authorization: Bearer $BOARD_KEY"';
  return {
    cursor: `.cursor/mcp.json\n${JSON.stringify({ mcpServers: { board: server } }, null, 2)}`,
    codex: `codex mcp add board --url ${mcpUrl} --bearer-token-env-var BOARD_KEY`,
    claude: `claude mcp add --transport http board ${mcpUrl} --header 'Authorization: Bearer \${BOARD_KEY}'`,
    other: `URL: ${mcpUrl}\nAuthorization: Bearer <BOARD_KEY>`,
    shell: `${curl} ${address}/api/guide\n${curl} "${address}/api/tasks?key=${symbol}-1"`,
  };
}

// runs in the browser: my own agents, with the key shown once and the lines for the tool
function agentsScript(texts, symbol, linesOf) {
  // eslint-disable-next-line no-shadow
  const T = (key, values = {}) => (texts[key] || key).replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);
  const form = document.getElementById('agent');
  const list = document.getElementById('agents');
  const out = document.getElementById('agent-out');
  const el = (tag, text, more) => Object.assign(document.createElement(tag), { textContent: text || '' }, more);
  async function api(path, method, body) {
    const r = await fetch(path, { method, body: body && JSON.stringify(body) });
    const answer = await r.json();
    if (!r.ok) {
      throw new Error(answer.message || r.status);
    }
    return answer;
  }
  const failed = (e) => (out.textContent = T('home.error', { why: e.message }));
  function block(title, text) {
    const copy = el('button', T('home.copy'), { type: 'button' });
    copy.onclick = () => navigator.clipboard.writeText(text).then(() => (copy.textContent = T('home.copied')));
    return [el('p', title), el('code', text, { dir: 'ltr', style: 'white-space:pre-wrap' }), copy];
  }
  function row(a) {
    const li = el('li', '', { className: 'row' });
    const name = el('span', '', { className: 'name' });
    name.append(el('bdi', a.name));
    const remove = el('button', T('home.people_remove'), { type: 'button' });
    remove.onclick = () => {
      if (window.confirm(T('home.people_remove_ask', { name: a.name }))) {
        api('/api/people', 'DELETE', { id: a.id }).then(load, failed);
      }
    };
    li.append(name, remove);
    return li;
  }
  const load = () =>
    api('/api/people?mine=1', 'GET').then((agents) => list.replaceChildren(...agents.map(row)), failed);
  form.onsubmit = (e) => {
    e.preventDefault();
    const tool = form.elements.tool.value;
    api('/api/people', 'POST', { name: form.elements.name.value, kind: 'agent', tool }).then((a) => {
      form.reset();
      out.replaceChildren(
        ...block(T('home.agent_key'), a.key),
        ...block(T('home.agent_lines'), linesOf(window.location.origin, symbol)[tool]),
        ...block(T('home.agent_rules'), T('home.agents_md', { url: window.location.origin })),
      );
      load();
    }, failed);
  };
  load();
}

// runs in the browser; written as a function so that it is checked as code. T and me come with it
// eslint-disable-next-line max-lines-per-function -- one script of one page, sent to the browser as it is
function peopleScript(texts, me) {
  // eslint-disable-next-line no-shadow
  const T = (key, values = {}) => (texts[key] || key).replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);
  const el = (tag, text, more) => {
    const node = document.createElement(tag);
    node.textContent = text || '';
    return Object.assign(node, more);
  };
  const roles = { owner: T('home.role_owner'), editor: T('home.role_editor'), viewer: T('home.role_viewer') };
  const out = document.getElementById('out');
  const list = document.getElementById('list');
  async function api(path, method, body) {
    const r = await fetch(path, { method, body: body && JSON.stringify(body) });
    const answer = await r.json();
    if (!r.ok) {
      throw new Error(answer.message || r.status);
    }
    return answer;
  }
  const failed = (e) => (out.textContent = T('home.error', { why: e.message }));
  // a link or a key is shown once
  function show(text, secret) {
    const copy = el('button', T('home.copy'), { type: 'button' });
    copy.onclick = () => navigator.clipboard.writeText(secret).then(() => (copy.textContent = T('home.copied')));
    out.replaceChildren(el('p', text), el('code', secret, { dir: 'ltr' }), copy);
  }
  const invite = (name, link) => show(T('home.people_link', { name: name }), link);
  function row(p) {
    const li = el('li', '', { className: p.left ? 'row left' : 'row' });
    const name = el('span', '', { className: 'name' });
    name.append(el('bdi', p.name));
    li.append(name);
    li.append(el('span', p.left ? T('home.people_left') : roles[p.role], { className: 'note' }));
    if (!p.left && p.id !== me.id) {
      const again = el('button', T('home.people_new_link'), { type: 'button' });
      again.onclick = () => api('/api/invites', 'POST', { id: p.id }).then((a) => invite(p.name, a.link), failed);
      const remove = el('button', T('home.people_remove'), { type: 'button' });
      remove.onclick = () => {
        if (window.confirm(T('home.people_remove_ask', { name: p.name }))) {
          api('/api/people', 'DELETE', { id: p.id }).then(load, failed);
        }
      };
      li.append(...(p.kind === 'person' ? [again, remove] : [remove]));
    }
    return li;
  }
  function load() {
    return api('/api/people', 'GET').then((people) => {
      list.replaceChildren(...people.filter((p) => p.kind === 'person').map(row));
    }, failed);
  }
  const form = document.getElementById('invite');
  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = form.elements.name.value;
      api('/api/people', 'POST', { name, role: form.elements.role.value }).then((a) => {
        form.reset();
        invite(name, a.link);
        load();
      }, failed);
    };
    load();
  }
}

function inviteForm() {
  return `<h2>${escapeHtml(T('home.people_invite'))}</h2><form id="invite">
<label>${escapeHtml(T('home.people_name'))} <input name="name" required maxlength="60" autocomplete="off"></label>
<label>${escapeHtml(T('home.people_role'))} <select name="role">
<option value="editor">${escapeHtml(T('home.role_editor'))}</option>
<option value="viewer">${escapeHtml(T('home.role_viewer'))}</option></select></label>
<button class="main">${escapeHtml(T('home.people_invite'))}</button></form><ul id="list"></ul>`;
}

const TOOLS = [
  ['cursor', 'Cursor'],
  ['codex', 'Codex'],
  ['claude', 'Claude Code'],
  ['other', 'MCP'],
  ['shell', 'curl'],
];

function agentForm() {
  const options = TOOLS.map(([v, name]) => `<option value="${v}">${name}</option>`).join('');
  return `<h2>${escapeHtml(T('home.agents_title'))}</h2><p>${escapeHtml(T('home.agents_text'))}</p><form id="agent">
<label>${escapeHtml(T('home.people_name'))} <input name="name" required maxlength="60" autocomplete="off"></label>
<label>${escapeHtml(T('home.agent_tool'))} <select name="tool">${options}</select></label>
<button class="main">${escapeHtml(T('home.agent_add'))}</button></form><ul id="agents"></ul>
<div id="agent-out" role="status"></div>`;
}

function peoplePage(me) {
  const texts = Object.fromEntries(Object.entries(TEXTS).filter(([k]) => k.startsWith('home.')));
  const quoted = (v) => JSON.stringify(v).replaceAll('<', '\\u003c');
  const data = [texts, { id: me.id, role: me.role }].map(quoted);
  const agents = me.kind === 'person' && me.role !== 'viewer';
  const mine = `(${agentsScript})(${data[0]},${quoted(ABOUT.project.symbol)},${agentLines});`;
  const body = `<p><a href="/">${escapeHtml(T('home.people_back'))}</a></p>
${me.role === 'owner' ? inviteForm() : ''}<div id="out" role="status"></div>
${agents ? agentForm() : ''}<script>(${peopleScript})(${data.join(',')});${agents ? mine : ''}</script>`;
  return htmlPage(T('home.people_title'), body, { policy: "; script-src 'unsafe-inline'; connect-src 'self'" });
}
