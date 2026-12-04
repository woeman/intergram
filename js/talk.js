// Comment sections you can join, anywhere in the app: Crosstalk threads, Signal posts, Swap Orbit
// listings. Each place registers a "space" that says who posted it and who hangs around there;
// js/chatter.js plans the replies, this file draws them and keeps them up to date on screen.
//
// A comment section is <section class="talk" data-talk="<thread id>" data-author="@op">.
import { avatarEl, accountName } from './ui.js';
import { load, save } from './store.js';
import { esc, fmtCount, ageWords, ageShort, reducedMotion } from './util.js';
import { t as tr, tn } from './i18n.js';
import * as you from './chatter.js';
import { richComment, stickerBarHTML, insertSticker } from './stickers.js';

let votes = load('votes', {});
const spaces = [];   // { match(id), get(id) }

// ---------- places you can comment ----------
// get(id) returns { by, c, title, base: [{ by, text, votes, replies }], people, regulars, link(itemId), where }
export function registerSpace(match, get) { spaces.push({ match, get }); }
export function space(id) {
  for (const s of spaces) if (s.match(id)) { const t = s.get(id); if (t) return t; }
  return null;
}
export const linkFor = (threadId, itemId) => space(threadId)?.link(itemId) || '#/forum';
export const titleFor = threadId => space(threadId)?.title || '';
export const whereFor = threadId => space(threadId)?.where || '';

const countBase = cs => cs.reduce((n, c) => n + 1 + countBase(c.replies || []), 0);
export const countFor = (threadId, base = space(threadId)?.base || []) => countBase(base) + you.localCount(threadId);

// "t012/0.3.1" or "p:s012/2" -> that written comment
function baseComment(key) {
  const [tid, path] = String(key).split('/');
  if (path === undefined) return null;
  let list = space(tid)?.base || [], c = null;
  for (const i of path.split('.')) { c = list[Number(i)]; if (!c) return null; list = c.replies || []; }
  return c;
}

export function initTalk(replies) {
  you.initChatter(replies, {
    thread: id => { const t = space(id); return t && { by: t.by, c: t.c, people: t.people || [], regulars: t.regulars || [], guests: t.guests || [], kind: t.kind || 'forum' }; },
    regulars: () => [],
    baseComment,
    isCast: h => !!accountName(h) && accountName(h) !== h,
    name: h => accountName(h),
  });
  document.addEventListener('click', onClick);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('input', e => { if (e.target.matches('.composer textarea')) grow(e.target); });
  document.addEventListener('keydown', e => {
    // Ctrl or Cmd + Enter sends, like most comment boxes
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches('.composer textarea')) { e.preventDefault(); e.target.form.requestSubmit(); }
  });
  you.onChatter(onChatter);
  initIdentity();
}

