// Drift: an endless, calm flight through painted space. Nothing to win and nothing to miss.
//
// How it works, in plain terms:
// - Space is split into invisible square cells. Each cell's contents come from a number made
//   from its position (a "seed"), so the same place always looks the same and there are no edges.
// - Many layers move at different speeds (parallax). From far to near: a marbled nebula sky,
//   far stars, spiral galaxies, old striped suns, planets, mid clouds, set pieces (battles,
//   asteroids, a whale...), near stars, clouds you fly through, and out-of-focus dust.
// - One sun lights everything from the upper left, so planets, rocks and ships agree.
// - The view banks and pulls back a little as you speed up, and stars stretch into streaks.
// - The faded-print finish on top (light leaks, vignette, grain, scanlines) is plain CSS over the
//   canvas (see .drift-view in app.css): it never changes, so the browser draws it once.
// - If a device can't keep up, it quietly drops the costliest extras (see "quality" below).
// - Opening Drift "tunes in" like an old television warming up.
// - Drag (or flick) to move; it glides to a stop. Arrow keys, WASD and the mouse wheel work too.
// - It only draws while the Drift tab is open and the page is visible. Reduced motion gets a
//   still, calm version: no banking, streaks, twinkling or static.
// - Painted artwork (media/drift/, made by tools/prepare_drift_art.py) is used where it has
//   loaded: sky clouds, galaxies, planets, ships, rocks and the set pieces. Pictures painted on
//   black are drawn with a screen blend (black becomes see-through); cut-out pictures are drawn
//   normally. Until a picture arrives, the drawn version (or nothing) shows instead.
// - Repeating painted layers (the star dust) are listed in data/drift.json.
import { reducedMotion } from './util.js';
import { url } from './media.js';
import { load, save } from './store.js';
import { toggleSound, soundOn, stopSound, chime } from './drift-sound.js';
import { t as tr, currentLang } from './i18n.js';
// Courier Prime has no Vietnamese letters; the page uses Space Mono instead, so the canvas does too
const MONO = () => currentLang() === 'vi' ? '"Space Mono", monospace' : '"Courier Prime", monospace';

let canvas, ctx, W = 0, H = 0, DPR = 1;
let running = false, raf = 0, lastT = 0, T = 0, tuneT = 0, paletteCheck = 0;
let cam = { x: 0, y: 0 }, vel = { x: 0, y: 0 };
let bank = 0, zoom = 1, speed = 0;
let drag = null, keys = new Set(), home = null, auto = false, autoA = 0.4;
let palette = ['#d9824a', '#c4457e', '#e9b949', '#6b4fa0', '#79b3a0'];  // accent, psy1, psy2, psy3, accent2
let bgCol = '#14231f', paletteKey = '';
let pics = [], posts = [], painted = [], onOpen = () => {};
let hits = [];          // postcards on screen, for tapping
let hud = {}, hintTimer = 0, saveTimer = 0;
const imgCache = new Map();
const planetCache = new Map();
const L = norm3(-0.8, -0.5, 0.3);     // where the light comes from (upper left, towards you)
const EDGE = 90;                         // extra margin drawn around the screen, so banking never shows a gap

// ---------- small maths ----------
function norm3(x, y, z) { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; }
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
function rgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, c => c + c) : h, 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
function hexA(hex, a) { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; }
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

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
// smooth "value noise": soft hills and valleys, the same everywhere for the same place
function hash2(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, oct) {
  let s = 0, amp = .5, n = 0;
  for (let i = 0; i < oct; i++) { s += amp * vnoise(x, y); n += amp; amp *= .5; x = x * 2.03 + 17.1; y = y * 2.03 + 3.7; }
  return s / n;
}

// Visit every cell of a layer that is on screen. p is how fast the layer moves (1 = with your finger).
function eachCell(p, size, fn, pad = 0) {
  pad += EDGE;
  const lx = cam.x * p - W / 2, ly = cam.y * p - H / 2;
  const x0 = Math.floor((lx - pad) / size), x1 = Math.floor((lx + W + pad) / size);
  const y0 = Math.floor((ly - pad) / size), y1 = Math.floor((ly + H + pad) / size);
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) fn(cx, cy, cx * size - lx, cy * size - ly);
}
// big things are drawn a little smaller on phones, so they still fit
const small = () => clamp(Math.min(W, H) / 760, .6, 1);
const onScreen = (x, y, m) => x > -EDGE - m && y > -EDGE - m && x < W + EDGE + m && y < H + EDGE + m;

// ---------- pre-drawn sprites ----------
function sprite(w, draw, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}
let glow, flare, bokeh = [], clouds = [], galaxies = [], staticPat = null;

function makeSprites() {
  const key = palette.join() + bgCol;
  if (key === paletteKey) return;
  paletteKey = key;
  glow = sprite(64, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, 'rgba(255,248,230,1)'); r.addColorStop(.25, 'rgba(255,235,200,.45)'); r.addColorStop(1, 'rgba(255,220,180,0)');
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  });
  flare = sprite(128, (g, s) => {
    g.drawImage(glow, s * .32, s * .32, s * .36, s * .36);
    g.globalCompositeOperation = 'lighter';
    for (const [ang, len, a] of [[0, 1, .8], [Math.PI / 2, 1, .8], [Math.PI / 4, .45, .35], [-Math.PI / 4, .45, .35]]) {
      g.save(); g.translate(s / 2, s / 2); g.rotate(ang);
      const lg = g.createLinearGradient(-s / 2 * len, 0, s / 2 * len, 0);
      lg.addColorStop(0, 'rgba(255,240,210,0)'); lg.addColorStop(.5, `rgba(255,240,210,${a})`); lg.addColorStop(1, 'rgba(255,240,210,0)');
      g.fillStyle = lg; g.fillRect(-s / 2 * len, -.8, s * len, 1.6);
      g.restore();
    }
  });
  // out-of-focus specks, like dust on an old lens: soft discs with a brighter rim
  bokeh = palette.map(col => sprite(64, (g, s) => {
    const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    r.addColorStop(0, hexA(col, .35)); r.addColorStop(.78, hexA(col, .5)); r.addColorStop(.9, hexA('#fff1d6', .75)); r.addColorStop(1, hexA(col, 0));
    g.fillStyle = r; g.fillRect(0, 0, s, s);
  }));
  // soft, torn-edged clouds for the layers you fly past
  clouds = [0, 1, 2, 3, 4].map(k => sprite(160, (g, s) => {
    const img = g.createImageData(s, s), d = img.data;
    const c1 = rgb(palette[k]), c2 = rgb(palette[(k + 2) % 5]);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const u = x / s - .5, v = y / s - .5, rr = Math.hypot(u, v) * 2;
      const q = fbm(u * 3 + k * 7, v * 3, 3);
      const n = fbm(u * 3.5 + q * 2.2 + k, v * 3.5 + q * 2.2, 4);
      const a = clamp(smooth(1, .25, rr + (q - .5) * .7) * smooth(.35, .8, n));
      const c = mix(c1, c2, smooth(.3, .75, q));
      const i = (y * s + x) * 4;
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = a * 255;
    }
    g.putImageData(img, 0, 0);
  }));
  // spiral galaxies, very far away
  galaxies = [0, 1, 2].map(k => sprite(256, (g, s) => {
    const r = rng(77 + k), arms = 2 + (k % 2), tight = 3.2 + k * .8;
    g.translate(s / 2, s / 2);
    const core = g.createRadialGradient(0, 0, 0, 0, 0, s * .2);
    core.addColorStop(0, 'rgba(255,240,215,.9)'); core.addColorStop(.3, hexA(palette[2], .35)); core.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = core; g.fillRect(-s / 2, -s / 2, s, s);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 1500; i++) {
      const t = Math.pow(r(), .7), arm = i % arms;
      const ang = t * tight * Math.PI + arm * Math.PI * 2 / arms + (r() - .5) * (.9 - t * .5);
      const rad = t * s * .46 + (r() - .5) * 8;
      const col = t < .25 ? '#fff1d6' : palette[[1, 4, 3][(arm + k) % 3]];
      g.fillStyle = hexA(col, .25 + r() * .4 * (1 - t));
      const sz = .6 + r() * 1.4;
      g.fillRect(Math.cos(ang) * rad, Math.sin(ang) * rad, sz, sz);
    }
  }));
  const stat = sprite(96, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const v = Math.random() < .5 ? 20 : 200 + Math.random() * 55; d[i] = v; d[i + 1] = v * .96; d[i + 2] = v * .88; d[i + 3] = 255; }
    g.putImageData(img, 0, 0);
  });
  staticPat = ctx.createPattern(stat, 'repeat');
  planetCache.clear();
  sunCache.clear();
  nebA = null; nebJob = null;
}

