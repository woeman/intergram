// Crosstalk: the forum. Communities, threads, votes and nested comments that fold away.
// You can join in too: comment, reply and start threads (js/chatter.js plans the replies).
// Routes:  #/forum   #/forum/c/<community>   #/forum/t/<thread id>[/<comment id>]   #/forum/me
import { avatarEl, accountName } from './ui.js';
import { load, save } from './store.js';
import { esc, fmtCount, ageMinutes, ageWords, hash, reducedMotion } from './util.js';
import * as you from './chatter.js';

let data = { communities: [], threads: [] };
let view, votes = load('votes', {}), joined = load('joined', {});
let sort = load('forumSort', 'hot');

const comm = id => data.communities.find(c => c.id === id);
const countComments = cs => cs.reduce((n, c) => n + 1 + countComments(c.replies), 0);

export function initForum(forum, replies) {
  data = forum;
  view = document.getElementById('view-forum');
  view.addEventListener('click', onClick);
  view.addEventListener('submit', onSubmit);
  view.addEventListener('input', e => { if (e.target.matches('.composer textarea')) grow(e.target); });
  view.addEventListener('keydown', e => {
    // Ctrl or Cmd + Enter sends, like most comment boxes
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches('.composer textarea')) { e.preventDefault(); e.target.form.requestSubmit(); }
  });
  you.initChatter(replies, {
    thread: id => { const t = threadById(id); return t && { by: t.by, c: t.c, people: peopleIn(t) }; },
    regulars: c => regulars(c),
    baseComment,
    isCast: h => !!accountName(h) && accountName(h) !== h,
    name: h => accountName(h),
  });
  you.onChatter(onChatter);
  initDialogs();
}

const baseThread = id => data.threads.find(t => t.id === id);
// one of your own threads, shaped like a written one
function localThread(id) {
  const t = you.myThread(id);
  return t && { ...t, mine: true, votes: you.score(t), age: ageOf(t.at), comments: [] };
}
export const threadById = id => baseThread(id) || localThread(id);
export const forumThreads = () => data.threads;
export const commentCount = t => countComments(t.comments) + you.localCount(t.id);

function ageOf(at) {
  const m = Math.max(0, (Date.now() - at) / 60e3);
  if (m < 1) return 'now';
  if (m < 60) return `${Math.floor(m)}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  if (m < 10080) return `${Math.floor(m / 1440)}d`;
  return `${Math.floor(m / 10080)}w`;
}
const ageText = at => { const a = ageOf(at); return a === 'now' ? 'just now' : ageWords(a); };

// everyone who has spoken in a thread, most talkative first
function peopleIn(t) {
  const n = {};
  const walk = cs => { for (const c of cs) { n[c.by] = (n[c.by] || 0) + 1; walk(c.replies); } };
  n[t.by] = 2;
  walk(t.comments || []);
  return Object.keys(n).sort((a, b) => n[b] - n[a]);
}
const regularsCache = {};
function regulars(cid) {
  if (!cid) return [];
  if (!regularsCache[cid]) {
    const n = {};
    for (const t of data.threads.filter(t => t.c === cid)) for (const h of peopleIn(t)) n[h] = (n[h] || 0) + 1;
    regularsCache[cid] = Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 12);
  }
  return regularsCache[cid];
}
// "t012/0.3.1" -> that written comment
function baseComment(key) {
  const [tid, path] = String(key).split('/');
  const t = baseThread(tid);
  if (!t || path === undefined) return null;
  let list = t.comments, c = null;
  for (const i of path.split('.')) { c = list[Number(i)]; if (!c) return null; list = c.replies; }
  return c;
}

// ---------- votes (saved on this device) ----------
function voteBox(key, base, small = false, live = false) {
  const mine = votes[key] || 0;
  return `<div class="vote${small ? ' small' : ''}" data-key="${esc(key)}" data-base="${base}"${live ? ` data-live="${esc(key)}"` : ''}>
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
  const pts = box.closest('.cmt')?.querySelector(':scope > .cmt-head .pts');
  if (pts) pts.textContent = `${fmtCount(Number(box.dataset.base) + next)} pts`;
  box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
}

