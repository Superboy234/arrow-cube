import test from 'node:test';
import assert from 'node:assert/strict';

const disk = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) }, matchMedia: () => ({ matches: false }) });
const open = async (tab: string) => (await import(`../src/store.ts?${tab}`)) as typeof import('../src/store.ts');
const save = (key: string) => ({ key, gone: [1, 2], failed: [], hearts: 2, ms: 900, hints: 0, revived: false });

test('存檔：壞掉的欄位換回預設，其餘進度都留著', async () => {
  const { clean } = await open('a');
  for (const bad of [null, 3, 'x', [], {}, { v: 2 }]) assert.equal(clean(bad), null);
  const d = clean({ v: 1, next: 12, stars: { 1: 3, 2: 'x' }, daily: { a: null, b: { stars: 2, ms: 5 } }, stats: null, settings: { music: 'loud', theme: null, songs: [1, 'noon'], bg: false }, medals: 7, saves: { journey: { key: 5 }, free: save('free-cube-1-a-0') } })!;
  assert.equal(d.next, 12); assert.deepEqual(d.stars, { 1: 3 }); assert.deepEqual(d.daily, { b: { stars: 2, ms: 5 } }); assert.equal(d.stats.clears, 0); assert.equal(d.settings.music, 0.7); assert.equal(d.settings.theme, 'auto'); assert.equal(d.settings.bg, 'off'); assert.deepEqual(d.settings.songs, ['noon']); assert.deepEqual(d.medals, {}); assert.deepEqual(Object.keys(d.saves), ['free']);
});
test('存檔：舊版的單格存檔搬到對應的模式', async () => {
  const { clean } = await open('a');
  const d = clean({ v: 1, save: save('journey-7') })!; assert.equal(d.saves.journey?.key, 'journey-7'); assert.ok(!('save' in d));
  assert.deepEqual(clean({ v: 1, save: null })!.saves, {});
});
test('存檔：讀不懂的原文會留一份', async () => {
  disk.clear(); disk.set('arrow-cube', '{"v":1,'); const s = await open('bad'); assert.equal(s.data.next, 1); s.persist(); assert.equal(disk.get('arrow-cube-bad'), '{"v":1,');
});
test('兩個分頁：進度互相併入，清除後不會被舊分頁蓋回來', async () => {
  disk.clear(); const a = await open('t1'), b = await open('t2');
  a.data.next = 9; a.data.stars[8] = 3; a.data.stats.bossMs = 5000; a.persist();
  b.data.stars[2] = 2; b.data.settings.music = 0.1; b.persist();
  assert.equal(b.data.next, 9); assert.deepEqual(b.data.stars, { 2: 2, 8: 3 }); assert.equal(b.data.stats.bossMs, 5000); assert.equal(b.data.settings.music, 0.1);
  assert.ok(a.sync()); assert.equal(a.data.stars[2], 2); assert.equal(a.data.settings.music, 0.7); assert.ok(!a.sync());
  const set = b.data.settings; a.wipe(); b.persist(); assert.equal(b.data.next, 1); assert.deepEqual(b.data.stars, {}); assert.equal(b.data.settings, set);
  assert.equal(JSON.parse(disk.get('arrow-cube')!).next, 1);
});
test('備份：來回一致，壞的擋下', async () => {
  disk.clear(); const a = await open('b1'); a.data.next = 5; a.data.saves.journey = save('journey-5'); const code = a.backup(); a.wipe(); assert.equal(a.data.next, 1); assert.ok(a.restore(code)); assert.equal(a.data.next, 5); assert.equal(a.data.saves.journey?.key, 'journey-5');
  for (const bad of ['', '{}', '{"v":1,"next":"9"}', '{"v":1,"stars":{"<img>":1}}', '{"v":1,"settings":{"music":"x"}}']) assert.ok(!a.restore(bad), bad); assert.equal(a.data.next, 5);
});
test('四軌音遊：設定與成績壞掉會換回預設，兩個分頁的成績取好的', async () => {
  disk.clear(); const { clean } = await open('l0'), def = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
  const d = clean({ v: 1, settings: { lanes: { keys: ['KeyA', 'KeyA', 'KeyS', 'KeyL'], speed: 99, lag: 'x', level: 12 } }, lanes: { 'soda:1': { acc: 9000, combo: 5, full: 0 }, bad: 3 } })!;
  assert.deepEqual(d.settings.lanes.keys, def); assert.equal(d.settings.lanes.speed, 2); assert.equal(d.settings.lanes.lag, 0); assert.equal(d.settings.lanes.level, 7); assert.deepEqual(Object.keys(d.lanes), ['soda:1']);
  assert.deepEqual(clean({ v: 1 })!.settings.lanes.keys, def); assert.deepEqual(clean({ v: 1 })!.lanes, {});
  const old = clean({ v: 1, settings: { lanes: { keys: ['ArrowLeft', 'KeyF', 'KeyJ', 'ArrowRight'], speed: 1.3, lag: 40, judge: 0, song: 'soda', level: 3 } }, lanes: { 'soda:3': { acc: 9100, combo: 5, full: 0 } } })!; assert.deepEqual([old.settings.lanes.keys, old.settings.lanes.dirs, old.settings.lanes.style, old.settings.lanes.speed], [['ArrowLeft', 'KeyF', 'KeyJ', 'ArrowRight'], ['Numpad4', 'ArrowDown', 'ArrowUp', 'Numpad6'], 'lane', 1.3]); assert.equal(old.lanes['soda:3'].acc, 9100); // 1.21 的存檔
  const a = await open('l1'), b = await open('l2'); a.data.lanes['soda:1'] = { acc: 9000, combo: 50, full: 0 }; a.persist(); b.data.lanes['soda:1'] = { acc: 8000, combo: 90, full: 1 }; b.persist(); assert.deepEqual(b.data.lanes['soda:1'], { acc: 9000, combo: 90, full: 1 });
  const code = b.backup(); b.wipe(); assert.deepEqual(b.data.lanes, {}); assert.ok(b.restore(code)); assert.equal(b.data.lanes['soda:1'].combo, 90);
});
test('存檔：接最近玩的那一局，沒有時間的舊存檔照旅程優先', async () => {
  disk.clear(); const { newest, clean } = await open('n1'), j = save('journey-5'), f = save('free-cube-1-a-0');
  assert.equal(newest([j, null, f])!.key, 'journey-5'); assert.equal(newest([{ ...j, at: 10 }, undefined, { ...f, at: 20 }])!.key, f.key); assert.equal(newest([j, null, { ...f, at: 20 }])!.key, f.key); assert.equal(newest([null, undefined]), null);
  const d = clean({ v: 1, saves: { journey: { ...j, at: 'x' }, free: f }, aside: { key: 3 } })!; assert.ok(!('at' in d.saves.journey!) && d.saves.free && !('aside' in d));
});
test('存檔：旅程玩到一半去玩別關，原本那局不會被蓋掉', async () => {
  disk.clear(); const s = await open('n2'), at = (k: string, n: number) => ({ ...save(k), at: n });
  s.putSave('journey', 'journey-40', at('journey-40', 1)); s.putSave('journey', 'journey-3', null); assert.equal(s.data.saves.journey?.key, 'journey-40', '別關還沒動手，不能刪');
  s.putSave('journey', 'journey-3', at('journey-3', 2)); assert.equal(s.data.saves.journey?.key, 'journey-3'); assert.equal(s.data.aside?.key, 'journey-40');
  s.takeAside('journey-40'); assert.equal(s.data.saves.journey?.key, 'journey-40'); assert.equal(s.data.aside?.key, 'journey-3'); s.takeAside('journey-3');
  s.putSave('journey', 'journey-3', null); assert.equal(s.data.saves.journey?.key, 'journey-40'); assert.ok(!s.data.aside); s.data.aside = save('journey-9'); s.wipe(); assert.ok(!s.data.aside);
});
test('兩個分頁：另一頁後來玩的那局不會被這一頁的舊局蓋掉', async () => {
  disk.clear(); const a = await open('n3'), b = await open('n4'), T = Date.now();
  a.putSave('free', 'free-cube-1-a-0', { ...save('free-cube-1-a-0'), at: T + 50 }); a.persist(); b.persist(); assert.equal(JSON.parse(disk.get('arrow-cube')!).saves.free.key, 'free-cube-1-a-0');
});
test('兩個分頁：另一頁過關了，這一頁就不能再續玩那局；這頁後來才玩的留著', async () => {
  disk.clear(); const a = await open('n5'); a.putSave('journey', 'journey-3', { ...save('journey-3'), at: Date.now() - 9000 }); a.persist();
  const b = await open('n6'); assert.equal(b.data.saves.journey?.key, 'journey-3'); await new Promise(r => setTimeout(r, 5));
  b.putSave('free', 'free-cube-1-a-0', { ...save('free-cube-1-a-0'), at: Date.now() + 50 });
  a.putSave('journey', 'journey-3', null); a.data.next = 4; a.persist(); assert.ok(b.sync()); assert.ok(!b.data.saves.journey); assert.equal(b.data.next, 4); assert.equal(b.data.saves.free?.key, 'free-cube-1-a-0');
});