function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  const got = ['--accent', '--psy1', '--psy2', '--psy3', '--accent2'].map(v => cs.getPropertyValue(v).trim()).filter(v => /^#/.test(v));
  if (got.length === 5) palette = got;
  const bg = cs.getPropertyValue('--bg').trim();
  if (/^#/.test(bg)) bgCol = bg;
}

// ---------- the nebula sky ----------
// A marbled, swirling sky painted dot by dot from noise, at one eighth size (it is soft anyway)
// into a spare canvas that is a little bigger than the screen. Each frame just slides it.
// When it has slid far enough, the next one is painted a few rows per frame in the background,
// so flying never stutters.
const NEB_P = 0.06, NEB_M = 340, NEB_Q = 8;
let nebA = null, nebJob = null, nebSpare = null;
let RAMP = [];

function startNebJob(lx, ly) {
  const w = Math.ceil((W + 2 * NEB_M) / NEB_Q), h = Math.ceil((H + 2 * NEB_M) / NEB_Q);
  RAMP = [1, 0, 2, 4, 3, 1].map(i => rgb(palette[i]));
  nebJob = { lx, ly, w, h, W, H, row: 0, img: new ImageData(w, h) };
}
function stepNebJob(budget) {
  const j = nebJob, d = j.img.data, end = performance.now() + budget;
  const base0 = [21, 17, 15], base1 = mix(rgb(bgCol), rgb(palette[3]), .4).map(v => v * .7), cream = [255, 236, 205];
  const S = 1 / 950;
  while (j.row < j.h) {
    const y = j.row++;
    const wy = (j.ly - NEB_M + (y + .5) * NEB_Q) * S;
    for (let x = 0; x < j.w; x++) {
      const wx = (j.lx - NEB_M + (x + .5) * NEB_Q) * S;
      const q1 = fbm(wx, wy, 2), q2 = fbm(wx + 5.2, wy + 1.3, 2);
      const n = fbm(wx + 2 * q1, wy + 2 * q2, 4);                       // swirled, like marbled paper
      const zone = clamp((fbm(wx * .55 + 9, wy * .55 + 3, 2) - .32) / .36);  // which colours live here
      const lane = Math.abs(fbm(wx * 2.4 + 3, wy * 2.4 + q1, 2) * 2 - 1); // dark dust lanes
      const dens = smooth(.44, .78, n) * (.25 + .75 * smooth(.02, .3, lane));
      const sky = mix(base0, base1, smooth(.3, .7, fbm(wx * .18 + 1, wy * .18, 2)));
      const t = clamp(zone + (q2 - .5) * 1.2) * (RAMP.length - 1), k = Math.min(RAMP.length - 2, t | 0);
      const col = mix(RAMP[k], RAMP[k + 1], t - k);
      const core = dens * dens * dens;
      const i = (y * j.w + x) * 4;
      d[i] = sky[0] + col[0] * dens * .72 + cream[0] * core * .32;
      d[i + 1] = sky[1] + col[1] * dens * .72 + cream[1] * core * .32;
      d[i + 2] = sky[2] + col[2] * dens * .72 + cream[2] * core * .32;
      d[i + 3] = 255;
    }
    if (performance.now() > end) return false;
  }
  const cv = nebSpare && nebSpare.width === j.w && nebSpare.height === j.h ? nebSpare : document.createElement('canvas');
  cv.width = j.w; cv.height = j.h;
  cv.getContext('2d').putImageData(j.img, 0, 0);
  nebSpare = nebA?.cv || null;
  nebA = { cv, lx: j.lx, ly: j.ly, W: j.W, H: j.H };
  nebJob = null;
  return true;
}
function drawNebulae() {
  const lx = cam.x * NEB_P - W / 2, ly = cam.y * NEB_P - H / 2;
  if (!nebA || nebA.W !== W || nebA.H !== H) {
    if (!nebJob || nebJob.W !== W || nebJob.H !== H) startNebJob(lx, ly);
    stepNebJob(Infinity);
  } else {
    const off = Math.max(Math.abs(lx - nebA.lx), Math.abs(ly - nebA.ly));
    if (!nebJob && off > NEB_M * .35) {
      // paint the next one a little ahead, in the direction of travel
      const lead = clamp(Math.hypot(vel.x, vel.y) * 600, 0, NEB_M * .5) / (Math.hypot(vel.x, vel.y) || 1);
      startNebJob(lx + vel.x * lead, ly + vel.y * lead);
    }
    if (nebJob) {
      const jOff = Math.max(Math.abs(lx - nebJob.lx), Math.abs(ly - nebJob.ly));
      if (jOff > NEB_M * .8) startNebJob(lx, ly);                 // went somewhere else: start again
      stepNebJob(off > NEB_M * .92 ? Infinity : 4);
    }
  }
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(nebA.cv, -NEB_M - (lx - nebA.lx), -NEB_M - (ly - nebA.ly), nebA.W + 2 * NEB_M, nebA.H + 2 * NEB_M);
}

// ---------- stars ----------
const STAR_TINTS = ['#fff6e6', '#ffe3c2', '#d8ecff', '#ffd0d8', '#fff'];
function drawStars(p, size, count, seed, maxR, near) {
  const calm = reducedMotion(), tw = near && !calm;
  // how far a star smears while moving: only the nearer layers, only when going fast
  const sx = vel.x * p * 26, sy = vel.y * p * 26, smear = !calm && p >= .4 && Math.hypot(sx, sy) > 2.5;
  const sl = smear ? Math.min(1, 90 / Math.hypot(sx, sy)) : 0;
  eachCell(p, size, (cx, cy, ox, oy) => {
    const r = rng(seedOf(cx, cy, seed));
    for (let i = 0; i < count; i++) {
      const x = ox + r() * size, y = oy + r() * size, rad = .3 + r() * r() * maxR, a = .3 + r() * .7;
      const tint = STAR_TINTS[Math.floor(r() * STAR_TINTS.length)];
      const ph = r() * 6.28, sp = .5 + r() * 2;
      if (!onScreen(x, y, 4)) continue;
      ctx.globalAlpha = tw ? a * (.55 + .45 * Math.sin(T / 1000 * sp + ph)) : a;
      if (smear) {
        ctx.strokeStyle = tint; ctx.lineWidth = Math.max(.8, rad * 1.3);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + sx * sl, y + sy * sl); ctx.stroke();
        continue;
      }
      ctx.fillStyle = tint;
      if (rad < 1) ctx.fillRect(x, y, rad * 1.6, rad * 1.6);
      else { ctx.beginPath(); ctx.arc(x, y, rad, 0, 6.283); ctx.fill(); }
      if (near && rad > maxR * .72) ctx.drawImage(flare, x - 32, y - 32, 64, 64);
    }
  });
  ctx.globalAlpha = 1;
}

function drawGalaxies() {
  ctx.globalCompositeOperation = 'screen';
  eachCell(0.09, 1500, (cx, cy, ox, oy) => {
    const r = rng(seedOf(cx, cy, 21));
    if (r() > .22) return;
    const x = ox + 200 + r() * 1100, y = oy + 200 + r() * 1100, s = 90 + r() * 170;
    if (!onScreen(x, y, s)) return;
    const rot = r() * 6.28, sq = .35 + r() * .5, a = .55 + r() * .3, k = Math.floor(r() * 3);
    const im = ready(GALAXY_ART[k]);
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.globalAlpha = a;
    if (im) { ctx.scale(1, .6 + sq * .5); ctx.drawImage(im, -s * 1.3, -s * 1.3, s * 2.6, s * 2.6); }
    else { ctx.scale(1, sq); ctx.drawImage(galaxies[k], -s, -s, s * 2, s * 2); }
    ctx.restore();
  }, 300);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// ---------- old striped suns, like the cover of a 1980s paperback ----------
const sunCache = new Map();
function sunCanvas(R) {
  const k = Math.round(R);
  if (!sunCache.has(k)) {
    const c = document.createElement('canvas'); c.width = c.height = k * 2 + 4;
    // the haze around it, painted once
    const halo = sprite(Math.ceil(k * 5), (g, s) => {
      const r = g.createRadialGradient(s / 2, s / 2, k * .8, s / 2, s / 2, s / 2);
      r.addColorStop(0, hexA(palette[2], .5)); r.addColorStop(.3, hexA(palette[0], .2)); r.addColorStop(1, hexA(palette[1], 0));
      g.fillStyle = r; g.fillRect(0, 0, s, s);
    });
    sunCache.set(k, { c, halo, roll: -1 });
  }
  return sunCache.get(k);
}
function drawSun(x, y, R, seed) {
  const S = sunCanvas(R), cv = S.c, s = cv.width, c = s / 2;
  const roll = reducedMotion() ? 0 : (T / 5200 + seed) % 1;
  if (Math.abs(roll - S.roll) * R > .4) {          // the stripes move slowly, so only repaint when they have
    S.roll = roll;
    const g = cv.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, s, s);
    const grad = g.createLinearGradient(0, c - R, 0, c + R);
    grad.addColorStop(0, '#fff0c8'); grad.addColorStop(.25, palette[2]); grad.addColorStop(.6, palette[0]); grad.addColorStop(1, palette[1]);
    g.fillStyle = grad; g.beginPath(); g.arc(c, c, R, 0, 6.283); g.fill();
    // the gaps get wider towards the bottom and slowly slide down
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 9; i++) {
      const f = (i + roll) / 9;                    // 0 at the middle, 1 at the bottom
      g.fillRect(0, c + R * .05 + f * R * .95, s, 1 + f * f * R * .13);
    }
  }
  const hs = S.halo.width;
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(S.halo, x - hs / 2, y - hs / 2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = .92;
  ctx.drawImage(cv, x - c, y - c);
  ctx.globalAlpha = 1;
}
function drawSuns() {
  const p = .05, lx = cam.x * p, ly = cam.y * p;
  // one always sits behind home, so the first view is a sunset
  const R0 = clamp(Math.min(W, H) * .3, 110, 250);
  const hx = -lx + W / 2, hy = -ly + H / 2 - 20;
  if (onScreen(hx, hy, R0 * 2)) drawSun(hx, hy, R0, 0);
  eachCell(p, 2600, (cx, cy, ox, oy) => {
    if (!cx && !cy) return;
    const r = rng(seedOf(cx, cy, 31));
    if (r() > .14) return;
    const R = 80 + r() * 150, x = ox + 500 + r() * 1600, y = oy + 500 + r() * 1600;
    if (onScreen(x, y, R * 2)) drawSun(x, y, R, r());
  }, 500);
}

