// Alien emoji and GIFs for comments. Written lines (data/replies.txt) can use them:
//   :blorp:  :glorb:  :zorp:  :tentahug:  :saucerlove:  :sporkle:  :wobble:  :ringsmile:  :eyestalk:  :antenna:
//   [gif:party] [gif:saucer] [gif:council] [gif:jellyclap] [gif:planetlove] [gif:iconic] [gif:sobbing] [gif:vibing]
// Everything is drawn here in SVG and CSS. The "GIFs" are little looping animations, not files, and they
// sit still for visitors who have asked for less motion.
import { esc } from './util.js';
import { t as tr, N } from './i18n.js';

// ---------- alien emoji: tiny inline pictures, about the size of a letter ----------
const E = (body, label) => ({ body, label });
const EMOJI = {
  blorp: E(`<circle cx="12" cy="13" r="9" fill="#8fd16a"/><circle cx="7.5" cy="11" r="2" fill="#fff"/><circle cx="12" cy="9" r="2" fill="#fff"/><circle cx="16.5" cy="11" r="2" fill="#fff"/>
    <circle cx="7.8" cy="11.3" r="1" fill="#222"/><circle cx="12.2" cy="9.3" r="1" fill="#222"/><circle cx="16.8" cy="11.3" r="1" fill="#222"/><path d="M7.5 15.5q4.5 4 9 0" stroke="#2a5a1c" stroke-width="1.4" fill="none" stroke-linecap="round"/>`, N('three-eyed smile')),
  glorb: E(`<path d="M4 15c0-6 3.5-10 8-10s8 4 8 10c0 3-2 5-4 4.5-1.4-.3-2 1-4 1s-2.6-1.3-4-1C6 20 4 18 4 15z" fill="#b07ae0"/>
    <path d="M7 10.6c.7-1.2 2.4-1 2.6.3.2-1.3 1.9-1.5 2.6-.3.7 1.4-2.6 3.4-2.6 3.4s-3.3-2-2.6-3.4zM12.2 10.6c.7-1.2 2.4-1 2.6.3.2-1.3 1.9-1.5 2.6-.3.7 1.4-2.6 3.4-2.6 3.4s-3.3-2-2.6-3.4z" fill="#ff4f8b"/>
    <path d="M9.5 16.5q2.5 1.8 5 0" stroke="#4b2470" stroke-width="1.3" fill="none" stroke-linecap="round"/>`, N('blob with heart eyes')),
  zorp: E(`<path d="M12 3c5 0 8 3.5 8 7.5 0 5-4.5 10.5-8 10.5S4 15.5 4 10.5C4 6.5 7 3 12 3z" fill="#b9c4c9"/>
    <path d="M6.3 10.5c1.8-.6 4 .6 4.6 2.6-1.9.6-4-.6-4.6-2.6zM17.7 10.5c-1.8-.6-4 .6-4.6 2.6 1.9.6 4-.6 4.6-2.6z" fill="#1a1a22"/><path d="M10.5 17h3" stroke="#555" stroke-width="1" stroke-linecap="round"/>`, N('grey alien face')),
  tentahug: E(`<path d="M12 20s-7-4.3-7-9.3C5 8 7 6.5 9 6.5c1.4 0 2.4.8 3 1.8.6-1 1.6-1.8 3-1.8 2 0 4 1.5 4 4.2 0 5-7 9.3-7 9.3z" fill="#ff5d8f"/>
    <path d="M2.5 13c2 0 2 3 4 3M21.5 13c-2 0-2 3-4 3M3 9.5c1.6.3 2 2 3.2 2M21 9.5c-1.6.3-2 2-3.2 2" stroke="#c45ad8" stroke-width="2" fill="none" stroke-linecap="round"/>`, N('tentacles hugging a heart')),
  saucerlove: E(`<ellipse cx="12" cy="9.5" rx="9.5" ry="3.2" fill="#9aa7b4"/><path d="M8 8.5a4 4 0 0 1 8 0z" fill="#8fe3ff"/><circle cx="7" cy="10" r=".9" fill="#ffd84d"/><circle cx="12" cy="10.6" r=".9" fill="#ffd84d"/><circle cx="17" cy="10" r=".9" fill="#ffd84d"/>
    <path d="M8.5 13l-2 8h11l-2-8z" fill="#fff6a8" opacity=".55"/><path d="M12 20.3s-2.6-1.6-2.6-3.3c0-.9.7-1.5 1.4-1.5.6 0 1 .3 1.2.7.2-.4.6-.7 1.2-.7.7 0 1.4.6 1.4 1.5 0 1.7-2.6 3.3-2.6 3.3z" fill="#ff4f8b"/>`, N('flying saucer beaming a heart')),
  sporkle: E(`<path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8z" fill="#ffd84d"/><circle cx="18.5" cy="18.5" r="2.2" fill="#7fe0c4"/><circle cx="5.5" cy="18" r="1.5" fill="#ff8fc0"/><circle cx="19" cy="4.5" r="1.2" fill="#b07ae0"/>`, N('sparkling spores')),
  wobble: E(`<path class="ae-wob" d="M5 19c-1.5-5 0-13 7-13s8.5 8 7 13c-.6 1.8-2.3 1.2-3.4 0-1 1.2-2.4 1.2-3.6 0-1.2 1.2-2.6 1.2-3.6 0C7.3 20.2 5.6 20.8 5 19z" fill="#7fe0c4"/>
    <circle cx="9.5" cy="12" r="1.3" fill="#123"/><circle cx="14.5" cy="12" r="1.3" fill="#123"/><path d="M10 15.2q2 1.2 4 0" stroke="#123" stroke-width="1.1" fill="none" stroke-linecap="round"/>`, N('happy jelly wobbling')),
  ringsmile: E(`<ellipse cx="12" cy="13" rx="11" ry="3.2" fill="none" stroke="#e9b949" stroke-width="1.8"/><circle cx="12" cy="12" r="6.5" fill="#f08a5d"/><path d="M1.5 12.6c3 2.4 18 2.4 21 0" stroke="#e9b949" stroke-width="1.8" fill="none"/>
    <circle cx="9.8" cy="10.5" r=".95" fill="#3a1a10"/><circle cx="14.2" cy="10.5" r=".95" fill="#3a1a10"/><path d="M10 13.4q2 1.5 4 0" stroke="#3a1a10" stroke-width="1" fill="none" stroke-linecap="round"/>`, N('smiling ringed planet')),
  eyestalk: E(`<path d="M12 22V11" stroke="#8fd16a" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="8" r="5.5" fill="#fff" stroke="#8fd16a" stroke-width="1.6"/><path d="M9.3 8.4q2.7-2.4 5.4 0" stroke="#222" stroke-width="1.6" fill="none" stroke-linecap="round"/>`, N('winking eye on a stalk')),
  antenna: E(`<circle cx="12" cy="15" r="7" fill="#ffb3d1"/><path class="ae-ant" d="M9 9L6.5 3.5M15 9l2.5-5.5" stroke="#6b4fa0" stroke-width="1.5" stroke-linecap="round"/><circle cx="6.3" cy="3.2" r="1.6" fill="#ffd84d"/><circle cx="17.7" cy="3.2" r="1.6" fill="#ffd84d"/>
    <circle cx="9.7" cy="14" r="1.1" fill="#222"/><circle cx="14.3" cy="14" r="1.1" fill="#222"/><path d="M9.8 17.2q2.2 1.6 4.4 0" stroke="#222" stroke-width="1.1" fill="none" stroke-linecap="round"/>`, N('waving antennae')),
};

