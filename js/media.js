// Builds image and video elements for a post item.
// Until real media arrives (stage 2), items without a `src` get a painted placeholder.
import { t } from './i18n.js';

function placeholderSVG(item, label) {
  const h = item.hue ?? 200;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${item.w} ${item.h}" preserveAspectRatio="xMidYMid slice">
<defs><radialGradient id="g" cx="35%" cy="30%" r="90%">
<stop offset="0" stop-color="hsl(${(h + 40) % 360},70%,62%)"/>
<stop offset=".45" stop-color="hsl(${h},55%,38%)"/>
<stop offset="1" stop-color="hsl(${(h + 200) % 360},45%,14%)"/></radialGradient></defs>
<rect width="100%" height="100%" fill="url(#g)"/>
<g fill="none" stroke="hsl(${(h + 90) % 360},80%,80%)" stroke-opacity=".35" stroke-width="${Math.max(item.w, item.h) / 120}">
<circle cx="${item.w * .62}" cy="${item.h * .58}" r="${Math.min(item.w, item.h) * .18}"/>
<circle cx="${item.w * .62}" cy="${item.h * .58}" r="${Math.min(item.w, item.h) * .3}"/>
<circle cx="${item.w * .62}" cy="${item.h * .58}" r="${Math.min(item.w, item.h) * .44}"/></g>
<text x="50%" y="92%" text-anchor="middle" font-family="Georgia,serif" font-size="${Math.min(item.w, item.h) / 11}" fill="#fff" fill-opacity=".55" letter-spacing="4">${label}</text>
</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// Where processed media lives (data/config.json). One setting, so media can move to R2 later.
let BASE = '';
export function setMediaBase(b) { BASE = b || ''; }
export const url = p => (p && !/^(https?:|data:|blob:)/.test(p) ? BASE + p : p);

export function mediaEl(item, { large = false, label = 'SIGNAL', tileW = 0 } = {}) {
  if (item.type === 'video') {
    if (item.src) {
      const v = document.createElement('video');
      v.src = url(item.src);
      if (item.poster) v.poster = url(item.poster);
      v.muted = !large; v.loop = true; v.playsInline = true; v.preload = 'metadata';
      if (large) { v.controls = true; v.autoplay = true; }
      v.dataset.autoplay = large ? '' : 'grid';
      v.setAttribute('aria-label', item.alt || t('Video'));
      return v;
    }
    const d = document.createElement('div');
    d.className = 'static';
    d.style.setProperty('--ph', `hsl(${item.hue ?? 200},40%,30%)`);
    d.setAttribute('role', 'img');
    d.setAttribute('aria-label', item.alt || t('Placeholder video'));
    return d;
  }
  const img = document.createElement('img');
  img.alt = item.alt || '';
  img.decoding = 'async';
  img.loading = 'lazy';
  img.width = item.w; img.height = item.h;
  if (!item.src) { img.src = placeholderSVG(item, label); return img; }
  if (large || !item.thumb) {
    img.src = url(item.src);
  } else {
    // grid: the small version normally, the large one for wide tiles or sharp screens
    img.src = url(item.thumb);
    img.srcset = `${url(item.thumb)} ${item.thumbW || 480}w, ${url(item.src)} ${item.w}w`;
    img.sizes = tileW ? `${Math.round(tileW)}px` : '50vw';
  }
  return img;
}

// Grid videos play silently while on screen and pause when they leave it.
const watcher = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
  for (const e of entries) {
    const v = e.target;
    if (e.isIntersecting) v.play().catch(() => {}); else v.pause();
  }
}, { threshold: 0.25 }) : null;

export function watchVideo(el) {
  if (watcher && el.tagName === 'VIDEO') watcher.observe(el);
}
