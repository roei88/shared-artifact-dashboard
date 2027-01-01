// The plain pages of a home: an invite is needed, join, and the people of the board. In the board's language, both
// directions, without a library.
/* global TEXTS, ABOUT */
/* exported signInFirstPage, consentPage, refusedConsentPage */

const escapeHtml = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const T = (key, values = {}) => (TEXTS[key] || key).replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);

const STYLE = `:root{color-scheme:light dark;--line:#8886;--accent:#1c5b37;background:Canvas;color:CanvasText}
body{font:17px/1.6 system-ui,sans-serif;max-width:40rem;margin:0 auto;padding:6vh 20px}
h1{font-size:1.35rem}h2{font-size:1.1rem;margin-block-start:2rem}h3{font-size:1rem;margin-block-start:1.5rem}
button,input,select{font:inherit;padding:.4rem .8rem;border:1px solid var(--line);border-radius:8px;background:transparent;color:inherit}
button{cursor:pointer}button.main{background:var(--accent);border-color:var(--accent);color:#fff}
form,.row{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}
ul{list-style:none;padding:0}li{padding:.6rem 0;border-block-end:1px solid var(--line)}
li .name{flex:1 1 10rem}.left{opacity:.55}.note{opacity:.75}.soon{font-weight:700}.ended{font-weight:700;color:light-dark(#a3241c,#ff9b93)}
code{display:block;word-break:break-all;background:#8882;padding:.6rem;border-radius:8px;margin-block:.5rem}
summary{cursor:pointer;margin-block-start:2rem}ol{padding-inline-start:1.4rem}
@media(prefers-color-scheme:dark){:root{--accent:#2e7d52}}`;

function htmlPage(title, body, { status = 200, policy = '', sendsTo = '', framed = false } = {}) {
  const html = `<!doctype html><html lang="${ABOUT.lang}" dir="${ABOUT.dir}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title><style>${STYLE}</style>${framed ? '<base target="_top">' : ''}</head><body>${framed ? '' : `<h1>${escapeHtml(title)}</h1>`}${body}</body></html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'${sendsTo}; frame-ancestors ${framed ? "'self'" : "'none'"}; base-uri 'none'${policy}`,
    },
  });
}

const paragraph = (text) => `<p>${escapeHtml(text)}</p>`;

// says nothing of the board or its people
const emailForm = () => `<form method="post" action="/signin"><label>${escapeHtml(T('home.signin_email'))}
<input type="email" name="email" required autocomplete="email" autofocus dir="ltr"></label>
<button class="main">${escapeHtml(T('home.signin_send'))}</button></form>`;

const needInvitePage = (mail) =>
  mail
    ? htmlPage(T('home.signin_title'), emailForm() + paragraph(T('home.invite_needed_text')), { status: 401 })
    : htmlPage(
        T('home.invite_needed_title'),
        paragraph(T('home.invite_needed_text')) + paragraph(T('home.invite_needed_device')),
        { status: 401 },
      );

const signInPage = (mail, wrong) =>
  mail
    ? htmlPage(T('home.signin_title'), (wrong ? paragraph(T('home.signin_wrong')) : '') + emailForm(), {
        status: wrong ? 401 : 200,
      })
    : needInvitePage(false);

// from the link of the email: opening it changes nothing, mail programs open links; one button signs in
const confirmPage = (token) =>
  htmlPage(
    T('home.signin_title'),
    `<form method="post" action="/signin"><input type="hidden" name="t" value="${escapeHtml(token)}">
<button class="main" autofocus>${escapeHtml(T('home.signin_go'))}</button></form>`,
  );

// the same page for an address that is known and one that is not
const codePage = (email, wrong) =>
  htmlPage(
    T('home.signin_title'),
    paragraph(wrong ? T('home.signin_wrong') : T('home.signin_sent')) +
      `<form method="post" action="/signin"><input type="hidden" name="email" value="${escapeHtml(email)}">
<label>${escapeHtml(T('home.signin_code'))}
<input name="code" required inputmode="numeric" autocomplete="one-time-code" maxlength="6" dir="ltr"></label>
<button class="main">${escapeHtml(T('home.signin_go'))}</button></form>
<p><a href="/signin">${escapeHtml(T('home.signin_send'))}</a></p>`,
    { status: wrong ? 401 : 200 },
  );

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
    // a policy takes no IPv6 address, so for [::1], as for an app of its own, the scheme is named
    { sendsTo: ' ' + (web && !back.hostname.startsWith('[') ? back.origin : back.protocol) },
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

