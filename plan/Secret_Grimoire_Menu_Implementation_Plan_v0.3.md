# 秘密の魔導書 — Secret Grimoire Menu 實作計畫書 v0.3

> **文件性質：審查用設計規格，不是實作指令。** 本文件提供給 Claude／Codex 交叉審查；未獲維護者同意前，不修改正式功能、資料結構或版本號。
>
> **規格版本**：v0.3（2026-12-11；同日依 `main` @ `958af20`／`v2.42.1` 補充實作細節核對與候選功能討論）  
> **專案**：[Horlicks-p/mp-ukagaka](https://github.com/Horlicks-p/mp-ukagaka)  
> **原始審查基準**：v0.2 引用的 `main`，commit `d1cd74c79fec5b86db8e4505daac940550cc084d`（外掛 `2.42.0`）；v0.3 後續已於 2026-12-11 針對關鍵 CSS／DOM／Chat／Story 契約做過程式碼核對，其餘未核對細項於實作前仍須在 Phase 0 複查最新 HEAD。  
> **建議檔案路徑**：`plan/Secret_Grimoire_Menu_Implementation_Plan_v0.3.md`  
> **前版**：v0.2（2026-12-10）。本版調整解鎖／呼出 UX：**頁面直接鍵入 `/frieren` 為主要入口**，原 Chat Mode 指令改為次要相容入口；保留 Phase 1／2／3 內容、資料隔離與測試精神，並併入實測契約細節與候選功能討論建議。

---

## 0. 一頁摘要：這次究竟要做什麼

讓訪客**不必打開 Chat Mode 或任何文字框**，只要在網站頁面上直接依序鍵入 **`/frieren`**（無需 Enter），就能解鎖並叫出以《葬送のフリーレン》魔導書風格呈現的獨立面板「**秘密の魔導書**」。訪客可在這裡調整自己看到的對話框配色、翻閱本次工作階段的近期台詞；後續再選擇加入閱讀／泡茶沙漏、安靜模式、簡單互動紀錄和演出預覽。它是「訪客偶然發現的彩蛋」，不是新的網站管理後台、不是 LLM Agent，也不是獨立的第二套 Ghost。

### v0.3 已定案事項（不再當成開放問題）

1. **與 moelog.com 的 Konami Code 完全無關。** 不監聽網站模板彩蛋、不派送／接收任何 `mpu:openSecretMenu` 或 `mpu:toggleSecretMenu` 外部橋接事件；不改動 WordPress 主題。這是芙莉蓮自己的彩蛋。
2. **固定密語 `/frieren`，大小寫不敏感、精確比對。** 頁面鍵盤偵測從 `/` 開始收集 8 個字元，沒有「前後空白輸入框」的概念；Chat Mode 相容路徑仍允許輸入前後空白並用 `trim()` 比對。v0.3 不新增管理後台密語設定，也不將密語加入 `/help`。密語不是權限控制或機密，不可授予管理權。
3. **首次解鎖的主要入口是頁面全域鍵盤序列。** 在一般文章頁面、未聚焦任何輸入控制項時，直接打 `/frieren` 即可；**不需要先開啟 Chat Mode，不需要 Enter／OK，不會切換 Chat Mode**。保留 v0.2 的 Chat Mode Enter／OK 本機攔截作為**次要相容入口**，讓觸控／無實體鍵盤的使用者仍有途徑解鎖，但正常訪客旅程完全不依賴它。首次解鎖後亦可由 Dock 再開啟。
4. **鍵盤監聽不得攔截表單、文章編輯器、WordPress 搜尋、密碼框、IME、快捷鍵或網站其他已有操作。** 不記錄鍵入內容、不阻止一般按鍵預設動作、不跨 iframe、在必要時安全降級；只在 Ghost 已掛載且可見、頁面可操作時啟用。
5. **Phase 1 僅做：解鎖、Dock、獨立浮動面板、訪客配色覆寫、近期台詞回顧。** 不直接重播到 `#ukagaka_msg`；不呼叫 Typewriter；**Phase 1 不包含沙漏、Quiet Mode 或其他待辦功能**。
6. **Phase 2 才做：3／15／25 分鐘沙漏與 Quiet Mode。** 在進入 Phase 2 前明確驗證所有 Auto Talk／自動頁面感知入口。
7. **Phase 3 為可選擴充**：互動里程碑、手動 Story Talk、動作預覽。Phase 1／2 完成不以 Phase 3 為前提。
8. **不新增任何 LLM 呼叫、REST 路由、資料庫表或後端聊天歷史類型。** 本機密語與選單操作既不送 `/chat/user`，也不寫入 `mpuChatHistory`。
9. **維持 2.x 的保守維護精神。** 尊重既有 Chat Integrity、Story Talk、睡眠模式、Message Block、Gift Picker、角色切換、SPA 與雙載入模式，不因彩蛋重構主架構。

### 非目標（明確禁止 Scope Creep）

- 不做 Claude Code 監控、SSTP、本機檔案監視、SSP 移植、第二角色系統、RPG 好感度／課金／排行榜。
- 不讀取或提供 WordPress 管理員專用資料；不能藉由密語碰觸 `/remember`、`/debug_mcp`、Bot Blocker 管理功能或非公開 REST API。
- 不把瀏覽器的 `localStorage` 內容視為可信身分或權限驗證。
- 不將已知的 `mpuChatHistory` 40-entry 視窗擴大成永久聊天記憶。
- 不強行在訪客閱讀文章時播放新台詞、喚醒睡著的芙莉蓮或要求使用者啟用通知權限。
- 不建立常駐隱形文字框、全站按鍵側錄、任何輸入內容持久化、WordPress 主題快捷鍵攔截或鍵盤巨集系統。

---

## 1. Phase 0：開工前必做的原始碼審計

v0.2 計畫撰寫時曾比對 `main`；**本次 v0.3 沒有重新審計最新程式碼**。Claude／Codex 實作前必須重新核對 HEAD；若契約有變，以 **現有程式和測試為準**，先回報差異，不應自行假設變數／函式存在。

| 檔案／實際契約 | v0.3 的依賴與注意點 |
|---|---|
| `js/ukagaka-chat-send.js`：`mpu_sendUserMessage()` 先讀 `#mpu_user_input`，`/help` 等命令在 `window.mpuChatHistory.push(userEntry)` 前攔截。 | **僅次要相容入口**：Chat Mode `/frieren` 在本機指令區攔截；主入口不經 `mpu_sendUserMessage()`，不可進入 request／SSE／checksum。 |
| `js/ukagaka-chat-events.js`：OK 按鈕在呼叫 `mpu_sendUserMessage()` **之前**，可能先走睡眠喚醒流程。Enter 則直接呼叫送出函式。 | 相容入口仍須涵蓋 **Enter／OK**、在 wake 前攔截；頁面鍵盤偵測不靠這兩條路徑。詳見 §3.3。 |
| `js/ukagaka-base.js`：`mpu_setLocal()` 寫入的資料固定 **24 小時 TTL**，有 localStorage → sessionStorage → memory fallback；F5 時 `mpuClearReloadChatSession()` 會清掉聊天歷史與 Session ID。 | **不可用 `mpu_setLocal()` 做永久解鎖**，也不能誤認重整後仍有本次對話歷史；需要專用且隔離的 Storage 封裝。 |
| `js/ukagaka-chat-history.js`：儲存／請求的對話視窗最多 40 entries。 | 本功能只讀既有陣列，不增加、刪除、改寫紀錄；重整後為空是正常行為。 |
| `js/ukagaka-story-talk.js`：`tryStart()` 包含啟動機率、故事袋、六小時冷卻與 Session；只有 `tryStart`、`isPlaying`、`cancel`、debug state 等公開操作。 | **沒有手動重播 API**；不得直接重用 `tryStart()` 假裝可隨按隨播。 |
| `js/ukagaka-core.js`：`startAutoTalk()`／Timer 與閒置／睡眠／安全事件檢查；可能被各種流程重新啟動。 | Phase 2 不能只 `stopAutoTalk()`；需要集中式 Quiet Guard，不能修改訪客的 `mpuAutoTalk` 偏好。 |
| `js/ukagaka-features.js`：Dock 在 `#ukagaka-dock ul`，已有 Auto Talk 切換、focus／blur／visibilitychange、SPA 事件與頁面感知呼叫。 | 附加按鈕應 idempotent；Quiet Guard 必須覆蓋焦點恢復和 SPA 自動請求。 |
| `ghost/Frieren/frieren-interactions.js`：`closeGiftPicker()` 屬於 Frieren Manager（不是全域函式）；Gift Picker 有 document click／Esc 與 teardown 邏輯。 | 面板與 Gift Picker 雙向互斥，不得留下失效 handler。 |
| `ghost/Frieren/frieren-animation.js`：`playFrierenBookFlipAnimation()` 屬於 Frieren Manager；`mpuCanvasManager.isCharacterMode` 是一個判斷屬性。 | 動作預覽只能在 Phase 3 且完成角色／動畫可用性確認後接入。 |
| `css/mpu_style.css`：有 `--mpu-internal-dialog-paper`、`--mpu-internal-dialog-frame-image` 等；**沒有 `--mpu-internal-dialog-bg`**。另 `#ukagaka-dock` 固定 `250px`、`ul` 採 `padding-inline-start: 64px; gap: 19px; justify-content: center;` 對齊既有 4 個 `<li>`（含 `#toggleAutoTalk`），且 `#ukagaka-dock ul li a` 設為 `color: transparent; font-size: 0; overflow: hidden;`。 | 使用實際存在的 CSS 變數與四套 `data-mpu-dialog-theme` 規則；Dock 新增按鈕**不可塞進 `#ukagaka-dock ul`** 擠偏既有 3 顆按鈕，應改掛在 `#ukagaka-dock` 內但 `ul` 之外。 |
| `includes/core/frontend-functions.php`：是否載入內建 CSS 使用 `no_style`；可另有 `custom_style_link`；PHP 輸出根節點的 `data-mpu-dialog-theme`。DOM 結構中 `#mp_ukagaka` 常駐 `display: block`，`#ukagaka-dock` 位於 `#ukagaka` **之外**的 `#ukagaka_shell` 內，`#remove` 只切換 `#ukagaka` 顯示。 | v0.1 誤寫的 `use_custom_style` 應更正；若內建 CSS 停用，色票頁顯示不可用。檢查 Ghost 可見狀態須以 `#ukagaka` 為準，不可只看 `#mp_ukagaka`。 |
| `tools/node/build.js`：有明確順序的 `coreFiles`；`SCRIPT_DEBUG` 另由 PHP enqueue 獨立 JS。 | 兩條載入路徑都須具備相同初始化行為；不能只改 bundle。 |
| **頁面層鍵盤事件**：既有 JS／WordPress 主題／瀏覽器可能使用 `/`、`keydown`、搜尋欄快捷鍵或 `event.preventDefault()`。 | 審計現有快捷鍵、Ghost visible/hidden 判定、輸入控制項／iframe／Shadow DOM 覆蓋範圍與 focus 行為。Global listener 屬於本外掛，**不修改網站主題**；Firefox Quick Find 等衝突列為實測。 |

**Phase 0 交付**：1 頁審計報告（HEAD、全域鍵盤入口與既有快捷鍵、Chat Mode 相容攔截、Ghost 可見判斷、需要修改的檔案、已驗證的測試指令、Blocker）。若沒有規格衝突，才開始 Phase 1；不需要因此再重寫新框架。

---

## 2. 產品 UX 與視覺規格

### 2.1 使用者旅程（Visitor Flow）

1. 訪客正在 moelog.com 閱讀文章，Ghost 已載入且可見，**不需先點芙莉蓮、開 Chat Mode 或展開對話框**。游標不在任何輸入欄位時，在頁面直接鍵入 `/frieren`（`/FRIEREN` 也可）。**最後一個 `n` 鍵入後立即觸發，不需要 Enter／OK。**
2. 本外掛的前端鍵盤序列偵測器在本頁記憶體中確認完整字串，呼叫共同 `unlockAndOpen()`，打開獨立的 **「秘密の魔導書」** 面板。**不注入文字框、不提交 Chat、不寫 History、不發 REST／LLM／wake、不切換 Chat Mode、不改變芙莉蓮原有的說話狀態**。
3. 訪客如果已經在 Chat Mode，也可以像 v0.2 一樣在其輸入框鍵入 `/frieren`，按 Enter／OK 本機解鎖；這是**觸控／無實體鍵盤與既有使用方式的備援**，不是正常操作前置步驟。頁面全域偵測器在 Chat 輸入框聚焦時必須停用，不得與這條路徑雙觸發。
4. 首次解鎖成功後，同站點同瀏覽器保留解鎖狀態，Dock 新增低調的魔導書入口（如小書本圖示與 `aria-label`）；再次在頁面輸入密語時，只**開啟／保持開啟同一面板**，不得生成第二個視窗或切換成隱藏。
5. 使用者可以切換個人對話框配色、閱讀最近台詞。面板關閉後仍保留個人配色覆寫。
6. 使用者按「魔導書を閉じる」、Esc 或點選面板外時收合；不改 Chat Mode 目前是否開啟。由全域鍵盤觸發時，關閉後焦點不應被強制送到 Chat 輸入框。
7. 使用者點「封印し直す」時清除解鎖標記、移除 Dock 入口並關閉面板。**封印不清除色票選擇和正常聊天歷史**；另有「設定を元に戻す」可撤銷個人配色。下一次仍可直接鍵入 `/frieren` 重解鎖。

**UX 核心**：全域密語讓「一般網頁 → 魔導書」只有一個動作，不再有「先開聊天 → 輸入 → 再開另一個視窗」的來回切換。既有 Chat Mode 相容入口只是備援，絕不可作為首次使用的強制流程。

### 2.2 面板布局

- 容器 ID：`#mpu_secret_menu`；**獨立於** `#ukagaka_msgbox`，不替換 244px 的文字區，也不改寫 `#ukagaka_msg`。
- 建議掛在 `#mp_ukagaka` 內、`#ukagaka_shell` **外的同層**（兩者都是 Ghost 的 DOM 子樹），使用有邊界的 `position: fixed`，避免 `#ukagaka_shell` 狹窄定位／父層裁切；Phase 0 應依實際 CSS stacking context 決定最終位置。
- 視覺借用 `--mpu-internal-dialog-frame-dark`、`--mpu-internal-dialog-frame-mid`、`--mpu-internal-dialog-paper`、`--mpu-internal-dialog-text`、`--mpu-internal-dialog-accent`、`--mpu-internal-dialog-shadow` 等，保留「旅の魔導書」手工感。SVG 邊框僅在可適用時引用既有 frame image；不要為了新面板重生成整套 SVG。
- 桌面寬度建議約 320–380px，上下最大高度受 viewport 限制，內容自行捲動。窄螢幕與放大 200% 時面板要完整位於 viewport 內，不能擋住所有關閉入口。
- **Phase 1 只有兩個分頁**：`装丁`（配色）與 `記憶の断片`（近期台詞）。Phase 2 才加第三頁 `砂時計`；不為尚未完成的功能放一整頁空白佔位。
- 分頁與功能按鈕固定順序；狀態改變時盡量不造成跳動。手機用標籤／行高適當換行，不強迫固定像素寬度。
- 原有 Dock 與 Gift Picker 視覺不改版。可有柔和開闔轉場；尊重 `prefers-reduced-motion`。

### 2.3 無障礙與互動

- 面板採**非模態** `role="dialog"`、明確 `aria-labelledby`，有可操作的關閉按鈕；不宣稱 `aria-modal="true"` 卻沒有實作焦點陷阱。
- 開啟時將焦點移到標題（有程式可聚焦能力）或第一個可操作控制。**Dock／Chat Mode** 觸發時，關閉後回到有效且可見的原觸發點；**頁面鍵盤序列**觸發時記錄原本的焦點目標，僅在仍有效、可見、可安全還原時復位，否則讓焦點停在安全的頁面容器，**不可自動聚焦聊天輸入框**。
- 全域鍵盤序列不是文字輸入控件、沒有可見待送出的文字；對觸控／螢幕鍵盤使用者保留 Chat Mode 相容入口與已解鎖 Dock。不可為此建立隱藏 input，亦不可在 Ghost 未啟動時替整站收集按鍵。
- 支援 Esc、面板外點擊、原生鍵盤 Tab；對外部點擊不得使用粗暴的 `stopPropagation()` 破壞原本網站點擊。
- 分頁使用真正的 `<button>`，用 `aria-selected`／`aria-controls` 或等效的可用語意；顏色選擇有文字，不靠顏色辨識。
- 面板關閉時移除或停用**面板專屬**的文件級事件 listener。**密語鍵盤偵測器**在模組正常存續且 Ghost 可見時持續運作（否則關閉面板後無法重新呼出），但必須只註冊一次並在 teardown／Ghost 被移除時清理；SPA／角色切換不可重複裝 handler。
- **Gift Picker 與 Secret Menu 互斥**：開魔導書時以安全方式呼叫 `window.mpuFrierenManager?.closeGiftPicker?.()`；反向打開 Gift Picker 時應通知魔導書收起，不能只處理單向。如果需要改 Gift Picker，應以最小事件接線，不重寫其生命週期。
- `#mpu_secret_menu` 元素預設 `hidden`；不透過 `innerHTML` 插入來自 History 的內容。

### 2.4 日文介面文案（建議稿，待維護者校字）

| 用途 | 建議日文 |
|---|---|
| 面板標題 | 秘密の魔導書 |
| 配色分頁 | 装丁 |
| 回顧分頁 | 記憶の断片 |
| 沙漏分頁（Phase 2） | 砂時計 |
| 原站長配置 | サイトの設定に合わせる |
| 上一句回顧 | さっきの話 |
| 近期台詞 | 最近の話 |
| 無歷史內容 | まだ思い出せる話はないみたい。 |
| 清除解鎖 | 封印し直す |
| 關閉面板 | 魔導書を閉じる |
| Phase 2 安靜狀態 | 今は静かにしているよ。 |
| Phase 2 專注完成 | そろそろ一休みしようか。 |

文案走 WordPress 既有 i18n 流程或與現有前台 `mpuL10n` 的相容方式；不得為此引入新的翻譯服務或 LLM。台詞池可用固定日文與翻譯 key，不需利用 API 生成。

---

## 3. Phase 1 — 解鎖、UI、配色與近期回顧（MVP）

### 3.1 架構與責任劃分

新增 **`js/ukagaka-secret-menu.js`**，只負責：

- 專用 Storage wrapper 與資料驗證（永續解鎖、個人配色）；
- 建立／銷毀／開關 Secret Menu DOM、Dock 圖示、分頁、焦點與事件 listener；
- 色票預覽與設定恢復；
- 近期台詞的**唯讀**轉換與展示；
- 與 Gift Picker、角色切換、Focus Mode（Phase 2）的最小協作；
- **頁面直接輸入密語的輕量鍵盤偵測器**（只保留最多 8 個必要字元的暫存，不碰 DOM 輸入值、不記錄任何訪客輸入）。

**不要**在這個模組複製 Chat History、Typewriter、Story Talk 引擎或 Auto Talk Timer。建議小型對外介面：

```js
// 示意 API；名稱可經 Phase 0 調整，不作為逐字實作要求
window.mpuSecretMenu = {
  init(),
  consumeInputIfSecret(), // 僅 Chat Mode 相容路徑：比對輸入欄並消費本機命令
  unlockAndOpen(),        // 全域鍵盤與 Chat Mode 共用；idempotent
  open(),
  close(),
  isOpen(),
  isUnlocked(),
  seal(),
  applySavedTheme(),
  teardown()               // 需要卸載 Ghost／重建時移除本模組 listener
};
```

- `init()` 必須可重入，重複呼叫不產生第二個面板、Dock 圖示、鍵盤 handler 或事件觀察器。
- `consumeInputIfSecret()` **只提供 Chat Mode 相容路徑使用**，對 `#mpu_user_input` 做完整比對；在 `mpuChatRequesting` 時避免非預期操作，不清除一般文字。全域鍵盤路徑**不得讀寫此欄位**，也不能調用 `mpu_sendUserMessage()`。
- 解鎖介面**不是公共權限 API**：即使有人在 Console 呼叫 `unlockAndOpen()`，其能做到的事情仍必須只是一般訪客可做的事。

### 3.2 頁面全域密語：主要入口（Global Secret Sequence）

**本節是 v0.3 的主要修改。** 偵測器由 `js/ukagaka-secret-menu.js` 擁有，使用前端 `keydown`（`document` 或 `window`，實際掛載點由 Phase 0 測試決定），**不插入新輸入框、不使用瀏覽器 API 監視全系統鍵盤**；範圍僅限本網站目前文件且 Ghost 已載入、可見時。

**偵測語意**：

1. 固定目標字串 `/frieren` 共 8 個 ASCII 字元，大小寫不敏感；`/FRIEREN`、`/Frieren` 成功。訪客鍵入最後一個 `n` 就立即開啟，不需 Enter、Space 或按鈕。
2. 只在讀到一個 `/` 時開始暫存，後續依序逐字比對；**完全比對**後清除 buffer，呼叫共用 `unlockAndOpen()`。錯一個字就丟棄這次序列；若錯的那個字剛好也是 `/`，可將它視為下一次序列的開頭。不要把一般文章瀏覽時所有字母串成歷史紀錄，也不要用 suffix match 偵測整段無關文字；**只要鍵入 `/` 就是新序列的起點**，因此即使它前面曾打過 `abc`，後續鍵入 `/frieren` 仍應成功。
3. 字元間隔超過 **2,000ms** 則重置（閾值為產品建議值，E2E 可使用 fake clock）；輸入 Enter、Esc、Backspace、Tab、方向鍵等非字元操作時清除部分序列。`window.blur`、`document.visibilitychange` 至 hidden、focus 進入可編輯控制項、角色 teardown／DOM 重建也要重置。
4. 不處理 `Ctrl`／`Alt`／`Meta` 組合鍵；**允許 Shift**（部分鍵盤配置輸入 `/` 必須使用 Shift）。忽略 `event.repeat`、`isComposing`、`key === 'Dead'`、`key === 'Process'`、`keyCode === 229` 等組字／無效事件。輸入法 composition 期間重置、不開啟。只處理正確 `event.key` 得到的 1 字元鍵；`event.code` 不是跨鍵盤配置的文字來源。
5. **在以下焦點／路徑一律不監聽密語**：`input`（包含 password、search、Chat 輸入框）、`textarea`、`select`、任何 `contenteditable`（包含祖先元素）、`[role="textbox"]`／`[role="searchbox"]`／`[role="combobox"]` 等輸入語意；必要時以 `event.composedPath()` 檢查 Shadow DOM 內焦點，取不到時安全忽略。焦點在 iframe／跨網域編輯器內本來就不應捕捉，**不得試圖跨 iframe 監聽**。
6. 如果 Ghost 尚未掛載、已被使用者隱藏、正在拆卸／角色切換、文件不可見或菜單已開啟，**不開始或繼續**新的序列。**注意 DOM 層級**：按 `#remove` 隱藏時只會隱藏 `#ukagaka`（`#mp_ukagaka` 永遠為 `display: block`，且 `#ukagaka-dock` 仍留在畫面上），因此 `isGhostVisibleAndReady()` 必須檢查 `jQuery("#ukagaka").is(":visible")`（且非淡出中），不可誤查 `#mp_ukagaka`。已解鎖而選單關閉時仍可再次鍵入 `/frieren` 開啟；如果菜單已開啟，重複密語應最多保持開啟，**不可 toggle 關閉**。Ghost 睡眠但**仍可見**則允許開面板，不喚醒芙莉蓮。
7. 優先尊重既有網站／瀏覽器的快捷鍵：對一般按鍵**不呼叫 `preventDefault()`、`stopPropagation()`**；遇到已 `defaultPrevented` 的事件不消費。某些瀏覽器的 `/` 會開啟 Quick Find，或其他網站元件已攔截 `/`：此情況不可偷偷劫持標準操作，需在 Chrome／Firefox 等實測並列出相容限制；如實測導致無法觸發，以 Chat Mode 備援，不為強求 100% 跨瀏覽器而更改 WordPress 主題快捷鍵。
8. buffer 只存在 JS 記憶體，**最多保留與 `/frieren` 比對所需的 8 個字元**；不加入 `localStorage`、`sessionStorage`、History、Analytics、log、網路請求或任何 LLM Prompt。不同瀏覽器 tab 互不分享進行中的序列。不要為測試把每次按鍵寫到 console。
9. 完整命中後立即清除暫存、開啟 `#mpu_secret_menu`，且不得自動打開 `#ukagaka_msgbox`、Chat Mode，或操作主氣泡的 Typewriter／Message Block。**全域鍵盤是即時前綴匹配**：例如打到 `/frieren` 的 `n` 就已開啟，後續再輸入 `x`（`/frierenx`）也不會回溯取消；與 Chat Mode 的「整個輸入值完全比對」語意不同，這是刻意設計。

**邊界與可接受限制**：頁面全域序列是一個**隱藏的桌面鍵盤彩蛋**，不是完整的跨輸入法／無障礙文字輸入系統。螢幕鍵盤或輔助科技不一定會對 document 送出逐字 `keydown`；此時保留 §3.3 的既有 Chat Mode 輸入路徑。瀏覽器快捷鍵衝突需記錄並實測，不做不必要的高風險攔截。

**示意偵測流程（非可直接貼入生產的實作）**：

```js
const secret = '/frieren';
let progress = 0;
let lastKeyAt = 0;

function onPageKeydown(event) {
  if (!isGhostVisibleAndReady() || isSecretMenuOpen()) return resetSequence();
  if (isEditableEventPath(event) || event.isComposing || event.defaultPrevented) {
    return resetSequence();
  }
  if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) {
    return resetSequence();
  }
  if (event.key.length !== 1) return resetSequence();
  const now = Date.now();
  if (now - lastKeyAt > 2000) progress = 0;
  lastKeyAt = now;
  const key = event.key.toLowerCase();
  if (key === secret[progress]) progress += 1;
  else progress = key === secret[0] ? 1 : 0;
  if (progress === secret.length) {
    resetSequence();
    window.mpuSecretMenu?.unlockAndOpen();
  }
}
```

上例未展開 `isGhostVisibleAndReady()`、`isEditableEventPath()`、`resetSequence()` 的 DOM／IME／生命週期細節；實作時**必須依上面九點補齊**，不能把本例當成測試已通過的成品。

### 3.3 Chat Mode 密語：次要相容路徑（保留原 v0.2 契約）

當訪客已在 Chat Mode 的 `#mpu_user_input` 鍵入 `/frieren`，仍容許按 Enter／OK 解鎖。**此路徑不是主要入口，也不是全域鍵盤偵測的必要條件**。

- 完全比對：`trim(input).toLowerCase() === '/frieren'`；` /FRIEREN ` 成功，`/frieren hello`、`/friend`、`frieren` 失敗。只在 Chat Mode 輸入欄的值比對，不拿其他 input 的內容判斷。
- 成功時清空**Chat Mode** 輸入欄；保持 Chat Mode 原狀、共享 `unlockAndOpen()`，不寫 User/Assistant History、不發 LLM／REST、不喚醒角色、不呼叫 `mpu_typewriter()`。在 `mpuChatRequesting` 期間不得破壞進行中的會話。
- 在 `mpu_sendUserMessage()` 寫入 `window.mpuChatHistory` **之前**攔截 Enter；但 **OK 按鈕**在呼叫送出函式前可能先走睡眠喚醒：因此必須在 OK 的 wake 判斷**之前**呼叫同一個 `consumeInputIfSecret()`，命中即停止後續送出。兩條路徑只做共用的本機攔截，**不要再安裝第二個 keyboard listener**。
- 全域鍵盤 listener 在 Chat 輸入欄有焦點時**必須完全忽略鍵入內容**；不會在敲下最後一個 `n` 時偷開面板，僅在使用者明確按 Enter／OK 後由本機指令路徑處理。
- `/help` **不列出**；既有 `/reset`、`/clear`、`/remember`、`/visitor-info`、`/check-spam-event`、`/debug_mcp` 的權限及路由語意完全不變。密語不是 Admin Auth，也不能作為 REST 或 WordPress nonce 的權限證明。

**接受條件**：不用開 Chat Mode 就能成功全域呼出；若改走 Chat Mode Enter／OK 亦不產生 `/chat/user`、`/chat/wake`、新 SSE 或 checksum 變化；一般聊天、睡眠喚醒、空白輸入與其它命令維持原行為。

### 3.4 永久解鎖 Storage（與現有 24h helper 隔離）

**明確禁止**使用既有 `mpu_setLocal()`／`mpu_getLocal()` 儲存「永久解鎖」：它們的 24h TTL 契約不能為了本功能更改。

- 使用直接 `localStorage` + `try/catch`，失敗時以**本頁記憶體**為後備；不默默寫入其他使用者的伺服器資料。Storage 無法使用時提示「只在這個頁面保留」，不能聲稱永久解鎖成功。
- 站點範圍：`origin` 仍可能有多個 WordPress 安裝，因此 key 必須再包含 REST base URL／站點路徑的穩定摘要。可比照 `mpuStoryBagKey()` 的 FNV-1a 字串 hash 做一個**本模組的站點作用域 helper**；不要把 `mpuStoryBagKey()` 當成魔導書 API。
- 建議 key：`mpu_secret_grimoire_v1_<siteHash>_unlocked` 與 `mpu_secret_grimoire_v1_<siteHash>_theme`；實際字串可調整，但版本與站點邊界不可省略。
- 解鎖值為受驗證的固定字串 `"1"`；其他值均視為未解鎖。封印清除此 key；不清除訪客的普通 Chat History 或 Story Bag。
- 避免將 `mpuRestUrl` 裡可能帶 query／fragment 的完整內容不必要地持久化，hash 使用正規化後 URL。Local Storage 不存入密語或任何敏感文字。
- Storage 資料損壞／權限被拒時應安全退化，絕不能阻止一般 Ghost 啟動。

### 3.5 Dock 入口生命週期

- 僅在解鎖成功、且 `#ukagaka-dock` 已存在後插入一個獨立 `<button id="mpu_secret_menu_toggle">`；重複 `init()` 不重複插入。
- **必須掛在 `#ukagaka-dock` 內部、`ul` 之外**（例如相對 `#ukagaka-dock` 定位於左側空白或角落）：現行 `css/mpu_style.css` 的 `#ukagaka-dock`（`250px`）與 `ul`（`padding-inline-start: 64px; gap: 19px; justify-content: center;`）是為既有 4 個 `<li>`（3 個可見 SVG 按鈕＋`#toggleAutoTalk`）校準的，且 `ul li a` 設有 `color: transparent; font-size: 0; overflow: hidden;`。若直接 `append` 第 5 個 `<li>` 進 `ul`，會把原本 3 顆按鈕向左推擠約 32px 並破壞對齊。
- 首次解鎖立刻出現。頁面刷新後仍解鎖則重建 Dock 入口；封印時移除。當前角色切換不自動封印，但角色特有功能依可用性停用。
- 因 `#remove` 隱藏 `#ukagaka` 時 `#ukagaka-dock` 仍保留在畫面上，需依 §10 決議處理：角色隱藏期間若維持 §6.1「重新顯示 Ghost 後才可用 Dock」，則同步隱藏或停用 `#mpu_secret_menu_toggle`。
- Dock 入口與現有 `#toggleAutoTalk`、Chat Mode 入口、角色隱藏按鈕互不覆蓋，也不改變既有按鈕順序與 1px 位置，使用明確無障礙名稱。
- 若 Ghost 整個被移除／DOM 被主題重建，應能無錯誤退出；重新載入時再依 Storage 還原。
- 「秘密」僅指**未解鎖時不顯示入口**；不得依靠 CSS 隱藏伺服器機密或管理員 UI。

### 3.6 色票覆寫（裝丁）

現有四套 theme 屬性：`default`、`sapphire`、`crimson`、`forest`。管理員在 PHP 輸出時已指定 `data-mpu-dialog-theme`，因此需要區分「管理員預設」與「這位訪客自己的覆寫」。

1. 預設模式為 **「サイトの設定に合わせる」**：不寫個人覆寫；使用 PHP 輸出的管理員基準值。
2. 手動選取四套主題之一：即時改 `#mp_ukagaka.dataset.mpuDialogTheme`，並寫入本站 localStorage；下次同站載入時再次套用。
3. 「設定を元に戻す」：刪除訪客 theme key，恢復**本次頁面由伺服器輸出的預設值**，不能無條件設為 `default`（管理員可能選 `sapphire` 等）。
4. 驗證白名單，非法字串直接忽略或刪除；不允許訪客值流入未經驗證的 CSS、URL、HTML。
5. 若管理員 `no_style` 為真，內建 CSS 不保證存在，**配色控制整組禁用**，顯示理由；不得引用 v0.1 不存在的 `use_custom_style`。視需要由 PHP 將 `builtinThemeAvailable` 以既有前台設定方式傳遞，不能只靠讀取某個 CSS class 猜測。
6. 在一開始的 DOM 就緒時盡量早套用保存的覆寫，減少 FOUC；但**不能把一段全新巨大 inline script 塞進 `wp_head`**，除非 Phase 0 證明現有 enqueue 時序無法滿足且維護者同意。
7. 主題切換對既有主氣泡、Story Talk 顏色、Gift Picker 與新面板應一致；切換不改寫角色人格與 PHP 管理配置。

### 3.7「記憶の断片」— 唯讀近期台詞

**資料來源**：僅使用當下 `window.mpuChatHistory`，`role === 'assistant'` 且 `content` 為可用非空字串的記錄。最多顯示最後 **8 筆**，以最新優先；重新打開面板時才重新讀取，不對 History 加 Observer。

- 來源類型可能包括 `auto_talk`、`context`、`greet`、`touch_zone`、`touch_decoration`、`give`、`wake_reaction`、`chat`、`event` 等，應以目前 repository 真實 entry types 白名單為準；未知類型使用中性的 `その他`，絕不假定所有回覆都是 LLM。
- 每筆可顯示時間（有效 timestamp 才顯示）、來源簡短標籤及發言文字。故事中的每個 Step 會是分開的 `auto_talk` 記錄；**不能把「最近一筆」當成「完整故事」**。
- **「さっきの話」**在面板**內部**顯示最新一則內容，不呼叫 `mpu_typewriter()`；不重新播放到主氣泡，不新增 synthetic/assistant pair，不重新送給 Provider，也不增加 Checksum 視窗。
- 原始記錄的 `content` 可能有 HTML、Markdown、URL、跳脫實體或不可信文字；一律使用 `textContent`（或 jQuery `.text()`）輸出，禁止 `innerHTML`、字串模板 HTML 拼接。若要移除標籤，必須是明確且不執行 HTML 的純文字處理，不可把歷史字串當作已信任的 HTML。
- 單筆長文字要能換行、垂直捲動；無內容、壞值、跨角色／清空記憶、F5 重新整理均安全顯示空狀態。
- **隱私**：Chat Mode 的一般 LLM 回覆可能包含訪客文字或個人資訊。這個列表只在目前瀏覽器顯示；不分享、不轉存到新的 Storage Key、不提供下載／雲端同步、不將聊天原文加入統計。
- 是否列出 `chat` 類型由現有公開訪客的回顧產品語意決定：本版**列出**（它本就來自訪客目前工作階段的 history），但不增加登入／跨裝置回顧能力。

### 3.8 模組初始化與載入順序

1. `tools/node/build.js` 的 `coreFiles` 中新增 `ukagaka-secret-menu.js`，位置要保證它在呼叫它的 Chat Send／Chat Events／Features 之前完成模組定義；**全域鍵盤 listener 自己在 Ghost 就緒後才註冊，不能在載入腳本的瞬間就監聽全站**。實際順序交給 Phase 0 核對。
2. `includes/core/frontend-functions.php` 的 `SCRIPT_DEBUG` 模式加一個 enqueue handle，明確宣告該腳本與 Chat Send／Events／Features 的依賴。**全域鍵盤呼出與 Chat Mode 備援都必須在兩種載入模式可用；只修改 bundle 不算完成**。
3. 初始化可以由 `ukagaka-features.js` 的 DOM ready 呼叫 `mpuInitSecretMenu()`；Ghost 未建立時不裝／不生效，Ghost 建立後只掛一次鍵盤 listener。若 Chat Events 的 DOM ready 執行在前，Enter／OK 相容路徑仍需確保全域介面已定義；SPA／角色重建只安全更新綁定，不累積 listener。
4. `mpuL10n`、CSS、PHP DOM 輸出、JS 模組各自只承擔自己的職責；不為本功能新增管理頁、REST Route、Cron 或額外 DB 寫入。
5. `no_style` 模式可保留解鎖／記錄邏輯，但如 CSS 不足以呈現安全且可關閉的面板，應採用最小 fallback 樣式或明確降級顯示提示；不可讓畫面出現不可操作的透明面板。

---

## 4. Phase 2 — 茶與閱讀的沙漏、Quiet Mode

> **前置條件**：Phase 1 通過 E2E、主要 CSS／A11y 驗收，才開始 Phase 2。Phase 2 不依賴 Phase 3 的統計與故事預覽。

### 4.1 功能與互動語意

第三個分頁「砂時計」有三個固定選項：

| 模式 | 持續時間 | 倒數中的行為 |
|---|---:|---|
| `紅茶を淹れる` | 3 分 | 普通低干擾計時；**不進入 Quiet Mode**，仍尊重當前 Ghost 狀態。 |
| `ひと休み` | 15 分 | 低干擾計時；**不進入 Quiet Mode**。 |
| `読書に集中` | 25 分 | **啟用 Quiet Mode**，暫停 Ghost 的自發對話與自動頁面感知。 |

- 本版同一個頁籤同時間**只有一個**活動沙漏。再選一種時應由 UI 明確提示「切換／取代」；不暗中疊加計時器。
- 「計時中止」停止該沙漏。若是 25 分鐘模式，立即退出 Quiet Mode；只在訪客原本允許 Auto Talk 時恢復排程。
- 倒數與最終結束判定以 `Date.now()`／`endAt` 為準，`setInterval` 僅用於刷新面板上的秒數，不依靠 tick 計數；瀏覽器背景節流後也不漂移。
- 倒數不需持續開啟面板；可在已解鎖 Dock 上低調顯示剩餘／狀態。
- timer 不向 WordPress 伺服器申請工作、不發送 Push、不新增 LLM 請求。

> v0.1 把 3 分／15 分／25 分全部當 Quiet Mode；v0.2 將「泡茶提醒」與「需要不被打擾的閱讀」分開，理由是把所有短計時都靜音容易讓訪客誤以為芙莉蓮故障。這是**新增產品決策，請維護者／reviewer 明確確認**；若希望三種都靜音，僅改模式表，不要重寫架構。

### 4.2 Quiet Mode 的清楚邊界

Quiet Mode **不是**關閉 Auto Talk 偏好，它是附加的臨時 suppression：

- 新增小型查詢介面，如 `window.mpuSecretMenu?.isQuietModeActive() === true` 或獨立 `mpuIsQuietModeActive()`；未載入模組時安全預設 `false`。
- **抑制**：自動 Auto Talk tick、Story Talk 的自動抽取、SPA／startup 排程所觸發的主動 `mpu_chat_context()`、一般自動打招呼／自動內容事件（具體入口依 Phase 0 盤點）。
- **允許**：使用者主動 Chat、OK、觸摸、送禮、手動開選單和角色切換。現有睡眠與喚醒規則照舊，Quiet Mode 自身不得喚醒角色。
- **既已發送的 LLM／REST 請求**：不因開始 Quiet Mode 就隨便 abort／撤銷 checksum；已有回應仍依既有 session/history contract 收尾，應優先不搶佔當前畫面。需要在各個自動顯示接點加合適 guard，但**不能丟失已被後端計入 checksum 的歷史訊息**。
- **安全事件**：不改後端 transient 與風險策略；自發對話 tick 暫停時的安全事件可能較晚被消費，記錄既有允許漏播／到期的政策，不額外建立秘密定時巡檢。必要的安全處置仍由後端規則決定，彩蛋不應取代安全機制。
- **不排隊積欠的普通自發對話**：安靜模式解除後正常重設排程，不補播先前略過的 5 句或 5 篇故事。

### 4.3 防止 Auto Talk 被其他入口意外恢復

單純 `stopAutoTalk()` 無法達成上述語意。最低必要改動：

1. **在 `startAutoTalk()` 的最早期加入 Quiet Guard**，不可建立新 timer。原有 `mpuAutoTalk`、Chat Mode、睡眠／閒置等 guard 不應被移除。
2. **在既有 Auto Talk timer callback 發送事件前再檢查一次**，處理 Quiet Mode 在 timer 已排程後才啟用的競態；若 Quiet 啟動時 `stopAutoTalk()` 已清空 timer，第二道檢查仍是必要防禦。
3. SPA 與首次載入／回訪的**主動**頁面感知呼叫，在「即將發出請求」的入口檢查 Quiet，不僅在 `ukagaka-features.js` 的一個事件處理器中檢查。不要讓 `contextPending` 的 owner／in-progress flag 因略過而殘留。
4. focus／visibilitychange／Chat Mode 結束／Auto Talk Dock Toggle 所觸發的 `startAutoTalk()`，均由上層 Guard 統一壓制；不在每一處複製計時器邏輯。
5. 使用者在 Quiet 時主動把 Auto Talk OFF：**到期也不得自動把它重新打開**。使用者在 Quiet 時把 Auto Talk ON：狀態可記住，但直到 Quiet 結束才真正排程。

建議專門建立回歸測試：25 分鐘沙漏 → 切到其他文章 SPA → 打開聊天再退出 → 視窗失焦再聚焦 → 把 Auto Talk OFF 再 ON → 等待原 Auto Talk 間隔過去；Quiet 中不應有主動聊天 request／Story Talk 起始。

### 4.4 活躍 Story Talk、互動演出與沙漏啟動的關係

- 訪客主動開始 `読書に集中`，表示希望現在安靜；如有正在播放的 Story Talk，應明確呼叫既有 `mpuStoryTalk.cancel('quiet-mode')`，保留已完成段落 History，釋放自己的 `story-talk` Message Block。**不可直接將訊息 DOM 清空或自己釋放 Story Talk 的 block**。
- 若當前正在 Chat Mode、Gift Picker、觸摸／送禮：設定 Quiet 並不取消使用者主動操作；只是抑制後續的自動事件。
- 3 分／15 分普通計時不取消正在播放的 Story、Chat 或其他互動。
- 若已開始的非 Story 自動發話恰逢 Quiet 啟動，優先保持其既有完整性與 checksum 一致，而非為達成形式上的「絕對靜音」擅自取消半途 LLM 流。

### 4.5 跨 SPA／F5 的沙漏儲存與恢復

- 使用站點作用域 + `sessionStorage` 的 `mpu_secret_grimoire_timer_v1_<siteHash>`；**不可用 `mpu_setLocal()` 的 24h 包裝**。Storage 不可用時本頁計時仍可用，但顯示只限本頁。
- 存檔只含 `{v:1, kind:'tea'|'break'|'focus', startedAt:<ms>, endAt:<ms>}`；型別、數值與合理範圍（最長 25 分鐘，容許極小邊界誤差）均須驗證。
- SPA 切換時以同一個活躍 controller 處理；不建立重複 interval；F5 從 `endAt` 恢復剩餘時間，且恢復 Quiet Guard 時機必須早於新的自發對話排程。
- 多個分頁可有各自的計時器；**不要求跨分頁同步**。`sessionStorage` 不保證在所有瀏覽器還原模式下永久保存；期望值是同分頁的 reload／SPA。
- 若頁面載入時 `endAt` 已過：還原為「已完成」可供面板查看；不在剛載入時突然搶播角色台詞或喚醒芙莉蓮。過期／畸形資料自動清理。
- 不對計時器使用 localStorage 長期追蹤訪客行為，不新增伺服器 cron。

### 4.6 到點提醒：低優先級、不得搶台詞

- 到期先退出 Quiet Mode（如適用）、標記 timer 完成、更新面板／Dock；**這就算功能完成**。
- 若訪客已開啟面板或頁面可見、且原有 Ghost 沒有在打字、沒有 active Story／Chat／Gift／greet／context／sleep message，**可以選擇**播放一段固定日文提示；否則只顯示面板內「完成」，不要使用每 3 秒無限重試的提醒排程。
- v0.3 延用 v0.2 的默認方案：**面板／Dock 的視覺完成提示必須有，主氣泡播報為非必要加分項**。如果要做主氣泡播報，必須用現有 Message Block／ownership guard 並通過 E2E；不能直接在 arbitrary timeout 內呼叫 `mpu_typewriter()`。
- 後台 Auto Talk 關閉、角色睡眠、頁面隱藏、訪客正在看文章時，一律不強迫開氣泡；不能把 `mpuAutoTalk` 設回 true。
- 可使用支援的固定 emotion 作為加分演出，但先核對 tag 名稱與目前人格能否使用；不可假設 `good_mood.png` 在所有角色都存在。

---

## 5. Phase 3 — 可選的擴充功能（不阻擋 v0.3 MVP）

### 5.1 訪客互動統計／稱號

- **只在真實成功事件後記數**：Chat 訊息成功回覆、Gift 真實成功、觸摸真正命中有效 handler，而不是每次按鈕點擊或 request retry 都加一。
- 建議 localStorage 只存 aggregate counts 與去重日期，不存 Chat 原文、禮物附言、IP、身分資訊；可停用、清除。
- 指標可包含 `chatCount`、`giftCount`、`touchCount`、`lateNightVisitDays`；同一天多次訪問只算 1 天，日期邊界以瀏覽器當地時間為準。
- 稱號僅為趣味 UI，不能換取 API 權限或未公開內容；不要擅自把次數送進 LLM context。
- 若統計存在的唯一理由是把第三頁填滿，應**延後**，不為功能數量而增加事件掛鉤。

### 5.2 手動 Story Talk／整篇重播

- `tryStart()` **不是**「手動播放一篇」API，不能繞過 `start_chance`、冷卻和 Shuffle Bag 就隨便呼叫。
- 若以後實作，應另設經審核的 public method，規範：故事 ID 有效性、允許人格、Session 擁有權、完整中斷、跨角色 guard、History 是否再次記入、Shuffle Bag 是否消耗、六小時冷卻是否變更。
- **建議最初決策**：手動「再聽一次」不消耗 Shuffle Bag、不重置自然冷卻、不重複追加聊天歷史；只重播目前已知且使用者本次真正聽過的故事。單純從前端 Catalog 直接任意觸發未解鎖故事，暫不支援。
- 如覺得實作成本高，保留 Phase 1 的文字回顧即可，**不為重播功能擴建第二個 Typewriter 系統**。

### 5.3 動作／表情預覽

- 芙莉蓮專屬動畫需核對 `mpuCanvasManager.isCharacterMode`、`window.mpuFrierenManager`、`isFrierenMode`、動畫資產就緒與現有 playback API。
- 一切預覽都是使用者主動操作，不發 LLM，不在睡眠未喚醒時強迫觸發翻書，不打斷更高優先的 Chat、Story、Gift。
- 換成人格沒有該動畫時，功能停用且說明，不強行套用 Frieren 動畫到其他角色。

### 5.4 待討論候選功能（輕量、純前端擴充建議）

以下為不違反「純前端、無新後端 API、不搶主氣泡畫面」前提下，適合優先考慮納入「秘密の魔導書」後續討論的項目：

1. **訪客個人化「打字機速度」覆寫（可考慮放在「装丁」分頁，CP 值最高）**：
   - 允許訪客在瀏覽器端覆寫網站預設的 `mpuTypewriterSpeed`（例如 `ゆっくり / ふつう / 速い / 即時` 四段），寫入本模組專用 `localStorage`，並提供一鍵恢復站長設定；不影響後端選項或他人瀏覽體驗。
2. **「蒐集圖鑑」替代或先於「整篇 Story 重播」（§5.2 低成本替代案）**：
   - 完整重播 Story Talk 需處理中斷、冷卻與 History 隔離，實作成本較高；若先只在本機記錄「這台瀏覽器聽過的故事標題／收過或送過幾種禮物」，做成魔導書圖鑑清單，既幾乎沒有競態風險，也能保留收集與翻閱魔導書的樂趣。
3. **面板內「表情圖鑑／表情小窗」優於主角色動作預覽（§5.3 簡化版）**：
   - 芙莉蓮已有 30+ 種表情 PNG；與其動用主角色的 `mpuCanvasManager` / `triggerCharacterAnimation`，不如直接在面板內小框唯讀渲染 `mpuEmojiConfig` 的既有圖片，零狀態衝突且讓訪客能看到平常罕見的表情（如 `dizzy`、`vomit`、`good_mood`）。
4. **「一句話書籤（栞）」**：
   - 在「記憶の断片」每筆台詞旁提供輕量收藏按鈕，讓訪客將喜歡的台詞（純文字、上限例如 5–10 則）夾進個人書籤清單；同樣走 `textContent` 安全渲染，不碰 `mpuChatHistory` 或 LLM context。

---

## 6. 互動優先級與狀態契約（最重要的驗收核心）

### 6.1 對各功能的操作矩陣

| 狀態／操作 | 開啟魔導書 | 色票／文字回顧 | 啟動 25 分 Focus | 到點主氣泡提示 |
|---|---|---|---|---|
| 一般閒置 | 允許 | 允許 | 允許 | 可選，需取得顯示權 |
| Chat Mode 中 | 允許 | 允許 | 允許，**不取消聊天** | 不搶佔 |
| Chat SSE／JSON 回覆途中 | 允許，僅 UI | 允許，僅面板 | 允許，不 abort 回覆 | 不搶佔 |
| Story Talk 正在播放 | 允許，僅 UI | 允許，僅面板 | **取消 Story**，用既有 cancel | 不搶佔 |
| Gift Picker 開啟 | 先關 Gift Picker | 允許 | 可開始；不取消手動送禮 | 不搶佔 |
| 未喚醒的睡眠模式 | 允許，**不喚醒** | 允許 | 允許 | 僅面板提示 |
| Ghost 已被隱藏 | **全域鍵盤忽略**；已解鎖狀態保留，重新顯示 Ghost 後可用 Dock／密語 | 不需打開 Ghost | 計時可繼續 | 僅保存完成狀態 |
| 角色切換中 | 不觸發新對話 | 只讀本機 History | 計時可繼續 | 不搶佔 |
| 頁籤背景／SPA | 背景不接收新序列；SPA 只保留一份鍵盤 listener，狀態可保存 | 開回才更新 | 依時間戳持續 | 不強迫播報 |

### 6.2 Message Block / Typewriter / History Invariants

- `mpuMessageBlocking` 是現有訊息流程的仲裁工具，不是 Secret Menu 開關。**開面板本身不取得 Story Talk block，也不取消現有 Typewriter**。
- Phase 1 **不能呼叫 `mpu_typewriter()`**。若 Phase 2 最終決定增加到點口頭提醒，必須有明確畫面所有權、Timeout 取消與舊 callback 防護。
- 任何選單操作不得改動 `mpuChatHistory`，除非 Phase 3 的特定新故事重播設計另獲批准；也不能為了 UI 回顧自行寫入 synthetic pair。
- 不能中斷或改寫已發出的 checksum 主線；`MPU_CHAT_INTEGRITY_MODE=block` 下，從密語返回後下一次正常 Chat 必須維持 2xx／原本行為，不能出現 409 mismatch。
- 當另一個 Ghost 功能試圖搶佔畫面，Secret Menu UI 不應有晚到的 callback 把主氣泡清空；它只能更新自己 `#mpu_secret_menu` 的節點。
- 說話當中的角色沒有因選單而改變人格、表情／觸摸冷卻或 Story Bag 抽取結果。

### 6.3 初始化、重複事件與消失的 DOM

- 所有 document/window 事件 handler 要有 owner 並可以清理；全域密語鍵盤監聽器最多一份（不因面板關閉而卸載，但因 Ghost teardown 而清理）；重複初始化、連續 SPA 事件不得重複 Dock、重複提醒、重複投遞密語。
- 舊 DOM 拆掉後新的 DOM 需要安全重建；若 `#mp_ukagaka`、`#ukagaka-dock` 不存在，應 no-op，不得丟出例外使全站其他 JS 停止。
- 特別測試 Gift Picker 與 Secret Menu 交錯開關、選單開啟中 `mpuChange()`、角色隱藏、按 Esc、點外面與移動裝置點擊。
- 新模組意外壞掉時，正常聊天、角色動畫、Story Talk 和安全功能應能繼續運作；錯誤只走既有低干擾 log 路徑。

---

## 7. 檔案改動建議與階段交付

### Phase 1 必要檔案

| 路徑 | 改動 | 說明 |
|---|---|---|
| `js/ukagaka-secret-menu.js` | **新增** | **全域 `/frieren` 逐鍵偵測**、editable／IME／快捷鍵防護、Secret Menu Controller、Storage、Dock、Theme、History View、A11y、互斥與 DOM 生命週期 |
| `js/ukagaka-chat-send.js` | 最小修改（備援） | 只保留 Chat Mode Enter／正常送出的本機密語攔截，確保在 History 與 REST 之前；**全域入口不調用它** |
| `js/ukagaka-chat-events.js` | 最小修改（備援） | Chat Mode OK 按鈕在睡眠喚醒分支前使用共用密語攔截；**不用在此實作全站 listener** |
| `js/ukagaka-features.js` | 最小修改 | Ghost ready 初始化、可見性與必要 Dock coordination；不要把鍵盤序列邏輯寫回 features |
| `ghost/Frieren/frieren-interactions.js` | 條件性最小修改 | Gift Picker 打開時關閉 Secret Menu；保留原本 teardown 與可點擊邏輯 |
| `css/mpu_style.css` | 修改 | 獨立 namespace、theme variables、responsive、focus-visible、reduced-motion |
| `includes/core/frontend-functions.php` | 修改 | `SCRIPT_DEBUG` enqueue、必要的內建 CSS enabled flag、有限量 `mpuL10n` 文案 |
| `tools/node/build.js` | 修改 | 加入 `coreFiles` 並重建 `js/dist/ukagaka-bundle*.js` |
| `languages/*.pot`／`languages/*.po`／`*.mo` | 視既有慣例修改 | 如果新增 PHP 翻譯 keys，完整更新 i18n 產物；不可手工偽造編譯結果 |
| `tools/node/test-secret-grimoire-smoke.js` | **新增** | **全域鍵盤狀態機／editable 排除／timeout／IME／生命週期**、Chat Mode 備援、Storage、Theme、History、UI lifecycle、Esc 與重入 |
| `tools/e2e/secret-grimoire-e2e.js`（或沿用既有 runner） | **新增** | 真實 WordPress Playground + Playwright **直接於頁面鍵入、不打開 Chat Mode** 情境，另測 Enter／OK 備援與瀏覽器快捷鍵衝突 |

### Phase 2 才需要擴及的地方

- `js/ukagaka-core.js`：最小 Quiet Guard，包含 Auto Talk 入口和既排程 timer 二次檢查。
- `js/ukagaka-context.js`、`js/ukagaka-greeting.js`、`js/ukagaka-features.js`：只在必要的**自動觸發入口**增加 guard；維持 pending／history／checksum 契約。
- `js/ukagaka-secret-menu.js` 或輕量 `js/ukagaka-secret-timer.js`：時間戳、sessionStorage、低優先提醒、狀態生命週期。
- JS smoke 與 E2E：Quiet Mode 不被 focus、SPA、聊天出入與 Auto Talk Toggle 意外解除。

### 可避免的變更

- 不動 `includes/llm/chat-integrity.php`、Chat History Service、後端 Provider／SSE 產生器、Story Talk Shuffle Bag 的內部資料契約。
- 不放寬 WordPress REST 權限、不新增公開寫入 API、不修改 `mpu_setLocal()` 的 24h 既有行為。
- Phase 1 不改 `ghost/Frieren/stories.json`、不影響目前六篇故事和冷卻設定。
- **不改 moelog.com 網站主題，不接 Konami Code，也不新增任何外部自訂事件橋接。**
- 不建立新的全站監控函式庫、隱藏輸入欄、鍵盤輸入持久化；不要因 `/` 偵測而篡改瀏覽器／主題既有快捷鍵。

---

## 8. 自動化測試／手動驗收計畫

### 8.1 Phase 1 核心 Smoke Test

| 編號 | 情境 | 明確 PASS 條件 |
|---|---|---|
| S00 | **Chat Mode 關閉／一般文章頁直接打 `/frieren`** | 最後 `n` 鍵立即開獨立面板，無 Enter／OK、不先開聊天、Chat Mode 狀態不變；無 History／REST／SSE／wake／Typewriter 副作用 |
| S01 | Chat Mode `/frieren` Enter（備援） | 面板開、輸入清空、`mpuChatHistory` 逐項完全不變、未送 REST／SSE；全域 listener 不搶先觸發 |
| S02 | Chat Mode `/FRIEREN` OK（睡眠中，備援） | 面板開；不走 wake request、不喚醒角色、無 Typewriter 改寫 |
| S03 | 全域 `/friend`、`/frieeen` 等誤字；Chat 輸入 `/frierenx`、`/frieren hello` | 全域錯字不開面板；Chat 完整比對失敗按原本聊天流程。**全域逐鍵 `/frierenx` 在第 8 字元 `n` 已開面板，屬預期** |
| S04 | `MPU_CHAT_INTEGRITY_MODE=block` | 密語後正常問答無 checksum 409；多輪、JSON／SSE 各驗一次 |
| S05 | F5 + 新載入 | 解鎖 Dock 保留；History 依現有設計清空；面板不報錯 |
| S06 | 25h 後重新載入（fake clock） | 解鎖仍在，不受 `mpu_setLocal()` 24h 過期影響 |
| S07 | localStorage get／set 失敗或 JSON 壞掉 | 安全降級、不影響正常聊天；不虛報永久保存 |
| S08 | 多站點同 origin／非法 Theme 值 | 解鎖與配色不互相污染；非法色票安全退回站長設定 |
| S09 | 四種色票與恢復站長主題 | 每次即時套用，F5 維持，重設時不是無條件 `default` |
| S10 | `no_style=true` | 色票禁用，其他面板功能可安全使用／降級 |
| S11 | 最後 8 則 assistant entries | 類型映射正確、空狀態正常、Story Steps 不被誤合併 |
| S12 | `<img onerror>`、HTML／Markdown／長字串 | 以文字顯示、不執行 HTML 或 script、不破版 |
| S13 | Story Talk、Chat SSE、Gift 運行中以**全域鍵盤**打開面板 | 原本 Typewriter、history、Message Block、Story Session 不受影響；Gift 與面板互斥，輸入欄聚焦則不觸發全域 |
| S14 | Gift Picker／魔導書交錯打開 | 任一時刻只一個可見；Esc／點外面／焦點返回正確 |
| S15 | SPA burst、角色切換、反覆 init、hidden ghost | 不多個選單、不雙 handler、不 TypeError |
| S16 | 舊有管理指令與 `/help` | 角色權限、回應與列表完全維持原狀；`/frieren` 不露出 |
| S17 | 本機封印後 | Dock 消失、面板關閉，Theme 覆寫保留；**不打開 Chat Mode** 直接鍵入密語可重開 |
| S18 | 原始 JS 與 minified bundle | 頁面鍵盤主入口與 Chat Mode 備援的使用者行為一致，Dist Parity 通過 |
| S19 | 頁面搜尋、文章留言、密碼框、Chat 輸入、textarea、contenteditable、ARIA textbox／searchbox 等逐字打 `/frieren` | 全域 listener 忽略，不自動開面板；原元件仍完整收到輸入；Chat 備援只在 Enter／OK 生效 |
| S20 | `/fr` 暫停超過 2 秒，再打 `ieren`；Backspace／Esc／Tab／方向鍵中斷 | buffer 正確清除，不誤觸；連續正常輸入可命中；不出現殘留 buffer |
| S21 | 大小寫、Shift 產生 `/`、Ctrl／Alt／Meta、repeat、IME／composition、Dead／Process key | 合法 `/FRIEREN` 命中；快捷鍵／重複鍵／組字不觸發或誤記錄，無阻止正常瀏覽器操作 |
| S22 | 反覆 init、SPA、多次開關、Ghost hidden／removed、window blur、tab hidden、角色切換 | 監聽器恰好一份；適時停用／清理，buffer 不跨狀態殘留，Ghost 隱藏不會突然顯示面板 |
| S23 | Chrome／Firefox 的 `/` Quick Find、站內搜尋快捷鍵與 `event.defaultPrevented` | 不劫持瀏覽器／主題操作；記錄實際可行瀏覽器與已知限制，必要時 Chat Mode 備援可用 |
| S24 | 已解鎖關閉面板後再次全域 `/frieren`；面板已開／睡眠中再次輸入 | 關閉狀態能重開同一面板，已開狀態不新增／toggle 第二面板；睡眠不被喚醒 |

### 8.2 Phase 2 核心 Smoke／E2E

| 編號 | 情境 | 明確 PASS 條件 |
|---|---|---|
| T01 | 3、15、25 分鐘倒數 | 以 endAt 算剩餘；頁面背景節流後時間正確 |
| T02 | 25 分鐘進入 Quiet | Story 按原語意取消；不再新建 Auto Talk timer，無自動 Story 啟動 |
| T03 | Quiet 中 SPA／F5／blur→focus | 不觸發自動文章感想或自動對話；startup pending owner 不殘留 |
| T04 | Quiet 中主動 Chat／OK／送禮／觸摸 | 完全可用；Checksum 與 History 不被破壞 |
| T05 | Quiet 中 Auto Talk OFF→ON | 仍安靜；到期只恢復訪客實際偏好，不擅自改成 ON |
| T06 | SPA／F5／sessionStorage 失敗 | 同 tab 能恢復；Storage 失敗則以本頁為限；不重複 interval |
| T07 | 背景頁籤到期／睡眠／Story 進行中 | 面板記錄完成，不搶畫面、不喚醒、不無限重試 |
| T08 | 啟動後中止、切換模式、快速連點 | 不遺留計時器、不造成雙重到期、Quiet 正確解除 |
| T09 | 正在進行的自動 LLM 回覆 + Quiet 啟動 | 後端 checksum／History 繼續一致，畫面 ownership 不被破壞 |
| T10 | 完成後 Auto Talk 重排 | 只重建正常排程、不補播過期事件；原本關閉則維持關閉 |

### 8.3 回歸測試範圍

- 現有 Story Talk Phase 3 情境、普通 Auto Talk、起動／回訪問候、睡眠喚醒、Chat JSON／SSE、Gift Picker、身體觸摸、裝飾物、角色切換、SPA、Safety Event、Integrity `block`／`warn`、對話框四主題。
- WordPress Playground 搭配假 LLM Provider 測試，不呼叫付費 API。瀏覽器測試應明確區分 mock callback 與實際 DOM／REST；對成本、History、Checksum 皆保留可驗證紀錄。
- 既有 `tools/e2e/interaction-e2e.js`／`tools/e2e/lib` 可復用；不得為測試破壞正式產品的事件流程或降低既有斷言強度。

### 8.4 實際可執行指令（依 repo 現有 package.json）

```bash
# 全套 lint、smoke、theme parity、bundle、PHPUnit
npm --prefix tools/node run verify

# 僅 CSS lint
npm --prefix tools/node run lint:css

# 現有 interaction E2E；新測試可加入相同 runner
npm --prefix tools/node run test:interaction

# 現有 Story Talk E2E
npm --prefix tools/node run test:story-talk:e2e

# 打包產物
npm --prefix tools/node run build
```

- 若新增 `test:secret-grimoire`／`test:secret-grimoire:e2e`，應在 `tools/node/package.json` 登記；Phase 1 的核心 Smoke 納入 `verify`，E2E 依既有 CI／本機規則執行。
- 確認既有 `.github/workflows/dist-parity.yml` 與 PHP CI 通過；更新正式 Bundle 後 `git diff --check` 乾淨。
- 沿用目前 `lint:phpcs` baseline gate，不應為新增少量 PHP 註冊程式碼而重新產生整份 baseline。

---

## 9. 風險等級與停止條件

### 必須停止實作並回報（STOP）

1. **全域或 Chat Mode 備援的** `/frieren` 可能進入 `/chat/user`、喚醒 LLM 或變更 checksum，而未能在最小範圍安全攔截。
2. 新版把 Secret Menu 當成後台權限入口，或洩漏管理員 API／訪客個資。
3. 原始 JS 和 Bundle 的載入順序不一致，造成正常 Ghost 啟動失敗。
4. 面板對話歷史渲染可以執行不可信 HTML／script。
5. Phase 2 安靜模式造成已有 Chat／Context response checksum 異常或 Message Block 泄漏。
6. 需要改動後端 Chat History／Story Talk Shuffle Bag 內部語意才實作得出 MVP；應退回設計審查，不應直接大改.
7. 為實作全域密語而必須側錄所有按鍵、攔截表單輸入、劫持瀏覽器快捷鍵、跨 iframe 監聽，或令原有 Ghost／頁面操作發生全站性鍵盤故障。

### 不是 STOP 的選項

- 某些角色沒有 Frieren 專屬動畫 → 禁用 Phase 3 功能即可。
- 某瀏覽器禁用 localStorage／sessionStorage → 本頁記憶體安全降級即可。
- F5 後本次 Chat History 清空 → **符合現有設計**，不應為 Secret Menu 修改其契約。
- 不提供整篇故事重播、計時到期不說話 → **已定義的 v0.3 範圍限制**；**Chat Mode 關閉不是解鎖限制**。
- Ghost 被隱藏、焦點在輸入框、行動裝置沒有逐字 `keydown` 或瀏覽器 `/` 快捷鍵競合 → 全域密語暫不觸發，允許改用 Chat Mode 相容路徑；不強求侵犯其他元件的行為。

### 發布與回退

- Phase 1 **不得自動上線或改版號**；以獨立 feature branch + PR 交付、維護者測試後再決定合併。
- 回退應能只移除新 Secret Menu 模組、載入與 CSS，而不影響正常 Ghost；未知或損壞的本機 key 不影響啟動。
- Phase 2 另行 commit／PR 或清楚分段，保證可以只回退 Quiet Timer 而保留穩定的 Phase 1。
- Feature 預設不展示 Dock 圖示；即使功能已載入，未輸入正確密語不會顯示秘密 UI。

---

## 10. 給 Claude／Codex 的審查指示（先 REVIEW，不要 CODING）

> **請先審查本文件 v0.3 與 GitHub 最新 `main`，不要直接修改正式程式。**
>
> 1. 逐項驗證 §1 的程式契約、現有的外掛版本與最新 HEAD。**先查現有全域鍵盤 listener／網站快捷鍵、Ghost ready／visible／teardown 契約與 iframe／Shadow DOM 處理**；再核對 Enter／OK／睡眠喚醒順序、`mpu_setLocal()` TTL、Theme、`no_style`、Story Talk、Auto Talk 及 Gift Picker。
> 2. 區分 **Blocker**、**必修的小問題**、**可接受的已定義限制** 和 **未來可選功能**，不要把每個想像中的競態都升級成大型架構改造。
> 3. 優先檢查四個方向：**頁面直接鍵入 `/frieren` 不需 Chat Mode／Enter／OK**；全域 keyboard listener **不監控表單／IME、不劫持原網站快捷鍵**；兩種入口都不呼叫 LLM／改寫 History 且面板不搶 Story／Chat 主氣泡；Phase 2 Quiet Guard 不被 Auto Talk／SPA／focus 流程繞過。
> 4. 若有矛盾請給出「原始檔案／函式／重現條件／最小修正方案／測試」，而不是泛泛的最佳實務。
> 5. 審查輸出請用 `plan/Secret_Grimoire_Menu_v0.3_Review.md`，附 Blocker 表；若無 Blocker，只建議小幅 v0.3.1 修訂即可進 Phase 0 Audit，勿展開與本功能無關的大重構。
> 6. 本輪 **不要自行建立新 REST Endpoint、不要碰 Konami Code／主題程式、不要新增後端設置頁、不要合併、不要發版、不要部署**。

### 審查者／維護者需明確確認的產品細節

1. `紅茶 3分`、`ひと休み 15分` 是否維持普通計時、僅 `読書に集中 25分` 靜音？（本版的**推薦值**如此，理由是避免訪客誤會外掛故障；維護者可更改表格。）
2. 計時完成時是否只更新面板／Dock（推薦值），不自動強迫芙莉蓮開口？（可選的安全提示之後再做。）
3. **Ghost 被 `#remove` 隱藏時，已解鎖的 Dock 按鈕 `#mpu_secret_menu_toggle` 是否隨 `#ukagaka` 一併隱藏／停用**（以符合 §6.1「重新顯示 Ghost 後可用 Dock／密語」），還是仍允許在角色隱藏時直接從 Dock 打開魔導書？
4. **§5.4 候選功能優先順序**：例如是否將「訪客打字機速度覆寫」提前納入 Phase 1／Phase 2，或以「蒐集圖鑑／表情圖鑑」替代 Phase 3 的 Story 重播與主角色動畫預覽。

其餘核心決策（**全域鍵盤主入口、Chat Mode 次要備援**、固定 `/frieren`、不聯動 Konami、Phase 1 僅純前端選單／主題／記憶、24h helper 不可作永久解鎖、Dock 按鈕不塞進 `#ukagaka-dock ul`）已固定，不需再討論。

---

## 11. 驗收完成定義（Definition of Done）

**Phase 1 完成**須同時滿足：

- [ ] **Chat Mode 關閉時，在一般文章頁直接鍵入 `/frieren`（不按 Enter／OK）即可首次解鎖與再次呼出**；無需 Konami Code、網站主題配合或額外輸入欄。Chat Mode Enter／OK 相容路徑亦正確。
- [ ] 全域密語在表單／Chat input／編輯器／IME／組合快捷鍵／Ghost 隱藏時不誤觸；不劫持原本 `/` 快捷鍵，timeout／blur／SPA 生命週期正確，不能出現第二份鍵盤監聽器。
- [ ] 兩條密語入口與面板任何操作都不產生額外 LLM／REST 請求，不寫入或刪除正常聊天歷史；Integrity block E2E 通過。
- [ ] Dock 解鎖跨 F5／24h 保留、封印後消失，Storage 拒絕時安全退化且不誤報永久成功。
- [ ] 四種 Theme 與恢復管理員設定正確，`no_style` 下不出現錯亂 UI。
- [ ] 近期 8 筆 History 唯讀、安全地文字渲染；F5 清空如預期，Story Step 不被誤認為完整故事。
- [ ] Gift Picker、Story Talk、Chat SSE、睡眠／喚醒、角色切換、SPA 等回歸通過。
- [ ] Escape／焦點／窄螢幕／放大／`prefers-reduced-motion` 可用，面板不會卡住或無法關閉。
- [ ] `SCRIPT_DEBUG` 與正式 Bundle 同步、Build Parity、`verify`、PHP CI 及必要 E2E 通過；維護者確認後才可合併。

**Phase 2 完成**另外要求：Quiet 在 25 分鐘內經 SPA／F5／focus／Chat 往返仍可靠；一般 timer 不破壞 Auto Talk；timer 到期絕不搶 Story／LLM／睡眠台詞，且不會私自重新啟用原本關閉的 Auto Talk。

---

### 補充 A：從 v0.2 改到 v0.3 的差異

| v0.2 | v0.3 |
|---|---|
| 首次解鎖必須先進 Chat Mode，輸入 `/frieren` 再按 Enter／OK | **一般網頁直接鍵入 `/frieren`，最後 `n` 即開；完全不需進 Chat Mode** |
| Chat Mode 是唯一入口 | **Global keyboard sequence 是主要入口**；Chat Mode Enter／OK 留作手機／觸控／快捷鍵衝突備援 |
| 密語比對只看 `#mpu_user_input` | 全域逐鍵狀態機 + Chat 本機完整比對，共用 `unlockAndOpen()` |
| Enter／OK／睡眠喚醒是主要風險 | 新增 editable／IME／Shadow DOM、瀏覽器 `/`、Ghost 隱藏、SPA listener 清理等風險；原 Chat 風險維持備援驗收 |
| 開啟後關閉並可能回到聊天輸入欄 | 全域開啟時**不動 Chat Mode**；關閉依觸發來源安全還原焦點，不自動送去聊天欄 |
| 可依靠 Chat 前端事件完成觸發 | 鍵盤 listener 須隨 Ghost 就緒註冊／卸載，獨立於 Chat Send／Events；兩種 JS 載入模式測試 |
| v0.2 原 Phase 1／2／3 功能 | **完全保留**：配色、近期台詞、Dock、Quiet Timer、可選擴充，無新後端 API |

### 補充 B：v0.1 → v0.2 的沿用變更紀錄

| v0.1 項目 | v0.2 處理 |
|---|---|
| Konami Code / DOM 外部事件橋接 | **完整刪除；與網站主題互不相關** |
| 可自訂通關密語 | 先固定 `/frieren`，不增加後台設定 |
| `mpu_setLocal('...unlocked')` | 改站點作用域、無 24h TTL 的專用 localStorage |
| Phase 1 一口氣做選單＋配色＋回顧＋沙漏 | 分成 Phase 1（穩定 MVP）與 Phase 2（Quiet Timer） |
| 「上一句重播」直接呼叫 `mpu_typewriter()` | 改成面板內安全的文字回顧，不搶畫面 |
| `use_custom_style` / `--mpu-internal-dialog-bg` | 更正為現有 `no_style` 與實際 CSS variables |
| 直接呼叫全域 `closeGiftPicker()` | 改使用 Frieren Manager 及雙向互斥 |
| 沙漏僅靠 `stopAutoTalk()` | 需中央 Quiet Guard，涵蓋 auto、focus 與 SPA |
| 未定義重播 Story Talk 細節 | Phase 3 定義策略，MVP 不碰 Story Engine |
| 缺少 Enter／OK 喚醒差異 | 明訂 OK 按鈕在 wake branch 前攔截同一密語 |
| 未明確規範 F5 聊天歷史 | 保持現有 40-entry／F5 清空語意 |

**本計畫的價值不是替芙莉蓮增添一套新的大型系統，而是提供一個充滿伺か味道、足夠私密卻不涉及真正權限的「秘密魔導書」。先做到不打擾原本的芙莉蓮，再讓它慢慢變得好玩。**
