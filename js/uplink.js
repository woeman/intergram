// Uplink: the professional network for every dimension. One sleek column of posts by
// private-equity squid, bossgirl mantises, sycophants and a five-billion-strong audit hivemind.
// Writing lives in data/uplink.txt (built to data/uplink.json by tools/build_uplink.py).
// Route: #/work. Reactions, connections, reposts and poll votes stay on this device.
import { avatarEl, accountName } from './ui.js';
import { url } from './media.js';
import { load, save } from './store.js';
import { esc, hash, fmtCount, reducedMotion, ageShort } from './util.js';
import { t as tr, tn, fmtNum } from './i18n.js';
// degrees as written in uplink.txt; the code checks the English, the page shows the translation
const deg = d => (d ? tr(d) : tr('3rd+'));
import { headshotSVG } from './headshot.js';   // company letter badges only: no drawn faces on Uplink
import { bench } from './chatter.js';
import { registerSpace, talkHTML, fillAvatars, focusComment, setFaceMaker } from './talk.js';

const BATCH = 8;
let data = { profiles: {}, posts: [], news: [] };
let signal = {}, cast = {}, onOpen = () => {};
let view, feedEl, sentinel, talkSheet, built = false, queue = [], shown = 0, lastId = null;
let reacted = load('upReacts', {}), connects = load('upConnects', {}), votes = load('upVotes', {}), reposts = load('upReposts', {});

// ---------- people ----------
export function profile(h) {
  const base = cast[h] || {};
  const p = data.profiles[h] || {};
  return { handle: h, name: p.name || (base.name && base.name !== 'unknown' ? base.name : h), species: p.species || base.species || '', ...p };
}

function avatarHTML(h, size = 48) {
  const p = profile(h);
  let face;
  if (p.photo && !cast[h]?.avatar) face = photoHTML(p);
  else if (p.look?.logo && !cast[h]?.avatar) face = headshotSVG(p.look, h);
  else { const el = avatarEl(h); el.className = 'avatar'; face = el.outerHTML; }
  const square = p.degree === 'Company' ? ' sq' : '';
  let ring = '';
  if (p.ring) {
    const id = 'r' + hash(h + size);
    ring = `<svg class="up-ring" viewBox="0 0 100 100" aria-hidden="true"><defs><path id="${id}" d="M50 50m-41 0a41 41 0 1 0 82 0a41 41 0 1 0-82 0"/></defs>
      <path d="M12 62A41 41 0 0 0 88 62" fill="none" stroke="var(--up-ring)" stroke-width="13"/>
      <text font-size="10.5" font-weight="700" fill="#fff" letter-spacing="1.2"><textPath href="#${id}" startOffset="${p.ring.length > 8 ? 4 : 12}%">#${esc(p.ring.replace(/ /g, ' '))}</textPath></text></svg>`;
  }
  return `<span class="up-av${square}" style="--s:${size}px">${face}${ring}</span>`;
}

// A real headshot picture (photo: in uplink.txt). Decorative: the name always sits beside it.
function photoHTML(p, large = false) {
  const src = large ? p.photo.replace(/([^/]+)$/, 'large/$1') : p.photo;
  return `<img class="hs hs-photo" src="${esc(url(src))}" alt="" loading="lazy" decoding="async" width="${large ? 900 : 288}" height="${large ? 900 : 288}">`;
}

function connectLabel(p) {
  if (p.degree?.startsWith('1st')) return null;
  const follow = p.degree === 'Company' || p.degree === 'Following';
  const on = !!connects[p.handle] || p.degree === 'Following';
  if (follow) return on ? [tr('✓ Following'), true] : [tr('+ Follow'), false];
  return on ? [tr('Pending'), true] : [tr('+ Connect'), false];
}

function connectBtn(p) {
  const c = connectLabel(p);
  if (!c) return '';
  return `<button class="up-connect" type="button" data-connect="${esc(p.handle)}" aria-pressed="${c[1]}">${c[0]}</button>`;
}

// ---------- reactions ----------
const REACT = {
  endorse: ['#4f8f6f', '<path d="M7 12.5l3.2 3.2L17 9"/>'],
  applaud: ['#c58a2e', '<path d="M12 5v3M7 7l2 2M17 7l-2 2M8 17c0-3 1.6-5 4-5s4 2 4 5"/>'],
  insight: ['#b8932c', '<path d="M9.5 16.5h5M10 19h4M12 5a4.5 4.5 0 0 0-2.6 8.2V15h5.2v-1.8A4.5 4.5 0 0 0 12 5z"/>'],
  synergy: ['#5a6fb0', '<circle cx="10" cy="12" r="3.6"/><circle cx="14" cy="12" r="3.6"/>'],
  ascend: ['#8a5cb3', '<path d="M12 18V6M7.5 10.5L12 6l4.5 4.5"/>'],
  love: ['#b5485c', '<path d="M12 18s-5-3.2-5-7a2.8 2.8 0 0 1 5-1.7A2.8 2.8 0 0 1 17 11c0 3.8-5 7-5 7z"/>'],
  celebrate: ['#c4652f', '<path d="M6 18l3-9 6 6zM14 6v2M18 10h-2M17 6l-1.5 1.5"/>'],
};
const reactIcon = k => `<i class="up-r" style="--rc:${REACT[k]?.[0] || '#777'}"><svg viewBox="0 0 24 24" aria-hidden="true">${REACT[k]?.[1] || ''}</svg></i>`;

