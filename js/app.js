// Intergram: starts the app, switches tabs and wires up settings.
import { initThemes, applyTheme, currentTheme } from './theme.js';
import { initFeed, setFeedOptions, feedShown } from './feed.js';
import { initViewer, openPost, setAccounts } from './ui.js';
import { load, save } from './store.js';
import { setMediaBase } from './media.js';
import { initForum, show as showForum } from './forum.js';
import { initInbox } from './inbox.js';
import { initMarket, show as showMarket } from './market.js';
import { initAds } from './ads.js';
import { initUplink, showUplink, stopUplink } from './uplink.js';
import { initI18n, LANGS, currentLang, setLang, translateData, t } from './i18n.js';
import { initDrift, startDrift, stopDrift, setDriftOpen } from './drift.js';

const TABS = ['feed', 'forum', 'market', 'work', 'drift'];
let ready = false;
const scrolls = {};      // where each page was scrolled to, so Back returns to the same spot
let lastHash = '';

function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const tab = parts[0];
  const active = TABS.includes(tab) ? tab : 'feed';
  const rest = parts.slice(1);
  if (lastHash) scrolls[lastHash] = window.scrollY;
  lastHash = location.hash || '#/feed';
  for (const t of TABS) document.getElementById('view-' + t).hidden = t !== active;
  for (const a of document.querySelectorAll('.tabs a[data-tab]')) {
    if (a.dataset.tab === active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.body.dataset.tab = active;
  if (!ready) return;
  if (active === 'forum') showForum(rest);
  if (active === 'market') showMarket(rest);
  if (active === 'feed') { document.title = 'Intergram'; feedShown(); }
  if (active === 'work') showUplink(); else stopUplink();
  if (active === 'drift') { document.title = `${t('Drift')} · Intergram`; startDrift(); } else stopDrift();
  window.scrollTo(0, scrolls[lastHash] || 0);
}

function initLanguages() {
  const seg = document.getElementById('lang-seg');
  seg.replaceChildren(...LANGS.map(l => {
    const lab = document.createElement('label');
    lab.innerHTML = `<input type="radio" name="lang" value="${l.id}"><span lang="${l.html}"></span>`;
    lab.querySelector('span').textContent = l.name;
    lab.querySelector('input').checked = l.id === currentLang();
    return lab;
  }));
  seg.addEventListener('change', e => setLang(e.target.value));
  document.querySelector('#about .translated-note').hidden = currentLang() === 'en';
}

function initSettings(themes) {
  const settings = document.getElementById('settings');
  const about = document.getElementById('about');
  const list = document.getElementById('theme-list');

  list.replaceChildren(...themes.map(t => {
    const l = document.createElement('label');
    l.className = 'theme-opt';
    l.innerHTML = `<input type="radio" name="theme" value="${t.id}"><img src="${t.logo}" alt="" width="36" height="36">
      <span><strong></strong><small></small></span>
      <span class="sw">${['bg', 'surface2', 'accent', 'accent2'].map(k => `<i style="background:${t.colors[k]}"></i>`).join('')}</span>`;
    l.querySelector('strong').textContent = t.name;
    l.querySelector('small').textContent = t.description;
    return l;
  }));
  list.addEventListener('change', e => applyTheme(e.target.value));

  const cols = load('cols', 2);
  const showCaptions = load('captions', true);
  document.getElementById('col-seg').addEventListener('change', e => {
    const n = Number(e.target.value);
    save('cols', n);
    setFeedOptions({ phoneCols: n });
  });
  const cap = document.getElementById('show-captions');
  cap.checked = showCaptions;
  cap.addEventListener('change', () => { save('captions', cap.checked); setFeedOptions({ showCaptions: cap.checked }); });

  const open = () => {
    list.querySelector(`input[value="${currentTheme()}"]`).checked = true;
    document.querySelector(`#col-seg input[value="${load('cols', 2)}"]`).checked = true;
    settings.showModal();
  };
  document.getElementById('open-settings').addEventListener('click', open);
  document.querySelector('[data-open-settings]').addEventListener('click', open);
  document.getElementById('open-about').addEventListener('click', () => { settings.close(); about.showModal(); });

  for (const dlg of document.querySelectorAll('dialog')) {
    dlg.querySelector('[data-close]')?.addEventListener('click', () => dlg.close());
    // tapping the dimmed area outside a sheet closes it
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  }
  return { cols, showCaptions };
}

async function start() {
  await initI18n();
  initLanguages();
  const themes = await initThemes();
  const prefs = initSettings(themes);
  route();
  window.addEventListener('hashchange', route);
  initViewer();
  try { setMediaBase((await (await fetch('data/config.json')).json()).mediaBase); } catch { /* defaults */ }
  const get = async (f, fallback) => { try { return await translateData(f, await (await fetch('data/' + f)).json()); } catch { return fallback; } };
  const [data, forum, market, ads, drift, replies, uplink] = await Promise.all([
    get('posts.json', { posts: [], accounts: {} }), get('forum.json', { communities: [], threads: [] }),
    get('market.json', { listings: [] }), get('ads.json', { ads: [] }), get('drift.json', {}),
    get('replies.json', { voices: {}, topics: [], awards: [] }), get('uplink.json', { profiles: {}, posts: [], news: [] }),
  ]);
  setAccounts(data.accounts);
  initForum(forum, replies);
  initInbox();
  initMarket(market, data.posts);
  initAds(ads.ads);
  initUplink(uplink, data.posts, data.accounts, p => openPost(p, data.accounts));
  initDrift(drift, data.posts);
  setDriftOpen(p => openPost(p, data.accounts));
  initFeed(data, {
    phoneCols: prefs.cols, showCaptions: prefs.showCaptions, onOpen: p => openPost(p, data.accounts),
    extras: { forum: forum.threads, market: market.listings, ads: ads.ads },
  });
  ready = true;
  route();
}

start();

// The service worker lets phones install Intergram as an app (sw.js explains what it does).
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
