// Transmissions: the little bell. It lists replies, likes, awards and arguments about the
// things you've written in Crosstalk, and pops up a slip of paper when something new lands.
import * as you from './chatter.js';
import { esc, fmtCount } from './util.js';
import { fillAvatars, linkFor, titleFor, whereFor } from './talk.js';

const $ = id => document.getElementById(id);
let queue = [], showing = false;

export function initInbox() {
  for (const b of document.querySelectorAll('[data-open-inbox]')) b.addEventListener('click', openInbox);
  $('inbox').addEventListener('click', e => { if (e.target.closest('a')) $('inbox').close(); });
  $('toast').addEventListener('click', e => { if (e.target.closest('[data-dismiss]')) hideToast(); });
  you.onChatter((type, d) => {
    if (type === 'arrive') announce(d);
    if (type !== 'tick') badge();
  });
  badge();
  you.startClock();
}

function badge() {
  const n = you.unread();
  for (const b of document.querySelectorAll('[data-inbox-count]')) {
    b.textContent = n > 99 ? '99+' : String(n);
    b.hidden = !n;
  }
  for (const b of document.querySelectorAll('[data-open-inbox]')) b.setAttribute('aria-label', n ? `Transmissions, ${n} new` : 'Transmissions');
}

const link = n => linkFor(n.thread, n.item);
const short = (s, n = 90) => (s = String(s || '')).length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;

function words(n) {
  const x = you.item(n.item);
  const yours = x?.mine ? `“${short(x.text, 60)}”` : '';
  switch (n.kind) {
    case 'reply': return n.onThread ? `<b>${esc(n.by)}</b> commented on your thread: “${esc(short(n.text))}”` : `<b>${esc(n.by)}</b> replied: “${esc(short(n.text))}”`;
    case 'argue': return `<b>${esc(n.by)}</b> and <b>${esc(n.other)}</b> are arguing under your comment. Grab a seat.`;
    case 'votes': return n.isThread ? `Your thread reached <b>${fmtCount(n.n)} points</b>.${n.n >= 100 ? ' It’s on the front of ' + esc(whereFor(n.thread) || 'Crosstalk') + '.' : ''}`
      : `Your comment reached <b>${fmtCount(n.n)} points</b>. ${esc(yours)}`;
    case 'ratio': return `Your comment is being voted down. Bold. ${esc(yours)}`;
    case 'like': {
      const k = n.others?.length || 0;
      const who = k === 0 ? `<b>${esc(n.by)}</b>` : k === 1 ? `<b>${esc(n.by)}</b> and <b>${esc(n.others[0])}</b>` : `<b>${esc(n.by)}</b> and ${k} others`;
      return `${who} liked your comment. ${esc(yours)}`;
    }
    case 'defend': return `<b>${esc(n.by)}</b> stepped in to defend you. Apparently it’s because you’re human.`;
    case 'heated': return `The fight under your comment is getting <b>really</b> heated. ${n.n} comments and counting.`;
    case 'mod': return `<b>${esc(n.by)}</b> removed ${n.n} comments from the fight under your comment.`;
    case 'award': return `<b>${esc(n.by)}</b> gave your comment the <b>✦ ${esc(n.award)}</b> award.`;
    default: return '';
  }
}

function when(at) {
  const m = (Date.now() - at) / 60e3;
  if (m < 1) return 'just now';
  if (m < 60) return `${Math.floor(m)} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  return new Date(at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}

// Likes on the same comment are gathered into one line: "@vesper and 3 others liked your comment".
function grouped(all) {
  const out = [], likes = {};
  for (const n of all) {
    if (n.kind !== 'like') { out.push(n); continue; }
    if (likes[n.item]) { likes[n.item].others.push(n.by); continue; }
    likes[n.item] = { ...n, others: [] };
    out.push(likes[n.item]);
  }
  return out;
}

function openInbox() {
  const list = grouped(you.notes());
  const box = $('inbox').querySelector('.inbox-list');
  const seen = you.seenAt();
  box.innerHTML = list.length
    ? list.slice(0, 150).map(n => `<li class="${n.kind}${n.at > seen ? ' new' : ''}"><a href="${link(n)}">
        ${n.by ? `<span class="av-slot" data-av="${esc(n.by)}"></span>` : `<span class="glyph" aria-hidden="true">${n.kind === 'ratio' ? '▼' : n.kind === 'heated' ? '!' : '▲'}</span>`}
        <span class="txt">${words(n)}<small>${esc(when(n.at))} · ${esc(short(titleFor(n.thread), 50))}</small></span>
      </a></li>`).join('')
    : `<li class="none">Nothing yet. Comment in any Crosstalk thread and the locals will get back to you. Some are quick. Some are 612 years old.</li>`;
  fillAvatars(box);
  $('inbox').showModal();
  you.markSeen();   // opening the list counts as reading everything in it
}

// ---------- the slip of paper that pops up ----------
function announce({ notes, away }) {
  if (!notes.length) return;
  if (away || notes.length > 3) {
    const c = k => notes.filter(n => n.kind === k).length;
    const bits = [];
    const r = c('reply'); if (r) bits.push(`${r} ${r === 1 ? 'reply' : 'replies'}`);
    const l = c('like'); if (l) bits.push(`${l} ${l === 1 ? 'like' : 'likes'}`);
    const a = c('award'); if (a) bits.push(`${a === 1 ? 'an award' : a + ' awards'}`);
    const g = c('argue'); if (g) bits.push(`${g === 1 ? 'an argument' : g + ' arguments'}`);
    const m = c('mod'); if (m) bits.push(`${m === 1 ? 'a moderator clean-up' : m + ' moderator clean-ups'}`);
    const v = c('votes'); if (v) bits.push('more points');
    const list = bits.length > 1 ? bits.slice(0, -1).join(', ') + ' and ' + bits.at(-1) : bits[0] || 'news';
    queue.push({ html: `${away ? 'While you were away: ' : ''}${esc(list)}.`, href: null });
  } else {
    // don't interrupt with a reply you can already see arriving on the page
    for (const n of notes) {
      if (n.kind === 'reply' && [...document.querySelectorAll('.talk')].some(t => t.dataset.talk === n.thread && (t.offsetParent || t.closest('dialog[open]')))) continue;
      queue.push({ html: words(n), by: n.by, href: link(n) });
    }
  }
  next();
}

function next() {
  if (showing || !queue.length) return;
  const t = queue.shift();
  const el = $('toast');
  el.innerHTML = `<a class="toast-body" ${t.href ? `href="${t.href}"` : 'href="#" data-open-inbox-toast'}>
      ${t.by ? `<span class="av-slot" data-av="${esc(t.by)}"></span>` : '<span class="glyph" aria-hidden="true">✦</span>'}
      <span>${t.html}</span></a>
    <button class="icon-btn" data-dismiss aria-label="Dismiss"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
  fillAvatars(el);
  el.querySelector('[data-open-inbox-toast]')?.addEventListener('click', e => { e.preventDefault(); hideToast(); openInbox(); });
  el.querySelector('.toast-body').addEventListener('click', () => hideToast());
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('on'));
  showing = true;
  clearTimeout(el._t);
  el._t = setTimeout(hideToast, 5200);
}

function hideToast() {
  const el = $('toast');
  el.classList.remove('on');
  clearTimeout(el._t);
  setTimeout(() => { el.hidden = true; showing = false; next(); }, 260);
}
