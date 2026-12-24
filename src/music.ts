// 配樂選單：音樂包（原版／remix／混合）、輪播歌單與試聽。哪一局播哪首也由這裡決定。
import { baseOf, BOSS_IDS, SONG_IDS, hasArr, hasRemix, type BossId, type Phase, type SongId, type Sound, type TrackId } from './audio.ts';
import { data, persist } from './store.ts';
import { canStash, Stash, STASH_MB } from './stash.ts';
import { songName, t, type Key } from './i18n.ts';

const S = data.settings, PACKS = ['orig', 'remix', ...(hasArr('noon') ? ['arr'] as const : []), 'mix'] as const; // 離線單檔版不帶重編包
const isSong = (x: string): x is SongId => (SONG_IDS as readonly string[]).includes(x);
const remix = (id: SongId | BossId): TrackId => (hasRemix(id) ? `${id}_r` : id);
const arr = (id: SongId | BossId): TrackId => (hasArr(id) ? `${id}_a` : id);
/** 這個版本是哪首歌；Boss 曲不在歌單裡，回傳 null */
const songOf = (id: TrackId) => { const s = baseOf(id); return isSong(s) ? s : null; };
/** 曲目版本，以及每一版新加的歌 */
const SET = 3, ADDED: Record<number, readonly SongId[]> = { 2: ['soda', 'plane', 'wheat', 'shore'], 3: ['prism', 'skyline'] };
/** 選單需要的主程式零件 */
interface Host { ic(d: string): string; head(k: Key): string; sheet(html: string): void; redraw(fn: () => void): void; toast(s: string): void; bars(): number }

export class Music {
  static readonly icon = 'M9 18V5.5l11-2V16M9 18a2.75 2.75 0 1 1-5.5 0A2.75 2.75 0 0 1 9 18zM20 16a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 0 1 5.5 0z';
  private open = false; private stash = new Stash();
  private sound: Sound; private host: Host;
  constructor(sound: Sound, host: Host) {
    this.sound = sound; this.host = host; this.stash.onStep = () => { const el = document.querySelector('.stash'); if (el) el.outerHTML = this.saver(); };
    sound.onLoad = () => { const el = document.querySelector('.np.now small'); if (el) el.textContent = this.status(); };
    // 舊存檔固定播某一首：換成只勾那一首的歌單
    const old = isSong(S.song) ? [S.song] : Array.isArray(S.songs) ? S.songs : [];
    S.song = 'auto';
    // 換過曲目的舊歌單：拿掉不在的歌；原本勾了好幾首的，順便補上新歌
    const was = S.set ?? 1, fresh = old.length > 1 ? Object.entries(ADDED).flatMap(([v, ids]) => (+v > was ? ids : [])) : []; S.set = SET;
    S.songs = SONG_IDS.filter(x => old.includes(x) || fresh.includes(x));
    if (!S.songs.length) S.songs = [...SONG_IDS];
    if (!(PACKS as readonly string[]).includes(S.pack)) S.pack = 'orig';
  }
  /** 目前設定下的輪播順序；混合時各版本交錯，輪完每首的每個版本都播過 */
  private list(): TrackId[] {
    const s = isSong(S.song) ? [S.song] : SONG_IDS.filter(x => S.songs.includes(x));
    if (S.pack === 'orig') return s;
    if (S.pack === 'remix') return s.map(remix);
    if (S.pack === 'arr') return s.map(arr);
    const kinds = [(x: SongId): TrackId => x, remix, ...(hasArr('noon') ? [arr] : [])]; return kinds.flatMap((_, o) => s.map((x, i) => kinds[(i + o) % kinds.length](x)));
  }
  pick(n: number): TrackId { const l = this.list(); return l[Math.abs(n) % l.length]; }
  /** Boss 戰：同一局固定同一首；版本跟著音樂包，混合時由種子決定 */
  boss(n: number): TrackId {
    const i = Math.abs(n), id = BOSS_IDS[i % BOSS_IDS.length];
    const k = S.pack === 'mix' ? Math.floor(i / BOSS_IDS.length) % (hasArr('noon') ? 3 : 2) : ['orig', 'remix', 'arr'].indexOf(S.pack); return k === 1 ? remix(id) : k === 2 ? arr(id) : id;
  }
  /** 首頁：歌單裡有〈午後〉就用它的首頁版，否則用歌單第一首 */
  home() {
    this.open = false; const l = this.list();
    this.sound.play(l.includes('noon') ? 'home' : l.includes('noon_r') ? 'noon_r' : l[0]); this.sound.setIntensity(0);
  }
  /** 選單關上：試聽結束，回到首頁的配樂 */
  closed() { if (this.open) this.home(); }