function onClick(e) {
  const v = e.target.closest('.vote button');
  if (v) { e.preventDefault(); castVote(v.closest('.vote'), Number(v.dataset.dir)); return; }
  const r = e.target.closest('[data-reply]');
  if (r) { openReply(r); return; }
  const x = e.target.closest('[data-cancel]');
  if (x) { const f = x.closest('form'); f.previousElementSibling?.querySelector?.('[data-reply]')?.focus(); f.remove(); return; }
  const w = e.target.closest('[data-withdraw]');
  if (w) { askWithdraw(w); return; }
  if (e.target.closest('[data-identity]')) { openIdentity(); return; }
  if (e.target.closest('[data-new-thread]')) { openNewThread(e.target.closest('[data-new-thread]').dataset.newThread); return; }
  if (e.target.closest('[data-forget]')) { askForget(e.target.closest('[data-forget]')); return; }
  const all = e.target.closest('[data-fold-all]');
  if (all) { foldAll(all); return; }
  // Fold a comment from its button, the coloured line beside it, or anywhere on its name row
  // (but not when someone is just selecting text).
  const fold = e.target.closest('[data-fold], .cmt-head');
  if (fold && !String(getSelection?.() || '')) { toggleFold(fold.closest('.cmt')); return; }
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

// ---------- folding comments away ----------
function setFold(li, shut) {
  li.classList.toggle('folded', shut);
  li.querySelector(':scope > .cmt-head .fold').setAttribute('aria-expanded', !shut);
}

function toggleFold(li) {
  const shut = !li.classList.contains('folded');
  setFold(li, shut);
  // Folding a long comment can leave its name row above the screen; bring it back into view.
  const head = li.querySelector(':scope > .cmt-head');
  const top = head.getBoundingClientRect().top;
  const bar = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
  if (shut && top < bar + 8) head.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  updateFoldAll();
}

function foldAll(btn) {
  const shut = btn.getAttribute('aria-pressed') !== 'true';
  for (const li of view.querySelectorAll('.cmts.top > .cmt')) setFold(li, shut);
  updateFoldAll();
}

function updateFoldAll() {
  const btn = view.querySelector('[data-fold-all]');
  if (!btn) return;
  const tops = [...view.querySelectorAll('.cmts.top > .cmt')];
  const allShut = tops.length > 0 && tops.every(li => li.classList.contains('folded'));
  btn.setAttribute('aria-pressed', allShut);
  btn.textContent = allShut ? 'Unfold all' : 'Fold all';
}

// ---------- the list of threads ----------
function sorted(list) {
  const a = list.slice();
  if (sort === 'new') a.sort((x, y) => ageMinutes(x.age) - ageMinutes(y.age));
  else if (sort === 'top') a.sort((x, y) => y.votes - x.votes);
  else a.sort((x, y) => hot(y) - hot(x));
  return a;
}
const hot = t => (t.votes + 40 * commentCount(t)) / Math.pow(ageMinutes(t.age) / 60 + 2, 1.2);

export function threadCardHTML(t, { teaser = false } = {}) {
  const c = comm(t.c);
  const n = commentCount(t);
  return `<article class="thread-card paper${teaser ? ' teaser' : ''}${t.mine ? ' yours' : ''}">
    ${teaser ? '' : t.mine ? ownScore(t.id, t.votes) : voteBox(t.id, t.votes)}
    <${teaser ? 'div' : 'a'} class="thread-link"${teaser ? '' : ` href="#/forum/t/${t.id}"`}>
      <small class="kicker"><b>${esc(t.c)}</b> · ${esc(t.by)}${t.mine ? ' <span class="you-tag">You</span>' : ''} · ${esc(t.age)}</small>
      <h2>${esc(t.title)}</h2>
      ${t.body ? `<p class="excerpt">${esc(t.body)}</p>` : ''}
      <span class="tmeta"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v10H10l-4 4v-4H4z"/></svg>${n} ${n === 1 ? 'comment' : 'comments'}${teaser ? ` · ▲ ${fmtCount(t.votes)}` : ''}${c && !teaser ? ` <span class="cname">${esc(c.name)}</span>` : ''}</span>
    </${teaser ? 'div' : 'a'}>
  </article>`;
}

function listHTML(cid) {
  const c = cid && comm(cid);
  const all = [...data.threads, ...you.myThreads().map(t => localThread(t.id))];
  const threads = sorted(c ? all.filter(t => t.c === cid) : all);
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
  const joinIn = `<div class="join-bar">
      <button class="text-btn ink" data-new-thread="${esc(c ? c.id : '')}">Start a thread</button>
      <a class="text-btn ink" href="#/forum/me">Your posts</a>
    </div>`;
  return `<div class="feed-head"><h1>Crosstalk</h1><p class="lede">Overheard on the galaxy's message boards. Join in: comment, reply or start a thread, and the locals will answer in their own time. Everything you write stays on this device.</p></div>
    ${chips}${head}${joinIn}${sorts}
    <div class="thread-list">${threads.map(t => threadCardHTML(t)).join('')}</div>`;
}

// ---------- one thread and its comments ----------
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function commentHTML(c, key, depth) {
  const n = countComments(c.replies);
  const op = c.by === currentAuthor;
  const local = you.childrenOf(key);
  const total = n + local.length;
  return `<li class="cmt${depth >= 5 ? ' deep' : ''}" style="--d:${depth}" data-key="${esc(key)}">
    <button class="rail" data-fold tabindex="-1" aria-hidden="true"></button>
    <div class="cmt-head">
      <span class="av-slot" data-av="${esc(c.by)}"></span>
      <b class="by${op ? ' op' : ''}">${esc(c.by)}</b>${op ? '<span class="op-tag">OP</span>' : ''}
      <span class="shut-note"><span class="pts">${fmtCount(c.votes + (votes[key] || 0))} pts</span>${n ? ` · <span class="hid">${plural(n, 'reply', 'replies')} hidden</span>` : ''}</span>
      <button class="fold" data-fold aria-expanded="true" aria-label="Fold ${esc(c.by)}'s comment${n ? ` and ${plural(n, 'reply', 'replies')}` : ''}">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.2"/><path d="M6 10h8"/><path class="plus" d="M10 6v8"/></svg>
      </button>
    </div>
    <div class="cmt-body">
      <p>${esc(c.text)}</p>
      <div class="cmt-acts">${voteBox(key, c.votes, true)}${replyBtn(c.by)}</div>
    </div>
    ${total ? `<ul class="cmts">${c.replies.map((r, i) => commentHTML(r, `${key}.${i}`, depth + 1)).join('')}${local.map(x => localHTML(x, depth + 1)).join('')}</ul>` : ''}
  </li>`;
}

const replyBtn = by => `<button class="reply-btn" data-reply aria-label="Reply to ${esc(by)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 7L4 12l6 5v-3c4 0 7 1 10 5-1-5-4-9-10-9z"/></svg>Reply</button>`;
const ownScore = (id, n) => `<div class="vote own" data-own="${esc(id)}" aria-label="Points"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5l7 9h-4v5H9v-5H5z"/></svg><span class="n" aria-live="off">${fmtCount(n)}</span></div>`;

// A comment that lives on this device: one of yours, or a character answering you.
function localHTML(x, depth) {
  const kids = you.childrenOf(x.id);
  const n = kids.length;
  const op = x.by === currentAuthor;
  const mine = !!x.mine;
  const pts = you.score(x) + (votes[x.id] || 0);
  const awarded = x.award && x.award.at <= Date.now();
  const gone = you.removed(x);
  return `<li class="cmt local${mine ? ' mine' : ''}${gone ? ' removed' : ''}${depth >= 5 ? ' deep' : ''}" style="--d:${depth}" data-key="${esc(x.id)}">
    <button class="rail" data-fold tabindex="-1" aria-hidden="true"></button>
    <div class="cmt-head">
      <span class="av-slot" data-av="${esc(x.by)}"></span>
      <b class="by${op ? ' op' : ''}">${esc(x.by)}</b>${mine ? '<span class="you-tag">You</span><span class="human-tag" title="Visitor from Earth">Human</span>' : ''}${op ? '<span class="op-tag">OP</span>' : ''}${x.mood === 'remove' ? '<span class="mod-tag">Mod</span>' : ''}
      ${awarded ? `<span class="award" title="${esc(x.award.note)}">✦ ${esc(x.award.name)}</span>` : ''}
      <small class="when">${esc(ageOf(x.at))}</small>
      <span class="shut-note"><span class="pts">${fmtCount(pts)} pts</span>${n ? ` · <span class="hid">${plural(n, 'reply', 'replies')} hidden</span>` : ''}</span>
      <button class="fold" data-fold aria-expanded="true" aria-label="Fold ${esc(x.by)}'s comment${n ? ` and ${plural(n, 'reply', 'replies')}` : ''}">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.2"/><path d="M6 10h8"/><path class="plus" d="M10 6v8"/></svg>
      </button>
    </div>
    <div class="cmt-body">
      ${x.gone ? '<p class="gone">[withdrawn: the signal was pulled back before it reached Gorrowmere]</p>'
        : gone ? `<p class="gone">[removed by ${esc(gone.by)}]</p>` : `<p${x.mood === 'remove' ? ' class="mod-note"' : ''}>${esc(x.text)}</p>`}
      ${awarded ? `<p class="award-note">${esc(x.award.by)} gave this the <b>${esc(x.award.name)}</b> award: ${esc(x.award.note)}</p>` : ''}
      <div class="cmt-acts">
        ${gone ? '' : mine ? ownScore(x.id, pts) : voteBox(x.id, you.score(x), true, true)}
        ${x.gone || gone ? '' : replyBtn(x.by)}
        ${mine && !x.gone ? `<button class="reply-btn quiet" data-withdraw="${esc(x.id)}">Withdraw</button>` : ''}
      </div>
    </div>
    <ul class="cmts">${kids.map(k => localHTML(k, depth + 1)).join('')}</ul>
  </li>`;
}

// ---------- writing: the comment box ----------
function composerHTML(parent, { reply = false, label = '' } = {}) {
  const who = you.me().handle;
  return `<form class="composer paper${reply ? ' reply' : ''}" data-parent="${esc(parent)}">
    <label class="as">
      <span class="av-slot" data-av="${esc(who)}"></span>
      <span>${reply ? `Replying to <b>${esc(label)}</b> as` : 'Transmitting as'} <b class="me-handle">${esc(who)}</b></span>
      <button type="button" class="link-btn" data-identity>Change</button>
    </label>
    <textarea name="text" rows="${reply ? 2 : 3}" maxlength="600" required placeholder="${reply ? 'Say something back…' : 'Add to the crosstalk…'}" aria-label="${reply ? `Your reply to ${esc(label)}` : 'Your comment'}"></textarea>
    <div class="composer-row">
      <small class="hint">Stays on this device. Replies arrive over time.</small>
      ${reply ? '<button type="button" class="text-btn" data-cancel>Cancel</button>' : ''}
      <button type="submit" class="text-btn send">Transmit</button>
    </div>
  </form>`;
}

function grow(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 320) + 'px'; }

