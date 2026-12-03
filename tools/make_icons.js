// Draws the app icons (PNG) from the Tidal Compact emblem.
// Run once after changing the emblem: node tools/make_icons.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const emblem = fs.readFileSync(path.join(root, 'assets/logos/tidal.svg'), 'utf8');

// size: pixels. scale: how much of the square the emblem fills.
const icons = [
  { file: 'icon-192.png', size: 192, scale: 0.78 },
  { file: 'icon-512.png', size: 512, scale: 0.78 },
  { file: 'maskable-512.png', size: 512, scale: 0.56 },   // stays inside the safe circle when a phone crops it
  { file: 'apple-touch-icon.png', size: 180, scale: 0.72 },
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const ic of icons) {
    const s = ic.size;
    await page.setViewportSize({ width: s, height: s });
    await page.setContent(`<!doctype html><style>
      html,body{margin:0;width:${s}px;height:${s}px;overflow:hidden}
      body{background:radial-gradient(circle at 50% 46%, #2c4a41 0%, #1d302b 45%, #14231f 80%);
        display:grid;place-items:center}
      svg{width:${s * ic.scale}px;height:${s * ic.scale}px}
    </style><body>${emblem}</body>`);
    await page.screenshot({ path: path.join(root, 'assets/icons', ic.file), omitBackground: false });
  }
  await browser.close();
})();
