// Painted corporate headshots for Uplink's cast, drawn as SVG from a few words in data/uplink.txt.
// look keys (all optional):
//   head=round|tall|tri|dome|hex|blob   skin=#hex   eyes=1..9   eyesize=1
//   mouth=smile|grin|smirk|flat   brow=1   antennae=2   glasses=1   cap=#hex
//   hair=long|bob|bun|frills  haircol=#hex   suit=#hex shirt=#hex tie=#hex
//   tentacles=1 stripes=1 hive=1 crust=1 frill=1 segments=1 shell=1 wrinkles=1 glow=1
//   beak=#hex pearls=1 earring=1 lanyard=1 hoodie=1 turtleneck=1
//   logo=AB logocol=#hex   (a company badge instead of a face)
import { hash } from './util.js';

let uid = 0;

function shade(hex, f) {
  // f < 0 darkens, f > 0 lightens
  const n = parseInt((hex || '#888888').slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = f < 0 ? 0 : 255, p = Math.abs(f);
  r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
  return `rgb(${r},${g},${b})`;
}

const HEADS = {
  round: 'M50 20c13 0 23 9 23 22s-10 23-23 23-23-10-23-23 10-22 23-22z',
  tall: 'M50 14c10 0 17 10 17 26s-7 26-17 26-17-10-17-26 7-26 17-26z',
  tri: 'M50 66c-9-4-23-24-23-38 0-8 10-12 23-12s23 4 23 12c0 14-14 34-23 38z',
  dome: 'M26 48c0-20 10-30 24-30s24 10 24 30c0 4-10 7-24 7s-24-3-24-7z',
  hex: 'M50 17l21 12.5v25L50 67 29 54.5v-25z',
  blob: 'M50 19c12-2 25 7 24 21 2 13-8 26-22 25-14 2-27-8-26-22-2-12 10-24 24-24z',
};

function eyePositions(n, head) {
  const cy = head === 'dome' ? 40 : head === 'tri' ? 32 : 40;
  const sets = {
    1: [[50, cy]],
    2: [[41, cy], [59, cy]],
    3: [[40, cy + 1], [60, cy + 1], [50, cy - 8]],
    4: [[38, cy], [46, cy - 3], [54, cy - 3], [62, cy]],
    5: [[36, cy + 2], [43, cy - 2], [50, cy - 4], [57, cy - 2], [64, cy + 2]],
  };
  if (sets[n]) return sets[n];
  const out = [];   // a grid of little eyes
  for (let i = 0; i < n; i++) out.push([40 + (i % 3) * 10, cy - 8 + Math.floor(i / 3) * 8]);
  return out;
}

function figure(L, id, h) {
  const skin = L.skin || `hsl(${h % 360},40%,60%)`;
  const dark = shade(L.skin, -0.35), light = shade(L.skin, 0.35);
  const suit = L.suit || '#2a2f3c', shirt = L.shirt || '#efe9dc';
  const headType = HEADS[L.head] ? L.head : 'round';
  const s = [];

  // shell or long hair goes behind everything
  if (L.shell) s.push(`<path d="M50 60L14 30a40 40 0 0 1 72 0z" fill="${light}" stroke="${dark}" stroke-width="1"/>` +
    [20, 32, 44, 56, 68, 80].map(x => `<path d="M50 60L${x} ${x < 50 ? 30 - (x - 14) / 3 : 30 - (86 - x) / 3}" stroke="${dark}" stroke-width=".8"/>`).join(''));
  if (L.hoodie) s.push(`<path d="M24 60c-4-26 8-44 26-44s30 18 26 44z" fill="${shade(suit, .1)}"/>`);
  if (L.hair === 'long') s.push(`<path d="M24 40c-2-20 12-28 26-28s28 8 26 28c2 18 6 34 10 44H14c4-10 8-26 10-44z" fill="${L.haircol || '#222'}"/>`);
  if (L.hair === 'bob') s.push(`<path d="M24 42c-2-20 12-28 26-28s28 8 26 28c0 9 2 16 4 20H20c2-4 4-11 4-20z" fill="${L.haircol || '#222'}"/>`);

  // body
  s.push(`<path d="M6 100c2-20 18-29 44-29s42 9 44 29z" fill="${suit}"/>`);
  s.push(`<rect x="44" y="56" width="12" height="18" rx="4" fill="${dark}"/>`);
  if (L.turtleneck) s.push(`<path d="M40 70c0-6 20-6 20 0v10H40z" fill="${shirt}"/>`);
  else if (!L.hoodie) {
    s.push(`<path d="M41 71l9 22 9-22z" fill="${shirt}"/>`);
    s.push(`<path d="M41 71l9 22-14-8z M59 71l-9 22 14-8z" fill="${shade(suit, -.25)}"/>`);
    if (L.tie) s.push(`<path d="M48 73h4l1.5 4-2 16h-3l-2-16z" fill="${L.tie}"/>`);
  } else s.push(`<path d="M44 74v12M56 74v12" stroke="${shirt}" stroke-width="1.2"/>`);
  if (L.pearls) s.push([...Array(9)].map((_, i) => { const a = Math.PI * (0.15 + i * 0.0875); return `<circle cx="${50 - Math.cos(a) * 11}" cy="${69 + Math.sin(a) * 6}" r="1.6" fill="#f4eee2" stroke="#b8ae9a" stroke-width=".3"/>`; }).join(''));
  if (L.lanyard) s.push(`<path d="M44 72l6 16 6-16" stroke="#d9824a" stroke-width="1.4" fill="none"/><rect x="46" y="88" width="8" height="10" rx="1" fill="#fff" stroke="#999" stroke-width=".4"/><rect x="47.5" y="90" width="5" height="3" fill="#5fb36f"/>`);

  // antennae and crests sit behind the head
  if (Number(L.antennae)) s.push(`<g stroke="${dark}" stroke-width="1.4" fill="none"><path d="M44 22c-4-8-10-12-16-12"/><path d="M56 22c4-8 10-12 16-12"/></g><circle cx="28" cy="10" r="2.2" fill="${dark}"/><circle cx="72" cy="10" r="2.2" fill="${dark}"/>`);
  if (L.frill) s.push(`<path d="M38 20l3-9 4 7 5-9 5 9 4-7 3 9z" fill="${L.tie || dark}" opacity=".9"/>`);
  if (L.hair === 'frills') s.push([30, 38, 46, 54, 62, 70].map((x, i) => `<path d="M${x} 28c-2-8 0-14 3-18 3 4 5 10 3 18z" fill="${i % 2 ? L.haircol || '#f29a3c' : shade(L.haircol || '#f29a3c', .3)}"/>`).join(''));
  if (L.tentacles) s.push(`<g stroke="${skin}" stroke-width="3.2" fill="none" stroke-linecap="round">${[34, 42, 50, 58, 66].map((x, i) => `<path d="M${x} 50c${i % 2 ? 3 : -3} 6 ${i % 2 ? -3 : 3} 12 0 ${16 + (i % 3) * 3}"/>`).join('')}</g>`);
  if (L.hair === 'bun') s.push(`<circle cx="50" cy="16" r="7" fill="${L.haircol || '#333'}"/>`);

  // head, with a soft studio light
  s.push(`<defs><radialGradient id="hl${id}" cx=".38" cy=".3" r=".75"><stop offset="0" stop-color="${light}"/><stop offset=".55" stop-color="${skin}"/><stop offset="1" stop-color="${dark}"/></radialGradient>
    <clipPath id="hc${id}"><path d="${HEADS[headType]}"/></clipPath></defs>`);
  s.push(`<path d="${HEADS[headType]}" fill="url(#hl${id})" ${L.glow ? `opacity=".92"` : ''}/>`);
  const tex = [];
  if (L.stripes) tex.push(`<path d="M20 44h60v5H20zM20 54h60v5H20z" fill="${L.haircol || '#222'}" opacity=".75"/>`);
  if (L.hive) for (let y = 18; y < 70; y += 7) for (let x = 26 + ((y / 7) % 2) * 4; x < 76; x += 8) tex.push(`<path d="M${x} ${y}l3.5 2v4l-3.5 2-3.5-2v-4z" fill="none" stroke="${dark}" stroke-width=".5" opacity=".6"/>`);
  if (L.crust) [[34, 30], [62, 28], [66, 50], [36, 54], [50, 22]].forEach(([x, y]) => tex.push(`<circle cx="${x}" cy="${y}" r="3" fill="${light}" stroke="${dark}" stroke-width=".6"/>`));
  if (L.segments) [26, 32, 52, 58].forEach(y => tex.push(`<path d="M30 ${y}q20 3 40 0" stroke="${dark}" stroke-width=".7" fill="none" opacity=".6"/>`));
  if (L.wrinkles) tex.push(`<path d="M40 27q10-3 20 0M42 31q8-2 16 0" stroke="${dark}" stroke-width=".7" fill="none"/>`);
  if (tex.length) s.push(`<g clip-path="url(#hc${id})">${tex.join('')}</g>`);
  if (L.hair === 'long' || L.hair === 'bob') s.push(`<path d="M26 34c2-14 12-20 24-20s22 6 24 20c-8-6-14-9-24-9-8 4-16 6-24 9z" fill="${L.haircol || '#222'}"/>`);

  // face
  const eyes = eyePositions(Math.max(1, Math.min(9, Number(L.eyes) || 2)), headType);
  const er = 4 * (Number(L.eyesize) || 1) * (eyes.length > 5 ? .8 : 1);
  s.push(`<g class="hs-eyes">${eyes.map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="${er}" ry="${er * 1.05}" fill="#fbf7ee"/><circle cx="${x + er * .15}" cy="${y + er * .1}" r="${er * .55}" fill="#15131a"/><circle cx="${x - er * .1}" cy="${y - er * .25}" r="${er * .18}" fill="#fff"/>`).join('')}</g>`);
  if (L.brow) s.push(`<path d="M34 ${eyes[0][1] - er - 2}l10 2M66 ${eyes[0][1] - er - 2}l-10 2" stroke="${dark}" stroke-width="1.6" stroke-linecap="round"/>`);
  if (L.glasses && eyes.length <= 2) s.push(eyes.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${er + 2.5}" fill="none" stroke="#1b1b1b" stroke-width="1.2"/>`).join('') + (eyes.length === 2 ? `<path d="M${eyes[0][0] + er + 2.5} ${eyes[0][1]}h${eyes[1][0] - eyes[0][0] - 2 * (er + 2.5)}" stroke="#1b1b1b" stroke-width="1.2"/>` : ''));
  const my = headType === 'tri' ? 50 : headType === 'dome' ? 49 : headType === 'tall' ? 54 : 53;
  const mouths = {
    smile: `<path d="M43 ${my}q7 6 14 0" stroke="${shade(L.skin, -.6)}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
    grin: `<path d="M39 ${my - 1}q11 10 22 0z" fill="#fff" stroke="${shade(L.skin, -.6)}" stroke-width="1.2" stroke-linejoin="round"/><path d="M42 ${my}h16" stroke="${shade(L.skin, -.4)}" stroke-width=".5"/>`,
    smirk: `<path d="M44 ${my + 1}q6 2 12-3" stroke="${shade(L.skin, -.6)}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
    flat: `<path d="M44 ${my + 1}h12" stroke="${shade(L.skin, -.6)}" stroke-width="1.6" stroke-linecap="round"/>`,
  };
  s.push(`<g class="hs-mouth" style="transform-origin:50px ${my}px">${mouths[L.mouth] || mouths.smile}</g>`);
  if (L.beak) s.push(`<path d="M42 ${my - 6}q8-4 16 0l-8 9z" fill="${L.beak}" stroke="${shade(L.beak, -.3)}" stroke-width=".8"/>`);
  if (L.earring) s.push(`<circle cx="${headType === 'round' ? 27 : 30}" cy="48" r="1.8" fill="#e9b949"/>`);
  if (L.cap) s.push(`<path d="M32 26c0-10 8-14 18-14s18 4 18 14z" fill="${L.cap}"/><path d="M50 26c10-1 20 0 26 3-8 1-18 0-26-1z" fill="${shade(L.cap, -.2)}"/><path d="M46 18l3-3 3 3" stroke="#b33" stroke-width="1" fill="none"/>`);
  return `<g class="hs-fig">${s.join('')}</g>`;
}

