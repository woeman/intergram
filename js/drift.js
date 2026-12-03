// Drift: an endless, calm flight through painted space. Nothing to win and nothing to miss.
//
// How it works, in plain terms:
// - Space is split into invisible square cells. Each cell's contents come from a number made
//   from its position (a "seed"), so the same place always looks the same and there are no edges.
// - Several layers move at different speeds (parallax): nebulae far away, then far stars,
//   planets, set pieces (battles, asteroids, a whale...), near stars and dust closest of all.
// - Drag (or flick) to move; it glides to a stop. Arrow keys, WASD and the mouse wheel work too.
// - It only draws while the Drift tab is open and the page is visible.
// - Painted layers on black can be added later in data/drift.json (see the note in that file).
import { reducedMotion } from './util.js';
import { url } from './media.js';
import { load, save } from './store.js';

let canvas, ctx, W = 0, H = 0, DPR = 1;
let running = false, raf = 0, lastT = 0, T = 0;
let cam = { x: 0, y: 0 }, vel = { x: 0, y: 0 };
let drag = null, keys = new Set(), home = null, auto = false, autoA = 0.4;
let palette = ['#d9824a', '#c4457e', '#e9b949', '#6b4fa0', '#79b3a0'];
let pics = [], posts = [], painted = [], onOpen = () => {};
let hits = [];          // postcards on screen, for tapping
let hud = {}, hintTimer = 0, saveTimer = 0;
const imgCache = new Map();
const planetCache = new Map();

// ---------- seeded randomness ----------
function seedOf(x, y, s) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Visit every cell of a layer that is on screen. p is how fast the layer moves (1 = with your finger).
function eachCell(p, size, fn, pad = 0) {
  const lx = cam.x * p - W / 2, ly = cam.y * p - H / 2;
  const x0 = Math.floor((lx - pad) / size), x1 = Math.floor((lx + W + pad) / size);
  const y0 = Math.floor((ly - pad) / size), y1 = Math.floor((ly + H + pad) / size);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) fn(cx, cy, cx * size - lx, cy * size - ly);
}

// ---------- pre-drawn sprites ----------
function sprite(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  return c;
}
let glow, flare, nebulae = [];

function makeSprites() {
  glow = sprite(64, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,248,230,1)'); r.addColorStop(.25, 'rgba(255,235,200,.45)'); r.addColorStop(1, 'rgba(255,220,180,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  });
  flare = sprite(96, (g, s) => {
    g.drawImage(glow, s * .3, s * .3, s * .4, s * .4);
    g.globalCompositeOperation = 'lighter';
    for (const [w, h] of [[s, 1.5], [1.5, s]]) {
      const lg = w > h ? g.createLinearGradient(0, 0, s, 0) : g.createLinearGradient(0, 0, 0, s);
      lg.addColorStop(0, 'rgba(255,240,210,0)'); lg.addColorStop(.5, 'rgba(255,240,210,.8)'); lg.addColorStop(1, 'rgba(255,240,210,0)');
      g.fillStyle = lg; g.fillRect((s - w) / 2, (s - h) / 2, w, h);
    }
  });
  nebulae = [0, 1, 2, 3, 4, 5].map(k => sprite(256, (g, s) => {
    const r = rng(900 + k);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const x = s * (.3 + r() * .4), y = s * (.3 + r() * .4), rad = Math.min(s * (.12 + r() * .2), x, y, s - x, s - y) - 2;
      const col = palette[(k + i) % palette.length];
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, hexA(col, .26)); gr.addColorStop(.55, hexA(col, .08)); gr.addColorStop(1, hexA(col, 0));
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    }
  }));
  planetCache.clear();
  if (neb) neb.stale = true;
}

function hexA(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, c => c + c) : h, 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}

function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  const got = ['--accent', '--psy1', '--psy2', '--psy3', '--accent2'].map(v => cs.getPropertyValue(v).trim()).filter(v => /^#/.test(v));
  if (got.length === 5) palette = got;
}