  private get now(): TrackId { const x = this.sound.track; return x === 'home' ? 'noon' : x; }
  private audition(id: TrackId) { this.sound.play(id, false, true); this.sound.setIntensity(0.8); }
  act(a: string) {
    const [k, v] = a.split(':'), all = S.songs.length === SONG_IDS.length;
    if (!k) { this.open = true; this.show(); void this.stash.count(); return; }
    if (k === 'save') { if (!this.stash.done) void this.stash.toggle(); return; }
    if (k === 'unsave') { void this.stash.clear(); return; }
    if (k === 'phase') this.sound.setPhase(+v as Phase);
    else if (k === 'try') { if (this.sound.track === v) { this.home(); this.open = true; } else { const ph = this.sound.stage, same = baseOf(this.sound.track) === baseOf(v); this.audition(v as TrackId); if (same) this.sound.setPhase(ph); } }
    else if (k === 'pack') {
      S.pack = v as typeof S.pack;
      // 換包立刻聽得到差別：正在播的歌換成同一首的另一個版本
      const s = songOf(this.now); if (s && S.pack !== 'mix') this.audition(S.pack === 'remix' ? remix(s) : S.pack === 'arr' ? arr(s) : s);
    } else if (k === 'use') {
      const id = v as SongId, on = S.songs.includes(id);
      if (on && S.songs.length === 1) { this.host.toast(t('keepOne')); return; }
      S.songs = SONG_IDS.filter(x => (x === id ? !on : S.songs.includes(x)));
    } else if (k === 'all') S.songs = all ? [songOf(this.now) ?? S.songs[0]] : [...SONG_IDS];
    persist(); this.host.redraw(() => this.show());
  }

  /** 重編版正在下載或下載不到；其他時候空白 */
  private status() { const s = this.sound; return !s.track.endsWith('_a') || s.arranged ? '' : s.loading === 'load' ? ` ${t('arrLoad')}…` : s.loading === 'fail' ? ` ${t('arrFail')}` : ''; }
  /** 先下載全部音樂：一列，進度直接寫在上面 */
  private saver() {
    if (!canStash) return ''; const { have, all, state, done } = this.stash, p = { n: Math.max(0, have), m: all };
    if (done) return `<div class="row stash"><span>${t('svOk')}<small>${t('svOkD')}</small></span><button class="chip" data-a="music:unsave">${t('svDel')}</button></div>`;
    return `<button class="row stash" data-a="music:save"><span>${t('sv')}<small role="status">${state === 'load' ? t('svGo', p) : state === 'fail' ? t('svFail', p) : have > 0 ? t('svMore', p) : t('svD', { n: STASH_MB })}</small><i style="transform:scaleX(${(p.n / all).toFixed(3)})"></i></span><span class="more">${this.host.ic(state === 'load' ? 'M8 5.5v13M16 5.5v13' : 'M12 4v11M7 10.5l5 5 5-5M5 20h14')}</span></button>`;
  }
  private show() {
    const { ic, head, sheet, bars } = this.host, now = this.now, vol = Math.round(S.music * 100), all = S.songs.length === SONG_IDS.length;
    const cur = songOf(now), listen = (id: TrackId, label: string) => `<button class="chip" aria-pressed="${now === id}" aria-label="${t('tryIt')} ${songName(id)}" data-a="music:try:${id}">${ic(now === id ? 'M8 5.5v13M16 5.5v13' : 'M8 5l11 7-11 7z')}${label}</button>`, chips = (id: SongId | BossId) => listen(id, t('v_orig')) + (hasRemix(id) ? listen(remix(id), t('p_remix')) : '') + (hasArr(id) ? listen(arr(id), t('v_arr')) : '');
    sheet(`${head('musicMenu')}<div class="np now"><span>${songName(now)}<small>${this.status()}</small></span><div aria-hidden="true">${'<i></i>'.repeat(bars())}</div></div>
    <div class="scroll" data-k="music"><button class="row lnin" data-a="lanes"><span>${t('ln')}<small>${t('ln_d')}</small></span><span class="more">${ic('M5 12h13M12 5.5 18.5 12 12 18.5')}</span></button><div class="mtop"><label class="row"><span>${t('music')}</span><input type="range" min="0" max="100" value="${vol}" style="--v:${vol}%" data-r="music"></label>
    <div><h3>${t('pack')}</h3><div class="chips">${PACKS.map(p => `<button class="chip" aria-pressed="${S.pack === p}" data-a="music:pack:${p}">${t(`p_${p}`)}</button>`).join('')}</div>${S.pack === 'arr' || S.pack === 'mix' && hasArr('noon') ? `<p class="note">${t('arrSize')}</p>` : ''}</div></div>${this.saver()}
    <div class="trh"><h3>${t('tracks')}<small>${S.songs.length}/${SONG_IDS.length}</small></h3><button class="chip" data-a="music:all">${t(all ? 'pickOne' : 'pickAll')}</button></div>
    <div class="trs">${SONG_IDS.map(id => { const on = S.songs.includes(id); return `<div class="tr${cur === id ? ' on' : ''}"><button class="ck" role="checkbox" aria-checked="${on}" data-a="music:use:${id}"><i>${on ? ic('M5.5 12.5l4.5 4.5 8.5-10') : ''}</i><span>${t(id)}</span></button>${chips(id)}</div>`; }).join('')}</div>
    <h3 class="bossh">${t('bossSongs')}</h3><div class="trs">${BOSS_IDS.map(id => `<div><div class="tr"><span class="ck">${t(id)}</span>${chips(id)}</div>${baseOf(now) === id ? `<div class="phs">${([0, 1, 2] as const).map(p => `<button class="chip" aria-pressed="${this.sound.stage === p}" data-a="music:phase:${p}">${t(`ph${p}`)}</button>`).join('')}</div>` : ''}</div>`).join('')}</div></div>`);
  }
}
