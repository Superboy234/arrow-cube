import test from 'node:test';
import assert from 'node:assert/strict';
import { generate, solve, search } from '../src/core/gen.ts';
import { makeTopo, ray, backRay, tailDir, DIRS } from '../src/core/topo.ts';
import { BOSS_EVERY, CHAPTER, KINDS, MOD, dailyRef, dayKey, freeRef, coreOnly, coreRef, genOf, journeyMods, journeyRef, parseRef, refKey, specFor } from '../src/core/levels.ts';
import { bestSide, openings } from '../src/core/side.ts';
import { MASKS } from '../src/core/masks.ts';
import { Track } from '../src/render/track.ts';
import { readFileSync } from 'node:fs';
import { LOG, VERSION } from '../src/changelog.ts';

const refs = [...Array.from({ length: 150 }, (_, i) => journeyRef(i + 1)), ...KINDS.flatMap(k => [0, 1, 2, 3].flatMap(d => [1, 2, 3, 4].map(s => freeRef(k, d, [0, 1, 2, 4, 8, 16][(s + d) % 6], s * 9973)))),
  ...Array.from({ length: 40 }, (_, i) => dailyRef(dayKey(new Date(2027, 0, 1 + i))))];
const levels = refs.map(r => ({ r, l: generate(specFor(r)) }));

test('長方體拓撲：每一步可逆，四次翻稜回到原點', () => {
  const t = makeTopo({ kind: 'box', a: 3, b: 4, c: 5 });
  assert.equal(t.count, 2 * (12 + 20 + 15));
  for (let c = 0; c < t.count; c++) for (let d = 0; d < 6; d++) {
    const e = t.next[c * 6 + d];
    if (d >> 1 === t.nor[c] >> 1) { assert.equal(e, -1); continue; }
    const back = t.next[(e >> 3) * 6 + ((e & 7) ^ 1)];
    assert.equal(back >> 3, c); assert.equal((back & 7) ^ 1, d);
    let k = c, q = d, n = 0;
    do { const f = t.next[k * 6 + q]; k = f >> 3; q = f & 7; n++; } while (!(k === c && q === d));
    const ax = [0, 1, 2].filter(a => a === d >> 1 || a === t.nor[c] >> 1);
    assert.equal(n, 2 * ax.reduce((s, a) => s + [3, 4, 5][a], 0));
  }
});

test('關卡：可解、無重疊、路徑連續、填滿度', () => {
  for (const { r, l } of levels) {
    // Boss 的路線尾段是外牆，另外測；這裡只看自己那層
    const own = (i: number) => l.rays[i].slice(0, l.own?.[i]);
    const id = refKey(r), t = l.topo, seen = new Set<number>();
    assert.ok(l.stats.ok, id); assert.ok(l.stats.fill > 0.8, `${id} fill ${l.stats.fill}`); assert.ok(l.arrows.length >= 4, id);
    l.arrows.forEach((a, i) => {
      assert.ok(a.cells.length >= 2, id);
      a.cells.forEach((c, k) => {
        assert.ok(t.solid[c] && !seen.has(c), id); seen.add(c);
        if (k) assert.ok([0, 1, 2, 3, 4, 5].some(d => t.next[a.cells[k - 1] * 6 + d] >> 3 === c && t.next[a.cells[k - 1] * 6 + d] >= 0), id);
      });
      const h = a.cells.at(-1)!, p = a.cells.at(-2)!;
      assert.equal(t.next[h * 6 + (a.dir ^ 1)] >> 3, p, id + ' 箭頭後第一節要直');
      assert.deepEqual(own(i), ray(t, h, a.dir, l.spec.wrap));
      assert.ok(!l.rays[i].some(c => a.cells.includes(c)), id + ' 不會撞到自己');
    });
  }
});

test('任何順序亂放都不會卡死', () => {
  for (const { r, l } of levels.filter((_, i) => i % 3 === 0)) {
    const occ = new Int32Array(l.topo.count).fill(-1);
    l.arrows.forEach((a, i) => a.cells.forEach(c => (occ[c] = i)));
    const left = new Set(l.arrows.keys());
    while (left.size) {
      const f = [...left].filter(i => !left.has(l.arrows[i].key) && l.rays[i].every(c => occ[c] < 0)).filter((i, _, a) => l.arrows[i].link < 0 || a.includes(l.arrows[i].link));
      assert.ok(f.length, refKey(r));
      const i = f[(Math.random() * f.length) | 0];
      for (const j of l.arrows[i].link < 0 ? [i] : [i, l.arrows[i].link]) { left.delete(j); l.arrows[j].cells.forEach(c => (occ[c] = -1)); }
    }
  }
});

