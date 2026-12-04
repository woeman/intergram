// Your own voice in Crosstalk. You can comment, reply and start threads; the characters
// answer in their own voices (data/replies.json, written in data/replies.txt).
//
// How it works: when you post, everything that will happen because of it is planned there
// and then (who replies, what they say, when it arrives, how the votes grow, any awards)
// and saved on this device with a time stamp. The page only shows what is "due", so replies
// trickle in while you watch and keep arriving while you're away. Nothing leaves the device.
import { load, save } from './store.js';
import { hash } from './util.js';
import { t as tr, currentLang } from './i18n.js';

const KEY = 'crosstalk';
const MIN = 60e3, HOUR = 60 * MIN;
const MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2500];
// Haters, defenders and the bee moderators only turn up in pile-ons, never as ordinary replies.
// characters kept off the page for now (Uplink people without a photo): they never speak up
const benched = new Set();
export const bench = handles => { for (const h of handles) benched.add(h); };
const ordinary = h => !!V.voices[h] && !benched.has(h) && (!V.voices[h].role || h === '@orbitbot');
const CAMEOS = ['@kickflip.kreel', '@flonkworld', '@gloop.gloop', '@orbitbot', '@low.res.witness', '@vesper'];
const STOP = new Set(('the and but for not you your yours are was were this that with have has had they them their there here ' +
  'what when where which who why how just like really very about would could should will shall from into onto than then ' +
  'been being some much many more most also only even ever still because because maybe does doesn did didnt dont cant wont ' +
  'its it\'s i\'m im ive i\'ve youre you\'re thats that\'s isnt aren wasnt over under again other another every each such ' +
  'think know thing things stuff yeah okay sure well good great nice anyone someone something everyone everything nothing ' +
  'make made getting going gonna wanna want need anything hello thanks thank please sorry ' +
  'look looks looked looking taken take takes took seen seeing best better worst week weeks today yesterday tomorrow ' +
  'honestly actually literally basically totally probably definitely deserved tired little bigger small large huge ' +
  'brilliant amazing awesome lovely beautiful gorgeous terrible awful perfect pretty quite rather always never ' +
  'people person everybody nobody somebody somewhere anywhere everywhere year years time times there\'s where\'s ' +
  'said says saying tell told asked asking feel feels felt seems seemed reckon guess mean means believe agree ' +
  'first second last next other same different whole right left wrong true real still enough').split(' '));

let V = { voices: {}, topics: [], awards: [] };   // the writing
let S = blank();                                   // your saved state
let world = null;                                  // helpers from forum.js: thread lookups
const listeners = new Set();
let lastTick = Date.now();

function blank() { return { me: null, items: [], threads: [], notes: [], piles: {}, seen: 0, seq: 0, recent: [] }; }
const persist = () => save(KEY, S);
const now = () => Date.now();
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const chance = p => Math.random() < p;
const lognorm = (mu, sd) => Math.exp(mu + sd * Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()));

export function initChatter(replies, helpers) {
  V = replies || V;
  world = helpers;
  S = Object.assign(blank(), load(KEY, {}));
  // anything that arrived while the page was closed counts as "while you were away"
  lastTick = load(KEY + 'Visit', 0) || now();
  setInterval(tick, 2500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
}

export const onChatter = fn => listeners.add(fn);
const emit = (type, detail) => { for (const fn of listeners) fn(type, detail); };

// ---------- who you are ----------
const ADJ = ['quiet', 'drifting', 'static', 'lunar', 'dusty', 'faded', 'stray', 'velvet', 'humming', 'sleepy', 'tidal', 'tiny', 'polite', 'nervous', 'glowing', 'damp'];
const NOUN = ['tern', 'krill', 'wren', 'moth', 'eel', 'newt', 'comet', 'pebble', 'signal', 'snail', 'gecko', 'heron', 'beetle', 'otter', 'kettle', 'antenna'];

export function me() {
  if (!S.me) {
    S.me = { handle: `@${pick(ADJ)}.${pick(NOUN)}${chance(.5) ? Math.floor(rnd(2, 99)) : ''}`, hue: Math.floor(rnd(0, 360)) };
    persist();
  }
  return S.me;
}
export const hasMe = () => !!S.me;

export function cleanHandle(s) {
  let h = String(s || '').toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9._]/g, '').replace(/\.{2,}/g, '.').slice(0, 22);
  if (h.length < 3) return null;
  h = '@' + h;
  if (V.voices[h] || world?.isCast(h)) h += Math.floor(rnd(2, 99));
  return h;
}