// ---------- layers ----------
// Nebulae are huge and soft, so they are painted at quarter size into a spare canvas,
// and only repainted when that canvas has slid too far. Each frame just copies it.
const NEB_P = 0.06, NEB_M = 240, NEB_Q = 4;
let neb = null;
function paintNebulae(lx, ly) {
  if (!neb) neb = document.createElement('canvas');
  const w = Math.ceil((W + 2 * NEB_M) / NEB_Q), h = Math.ceil((H + 2 * NEB_M) / NEB_Q);
  if (neb.width !== w || neb.height !== h) { neb.width = w; neb.height = h; }
  const g = neb.getContext('2d');
  g.setTransform(1 / NEB_Q, 0, 0, 1 / NEB_Q, 0, 0);
  g.clearRect(0, 0, W + 2 * NEB_M, H + 2 * NEB_M);
  g.globalCompositeOperation = 'screen';
  const x0 = lx - NEB_M, y0 = ly - NEB_M, size = 900;
  for (let cy = Math.floor((y0 - size) / size); cy <= Math.floor((y0 + H + 2 * NEB_M + size) / size); cy++) {
    for (let cx = Math.floor((x0 - size) / size); cx <= Math.floor((x0 + W + 2 * NEB_M + size) / size); cx++) {
      const r = rng(seedOf(cx, cy, 1));
      if (r() < .3) continue;                     // leave some space properly dark
      const n = 1 + Math.floor(r() * 2.2);
      for (let i = 0; i < n; i++) {
        const s = 600 + r() * 900;
        g.globalAlpha = .4 + r() * .45;
        g.drawImage(nebulae[Math.floor(r() * nebulae.length)], cx * size - x0 + r() * size - s / 2, cy * size - y0 + r() * size - s / 2, s, s);
      }
    }
  }
  neb.lx = lx; neb.ly = ly; neb.W = W; neb.H = H; neb.stale = false;
}
function drawNebulae() {
  const lx = cam.x * NEB_P - W / 2, ly = cam.y * NEB_P - H / 2;
  if (!neb || neb.stale || neb.W !== W || neb.H !== H || Math.abs(lx - neb.lx) > NEB_M * .8 || Math.abs(ly - neb.ly) > NEB_M * .8) paintNebulae(lx, ly);
  ctx.drawImage(neb, -NEB_M - (lx - neb.lx), -NEB_M - (ly - neb.ly), W + 2 * NEB_M, H + 2 * NEB_M);
}

const STAR_TINTS = ['#fff6e6', '#ffe3c2', '#d8ecff', '#ffd0d8', '#fff'];
function drawStars(p, size, count, seed, maxR, twinkle) {
  const tw = twinkle && !reducedMotion();
  eachCell(p, size, (cx, cy, ox, oy) => {
    const r = rng(seedOf(cx, cy, seed));
    for (let i = 0; i < count; i++) {
      const x = ox + r() * size, y = oy + r() * size, rad = .3 + r() * maxR, a = .25 + r() * .7;
      const tint = STAR_TINTS[Math.floor(r() * STAR_TINTS.length)];
      const ph = r() * 6.28, sp = .5 + r() * 2;
      if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
      ctx.globalAlpha = tw ? a * (.55 + .45 * Math.sin(T / 1000 * sp + ph)) : a;
      ctx.fillStyle = tint;
      if (rad < 1) ctx.fillRect(x, y, rad * 1.6, rad * 1.6);
      else { ctx.beginPath(); ctx.arc(x, y, rad, 0, 6.283); ctx.fill(); }
      if (twinkle && rad > maxR * .93) ctx.drawImage(flare, x - 24, y - 24, 48, 48);
    }
  });
  ctx.globalAlpha = 1;
}