// ---------- planets ----------
// Each planet is painted once, dot by dot: banded gas giants or mottled rock, lit from the
// upper left, a warm glow along the line where day turns to night, a cool rim of light on the
// dark edge, and halftone ink dots in the shadows like an old printed magazine.
function planetSprite(key, r) {
  if (planetCache.has(key)) return planetCache.get(key);
  const Rv = 60 + r() * 130, gas = r() < .62, ring = gas && r() < .6, tilt = (r() - .5) * .8;
  const i1 = Math.floor(r() * 5), i2 = (i1 + 1 + Math.floor(r() * 4)) % 5;
  const c1 = rgb(palette[i1]), c2 = rgb(palette[i2]), cream = rgb('#f3e2bf'), warm = rgb(palette[0]), cool = rgb(palette[4]);
  const freq = 3 + r() * 5, warp = .6 + r() * 1.2, ox = r() * 100, oy = r() * 100, hasMoon = r() < .5, moonA = r() * 6.28;
  const R = Math.min(Rv, 120), sc = Rv / R;           // paint at most 120 px, then scale
  const pad = ring ? R * 1.05 : R * .35, size = Math.ceil((R + pad) * 2);
  const ink = [24, 16, 22];
  const disc = sprite(2 * R + 2, g => {
    const n = 2 * R + 2, img = g.createImageData(n, n), d = img.data, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (let py = 0; py < n; py++) for (let px = 0; px < n; px++) {
      const x = (px - R) / R, y = (py - R) / R, rr = x * x + y * y;
      if (rr > 1) continue;
      const z = Math.sqrt(1 - rr), xr = x * ct - y * st, yr = x * st + y * ct;
      let col;
      if (gas) {
        const t = yr * freq + (fbm(xr * 1.6 + ox, yr * 4 + oy, 3) - .5) * warp * 2;
        const band = .5 + .5 * Math.sin(t * 6.283);
        col = mix(c1, c2, band);
        if (band > .88) col = mix(col, cream, (band - .88) * 4);
      } else {
        const h = fbm(xr * 2.4 + ox + z, yr * 2.4 + oy, 4);
        col = mix(mix(c1, ink, .35), c2, smooth(.42, .6, h));
        col = mix(col, cream, smooth(.74, .92, Math.abs(yr) + (h - .5) * .3) * .75);   // ice caps
      }
      const dif = x * L[0] + y * L[1] + z * L[2];
      const lit = Math.pow(clamp((dif + .12) / 1.12), 1.15);
      const term = Math.exp(-Math.pow((dif - .02) / .13, 2));        // warm band at dusk
      const rim = Math.pow(1 - z, 3) * clamp(-(x * L[0] + y * L[1]) * 1.6);
      let shade = .07 + .93 * lit;
      let o = [col[0] * shade + warm[0] * term * .45 + cool[0] * rim * .7,
               col[1] * shade + warm[1] * term * .45 + cool[1] * rim * .7,
               col[2] * shade + warm[2] * term * .45 + cool[2] * rim * .7];
      if (shade < .6) {                                                // halftone dots in the shade
        const u = (px + py) / 4.2, v = (px - py) / 4.2;
        const du = u - Math.round(u), dv = v - Math.round(v);
        if (Math.hypot(du, dv) < (1 - shade / .6) * .55) o = mix(o, ink, .55);
      }
      const i = (py * n + px) * 4;
      d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2];
      d[i + 3] = clamp((1 - Math.sqrt(rr)) * R) * 255;
    }
    g.putImageData(img, 0, 0);
  });
  const spr = sprite(size, (g, s) => {
    const cx = s / 2, cy = s / 2;
    const atm = g.createRadialGradient(cx, cy, R * .9, cx, cy, R * 1.32);   // thin atmosphere
    atm.addColorStop(0, hexA(palette[4], .38)); atm.addColorStop(1, hexA(palette[4], 0));
    g.fillStyle = atm; g.fillRect(0, 0, s, s);
    const ringPath = front => {
      const rr = rng(Math.floor(R * 977));
      g.save(); g.translate(cx, cy); g.rotate(tilt); g.scale(1, .27);
      for (let k = 0; k < 8; k++) {
        g.beginPath(); g.arc(0, 0, R * (1.38 + k * .085), front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2);
        g.lineWidth = R * .075; g.strokeStyle = hexA(k % 3 ? palette[i2] : '#fff1d6', .1 + rr() * .38); g.stroke();
      }
      g.restore();
    };
    if (ring) ringPath(false);
    g.drawImage(disc, cx - R - 1, cy - R - 1);
    if (ring) ringPath(true);
  });
  const out = { spr, sc, R: Rv, hasMoon, moonA, moonCol: palette[(i2 + 2) % 5] };
  if (planetCache.size > 30) planetCache.delete(planetCache.keys().next().value);
  planetCache.set(key, out);
  return out;
}

function drawMoon(x, y, mr, col) {
  const g = ctx.createRadialGradient(x + L[0] * mr * .6, y + L[1] * mr * .6, mr * .1, x, y, mr);
  g.addColorStop(0, '#f6e7c8'); g.addColorStop(.5, col); g.addColorStop(1, '#140e12');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, mr, 0, 6.283); ctx.fill();
}

function drawPlanets() {
  eachCell(0.22, 1300, (cx, cy, ox, oy) => {
    const r = rng(seedOf(cx, cy, 3));
    if (r() > .34) return;
    const x = ox + 200 + r() * 900, y = oy + 200 + r() * 900;
    if (!onScreen(x, y, 420)) return;
    const k = small(), pick = r();
    const im = pick < .32 ? ready(PLANET_ART[Math.floor(pick / .32 * PLANET_ART.length)]) : null;
    if (im) {                                   // a painted planet
      const w = (240 + r() * 300) * k, h = w * im.naturalHeight / im.naturalWidth;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = .16; ctx.drawImage(glow, x - w * .75, y - w * .75, w * 1.5, w * 1.5); ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(im, x - w / 2, y - h / 2, w, h);
      return;
    }
    const P = planetSprite(`${cx},${cy}`, r);
    const w = P.spr.width * P.sc * k;
    let mx = 0, my = 0, behind = false, mr = P.R * .14 * k;
    if (P.hasMoon) {
      const a = P.moonA + (reducedMotion() ? 0 : T / 26000);
      mx = x + Math.cos(a) * P.R * 1.9 * k; my = y + Math.sin(a) * P.R * .5 * k; behind = Math.sin(a) < 0;
      if (behind) drawMoon(mx, my, mr, P.moonCol);
    }
    ctx.drawImage(P.spr, x - w / 2, y - w / 2, w, w);
    if (P.hasMoon && !behind) drawMoon(mx, my, mr, P.moonCol);
  }, 400);
}

