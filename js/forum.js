// Crosstalk: the forum. Communities, threads, votes and nested comments that fold away.
// You can join in too: comment, reply and start threads (js/chatter.js plans the replies).
// Routes:  #/forum   #/forum/c/<community>   #/forum/t/<thread id>[/<comment id>]   #/forum/me
import { accountName } from './ui.js';
import { url } from './media.js';
import { load, save } from './store.js';
import { esc, fmtCount, ageMinutes, ageWords, ageShort, hash } from './util.js';
import { t as tr, tn } from './i18n.js';
import * as you from './chatter.js';
import { tracker, watchIn } from './seen.js';
import { registerSpace, talkHTML, voteBox, ownScore, fillAvatars, focusComment, linkFor, titleFor, whereFor, ageOf, ageText } from './talk.js';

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
  startVisit();
  scheduleArrival();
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
  if (e.target.closest('[data-refresh]')) {
    // a fresh shuffle, and anything that had landed comes in too
    startVisit();
    show(currentRest);
    window.scrollTo({ top: 0 });
    scheduleArrival();
    return;
  }
  if (e.target.closest('[data-show-new]')) {
    arrived = [...waiting.reverse(), ...arrived];
    waiting = [];
    show(currentRest);
    view.querySelector('.thread-list')?.scrollIntoView({ block: 'start' });
    return;
  }
  const j = e.target.closest('[data-join]');
  if (j) {
    const id = j.dataset.join;
    if (joined[id]) delete joined[id]; else joined[id] = true;
    save('joined', joined);
    j.setAttribute('aria-pressed', !!joined[id]);
    j.textContent = joined[id] ? tr('Tuned in') : tr('Tune in');
  }
}

// ---------- the list of threads ----------
// Crosstalk is different every visit (the owner asked that it "never starts with the same post twice"):
// - Hot is shaken up with a bit of luck that changes each visit (and with Refresh).
// - The last dozen threads it opened on are remembered, and it won't open on one of them again.
// - Some threads are held back at the start of a visit and "arrive" while you're reading:
//   a button says how many new ones are waiting, and tapping it puts them at the top.
// - In Hot, threads you've already scrolled past (js/seen.js) sink below the ones you haven't.
//   New and Top keep their strict order, because that's what the visitor asked for.
let visit = Math.floor(Math.random() * 1e9);
let held = null;            // thread ids waiting to arrive this visit
let arrived = [];           // ids that have arrived, newest first
let waiting = [];           // ids that have landed but you haven't tapped to see yet
const orders = {};          // each list's order, worked out once per visit
let arrivals = null;

const luck = id => {        // the same thread gets the same luck for the whole visit
  const h = hash(visit + ":" + id) / 2147483648;
  return Math.exp((h - .5) * 2.6);
};
function sorted(list) {
  const a = list.slice();
  if (sort === 'new') a.sort((x, y) => ageMinutes(x.age) - ageMinutes(y.age));
  else if (sort === 'top') a.sort((x, y) => y.votes - x.votes);
  else a.sort((x, y) => hot(y) * luck(y.id) - hot(x) * luck(x.id));
  return a;
}
const hot = t => (t.votes + 40 * commentCount(t)) / Math.pow(ageMinutes(t.age) / 60 + 2, 1.2);

function startVisit() {
  visit = Math.floor(Math.random() * 1e9);
  for (const k of Object.keys(orders)) delete orders[k];
  // hold back about one in seven written threads to arrive later, picked from ones you haven't seen
  const seen = tracker('forum');
  const fresh = data.threads.filter(t => !seen.has(t.id));
  const pool = (fresh.length >= 20 ? fresh : data.threads).filter(t => hash(visit + '/' + t.id) % 7 === 0).map(t => t.id);
  held = pool.sort(() => Math.random() - .5).slice(0, 14);
  arrived = []; waiting = [];
}

