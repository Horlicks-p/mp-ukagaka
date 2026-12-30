# 芙莉蓮冬服 shell：工作區

## 像素實驗交接（experiment/frieren-pixel-blend）

本分支沿用 `experiment/frieren-pixel-cleanup`（`a20058b`）的第一輪 Lab 減色，加入 `914aa22` 冬服色盤的銀髮高光與圍巾中間藍。第二輪色塊修整只產生候選圖。前台像素對齊預設關閉。目標是保留原畫，減少角色移動時的細節跳動。RO 原圖供比較像素結構，沒有固定色數目標。

**先重現結果。** 從專案根目錄執行以下指令。新環境若缺少 Node 相依套件，先執行 `npm --prefix tools/node ci`。瀏覽器測試預設使用已安裝的 Chrome。這組測試不需要本機 RO 圖庫或 Python。

```powershell
npm --prefix tools/node run build
node tools/node/test-frieren-shell-smoke.js
node tools/shell-winter/test-alignment.js
```

開啟 `tools/shell-winter/out/alignment/index.html` 比較截圖。`out/` 是本機產物，換電腦後需重建。若要重跑下方的色塊實驗，請先確認本機有 `v2.46.5` 標籤。原始冬服的 43 張 SVG 合計 10,407,838 bytes，第一輪減色後為 5,354,675 bytes，局部調色與翻書衣縫修正後為 5,285,486 bytes。

**目前基準。** 在 Chrome 159 的獨立容器測試，裝置像素比為 1、1.25、1.5、2。睜眼低頭的眼部差異比例從 1.39%–8.69% 降到 0%，閉眼從 0.79%–7.61% 降到 0%–0.08%。0% 只代表測區內沒有達到門檻的差異。此結果限於兩對待機姿勢。保留 `v2.46.5` 的瞳孔補色、袖口與寶箱修正。

**建議研究順序**

1. 用冬服在實際 WordPress 頁面切換對齊模式。檢查非整數位置、縮放、跨螢幕、深淺背景及 Firefox、Safari。特別看第 147 列附近、髮尾、瞳孔和裝飾點擊，記錄截圖、眼部差異與邊緣對比。
2. 從睡眠呼吸開始，量出每幀相對基準的整格位移及固定區域。分別評估醒來、擺頭和翻書。只補償能確認為平移的區域，保留手、紙張和眼神的動作。若不同序列需要不同分界，可將位移和分界寫進素材描述，取代前台的幀號判斷。
3. 長時間比較兩種模式的幀間隔、記憶體及耗電。檢查快速切換角色、調整視窗與 Canvas 失效時的回復。確認改善不靠模糊細節，並保留原本的 SVG 顯示路徑。
4. 若靜態線條仍顯零碎，按髮絲、圍巾、衣摺分區比較色階與階梯。將家中的降色分支作為獨立對照，使用相同原稿和倍率。先觀察三格間距與細節的關係，再決定是否採用局部修整。

冬服版的像素畫由 Claude、Codex、Gemini 輪流畫。這份說明是交接用的：照著做，任何一方都能接續上一個人的進度。

## 原則

- **待機與閉眼的基準是 `reference/winter-2-new.png`**。`book-frames.py` 產生 `idle-00-redraw.svg` 和 `idle-blink.svg`。正式翻書採用 `book-svg/frames/` 的 14 張定稿，已完成眼睛、膚色、手腕及書封修整。
- **初版待機圖由原稿轉換。** 原始 `フリーレンｰ冬服(2).jpeg` 存在 `reference/winter-2-source.jpeg`。先去背並對齊現有座標，再沿用 `tools/frieren-svg/pix.py` 將色塊輸出成 SVG 路徑。疊圖版保留作對照。
- **格子是 208×328，跟現有 SVG 完全相同。** 一格就是一個像素，座標從左上角 (0,0) 算起。
- **沿用冬服原稿的色塊。** 取樣維持原圖的輪廓、臉和服裝。輸出時從冬服圖本身取得 256 色，以保留圍巾的藍色和大衣的淺色。
- **寶箱不是椅子。**
- 不動 `ghost/Frieren/shell/Frieren/` 裡的任何檔案，冬服另外輸出。

## 檔案