function logo(L, id) {
  const col = L.logocol || '#2e5e4e';
  return `<defs><linearGradient id="lg${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(col, .2)}"/><stop offset="1" stop-color="${shade(col, -.3)}"/></linearGradient></defs>
  <rect width="100" height="100" fill="url(#lg${id})"/><rect x="9" y="9" width="82" height="82" fill="none" stroke="#e9cf8a" stroke-width="1.5" opacity=".8"/>
  <text x="50" y="62" text-anchor="middle" font-family="Fraunces, Georgia, serif" font-weight="700" font-size="${L.logo.length > 2 ? 28 : 36}" fill="#f3e7c8" letter-spacing="1">${L.logo.replace(/&/g, '&amp;')}</text>`;
}

function avatarBg(id, h) {
  return `<defs><radialGradient id="bg${id}" cx=".5" cy=".35" r=".8"><stop offset="0" stop-color="hsl(${h % 360},18%,62%)"/><stop offset="1" stop-color="hsl(${h % 360},22%,28%)"/></radialGradient></defs><rect width="100" height="100" fill="url(#bg${id})"/>`;
}

// A small square headshot, used for avatars.
export function headshotSVG(look = {}, seed = '') {
  const id = ++uid, h = hash(seed);
  const inner = look.logo ? logo(look, id) : avatarBg(id, h) + figure(look, id, h);
  return `<svg class="hs" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${inner}</svg>`;
}

