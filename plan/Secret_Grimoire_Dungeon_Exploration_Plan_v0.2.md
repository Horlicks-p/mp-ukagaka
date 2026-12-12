# 秘密の魔導書 — 迷宮探索與冒険者の記録 實作規格書 v0.2.4

> **文件性質**：已整合四方審查（v0.1 原案、Codex §8、Claude §9、ChatGPT 設計審查）、維護者 8 項拍板決策，以及三輪實碼與重放契約覆核（Claude／Codex，2026-12-12）的**最終定案規格書（Ready for Phase 4A）**。未獲開始實作指示前，不修改正式程式碼、資料結構或版本號。
> **前版文件**：[Secret_Grimoire_Dungeon_Exploration_Plan_v0.1.md](./Secret_Grimoire_Dungeon_Exploration_Plan_v0.1.md)（含 Codex／Claude 原始審查紀錄）、[Secret_Grimoire_Dungeon_Exploration_ChatGPT_Review.md](./Secret_Grimoire_Dungeon_Exploration_ChatGPT_Review.md)
> **關聯文件**：[Secret_Grimoire_Menu_Implementation_Plan_v0.4.md](./Secret_Grimoire_Menu_Implementation_Plan_v0.4.md)
> **審查基線**：`main` @ `v2.43.0`（Phase 1–3 已合併發版，`grimoire.json` `format_version: 2`、`MPU_REST_Grimoire`、`.mpu-grimoire-pulse-reading` 已就緒）
> **更新日期**：2026-12-12
> **v0.2.4**：Phase 4A–5A 已實作並合併 main 後，依現況改寫 §5.4（Phase 5B）：頒發改用 `titles.json` 固定台詞並定義兩個頒發時機與合併規則；聊天背景改為整段展開的 `{{admin_title_context}}`；同步更新 §0.1 #5、§6.1、§6.2。

---

## 0. 核心理念與已定案決策

> **強くなるための RPG ではなく、フリーレンと寄り道をするための RPG。**
> （不是為了刷數值變強的 RPG，而是與芙莉蓮一起繞遠路、收集無用民間魔法、留下共同回憶的小冒險。）

### 0.1 維護者拍板的 8 項決策（已定案）

| # | 項目 | 定案結果 | 實作期程 |
|---|---|---|---|
| 1 | 迷宮結構 | **混合制：固定路徑節點（`path`）＋ 隨機遭遇池（`encounters`）** | 4A（B1–B3 原型）、4C（B4–B10） |
| 2 | 金幣與商店 | **初版只做寶箱鑑定（20G）**；玄關旅人商店列為 4C 後選配 | 4A 鑑定、4C+ 商店選配 |
| 3 | 後台呈現位置 | `options/options.php` 新增 `cur_page=10` 專用頁 ＋ 右側欄迷你狀態卡 | 5A |
| 4 | 管理員 LLM 上限 | 預設豁免個人每日 3 輪（後台可關閉），但仍受每輪次數與全站日上限保護 | 4B |
| 5 | 稱號與日常聊天連動 | 支持，獨立於 Phase 5B 實作；頒發用 `titles.json` 固定台詞，聊天以 `personality.md` 的雙層 `{{admin_title_context}}` 整段注入（v0.2.4 改，見 §5.4） | 5B |
| 6 | 檢查點解鎖 | **固定地標必得鑰匙／通行證**；等級與 EXP 不阻擋迷宮進度 | 4A（B4 通行證）、4C（B7 鑰匙） |
| 7 | 固定台詞語言 | 4A 先寫**日文**，資料結構預留多語格式；LLM 敘述與 fallback 採同一有效語言 | 4A、4B |
| 8 | 書庫の番人（本站問答） | 支持，設計為**不阻擋攻略的額外獎勵事件**（僅讀公開文章） | 4C |

### 0.2 引用與版權邊界

- 本規格在玩法設計上參考了經典偽春菜「まゆら」（`maze.dat`）的機制精神（檢查點、節點附加遭遇、鑰匙捷徑、軟失敗、角色式解題、雙層旁白、無壓反差）。
- **嚴格不搬入**任何 Mayura 的台詞、節點名稱、迷宮地圖或素材，也不使用 Wizardry 專有名詞。所有樓層名、事件、道具與台詞皆為 MP Ukagaka 芙莉蓮原創。

---

## 1. 迷宮玩法設計：固定路徑 ＋ 隨機遭遇

### 1.1 三大區域與檢查點解鎖（完成形 B1F–B10F）

**原則：等級是成長紀錄，鑰匙才是攻略進度。** 必須的通行證／鑰匙由首次通過區域地標**必定取得**（不拼掉落機率、不卡等級）。

```text
迷宮の玄関
  │
  ├─ 入口 B1F（初始開放）
  │     B1F  古びた遺跡の入口
  │     B2F  崩れかけた通路
  │     B3F  旅人の野営地 ── 首次通過必得：corridor_pass（回廊の通行証）
  │                                  │
  ├─ 回廊 B4F（持有 corridor_pass）◀┘  ※ Phase 4A 顯示「準備中」，4C 開放
  │     B4F  霧の回廊
  │     B5F  忘れられた祭壇
  │     B6F  封印された扉 ── 首次通過必得：archive_key（書庫の鍵）
  │                                  │
  └─ 書庫 B7F（持有 archive_key）◀───┘  ※ Phase 4C 開放
        B7F  大魔法使いの書庫
        B8F  禁書の保管室
        B9F  古代魔法の間
        B10F 最深部 ── 首次踏破：非戰鬥式特別劇情與結局稱號
```

- 存檔獨立記錄穩定 ID：`checkpoint_keys`（如 `["corridor_pass"]`）與 `completed_landmarks`（如 `["b3_camp"]`），**不以 `max_floor` 或 `level` 反推解鎖**。
- 首次地標獎勵冪等：重訪地標時切換為「重訪台詞」，不重複發放鑰匙或首次獎勵。
- 玄關只保存已解鎖的起點（類似檢查點），**不保存中斷輪次的半途選項**。

### 1.2 步數、樓層、節點與遭遇的明確定義

為避免「步數」與「樓層」混用，定義如下：

- **1 輪（Run）＝ 1 個區域的固定路徑（`path`）**：每輪走 5 個固定節點（4 個一般節點 ＋ 1 個區域終點地標），目標體驗約 1–2 分鐘（待 4A 配合打字速度實測微調）。
- **所在樓層由固定節點決定**（不是隨機事件貼標籤）。
- **隨機遭遇（`encounters`）附加在一般節點前段**（每節點至多 1 個遭遇；終點地標不附加隨機遭遇）。
- 玄關、轉場、寶箱鑑定子步驟、結果頁、結算頁**皆不計入步數**。
- **抽取規則**：
  1. 完整 1 輪的 `allow_encounter: true` 節點中，**保證至少安排 1 個寶箱遭遇**（從前 3 個 `allow_encounter: true` 節點中抽出並預留）。若玩家在中途撤退或觸發陷阱送回玄關，不強行補播。
  2. **同輪不重複抽取**同一 `encounter.id`（首版**不做**「跨輪降低最近遭遇權重」，避免跨輪狀態脫離憑證快照導致伺服器重放不一致）。
  3. 當條件篩選後遭遇池不足時，明確退化為固定「空房間／無事發生」節點（不無窮重抽），並依造訪次數提供自嘲變化（如重訪多次後說「また何もないね」）。
  4. **軟失敗（陷阱）**：陷阱事件最壞結果為「傳送回玄關（提前結束本輪）」，**已完成節點的收益與費用照常結算**，不扣裝備、無死亡懲罰。

