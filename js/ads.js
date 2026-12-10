// Ads in the Signal feed. Drawn in code (six looks), and none of them go anywhere.
import { esc, hash } from './util.js';
import { avatarEl } from './ui.js';
import { t, N } from './i18n.js';
import { url } from './media.js';

let ads = [], dlg;
const WHY = [
  N('Because you have eyes.'),
  N("Because it's Thursday somewhere."),
  N('Because you looked at a moon once.'),
  N('Because Ysolde said you would be interested.'),
  N('Because the signal was weak and this got through.'),
  N('Because a kettle mentioned you.'),
];

export function initAds(list) {
  ads = list || [];
  dlg = document.getElementById('ad-viewer');
}
export const allAds = () => ads;

function artHTML(ad, big = false) {
  // ad art (img: in ads.txt) sits behind the words; the button or sheet already names the ad
  const pic = ad.img ? `<img class="ad-img" src="${esc(url(ad.img))}" alt="" loading="lazy" decoding="async">` : '';
  return `<div class="ad-art style-${ad.style % 6}${big ? ' big' : ''}${pic ? ' has-img' : ''}">${pic}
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
  b.setAttribute('aria-label', t('Advert: {brand}. {tagline}', { brand: ad.brand, tagline: ad.tagline }));
  b.innerHTML = `${artHTML(ad)}<span class="ad-label">${t('Sponsored')}</span>`;
  b.addEventListener('click', () => openAd(ad));
  return b;
}

export function openAd(ad) {
  const box = dlg.querySelector('.ad-box');
  box.innerHTML = `${artHTML(ad, true)}
    <div class="ad-info">
      ${ad.by ? `<p class="ad-by"><span class="av-slot"></span>${t('Paid for by {who}', { who: `<b>${esc(ad.by)}</b>` })}</p>` : `<p class="ad-by">${t('Sponsored')}</p>`}
      ${ad.body ? `<p>${esc(ad.body)}</p>` : ''}
      <details><summary>${t('Why am I seeing this?')}</summary><p>${esc(t(WHY[hash(ad.id) % WHY.length]))}</p></details>
      <p class="fine-ink">${esc(t("Pretend advert. {brand} isn't real and nothing here is for sale.", { brand: ad.brand }))}</p>
    </div>`;
  const slot = box.querySelector('.av-slot');
  if (slot) slot.replaceWith(avatarEl(ad.by));
  dlg.showModal();
}
