// Intergram: starts the app, switches tabs and wires up settings.
import { initThemes, applyTheme, currentTheme } from './theme.js';
import { initFeed, setFeedOptions, feedShown } from './feed.js';
import { initViewer, openPost, setAccounts, setPostComments } from './ui.js';
import { load, save } from './store.js';
import { setMediaBase } from './media.js';
import { initForum, show as showForum } from './forum.js';
import { initInbox } from './inbox.js';
import { initTalk, registerSpace, talkHTML, fillAvatars, focusComment } from './talk.js';
import { hash } from './util.js';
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
  if (active === 'feed') { document.title = 'Intergram'; feedShown(); if (rest[0] === 'p') openFromLink(rest); }
  if (active === 'work') showUplink(rest); else stopUplink();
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
  // In English the About screen's AI note is one short line picked at random on each visit from
  // data/ai-lines.json (js/ai-line.js). Other languages keep the translated plain line.
  const aiNote = document.querySelector('#about .ai-note');
  if (aiNote && currentLang() === 'en') {
    aiNote.dataset.aiLine = 'about';
    window.aiLine?.apply(aiNote);
  }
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

// Signal posts are a place you can comment too. The written comments become the first comments in the section.
let postsById = {};
function initPostTalk(data) {
  for (const p of data.posts) postsById[p.id] = p;
  const cast = Object.keys(data.accounts || {});
  // written comments can have replies of their own (any depth)
  const toBase = (list, key) => (list || []).map((c, i) => ({ by: c.account, text: c.text, votes: 2 + hash(key + i) % 240, replies: toBase(c.replies, key + i + '.') }));
  const baseOf = p => toBase(p.comments, p.id);
  registerSpace(id => id.startsWith('p:'), id => {
    const p = postsById[id.slice(2)];
    if (!p) return null;
    const commenters = (p.comments || []).map(c => c.account);
    // a few passers-by, the same ones for the same post
    const passers = cast.filter((h, i) => (hash(p.id + h) % 9) === 0).slice(0, 8);
    return { by: p.account, c: 'Signal', where: t('Signal'), kind: 'post', title: p.title || t("{name}'s post", { name: p.account }),
      base: baseOf(p), people: [p.account, ...commenters], regulars: passers, link: item => `#/feed/p/${p.id}${item ? '/' + item : ''}` };
  });
  setPostComments((box, p) => {
    box.innerHTML = talkHTML(`p:${p.id}`, { by: p.account, base: baseOf(p), placeholder: t('Say something about this post…') });
    fillAvatars(box);
  });
}

// #/feed/p/<post>/<comment>: open a post straight at one comment (from a notification)
function openFromLink(rest) {
  const p = postsById[rest[1]];
  history.replaceState(null, '', '#/feed');
  if (!p) return;
  openPost(p);
  if (rest[2]) focusComment(document.getElementById('viewer'), rest[2]);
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
  const [data, forum, market, ads, drift, replies, uplink, farShore] = await Promise.all([
    get('posts.json', { posts: [], accounts: {} }), get('forum.json', { communities: [], threads: [] }),
    get('market.json', { listings: [] }), get('ads.json', { ads: [] }), get('drift.json', {}),
    get('replies.json', { voices: {}, topics: [], awards: [] }), get('uplink.json', { profiles: {}, posts: [], news: [] }),
    get('far-shore.json', null),
  ]);
  if (farShore) {
    data.accounts = { ...farShore.accounts, ...data.accounts };
    data.posts.push(...farShore.posts);
    market.listings.push(...farShore.listings);
    drift.sights = [...(drift.sights || []), ...farShore.sights];
  }
  setAccounts(data.accounts);
  initForum(forum);
  initTalk(replies);
  initPostTalk(data);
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