#### Phase 4A 最小原型路徑（B1F–B3F，5 節點）

| 步數 | 樓層 | 固定節點（`path`） | 遭遇／地標說明 |
|---|---|---|---|
| 1/5 | B1F | 古びた遺跡の入口 | 隨機遭遇（高權重含寶箱） |
| 2/5 | B1F | 崩れかけた側室 | 固定事件：`rusty_statue`（不疊加隨機遭遇，確保每輪可體驗 `rust_removal` 收藏前後差異；重訪以造訪次數變換台詞） |
| 3/5 | B2F | 細い通路 | 隨機遭遇（魔物／民間魔法／怪事） |
| 4/5 | B2F | 野営地へ続く階段 | 隨機遭遇（陷阱／寶箱／休息） |
| 5/5 | B3F | 旅人の野営地（地標） | 首次：固定短劇＋必得 `corridor_pass`；重訪：短台詞＋小獎勵 |

### 1.3 寶箱與鑑定狀態機（單次抽選、二段選擇）

發現寶箱時**先一次抽定本箱狀態**（例如 80% 寶箱怪 / 20% 真寶箱，待實測調整），之後所有互動皆操作同一個已決定的箱子，**絕不重抽**：

```text
發現寶箱（程式一次決定本箱狀態：mimic | treasure；UI 不顯示、LLM 不知道，不防開發者工具）
  ├─ [開ける] ──────────────────────────→ 選擇確認即記帳 → [次へ] 進下一節點
  ├─ [鑑定 20G]（金幣 >= 20 時顯示）
  │     └─ 選擇確認即扣款 20G（僅一次、不算額外步、不發 EXP）→ 顯示確定性線索
  │           ├─ [それでも開ける] ──────→ 選擇確認即記帳 → [次へ] 進下一節點
  │           └─ [素通りする] ──────────→ 略過此箱（0 收益）→ [次へ] 進下一節點
  ├─ [素通りする]（金幣 < 20 時取代鑑定）→ 略過此箱 → [次へ] 進下一節點
  └─ [帰る] ────────────────────────────→ 主動撤退並結算本輪既有已確認淨收支
```

- **初始金幣**：建議新冒險者初始給 `50G`（讓第一輪就能體驗鑑定）。
- **記帳時機**：所有費用與結果在玩家**選擇確認當下即記入本輪已確認帳目**，`[次へ]` 只負責推進至下一節點。因此「鑑定後立刻撤退」會保留 `-20G` 扣款；「開箱看到結果後還沒按 `[次へ]` 就撤退」同樣保留該次開箱獎勵與被害計數。
- **線索規則（4A 確定性）**：首版鑑定給出與箱子真實狀態一致的定性線索（如「……ミミックの気配がする。」「……これは本物の魔導書の気配だよ。」），**不寫與實際機率矛盾的 99%/1% 數字**。
- **金幣淨變化**：結算顯示本輪淨收支（收入減鑑定費，**可為負數**），角色總金幣下限為 `0`。
- **防重扣與防洩漏**：點擊鑑定或開箱立即鎖定按鈕；重繪、重試或雙擊不重複扣款；LLM 永遠不會收到尚未揭露的箱子中身。（註：前端抽籤與傳給瀏覽器的種子皆可被開發者工具檢視，本系統定義的「隱藏」為 UI 不洩漏、LLM 不知道，不為無競爭彩蛋建置逐步伺服器狀態。）

### 1.4 民間魔法收藏（`folk_spells`）與事件連動

- **命名統一**：為避免與選單「秘密の魔導書」及贈禮 `items.json` 的 `id: "grimoire"` 衝突，程式與存檔鍵名統一使用 **`folk_spells`** 與 **`folk_spells_count`**（UI 顯示仍稱「民間魔法」「○○の魔導書」）。
- **收藏改變迷宮體驗**：
  - Phase 4A 至少實裝 1 本收藏（如 `rust_removal`《銅像の錆を綺麗に取る魔法》）與 1 個條件節點（遇見生鏽銅像時，持有者多出 `[錆を落とす]` 選項，觸發專屬短台詞與小獎勵；未持有者照常可走完路徑）。
  - 條件使用宣告式檢查（`requires_spell: "rust_removal"`），**不在 JSON 裡寫任何可執行表達式**。
- **重複掉落與全圖鑑處理**：
  - `folk_spells` ID 去重；已收集過的魔法若再次抽到，改為顯示「前にも見つけたね」類台詞並轉換為固定少量金幣（如 `+15G`）。
  - 全圖鑑收集完畢後，原本的掉落事件改為直接發放固定金幣與對應台詞，不可陷入無窮重抽。

### 1.5 Phase 4C 擴充內容（4A 驗證好玩後推進）

- **B10F 非戰鬥式深層結局**：守門者對攻擊無效（設循環上限防卡關，超過次數自動給提示），正解是芙莉蓮式生活化選項（例如「隣で魔導書を読み始める」），首次踏破取得紀念性的無用民間魔法（如《紅茶がいつまでも冷めない魔法》）與稱號。
- **書庫の番人（本站公開文章問答）**：
  - 由 PHP 從**已公開（`publish`、無密碼）文章**產生可驗證的 2 選 1 題目（如「この書庫で一番古い記録が残されたのは何年？」），答案由程式決定、不靠 LLM。
  - **純額外獎勵事件**：答對給少量金幣／EXP 與特殊台詞，答錯只輕輕吐槽，**絕不阻擋攻略進度**；若文章資料不足或選項重複則自動退回一般遭遇。
- **玄關旅人商店（4C+ 選配）**：視 4A–4C 金幣收支實測決定是否加入（只賣趣味互動、下輪提示護符、未收錄民間魔法書或高級紅茶固定台詞，不影響權限、LLM 配額或數值戰鬥）。

---

## 2. UI 呈現、雙層聲音與生命週期契約

### 2.1 氣泡內 UI 佈局（244px，不另開視窗）

沿用 Phase 3 魔力感知的可捲動閱讀區樣式（`#ukagaka_menu[data-view="dungeon"]`），搭配**固定旁白層 ＋ 芙莉蓮台詞層**兩種聲音：