// what to paste into each tool. Signing in is the first way: no key, and the address may stand in a file of the project.
// With a key, the key stays in a variable of the environment, never in a file or in a command
function toolLines(address, symbol, variable) {
  const url = `${address}/mcp`;
  const name = `board-${symbol.toLowerCase()}`;
  const file = (server) => JSON.stringify({ mcpServers: { [name]: server } }, null, 2);
  const read = (curl) => `${curl} ${address}/api/guide\n${curl} "${address}/api/tasks?key=${symbol}-1"`;
  const config = encodeURIComponent(btoa(JSON.stringify({ url })));
  const typed = "[Net.NetworkCredential]::new('', (Read-Host 'Key' -AsSecureString)).Password";
  return {
    link: `cursor://anysphere.cursor-deeplink/mcp/install?name=${name}&config=${config}`,
    signIn: {
      cursor: file({ url }),
      codex: `codex mcp add ${name} --url ${url}`,
      claude: `claude mcp add --transport http ${name} ${url}`,
      claude_app: url,
      chatgpt: url,
      other: url,
    },
    key: {
      cursor: [file({ url, headers: { Authorization: `Bearer \${env:${variable}}` } })],
      codex: [`codex mcp add ${name} --url ${url} --bearer-token-env-var ${variable}`],
      claude: [`claude mcp add --transport http ${name} ${url} --header 'Authorization: Bearer \${${variable}}'`],
      other: [`URL: ${url}\nAuthorization: Bearer <${variable}>`],
      shell: [
        read(`curl -s -H "Authorization: Bearer $${variable}"`),
        read(`curl.exe -s -H "Authorization: Bearer $env:${variable}"`),
      ],
    },
    powershell: `[Environment]::SetEnvironmentVariable('${variable}', ${typed}, 'User')`,
    bash: `read -rs ${variable} && export ${variable}`,
  };
}

// runs in the browser, sent once beside the two scripts. Where the browser gives no clipboard, as over plain HTTP on a
// network, the older way still copies
function copyText(text) {
  const old = () => {
    const area = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(area);
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    if (!done) {
      throw new Error('copy');
    }
  };
  return (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).catch(old);
}

// runs in the browser, sent once beside the two scripts: the day the key of an agent ends, in the language of the
// page. Marked from 7 days before; null for an agent without an end
// eslint-disable-next-line no-shadow -- the T of the script that calls it
function keyEnd(a, T) {
  if (!a.ends) {
    return null;
  }
  const at = new Date(a.ends);
  const left = at - Date.now();
  const day = at.toLocaleDateString(document.documentElement.lang);
  const soon = left < 7 * 864e5 ? 'soon' : 'note';
  return Object.assign(document.createElement('span'), {
    className: left <= 0 ? 'ended' : soon,
    textContent: left <= 0 ? T('home.agent_ended') : T('home.agent_ends', { date: `\u2068${day}\u2069` }),
  });
}

