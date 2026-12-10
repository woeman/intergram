// Swap Orbit: the marketplace. Cosmic junk for sale and the haggling that goes with it.
// Routes:  #/market   #/market/m/<listing id>
import { avatarEl, accountName } from './ui.js';
import { url } from './media.js';
import { load, save } from './store.js';
import { esc, ageWords, ageShort, hash } from './util.js';
import { t, N, tn, fmtNum } from './i18n.js';
import { registerSpace, talkHTML, fillAvatars, focusComment } from './talk.js';
import { tracker, watchIn } from './seen.js';

let data = { listings: [] }, posts = {}, view;
let filter = load('marketFilter', 'all');
let saved = load('saved', {});

const FILTERS = [
  ['all', N('Everything')],
  ['free', N('Free and swaps')],
  ['cheap', N('Under 20 cr')],
  ['fancy', N('100 cr and up')],
  ['saved', N('Saved')],
];

export function initMarket(market, postList) {
  data = market;
  for (const p of postList) posts[p.id] = p;
  view = document.getElementById('view-market');
  view.addEventListener('click', onClick);
  // Listings are a place you can comment: haggle, ask, or just judge it.
  registerSpace(id => id.startsWith('m:'), id => {
    const l = listingById(id.slice(2));
    return l && { by: l.seller, c: 'Swap Orbit', where: t('Swap Orbit'), kind: 'market', title: l.title, base: [],
      people: [l.seller, ...l.chats.map(c => c.with)], regulars: MARKET_REGULARS, guests: ['@kickflip.kreel'],
      link: item => `#/market/m/${l.id}${item ? '/' + item : ''}` };
  });
}

// the locals who hang around the market
const MARKET_REGULARS = ['@thrumbert.p.o', '@moonbag.mavis', '@yield.prophet', '@ferry.desk', '@low.res.witness', '@the.palate',
  '@midnight.magpie', '@postpostpost', '@honk.capital', '@nan.quorra', '@orna.downstairs', '@quickbasic.pat'];

export const listingById = id => data.listings.find(l => l.id === id);
export const listings = () => data.listings;

// "s035:2" -> that picture of that post
export function picOf(l) {
  if (!l.pic) return null;
  const [pid, n] = l.pic.split(':');
  return posts[pid]?.items[Number(n) || 0] || null;
}

export function priceText(l) {
  const words = { free: N('Free'), swap: N('Swap'), wanted: N('Wanted'), taken: N('Taken'), 'not for sale': N('Not for sale') };
  if (l.label) return words[l.label] ? t(words[l.label]) : l.label[0].toUpperCase() + l.label.slice(1);
  return l.price ? t('{n} cr', { n: fmtNum(l.price) }) : t('Free');
}

// A listing with no photo gets a typed index card instead.
function noPhotoHTML(l) {
  const tilt = (hash(l.id) % 7) - 3;
  return `<div class="no-photo paper" style="--tilt:${tilt}deg" aria-hidden="true">
    <span>${t('NO PHOTO')}</span><small>${esc(t([N('ASK THE SELLER'), N('SELLER SAYS IT LOOKS NORMAL'), N('CAMERA IN ORBIT'), N('PHOTO LOST IN TRANSIT'), N('TRUST ME')][hash(l.id) % 5]))}</small>
  </div>`;
}

// A listing's own photos (img: lines in market.txt) are square, with a small version beside each.
const ownPic = (im, large) => `<img src="${esc(url(large ? im.src : im.src.replace(/\.webp$/, '-480.webp')))}" alt="${esc(im.alt || '')}" loading="lazy" decoding="async" width="${large ? 1200 : 480}" height="${large ? 1200 : 480}">`;

export function lotPicHTML(l, { large = false } = {}) {
  if (l.imgs?.length) return ownPic(l.imgs[0], large);
  const pic = picOf(l);
  if (!pic) return noPhotoHTML(l);
  const src = large ? pic.src : (pic.thumb || pic.src);
  return `<img src="${esc(url(src))}" alt="${esc(pic.alt || '')}" loading="lazy" decoding="async" width="${pic.w}" height="${pic.h}">`;
}

// Any further photos, shown under the main one on the listing page (the borrowed Signal picture comes last).
function morePicsHTML(l) {
  const more = (l.imgs || []).slice(1).map(im => ownPic(im, true));
  const pic = l.imgs?.length && picOf(l);
  if (pic) more.push(`<img src="${esc(url(pic.src))}" alt="${esc(pic.alt || '')}" loading="lazy" decoding="async" width="${pic.w}" height="${pic.h}">`);
  return more.length ? `<div class="lf-more">${more.join('')}</div>` : '';
}

function stamp(l) {
  if (l.label === 'taken') return `<span class="stamp">${t('Taken')}</span>`;
  if (l.label === 'wanted') return `<span class="stamp blue">${t('Wanted')}</span>`;
  if (l.was && l.was < l.price) return `<span class="stamp">${t('Price up')}</span>`;
  if (l.was && l.was > l.price) return `<span class="stamp blue">${t('Reduced')}</span>`;
  return '';
}

export function lotCardHTML(l) {
  return `<a class="lot" href="#/market/m/${l.id}" data-seen="market|${esc(l.id)}">
    <div class="lot-pic">${lotPicHTML(l)}${stamp(l)}</div>
    <div class="lot-text">
      <span class="price-tag">${esc(priceText(l))}</span>
      <h3>${esc(l.title)}</h3>
      <small>${esc(l.where)} · ${esc(ageShort(l.posted))}</small>
    </div>
  </a>`;
}