```text
┌──────────────────────────────┐
│ B1F · 1/5               50G  │ ← 1 行精簡狀態列 (.mpu-grimoire-dungeon-bar)
├──────────────────────────────┤
│      ＊ 宝箱を発見した ＊      │ ← 固定旁白層（置中標題／事實／數值，永不由 LLM 改寫）
│ ……嫌な魔力を感じるね。        │ ← 角色台詞層（4A 固定詞庫 / 4B LLM 1–2 句，mpu_typewriter）
│ でも、本物かもしれない。      │
├──────────────────────────────┤
│ [   開ける   ] [ 鑑定 20G ]  │ ← 最多 2 個選項（雙欄橫排，提交即鎖定）
│                   [  帰る  ] │ ← 底部撤退列（始終有出口）
└──────────────────────────────┘
```

- 選擇後結果頁同樣呈現：`＊ ミミックだった！ ＊`（旁白）→ 芙莉蓮台詞 → `EXP +20 ／ ミミック被害 +1`（固定數值行）→ `[ 次へ ]` `[ 帰る ]`。
- 入口頁（玄關）提供：出發起點按鈕（已解鎖區顯示起點，未實裝區若已拿鑰匙顯示 `B4F 準備中` disabled）、`[記録を見る]`（氣泡內精簡狀態卡，訪客也能看本機成長與收藏）、`[戻る]`。
- **訪客玄關不顯示「今日剩餘 LLM 輪數」**，避免彩蛋產生付費或計次壓力。

### 2.2 表情白名單與語言契約

- **表情白名單**：loader 必須複用既有函式 **`mpu_normalize_get_supported_tags()`** 與 **`mpu_normalize_resolve_emotion_tag()`**（比照 `includes/personality/personality-stories.php`），以 `ghost/<Character>/manifest.json` 的 `emoji.supported` 驗證每個 `emotion` 鍵，未知鍵直接丟棄並寫 debug log，**不另寫一套表情驗證**。
  - Frieren 已確認可用的實碼鍵名：被咬 `scared`／`stun`／`dizzy`、找到魔法 `good_mood`／`love`、鑑定識破 `smug_nod`、撿到金幣 `money`、撤退／無奈 `sigh`、思考 `thinking`、驚訝 `amazed`／`notice`。
- **語言一致性**：
  - Phase 4A 固定台詞先統一寫**日文**，JSON 結構從第一版就採多語對應格式（`{ "ja": [...] }`）。
  - 語言代碼由既有 **`mpu_resolve_language_code()`**（`includes/personality/personality-loader.php`）取得並統一正規化（例如將 `zh-TW`／`zh_TW` 正規化至同一鍵；注意 `mpu_resolve_language()` 回傳的是顯示名稱如「日本語」，不可拿來當 JSON 鍵）。
  - Phase 4B 的 LLM 敘述**使用探索目錄最終選定的有效語言**（再轉為顯示語言名稱給系統提示詞；若目錄只有 `ja`，LLM 也輸出日文），避免額度用完時語言突然從中文切換成日文；未來補齊 `zh_TW`／`en` 目錄後自然同步跟進。
  - UI 按鈕文字（如「探索に出る」「戻る」「帰る」）照常走 WordPress i18n（`mp-ukagaka` text domain）。
- **固定台詞變化**：為確保無 LLM 時依然耐玩，`fallback` 允許**陣列＋受控詞庫槽位**（沿用 `items.json` 的 `{slot}` 模式，如 `"{spell}かと思ったら、ただの{junk}だった。"`），前端載入安全目錄即可直接抽選替換，不需每步打伺服器取得 fallback。

### 2.3 單一出口清理與所有離開情境（防止 Mayura `sflag` 卡死）

吸取 Mayura 因 `sflag` 未重設導致角色永久沉默的教訓，迷宮模組（`js/ukagaka-secret-dungeon.js`）只透過**單一 `exitDungeon()` 清理路徑**交還控制權，並整合進 `ukagaka-secret-menu.js` 現有的 `mpuMenuModeActive`、`mpuChatGeneration` 與 `close()` 生命週期：

| 情境 | 狀態與結算處理 | 控制權歸還 |
|---|---|---|
| `[帰る]` 主動撤退 | 結算本輪所有已確認事件的淨收支、鑑定費與收藏（不算 `completed_runs`），顯示撤退結算或回玄關 | 400ms fade（reduced-motion 0ms）；留在選單，不誤啟自發對話 |
| 陷阱傳送回玄關 | 軟失敗；已確認事件的淨收支與收藏照常結算，回玄關／結算頁 | 留在選單，不自動啟動其他模式（如茶香読書） |
| 正常完成最後地標 | 結算一次（`completed_runs += 1`），冪等解鎖地標鑰匙 | 顯示結算頁，可選 `[もう一度]` 或 `[戻る]` |
| `Esc` / 對話框 `×` | 若在玄關／結算頁＝回主選單；若在探索中＝等同 `[帰る]` 撤退結算並回玄關 | 統一走 `exitDungeon()`，絕不留下隱藏的活躍探索狀態 |
| 切聊天／換角色／SPA 換頁 | 放棄尚未結算的半途輪次（不結算、不罰款）；**已結算待送出的管理員紀錄保留在佇列** | 取消迷宮持有的打字機／fetch／fade，只清自己擁有的資源，依接手模式歸還控制權 |
| 探索途中進入睡眠模式 | 停止產生新事件、取消未完成 LLM 請求，保留「結束並結算已確認事件／關閉」按鈕；不再播清醒台詞 | 結算或關閉後退回主選單（睡眠中鎖住迷宮按鈕，不誤啟自發對話） |
| `localStorage` 不可用（儲存退化，非離開出口） | 退化為本頁記憶體暫存，仍可完整遊玩當次探索 | 正常運作，不報錯 |

---

## 3. 資料結構與職責分離（延續 `grimoire.json` v2 原則）

**規則**：角色 JSON 只放世界觀、路徑、遭遇、收藏、稱號與短風格；`prompt_hint` 僅留伺服器端不外洩給前端；防幻覺契約、配額與獎勵驗證全部集中在 PHP。

### 3.1 `ghost/Frieren/dungeon.json`（Phase 4A 結構定案）

