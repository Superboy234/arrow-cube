// 配樂選單：音樂包（原版／remix／混合）、輪播歌單與試聽。哪一局播哪首也由這裡決定。
import { BOSS_IDS, SONG_IDS, hasRemix, type BossId, type Phase, type SongId, type Sound, type TrackId } from './audio.ts';
import { data, persist } from './store.ts';
import { t, type Key } from './i18n.ts';

const S = data.settings, PACKS = ['orig', 'remix', 'mix'] as const;
const isSong = (x: string): x is SongId => (SONG_IDS as readonly string[]).includes(x);
const remix = (id: SongId | BossId): TrackId => (hasRemix(id) ? `${id}_r` : id);
/** 這個版本是哪首歌；Boss 曲不在歌單裡，回傳 null */
const songOf = (id: TrackId) => { const s = id.replace('_r', ''); return isSong(s) ? s : null; };
/** 曲目版本，以及每一版新加的歌 */
const SET = 3, ADDED: Record<number, readonly SongId[]> = { 2: ['soda', 'plane', 'wheat', 'shore'], 3: ['prism', 'skyline'] };
/** 選單需要的主程式零件 */
interface Host { ic(d: string): string; head(k: Key): string; sheet(html: string): void; redraw(fn: () => void): void; toast(s: string): void; bars(): number }

export class Music {
  static readonly icon = 'M9 18V5.5l11-2V16M9 18a2.75 2.75 0 1 1-5.5 0A2.75 2.75 0 0 1 9 18zM20 16a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 0 1 5.5 0z';
  private open = false;
  private sound: Sound; private host: Host;
  constructor(sound: Sound, host: Host) {
    this.sound = sound; this.host = host;
    // 舊存檔固定播某一首：換成只勾那一首的歌單
    const old = isSong(S.song) ? [S.song] : Array.isArray(S.songs) ? S.songs : [];
    S.song = 'auto';
    // 換過曲目的舊歌單：拿掉不在的歌；原本勾了好幾首的，順便補上新歌
    const was = S.set ?? 1, fresh = old.length > 1 ? Object.entries(ADDED).flatMap(([v, ids]) => (+v > was ? ids : [])) : []; S.set = SET;
    S.songs = SONG_IDS.filter(x => old.includes(x) || fresh.includes(x));
    if (!S.songs.length) S.songs = [...SONG_IDS];
    if (!PACKS.includes(S.pack)) S.pack = 'orig';
  }
  /** 目前設定下的輪播順序；混合時原版與 remix 交錯，兩輪之後每首的兩個版本都播過 */
  private list(): TrackId[] {
    const s = isSong(S.song) ? [S.song] : SONG_IDS.filter(x => S.songs.includes(x));
    if (S.pack === 'orig') return s;
    if (S.pack === 'remix') return s.map(remix);
    return [0, 1].flatMap(o => s.map((x, i) => ((i + o) % 2 ? remix(x) : x)));
  }
  pick(n: number): TrackId { const l = this.list(); return l[Math.abs(n) % l.length]; }
  /** Boss 戰：同一局固定同一首；版本跟著音樂包，混合時由種子決定 */
  boss(n: number): TrackId {
    const i = Math.abs(n), id = BOSS_IDS[i % BOSS_IDS.length];
    return S.pack === 'remix' || (S.pack === 'mix' && Math.floor(i / BOSS_IDS.length) % 2) ? remix(id) : id;
  }
  /** 首頁：歌單裡有〈午後〉就用它的首頁版，否則用歌單第一首 */
  home() {
    this.open = false; const l = this.list();
    this.sound.play(l.includes('noon') ? 'home' : l.includes('noon_r') ? 'noon_r' : l[0]); this.sound.setIntensity(0);
  }
  /** 選單關上：試聽結束，回到首頁的配樂 */
  closed() { if (this.open) this.home(); }

