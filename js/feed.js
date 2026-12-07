// Signal, the main feed: a masonry grid of posts that shuffles each visit and never runs out.
// Posts you've already scrolled past (js/seen.js) go to the back: unseen ones come first, every visit.
// Forum threads, marketplace listings, ads and the odd lost signal are woven in between posts.
// The feed is built in batches. Each batch is its own block of columns, so a full-width
// banner ad can sit between batches, and blocks far off screen are skipped by the browser.
import { mediaEl, watchVideo } from './media.js';
import { avatarEl } from './ui.js';
import { threadCardHTML } from './forum.js';
import { lotPicHTML, priceText } from './market.js';
import { adEl } from './ads.js';
import { esc, reducedMotion } from './util.js';
import { t as tr } from './i18n.js';
import { tracker, watch } from './seen.js';

const BATCH = 24;
const PHONE_MAX = 700;      // below this width the visitor chooses 1, 2 or 3 columns
const TARGET_COL = 260;     // on wider screens, about this many pixels per column

let state = { posts: [], accounts: {}, queue: [], chunks: [], extras: {}, decks: {}, n: 0 };
let opts = { phoneCols: 2, showCaptions: true, onOpen: () => {} };
let grid, sentinel, ncols = 2;

// Which seen-list each kind of thing goes on. Teasers share theirs with Crosstalk and Swap Orbit,
// so a thread you met here goes to the back over there too.
const SEEN = { post: 'signal', forum: 'forum', market: 'market', cards: 'ads', banners: 'ads', ad: 'ads' };
const posts = () => tracker('signal');

// Fill up the post queue: posts you haven't seen first, and nothing that's already waiting in it.
function refill() {
  const waiting = new Set(state.queue.map(p => p.id));
  state.queue.push(...posts().order(state.posts.filter(p => !waiting.has(p.id))));
}
function nextPost(k = 0) {
  if (state.queue.length <= k) refill();
  const p = state.queue.splice(k, 1)[0];
  posts().deal(p.id);
  return p;
}

// Take the next item from a deck (unseen first), dealing a fresh one when it runs out.
function draw(name) {
  const src = state.extras[name] || [];
  if (!src.length) return null;
  const seen = tracker(SEEN[name]);
  if (!state.decks[name]?.length) state.decks[name] = seen.order(src);
  const v = state.decks[name].shift();
  seen.deal(v.id);
  return v;
}

function columnCount() {
  const w = grid.clientWidth || window.innerWidth;
  if (window.innerWidth < PHONE_MAX) return opts.phoneCols;
  return Math.max(2, Math.min(8, Math.floor(w / TARGET_COL)));
}

