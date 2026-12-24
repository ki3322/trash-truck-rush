# 垃圾車來了！Trash Truck Rush Taiwan

> 台灣人的極限運動 — 用第一人稱視角在巷子裡追著垃圾車跑，邊閃障礙邊把垃圾袋丟進車斗，看你能撐多久！

手機直向為主的 HTML5 網頁遊戲（Three.js 第一人稱 3D 畫面 + Phaser 3 介面 + TypeScript + Vite）。免下載、免註冊，所有美術與音效都由程式即時繪製／合成，不依賴任何外部素材。

開發規格（優化後的 prompt）見 [PROMPT.md](PROMPT.md)。

## 快速開始

需要 Node.js 20 以上。

```bash
npm install
npm run dev          # 本機開發 http://localhost:5173（--host 可用手機連同一 Wi-Fi 測試）
npm test             # 單元測試（Vitest）
npm run test:coverage
npx playwright install chromium-headless-shell   # 第一次跑 E2E 前
npm run test:e2e     # E2E 測試（Playwright，會自動啟動 dev server）
npm run build        # 型別檢查 + 正式建置到 dist/
npm run preview      # 預覽正式建置
```

## 操作說明

無限關卡的第一人稱追車：垃圾車在前面一路開、越開越快，你被甩開超過 32 公尺就結束。

| 動作 | 手機 | 電腦 |
|---|---|---|
| 換車道（3 條） | 點左下角 ◀ ▶ | `A` / `D`（或 ← →） |
| 丟垃圾 | 在畫面上**往上滑**：滑越長丟越遠、左右滑瞄準，放開就丟。只點一下不滑不會浪費垃圾袋 | 滑鼠按住往上拖再放開，或按住 `空白鍵`（力道來回跑）在準星變綠時放開 |

- 準星紅色＝不會進、綠色＝會進、金色＝完美命中。力道滑到一半左右剛好是垃圾車的距離，接近時會自動吸附。
- 跑過粉紅色垃圾袋就會撿起來（最多拿 5 袋）；黃色能量飲料會讓你衝刺追近 8 公尺。
- 每丟進一袋追近 5 公尺（完美 7 公尺）。連續命中有倍率（每袋 +0.25，最高 ×5），沒丟進或撞到東西就歸零。
- 撞到機車、鞋櫃、阿嬤會被甩開 4.5 公尺。垃圾車會換車道，障礙物不會出現在垃圾車的車道上，而且每一排一定留一條路。
- 垃圾袋打到車頂或車斗後壁會反彈，彈進去一樣算，還有「反彈進車」+150。

## 手機優先設計

- **雙拇指操作**：左手點 ◀ ▶ 換車道、右手往上滑丟垃圾，兩個動作可以同時進行；第一次玩會出現操作提示。
- **填滿長螢幕**：邏輯畫面寬 720，高度依手機比例在 1280～1600 之間自動調整（19.5:9 手機不會有上下黑邊），HUD 貼齊上緣、按鈕貼齊下緣。
- **避開瀏海與 Home 條**：遊戲區域扣掉 `safe-area-inset`。
- **震動回饋**（Android）：撞到障礙、撿到東西、反彈、命中都會震；首頁可關閉。iOS Safari 不支援震動，所以不顯示開關。
- **防誤觸**：禁止雙指縮放、雙擊縮放、長按選單、下拉重新整理；橫拿手機會提示轉成直向。
- **加入主畫面**：附 PWA manifest 與圖示，從主畫面開啟可全螢幕遊玩。
- **音效解鎖**：第一次觸控畫面任何地方就解鎖 iOS 音效。

## 部署到 Cloudflare Pages

**方法 A：連接 Git（推薦）**
1. 將專案推到 GitHub / GitLab。
2. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git。
3. Build command：`npm run build`；Build output directory：`dist`；環境變數 `NODE_VERSION=20`（可選 `VITE_GA_ID`）。

**方法 B：直接上傳**
```bash
npm run build
npx wrangler pages deploy dist --project-name trash-truck-rush
```

`public/_headers` 會設定基本安全標頭與靜態資源快取；`vite.config.ts` 使用相對路徑 `base: './'`，放在子路徑也能運作。

### GA4（可選）
在 `.env` 或 Cloudflare 環境變數設定 `VITE_GA_ID=G-XXXXXXX` 才會載入 GA4；未設定時 `track()` 為 no-op，不影響遊戲。只送遊戲數據（難度、分數、時間等），不收集個資。若在需要同意的地區上線，請先加上同意機制再設定此變數。

## 專案架構

```
src/
├── config/        平衡參數（runConfig）、畫面與垃圾車尺寸（gameConfig）、難度（difficultyConfig）、文案（texts）
├── run/           純邏輯：model（整局狀態與計分）、flight（垃圾袋飛行與反彈）、spawner（障礙與道具）、
│                  truckPath（垃圾車換車道路線）、aimInput（滑動轉成力道與方向）、geometry
├── three/         Three.js：World3D（疊在 Phaser 底下的 3D 圖層）、RunWorld3D（街道、垃圾車、障礙、手上的垃圾袋）、models、textures
├── systems/       TitleSystem、ChallengeSystem、StorageSystem、GameFlow；以及 Audio / Share / Analytics
├── objects/       首頁、開場、結算用的 2D 程式繪圖（Player、GarbageTruck、Scenery）
├── scenes/        Boot → Menu → Intro → Run（+ RunHud）→ Result；「再追一次」直接回到 Run
├── ui/            Button、Overlay/Toast、theme、view
├── state.ts       跨場景的存檔與選項
└── main.ts
tests/             Vitest 單元測試（追車規則、飛行與命中、障礙生成、稱號、存檔、挑戰參數、分享、狀態機）
e2e/               Playwright E2E（三種難度由機器人實際玩一局、觸控滑動丟垃圾、鍵盤操作、結算與重玩、挑戰連結、localStorage 被封鎖）
```