// the order of one list (all channels, or one community), fixed for this visit
function orderFor(key, list) {
  const okey = key + '|' + sort;
  if (!orders[okey]) {
    let a = sorted(list);
    if (sort === 'hot') {
      // unseen threads first, in Hot order; then the seen ones, longest ago first
      const seen = tracker('forum');
      const back = new Map(seen.order(a.filter(t => seen.has(t.id))).map((t, i) => [t.id, i]));
      a = [...a.filter(t => !back.has(t.id)), ...a.filter(t => back.has(t.id)).sort((x, y) => back.get(x.id) - back.get(y.id))];
    }
    // never open on a thread it opened on recently
    const lkey = 'forumOpeners';
    const recent = load(lkey, {});
    const seen = recent[key] || [];
    const i = a.findIndex(t => !seen.includes(t.id) && !t.mine);
    if (i > 0) a = [a[i], ...a.slice(0, i), ...a.slice(i + 1)];
    if (a[0]) { recent[key] = [a[0].id, ...seen.filter(x => x !== a[0].id)].slice(0, 12); save(lkey, recent); }
    orders[okey] = a.map(t => t.id);
  }
  const byId = new Map(list.map(t => [t.id, t]));
  const ids = orders[okey].filter(id => byId.has(id));
  // anything new to this list since (your own threads) goes on top
  const extra = list.filter(t => !orders[okey].includes(t.id)).map(t => t.id);
  return [...extra, ...ids].map(id => byId.get(id));
}

// every so often, while you're on a list, a few more threads land
function scheduleArrival() {
  clearTimeout(arrivals);
  arrivals = setTimeout(() => {
    if (document.body.dataset.tab === 'forum' && currentRest[0] !== 't' && currentRest[0] !== 'me' && !document.hidden) {
      const n = Math.min(held.length, 1 + Math.floor(Math.random() * 3));
      waiting.push(...held.splice(0, n));
      showWaiting();
    }
    if (held.length) scheduleArrival();
  }, (25 + Math.random() * 50) * 1000);
}

function showWaiting() {
  const b = view.querySelector('.new-posts');
  if (!b) return;
  const n = waiting.length;
  b.hidden = !n;
  b.textContent = tn(n, '↑ {n} new transmission', '↑ {n} new transmissions');
}

export function threadCardHTML(t, { teaser = false } = {}) {
  const c = comm(t.c);
  const n = commentCount(t);
  return `<article class="thread-card paper${teaser ? ' teaser' : ''}${t.mine ? ' yours' : ''}"${teaser || t.mine ? '' : ` data-seen="forum|${esc(t.id)}"`}>
    ${teaser ? '' : t.mine ? ownScore(t.id, t.votes) : voteBox(t.id, t.votes)}
    <${teaser ? 'div' : 'a'} class="thread-link"${teaser ? '' : ` href="#/forum/t/${t.id}"`}>
      <small class="kicker"><b>${esc(t.c)}</b> · ${esc(t.by)}${t.mine ? ` <span class="you-tag">${tr('You')}</span>` : ''} · ${esc(t.age === 'now' ? tr('now') : ageShort(t.age))}</small>
      <h2>${esc(t.title)}</h2>
      ${t.body ? `<p class="excerpt">${esc(t.body)}</p>` : ''}
      <span class="tmeta"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v10H10l-4 4v-4H4z"/></svg>${tn(n, '{n} comment', '{n} comments')}${teaser ? ` · ▲ ${fmtCount(t.votes)}` : ''}${c && !teaser ? ` <span class="cname">${esc(c.name)}</span>` : ''}</span>
    </${teaser ? 'div' : 'a'}>
  </article>`;
}

