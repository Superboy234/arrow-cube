// 產生對照圖：node tools/look.cjs <輸出目錄> <腳本檔>；腳本內容是在頁面裡執行、回傳 dataURL 的函式本體。
const { chromium } = require('playwright'), fs = require('fs');
const [out, ...files] = process.argv.slice(2), URL = process.env.URL || 'http://127.0.0.1:5322/tools/look.html';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const one = async f => {
    const p = await b.newPage({ viewport: { width: 900, height: 900 }, deviceScaleFactor: 2 });
    p.on('pageerror', e => console.log(f, 'PE', e.message)); p.on('console', m => { if (m.type() !== 'debug') console.log(f, m.text().slice(0, 600)); });
    await p.goto(URL); await p.waitForFunction(() => window.grid);
    const t = Date.now(), r = await p.evaluate(new Function('return (async()=>{' + fs.readFileSync(f, 'utf8') + '})()'));
    if (typeof r === 'string') fs.writeFileSync(`${out}/${require('path').basename(f, '.js')}.png`, Buffer.from(r.split(',')[1], 'base64'));
    console.log(f, Date.now() - t, 'ms'); await p.close();
  };
  for (let i = 0; i < files.length; i += 3) await Promise.all(files.slice(i, i + 3).map(one));
  await b.close();
})();
