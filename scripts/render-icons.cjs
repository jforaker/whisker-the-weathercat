const { chromium } = require('playwright');
const fs = require('fs');
const [svgPath, outDir] = process.argv.slice(2);
// Usage: node scripts/render-icons.cjs scripts/icon.svg public/icons  (uses Playwright + Chromium)
const svg = fs.readFileSync(svgPath, 'utf8');
(async () => {
  const b = await chromium.launch();
  for (const [name, size] of [['icon-192', 192], ['icon-512', 512], ['icon-maskable-512', 512], ['apple-touch-icon', 180]]) {
    const p = await b.newPage({ viewport: { width: size, height: size } });
    await p.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    await p.screenshot({ path: `${outDir}/${name}.png` });
    await p.close();
  }
  await b.close();
})();
