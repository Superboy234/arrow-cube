// 離線版：把 dist-offline 併成單一 HTML，雙擊就能玩，不連網。
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
const dir = 'dist-offline', ver = JSON.parse(readFileSync('package.json', 'utf8')).version;
let html = readFileSync(`${dir}/index.html`, 'utf8');
const read = f => readFileSync(`${dir}/${f.replace('./', '')}`, 'utf8');
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/, '')
  .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/, (_, f) => `<style>${read(f)}</style>`)
  .replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>\n?/g, '')
  .replace(/<link rel="icon"[^>]*>/, `<link rel="icon" href="data:image/svg+xml;base64,${readFileSync('public/icon.svg').toString('base64')}">`);
const js = readdirSync(`${dir}/assets`).filter(f => f.endsWith('.js'));
if (js.length !== 1) throw new Error(`程式應該只有一個檔案：${js}`);
html = html.replace('</body>', () => `<script type="module">${read(`assets/${js[0]}`).replaceAll('</script', '<\\/script')}</script>\n</body>`);
const left = html.replace(/<script[\s\S]*?<\/script>/g, '').match(/(?:src|href)="(?!data:)[^"]*"|url\((?!["']?(?:data:|#))[^)]*\)/g);
if (left) throw new Error(`還有外部檔案：${left}`);
rmSync(dir, { recursive: true });
const out = `arrow-cube-v${ver}-offline.html`; writeFileSync(out, html); console.log(out, (html.length / 1e6).toFixed(1) + ' MB');
