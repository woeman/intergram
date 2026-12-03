// Themes are defined in data/themes.json: a few colours plus a logo.
import { load, save } from './store.js';
import { translateData } from './i18n.js';

let themes = [];

export async function initThemes() {
  const res = await fetch('data/themes.json');
  const data = await translateData('themes.json', await res.json());
  themes = data.themes;
  const saved = load('theme', data.default);
  applyTheme(themes.some(t => t.id === saved) ? saved : data.default);
  return themes;
}

// A marbled, oil-on-water swirl painted from the theme's colours: stripes of colour
// pushed around by noise. Drawn once per theme as an SVG, so it costs nothing per frame.
function marble(c) {
  const stops = [c.accent, c.psy1, c.psy2, c.accent2, c.psy3, c.accent];
  const grad = stops.map((col, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${col}"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900">
<defs><linearGradient id="s" x1="0" y1="0" x2=".16" y2=".1" spreadMethod="reflect">${grad}</linearGradient>
<filter id="m" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".0035 .006" numOctaves="3" seed="11"/>
<feDisplacementMap in="SourceGraphic" scale="260" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
<rect x="-150" y="-150" width="1200" height="1200" fill="url(#s)" filter="url(#m)"/></svg>`;
  return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
}

export function applyTheme(id) {
  const theme = themes.find(t => t.id === id) || themes[0];
  const root = document.documentElement;
  for (const [name, value] of Object.entries(theme.colors)) root.style.setProperty('--' + name, value);
  root.style.setProperty('--marble', marble(theme.colors));
  root.dataset.theme = theme.id;
  for (const img of document.querySelectorAll('.brand-logo')) img.src = theme.logo;
  document.querySelector('link[rel="icon"]').href = theme.logo;
  document.querySelector('meta[name="theme-color"]').content = theme.colors.bg;
  save('theme', theme.id);
  return theme;
}

export function currentTheme() {
  return document.documentElement.dataset.theme;
}