// ---------- clouds you drift past ----------
function drawClouds(p, cell, chance, seed, alpha, minS, maxS) {
  ctx.globalCompositeOperation = 'screen';
  eachCell(p, cell, (cx, cy, ox, oy) => {
    const r = rng(seedOf(cx, cy, seed));
    if (r() > chance) return;
    const n = 1 + Math.floor(r() * 2.4);
    for (let i = 0; i < n; i++) {
      const s = minS + r() * (maxS - minS), x = ox + r() * cell, y = oy + r() * cell, rot = r() * 6.28;
      const spr = clouds[Math.floor(r() * clouds.length)], a = alpha * (.6 + r() * .4);
      if (!onScreen(x, y, s * .7)) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
      ctx.globalAlpha = a; ctx.drawImage(spr, -s / 2, -s / 2, s, s);
      ctx.restore();
    }
  }, maxS * .7);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function drawBokeh() {
  ctx.globalCompositeOperation = 'lighter';
  eachCell(2.4, 560, (cx, cy, ox, oy) => {
    const r = rng(seedOf(cx, cy, 8));
    const n = r() < .5 ? 1 : 2;
    for (let i = 0; i < n; i++) {
      const x = ox + r() * 560, y = oy + r() * 560, s = 14 + r() * r() * 70;
      ctx.globalAlpha = .05 + r() * .1;
      ctx.drawImage(bokeh[Math.floor(r() * bokeh.length)], x - s, y - s, s * 2, s * 2);
    }
  }, 80);
  // and fine motes
  eachCell(1.7, 320, (cx, cy, ox, oy) => {
    const r = rng(seedOf(cx, cy, 7));
    for (let i = 0; i < 5; i++) {
      const x = ox + r() * 320, y = oy + r() * 320, s = 2 + r() * 6;
      ctx.globalAlpha = .08 + r() * .14;
      ctx.drawImage(glow, x - s, y - s, s * 2, s * 2);
    }
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function drawPainted() {
  // Optional painted layers from data/drift.json, drawn on black with a screen blend.
  if (!quality) return;
  for (const Lr of painted) {
    const img = image(Lr.src);
    if (!img.complete || !img.naturalWidth) continue;
    const s = Lr.scale || 1, w = img.naturalWidth * s, h = img.naturalHeight * s;
    ctx.globalCompositeOperation = Lr.blend || 'screen';
    ctx.globalAlpha = Lr.opacity ?? 1;
    const p = Lr.parallax ?? .3;
    const lx = cam.x * p - W / 2 - EDGE, ly = cam.y * p - H / 2 - EDGE;
    const x0 = Math.floor(lx / w), y0 = Math.floor(ly / h);
    for (let y = y0; y * h < ly + H + 2 * EDGE; y++) for (let x = x0; x * w < lx + W + 2 * EDGE; x++) {
      const px = x * w - lx - EDGE, py = y * h - ly - EDGE;
      if (!Lr.mirror) { ctx.drawImage(img, px, py, w, h); continue; }
      // every other tile is flipped, so the edges always meet their own reflection
      const fx = x & 1 ? -1 : 1, fy = y & 1 ? -1 : 1;
      ctx.save(); ctx.translate(px + w / 2, py + h / 2); ctx.scale(fx, fy);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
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

// ---------- painted artwork ----------
// Loaded when Drift first opens. ready(name) gives the picture once it has arrived, or null.
const GALAXY_ART = ['galaxy-spiral', 'galaxy-ring', 'galaxy-pair'];
const PLANET_ART = ['planet-neon', 'planet-ocean', 'planet-desert'];
const SKY_ART = ['sky-marble', 'sky-pillars', 'sky-aurora', 'sky-teal', 'sky-ember'];
const ROCK_ART = ['asteroid-1', 'asteroid-2'];
const ART = [...SKY_ART, ...GALAXY_ART, ...PLANET_ART, ...ROCK_ART, 'asteroid-3', 'blackhole', 'wormhole', 'starwhale',
  'koi', 'sleeping-giant', 'comet', 'ship-ember-fighter', 'ship-ember-cruiser', 'ship-tide-fighter',
  'ship-tide-cruiser', 'station', 'sun-cage', 'cassette', 'diner'];
const art = new Map();
const scenicArt = new Map();
const scenicCells = new Map();
let scenicKinds = [];
function loadArt() {
  for (const n of ART) {
    if (art.has(n)) continue;
    const im = new Image();
    im.decoding = 'async';
    im.src = url(`drift/${n}.webp`);
    art.set(n, im);
  }
}
function ready(n) { const im = art.get(n); return im && im.complete && im.naturalWidth ? im : null; }

// Draw a painted picture centred on x, y, w wide. blend 'screen' for pictures painted on black.
function paint(n, x, y, w, o = {}) {
  const im = ready(n);
  if (!im) return false;
  const h = w * im.naturalHeight / im.naturalWidth;
  ctx.save();
  ctx.translate(x, y);
  if (o.rot) ctx.rotate(o.rot);
  if (o.fx || o.sy) ctx.scale(o.fx || 1, o.sy || 1);
  if (o.blend) ctx.globalCompositeOperation = o.blend;
  ctx.globalAlpha = o.alpha ?? 1;
  ctx.drawImage(im, -w * (o.ax ?? .5), -h * (o.ay ?? .5), w, h);
  ctx.restore();
  return true;
}

// A soft dark patch behind a glowing picture, so it still reads in front of a bright sun.
function shade(x, y, rx, ry, a) {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, `rgba(8,5,10,${a})`); g.addColorStop(.55, `rgba(8,5,10,${a * .6})`); g.addColorStop(1, 'rgba(8,5,10,0)');
  ctx.save(); ctx.translate(x, y); ctx.scale(rx, ry);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 6.283); ctx.fill();
  ctx.restore();
}

// The black hole is a short looping film. It only plays while it is on screen, and never for
// reduced-motion visitors (they get the still painting).
let bhVideo = null, bhSeen = false;
function blackholeFrame() {
  if (reducedMotion() || quality < 1) return null;
  if (!bhVideo) {
    bhVideo = document.createElement('video');
    Object.assign(bhVideo, { muted: true, loop: true, playsInline: true, preload: 'auto' });
    bhVideo.setAttribute('muted', ''); bhVideo.setAttribute('playsinline', '');
    bhVideo.src = url('drift/blackhole.mp4');
  }
  bhSeen = true;
  if (bhVideo.paused) bhVideo.play().catch(() => {});
  return bhVideo.readyState >= 2 && !bhVideo.paused ? bhVideo : null;
}
function videoAfterFrame() {
  if (bhVideo && !bhSeen && !bhVideo.paused) bhVideo.pause();
  bhSeen = false;
}

// ---------- painted sky clouds ----------
// Big painted nebulae, far away, drifting very slowly. One sits by home so the first view has one.
const SKY_P = 0.1, SKY_CELL = 2300;
function drawSkyArt() {
  ctx.globalCompositeOperation = 'screen';
  const calm = reducedMotion();
  const one = (n, x, y, w, a, spin) => {
    if (!onScreen(x, y, w * .6)) return;
    paint(n, x, y, w, { alpha: a, rot: spin, blend: 'screen' });
  };
  eachCell(SKY_P, SKY_CELL, (cx, cy, ox, oy) => {
    const r = rng(seedOf(cx, cy, 51));
    if (!cx && !cy) {                               // home: aurora above the sunset, a teal cloud below
      one('sky-aurora', ox + 0, oy - 330, 1500, .55, 0);
      one('sky-teal', ox + 520, oy + 380, 1200, .5, -.3);
      return;
    }
    if (r() > .45) return;
    const n = SKY_ART[Math.floor(r() * SKY_ART.length)];
    const x = ox + 300 + r() * 1700, y = oy + 300 + r() * 1700, w = 1100 + r() * 900, a = .45 + r() * .35;
    const turns = n !== 'sky-pillars' && n !== 'sky-aurora';
    const base = turns ? r() * 6.28 : (r() - .5) * .3;
    one(n, x, y, w, a, base + (turns && !calm ? T / 240000 : 0));
  }, 1100);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

// ---------- set pieces ----------
const PIECE_P = 0.7, PIECE_CELL = 1250;
const KINDS = ['fleet', 'asteroids', 'station', 'comet', 'whale', 'postcards', 'asteroids', 'postcards',
  'blackhole', 'wormhole', 'koi', 'giant', 'suncage', 'cassette', 'diner', 'fleet', 'whale'];
// the neighbourhood around home is laid out by hand, so the first few minutes show off the best things
const FIXED = { '0,0': 'fleet', '1,0': 'asteroids', '-1,0': 'postcards', '0,-1': 'whale', '1,1': 'station', '-1,1': 'diner',
  '0,1': 'comet', '-1,-1': 'blackhole', '1,-1': 'koi', '2,0': 'diner', '-2,0': 'wormhole', '0,2': 'giant', '0,-2': 'suncage',
  '-2,1': 'cassette', '2,-1': 'wormhole', '-1,2': 'koi', '2,1': 'blackhole' };
const NAMES = ['Marrowgate', 'Pennywhistle', 'Quorra', 'Oblong', 'Fitch', 'Unwin', 'Ord', 'Vale', 'Gorrow', 'Brine',
  'Medlar', 'Porrick', 'Velm', 'Tarn', 'Mire', 'Coil', 'Ambrose', 'Hallidane', 'Sump', 'Dust'];

function pieceAt(cx, cy) {
  const r = rng(seedOf(cx, cy, 11));
  const cell = `${cx},${cy}`;
  const fixed = FIXED[cell] || scenicCells.get(cell);
  let kind = fixed;
  if (!kind) {
    if (r() > .7) {
      if (!scenicKinds.length || r() > .5) return null;
      kind = scenicKinds[Math.floor(r() * scenicKinds.length)];
    } else {
      kind = KINDS[Math.floor(r() * KINDS.length)];
    }
  }
  const x = cx * PIECE_CELL + (fixed ? (cx === 0 && cy === 0 ? 0 : 625) : 300 + r() * 650);
  const y = cy * PIECE_CELL + (fixed ? (cx === 0 && cy === 0 ? 0 : 625) : 300 + r() * 650);
  return { kind, x, y, r, seed: seedOf(cx, cy, 12) };
}

// A place name and a line underneath, shown as a caption card as you pass.
// Each kind of sight has a few lines; the same place always gets the same one.
function label(p) {
  const sight = scenicArt.get(p.kind);
  if (sight) return [sight.title, sight.caption];
  const r = rng(p.seed), n = NAMES[Math.floor(r() * NAMES.length)], k = 1 + Math.floor(r() * 900);
  const pick = list => list[Math.floor(r() * list.length)];
  return {
    fleet: [tr('The {n} Reach', { n }), pick([tr('A fleet skirmish. Nobody is winning.'), tr('Two fleets, one disagreement. It started over parking.'),
      tr('A battle that has been going since before the ceasefire. Nobody told them.'), tr('The Ember fleet and the Tide fleet. Both claim this bit of nothing.'),
      tr('Shots fired. Mostly at the scenery.')])],
    asteroids: [tr('Field {k}', { k }), pick([tr('Asteroids. The rocks will move for you.'), tr('A field of rocks with very good manners.'),
      tr('Each of these rocks has a name. Ysolde named most of them.'), tr('Loose rubble from a moon that tried too hard.'),
      tr('Mind the big one. It is fine. It is just big.')])],
    station: [`${n.toUpperCase()}-${k}`, pick([tr('Derelict station. Closed for renovations since forever.'), tr('Last inspected in 2911. Failed on biscuits.'),
      tr('A research station. The research was about naps.'), tr('The lights are still on. Nobody pays the bill.'),
      tr('Someone left the kettle on board. It is still warm.')])],
    comet: [tr('Comet {n}', { n }), pick([tr('Passing through, as usual.'), tr('Running late. It always is.'),
      tr('Last seen over Gorrowmere. Next seen whenever it likes.'), tr('Possibly a bowling ball from Medlar Lanes.'),
      tr('Make a wish. It is not listening, but make one.')])],
    whale: [tr('The Big Quiet'), pick([tr('A very large whale. It is not bothered by you.'), tr('It has been swimming here since before swimming.'),
      tr('Somewhere inside it, a lamp is on. Somebody lives there.'), tr('It sings once a century. You just missed it.'),
      tr('The whale has seen many travellers. It remembers none of them fondly or otherwise.')])],
    postcards: [tr('Dead Letter Drift'), pick([tr('Lost postcards. Tap one to read it.'), tr('Post that never arrived. Tap one; it is yours now.'),
      tr('Postcards from the 6.40, still looking for an address. Tap to read.'), tr('Wish you were here. Somebody was. Tap one.')])],
    blackhole: [tr('{n} Deep', { n }), pick([tr('A black hole. Even the light here has given up.'), tr('Everything goes in. The Archive would like a copy first.'),
      tr('Do not lean over the edge. Several people have.'), tr('The quietest place in the sky. It is very good at listening.')])],
    wormhole: [tr('The Plughole'), pick([tr('A wormhole. It goes somewhere. Nobody has come back to say where.'), tr('Possibly a shortcut to the away ground. Dennis took it once.'),
      tr('It hums in a key nobody has named.'), tr('Out the other side is either next week or Tuesday.')])],
    koi: [tr('Twin Koi'), pick([tr('Two fish, circling each other since before the stars.'), tr('They have never once caught up. They are not trying to.'),
      tr('One is a little faster. The other has never mentioned it.')])],
    giant: [tr('The Sleeper'), pick([tr('Something very old is dreaming here. Fly quietly.'), tr('It has been asleep since the Second Comma. Let it lie.'),
      tr('If it wakes up, it will want breakfast. Fly on.')])],
    suncage: [tr('The Lantern'), pick([tr('Someone built a cage around a star. Nobody knows who, or why.'), tr('A star kept like a night light. It seems content.'),
      tr('The cage has a little door. Nobody has the key. Doreen might.')])],
    cassette: [tr('Side B'), pick([tr('A lost mixtape, still rewinding after all these years.'), tr('The good side. It came out of the box and kept going.'),
      tr('Somebody wind it back with a pencil. Gently.')])],
    diner: [tr('The Last Stop'), pick([tr('A diner on a rock. Open all night, every night, forever.'), tr('Cherry pie, never the apple. The booth by the window is taken.'),
      tr('Coffee adequate. Wallpaper on fire. Two stars.'), tr('The waiter has been pouring the same tea since 2840.')])],
  }[p.kind];
}

// A painted ship: an engine trail behind, then the hull. Ember ships face right, Tide ships face left.
function shipArt(s, side, i) {
  const n = side ? (s.big ? 'ship-tide-cruiser' : 'ship-tide-fighter') : (s.big ? 'ship-ember-cruiser' : 'ship-ember-fighter');
  const im = ready(n);
  if (!im) return false;
  const w = s.size * (s.big ? 9 : 5), h = w * im.naturalHeight / im.naturalWidth, dir = s.dir;
  ctx.globalCompositeOperation = 'lighter';
  const f = .75 + .25 * Math.sin(T / 60 + s.x + i);
  const tx = s.x - dir * w * .47, len = w * (.5 + .25 * f) * (s.big ? .6 : 1);
  const tg = ctx.createLinearGradient(tx, s.y, tx - dir * len, s.y);
  tg.addColorStop(0, hexA('#fff1d6', .7)); tg.addColorStop(.25, hexA(side ? palette[4] : palette[0], .45)); tg.addColorStop(1, hexA(palette[4], 0));
  ctx.fillStyle = tg;
  const th = h * (s.big ? .28 : .3);
  ctx.beginPath(); ctx.moveTo(tx, s.y - th); ctx.lineTo(tx - dir * len, s.y); ctx.lineTo(tx, s.y + th); ctx.fill();
  const g = h * .9 * f;
  ctx.drawImage(glow, tx - g, s.y - g, g * 2, g * 2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(im, s.x - w / 2, s.y - h / 2, w, h);
  return true;
}

function ship(x, y, dir, size, col, i) {
  // engine trail first, so the hull sits on top of it
  ctx.globalCompositeOperation = 'lighter';
  const f = .75 + .25 * Math.sin(T / 60 + x + i);
  const tx = x - dir * size * .45, len = size * (3 + f);
  const tg = ctx.createLinearGradient(tx, y, tx - dir * len, y);
  tg.addColorStop(0, hexA('#fff1d6', .7)); tg.addColorStop(.25, hexA(palette[4], .45)); tg.addColorStop(1, hexA(palette[4], 0));
  ctx.fillStyle = tg;
  ctx.beginPath(); ctx.moveTo(tx, y - size * .16); ctx.lineTo(tx - dir * len, y); ctx.lineTo(tx, y + size * .16); ctx.fill();
  ctx.drawImage(glow, tx - size * .45 * f, y - size * .45 * f, size * .9 * f, size * .9 * f);
  ctx.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.translate(x, y); ctx.scale(dir * size, size);
  const hull = ctx.createLinearGradient(0, -.45, 0, .45);
  hull.addColorStop(0, '#f6e5c4'); hull.addColorStop(.35, col); hull.addColorStop(1, '#1d1418');
  ctx.fillStyle = hull; ctx.strokeStyle = 'rgba(20,10,0,.7)'; ctx.lineWidth = .06;
  ctx.beginPath(); ctx.moveTo(1.2, 0); ctx.lineTo(.2, -.16); ctx.lineTo(-.6, -.5); ctx.lineTo(-.38, 0); ctx.lineTo(-.6, .5); ctx.lineTo(.2, .16); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(30,20,20,.55)'; ctx.fillRect(-.3, -.03, 1.2, .06);              // panel line
  ctx.fillStyle = hexA(palette[2], .9); ctx.fillRect(.35, -.07, .3, .1);                  // cockpit
  ctx.restore();
}

function drawFleet(sx, sy, p) {
  const r = rng(p.seed), sides = [];
  const cA = palette[0], cB = palette[4];
  for (let side = 0; side < 2; side++) {
    const dir = side ? -1 : 1, list = [];
    for (let i = 0; i < 6; i++) {
      const bob = reducedMotion() ? 0 : Math.sin(T / 1400 + i * 1.7 + side) * 10;
      const big = i === 2, k = small();
      list.push({ x: sx + (side ? 1 : -1) * (150 + r() * 230 + (big ? 170 : 0)) * k, y: sy + (-250 + i * 92 + r() * 40 + bob) * k, dir, size: (22 + r() * 22) * k, big });
    }
    sides.push(list);
  }
  // bolts: a coloured glow with a bright core
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let side = 0; side < 2; side++) {
    sides[side].forEach((s, i) => {
      const period = 1600 + (i * 377) % 1400, ph = ((T + i * 911 + side * 500) % period) / period;
      if (ph > .35) return;
      const tgt = sides[1 - side][(i * 3 + Math.floor(T / period)) % 6];
      const a = 1 - ph / .35, k = Math.min(1, ph / .12), k0 = Math.max(0, k - .35);
      const x0 = s.x + (tgt.x - s.x) * k0, y0 = s.y + (tgt.y - s.y) * k0, x1 = s.x + (tgt.x - s.x) * k, y1 = s.y + (tgt.y - s.y) * k;
      const col = side ? palette[1] : palette[2];
      ctx.strokeStyle = hexA(col, .35 * a); ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = hexA('#fff4dc', .85 * a); ctx.lineWidth = 1.6; ctx.stroke();
      if (k === 1) { const b = 34 * a + 8; ctx.globalAlpha = a; ctx.drawImage(glow, tgt.x - b, tgt.y - b, b * 2, b * 2); ctx.globalAlpha = 1; }
    });
  }
  ctx.lineCap = 'butt';
  // the odd explosion: a flash, a shock ring and sparks
  const boom = (T % 5200) / 5200;
  if (boom < .28) {
    const s = sides[Math.floor(T / 5200) % 2][Math.floor(T / 10400) % 6];
    const e = boom / .28, rad = 10 + e * 240, a = 1 - e;
    ctx.globalAlpha = a; ctx.drawImage(glow, s.x - rad * .6, s.y - rad * .6, rad * 1.2, rad * 1.2);
    ctx.strokeStyle = hexA(palette[2], a * .7); ctx.lineWidth = 3 * a + 1;
    ctx.beginPath(); ctx.arc(s.x, s.y, rad, 0, 6.283); ctx.stroke();
    const sr = rng(Math.floor(T / 5200));
    ctx.fillStyle = hexA('#ffe7b8', a);
    for (let i = 0; i < 18; i++) { const an = sr() * 6.28, d = rad * (.4 + sr() * .7); ctx.fillRect(s.x + Math.cos(an) * d, s.y + Math.sin(an) * d, 2, 2); }
    ctx.globalAlpha = 1;
  }
  ctx.globalCompositeOperation = 'source-over';
  // cruisers first, so the fighters fly in front of them
  for (let side = 0; side < 2; side++) {
    const order = sides[side].map((s, i) => [s, i]).sort((a, b) => b[0].big - a[0].big);
    for (const [s, i] of order) if (!shipArt(s, side, i)) ship(s.x, s.y, s.dir, s.size, side ? cB : cA, i);
  }
}

function drawAsteroids(sx, sy, p) {
  const r = rng(p.seed), calm = reducedMotion(), k = small();
  const painted = ready(ROCK_ART[0]) && ready(ROCK_ART[1]);
  const n = 46, warm = palette[0], bounce = palette[3];
  // one big rock in the field has someone living on it
  if (ready('asteroid-3')) {
    const hx = sx + 260 * k, hy = sy - 180 * k + (calm ? 0 : Math.sin(T / 2400) * 10);
    paint('asteroid-3', hx, hy, 300 * k, { rot: calm ? 0 : Math.sin(T / 5000) * .05 });
    if (Math.sin(T / 700) > -.3) {                      // a lamp in the window
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(glow, hx + 6 * k - 12, hy - 84 * k - 12, 24, 24);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
  for (let i = 0; i < n; i++) {
    const ang = r() * 6.283, dist = Math.sqrt(r()) * 620;
    let x = sx + Math.cos(ang) * dist, y = sy + Math.sin(ang) * dist * .7;
    const size = 6 + r() * r() * 46, spin = (r() - .5) * .0008, rot = r() * 6.283, cr = r(), pick = r() < .5 ? 0 : 1;
    const shape = []; for (let j = 0; j < 9; j++) shape.push(.7 + r() * .45);
    // rocks part around you: the nearer the middle of the screen, the harder they are pushed aside
    const dx = x - W / 2, dy = y - H / 2, d = Math.hypot(dx, dy) || 1;
    const push = 150 * Math.exp(-Math.pow(d / 190, 2));
    x += dx / d * push; y += dy / d * push;
    if (!onScreen(x, y, 80)) continue;
    const a = rot + (calm ? 0 : T * spin);
    if (painted) { paint(ROCK_ART[pick], x, y, size * 2.5, { rot: a }); continue; }
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.beginPath();
    for (let j = 0; j < 9; j++) {
      const t = j / 9 * 6.283, rr = size * shape[j];
      j ? ctx.lineTo(Math.cos(t) * rr, Math.sin(t) * rr) : ctx.moveTo(Math.cos(t) * rr, Math.sin(t) * rr);
    }
    ctx.closePath();
    // light from the same sun as everything else, whichever way the rock has turned
    const lxr = L[0] * Math.cos(-a) - L[1] * Math.sin(-a), lyr = L[0] * Math.sin(-a) + L[1] * Math.cos(-a);
    const g = ctx.createLinearGradient(lxr * size, lyr * size, -lxr * size, -lyr * size);
    g.addColorStop(0, '#d9c4a0'); g.addColorStop(.35, '#8a6f58'); g.addColorStop(.75, '#2e2224'); g.addColorStop(1, hexA(bounce, .9));
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = hexA(warm, .35); ctx.lineWidth = 1; ctx.stroke();
    if (size > 16) {                                   // a crater or two
      ctx.fillStyle = 'rgba(30,20,20,.35)';
      ctx.beginPath(); ctx.ellipse(size * (cr - .5) * .6, size * .15, size * .2, size * .14, 0, 0, 6.283); ctx.fill();
    }
    ctx.restore();
  }
}

function drawStation(sx, sy, p) {
  if (ready('station')) {
    const k = small(), w = 440 * k, calm = reducedMotion();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .18; ctx.drawImage(glow, sx - w * .8, sy - w * .8, w * 1.6, w * 1.6); ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    const y = sy + (calm ? 0 : Math.sin(T / 2600) * 10);
    paint('station', sx, y, w, { rot: calm ? 0 : Math.sin(T / 7000) * .04 });
    stationSign(sx + w * .5, y - w * .42);
    return;
  }
  const R = 170, rot = reducedMotion() ? .3 : T / 9000;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .18; ctx.drawImage(glow, sx - R * 1.6, sy - R * 1.6, R * 3.2, R * 3.2); ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.translate(sx, sy); ctx.rotate(rot);
  const ringG = ctx.createLinearGradient(L[0] * R, L[1] * R, -L[0] * R, -L[1] * R);
  ringG.addColorStop(0, '#d8cbb0'); ringG.addColorStop(.5, '#6f6656'); ringG.addColorStop(1, '#2b2520');
  ctx.strokeStyle = ringG; ctx.lineWidth = 22;
  ctx.beginPath(); ctx.arc(0, 0, R, .5, 5.6); ctx.stroke();           // the ring, with a broken gap
  ctx.strokeStyle = '#4a4238'; ctx.lineWidth = 6;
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
    ctx.drawImage(glow, x - 12, y - 12, 24, 24);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = i % 3 ? '#ff6a4d' : '#ffe9a8'; ctx.fillRect(x - 2, y - 2, 4, 4);
  }
  ctx.restore();
  stationSign(sx + R + 30, sy - R * .7);
}
function stationSign(x, y) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-.1);       // the hanging sign
  ctx.fillStyle = 'rgba(20,14,8,.85)'; ctx.fillRect(-4, -18, 150, 30);
  ctx.font = `700 13px ${MONO()}`;
  const lit = Math.sin(T / 300) > -.7;
  ctx.shadowColor = palette[2]; ctx.shadowBlur = lit ? 10 : 0;
  ctx.fillStyle = lit ? palette[2] : hexA(palette[2], .25);
  ctx.fillText(tr('NO VACANCY'), 8, 2);
  ctx.restore(); ctx.shadowBlur = 0;
}

function drawComet(sx, sy, p) {
  const r = rng(p.seed);
  const ang = r() * 6.283, period = 26000 + r() * 14000;
  const ph = reducedMotion() ? .5 : ((T + r() * period) % period) / period;
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const x = sx + dx * (ph * 1600 - 800), y = sy + dy * (ph * 1600 - 800);
  if (ready('comet')) {
    const k = small(), w = 620 * k;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = .5; ctx.drawImage(glow, x - 70, y - 70, 140, 140); ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    paint('comet', x, y, w, { rot: ang, ax: .86, blend: 'screen' });
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(flare, x - 56, y - 56, 112, 112);
    ctx.globalCompositeOperation = 'source-over';
    return;
  }
  const len = 420;
  const g = ctx.createLinearGradient(x, y, x - dx * len, y - dy * len);
  g.addColorStop(0, 'rgba(255,240,210,.75)'); g.addColorStop(.3, hexA(palette[4], .35)); g.addColorStop(1, 'rgba(0,0,0,0)');
  const g2 = ctx.createLinearGradient(x, y, x - dx * len * .8, y - dy * len * .8);
  g2.addColorStop(0, hexA(palette[1], .5)); g2.addColorStop(1, hexA(palette[1], 0));
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (const [w, o, st] of [[26, 0, g], [10, 10, g], [6, -12, g], [14, 40, g2]]) {
    ctx.strokeStyle = st; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - dx * len * .5 - dy * o, y - dy * len * .5 + dx * o, x - dx * len, y - dy * len); ctx.stroke();
  }
  ctx.drawImage(glow, x - 40, y - 40, 80, 80);
  ctx.drawImage(flare, x - 56, y - 56, 112, 112);
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineCap = 'butt';
}

function drawWhale(sx, sy, p) {
  const t = reducedMotion() ? 0 : T / 1000;
  const Lw = 620;
  const x = sx + Math.cos(t / 30) * 220, y = sy + Math.sin(t / 22) * 120;
  const dir = Math.sin(t / 30) > 0 ? -1 : 1;
  const sw = Math.sin(t * 1.1) * 0.12;     // tail swish
  // a wake of glowing plankton behind it
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {
    const back = (i * 37 + t * 40) % 700, k = back / 700;
    const px = x - dir * (Lw * .5 + back), py = y + Math.sin(i * 1.9 + t) * 50 * k + (i % 3 - 1) * 20;
    ctx.globalAlpha = (1 - k) * .55;
    const s = 4 + (i % 4) * 3;
    ctx.drawImage(glow, px - s, py - s, s * 2, s * 2);
  }
  ctx.globalAlpha = .22; ctx.drawImage(glow, x - Lw * .7, y - Lw * .4, Lw * 1.4, Lw * .8);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (ready('starwhale')) shade(x, y, Lw * .7 * small(), Lw * .3 * small(), .4);
  // the painted whale swims with a slow roll of its body
  if (paint('starwhale', x, y, Lw * 1.45 * small(), { fx: dir, sy: 1 + Math.sin(t * 1.1) * .03, rot: Math.cos(t / 22) * .06 * dir, blend: 'screen' })) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
  const body = ctx.createLinearGradient(0, -110, 0, 90);
  body.addColorStop(0, hexA('#f1dcc0', .9)); body.addColorStop(.25, hexA(palette[3], .92)); body.addColorStop(1, hexA(palette[4], .6));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(Lw * .5, 0);
  ctx.bezierCurveTo(Lw * .45, -110, Lw * .05, -120, -Lw * .25, -60);
  ctx.bezierCurveTo(-Lw * .38, -30, -Lw * .45, -10 + sw * 200, -Lw * .55, sw * 260);
  ctx.lineTo(-Lw * .68, -70 + sw * 300);
  ctx.quadraticCurveTo(-Lw * .6, sw * 260, -Lw * .7, 60 + sw * 300);
  ctx.lineTo(-Lw * .55, sw * 260 + 14);
  ctx.bezierCurveTo(-Lw * .4, 40, -Lw * .2, 80, Lw * .1, 85);
  ctx.bezierCurveTo(Lw * .35, 85, Lw * .5, 50, Lw * .5, 0);
  ctx.fill();
  // belly grooves and a calm eye
  ctx.strokeStyle = 'rgba(255,240,215,.2)'; ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(Lw * .42 - i * 10, 30 + i * 9); ctx.quadraticCurveTo(Lw * .1, 70 + i * 5, -Lw * .15, 55 + i * 4); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,240,215,.9)'; ctx.beginPath(); ctx.arc(Lw * .33, -8, 5, 0, 6.283); ctx.fill();
  // glowing spots along its back
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    const a = .5 + .5 * Math.sin(t * 2 + i);
    ctx.globalAlpha = .3 + .5 * a;
    ctx.drawImage(glow, Lw * .35 - i * 45 - 10, -70 + Math.abs(i - 5) * 6 - 10, 20, 20);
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
    if (!onScreen(x, y, w)) continue;
    const img = image(pic.item.thumb || pic.item.src);
    ctx.save(); ctx.translate(x, y + bob); ctx.rotate(rot);
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(-w / 2 - 4, -h / 2 - 2, w + 24, h + 36);
    ctx.fillStyle = '#e4d5b3'; ctx.fillRect(-w / 2 - 10, -h / 2 - 10, w + 20, h + 34);
    if (img.complete && img.naturalWidth) ctx.drawImage(img, -w / 2, -h / 2, w, h);
    else { ctx.fillStyle = '#2b2a22'; ctx.fillRect(-w / 2, -h / 2, w, h); }
    // lit from the upper left like everything else
    const sh = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    sh.addColorStop(0, 'rgba(255,236,200,.14)'); sh.addColorStop(1, 'rgba(40,20,10,.28)');
    ctx.fillStyle = sh; ctx.fillRect(-w / 2 - 10, -h / 2 - 10, w + 20, h + 34);
    ctx.font = `700 11px ${MONO()}`; ctx.fillStyle = '#2b2a22';
    ctx.fillText(pic.post.account, -w / 2, h / 2 + 17);
    ctx.restore();
    hits.push({ x, y: y + bob, w: w + 20, h: h + 34, rot, post: pic.post });
  }
}

function drawBlackhole(sx, sy, p) {
  const k = small(), w = 1050 * k, calm = reducedMotion();
  shade(sx, sy, w * .5, w * .3, .75);
  shade(sx, sy, w * .12, w * .12, 1);                    // it swallows whatever is behind it
  // a warm glow and a slow, faint ring of bent light around it
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .2 + (calm ? 0 : .05 * Math.sin(T / 1800));
  ctx.drawImage(glow, sx - w * .55, sy - w * .32, w * 1.1, w * .64);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  const v = blackholeFrame();
  if (v) {
    const h = w * 9 / 16;
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(v, sx - w / 2, sy - h / 2, w, h);
    ctx.globalCompositeOperation = 'source-over';
  } else paint('blackhole', sx, sy, w * 1.25, { blend: 'screen' });
}

function drawWormhole(sx, sy, p) {
  const k = small(), w = 820 * k, t = reducedMotion() ? 0 : T;
  const breathe = 1 + .03 * Math.sin(t / 2300);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .14; ctx.drawImage(glow, sx - w * .7, sy - w * .7, w * 1.4, w * 1.4); ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  shade(sx, sy, w * .55, w * .55, .55);
  // two copies turning at different speeds, so it seems to pour inwards
  paint('wormhole', sx, sy, w * breathe, { rot: -t / 9000, blend: 'screen' });
  paint('wormhole', sx, sy, w * .72 * breathe, { rot: t / 5200 + 1.3, blend: 'screen', alpha: .45 });
}

function drawKoi(sx, sy, p) {
  const k = small(), w = 680 * k, t = reducedMotion() ? 0 : T;
  shade(sx, sy, w * .55, w * .55, .5);
  paint('koi', sx, sy + Math.sin(t / 2600) * 12, w, { rot: t / 16000, blend: 'screen' });
  // a few bright scales shed as they turn
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 10; i++) {
    const a = i * .63 + t / 16000 * 1.1, d = w * (.38 + (i % 3) * .05), f = .5 + .5 * Math.sin(t / 700 + i * 2);
    ctx.globalAlpha = .25 + .45 * f;
    const s = 6 + (i % 4) * 3;
    ctx.drawImage(glow, sx + Math.cos(a) * d - s, sy + Math.sin(a) * d - s, s * 2, s * 2);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function drawGiant(sx, sy, p) {
  const k = small(), w = 900 * k, t = reducedMotion() ? 0 : T;
  const br = Math.sin(t / 3200);                        // slow breathing
  shade(sx, sy, w * .5, w * .5, .45);
  paint('sleeping-giant', sx, sy, w * (1 + .025 * br), { blend: 'screen', alpha: .82 + .1 * br });
}

function drawSunCage(sx, sy, p) {
  const k = small(), w = 760 * k, t = reducedMotion() ? 0 : T;
  shade(sx, sy, w * .5, w * .5, .5);
  const pulse = .5 + .5 * Math.sin(t / 900);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .25 + .15 * pulse; ctx.drawImage(glow, sx - w * .45, sy - w * .45, w * .9, w * .9); ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  paint('sun-cage', sx, sy, w, { rot: t / 40000, blend: 'screen' });
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .35 + .35 * pulse;
  const c = w * .16 * (1 + .1 * pulse);
  ctx.drawImage(flare, sx - c, sy - c, c * 2, c * 2);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function drawCassette(sx, sy, p) {
  const k = small(), w = 330 * k, t = reducedMotion() ? 0 : T / 1000;
  const x = sx + Math.sin(t / 9) * 60, y = sy + Math.sin(t / 5) * 24;
  paint('cassette', x, y, w, { rot: Math.sin(t / 4.5) * .4 });
}

function drawDiner(sx, sy, p) {
  const k = small(), w = 460 * k, t = reducedMotion() ? 0 : T;
  const y = sy + Math.sin(t / 2100) * 14;
  const lit = reducedMotion() || Math.sin(t / 110) > -.9 || Math.sin(t / 1700) > .2;   // the neon stutters now and then
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .22; ctx.drawImage(glow, sx - w * .6, y - w * .55, w * 1.2, w * .9);
  if (lit) { ctx.globalAlpha = .5; ctx.drawImage(glow, sx - w * .25, y - w * .52, w * .5, w * .3); }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  paint('diner', sx, y, w, { rot: Math.sin(t / 3000) * .03 });
}

const DRAW = { fleet: drawFleet, asteroids: drawAsteroids, station: drawStation, comet: drawComet, whale: drawWhale, postcards: drawPostcards,
  blackhole: drawBlackhole, wormhole: drawWormhole, koi: drawKoi, giant: drawGiant, suncage: drawSunCage, cassette: drawCassette, diner: drawDiner };

function drawScenicArt(sight, x, y) {
  if (!art.has(sight.id)) {
    const img = new Image();
    img.decoding = 'async';
    img.src = url(sight.src);
    art.set(sight.id, img);
  }
  if (!ready(sight.id)) return;
  const bob = reducedMotion() ? 0 : Math.sin(T / 4200) * 5;
  const width = sight.width * small();
  if (sight.blend === 'screen') shade(x, y + bob, width * .5, width * .22, .24);
  paint(sight.id, x, y + bob, width, { blend: sight.blend });
}

let nearest = null, cardTimer = 0;
function drawPieces() {
  hits = [];
  let best = null, bestD = 620;
  eachCell(PIECE_P, PIECE_CELL, (cx, cy) => {
    const p = pieceAt(cx, cy);
    if (!p) return;
    const sx = p.x - cam.x * PIECE_P + W / 2, sy = p.y - cam.y * PIECE_P + H / 2;
    if (!onScreen(sx, sy, 1000)) return;
    const sight = scenicArt.get(p.kind);
    if (sight) drawScenicArt(sight, sx, sy);
    else DRAW[p.kind](sx, sy, p);
    const d = Math.hypot(sx - W / 2, sy - H / 2);
    if (d < bestD) { bestD = d; best = p; }
  }, 1100);
  if (best?.seed !== nearest?.seed) {
    nearest = best;
    showCard(best);
  }
}

// The caption card: fades out, swaps its words, then sets itself in again.
function showCard(p) {
  const card = hud.card;
  clearTimeout(cardTimer);
  card.classList.remove('in');
  if (!p) return;
  const [name, sub] = label(p);
  cardTimer = setTimeout(() => {
    hud.kicker.textContent = tr('Now passing · {n}', { n: String(p.seed % 1000).padStart(3, '0') });
    hud.name.textContent = name;
    hud.name.dataset.text = name;
    hud.sub.textContent = sub;
    hud.description.textContent = scenicArt.get(p.kind)?.alt || '';
    void card.offsetWidth;
    card.classList.add('in');
    chime();
  }, 450);
}

// ---------- the finish ----------
function drawFinish() {
  const calm = reducedMotion();
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  // tuning in: the picture opens from a bright line and the static clears
  if (tuneT < 1800) {
    const t = tuneT / 1800;
    if (calm) {
      ctx.globalAlpha = 1 - smooth(0, .4, t); ctx.fillStyle = '#0d0a08'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
    } else {
      const open = smooth(0, .22, t), hh = Math.max(2, H * open);
      ctx.fillStyle = '#0d0a08';
      ctx.fillRect(0, 0, W, (H - hh) / 2); ctx.fillRect(0, (H + hh) / 2, W, (H - hh) / 2 + 1);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 1 - smooth(.05, .3, t);
      const lg = ctx.createLinearGradient(0, H / 2 - hh / 2 - 6, 0, H / 2 + hh / 2 + 6);
      lg.addColorStop(0, 'rgba(255,240,210,.9)'); lg.addColorStop(.5, 'rgba(255,240,210,.2)'); lg.addColorStop(1, 'rgba(255,240,210,.9)');
      ctx.fillStyle = lg; ctx.fillRect(0, H / 2 - hh / 2 - 6, W, hh + 12);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = .85 * (1 - smooth(.1, .75, t));
      ctx.save(); ctx.translate(-Math.random() * 96, -Math.random() * 96);
      ctx.fillStyle = staticPat; ctx.fillRect(0, (H - hh) / 2, W + 96, hh + 96);
      ctx.restore();
      const by = ((t * 2.2) % 1) * H;                    // a rolling bar
      ctx.globalAlpha = .18 * (1 - t); ctx.fillStyle = '#fff1d6'; ctx.fillRect(0, by, W, 46);
      ctx.globalAlpha = 1;
    }
  }
}

// ---------- quality ----------
// Watches how long frames take. If this device is struggling, it steps down: first the clouds you
// fly through and the lens dust go and the picture gets a touch softer, then the middle clouds
// and galaxies. It decides once per visit, so a fast device never loses anything.
let quality = 2, slowFrames = 0, counted = 0, window0 = 0;
function governor(dt) {
  if (tuneT < 2200 || quality === 0 || document.hidden) return;   // ignore the warm-up
  counted++; window0 += dt;
  if (dt > 21) slowFrames++;
  if (window0 < 1500) return;
  if (slowFrames > counted * .4) { quality--; resize(); }
  counted = slowFrames = window0 = 0;
}

// ---------- the loop ----------
function frame(now) {
  if (!running) return;
  const dt = Math.min(50, now - (lastT || now));
  lastT = now;
  T += dt; tuneT += dt;
  governor(dt);
  const calm = reducedMotion();

  paletteCheck += dt;
  if (paletteCheck > 1000) { paletteCheck = 0; readPalette(); makeSprites(); }   // the theme was changed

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
  speed = Math.hypot(vel.x, vel.y);
  // bank into turns and pull back a touch at speed, like a camera on a long lens
  const ease = Math.min(1, dt / 260);
  bank += ((calm ? 0 : clamp(vel.x * .014, -.035, .035)) - bank) * ease;
  zoom += ((calm ? 1 : 1 - Math.min(.04, speed * .012)) - zoom) * ease;

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.translate(W / 2, H / 2); ctx.rotate(bank); ctx.scale(zoom, zoom); ctx.translate(-W / 2, -H / 2);
  drawNebulae();
  drawStars(0.12, 420, quality ? 55 : 35, 2, 1.0, false);
  if (quality) drawGalaxies();
  drawSuns();
  if (quality) drawSkyArt();
  drawPainted();
  drawPlanets();
  if (quality) drawClouds(0.3, 1500, .4, 41, .42, 600, 1100);
  drawStars(0.4, 380, 22, 4, 1.5, false);
  drawPieces();
  drawStars(1, 460, 10, 5, 2.4, true);
  if (quality > 1) { drawClouds(1.35, 1900, .3, 43, .2, 900, 1500); drawBokeh(); }
  drawFinish();
  videoAfterFrame();

  hud.coords.textContent = `X ${fmt(cam.x)}  Y ${fmt(-cam.y)}`;
  hud.speed.textContent = `${(speed * 3).toFixed(2)} c`;
  if (speed > .02) hud.arrow.style.transform = `rotate(${Math.atan2(vel.y, vel.x)}rad)`;
  saveTimer += dt;
  if (saveTimer > 2000) { saveTimer = 0; save('drift', { x: Math.round(cam.x), y: Math.round(cam.y) }); }
  raf = requestAnimationFrame(frame);
}
const fmt = v => (v < 0 ? '−' : '+') + Math.abs(v / 1000).toFixed(3);

function resize() {
  const box = canvas.parentElement.getBoundingClientRect();
  W = Math.max(1, box.width); H = Math.max(1, box.height);
  // sharp on retina screens, but capped so phones keep 60 frames a second
  DPR = Math.min(window.devicePixelRatio || 1, quality < 2 ? 1 : W < 700 ? 1.5 : 2);
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
}

// ---------- input ----------
function hitTest(px, py) {
  // undo the bank and pull-back first
  const c0 = Math.cos(-bank), s0 = Math.sin(-bank);
  let dx = (px - W / 2) / zoom, dy = (py - H / 2) / zoom;
  px = W / 2 + dx * c0 - dy * s0; py = H / 2 + dx * s0 + dy * c0;
  for (let i = hits.length - 1; i >= 0; i--) {
    const h = hits[i];
    dx = px - h.x; dy = py - h.y;
    const c = Math.cos(-h.rot), s = Math.sin(-h.rot);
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
    if (document.hidden) { pause(); stopSound(); document.getElementById('drift-sound').setAttribute('aria-pressed', 'false'); } else if (!document.getElementById('view-drift').hidden) startDrift();
  });
  document.getElementById('drift-home').addEventListener('click', () => { home = { x: 0, y: 0 }; auto = false; syncAuto(); });
  document.getElementById('drift-auto').addEventListener('click', () => { auto = !auto; home = null; syncAuto(); });
  const snd = document.getElementById('drift-sound');
  snd.addEventListener('click', () => { toggleSound(); snd.setAttribute('aria-pressed', soundOn()); });
}

function syncAuto() { document.getElementById('drift-auto').setAttribute('aria-pressed', auto); }
function hideHint() { hud.hint.classList.add('gone'); }

// ---------- start and stop ----------
export function initDrift(cfg = {}, postList = []) {
  canvas = document.getElementById('drift-canvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d', { alpha: false });
  const $ = id => document.getElementById(id);
  hud = { coords: $('drift-coords'), speed: $('drift-speed'), arrow: $('drift-arrow'), hint: $('drift-hint'),
    card: $('drift-card'), kicker: $('drift-kicker'), name: $('drift-name'), sub: $('drift-sub') };
  hud.description = document.createElement('span');
  hud.description.className = 'sr-only';
  hud.card.append(hud.description);
  scenicArt.clear();
  scenicCells.clear();
  for (const sight of cfg.sights || []) {
    scenicArt.set(sight.id, sight);
    scenicCells.set(sight.cell.join(','), sight.id);
  }
  scenicKinds = [...scenicArt.keys()];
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
  loadArt();
  resize();
  running = true;
  lastT = 0; tuneT = 0;
  nearest = null; hud.card.classList.remove('in');
  clearTimeout(hintTimer);
  hud.hint.classList.remove('gone');
  hintTimer = setTimeout(hideHint, 7000);
  raf = requestAnimationFrame(frame);
}

function pause() {
  running = false;
  cancelAnimationFrame(raf);
  bhVideo?.pause();
}

export function stopDrift() {
  if (!running) return;
  pause();
  keys.clear();
  stopSound();
  document.getElementById('drift-sound')?.setAttribute('aria-pressed', 'false');
  save('drift', { x: Math.round(cam.x), y: Math.round(cam.y) });
}
