// Draws the one-colour app icon (monochrome-512.png) from assets/icons/icon-mono.svg,
// used by phones that theme their icons. Run after changing the SVG: node tools/make_icons.js
// The coloured icons come from the painted picture: python3 tools/make_icons.py
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'assets/icons');
const mono = fs.readFileSync(path.join(dir, 'icon-mono.svg'), 'utf8');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const s = 512;
  await page.setViewportSize({ width: s, height: s });
  await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}
    svg{display:block;width:${s}px;height:${s}px}</style>${mono}`);
  await page.screenshot({ path: path.join(dir, 'monochrome-512.png'), omitBackground: true });
  await browser.close();
})();