function pass(l) {
  if (filter === 'free') return !l.price;
  if (filter === 'cheap') return l.price > 0 && l.price < 20;
  if (filter === 'fancy') return l.price >= 100;
  if (filter === 'saved') return !!saved[l.id];
  return true;
}

// The order of the listings, dealt once per visit: ones you haven't scrolled past before come first
// (shuffled), and the ones you have go to the back. It stays put for the visit so Back finds your place.
let lotOrder = null;
function listHTML() {
  lotOrder ||= tracker('market').order(data.listings);
  const shown = lotOrder.filter(pass);
  return `<div class="feed-head"><h1>${t('Swap Orbit')}</h1><p class="lede">${t('Second-hand bits from across the sector. Prices are in galaxy credits. Haggling is expected and, in some cases, endless.')}</p></div>
    <nav class="chips" aria-label="${t('Show')}">
      ${FILTERS.map(([k, label]) => `<button class="chip" data-filter="${k}" aria-pressed="${filter === k}">${t(label)}</button>`).join('')}
    </nav>
    ${shown.length ? `<div class="lots">${shown.map(lotCardHTML).join('')}</div>`
      : `<p class="empty paper">${filter === 'saved' ? t('Nothing saved yet. Tap the star on a listing to keep it here.') : t('Nothing here right now.')}</p>`}`;
}

function chatHTML(l, chat) {
  const msgs = chat.messages.map((m, i) => {
    const mine = m.by === l.seller;
    const prev = chat.messages[i - 1];
    const showWho = !prev || prev.by !== m.by;
    return `<li class="bubble ${mine ? 'seller' : 'buyer'}${showWho ? ' first' : ''}">
      ${showWho ? `<span class="b-who">${esc(m.by)}</span>` : ''}<span class="b-text">${esc(m.text)}</span></li>`;
  }).join('');
  return `<section class="chat">
    <h3><span class="av-slot" data-av="${esc(chat.with)}"></span>${esc(chat.with)} <small>${t('and {seller}', { seller: esc(l.seller) })}</small></h3>
    <ul class="bubbles">${msgs}</ul>
  </section>`;
}

function listingHTML(l) {
  const seller = accountName(l.seller);
  return `<a class="back" href="#/market">‹ ${t('Swap Orbit')}</a>
    <article class="listing-full">
      <div class="lf-pics"><div class="lf-pic">${lotPicHTML(l, { large: true })}${stamp(l)}</div>${morePicsHTML(l)}</div>
      <div class="lf-card paper">
        <div class="lf-top">
          <span class="price-tag big">${esc(priceText(l))}</span>
          ${l.was ? `<s class="was">${t('{n} cr', { n: fmtNum(l.was) })}</s>` : ''}
          <button class="save-btn" data-save="${l.id}" aria-pressed="${!!saved[l.id]}" aria-label="${t('Save this listing')}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg></button>
        </div>
        <h1>${esc(l.title)}</h1>
        <dl class="facts">
          <div><dt>${t('Condition')}</dt><dd>${esc(l.condition || t('Unknown'))}</dd></div>
          <div><dt>${t('Pick up')}</dt><dd>${esc(l.where)}</dd></div>
          <div><dt>${t('Listed')}</dt><dd>${esc(ageWords(l.posted))}</dd></div>
        </dl>
        <div class="lf-seller"><span class="av-slot" data-av="${esc(l.seller)}"></span>
          <span><b>${esc(l.seller)}</b><small>${esc(seller === 'unknown' ? '' : seller)}</small></span></div>
        <p class="lf-body">${esc(l.body)}</p>
        <button class="text-btn" data-message>${t('Message the seller')}</button>
        <p class="msg-note" hidden>${t("Messages can't cross between dimensions, sorry. You can still read everyone else's below.")}</p>
      </div>
      ${l.chats.length ? `<div class="lf-chats"><h2 class="cmt-count">${tn(l.chats.length, 'One conversation about this', '{n} conversations about this')}</h2>
        ${l.chats.map(c => chatHTML(l, c)).join('')}</div>` : ''}
      <div class="lf-talk">${talkHTML(`m:${l.id}`, { by: l.seller, placeholder: t('Ask about it, haggle, or judge it out loud…'),
        empty: t('No public comments yet. Someone will ask if it’s still available.') })}</div>
    </article>`;
}

function onClick(e) {
  const f = e.target.closest('[data-filter]');
  if (f) { filter = f.dataset.filter; save('marketFilter', filter); show([]); return; }
  const s = e.target.closest('[data-save]');
  if (s) {
    const id = s.dataset.save;
    if (saved[id]) delete saved[id]; else saved[id] = true;
    save('saved', saved);
    s.setAttribute('aria-pressed', !!saved[id]);
    return;
  }
  if (e.target.closest('[data-message]')) view.querySelector('.msg-note').hidden = false;
}

export function show(rest = []) {
  const l = rest[0] === 'm' && listingById(rest[1]);
  view.innerHTML = `<div class="market-wrap">${l ? listingHTML(l) : listHTML()}</div>`;
  document.title = l ? `${l.title} · ${t('Swap Orbit')} · Intergram` : `${t('Swap Orbit')} · Intergram`;
  fillAvatars(view);
  if (l) tracker('market').mark(l.id); else watchIn(view);
  if (l && rest[2]) focusComment(view, rest[2]);
}