function drawDust() {
  ctx.globalCompositeOperation = 'screen';
  eachCell(1.7, 320, (cx, cy, ox, oy) => {
    const r = rng(seedOf(cx, cy, 7));
    for (let i = 0; i < 5; i++) {
      const x = ox + r() * 320, y = oy + r() * 320, s = 3 + r() * 9;
      ctx.globalAlpha = .08 + r() * .14;
      ctx.drawImage(glow, x - s, y - s, s * 2, s * 2);
    }
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function planetSprite(key, r) {
  if (planetCache.has(key)) return planetCache.get(key);
  const R = 50 + r() * 110, ring = r() < .55, tilt = (r() - .5) * .8;
  const c1 = palette[Math.floor(r() * 5)], c2 = palette[Math.floor(r() * 5)];
  const pad = ring ? R * 1.2 : R * .3, size = Math.ceil((R + pad) * 2);
  const spr = sprite(size, (g, s) => {
    const cx = s / 2, cy = s / 2;
    const ringPath = (front) => {
      g.save(); g.translate(cx, cy); g.rotate(tilt); g.scale(1, .28);
      g.beginPath(); g.arc(0, 0, R * 1.9, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
      g.lineWidth = R * .32; g.strokeStyle = hexA(c2, .45); g.stroke();
      g.lineWidth = R * .06; g.strokeStyle = hexA('#fff1d6', .35); g.stroke();
      g.restore();
    };
    if (ring) ringPath(false);
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 6.283); g.clip();
    g.fillStyle = c1; g.fillRect(0, 0, s, s);
    const br = rng(Math.floor(R * 1000));
    for (let i = 0; i < 9; i++) {   // bands
      g.fillStyle = hexA(i % 2 ? c2 : '#f3e2bf', .12 + br() * .25);
      g.save(); g.translate(cx, cy); g.rotate(tilt);
      g.fillRect(-R, -R + (i / 9) * 2 * R + br() * 6, 2 * R, 2 * R / 9 * (.4 + br()));
      g.restore();
    }
    const sh = g.createRadialGradient(cx - R * .4, cy - R * .4, R * .1, cx, cy, R * 1.05);
    sh.addColorStop(0, 'rgba(255,240,215,.25)'); sh.addColorStop(.6, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(5,3,10,.8)');
    g.fillStyle = sh; g.fillRect(0, 0, s, s);
    g.restore();
    if (ring) ringPath(true);
  });
  if (planetCache.size > 30) planetCache.delete(planetCache.keys().next().value);
  planetCache.set(key, spr);
  return spr;
}

function drawPlanets() {
  eachCell(0.22, 1300, (cx, cy, ox, oy) => {
    const r = rng(seedOf(cx, cy, 3));
    if (r() > .32) return;
    const spr = planetSprite(`${cx},${cy}`, r);
    const x = ox + 200 + r() * 900, y = oy + 200 + r() * 900;
    ctx.globalAlpha = .85;
    ctx.drawImage(spr, x - spr.width / 2, y - spr.height / 2);
    ctx.globalAlpha = 1;
  }, 400);
}

function drawPainted() {
  // Optional painted layers from data/drift.json, drawn on black with a screen blend.
  for (const L of painted) {
    const img = image(L.src);
    if (!img.complete || !img.naturalWidth) continue;
    const s = L.scale || 1, w = img.naturalWidth * s, h = img.naturalHeight * s;
    ctx.globalCompositeOperation = L.blend || 'screen';
    ctx.globalAlpha = L.opacity ?? 1;
    const p = L.parallax ?? .3;
    const lx = cam.x * p - W / 2, ly = cam.y * p - H / 2;
    const x0 = Math.floor(lx / w), y0 = Math.floor(ly / h);
    for (let y = y0; y * h < ly + H; y++) for (let x = x0; x * w < lx + W; x++) ctx.drawImage(img, x * w - lx, y * h - ly, w, h);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function image(src) {
  if (!imgCache.has(src)) {
    const im = new Image();
    im.decoding = 'async';
    im.src = url(src);
    imgCache.set(src, im);
    if (imgCache.size > 60) imgCache.delete(imgCache.keys().next().value);
  }
  return imgCache.get(src);
}

// ---------- set pieces ----------
const PIECE_P = 0.7, PIECE_CELL = 1250;
const KINDS = ['fleet', 'asteroids', 'station', 'comet', 'whale', 'postcards', 'jellies', 'billboard', 'asteroids', 'postcards'];
const FIXED = { '0,0': 'fleet', '1,0': 'asteroids', '-1,0': 'postcards', '0,-1': 'whale', '1,1': 'station', '-1,1': 'jellies', '0,1': 'comet', '-1,-1': 'billboard' };
const ADS = ['BRINE-O · WORTH THE WAIT', 'MOONLOAF · BREAD THAT COMES BACK', 'THURSDAY INSURANCE', 'KRILL CRUNCHIES · THEY CRUNCH BACK', 'STATIC COLA · FIZZY ON EVERY CHANNEL', 'GLOOP'];
const NAMES = ['Marrowgate', 'Pennywhistle', 'Quorra', 'Oblong', 'Fitch', 'Unwin', 'Ord', 'Vale', 'Gorrow', 'Brine'];

function pieceAt(cx, cy) {
  const r = rng(seedOf(cx, cy, 11));
  const fixed = FIXED[`${cx},${cy}`];
  if (!fixed && r() > .7) return null;
  const kind = fixed || KINDS[Math.floor(r() * KINDS.length)];
  const x = cx * PIECE_CELL + (fixed ? (cx === 0 && cy === 0 ? 0 : 625) : 300 + r() * 650);
  const y = cy * PIECE_CELL + (fixed ? (cx === 0 && cy === 0 ? 0 : 625) : 300 + r() * 650);
  return { kind, x, y, r, seed: seedOf(cx, cy, 12) };
}

function label(p) {
  const r = rng(p.seed), n = NAMES[Math.floor(r() * NAMES.length)], k = 1 + Math.floor(r() * 900);
  return {
    fleet: `Fleet skirmish, ${n} Reach. Nobody is winning.`,
    asteroids: `Asteroid field ${k}. The rocks will move for you.`,
    station: `Derelict station ${n.toUpperCase()}-${k}. Closed for renovations since forever.`,
    comet: `Comet ${n}. Passing through, as usual.`,
    whale: 'A very large whale. It is not bothered by you.',
    postcards: 'Lost postcards. Tap one to read it.',
    jellies: `Jellyfish drift, ${n} Shallows.`,
    billboard: 'A billboard. Even out here.',
  }[p.kind];
}

function ship(x, y, dir, size, col) {
  ctx.save(); ctx.translate(x, y); ctx.scale(dir * size, size);
  ctx.fillStyle = col; ctx.strokeStyle = 'rgba(20,10,0,.6)'; ctx.lineWidth = .08;
  ctx.beginPath(); ctx.moveTo(1.2, 0); ctx.lineTo(-.6, -.45); ctx.lineTo(-.35, 0); ctx.lineTo(-.6, .45); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,245,220,.7)'; ctx.fillRect(.1, -.08, .45, .16);
  ctx.restore();
  ctx.globalCompositeOperation = 'lighter';
  const f = .7 + .3 * Math.sin(T / 70 + x);
  ctx.drawImage(glow, x - dir * size * .5 - size * .4 * f, y - size * .4 * f, size * .8 * f, size * .8 * f);
  ctx.globalCompositeOperation = 'source-over';
}

function drawFleet(sx, sy, p) {
  const r = rng(p.seed), sides = [];
  const cA = palette[0], cB = palette[4];
  for (let side = 0; side < 2; side++) {
    const dir = side ? -1 : 1, list = [];
    for (let i = 0; i < 6; i++) {
      const bob = reducedMotion() ? 0 : Math.sin(T / 1400 + i * 1.7 + side) * 10;
      list.push({ x: sx + (side ? 1 : -1) * (150 + r() * 230), y: sy - 250 + i * 92 + r() * 40 + bob, dir, size: 22 + r() * 22 });
    }
    sides.push(list);
  }
  // lasers
  ctx.globalCompositeOperation = 'lighter';
  for (let side = 0; side < 2; side++) {
    sides[side].forEach((s, i) => {
      const period = 1600 + (i * 377) % 1400, ph = ((T + i * 911 + side * 500) % period) / period;
      if (ph > .35) return;
      const tgt = sides[1 - side][(i * 3 + Math.floor(T / period)) % 6];
      const a = 1 - ph / .35;
      ctx.strokeStyle = side ? hexA(palette[1], .8 * a) : hexA(palette[2], .8 * a);
      ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(s.x, s.y);
      const k = Math.min(1, ph / .12);
      ctx.lineTo(s.x + (tgt.x - s.x) * k, s.y + (tgt.y - s.y) * k); ctx.stroke();
      if (k === 1) { const b = 30 * a + 8; ctx.globalAlpha = a; ctx.drawImage(glow, tgt.x - b, tgt.y - b, b * 2, b * 2); ctx.globalAlpha = 1; }
    });
  }
  // the odd explosion
  const boom = (T % 5200) / 5200;
  if (boom < .25) {
    const s = sides[Math.floor(T / 5200) % 2][Math.floor(T / 10400) % 6];
    const rad = 10 + boom * 260;
    ctx.strokeStyle = hexA('#ffd9a0', (1 - boom * 4) * .7); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, 6.283); ctx.stroke();
    ctx.globalAlpha = 1 - boom * 4; ctx.drawImage(glow, s.x - rad / 2, s.y - rad / 2, rad, rad); ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = 'source-over';
  sides[0].forEach(s => ship(s.x, s.y, 1, s.size, cA));
  sides[1].forEach(s => ship(s.x, s.y, -1, s.size, cB));
}

function drawAsteroids(sx, sy, p) {
  const r = rng(p.seed);
  const n = 46;
  for (let i = 0; i < n; i++) {
    const ang = r() * 6.283, dist = Math.sqrt(r()) * 620;
    let x = sx + Math.cos(ang) * dist, y = sy + Math.sin(ang) * dist * .7;
    const size = 6 + r() * r() * 46, spin = (r() - .5) * .0008, rot = r() * 6.283;
    // rocks part around you: the nearer the middle of the screen, the harder they are pushed aside
    const dx = x - W / 2, dy = y - H / 2, d = Math.hypot(dx, dy) || 1;
    const push = 150 * Math.exp(-Math.pow(d / 190, 2));
    x += dx / d * push; y += dy / d * push;
    if (x < -80 || y < -80 || x > W + 80 || y > H + 80) { for (let k = 0; k < 9; k++) r(); continue; }
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot + (reducedMotion() ? 0 : T * spin));
    ctx.beginPath();
    for (let k = 0; k < 9; k++) {
      const a = k / 9 * 6.283, rr = size * (.7 + r() * .45);
      k ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(-size, -size, size, size);
    g.addColorStop(0, '#9c8a74'); g.addColorStop(1, '#2a221d');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(255,230,190,.18)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }
}

function drawStation(sx, sy, p) {
  const R = 170, rot = reducedMotion() ? .3 : T / 9000;
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(rot);
  ctx.strokeStyle = '#8f8674'; ctx.lineWidth = 22;
  ctx.beginPath(); ctx.arc(0, 0, R, .5, 5.6); ctx.stroke();           // the ring, with a broken gap
  ctx.strokeStyle = '#5d5548'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(0, 0, R - 14, .5, 5.6); ctx.stroke();
  for (let i = 0; i < 6; i++) {                                         // spokes
    ctx.save(); ctx.rotate(i / 6 * 6.283); ctx.fillStyle = '#6f6656'; ctx.fillRect(28, -4, R - 40, 8); ctx.restore();
  }
  ctx.fillStyle = '#a29884'; ctx.beginPath(); ctx.arc(0, 0, 34, 0, 6.283); ctx.fill();
  ctx.fillStyle = '#3a342c'; ctx.fillRect(-18, -6, 36, 12);
  for (let i = 0; i < 10; i++) {                                         // blinking lights
    const a = .5 + i * .52, on = Math.sin(T / 500 + i * 2.1) > .6;
    if (!on) continue;
    const x = Math.cos(a) * R, y = Math.sin(a) * R;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glow, x - 9, y - 9, 18, 18);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = i % 3 ? '#ff6a4d' : '#ffe9a8'; ctx.fillRect(x - 2, y - 2, 4, 4);
  }
  ctx.restore();
  ctx.save(); ctx.translate(sx + R + 30, sy - R * .7); ctx.rotate(-.1);       // the hanging sign
  ctx.fillStyle = 'rgba(20,14,8,.8)'; ctx.fillRect(-4, -18, 150, 30);
  ctx.font = '700 13px "Courier Prime", monospace';
  ctx.fillStyle = Math.sin(T / 300) > -.7 ? palette[2] : 'rgba(233,185,73,.25)';
  ctx.fillText('NO VACANCY', 8, 2);
  ctx.restore();
}

function drawComet(sx, sy, p) {
  const r = rng(p.seed);
  const ang = r() * 6.283, period = 26000 + r() * 14000;
  const ph = reducedMotion() ? .5 : ((T + r() * period) % period) / period;
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const x = sx + dx * (ph * 1600 - 800), y = sy + dy * (ph * 1600 - 800);
  const len = 380;
  const g = ctx.createLinearGradient(x, y, x - dx * len, y - dy * len);
  g.addColorStop(0, 'rgba(255,240,210,.75)'); g.addColorStop(.3, hexA(palette[4], .35)); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = g; ctx.lineCap = 'round';
  for (const [w, o] of [[22, 0], [10, 8], [6, -10]]) {
    ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - dx * len * .5 - dy * o, y - dy * len * .5 + dx * o, x - dx * len, y - dy * len); ctx.stroke();
  }
  ctx.drawImage(glow, x - 34, y - 34, 68, 68);
  ctx.drawImage(flare, x - 40, y - 40, 80, 80);
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineCap = 'butt';
}

function drawWhale(sx, sy, p) {
  const t = reducedMotion() ? 0 : T / 1000;
  const L = 620;
  const x = sx + Math.cos(t / 30) * 220, y = sy + Math.sin(t / 22) * 120;
  const dir = Math.sin(t / 30) > 0 ? -1 : 1;
  const sw = Math.sin(t * 1.1) * 0.12;     // tail swish
  ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
  const body = ctx.createLinearGradient(0, -90, 0, 90);
  body.addColorStop(0, hexA(palette[3], .85)); body.addColorStop(1, hexA(palette[4], .55));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(L * .5, 0);
  ctx.bezierCurveTo(L * .45, -110, L * .05, -120, -L * .25, -60);
  ctx.bezierCurveTo(-L * .38, -30, -L * .45, -10 + sw * 200, -L * .55, sw * 260);
  ctx.lineTo(-L * .68, -70 + sw * 300);
  ctx.quadraticCurveTo(-L * .6, sw * 260, -L * .7, 60 + sw * 300);
  ctx.lineTo(-L * .55, sw * 260 + 14);
  ctx.bezierCurveTo(-L * .4, 40, -L * .2, 80, L * .1, 85);
  ctx.bezierCurveTo(L * .35, 85, L * .5, 50, L * .5, 0);
  ctx.fill();
  // belly grooves and a calm eye
  ctx.strokeStyle = 'rgba(255,240,215,.18)'; ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(L * .42 - i * 10, 30 + i * 9); ctx.quadraticCurveTo(L * .1, 70 + i * 5, -L * .15, 55 + i * 4); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,240,215,.85)'; ctx.beginPath(); ctx.arc(L * .33, -8, 5, 0, 6.283); ctx.fill();
  // glowing spots along its back
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const a = .5 + .5 * Math.sin(t * 2 + i);
    ctx.globalAlpha = .3 + .5 * a;
    ctx.drawImage(glow, L * .35 - i * 45 - 8, -70 + Math.abs(i - 5) * 6 - 8, 16, 16);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
}

function drawPostcards(sx, sy, p) {
  if (!pics.length) return;
  const r = rng(p.seed);
  for (let i = 0; i < 4; i++) {
    const pic = pics[Math.floor(r() * pics.length)];
    const x = sx + (r() - .5) * 760, y = sy + (r() - .5) * 520;
    const w = 150 + r() * 70, h = w * pic.item.h / pic.item.w;
    const rot = (r() - .5) * .5 + (reducedMotion() ? 0 : Math.sin(T / 3000 + i) * .06);
    const bob = reducedMotion() ? 0 : Math.sin(T / 1700 + i * 2) * 8;
    if (x + w < -40 || x - w > W + 40 || y + h < -40 || y - h > H + 40) continue;
    const img = image(pic.item.thumb || pic.item.src);
    ctx.save(); ctx.translate(x, y + bob); ctx.rotate(rot);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(-w / 2 - 6, -h / 2 - 4, w + 20, h + 32);
    ctx.fillStyle = '#e4d5b3'; ctx.fillRect(-w / 2 - 10, -h / 2 - 10, w + 20, h + 34);
    if (img.complete && img.naturalWidth) ctx.drawImage(img, -w / 2, -h / 2, w, h);
    else { ctx.fillStyle = '#2b2a22'; ctx.fillRect(-w / 2, -h / 2, w, h); }
    ctx.fillStyle = 'rgba(120,80,30,.15)'; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.font = '700 11px "Courier Prime", monospace'; ctx.fillStyle = '#2b2a22';
    ctx.fillText(pic.post.account, -w / 2, h / 2 + 17);
    ctx.restore();
    hits.push({ x, y: y + bob, w: w + 20, h: h + 34, rot, post: pic.post });
  }
}

function drawJellies(sx, sy, p) {
  const r = rng(p.seed);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 9; i++) {
    const t = reducedMotion() ? 0 : T / 1000;
    const x = sx + (r() - .5) * 700 + Math.sin(t / 4 + i) * 20, y = sy + (r() - .5) * 500 - ((t * 12 + i * 80) % 160);
    const s = 18 + r() * 28, pulse = 1 + .12 * Math.sin(t * 2.4 + i * 1.3);
    const col = palette[i % 5];
    ctx.fillStyle = hexA(col, .35);
    ctx.beginPath(); ctx.ellipse(x, y, s * pulse, s * .75 / pulse, 0, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = hexA(col, .3); ctx.lineWidth = 1.5;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath(); ctx.moveTo(x + k * s * .3, y);
      for (let j = 1; j <= 6; j++) ctx.lineTo(x + k * s * .3 + Math.sin(t * 2 + j + k) * 4, y + j * s * .35);
      ctx.stroke();
    }
    ctx.globalAlpha = .5; ctx.drawImage(glow, x - s, y - s * .9, s * 2, s * 1.4); ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = 'source-over';
}

function drawBillboard(sx, sy, p) {
  const r = rng(p.seed), text = ADS[Math.floor(r() * ADS.length)];
  ctx.save(); ctx.translate(sx, sy); ctx.rotate((r() - .5) * .15);
  ctx.fillStyle = '#4a4238'; ctx.fillRect(-8, 60, 16, 260); ctx.fillRect(-120, 300, 240, 10);   // truss
  ctx.fillStyle = 'rgba(15,10,6,.9)'; ctx.fillRect(-230, -60, 460, 120);
  ctx.strokeStyle = '#8f8674'; ctx.lineWidth = 4; ctx.strokeRect(-230, -60, 460, 120);
  const flick = reducedMotion() || Math.sin(T / 90) > -.92 || Math.sin(T / 1300) > .3;
  ctx.font = 'italic 900 30px Fraunces, Georgia, serif'; ctx.textAlign = 'center';
  ctx.shadowColor = palette[1]; ctx.shadowBlur = flick ? 18 : 0;
  ctx.fillStyle = flick ? palette[2] : 'rgba(233,185,73,.2)';
  const [a, b] = text.split(' · ');
  ctx.fillText(a, 0, b ? -6 : 10);
  if (b) { ctx.font = '700 15px "Courier Prime", monospace'; ctx.fillStyle = flick ? '#fff1d6' : 'rgba(255,241,214,.2)'; ctx.fillText(b, 0, 26); }
  ctx.restore(); ctx.textAlign = 'start'; ctx.shadowBlur = 0;
}

const DRAW = { fleet: drawFleet, asteroids: drawAsteroids, station: drawStation, comet: drawComet, whale: drawWhale, postcards: drawPostcards, jellies: drawJellies, billboard: drawBillboard };

let nearest = null;
function drawPieces() {
  hits = [];
  let best = null, bestD = 700;
  eachCell(PIECE_P, PIECE_CELL, (cx, cy) => {
    const p = pieceAt(cx, cy);
    if (!p) return;
    const sx = p.x - cam.x * PIECE_P + W / 2, sy = p.y - cam.y * PIECE_P + H / 2;
    if (sx < -1100 || sy < -1100 || sx > W + 1100 || sy > H + 1100) return;
    DRAW[p.kind](sx, sy, p);
    const d = Math.hypot(sx - W / 2, sy - H / 2);
    if (d < bestD) { bestD = d; best = p; }
  }, 1100);
  if (best?.seed !== nearest?.seed) {
    nearest = best;
    hud.near.textContent = best ? label(best) : '';
  }
}

// ---------- the loop ----------
function frame(now) {
  if (!running) return;
  const dt = Math.min(50, now - (lastT || now));
  lastT = now;
  T += dt;
  const calm = reducedMotion();

  if (!drag) {
    // keyboard
    const k = .0025 * dt;
    if (keys.has('ArrowLeft') || keys.has('a')) vel.x -= k;
    if (keys.has('ArrowRight') || keys.has('d')) vel.x += k;
    if (keys.has('ArrowUp') || keys.has('w')) vel.y -= k;
    if (keys.has('ArrowDown') || keys.has('s')) vel.y += k;
    if (home) {
      cam.x += (home.x - cam.x) * Math.min(1, dt / 400);
      cam.y += (home.y - cam.y) * Math.min(1, dt / 400);
      vel.x = vel.y = 0;
      if (Math.hypot(home.x - cam.x, home.y - cam.y) < 2) home = null;
    } else if (auto) {
      autoA += dt * .00004;
      vel.x += (Math.cos(autoA) * .09 - vel.x) * .02;
      vel.y += (Math.sin(autoA * .7) * .05 - vel.y) * .02;
    } else if (!keys.size) {
      const f = calm ? 0 : Math.pow(.955, dt / 16);    // glide to a stop (or stop at once, for reduced motion)
      vel.x *= f; vel.y *= f;
      if (!calm && Math.hypot(vel.x, vel.y) < .012) { vel.x += (.012 - vel.x) * .01; vel.y += (.004 - vel.y) * .01; }  // a gentle idle drift
    }
    const max = keys.size ? 1.2 : 4;
    vel.x = Math.max(-max, Math.min(max, vel.x)); vel.y = Math.max(-max, Math.min(max, vel.y));
    cam.x += vel.x * dt; cam.y += vel.y * dt;
  }

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#1d1813';     // lifted, warm black: the faded-print wash, drawn into the canvas
  ctx.fillRect(0, 0, W, H);
  drawNebulae();
  drawPainted();
  drawStars(0.12, 420, 60, 2, 1.0, false);
  drawPlanets();
  drawStars(0.4, 380, 22, 4, 1.4, false);
  drawPieces();
  drawStars(1, 460, 10, 5, 2.2, true);
  drawDust();
  ctx.globalAlpha = .1; ctx.fillStyle = '#e4d5b3'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;   // sun-faded

  hud.coords.textContent = `${(cam.x / 1000).toFixed(3)} / ${(-cam.y / 1000).toFixed(3)}`;
  saveTimer += dt;
  if (saveTimer > 2000) { saveTimer = 0; save('drift', { x: Math.round(cam.x), y: Math.round(cam.y) }); }
  raf = requestAnimationFrame(frame);
}

function resize() {
  const box = canvas.parentElement.getBoundingClientRect();
  W = Math.max(1, box.width); H = Math.max(1, box.height);
  // sharp on retina screens, but capped so phones keep 60 frames a second
  DPR = Math.min(window.devicePixelRatio || 1, W < 700 ? 1.5 : 2);
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
}

// ---------- input ----------
function hitTest(px, py) {
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    const dx = px - h.x, dy = py - h.y, c = Math.cos(-h.rot), s = Math.sin(-h.rot);
    const lx = dx * c - dy * s, ly = dx * s + dy * c;
    if (Math.abs(lx) < h.w / 2 && Math.abs(ly) < h.h / 2) return h.post;
  }
  return null;
}

function bindInput() {
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: 0 };
    vel.x = vel.y = 0; home = null;
    hideHint();
  });
  canvas.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const now = performance.now(), dx = e.clientX - drag.x, dy = e.clientY - drag.y, dt = Math.max(1, now - drag.t);
    cam.x -= dx; cam.y -= dy;
    // remember how fast the finger was going, for the glide afterwards
    vel.x = vel.x * .6 + (-dx / dt) * .4; vel.y = vel.y * .6 + (-dy / dt) * .4;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX; drag.y = e.clientY; drag.t = now;
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (performance.now() - drag.t > 80) vel.x = vel.y = 0;     // held still before letting go
    if (reducedMotion()) vel.x = vel.y = 0;
    if (drag.moved < 8) {
      const r = canvas.getBoundingClientRect();
      const post = hitTest(e.clientX - r.left, e.clientY - r.top);
      if (post) onOpen(post);
    }
    drag = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    cam.x += e.deltaX * .8; cam.y += e.deltaY * .8;
    vel.x = vel.y = 0; home = null; hideHint();
  }, { passive: false });
  window.addEventListener('keydown', e => {
    if (!running || e.target.closest?.('input, textarea, dialog[open]')) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'w', 'a', 's', 'd'].includes(k)) {
      keys.add(k); home = null; hideHint(); e.preventDefault();
    }
  });
  window.addEventListener('keyup', e => keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key));
  window.addEventListener('blur', () => keys.clear());
  window.addEventListener('resize', () => { if (running) resize(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause(); else if (!document.getElementById('view-drift').hidden) startDrift();
  });
  document.getElementById('drift-home').addEventListener('click', () => { home = { x: 0, y: 0 }; auto = false; syncAuto(); });
  document.getElementById('drift-auto').addEventListener('click', () => { auto = !auto; home = null; syncAuto(); });
}