設計重點：
- **規則與畫面分離**：`src/run/` 完全不依賴 Phaser 或 Three.js，每一步都回傳新的狀態；3D 畫面只負責把狀態畫出來。
- **可預測物理**：固定時間步長（1/120 秒）的拋物線與反彈，在垃圾車的移動座標系計算；瞄準準星和實際飛行用同一套 `stepFlight()`，所以「準星綠了就會進」。
- **可重現關卡**：垃圾車路線、障礙與道具都由種子決定，挑戰連結帶種子，朋友跑的是同一條路。
- **3D 疊在 2D 底下**：Three.js 畫布在下層，Phaser 畫布透明疊在上面負責分數、按鈕和觸控。

## 調整平衡

全部在 `src/config/runConfig.ts` 與 `src/config/difficultyConfig.ts`：
車道寬、追近／被甩開的公尺數、障礙密度隨距離的成長、丟擲角度與吸附範圍、連中倍率、星等與稱號門檻；
各難度的垃圾車速度、加速度、被甩開的速度和投入口大小。修改後跑 `npm test` 與 `npm run test:e2e`。

## 已完成功能

- 首頁（動畫標題、垃圾車、主角）、玩法說明、最佳紀錄、難度選擇、音效／震動開關、免責聲明
- 可跳過的開場劇情（滑手機 → 聽到垃圾車 → 抓垃圾袋衝出門）
- 第一人稱 3D 巷弄：公寓、招牌、三線道、會換車道的垃圾車；跑步時鏡頭晃動、換車道時傾斜、撞到時震動
- 無限追車：垃圾車越開越快、障礙越來越密；距離條與「快丟！」紅框警示
- 三種障礙（機車、鞋櫃、阿嬤）、兩種道具（垃圾袋、能量飲料）
- 往上滑丟垃圾：3D 落點準星（紅／綠／金）、自動吸附、車頂與後壁反彈
- 計分：每跑 1 公尺 1 分；命中 100 分＋距離加成，完美 ×1.5，連中倍率最高 ×5，反彈 +150；1–3 星評價
- 遊戲中即時顯示離最高分（或朋友分數）還差多少，破紀錄當下會提示
- 結算：10 種稱號、搞笑評語、各項統計；「再追一次」不重看開場，直接回到街上
- 1080×1080 成績圖、Threads 分享（Web Share API 附圖，或 Threads intent＋自動複製文案）、下載圖片、挑戰連結
- 好友挑戰：相同難度與路線種子，結算時顯示是否贏過朋友
- localStorage 本機紀錄（分難度），帶版本與 schema 驗證，無法使用時自動改存記憶體；舊版存檔只沿用音效與震動設定
- 垃圾車音樂：每局依種子播放貝多芬〈給愛麗絲〉或巴達婕芙絲卡〈少女的祈禱〉（皆為公眾領域樂曲，用 Web Audio 即時合成），被甩得越遠節奏越快
- GA4 事件介面（未設定時不載入）

## 已知問題與限制

- 需要 WebGL；不支援的裝置會顯示提示並回到首頁。
- 桌面會左右留邊（以手機直向為主，尚未做寬螢幕版面）。
- 高解析度手機上文字略有柔化：Phaser 3.90 沒有渲染倍率設定，畫布以 720 寬邏輯解析度放大顯示。
- PWA 尚未加入 Service Worker，所以沒有離線遊玩。
- 圖片分享到 Threads：多數手機瀏覽器透過系統分享選單可直接附圖；桌面與部分瀏覽器只能開啟 Threads 發文頁並帶入文字，需手動附上下載的圖片。
- 挑戰連結資料可被修改，僅供趣味比較，不具防作弊能力。
- 角色與場景皆為程式產生的低多邊形模型與貼圖，尚未使用正式美術素材。
- 〈少女的祈禱〉主旋律是憑記憶編寫，未對照樂譜；旋律資料在 `src/config/tunes.ts`，若聽起來不對可直接修正音符。
- 平衡參數經自動化測試與機器人試玩驗證，仍建議實際找玩家測手感後微調。

## 後續擴充建議

- 全台排行榜（Cloudflare D1 / KV＋Workers，搭配伺服器端重播驗證）
- 角色造型（拖鞋、睡衣、阿伯、學生）與垃圾袋款式，可做成解鎖獎勵
- 更多關卡：雨天（地板滑）、颱風天（側風）、資源回收車同時出現（要丟對車）
- 每日挑戰（以日期為種子），配合分享
- 寬螢幕桌面版面、PWA 離線遊玩
- 以正式 3D 模型與貼圖取代程式產生的模型