export function setMe(handle, hue) {
  const old = me().handle;
  S.me = { handle, hue };
  for (const it of S.items) if (it.by === old) it.by = handle;
  for (const t of S.threads) if (t.by === old) t.by = handle;
  persist();
  emit('me');
}
export const isMe = h => S.me && h === S.me.handle;

// ---------- reading the saved state ----------
const due = x => x.at <= now();
export const item = id => S.items.find(i => i.id === id);
export const childrenOf = key => S.items.filter(i => i.parent === key && due(i)).sort((a, b) => a.at - b.at);
export const pendingFor = threadId => S.items.filter(i => i.thread === threadId && !due(i));
export const localCount = threadId => S.items.filter(i => i.thread === threadId && due(i) && !i.gone).length;
export const myThreads = () => S.threads.slice();
export const myThread = id => S.threads.find(t => t.id === id);
export const myItems = () => S.items.filter(i => i.mine);

// A comment swept away by the moderators at the end of a pile-on.
export function removed(x) {
  const p = x?.pile && S.piles[x.pile];
  return p && p.removeAt <= now() && x.at <= p.removeAt ? p : null;
}

export function score(x) {
  if (!x.score) return 0;
  const t = Math.max(0, now() - x.at);
  return Math.round(x.score.target * (1 - Math.exp(-t / x.score.tau))) + 1;   // everyone starts on their own vote
}

export function notes() { return S.notes.filter(due).sort((a, b) => b.at - a.at); }
export const unread = () => S.notes.filter(n => due(n) && n.at > S.seen).length;
export const seenAt = () => S.seen;
export function markSeen() { S.seen = now(); persist(); emit('seen'); }