function openReply(btn) {
  const li = btn.closest('.cmt');
  const existing = li.querySelector(':scope > form.composer');
  if (existing) { existing.querySelector('textarea').focus(); return; }
  const by = li.querySelector(':scope > .cmt-head .by').textContent;
  const body = li.querySelector(':scope > .cmt-body');
  body.insertAdjacentHTML('afterend', composerHTML(li.dataset.key, { reply: true, label: by }));
  const f = body.nextElementSibling;
  fillAvatars(f);
  f.querySelector('textarea').focus({ preventScroll: false });
}

const SENT = ['Signal sent. 0.8 light-seconds to Gorrowmere.', 'Transmitted. The Sump has picked it up.', 'Sent. Somewhere a speaker crackles.',
  'Signal away. Locals are tuning in.', 'Transmitted on Channel 412.'];

function onSubmit(e) {
  const f = e.target.closest('form.composer');
  if (!f) return;
  e.preventDefault();
  const ta = f.querySelector('textarea');
  const text = ta.value.trim();
  if (!text) { ta.focus(); return; }
  const parent = f.dataset.parent;
  const x = you.postComment({ threadId: currentThread, parentKey: parent, text });
  if (!x) return;
  const html = localHTML(x, depthOf(parent));
  let ul;
  if (parent === currentThread) {
    ul = view.querySelector('.cmts.top');
    ul.insertAdjacentHTML('afterbegin', html);
    ta.value = ''; grow(ta);
    flash(f.querySelector('.hint'), SENT[Math.floor(Math.random() * SENT.length)]);
  } else {
    ul = listUnder(parent);
    ul.insertAdjacentHTML('beforeend', html);
    f.remove();
  }
  const li = ul.querySelector(`[data-key="${CSS.escape(x.id)}"]`);
  li.classList.add('arrived');
  fillAvatars(li);
  updateCount();
}