```json
{
  "_comment": "Frieren Personality - Dungeon Exploration catalog.",
  "format_version": 1,
  "display_version": "2026.12.1",
  "initial_gold": 50,
  "appraisal_cost": 20,
  "duplicate_spell_gold": 15,
  "slots": {
    "junk": ["欠けたティーカップ", "カビた干し肉", "誰かの古いブーツ"]
  },
  "folk_spells": [
    {
      "id": "rust_removal",
      "name": "銅像の錆を綺麗に取る魔法",
      "rarity": "common",
      "min_floor": 1,
      "note": "ヒンメルの像を磨くのにちょうどいい。"
    }
  ],
  "regions": [
    {
      "id": "ruins",
      "name": "古びた遺跡",
      "start_floor": 1,
      "end_floor": 3,
      "requires_key": null,
      "clear_key": "corridor_pass",
      "clear_key_name": "回廊の通行証",
      "path": [
        { "id": "b1_entry",  "floor": 1, "name": "古びた遺跡の入口", "allow_encounter": true },
        { "id": "b1_alcove", "floor": 1, "name": "崩れかけた側室",   "allow_encounter": false, "fixed_event": "rusty_statue" },
        { "id": "b2_hall",   "floor": 2, "name": "細い通路",         "allow_encounter": true },
        { "id": "b2_stairs", "floor": 2, "name": "野営地へ続く階段", "allow_encounter": true },
        { "id": "b3_camp",   "floor": 3, "name": "旅人の野営地",     "landmark": true }
      ]
    }
  ],
  "encounters": [
    {
      "id": "mimic_chest",
      "type": "chest",
      "min_floor": 1,
      "max_floor": 10,
      "weight": 30,
      "narration": { "ja": "＊ 宝箱を発見した ＊" },
      "intro_fallback": {
        "ja": ["部屋の隅に古びた宝箱がある。……嫌な魔力を感じるけど、気になるね。"]
      },
      "appraisal": {
        "mimic_clue": { "ja": ["……ミミックの気配がする。魔力が嘘をついているね。"] },
        "treasure_clue": { "ja": ["……これは本物の魔導書の気配だよ。開けてみようか。"] }
      },
      "chest_outcomes": [
        {
          "id": "bitten",
          "kind": "mimic",
          "weight": 80,
          "gold": [0, 0],
          "exp": [15, 20],
          "mimic_bite": true,
          "emotion": "scared",
          "narration": { "ja": "＊ ミミックだった！ ＊" },
          "prompt_hint": "宝箱を開けたらミミックに噛みつかれた直後の短い嘆きを淡々と返す。",
          "fallback": {
            "ja": [
              "暗いよ！怖いよ！……またミミックだった。",
              "おかしいな、今度こそ本物だと思ったのに。髪が縦ロールになりそう。"
            ]
          }
        },
        {
          "id": "real_spell",
          "kind": "treasure",
          "weight": 20,
          "gold": [10, 25],
          "exp": [25, 35],
          "drop_folk_spell": true,
          "emotion": "good_mood",
          "narration": { "ja": "＊ 民間魔法の魔導書を見つけた！ ＊" },
          "prompt_hint": "本物の宝箱から役に立たない民間魔法を見つけた控えめな喜びを短く語る。",
          "fallback": {
            "ja": ["ほら、やっぱり本物だった。珍しい民間魔法だよ。"]
          }
        }
      ]
    }
  ]
}
```

- 條件互動事件（如 `rusty_statue`）在 `choices` 中透過 `"requires_spell": "rust_removal"` 宣告額外選項；一般遭遇維持最多 2 選項，有特殊條件選項時替換原本次要選項（維持雙欄 2 鍵版面不爆框）。

### 3.2 確定性抽選契約（Phase 4A 釘死，供 4B／5A 重放驗證）

為使 Phase 4B `/narrate` 與 Phase 5A `/progress` 能以同一種子精確重放整輪流程並重算結果，Phase 4A 實作前端狀態機時**禁止使用 `Math.random()` 處理規則抽籤**，必須採用跨 JS／PHP 完全一致的確定性規則：

- **目錄版本雜湊（不依賴手寫版號）**：`catalog_hash` 由伺服器在載入 `dungeon.json` 時，對所有影響規則與獎勵的正規化欄位（路徑、遭遇、權重、金幣／EXP 區間、掉落、費用、鑰匙等）計算確定性雜湊（如 SHA-256 前 16 碼）；JSON 內的 `display_version` 僅作人工顯示註記，避免改了權重忘改版號而誤拒合法輪次。
- **PRNG 演算法**：固定採用 32 位元無號 **`mulberry32`**（`seed` 為 uint32）。PHP 為 64 位元整數，所有加法、乘法、位移皆須在每步執行 `& 0xFFFFFFFF` 並使用無號右移與 32 位元相乘（等同 JS `Math.imul`）確保位元級一致。
- **唯一加權演算法**：所有 `weight` 皆為正整數；**唯一採用 `roll = nextUint32() % totalWeight`**，依陣列原始順序做前綴和命中（不混用 floor 浮點映射）。
- **固定抽籤順序與固定消耗次數（絕不跳號）**：
  1. **保證寶箱槽位與預留**：取路徑中**前 3 個 `allow_encounter: true` 的節點**作為候選（不含固定事件如 `b1_alcove`）。若候選非空且該區樓層可抽的 `type === "chest"` 池非空：
     - 消費 **1 次** `nextUint32() % candidates.length` 決定保證寶箱節點 `guaranteedNodeId`。
     - 立刻消費 **1 次**加權抽籤從寶箱池選出並**預留** `reservedChestId`（先加入 `usedEncounterIds`，避免更前面的節點先抽走導致保證槽位無箱可抽）。
  2. **逐節點抽遭遇與箱子狀態**：依 `path` 原始順序走訪每個 `allow_encounter: true` 的節點：
     - 若該節點就是 `guaranteedNodeId`，直接配置 `reservedChestId`（不再重抽遭遇）。
     - 否則從同輪未出現且非預留（`!usedEncounterIds.has(id)`）的遭遇池消費 **1 次**加權抽籤；若此時可抽池已空，直接退回固定「空房間」且不消費遭遇抽籤。
     - 若該節點配置的遭遇為 `type === "chest"`，**立刻**消費 **1 次**加權抽籤抽定箱子狀態（`mimic`／`treasure`）。
  3. **節點結果選擇與固定結算亂數（絕不跳號）**：
     - **選項型節點（一般遭遇／固定事件）結果抽籤**：玩家確認選項後，先以 `weightedPick(choice.outcomes, gameplayRng)` 固定消費 **1 次**亂數決定本次結果（即使該選項的 `outcomes` 僅有 1 筆亦照常消費，確保日後新增第 2 個分支結果時不會造成既有輪次亂數錯位）；寶箱（狀態已在步驟 2 預抽）、地標（`first_clear`／`revisit`）與空房間不額外消費結果抽籤。
     - **每次事件結果結算固定消費 3 個 `gameplayRng` 值**（依序為 ① `gold` 區間值、② `exp` 區間值、③ `folk_spells` 掉落候選；因此選項型節點單步合計消費 1 + 3 = 4 次，寶箱／地標／空房間單步消費 3 次）：
     - **適用範圍涵蓋所有會結束該節點並記帳的結果**：一般遭遇、固定事件（如 `rusty_statue`）、地標首次／重訪、陷阱、空房間，以及寶箱選擇 `[素通りする]`（0 收益照樣消費 3 次）。唯有寶箱 `[鑑定 20G]` 屬事件內線索子步驟，尚未結束節點，不消費結果與結算亂數。
     - 即使 `gold: [0, 0]`、`exp` 為固定值、該結果無掉落，或圖鑑已收集滿改發金幣，這 3 個亂數值也一律照常消費、絕不跳過，確保日後微調單一事件區間時不會讓後續節點亂數整串錯位。
     - 區間 `[min, max]` 映射固定為 `min + (nextUint32() % (max - min + 1))`。
