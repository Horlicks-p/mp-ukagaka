# 芙莉蓮冬服 shell：工作區

冬服版的像素畫由 Claude、Codex、Gemini 輪流畫。這份說明是交接用的：照著做，任何一方都能接續上一個人的進度。

## 原則

- **待機圖以原稿轉換為準。** 原始 `フリーレンｰ冬服(2).jpeg` 存在 `reference/winter-2-source.jpeg`。先去背並對齊現有座標，再沿用 `tools/frieren-svg/pix.py` 將色塊輸出成 SVG 路徑。疊圖版保留作對照。
- **格子是 208×328，跟現有 SVG 完全相同。** 一格就是一個像素，座標從左上角 (0,0) 算起。
- **沿用冬服原稿的色塊。** 取樣維持原圖的輪廓、臉和服裝。輸出時從冬服圖本身取得 256 色，以保留圍巾的藍色和大衣的淺色。
- **寶箱不是椅子。**
- 不動 `ghost/Frieren/shell/Frieren/` 裡的任何檔案，冬服另外輸出。

## 檔案

| 路徑 | 用途 |
|---|---|
| `idle-00-redraw.svg` | 冬服 (2) 轉換的待機圖。補齊左側髮束的透明缺口，睜眼輪廓也對齊普通服的座標。 |
| `vectorize-idle.py` | 讀取對位 PNG，以冬服色盤輸出上述 SVG。使用 Pillow 與 NumPy，和原 shell 共用色塊輸出器。 |
| `idle-blink.svg` | 冬服閉眼幀，沿用普通服 `idle-02` 的眼瞼形狀與位置。 |
| `graft-blink.py` | 比對普通服的睜眼和閉眼 SVG，只把兩眼的變動及閉眼線帶入冬服，依冬服膚色校正。 |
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

## 指令

```bash
# 在 repo 根目錄執行；Node 路徑依機器而定
node tools/shell-winter/sample-reference.js tools/shell-winter/reference/winter-2-source.jpeg tools/shell-winter/reference/winter-2-grid.png
python tools/shell-winter/vectorize-idle.py    # 用對位 PNG 產生 idle-00-redraw.svg
python tools/shell-winter/graft-blink.py       # 用冬服待機圖產生 idle-blink.svg
node tools/shell-winter/compose.js            # 合成所有影格
node tools/shell-winter/compose.js idle-00    # 只合成 idle-00
node tools/shell-winter/zoom.js idle-00 46 150 162 198 6   # 放大 (46,150)-(162,198)，每格 6px
```

預覽圖從左到右依序是：現有影格、冬服合成結果、參考圖。每改一輪就重新合成，看預覽圖確認。

## 目前進度

| 影格 | 狀態 | 備註 |
|---|---|---|
| idle-00 疊圖 | 對照用 | `hem-idle-00.txt` → `coat-idle-00.txt` → `binding-idle-00.txt` → `scarf-idle-00.txt` |
| idle-00 原圖轉換 | 已確認 | `idle-00-redraw.svg`，沿用 208×328 格網 |
| 眨眼 | 已確認 | 普通服 `idle-02`、`idle-11` 的閉眼畫面相同，可共用這一幀。 |

先以網站顯示尺寸 189.62×280.5 比對原圖和轉換結果。初次疊圖用的打底與手／寶箱修正可在 `draft-idle-00.txt` 和兩份 `.ops` 查閱。

目前採用原本的圍巾高度。要比對下移一格的效果，可先跑 `vectorize-idle.py --lower-scarf`，再跑 `graft-blink.py --lower-scarf`。兩張對照 SVG 都輸出至 `out/`，露出的臉部採用普通服同座標的色塊。

### 下一步

接下來討論睡覺、醒來與翻書的影格做法，以及冬服切換要怎麼接到 `assets.json`。

## 交接時請更新

- 上面的進度表：改了哪些圖層、還剩什麼。
- commit 訊息用英文，例如 `Redraw the winter coat sleeves on idle-00`。