function flash(el, text) {
  const was = el.dataset.was || el.textContent;
  el.dataset.was = was;
  el.textContent = text;
  el.classList.add('lit');
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.textContent = was; el.classList.remove('lit'); }, 4200);
}

function depthOf(key) {
  if (key === currentThread) return 0;
  const li = view.querySelector(`.cmt[data-key="${CSS.escape(key)}"]`);
  return li ? Number(li.style.getPropertyValue('--d')) + 1 : 1;
}

function listUnder(key) {
  if (key === currentThread) return view.querySelector('.cmts.top');
  const li = view.querySelector(`.cmt[data-key="${CSS.escape(key)}"]`);
  if (!li) return null;
  let ul = li.querySelector(':scope > ul.cmts');
  if (!ul) { li.insertAdjacentHTML('beforeend', '<ul class="cmts"></ul>'); ul = li.querySelector(':scope > ul.cmts'); }
  return ul;
}

function askWithdraw(btn) {
  if (btn.dataset.sure) {
    you.withdraw(btn.dataset.withdraw);
    show(currentRest);
    return;
  }
  btn.dataset.sure = '1';
  btn.textContent = 'Tap again to withdraw';
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = 'Withdraw'; } }, 4000);
}

function updateCount() {
  const t = threadById(currentThread);
  const h = view.querySelector('.cmt-count');
  if (t && h) { const n = commentCount(t); h.textContent = `${n} ${n === 1 ? 'comment' : 'comments'}`; }
}

