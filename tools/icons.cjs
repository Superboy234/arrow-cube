const { chromium } = require('playwright'); const fs = require('fs');
(async () => { const b = await chromium.launch(); const svg = fs.readFileSync('public/icon.svg', 'utf8');
for (const s of [180, 192, 512]) { const p = await b.newPage({ viewport: { width: s, height: s } }); await p.setContent(`<style>*{margin:0}svg{width:${s}px;display:block}</style>${svg}`); await p.screenshot({ path: `public/icon-${s}.png` }); } await b.close(); })();
