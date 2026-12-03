// Swap Orbit: the marketplace. Cosmic junk for sale and the haggling that goes with it.
// Routes:  #/market   #/market/m/<listing id>
import { avatarEl, accountName } from './ui.js';
import { url } from './media.js';
import { load, save } from './store.js';
import { esc, ageWords, hash } from './util.js';
import { registerSpace, talkHTML, fillAvatars, focusComment } from './talk.js';

let data = { listings: [] }, posts = {}, view;
let filter = load('marketFilter', 'all');
let saved = load('saved', {});

const FILTERS = [
  ['all', 'Everything'],
  ['free', 'Free and swaps'],
  ['cheap', 'Under 20 cr'],
  ['fancy', '100 cr and up'],
  ['saved', 'Saved'],
];

export function initMarket(market, postList) {
  data = market;
  for (const p of postList) posts[p.id] = p;
  view = document.getElementById('view-market');
  view.addEventListener('click', onClick);
  // Listings are a place you can comment: haggle, ask, or just judge it.
  registerSpace(id => id.startsWith('m:'), id => {
    const l = listingById(id.slice(2));
    return l && { by: l.seller, c: 'Swap Orbit', where: 'Swap Orbit', kind: 'market', title: l.title, base: [],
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
  if (l.label) return l.label === 'not for sale' ? 'Not for sale' : l.label[0].toUpperCase() + l.label.slice(1);
  return l.price ? `${l.price.toLocaleString('en-AU')} cr` : 'Free';
}

// A listing with no photo gets a typed index card instead.
function noPhotoHTML(l) {
  const tilt = (hash(l.id) % 7) - 3;
  return `<div class="no-photo paper" style="--tilt:${tilt}deg" aria-hidden="true">
    <span>NO PHOTO</span><small>${esc(['ASK THE SELLER', 'SELLER SAYS IT LOOKS NORMAL', 'CAMERA IN ORBIT', 'PHOTO LOST IN TRANSIT', 'TRUST ME'][hash(l.id) % 5])}</small>
  </div>`;
}

export function lotPicHTML(l, { large = false } = {}) {
  const pic = picOf(l);
  if (!pic) return noPhotoHTML(l);
  const src = large ? pic.src : (pic.thumb || pic.src);
  return `<img src="${esc(url(src))}" alt="${esc(pic.alt || '')}" loading="lazy" decoding="async" width="${pic.w}" height="${pic.h}">`;
}

function stamp(l) {
  if (l.label === 'taken') return '<span class="stamp">Taken</span>';
  if (l.label === 'wanted') return '<span class="stamp blue">Wanted</span>';
  if (l.was && l.was < l.price) return '<span class="stamp">Price up</span>';
  if (l.was && l.was > l.price) return '<span class="stamp blue">Reduced</span>';
  return '';
}

export function lotCardHTML(l) {
  return `<a class="lot" href="#/market/m/${l.id}">
    <div class="lot-pic">${lotPicHTML(l)}${stamp(l)}</div>
    <div class="lot-text">
      <span class="price-tag">${esc(priceText(l))}</span>
      <h3>${esc(l.title)}</h3>
      <small>${esc(l.where)} · ${esc(l.posted)}</small>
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

function listHTML() {
  const shown = data.listings.filter(pass);
  return `<div class="feed-head"><h1>Swap Orbit</h1><p class="lede">Second-hand bits from across the sector. Prices are in galaxy credits. Haggling is expected and, in some cases, endless.</p></div>
    <nav class="chips" aria-label="Show">
      ${FILTERS.map(([k, label]) => `<button class="chip" data-filter="${k}" aria-pressed="${filter === k}">${label}</button>`).join('')}
    </nav>
    ${shown.length ? `<div class="lots">${shown.map(lotCardHTML).join('')}</div>`
      : `<p class="empty paper">${filter === 'saved' ? 'Nothing saved yet. Tap the star on a listing to keep it here.' : 'Nothing here right now.'}</p>`}`;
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
    <h3><span class="av-slot" data-av="${esc(chat.with)}"></span>${esc(chat.with)} <small>and ${esc(l.seller)}</small></h3>
    <ul class="bubbles">${msgs}</ul>
  </section>`;
}

function listingHTML(l) {
  const seller = accountName(l.seller);
  return `<a class="back" href="#/market">‹ Swap Orbit</a>
    <article class="listing-full">
      <div class="lf-pic">${lotPicHTML(l, { large: true })}${stamp(l)}</div>
      <div class="lf-card paper">
        <div class="lf-top">
          <span class="price-tag big">${esc(priceText(l))}</span>
          ${l.was ? `<s class="was">${l.was} cr</s>` : ''}
          <button class="save-btn" data-save="${l.id}" aria-pressed="${!!saved[l.id]}" aria-label="Save this listing">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg></button>
        </div>
        <h1>${esc(l.title)}</h1>
        <dl class="facts">
          <div><dt>Condition</dt><dd>${esc(l.condition || 'Unknown')}</dd></div>
          <div><dt>Pick up</dt><dd>${esc(l.where)}</dd></div>
          <div><dt>Listed</dt><dd>${esc(ageWords(l.posted))}</dd></div>
        </dl>
        <div class="lf-seller"><span class="av-slot" data-av="${esc(l.seller)}"></span>
          <span><b>${esc(l.seller)}</b><small>${esc(seller === 'unknown' ? '' : seller)}</small></span></div>
        <p class="lf-body">${esc(l.body)}</p>
        <button class="text-btn" data-message>Message the seller</button>
        <p class="msg-note" hidden>Messages can't cross between dimensions, sorry. You can still read everyone else's below.</p>
      </div>
      ${l.chats.length ? `<div class="lf-chats"><h2 class="cmt-count">${l.chats.length === 1 ? 'One conversation' : `${l.chats.length} conversations`} about this</h2>
        ${l.chats.map(c => chatHTML(l, c)).join('')}</div>` : ''}
      <div class="lf-talk">${talkHTML(`m:${l.id}`, { by: l.seller, placeholder: 'Ask about it, haggle, or judge it out loud…',
        empty: 'No public comments yet. Someone will ask if it’s still available.' })}</div>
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
  document.title = l ? `${l.title} · Swap Orbit · Intergram` : 'Swap Orbit · Intergram';
  fillAvatars(view);
  if (l && rest[2]) focusComment(view, rest[2]);
}
