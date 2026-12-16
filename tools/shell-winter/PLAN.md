# 冬服 shell 上線計畫

冬服影格已全部完成並經維護者確認（2026-12-15）。這份計畫說明怎麼把它們接到前台。
Claude／Codex／Gemini 輪流接手時，照「步驟」的順序做，每一步完成就把狀態改掉。

## 現況

| 序列 | 影格 | 來源 |
|---|---|---|
| 待機 `idle` | `idle/winter-idle-00..11`，12 幀 | `head-frames.py`；時間與普通服相同 |
| 翻書 `book_flip` | `book/winter-book-01..13`，13 幀，每幀 150ms | `book-frames.py` |
| 睡覺 `sleep` | `sleep/winter-sleep-01..04`，播放順序見 `sleep-frames.py` 的 `SLEEP_PLAY` | `sleep-frames.py` |
| 醒來 `wake` | `sleep-04` → `sleep-03` → `wake/winter-wake-01` → `idle-half` → 待機，每步 80ms | `head-frames.py` |
| 看書擺頭 `read`（冬服才有） | `read/winter-read-01..07`，播放順序見 `READ_PLAY` | `head-frames.py` |

## 原則

- **不動普通服。** `ghost/Frieren/shell/Frieren/` 的檔案和它的 `assets.json` 都不改；普通服沒有 `read` 序列也要照常運作。
- **冬服是另一個 shell 資料夾**，格式和普通服完全相同（`format_version`、`view_box`、`layout` 照抄），前台只是讀不同的 `assets.json`。
- 工作區 `tools/shell-winter/` 是畫圖用的；上線的檔案由腳本匯出，不手動複製。

## 步驟

實作順序：先驗收步驟 1 的匯出、普通服相容、用方案 A 手動換裝，再接步驟 2～3 的自動擺頭。

### 1. 匯出冬服 shell（狀態：已完成）

新增 `tools/shell-winter/export-shell.py`：

- 輸出到 `ghost/Frieren/shell/Frieren-winter/`，子資料夾與普通服一致：`idle/`、`sleep/`、`book/`、`wake/`，另加 `read/`。
- 檔名改成 `frieren-winter-<序列>-NN.svg`；醒來序列中重複使用的影格（`sleep-04`、`sleep-03`、`idle-half`、待機）各自複製一份到 `wake/`，讓每個序列的資料夾自成一套。
- 產生 `assets.json`：
  - `idle`：`loop: true`，12 幀，時間讀普通服的 `assets.json`。
  - `sleep`：`loop: true`，依 `SLEEP_PLAY` 展開成影格清單。
  - `book_flip`：`loop: false`，13 幀，每幀 150ms。
  - `wake`：`loop: false`，5 幀，每幀 80ms。
  - `read`：`loop: false`，依 `READ_PLAY` 展開，只去掉開頭 2.4 秒的待機（那段由前台的待機循環負責）。**中途回正的待機幀（300ms）要照順序保留**，它是動作的一部分；展開後一次擺頭約 6.6 秒。
- 匯出後跑 `npm --prefix tools/node run test:frieren-shell`，確認驗證規則能讀新的 `assets.json`；必要時讓測試也檢查冬服資料夾。

### 2. 前台支援 `read` 序列（狀態：已完成）

修改 `ghost/Frieren/frieren-animation.js`，改完重建 `ghost/Frieren/dist/`：