// ---------- text ----------
function richText(s) {
  return esc(s).split(/\n{2,}/).map(par => `<p>${par.replace(/\n/g, '<br>')
    .replace(/(^|\s)(#[\w&]+)/g, '$1<span class="up-tag">$2</span>')
    .replace(/\{FirstName\}/g, '<span class="up-merge">{FirstName}</span>')}</p>`).join('');
}

// ---------- media by kind ----------
function signalPic(ref) {
  const [pid, n] = String(ref).split(':');
  const post = signal[pid];
  const item = post?.items[Number(n) || 0];
  return item ? { post, item } : null;
}


function chartSVG([vals, labels, title]) {
  const v = vals.split(',').map(Number), l = labels.split(',');
  const max = (Math.max(...v) || 1) * 1.1, W = 300, H = 150, pad = 26, bw = (W - pad * 2) / v.length;
  const y = n => H - 22 - (n / max) * (H - 40);
  const grid = [0.25, 0.5, 0.75, 1].map(f => `<path d="M${pad} ${y(max * f / 1.1)}H${W - pad}" stroke="currentColor" stroke-opacity=".12"/>`).join('');
  let marks;
  if (v.length > 6) {
    const pts = v.map((n, i) => `${pad + bw * (i + 0.5)},${y(n)}`);
    marks = `<path d="M${pts.join('L')}" fill="none" stroke="var(--accent)" stroke-width="2.4" stroke-linejoin="round"/>` +
      v.map((n, i) => `<circle cx="${pad + bw * (i + 0.5)}" cy="${y(n)}" r="3" fill="var(--psy2)"/>`).join('');
  } else {
    marks = v.map((n, i) => `<rect x="${pad + bw * i + bw * 0.18}" y="${y(n)}" width="${bw * 0.64}" height="${H - 22 - y(n)}" rx="2" fill="${i === v.length - 1 ? 'var(--accent)' : 'color-mix(in srgb, var(--accent2) 70%, transparent)'}"/>
      <text x="${pad + bw * (i + 0.5)}" y="${y(n) - 5}" text-anchor="middle" font-size="10" fill="currentColor">${n}</text>`).join('');
  }
  const xl = l.map((t, i) => `<text x="${pad + bw * (i + 0.5)}" y="${H - 6}" text-anchor="middle" font-size="9" fill="currentColor" opacity=".7">${esc(t)}</text>`).join('');
  return `<figure class="up-chart"><figcaption>${esc(title)}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${title}: ${l.map((t, i) => `${t} ${v[i]}`).join(', ')}`)}">${grid}${marks}${xl}</svg><small>${tr('Source: internal. Very internal.')}</small></figure>`;
}

// Uplink's own picture for a post (img: and alt: in uplink.txt)
function postPicHTML(post) {
  return `<figure class="up-photo"><img src="${esc(url(post.img))}" alt="${esc(post.alt || '')}" loading="lazy" decoding="async" width="720" height="720"></figure>`;
}

