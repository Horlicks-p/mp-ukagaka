# 迷宮探索與冒険者の記録 — Secret Grimoire Phase 4 & 5 設計研究計畫書 v0.1

> **文件性質**：研究與架構設計規格（對照經典偽春菜「まゆら」探索模式與 MP Ukagaka 現有架構撰寫），尚未實作。
> **關聯文件**：[Secret_Grimoire_Menu_Implementation_Plan_v0.4.md](./Secret_Grimoire_Menu_Implementation_Plan_v0.4.md)（§6 探索、§6.7 管理員紀錄與稱號）
> **參考來源**：`L:\SoftWare\ghost\ghost\mayura\ghost\master\`（`maze.dat`、`ghost-mayura.dat`、`mayura.ini`）
> **基線架構**：`feat/secret-grimoire-phase-2`（Phase 1–3 已完成，`grimoire.json` `format_version: 2`，`MPU_REST_Grimoire` 與 `.mpu-grimoire-pulse-reading` 可捲動打字機已就緒）

---

## 1. まゆら（Mayura）探索模式深度拆解

實際檢視 `L:\SoftWare\ghost\ghost\mayura\ghost\master\` 後，まゆら的探索系統由三塊組成：**迷宮腳本（`maze.dat`）**、**持久狀態（`mayura.ini`）**、以及**外層主選單連動（`ghost-mayura.dat` 的 `menu.status`／`menu.item`／`menu.move`）**。

### 1.1 まゆら的呈現方式與核心魅力

| 面向 | まゆら的做法（實碼觀察） | 為什麼好玩／值得借鏡 |
|---|---|---|
| **入口與續玩** | `menu.adv` 提供 `はじめから` 與 `つづきから`；由 `mazesflag`（`20/21/40/90/100`）記住抵達過的電梯／樓層檢查點，不強迫每次從 B1 重走。 | 碎片時間友善：隨時能進、隨時能退、下次能接著往深處走。 |
| **對話框演出節奏** | 全部在氣泡內完成：**過場標題**（如 `＊ 魔物に出会った！ ＊`）→ **短敘述＋角色表情切換**（`\s[0]`〜`\s[7]`）→ **底部選項列**（方向／進門／開箱／`帰る`）。 | 不需另開複雜視窗，光靠文字節奏、表情與選項就很有 RPG 沉浸感。 |
| **無壓／反差感玩法** | まゆら自身設定為「等級 `????`、AC `-99`、死亡次數 `0`」；遇敵（`adv.fight`）不是硬核回合制算血量，而是看她吐槽或亂放超大魔法一回合清場，重點是看段子與領獎勵。 | **與芙莉蓮人設高度契合**：活過千年的大魔法使不會死在小怪手裡，真正的風險與笑點是「**寶箱怪（ミミック）**」和「**撿到沒用的民間魔法**」。 |
| **隨時可撤退** | 幾乎每個路口選項最後都附帶 `\q[帰る, adv.end]`，撤退時說一句生活化藉口（忘了買晚飯／忘了收衣服）就自然回日常。 | 部落格訪客隨時想回去看文章，不能有「關不掉或中離就懲罰」的壓力。 |
| **戰利品與外層系統連動** | 迷宮累積的 `mayura_gold`、`mayura_kill`、`itemlist`（如 `盗賊の小手`、`大天使の羽`）直接存進 `mayura.ini`，並反映在 `menu.status`（Wizardry 風格角色狀態卡）、商店消費、以及後續迷宮分支。 | 探索不是一次性小遊戲，而是會留下**可累積的成長軌跡與收藏**。 |

### 1.2 Web 部落格版（芙莉蓮）不該照搬的地方

1. **不照搬 300 節點靜態迷宮圖**：`maze.dat` 是手寫 B1→B10 的完整固定地圖（需走幾十步才到結局），在 WordPress 部落格上訪客停留通常 1–3 分鐘，每輪必須收斂在 **4–6 步（1–2 分鐘可走完）**。
2. **沒有雙人吐槽框（`\0`/`\1`）**：芙莉蓮是單角色氣泡，演出改以**芙莉蓮獨白＋表情變化＋選項互動**取代雙人相聲。
3. **文字量與版面限制**：魔導書氣泡寬度為 `244px`，選項必須精簡（最多 2 個主選項＋底部功能列），敘述區沿用 Phase 3 剛驗證成功的「**可捲動閱讀區＋打字機**」模式（`max-height: 45vh; overflow-y: auto`）。

---

## 2. 芙莉蓮「迷宮探索」玩法設計（融合まゆら精髓）

### 2.1 整體定位：輕量樓層探險（Run 制）＋ 檢查點深層解鎖

吸收まゆら的「**進度推進感 + 無壓趣味演出 + 狀態累積**」，但針對網頁體驗做 Run 制切分：

- **迷宮結構（分層解鎖，共 10 層 / 3 大區域）**：
  - **B1F–B3F：古びた遺跡の入口**（初始解鎖）— 偶遇低階魔物、老舊寶箱、旅人營火、常見民間魔法。
  - **B4F–B6F：霧の回廊**（Lv.3 或完成 3 輪解鎖）— 岔路謎題、較高機率的寶箱怪、稀有民間魔法。
  - **B7F–B10F：大魔法使いの書庫深層**（Lv.6 或完成 8 輪解鎖）— 古代守門魔物、深層寶物庫、稀有魔導書；**抵達 B10F 觸發一次性的「深層踏破」特別劇情（致敬まゆら的 B10 結局）**，之後仍可重複探索刷收藏與稱號。
- **一輪探索（1 Run）的節奏**：
  1. **入口頁（玄關）**：顯示目前等級／所持金幣／最深到達層，按鈕為：
     - `[探索に出る]`（或已解鎖深層時提供 `[入口 B1F]` / `[深層 B4F]` 等檢查點出發，呼應まゆら的 `つづきから`！）
     - `[記録を見る]`（在氣泡內看精簡版 Wizardry 風狀態卡：Lv / Gold / 魔導書數 / 稱號）
     - `[戻る]`
  2. **探索中（每輪 4–5 個事件步）**：
     - 程式依目前樓層從事件表抽 4–5 個事件（確保每輪至少出現 1 次「寶箱」事件，維持芙莉蓮招牌笑點）。
     - 每一步呈現：
       - **頂部狀態列（1 行）**：`B4F · 2/5 · 120G`
       - **中段敘述區**：2–4 句芙莉蓮台詞（LLM 生成或固定 fallback），使用 `mpu_typewriter()`，並依事件結果連動切換表情（如遇到寶箱時亮眼、被咬時驚慌／沮喪、找到魔導書時開心）。
       - **底部選項列**：最多 **2 個選項**（一排 2 顆按鈕，每格 4–6 全形字），最底列保留 `[帰る]` 隨時撤退。
  3. **招牌事件機制（金幣立刻有意義）**：
     - **寶箱事件（ミミック必登場）**：
       - 選項 A：`[開ける]`（高機率被寶箱怪咬住「暗いよ！怖いよ！」→ 記一筆 `mimic_bites`，極低機率開出稀有魔導書或大筆金幣）
       - 選項 B：`[鑑定 20G]`（金幣足夠時可用；芙莉蓮施展魔力判定魔法，給出「99% 是寶箱怪，但還有 1% 是魔導書的氣息…」提示，然後讓玩家再選 `[それでも開ける]` 或 `[素通りする]`）
       - 金幣不足時，選項 B 改為 `[素通りする]`。
     - **魔物事件**：比照まゆら的輕鬆輾壓感，選項如 `[ゾルトラーク]`（穩拿經驗值＋少量金幣）vs `[気配を消す]`（繞過，低機率順手撿到遺落物），沒有死亡懲罰。
     - **岔路／祭壇／休息事件**：風險與收益二選一（例如探索暗室拿魔導書 vs 安全路線拿穩定的 EXP）。
  4. **結算頁**：
     - 顯示本輪戰果：到達樓層、獲得金幣（`+G`）、獲得經驗值（`+EXP`、是否升級）、新入手的民間魔法魔導書、以及是否解鎖新稱號。
     - 按鈕：`[もう一度]`、`[戻る]`。

### 2.2 氣泡內 UI 佈局（沿用 Phase 3 已驗證樣式）

```text
┌──────────────────────────────┐
│ B4F · 2/5          💰 140G   │  ← 1 行精簡狀態列 (.mpu-grimoire-dungeon-bar)
├──────────────────────────────┤
│ 薄暗い部屋の奥に、古びた     │
│ 宝箱がひとつ置かれている。   │  ← 可捲動敘述區 (復用 pulse-reading 樣式 + mpu_typewriter)
│ ……ねえ、99%ミミックだけど    │     不寫入 mpuChatHistory
│ 1%は魔導書かもしれないよ。   │
├──────────────────────────────┤
│ [   開ける   ] [ 鑑定 20G ]  │  ← 最多 2 個事件選項 (雙欄橫排)
│                   [  帰る  ] │  ← 底部撤退列 (fade out 回入口或主選單)
└──────────────────────────────┘
```

- 沿用魔導書現有互動規則：
  - 睡眠／午休中（`mpu_isUnawokenSleepMode()`）鎖住主選單的「迷宮探索」按鈕（與追憶紀行／茶香読書／魔力感知一致）。
  - 進入「迷宮探索」與「帰る」沿用 240ms fade out / fade in；探索途中每一步的敘述切換直接用打字機更新，不整個氣泡反覆閃爍。
  - 探索期間維持 `mpuMenuModeActive = true`（擋自發對話與晚到台詞）；切聊天／換角色／SPA 換頁時乾淨中斷（未結算的半途輪次直接放棄，不留下壞狀態）。

---

## 3. 資料與程式職責切分（延續 `grimoire.json` v2 方案 A 原則）

沿用 Phase 3 定案的**方案 A 職責分離**：**角色資料檔只放世界觀、事件表、收藏與詞彙；防幻覺契約、配額限制、獎勵上限校驗全部留在 PHP 端**。

### 3.1 角色端檔案結構（`ghost/<Character>/`）

#### A. `ghost/Frieren/dungeon.json`（迷宮資料主檔）

角色資料夾**沒有** `dungeon.json` 時，主選單「迷宮探索」自動停用（對 DIY 角色零入侵）。

```json
{
  "_comment": "Frieren Personality - Dungeon Exploration catalog.",
  "format_version": 1,
  "steps_per_run": 5,
  "floors": [
    { "id": "entrance", "name": "古びた遺跡", "min_floor": 1, "max_floor": 3, "unlock_level": 1 },
    { "id": "corridor", "name": "霧の回廊", "min_floor": 4, "max_floor": 6, "unlock_level": 3 },
    { "id": "archive",  "name": "大魔法使いの書庫", "min_floor": 7, "max_floor": 10, "unlock_level": 6 }
  ],
  "grimoires": [
    {
      "id": "rust_removal",
      "name": "銅像の錆を綺麗に取る魔法",
      "rarity": "common",
      "min_floor": 1,
      "note": "ヒンメルの像を磨くのにちょうどいい。"
    },
    {
      "id": "sour_grape",
      "name": "甘い葡萄を酸っぱい葡萄に変える魔法",
      "rarity": "uncommon",
      "min_floor": 4,
      "note": "アイゼンが好きだった味になる。"
    }
  ],
  "events": [
    {
      "id": "mimic_chest",
      "type": "chest",
      "min_floor": 1,
      "weight": 25,
      "intro_fallback": "部屋の隅に古びた宝箱がある。……嫌な魔力だけど、1%は本物かも。",
      "choices": [
        {
          "id": "open",
          "label": "開ける",
          "cost_gold": 0,
          "outcomes": [
            {
              "id": "bitten",
              "weight": 78,
              "gold": [0, 0],
              "exp": [15, 25],
              "mimic_bite": true,
              "emotion": "shocked",
              "prompt_hint": "宝箱を開けたらミミックに噛みつかれた場面を、暗くて怖いと淡々と嘆く短い台詞にする。",
              "fallback": "暗いよ！怖いよ！……またミミックだった。髪が縦ロールになりそう。"
            },
            {
              "id": "real_grimoire",
              "weight": 22,
              "gold": [10, 30],
              "exp": [30, 45],
              "drop_grimoire": true,
              "emotion": "happy",
              "prompt_hint": "珍しく本物の宝箱から役に立たない民間魔法の魔導書を見つけた喜びを、控えめに語る。",
              "fallback": "ほら、やっぱり本物だった。しかも珍しい民間魔法の魔導書だよ。"
            }
          ]
        },
        {
          "id": "appraise",
          "label": "鑑定 (20G)",
          "cost_gold": 20,
          "outcomes": [
            {
              "id": "safe_skip",
              "weight": 100,
              "gold": [0, 0],
              "exp": [20, 30],
              "emotion": "smug",
              "prompt_hint": "魔力で宝箱の中身を確かめてミミックと見抜き、無駄な手間を省いたと淡々と述べる。",
              "fallback": "……やっぱりミミックだね。魔力が嘘をついている。今回は置いていこう。"
            }
          ]
        }
      ]
    }
  ]
}
```

> **安全性設計**：`outcomes` 的獎勵上下限、魔導書 ID、以及每條 `prompt_hint` 都由伺服器端直接讀 `dungeon.json` 驗證與組裝，前端永遠不能塞入自由文字或自訂獎勵。

#### B. `ghost/Frieren/titles.json`（稱號定義檔，Phase 5）

```json
{
  "_comment": "Frieren Personality - Adventurer Titles.",
  "format_version": 1,
  "titles": [
    {
      "id": "first_step",
      "category": "dungeon",
      "name": "寄り道の一歩",
      "description": "初めて迷宮探索を完了した",
      "condition": { "metric": "total_runs", "gte": 1 },
      "award_line": "最初の寄り道にしては悪くなかったね。"
    },
    {
      "id": "mimic_lover",
      "category": "dungeon",
      "name": "ミミックに愛された者",
      "description": "ミミックに10回噛まれた",
      "condition": { "metric": "mimic_bites", "gte": 10 },
      "award_line": "もう10回も噛まれたの？……まあ、私も人のことは言えないけど。"
    },
    {
      "id": "grimoire_collector",
      "category": "dungeon",
      "name": "民間魔法蒐集家",
      "description": "魔導書を5冊集めた",
      "condition": { "metric": "grimoires_count", "gte": 5 },
      "award_line": "役に立たない魔法がだいぶ集まったね。いい趣味だよ。"
    },
    {
      "id": "archive_keeper",
      "category": "site",
      "name": "書庫の主",
      "description": "公開記事が100件に達した",
      "condition": { "metric": "published_posts", "gte": 100 },
      "award_line": "この書庫にもずいぶん記録が溜まったね。百年後も残るかな。"
    },
    {
      "id": "far_from_millennium",
      "category": "site",
      "name": "千年には遠く及ばない者",
      "description": "サイト運営が5年以上続いている",
      "condition": { "metric": "site_age_years", "gte": 5 },
      "award_line": "人間の時間にしては長いね。私からすれば一瞬だけど。"
    }
  ]
}
```

#### C. `ghost/Frieren/grimoire.json` 擴充

沿用 `format_version: 2`，只需選擇性新增一句 `dungeon.style`（簡短角色敘述風格），共用的敘述規則與防幻覺契約放在 PHP 端。

---

## 4. 前後台同步與「冒險狀況反映到後台」完整架構

這部分是本次設計的核心。關鍵原則是：**一般訪客與管理員明確分流**，不把陌生訪客資料寫進 WordPress 資料庫，同時讓管理員擁有**跨裝置、防重試、前後台雙向連動**的正式冒險檔案。

### 4.1 狀態流向總覽

```mermaid
flowchart LR
    subgraph Frontend["前台魔導書 (JS)"]
        Guest["一般訪客"] --> LS["localStorage (瀏覽器本機)"]
        Admin["登入管理員 (manage_options)"] --> Engine["迷宮前端狀態機"]
        Engine -- "1. 載入正式存檔 & 配額" --> StateAPI["GET /grimoire/dungeon/state"]
        Engine -- "2. 步進敘述 (無自由文字)" --> NarrateAPI["POST /grimoire/narrate"]
        Engine -- "3. 結算同步 (run_id 冪等)" --> ProgressAPI["POST /grimoire/progress"]
    end

    subgraph Backend["WordPress 後端 (PHP)"]
        StateAPI --> Meta[("user_meta:\nmpu_grimoire_progress\nmpu_grimoire_titles")]
        ProgressAPI --> Validator["上限校驗 + run_id 去重\n+ 探索/網站成就重算"]
        Validator --> Meta
        NarrateAPI --> Quota["IP 每日 3 輪配額\n(Transient)"]
        NarrateAPI --> LLM["mpu_without_llm_tools()\nLLM 敘述 (失敗退固定文字)"]
    end

    subgraph AdminUI["WP 後台 (options.php)"]
        Meta --> Tab["cur_page=10\n⚔️ 冒險者紀錄面板"]
        Meta --> Sidebar["右側欄迷你狀態卡\n(選擇性)"]
        Tab -- "切換配戴稱號 / 調整探索設定" --> Meta
        Tab -- "檢查網站成就解鎖" --> Pending["pending_announcements\n下次前台開魔導書頒發"]
        Pending -.-> StateAPI
    end