test('同一關每次產生都相同；連結可往返', () => {
  for (const { r, l } of levels.filter((_, i) => i % 9 === 0)) {
    assert.deepEqual(generate(specFor(r)).arrows, l.arrows);
    assert.deepEqual(parseRef(refKey(r)), r);
  }
  for (const bad of ['', 'x', 'journey-0', 'journey-', 'free-cube-9-a', 'free-zzz-1-a', 'daily-1', 'free-cube-1-__proto__']) assert.equal(parseRef(bad), null);
});

test('軌道：弧長連續、法線不扭轉、停點落在格中心', () => {
  for (const { r, l } of levels.filter((_, i) => i % 7 === 0)) l.arrows.forEach((a, i) => {
    const tk = new Track(l.topo, a.cells, a.dir, l.rays[i].slice(0, l.own?.[i])), f = () => ({ p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] }) as { p: [number, number, number]; t: [number, number, number]; n: [number, number, number] };
    let q = tk.at(-0.1, f());
    for (let s = -0.05; s < tk.exit + 2; s += 0.05) {
      const c = tk.at(s, f()), d = Math.hypot(...c.p.map((v, k) => v - q.p[k]));
      assert.ok(d > 0.044 && d < 0.0505, `${refKey(r)} ${d}`);
      assert.ok(Math.abs(c.t[0] * c.n[0] + c.t[1] * c.n[1] + c.t[2] * c.n[2]) < 1e-6);
      assert.ok(Math.abs(Math.hypot(...c.n) - 1) < 1e-6);
      q = c;
    }
    const h = tk.at(tk.body, f()).p, hp = l.topo.pos[a.cells.at(-1)!];
    assert.ok(Math.hypot(...h.map((v, k) => v - hp[k])) < 1e-6);
    assert.deepEqual([...tk.at(tk.body, f()).t].map(Math.round), [...DIRS[a.dir]].map(Math.round));
  });
});

test('所有圖形都填得出像樣的盤面', () => {
  for (const mask of Object.keys(MASKS)) {
    const l = generate({ shape: { kind: 'flat', w: 12, h: 13, mask }, wrap: 0, len: [2, 7], bend: 0.5, hard: 0.6, locks: 0, links: 0, turns: 0, seed: 5 });
    assert.ok(l.stats.ok && l.stats.fill > 0.85, mask + l.stats.fill);
    assert.ok(solve(l.arrows, l.rays, Int32Array.from({ length: l.topo.count }, (_, c) => l.arrows.findIndex(a => a.cells.includes(c)))).ok);
  }
});

test('機關：鑰匙先於鎖，連動成對，彎道會被用到，掉頭的路線有效', () => {
  let used = 0, link = 0, lock = 0, back = 0;
  for (const { r, l } of levels) {
    const pos = new Map(l.stats.order.map((id, i) => [id, i])), id = refKey(r);
    l.arrows.forEach((a, i) => {
      if (a.link >= 0) { link++; assert.equal(l.arrows[a.link].link, i); assert.notEqual(a.link, i); assert.equal(l.arrows[a.link].color, a.color); }
      if (a.key >= 0) { lock++; assert.ok(pos.get(a.key)! < pos.get(i)!, id); assert.equal(l.arrows[a.key].key, -1, id); }
      if (l.rays[i].some(c => l.topo.bend[c] >= 0)) used++;
      const b = backRay(l.topo, a.cells, l.spec.wrap);
      if (b) { back++; const tk = new Track(l.topo, [...a.cells].reverse(), tailDir(l.topo, a.cells), b); assert.ok(tk.exit > 0, id); }
    });
    if (l.spec.turns) assert.ok(l.topo.bend.some(b => b >= 0), id);
    if (l.spec.locks) assert.ok(l.arrows.some(a => a.key >= 0) || l.arrows.length < 8, id + ' 沒鎖');
  }
  assert.ok(used > 20 && link > 8 && lock > 8 && back > 500, [used, link, lock, back].join());
});

