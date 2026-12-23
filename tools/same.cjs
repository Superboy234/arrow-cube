// 逐像素比對 cost.cjs 用 SHOT=資料夾 存下的兩個版本（子資料夾 0 與 1）。印出每個場景差最多幾階、差超過 2 階與 8 階的像素比例；OUT= 存並排圖（左舊、中新、右差異放大 16 倍）。
const { chromium } = require('playwright'), fs = require('fs'), D = process.argv[2], OUT = process.env.OUT;
(async () => {
  const b = await chromium.launch(), p = await b.newPage(), sum = {}; const url = f => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
  for (const f of fs.readdirSync(`${D}/0`).sort()) {
    const r = await p.evaluate(async ([a, b, pic]) => {
      const get = async u => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return [c, g.getImageData(0, 0, c.width, c.height)]; }, [ca, x] = await get(a), [cb, y] = await get(b);
      if (ca.width !== cb.width || ca.height !== cb.height) return { size: [ca.width, ca.height, cb.width, cb.height].join() };
      // 半透明的邊要乘上透明度，才是眼睛看到的差
      let max = 0, n2 = 0, n8 = 0, any = 0; const d = new ImageData(ca.width, ca.height); for (let i = 0; i < x.data.length; i += 4) { let m = 0; for (let k = 0; k < 4; k++) m = Math.max(m, Math.round(Math.abs(k < 3 ? (x.data[i + k] * x.data[i + 3] - y.data[i + k] * y.data[i + 3]) / 255 : x.data[i + 3] - y.data[i + 3]))); if (x.data[i + 3] || y.data[i + 3]) any++; if (m > max) max = m; if (m > 2) n2++; if (m > 8) n8++; d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.min(255, m * 16); d.data[i + 3] = 255; }
      let png; if (pic) { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = ca.width * 3; c.height = ca.height; g.fillStyle = '#17414d'; g.fillRect(0, 0, c.width, c.height); g.drawImage(ca, 0, 0); g.drawImage(cb, ca.width, 0); g.putImageData(d, ca.width * 2, 0); png = c.toDataURL('image/jpeg', 0.9).split(',')[1]; }
      return { max, n2: n2 / Math.max(1, any), n8: n8 / Math.max(1, any), any, png };
    }, [url(`${D}/0/${f}`), url(`${D}/1/${f}`), !!OUT]);
    const [name, , kind] = f.replace('.png', '').split('-'), k = `${name}　${{ b: '背景', c: '方塊', d: '核心戰畫布', e: '音遊' }[kind]}`; if (r.size) { console.log(k, '尺寸不同', r.size); continue; } if (!r.any) continue;
    const s = (sum[k] ??= { 張: 0, 最大差: 0, '差>2': 0, '差>8': 0 }); s.張++; s.最大差 = Math.max(s.最大差, r.max); s['差>2'] = Math.max(s['差>2'], r.n2); s['差>8'] = Math.max(s['差>8'], r.n8); if (OUT) { fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(`${OUT}/${f.replace('.png', '.jpg')}`, Buffer.from(r.png, 'base64')); }
  }
  for (const v of Object.values(sum)) for (const k of ['差>2', '差>8']) v[k] = (v[k] * 100).toFixed(4) + '%'; console.table(sum); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
