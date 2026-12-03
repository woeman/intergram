// Crosstalk: the forum. Communities, threads, votes and nested comments that fold away.
// Routes:  #/forum   #/forum/c/<community>   #/forum/t/<thread id>
import { avatarEl, accountName } from './ui.js';
import { load, save } from './store.js';
import { esc, fmtCount, ageMinutes, ageWords, hash } from './util.js';

let data = { communities: [], threads: [] };
let view, votes = load('votes', {}), joined = load('joined', {});
let sort = load('forumSort', 'hot');

const comm = id => data.communities.find(c => c.id === id);
const countComments = cs => cs.reduce((n, c) => n + 1 + countComments(c.replies), 0);

export function initForum(forum) {
  data = forum;
  view = document.getElementById('view-forum');
  view.addEventListener('click', onClick);
}

export const threadById = id => data.threads.find(t => t.id === id);
export const forumThreads = () => data.threads;
export const commentCount = t => countComments(t.comments);

// ---------- votes (saved on this device) ----------
function voteBox(key, base, small = false) {
  const mine = votes[key] || 0;
  return `<div class="vote${small ? ' small' : ''}" data-key="${esc(key)}" data-base="${base}">
    <button class="up" data-dir="1" aria-pressed="${mine === 1}" aria-label="Vote up"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5l7 9h-4v5H9v-5H5z"/></svg></button>
    <span class="n" aria-live="polite">${fmtCount(base + mine)}</span>
    <button class="down" data-dir="-1" aria-pressed="${mine === -1}" aria-label="Vote down"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19l-7-9h4V5h6v5h4z"/></svg></button>
  </div>`;
}

function castVote(box, dir) {
  const key = box.dataset.key;
  const next = votes[key] === dir ? 0 : dir;
  if (next) votes[key] = next; else delete votes[key];
  save('votes', votes);
  box.querySelector('.up').setAttribute('aria-pressed', next === 1);
  box.querySelector('.down').setAttribute('aria-pressed', next === -1);
  box.querySelector('.n').textContent = fmtCount(Number(box.dataset.base) + next);
  box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
}

function onClick(e) {
  const v = e.target.closest('.vote button');
  if (v) { e.preventDefault(); castVote(v.closest('.vote'), Number(v.dataset.dir)); return; }
  const fold = e.target.closest('[data-fold]');
  if (fold) {
    const li = fold.closest('.cmt');
    const shut = li.classList.toggle('folded');
    li.querySelector(':scope > .cmt-head [data-fold]').setAttribute('aria-expanded', !shut);
    return;
  }
  const s = e.target.closest('[data-sort]');
  if (s) { sort = s.dataset.sort; save('forumSort', sort); show(currentRest); return; }
  const j = e.target.closest('[data-join]');
  if (j) {
    const id = j.dataset.join;
    if (joined[id]) delete joined[id]; else joined[id] = true;
    save('joined', joined);
    j.setAttribute('aria-pressed', !!joined[id]);
    j.textContent = joined[id] ? 'Tuned in' : 'Tune in';
  }
}

// ---------- the list of threads ----------
function sorted(list) {
  const a = list.slice();
  if (sort === 'new') a.sort((x, y) => ageMinutes(x.age) - ageMinutes(y.age));
  else if (sort === 'top') a.sort((x, y) => y.votes - x.votes);
  else a.sort((x, y) => hot(y) - hot(x));
  return a;
}
const hot = t => (t.votes + 40 * countComments(t.comments)) / Math.pow(ageMinutes(t.age) / 60 + 2, 1.2);

export function threadCardHTML(t, { teaser = false } = {}) {
  const c = comm(t.c);
  const n = countComments(t.comments);
  return `<article class="thread-card paper${teaser ? ' teaser' : ''}">
    ${teaser ? '' : voteBox(t.id, t.votes)}
    <${teaser ? 'div' : 'a'} class="thread-link"${teaser ? '' : ` href="#/forum/t/${t.id}"`}>
      <small class="kicker"><b>${esc(t.c)}</b> · ${esc(t.by)} · ${esc(t.age)}</small>
      <h2>${esc(t.title)}</h2>
      ${t.body ? `<p class="excerpt">${esc(t.body)}</p>` : ''}
      <span class="tmeta"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v10H10l-4 4v-4H4z"/></svg>${n} ${n === 1 ? 'comment' : 'comments'}${teaser ? ` · ▲ ${fmtCount(t.votes)}` : ''}${c && !teaser ? ` <span class="cname">${esc(c.name)}</span>` : ''}</span>
    </${teaser ? 'div' : 'a'}>
  </article>`;
}

