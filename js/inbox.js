// Transmissions: the little bell. It lists replies, likes, awards and arguments about the
// things you've written in Crosstalk, and pops up a slip of paper when something new lands.
import * as you from './chatter.js';
import { esc, fmtCount } from './util.js';
import { t as tr, tn, locale } from './i18n.js';
import { richPreview } from './stickers.js';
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
  for (const b of document.querySelectorAll('[data-open-inbox]')) b.setAttribute('aria-label', n ? tr('Transmissions, {n} new', { n }) : tr('Transmissions'));
}

const link = n => linkFor(n.thread, n.item);
const short = (s, n = 90) => (s = String(s || '')).length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;

const B = h => `<b>${esc(h)}</b>`;
function words(n) {
  const x = you.item(n.item);
  const yours = x?.mine ? esc(`“${short(x.text, 60)}”`) : '';
  switch (n.kind) {
    case 'reply': return n.onThread ? tr('{name} commented on your thread: “{text}”', { name: B(n.by), text: richPreview(short(n.text)) })
      : tr('{name} replied: “{text}”', { name: B(n.by), text: richPreview(short(n.text)) });
    case 'argue': return tr('{name} and {other} are arguing under your comment. Grab a seat.', { name: B(n.by), other: B(n.other) });
    case 'votes': return n.isThread
      ? tr('Your thread reached {points}.', { points: `<b>${tr('{n} points', { n: fmtCount(n.n) })}</b>` })
        + (n.n >= 100 ? ' ' + tr('It’s on the front of {place}.', { place: esc(whereFor(n.thread) || tr('Crosstalk')) }) : '')
      : tr('Your comment reached {points}.', { points: `<b>${tr('{n} points', { n: fmtCount(n.n) })}</b>` }) + ' ' + yours;
    case 'ratio': return tr('Your comment is being voted down. Bold.') + ' ' + yours;
    case 'like': {
      const k = n.others?.length || 0;
      const who = k === 0 ? tr('{name} liked your comment.', { name: B(n.by) })
        : k === 1 ? tr('{name} and {other} liked your comment.', { name: B(n.by), other: B(n.others[0]) })
        : tr('{name} and {n} others liked your comment.', { name: B(n.by), n: k });
      return `${who} ${yours}`;
    }
    case 'defend': return tr('{name} stepped in to defend you. Apparently it’s because you’re human.', { name: B(n.by) });
    case 'heated': return tr('The fight under your comment is getting really heated. {n} comments and counting.', { n: n.n });
    case 'mod': return tn(n.n, '{name} removed {n} comment from the fight under your comment.', '{name} removed {n} comments from the fight under your comment.', { name: B(n.by) });
    case 'galaxy': return tn(n.n, 'The fight under your comment has gone intergalactic. {n} planet is now involved.', 'The fight under your comment has gone intergalactic. {n} planets are now involved.');
    case 'meet': return tr('They’re arranging to meet in a car park and settle the fight under your comment in person. Please don’t go.');
    case 'after': return tr('{name} posted an update from the car park: “{text}”', { name: B(n.by), text: richPreview(short(n.text)) });
    case 'award': return tr('{name} gave your comment the {award} award.', { name: B(n.by), award: `<b>✦ ${esc(n.award)}</b>` });
    default: return '';
  }
}

function when(at) {
  const m = (Date.now() - at) / 60e3;
  if (m < 1) return tr('just now');
  if (m < 60) return tr('{n} min ago', { n: Math.floor(m) });
  if (m < 1440) return tr('{n} h ago', { n: Math.floor(m / 60) });
  return new Date(at).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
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
        ${n.by ? `<span class="av-slot" data-av="${esc(n.by)}"></span>` : `<span class="glyph" aria-hidden="true">${n.kind === 'ratio' ? '▼' : n.kind === 'heated' ? '!' : n.kind === 'galaxy' ? '✺' : n.kind === 'meet' ? '⚑' : '▲'}</span>`}
        <span class="txt">${words(n)}<small>${esc(when(n.at))} · ${esc(short(titleFor(n.thread), 50))}</small></span>
      </a></li>`).join('')
    : `<li class="none">${tr('Nothing yet. Comment in any Crosstalk thread and the locals will get back to you. Some are quick. Some are 612 years old.')}</li>`;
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
    const r = c('reply'); if (r) bits.push(tn(r, '{n} reply', '{n} replies'));
    const l = c('like'); if (l) bits.push(tn(l, '{n} like', '{n} likes'));
    const a = c('award'); if (a) bits.push(tn(a, 'an award', '{n} awards'));
    const g = c('argue'); if (g) bits.push(tn(g, 'an argument', '{n} arguments'));
    const gx = c('galaxy'); if (gx) bits.push(tn(gx, 'an intergalactic feud', '{n} intergalactic feuds'));
    const mt = c('meet'); if (mt) bits.push(tn(mt, 'a car park showdown being planned', '{n} car park showdowns being planned'));
    const m = c('mod'); if (m) bits.push(tn(m, 'a moderator clean-up', '{n} moderator clean-ups'));
    const v = c('votes'); if (v) bits.push(tr('more points'));
    let list = bits[0] || tr('news');
    try { if (bits.length > 1) list = new Intl.ListFormat(locale(), { type: 'conjunction' }).format(bits); } catch { list = bits.join(', '); }
    const msg = away ? tr('While you were away: {list}.', { list }) : tr('{list}.', { list });
    queue.push({ html: esc(msg), href: null });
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
    <button class="icon-btn" data-dismiss aria-label="${tr('Dismiss')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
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