function syncAuto() { document.getElementById('drift-auto').setAttribute('aria-pressed', auto); }
function hideHint() { hud.hint.classList.add('gone'); }

// ---------- start and stop ----------
export function initDrift(cfg = {}, postList = []) {
  canvas = document.getElementById('drift-canvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d', { alpha: false });
  hud = { coords: document.getElementById('drift-coords'), near: document.getElementById('drift-near'), hint: document.getElementById('drift-hint') };
  painted = (cfg.layers || []).filter(l => l.src);
  posts = postList;
  pics = posts.flatMap(p => p.items.filter(it => it.type === 'image').map(item => ({ post: p, item })));
  const at = load('drift', null);
  if (at && Number.isFinite(at.x)) cam = { x: at.x, y: at.y };
  bindInput();
}

export function setDriftOpen(fn) { onOpen = fn; }

export function startDrift() {
  if (!canvas || running || document.hidden) return;
  readPalette();
  makeSprites();
  resize();
  running = true;
  lastT = 0;
  clearTimeout(hintTimer);
  hud.hint.classList.remove('gone');
  hintTimer = setTimeout(hideHint, 6000);
  raf = requestAnimationFrame(frame);
}

function pause() {
  running = false;
  cancelAnimationFrame(raf);
}

export function stopDrift() {
  if (!running) return;
  pause();
  keys.clear();
  save('drift', { x: Math.round(cam.x), y: Math.round(cam.y) });
}