const emojiHTML = name => {
  const e = EMOJI[name];
  return `<svg class="aemoji ae-${name}" viewBox="0 0 24 24" role="img" aria-label="${esc(tr(e.label))}"><title>${esc(tr(e.label))}</title>${e.body}</svg>`;
};

// ---------- GIFs: little looping animations with a caption, in a frame marked GIF ----------
const G = (art, caption, label) => ({ art, caption, label });
const GIFS = {
  party: G(`<g class="g-bounce"><path d="M30 60c-2-14 4-28 20-28s22 14 20 28c-1 5-6 4-9 1-3 3-6 3-9 0-3 3-6 3-9 0-4 3-12 4-13-1z" fill="#8fd16a"/>
      <circle cx="42" cy="45" r="4" fill="#fff"/><circle cx="58" cy="45" r="4" fill="#fff"/><circle cx="43" cy="46" r="2" fill="#222"/><circle cx="59" cy="46" r="2" fill="#222"/><path d="M42 53q8 7 16 0" stroke="#2a5a1c" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M44 32l6-14 6 14z" fill="#ff5d8f"/><circle cx="50" cy="17" r="2.5" fill="#ffd84d"/></g>
    <g class="g-confetti"><rect x="12" y="10" width="4" height="7" fill="#ffd84d"/><rect x="84" y="16" width="4" height="7" fill="#ff5d8f"/><rect x="20" y="30" width="4" height="7" fill="#7fe0c4"/><rect x="78" y="40" width="4" height="7" fill="#b07ae0"/><rect x="66" y="8" width="4" height="7" fill="#7fe0c4"/></g>`,
    N("LET'S GOOOOO"), N('a green blob in a party hat bouncing in confetti')),
  saucer: G(`<path class="g-beam" d="M38 40L26 70h48L62 40z" fill="#fff6a8" opacity=".5"/>
    <g class="g-hover"><ellipse cx="50" cy="34" rx="30" ry="9" fill="#9aa7b4"/><path d="M37 31a13 12 0 0 1 26 0z" fill="#8fe3ff"/>
      <circle class="g-blink" cx="32" cy="36" r="2.4" fill="#ffd84d"/><circle class="g-blink b2" cx="50" cy="38" r="2.4" fill="#ff5d8f"/><circle class="g-blink" cx="68" cy="36" r="2.4" fill="#ffd84d"/></g>
    <g class="g-rise"><rect x="44" y="56" width="12" height="10" rx="2" fill="#f2e6cf"/><path d="M46 59h8M46 62h6" stroke="#6b4fa0" stroke-width="1.2"/></g>`,
    N('beam this post up'), N('a flying saucer beaming a post up into the sky')),
  council: G(`<g class="g-nod"><path d="M50 14c14 0 22 9 22 20 0 13-11 26-22 26S28 47 28 34c0-11 8-20 22-20z" fill="#b9c4c9"/>
      <ellipse cx="41" cy="33" rx="5" ry="3.5" fill="#1a1a22" transform="rotate(20 41 33)"/><ellipse cx="59" cy="33" rx="5" ry="3.5" fill="#1a1a22" transform="rotate(-20 59 33)"/><ellipse cx="50" cy="25" rx="4" ry="3" fill="#1a1a22"/>
      <path d="M44 46q6 5 12 0" stroke="#444" stroke-width="2" fill="none" stroke-linecap="round"/></g>
    <g class="g-thumb"><rect x="70" y="50" width="12" height="16" rx="3" fill="#8fd16a"/><rect x="72" y="40" width="6" height="14" rx="3" fill="#8fd16a"/></g>
    <g class="g-thumb b2"><rect x="18" y="50" width="12" height="16" rx="3" fill="#8fd16a"/><rect x="22" y="40" width="6" height="14" rx="3" fill="#8fd16a"/></g>`,
    N('approved by the High Council'), N('a grey alien with three eyes nodding and giving two thumbs up')),
  jellyclap: G(`<g class="g-bob"><path d="M28 36c0-13 10-22 22-22s22 9 22 22z" fill="#c9a6f2" opacity=".9"/><circle cx="43" cy="28" r="2.2" fill="#3a1a5a"/><circle cx="57" cy="28" r="2.2" fill="#3a1a5a"/><path d="M45 32q5 4 10 0" stroke="#3a1a5a" stroke-width="1.8" fill="none" stroke-linecap="round"/></g>
    <path class="g-clapL" d="M36 36c-4 10 4 16-2 28" stroke="#c9a6f2" stroke-width="4" fill="none" stroke-linecap="round"/><path class="g-clapR" d="M64 36c4 10-4 16 2 28" stroke="#c9a6f2" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M44 37c-1 9 2 14 0 22M56 37c1 9-2 14 0 22" stroke="#e3cdfb" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    <g class="g-spark"><path d="M50 56l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#ffd84d"/></g>`,
    N('*claps in tentacle*'), N('a jellyfish clapping two tentacles together')),
  planetlove: G(`<g class="g-pulse"><circle cx="50" cy="40" r="20" fill="#f08a5d"/><ellipse cx="50" cy="42" rx="34" ry="8" fill="none" stroke="#e9b949" stroke-width="3"/>
      <path d="M40 34c1-2.5 4.5-2 4.6.4.2-2.4 3.6-2.9 4.6-.4 1.2 2.8-4.6 6-4.6 6s-5.8-3.2-4.6-6zM51 34c1-2.5 4.5-2 4.6.4.2-2.4 3.6-2.9 4.6-.4 1.2 2.8-4.6 6-4.6 6s-5.8-3.2-4.6-6z" fill="#ff2e6a"/>
      <path d="M43 47q7 6 14 0" stroke="#3a1a10" stroke-width="2" fill="none" stroke-linecap="round"/></g>
    <g class="g-float"><path d="M18 22c0-2 3-3 4-1 1-2 4-1 4 1 0 3-4 5-4 5s-4-2-4-5z" fill="#ff5d8f"/><path d="M76 14c0-2 3-3 4-1 1-2 4-1 4 1 0 3-4 5-4 5s-4-2-4-5z" fill="#ff5d8f"/><path d="M80 60c0-2 3-3 4-1 1-2 4-1 4 1 0 3-4 5-4 5s-4-2-4-5z" fill="#ff5d8f"/></g>`,
    N('my whole planet loves this'), N('a ringed planet with heart eyes, little hearts floating around it')),
  iconic: G(`<g class="g-burst"><circle cx="24" cy="24" r="3" fill="#ffd84d"/><path d="M24 12v6M24 30v6M12 24h6M30 24h6M16 16l4 4M28 28l4 4M32 16l-4 4M16 32l4-4" stroke="#ffd84d" stroke-width="2" stroke-linecap="round"/></g>
    <g class="g-burst b2"><circle cx="76" cy="22" r="3" fill="#ff5d8f"/><path d="M76 10v6M76 28v6M64 22h6M82 22h6M68 14l4 4M80 26l4 4M84 14l-4 4M68 30l4-4" stroke="#ff5d8f" stroke-width="2" stroke-linecap="round"/></g>
    <g class="g-burst b3"><circle cx="52" cy="14" r="2.5" fill="#7fe0c4"/><path d="M52 4v5M52 19v5M42 14h5M57 14h5" stroke="#7fe0c4" stroke-width="2" stroke-linecap="round"/></g>
    <text class="g-flash" x="50" y="58" text-anchor="middle" font-size="22" font-weight="900" font-style="italic" fill="#fff6e0" stroke="#c4457e" stroke-width="1.2" letter-spacing="1">ICONIC</text>`,
    N('nebula fireworks'), N('fireworks going off in space behind the word ICONIC')),
  sobbing: G(`<g class="g-shake"><path d="M30 58c-2-15 5-30 20-30s22 15 20 30c-1 5-7 4-10 1-3 3-7 3-10 0-3 3-7 3-10 0-3 3-9 4-10-1z" fill="#8fe3ff"/>
      <path d="M38 42q4-4 8 0M54 42q4-4 8 0" stroke="#123" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M43 52q7 5 14 0" stroke="#123" stroke-width="2.2" fill="none" stroke-linecap="round"/></g>
    <path class="g-tear" d="M38 46c-2 6-1 10 1 14" stroke="#3aa8ff" stroke-width="3" fill="none" stroke-linecap="round"/><path class="g-tear b2" d="M62 46c2 6 1 10-1 14" stroke="#3aa8ff" stroke-width="3" fill="none" stroke-linecap="round"/>`,
    N("i'm not crying, you're crying"), N('a pale blue blob crying happy tears')),
  vibing: G(`<g class="g-sway"><path d="M28 66c6-4 6-14 14-14s8 10 16 10 6-12 14-12" stroke="#f08a5d" stroke-width="10" fill="none" stroke-linecap="round"/>
      <circle cx="72" cy="48" r="9" fill="#f08a5d"/><rect x="65" y="44" width="15" height="5" rx="2" fill="#1a1a22"/><path d="M69 53q3 2.4 6 0" stroke="#3a1a10" stroke-width="1.6" fill="none" stroke-linecap="round"/></g>
    <g class="g-notes"><path d="M20 30v-12l8-2v12" stroke="#b07ae0" stroke-width="2" fill="none"/><circle cx="18" cy="30" r="3" fill="#b07ae0"/><circle cx="26" cy="28" r="3" fill="#b07ae0"/>
      <path d="M46 20v-10" stroke="#7fe0c4" stroke-width="2"/><circle cx="44" cy="20" r="3" fill="#7fe0c4"/></g>`,
    N('vibing'), N('a space worm in sunglasses swaying to music')),
};

