# 待做的巧思（做完就刪掉這個檔，不要併進 main）

## 重來就是倒帶：箭怎麼飛走就怎麼飛回來

**位置**：遊玩中確認「重來」後、失敗面板的「重來」、結算的「再玩一次」。只在同一題重開時出現；衝刺、Boss、安靜模式、還沒放走任何箭時照舊。改 src/main.ts 的 start、src/render/scene.ts、src/audio.ts。

玩家看到：畫面不暗掉，方塊角度不變，放走的箭從畫面外沿原路滑回自己的格子，最後走的最先回來，0.6 秒內全部歸位，進度條同時縮回去，撥音由高往低。

做法：
1. main.ts 的 start：在 setup 之前先算 again = fresh && g && !g.demo && ref.mode !== 'rush' && !g.level.layer && !S.calm && g.gone.size > 0 && stage.level === g.level && refKey(g.ref) === refKey(ref)。成立時記下 order = [...g.gone].reverse()（Set 本來就依放走先後）與 was = g.gone.size / n，level 直接沿用 g.level，不再 take。
2. again 成立時不走 swap：手動 ++busySwap、清掉 badges、badgeEls、chains，再做 insets()、stage.autoSpin = 0、stage.rewind(level, order)。HUD 重建後先把 #prog 設成 scaleX(was)，讀一次 offsetWidth，再 paintHud()，現有的 .4s 過渡就會自己縮回去。makeBadges 延到 600 毫秒後（檢查 g === game）；prepare 與 intro 的計時照舊。
3. scene.ts 加 rewind(level, order)：先存 yaw、pitch、zoom、panX、panY，呼叫 load(level, new Set(), false)。gone 一定要傳空集合，因為 arrows.bake 會略過 gone 的箭，不烘就畫不出靜止的樣子。再還原視角並 orient()，zoomT = 1、panTX = panTY = 0，讓它自己滑回。order 裡的箭設 mode = 'back'、t = 0、delay = 序號 / order.length × 0.26。
4. Mode 加 'back'，onBoard 也要算進去。frame 裡 t < delay 時不 pose（剛載入時參數是 0，本來就看不見），但要讓 busy 保持 true。之後 u = (t - delay) / 0.34，shift = (track.exit + 12) × (1 - u)³，最後兩成疊一個 PULL 大小的小頓，u ≥ 1 改回 rest。不要用 travel 的反函數，它光加速就要 0.4 秒，排進 0.6 秒太擠。不開光尾、碎片、後座力。
5. 格點：load 之後把 order 的格子 aShow 設回 -9（看得見），該箭歸位時設 1e9，並標 needsUpdate。
6. setInsets 加選用參數 ease：先記舊的 fit 與 baseX、baseY，換完後 zoom *= 舊fit / 新fit、pan += 舊base - 新base，目標設 1 與 0，用現有緩動滑過去。從失敗或結算面板重來時取景才不會跳。第 4 項也用這個。
7. audio.ts 加 rewind(n)：min(n, 6) 個 kalimba，tone 由 climb(n) 往下排，間隔 0.05 秒，再配一聲 whoosh。同一題的歌不變，sound.play 會直接返回，配樂不會斷。

## 沒解完的那顆方塊，在首頁等你

**位置**：有未完成進度時的首頁，以及按「繼續」或直接點那顆方塊的那一刻。只限立方與翻稜；Boss、平面、圖形照舊用隨機方塊。src/main.ts 的 loadDemo、goHome、start、loop 與 pointerup。

玩家看到：首頁中央慢慢轉的就是自己剛才那顆，走掉的箭不在，撞過的留著記號，它不會自己放箭。按「繼續」或點那顆方塊，首頁文字退開，同一顆方塊轉回正面，原地接著玩，中間沒有淡出。沒有存檔時，首頁跟現在一樣自己放箭。

做法：
1. 把 start 裡讀存檔的三行（gone、faces、occ、failed、gold、energy、hearts 等）抽成 restore(g, save)，loadDemo 與 start 共用，避免兩份走樣。
2. 加模組變數 waiting。loadDemo 先看 saved()，kind 是 cube 或 fold 且不是 Boss，就用 take(specFor(r)) 建 g（demo = true）、restore、waiting = true；stage.level 已是同一關就不重新 load，否則 stage.load(level, g.gone) 再補 markFailed 與 makeBadges。其他情況 waiting = false，走原本流程。
3. goHome 時若畫面上就是這一關，不走 swap，直接換介面、setInsets(ease) 並開始自轉，離開也不淡出。
4. loop 的自動放箭加上 !waiting。pointerup 裡 g.demo && waiting 且點到箭時改呼叫 act('play')，不進 tap，首頁不會動到進度。
5. start 不是 fresh 且 stage.level === level 時跳過淡出與 load：autoSpin = 0、setInsets(ease)、stage.home()、makeBadges()，其餘照舊。這條「原地接手」的路徑跟第 1 項共用。
6. 首頁配色改抽成 homeChapter()：waiting 時用 chapterOf(r)，否則用現在的算法。目前 goHome、bg、theme 三處都寫死 data.next，要一起換，進場才不會跳色。