| 路徑 | 用途 |
|---|---|
| `idle-00-redraw.svg` | 由基準圖轉換的待機圖。 |
| `book-frames.py` | 從基準圖產生 `idle-00-redraw.svg`（`defringe()` 會清掉混到基準圖米白背景的邊緣格，避免黑底出現白邊），再把 `flip-book-13/` 的影片畫面轉成 `book/` 的 13 幀，並把第 4–10 幀的米橘色袖口改成大衣袖，線條顏色取自另一隻手的袖子皺褶。閉眼圖也由它產生。需要 Pillow、NumPy、SciPy。 |
| `head-frames.py` | 產生只有頭在動的影格：待機（`idle/`）、看書擺頭（`read/`）和醒來（`wake/`）；若存在 `sleep-video-4/` 則改由 `sleep-frames.py` 產生 `sleep/`。先跑 `book-frames.py`。播放順序和時間寫在 `READ_PLAY`、`SLEEP_PLAY`。 |
| `sleep-frames.py` | 從 Gemini 呼吸影片挑出的 `sleep-video-4/` 影格產生 `sleep/winter-sleep-01..04.svg`（`out/sleep-frames.png`、`out/sleep.gif`）：量影片的呼吸高度（-1～+2 格），把 `idle-blink.svg` 的上半身照高度升降；大衣不取自影片，以免和待機圖不一致。 |
| `sleep-video-4/` | 從 `reference/gemini_generated_video_5cf1fc8a.mp4` 挑出的 4 張呼吸關鍵幀（0060、0069、0079、0086）。 |
| `head-layer.svg` | 從待機圖截出的頭部圖層（頭髮、耳朵、臉、圍巾），輪廓依 `reference/winter-2-head.png`。 |
| `idle-half.svg` | 半睜眼。照 `reference/eyes-closing-motion/frame_0163.png` 的形狀，用待機圖和閉眼圖的像素組成。 |
| `read-book-8/` | 看書擺頭挑選出的影片畫面：0150 是對位用的靜止畫面，影格採用 0155、0158、0160、0240、0169、0197、0200。0162–0168 和 0183–0189 是眨眼。 |
| `book/winter-book-NN.svg` | 舊版 13 幀，保留對照。 |
| `flip-book-13/` | 挑選出的 13 張影片畫面，檔名含原始影格編號。 |
| `book-gemini.py` | 新版翻書（第三次）：從 Gemini 翻書影片（`reference/gemini-book/`，110 格，不進 git、不公開）取第 1–67、74–110 格，修掉第 67 格起變長的圍巾與多翻的一頁，挑出 14 格（原始格號 1, 24, 28, 31, 37, 43, 49, 58, 76, 81, 86, 100, 105, 1，每格 150ms）寫到 `reference/gemini-book-picked/`。 |
| `reference/gemini-book-picked/` | `book-gemini.py` 的輸出：14 張影片尺寸畫面，檔名是序號＋原始格號。只讀寫 `PICK_NAMES` 指定的檔案，額外放入的 `00_winter clothes.png` 不參與排序或取樣。第 09–13 幀在右肩上方結束頭部合成，保留影片原本的袖線。 |
| `book-svg/` | `build.py` 用 `sample.py`、`grid.npz`、`frames.py` 和 `cuffs.png` 取樣合成底稿 `out/book-svg/draft.npy`，另從定稿 PNG 產生 `frames.npy`、GIF 與總覽圖。`--guides` 更新八倍格線稿。`--export --force` 會用取樣底稿覆寫手修定稿，執行前須另存備份。 |
| `book-svg/frames/` | 正式翻書來源共 14 張 208×328 透明 PNG。首尾與冬服待機相同。保留轉頭、眼神及翻頁動作，書封底緣全段固定。`export-shell.py --book-only` 在減色前用待機姿勢補齊第 12 幀右上扣子旁的衣縫（x=122，y=134–145），保留原始 PNG。只更新冬服的 `book/` 和 `assets.json` 裡的 `book_flip`。`check.py` 分別檢查取樣底稿、定稿及正式 SVG。 |
| `vectorize-idle.py` | **舊版，執行會蓋掉目前的待機圖。**讀取對位 PNG，以冬服色盤輸出上述 SVG。使用 Pillow 與 NumPy，和原 shell 共用色塊輸出器。 |
| `idle-blink.svg` | 冬服閉眼幀，眼睛取自 `reference/eyes-closed.png`，其餘是待機圖。 |
| `graft-blink.py` | **舊版，執行會蓋掉目前的閉眼圖。** 比對普通服的睜眼和閉眼 SVG，只把兩眼的變動及閉眼線帶入冬服，依冬服膚色校正。 |
| `frames.json` | 每一格冬服影格：用哪一張現有影格當底，依序疊哪些圖層 |
| `layers/*.txt` | 冬服圖層，純文字，可以直接手改（格式見下） |
| `layers/*.ops` | 對底圖的操作：還原原本的像素、把舊服裝的米橘色換成大衣色（格式見下） |
| `reference/winter-2-source.jpeg` | 冬服 (2) 原始 JPEG，1600×2524，可用於 Photoshop 調整。 |
| `reference/winter-2-grid.png` | (2) 取樣到 208×328 格子上的參考圖，可以逐格比對顏色 |
| `sample-reference.js` | 產生上面那張參考圖（需要 Microsoft Edge） |
| `draft-layer.js` | 從參考圖自動打底，產生一個圖層，只是底稿 |
| `compose.js` | 合成：輸出 `out/<影格>.svg` 和 `out/<影格>-preview.png` |
| `zoom.js` | 放大指定範圍，畫上座標格線（藍線每 10 格），三欄並排：原本／合成／參考 |

