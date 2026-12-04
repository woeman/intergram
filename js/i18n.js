// Languages. English is written straight into the code and the data files; every other
// language is a set of look-up tables in data/i18n/<lang>/, from the English words to the
// translated ones. Anything without a translation yet simply shows in English.
//
//   ui.json        menus, buttons and messages from the code: t('Like'), t('{n} likes', { n })
//   <name>.json    one per data file (posts.json, forum.json ...): the English text of that file
//                  mapped to its translation, applied as the file is loaded (see translateData)
//
// tools/i18n_check.py lists what's missing or out of date for each language.
import { load, save } from './store.js';

export const LANGS = [
  { id: 'en', name: 'English', html: 'en-AU' },
  { id: 'zh', name: '简体中文', html: 'zh-Hans' },
  { id: 'ja', name: '日本語', html: 'ja' },
  { id: 'vi', name: 'Tiếng Việt', html: 'vi' },
];

function firstChoice() {
  const saved = load('lang', null);
  if (LANGS.some(l => l.id === saved)) return saved;
  // first visit: follow the phone's own language if we have it
  for (const tag of navigator.languages || [navigator.language || 'en']) {
    const id = String(tag).toLowerCase().split('-')[0];
    if (id === 'zh' && /-(tw|hk|mo|hant)/i.test(tag)) continue;   // Traditional Chinese readers: not yet
    if (LANGS.some(l => l.id === id)) return id;
  }
  return 'en';
}

let lang = firstChoice();
let UI = {};
const tables = {};
export const currentLang = () => lang;
export const locale = () => LANGS.find(l => l.id === lang).html;

async function getJSON(path) {
  try { const r = await fetch(path); return r.ok ? await r.json() : {}; } catch { return {}; }
}

// Called once at start-up, before anything is drawn.
export async function initI18n() {
  document.documentElement.lang = locale();
  if (lang !== 'en') UI = await getJSON(`data/i18n/${lang}/ui.json`);
  translatePage();
}

// Switching language reloads the app: simplest, and every screen comes back in the new language.
export function setLang(id) {
  if (!LANGS.some(l => l.id === id) || id === lang) return;
  save('lang', id);
  location.reload();
}

// t('Hello {name}', { name: 'Vesper' }). The English text is the key.
export function t(s, vars) {
  let out = (lang !== 'en' && UI[s]) || s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  return out;
}

// Marks English text for translation where it's written down before the language is known
// (lists at the top of a file). Call t() on it when it's shown.
export const N = s => s;

// Short ages: "4h" -> "4h", "4小时", "4時間", "4 giờ"
export function ageShort(age) {
  const m = String(age).match(/^(\d+)\s*([mhdwy])$/);
  if (!m || lang === 'en') return age;
  const v = { n: m[1] };
  return { m: () => t('{n}m', v), h: () => t('{n}h', v), d: () => t('{n}d', v), w: () => t('{n}w', v), y: () => t('{n}y', v) }[m[2]]();
}

// "2d" -> "2 days ago"
export function ageWords(age) {
  const m = String(age).match(/^(\d+)\s*([mhdwy])/);
  if (!m) return age;
  const n = Number(m[1]);
  const unit = { m: 'minute', h: 'hour', d: 'day', w: 'week', y: 'year' }[m[2]];
  try { return new Intl.RelativeTimeFormat(locale(), { numeric: lang === 'en' ? 'always' : 'auto' }).format(-n, unit); } catch { return age; }
}

// English plurals: tn(n, '{n} like', '{n} likes'). Chinese, Japanese and Vietnamese
// don't change the word, so their tables only need the plural line.
export const tn = (n, one, many, vars = {}) => t(n === 1 && lang === 'en' ? one : many, { n: fmtNum(n), ...vars });

export const fmtNum = n => Number(n).toLocaleString(locale());

// 2412 -> "2.4k" in English, "2412" / "2.4千" / "1.2万" elsewhere
export function fmtCount(n) {
  if (lang === 'en') {
    const a = Math.abs(n);
    if (a >= 10000) return Math.round(n / 1000) + 'k';
    if (a >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }
  try { return new Intl.NumberFormat(locale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n); } catch { return String(n); }
}

// The words in index.html: any element marked data-i18n has its own English text
// translated; data-i18n-attr="aria-label title" translates those attributes too.
export function translatePage(root = document) {
  if (lang === 'en') return;
  for (const el of root.querySelectorAll('[data-i18n]')) {
    const key = el.textContent.trim().replace(/\s+/g, ' ');
    if (UI[key]) el.textContent = UI[key];
  }
  for (const el of root.querySelectorAll('[data-i18n-attr]')) {
    for (const a of el.dataset.i18nAttr.split(/\s+/)) {
      const v = el.getAttribute(a);
      if (v && UI[v]) el.setAttribute(a, UI[v]);
    }
  }
  for (const el of root.querySelectorAll('[data-text]')) if (UI[el.dataset.text]) el.dataset.text = UI[el.dataset.text];
}

// Content: swap the visitor-facing text in a loaded data file for its translation.
// Only these fields are text a visitor reads; handles, ids, colours and picture paths are
// never touched. Keep this list the same as TEXT_KEYS in tools/i18n_check.py.
export const TEXT_KEYS = new Set(('title name blurb body text caption alt bio species condition where label ' +
  'description brand tagline offer small headline price says quote slides options cta tags readers note ring chart ' +
  'reply back argue ask attack defend remove bye thread cheer galaxy dare meet hype warn lock ban after lines words call panels at job gawk heated').split(' '));

export async function translateData(name, data) {
  if (lang === 'en' || !data) return data;
  const table = tables[name] ??= await getJSON(`data/i18n/${lang}/${name}`);
  if (!Object.keys(table).length) return data;
  const text = o => typeof o === 'string' ? (table[o] || o) : walk(o, true);
  const walk = (o, inText) => {
    if (Array.isArray(o)) return o.map(v => inText ? text(v) : walk(v, false));
    if (o && typeof o === 'object') {
      for (const k of Object.keys(o)) {
        if (TEXT_KEYS.has(k)) o[k] = text(o[k]);
        else if (typeof o[k] === 'object') o[k] = walk(o[k], false);
      }
    }
    return o;
  };
  return walk(data, false);
}
