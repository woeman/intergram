// The Feed: a masonry grid of posts that shuffles each visit and never runs out.
import { mediaEl, watchVideo } from './media.js';
import { avatarEl } from './ui.js';

const BATCH = 24;
const PHONE_MAX = 700;      // below this width the visitor chooses 1, 2 or 3 columns
const TARGET_COL = 260;     // on wider screens, about this many pixels per column

let state = { posts: [], accounts: {}, queue: [], rendered: [], cols: [], heights: [], seq: 0 };
let opts = { phoneCols: 2, showCaptions: true, onOpen: () => {} };
let grid, sentinel;

function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function columnCount() {
  const w = grid.clientWidth || window.innerWidth;
  if (window.innerWidth < PHONE_MAX) return opts.phoneCols;
  return Math.max(2, Math.min(8, Math.floor(w / TARGET_COL)));
}

function tileEl(post) {
  const first = post.items[0];
  const tile = document.createElement('button');
  tile.className = 'tile';
  tile.type = 'button';
  const n = state.accounts[post.account]?.name;
  const who = n && n !== 'unknown' ? n : post.account;
  tile.setAttribute('aria-label', `${post.title || 'Post'} by ${who}${post.items.length > 1 ? `, ${post.items.length} items` : ''}`);

  const media = document.createElement('div');
  media.className = 'media';
  media.style.aspectRatio = `${first.w} / ${first.h}`;   // reserves space before it loads
  const el = mediaEl(first, { tileW: (grid.clientWidth || window.innerWidth) / state.cols.length });
  media.append(el);
  watchVideo(el);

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
    s.textContent = 'Sponsored';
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
  tile.addEventListener('click', () => opts.onOpen(post));
  return tile;
}

// Height estimate in "column widths", so we can place tiles without measuring the page.
function estimate(post) {
  const f = post.items[0];
  return f.h / f.w + (opts.showCaptions && (post.title || post.caption) ? 0.28 : 0) + 0.04;
}

function place(post) {
  let i = 0;
  for (let k = 1; k < state.heights.length; k++) if (state.heights[k] < state.heights[i] - 0.01) i = k;
  state.cols[i].append(tileEl(post));
  state.heights[i] += estimate(post);
}

function buildColumns() {
  const n = columnCount();
  grid.replaceChildren();
  grid.className = `grid cols-${n}` + (opts.showCaptions ? '' : ' no-captions');
  state.cols = Array.from({ length: n }, () => { const c = document.createElement('div'); c.className = 'col'; grid.append(c); return c; });
  state.heights = new Array(n).fill(0);
  for (const p of state.rendered) place(p);
}

function more() {
  for (let i = 0; i < BATCH; i++) {
    if (!state.queue.length) state.queue = shuffle(state.posts);   // the end: reshuffle and carry on
    const p = state.queue.shift();
    state.rendered.push(p);
    place(p);
  }
}

export function initFeed(data, options) {
  Object.assign(opts, options);
  grid = document.getElementById('grid');
  sentinel = document.getElementById('sentinel');
  state.posts = data.posts;
  state.accounts = data.accounts;
  state.queue = shuffle(data.posts);
  buildColumns();
  more();

  new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) more();
  }, { rootMargin: '1200px 0px' }).observe(sentinel);

  let last = columnCount(), t;
  window.addEventListener('resize', () => {
    clearTimeout(t);
    t = setTimeout(() => { const n = columnCount(); if (n !== last) { last = n; buildColumns(); } }, 150);
  });
}

export function setFeedOptions(o) {
  Object.assign(opts, o);
  if (grid) buildColumns();
}