function listHTML(cid) {
  const c = cid && comm(cid);
  const hide = new Set([...held, ...waiting]);
  const fresh = new Set(arrived);
  const all = [...data.threads.filter(t => !hide.has(t.id)), ...you.myThreads().map(t => localThread(t.id))];
  const listed = orderFor(cid || 'all', (c ? all.filter(t => t.c === cid) : all).filter(t => !fresh.has(t.id)));
  // threads that arrived while you were reading go at the top, marked "now"
  const landed = arrived.map(id => baseThread(id)).filter(t => t && (!c || t.c === cid)).map(t => ({ ...t, age: 'now' }));
  const threads = [...landed, ...listed];
  const chips = `<nav class="chips" aria-label="${tr('Communities')}">
    <a href="#/forum" class="chip"${!c ? ' aria-current="page"' : ''}>${tr('All channels')}</a>
    ${data.communities.map(x => `<a href="#/forum/${x.id}" class="chip"${c && c.id === x.id ? ' aria-current="page"' : ''}>${esc(x.id)}</a>`).join('')}
  </nav>`;
  const head = c
    ? `${c.banner ? `<figure class="comm-banner"><img src="${esc(url(c.banner))}" alt="" decoding="async" width="1400" height="787"></figure>` : ''}<header class="comm-head paper${c.banner ? ' under-banner' : ''}">
        <div><h2>${esc(c.id)}</h2><p>${esc(c.blurb)}</p>
        <small>${tr('{n} listeners', { n: fmtCount(800 + hash(c.id) % 90000) })} · ${tn(threads.length, '{n} thread', '{n} threads')}</small></div>
        <button class="text-btn" data-join="${esc(c.id)}" aria-pressed="${!!joined[c.id]}">${joined[c.id] ? tr('Tuned in') : tr('Tune in')}</button>
      </header>`
    : '';
  const sorts = `<div class="sorts" role="group" aria-label="${tr('Sort threads')}">
    ${[['hot', tr('Hot')], ['new', tr('New')], ['top', tr('Top')]].map(([k, l]) => `<button data-sort="${k}" aria-pressed="${sort === k}">${l}</button>`).join('')}
    <button class="refresh" data-refresh aria-label="${tr('Refresh')}">↻ ${tr('Refresh')}</button>
  </div>
  <button class="new-posts text-btn" data-show-new hidden></button>`;
  const joinIn = `<div class="join-bar">
      <button class="text-btn ink" data-new-thread="${esc(c ? c.id : '')}">${tr('Start a thread')}</button>
      <a class="text-btn ink" href="#/forum/me">${tr('Your posts')}</a>
    </div>`;
  return `<div class="feed-head"><h1>${tr('Crosstalk')}</h1><p class="lede">${tr("Overheard on the galaxy's message boards. Join in: comment, reply or start a thread, and the locals will answer in their own time. Everything you write stays on this device.")}</p></div>
    ${chips}${head}${joinIn}${sorts}
    <div class="thread-list">${threads.map(t => threadCardHTML(t)).join('')}</div>`;
}