function mediaHTML(post, p) {
  const k = post.kind || 'text';
  if (post.img && k !== 'video' && k !== 'milestone') return postPicHTML(post);
  if (k === 'pic' && post.pic) {
    const sp = signalPic(post.pic);
    if (!sp) return '';
    const { item } = sp;
    const credit = sp.post.account !== post.by ? `<span class="up-credit">${tr('Borrowed from Signal · {who}', { who: esc(sp.post.account) })}</span>` : '';
    return `<button class="up-pic" type="button" data-signal="${esc(sp.post.id)}" style="aspect-ratio:${item.w}/${item.h}">
      <img src="${esc(url(item.src))}" alt="${esc(item.alt || '')}" loading="lazy" decoding="async" width="${item.w}" height="${item.h}">${credit}</button>`;
  }
  if (k === 'selfie') {
    const alt = tr('{name}, {species}, smiling for the camera.', p);
    return p.photo ? `<figure class="up-photo" role="img" aria-label="${esc(alt)}">${photoHTML(p, true)}</figure>` : '';
  }
  if (k === 'video') {
    const first = post.says?.[0] || ['', ''];
    return `<div class="up-video" data-video="${post.id}" role="img" aria-label="${esc(tr('Video of {name} talking to camera. Subtitles: {subs}', { name: p.name, subs: (post.says || []).map(s => s[0]).join(' ') }))}">
      ${post.img ? `<img class="hs hs-photo" src="${esc(url(post.img))}" alt="" loading="lazy" decoding="async" width="720" height="720">` : p.photo ? photoHTML(p, true) : ''}
      <span class="up-big" aria-hidden="true">${esc(first[1])}</span>
      <span class="up-sub" aria-hidden="true">${esc(first[0])}</span>
      <span class="up-vbtns"><button type="button" class="up-vbtn" data-cc aria-label="${tr('Subtitles')}" aria-pressed="true">${tr('CC')}</button>
      <button type="button" class="up-vbtn" data-mute aria-label="${tr('Sound')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z"/><path d="M17 9l4 6M21 9l-4 6"/></svg></button></span>
      <span class="up-vtime" aria-hidden="true">0:${String((post.says || []).length * 2).padStart(2, '0')}</span>
    </div>`;
  }
  if (k === 'chart' && post.chart) return chartSVG(post.chart);
  if (k === 'quote' || (k === 'promo' && post.quote)) {
    return `<blockquote class="up-quote"><span class="qmark" aria-hidden="true">“</span><p>${esc(post.quote)}</p><cite>${esc(p.name)}</cite></blockquote>`;
  }
  if (k === 'milestone') {
    return `<div class="up-mile"><span class="confetti" aria-hidden="true"></span><small>${tr('Celebrating')}</small><strong>${esc(post.title)}</strong><span>${tr('at {place}', { place: esc(post.at) })}</span>
      <span class="up-mile-av">${avatarHTML(post.by, 64)}</span></div>${post.img ? postPicHTML(post) : ''}`;
  }
  if (k === 'cert') {
    return `<div class="up-cert paper"><small>${tr('This certifies that')}</small><b>${esc(p.name)}</b><small>${tr('has been awarded')}</small>
      <strong>${esc(post.title)}</strong><span>${esc(post.at)}</span><i class="seal" aria-hidden="true">✦</i></div>`;
  }
  if (k === 'poll') {
    const mine = votes[post.id];
    const total = post.stats?.[0] || 100;
    return `<div class="up-poll" data-poll="${post.id}">${(post.options || []).map(([label, pct], i) => {
      const on = mine === i;
      return `<button type="button" class="up-opt${mine != null ? ' done' : ''}" data-opt="${i}" aria-pressed="${on}" style="--pct:${mine != null ? pct : 0}%">
        <span>${esc(label)}${on ? ' ✓' : ''}</span>${mine != null ? `<b>${pct}%</b>` : ''}</button>`;
    }).join('')}<small>${tr('{n} votes', { n: fmtCount(total + (mine != null ? 1 : 0)) })} · ${mine != null ? tr('You voted. The result is final.') : tr('Tap to vote')}</small></div>`;
  }
  if (k === 'doc') {
    const n = post.slides?.length || 0;
    return `<div class="up-doc"><div class="up-slides" tabindex="0" aria-label="${tr('Slides, {n} pages', { n })}">${(post.slides || []).map(([h, t], i) => `
      <section class="up-slide${i === 0 ? ' cover' : ''}"><span class="pg">${i + 1} / ${n}</span><h4>${esc(h)}</h4><p>${esc(t)}</p><span class="mark">${esc(p.name)}</span></section>`).join('')}</div></div>`;
  }
  if (k === 'job' && post.job) {
    const [title, co, where, openings] = post.job;
    return `<div class="up-job">${avatarHTML(post.by, 56)}<div><strong>${esc(title)}</strong><span>${esc(co)}</span><small>${esc(where)} · ${esc(openings)}</small></div>
      <button type="button" class="up-cta" data-toast="${tr('Thanks for applying! Your application is now being read by five billion people at once.')}">${tr('Apply')}</button></div>`;
  }
  if (k === 'promo' && !post.quote) {
    return `<div class="up-product" role="img" aria-label="${tr('A tall blue bottle of Brine-O Executive with a gold cap, glowing on a pedestal.')}"><svg viewBox="0 0 200 120" aria-hidden="true">
      <defs><linearGradient id="bo" x1="0" x2="1"><stop offset="0" stop-color="#174f63"/><stop offset=".5" stop-color="#3fa0b8"/><stop offset="1" stop-color="#174f63"/></linearGradient></defs>
      <ellipse cx="100" cy="108" rx="46" ry="7" fill="#000" opacity=".35"/><rect x="66" y="100" width="68" height="10" rx="3" fill="#2a2f3c"/>
      <path d="M88 22h24v8c8 6 10 12 10 22v44a6 6 0 0 1-6 6H84a6 6 0 0 1-6-6V52c0-10 2-16 10-22z" fill="url(#bo)"/>
      <rect x="88" y="12" width="24" height="11" rx="2" fill="#e9cf8a"/><rect x="80" y="56" width="40" height="22" fill="#f3e7c8"/>
      <text x="100" y="66" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-weight="700" font-size="9" fill="#174f63">BRINE-O</text>
      <text x="100" y="74" text-anchor="middle" font-family="Courier Prime, monospace" font-size="5" fill="#174f63">EXECUTIVE</text>
      <path d="M140 30l4 8M150 44l8 2M146 58l7-3" stroke="#e9cf8a" stroke-width="2" stroke-linecap="round"/></svg></div>`;
  }
  return '';
}

function ctaHTML(post) {
  if (!post.cta) return '';
  const [line, site, btn] = post.cta;
  return `<div class="up-promo-bar"><div><strong>${esc(line)}</strong><small>${esc(site)}</small></div>
    <button type="button" class="up-cta ghost" data-toast="${tr("Adverts on Intergram don't go anywhere. You're safe here.")}">${esc(btn || tr('Learn more'))}</button></div>`;
}