// ---------- replies arriving while you watch ----------
function onChatter(type, d) {
  if (view.hidden || !document.body.contains(view)) return;
  if (type === 'me' || type === 'reset') { if (document.body.dataset.tab === 'forum') show(currentRest); return; }
  if (type === 'tick') { liveScores(); typing(); return; }
  if (type !== 'arrive' || document.body.dataset.tab !== 'forum') return;
  if (currentRest[0] === 'me') { show(currentRest); return; }
  if (!currentThread) return;
  for (const x of d.items) {
    if (x.thread !== currentThread || view.querySelector(`[data-key="${CSS.escape(x.id)}"]`)) continue;
    const ul = listUnder(x.parent);
    if (!ul) continue;
    view.querySelector(`[data-typing="${CSS.escape(x.id)}"]`)?.remove();
    ul.insertAdjacentHTML('beforeend', localHTML(x, depthOf(x.parent)));
    const li = ul.lastElementChild;
    li.classList.add('arrived');
    fillAvatars(li);
  }
  // awards can land on comments already on screen, and the moderators can sweep a whole fight away
  for (const n of d.notes) if (n.kind === 'award' && n.thread === currentThread) refreshItem(n.item);
  for (const x of d.items) if (x.removes && x.thread === currentThread) for (const id of x.removes) refreshItem(id, false);
  updateCount();
}