`out/` 不進 git，隨時可以重新產生。

## 圖層格式

```
# 註解
origin 40 96          第一列第一個字元落在格子的 (40, 96)
palette
A #f3eee6  # coat     一個字元對應一個顏色，# 後面是註解
B #8a3a34  # dark
rows
..AAAB..               '.' 不動底下的像素，'-' 擦成透明
```

## 操作檔格式（`.ops`）

```
restore 57 166 65 192                       框內（含邊界）恢復成原本影格的像素
recolor 54 158 80 171 #faf0ee #f3e0da ...   框內偏暖的米橘色依明暗換成色階（亮到暗），其他像素恢復原樣
```

`recolor` 很好用：舊服裝和大衣重疊的地方（例如袖口），換色就能保留原本的精細陰影，不必一格一格重畫。注意手也是暖色，框不要蓋到手。

圖層和操作檔都依 `frames.json` 列出的順序套用。

## 冬服 SVG 減色

`export-shell.py` 在套用眼睛、膚色與寶箱修整後，才用 `winter_palette.py` 處理要發佈的 43 張 SVG。工作區原稿保留完整色階。翻書取樣與匯出調色盤都讀取定稿 `book-svg/frames/winter-book-01.png`，避免從已減色的 SVG 反覆取樣。

- 採用 sRGB 轉 CIELAB（D65），以 ΔE76 衡量色差。先保留純黑，依使用量選出代表色。每個原色只合併到距離不超過 6 的最近代表色，超出範圍的新色保留。
- 鄰格投票完成後，以原色判定兩處局部調色。第 0–81 列內與 `#fefdfe` 相距不超過 6 的髮絲高光統一為冷白，第 95–131 列內的 `#85a7ce` 改用 `#7799c2`。座標從 0 開始。新增姿勢時，檢查第 81–83 列是否仍隔開瀏海與眼耳亮部。執行 `python tools/shell-winter/test_winter_palette.py` 檢查區域外的同色像素。
- 僅清理八鄰格全不透明、沒有同色鄰格、周圍至少五格同意換色的單點。新色相對原色的 ΔE76 上限為 8。這是有損減色，調高門檻前請比對眼睛、髮絲與圍巾。
- 同一位置出現同一原色時，所有影格都必須同意同一項修正，才會清除該點。即使使用 `--book-only` 也會讀取整套來源，但只寫入翻書影格與播放清單。更換基準圖或調整門檻時請完整匯出。

```bash
python tools/shell-winter/export-shell.py
python tools/shell-winter/book-svg/build.py
python tools/shell-winter/book-svg/check.py
node tools/node/test-frieren-shell-smoke.js
```

### 色塊修整實驗

執行 `python tools/shell-winter/pixel-study.py`，用瀏覽器開啟 `tools/shell-winter/out/pixel-study/index.html`。此工具從本機 Git 的 `v2.46.5` 讀取原稿，逐格核對來源與第一輪 SVG，並把第二輪候選檔寫到 `out/pixel-study/candidate/`。比較頁中欄讀取目前分支的冬服 SVG。

