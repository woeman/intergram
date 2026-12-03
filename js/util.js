// Small helpers shared by the feeds.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function hash(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

// 2412 -> "2.4k"
export function fmtCount(n) {
  const a = Math.abs(n);
  if (a >= 10000) return Math.round(n / 1000) + 'k';
  if (a >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(n);
}

// "4h", "2d", "1w" -> minutes, for sorting by newest
export function ageMinutes(age) {
  const m = String(age).match(/^(\d+)\s*([mhdwy])/);
  if (!m) return 0;
  return Number(m[1]) * { m: 1, h: 60, d: 1440, w: 10080, y: 525600 }[m[2]];
}

export function ageWords(age) {
  const m = String(age).match(/^(\d+)\s*([mhdwy])/);
  if (!m) return age;
  const n = Number(m[1]);
  const unit = { m: 'minute', h: 'hour', d: 'day', w: 'week', y: 'year' }[m[2]];
  return `${n} ${unit}${n === 1 ? '' : 's'} ago`;
}

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