// runs in the browser: my own agents. First the tool, then the way: sign in, or a key that is shown once
// eslint-disable-next-line max-lines-per-function -- one script of one page, sent to the browser as it is
function agentsScript(texts, symbol, linesOf) {
  // eslint-disable-next-line no-shadow
  const T = (key, values = {}) => (texts[key] || key).replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);
  const byId = (id) => document.getElementById(id);
  const form = byId('agent');
  const select = byId('agent-tool');
  const out = byId('agent-out');
  const address = window.location.origin;
  const near = ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname);
  const chat = (tool) => ['claude_app', 'chatgpt'].includes(tool);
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
  // a path or a command inside a sentence keeps its own direction, also in Hebrew
  const ltr = (text) => `\u2066${text}\u2069`;
  const HOW = {
    cursor: () => T('home.do_cursor', { file: ltr('.cursor/mcp.json') }),
    codex: () => T('home.do_codex'),
    claude: () => T('home.do_claude', { command: ltr('/mcp') }),
    claude_app: () => T('home.do_claude_app'),
    chatgpt: () => T('home.do_chatgpt'),
    other: () => T('home.do_other'),
  };
  function block(title, text, more) {
    const copy = el('button', T('home.copy'), { type: 'button' });
    copy.onclick = () =>
      copyText(text).then(
        () => (copy.textContent = T('home.copied')),
        () => failed(new Error(T('home.copy'))),
      );
    return [el('p', title), el('code', text, { dir: 'ltr', style: 'white-space:pre-wrap', ...more }), copy];
  }
  function row(a) {
    const li = el('li', '', { className: 'row' });
    const name = el('span', '', { className: 'name' });
    name.append(el('bdi', a.name));
    const remove = el('button', T('home.users_remove'), { type: 'button' });
    remove.onclick = () => {
      if (window.confirm(T('home.users_remove_ask', { name: a.name }))) {
        api('/api/users', 'DELETE', { id: a.id }).then(load, failed);
      }
    };
    const end = keyEnd(a, T);
    li.append(name, ...(end ? [end] : []), remove);
    return li;
  }
  const load = () =>
    api('/api/users?mine=1', 'GET').then((agents) => byId('agents').replaceChildren(...agents.map(row)), failed);

  function signIn(tool, title, lines) {
    const parts = [el('h3', T('home.agent_sign_in'))];
    if (tool === 'cursor') {
      parts.push(el('a', T('home.add_to_cursor'), { href: lines.link }));
    }
    parts.push(...block(HOW[tool](), lines.signIn[tool]));
    if (tool === 'cursor') {
      parts.push(el('p', T('home.do_cursor_cloud', { where: 'cursor.com/agents' }), { className: 'note' }));
    }
    if (near && chat(tool)) {
      parts.push(el('p', T('home.needs_internet', { host: window.location.host, tool: title })));
    }
    return parts;
  }
  function rules(tool, title) {
    const file = tool === 'claude' ? T('home.rules_claude') : T('home.rules_file');
    const where = chat(tool) ? T('home.rules_chat', { tool: title }) : file;
    // these lines are sentences: they run in the direction of the page and break between words
    const style = 'white-space:pre-wrap;word-break:normal;overflow-wrap:anywhere';
    return block(where, T('home.agents_md', { url: address }), { dir: document.documentElement.dir, style });
  }
  function choose() {
    const tool = select.value;
    const title = select.selectedOptions[0].textContent;
    const lines = linesOf(address, symbol, '');
    out.replaceChildren();
    byId('agent-sign-in').hidden = !lines.signIn[tool];
    byId('agent-key').hidden = !lines.key[tool];
    byId('agent-sign-in').replaceChildren(...(lines.signIn[tool] ? signIn(tool, title, lines) : []));
    byId('agent-rules').replaceChildren(...rules(tool, title));
  }
  function made(tool, a) {
    const lines = linesOf(address, symbol, a.variable);
    const shells = tool === 'shell' ? [' (bash, zsh)', ' (PowerShell)'] : [''];
    out.replaceChildren(
      ...block(T('home.agent_key'), a.key),
      ...block(T('home.set_powershell'), lines.powershell),
      ...block(T('home.set_bash'), lines.bash),
      el('p', T('home.set_bash_keep'), { className: 'note' }),
      ...lines.key[tool].flatMap((text, i) => block(T('home.agent_lines') + shells[i], text)),
      el('p', T('home.reopen')),
      ...(tool === 'codex' ? block(T('home.reopen_codex'), 'codex app-server daemon restart') : []),
    );
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    const tool = select.value;
    const days = Number(form.elements.days.value);
    api('/api/users', 'POST', { name: form.elements.name.value, kind: 'agent', tool, days }).then((a) => {
      form.reset();
      made(tool, a);
      load();
    }, failed);
  };
  select.onchange = choose;
  choose();
  load();
}

