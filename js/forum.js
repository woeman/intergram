// Crosstalk: the forum. Communities, threads, votes and nested comments that fold away.
// You can join in too: comment, reply and start threads (js/chatter.js plans the replies).
// Routes:  #/forum   #/forum/c/<community>   #/forum/t/<thread id>[/<comment id>]   #/forum/me
import { accountName } from './ui.js';
import { load, save } from './store.js';
import { esc, fmtCount, ageMinutes, ageWords, hash } from './util.js';
import * as you from './chatter.js';
import { registerSpace, talkHTML, voteBox, ownScore, fillAvatars, focusComment, linkFor, titleFor, whereFor, ageOf, ageText, plural } from './talk.js';

let data = { communities: [], threads: [] };
let view, joined = load('joined', {});
let sort = load('forumSort', 'hot');

const comm = id => data.communities.find(c => c.id === id);
const countComments = cs => cs.reduce((n, c) => n + 1 + countComments(c.replies), 0);

export function initForum(forum) {
  data = forum;
  view = document.getElementById('view-forum');
  view.addEventListener('click', onClick);
  // Crosstalk threads (written ones and yours) are a place you can comment
  registerSpace(id => !id.includes(':'), id => {
    const t = threadById(id);
    return t && { by: t.by, c: t.c, title: t.title, where: t.c, base: t.comments, people: peopleIn(t), regulars: regulars(t.c),
      kind: 'forum', link: item => `#/forum/t/${id}${item ? '/' + item : ''}` };
  });
  you.onChatter((type) => {
    if (document.body.dataset.tab !== 'forum') return;
    if (type === 'me' || type === 'reset' || (type === 'arrive' && currentRest[0] === 'me')) show(currentRest);
  });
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

function onClick(e) {
  if (e.target.closest('.talk')) return;   // comment sections look after themselves (js/talk.js)
  if (e.target.closest('[data-new-thread]')) { openNewThread(e.target.closest('[data-new-thread]').dataset.newThread); return; }
  if (e.target.closest('[data-forget]')) { askForget(e.target.closest('[data-forget]')); return; }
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
function threadHTML(t) {
  const c = comm(t.c);
  const n = commentCount(t);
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
    ${talkHTML(t.id, { by: t.by, base: t.comments, foldAll: true,
      note: 'Tap a name, or the line beside a comment, to fold it and its replies away. Tap again to open it.',
      empty: t.mine ? 'Your thread is out there. The locals usually turn up within a minute or so.' : '' })}`;
}

// ---------- your transmissions: everything you've written ----------
function meHTML() {
  const m = you.me();
  const items = you.myItems().slice().reverse();
  const threads = you.myThreads().slice().reverse();
  const pts = items.reduce((n, x) => n + you.score(x), 0) + threads.reduce((n, t) => n + you.score(t), 0);
  const answers = items.reduce((n, x) => n + you.childrenOf(x.id).filter(k => !k.mine).length, 0);
  const awards = items.filter(x => x.award && x.award.at <= Date.now());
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
    ${awards.length ? `<h2 class="cmt-count">Awards</h2><ul class="award-shelf">${awards.map(x => `<li><a href="${esc(linkFor(x.thread, x.id))}"><b>✦ ${esc(x.award.name)}</b><small>from ${esc(x.award.by)}</small></a></li>`).join('')}</ul>` : ''}
    ${threads.length ? `<h2 class="cmt-count">Your threads</h2><div class="thread-list">${threads.map(t => threadCardHTML(localThread(t.id))).join('')}</div>` : ''}
    <h2 class="cmt-count">Your comments</h2>
    ${items.length ? `<ul class="my-cmts">${items.map(x => {
      const k = you.childrenOf(x.id).length;
      return `<li class="paper"><a href="${esc(linkFor(x.thread, x.id))}">
        <small class="kicker"><b>${esc(whereFor(x.thread))}</b> · ${esc(titleFor(x.thread))}</small>
        <p>${x.gone ? '<i>[withdrawn]</i>' : esc(x.text)}</p>
        <span class="tmeta"><span data-own="${esc(x.id)}" class="own-inline">▲ <span class="n">${fmtCount(you.score(x))}</span></span> · ${plural(k, 'reply', 'replies')} · ${esc(ageText(x.at))}</span>
      </a></li>`;
    }).join('')}</ul>` : `<p class="empty paper">Nothing yet. Comment on any thread, post or listing, or start a thread of your own.</p>`}
    <p class="fine-ink forget">Everything here is saved in this browser only. <button class="link-btn" data-forget>Forget all my comments</button></p>`;
}

function askForget(btn) {
  if (btn.dataset.sure) { you.forgetAll(); show(currentRest); return; }
  btn.dataset.sure = '1';
  btn.textContent = 'Tap again to forget everything you wrote';
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = 'Forget all my comments'; } }, 5000);
}

// ---------- starting a thread ----------
function initDialogs() {
  const nt = document.getElementById('new-thread');
  if (!nt) return;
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

function openNewThread(cid) {
  const d = document.getElementById('new-thread');
  const f = d.querySelector('form');
  if (cid) f.c.value = cid;
  d.querySelector('.me-handle').textContent = you.me().handle;
  d.showModal();
  f.title.focus();
}

let currentRest = [];
export function show(rest = []) {
  currentRest = rest;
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
  if (rest[0] === 't' && rest[2]) focusComment(view, rest[2]);
}