第二輪只做一次八鄰格投票。候選點限於同色鄰格至多一格的碎點，或只有一側相連的小凸角。排除透明邊緣、深色線條、瞳孔、臉部與寶箱左上角。相對原稿與第一輪的 ΔE76 均不得超過 11。輸出前後檢查 43 幀的透明度、瞳孔底色、SVG 還原結果及跨幀一致性。勾選「標出第二輪修改處」可定位差異。

### 像素結構與瀏覽器縮放

從專案根目錄執行。Python 沿用 NumPy、SciPy、Pillow，瀏覽器測試使用 `tools/node` 的 Playwright、pngjs 和本機 Chrome。將最後一行的路徑換成含三組 `waitFrames*.png` 的本機目錄。

```powershell
python tools/shell-winter/test_pixel_metrics.py
python tools/shell-winter/pixel-study.py
node tools/shell-winter/probe-scale.js
python tools/shell-winter/analyze-pixels.py --ro 'C:\path\to\images'
```

開啟 `out/pixel-analysis/index.html`。報表與 `metrics.json` 內含本機樣本的像素資料，留在忽略追蹤的 `out/`。變更素材後按順序重跑，分析會讀取最近生成的 `scale.json`。未執行過瀏覽器測試時會省略縮放表。

- 每組以相異像素畫面等權取中位數，避免重複停留造成偏差。RO 的三倍對照將每格複製為 3 × 3，測量解析度對統計的影響。小色塊也可能是有意保留的細節。各指標不代表美術品質分數。
- `probe-scale.js` 只截取兩個靜態畫面，檢查冬服 `idle-00` 與 `idle-03` 低頭前後的變化。眼睛測區先補償一格移動，再統計 RGB 任一通道相差至少 20 的像素。另比對書本與寶箱測區的所有 RGB 變化。分析程式會核對這兩區原圖符合前提。
- 對齊實驗在 Canvas 第 147 原圖列上方調整取樣位置，讓低頭位移落在整數裝置像素上。只驗證這對姿勢。若要用到前台，還要檢查分界附近的接縫、其他動作、瀏覽器和實際網站定位。

### 前台像素對齊實驗

在使用冬服的前台網址加入 `?mpu_pixel_align=1`（已有參數時加入 `&mpu_pixel_align=1`）。只影響該次載入。移除參數後重載即可回復。也可以在角色載入後用主控台即時切換。

```js
window.mpuFrierenManager.setFrierenPixelAlignment(true)
window.mpuFrierenManager.setFrierenPixelAlignment(false)
```

開啟後，冬服的各個序列共用一張只負責顯示的 Canvas。原本的圖片繼續負責排版、提示與點擊判定。僅待機 03–10 幀對第 147 列上方的一格低頭動作做位移補償。其他姿勢照原座標繪製。調整 `head-frames.py` 的 `IDLE_POSES` 或頭部範圍時，需一起核對 `frieren-animation.js` 的條件和分界。

```powershell
npm --prefix tools/node run build
node tools/shell-winter/test-alignment.js
```

用瀏覽器開啟 `out/alignment/index.html`。測試使用前台壓縮版程式和 CSS，在本機 Chromium 的獨立容器逐幀顯示。比較睜眼 00／03 與閉眼 02／05，閉眼測區原圖有一格顏色差異。截圖以最接近的整數裝置像素扣除位移。表內眼部差異為 RGB 任一通道改變至少 20 的像素比例。P90 觀察邊緣對比，防止過度模糊也得到低差異。另檢查分界下方第 149–159 列與書本、寶箱測區，以及觸摸、透明度、切換、清理和 Canvas 不可用時的 SVG 回復。

此實驗採 `image-rendering: pixelated` 降低二次平滑。前一節的獨立取樣實驗保留瀏覽器預設平滑方式，數值可能不同。尚未涵蓋實站主題、所有瀏覽器與長時間播放效能。

## 指令

```bash
# 在 repo 根目錄執行；Node 路徑依機器而定
node tools/shell-winter/sample-reference.js tools/shell-winter/reference/winter-2-source.jpeg tools/shell-winter/reference/winter-2-grid.png
python tools/shell-winter/book-frames.py       # 產生待機、閉眼和舊版翻書
python tools/shell-winter/book-svg/build.py --guides  # 預覽正式 PNG，更新格線稿
python tools/shell-winter/export-shell.py --book-only
python tools/shell-winter/book-svg/check.py
node tools/node/test-frieren-shell-smoke.js
python tools/shell-winter/sleep-frames.py      # 從影片關鍵幀產生睡覺呼吸 4 幀與 sleep.gif
python tools/shell-winter/head-frames.py       # 產生看書擺頭、睡覺和醒來影格
node tools/shell-winter/compose.js            # 合成所有影格
node tools/shell-winter/compose.js idle-00    # 只合成 idle-00
node tools/shell-winter/zoom.js idle-00 46 150 162 198 6   # 放大 (46,150)-(162,198)，每格 6px
```