const gifHTML = name => {
  const g = GIFS[name];
  return `<span class="agif" role="img" aria-label="${esc(tr('GIF: {what}', { what: tr(g.label) }))}"><svg viewBox="0 0 100 80" aria-hidden="true">${g.art}</svg>
    <span class="agif-cap">${esc(tr(g.caption))}</span><span class="agif-badge" aria-hidden="true">GIF</span></span>`;
};

// A comment's text, safe for the page, with :emoji: and [gif:name] drawn in.
export function richComment(text) {
  return esc(text)
    .replace(/\[gif:([a-z]+)\]/gi, (m, n) => GIFS[n.toLowerCase()] ? gifHTML(n.toLowerCase()) : m)
    .replace(/:([a-z]+):/gi, (m, n) => EMOJI[n.toLowerCase()] ? emojiHTML(n.toLowerCase()) : m);
}

// For short previews (the Transmissions list, pop-up slips): emoji drawn in, GIFs become a word.
export function richPreview(text) {
  return esc(text)
    .replace(/\[gif:([a-z]+)\]/gi, (m, n) => GIFS[n.toLowerCase()] ? `<span class="agif-word">GIF</span>` : m)
    .replace(/:([a-z]+):/gi, (m, n) => EMOJI[n.toLowerCase()] ? emojiHTML(n.toLowerCase()) : m);
}