// ---------- the writing: filling in a line ----------
function wordsOf(text) {
  return (String(text).match(/[\p{L}\p{N}'’$-]+/gu) || []).map(w => w.replace(/^['’-]+|['’-]+$/g, '')).filter(Boolean);
}

// alien emoji and GIF codes (:blorp:, [gif:party]) aren't words anyone should quote back
const noStickers = text => String(text || '').replace(/\[gif:[a-z]+\]|:[a-z]+:/gi, ' ');

function bestWord(text) {
  text = noStickers(text);
  // Picking out an interesting word only works in English; in other languages the {word} lines
  // wait for a topic word (see topicHits).
  if (currentLang() !== 'en') return null;
  // Chinese and Japanese don't put spaces between words, so a run of their characters is a whole
  // phrase, not a word: leave those out, and lines that need {word} wait for a topic word instead.
  const ws = wordsOf(text).filter(w => w.length >= 4 && w.length <= 16 && !STOP.has(w.toLowerCase()) && !/^\d+$/.test(w) && !CJK.test(w));
  if (!ws.length) return null;
  // favour longer, rarer-looking words, with a little luck so it isn't always the same one
  return ws.map(w => [w, w.length + Math.random() * 4]).sort((a, b) => b[1] - a[1])[0][0];
}

function fill(line, ctx, voice) {
  if (/\{word\}/i.test(line) && !ctx.word) return null;
  let t = line.replace(/\{(you|word|them|op|n|c)\}/gi, (m, k, at, all) => {
    let v = { you: ctx.you, word: ctx.word, them: ctx.them || tr('you'), op: ctx.op || tr('the OP'), n: String(ctx.n ?? Math.floor(rnd(2, 10))), c: ctx.c || tr('Crosstalk') }[k.toLowerCase()];
    // "the Reef" starting a sentence after a full stop becomes "The Reef"
    if (k === 'them' && at > 0 && /[.!?]\s+$/.test(all.slice(0, at))) v = String(v).charAt(0).toUpperCase() + String(v).slice(1);
    return k === k.toUpperCase() ? String(v).toUpperCase() : v;
  });
  // a line that opens with your word gets a capital, unless that voice never uses them
  if (/^\{(word|them)\}/.test(line) && /[A-Z]/.test(line.replace(/^\{\w+\}/, ""))) t = t.charAt(0).toUpperCase() + t.slice(1);
  if (voice?.sign) t = `${t.toUpperCase()} ${voice.sign}`;
  return t;
}

function lineFor(handle, mood, ctx, used) {
  const v = V.voices[handle] || {};
  const order = ({ back: ['back', 'reply'], ask: ['ask', 'reply'], argue: ['argue'], bye: ['bye'], thread: ['thread', 'reply'], attack: ['attack'], defend: ['defend'], remove: ['remove'], heated: ['heated', 'argue'], gawk: ['gawk'], galaxy: ['galaxy', 'heated', 'argue'], meet: ['meet', 'galaxy', 'heated', 'argue'], dare: ['dare'], hype: ['hype', 'gawk'], warn: ['warn'], lock: ['lock'], ban: ['ban'], after: ['after'], reply: ['reply'], cheer: ['cheer', 'reply'] }[mood] || ['reply']).slice();
  // on Signal everyone is lovely: friendly cheer: lines (emoji, alien emoji, GIFs) come first
  if (ctx.kind === 'post' && ['reply', 'back', 'ask', 'thread'].includes(mood)) order.unshift('cheer');
  const recent = new Set(S.recent || []);
  for (const m of order) {
    // each written line is used once per thread, however its blanks were filled in
    const options = (v[m] || []).filter(l => !used.has(l)).map(l => [l, fill(l, ctx, v)]).filter(([, t]) => t && !used.has(t));
    if (!options.length) continue;
    // and lines you've seen lately, anywhere, wait their turn while there are fresh ones
    const fresh = options.filter(([raw]) => !recent.has(raw));
    const [raw, text] = pick(fresh.length ? fresh : options);
    used.add(raw);
    S.recent = [...(S.recent || []).filter(l => l !== raw), raw].slice(-700);
    return text;
  }
  return null;
}

// A topic word is "goal*" (any word starting goal), "tide" (just that word), or, in a translation,
// several choices split by | ("足球|球迷", "bóng đá|cầu thủ"). Choices in Chinese or Japanese
// characters, or with a space in them, are looked for anywhere in the text.
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
function topicHits(text) {
  text = noStickers(text);
  const ws = wordsOf(text);
  const low = String(text).toLowerCase();
  const hits = [];
  for (const t of V.topics) {
    const pats = t.words.flatMap(p => String(p).split('|')).map(p => p.trim().toLowerCase()).filter(Boolean);
    let word = null;
    for (const p of pats) {
      if (CJK.test(p) || p.includes(' ')) { const q = p.replace(/\*$/, ''); if (low.includes(q)) { word = String(text).substr(low.indexOf(q), q.length); break; } }
    }
    if (!word) for (const w of ws) {
      const lw = w.toLowerCase();
      if (pats.some(p => p.endsWith('*') ? lw.startsWith(p.slice(0, -1)) && lw.length > 2 : lw === p)) { word = w; break; }
    }
    if (word) hits.push({ topic: t, word });
  }
  return hits;
}

// ---------- planning what happens after you post ----------
function newId() { S.seq += 1; return `u${Date.now().toString(36)}${S.seq.toString(36)}`; }

function addItem(x) { S.items.push(x); return x; }
function addNote(n) { S.notes.push({ id: newId(), ...n }); }

// Every character comment carries what it's answering and who to address, so a later reply can carry on the argument.
function charReply({ thread, parent, by, text, at, to, mood }) {
  return addItem({ id: newId(), thread, parent, by, text, at, to, mood,
    score: { target: Math.max(1, Math.round(lognorm(1.6, 1.1))), tau: rnd(20, 120) * MIN } });
}

function threadInfo(threadId) {
  const t = world.thread(threadId);
  const local = S.items.filter(i => i.thread === threadId && !i.mine).map(i => i.by);
  // Uplink's corporate people (role: uplink) only speak up on Uplink
  const ok = t?.kind === 'work' ? h => ordinary(h) || (V.voices[h]?.role === 'uplink' && !benched.has(h)) : ordinary;
  const people = [...new Set([...(t?.people || []), ...local])].filter(ok);
  return { op: t?.by, c: t?.c, kind: t?.kind || 'forum', guests: (t?.guests || []).filter(ok), people, regulars: (t?.regulars || world.regulars(t?.c) || []).filter(ok) };
}

function usedLines(threadId) { return new Set(S.items.filter(i => i.thread === threadId).map(i => i.text)); }

// a gap that stretches out: a few seconds, then minutes, then hours
function gapAfter(i) {
  return [rnd(6, 22) * 1e3, rnd(35, 160) * 1e3, rnd(3, 18) * MIN, rnd(20, 170) * MIN, rnd(3, 20) * HOUR][Math.min(i, 4)];
}

function rivalFor(handle, people) {
  let r = V.voices[handle]?.rival;
  if (benched.has(r)) r = null;
  if (r && V.voices[r] && chance(.7)) return r;
  const others = people.filter(p => p !== handle && V.voices[p]?.argue);
  return others.length ? pick(others) : (r && V.voices[r] ? r : null);
}

// What characters call each other: "Quorra", "Fennimore", "the Dust". A voice can set its own with call:.
function callName(h) {
  if (V.voices[h]?.call) return V.voices[h].call;
  const name = world.name?.(h);
  if (!name || name === 'unknown' || name === h) return h;
  if (/ and /.test(name)) return name;
  const w = name.split(/\s+/).filter(x => !/^(Dr|The|Mr|Mrs|Ms)$/.test(x));
  return w[0] || h;
}

// Two characters going at it underneath your comment.
function planArgument(first, info, used) {
  const b = rivalFor(first.by, info.people);
  if (!b || !V.voices[b]?.argue) return 0;
  let at = first.at + rnd(1.5, 25) * MIN;
  let a = first, attacker = b, rounds = 0;
  while (rounds < 4) {
    const text = lineFor(attacker, 'argue', { them: callName(a.by), op: info.op, c: info.c, you: me().handle }, used);
    if (!text) break;
    used.add(text);
    const r = charReply({ thread: first.thread, parent: a.id, by: attacker, text, at, to: a.by, mood: 'argue' });
    rounds++;
    if (rounds === 2) addNote({ at, kind: 'argue', thread: first.thread, item: r.id, by: attacker, other: a.by });
    if (!chance([0.65, 0.45, 0.25][rounds - 1] ?? 0)) break;
    [a, attacker] = [r, a.by];
    at += rnd(2, 40) * MIN;
  }
  return rounds;
}

// Votes and likes on something you wrote.
function planVotes(x, boost, isThread) {
  const ratio = !isThread && chance(.07);
  let target = isThread ? lognorm(4, 1) : lognorm(2.5, 1.15) * boost;
  if (ratio) target = -rnd(4, 40);
  x.score = { target: Math.round(target), tau: rnd(15, 90) * MIN * (isThread ? 2 : 1) };
  // milestones: the moment the score passes each one
  for (const m of MILESTONES) {
    if (m >= target * 0.97) break;
    const t = -x.score.tau * Math.log(1 - (m - 1) / target);
    addNote({ at: x.at + t, kind: 'votes', thread: x.thread || x.id, item: x.id, n: m, isThread });
  }
  if (ratio) addNote({ at: x.at + rnd(8, 30) * MIN, kind: 'ratio', thread: x.thread, item: x.id });
}

function planLikes(x, info, boost) {
  const pool = [...new Set([...info.people, ...info.regulars])].filter(h => h !== x.parentBy);
  const n = Math.min(pool.length, Math.floor(rnd(0, 2.6 * boost)));
  const likers = [];
  for (let i = 0; i < n; i++) {
    const h = pick(pool.filter(p => !likers.includes(p)));
    if (!h) break;
    likers.push(h);
    addNote({ at: x.at + rnd(1, 300) * MIN, kind: 'like', thread: x.thread || x.id, item: x.id, by: h });
  }
}

function planAward(x, info) {
  if (!chance(.11) || !V.awards.length) return;
  const here = V.awards.filter(a => info.people.includes(a.by) || info.regulars.includes(a.by));
  const a = pick(here.length && chance(.7) ? here : V.awards);
  const at = x.at + rnd(20, 360) * MIN;
  x.award = { name: a.name, by: a.by, note: a.note, at };
  addNote({ at, kind: 'award', thread: x.thread || x.id, item: x.id, by: a.by, award: a.name });
}

// A pile-on: haters arrive, someone sticks up for you because you're human, and it all kicks off.
// It heats up in stages: an argument, then a heated one, then it goes intergalactic (home worlds,
// cousins, a whole reef), then they arrange to meet in a car park and settle it in person. A
// moderator bot warns everyone partway through and is ignored. At the end the moderator bots lock
// the thread, hand out bans and remove the lot. Hours later one of them posts what happened at the
// car park. In Crosstalk this runs to forty-odd comments; elsewhere it's a shorter version.
function planPileOn(mine, ctx, used, start, kind) {
  const big = kind === 'forum';
  const role = r => Object.keys(V.voices).filter(h => V.voices[h].role === r);
  const shuffle = a => a.sort(() => Math.random() - .5);
  const haters = shuffle(role('hater')).slice(0, big || chance(.5) ? 4 : 3);
  const defenders = shuffle(role('defender'));
  const mods = shuffle(role('moderator'));
  if (haters.length < 2 || !defenders.length || !mods.length) return;
  const mod = i => mods[i % mods.length];
  const allyOf = h => role('ally').find(a => V.voices[a].ally === h);
  const pileId = newId();
  const fight = [];
  const note = (n) => addNote({ thread: mine.thread, ...n });
  const say = (by, mood, parent, at, heat = 0, extra = {}) => {
    const them = parent.mine ? undefined : callName(parent.by);
    const text = lineFor(by, mood, { ...ctx, them, ...extra }, used);
    if (!text) return null;
    let t = text;
    // really heated: some of them lose control of the caps key
    if (heat >= 3 && ['hater', 'ally'].includes(V.voices[by]?.role) && chance(.3) && t === t.toLowerCase()) t = t.toUpperCase();
    used.add(t);
    const r = charReply({ thread: mine.thread, parent: parent.id, by, text: t, at, to: parent.by, mood });
    r.pile = pileId;
    if (heat) r.heat = heat;
    fight.push(r);
    return r;
  };
  let at = start;
  // the haters arrive, some piling onto each other
  const hits = [];
  haters.forEach((h, i) => {
    if (i) at += rnd(15, 70) * 1e3;
    const onto = i >= 2 && chance(.4) ? pick(hits) : mine;
    const r = say(h, 'attack', onto, at);
    if (r) { hits.push(r); note({ at, kind: 'reply', item: r.id, by: h, text: r.text }); }
  });
  if (!hits.length) return;
  // someone steps in, answering the worst of it
  at += rnd(40, 120) * 1e3;
  const side = [defenders[0]];
  const d = say(defenders[0], 'defend', chance(.5) ? mine : hits.at(-1), at);
  if (d) note({ at, kind: 'defend', item: d.id, by: defenders[0] });

  // and it all kicks off
  const team = { hate: [...haters], help: side };
  let last = d || hits.at(-1);
  const rounds = big ? Math.floor(rnd(34, 44)) : Math.floor(rnd(9, 13));
  // where each stage starts, as a round number
  const S1 = Math.round(rounds * (big ? .12 : .25)), S2 = Math.round(rounds * (big ? .3 : .45)),
    GAL = Math.round(rounds * (big ? .45 : .5)), MEET = Math.round(rounds * (big ? .68 : .72));
  const WARN = big ? Math.round(rounds * .4) : -1;
  const onlookers = shuffle(Object.keys(V.voices).filter(h => V.voices[h].gawk && !V.voices[h].role));
  const hypers = shuffle(Object.keys(V.voices).filter(h => V.voices[h].hype && !V.voices[h].role));
  const allies = shuffle([...haters, ...defenders].map(h => [allyOf(h), h]).filter(([a]) => a));
  const sideOf = h => team.help.includes(h) ? 'help' : 'hate';
  const aside = (g, mood, a) => {   // an onlooker or the newswire chips in; part of the fight, so it goes too
    const text = lineFor(g, mood, ctx, used);
    if (!text) return;
    used.add(text);
    const r = charReply({ thread: mine.thread, parent: chance(.4) ? mine.id : last.id, by: g, text, at: a, to: last.by, mood });
    r.pile = pileId; fight.push(r);
  };
  for (let k = 0; k < rounds; k++) {
    at += (big ? rnd(12, 55) : rnd(20, 80)) * 1e3;
    const stage = k < S1 ? 'argue' : k < GAL ? 'heated' : k < MEET ? 'galaxy' : 'meet';
    const heat = k < S1 ? 0 : k < S2 ? 1 : k < MEET ? 2 : 3;
    // halfway through the heated bit, the other defender piles in
    if (k === S2 && defenders[1] && (big || chance(.5))) {
      side.push(defenders[1]);
      const r = say(defenders[1], 'defend', pick(hits), at, heat);
      if (r) { last = r; note({ at, kind: 'defend', item: r.id, by: defenders[1] }); }
      continue;
    }
    // a moderator bot asks everyone to calm down. Nobody does.
    if (k === WARN) {
      const text = lineFor(mod(1), 'warn', ctx, used);
      if (text) { used.add(text); last = charReply({ thread: mine.thread, parent: last.id, by: mod(1), text, at, to: last.by, mood: 'warn' }); }
      continue;
    }
    // it goes intergalactic: the news picks it up and everyone's relatives set off
    if (k === GAL) {
      if (V.voices['@sector9.newswire']) aside('@sector9.newswire', 'hype', at);
      note({ at, kind: 'galaxy', item: last.id, n: Math.floor(rnd(4, 40)) });
      continue;
    }
    // someone throws down the challenge: meet in person and settle it
    if (k === MEET) {
      const by = team.hate.filter(h => h !== last.by).sort(() => Math.random() - .5).find(h => V.voices[h].dare);
      const foe = fight.filter(f => sideOf(f.by) === 'help' && !['gawk', 'hype', 'warn'].includes(f.mood)).at(-1);
      const r = by && foe && say(by, 'dare', foe, at, heat);
      if (r) last = r;
      note({ at, kind: 'meet', item: last.id });
      if (r) continue;
    }
    if (k > GAL && k !== MEET && k < MEET + 3 && allies.length && (big ? (k - GAL) % 3 === 1 : k === GAL + 1)) {
      const [a, friend] = allies.shift();
      team[sideOf(friend)].push(a);
      const target = fight.filter(f => f.by !== friend && sideOf(f.by) !== sideOf(friend) && !['gawk', 'hype'].includes(f.mood)).at(-1) || last;
      const r = say(a, 'galaxy', target, at, heat);
      if (r) last = r;
      continue;
    }
    // now and then someone from the neighbourhood wanders in to watch, or to sell chairs
    if (big && stage !== 'meet' && onlookers.length && (k === 3 || k === S2 + 3)) { aside(onlookers.shift(), 'gawk', at); continue; }
    if (stage === 'meet' && hypers.length && (big ? (k - MEET) % 3 === 1 : k === MEET + 1)) {
      aside(hypers.shift(), 'hype', at);
      if (big && hypers.length && chance(.35)) aside(hypers.shift(), 'hype', at + rnd(3, 15) * 1e3);
      continue;
    }
    // each side answers the other, and sometimes a side turns on itself
    const lastSide = sideOf(last.by);
    const other = lastSide === 'help' ? 'hate' : 'help';
    const pool = (chance(.2) ? team[lastSide] : team[other]).filter(h => h !== last.by);
    // whoever has said least gets the next go, more or less, so everyone stays in it
    const spoke = h => fight.filter(f => f.by === h).length + Math.random() * 2.5;
    const by = (pool.length ? pool : team[other]).slice().sort((a, b) => spoke(a) - spoke(b))[0];
    let target = ['gawk', 'hype', 'warn'].includes(last.mood) || chance(.25) ? fight.filter(f => sideOf(f.by) !== sideOf(by) && !['gawk', 'hype'].includes(f.mood)).at(-1) : last;
    if (!target || target.by === by) target = fight.filter(f => f.by !== by && !['gawk', 'hype'].includes(f.mood)).at(-1);
    if (!target) continue;
    const r = say(by, stage, target, at, heat);
    if (r) last = r;
    if (k === 2) note({ at, kind: 'argue', item: r?.id || last.id, by, other: target.by });
    if (big && k === S2 + 2) note({ at, kind: 'heated', item: r?.id || last.id, n: fight.length });
  }

  // the moderator bots arrive: lock it, ban people, sweep it all away
  at += (big ? rnd(40, 110) : rnd(60, 180)) * 1e3;
  const lock = lineFor(mod(2), 'lock', ctx, used);
  if (lock) { used.add(lock); charReply({ thread: mine.thread, parent: mine.id, by: mod(2), text: lock, at, to: mine.by, mood: 'lock' }); }
  const banned = shuffle([...team.hate, ...(chance(.5) ? [] : team.help.filter(h => V.voices[h].role === 'ally'))]).slice(0, big ? 4 : 2);
  for (const h of banned) {
    at += rnd(4, 20) * 1e3;
    const text = lineFor(mod(3), 'ban', { ...ctx, them: callName(h) }, used);
    if (text) { used.add(text); charReply({ thread: mine.thread, parent: mine.id, by: mod(3), text, at, to: h, mood: 'ban' }); }
  }
  at += rnd(10, 40) * 1e3;
  const n = fight.length;
  const text = lineFor(mod(0), 'remove', { ...ctx, n }, used);
  const m = charReply({ thread: mine.thread, parent: mine.id, by: mod(0), text, at, to: mine.by, mood: 'remove' });
  m.removes = fight.map(x => x.id);
  S.piles[pileId] = { removeAt: at, by: mod(0), members: [...team.hate, ...team.help] };
  note({ at, kind: 'mod', item: m.id, by: mod(0), n });
  // hours later: what happened at the car park
  const by = pick(mods.filter(x => V.voices[x].after) || mods);
  const after = by && lineFor(by, 'after', ctx, used);
  if (after) {
    used.add(after);
    const t = at + rnd(2, 9) * HOUR;
    const a = charReply({ thread: mine.thread, parent: m.id, by, text: after, at: t, to: mine.by, mood: 'after' });
    note({ at: t, kind: 'after', item: a.id, by, text: after });
  }
}

// Who answers a comment of yours, and what they say.
function planResponses(mine, { parentItem, parentBase, rootish }) {
  const info = threadInfo(mine.thread);
  const used = usedLines(mine.thread);
  const question = /\?\s*$|\?\s/.test(mine.text);
  const hits = topicHits(mine.text);
  const word = bestWord(mine.text);
  const ctx = { you: me().handle, word, op: info.op, c: info.c, kind: info.kind };
  const chosen = [];   // { by, text, mood }
  const taken = new Set();
  const add = (by, text, mood) => { if (by && text && !taken.has(by) && !isMe(by)) { taken.add(by); used.add(text); chosen.push({ by, text, mood }); } };

  // Answering a hater or a defender mid-fight: they come back at you (if the moderators haven't got there first).
  const addressed = parentItem && !parentItem.mine ? parentItem.by : parentBase?.by;
  const pile = parentItem?.pile && S.piles[parentItem.pile];
  if (pile) {
    let at = mine.at + rnd(12, 40) * 1e3;
    const allies = pile.members.filter(h => h !== addressed && V.voices[h]?.role === V.voices[addressed]?.role);
    for (const [h, mood] of [[addressed, 'back'], chance(.5) && allies.length ? [pick(allies), 'attack'] : null].filter(Boolean)) {
      if (at >= pile.removeAt) break;
      const text = lineFor(h, mood, ctx, used);
      if (!text) continue;
      used.add(text);
      const r = charReply({ thread: mine.thread, parent: mine.id, by: h, text, at, to: mine.by, mood });
      r.pile = parentItem.pile;
      addNote({ at, kind: 'reply', thread: mine.thread, item: r.id, by: h, text });
      at += rnd(30, 120) * 1e3;
    }
    mine.parentBy = addressed;
    planVotes(mine, 1.3, false);
    return;
  }

  // 1. the one you answered
  if (addressed && V.voices[addressed]) {
    // how many times have you two gone back and forth already?
    let rounds = 0;
    for (let p = parentItem; p; p = item(p.parent)) if (p.by === addressed) rounds++; else if (!p.mine) break;
    const p = parentItem ? 0.93 * Math.pow(0.82, rounds) : 0.96;
    if (rounds >= 3 && chance(.4) && V.voices[addressed].bye) add(addressed, lineFor(addressed, 'bye', ctx, used), 'bye');
    else if (chance(p)) add(addressed, lineFor(addressed, parentItem ? 'back' : (question ? 'ask' : 'reply'), ctx, used), 'back');
  }
  // 1b. anyone who always turns up in a place (Kreel, at the market)
  for (const g of info.guests || []) if (chance(.85)) add(g, lineFor(g, question ? 'ask' : 'reply', ctx, used), 'reply');
  // 2. topics your comment touched on
  const friendly = info.kind === 'post';   // Signal: warm, emoji-heavy, and lots of it
  for (const h of hits.sort(() => Math.random() - .5).slice(0, friendly ? (chance(.3) ? 1 : 0) : chance(.35) ? 2 : 1)) {
    const options = h.topic.lines.filter(l => !taken.has(l.by) && !isMe(l.by));
    const l = options.length && pick(options);
    if (l) add(l.by, fill(l.text, { ...ctx, word: h.word }, V.voices[l.by]), 'topic');
  }
  // 3. the person who started the thread
  if (info.op && V.voices[info.op] && chance(rootish ? .6 : .35)) add(info.op, lineFor(info.op, question ? 'ask' : 'reply', ctx, used), 'reply');
  // 4. others in the thread or community
  const crowd = [...info.people, ...info.regulars].filter(h => !taken.has(h));
  for (const pr of friendly ? [.97, .85, .7, .55, .4] : [.9, .55, .3]) {
    if (!crowd.length || chosen.length >= (friendly ? 6 : 4) || (chosen.length >= 2 && !chance(pr))) break;
    const h = crowd.splice(Math.floor(Math.random() * crowd.length), 1)[0];
    add(h, lineFor(h, question ? 'ask' : 'reply', ctx, used), 'reply');
  }
  // 5. someone wandering past
  if (chance(.14) && chosen.length < 4) { const h = pick(CAMEOS); add(h, lineFor(h, 'reply', ctx, used), 'cameo'); }
  // nobody at all? someone always turns up eventually
  if (!chosen.length) {
    const h = pick(crowd.length ? crowd : Object.keys(V.voices).filter(ordinary));
    add(h, lineFor(h, 'reply', ctx, used), 'reply');
  }

  let at = mine.at;
  let argued = 0;
  chosen.forEach((c, i) => {
    at += gapAfter(i);
    const r = charReply({ thread: mine.thread, parent: mine.id, by: c.by, text: c.text, at, to: mine.by, mood: c.mood });
    addNote({ at, kind: 'reply', thread: mine.thread, item: r.id, by: c.by, text: c.text });
    if (c.mood !== 'bye' && c.mood !== 'cameo' && argued < 1 && chance(friendly ? .08 : .32)) argued += planArgument(r, info, used) ? 1 : 0;
  });
  // Sometimes the haters find you. Always on your very first comment.
  const firstEver = S.items.filter(i => i.mine).length === 1;
  if ((firstEver && !friendly) || chance(info.kind === 'forum' ? .55 : friendly ? .12 : .35)) planPileOn(mine, { ...ctx }, used, mine.at + rnd(25, 50) * 1e3, info.kind);
  const boost = 1 + hits.length * 0.4 + Math.min(mine.text.length / 240, 0.8);
  mine.parentBy = addressed;
  planVotes(mine, boost, false);
  planLikes(mine, info, boost);
  planAward(mine, info);
}

// ---------- things you do ----------
export function postComment({ threadId, parentKey, text }) {
  text = String(text || '').trim().slice(0, 600);
  if (!text) return null;
  const parentItem = item(parentKey);
  const parentBase = parentItem ? null : world.baseComment(parentKey);
  const mine = addItem({ id: newId(), thread: threadId, parent: parentKey, by: me().handle, text, at: now(), mine: true });
  planResponses(mine, { parentItem, parentBase, rootish: parentKey === threadId });
  persist();
  return mine;
}

export function postThread({ c, title, body }) {
  title = String(title || '').trim().slice(0, 140);
  body = String(body || '').trim().slice(0, 2000);
  if (!title) return null;
  const t = { id: newId(), c, title, body, by: me().handle, at: now() };
  S.threads.push(t);
  const info = threadInfo(t.id);
  const used = new Set();
  const text = `${title} ${body}`;
  const word = bestWord(text);
  const ctx = { you: me().handle, word, op: t.by, c };
  const hits = topicHits(text);
  // Orbitbot checks in first, then the community wanders over in its own time.
  const bot = lineFor('@orbitbot', 'thread', ctx, used);
  const first = [];
  if (bot) first.push(charReply({ thread: t.id, parent: t.id, by: '@orbitbot', text: bot, at: t.at + rnd(4, 9) * 1e3, to: t.by, mood: 'reply' }));
  const who = [];
  for (const h of hits) { const l = pick(h.topic.lines); if (l && !who.some(w => w.by === l.by)) who.push({ by: l.by, text: fill(l.text, { ...ctx, word: h.word }, V.voices[l.by]) }); }
  const crowd = info.regulars.filter(h => h !== '@orbitbot').sort(() => Math.random() - .5);
  const want = Math.floor(rnd(3, 7));
  for (const h of crowd) { if (who.length >= want) break; if (!who.some(w => w.by === h)) who.push({ by: h }); }
  while (who.length < want) { const h = pick(Object.keys(V.voices).filter(ordinary)); if (!who.some(w => w.by === h) && h !== '@orbitbot') who.push({ by: h }); }
  let at = t.at + 4e3;
  who.forEach((w, i) => {
    at += gapAfter(i);
    const line = w.text && !used.has(w.text) ? w.text : lineFor(w.by, /\?/.test(text) ? 'ask' : 'reply', ctx, used);
    if (!line) return;
    used.add(line);
    const r = charReply({ thread: t.id, parent: t.id, by: w.by, text: line, at, to: t.by, mood: 'reply' });
    addNote({ at, kind: 'reply', thread: t.id, item: r.id, by: w.by, text: line, onThread: true });
    first.push(r);
  });
  const fighters = first.filter(r => r.by !== '@orbitbot');
  if (fighters.length && chance(.6)) planArgument(pick(fighters), { ...threadInfo(t.id), op: t.by }, used);
  planVotes(t, 1, true);
  persist();
  return t;
}

export function withdraw(id) {
  const x = item(id);
  if (!x || !x.mine) return;
  x.gone = true;
  x.text = '';
  // anything not yet arrived because of it never happens
  const doomed = new Set([id]);
  let grew = true;
  while (grew) { grew = false; for (const i of S.items) if (!doomed.has(i.id) && doomed.has(i.parent) && !due(i)) { doomed.add(i.id); grew = true; } }
  doomed.delete(id);
  S.items = S.items.filter(i => !doomed.has(i.id));
  S.notes = S.notes.filter(n => due(n) || (n.item !== id && !doomed.has(n.item)));
  x.score = x.score ? { target: Math.min(x.score.target, score(x)), tau: x.score.tau } : x.score;
  persist();
}

export function forgetAll() { S = blank(); persist(); emit('reset'); }

// ---------- the clock ----------
function tick() {
  const t = now();
  const arrived = S.items.filter(i => i.at > lastTick && i.at <= t);
  const fresh = S.notes.filter(n => n.at > lastTick && n.at <= t);
  const away = t - lastTick > 60e3;
  lastTick = t;
  save(KEY + 'Visit', t);
  if (arrived.length || fresh.length) emit('arrive', { items: arrived, notes: fresh, away });
  emit('tick');
}

export function startClock() { tick(); }
export const handleHue = h => isMe(h) ? S.me.hue : hash(h) % 360;