預覽圖從左到右依序是：現有影格、冬服合成結果、參考圖。每改一輪就重新合成，看預覽圖確認。

## 目前進度

冬服匯出時，`export-shell.py` 會在待機、看書、翻書首尾和醒來的部分睜眼幀，於畫面右側瞳孔下方重複繪製同色的 1×6 色塊，避免 Chrome 在 100% 縮放時出現灰線。原稿的色彩與位置維持不變。

| 影格 | 狀態 | 備註 |
|---|---|---|
| idle-00 疊圖 | 對照用 | `hem-idle-00.txt` → `coat-idle-00.txt` → `binding-idle-00.txt` → `scarf-idle-00.txt` |
| idle-00 原圖轉換 | 待確認 | 改用新基準圖重做，沿用 208×328 格網 |
| 翻書 14 幀 | 已確認 | 全段固定書封，每幀 150 ms。第 02–11 幀調整紙面與圖文，第 12、13 幀對齊書封底部，第 14 幀接回待機。 |
| 待機 12 幀 | 已確認 | 對應普通服 `idle/` 的 00–11（`IDLE_POSES`）：抬頭睜眼、抬頭眨眼、低頭 1 格睜眼、低頭眨眼四種畫面，像在專心看書時頭微微往下。身體不動，只有頭部圖層往下移。播放時間直接讀普通服的 `assets.json`。 |
| 看書擺頭 7 幀 | 已確認 | 身體固定為待機圖，頭部用整顆頭的圖層只轉角度（`READ_POSE`，角度比對影片挑選）。不往旁邊滑，以免圍巾尾端和髮尾折到；第 132 列以下的髮尾沿用待機圖。 |
| 睡覺 4 幀 | 已確認 | 由 `reference/gemini_generated_video_5cf1fc8a.mp4` 挑出 `0060`、`0069`、`0079`、`0086`（對應垂直高度 `-1`、`0`、`+1`、`+2` 格），影片只用來量呼吸高度；畫面一律是 `idle-blink.svg`（待機圖＋`eyes-closed.png` 閉眼），上半身依高度在第 150、147 列的素面大衣處（避開袖子摺線與輪廓台階）抽掉或複製一列來升降，大衣和待機圖是同一份，醒來不會跳。手／書／寶箱／下半身不動。對稱循環播放約 4.4 秒。 |
| 醒來 5 步 | 已確認 | `sleep-04` → `sleep-03` → `wake-01` → `idle-half` → 待機，每步 80ms。 |
| 半睜眼 | 已確認 | `idle-half.svg`。 |
| 眨眼 | 已確認 | 眼睛取自維護者提供的 `eyes-closed.png`。普通服 `idle-02`、`idle-11` 的閉眼畫面相同，可共用這一幀。 |

先以網站顯示尺寸 189.62×280.5 比對原圖和轉換結果。初次疊圖用的打底與手／寶箱修正可在 `draft-idle-00.txt` 和兩份 `.ops` 查閱。

目前採用原本的圍巾高度。要比對下移一格的效果，可先跑 `vectorize-idle.py --lower-scarf`，再跑 `graft-blink.py --lower-scarf`。兩張對照 SVG 都輸出至 `out/`，露出的臉部採用普通服同座標的色塊。

### 下一步

影格都已確認。接到前台的步驟（匯出 shell、`read` 序列、擺頭觸發時機、切換方式）寫在 [PLAN.md](PLAN.md)。

完整的影片拆圖（`shell-winter-flip-book/`、`shell-winter-read-book/`、`eyes-closing-motion/` 其餘畫面）不進 git，只留在本機；要重新挑選影格時再從影片拆圖。

`reference/gemini_generated_video_5cf1fc8a.mp4` 其餘 241 張拆出影格留在本機暫存（不進 git），只追蹤挑選出的 `sleep-video-4/` 4 幀。

## 交接時請更新

- 上面的進度表：改了哪些圖層、還剩什麼。
- commit 訊息用英文，例如 `Redraw the winter coat sleeves on idle-00`。