test('旅程：每二十關一場 Boss，曲線有起伏，大關比同章其他關難', () => {
  for (let n = 1; n <= 400; n++) assert.equal(journeyMods(n) === MOD.boss, n % BOSS_EVERY === 0, String(n));
  assert.deepEqual([20, 40, 60, 80, 100, 120, 200].map(n => specFor(journeyRef(n)).nest!.join('')), ['42', '53', '64', '64', '642', '64', '642']);
  /** 剩 n 支、能走 f 支：平均要看幾支才找得到 */
  const cost = (n: number) => { const l = generate(specFor(journeyRef(n))), occ = new Int32Array(l.topo.count).fill(-1), left = new Set(l.arrows.keys()); l.arrows.forEach((a, i) => a.cells.forEach(c => (occ[c] = i))); let s = 0, k = 0;
    for (const i of l.stats.order) { const f = [...left].filter(i => l.rays[i].slice(0, l.own?.[i] ?? l.rays[i].length).every(c => occ[c] < 0 || occ[c] === i)).length; if (left.size > 5) { s += (left.size + 1) / (f + 1); k++; } left.delete(i); l.arrows[i].cells.forEach(c => (occ[c] = -1)); } return s / k; };
  for (const n of [90, 150, 210, 290]) assert.ok(cost(n) > cost(n - 9) + 1, `第 ${n} 關 ${cost(n)}，第 ${n - 9} 關 ${cost(n - 9)}`);
});

test('分享連結：載入時的線框跟關卡一樣大', () => {
  const js = /<script>([^]*?--size[^]*?)<\/script>/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))![1];
  const size = (hash: string) => { let v = 0; const s = { className: '', style: { setProperty: (k: string, x: number) => { if (k === '--size') v = x; } } }; new Function('localStorage', 'document', 'location', js)({}, { documentElement: s }, { hash }); return Math.round(v * 5); };
  for (let n = 1; n <= 300; n++) { const r = journeyRef(n), h = specFor(r).shape; if (h.kind === 'box') assert.equal(size('#journey-' + n), h.a, '第 ' + n + ' 關'); }
  for (const d of [0, 1, 2, 3]) for (const m of [0, MOD.boss]) { const h = specFor(freeRef('cube', d, m, 5)).shape; assert.equal(size(`#free-cube-${d}-5-${m}`), h.kind === 'box' && h.a, `${d} ${m}`); }
});

test('旅程抽玩法：第一章經典，之後約四分之一有變化，Boss 只在大關', () => {
  const m = Array.from({ length: 1000 }, (_, i) => journeyMods(i + 1)), hit = m.slice(CHAPTER).filter(Boolean).length / 990;
  assert.ok(m.slice(0, CHAPTER).every(x => !x)); assert.ok(hit > 0.2 && hit < 0.36, String(hit));
  m.forEach((x, i) => { if (x === MOD.boss) assert.equal((i + 1) % CHAPTER, 0); });
  for (const k of Object.values(MOD)) assert.ok(m.includes(k));
});

test('新手：前四關開場正面就有三支以上能走，每種玩法都先在普通方塊上出現', () => {
  for (let n = 1; n <= 4; n++) assert.ok(openings(levels[n - 1].l)[0] >= 3, `第 ${n} 關 ${openings(levels[n - 1].l)}`);
  const first = Object.values(MOD).map(m => levels.findIndex(({ r }) => r.mods === m)).map(i => levels[i]);
  for (const { r, l } of first) { assert.equal(r.kind, 'cube', refKey(r)); assert.ok(Math.max(...openings(l)) > 0, refKey(r)); }
  // 開場朝向：不會比原本的差；放走幾支之後也算得出來
  for (const { r, l } of levels) if (l.topo.shape.kind === 'box') for (const gone of [new Set<number>(), new Set(l.stats.order.slice(0, 5))]) { const o = openings(l, gone); assert.ok(o[bestSide(l, gone)] >= o[0], refKey(r)); }
});

test('舊存檔：產生器改過，用過的編號都不能再出現', () => {
  for (const r of [...Array.from({ length: 200 }, (_, i) => journeyRef(i + 1)), freeRef('cube', 1, MOD.pair, 1), freeRef('cube', 1, 0, 1), dailyRef('2026-12-23')]) assert.ok(genOf(r) > 5, refKey(r));
});

test('版本號：更新紀錄由新到舊，並與 package.json 一致', () => {
  assert.equal(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version, VERSION);
  const n = LOG.map(r => r.v.split('.').reduce((s, x) => s * 1000 + +x, 0));
  assert.ok(n.every((x, i) => !i || x < n[i - 1]));
  for (const r of LOG) assert.ok(/^\d{4}-\d\d-\d\d$/.test(r.date) && r.zh.length && r.zh.length === r.en.length);
});