## 沒心了，音樂沉到水裡；接著解就浮上來

**位置**：「愛心用完了」面板升起時，以及按「補滿愛心，接著解」的那一刻。src/audio.ts 的 attach，src/main.ts 的 lose 與 revive。

玩家聽到：面板升起時配樂變悶，像沉到水面下，長條圖右半邊跟著趴下。按「接著解」，聲音一下子變亮，三顆心由左到右各彈一下，各配一個往上的音，0.4 秒內補滿，箭當下就能點，不用等。

做法：
1. attach() 在 music 與 duck 之間、musicRev 與 rev 之間各放一個 lowpass，平常 20000 Hz、Q 0.5。scope 改接在低通後面，長條圖才會跟著反應。
2. 加 sink(on)：兩個低通的 frequency 先 cancelScheduledValues，on 時 setTargetAtTime(420, t, 0.16)，off 時 setTargetAtTime(20000, t, 0.1)。
3. lose() 開頭呼叫 sink(true)，sound.lose 走音效通道，仍然清楚。revive 呼叫 sink(false)。重來與回首頁由上一項的 clear() 統一解除：同一題重來時 sound.play 會因為歌沒變而直接返回，不能只靠它。
4. 補心：revive 照舊先設 hearts = 3 並 paintHud()，再把三個 #hearts svg 加上 off，第 i 顆在 i × 120 毫秒拿掉 off、加上 pop，並呼叫 sound.star(i)、haptics.star()。中途 HUD 重畫會直接變成滿心，不會壞。計時器要檢查 g 沒換。安靜模式不排隊，直接滿心加一個音。

## 核心打爆的那一下，音樂也被打斷

**位置**：Boss 戰第三下打中核心的瞬間，到勝利旋律之後。src/main.ts 的 strike，src/audio.ts。

玩家聽到：核心碎開、畫面定格的同一刻，戰鬥曲瞬間全靜，只剩重擊的餘音散掉。約半秒後過關旋律在安靜裡響起，配樂再從最輕的層次慢慢回來。

做法：
1. audio.ts 加 hush()：t = now，對 this.music.gain 與 this.musicRev.gain 都做 cancelScheduledValues(t)、setTargetAtTime(0, t, 0.015)，再 setTargetAtTime(musicVol × 0.62, t + 1.75, 0.5)；同時 intensity = 0、level = 0.12。
2. 靜音放在 music 與 musicRev 這兩個總音量上，不要放在 deck 的 out 與 rev：tick 每小節都會重設 deck 音量，聲音會偷跑回來。這樣也不必暫停 pump，拍子不會斷，長條圖會自己跟著趴下。
3. 音效走 sfx，不受影響；配樂已經進到殘響裡的尾音會自然散掉，正好是要的空間感。
4. strike 的 last 分支在 paintHud() 之後呼叫 sound.hush()，順序不能反，paintHud 會把強度設回接近 1。win(120) 的時間不動，過關旋律本來就落在 0.55 秒後。
5. 加一個 clear()：取消兩個總音量的排程，0.1 秒內回到 musicVol × 0.62，並解除下一項的低通。start 與 goHome 開頭都呼叫，靜默期間離開才不會把下一首也悶掉。
6. volumes() 設值前先 cancelScheduledValues，免得這時調音量被舊排程蓋掉。

只用在 Boss 最後一擊，其他地方都不要用。

## 首頁的方塊跟著音樂放箭

**位置**：沒有未完成進度、停在首頁沒碰畫面時，方塊自己拆自己的那段展示。src/main.ts 的 loop，src/audio.ts。

玩家看到：首頁的箭正好落在配樂的拍子上飛走，快歌兩拍一支，慢歌一拍一支，密度跟現在差不多。沒有任何說明。

做法：
1. audio.ts 加 toBeat(min, lead = 0)，回傳毫秒：沒有 ctx、ctx.state 不是 running、musicVol ≤ 0.001 時回傳 null。否則 T = 60000 / bpm，ms = (1 - beat()) × T - lead，小於 min 就一直加 T。
2. loop 裡放完一支後的 demoAt = now + 950 改成 now + (sound.toBeat(750, 75) ?? 950)。lead 75 毫秒是起飛前往後縮的時間（T_PULL），這樣衝出去的那一刻才在拍上。
3. 750 是照現有曲速挑的：首頁曲 74 拍約 0.81 秒一支，100 拍 1.2 秒，134 拍 0.9 秒，150 拍 0.8 秒。
4. 背景的 pulse('launch') 本來就跟著箭，會一起對上。

原案「第八拍停一下、下一拍補兩支」拿掉，看起來會像卡住。