- **雙亂數流分離**：影響遊戲數值與掉落的 **`gameplayRng`** 與只影響台詞／槽位挑句的 **`flavorRng`** 徹底分開（台詞挑選可用獨立種子或 `Math.random()`）。日後增減 `fallback` 句數絕不影響既有種子的重放結果。
- **端對端跨語言測試向量**：Phase 4A 必須附帶共用測試向量（`tests/fixtures/dungeon-replay-vectors.json`），包含同一 `seed` 的 PRNG 前 N 筆輸出、**「保證寶箱抽在較晚節點且目錄僅一種寶箱」的防搶抽情境**、整輪抽出的事件序列、指定選擇序列（含鑑定與撤退）以及最終帳目（金幣淨值／EXP／掉落／地標），由 Node smoke test 與 PHPUnit 同時驗證完全一致。

### 3.3 `ghost/Frieren/titles.json`（Phase 5A）

- 首次完成探索條件為 `completed_runs >= 1`（不是 `total_runs`）。
- 網站成就年資採用階段制（如 5／10／20 年，依站長設定微調），`site_age_years` 明確定義為「**最早公開文章距今的年數**」，文案不冒充網站創立日期。

### 3.4 `ghost/Frieren/grimoire.json` 擴充（Phase 4B）

沿用 `format_version: 2`，選擇性新增短字串 `dungeon.style`（1 句角色迷宮語氣），共用規則與防幻覺契約放在 PHP `MPU_REST_Grimoire::build_dungeon_system()`。

---

## 4. 輪次憑證、LLM 敘述與配額契約（Phase 4B）

- **共用開局憑證（4B 導入，無狀態 HMAC，訪客與管理員共用）**：
  - Phase 4B 新增 `POST /mp-ukagaka/v1/grimoire/dungeon/start`（受既有 `check_session_token()` 與 `rate_limit()` 保護），開局時依角色與區域核發**無狀態 HMAC 簽章憑證（`run_token`）**（以 `hash_hmac( 'sha256', $payload, wp_salt( 'auth' ) )` 簽章，**訪客開局不在伺服器存任何資料**，與 §5.1「不建立永久訪客資料庫紀錄」一致；payload 含 `run_id`、`site`、`personality`、`region_id`、`catalog_hash`、`seed`、`expires_at` TTL 2 小時；4B 訪客與管理員皆可用於 `/narrate` 驗證，5A 再擴充管理員 `user_id`、`reset_generation`、開局快照與 `active_run_id` 正式入帳）。
  - **前端種子規則**：取得 `run_token` 時，前端**必須改用憑證內的 `seed`** 執行本輪抽籤；若 `/start` 失敗（網路錯誤或停用），本輪由前端自產種子、**從頭到尾使用固定台詞，中途不得切換成 LLM**（且 5A 下無憑證輪次不入正式存檔）。
- **呼叫粒度**：**每個已確認的事件結果至多 1 次 LLM 敘述**（1–2 句感想）。玄關、鑑定線索、地標必要劇情、結算摘要、短旅記、後台評語一律用固定文字。
- **配額與安全防護**：

| 項目 | 一般訪客 | 登入管理員（`manage_options`） |
|---|---|---|
| 個人每日 LLM 輪數 | 預設 **3 輪／IP／日**（後台可設 `0–20`） | 預設豁免（後台可關閉） |
| 每輪最大敘述次數 | 5 次（與區域節點數綁定） | 同左 |
| 同輪／同步重送 | 合併／快取同一敘述，不重扣額度 | 同左 |
| 單輪並行請求 | 每個活躍輪次至多 1 件進行中 | 同左 |
| 全站同時進行中上限 | 預設 **2 件同時進行**（採帶過期時間戳的名額租約 `lease_expires_at = now + timeout + 5s`，PHP 逾時或 fatal error 自動回收，絕不卡死；滿載直接走固定台詞） | **同左** |
| 全站日上限保護 | 預設 **100 次呼叫／日**（後台可調；後台狀態卡同步顯示今日剩餘次數） | **同左**（個人豁免不等於全站豁免） |
| 固定台詞遊玩 | 無上限 | 無上限 |

- **原子與安全約束**：
  - **每輪**第 1 個實際敘述請求原子取得該 `run_id` 的每日 LLM 資格；日期依 WordPress 網站時區，可信 IP 沿用既有 `MPU_REST_Base` 機制（不另存原始 IP）。
  - `/narrate` 請求須帶入 `run_token`、`step_index` 與 `steps_log[0..step_index]`；伺服器驗證 `run_token` 合法、未過期且 `catalog_hash` 符合後，以憑證內的 `seed` 重放至 `step_index`，核對該步的 `node_id`/`encounter_id`/`outcome_id` 確實合法產生；**不接收前端自由文字提示**，包在 `mpu_without_llm_tools()` 中，絕不寫入 `mpuChatHistory` 或 checksum。
  - 超額、全站並行滿載、停用 AI、逾時（如 8 秒）、輸出不合規格時立即退回同一結果的固定台詞，**絕不重新擲骰或改變獎勵**。

---

## 5. 正式存檔、前後台同步與「冒険者の記録」（Phase 5A & 5B）

### 5.1 訪客 vs 管理員信任邊界與 4A/4B 過渡規則

- **一般訪客**：純 `localStorage`（key 含 `siteHash` 與 `personality`；失效時退回記憶體），**不建立任何永久的訪客冒險資料庫紀錄**。（註：LLM 限流／短期配額與輪次 transient 在無外部物件快取的 WP 環境下仍會暫寫 `wp_options`，這是既有速率限制機制的正常行為，反安裝時會清除。）
- **登入管理員（`manage_options`）**：以 WordPress `user_meta`（`mpu_grimoire_progress`、`mpu_grimoire_titles`）為跨裝置正式存檔。訪客本機紀錄**不自動併入**管理員存檔。
- **4A／4B → 5A 過渡規則**：Phase 5A 上線後，管理員正式存檔**預設從零開始**（不自動將 4A／4B 開發測試期間的 `localStorage` 匯入正式存檔，確保所有正式數據皆經伺服器驗證）；若維護者有保留測試資料的需求，可於後台提供手動「一次性匯入本機紀錄（標註未經驗證）」作為可選輔助，絕不靜默合併。

### 5.2 正式存檔驗證與並發契約（Phase 5A）

為了避免「前端自報獎勵」、「50 筆去重滾出後重複入帳」或「雙分頁共用同一筆金幣鑑定」的帳務漏洞，採分期銜接設計：

