// Settings and likes saved on this device. Every read and write is wrapped,
// because private browsing can block storage and the app must still work.
const KEY = 'intergram:';

export function load(name, fallback) {
  try {
    const raw = localStorage.getItem(KEY + name);
    return raw === null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}

export function save(name, value) {
  try { localStorage.setItem(KEY + name, JSON.stringify(value)); } catch { /* storage blocked: ignore */ }
}
