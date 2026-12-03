// Small helpers shared by the feeds.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

// 2412 -> "2.4k" (or the visitor's language's way of shortening numbers)
export { fmtCount, ageWords, ageShort } from './i18n.js';

// "4h", "2d", "1w" -> minutes, for sorting by newest
export function ageMinutes(age) {
  const m = String(age).match(/^(\d+)\s*([mhdwy])/);
  if (!m) return 0;
  return Number(m[1]) * { m: 1, h: 60, d: 1440, w: 10080, y: 525600 }[m[2]];
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