1. **4A 預留**：前端狀態機自 4A 起就採用 §3.2 確定性 `mulberry32` 並結構化記錄每輪的 `catalog_hash`、`region_id`、`seed` 與 `steps_log`（每步的 `node_id`, `encounter_id`, `choice_id`, `appraised` 等），但 4A 不需伺服器憑證即可純固定台詞玩完。
2. **4B 憑證**：導入 `POST /grimoire/dungeon/start` 核發共用短期 `run_token` 供 `/narrate` 驗證。
3. **5A 正式入帳與單一活躍輪次鎖**：
   - **不依賴是否啟用 LLM**：Phase 5A 下，登入管理員即使關閉 LLM、純用固定台詞，開局也**一律呼叫 `POST /grimoire/dungeon/start`** 取得正式憑證；若因離線或請求失敗而無憑證，則該輪僅作本機趣味遊玩，**不寫入正式存檔**。
   - 管理員呼叫 `POST /grimoire/dungeon/start` 時，憑證額外綁定 `user_id`、`reset_generation`、開局時的 `gold`／`folk_spells`／`checkpoint_keys` 快照與 `revision`。
   - **單一活躍輪次與待送佇列銜接**：每位管理員、每個角色同一時間**僅允許 1 輪活躍正式探索**（開新輪會更新 `active_run_id`，使先前未結算分頁的舊憑證失效，杜絕雙分頁重複花同一筆 20G 鑑定）。
     - 玄關發起新輪前，前端須**先沖洗（flush）待送結算佇列**：先確認前輪結算完成或明確失敗，再開新輪。
     - **已入帳但回應遺失的重送**：`/progress` 收到重送時，**優先檢查已結算去重表**；若該 `run_id` 已成功入帳，直接回傳既有結算收據，**不因 `active_run_id` 已換成下一輪而拒絕**。
   - 結算時提交 `run_token` ＋ `steps_log` 至 `POST /mp-ukagaka/v1/grimoire/progress`（驗證 `manage_options` ＋ WP REST nonce），由伺服器端以同一 `seed` 與 §3.2 PRNG 規則重放選擇、驗證合法流程並重算金幣淨變化、EXP、等級、收藏、地標鑰匙與短旅記。
   - **去重與並發**：過期憑證一律拒絕；已結算的 `run_id` 去重收據保存至**對應憑證過期為止**（不再依賴固定 50 筆滑動視窗）；以 `revision` 檢查與單次受保護更新同時寫入獎勵與結算標記。
   - **重置與升版**：後台「重置我的冒險紀錄」會遞增 `reset_generation` 並清除 `active_run_id`，任何舊憑證或瀏覽器待送佇列皆被拒絕；`catalog_hash` 變更後舊輪次亦不會以新規則誤算。
   - 個人狀態回應全面加 `Cache-Control: no-store`，禁止共用快取；公開目錄與個人存檔分離讀取。

### 5.3 等級曲線與後台「⚔️ 冒險者紀錄」（`cur_page=10`）

- **等級公式**：每級升級需求為 `100 * level`（Lv.1→2 需 100、Lv.2→3 需 200、Lv.3→4 需 300；故 Lv.4 起點為累計 600 EXP，升 Lv.5 需 1000 EXP）。進度條顯示**當級內進度**（例：`620 EXP` 時顯示 `20 / 400`，即 `5%`，不是 `620 / 1000`）。
- **後台頁面位置**：
  - 在 [options/options.php](../options/options.php) 擴充 `$cur_page`（`0..10`），新增 `cur_page=10`（`⚔️ 冒險者紀錄`）載入 `options/options_page_grimoire.php`。
  - 在 `.mp-ukagaka-sidebar` 新增精簡迷你狀態卡（僅顯示 Lv、配戴稱號、金幣、最深層與詳細頁連結，**零 LLM 呼叫**）。
- **專用頁四大區塊**：
  1. **冒險者狀態卡**：等級、當級 EXP 進度條、配戴稱號切換下拉、所持金幣、最深層、探索完成次數、魔物擊退數、ミミック被害次數、以及芙莉蓮固定評語。
  2. **民間魔法圖鑑（`folk_spells`）**：網格展示已收錄（名稱＋稀有度＋芙莉蓮筆記）與未收錄（灰階＋出沒樓層）。
  3. **稱號牆（探索成就 ＋ 網站成就）**：進後台自動重算網站成就（公開文章數、核准留言數、最早公開文章距今年數）；已解鎖可一鍵配戴。
  4. **最近 10 輪短旅記 ＋ 迷宮設定表單**：
     - 短旅記由確定事件組合固定文字（例如「古びた遺跡でミミックに噛まれた。でも、銅像の錆を取る魔法を見つけた。」），只留最近 10 輪。
     - 設定存入 `mp_ukagaka` option：`grimoire_dungeon_enabled`、`grimoire_dungeon_llm_enabled`、`grimoire_dungeon_daily_llm_runs`（預設 `3`）、`grimoire_dungeon_admin_unlimited`（預設 `true`）、`grimoire_dungeon_site_daily_llm_cap`（預設 `100`）、`grimoire_dungeon_site_concurrency_cap`（預設 `2`）；頁面同時顯示「今日全站探索 LLM 剩餘次數」方便管理員測試時掌握額度；另附獨立 nonce＋確認提示的「重置個人冒險紀錄」按鈕。
- **反安裝清理**：[uninstall.php](../uninstall.php) 補上 `delete_metadata( 'user', 0, 'mpu_grimoire_progress', '', true )` 與 `delete_metadata( 'user', 0, 'mpu_grimoire_titles', '', true )`。

### 5.4 Phase 5B：稱號頒發與 `{{admin_title_context}}` 日常聊天連動（v0.2.4 改寫）

> 本節依 5A 實作後的現況改寫（維護者與 Claude 於 2026-12-12 討論定案）。核心原則：**頒發用固定台詞、聊天只把稱號當背景**；兩者都不新增 LLM 呼叫。

#### 5.4.1 現況盤點（5A 已具備、但尚無消費端）

- `mpu_grimoire_settle_official_run()` 的回應已有 `newly_unlocked_titles`（本次結算新解鎖的完整稱號定義）；稱號狀態 `mpu_grimoire_titles` 已有 `pending_announcements`（已解鎖、尚未頒發的稱號 ID 陣列）。
- **前端目前完全沒有讀取這兩個欄位**：解鎖只會出現在後台稱號牆，前台沒有任何頒發。5B 的主要工作是補上「誰來念、何時念、念完怎麼清」。
- 網站成就稱號可能在**沒有前台畫面的時機**解鎖：後台 `cur_page=10` 進頁時會呼叫 `mpu_grimoire_evaluate_titles()` 重算網站成就，例如文章剛滿 100 篇。

#### 5.4.2 稱號頒發（固定台詞，零 LLM）