  private get now(): TrackId { const x = this.sound.track; return x === 'home' ? 'noon' : x; }
  private audition(id: TrackId) { this.sound.play(id); this.sound.setIntensity(0.8); }
  act(a: string) {
    const [k, v] = a.split(':'), all = S.songs.length === SONG_IDS.length;
    if (!k) { this.open = true; this.show(); return; }
    if (k === 'phase') this.sound.setPhase(+v as Phase);
    else if (k === 'try') { if (this.sound.track === v) { this.home(); this.open = true; } else { const ph = this.sound.stage, same = this.sound.track.replace('_r', '') === v.replace('_r', ''); this.audition(v as TrackId); if (same) this.sound.setPhase(ph); } }
    else if (k === 'pack') {
      S.pack = v as typeof S.pack;
      // 換包立刻聽得到差別：正在播的歌換成同一首的另一個版本
      const s = songOf(this.now); if (s && S.pack !== 'mix') this.audition(S.pack === 'remix' ? remix(s) : s);
    } else if (k === 'use') {
      const id = v as SongId, on = S.songs.includes(id);
      if (on && S.songs.length === 1) { this.host.toast(t('keepOne')); return; }
      S.songs = SONG_IDS.filter(x => (x === id ? !on : S.songs.includes(x)));
    } else if (k === 'all') S.songs = all ? [songOf(this.now) ?? S.songs[0]] : [...SONG_IDS];
    persist(); this.host.redraw(() => this.show());
  }

  private show() {
    const { ic, head, sheet, bars } = this.host, now = this.now, vol = Math.round(S.music * 100), all = S.songs.length === SONG_IDS.length;
    const cur = songOf(now), listen = (id: TrackId, label: string) => `<button class="chip" aria-pressed="${now === id}" aria-label="${t('tryIt')} ${t(id)}" data-a="music:try:${id}">${ic(now === id ? 'M8 5.5v13M16 5.5v13' : 'M8 5l11 7-11 7z')}${label}</button>`;
    sheet(`${head('musicMenu')}<div class="np now"><span>${t(now)}</span><div aria-hidden="true">${'<i></i>'.repeat(bars())}</div></div>
    <div class="scroll" data-k="music"><button class="row lnin" data-a="lanes"><span>${t('ln')}<small>${t('ln_d')}</small></span><span class="more">${ic('M5 12h13M12 5.5 18.5 12 12 18.5')}</span></button><div class="mtop"><label class="row"><span>${t('music')}</span><input type="range" min="0" max="100" value="${vol}" style="--v:${vol}%" data-r="music"></label>
    <div><h3>${t('pack')}</h3><div class="chips">${PACKS.map(p => `<button class="chip" aria-pressed="${S.pack === p}" data-a="music:pack:${p}">${t(`p_${p}`)}</button>`).join('')}</div></div></div>
    <div class="trh"><h3>${t('tracks')}<small>${S.songs.length}/${SONG_IDS.length}</small></h3><button class="chip" data-a="music:all">${t(all ? 'pickOne' : 'pickAll')}</button></div>
    <div class="trs">${SONG_IDS.map(id => { const on = S.songs.includes(id); return `<div class="tr${cur === id ? ' on' : ''}"><button class="ck" role="checkbox" aria-checked="${on}" data-a="music:use:${id}"><i>${on ? ic('M5.5 12.5l4.5 4.5 8.5-10') : ''}</i><span>${t(id)}</span></button>${listen(id, t('v_orig'))}${listen(remix(id), t('p_remix'))}</div>`; }).join('')}</div>
    <h3 class="bossh">${t('bossSongs')}</h3><div class="trs">${BOSS_IDS.map(id => `<div><div class="tr"><span class="ck">${t(id)}</span>${listen(id, t('v_orig'))}${hasRemix(id) ? listen(remix(id), t('p_remix')) : ''}</div>${now === id || now === remix(id) ? `<div class="phs">${([0, 1, 2] as const).map(p => `<button class="chip" aria-pressed="${this.sound.stage === p}" data-a="music:phase:${p}">${t(`ph${p}`)}</button>`).join('')}</div>` : ''}</div>`).join('')}</div></div>`);
  }
}