```

### 4.2 存檔資料結構（`user_meta`）

不建立額外資料表，直接存在管理員自己的 `user_meta`（單一管理員僅兩筆精簡資料，反安裝時由 [uninstall.php](../uninstall.php) 一行清乾淨）：

1. **`mpu_grimoire_progress`**（array）：
   ```php
   array(
       'schema_version'    => 1,
       'level'             => 4,
       'exp'               => 620,
       'gold'              => 340,
       'total_runs'        => 12,
       'completed_runs'    => 9,
       'max_floor'         => 6,
       'monsters_defeated' => 28,
       'mimic_bites'       => 7,
       'grimoires'         => array( 'rust_removal', 'sour_grape' ), // 去重 ID 陣列
       'recent_runs'       => array( // 僅保留最近 10 輪，避免 meta 膨脹
           array(
               'run_id'        => 'run_...',
               'finished_at'   => 1765500000,
               'floor_reached' => 6,
               'status'        => 'completed', // completed | retreated
               'gold_delta'    => 45,
               'exp_delta'     => 110,
               'mimic_bites'   => 1,
               'found_grimoires' => array( 'sour_grape' ),
           ),
       ),
       'settled_run_ids'   => array( 'run_...' ), // 僅保留最近 50 筆，供冪等去重
       'updated_at'        => 1765500000,
   )
   ```
2. **`mpu_grimoire_titles`**（array）：
   ```php
   array(
       'unlocked'              => array(
           'first_step'     => 1765400000,
           'archive_keeper' => 1765500000,
       ),
       'equipped'              => 'archive_keeper', // 目前配戴中的稱號 ID
       'pending_announcements' => array( 'archive_keeper' ), // 尚未在前台頒發的稱號
   )
   ```

> **等級計算公式（單純且由後端重算）**：
> `exp` 單調累加，等級完全由後端依固定函數計算（例如每級需求 `100 * level` 累計：Lv.1→2 需 100、Lv.2→3 需 200、Lv.3→4 需 300…），前後台永遠不會對不起來。

### 4.3 REST API 設計（全部擴充既有 `MPU_REST_Grimoire`）

| 端點 | 權限 | 用途與安全約束 |
|---|---|---|
| `GET /mp-ukagaka/v1/grimoire/dungeon/state` | 公開（依登入身分分流） | 回傳：目前角色是否支援迷宮、精簡版 `dungeon.json` 目錄（不含 `prompt_hint`）、今日剩餘 LLM 敘述輪數。**若為已登入管理員**，一併回傳伺服器 `progress`、`titles`、`pending_announcements`（作為正式存檔）。 |
| `POST /mp-ukagaka/v1/grimoire/narrate` | `check_session_token()` + `rate_limit()` | 僅接受 `cur_num`, `run_id`, `step_index`, `event_id`, `choice_id`, `outcome_id`, `floor`。後端查 `dungeon.json` 驗合法性 → 依 IP 每日 3 輪配額（同 `run_id` 步數上限、同步快取不重扣）→ `mpu_without_llm_tools()` 呼叫 LLM → 超額或失敗回 `line: ""` 讓前端切固定文字。 |
| `POST /mp-ukagaka/v1/grimoire/progress` | `current_user_can('manage_options')` + WP REST nonce | 管理員專屬結算同步。校驗 `run_id` 冪等去重、單輪 `gold_delta`/`exp_delta`/`mimic_bites`/`found_grimoires` 不超過該角色 `dungeon.json` 定義的單輪最大合法值（防止異常封包寫壞紀錄）→ 寫入 `user_meta` → 重算探索＋網站成就 → 回傳最新 `progress`、`titles` 與新解鎖稱號。 |
| `POST /mp-ukagaka/v1/grimoire/titles/ack` | `current_user_can('manage_options')` + WP REST nonce | 管理員在前台看過芙莉蓮頒發稱號的開場白後呼叫，將該稱號自 `pending_announcements` 移除，確保每個稱號只頒發一次。 |

> **為什麼前台結算不用每次步驟都打後端？**
> 一輪探索只有 4–5 步，只在**整輪完成或主動撤退結算時**打一次 `POST /grimoire/progress`。這樣伺服器寫入次數極低、不會拖慢操作手感，而且結算失敗時前端可保留待同步隊列於下次開啟補送（因有 `run_id` 冪等保護，補送完全安全）。

### 4.4 後台「⚔️ 冒險者紀錄」頁面設計（反映冒險狀況）

完全融入現有 [options/options.php](../options/options.php) 的架構：

1. **分頁註冊**：
   - 在 [options/options.php](../options/options.php) 新增 `cur_page=10`（`⚔️ 冒險者紀錄`）指向新檔 `options/options_page_grimoire.php`，並更新 `$cur_page` 範圍檢查（`0..10`）。
   - 沿用現有的 `.mpu-frieren-admin` 視覺風格與 `mpu_handle_options_save()` 表單儲存流程（`includes/admin-functions.php`）。

2. **頁面四大區塊**：
   - **區塊 1：冒險者狀態卡（致敬まゆら `menu.status`）**
     - 顯示管理員目前等級、EXP 進度條（距離下一級還差多少 EXP）、目前配戴稱號（下拉選單即時切換）、所持金幣、最深樓層、總探索次數、魔物擊退數、**ミミック被咬次數**。
     - 右側附一張「芙莉蓮的評語」對話框（依等級／被咬次數／最近戰果選對應固定台詞，不呼叫 LLM，載入零延遲）。
   - **區塊 2：民間魔法魔導書圖鑑（Grimoire Collection）**
     - 以卡片網格列出 `dungeon.json` 定義的全部魔導書：已收錄顯示書名、稀有度徽章與芙莉蓮筆記；未收錄顯示灰階鎖定與出沒樓層（如 `B4F〜`）。
   - **區塊 3：稱號一覽（探索成就 ＋ 網站成就）**
     - 進後台開啟此頁時自動重算一次「網站成就」（公開文章數、核准留言數、網站首篇公開文章至今營運年數），剛達標就直接亮起並排入 `pending_announcements`。
     - 已解鎖的稱號可直接點「配戴」；配戴中的稱號顯示於狀態卡（Phase 5+ 可選開放 `{{admin_title}}` 給 `personality-prompts.php` 聊天使用）。
   - **區塊 4：近期冒險日誌（最近 10 輪）＋ 迷宮探索設定**
     - 表格呈現最近 10 次探索時間、到達樓層、結局（踏破／撤退）、金幣／EXP 變動、拾獲魔導書。
     - 探索設定表單（存入既有 `mp_ukagaka` option）：
       - `grimoire_dungeon_enabled`（啟用迷宮探索，預設 `true`）
       - `grimoire_dungeon_llm_enabled`（啟用探索 LLM 敘述，預設 `true`）
       - `grimoire_dungeon_daily_llm_runs`（每 IP 每日 LLM 敘述上限，預設 `3`，範圍 `0–20`）
       - `grimoire_dungeon_admin_unlimited`（登入管理員豁免每日 LLM 上限，預設 `true`）
       - 「重置個人冒險紀錄」按鈕（獨立 nonce＋確認提示，只清目前管理員自己的 `user_meta`）。

3. **跨分頁微幅反映（選擇性加分）**：
   - 在 [options/options.php](../options/options.php#L351-L357) 右側欄 `.mp-ukagaka-sidebar` 的「控制台狀態」卡下方，加一張 4 行高的迷你「冒険者ステータス」卡（顯示 `Lv.4・ミミックに愛された者・💰340G・B6F`＋連結「查看詳細紀錄 →」），讓管理員平常進後台調設定時也能感受到冒險世界一直在運作。

---

## 5. 模組清單與載入順序規劃

嚴格遵守 [CLAUDE.md](../CLAUDE.md) 與 `mp-ukagaka.php` 的模組載入順序：

| 層級 | 檔案 | 職責 |
|---|---|---|
| 人格資料 | `ghost/Frieren/dungeon.json` | 芙莉蓮迷宮樓層、事件表、民間魔法圖鑑 |
| 人格資料 | `ghost/Frieren/titles.json` | 芙莉蓮稱號定義（探索成就＋網站成就） |
| 核心 PHP | `includes/personality/personality-dungeon.php` | 載入與驗證 `dungeon.json`、`titles.json`（掛在 `personality-grimoire.php` 後） |
| 核心 PHP | `includes/core/grimoire-progress-functions.php` | 等級計算、單輪上限校驗、`user_meta` 讀寫、網站成就與稱號判定 |
| REST API | `includes/rest/class-mpu-rest-grimoire.php` | 擴充 `/dungeon/state`、`/narrate`、`/progress`、`/titles/ack` |
| 後台 PHP | `options/options_page_grimoire.php` | 後台 `cur_page=10` 冒險者紀錄面板與設定頁 |
| 後台 PHP | `options/options.php`、`includes/admin-functions.php` | 註冊 `cur_page=10`、表單保存與重置處理 |
| 清理 | `uninstall.php` | 清理 `mpu_grimoire_progress` 與 `mpu_grimoire_titles` 兩筆 `user_meta` |
| 前端 JS | `js/ukagaka-secret-dungeon.js`（獨立模組） | 迷宮狀態機、畫面渲染、本機／管理員存檔橋接（放進 `tools/node/build.js`） |
| 前端 JS/CSS | `js/ukagaka-secret-menu.js`、`css/mpu_secret_menu.css` | 主選單啟用「迷宮探索」、稱號頒發開場白接線、迷宮氣泡樣式 |

> **為什麼建議把迷宮拆成 `js/ukagaka-secret-dungeon.js`？**
> 目前 `js/ukagaka-secret-menu.js` 已經 781 行，若再塞入迷宮狀態機、寶箱鑑定流程、狀態卡與結算同步會超過 1,300 行。比照 Phase 2 拆出 `js/ukagaka-secret-timer.js` 的成功模式，把迷宮獨立成 `window.mpuSecretDungeon`，由 `ukagaka-secret-menu.js` 掛載進 `#ukagaka_menu` 最清爽好測。