// ---------- one thread and its comments ----------
function threadHTML(t) {
  const c = comm(t.c);
  const n = commentCount(t);
  const who = t.mine ? tr('you') : (accountName(t.by) === 'unknown' ? '' : accountName(t.by));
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
    ${t.locked ? `<p class="tf-lock"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>${tr('Locked by the moderators. You can still have your say, but nobody official is listening.')}</p>` : ''}
    ${talkHTML(t.id, { by: t.by, base: t.comments, foldAll: true,
      note: tr('Tap a name, or the line beside a comment, to fold it and its replies away. Tap again to open it.'),
      empty: t.mine ? tr('Your thread is out there. The locals usually turn up within a minute or so.') : '' })}`;
}

// ---------- your transmissions: everything you've written ----------
// "<b>12</b> comments"; the labels are fixed words, so they're listed for the translation tables
const STAT = () => ({ comments: tr('comments'), threads: tr('threads'), points: tr('points'), 'replies to you': tr('replies to you'), awards: tr('awards') });
const stat = (n, label) => `<b>${fmtCount(n)}</b> ${STAT()[label]}`;
function meHTML() {
  const m = you.me();
  const items = you.myItems().slice().reverse();
  const threads = you.myThreads().slice().reverse();
  const pts = items.reduce((n, x) => n + you.score(x), 0) + threads.reduce((n, t) => n + you.score(t), 0);
  const answers = items.reduce((n, x) => n + you.childrenOf(x.id).filter(k => !k.mine).length, 0);
  const awards = items.filter(x => x.award && x.award.at <= Date.now());
  return `<a class="back" href="#/forum">‹ ${tr('Crosstalk')}</a>
    <header class="me-card paper">
      <span class="av-slot big" data-av="${esc(m.handle)}"></span>
      <div><h1>${esc(m.handle)}</h1><p><span class="human-tag">${tr('Human')}</span> ${tr('Visitor from Earth, a planet with one moon. Tuned in on this device.')}</p>
      <button class="text-btn" data-identity>${tr('Change name')}</button></div>
    </header>
    <div class="me-stats">
      <span>${stat(items.filter(x => !x.gone).length, 'comments')}</span>
      <span>${stat(threads.length, 'threads')}</span>
      <span>${stat(pts, 'points')}</span>
      <span>${stat(answers, 'replies to you')}</span>
      <span>${stat(awards.length, 'awards')}</span>
    </div>
    ${awards.length ? `<h2 class="cmt-count">${tr('Awards')}</h2><ul class="award-shelf">${awards.map(x => `<li><a href="${esc(linkFor(x.thread, x.id))}"><b>✦ ${esc(x.award.name)}</b><small>${esc(tr('from {name}', { name: x.award.by }))}</small></a></li>`).join('')}</ul>` : ''}
    ${threads.length ? `<h2 class="cmt-count">${tr('Your threads')}</h2><div class="thread-list">${threads.map(t => threadCardHTML(localThread(t.id))).join('')}</div>` : ''}
    <h2 class="cmt-count">${tr('Your comments')}</h2>
    ${items.length ? `<ul class="my-cmts">${items.map(x => {
      const k = you.childrenOf(x.id).length;
      return `<li class="paper"><a href="${esc(linkFor(x.thread, x.id))}">
        <small class="kicker"><b>${esc(whereFor(x.thread))}</b> · ${esc(titleFor(x.thread))}</small>
        <p>${x.gone ? `<i>${tr('[withdrawn]')}</i>` : esc(x.text)}</p>
        <span class="tmeta"><span data-own="${esc(x.id)}" class="own-inline">▲ <span class="n">${fmtCount(you.score(x))}</span></span> · ${tn(k, '{n} reply', '{n} replies')} · ${esc(ageText(x.at))}</span>
      </a></li>`;
    }).join('')}</ul>` : `<p class="empty paper">${tr('Nothing yet. Comment on any thread, post or listing, or start a thread of your own.')}</p>`}
    <p class="fine-ink forget">${tr('Everything here is saved in this browser only.')} <button class="link-btn" data-forget>${tr('Forget all my comments')}</button></p>`;
}

function askForget(btn) {
  if (btn.dataset.sure) { you.forgetAll(); show(currentRest); return; }
  btn.dataset.sure = '1';
  btn.textContent = tr('Tap again to forget everything you wrote');
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = tr('Forget all my comments'); } }, 5000);
}

// ---------- starting a thread ----------
function initDialogs() {
  const nt = document.getElementById('new-thread');
  if (!nt) return;
  nt.querySelector('.posting-as').innerHTML = tr('Posting as {me}. Only you will see it, but the locals will answer.', { me: '<b class="me-handle"></b>' });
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
    document.title = `${t.title} · ${tr('Crosstalk')} · Intergram`;
  } else if (rest[0] === 'me') {
    html = meHTML();
    document.title = `${tr('Your transmissions')} · ${tr('Crosstalk')} · Intergram`;
  } else {
    const cid = rest[0] === 'c' && rest[1] ? 'c/' + rest[1] : null;
    html = listHTML(cid && comm(cid) ? cid : null);
    document.title = `${tr('Crosstalk')} · Intergram`;
  }
  view.innerHTML = `<div class="forum-wrap">${html}</div>`;
  fillAvatars(view);
  if (rest[0] === 't' && threadById(rest[1])) tracker('forum').mark(rest[1]); else watchIn(view);
  showWaiting();
  // #/forum/t/<thread>/<comment>: open straight at that comment
  if (rest[0] === 't' && rest[2]) focusComment(view, rest[2]);
}
