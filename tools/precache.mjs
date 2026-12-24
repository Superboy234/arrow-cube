// 產生 service worker：把 dist 內所有檔案列入預快取，版本由內容雜湊決定。
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';
import { join, relative } from 'node:path';
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = walk('dist').filter(f => !/(sw\.js|og\.png|\.zip|(back|lead)-[\w-]+\.mp3)$|assets.rearrange./.test(f)).sort();
const h = createHash('sha256'); files.forEach(f => h.update(f).update(readFileSync(f)));
const list = ['./', ...files.map(f => './' + relative('dist', f).replaceAll('\\', '/'))];
const tracks = walk('dist').filter(f => /(back|lead)-[\w-]+\.mp3$|assets.rearrange./.test(f)).map(f => './' + relative('dist', f).replaceAll('\\', '/')).sort();
writeFileSync('dist/sw.js', `const T=${JSON.stringify(tracks)},V='arrow-cube-${h.digest('hex').slice(0, 12)}',F=${JSON.stringify(list)};
// T：現有的成品曲。改版後不在清單裡的舊音檔會刪掉，不然每重編一次手機裡就多留一套
// 檔名帶雜湊的內容不會變：舊快取有就直接搬過來，沒有才下載，所以更新只抓改過的檔案；其餘一律跟伺服器確認
const old=async u=>{for(const k of await caches.keys())if(k!==V&&k.startsWith('arrow-cube-')){const x=await(await caches.open(k)).match(u);if(x)return x}};
const put=async(c,u)=>{const h=u.startsWith('./assets/'),x=h&&await old(u);return x?c.put(u,x):c.add(new Request(u,{cache:h?'default':'no-cache'}))};
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>Promise.all(F.map(u=>put(c,u)))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('arrow-cube-')&&x!==V).map(x=>caches.delete(x)))).then(async()=>{const c=await caches.open('arrow-tracks'),ok=new Set(T.map(u=>new URL(u,location.href).href));for(const r of await c.keys())if(!ok.has(r.url))await c.delete(r)}).catch(()=>{}).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||r.cache==='no-store'||new URL(r.url).origin!==location.origin||r.url.endsWith('.zip'))return;
// 成品曲一首兩到四 MB，輪到才下載，下載過就留著
if(/-(back|lead)-[\\w-]+\\.mp3$|[/]assets[/]rearrange[/]/.test(r.url)){e.respondWith(caches.open('arrow-tracks').then(async c=>{const h=await c.match(r.url);if(h)return h;const x=await fetch(r);if(x.ok)c.put(r.url,x.clone());return x}));return}
// 開頁先問伺服器；2.5 秒沒回應就用快取開，不讓連得上卻不通的網路把人卡在空白畫面
if(r.mode==='navigate'){const hit=()=>caches.match('./index.html',{ignoreVary:true}),net=fetch(r.url,{cache:'no-cache'}).then(x=>{if(!x.ok)throw 0;return x}).catch(hit);e.respondWith(Promise.race([net,new Promise(s=>setTimeout(s,2500)).then(hit).then(x=>x||net)]));return}
e.respondWith(caches.match(r,{ignoreSearch:true,ignoreVary:true}).then(x=>x||fetch(r)))});
`);
new Script(readFileSync('dist/sw.js', 'utf8')); // 寫壞了就讓建置失敗，不然離線功能會默默不見
console.log('precache', list.length);