function refreshItem(id, glow = true) {
  const li = view.querySelector(`.cmt.local[data-key="${CSS.escape(id)}"]`);
  const x = you.item(id);
  if (!li || !x) return;
  const fresh = document.createElement('template');
  fresh.innerHTML = localHTML(x, Number(li.style.getPropertyValue('--d'))).trim();
  const el = fresh.content.firstElementChild;
  // keep any replies already on screen and any half-written reply
  const kids = li.querySelector(':scope > ul.cmts');
  const form = li.querySelector(':scope > form.composer');
  el.querySelector(':scope > ul.cmts').replaceWith(kids);
  if (form) el.querySelector(':scope > .cmt-body').after(form);
  if (li.classList.contains('folded')) el.classList.add('folded');
  li.replaceWith(el);
  fillAvatars(el.querySelector(':scope > .cmt-head'));
  if (glow) el.classList.add('arrived');
}

function liveScores() {
  for (const box of view.querySelectorAll('[data-live]')) {
    const x = you.item(box.dataset.live);
    if (!x) continue;
    const base = you.score(x);
    if (Number(box.dataset.base) === base) continue;
    box.dataset.base = base;
    box.querySelector('.n').textContent = fmtCount(base + (votes[x.id] || 0));
  }
  for (const el of view.querySelectorAll('[data-own]')) {
    const x = you.item(el.dataset.own) || you.myThread(el.dataset.own);
    if (!x) continue;
    const n = fmtCount(you.score(x));
    const s = el.querySelector('.n');
    if (s.textContent !== n) { s.textContent = n; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }
}

// "@vesper is transmitting…" shows for a few seconds before a reply lands
function typing() {
  if (!currentThread) return;
  const soon = you.pendingFor(currentThread).filter(x => x.at - Date.now() < 9000);
  for (const x of soon) {
    if (view.querySelector(`[data-typing="${CSS.escape(x.id)}"]`)) continue;
    const ul = listUnder(x.parent);
    if (!ul) continue;
    ul.insertAdjacentHTML('beforeend', `<li class="typing" data-typing="${esc(x.id)}" aria-hidden="true"><i></i><i></i><i></i> ${esc(x.by)} is transmitting…</li>`);
  }
}

let currentAuthor = '';
let currentThread = null;
function threadHTML(t) {
  const c = comm(t.c);
  currentAuthor = t.by;
  currentThread = t.id;
  const n = commentCount(t);
  const local = you.childrenOf(t.id);
  // your newest comments sit at the top, like a fresh post would; everyone else in the order they arrived
  const yours = local.filter(x => x.mine).reverse(), theirs = local.filter(x => !x.mine);
  const who = t.mine ? 'you' : (accountName(t.by) === 'unknown' ? '' : accountName(t.by));
  return `<a class="back" href="#/forum/${esc(t.c)}">‹ ${esc(t.c)}</a>
    <article class="thread-full paper">
      ${t.mine ? ownScore(t.id, t.votes) : voteBox(t.id, t.votes)}
      <div class="tf-main">
        <small class="kicker"><b>${esc(t.c)}</b>${c ? ` · ${esc(c.name)}` : ''}</small>
        <div class="tf-who"><span class="av-slot" data-av="${esc(t.by)}"></span><span><b>${esc(t.by)}</b><small>${esc(who)}${who ? ' · ' : ''}${esc(t.mine ? ageText(t.at) : ageWords(t.age))}</small></span></div>
        <h1>${esc(t.title)}</h1>
        ${t.body ? `<div class="tf-body">${t.body.split(/\n\n+/).map(p => `<p>${esc(p)}</p>`).join('')}</div>` : ''}
      </div>
    </article>
    <div class="cmt-bar">
      <h2 class="cmt-count">${n} ${n === 1 ? 'comment' : 'comments'}</h2>
      ${t.comments.length > 1 ? '<button class="text-btn fold-all" data-fold-all aria-pressed="false">Fold all</button>' : ''}
    </div>
    ${composerHTML(t.id)}
    <p class="fine-ink">Tap a name, or the line beside a comment, to fold it and its replies away. Tap again to open it.</p>
    <ul class="cmts top">${yours.map(x => localHTML(x, 0)).join('')}${t.comments.map((r, i) => commentHTML(r, `${t.id}/${i}`, 0)).join('')}${theirs.map(x => localHTML(x, 0)).join('')}</ul>
    ${t.mine && !n ? '<p class="fine-ink waiting">Your thread is out there. The locals usually turn up within a minute or so.</p>' : ''}`;
}

// ---------- your transmissions: everything you've written ----------
function meHTML() {
  const m = you.me();
  const items = you.myItems().slice().reverse();
  const threads = you.myThreads().slice().reverse();
  const pts = items.reduce((n, x) => n + you.score(x), 0) + threads.reduce((n, t) => n + you.score(t), 0);
  const answers = items.reduce((n, x) => n + you.childrenOf(x.id).filter(k => !k.mine).length, 0);
  const awards = items.filter(x => x.award && x.award.at <= Date.now());
  const where = x => threadById(x.thread);
  return `<a class="back" href="#/forum">‹ Crosstalk</a>
    <header class="me-card paper">
      <span class="av-slot big" data-av="${esc(m.handle)}"></span>
      <div><h1>${esc(m.handle)}</h1><p><span class="human-tag">Human</span> Visitor from Earth, a planet with one moon. Tuned in on this device.</p>
      <button class="text-btn" data-identity>Change name</button></div>
    </header>
    <div class="me-stats">
      <span><b>${fmtCount(items.filter(x => !x.gone).length)}</b> comments</span>
      <span><b>${fmtCount(threads.length)}</b> threads</span>
      <span><b>${fmtCount(pts)}</b> points</span>
      <span><b>${fmtCount(answers)}</b> replies to you</span>
      <span><b>${awards.length}</b> awards</span>
    </div>
    ${awards.length ? `<h2 class="cmt-count">Awards</h2><ul class="award-shelf">${awards.map(x => `<li><a href="#/forum/t/${esc(x.thread)}/${esc(x.id)}"><b>✦ ${esc(x.award.name)}</b><small>from ${esc(x.award.by)}</small></a></li>`).join('')}</ul>` : ''}
    ${threads.length ? `<h2 class="cmt-count">Your threads</h2><div class="thread-list">${threads.map(t => threadCardHTML(localThread(t.id))).join('')}</div>` : ''}
    <h2 class="cmt-count">Your comments</h2>
    ${items.length ? `<ul class="my-cmts">${items.map(x => {
      const t = where(x);
      const k = you.childrenOf(x.id).length;
      return `<li class="paper"><a href="#/forum/t/${esc(x.thread)}/${esc(x.id)}">
        <small class="kicker"><b>${esc(t?.c || '')}</b> · ${esc(t?.title || '')}</small>
        <p>${x.gone ? '<i>[withdrawn]</i>' : esc(x.text)}</p>
        <span class="tmeta"><span data-own="${esc(x.id)}" class="own-inline">▲ <span class="n">${fmtCount(you.score(x))}</span></span> · ${plural(k, 'reply', 'replies')} · ${esc(ageText(x.at))}</span>
      </a></li>`;
    }).join('')}</ul>` : `<p class="empty paper">Nothing yet. Open any thread and add to the crosstalk, or start a thread of your own.</p>`}
    <p class="fine-ink forget">Everything here is saved in this browser only. <button class="link-btn" data-forget>Forget all my comments</button></p>`;
}

function askForget(btn) {
  if (btn.dataset.sure) { you.forgetAll(); show(currentRest); return; }
  btn.dataset.sure = '1';
  btn.textContent = 'Tap again to forget everything you wrote';
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = 'Forget all my comments'; } }, 5000);
}