export const EMOJI_NAMES = Object.keys(EMOJI);
export const GIF_NAMES = Object.keys(GIFS);

// The little row under every comment box: tap an alien emoji or a GIF to add it to what you're writing.
export function stickerBarHTML() {
  return `<div class="sticker-bar" role="group" aria-label="${esc(tr('Alien emoji and GIFs'))}">
    ${EMOJI_NAMES.map(n => `<button type="button" class="stk" data-insert=":${n}:" title="${esc(tr(EMOJI[n].label))}">${emojiHTML(n)}</button>`).join('')}
    <button type="button" class="stk gif-toggle" data-gif-toggle aria-expanded="false">GIF</button>
  </div>
  <div class="gif-row" hidden>${GIF_NAMES.map(n => `<button type="button" class="gif-pick" data-insert="[gif:${n}]" title="${esc(tr(GIFS[n].label))}">${esc(tr(GIFS[n].caption))}</button>`).join('')}</div>`;
}

// Put a sticker into the box where the cursor is.
export function insertSticker(btn) {
  const form = btn.closest('form');
  const box = form?.querySelector('textarea');
  if (!box) return;
  const code = btn.dataset.insert;
  const a = box.selectionStart ?? box.value.length, b = box.selectionEnd ?? a;
  const before = box.value.slice(0, a), after = box.value.slice(b);
  const pad = before && !/\s$/.test(before) ? ' ' : '';
  const ins = pad + code + ' ';
  if ((before + ins + after).length > Number(box.maxLength || 600)) return;
  box.value = before + ins + after;
  box.focus();
  box.setSelectionRange(a + ins.length, a + ins.length);
  box.dispatchEvent(new Event('input', { bubbles: true }));
  if (btn.classList.contains('gif-pick')) { form.querySelector('.gif-row').hidden = true; form.querySelector('[data-gif-toggle]').setAttribute('aria-expanded', 'false'); }
}