---

## 6. 建議實作分期（每個子階段可獨立驗證與回退）

| 階段 | 交付內容 | 驗證重點 |
|---|---|---|
| **Phase 4A：離線可玩的迷宮核心** | `dungeon.json`、`personality-dungeon.php`、`GET /dungeon/state`、`js/ukagaka-secret-dungeon.js`、氣泡 UI、表情連動、寶箱鑑定花金幣、訪客 `localStorage` 存檔、固定台詞跑完一整輪 | Node smoke test（事件抽取、寶箱扣金幣、狀態機邊界）、PHPUnit（loader 驗證）、Playwright E2E（完整 1 輪＋中途撤退＋睡眠鎖定） |
| **Phase 4B：LLM 敘述層** | `POST /grimoire/narrate`、共用敘述契約、IP 每日 3 輪 `run_id` 配額、同步快取、超額／失敗無縫退回固定文字 | PHPUnit（工具關閉、無自由文字注入、配額計算、超額退回）、Playwright E2E（fake provider 實測正常＋失敗退路） |
| **Phase 5：後台「冒険者の記録」與稱號** | `titles.json`、`grimoire-progress-functions.php`、`POST /grimoire/progress` & `/titles/ack`、`options_page_grimoire.php`、右側欄迷你卡、前台頒發稱號、`uninstall.php` 清理 | PHPUnit（權限拒絕非管理員、上限校驗、`run_id` 冪等去重、探索／網站成就判定、只頒發一次）、手動檢視 WP 後台面板 |