// ---------- sheets: your name, a new thread ----------
const HUES = [12, 35, 52, 95, 150, 180, 205, 250, 285, 320];
function initDialogs() {
  const idd = document.getElementById('identity');
  const nt = document.getElementById('new-thread');
  if (!idd || !nt) return;
  idd.querySelector('.hues').innerHTML = HUES.map(h => `<label><input type="radio" name="hue" value="${h}"><i style="--h:${h}"></i><span class="sr-only">Colour ${h}</span></label>`).join('');
  idd.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const h = you.cleanHandle(f.handle.value);
    if (!h) { f.querySelector('.err').textContent = 'Use at least three letters or numbers.'; f.handle.focus(); return; }
    you.setMe(h, Number(f.hue.value || you.me().hue));
    idd.close();
    for (const el of view.querySelectorAll('.me-handle')) el.textContent = h;
  });
  nt.querySelector('select').innerHTML = data.communities.map(c => `<option value="${esc(c.id)}">${esc(c.id)}: ${esc(c.name)}</option>`).join('');
  nt.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const t = you.postThread({ c: f.c.value, title: f.title.value, body: f.body.value });
    if (!t) { f.title.focus(); return; }
    f.reset();
    nt.close();
    location.hash = `#/forum/t/${t.id}`;
  });
}