// Backdrops for selfies and videos: a tall 4:5 scene with the figure in front.
const BACKDROPS = {
  studio: id => `<defs><radialGradient id="sd${id}" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#9a958c"/><stop offset="1" stop-color="#3a3733"/></radialGradient></defs><rect width="100" height="125" fill="url(#sd${id})"/>`,
  office: () => `<rect width="100" height="125" fill="#2b3444"/>` +
    [...Array(8)].map((_, i) => `<rect x="${i * 13 - 2}" y="${20 + (i * 37) % 30}" width="10" height="110" fill="#3e4a5e"/>` +
      [...Array(10)].map((__, j) => `<rect x="${i * 13}" y="${26 + (i * 37) % 30 + j * 8}" width="2.4" height="3" fill="#f3d9a0" opacity="${((i + j) * 7) % 3 ? .7 : .15}"/><rect x="${i * 13 + 4}" y="${26 + (i * 37) % 30 + j * 8}" width="2.4" height="3" fill="#f3d9a0" opacity="${((i * j) % 4) ? .55 : .1}"/>`).join('')).join('') +
    `<rect width="100" height="125" fill="#1a2030" opacity=".35"/><path d="M0 0h100v6H0z" fill="#11151e"/><path d="M33 0v125M66 0v125" stroke="#11151e" stroke-width="2"/>`,
  gate: () => `<rect width="100" height="125" fill="#cfd3d6"/><path d="M0 0l30 40v50L0 125zM100 0L70 40v50l30 35z" fill="#b5bbc0"/><path d="M30 40h40v50H30z" fill="#e6e8ea"/>
    <circle cx="50" cy="56" r="12" fill="#1b2240"/><circle cx="54" cy="52" r="5" fill="#d9824a"/><circle cx="50" cy="56" r="12" fill="none" stroke="#8a9096" stroke-width="2"/>
    <rect x="34" y="32" width="32" height="7" fill="#1d1f24"/><text x="50" y="37.6" text-anchor="middle" font-family="Courier Prime, monospace" font-size="4.4" fill="#f1c552">GATE 9 · TARN MAJOR</text>
    <path d="M0 18h30M0 30h30M70 18h30M70 30h30" stroke="#f4f4f2" stroke-width="1.2"/>`,
  boardroom: () => `<rect width="100" height="125" fill="#3b2418"/>` + [0, 20, 40, 60, 80].map(x => `<rect x="${x + 1}" y="0" width="18" height="125" fill="#4a2e1f" stroke="#2a180f" stroke-width=".6"/>`).join('') + `<rect y="110" width="100" height="15" fill="#22130b"/>`,
};

export function sceneSVG(look = {}, seed = '', backdrop = 'studio', extra = '', wide = false) {
  const id = ++uid, h = hash(seed);
  const bd = (BACKDROPS[backdrop] || BACKDROPS.studio)(id);
  return `<svg class="hs-scene" viewBox="0 0 100 125" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${bd}<g transform="${wide ? 'translate(0 25) scale(1)' : 'translate(-5 13) scale(1.1)'}">${figure(look, id, h)}</g>${extra}</svg>`;
}
