// 產生 service worker：把 dist 內所有檔案列入預快取，版本由內容雜湊決定。
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk('dist').filter(f => !f.endsWith('sw.js')).sort();
const h = createHash('sha256'); files.forEach(f => h.update(f).update(readFileSync(f)));
const list = ['./', ...files.map(f => './' + relative('dist', f).replaceAll('\\', '/'))];
writeFileSync('dist/sw.js', `const V='arrow-cube-${h.digest('hex').slice(0, 12)}',F=${JSON.stringify(list)};
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('arrow-cube-')&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||r.cache==='no-store'||new URL(r.url).origin!==location.origin)return;
if(r.mode==='navigate'){e.respondWith(fetch(r.url,{cache:'no-cache'}).then(x=>{if(!x.ok)throw 0;return x}).catch(()=>caches.match('./index.html',{ignoreVary:true})));return}
e.respondWith(caches.match(r,{ignoreSearch:true,ignoreVary:true}).then(x=>x||fetch(r)))});
`);
console.log('precache', list.length);
