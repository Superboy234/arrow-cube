/** 更新紀錄，最新的放最前面；第一筆的版本就是現在的版本。每次上線都要加一筆，並同步 package.json。 */
export interface Release { v: string; date: string; zh: string[]; en: string[] }
export const LOG: Release[] = [
  { v: '1.6.0', date: '2026-12-23',
    zh: ['箭的模型更圓滑，畫面解析度提高', '修正卡頓一次之後畫面就一直變模糊', '有新版本會自動換上，不再停在舊版', '遊玩時顯示曲名，旁邊的長條圖跟著音樂跳', '加上版本號與更新紀錄'],
    en: ['Smoother arrow models at a higher resolution', 'Fixed graphics staying blurry after one slow moment', 'New versions now load automatically', 'The current tune is shown while playing, with live level bars', 'Added a version number and update log'] },
  { v: '1.5.0', date: '2026-12-23',
    zh: ['新增四首配樂：快樂頌、卡農、吉姆諾佩、小步舞曲'],
    en: ['Four new tunes: Ode to Joy, Canon, Gymnopédie and Minuet'] },
  { v: '1.4.0', date: '2026-12-23',
    zh: ['連動的兩支箭之間畫出鎖鏈，每局的組數也變多', '找回明亮的箭色，以及起飛、清面、過關的特效', '配樂改用真實樂器的取樣', '藏了一些東西，等你發現'],
    en: ['Linked arrows are joined by a visible chain, with more pairs per puzzle', 'Brought back the bright arrow colours and the launch, face-clear and win effects', 'Music now uses sampled instruments', 'Hid a few things for you to find'] },
  { v: '1.3.0', date: '2026-12-23',
    zh: ['主玩法回到最單純的點箭清空', '鑰匙、連動、彎道、齊發、掉頭改成獨立玩法', '新增線框幾何、網點、光暈與素面背景'],
    en: ['The main game is back to simply tapping arrows away', 'Keys, Linked, Bends, Volley and Reverse are now separate modes', 'New wireframe, dots, glow and plain backgrounds'] },
  { v: '1.2.0', date: '2026-12-23',
    zh: ['新增限時衝刺、成就、箭的樣式與場景背景', '鍵盤快捷鍵可以自訂', '修正滑鼠繞圈時方塊會歪掉'],
    en: ['Added Rush, medals, arrow styles and scenic backgrounds', 'Customisable keyboard shortcuts', 'Fixed the cube tilting when dragged in circles'] },
  { v: '1.1.0', date: '2026-12-23',
    zh: ['改名「箭頭方塊」，主角換成半透明的正方體', '重寫配樂'],
    en: ['Renamed, with a translucent cube as the star', 'Rewrote the music'] },
  { v: '1.0.0', date: '2026-12-23', zh: ['第一版'], en: ['First release'] },
];
export const VERSION = LOG[0].v;