- **資料**：`titles.json` 每個稱號新增選填欄位 `award_line`（日文 1 句，角色口吻），例：`「『遺跡の旅人』か。……最初の寄り道にしては、悪くなかったね。」`。沒寫的稱號用 `comments.title_award_default`（新增，含 `%s` 放稱號名）；兩者都沒有時用 PHP 內建預設句。`mpu_normalize_personality_titles()` 需接受並清洗這兩個欄位（字串、去頭尾空白、長度上限比照固定台詞）。
- **兩個頒發時機**：
  1. **探索稱號（結算當下）**：迷宮結算頁讀取 `/progress` 回應的 `newly_unlocked_titles`（**僅念本輪新解鎖的稱號**，先前尚未 ACK 的稱號留到下次開啟魔導書補念），在結算摘要之後一次顯示全文並一併 ACK（見下）。
  2. **其餘待頒發稱號（下次開啟時）**：網站成就，或結算頁沒念到的（例如結算回應遺失、經待送佇列補送、先前開啟時中途打斷）留在 `pending_announcements`。管理員下次**開啟魔導書**時，以頒發台詞**取代**該次開場白（不另開對話框、也不再呼叫開場 LLM）；**必須等打字機自然打完（或打字速度為 0 立即顯示完成）才送出 ACK**，中途關閉或離開不 ACK、下次開啟再補念。迷宮玄關不另外重念。
- **一次多個時的合併規則**：老站第一次判定可能同時解鎖多個網站成就（10 篇、100 篇、5 年、10 年…）。每次最多念 **1 句**：
  - 只念「最高階」的那個：同類條件取門檻最高者；跨類別依 `titles.json` 陣列順序取最後一個。
  - 其餘以一句固定台詞帶過（`comments.title_award_more`，例：`「……ほかにも称号が増えたみたいだね。あとで記録を見ておいて。」`）。
  - 全部視為已頒發並 ACK，不跨多次開啟逐一補念。
- **ACK**：新增 `POST /mp-ukagaka/v1/grimoire/titles/ack`（`manage_options`＋REST nonce＋速率限制＋`no-store`）。參數為 `cur_num` 與 `title_ids`；在 5A 的每使用者 `MPU_Atomic_Lock` 內，從 `pending_announcements` 移除這些 ID（只移除不新增，未知 ID 忽略，冪等）。網路失敗時下次可能重念，可接受。
- **待頒發的取得**：`GET /grimoire/dungeon/state` 的回應加入 `pending_announcements`（含名稱與已解析的頒發台詞，前端不需再讀 `titles.json`）。開啟魔導書時若是管理員模式，先讀這裡（可與既有開場流程並行，逾時則照常開場、不念）。
- **不頒發的情況**：睡眠中（延後到下次清醒時開啟）、訪客、`/frieren` 首次解鎖魔導書的那一次（保留原本的解鎖演出）、計時器或其他活動進行中直接進入該頁的那次。
- **不自動配戴**：解鎖不改 `equipped_title_id`，維持後台手動切換，避免覆蓋管理員已選好的稱號。

#### 5.4.3 日常聊天背景（`{{admin_title_context}}`）

- **變數展開成整段，而非只放稱號名稱**：`personality.md` 只放一行 `{{admin_title_context}}`。
  - **管理員且已配戴**：展開為一小段，包含稱號名、該稱號的 `description`（由 `titles.json` 提供的取得經過，模型不需自行編造）與口吻規則。例：
    ```
    - 管理人は『遺跡の旅人』という称号を持っている（初めて迷宮の区画を踏破した証）。
      称号は話題に関係する時だけたまに触れる。軽くからかってもよいが、何度も祝ったり、取得の経緯を作り話で補ったりしない。
    ```
  - **未配戴、訪客、或無法讀取稱號時**：空字串，並清掉因此留下的空行。這樣模型完全看不到「稱號」這個概念，不會出現「有稱號規則、卻沒有稱號」而自行編造的情況。
  - 口吻規則文字放在 PHP 內建預設；角色若要自訂，可在 `titles.json` 新增選填 `comments.title_context_rule`（含 `%1$s` 稱號名、`%2$s` 說明）。
- **注入位置（沿用既有閘門）**：在 [personality-loader.php](../includes/personality/personality-loader.php) 的 `mpu_resolve_system_prompt()` 中，於既有 `mpu_get_admin_profile_prompt_variables( $mpu_opt, $is_admin_audience )` 之後合併 `admin_title_context`。
  - 稱號依角色分開存，需要 `$personality_id`；`mpu_get_admin_profile_prompt_variables()` 目前不收角色 ID，故在 `mpu_resolve_system_prompt()` 內呼叫新函式 `mpu_grimoire_get_admin_title_context( int $user_id, string $personality_id, bool $is_admin_audience ): string`（放在 `grimoire-progress-functions.php`，非管理員直接回空字串），不改既有函式簽章。
  - 原本的 `{{admin_name}}`／`{{admin_nickname}}` 稱呼照舊，稱號只是額外背景。
- **自然涵蓋的範圍**：所有走 `mpu_resolve_system_prompt()` 的管理員對話（聊天、自發對話、觸摸、問候）都會帶到這段背景；口吻規則已限制只在話題相關時提起。
- **排除的範圍（公開日記）**：日記流程（[diary-functions.php](../includes/llm/diary-functions.php)）直接讀取 `personality.md` 而不經過 `mpu_resolve_system_prompt()`；因此在載入 `$base_prompt` 後會**主動剝除 `{{admin_title_context}}` 佔位符與該行**，確保公開日記既不會帶出管理人稱號，也不會將未展開的佔位符原樣送給 LLM。
- **快取**：`personality-loader.php` 只有每個請求內的 static 快取，切換稱號後下一個請求即生效，不需額外清除。
- **不做**：不在 `prompts.json` 新增「聊聊目前稱號」的自發主題（稱號已在 system prompt 背景中，另設主題易變成反覆祝賀，且與原作無關）；稱號不影響工具權限或系統指令優先級。

#### 5.4.4 測試與驗收

- PHPUnit：
  - `award_line` 的解析與後備順序（`award_line` → `title_award_default` → 內建）；多個待頒發時的「最高階＋其餘一句」選擇。
  - `/titles/ack` 在鎖內移除、未知 ID 忽略、重送冪等。
  - `mpu_grimoire_get_admin_title_context()`：管理員已配戴才展開；未配戴、訪客、稱號已不在目錄時為空字串；替換後不留空行。
  - 回歸：`mpu_resolve_system_prompt()` 對訪客的輸出與 5B 前逐字相同（除了 personality.md 多出的那一行被替換為空）。
- E2E（`grimoire-{debug,bundle}-dungeon-admin` 擴充）：結算解鎖探索稱號時結算頁出現頒發台詞並 ACK；預先塞入網站成就的 `pending_announcements` 後開啟魔導書，開場白被頒發台詞取代、且只念 1 句；睡眠中開啟不念；重開不重念。

---

## 6. 模組清單與實作分期路線圖

### 6.1 預計新增／修改檔案

