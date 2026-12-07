// Remembers what this device has already scrolled past, feed by feed, so each feed can show
// things you haven't seen first (in a fresh random order) and only bring back old ones once
// everything has been seen, longest-ago first. It's all kept in localStorage; nothing leaves the device.
//
//   const signal = tracker('signal');
//   signal.order(posts)      unseen first, shuffled; then seen ones, longest ago first (loosely)
//   signal.deal(id)          this visit has put it on the page (it goes to the back of the next order)
//   signal.mark(id)          it has actually been on screen
//   watch(el, 'signal', id)  mark it once at least half of it has been on screen
//   watchIn(root)            watch every [data-seen="feed|id"] inside root
import { load, save } from './store.js';

const CAP = 2000;            // remembered per feed; the oldest are forgotten past this
const trackers = {};

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function tracker(name, key = 'seen:' + name) {
  if (trackers[name]) return trackers[name];
  const list = (load(key, []) || []).filter(id => typeof id === 'string').slice(0, CAP);   // most recent first
  const set = new Set(list);
  const dealt = new Map();   // put on the page this visit, in order
  let timer = null;
  const flush = () => { clearTimeout(timer); timer = null; save(key, list); };

  const t = {
    name,
    has: id => set.has(id),
    count: () => list.length,
    deal(id) { dealt.delete(id); dealt.set(id, dealt.size); },
    mark(id) {
      if (!id || list[0] === id) return;
      if (set.has(id)) list.splice(list.indexOf(id), 1); else set.add(id);
      list.unshift(id);
      if (list.length > CAP) for (const x of list.splice(CAP)) set.delete(x);
      if (!timer) timer = setTimeout(flush, 1000);
    },
    order(items, idOf = x => x.id) {
      const rank = new Map(list.map((id, i) => [id, i]));   // 0 = seen most recently
      const fresh = [], old = [], again = [];
      for (const x of items) {
        const id = idOf(x);
        if (dealt.has(id)) again.push(x);
        else if (rank.has(id)) old.push(x);
        else fresh.push(x);
      }
      // seen ones come back longest-ago first, with a little jitter so they don't return in the same order
      const span = Math.max(4, old.length * 0.3);
      const back = old.map(x => ({ x, k: -rank.get(idOf(x)) + Math.random() * span })).sort((a, b) => a.k - b.k).map(o => o.x);
      // anything already put on the page this visit goes last, earliest first
      again.sort((a, b) => dealt.get(idOf(a)) - dealt.get(idOf(b)));
      return [...shuffle(fresh), ...back, ...again];
    },
    flush,
  };
  trackers[name] = t;
  return t;
}

// save straight away when the page is closed or hidden
const flushAll = () => { for (const t of Object.values(trackers)) t.flush(); };
addEventListener('pagehide', flushAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushAll(); });

// ---------- noticing what's actually on screen ----------
let io = null;
function observer() {
  if (io || !('IntersectionObserver' in window)) return io;
  io = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      // half of it on screen, or (for something taller than the screen) it fills a good part of it
      const need = Math.min(e.boundingClientRect.height * 0.5, innerHeight * 0.4);
      if (e.intersectionRect.height < need) continue;
      const [feed, ...rest] = (e.target.dataset.seen || '').split('|');
      if (feed && rest.length) tracker(feed).mark(rest.join('|'));
      io.unobserve(e.target);
    }
  }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20) });
  return io;
}

export function watch(el, feed, id) {
  if (!el || !id) return el;
  el.dataset.seen = `${feed}|${id}`;
  el.dataset.seenW = '1';
  observer()?.observe(el);
  return el;
}

export function watchIn(root) {
  const o = observer();
  if (!o || !root) return;
  for (const el of root.querySelectorAll('[data-seen]:not([data-seen-w])')) { el.dataset.seenW = '1'; o.observe(el); }
}