- **不要**把 `read` 加進 `frierenRequiredSequences`：那張表的值是「是否循環」，表內每個序列都必須存在，加進去會讓普通服回 `sequence read missing`。必要序列維持原本四個；另外加一個選用序列的檢查，`read` 有提供時才驗證（`loop` 必須是 `false`、`frames` 不可為空）。
- 測試（`test-frieren-shell-smoke.js`）同時讀普通服與冬服兩份 `assets.json`：普通服沒有 `read` 要通過，冬服的 `read` 要通過驗證。
- 預載：`loadFrierenImages()` 的背景載入清單在最後加上 `read`（排在 `book_flip` 之後）。
- 新增 `playFrierenReadAnimation()`，寫法比照 `playFrierenBookFlipAnimation()`：`playFrierenOnce("read", this.showFrierenIdle.bind(this))`；序列還沒載好或不存在就直接略過。
- **擺頭要能被打斷。** `playFrierenBookFlipAnimation()` 遇到單次動畫正在播放（`frierenAnimationTimer`）會直接返回，所以擺頭播放中時，說話後的翻書會被吃掉。要記住目前播放的是不是擺頭；聊天、喚醒、說話後翻書開始時，若正在擺頭就先停掉它並回到待機，再照常播放。反過來，擺頭只在沒有其他單次動畫時才開始。
- 新增函式前先看能不能沿用 `playFrierenOnce` 和翻書現有的守門條件，不另寫一套。

### 3. 擺頭的觸發時機（狀態：已完成）

實作在 `js/ukagaka-secret-timer.js` 的 `updateReading()`：讀書計時與平時擺頭共用同一個計時器，模式改變時重排；`showFrierenIdle()` 會呼叫它，冬服載好後就開始排程。

**(a) 待機時偶爾穿插一次（主要）**

- 在待機循環中每 1～3 分鐘隨機一次。間隔寫成常數，方便日後調整。
- 只在對話完全閒置時播：條件比照 `ukagaka-secret-timer.js` 的 `dialogueIdle()` 和 `canFlipPage()`，也就是沒在打字、沒在聊天或等 AI 回覆、沒開選單、Story Talk 沒在播。
- 以下情況不播：睡眠模式還沒被喚醒時、使用者設定 `prefers-reduced-motion` 時、角色切換中、角色被隱藏時。
- 換角色（`mpuCharacterGeneration` 改變）時取消計時。
- 讀書計時期間暫停這個排程，由 (b) 的計時器負責翻書和擺頭的交替，兩邊不會搶著播。

**(b) 祕密魔導書的讀書計時，和翻書交替（次要）**

- `ukagaka-secret-timer.js` 的 `updateReading()` 目前每次只翻書；改成翻書和擺頭交替。
- 沒有 `read` 序列時（普通服）維持只翻書。

**不做：** 等 AI 回覆時不播擺頭。那段時間已經有思考泡泡，兩種提示會打架。

### 4. 冬服的切換方式（狀態：初版採方案 A）

前台讀的是每個角色在後台設定的 `shell` 網址（`options_ukagakas.php`），所以：

| 方案 | 做法 | 程式改動 |
|---|---|---|
| A. 手動 | 後台把 shell 網址改成 `.../shell/Frieren-winter/` | 無，步驟 1～3 完成即可使用 |
| B. 依季節自動 | 例如 12～2 月自動改讀冬服資料夾 | 需要決定判斷放在 PHP 還是前台，以及日期範圍 |
| C. 後台開關 | 角色設定多一個「冬服」選項 | 需要新設定欄位與 i18n 字串 |

初版採用 **A**（維護者、Claude、Codex、Gemini 意見一致）：同一位芙莉蓮，後台「圖片」欄位改指 `Frieren-winter/` 即可換裝。先在正式站試用一段時間，再決定要不要做 B 或 C。

### 5. 驗證與發版（狀態：未開始）

- `npm --prefix tools/node run verify` 全部通過。
- 正式站：普通服與冬服各看一次：待機、眨眼與低頭、說話後翻書、睡眠與醒來、讀書計時、偶爾擺頭。
- 依 `docs-en/RELEASING.md` 發版；release notes 寫明冬服與擺頭序列。

## 待決定

- 是否在方案 A 之後做 B（季節自動）或 C（後台開關）。
- 擺頭的頻率：預設 1～3 分鐘，上線後依實際觀感調整。