// ---------- tiles ----------
function postTile(post) {
  const first = post.items[0];
  const tile = document.createElement('button');
  tile.className = 'tile';
  tile.type = 'button';
  const n = state.accounts[post.account]?.name;
  const who = n && n !== 'unknown' ? n : post.account;
  tile.setAttribute('aria-label', tr('{title} by {who}', { title: post.title || tr('Post'), who }) + (post.items.length > 1 ? tr(', {n} items', { n: post.items.length }) : ''));

  const media = document.createElement('div');
  media.className = 'media';
  media.style.aspectRatio = `${first.w} / ${first.h}`;   // reserves space before it loads
  const el = mediaEl(first, { tileW: (grid.clientWidth || window.innerWidth) / ncols });
  media.append(el);
  watchVideo(el);
  if (el.tagName === 'VIDEO') staticOnLoop(el, media);

  if (post.items.length > 1) {
    const b = document.createElement('span');
    b.className = 'badge';
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="13" height="13" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/></svg>${post.items.length}`;
    media.append(b);
  } else if (first.type === 'video') {
    const b = document.createElement('span');
    b.className = 'badge';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
    media.append(b);
  }
  if (post.sponsored) {
    const s = document.createElement('span');
    s.className = 'badge left';
    s.textContent = tr('Sponsored');
    media.append(s);
  }
  tile.append(media);

  if (post.title || post.caption) {
    const meta = document.createElement('div');
    meta.className = 'meta';
    const w = document.createElement('div');
    w.className = 'who';
    const h = document.createElement('span');
    h.textContent = post.account;
    const code = document.createElement('span');
    code.className = 'code';
    code.textContent = 'TX-' + post.id.replace(/\D/g, '').padStart(4, '0');
    w.append(avatarEl(post.account), h, code);
    meta.append(w);
    if (post.title) { const t = document.createElement('div'); t.className = 't'; t.textContent = post.title; meta.append(t); }
    if (post.caption) { const c = document.createElement('div'); c.className = 'c'; c.textContent = post.caption; meta.append(c); }
    tile.append(meta);
  }
  tile.addEventListener('click', () => { posts().mark(post.id); opts.onOpen(post); });
  return watch(tile, 'signal', post.id);
}

// A burst of static each time a grid video loops back to the start.
function staticOnLoop(v, box) {
  let last = 0;
  v.addEventListener('timeupdate', () => {
    if (v.currentTime + 0.05 < last && !reducedMotion()) {
      box.classList.remove('burst'); void box.offsetWidth; box.classList.add('burst');
    }
    last = v.currentTime;
  });
}

function forumTile(t) {
  const a = document.createElement('a');
  a.className = 'woven woven-forum';
  a.href = `#/forum/t/${t.id}`;
  a.innerHTML = `<span class="woven-label">${tr('Crosstalk')}</span>${threadCardHTML(t, { teaser: true })}`;
  return watch(a, 'forum', t.id);
}

function marketTile(l) {
  const a = document.createElement('a');
  a.className = 'woven woven-market';
  a.href = `#/market/m/${l.id}`;
  a.innerHTML = `<span class="woven-label">${tr('Swap Orbit')}</span>
    <div class="lot-pic">${lotPicHTML(l)}</div>
    <div class="wm-text paper"><span class="price-tag">${esc(priceText(l))}</span><b>${esc(l.title)}</b><small>${esc(l.seller)} · ${esc(l.where)}</small></div>`;
  return watch(a, 'market', l.id);
}

const CHANNELS = ['412', '9', '88', '1611', '0', '640', '3'];
function glitchTile() {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'glitch';
  const ch = CHANNELS[Math.floor(Math.random() * CHANNELS.length)];
  b.setAttribute('aria-label', tr('Signal lost. Tap to retune.'));
  b.innerHTML = `<span class="g-snow" aria-hidden="true"></span><span class="g-bars" aria-hidden="true"></span>
    <span class="g-text"><b>${tr('Signal lost')}</b><span>${tr('Channel {ch} · retuning…', { ch })}</span><small>${tr('Tap to retune')}</small></span>`;
  b.addEventListener('click', () => {
    // swap the lost signal for a real post, one you haven't seen if there are any left
    const p = nextPost();
    const t = postTile(p);
    t.classList.add('retuned');
    b.replaceWith(t);
  });
  return b;
}

function tileFor(item) {
  if (item.kind === 'forum') return forumTile(item.v);
  if (item.kind === 'market') return marketTile(item.v);
  if (item.kind === 'ad') return watch(adEl(item.v, 'card'), 'ads', item.v.id);
  if (item.kind === 'glitch') return glitchTile();
  return postTile(item.v);
}

// Height estimate in "column widths", so tiles can be placed without measuring the page.
function estimate(item) {
  if (item.kind === 'forum') return 0.62 + Math.min(0.4, item.v.title.length / 160) + (ncols > 2 ? 0.25 : 0);
  if (item.kind === 'market') return 1.32;
  if (item.kind === 'ad') return 1.3;
  if (item.kind === 'glitch') return 0.8;
  const f = item.v.items[0];
  return f.h / f.w + (opts.showCaptions && (item.v.title || item.v.caption) ? 0.28 : 0) + 0.04;
}

// ---------- batches ----------
function makeBatch() {
  const items = [];
  for (let i = 0; i < BATCH; i++) {
    items.push({ kind: 'post', v: nextPost() });   // at the end it deals again, longest-seen first, and carries on
  }
  // weave in the other feeds at random spots (never in the first few tiles of the first batch)
  const add = (kind, v) => { if (v || kind === 'glitch') items.splice(4 + Math.floor(Math.random() * (items.length - 4)), 0, { kind, v }); };
  add('forum', draw('forum'));
  add('forum', draw('forum'));
  add('market', draw('market'));
  add('market', draw('market'));
  add('ad', draw('cards'));
  if (state.n % 2 === 1) add('glitch');
  state.n++;
  return { items, banner: state.n > 1 ? draw('banners') : null };
}

function renderBatch(b) {
  const frag = document.createDocumentFragment();
  if (b.banner) {
    const wrap = document.createElement('div');
    wrap.className = 'banner-row';
    wrap.append(watch(adEl(b.banner, 'banner'), 'ads', b.banner.id));
    frag.append(wrap);
  }
  const block = document.createElement('div');
  block.className = `chunk cols-${ncols}` + (opts.showCaptions ? '' : ' no-captions');
  const cols = Array.from({ length: ncols }, () => { const c = document.createElement('div'); c.className = 'col'; block.append(c); return c; });
  const heights = new Array(ncols).fill(0);
  for (const it of b.items) {
    let i = 0;
    for (let k = 1; k < ncols; k++) if (heights[k] < heights[i] - 0.01) i = k;
    cols[i].append(tileFor(it));
    heights[i] += estimate(it);
  }
  frag.append(block);
  grid.append(frag);
  b.block = block;
  level(b);
}

function level(b) {
  b.block.style.contentVisibility = 'visible';   // so it can be measured
  balance(b, [...b.block.children]);
  b.block.style.contentVisibility = '';
}

// Estimates aren't perfect, so measure the real columns and top up the short ones,
// so the batch ends roughly level instead of leaving a big gap above the next banner.
function balance(b, cols) {
  for (let guard = 0; guard < 16; guard++) {
    const hs = cols.map(c => c.offsetHeight);
    const colW = cols[0].offsetWidth;
    if (!colW) return;                       // feed not on screen
    const min = Math.min(...hs), i = hs.indexOf(min);
    const gap = (Math.max(...hs) - min) / colW;
    if (gap < 0.5) return;
    if (state.queue.length < 8) refill();
    let best = 0, bd = Infinity;
    for (let k = 0; k < 8; k++) {
      const d = Math.abs(estimate({ kind: 'post', v: state.queue[k] }) - gap);
      if (d < bd) { bd = d; best = k; }
    }
    const it = { kind: 'post', v: nextPost(best) };
    b.items.push(it);
    cols[i].append(tileFor(it));
  }
}

function rebuild() {
  ncols = columnCount();
  grid.replaceChildren();
  grid.className = 'grid-stack' + (opts.showCaptions ? '' : ' no-captions');
  for (const b of state.chunks) renderBatch(b);
}

function more() {
  const b = makeBatch();
  state.chunks.push(b);
  renderBatch(b);
}

export function initFeed(data, options) {
  Object.assign(opts, options);
  grid = document.getElementById('grid');
  sentinel = document.getElementById('sentinel');
  state.posts = data.posts;
  state.accounts = data.accounts;
  const ex = options.extras || {};
  state.extras = {
    forum: ex.forum || [],
    market: (ex.market || []).filter(l => l.label !== 'taken'),
    cards: (ex.ads || []).filter(a => a.kind === 'card'),
    banners: (ex.ads || []).filter(a => a.kind === 'banner'),
  };
  state.queue = [];
  refill();
  rebuild();
  more();
  // text changes height slightly once the fonts arrive, so level the first batch again
  document.fonts?.ready.then(() => state.chunks.forEach(level));

  const io = new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) {
      more();
      // look again, in case the new batch still didn't reach the bottom of the screen
      requestAnimationFrame(() => { io.unobserve(sentinel); io.observe(sentinel); });
    }
  }, { rootMargin: '1200px 0px' });
  io.observe(sentinel);

  let last = columnCount(), t;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => { const n = columnCount(); if (n !== last) { last = n; rebuild(); } }, 150);
  });
}

// when the Signal tab comes back into view, level any batches built while it was hidden
export function feedShown() { if (grid) state.chunks.forEach(level); }

export function setFeedOptions(o) {
  Object.assign(opts, o);
  if (grid) rebuild();
}