function commentHTML(c) {
  const p = profile(c.by);
  const mod = p.mod === 'yes';
  const body = c.removed
    ? `<p class="up-removed">${tr('Removed by the Professional Conduct Unit for breaching the Uplink Code of Conduct.')} <button type="button" class="up-peek">${tr('Read it anyway')}</button></p><p class="up-peeked" hidden>${richText(c.text)}</p>`
    : `<p>${richText(c.text)}</p>`;
  const times = c.times ? `<small class="up-times">${tr('and {n} others said exactly the same thing', { n: fmtNum(c.times) })}</small>` : '';
  const replies = c.replies?.length ? `<ul class="up-replies">${c.replies.map(commentHTML).join('')}</ul>` : '';
  return `<li class="up-cmt${mod ? ' mod' : ''}${c.removed ? ' gone' : ''}">${avatarHTML(c.by, 34)}<div class="up-cbody"><div class="up-bubble">
    <button type="button" class="up-cname" data-profile="${esc(c.by)}">${esc(p.name)}</button>${mod ? `<span class="up-modtag">${tr('Moderator')}</span>` : ''}
    <small>${esc(p.headline || p.species || '')}</small>${body}${times}</div>${replies}</div></li>`;
}

const countComments = list => list.reduce((n, c) => n + 1 + (c.replies?.length || 0), 0);

function commentsHTML(post) {
  const comments = post.comments || [];
  if (!comments.length) return '';
  const heated = comments.some(c => profile(c.by).mod === 'yes' || c.replies?.some(r => profile(r.by).mod === 'yes'));
  const more = countComments(comments.slice(1));
  const lock = post.locked ? `<p class="up-lock"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>${tr('Comments closed by the Professional Conduct Unit. Please settle this offline. (Please don\'t.)')}</p>` : '';
  return `<div class="up-cmts"><small class="up-sort">${tr('Most relevant')} ▾${heated ? ` <span class="up-heat">🔥 ${tr('This conversation got heated')}</span>` : ''}</small>
    <ul>${commentHTML(comments[0])}</ul>
    ${comments.length > 1 ? `<ul class="up-rest" hidden>${comments.slice(1).map(commentHTML).join('')}</ul><button type="button" class="up-loadmore" data-loadmore>${tn(more, 'Load {n} more comment', 'Load {n} more comments')}</button>` : ''}
    <div class="up-after"${comments.length > 1 ? ' hidden' : ''}>${lock}</div></div>`;
}

// ---------- a post ----------
function postHTML(post) {
  const p = profile(post.by);
  const promoted = post.age === 'Promoted';
  const mine = !!reacted[post.id], rp = !!reposts[post.id];
  const [r, c, s] = post.stats || [0, 0, 0];
  const long = post.text.length > 260 || post.text.split('\n').length > 5;
  const comments = post.comments || [];
  const loud = parseFloat(String(p.followers || '').replace(/,/g, '')) >= 500000 || /[MB]$/.test(p.followers || '');
  return `<article class="up-post${promoted ? ' promoted' : ''}" data-id="${post.id}">
    <header class="up-head">
      <button type="button" class="up-avbtn" data-profile="${esc(post.by)}" aria-label="${esc(p.name)}">${avatarHTML(post.by, 52)}</button>
      <div class="up-who">
        <div class="up-nameline"><button type="button" class="up-name" data-profile="${esc(post.by)}">${esc(p.name)}</button>${loud && !promoted ? `<span class="up-loud">${tr('Loud voice')}</span>` : ''}<span class="up-deg">· ${esc(deg(p.degree))}</span></div>
        <div class="up-headline">${esc(p.headline || p.species)}</div>
        ${p.services ? `<button type="button" class="up-svc" data-services="${esc(post.by)}">${tr('View my services')}</button>` : ''}
        <div class="up-meta">${promoted ? tr('Promoted') : esc(ageShort(post.age))} · <svg viewBox="0 0 24 24" aria-label="${tr('Visible to every dimension')}"><circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/></svg></div>
      </div>
      ${connectBtn(p)}
    </header>
    <div class="up-text${long ? ' clamp' : ''}">${richText(post.text)}${post.tags?.length ? `<p class="up-tags">${post.tags.map(t => `<span class="up-tag">${esc(t)}</span>`).join(' ')}</p>` : ''}</div>
    ${long ? `<button type="button" class="up-more">${tr('…more')}</button>` : ''}
    ${mediaHTML(post, p)}${ctaHTML(post)}
    <div class="up-social"><span class="up-rs">${(post.reacts || ['endorse']).slice(0, 3).map(reactIcon).join('')}<span data-rcount>${fmtNum(r + (mine ? 1 : 0))}</span></span>
      <span>${c ? `<button type="button" class="up-ccount" data-comments>${tn(c, '{n} comment', '{n} comments')}</button>` : ''}${s ? ` · ${tn(s + (rp ? 1 : 0), '{n} repost', '{n} reposts', { n: `<span data-scount>${fmtNum(s + (rp ? 1 : 0))}</span>` })}` : ''}</span></div>
    <div class="up-actions">
      <button type="button" data-react aria-pressed="${mine}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12.5l3.2 3.2L17 9"/><rect x="3" y="3" width="18" height="18" rx="5"/></svg><span>${mine ? tr('Endorsed') : tr('Endorse')}</span></button>
      <button type="button" data-comments><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg><span>${tr('Comment')}</span></button>
      <button type="button" data-repost aria-pressed="${rp}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 10V8a2 2 0 0 1 2-2h11l-3-3M19 14v2a2 2 0 0 1-2 2H6l3 3"/></svg><span>${rp ? tr('Reposted') : tr('Repost')}</span></button>
      <button type="button" data-toast="${tr("Messages can't cross dimensions, so this one stays with you.")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 16-3-6z"/></svg><span>${tr('Send')}</span></button>
    </div>
    ${commentsHTML(post)}
  </article>`;
}

