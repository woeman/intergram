// Draws the app icons (PNG) from assets/icons/icon.svg and icon-mono.svg.
// Run after changing either SVG: node tools/make_icons.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'assets/icons');
const colour = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
const mono = fs.readFileSync(path.join(dir, 'icon-mono.svg'), 'utf8');

const icons = [
  { file: 'icon-192.png', size: 192, svg: colour },
  { file: 'icon-512.png', size: 512, svg: colour },
  { file: 'maskable-512.png', size: 512, svg: colour },      // the art keeps its key parts inside the safe circle
  { file: 'apple-touch-icon.png', size: 180, svg: colour },
  { file: 'monochrome-512.png', size: 512, svg: mono, clear: true }, // for phones that theme their icons
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const ic of icons) {
    const s = ic.size;
    await page.setViewportSize({ width: s, height: s });
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}
      svg{display:block;width:${s}px;height:${s}px}</style>${ic.svg}`);
    await page.screenshot({ path: path.join(dir, ic.file), omitBackground: !!ic.clear });
  }
  await browser.close();
})();