---

## 7. 待確認的設計決策（動工前請維護者拍板）

在進入 Phase 4A 寫碼前，建議先確認以下 5 件事：

1. **迷宮結構偏向哪一種？**
   - **(A) 混合制（推薦）**：平時每輪抽 4–5 個隨機事件，但有 B1–B10 分層解鎖與檢查點，首次抵達 B10F 觸發特別結局（兼顧耐玩度與まゆら的「攻略感」）。
   - **(B) 純隨機 Run 制**：單純一直抽隨機事件累積數值與收藏，不做 B10 特別結局。
   - **(C) 類まゆら固定劇本地圖**：手寫固定迷宮房間路線（工作量較大，但劇情密度最高）。
2. **金幣用途是否需要「商店」？**
   - 第一版先做「迷宮內花金幣鑑定寶箱（20G）」即可，還是也想在後台／玄關加一個簡化商店（例如花金幣買「下輪必遇稀有事件護符」或純裝飾收藏品，呼應まゆら的秋葉原商店）？
3. **後台呈現位置**：
   - 主面板放在現有 `MP Ukagaka 選項` 的新分頁（`cur_page=10` `⚔️ 冒險者紀錄`）＋右側欄迷你狀態卡，這樣的露出度剛好嗎？
4. **管理員的 LLM 每日上限**：
   - 一般訪客維持每 IP 每日 3 輪 LLM 敘述；登入管理員（你自己測試／遊玩）預設**豁免上限**，並在後台可開關，是否 OK？
5. **聊天中的 `{{admin_title}}` 連動**：
   - 要放在 Phase 5 一起做（讓芙莉蓮平常聊天就知道你目前配戴「ミミックに愛された者」等稱號），還是先獨立在 Phase 5 之後再評估？