function openIdentity() {
  const d = document.getElementById('identity');
  const m = you.me();
  const f = d.querySelector('form');
  f.handle.value = m.handle.slice(1);
  f.querySelector('.err').textContent = '';
  const near = HUES.reduce((a, b) => Math.abs(b - m.hue) < Math.abs(a - m.hue) ? b : a);
  f.querySelector(`input[value="${near}"]`).checked = true;
  d.showModal();
  f.handle.select();
}

function openNewThread(cid) {
  const d = document.getElementById('new-thread');
  const f = d.querySelector('form');
  if (cid) f.c.value = cid;
  d.querySelector('.me-handle').textContent = you.me().handle;
  d.showModal();
  f.title.focus();
}

export function fillAvatars(root) {
  for (const s of root.querySelectorAll('.av-slot')) {
    const a = avatarEl(s.dataset.av);
    if (you.isMe(s.dataset.av)) {
      const h = you.handleHue(s.dataset.av);
      a.style.background = `radial-gradient(circle at 35% 30%, hsl(${(h + 40) % 360},80%,72%), hsl(${h},60%,42%))`;
      a.classList.add('me');
    }
    if (s.classList.contains('big')) a.classList.add('big');
    s.replaceWith(a);
  }
}

let currentRest = [];
export function show(rest = []) {
  currentRest = rest;
  currentThread = null;
  let html;
  if (rest[0] === 't' && threadById(rest[1])) {
    const t = threadById(rest[1]);
    html = threadHTML(t);
    document.title = `${t.title} · Crosstalk · Intergram`;
  } else if (rest[0] === 'me') {
    html = meHTML();
    document.title = 'Your transmissions · Crosstalk · Intergram';
  } else {
    const cid = rest[0] === 'c' && rest[1] ? 'c/' + rest[1] : null;
    html = listHTML(cid && comm(cid) ? cid : null);
    document.title = 'Crosstalk · Intergram';
  }
  view.innerHTML = `<div class="forum-wrap">${html}</div>`;
  fillAvatars(view);
  // #/forum/t/<thread>/<comment>: open straight at that comment
  if (rest[0] === 't' && rest[2]) {
    setTimeout(() => {
      const li = view.querySelector(`.cmt[data-key="${CSS.escape(rest[2])}"]`);
      if (!li) return;
      for (let p = li.parentElement.closest('.cmt'); p; p = p.parentElement.closest('.cmt')) setFold(p, false);
      li.querySelector(':scope > .cmt-head').scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      li.classList.add('arrived');
    }, 60);
  }
}