// runs in the browser; written as a function so that it is checked as code. T and me come with it
// eslint-disable-next-line max-lines-per-function -- one script of one page, sent to the browser as it is
function usersScript(texts, me) {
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
    const copy = el('button', T('home.copy'), { type: 'button', className: 'copy' });
    copy.onclick = () =>
      copyText(secret).then(
        () => (copy.textContent = T('home.copied')),
        () => failed(new Error(T('home.copy'))),
      );
    out.replaceChildren(el('p', text), el('code', secret, { dir: 'ltr' }), copy);
  }
  const invite = (name, link) => show(T('home.users_link', { name: name }), link);
  function row(p, owner) {
    const li = el('li', '', { className: p.left ? 'row left' : 'row' });
    const name = el('span', '', { className: 'name' });
    name.append(el('bdi', p.name));
    li.append(name);
    if (!p.left && p.kind === 'person' && p.id !== me.id && me.role === 'owner') {
      const role = el('select', '', { className: 'role' });
      role.setAttribute('aria-label', T('home.users_role'));
      for (const value of Object.keys(roles)) {
        role.append(el('option', roles[value], { value: value }));
      }
      role.value = p.role;
      role.onchange = () =>
        api('/api/users', 'PATCH', { id: p.id, role: role.value }).then(load, (e) => {
          role.value = p.role;
          failed(e);
        });
      li.append(role);
    } else {
      const kind = p.kind === 'agent' ? T('home.agent_of', { name: owner || '?' }) : roles[p.role];
      li.append(el('span', p.left ? T('home.users_left') : kind, { className: 'note' }));
    }
    // how this person signs in
    if (!p.left && p.kind === 'person') {
      const how = p.email ? T('home.type_email') + ' \u00b7 ' + p.email : T('home.type_link');
      li.append(el('span', how, { className: p.email ? 'note mail' : 'note link' }));
    }
    if (!p.left && p.kind === 'person' && me.mail && me.role === 'owner') {
      const set = el('button', T('home.set_email'), { type: 'button', className: 'set-email' });
      set.onclick = () => {
        const email = window.prompt(T('home.set_email_ask', { name: p.name }), p.email || '');
        if (email !== null) {
          api('/api/email', 'POST', { id: p.id, email }).then(load, failed);
        }
      };
      li.append(set);
    }
    if (!p.left && p.id !== me.id) {
      const again = el('button', T('home.users_new_link'), { type: 'button' });
      again.onclick = () => {
        if (window.confirm(T('home.link_warn', { name: p.name }))) {
          api('/api/invites', 'POST', { id: p.id }).then((a) => invite(p.name, a.link), failed);
        }
      };
      const remove = el('button', T('home.users_remove'), { type: 'button' });
      remove.onclick = () => {
        if (window.confirm(T('home.users_remove_ask', { name: p.name }))) {
          api('/api/users', 'DELETE', { id: p.id }).then(load, failed);
        }
      };
      const off = el('button', T('home.signout_other'), { type: 'button' });
      off.onclick = () => signOut(p.id, T('home.signout_ask', { name: p.name }));
      const link = p.email ? [] : [again];
      li.append(...(p.kind === 'person' ? [...link, off, remove] : [remove]));
    }
    return li;
  }
  // a lost or shared device: its sign-in ends, this one stays
  function signOut(id, ask) {
    if (window.confirm(ask)) {
      api('/api/signout', 'POST', { id }).then(() => (out.textContent = T('home.signout_done')), failed);
    }
  }
  const mine = el('button', T('home.signout_mine'), { type: 'button', id: 'signout-mine' });
  mine.onclick = () => signOut(me.id, T('home.signout_mine_ask'));
  out.before(mine);
  function load() {
    return api('/api/users', 'GET').then((people) => {
      // an agent is a way in of its own: the owner sees each one, whose it is, and can remove it
      const names = new Map(people.map((p) => [p.id, p.name]));
      const shown = people.filter((p) => p.kind === 'person' || (me.role === 'owner' && !p.left));
      list.replaceChildren(...shown.map((p) => row(p, names.get(p.of))));
    }, failed);
  }
  const form = document.getElementById('invite');
  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = form.elements.name.value;
      const email = form.elements.email ? form.elements.email.value.trim() : '';
      // a link is whoever holds it: said before one is made. An email is the person's own, so nothing to warn about
      if (!email && !window.confirm(T('home.link_warn', { name: name }))) {
        return;
      }
      api('/api/users', 'POST', { name, role: form.elements.role.value, email }).then((a) => {
        form.reset();
        if (a.link) {
          invite(name, a.link);
        } else {
          show(T('home.email_added', { name: name, email: a.email }), a.address + '/signin');
        }
        load();
      }, failed);
    };
    load();
  }
}