// ---------- extras woven into the feed ----------
// The visitor has no picture: a plain signal badge, not a drawn face
const GUEST_BADGE = `<span class="avatar up-guest-badge" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2.2"/><path d="M8 8a5.5 5.5 0 0 0 0 8M16 8a5.5 5.5 0 0 1 0 8M5.2 5.2a9.5 9.5 0 0 0 0 13.6M18.8 5.2a9.5 9.5 0 0 1 0 13.6"/></svg></span>`;
function peopleHTML() {
  const people = Object.keys(data.profiles).filter(h => data.profiles[h].photo && !cast[h]?.avatar && !data.profiles[h].degree?.startsWith('1st'));
  const pick = shuffle(people).slice(0, 6);
  return `<section class="up-people" aria-label="${tr('People you may know')}"><h3>${tr('People you may know')}</h3><small>${tr("From your dimension's neighbouring dimensions")}</small>
    <div class="up-pcards">${pick.map(h => { const p = profile(h); return `<div class="up-pcard">${avatarHTML(h, 72)}
      <button type="button" class="up-name" data-profile="${esc(h)}">${esc(p.name)}</button><small>${esc(p.headline || '')}</small>${connectBtn(p)}</div>`; }).join('')}</div></section>`;
}

// ten headlines, picked fresh each time the news is drawn
function newsHTML() {
  return `<section class="up-news" aria-label="${tr('Uplink News')}"><h3>${tr('Uplink News')}</h3><small>${tr('Top stories in every dimension')}</small><ol>${shuffle(data.news).slice(0, 10).map(n =>
    `<li><strong>${esc(n.title)}</strong><small>${tr('{age} ago', { age: esc(ageShort(n.age)) })} · ${esc(n.readers)}</small></li>`).join('')}</ol></section>`;
}

function guestHTML() {
  return `<section class="up-guest"><span class="up-av" style="--s:64px">${GUEST_BADGE}</span>
    <strong>${tr('Guest from a lesser dimension')}</strong><small>${tr('Human (visiting) · Sector Nine')}</small>
    <dl><dt>${tr('Profile viewers')}</dt><dd>${fmtNum(4000)}</dd><dt>${tr('Connections')}</dt><dd>0</dd><dt>${tr('Endorsements')}</dt><dd data-endorse-count>0</dd></dl>
    <p>${tr('Every one of your profile viewers was Argus.')}</p></section>`;
}

function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// Posts seen on earlier visits, most recent first. A new visit starts with posts that aren't on
// this list, then the ones seen longest ago, so the feed never opens on the same post twice.
let seen = null;
function markSeen(id) {
  seen ||= [];
  const i = seen.indexOf(id);
  if (i >= 0) seen.splice(i, 1);
  seen.unshift(id);
  seen.length = Math.min(seen.length, Math.max(8, data.posts.length - 12));
}
function freshFirst(list) {
  seen = (load('upSeen', []) || []).filter(id => typeof id === 'string');
  const age = new Map(seen.map((id, i) => [id, i]));
  return list.map((p, i) => ({ p, k: age.has(p.id) ? 1e6 - age.get(p.id) : i - 1e6 })).sort((a, b) => a.k - b.k).map(x => x.p);
}

function nextBatch() {
  const out = [];
  for (let i = 0; i < BATCH; i++) {
    if (!queue.length) {
      queue = shuffle(data.posts);
      if (!shown) queue = freshFirst(queue);                     // a new visit opens on posts you haven't seen lately
      else if (queue[0]?.id === lastId) queue.push(queue.shift());   // no repeat across the reshuffle
    }
    // keep the same author from posting twice in a row
    const lastBy = data.posts.find(x => x.id === lastId)?.by;
    const k = queue.findIndex(x => x.by !== lastBy);
    const post = queue.splice(k > 0 ? k : 0, 1)[0];
    lastId = post.id;
    markSeen(post.id);
    out.push(postHTML(post));
    shown++;
    if (shown % 10 === 4) out.push(peopleHTML());
    if (shown % 12 === 8) out.push(`<div class="up-inline-news">${newsHTML()}</div>`);
  }
  feedEl.insertAdjacentHTML('beforeend', out.join(''));
  save('upSeen', seen);
  for (const v of feedEl.querySelectorAll('.up-video:not([data-watched])')) watchVideo(v);
}

