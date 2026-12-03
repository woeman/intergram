// Intergram: starts the app, switches tabs and wires up settings.
import { initThemes, applyTheme, currentTheme } from './theme.js';
import { initFeed, setFeedOptions } from './feed.js';
import { initViewer, openPost, setAccounts } from './ui.js';
import { load, save } from './store.js';
import { setMediaBase } from './media.js';

const TABS = ['feed', 'forum', 'market', 'drift'];

function route() {
  const tab = (location.hash.match(/^#\/(\w+)/) || [])[1];
  const active = TABS.includes(tab) ? tab : 'feed';
  for (const t of TABS) document.getElementById('view-' + t).hidden = t !== active;
  for (const a of document.querySelectorAll('.tabs a[data-tab]')) {
    if (a.dataset.tab === active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  document.body.dataset.tab = active;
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
  const themes = await initThemes();
  const prefs = initSettings(themes);
  route();
  window.addEventListener('hashchange', route);
  initViewer();
  try { setMediaBase((await (await fetch('data/config.json')).json()).mediaBase); } catch { /* defaults */ }
  const data = await (await fetch('data/posts.json')).json();
  setAccounts(data.accounts);
  initFeed(data, { phoneCols: prefs.cols, showCaptions: prefs.showCaptions, onOpen: p => openPost(p, data.accounts) });
}

start();
