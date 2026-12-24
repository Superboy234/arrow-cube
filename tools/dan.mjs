// 四軌的譜換算成 osu!mania 4K 的星數，調難度時對照段位用。先 npm i --no-save rosu-pp-js，再 node tools/dan.mjs [曲目,曲目]
// 每一欄：星數 ★ 平均每秒幾個音 / 最密的一秒。Reform 段位各家整理的平均：一段 2.8–2.9、二段 3.2–3.3、三段 3.5–3.8、四段 4.0–4.2、五段 4.7
import rosu from 'rosu-pp-js';
import { BOSS_IDS, SONG_IDS, SONGS, Sound } from '../src/audio.ts';
import { lanes, RANKS } from '../src/core/lanes.ts';

const osu = c => { const at = s => Math.round(s * c.six * 1000) + 1000; return `osu file format v14\n\n[General]\nMode: 3\n\n[Difficulty]\nHPDrainRate:8\nCircleSize:4\nOverallDifficulty:8\nApproachRate:5\nSliderMultiplier:1.4\nSliderTickRate:1\n\n[TimingPoints]\n0,${c.six * 4000},4,2,0,100,1,0\n\n[HitObjects]\n${c.notes.map(n => `${64 + n.lane * 128},192,${at(n.s)},` + (n.end === undefined ? '1,0,0:0:0:0:' : `128,0,${at(n.end)}:0:0:0:0:`)).join('\n')}\n`; };
for (const id of process.argv[2]?.split(',') ?? [...SONG_IDS, ...BOSS_IDS]) console.log(id.padEnd(11), String(SONGS[id].bpm).padEnd(4), RANKS.map((_, l) => {
  const c = lanes(id, SONGS[id], Sound.prototype, l), map = new rosu.Beatmap(osu(c)), star = new rosu.Difficulty({}).calculate(map).stars, t = c.notes.map(n => n.s * c.six); map.free();
  return `${star.toFixed(2)}★${(t.length / (c.len * c.six)).toFixed(1)}/${Math.max(...t.map((a, i) => t.filter((b, k) => k >= i && b - a < 1 - 1e-6).length))}`;
}).join('  '));
