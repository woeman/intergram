// Ads in the Signal feed. Drawn in code (six looks), and none of them go anywhere.
import { esc, hash } from './util.js';
import { avatarEl } from './ui.js';

let ads = [], dlg;
const WHY = [
  'Because you have eyes.',
  "Because it's Thursday somewhere.",
  'Because you looked at a moon once.',
  'Because Ysolde said you would be interested.',
  'Because the signal was weak and this got through.',
  'Because a kettle mentioned you.',
];

export function initAds(list) {
  ads = list || [];
  dlg = document.getElementById('ad-viewer');
}
export const allAds = () => ads;

function artHTML(ad, big = false) {
  return `<div class="ad-art style-${ad.style % 6}${big ? ' big' : ''}">
    <span class="ad-brand">${esc(ad.brand)}</span>
    <span class="ad-tag">${esc(ad.tagline)}</span>
    ${ad.offer ? `<span class="ad-offer"><span>${esc(ad.offer)}</span></span>` : ''}
    ${ad.small ? `<span class="ad-small">${esc(ad.small)}</span>` : ''}
  </div>`;
}

// kind "card" sits in the grid; "banner" runs across the whole feed between batches.
export function adEl(ad, kind = ad.kind) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `ad ad-${kind}`;
  b.setAttribute('aria-label', `Advert: ${ad.brand}. ${ad.tagline}`);
  b.innerHTML = `${artHTML(ad)}<span class="ad-label">Sponsored</span>`;
  b.addEventListener('click', () => openAd(ad));
  return b;
}

export function openAd(ad) {
  const box = dlg.querySelector('.ad-box');
  box.innerHTML = `${artHTML(ad, true)}
    <div class="ad-info">
      ${ad.by ? `<p class="ad-by"><span class="av-slot"></span>Paid for by <b>${esc(ad.by)}</b></p>` : '<p class="ad-by">Sponsored</p>'}
      ${ad.body ? `<p>${esc(ad.body)}</p>` : ''}
      <details><summary>Why am I seeing this?</summary><p>${esc(WHY[hash(ad.id) % WHY.length])}</p></details>
      <p class="fine-ink">Pretend advert. ${esc(ad.brand)} isn't real and nothing here is for sale.</p>
    </div>`;
  const slot = box.querySelector('.av-slot');
  if (slot) slot.replaceWith(avatarEl(ad.by));
  dlg.showModal();
}
