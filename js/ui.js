// Shared bits: avatars and the post viewer.
import { mediaEl } from './media.js';
import { load, save } from './store.js';

function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

export function avatarEl(handle) {
  const a = document.createElement('span');
  a.className = 'avatar';
  a.setAttribute('aria-hidden', 'true');
  const h = hash(handle) % 360;
  a.style.background = `radial-gradient(circle at 35% 30%, hsl(${(h + 40) % 360},75%,70%), hsl(${h},55%,40%))`;
  a.textContent = handle.replace('@', '').charAt(0);
  return a;
}

let likes = load('likes', {});
let current = null;
const $ = id => document.getElementById(id);

function renderLike() {
  const on = !!likes[current.id];
  $('v-like').setAttribute('aria-pressed', on);
  $('v-like').querySelector('span').textContent = on ? 'Liked' : 'Like';
  const base = 3 + (hash(current.id) % 4000);
  $('v-count').textContent = `${(base + (on ? 1 : 0)).toLocaleString('en-AU')} likes`;
}

function updateDots() {
  const c = $('v-carousel');
  const i = c.clientWidth ? Math.round(c.scrollLeft / c.clientWidth) : 0;
  [...$('v-dots').children].forEach((d, k) => d.classList.toggle('on', k === i));
}

export function initViewer() {
  const dlg = $('viewer');
  $('v-like').addEventListener('click', () => {
    if (likes[current.id]) delete likes[current.id]; else likes[current.id] = true;
    save('likes', likes);
    renderLike();
  });
  $('v-carousel').addEventListener('scroll', updateDots, { passive: true });
  $('v-carousel').addEventListener('keydown', e => {
    const c = e.currentTarget;
    if (e.key === 'ArrowRight') c.scrollBy({ left: c.clientWidth, behavior: 'smooth' });
    if (e.key === 'ArrowLeft') c.scrollBy({ left: -c.clientWidth, behavior: 'smooth' });
  });
  // The phone's back button closes the viewer instead of leaving the app.
  window.addEventListener('popstate', () => { if (dlg.open) dlg.close(); });
  dlg.addEventListener('close', () => {
    for (const v of dlg.querySelectorAll('video')) v.pause();
    if (history.state?.viewer) history.back();
  });
}

export function openPost(post, accounts) {
  current = post;
  const dlg = $('viewer');
  $('v-avatar').replaceWith(Object.assign(avatarEl(post.account), { id: 'v-avatar' }));
  $('v-handle').textContent = post.account;
  $('v-sponsored').hidden = !post.sponsored;
  $('v-title').textContent = post.title || '';
  $('v-title').hidden = !post.title;
  $('v-caption').textContent = post.caption || '';
  $('v-caption').hidden = !post.caption;

  const car = $('v-carousel');
  car.replaceChildren(...post.items.map((item, i) => {
    const s = document.createElement('div');
    s.className = 'slide';
    s.setAttribute('aria-label', `${i + 1} of ${post.items.length}`);
    const f = document.createElement('div');
    f.className = 'frame';
    // keep the item's own shape, capped so tall images still fit on screen
    f.style.aspectRatio = `${item.w} / ${item.h}`;
    f.style.maxWidth = `calc(72vh * ${item.w / item.h})`;
    f.append(mediaEl(item, { large: true }));
    s.append(f);
    return s;
  }));
  car.scrollLeft = 0;
  $('v-dots').replaceChildren(...(post.items.length > 1 ? post.items.map(() => document.createElement('i')) : []));
  updateDots();
  renderLike();

  $('v-comments').replaceChildren(...(post.comments || []).map(c => {
    const li = document.createElement('li');
    const body = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = c.account;
    body.append(b, document.createTextNode(c.text));
    li.append(avatarEl(c.account), body);
    return li;
  }));
  $('v-comments').hidden = !(post.comments || []).length;

  if (!dlg.open) {
    history.pushState({ viewer: true }, '');
    dlg.showModal();
  }
  dlg.querySelector('.viewer-inner').scrollTop = 0;
  updateDots();   // measure again now the viewer is on screen
}