// ---------- videos: a talking headshot with burnt-in subtitles ----------
let vio;
const timers = new Map();
function watchVideo(el) {
  el.dataset.watched = '1';
  vio ||= new IntersectionObserver(entries => {
    for (const e of entries) {
      if (e.isIntersecting && !view.hidden) playVideo(e.target); else stopVideo(e.target);
    }
  }, { threshold: 0.55 });
  vio.observe(el);
}
function playVideo(el) {
  if (timers.has(el)) return;
  const post = data.posts.find(p => p.id === el.dataset.video);
  const says = post?.says || [];
  let i = Number(el.dataset.i || 0);
  el.classList.add('talking');
  const step = () => {
    i = (i + 1) % says.length;
    el.dataset.i = i;
    el.querySelector('.up-sub').textContent = says[i][0];
    const big = el.querySelector('.up-big');
    big.textContent = says[i][1];
    big.classList.remove('pop'); void big.offsetWidth; big.classList.add('pop');
  };
  timers.set(el, setInterval(step, reducedMotion() ? 2600 : 1700));
}
function stopVideo(el) {
  clearInterval(timers.get(el));
  timers.delete(el);
  el.classList.remove('talking');
}
export function stopUplink() { for (const el of [...timers.keys()]) stopVideo(el); if (talkSheet?.open) talkSheet.close(); }

// ---------- sheets and toasts ----------
let sheet, toastEl, toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 3200);
}

function openProfile(h, focusServices = false) {
  const p = profile(h);
  const posts = data.posts.filter(x => x.by === h).length;
  sheet.querySelector('.up-sheet-body').innerHTML = `
    <div class="up-prof-top">${avatarHTML(h, 96)}<div><h3>${esc(p.name)}</h3><small>${esc(p.species)}${p.degree ? ` · ${esc(deg(p.degree))}` : ''}</small></div></div>
    <p class="up-prof-hl">${esc(p.headline || '')}</p>
    <p class="fine-ink">${tr('{n} followers', { n: esc(p.followers || '0') })} · ${tn(posts, '{n} post on Uplink', '{n} posts on Uplink')}${cast[h] ? ` · ${tr('also on Signal')}` : ''}</p>
    ${connectBtn(p)}
    ${p.services ? `<h4 id="up-services">${tr('Services')}</h4><ul class="up-svcs">${p.services.map(s => `<li><span>${esc(s.name)}</span><b>${esc(s.price || '')}</b></li>`).join('')}</ul>
      <button type="button" class="up-cta" data-toast="${esc(tr("Proposals can't cross dimensions. {name} will never know you asked.", { name: p.name }))}">${tr('Request a proposal')}</button>` : ''}`;
  sheet.querySelector('h2').textContent = focusServices && p.services ? tr('Services') : tr('Profile');
  if (!sheet.open) sheet.showModal();
  if (focusServices) sheet.querySelector('#up-services')?.scrollIntoView({ block: 'start' });
}

// ---------- clicks ----------
function onClick(e) {
  const t = e.target;
  const post = t.closest('.up-post');
  const id = post?.dataset.id;
  let b;
  if ((b = t.closest('[data-toast]'))) return toast(b.dataset.toast);
  if ((b = t.closest('[data-connect]'))) {
    const h = b.dataset.connect, p = profile(h);
    if (p.degree === 'Following') return toast(tr("You can't unfollow {name}. Nobody can.", { name: p.name }));
    if (connects[h]) delete connects[h]; else connects[h] = true;
    save('upConnects', connects);
    const c = connectLabel(p);
    for (const el of document.querySelectorAll(`[data-connect="${CSS.escape(h)}"]`)) { el.textContent = c[0]; el.setAttribute('aria-pressed', c[1]); }
    if (connects[h]) toast(p.degree === 'Company' ? tr('You now follow {name}. They already followed you.', { name: p.name }) : tr('Request sent to {name}. It should arrive in about 40,000 years.', { name: p.name }));
    return;
  }
  if ((b = t.closest('[data-services]'))) return openProfile(b.dataset.services, true);
  if ((b = t.closest('[data-profile]'))) return openProfile(b.dataset.profile);
  if ((b = t.closest('[data-signal]'))) { const sp = signal[b.dataset.signal]; if (sp) onOpen(sp); return; }
  if (t.closest('.up-more')) { post.querySelector('.up-text').classList.remove('clamp'); t.closest('.up-more').remove(); return; }
  if (t.closest('[data-react]')) {
    b = t.closest('[data-react]');
    if (reacted[id]) delete reacted[id]; else reacted[id] = true;
    save('upReacts', reacted);
    const on = !!reacted[id];
    b.setAttribute('aria-pressed', on);
    b.querySelector('span').textContent = on ? tr('Endorsed') : tr('Endorse');
    const base = data.posts.find(p => p.id === id)?.stats?.[0] || 0;
    for (const el of feedEl.querySelectorAll(`[data-id="${id}"] [data-rcount]`)) el.textContent = fmtNum(base + (on ? 1 : 0));
    updateGuest();
    return;
  }
  if (t.closest('[data-repost]')) {
    b = t.closest('[data-repost]');
    if (reposts[id]) delete reposts[id]; else reposts[id] = true;
    save('upReposts', reposts);
    b.setAttribute('aria-pressed', !!reposts[id]);
    b.querySelector('span').textContent = reposts[id] ? tr('Reposted') : tr('Repost');
    const base = data.posts.find(p => p.id === id)?.stats?.[2] || 0;
    for (const el of feedEl.querySelectorAll(`[data-id="${id}"] [data-scount]`)) el.textContent = fmtNum(base + (reposts[id] ? 1 : 0));
    if (reposts[id]) toast(tr('Reposted to your 0 connections. Bold move.'));
    return;
  }
  if ((b = t.closest('.up-peek'))) {
    const li = b.closest('.up-cmt');
    li.querySelector('.up-peeked').hidden = false;
    b.remove();
    return toast(tr("You didn't see that. The Professional Conduct Unit didn't see you see it."));
  }
  if (t.closest('[data-loadmore]')) {
    const rest = post.querySelector('.up-rest');
    if (rest?.hidden) { rest.hidden = false; post.querySelector('.up-loadmore')?.remove(); const a = post.querySelector('.up-after'); if (a) a.hidden = false; }
    return;
  }
  if (t.closest('[data-comments]')) return openComments(id);
  if ((b = t.closest('[data-opt]'))) {
    const pollEl = b.closest('[data-poll]');
    if (votes[pollEl.dataset.poll] != null) return toast(tr('You already voted. On Uplink, opinions are final.'));
    votes[pollEl.dataset.poll] = Number(b.dataset.opt);
    save('upVotes', votes);
    const p = data.posts.find(x => x.id === pollEl.dataset.poll);
    pollEl.outerHTML = mediaHTML(p, profile(p.by));
    return;
  }
  if (t.closest('[data-mute]')) return toast(tr('There is no sound. Nobody on Uplink has ever turned the sound on.'));
  if ((b = t.closest('[data-cc]'))) {
    const v = b.closest('.up-video'); v.classList.toggle('nocc');
    b.setAttribute('aria-pressed', !v.classList.contains('nocc'));
    return;
  }
  if (t.closest('[data-start-post]')) return toast(tr('Guests from other dimensions can only read Uplink. Posting needs a work visa.'));
}