test('Boss 戰：每層都有箭、跨層路線正確、任何順序都解得完', () => {
  for (let diff = 0; diff < 4; diff++) for (let s = 1; s <= 12; s++) {
    const l = generate(specFor(freeRef('cube', diff, MOD.boss, s * 7919))), sizes = l.spec.nest!, t = l.topo;
    assert.deepEqual([...new Set(l.layer!)], sizes.map((_, i) => i));
    l.rays.forEach((r, i) => {
      assert.ok(r.every(c => c >= 0 && c < t.count));
      assert.equal(r.length - l.own![i], l.layer![i]);
      r.slice(l.own![i]).forEach((c, k) => assert.equal(t.lay![c], l.layer![i] - 1 - k));
      if (l.layer![i]) assert.equal(new Set(l.arrows[i].cells.map(c => t.nor[c])).size, 1);
    });
    // 隨機順序走到底
    const occ = new Int32Array(t.count).fill(-1), left = new Set(l.arrows.keys()); l.arrows.forEach((a, i) => a.cells.forEach(c => (occ[c] = i)));
    let x = s * 31 + diff;
    while (left.size) {
      const f = [...left].filter(i => !l.need![i].some(k => left.has(k)) && l.rays[i].every(c => occ[c] < 0 || occ[c] === i) && !l.wall![i].some(w => [...left].some(k => l.arrows[k].cells.some(c => t.lay![c] * 6 + t.nor[c] === w))));
      assert.ok(f.length, `卡死 ${diff}/${s}`);
      x = (x * 1103515245 + 12345) % 2147483648; const i = f[x % f.length]; left.delete(i); l.arrows[i].cells.forEach(c => (occ[c] = -1));
    }
  }
});

test('鑰匙：鎖真的擋得到人；彎道：磚大多有箭會走', () => {
  let locks = 0, bound = 0, tiles = 0, dead = 0;
  for (const kind of ['cube', 'flat'] as const) for (let d = 0; d < 4; d++) for (let s = 1; s <= 8; s++) {
    const l = generate(specFor(freeRef(kind, d, MOD.lock, s * 7919))), A = l.arrows, occ = new Int32Array(l.topo.count).fill(-1); assert.ok(l.stats.ok); A.forEach((a, i) => a.cells.forEach(c => { occ[c] = i; }));
    // 一輪一輪放：前面已經空了、只差鑰匙的鎖才算擋到人
    const left = new Set(A.keys()), hit = new Set<number>(); locks += A.filter(a => a.key >= 0).length;
    while (left.size) { const open = [...left].filter(i => l.rays[i].every(c => occ[c] < 0 || occ[c] === i)), go = open.filter(i => !left.has(A[i].key)); open.filter(i => left.has(A[i].key)).forEach(i => hit.add(i)); assert.ok(go.length); for (const i of go) { left.delete(i); for (const c of A[i].cells) occ[c] = -1; } }
    bound += hit.size;
    const m = generate(specFor(freeRef(kind, d, MOD.turn, s * 7919))), on = new Set(m.rays.flat()); assert.ok(m.stats.ok); m.topo.bend.forEach((b, c) => { if (b >= 0) { tiles++; if (!on.has(c)) dead++; } });
  }
  assert.ok(bound / locks > 0.8, `鎖有作用 ${bound}/${locks}`); assert.ok(dead / tiles < 0.2, `沒用的磚 ${dead}/${tiles}`);
});

test('煉獄：每種玩法都解得完，箭比極限多，可以走的更少', () => {
  let n3 = 0, n4 = 0, c3 = 0, c4 = 0;
  for (const kind of KINDS) for (let s = 1; s <= 10; s++) { const a = generate(specFor(freeRef(kind, 3, 0, s * 77))), b = generate(specFor(freeRef(kind, 4, 0, s * 77))); assert.ok(b.stats.ok, `${kind} ${s}`); n3 += a.arrows.length; n4 += b.arrows.length; c3 += search(a); c4 += search(b); }
  assert.ok(n4 > n3 * 1.15, `${n3} ${n4}`); assert.ok(c4 > c3 * 1.15, `${c3.toFixed(0)} ${c4.toFixed(0)}`);
  for (const m of [MOD.lock, MOD.pair, MOD.turn, MOD.volley, MOD.reverse]) for (let s = 1; s <= 4; s++) assert.ok(generate(specFor(freeRef('cube', 4, m, s * 31))).stats.ok);
});
test('只打核心：連結轉得回來，不會跟一般的 Boss 混在一起', () => {
  for (let d = 0; d < 5; d++) { const r = coreRef(d, 12345 + d); assert.ok(coreOnly(r)); assert.deepEqual(parseRef(refKey(r)), r); assert.equal(specFor(r).nest!.length, 1); }
  assert.ok(!coreOnly(freeRef('cube', 4, MOD.boss, 9))); assert.ok(!coreOnly(journeyRef(1))); assert.deepEqual(parseRef(refKey(freeRef('cube', 4, MOD.boss, 9))), freeRef('cube', 4, MOD.boss, 9));
});
