// Rotating AI disclosure lines.
//
// Any element marked data-ai-line="<set>" shows one line from that set in the lines file
// (data/ai-lines.json unless the script tag says data-lines="..."). A new line is picked at
// random on every page load, never the same one twice in a row. Several set names may be
// given, most specific first ("comics site"): the first set that has lines is used.
//
// The element's own text is the plain disclosure. It stays as it is if the lines file can't be
// read, and a line is only ever used if it says "AI" outright, so every version still discloses.
// data-ai-line-lang="en" leaves the element alone unless the page is in that language.
//
// Pages that draw their HTML later call aiLine.apply(element) after drawing it. One page load
// keeps one line per set, so redrawing a screen doesn't change it.
(() => {
  const script = document.currentScript;
  const src = new URL((script && script.dataset.lines) || 'data/ai-lines.json', location.href).href;
  const MAX_LENGTH = 220;
  const picked = new Map();
  let file;

  const discloses = line => typeof line === 'string' && /\bAI\b/.test(line) && line.trim().length <= MAX_LENGTH;

  function load() {
    file ??= fetch(src).then(r => (r.ok ? r.json() : {})).catch(() => ({}));
    return file;
  }

  function remembered(set) {
    try { return localStorage.getItem('ai-line:' + set); } catch { return null; }
  }

  function remember(set, line) {
    try { localStorage.setItem('ai-line:' + set, line); } catch { /* Private browsing: rotation is still random. */ }
  }

  function choose(sets, names) {
    for (const name of names) {
      if (picked.has(name)) return picked.get(name);
      const pool = [...new Set((sets[name] || []).filter(discloses).map(line => line.trim()))];
      if (!pool.length) continue;
      const last = remembered(name);
      const options = pool.length > 1 ? pool.filter(line => line !== last) : pool;
      const line = options[Math.floor(Math.random() * options.length)];
      remember(name, line);
      picked.set(name, line);
      return line;
    }
    return null;
  }

  async function apply(root = document) {
    const scope = root.matches?.('[data-ai-line]') ? [root] : [];
    const elements = [...scope, ...root.querySelectorAll('[data-ai-line]')].filter(el => !el.dataset.aiLineDone);
    if (!elements.length) return;
    for (const el of elements) el.dataset.aiLineDone = '1';
    const data = await load();
    const sets = data && typeof data.sets === 'object' && data.sets ? data.sets : {};
    const pageLang = (document.documentElement.lang || 'en').toLowerCase();
    for (const el of elements) {
      const lang = el.dataset.aiLineLang;
      if (lang && !pageLang.startsWith(lang.toLowerCase())) continue;
      const line = choose(sets, el.dataset.aiLine.split(/\s+/).filter(Boolean));
      if (line) el.textContent = line;
    }
  }

  window.aiLine = {apply};
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => apply());
  else apply();
})();