// ---------- comments: you can join in here too (js/talk.js and js/chatter.js do the rest) ----------
// the scripted comments, as the comment sheet wants them: replies kept, removed ones shown as removed
const baseOf = post => {
  const one = (c, key) => ({ by: c.by,
    text: c.removed ? tr('[removed by the moderators]') : c.times ? `${c.text} ${tr('(and {n} others said exactly the same thing)', { n: fmtNum(c.times) })}` : c.text,
    votes: 3 + hash(post.id + key) % 400, replies: (c.replies || []).map((r, j) => one(r, key + '.' + j)) });
  return (post.comments || []).map((c, i) => one(c, String(i)));
};
let UPLINK_REGULARS = ['@tobble.gleam', '@we.ledger9', '@kael.intern', '@coach.saffi', '@zib.founds', '@argus.recruits', '@pim.talent', '@seraph.prism', '@quentin.spool', '@people.at.devour', '@dax.vell',
  '@grakk.unbowed', '@hustle.hen', '@lex.carapace', '@drones.local40k', '@tamsin.agrees', '@osric.bmt', '@nana.porrick', '@quiet.mopsy', '@spore.intern', '@dunmore.pike',
  '@tabby.lattice', '@vorlax.hoard', '@brevin.loop', '@glacia.mor', '@krill.collective', '@oubliette.hr', '@baron.vellum', '@prompt.goblin', '@ambassador.oom', '@burnout.bea',
  '@augustus.slyme', '@recruitbot.7', '@doris.drifte', '@mira.ledge', '@kvort.clear', '@duchess.ratchet', '@flex.mcgrind'];

// Uplink shows no drawn characters (Will, 4 December 2026). Someone with neither a headshot photo
// nor a Signal avatar stays off Uplink, with their posts and comments, until a photo arrives
// (add photo: to their profile in uplink.txt and they come back). Company letter badges stay.
const pictured = h => !!(cast[h] || data.profiles[h]?.photo || data.profiles[h]?.look?.logo);
function onlyPictured() {
  const keep = c => pictured(c.by);
  data.posts = data.posts.filter(p => pictured(p.by) && p.kind !== 'meme' && !(p.kind === 'selfie' && !p.img && !profile(p.by).photo))
    .map(p => ({ ...p, comments: (p.comments || []).filter(keep).map(c => c.replies ? { ...c, replies: c.replies.filter(keep) } : c) }));
  UPLINK_REGULARS = UPLINK_REGULARS.filter(pictured);
  bench(Object.keys(data.profiles).filter(h => !pictured(h)));
}

function openComments(id, item) {
  const post = data.posts.find(p => p.id === id);
  if (!post) return;
  const p = profile(post.by);
  const first = post.text.split('\n')[0];
  talkSheet.querySelector('.up-talk-body').innerHTML = `
    <div class="up-talk-post">${avatarHTML(post.by, 40)}<div><b>${esc(p.name)}</b><small>${esc(p.headline || p.species || '')}</small>
      <p>${richText(first.length > 220 ? first.slice(0, 219).trimEnd() + '…' : first)}</p></div></div>
    ${talkHTML(`w:${id}`, { by: post.by, base: baseOf(post), placeholder: tr('Add a comment. Keep it professional (nobody else will).') })}`;
  fillAvatars(talkSheet);
  if (!talkSheet.open) talkSheet.showModal();
  if (item) focusComment(talkSheet, item);
}