function listHTML(cid) {
  const c = cid && comm(cid);
  const threads = sorted(c ? data.threads.filter(t => t.c === cid) : data.threads);
  const chips = `<nav class="chips" aria-label="Communities">
    <a href="#/forum" class="chip"${!c ? ' aria-current="page"' : ''}>All channels</a>
    ${data.communities.map(x => `<a href="#/forum/${x.id}" class="chip"${c && c.id === x.id ? ' aria-current="page"' : ''}>${esc(x.id)}</a>`).join('')}
  </nav>`;
  const head = c
    ? `<header class="comm-head paper">
        <div><h2>${esc(c.id)}</h2><p>${esc(c.blurb)}</p>
        <small>${fmtCount(800 + hash(c.id) % 90000)} listeners · ${threads.length} threads</small></div>
        <button class="text-btn" data-join="${esc(c.id)}" aria-pressed="${!!joined[c.id]}">${joined[c.id] ? 'Tuned in' : 'Tune in'}</button>
      </header>`
    : '';
  const sorts = `<div class="sorts" role="group" aria-label="Sort threads">
    ${[['hot', 'Hot'], ['new', 'New'], ['top', 'Top']].map(([k, l]) => `<button data-sort="${k}" aria-pressed="${sort === k}">${l}</button>`).join('')}
  </div>`;
  return `<div class="feed-head"><h1>Crosstalk</h1><p class="lede">Overheard on the galaxy's message boards. Votes are saved on this device only.</p></div>
    ${chips}${head}${sorts}
    <div class="thread-list">${threads.map(t => threadCardHTML(t)).join('')}</div>`;
}

// ---------- one thread and its comments ----------
function commentHTML(c, key, depth) {
  const n = countComments(c.replies);
  return `<li class="cmt${depth >= 5 ? ' deep' : ''}" style="--d:${depth}">
    <button class="rail" data-fold tabindex="-1" aria-hidden="true"></button>
    <div class="cmt-head">
      <span class="av-slot" data-av="${esc(c.by)}"></span>
      <b class="by${c.by === currentAuthor ? ' op' : ''}">${esc(c.by)}</b>${c.by === currentAuthor ? '<span class="op-tag">OP</span>' : ''}
      <button class="fold" data-fold aria-expanded="true" aria-label="Fold this comment${n ? ` and ${n} ${n === 1 ? 'reply' : 'replies'}` : ''}">
        <span class="when-open">–</span><span class="when-shut">+ ${n ? `${n} more` : 'show'}</span>
      </button>
    </div>
    <div class="cmt-body">
      <p>${esc(c.text)}</p>
      ${voteBox(key, c.votes, true)}
    </div>
    ${c.replies.length ? `<ul class="cmts">${c.replies.map((r, i) => commentHTML(r, `${key}.${i}`, depth + 1)).join('')}</ul>` : ''}
  </li>`;
}

let currentAuthor = '';
function threadHTML(t) {
  const c = comm(t.c);
  currentAuthor = t.by;
  const n = countComments(t.comments);
  return `<a class="back" href="#/forum/${esc(t.c)}">‹ ${esc(t.c)}</a>
    <article class="thread-full paper">
      ${voteBox(t.id, t.votes)}
      <div class="tf-main">
        <small class="kicker"><b>${esc(t.c)}</b>${c ? ` · ${esc(c.name)}` : ''}</small>
        <div class="tf-who"><span class="av-slot" data-av="${esc(t.by)}"></span><span><b>${esc(t.by)}</b><small>${esc(accountName(t.by) === 'unknown' ? '' : accountName(t.by))} · ${esc(ageWords(t.age))}</small></span></div>
        <h1>${esc(t.title)}</h1>
        ${t.body ? `<div class="tf-body">${t.body.split(/\n\n+/).map(p => `<p>${esc(p)}</p>`).join('')}</div>` : ''}
      </div>
    </article>
    <h2 class="cmt-count">${n} ${n === 1 ? 'comment' : 'comments'}</h2>
    <p class="fine-ink">Tap the line beside a comment to fold it away.</p>
    <ul class="cmts top">${t.comments.map((r, i) => commentHTML(r, `${t.id}/${i}`, 0)).join('')}</ul>`;
}

function fillAvatars(root) {
  for (const s of root.querySelectorAll('.av-slot')) s.replaceWith(avatarEl(s.dataset.av));
}

let currentRest = [];
export function show(rest = []) {
  currentRest = rest;
  let html;
  if (rest[0] === 't' && threadById(rest[1])) {
    const t = threadById(rest[1]);
    html = threadHTML(t);
    document.title = `${t.title} · Crosstalk · Intergram`;
  } else {
    const cid = rest[0] === 'c' && rest[1] ? 'c/' + rest[1] : null;
    html = listHTML(cid && comm(cid) ? cid : null);
    document.title = 'Crosstalk · Intergram';
  }
  view.innerHTML = `<div class="forum-wrap">${html}</div>`;
  fillAvatars(view);
}
