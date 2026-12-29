"""Build a publishable board page from the source (assets/src) and one config file.

    py build_board.py <board.config.json> <out.html> [--src <your copy of assets/src>]        (python3 on Mac/Linux)

The page is code only: tasks live in the artifact's shared database and never enter the file.
"""
import argparse, base64, html, json, os, re, sys
from board_config import EGGS, js_text as j, load_config, languages, load_lang, pick, read_source, symbol_icon, translate, use_source


def h(s):
    return html.escape(str(s), quote=True)


def js(v):
    return json.dumps(v, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')


def egg_rules(rules):
    """The rules as code. A picture of assets/eggs, named by its file, goes into the page once, however many rules use it."""
    names = [n for n in sorted(os.listdir(EGGS)) if n.endswith('.webp') and f'"img":"{n}"' in js(rules)]
    if not names:
        return js(rules)
    code = js(rules)
    for i, n in enumerate(names):
        code = code.replace(f'"img":"{n}"', f'"img":p[{i}]')
    pics = []
    for n in names:
        with open(os.path.join(EGGS, n), 'rb') as f:
            pics.append('data:image/webp;base64,' + base64.b64encode(f.read()).decode())
    return f'(function(p){{return {code}}})({js(pics)})'


def in_language(cfg, code):
    """the config as it reads in another language: what was left to the defaults changes with it, what the person wrote stays"""
    t, new = load_lang(cfg['lang']), load_lang(code)

    def turn(values, group):
        return {k: new[group + k] if v == t.get(group + k) else v for k, v in values.items()}
    return {**cfg, 'lang': code, 'packages': turn(cfg['packages'], 'default.pkg.'), 'sources': turn(cfg['sources'], 'default.source.'), 'hints': turn(cfg['hints'], 'hint.')}


def values(cfg, codes):
    """what the placeholders of the page source stand for"""
    p, hi, by = cfg['project'], cfg['hints'], cfg['byline']
    ms, t = cfg['members'], load_lang(cfg['lang'])
    byline = ''
    if by.get('icon'):
        byline += f'<img src="{h(by["icon"])}" alt="" width="14" height="14">'
    if by.get('text'):
        byline += h(by['text']) + ' · '
    return {
        'h:NAME': h(p['name']), 'j:NAME': j(p['name']), 'j:PID': j(p['id']), 'h:SYM': h(p['symbol']), 'j:SYM': j(p['symbol']),
        'LS': cfg['storage_prefix'], 'j:URL': j(cfg['board_url']), 'h:LOGO': h(cfg['logo'] or symbol_icon(p['symbol'])),
        'BYLINE': byline, 'DIR': t['page.dir'],
        'js:LANGS': js([[c, load_lang(c)['lang.name'], load_lang(c)['page.dir']] for c in codes]),
        'js:NOBODY': json.dumps([load_lang(c)['person.unknown'] for c in languages()]),
        'js:OWN': js({'none': t['config.no_owner'], **{m['key']: m['name'] for m in ms}}),
        'js:ME': js({'': t['config.pick_me'], **{m['key']: m['name'] for m in ms}, 'other': t['config.other_person']}),
        'js:USER_IDS': js({m['user_id']: m['key'] for m in ms if m.get('user_id')}),
        'j:OWNER_KEY': j(cfg['owner_key']), 'j:OWNER_NAME': j(next(m['name'] for m in ms if m['key'] == cfg['owner_key'])),
        'j:DEFAULT_OWNER': j(cfg['default_owner']), 'j:REQUEST_OWNER': j(cfg['request_owner']),
        'js:PKG': js(cfg['packages']), 'js:SRC': js(cfg['sources']),
        'j:REPO': j(cfg['repo_url'].rstrip('/')), 'j:MIRROR': j(cfg['mirror_doc']),
        'MIRROR_NOTE': h(t['backup.mirror_note']) if cfg['mirror_doc'] else '',
        'js:EGGS': egg_rules(cfg['eggs'].get('rules', [])),
        'h:EGG_LABEL': h(cfg['eggs'].get('label') or (t['egg.dogs'] if cfg['eggs'].get('preset') == 'dogs' else t['egg.label'])),
        'EGG_HIDDEN': '' if cfg['eggs'].get('rules') else ' hidden',
        'j:THEME': cfg['theme'], 'j:MODE': cfg['mode'], 'js:REL_TPL': js(cfg['release_template']),
        'h:TITLE_EX': h(hi['title_example']), 'h:DEVICE_LABEL': h(hi['device_label']), 'h:DEVICE_EX': h(hi['device_example']), 'h:LABEL_EX': h(hi['label_example']),
        'j:BRANCH_EX': j(hi['branch_example']), 'j:NOREL_EX': j(hi['no_release_example']), 'j:PRIVACY': j(hi['privacy']),
    }


MARKUP = re.compile(r'<div class="page".*?(?=<script id="app">)', re.S)


# the license asks that every copy says whose it is and under which terms; here and not in page.html, so that a board with its own source has it too
NOTICE = '''<!--
Required Notice: Copyright (c) 2026 Roy Cohen (https://github.com/roei88/shared-artifact-dashboard)
The code of this page: PolyForm Noncommercial License 1.0.0, https://polyformproject.org/licenses/noncommercial/1.0.0
-->'''


def build(cfg, template):
    """The page in the language of the config, and beside it the same texts in every other language: each viewer chooses in the settings."""
    codes = [cfg['lang']] + [c for c in languages() if c != cfg['lang']]
    vs, used = [values(in_language(cfg, c), codes) for c in codes], set()

    def fill_in(v):
        def put(m):
            used.add(m.group(1))
            if m.group(1) not in v:
                sys.exit(f'the page source uses an unknown placeholder {m.group(0)}')
            return v[m.group(1)]
        return lambda s: re.sub(r'\{\{([A-Za-z:_]+)\}\}', put, s)  # one pass: text from the config is never expanded again
    ts = [load_lang(c) for c in codes]
    differ = {k for k in vs[0] if any(v[k] != vs[0][k] for v in vs)}

    def own(v):
        """only what differs between the languages; the rest is filled in at the end, once"""
        def put(m):
            if m.group(1) not in differ:
                return m.group(0)
            used.add(m.group(1))
            return v[m.group(1)]
        return lambda s: re.sub(r'\{\{([A-Za-z:_]+)\}\}', put, s)
    page = translate(template, ts[0], [(t, own(v)) for t, v in zip(ts, vs)])
    head, code = page.split('<script id="app">')
    others = [fill_in(v)(translate(MARKUP.search(template).group(), t)) for t, v in zip(ts[1:], vs[1:])]
    code = code.replace('{{js:PAGES}}', js(others))

    def put(m):
        k = m.group(1) or m.group(2)
        if k not in differ:
            return m.group(0)
        used.add(k)
        return pick([f"'{v[k]}'" if m.group(1) else v[k] for v in vs])
    code = re.sub(r"'\{\{(j:\w+)\}\}'|\{\{(js:\w+)\}\}", put, code)
    out = fill_in(vs[0])(head) + '<script id="app">' + fill_in(vs[0])(code)
    if set(vs[0]) - used:
        sys.exit(f'the page source no longer uses {sorted(set(vs[0]) - used)}')
    return out.replace('</title>', '</title>\n' + NOTICE, 1)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')  # a folder can have a name that the console of Windows cannot write
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('config')
    ap.add_argument('out')
    ap.add_argument('--src', help="your own copy of assets/src; without it, the plugin's")
    a = ap.parse_args()
    use_source(a.src)
    cfg = load_config(a.config)
    page = build(cfg, read_source(cfg))
    with open(a.out, 'w', encoding='utf-8', newline='') as f:
        f.write(page)
    print('built', a.out, len(page.encode()), 'bytes')