| 層級 | 檔案 | 職責 |
|---|---|---|
| 人格資料 | `ghost/Frieren/dungeon.json`、`ghost/Frieren/titles.json`、`ghost/Frieren/grimoire.json`、`ghost/Frieren/personality.md`（5B 加一行 `{{admin_title_context}}`） | 路徑、遭遇、民間魔法、稱號（含 5B `award_line`）與短風格 |
| 核心 PHP | `includes/personality/personality-dungeon.php` | 載入與驗證 `dungeon.json`／`titles.json`（含 manifest 表情白名單檢查） |
| 核心 PHP | `includes/core/grimoire-progress-functions.php` | 等級計算、輪次憑證簽驗、重放結算、並發更新、稱號與網站成就判定；5B 新增 `mpu_grimoire_get_admin_title_context()` 與頒發台詞解析 |
| 核心 PHP | `includes/personality/personality-loader.php` | 5B：`mpu_resolve_system_prompt()` 合併 `admin_title_context` 變數 |
| REST API | `includes/rest/class-mpu-rest-grimoire.php` | 擴充 `/dungeon/catalog`、`/dungeon/state`、`/dungeon/start`、`/narrate`、`/progress`、`/titles/ack` |
| 後台 PHP | `options/options_page_grimoire.php`、`options/options.php`、`includes/admin-functions.php` | `cur_page=10` 冒險者紀錄面板、右側迷你卡、設定儲存與重置 |
| 清理 | `uninstall.php` | 清理 `mpu_grimoire_progress` 與 `mpu_grimoire_titles` |
| 前端 JS/CSS | `js/ukagaka-secret-dungeon.js`、`js/ukagaka-secret-menu.js`、`css/mpu_secret_menu.css`、`tools/node/build.js` | 獨立迷宮狀態機（納入 bundle 與 dist-parity CI）、選單接線與樣式 |

### 6.2 五階段交付與驗收標準（每階段可獨立回退）

| 階段 | 範圍 | 核心通過標準（Definition of Done） |
|---|---|---|
| **Phase 4A** | **B1–B3 迷宮核心原型（無 LLM）**：固定 5 節點（含 `b1_alcove` 固定 `rusty_statue`）、約 6 種遭遇、寶箱二段鑑定、1 本 `folk_spells`（`rust_removal`）＋ 條件選項、B3 地標必得 `corridor_pass`、§3.2 `mulberry32` 確定性抽籤＋雙亂數流、本機存檔與精簡狀態卡、固定台詞與雙層聲音、單一出口清理 | ① 無 LLM 完整跑通 B1–B3 並拿到通行證，重訪不重複領首次獎；② 寶箱開箱／鑑定後開箱／鑑定後略過／餘額不足／鑑定後撤退／開箱未按次へ即撤退收支正確、雙擊不重扣；③ 持有 `rust_removal` 前後生鏽銅像選項有差異、滿圖鑑不卡死；④ Node 與 PHPUnit 共用 `dungeon-replay-vectors.json` 端對端測試向量（含整輪事件與最終帳目）完全一致；⑤ 9 種離開出口（`帰る`、陷阱、正常完成、`Esc`、`×`、切聊天、換角色、SPA 換頁、睡眠）皆釋放迷宮資源並依接手模式與原偏好恢復控制權（不誤啟自發對話），另驗證 `localStorage` 不可用退化；⑥ 支援 debug＋bundle 模式並過 `verify` |
| **Phase 4B** | **憑證與 LLM 敘述層**：`POST /grimoire/dungeon/start`（訪客／管理員共用短期 `run_token`）、`POST /grimoire/narrate`、共用契約、訪客每日 3 輪／管理員豁免／全站日上限與全站並行上限、輪次與步驟去重、`mpu_without_llm_tools()`、逾時與失敗 fallback | ① fake provider 測試正常敘述、憑證無效／過期、個人超額、全站日上限與並行滿載、逾時、錯誤格式、離開後晚到回應；② 確認不帶工具、不寫 `mpuChatHistory` 與 checksum；③ 相同種子與選擇下獎勵與 4A 完全一致；④ 探索語言由 `mpu_resolve_language_code()` 正規化並與 fallback 一致 |
| **Phase 4C** | **迷宮內容完成**：B4–B6 霧の回廊、B7–B10 大魔法使いの書庫、更多 `folk_spells` 與重訪反應、B10 非戰鬥式特別結局、書庫の番人公開文章問答；（商店依實測選配） | ① 三區鑰匙鏈結（`corridor_pass` → `archive_key` → B10 結局）完整打通；② 書庫の番人僅讀公開文章、資料不足自動退回一般遭遇、答錯不阻擋進度 |
| **Phase 5A** | **後台「冒険者の記録」與正式存檔**：管理員單一活躍輪次鎖、開局狀態快照與重放重算、過期去重、`user_meta` 存檔、`titles.json`、網站成就、`cur_page=10` 面板（含今日全站 LLM 剩餘額度）、右側迷你卡、`uninstall.php` | ① 非管理員與無 nonce 拒絕；② 同輪重送（含已入帳但回應遺失後、已開 B 輪仍回傳 A 輪收據）、開新輪前先沖洗待送佇列、雙分頁開新輪作廢未結算舊憑證、關閉 LLM 仍走 `/start` 正式入帳、過期憑證、重置後重送、切帳號／角色、`catalog_hash` 變更全部通過 PHPUnit；③ 後台面板四區塊與迷你卡零 LLM 呼叫正常顯示 |
| **Phase 5B** | **稱號頒發與日常聊天連動**（§5.4）：`titles.json` 的 `award_line` 固定頒發台詞、結算頁與下次開啟魔導書兩個頒發時機、`POST /grimoire/titles/ack`、`/dungeon/state` 帶出待頒發；`mpu_resolve_system_prompt()` 合併 `{{admin_title_context}}` 整段背景 | ① 結算頁念探索稱號、開啟魔導書時以頒發台詞取代開場白，每次最多 1 句（多個時念最高階＋一句帶過）、睡眠與首次解鎖時不念、ACK 後不重念；② 非管理員、未配戴時 `{{admin_title_context}}` 為空且不留空行，訪客 system prompt 與 5B 前一致；③ 不新增任何 LLM 呼叫；④ 既有聊天與 integrity 回歸全數通過 |

---

## 7. 開工前最後檢查（進入 Phase 4A 時執行）

- 確認實作分支自 `main`（`v2.43.0`）另開新分支（例如 `feat/secret-grimoire-phase-4a`）。
- 4A 實作時同步補齊 `.pot` ＋ 4 份 `.po`（`mp-ukagaka.po`、`mp-ukagaka-ja.po`、`mp-ukagaka-zh_TW.po`、`mp-ukagaka-en_US.po`）並執行 `python languages/compile_po.py`，以及 `tools/node/build.js` 的 bundle 註冊與 `tools/e2e/secret-grimoire-e2e.js` 迷宮驗收測試。