function inviteForm(mail) {
  const email = mail
    ? `<label>${escapeHtml(T('home.email_label'))} <input name="email" type="email" autocomplete="off" dir="ltr"></label>`
    : '';
  return `<h2>${escapeHtml(T('home.users_invite'))}</h2><form id="invite">
<label>${escapeHtml(T('home.users_name'))} <input name="name" required maxlength="60" autocomplete="off"></label>
${email}<label>${escapeHtml(T('home.users_role'))} <select name="role">
<option value="editor">${escapeHtml(T('home.role_editor'))}</option>
<option value="viewer">${escapeHtml(T('home.role_viewer'))}</option></select></label>
<button class="main">${escapeHtml(T('home.users_invite'))}</button></form><ul id="list"></ul>`;
}

const TOOLS = [
  ['cursor', () => 'Cursor (Grok Build)'],
  ['codex', () => 'Codex'],
  ['claude', () => 'Claude Code'],
  ['claude_app', () => T('home.tool_claude_app')],
  ['chatgpt', () => 'ChatGPT'],
  ['other', () => T('home.tool_other')],
  ['shell', () => T('home.tool_shell')],
];

function agentForm() {
  const options = TOOLS.map(([v, name]) => `<option value="${v}">${escapeHtml(name())}</option>`).join('');
  return `<h2>${escapeHtml(T('home.agents_title'))}</h2><p>${escapeHtml(T('home.agents_text'))}</p><ul id="agents"></ul>
<label>${escapeHtml(T('home.agent_tool'))} <select id="agent-tool">${options}</select></label>
<section id="agent-sign-in"></section>
<section id="agent-key"><h3>${escapeHtml(T('home.agent_with_key'))}</h3><p>${escapeHtml(T('home.agent_key_text'))}</p>
<form id="agent"><label>${escapeHtml(T('home.users_name'))} <input name="name" required maxlength="60" autocomplete="off"></label>
<label>${escapeHtml(T('home.agent_ends_label'))} <select name="days">
<option value="30">${escapeHtml(T('home.agent_days', { n: 30 }))}</option>
<option value="90" selected>${escapeHtml(T('home.agent_days', { n: 90 }))}</option>
<option value="0">${escapeHtml(T('home.agent_no_end'))}</option></select></label>
<button>${escapeHtml(T('home.agent_add'))}</button></form><div id="agent-out" role="status"></div></section>
<section id="agent-rules"></section>`;
}

// for the owner: what only a person can do at Google, step by step; homes.md says the same
function mailSetup() {
  const step = (text, command) =>
    `<li>${escapeHtml(text)}${command ? `<code dir="ltr">${escapeHtml(command)}</code>` : ''}</li>`;
  const command = 'home.py mailer --name NAME';
  return `<details id="mail-setup"><summary>${escapeHtml(T('home.mail_title'))}</summary>${paragraph(T('home.mail_intro'))}<ol>
${step(T('home.mail_run'), command)}${step(T('home.mail_new'))}${step(T('home.mail_paste'))}${step(T('home.mail_deploy'))}
${step(T('home.mail_allow'))}${step(T('home.mail_url'), command + ' --url https://script.google.com/macros/s/.../exec')}
${step(T('home.mail_check'))}</ol>${paragraph(T('home.mail_limits'))}</details>`;
}

function usersPage(me, framed, mail, mailFailed) {
  const texts = Object.fromEntries(Object.entries(TEXTS).filter(([k]) => k.startsWith('home.')));
  const quoted = (v) => JSON.stringify(v).replaceAll('<', '\\u003c');
  const data = [texts, { id: me.id, role: me.role, mail }].map(quoted);
  const agents = me.kind === 'person' && me.role !== 'viewer';
  const mine = `(${agentsScript})(${data[0]},${quoted(ABOUT.project.symbol)},${toolLines});`;
  const back = framed ? '' : `<p><a href="/">${escapeHtml(T('home.users_back'))}</a></p>`;
  const failed = mailFailed && me.role === 'owner' ? paragraph(T('home.mail_failed')) : '';
  const body = `${back}${failed}
${me.role === 'owner' ? inviteForm(mail) : ''}<div id="out" role="status"></div>
${agents ? agentForm() : ''}${me.role === 'owner' ? mailSetup() : ''}<script>${copyText}${keyEnd}(${usersScript})(${data.join(',')});${agents ? mine : ''}</script>`;
  return htmlPage(T('home.users_title'), body, { policy: "; script-src 'unsafe-inline'; connect-src 'self'", framed });
}