// ---------- time ----------
export function ageOf(at) {
  const m = Math.max(0, (Date.now() - at) / 60e3);
  if (m < 1) return 'now';
  if (m < 60) return `${Math.floor(m)}m`;
  if (m < 1440) return `${Math.floor(m / 60)}h`;
  if (m < 10080) return `${Math.floor(m / 1440)}d`;
  return `${Math.floor(m / 10080)}w`;
}
export const ageText = at => { const a = ageOf(at); return a === 'now' ? tr('just now') : ageWords(a); };
const ageTag = at => { const a = ageOf(at); return a === 'now' ? tr('now') : ageShort(a); };
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------- votes (saved on this device) ----------
export function voteBox(key, base, small = false, live = false) {
  const mine = votes[key] || 0;
  return `<div class="vote${small ? ' small' : ''}" data-key="${esc(key)}" data-base="${base}"${live ? ` data-live="${esc(key)}"` : ''}>
    <button class="up" data-dir="1" aria-pressed="${mine === 1}" aria-label="${tr('Vote up')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5l7 9h-4v5H9v-5H5z"/></svg></button>
    <span class="n" aria-live="polite">${fmtCount(base + mine)}</span>
    <button class="down" data-dir="-1" aria-pressed="${mine === -1}" aria-label="${tr('Vote down')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19l-7-9h4V5h6v5h4z"/></svg></button>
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
  if (pts) pts.textContent = tr('{n} pts', { n: fmtCount(Number(box.dataset.base) + next) });
  box.classList.remove('pop'); void box.offsetWidth; box.classList.add('pop');
}

export const ownScore = (id, n) => `<div class="vote own" data-own="${esc(id)}" aria-label="${tr('Points')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5l7 9h-4v5H9v-5H5z"/></svg><span class="n" aria-live="off">${fmtCount(n)}</span></div>`;

// ---------- drawing comments ----------
let author = '';   // who posted the thing being commented on, for the OP tag
const replyBtn = by => `<button class="reply-btn" data-reply aria-label="${esc(tr('Reply to {name}', { name: by }))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 7L4 12l6 5v-3c4 0 7 1 10 5-1-5-4-9-10-9z"/></svg>${tr('Reply')}</button>`;
const foldBtn = (by, n) => `<button class="fold" data-fold aria-expanded="true" aria-label="${esc(n ? tn(n, "Fold {name}'s comment and {n} reply", "Fold {name}'s comment and {n} replies", { name: by }) : tr("Fold {name}'s comment", { name: by }))}">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8.2"/><path d="M6 10h8"/><path class="plus" d="M10 6v8"/></svg>
      </button>`;

function commentHTML(c, key, depth) {
  const replies = c.replies || [];
  const n = countBase(replies);
  const op = c.by === author;
  const local = you.childrenOf(key);
  const votesBase = c.votes ?? 1;
  return `<li class="cmt${depth >= 5 ? ' deep' : ''}" style="--d:${depth}" data-key="${esc(key)}">
    <button class="rail" data-fold tabindex="-1" aria-hidden="true"></button>
    <div class="cmt-head">
      <span class="av-slot" data-av="${esc(c.by)}"></span>
      <b class="by${op ? ' op' : ''}">${esc(c.by)}</b>${op ? '<span class="op-tag">OP</span>' : ''}
      <span class="shut-note"><span class="pts">${tr('{n} pts', { n: fmtCount(votesBase + (votes[key] || 0)) })}</span>${n ? ` · <span class="hid">${tn(n, '{n} reply hidden', '{n} replies hidden')}</span>` : ''}</span>
      ${foldBtn(c.by, n)}
    </div>
    <div class="cmt-body">
      <p>${richComment(c.text)}</p>
      <div class="cmt-acts">${voteBox(key, votesBase, true)}${replyBtn(c.by)}</div>
    </div>
    ${n + local.length ? `<ul class="cmts">${replies.map((r, i) => commentHTML(r, `${key}.${i}`, depth + 1)).join('')}${local.map(x => localHTML(x, depth + 1)).join('')}</ul>` : ''}
  </li>`;
}

// A comment that lives on this device: one of yours, or a character answering you.
// what the moderator bots post: a warning, a lock, a ban, the clean-up, and the update afterwards
const MODMOODS = new Set(['remove', 'warn', 'lock', 'ban', 'after']);
const modLabel = m => {
  const l = { warn: '⚠ ' + tr('Warning'), lock: '🔒 ' + tr('Thread locked'), ban: '⛔ ' + tr('Banned'), after: '✦ ' + tr('Update') }[m];
  return l ? `<span class="mod-label">${l}</span>` : '';
};

function localHTML(x, depth) {
  const kids = you.childrenOf(x.id);
  const n = kids.length;
  const op = x.by === author;
  const mine = !!x.mine;
  const pts = you.score(x) + (votes[x.id] || 0);
  const awarded = x.award && x.award.at <= Date.now();
  const gone = you.removed(x);
  const heat = !gone && x.heat ? ` heat-${Math.min(3, x.heat)}` : '';
  return `<li class="cmt local${mine ? ' mine' : ''}${gone ? ' removed' : ''}${heat}${depth >= 5 ? ' deep' : ''}" style="--d:${depth}" data-key="${esc(x.id)}">
    <button class="rail" data-fold tabindex="-1" aria-hidden="true"></button>
    <div class="cmt-head">
      <span class="av-slot" data-av="${esc(x.by)}"></span>
      <b class="by${op ? ' op' : ''}">${esc(x.by)}</b>${mine ? `<span class="you-tag">${tr('You')}</span><span class="human-tag" title="${tr('Visitor from Earth')}">${tr('Human')}</span>` : ''}${op ? '<span class="op-tag">OP</span>' : ''}${MODMOODS.has(x.mood) ? `<span class="mod-tag">${tr('Mod')}</span>` : ''}
      ${awarded ? `<span class="award" title="${esc(x.award.note)}">✦ ${esc(x.award.name)}</span>` : ''}
      <small class="when">${esc(ageTag(x.at))}</small>
      <span class="shut-note"><span class="pts">${tr('{n} pts', { n: fmtCount(pts) })}</span>${n ? ` · <span class="hid">${tn(n, '{n} reply hidden', '{n} replies hidden')}</span>` : ''}</span>
      ${foldBtn(x.by, n)}
    </div>
    <div class="cmt-body">
      ${x.gone ? `<p class="gone">${tr('[withdrawn: the signal was pulled back before it reached Gorrowmere]')}</p>`
        : gone ? `<p class="gone">${esc(tr('[removed by {name}]', { name: gone.by }))}</p>` : `<p${MODMOODS.has(x.mood) ? ` class="mod-note mod-${x.mood}"` : ''}>${modLabel(x.mood)}${richComment(x.text)}</p>`}
      ${awarded ? `<p class="award-note">${tr('{name} gave this the {award} award: {note}', { name: esc(x.award.by), award: `<b>${esc(x.award.name)}</b>`, note: esc(x.award.note) })}</p>` : ''}
      <div class="cmt-acts">
        ${gone ? '' : mine ? ownScore(x.id, pts) : voteBox(x.id, you.score(x), true, true)}
        ${x.gone || gone ? '' : replyBtn(x.by)}
        ${mine && !x.gone ? `<button class="reply-btn quiet" data-withdraw="${esc(x.id)}">${tr('Withdraw')}</button>` : ''}
      </div>
    </div>
    <ul class="cmts">${kids.map(k => localHTML(k, depth + 1)).join('')}</ul>
  </li>`;
}

function composerHTML(parent, { reply = false, label = '', placeholder = tr('Add to the crosstalk…') } = {}) {
  const who = you.me().handle;
  return `<form class="composer paper${reply ? ' reply' : ''}" data-parent="${esc(parent)}">
    <label class="as">
      <span class="av-slot" data-av="${esc(who)}"></span>
      <span>${reply ? tr('Replying to {name} as {me}', { name: `<b>${esc(label)}</b>`, me: `<b class="me-handle">${esc(who)}</b>` }) : tr('Transmitting as {me}', { me: `<b class="me-handle">${esc(who)}</b>` })}</span>
      <button type="button" class="link-btn" data-identity>${tr('Change')}</button>
    </label>
    <textarea name="text" rows="${reply ? 2 : 3}" maxlength="600" required placeholder="${reply ? tr('Say something back…') : esc(placeholder)}" aria-label="${esc(reply ? tr('Your reply to {name}', { name: label }) : tr('Your comment'))}"></textarea>
    ${stickerBarHTML()}
    <div class="composer-row">
      <small class="hint">${tr('Stays on this device. Replies arrive over time.')}</small>
      ${reply ? `<button type="button" class="text-btn" data-cancel>${tr('Cancel')}</button>` : ''}
      <button type="submit" class="text-btn send">${tr('Transmit')}</button>
    </div>
  </form>`;
}

// A whole comment section: optional heading, the comment box, then everyone's comments.
// Your newest comments sit at the top, like a fresh post would; everyone else in the order they arrived.
export function talkHTML(threadId, { by = '', base = [], heading = true, foldAll = false, placeholder, note = '', empty = '' } = {}) {
  author = by;
  const local = you.childrenOf(threadId);
  const yours = local.filter(x => x.mine).reverse(), theirs = local.filter(x => !x.mine);
  const n = countFor(threadId, base);
  return `<section class="talk" data-talk="${esc(threadId)}" data-author="${esc(by)}">
    ${heading ? `<div class="cmt-bar">
      <h2 class="cmt-count">${tn(n, '{n} comment', '{n} comments')}</h2>
      ${foldAll && base.length > 1 ? `<button class="text-btn fold-all" data-fold-all aria-pressed="false">${tr('Fold all')}</button>` : ''}
    </div>` : ''}
    ${composerHTML(threadId, { placeholder })}
    ${note ? `<p class="fine-ink">${note}</p>` : ''}
    <ul class="cmts top">${yours.map(x => localHTML(x, 0)).join('')}${base.map((r, i) => commentHTML(r, `${threadId}/${i}`, 0)).join('')}${theirs.map(x => localHTML(x, 0)).join('')}</ul>
    ${!n && empty ? `<p class="fine-ink waiting">${empty}</p>` : ''}
  </section>`;
}

// Open a section straight at one comment (from a notification).
export function focusComment(root, itemId) {
  setTimeout(() => {
    const li = root.querySelector(`.cmt[data-key="${CSS.escape(itemId)}"]`);
    if (!li) return;
    for (let p = li.parentElement.closest('.cmt'); p; p = p.parentElement.closest('.cmt')) setFold(p, false);
    li.querySelector(':scope > .cmt-head').scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    li.classList.add('arrived');
  }, 80);
}

// Another feed can draw its own faces (Uplink paints headshots); otherwise it's the usual avatar.
let faceFor = () => null;
export function setFaceMaker(fn) { faceFor = fn; }

export function fillAvatars(root) {
  for (const s of root.querySelectorAll('.av-slot')) {
    const a = faceFor(s.dataset.av) || avatarEl(s.dataset.av);
    if (you.isMe(s.dataset.av)) {
      const h = you.handleHue(s.dataset.av);
      a.style.background = `radial-gradient(circle at 35% 30%, hsl(${(h + 40) % 360},80%,72%), hsl(${h},60%,42%))`;
      a.classList.add('me');
    }
    if (s.classList.contains('big')) a.classList.add('big');
    s.replaceWith(a);
  }
}

// ---------- tapping things ----------
function onClick(e) {
  const v = e.target.closest('.vote button');
  if (v) { e.preventDefault(); castVote(v.closest('.vote'), Number(v.dataset.dir)); return; }
  if (e.target.closest('[data-identity]')) { openIdentity(); return; }
  const talk = e.target.closest('.talk');
  if (!talk) return;
  const r = e.target.closest('[data-reply]');
  if (r) { openReply(r); return; }
  const st = e.target.closest('[data-insert]');
  if (st) { insertSticker(st); return; }
  const gt = e.target.closest('[data-gif-toggle]');
  if (gt) { const row = gt.closest('form').querySelector('.gif-row'); row.hidden = !row.hidden; gt.setAttribute('aria-expanded', String(!row.hidden)); return; }
  const x = e.target.closest('[data-cancel]');
  if (x) { x.closest('form').remove(); return; }
  const w = e.target.closest('[data-withdraw]');
  if (w) { askWithdraw(w, talk); return; }
  const all = e.target.closest('[data-fold-all]');
  if (all) { foldAll(all, talk); return; }
  // Fold a comment from its button, the coloured line beside it, or anywhere on its name row
  // (but not when someone is just selecting text).
  const fold = e.target.closest('[data-fold], .cmt-head');
  if (fold && !String(getSelection?.() || '')) toggleFold(fold.closest('.cmt'), talk);
}

function setFold(li, shut) {
  li.classList.toggle('folded', shut);
  li.querySelector(':scope > .cmt-head .fold').setAttribute('aria-expanded', !shut);
}

function toggleFold(li, talk) {
  const shut = !li.classList.contains('folded');
  setFold(li, shut);
  // Folding a long comment can leave its name row above the screen; bring it back into view.
  const head = li.querySelector(':scope > .cmt-head');
  const top = head.getBoundingClientRect().top;
  const bar = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
  if (shut && top < bar + 8) head.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  updateFoldAll(talk);
}

function foldAll(btn, talk) {
  const shut = btn.getAttribute('aria-pressed') !== 'true';
  for (const li of talk.querySelectorAll('.cmts.top > .cmt')) setFold(li, shut);
  updateFoldAll(talk);
}

function updateFoldAll(talk) {
  const btn = talk.querySelector('[data-fold-all]');
  if (!btn) return;
  const tops = [...talk.querySelectorAll('.cmts.top > .cmt')];
  const allShut = tops.length > 0 && tops.every(li => li.classList.contains('folded'));
  btn.setAttribute('aria-pressed', allShut);
  btn.textContent = allShut ? tr('Unfold all') : tr('Fold all');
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
  f.querySelector('textarea').focus();
}

const SENT = () => [tr('Signal sent. 0.8 light-seconds to Gorrowmere.'), tr('Transmitted. The Sump has picked it up.'), tr('Sent. Somewhere a speaker crackles.'),
  tr('Signal away. Locals are tuning in.'), tr('Transmitted on Channel 412.')];

function onSubmit(e) {
  const f = e.target.closest('.talk form.composer');
  if (!f) return;
  e.preventDefault();
  const talk = f.closest('.talk');
  const threadId = talk.dataset.talk;
  author = talk.dataset.author;
  const ta = f.querySelector('textarea');
  const text = ta.value.trim();
  if (!text) { ta.focus(); return; }
  const parent = f.dataset.parent;
  const x = you.postComment({ threadId, parentKey: parent, text });
  if (!x) return;
  const html = localHTML(x, depthOf(talk, parent));
  let ul;
  if (parent === threadId) {
    ul = talk.querySelector('.cmts.top');
    ul.insertAdjacentHTML('afterbegin', html);
    ta.value = ''; grow(ta);
    { const sent = SENT(); flash(f.querySelector('.hint'), sent[Math.floor(Math.random() * sent.length)]); }
  } else {
    ul = listUnder(talk, parent);
    ul.insertAdjacentHTML('beforeend', html);
    f.remove();
  }
  const li = ul.querySelector(`[data-key="${CSS.escape(x.id)}"]`);
  li.classList.add('arrived');
  fillAvatars(li);
  talk.querySelector(':scope > .waiting')?.remove();
  updateCount(talk);
}

function flash(el, text) {
  const was = el.dataset.was || el.textContent;
  el.dataset.was = was;
  el.textContent = text;
  el.classList.add('lit');
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.textContent = was; el.classList.remove('lit'); }, 4200);
}

function depthOf(talk, key) {
  if (key === talk.dataset.talk) return 0;
  const li = talk.querySelector(`.cmt[data-key="${CSS.escape(key)}"]`);
  return li ? Number(li.style.getPropertyValue('--d')) + 1 : 1;
}

function listUnder(talk, key) {
  if (key === talk.dataset.talk) return talk.querySelector('.cmts.top');
  const li = talk.querySelector(`.cmt[data-key="${CSS.escape(key)}"]`);
  if (!li) return null;
  let ul = li.querySelector(':scope > ul.cmts');
  if (!ul) { li.insertAdjacentHTML('beforeend', '<ul class="cmts"></ul>'); ul = li.querySelector(':scope > ul.cmts'); }
  return ul;
}

function askWithdraw(btn, talk) {
  if (btn.dataset.sure) {
    you.withdraw(btn.dataset.withdraw);
    redraw(talk);
    return;
  }
  btn.dataset.sure = '1';
  btn.textContent = tr('Tap again to withdraw');
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = tr('Withdraw'); } }, 4000);
}

// Draw a section again from scratch, keeping its settings.
function redraw(talk) {
  const id = talk.dataset.talk;
  const t = space(id);
  const fresh = document.createElement('template');
  fresh.innerHTML = talkHTML(id, { by: talk.dataset.author, base: t?.base || [], heading: !!talk.querySelector(':scope > .cmt-bar'),
    foldAll: !!talk.querySelector('[data-fold-all]'), placeholder: talk.querySelector('.composer textarea')?.placeholder,
    note: talk.querySelector(':scope > .fine-ink:not(.waiting)')?.innerHTML || '' }).trim();
  const el = fresh.content.firstElementChild;
  talk.replaceWith(el);
  fillAvatars(el);
}

function updateCount(talk) {
  const h = talk.querySelector(':scope > .cmt-bar .cmt-count');
  if (h) h.textContent = tn(countFor(talk.dataset.talk), '{n} comment', '{n} comments');
  document.dispatchEvent(new CustomEvent('talk-count', { detail: { thread: talk.dataset.talk } }));
}

// ---------- replies arriving while you watch ----------
const openTalks = () => [...document.querySelectorAll('.talk')].filter(t => t.offsetParent || t.closest('dialog[open]'));

function onChatter(type, d) {
  if (type === 'me') { for (const el of document.querySelectorAll('.me-handle')) el.textContent = you.me().handle; return; }
  if (type === 'tick') { for (const t of openTalks()) { liveScores(t); typing(t); } return; }
  if (type !== 'arrive') return;
  for (const talk of openTalks()) {
    const id = talk.dataset.talk;
    author = talk.dataset.author;
    for (const x of d.items) {
      if (x.thread !== id || talk.querySelector(`[data-key="${CSS.escape(x.id)}"]`)) continue;
      const ul = listUnder(talk, x.parent);
      if (!ul) continue;
      talk.querySelector(`[data-typing="${CSS.escape(x.id)}"]`)?.remove();
      ul.insertAdjacentHTML('beforeend', localHTML(x, depthOf(talk, x.parent)));
      const li = ul.lastElementChild;
      li.classList.add('arrived');
      fillAvatars(li);
    }
    // awards can land on comments already on screen, and the moderators can sweep a whole fight away
    for (const n of d.notes) if (n.kind === 'award' && n.thread === id) refreshItem(talk, n.item);
    for (const x of d.items) if (x.removes && x.thread === id) for (const rid of x.removes) refreshItem(talk, rid, false);
    talk.querySelector(':scope > .waiting')?.remove();
    updateCount(talk);
  }
}

function refreshItem(talk, id, glow = true) {
  const li = talk.querySelector(`.cmt.local[data-key="${CSS.escape(id)}"]`);
  const x = you.item(id);
  if (!li || !x) return;
  author = talk.dataset.author;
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

export function liveScores(root) {
  for (const box of root.querySelectorAll('[data-live]')) {
    const x = you.item(box.dataset.live);
    if (!x) continue;
    const base = you.score(x);
    if (Number(box.dataset.base) === base) continue;
    box.dataset.base = base;
    box.querySelector('.n').textContent = fmtCount(base + (votes[x.id] || 0));
  }
  for (const el of root.querySelectorAll('[data-own]')) {
    const x = you.item(el.dataset.own) || you.myThread(el.dataset.own);
    if (!x) continue;
    const n = fmtCount(you.score(x));
    const s = el.querySelector('.n');
    if (s.textContent !== n) { s.textContent = n; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  }
}

// "@vesper is transmitting…" shows for a few seconds before a reply lands
function typing(talk) {
  const soon = you.pendingFor(talk.dataset.talk).filter(x => x.at - Date.now() < 9000);
  for (const x of soon) {
    if (talk.querySelector(`[data-typing="${CSS.escape(x.id)}"]`)) continue;
    const ul = listUnder(talk, x.parent);
    if (!ul) continue;
    ul.insertAdjacentHTML('beforeend', `<li class="typing" data-typing="${esc(x.id)}" aria-hidden="true"><i></i><i></i><i></i> ${esc(tr('{name} is transmitting…', { name: x.by }))}</li>`);
  }
}

// ---------- your name ----------
const HUES = [12, 35, 52, 95, 150, 180, 205, 250, 285, 320];
function initIdentity() {
  const idd = document.getElementById('identity');
  if (!idd) return;
  idd.querySelector('.hues').innerHTML = HUES.map(h => `<label><input type="radio" name="hue" value="${h}"><i style="--h:${h}"></i><span class="sr-only">${tr('Colour {n}', { n: h })}</span></label>`).join('');
  idd.querySelector('form').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const h = you.cleanHandle(f.handle.value);
    if (!h) { f.querySelector('.err').textContent = tr('Use at least three letters or numbers.'); f.handle.focus(); return; }
    you.setMe(h, Number(f.hue.value || you.me().hue));
    idd.close();
  });
}

export function openIdentity() {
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
