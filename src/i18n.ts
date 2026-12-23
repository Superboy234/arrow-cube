import { data } from './store.ts';
const T = {
  tagline: ['讓每一支箭都飛出去', 'Let every arrow fly'],
  level: ['第 {n} 關', 'Level {n}'], play: ['開始', 'Play'], resume: ['繼續', 'Resume'],
  daily: ['每日一題', 'Daily'], free: ['自選', 'Free play'], levels: ['關卡', 'Levels'], settings: ['設定', 'Settings'],
  streak: ['連續 {n} 天', '{n}-day streak'], done: ['今天已完成', 'Done today'],
  flat: ['平面', 'Flat'], pic: ['圖形', 'Shapes'], cube: ['立方', 'Cube'], fold: ['翻稜', 'Over the edge'],
  flatD: ['最純粹的箭陣', 'The pure puzzle'], picD: ['愛心、貓、月亮…', 'Hearts, cats, moons…'],
  cubeD: ['衝到面的邊緣就起飛', 'Arrows bend around edges and lift off at the rim'],
  foldD: ['箭會翻過一條稜，衝完下一面才起飛', 'Arrows cross one edge and clear the next face too'],
  d0: ['輕鬆', 'Easy'], d1: ['普通', 'Medium'], d2: ['困難', 'Hard'], d3: ['極限', 'Extreme'],
  music: ['音樂', 'Music'], sfx: ['音效', 'Sound'], haptic: ['震動', 'Haptics'],
  hTick: ['iPhone 瀏覽器只開放單次輕觸感，點中箭時會有一下', 'iPhone browsers only allow a single tick, felt when you tap an arrow'],
  hNone: ['這台裝置或瀏覽器不支援震動', 'Not supported on this device or browser'],
  silent: ['iPhone 開著靜音模式時不會有聲音', 'Silent mode on iPhone also mutes the game'],
  theme: ['配色', 'Colours'], auto: ['隨章節', 'By chapter'], harbor: ['深港', 'Harbor'], morning: ['清晨', 'Morning'], persimmon: ['柿子', 'Persimmon'], ink: ['墨', 'Ink'], market: ['夜市', 'Night market'],
  zen: ['不扣愛心', 'Unlimited hearts'], zenD: ['撞到也沒關係，但該關最多拿一顆星', 'Bumps are free, but you earn at most one star'],
  calm: ['減少動態', 'Reduce motion'], lang: ['語言', 'Language'], wipe: ['清除進度', 'Erase progress'], wipeQ: ['再按一次，所有進度都會清空', 'Tap again to erase all progress'],
  hint: ['提示', 'Hint'], view: ['回正', 'Recenter'], restart: ['重來', 'Restart'], home: ['回首頁', 'Home'], close: ['關閉', 'Close'], back: ['返回', 'Back'],
  next: ['下一關', 'Next level'], again: ['再玩一次', 'Play again'], another: ['再來一題', 'Another one'], share: ['分享這關', 'Share'], copied: ['連結已複製', 'Link copied'],
  win3: ['箭無虛發', 'Flawless'], win2: ['漂亮', 'Nicely done'], win1: ['清空了', 'Cleared'],
  time: ['時間', 'Time'], combo: ['最長連發', 'Best streak'], arrows: ['箭數', 'Arrows'],
  loseT: ['愛心用完了', 'Out of hearts'], loseD: ['還剩 {n} 支箭', '{n} arrows left'], revive: ['補滿愛心，接著解', 'Refill and carry on'],
  left: ['剩 {n} 支', '{n} left'], lockT: ['再放走 {n} 支才會解鎖', 'Unlocks after {n} more'],
  c1: ['點一下箭，讓它飛出去', 'Tap an arrow to send it off'],
  c2: ['前面有東西擋著就飛不出去，先放走擋路的', 'A blocked arrow can’t leave. Clear the way first'],
  c3: ['按住箭不放，可以先看它的路線', 'Press and hold an arrow to preview its path'],
  c4: ['拖曳來轉動，隔著表面看得到背面的箭', 'Drag to turn it. You can see the far side through the glass'],
  c5: ['這裡的箭會翻過稜線，衝完下一面才起飛', 'Here arrows cross the edge and run over the next side too'],
  c6: ['褪色的箭上了鎖，數字是還要先放走幾支', 'Faded arrows are locked. The number is how many must leave first'],
  c7: ['雙指可以放大', 'Pinch to zoom'],
  hintStar: ['用過提示，這關最多兩顆星', 'With a hint, two stars at most'],
  noGl: ['這個瀏覽器沒有開啟 WebGL，沒辦法顯示遊戲', 'WebGL is unavailable, so the game can’t be shown'],
  shareTxt: ['「箭頭方塊」{l}，{s}，{t}', 'Arrow Cube — {l}, {s}, {t}'], chapter: ['第 {n} 章', 'Chapter {n}'], locked: ['尚未開放', 'Locked'], hearts: ['剩 {n} 顆愛心', '{n} hearts left'],
} as const;
export type Key = keyof typeof T;
export function t(k: Key, v: Record<string, string | number> = {}): string {
  return T[k][data.settings.lang === 'zh' ? 0 : 1].replace(/\{(\w)\}/g, (_, x) => String(v[x] ?? ''));
}
