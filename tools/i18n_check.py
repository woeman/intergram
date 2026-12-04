#!/usr/bin/env python3
"""Keeps the translation tables in data/i18n/ in step with the English.

    python3 tools/i18n_check.py            # report what's missing for each language
    python3 tools/i18n_check.py --update   # also add blank entries for new English text
                                           # and drop entries whose English has gone

Each language has a folder (data/i18n/zh, ja, vi). In it, ui.json holds the words used in
the code and index.html, and one file per data file (posts.json, forum.json ...) maps that
file's English text to the translation. A blank translation means "not done yet": the app
shows the English until it's filled in.

UI words are found by looking for t('...') and tn(n, '...', '...') in js/ and data-i18n
in index.html.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'data'
LANGS = ['zh', 'ja', 'vi']
FILES = ['themes.json', 'posts.json', 'forum.json', 'market.json', 'ads.json', 'replies.json', 'uplink.json']
# Keep the same as TEXT_KEYS in js/i18n.js
TEXT_KEYS = set(('title name blurb body text caption alt bio species condition where label '
                 'description brand tagline offer small headline price says quote slides options cta tags readers note ring chart '
                 'reply back argue ask attack defend remove bye thread cheer galaxy dare meet hype warn lock ban after lines words call panels at job gawk heated').split())
# names of people stay in English letters, like handles
KEEP = re.compile(r'^(@[\w.]+|#?[\d.,:%+\-\s]*|[\d,]+ ?cr|https?://\S+)$')


def strings(o, in_text=False, path=()):
    """The same walk as translateData in js/i18n.js."""
    if isinstance(o, str):
        if in_text:
            yield o, path
    elif isinstance(o, list):
        for v in o:
            yield from strings(v, in_text, path)
    elif isinstance(o, dict):
        for k, v in o.items():
            if k != '_note':
                yield from strings(v, k in TEXT_KEYS, path + (k,))


def person_names(name, d):
    """Names of characters: left in English letters."""
    out = set()
    if name == 'posts.json':
        out |= {a.get('name') for a in d.get('accounts', {}).values()}
    if name == 'uplink.json':
        out |= {p.get('name') for p in d.get('profiles', {}).values()}
    if name == 'replies.json':
        out |= {v.get('sign') for v in d.get('voices', {}).values()}
        out |= {t.get('name') for t in d.get('topics', [])}   # topic names are labels for us, not shown
    return {x for x in out if x}


def data_strings(name):
    d = json.loads((DATA / name).read_text())
    skip = person_names(name, d)
    seen = {}
    for s, path in strings(d):
        s2 = s.strip()
        if not s2 or s in skip or KEEP.match(s2):
            continue
        seen.setdefault(s, path)
    return seen


def ui_strings():
    found = {}
    lit = r"""(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\$]|\\.)*)`)"""
    for f in sorted((ROOT / 'js').glob('*.js')):
        src = re.sub(r'^\s*//.*$', '', f.read_text(), flags=re.M)
        for m in re.finditer(r'\b(?:t|tr|N)\(\s*' + lit, src):
            found.setdefault(unq(m), f.name)
        for m in re.finditer(r'\btn\([^,]+?,\s*' + lit + r'\s*,\s*' + lit, src):
            g = m.groups()
            found.setdefault(unq_g(g[0:3]), f.name)
            found.setdefault(unq_g(g[3:6]), f.name)
    html = (ROOT / 'index.html').read_text()
    for m in re.finditer(r'<(\w+)[^>]*\sdata-i18n(?=[\s>])[^>]*>(.*?)</\1>', html, re.S):
        txt = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', m.group(2))).strip()
        if txt:
            found.setdefault(unescape(txt), 'index.html')
    for m in re.finditer(r'<[^>]*data-i18n-attr="([^"]+)"[^>]*>', html):
        tag = m.group(0)
        for a in m.group(1).split():
            v = re.search(r'\s' + re.escape(a) + r'="([^"]*)"', tag)
            if v and v.group(1):
                found.setdefault(unescape(v.group(1)), 'index.html')
    for m in re.finditer(r'data-text="([^"]+)"', html):
        found.setdefault(unescape(m.group(1)), 'index.html')
    return found


def unescape(s):
    return s.replace('&amp;', '&').replace('&#39;', "'").replace('&quot;', '"').replace('&lt;', '<').replace('&gt;', '>').replace('&rsquo;', '’')


def unq_g(g):
    s = next(x for x in g if x is not None)
    return s.encode('utf-8').decode('unicode_escape').encode('latin-1').decode('utf-8') if '\\' in s else s


def unq(m):
    return unq_g(m.groups())


def main():
    update = '--update' in sys.argv
    sources = {'ui.json': ui_strings()}
    for f in FILES:
        if (DATA / f).exists():
            sources[f] = data_strings(f)
    total_missing = 0
    for lang in LANGS:
        folder = DATA / 'i18n' / lang
        folder.mkdir(parents=True, exist_ok=True)
        report = []
        for name, eng in sources.items():
            p = folder / name
            table = json.loads(p.read_text()) if p.exists() else {}
            missing = [s for s in eng if not table.get(s)]
            stale = [s for s in table if s not in eng and not s.startswith('_')]
            total_missing += len(missing)
            report.append(f'  {name:14} {len(eng) - len(missing):5} of {len(eng):5} done'
                          + (f', {len(stale)} no longer used' if stale else ''))
            if update:
                new = {k: v for k, v in table.items() if k.startswith('_')}
                for s in eng:
                    new[s] = table.get(s, '')
                p.write_text(json.dumps(new, ensure_ascii=False, indent=0) + '\n')
        print(lang)
        print('\n'.join(report))
    if not update and total_missing:
        print('\nRun with --update to add blank entries for the missing text.')


if __name__ == '__main__':
    main()