function updateGuest() {
  const n = Object.keys(reacted).length;
  for (const el of view.querySelectorAll('[data-endorse-count]')) el.textContent = n;
}

// ---------- set up ----------
export function initUplink(d, signalPosts, castAccounts, open) {
  data = d;
  for (const p of signalPosts) signal[p.id] = p;
  cast = castAccounts || {};
  onlyPictured();
  onOpen = open || onOpen;
  view = document.getElementById('view-work');
  view.addEventListener('click', onClick);

  sheet = document.createElement('dialog');
  sheet.className = 'sheet paper up-sheet';
  sheet.setAttribute('aria-labelledby', 'up-sheet-title');
  sheet.innerHTML = `<header class="sheet-head"><h2 id="up-sheet-title">${tr('Profile')}</h2><button class="icon-btn" data-close aria-label="${tr('Close')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header><div class="up-sheet-body"></div>`;
  document.body.append(sheet);
  sheet.querySelector('[data-close]').addEventListener('click', () => sheet.close());
  sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); else onClick(e); });

  talkSheet = document.createElement('dialog');
  talkSheet.className = 'sheet up-sheet up-talk-sheet';
  talkSheet.setAttribute('aria-labelledby', 'up-talk-title');
  talkSheet.innerHTML = `<header class="sheet-head"><h2 id="up-talk-title">${tr('Post')}</h2><button class="icon-btn" data-close aria-label="${tr('Close')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header><div class="up-talk-body"></div>`;
  document.body.append(talkSheet);
  talkSheet.querySelector('[data-close]').addEventListener('click', () => talkSheet.close());
  talkSheet.addEventListener('click', e => {
    if (e.target === talkSheet) return talkSheet.close();
    const b = e.target.closest('[data-profile]');
    if (b) openProfile(b.dataset.profile);
  });

  registerSpace(id => id.startsWith('w:'), id => {
    const post = data.posts.find(p => p.id === id.slice(2));
    if (!post) return null;
    const people = [...new Set([post.by, ...(post.comments || []).flatMap(c => [c.by, ...(c.replies || []).map(r => r.by)])])];
    return { by: post.by, c: 'Uplink', where: tr('Uplink'), kind: 'work', title: tr("{name}'s post", { name: profile(post.by).name }),
      base: baseOf(post), people, regulars: UPLINK_REGULARS.filter(h => (hash(post.id + h) % 4) === 0), link: item => `#/work/c/${post.id}${item ? '/' + item : ''}` };
  });
  // Uplink's own people get their painted headshots in comment sections too
  setFaceMaker(h => {
    const p = data.profiles[h];
    if (!(p?.look?.logo || p?.photo) || cast[h]?.avatar) return null;
    const el = document.createElement('span');
    el.className = 'avatar hs-av';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = p.photo ? photoHTML(p) : headshotSVG(p.look, h);   // look here is always a company badge
    return el;
  });

  toastEl = document.createElement('div');
  toastEl.className = 'up-toast';
  toastEl.setAttribute('role', 'status');
  document.body.append(toastEl);
}

export function showUplink(rest = []) {
  document.title = `${tr('Uplink')} · Intergram`;
  if (!built) {
    built = true;
    view.innerHTML = `<div class="up-page">
      <aside class="up-left">${guestHTML()}</aside>
      <div class="up-main">
        <header class="up-mast">
          <div class="up-brand"><svg class="up-emblem" viewBox="0 0 40 40" aria-hidden="true"><ellipse cx="20" cy="22" rx="17" ry="6.5" transform="rotate(-18 20 22)"/><path d="M20 30V9M13.5 15.5L20 9l6.5 6.5"/></svg>
            <span><b>${tr('Uplink')}</b><small>${tr('The professional network for every dimension')}</small></span></div>
          <button type="button" class="up-start" data-start-post><span class="up-av" style="--s:40px">${GUEST_BADGE}</span><span>${tr('Start a post, guest')}</span></button>
        </header>
        <div class="up-feed" aria-live="off"></div>
        <div class="up-sentinel" aria-hidden="true"></div>
      </div>
      <aside class="up-right">${newsHTML()}<p class="up-fine">${tr('Uplink is part of Intergram, a parody. Every company and person here is invented.')}</p></aside>
    </div>`;
    feedEl = view.querySelector('.up-feed');
    sentinel = view.querySelector('.up-sentinel');
    nextBatch();
    new IntersectionObserver(es => { if (es[0].isIntersecting && !view.hidden) nextBatch(); }, { rootMargin: '1200px 0px' }).observe(sentinel);
    updateGuest();
  } else {
    // coming back to the tab: restart any video on screen
    for (const v of feedEl.querySelectorAll('.up-video')) { vio.unobserve(v); vio.observe(v); }
  }
  // #/work/c/<post>/<comment>: open a post's comments straight at one comment (from a notification)
  if (rest[0] === 'c' && rest[1]) {
    history.replaceState(null, '', '#/work');
    openComments(rest[1], rest[2]);
  }
}
