/**
 * MP Ukagaka Core Bundle
 * 
 * 包含: ukagaka-base.js, ukagaka-core.js, ukagaka-story-talk.js, ukagaka-secret-timer.js, ukagaka-secret-dungeon.js, ukagaka-secret-menu.js, ukagaka-anime.js, ukagaka-emoji.js, ukagaka-context.js, ukagaka-greeting.js, ukagaka-dialog.js, ukagaka-chat-history.js, ukagaka-chat-mode.js, ukagaka-chat-format.js, ukagaka-chat-sse.js, ukagaka-chat-send.js, ukagaka-chat-events.js, ukagaka-chat-wake.js, ukagaka-features.js
 */

// ========== ukagaka-base.js ==========
// ====== 全域設定 ======
const mpuClick = "next";
const mpuNextModeInitial = "sequential"; // 暫存變數，實際模式由 mpuMsgList.next_msg 決定
const mpuDefaultMsgInitial = 0;         // 暫存變數，0: 隨機第一條, 1: 第一條

window.MPU_STATE = window.MPU_STATE || {
    dialog: {
        nextMode: mpuNextModeInitial,
        defaultMsg: mpuDefaultMsgInitial,
        msgList: null,
    },
    autoTalk: {
        enabled: false,
        interval: 12000,
        baseInterval: 0,
        timer: null,
    },
    typewriter: {
        timer: null,
        speed: 40,
    },
    llm: {
        aiTextColor: "#000000",
        aiDisplayDuration: 8,
        aiDisplayTimer: null,
        ollamaReplaceDialogue: false,
        aiContextInProgress: false,
        messageBlocking: false,
        messageBlockOwners: [],
        lastResponse: "",
        responseHistory: [],
        lastUserActionTime: Date.now(),
        ollamaRequesting: false,
        ollamaRequestQueue: [],
    },
    request: {
        sessionToken: "",
        sessionTokenPromise: null,
    },
    flags: {
        debugMode: (typeof window !== "undefined" && window.mpuDebugMode === true) || false,
        greetInProgress: false,
        contextPending: false,
        settingsProcessed: false,
        settingsLoaded: false,
        enableChatMode: false,
    },
    storage: {},
};

const mpuState = window.MPU_STATE;

// Initial visual readiness latch. LLM requests may start before character assets
// finish loading, but response rendering must wait until the character and main
// dialog have a stable layout. The timeout is armed lazily by the first waiter.
const MPU_VISUAL_READY_TIMEOUT_MS =
    Number(window.MPU_VISUAL_READY_TIMEOUT_MS) > 0
        ? Number(window.MPU_VISUAL_READY_TIMEOUT_MS)
        : 12000;
const mpuVisualReadyState = {
    ready: false,
    source: "",
    timeoutId: null,
    resolve: null,
};

window.mpuVisualReadyPromise = new Promise(function (resolve) {
    mpuVisualReadyState.resolve = resolve;
});

function mpuMarkVisualReady(source) {
    if (mpuVisualReadyState.ready) {
        return window.mpuVisualReadyPromise;
    }

    mpuVisualReadyState.ready = true;
    mpuVisualReadyState.source = String(source || "unknown");
    if (mpuVisualReadyState.timeoutId !== null) {
        clearTimeout(mpuVisualReadyState.timeoutId);
        mpuVisualReadyState.timeoutId = null;
    }

    mpuVisualReadyState.resolve({
        source: mpuVisualReadyState.source,
        timedOut: mpuVisualReadyState.source === "timeout",
    });

    if (typeof document !== "undefined" && typeof document.dispatchEvent === "function") {
        const detail = { source: mpuVisualReadyState.source };
        const event = typeof CustomEvent === "function"
            ? new CustomEvent("mpuVisualReady", { detail: detail })
            : null;
        if (event) {
            document.dispatchEvent(event);
        }
    }

    return window.mpuVisualReadyPromise;
}

function mpuForceVisualReadyFallback() {
    if (typeof document !== "undefined") {
        const imgContainer = document.getElementById("ukagaka_img");
        const msgbox = document.getElementById("ukagaka_msgbox");
        if (imgContainer) {
            imgContainer.style.visibility = "visible";
        }
        if (msgbox) {
            // Do not change display. A visitor may intentionally keep the dialog hidden.
            msgbox.style.visibility = "visible";
        }
    }

    return mpuMarkVisualReady("timeout");
}

function mpuWaitForVisualReady() {
    if (!mpuVisualReadyState.ready && mpuVisualReadyState.timeoutId === null) {
        mpuVisualReadyState.timeoutId = setTimeout(
            mpuForceVisualReadyFallback,
            MPU_VISUAL_READY_TIMEOUT_MS
        );
    }

    return window.mpuVisualReadyPromise;
}

window.mpuMarkVisualReady = mpuMarkVisualReady;
window.mpuWaitForVisualReady = mpuWaitForVisualReady;
window.mpuForceVisualReadyFallback = mpuForceVisualReadyFallback;

function mpuGetState() {
    return window.MPU_STATE;
}

function mpuIsDebugMode() {
    const state = mpuGetState();
    return !!(
        state.flags.debugMode ||
        (typeof window !== "undefined" && window.mpuDebugMode === true)
    );
}

let mpuNextMode = mpuState.dialog.nextMode;
let mpuDefaultMsg = mpuState.dialog.defaultMsg;
let mpuAutoTalk = mpuState.autoTalk.enabled;                // 自動對話開關，預設關閉
let mpuAutoTalkInterval = mpuState.autoTalk.interval;        // 自動對話間隔時間（毫秒），預設 12 秒
let mpuAutoTalkTimer = mpuState.autoTalk.timer;            // 自動對話計時器

// F5/Reload 偵測：重整時清空對話記憶與 Session ID（SPA 路由切換不觸發，只有真正的 reload 才清空）
function mpuClearReloadChatSession() {
  var isReload = false;
  // 優先使用 PerformanceNavigationTiming（現代瀏覽器）
  if (window.performance && typeof performance.getEntriesByType === "function") {
    var navEntries = performance.getEntriesByType("navigation");
    if (navEntries.length > 0 && navEntries[0].type === "reload") {
      isReload = true;
    }
  }
  // Fallback：performance.navigation（舊瀏覽器相容，已 deprecated 但廣泛支援）
  if (!isReload && window.performance && performance.navigation) {
    if (performance.navigation.type === 1) {
      isReload = true;
    }
  }
  if (isReload) {
    try {
      localStorage.removeItem("mpu_chat_history");
      localStorage.removeItem("mpu_chat_session_id");
    } catch (e) {
      // localStorage 不可用時靜默略過
    }
    try {
      sessionStorage.removeItem("mpu_chat_tab_session_id");
    } catch (e) {
      // sessionStorage 不可用時靜默略過
    }
    mpuLogger.logL(
      'pageReloadClearedChatSession',
      '🔄 ページの再読み込みを検出したため、会話履歴とセッション ID をクリアしました'
    );
  }
}

// 對話歷史與目前分頁的 Session ID 供各個 JS 模組共用
window.mpuChatHistory = window.mpuChatHistory || [];
window.mpuChatSessionId = window.mpuChatSessionId || "";

let mpuAiTextColor = mpuState.llm.aiTextColor;         // AI 對話文字顏色
let mpuAiDisplayDuration = mpuState.llm.aiDisplayDuration;           // AI 對話顯示時間（秒）
let mpuAiDisplayTimer = mpuState.llm.aiDisplayTimer;           // AI 對話顯示計時器
let mpuGreetInProgress = mpuState.flags.greetInProgress;         // 首次訪客打招呼是否正在進行中
let mpuTypewriterTimer = mpuState.typewriter.timer;          // 打字效果計時器
let mpuTypewriterSpeed = mpuState.typewriter.speed;            // 打字速度（毫秒/字元），將從後台設定讀取
let mpuOllamaReplaceDialogue = mpuState.llm.ollamaReplaceDialogue;   // 是否使用 LLM 取代內建對話

// Session token 懶取得 — 避免 server-render token 被 full-page cache 污染
window.mpuSessionToken = window.mpuSessionToken || mpuState.request.sessionToken;
window.__mpuStorage = window.__mpuStorage || mpuState.storage;
mpuState.storage = window.__mpuStorage;
let _mpuSessionTokenPromise = mpuState.request.sessionTokenPromise;
async function mpuEnsureSessionToken(forceRefresh = false) {
    if (forceRefresh) {
        window.mpuSessionToken = "";
        mpuState.request.sessionToken = "";
        mpuState.request.sessionTokenPromise = null;
        _mpuSessionTokenPromise = null;
    }
    if (typeof window.mpuSessionToken === 'string' && window.mpuSessionToken) return window.mpuSessionToken;
    if (!_mpuSessionTokenPromise) {
        _mpuSessionTokenPromise = (async () => {
            if (typeof mpuRestUrl === 'undefined') return '';
            try {
                const resp = await fetch(mpuRestUrl + 'session-token', {
                    credentials: 'same-origin',
                    cache: 'no-store',
                });
                const data = await resp.json();
                window.mpuSessionToken = data.token || '';
                mpuState.request.sessionToken = window.mpuSessionToken;
                return window.mpuSessionToken;
            } catch (_) {
                return '';
            }
        })();
        mpuState.request.sessionTokenPromise = _mpuSessionTokenPromise;
    }
    return _mpuSessionTokenPromise;
}

// 從後台設定初始化變數
if (typeof mpuPreSettings !== 'undefined') {
    if (typeof mpuPreSettings.typewriter_speed !== 'undefined') {
        mpuTypewriterSpeed = parseInt(mpuPreSettings.typewriter_speed, 10) || 40;
        mpuState.typewriter.speed = mpuTypewriterSpeed;
    }
    if (typeof mpuPreSettings.ollama_replace !== 'undefined') {
        mpuOllamaReplaceDialogue = mpuPreSettings.ollama_replace === true;
        mpuState.llm.ollamaReplaceDialogue = mpuOllamaReplaceDialogue;
    }
}
let mpuAiContextInProgress = mpuState.llm.aiContextInProgress;     // 頁面感知 AI 是否正在進行中（防止自動對話打斷）
let mpuMessageBlocking = mpuState.llm.messageBlocking;         // 強制阻擋訊息切換（用於顯示錯誤或重要訊息時防止被打斷）
const mpuMessageBlockOwners = new Set(
    Array.isArray(mpuState.llm.messageBlockOwners) ? mpuState.llm.messageBlockOwners : []
);
if (mpuMessageBlocking && mpuMessageBlockOwners.size === 0) {
    mpuMessageBlockOwners.add("legacy");
}
window.mpuMessageBlockOwners = mpuMessageBlockOwners;
let mpuLastLLMResponse = mpuState.llm.lastResponse;            // 上一次 LLM 生成的回應（用於避免重複對話）
let mpuLLMResponseHistory = mpuState.llm.responseHistory;         // LLM 回應歷史（最近10次，用於更嚴格的重複檢測）
const mpuMaxResponseHistory = 10;       // 最大歷史記錄數量
let mpuLastUserActionTime = mpuState.llm.lastUserActionTime; // 記錄最後動作時間（用於閒置偵測）
const mpuIdleThreshold = 60000;         // 閒置閾值：60 秒（1 分鐘），超過此時間則暫停自動對話（可根據需求調整：30秒=30000, 90秒=90000, 180秒=180000）

let mpuOllamaRequesting = mpuState.llm.ollamaRequesting;
let mpuOllamaRequestQueue = mpuState.llm.ollamaRequestQueue;
const mpuOllamaQueueDelay = 1500;

// 以記憶體保存已解析的對話資料
window.mpuMsgList = mpuState.dialog.msgList;

function mpuSetAutoTalkTimer(timer) {
    mpuAutoTalkTimer = timer;
    mpuGetState().autoTalk.timer = timer;
}

function mpuSetAutoTalkEnabled(isEnabled) {
    mpuAutoTalk = isEnabled;
    mpuGetState().autoTalk.enabled = isEnabled;
}

function mpuSetAutoTalkInterval(interval) {
    mpuAutoTalkInterval = interval;
    mpuGetState().autoTalk.interval = interval;
}

function mpuSetBaseAutoTalkInterval(interval) {
    window.mpuBaseAutoTalkInterval = interval;
    mpuGetState().autoTalk.baseInterval = interval;
}

function mpuGetBaseAutoTalkInterval() {
    const interval = mpuGetState().autoTalk.baseInterval;
    return interval > 0 ? interval : mpuAutoTalkInterval;
}

function mpuSetTypewriterTimer(timer) {
    mpuTypewriterTimer = timer;
    mpuGetState().typewriter.timer = timer;
}

function mpuSetAiTextColor(color) {
    mpuAiTextColor = color;
    mpuGetState().llm.aiTextColor = color;
}

function mpuSetAiDisplayDuration(duration) {
    mpuAiDisplayDuration = duration;
    mpuGetState().llm.aiDisplayDuration = duration;
}

function mpuSetAiDisplayTimer(timer) {
    mpuAiDisplayTimer = timer;
    mpuGetState().llm.aiDisplayTimer = timer;
}

function mpuSetAiContextInProgress(isInProgress) {
    mpuAiContextInProgress = isInProgress;
    mpuGetState().llm.aiContextInProgress = isInProgress;
}

function mpuSyncMessageBlocking() {
    mpuMessageBlocking = mpuMessageBlockOwners.size > 0;
    mpuGetState().llm.messageBlocking = mpuMessageBlocking;
    mpuGetState().llm.messageBlockOwners = Array.from(mpuMessageBlockOwners);
}

/**
 * 取得訊息阻擋。相同 owner 重複取得只算一份，避免重入造成永遠無法釋放。
 * @param {string} owner
 */
function mpuAcquireMessageBlock(owner) {
    const key = String(owner || "legacy");
    mpuMessageBlockOwners.add(key);
    mpuSyncMessageBlocking();
}

/**
 * 釋放指定流程持有的訊息阻擋；其他 owner 仍存在時保持阻擋。
 * @param {string} owner
 */
function mpuReleaseMessageBlock(owner) {
    const key = String(owner || "legacy");
    mpuMessageBlockOwners.delete(key);
    mpuSyncMessageBlocking();
}

function mpuHasMessageBlock(owner) {
    return mpuMessageBlockOwners.has(String(owner || "legacy"));
}

// Backward-compatible boolean setter for extensions. Internal flows use named
// owners so one flow cannot release another flow's block.
function mpuSetMessageBlocking(isBlocking) {
    if (isBlocking) {
        mpuAcquireMessageBlock("legacy");
    } else {
        mpuReleaseMessageBlock("legacy");
    }
}

mpuSyncMessageBlocking();

function mpuSetOllamaReplaceDialogue(isEnabled) {
    mpuOllamaReplaceDialogue = isEnabled;
    mpuGetState().llm.ollamaReplaceDialogue = isEnabled;
}

function mpuSetLastLLMResponse(response) {
    mpuLastLLMResponse = response;
    mpuGetState().llm.lastResponse = response;
}

function mpuResetLLMResponseHistory() {
    mpuLLMResponseHistory = [];
    mpuGetState().llm.responseHistory = mpuLLMResponseHistory;
}

function mpuSetOllamaRequesting(isRequesting) {
    mpuOllamaRequesting = isRequesting;
    mpuGetState().llm.ollamaRequesting = isRequesting;
}

function mpuSetLastUserActionTime(timestamp) {
    mpuLastUserActionTime = timestamp;
    mpuGetState().llm.lastUserActionTime = timestamp;
}

function mpuSetGreetInProgress(isInProgress) {
    mpuGreetInProgress = isInProgress;
    mpuGetState().flags.greetInProgress = isInProgress;
}

const mpuContextPendingOwners = new Set(mpuGetState().flags.contextPending ? ["startup"] : []);

function mpuSetContextPending(isPending, owner = "startup") {
    if (isPending) mpuContextPendingOwners.add(owner);
    else mpuContextPendingOwners.delete(owner);
    mpuGetState().flags.contextPending = mpuContextPendingOwners.size > 0;
}

function mpuIsContextPending() {
    return !!mpuGetState().flags.contextPending;
}

function mpuSetSettingsProcessed(isProcessed) {
    mpuGetState().flags.settingsProcessed = isProcessed;
}

function mpuIsSettingsProcessed() {
    return !!mpuGetState().flags.settingsProcessed;
}

function mpuSetSettingsLoaded(isLoaded) {
    mpuGetState().flags.settingsLoaded = isLoaded;
}

function mpuIsSettingsLoaded() {
    return !!mpuGetState().flags.settingsLoaded;
}

function mpuSetEnableChatMode(isEnabled) {
    mpuGetState().flags.enableChatMode = isEnabled;
}

function mpuIsChatModeEnabled() {
    return !!mpuGetState().flags.enableChatMode;
}

function mpuSetDialogStore(store) {
    window.mpuMsgList = store;
    mpuGetState().dialog.msgList = store;
}

function mpuGetDialogStore() {
    // Defensive: base.js initializes window.mpuMsgList, but external scripts can unset it.
    if (typeof window.mpuMsgList !== "undefined") {
        return window.mpuMsgList;
    }
    return mpuGetState().dialog.msgList;
}

function mpuSetDialogNextMode(nextMode) {
    mpuNextMode = nextMode;
    mpuGetState().dialog.nextMode = nextMode;
}

function mpuSetDialogDefaultMsg(defaultMsg) {
    mpuDefaultMsg = defaultMsg;
    mpuGetState().dialog.defaultMsg = defaultMsg;
}

// ====== 工具 ======

/**
 * 統一的日誌管理系統
 * 在生產環境中自動過濾調試訊息，只保留錯誤訊息
 */
const mpuLogger = {
    _missingI18nKeys: new Set(),
    _isDebug: function () {
        return mpuIsDebugMode();
    },
    _getLogBuckets: function () {
        const l10n = (typeof window !== "undefined" && window.mpuL10n) || {};
        return {
            logs: l10n.logs && typeof l10n.logs === "object" ? l10n.logs : {},
            logsDebug: l10n.logsDebug && typeof l10n.logsDebug === "object" ? l10n.logsDebug : {},
        };
    },
    t: function (key, fallback) {
        const buckets = this._getLogBuckets();
        if (Object.prototype.hasOwnProperty.call(buckets.logs, key)) {
            return buckets.logs[key];
        }
        if (Object.prototype.hasOwnProperty.call(buckets.logsDebug, key)) {
            return buckets.logsDebug[key];
        }
        if (this._isDebug() && !this._missingI18nKeys.has(key)) {
            this._missingI18nKeys.add(key);
            console.debug('[MP Ukagaka i18n missing]', key);
        }
        return typeof fallback === "undefined" ? String(key) : String(fallback);
    },
    tFormat: function (key, fallback, ...values) {
        const tpl = this.t(key, fallback);
        if (/%\d+\$[sd]/.test(tpl)) {
            return tpl.replace(/%(\d+)\$[sd]/g, function (match, index) {
                const valueIndex = parseInt(index, 10) - 1;
                return valueIndex >= 0 && valueIndex < values.length ? String(values[valueIndex]) : "";
            });
        }
        let valueIndex = 0;
        return tpl.replace(/%[sd]/g, function () {
            const value = valueIndex < values.length ? values[valueIndex] : "";
            valueIndex += 1;
            return String(value);
        });
    },
    log: function (...args) {
        if (this._isDebug()) { console.log('[MP Ukagaka]', ...args); }
    },
    warn: function (...args) {
        if (this._isDebug()) { console.warn('[MP Ukagaka]', ...args); }
    },
    error: function (...args) {
        console.error('[MP Ukagaka ERROR]', ...args);
    },
    info: function (...args) {
        if (this._isDebug()) { console.info('[MP Ukagaka]', ...args); }
    },
    logL: function (key, fallback, ...args) {
        if (this._isDebug()) { console.log('[MP Ukagaka]', this.t(key, fallback), ...args); }
    },
    warnL: function (key, fallback, ...args) {
        if (this._isDebug()) { console.warn('[MP Ukagaka]', this.t(key, fallback), ...args); }
    },
    errorL: function (key, fallback, ...args) {
        console.error('[MP Ukagaka ERROR]', this.t(key, fallback), ...args);
    },
    infoL: function (key, fallback, ...args) {
        if (this._isDebug()) { console.info('[MP Ukagaka]', this.t(key, fallback), ...args); }
    },
    logF: function (key, fallback, ...values) {
        if (this._isDebug()) { console.log('[MP Ukagaka]', this.tFormat(key, fallback, ...values)); }
    },
    warnF: function (key, fallback, ...values) {
        if (this._isDebug()) { console.warn('[MP Ukagaka]', this.tFormat(key, fallback, ...values)); }
    },
    errorF: function (key, fallback, ...values) {
        console.error('[MP Ukagaka ERROR]', this.tFormat(key, fallback, ...values));
    },
    infoF: function (key, fallback, ...values) {
        if (this._isDebug()) { console.info('[MP Ukagaka]', this.tFormat(key, fallback, ...values)); }
    },
    warnAlways: function (key, fallback, ...args) {
        console.warn('[MP Ukagaka]', this.t(key, fallback), ...args);
    },
    warnAlwaysF: function (key, fallback, ...values) {
        console.warn('[MP Ukagaka]', this.tFormat(key, fallback, ...values));
    }
};
mpuClearReloadChatSession();
// 向後兼容：保留 debugLog 函數
function debugLog() {
    mpuLogger.log.apply(mpuLogger, arguments);
}

/**
 * 判斷目前是否為深度睡眠時段
 * 優先使用伺服器端時間（避免客戶端/伺服器時區差異）
 * @returns {boolean}
 */
function mpu_isDeepSleepTime() {
    if (typeof window.mpuInfo !== 'undefined' && typeof window.mpuInfo.isDeepSleepTime !== 'undefined') {
        return window.mpuInfo.isDeepSleepTime;
    }
    const hour = new Date().getHours();
    return hour >= 0 && hour < 6;
}

/**
 * 洗好一袋內建台詞的索引。袋子從尾端取，所以最後一格是下一句。
 * @param {number} length - 台詞數
 * @param {number} avoid - 上一句的索引；新一輪的第一句不能是它（-1 表示不限）
 * @returns {number[]}
 */
function mpuShuffleBuiltInBag(length, avoid) {
    const bag = [];
    for (let i = 0; i < length; i++) bag.push(i);
    for (let i = length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    const next = length - 1;
    if (length > 1 && bag[next] === avoid) {
        const j = Math.floor(Math.random() * next);
        [bag[next], bag[j]] = [bag[j], bag[next]];
    }
    return bag;
}

/**
 * 不重複地隨機抽一句內建台詞（華和梨的「エントリの重複回避呼び出し」）。
 * 每句都說過一次才重新洗牌，所以短時間內不會一直抽到同一句；換輪時也不會
 * 連說兩次同一句。對話資料換掉（換角色、重新載入）時袋子跟著重來。
 * 自發對話、後備台詞、退出聊天等所有隨機抽內建台詞的地方共用這一個袋子。
 * @param {Object} store - 訊息列表物件（含 msg 陣列）
 * @param {number} [currentNum] - 畫面上這句的索引；袋子剛建立、還不知道上一句時用來避開它
 * @returns {number} 台詞索引；沒有台詞時是 -1
 */
function mpuDrawBuiltInIndex(store, currentNum) {
    if (!store || !Array.isArray(store.msg) || store.msg.length === 0) return -1;

    const dialog = mpuGetState().dialog;
    const length = store.msg.length;
    let state = dialog.builtInBag;
    if (!state || state.store !== store || state.length !== length) {
        const hint = Number.isInteger(currentNum) && currentNum >= 0 && currentNum < length ? currentNum : -1;
        state = { store, length, bag: [], last: hint };
        dialog.builtInBag = state;
    }

    if (state.bag.length === 0) state.bag = mpuShuffleBuiltInBag(length, state.last);
    state.last = state.bag.pop();
    return state.last;
}

/**
 * 選取下一條對話訊息（隨機或循序）
 * @param {Object} store - 訊息列表物件（含 msg 陣列）
 * @param {number} currentNum - 目前顯示的訊息索引
 * @returns {number} 下一條訊息的索引
 */
function mpu_selectNextMessage(store, currentNum) {
    const msgCount = store.msg.length;
    if (mpuNextMode === "random") {
        return mpuDrawBuiltInIndex(store, currentNum);
    } else {
        return currentNum + 1 >= msgCount ? 0 : currentNum + 1;
    }
}

/**
 * 統一的錯誤處理函數
 * @param {Error|string} error - 錯誤對象或錯誤訊息
 * @param {string} context - 錯誤發生的上下文（函數名或操作描述）
 * @param {Object} options - 可選配置
 * @param {boolean} options.showToUser - 是否向用戶顯示錯誤訊息（預設：false）
 * @param {string} options.userMessage - 自定義用戶友好的錯誤訊息
 * @param {boolean} options.silent - 是否靜默處理（不記錄日誌，預設：false）
 */
function mpu_handle_error(error, context, options = {}) {
    const {
        showToUser = false,
        userMessage = null,
        silent = false
    } = options;

    // 提取錯誤訊息
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : null;

    // 記錄錯誤（除非靜默模式）
    if (!silent) {
        mpuLogger.error(`[${context}]`, errorMessage);
        if (errorStack && mpuIsDebugMode()) {
            mpuLogger.error('Stack trace:', errorStack);
        }
    }

    // 如果需要向用戶顯示錯誤
    if (showToUser) {
        const displayMessage = userMessage ||
            (mpuIsDebugMode() ? errorMessage : ((window.mpuL10n && window.mpuL10n.errorOccurred) || 'エラーが発生しました。後でもう一度お試しください。'));
        const $msgBox = jQuery("#ukagaka_msg");
        if ($msgBox.length) {
            mpu_typewriter(displayMessage, $msgBox);
            if (jQuery("#ukagaka_msgbox").is(":hidden")) {
                mpu_showmsg(200);
            }
        }
    }

    // 返回錯誤對象以便進一步處理
    return {
        message: errorMessage,
        context: context,
        originalError: error
    };
}

/**
 * §16.3-A DOM 標記層 helper：標記 / 清除 system placeholder 屬性。
 *
 * 供「不經 mpu_typewriter、直接 .html() 寫入 placeholder」的路徑使用
 * （streaming chat 初始、SSE status/tool、飾品/touch「思考中」）。
 * 經 mpu_typewriter() 的路徑已自動處理 data-mpu-placeholder，毋需再呼叫。
 *
 * M3 §16.11 Gap I 的 lifecycle 版（含 request token / AbortController / bubble
 * restore）將以此為底層原語擴充；屆時 clear 端若需 token 語義，比照
 * mpu_typewriter 第 4 參數做 polymorphic 收斂，避免改名。
 *
 * @param {string|Element|jQuery} [target="#ukagaka_msg"] 目標容器
 */
function mpuMarkSystemPlaceholder(target) {
    jQuery(target || '#ukagaka_msg').attr('data-mpu-placeholder', 'system');
}

function mpuGetThinkingPlaceholder(context) {
    const placeholders = (window.mpuInitData && window.mpuInitData.thinking_placeholder) || {};
    const language = (window.mpuInitData && window.mpuInitData.language)
        || (window.mpuSettings && window.mpuSettings.language)
        || 'ja';
    if (typeof placeholders === 'string' && placeholders) {
        return placeholders;
    }
    if (placeholders && typeof placeholders === 'object') {
        return placeholders[context] || placeholders[language] || placeholders.default || placeholders.ja || placeholders.en || '';
    }
    return '';
}

function mpuGetDefaultThinkingPlaceholder(context) {
    return mpuGetThinkingPlaceholder(context || 'chat') || 'えっと';
}

function mpuRenderThinkBubble($bubble, text, showSpinner) {
    $bubble.empty().text(text || '');
    if (showSpinner) {
        $bubble.append('<span class="mpu-thinking"></span>');
    }
}

function mpuShowThinkBubble(text, options) {
    const opts = (options && typeof options === 'object') ? options : {};
    const source = opts.source || 'llm';
    const context = opts.context || 'chat';
    const $bubble = jQuery('#ukagaka_think');
    if (!$bubble.length || !text) {
        return;
    }
    mpuRenderThinkBubble($bubble, text, !!opts.showSpinner);
    $bubble
        .attr('data-mpu-think-source', source)
        .attr('data-mpu-think-context', context)
        .prop('hidden', false)
        .addClass('is-visible');
    $bubble.off('click.mpuThinkBubble').on('click.mpuThinkBubble', function () {
        if (jQuery(this).attr('data-mpu-think-source') === 'llm') {
            mpuHideThinkBubble({ source: 'llm' });
        }
    });
    if (source === 'system' && context !== 'initial') {
        jQuery('#ukagaka_msgbox').addClass('mpu-main-bubble-dimmed');
    }
}

function mpuHideThinkBubble(options) {
    const opts = (options && typeof options === 'object') ? options : {};
    const $bubble = jQuery('#ukagaka_think');
    if (!$bubble.length) {
        return;
    }
    if (opts.source && $bubble.attr('data-mpu-think-source') !== opts.source) {
        return;
    }
    $bubble
        .removeClass('is-visible')
        .off('click.mpuThinkBubble')
        .removeAttr('data-mpu-think-source data-mpu-think-context')
        .prop('hidden', true)
        .empty();
    if (opts.source === 'timer') return;
    jQuery('#ukagaka_msgbox')
        .removeClass('mpu-main-bubble-dimmed')
        .stop(true, true);
}

function mpuShowSystemPlaceholder(options) {
    const opts = (options && typeof options === 'object') ? options : {};
    const context = opts.context || 'chat';
    const text = opts.text || mpuGetDefaultThinkingPlaceholder(context);
    const shouldHideMain = opts.hideMainDialog === true
        || context === 'context'
        || context === 'greet';
    mpuShowThinkBubble(text, {
        source: 'system',
        context: context,
        showSpinner: opts.showSpinner !== false
    });
    if (shouldHideMain && !jQuery('#ukagaka_msgbox').is(':hidden')) {
        // 立即隱藏（非 fadeOut）：context/greet 的主框要「直接消失」交給思考氣泡。
        // 若用 fadeOut，當頁面感知 API 在動畫期間（<120ms）快速返回時，showMainDialog()
        // 會因主框尚未 :hidden 而不 fadeIn，隨後 mpuClearSystemPlaceholder() 的
        // .stop(true,true) 又把淡出跳到終點，導致正式回應被寫進隱藏的主框（race）。
        jQuery('#ukagaka_msgbox').stop(true, true);
        if (typeof mpu_hidemsg === 'function') {
            mpu_hidemsg(0);
        } else {
            jQuery('#ukagaka_msgbox').hide();
        }
    }
}

function mpuClearSystemPlaceholder(targetOrOptions) {
    const isOptions = targetOrOptions
        && typeof targetOrOptions === 'object'
        && !targetOrOptions.jquery
        && !targetOrOptions.nodeType
        && (Object.prototype.hasOwnProperty.call(targetOrOptions, 'target')
            || Object.prototype.hasOwnProperty.call(targetOrOptions, 'context')
            || Object.prototype.hasOwnProperty.call(targetOrOptions, 'source'));
    const target = isOptions ? targetOrOptions.target : targetOrOptions;
    jQuery(target || '#ukagaka_msg').removeAttr('data-mpu-placeholder');
    mpuHideThinkBubble({ source: 'system' });
}

let mpuTypewriterRunId = 0;

function mpuGetTypewriterRunId() {
    return mpuTypewriterRunId;
}

/**
 * 打字效果函數（性能優化版）
 * @param {string} text - 要顯示的文字（可包含 HTML）
 * @param {string|jQuery} target - 目標元素選擇器或 jQuery 對象
 * @param {number} speed - 打字速度（毫秒/字元），預設使用 mpuTypewriterSpeed
 * @param {boolean|Object} options - 第 4 參數。向下相容：傳 boolean 等同舊的
 *     skipCharacterAnimation。亦可傳 options 物件：
 *       - {boolean} skipCharacterAnimation: 是否跳過角色動畫
 *       - {boolean} systemPlaceholder: 標記此為 system placeholder（如「（思考中…）」/
 *         「えっと…何を話せばいいかな…」）。一律跳過角色動畫，並在目標容器標記
 *         data-mpu-placeholder="system"。§16.3-A 標記式判定，取代舊的 systemMessages
 *         字串黑名單（字串內容比對會隨翻譯漂移而失效，見 §16.2）。
 *       - {Function} onComplete: 目前 run 自然完成並 flush 後呼叫一次；取消不呼叫。
 * @returns {number} 此次 Typewriter run id（空字串清除也會產生新 id）。
 */
function mpu_typewriter(text, target, speed, options) {
    const runId = ++mpuTypewriterRunId;
    let completed = false;
    // 第 4 參數正規化：boolean（舊 skipCharacterAnimation）或 options 物件
    const _opts = (options && typeof options === 'object')
        ? options
        : { skipCharacterAnimation: !!options };
    const isSystemPlaceholder = !!_opts.systemPlaceholder;
    // system placeholder 一律跳過角色動畫（取代舊字串黑名單）
    const skipCharacterAnimation = !!_opts.skipCharacterAnimation || isSystemPlaceholder;
    // 清除之前的打字效果
    if (mpuTypewriterTimer !== null) {
        clearTimeout(mpuTypewriterTimer);
        mpuSetTypewriterTimer(null);
    }

    if (!text) {
        const $target = typeof target === 'string' ? jQuery(target) : target;
        // 清空時一併移除 placeholder 標記，避免 stale attribute 殘留誤判 source
        mpuClearSystemPlaceholder($target);
        $target.html('');
        return runId;
    }

    const $target = typeof target === 'string' ? jQuery(target) : target;
    const typeSpeed = speed ?? mpuTypewriterSpeed;

    const targetElement = $target[0] || $target;
    targetElement.innerHTML = '';

    const parts = [];
    let currentIndex = 0;
    let textBuffer = '';
    const textLength = text.length;

    while (currentIndex < textLength) {
        const char = text[currentIndex];

        if (char === '<') {
            if (textBuffer) {
                parts.push({ type: 'text', content: textBuffer });
                textBuffer = '';
            }
            const tagEnd = text.indexOf('>', currentIndex);
            if (tagEnd !== -1) {
                const tagContent = text.substring(currentIndex, tagEnd + 1);
                parts.push({ type: 'tag', content: tagContent });
                currentIndex = tagEnd + 1;
            } else {
                textBuffer += char;
                currentIndex++;
            }
        } else if (char === '&') {
            // HTML 實體（&lt; 等）整段一次輸出，避免逐字打出時畫面出現半截的「&l」
            const entity = /^&(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/i.exec(text.substring(currentIndex, currentIndex + 12));
            if (entity) {
                if (textBuffer) {
                    parts.push({ type: 'text', content: textBuffer });
                    textBuffer = '';
                }
                parts.push({ type: 'tag', content: entity[0] });
                currentIndex += entity[0].length;
            } else {
                textBuffer += char;
                currentIndex++;
            }
        } else {
            textBuffer += char;
            currentIndex++;
        }
    }
    if (textBuffer) {
        parts.push({ type: 'text', content: textBuffer });
    }

    let totalTextLength = 0;
    for (const part of parts) {
        if (part.type === 'text') {
            totalTextLength += part.content.length;
        }
    }

    const useBatchUpdate = totalTextLength > 50;
    const batchSize = useBatchUpdate ? Math.max(2, Math.min(5, Math.floor(totalTextLength / 20))) : 1;

    let partIndex = 0;
    let charIndex = 0;
    let currentHTML = '';
    let pendingUpdate = false;
    let rafId = null;
    let animationTriggered = false;

    // §16.3-A：以 systemPlaceholder 標記（而非字串內容比對）決定動畫行為，並在目標容器
    // 標記 data-mpu-placeholder，供 M3 bubble routing 與 §16.3-E 驗收測試使用。
    if (targetElement && typeof targetElement.setAttribute === 'function') {
        if (isSystemPlaceholder) {
            targetElement.setAttribute('data-mpu-placeholder', 'system');
        } else {
            mpuClearSystemPlaceholder($target);
        }
    }

    // 只有在未要求跳過動畫時才播放動畫（system placeholder 已併入 skipCharacterAnimation）
    if (typeof window.mpuCanvasManager !== 'undefined' && !animationTriggered && !skipCharacterAnimation) {
        animationTriggered = true;
        window.mpuCanvasManager.playAnimation();
    }

    function flushUpdate() {
        if (runId !== mpuTypewriterRunId) return;
        if (pendingUpdate && targetElement) {
            targetElement.innerHTML = currentHTML;
            pendingUpdate = false;
        }
    }

    function processNextChar() {
        if (runId !== mpuTypewriterRunId || completed) return;
        if (partIndex >= parts.length) {
            if (pendingUpdate) {
                flushUpdate();
            }
            if (rafId) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            mpuSetTypewriterTimer(null);
            animationTriggered = false;
            completed = true;
            if (typeof _opts.onComplete === 'function') _opts.onComplete();
            return;
        }

        const part = parts[partIndex];

        if (part.type === 'tag') {
            currentHTML += part.content;
            pendingUpdate = true;

            if (!rafId) {
                rafId = requestAnimationFrame(() => {
                    flushUpdate();
                    rafId = null;
                });
            }

            partIndex++;
            processNextChar();
        } else {
            if (charIndex < part.content.length) {
                if (useBatchUpdate && batchSize > 1) {
                    const endIndex = Math.min(charIndex + batchSize, part.content.length);
                    const batch = part.content.substring(charIndex, endIndex);
                    currentHTML += batch;
                    pendingUpdate = true;
                    charIndex = endIndex;

                    if (!rafId) {
                        rafId = requestAnimationFrame(() => {
                            flushUpdate();
                            rafId = null;
                        });
                    }

                    const batchDelay = Math.max(typeSpeed, typeSpeed * batchSize * 0.7);
                    mpuSetTypewriterTimer(setTimeout(processNextChar, batchDelay));
                } else {
                    currentHTML += part.content[charIndex];
                    pendingUpdate = true;
                    charIndex++;

                    if (!rafId) {
                        rafId = requestAnimationFrame(() => {
                            flushUpdate();
                            rafId = null;
                        });
                    }

                    mpuSetTypewriterTimer(setTimeout(processNextChar, typeSpeed));
                }
            } else {
                partIndex++;
                charIndex = 0;
                processNextChar();
            }
        }
    }

    if (typeSpeed === 0) {
        // Keep normal HTML token handling and let callers capture runId before completion.
        currentHTML = parts.map((part) => part.content).join('');
        pendingUpdate = true;
        flushUpdate();
        partIndex = parts.length;
        mpuSetTypewriterTimer(setTimeout(processNextChar, 0));
    } else {
        processNextChar();
    }
    return runId;
}

/**
 * 取消正在進行的打字效果
 * 用於需要立即搶佔訊息框的場景（如裝飾物點擊）
 * @returns {boolean} 是否成功取消
 */
function mpu_cancelTypewriter() {
    mpuTypewriterRunId++;
    if (mpuTypewriterTimer !== null) {
        clearTimeout(mpuTypewriterTimer);
        mpuSetTypewriterTimer(null);
        mpuLogger.logL("typewriterInterrupted", "タイピング効果を中断しました");
        return true;
    }
    return false;
}

/**
 * 等待打字效果完成後執行回調
 * @param {Function} callback - 打字效果完成後要執行的函數
 * @param {number} maxWaitTime - 最大等待時間（毫秒），預設 30000（30秒）
 * @param {number} checkInterval - 檢查間隔（毫秒），預設 50
 */
function mpu_waitForTypewriterComplete(callback, maxWaitTime, checkInterval) {
    if (typeof callback !== 'function') {
        mpuLogger.warnL("typewriterWaitCallbackInvalid", "mpu_waitForTypewriterComplete: callback が関数ではありません");
        return;
    }
    
    maxWaitTime = maxWaitTime || 30000;
    checkInterval = checkInterval || 50;
    
    const startTime = Date.now();
    
    function checkTypewriter() {
        // 如果打字效果已完成（計時器為 null）
        if (mpuTypewriterTimer === null) {
            callback();
            return;
        }
        
        // 檢查是否超時
        if (Date.now() - startTime > maxWaitTime) {
            mpuLogger.warnL("typewriterWaitTimeoutForcingCallback", "mpu_waitForTypewriterComplete: 待機がタイムアウトしたため、callback を強制実行します");
            callback();
            return;
        }
        
        // 繼續等待
        setTimeout(checkTypewriter, checkInterval);
    }
    
    checkTypewriter();
}

/**
 * 設置本地存儲，支援多種儲存方式
 * @param {string} name - 儲存鍵名
 * @param {*} value - 要儲存的值
 */
function mpu_setLocal(name, value) {
    const data = {
        value,
        expiry: Date.now() + 86400000 // 1 天過期
    };
    let dataStr;
    try {
        dataStr = JSON.stringify(data);
    } catch (e) {
        debugLog("JSON stringify failed:", name, e);
        return;
    }

    try {
        localStorage.setItem(name, dataStr);
        return;
    } catch (e) {
        debugLog("localStorage set failed:", name, e);
    }

    try {
        sessionStorage.setItem(name, dataStr);
        return;
    } catch (e) {
        debugLog("sessionStorage set failed:", name, e);
    }

    try {
        window.__mpuStorage = window.__mpuStorage || {};
        window.__mpuStorage[name] = data;
    } catch (e) {
        debugLog("window storage set failed:", name, e);
    }
}

/**
 * 讀取本地存儲，支援多種儲存方式
 * @param {string} name - 儲存鍵名
 * @returns {*} 儲存的值，若不存在或已過期則返回 null
 */
function mpu_getLocal(name) {
    let itemStr = null;

    try {
        itemStr = localStorage.getItem(name);
    } catch (e) {
        debugLog("localStorage get failed:", name, e);
    }

    if (!itemStr) {
        try {
            itemStr = sessionStorage.getItem(name);
        } catch (e) {
            debugLog("sessionStorage get failed:", name, e);
        }
    }

    if (!itemStr) {
        try {
            if (window.__mpuStorage && window.__mpuStorage[name]) {
                itemStr = JSON.stringify(window.__mpuStorage[name]);
            }
        } catch (e) {
            debugLog("window storage get failed:", name, e);
        }
    }

    if (!itemStr) {
        return null;
    }

    try {
        const data = JSON.parse(itemStr);
        if (data.expiry && Date.now() < data.expiry) {
            return data.value;
        }
        mpu_delLocal(name);
        return null;
    } catch (e) {
        debugLog("JSON parse failed for storage:", name, e);
        return null;
    }
}

/**
 * 刪除本地存儲，支援多種儲存方式
 * @param {string} name - 儲存鍵名
 */
function mpu_delLocal(name) {
    try {
        localStorage.removeItem(name);
    } catch (e) {
        debugLog("localStorage delete failed:", name, e);
    }

    try {
        sessionStorage.removeItem(name);
    } catch (e) {
        debugLog("sessionStorage delete failed:", name, e);
    }

    try {
        if (window.__mpuStorage && window.__mpuStorage[name]) {
            delete window.__mpuStorage[name];
        }
    } catch (e) {
        debugLog("window storage delete failed:", name, e);
    }
}

function mpu_getCookie(name) {
    var nameEQ = name + "=";
    var ca = document.cookie.split(';');
    for (var i = 0; i < ca.length; i++) {
        var c = ca[i];
        while (c.charAt(0) === ' ') c = c.substring(1, c.length);
        if (c.indexOf(nameEQ) === 0) return decodeURIComponent(c.substring(nameEQ.length, c.length));
    }
    return null;
}

function mpu_setCookie(name, value, days, path) {
    path = path || '/';
    var expires = "";
    if (days) {
        var date = new Date();
        date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
        expires = "; expires=" + date.toUTCString();
    }
    document.cookie = name + "=" + encodeURIComponent(value) + expires + "; path=" + path;
}

function mpu_init_jquery_cookie() {
    if (typeof jQuery === 'undefined') {
        mpuLogger.warnL("jqueryMissingForCookieInit", "jQuery がまだ読み込まれていないため、jQuery.cookie を初期化できません");
        return false;
    }

    if (typeof jQuery.cookie !== 'undefined') {
        return true;
    }

    jQuery.cookie = function (name, value, options) {
        if (arguments.length > 1 && value !== null && value !== undefined) {
            var opts = options || {};
            var days = opts.expires;
            if (typeof days === 'number') {
                mpu_setCookie(name, value, days, opts.path || '/');
            } else {
                mpu_setCookie(name, value, 0, opts.path || '/');
            }
            return value;
        } else {
            return mpu_getCookie(name);
        }
    };

    return true;
}

/**
 * 初始化閒置偵測：追蹤用戶活動
 */
function mpu_init_idle_detection() {
    if (typeof jQuery === 'undefined') {
        mpuLogger.warnL("jqueryMissingForIdleDetection", "jQuery がまだ読み込まれていないため、無操作検出を初期化できません");
        return false;
    }

    mpuSetLastUserActionTime(Date.now());

    jQuery(document).on('mousemove keydown scroll click', function() {
        mpuSetLastUserActionTime(Date.now());
    });

    mpuLogger.logF("idleDetectionInitialized", "無操作検出を初期化しました。しきい値：%s 秒", mpuIdleThreshold / 1000);
    return true;
}

/**
 * 更新最後訪問時間
 * 將當前時間戳存入 localStorage
 */
function mpu_updateLastVisitTime() {
    try {
        localStorage.setItem('mpu_last_visit_time', Date.now().toString());
        mpuLogger.logL("lastVisitTimeUpdated", "最終訪問時刻を更新しました");
    } catch (e) {
        mpuLogger.warnF("lastVisitTimeUpdateFailed", "最終訪問時刻を更新できませんでした：%s", e);
    }
}

/**
 * 獲取上次訪問時間戳
 * @returns {number|null} 上次訪問的時間戳，若為首次訪問則返回 null
 */
function mpu_getLastVisitTime() {
    try {
        const lastVisit = localStorage.getItem('mpu_last_visit_time');
        return lastVisit ? parseInt(lastVisit, 10) : null;
    } catch (e) {
        mpuLogger.warnF("lastVisitTimeReadFailed", "最終訪問時刻を取得できませんでした：%s", e);
        return null;
    }
}

/**
 * 計算距離上次訪問的小時數
 * @returns {number} 距離上次訪問的小時數，-1 表示首次訪問
 */
function mpu_getHoursSinceLastVisit() {
    const lastVisit = mpu_getLastVisitTime();
    if (lastVisit === null) {
        return -1; // 首次訪問
    }
    const hours = (Date.now() - lastVisit) / (1000 * 60 * 60);
    return Math.floor(hours);
}

if (typeof jQuery !== 'undefined') {
    mpu_init_jquery_cookie();
    mpu_init_idle_detection();
}
function mpu_unescapeHTML(str) {
    if (!str) return "";
    return String(str)
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&nbsp;/g, " ")
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"');
}

/**
 * 將文字中的 URL 轉換為可點擊的 HTML 連結
 * @param {string} text - 要處理的文字
 * @return {string} 處理後的文字
 */
function mpu_linkifyUrls(text) {
    if (!text) return "";
    
    const urlRegex = /(https?:\/\/[^\s<>"']+)/gi;
    
    return text.replace(urlRegex, function(match, p1, offset, string) {
        const url = p1 || match;
        const before = string.substring(Math.max(0, offset - 100), offset);
        const openTags = (before.match(/<a\s[^>]*>/gi) || []).length;
        const closeTags = (before.match(/<\/a>/gi) || []).length;
        
        if (openTags > closeTags) {
            return match;
        }
        
        if (before.match(/href\s*=\s*["'][^"']*$/i)) {
            return match;
        }
        
        return mpu_createLinkFromUrl(url);
    });
}

/**
 * 從 URL 創建 HTML 連結
 * @param {string} url - URL 地址
 * @return {string} HTML 連結標籤
 */
function mpu_createLinkFromUrl(url) {
    let cleanUrl = url.trim();
    const trimmedUrl = cleanUrl.replace(/[.,;:!?]+$/, '');
    
    const escapedUrl = trimmedUrl
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    
    const displayText = trimmedUrl.length > 60 
        ? trimmedUrl.substring(0, 57) + '...' 
        : trimmedUrl;
    
    const escapedDisplayText = displayText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    
    return '<a href="' + escapedUrl + '" target="_blank" rel="noopener noreferrer">' + escapedDisplayText + '</a>';
}

const mpuRequestManager = {
    activeRequests: new Map(),

    defaults: {
        timeout: 30000,
        retries: 2,
        retryDelay: 1000,
        dedupe: false,
        cancelPrevious: false
    },

    generateRequestId: function (url, options = {}) {
        const method = (options.method || 'GET').toUpperCase();
        const body = options.body ? (options.body instanceof FormData ? 'form' : JSON.stringify(options.body)) : '';
        return `${method}:${url}:${body}`;
    },

    cancel: function (requestId) {
        if (this.activeRequests.has(requestId)) {
            const controller = this.activeRequests.get(requestId);
            controller.abort();
            this.activeRequests.delete(requestId);
            mpuLogger.logF("requestCancelled", "リクエストをキャンセルしました：%s", requestId);
        }
    },

    cancelAll: function () {
        this.activeRequests.forEach((controller, requestId) => {
            controller.abort();
            mpuLogger.logF("requestCancelled", "リクエストをキャンセルしました：%s", requestId);
        });
        this.activeRequests.clear();
    },

    cleanup: function (requestId) {
        this.activeRequests.delete(requestId);
    }
};

/**
 * 統一的 AJAX 請求函數
 * @param {string} url - 請求 URL
 * @param {Object} options - 請求選項
 * @returns {Promise} 請求 Promise
 */
async function mpuFetch(url, options = {}) {
    const config = {
        ...mpuRequestManager.defaults,
        ...options
    };

    const requestId = config.requestId || mpuRequestManager.generateRequestId(url, options);

    if (config.cancelPrevious) {
        mpuRequestManager.cancel(requestId);
    }

    if (config.dedupe && mpuRequestManager.activeRequests.has(requestId)) {
        mpuLogger.logF("requestDeduped", "リクエストを重複排除してスキップします：%s", requestId);
        return Promise.reject(new Error((window.mpuL10n && window.mpuL10n.duplicateRequest) || '重複したリクエストが存在します。後でもう一度お試しください。'));
    }

    const controller = new AbortController();
    mpuRequestManager.activeRequests.set(requestId, controller);

    let timeoutId = null;
    if (config.timeout > 0) {
        timeoutId = setTimeout(() => {
            controller.abort();
            mpuRequestManager.cleanup(requestId);
            mpuLogger.warnF("requestTimedOut", "リクエストがタイムアウトしました：%s", requestId);
        }, config.timeout);
    }

    const fetchOptions = {
        ...options,
        signal: controller.signal
    };

    // 自動注入 REST API Nonce 與 Session Token
    if (typeof mpuRestUrl !== 'undefined' && url.startsWith(mpuRestUrl)) {
        fetchOptions.headers = fetchOptions.headers || {};
        if (typeof mpuRestNonce !== 'undefined' && !fetchOptions.headers['X-WP-Nonce']) {
            fetchOptions.headers['X-WP-Nonce'] = mpuRestNonce;
        }
        if (!fetchOptions.headers['X-MPU-Session-Token']) {
            const tok = typeof mpuEnsureSessionToken === 'function'
                ? await mpuEnsureSessionToken()
                : null;
            if (tok) fetchOptions.headers['X-MPU-Session-Token'] = tok;
        }
    }

    let lastError = null;
    for (let attempt = 0; attempt <= config.retries; attempt++) {
        try {
            if (attempt > 0) {
                mpuLogger.logF("requestRetrying", "リクエストを再試行します（%1$s/%2$s）：%3$s", attempt, config.retries, requestId);
                await new Promise(resolve => setTimeout(resolve, config.retryDelay * attempt));
            }

            const response = await fetch(url, fetchOptions);

            if (timeoutId) {
                clearTimeout(timeoutId);
            }

            if (controller.signal.aborted) {
                throw new Error('請求已被取消');
            }

            if (!response.ok) {
                // 嘗試解析 WP REST API 的錯誤訊息（WP_Error 格式：{ code, message, data }）
                let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
                try {
                    const errBody = await response.json();
                    if (errBody && errBody.message) {
                        errorMessage = errBody.message;
                    }
                } catch (_) {}
                // 4xx 是客戶端錯誤（含 429 rate limit），不重試；僅 5xx 才值得重試
                const shouldRetry = response.status >= 500;
                if (!shouldRetry || attempt === config.retries) {
                    throw new Error(errorMessage);
                }
                lastError = new Error(errorMessage);
                continue;
            }

            const contentType = response.headers.get("content-type");
            let result;
            if (contentType && contentType.includes("application/json")) {
                result = await response.json();
            } else {
                result = await response.text();
            }

            mpuRequestManager.cleanup(requestId);

            if (result && typeof result === "object" && result.new_token) {
                window.mpuRestNonce = result.new_token;
                mpuLogger.logL("restNonceAutoUpdated", "REST Nonce を自動更新しました");
            }

            return result;

        } catch (error) {
            lastError = error;

            if (error.name === 'AbortError' || controller.signal.aborted) {
                mpuRequestManager.cleanup(requestId);
                if (timeoutId) {
                    clearTimeout(timeoutId);
                }
                throw new Error('請求已被取消');
            }

            if (attempt < config.retries && (
                error.message.includes('Failed to fetch') ||
                error.message.includes('NetworkError') ||
                error.message.includes('network')
            )) {
                mpuLogger.warnF("networkErrorWillRetry", "ネットワークエラーのため再試行します：%s", error.message);
                continue;
            }

            if (timeoutId) {
                clearTimeout(timeoutId);
            }
            mpuRequestManager.cleanup(requestId);

            mpu_handle_error(error, 'mpuFetch', {
                silent: true
            });

            throw error;
        }
    }

    if (timeoutId) {
        clearTimeout(timeoutId);
    }
    mpuRequestManager.cleanup(requestId);
    throw lastError || new Error((window.mpuL10n && window.mpuL10n.requestFailed) || 'リクエストに失敗しました');
}

function mpuCancelRequest(url, options = {}) {
    const requestId = mpuRequestManager.generateRequestId(url, options);
    mpuRequestManager.cancel(requestId);
}

function mpuCancelAllRequests() {
    mpuRequestManager.cancelAll();
}

/**
 * 初始化右鍵菜單：在角色上右鍵點擊時顯示切換選單
 */
function mpu_init_context_menu() {
    if (typeof jQuery === 'undefined') {
        mpuLogger.warnL("jqueryMissingForContextMenu", "jQuery がまだ読み込まれていないため、右クリックメニューを初期化できません");
        return false;
    }

    // 等待 DOM 完全加載
    jQuery(document).ready(function() {
        // 監聽角色圖片的右鍵點擊
        jQuery(document).on('contextmenu', '#ukagaka_img, #cur_ukagaka', function(e) {
            e.preventDefault(); // 阻止默認的右鍵菜單
            
            mpuLogger.logL("contextMenuTriggered", "右クリックメニューが作動しました：キャラクター切り替えメニューを表示します");
            
            // 調用現有的 mpuChange() 函數來顯示角色選擇菜單
            if (typeof mpuChange === 'function') {
                mpuChange(); // 不帶參數調用會顯示選擇菜單
            } else {
                mpuLogger.warnL("changeFunctionMissing", "mpuChange 関数が定義されていません");
            }
            
            return false;
        });
        
        mpuLogger.logL("contextMenuInitialized", "右クリックメニューを初期化しました");
    });
    
    return true;
}

// 自動初始化右鍵菜單
if (typeof jQuery !== 'undefined') {
    mpu_init_context_menu();
}

// ========== ukagaka-core.js ==========
// ====== 顯示/隱藏春菜與訊息 ======
/**
 * 更新 dock 按鈕的標籤文字。
 *
 * 按鈕內容是「裝飾用的 inline SVG + .mpu-sr-only 標籤」，所以只能替換標籤，
 * 不能像以前那樣整個 .html() 換掉 —— 那會把圖示的 SVG 一起洗掉。
 *
 * @param {string} selector - 按鈕選擇器
 * @param {string} text     - 新的標籤文字
 */
function mpu_setDockLabel(selector, text) {
  const $label = jQuery(selector).find(".mpu-sr-only");
  if ($label.length) $label.text(text);
  else jQuery(selector).text(text);
}

/**
 * 顯示春菜人物
 * @param {number} speed - 淡入動畫速度（毫秒），預設 400
 */
function mpu_showrobot(speed = 400) {
  window.mpuRobotHideRequested = false;
  mpu_setDockLabel("#remove", mpuInfo.robot[1]); // "隱藏春菜 ▼"
  jQuery("#ukagaka").fadeIn(speed);
  window.mpuSecretMenu?.syncDock();
  window.mpuSecretTimer?.updateReading();
  window.mpuSecretTimer?.updateTeaBubble();
}

/**
 * 隱藏春菜人物
 * @param {number} speed - 淡出動畫速度（毫秒），預設 400
 */
function mpu_hiderobot(speed = 400) {
  window.mpuSecretMenu?.close();
  window.mpuRobotHideRequested = true;
  window.mpuSecretTimer?.updateReading();
  window.mpuSecretTimer?.updateTeaBubble();
  window.mpuSecretMenu?.syncDock();
  mpu_setDockLabel("#remove", mpuInfo.robot[0]); // "顯示春菜 ▲"
  jQuery("#ukagaka").fadeOut(speed);
}

/**
 * 顯示訊息框
 * @param {number} speed - 淡入動畫速度（毫秒），預設 400
 */
function mpu_showmsg(speed = 400) {
  jQuery("#show_msg").html(mpuInfo.msg[1]);
  jQuery("#ukagaka_msgbox").fadeIn(speed);
}

/**
 * 隱藏訊息框
 * @param {number} speed - 淡出動畫速度（毫秒），預設 400
 */
function mpu_hidemsg(speed = 400) {
  if (window.mpuMenuModeActive) return;
  jQuery("#show_msg").html(mpuInfo.msg[0]);
  if (speed === 0 || speed === "") {
    // 如果 speed 為 0 或空字串，直接隱藏（不使用動畫）
    jQuery("#ukagaka_msgbox").hide();
  } else {
    jQuery("#ukagaka_msgbox").fadeOut(speed);
  }
}

// 每次成功切換角色就加一。等待 AI 回應的流程記下送出時的值再比對，
// 切走又切回同一個角色也算換過，舊回應不會接著顯示。
window.mpuCharacterGeneration = 0;
// 每次送出切換請求就加一。連續點不同角色時，只有最後一次點的會生效。
let mpuChangeRequestToken = 0;

function mpuGetCurrentUkagakaNum() {
  const element = document.getElementById("ukagaka_num");
  const elementValue = element ? String(element.textContent || "").trim() : "";
  if (elementValue) return elementValue;
  if (window.mpuInfo && window.mpuInfo.num) return String(window.mpuInfo.num);
  if (window.mpuInitData && window.mpuInitData.ukagaka_num) {
    return String(window.mpuInitData.ukagaka_num);
  }
  if (window.mpuInitParams && window.mpuInitParams.ukagaka_num) {
    return String(window.mpuInitParams.ukagaka_num);
  }
  return "";
}

function mpuDisplayDialogueEmoji(emoji) {
  const manager = window.mpuEmojiManager;
  if (!manager) return;

  if (typeof manager.cleanup === "function") manager.cleanup();
  if (emoji && typeof manager.showEmoji === "function") manager.showEmoji(emoji);
}

function mpuDisplayBuiltInMessage(store, index, options = {}) {
  const target = options.target || "#ukagaka_msg";
  const typewriterOptions = typeof options.callback === "function"
    ? Object.assign({}, typeof options.typewriterOptions === "boolean"
      ? { skipCharacterAnimation: options.typewriterOptions } : options.typewriterOptions,
      { onComplete: options.callback })
    : options.typewriterOptions;

  if (!store || !Array.isArray(store.msg) || !Object.prototype.hasOwnProperty.call(store.msg, index)) {
    mpuDisplayDialogueEmoji(null);
    mpu_typewriter("", target, null, typewriterOptions);
    return "";
  }

  const emoji = Array.isArray(store.msg_emojis) ? (store.msg_emojis[index] || null) : null;
  const output = mpu_unescapeHTML(String(store.msg[index] || "") + String(store.auto_msg || ""));

  mpuDisplayDialogueEmoji(emoji);
  mpu_typewriter(output, target, null, typewriterOptions);
  return output;
}

// 與自發對話共用同一個不重複袋子（mpuDrawBuiltInIndex，ukagaka-base.js）。
// 袋子還沒建立時（例如 default_msg = 1 固定先說第 0 句，接著就是問候或頁面感知失敗），
// 用 #ukagaka_msgnum 避開畫面上那一句。
function mpuRandomBuiltInIndex(store) {
  const element = document.getElementById("ukagaka_msgnum");
  const shown = parseInt(element ? element.textContent : "", 10);
  return mpuDrawBuiltInIndex(store, Number.isNaN(shown) ? undefined : shown);
}

window.mpuGetCurrentUkagakaNum = mpuGetCurrentUkagakaNum;
window.mpuDisplayDialogueEmoji = mpuDisplayDialogueEmoji;
window.mpuDisplayBuiltInMessage = mpuDisplayBuiltInMessage;
window.mpuRandomBuiltInIndex = mpuRandomBuiltInIndex;

async function mpuObservationPush(type, content) {
  if (!window.mpuPageContext || !window.mpuPageContext.postId) return;
  if (typeof window.mpuRestUrl === "undefined") return;

  const send = async () => {
    const headers = { "Content-Type": "application/json" };
    if (typeof window.mpuRestNonce !== "undefined" && window.mpuRestNonce) {
      headers["X-WP-Nonce"] = window.mpuRestNonce;
    }
    if (typeof mpuEnsureSessionToken === "function") {
      const token = await mpuEnsureSessionToken();
      if (token) headers["X-MPU-Session-Token"] = token;
    }

    return fetch(window.mpuRestUrl + "observation/push", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers,
      body: JSON.stringify({ type, content }),
    });
  };

  try {
    let response = await send();
    if (response.status === 403 && typeof mpuEnsureSessionToken === "function") {
      await mpuEnsureSessionToken(true);
      response = await send();
    }
    if (!response.ok && mpuIsDebugMode()) {
      mpuLogger.log("Observation push dropped:", response.status);
    }
  } catch (error) {
    if (mpuIsDebugMode()) {
      mpuLogger.log("Observation push failed:", error && error.message ? error.message : error);
    }
  }
}

function mpuGetObservationPostId() {
  const ctxId = parseInt(window.mpuPageContext && window.mpuPageContext.postId, 10);
  if (ctxId > 0) return ctxId;

  const candidates = [];
  const addCandidate = (value) => {
    const id = parseInt(value, 10);
    if (id > 0 && !candidates.includes(id)) candidates.push(id);
  };

  const path = window.location.pathname || "";
  if (
    path === "/" ||
    /^\/(category|tag|author|search|archive|feed)(\/|$)/.test(path) ||
    /\/page\/\d+\/?$/.test(path)
  ) {
    return 0;
  }

  const bodyClass = document.body ? document.body.className || "" : "";
  const hasSingularBodyClass = /\b(single|single-post|page)\b/.test(bodyClass);
  const articlePostElements = document.querySelectorAll("article[id^='post-'], .hentry[id^='post-']");
  if (!hasSingularBodyClass && articlePostElements.length > 1) {
    return 0;
  }

  const bodyMatch = bodyClass.match(/\b(?:postid|page-id)-(\d+)\b/);
  if (bodyMatch) addCandidate(bodyMatch[1]);

  const postElement = document.querySelector("[data-post-id], article[id^='post-'], .hentry[id^='post-']");
  if (postElement) {
    addCandidate(postElement.getAttribute("data-post-id"));
    const idMatch = (postElement.id || "").match(/\bpost-(\d+)\b/);
    if (idMatch) addCandidate(idMatch[1]);
  }

  return candidates[0] || 0;
}

function mpuClearObservationTracking() {
  const state = window.__mpuObservationState;
  if (state && Array.isArray(state.stayTimers)) {
    state.stayTimers.forEach((timer) => clearTimeout(timer));
  }
  window.__mpuObservationState = null;
  delete window.__mpuObservationStarted;
}

function mpuInitObservationTracking() {
  const postId = mpuGetObservationPostId();
  if (!postId || postId <= 0) {
    mpuClearObservationTracking();
    if (window.mpuPageContext) window.mpuPageContext.postId = 0;
    return;
  }

  if (!window.mpuPageContext) window.mpuPageContext = {};
  window.mpuPageContext.postId = postId;

  const state = window.__mpuObservationState;
  if (state && state.postId === postId && window.__mpuObservationStarted) return;

  mpuClearObservationTracking();
  window.__mpuObservationStarted = true;

  mpuObservationPush("page_view", `post:${postId}`);

  const stayTimers = [];
  [10, 30, 60, 180, 600].forEach((seconds) => {
    const timer = setTimeout(() => {
      mpuObservationPush("stay_duration", `post:${postId}:${seconds}s`);
    }, seconds * 1000);
    stayTimers.push(timer);
  });

  window.__mpuObservationState = { postId, stayTimers };
}

window.addEventListener("beforeunload", mpuClearObservationTracking);

function mpu_showMsgText() {
  const $msg = jQuery("#ukagaka_msg");
  if ($msg.length) $msg.css("visibility", "visible");
}

/**
 * 在顯示訊息前，確保春菜可見且訊息框隱藏
 * @param {number} speed - 動畫速度（毫秒），預設 400
 */
function mpu_beforemsg(speed = 400) {
  if (jQuery("#ukagaka").is(":hidden")) {
    mpu_showrobot(speed);
  } else if (!jQuery("#ukagaka_msgbox").is(":hidden")) {
    mpu_hidemsg(speed);
  }
}

// ====== 自動對話 ======

/**
 * 檢查是否為未被喚醒的睡眠模式
 * 這個函數不依賴 FrierenManager 的初始化狀態
 * @returns {boolean} 是否為睡眠模式且尚未被喚醒
 */
function mpu_isUnawokenSleepMode() {
  const isDeepSleep = mpu_isDeepSleepTime();

  if (!isDeepSleep) {
    return false;
  }

  // 如果角色管理器已初始化，使用它的方法（包含 sleepModeAwoken 檢查）
  // 目前支援 mpuFrierenManager，未來可擴展支援其他角色管理器
  if (
    typeof window.mpuFrierenManager !== "undefined" &&
    window.mpuFrierenManager.isFrierenMode &&
    typeof window.mpuFrierenManager.isSleepMessage === "function"
  ) {
    return window.mpuFrierenManager.isSleepMessage();
  }

  // 角色管理器尚未初始化，直接檢查初始訊息（後備方案）
  const msgElement = document.getElementById("ukagaka_msg");
  if (!msgElement) return false;

  const initialMsg = msgElement.getAttribute("data-initial-msg") || "";

  // 使用隱藏標記檢測睡眠模式（由 PHP 端統一添加）
  return initialMsg.includes("<!-- mpu-sleep -->");
}

/**
 * 角色的觸摸／裝飾對話是否進行中。只有角色管理器（目前是 Frieren）持有這個狀態；
 * 其他角色沒有觸摸對話，一律為 false。所有判斷都經過這裡，避免各處讀到不同物件。
 * @returns {boolean}
 */
function mpuIsInteractionDialogActive() {
  return (
    typeof window.mpuFrierenManager !== "undefined" &&
    window.mpuFrierenManager.decorationChatInProgress === true
  );
}

/**
 * 啟動自動對話計時器
 */
function startAutoTalk({ keepBubbleHidden = false } = {}) {
  stopAutoTalk();
  if (window.mpuMenuModeActive || window.mpuSecretTimer?.isQuiet() || mpuHasMessageBlock("grimoire-timer")) return;
  if (!mpuAutoTalk) {
    mpuLogger.logL("autoTalkDisabledExit", "startAutoTalk: mpuAutoTalk が false のため終了します");
    return;
  }

  // 對話模式中不啟動自動對話
  if (typeof mpuChatModeActive !== "undefined" && mpuChatModeActive) {
    mpuLogger.logL("autoTalkSkippedDuringChatMode", "startAutoTalk: 会話モード中のため自動会話を開始しません");
    return;
  }

  // 再訪あいさつからページ感知へ引き継ぐ間は始めない（引き継ぎ後に再開される）
  if (mpuIsAfterStartupHandoff()) {
    mpuLogger.log("startAutoTalk: 再訪あいさつからページ感知への引き継ぎ中のため開始しません");
    return;
  }

  // 裝飾物/觸摸對話進行中不啟動自動對話
  if (mpuIsInteractionDialogActive()) {
    mpuLogger.logL("autoTalkSkippedDuringInteractionDialog", "startAutoTalk: 装飾品またはタッチ会話中のため自動会話を開始しません");
    return;
  }

  // 睡眠模式且尚未被喚醒時，不啟動自動對話（只接受 OK 鈕觸發）
  if (mpu_isUnawokenSleepMode()) {
    mpuLogger.logL("autoTalkSkippedUnawokenSleepMode", "🌙 睡眠モードでまだ目を覚ましていないため、自動会話を開始せず OK ボタンのみ受け付けます");
    return;
  }

  // 動態檢查睡眠模式（優先使用伺服器端時間）
  const checkSleepMode = function () {
    const isDeepSleep = mpu_isDeepSleepTime();

    // 獲取基礎間隔（從全域變數或當前設定）
    const baseInterval = mpuGetBaseAutoTalkInterval();

    if (isDeepSleep) {
      // 睡眠模式：使用 frequency_multiplier = 0.111（間隔延長 9 倍，約 3 分鐘）
      const sleepMultiplier = 0.111;
      const adjustedInterval = Math.round(baseInterval / sleepMultiplier);
      return { interval: adjustedInterval, isSleepMode: true };
    } else {
      // 正常模式：使用原始間隔
      return { interval: baseInterval, isSleepMode: false };
    }
  };

  // 計算當前應使用的間隔
  const sleepModeInfo = checkSleepMode();
  const currentInterval = sleepModeInfo.interval;
  const currentIsSleepMode = sleepModeInfo.isSleepMode;

  if (currentIsSleepMode) {
    mpuLogger.logF("autoTalkSleepModeIntervalAdjusted", "🌙 睡眠モードが有効です（00:00〜06:00）。間隔を %1$s ms に調整しました（元: %2$s ms）", currentInterval, mpuGetBaseAutoTalkInterval());
  }

  // 不使用 LLM 時，初始思考氣泡（system placeholder）還在、第一句台詞還沒出來前，
  // 不要先打開空的對話框：loadExternalDialog 的 showFirstMessage 會清掉氣泡再淡入。
  // （LLM 模式下 startAutoTalk 要等 startup 回應後才呼叫，不受影響。）
  const initialPlaceholderPending =
    !mpuOllamaReplaceDialogue &&
    jQuery("#ukagaka_msg").attr("data-initial-msg-system") === "1";
  if (!keepBubbleHidden && jQuery("#ukagaka_msgbox").is(":hidden") && !initialPlaceholderPending) mpu_showmsg(400);

  mpuLogger.logF("autoTalkTimerSet", "startAutoTalk: タイマーを設定しました。間隔=%1$s ms、mpuAutoTalk=%2$s", currentInterval, mpuAutoTalk);
  mpuSetAutoTalkTimer(setTimeout(function () {
    mpuSetAutoTalkTimer(null); // 清除計時器引用，表示已觸發
    if (window.mpuSecretTimer?.isQuiet()) return;
    if (typeof mpuStoryTalkIsPlaying === "function" && mpuStoryTalkIsPlaying()) {
      mpuLogger.logL("autoTalkSkippedStoryPlaying", "ストーリー再生中のため、自動会話の確認をスキップします");
      if (mpuAutoTalk) startAutoTalk();
      return;
    }
    mpuLogger.logF("autoTalkTimerTriggered", "自動会話タイマーが作動しました。mpuAutoTalk=%1$s、mpuOllamaReplaceDialogue=%2$s", mpuAutoTalk, mpuOllamaReplaceDialogue);

    // 閒置檢查：如果用戶閒置超過閾值，跳過本次自動對話
    const now = Date.now();
    const idleTime = now - mpuLastUserActionTime;
    if (idleTime > mpuIdleThreshold) {
      mpuLogger.logF("autoTalkSkippedUserIdle", "ユーザーが無操作状態です（%s 秒）。今回の自動会話をスキップします", Math.floor(idleTime / 1000));
      // 雖然跳過，但仍需重新啟動計時器以檢測下一次
      if (mpuAutoTalk) startAutoTalk();
      return;
    }

    // 每次觸發前重新檢查睡眠模式，動態調整間隔
    const newSleepModeInfo = checkSleepMode();
    if (newSleepModeInfo.isSleepMode !== currentIsSleepMode) {
      mpuLogger.logF("autoTalkSleepModeStateChanged", "睡眠モード状態が変化しました（%1$s → %2$s）。自動会話を再起動します（新しい間隔: %3$s ms）", currentIsSleepMode ? "睡眠" : "通常", newSleepModeInfo.isSleepMode ? "睡眠" : "通常", newSleepModeInfo.interval);
      if (mpuAutoTalk) {
        startAutoTalk();
      }
      return;
    }

    // 檢查是否為睡眠模式且尚未被喚醒，如果是則跳過本次自動對話
    if (mpu_isUnawokenSleepMode()) {
      mpuLogger.logL("autoTalkTickSkippedUnawokenSleepMode", "🌙 睡眠モードでまだ目を覚ましていないため、今回の自動会話をスキップし OK ボタンのみ受け付けます");
      // 重新啟動計時器（雖然這次跳過）
      if (mpuAutoTalk) startAutoTalk();
      return;
    }

    // 防護・訪客イベント：開場の数輪は日常台詞、その後も抽選に当たった輪だけ確認する
    if (mpuAutoTalk) {
      const chatGeneration = window.mpuChatGeneration;
      const afterEventCheck = function (spamHandled) {
        // Chat exit owns the next tick once chat has taken over this one.
        if (mpuDidChatTakeOver(chatGeneration)) return;
        if (!spamHandled) {
          // 沒有垃圾留言事件，執行正常的自動對話
          mpu_nextmsg("auto");
        }
        // 重新啟動計時器
        if (mpuAutoTalk) {
          startAutoTalk();
        } else {
          stopAutoTalk();
        }
      };
      if (mpu_shouldCheckSpamEvent()) {
        mpu_checkSpamEvent(afterEventCheck);
      } else {
        afterEventCheck(false);
      }
    } else {
      stopAutoTalk();
    }
  }, currentInterval));
}

/**
 * 停止自動對話計時器
 */
function stopAutoTalk() {
  if (mpuAutoTalkTimer !== null) {
    clearInterval(mpuAutoTalkTimer);
    mpuSetAutoTalkTimer(null);
  }
}

/**
 * 更新自動對話按鈕的 UI 狀態
 */
function setAutoTalkUI() {
  const $btn = jQuery("#toggleAutoTalk");
  if ($btn.length) $btn.text(mpuAutoTalk ? "停止自動對話" : "開始自動對話");
}

// ====== 起動時の第一声の後に回す処理 ======
// 管理人の再訪あいさつが予約済みのとき、ページ感知は第一声を読み終えてから始める。
// 第一声の後から引き継ぎまでの間は自動会話（Story Talk を含む）を始めない。
// 間隔が短い設定でも、ページ感知より先に自動会話が話さないようにするため。
const MPU_AFTER_STARTUP_DELAY_MS = 3000;
let mpuAfterStartupTask = null;
let mpuAfterStartupHandoff = false;

function mpuRunAfterStartup(task) {
  mpuAfterStartupTask = task;
}

function mpuIsAfterStartupHandoff() {
  return mpuAfterStartupHandoff;
}

function mpu_flushAfterStartup(chatGeneration = window.mpuChatGeneration) {
  const task = mpuAfterStartupTask;
  if (!task) return;
  mpuAfterStartupTask = null;
  if (window.mpuSecretTimer?.isQuiet() || mpuDidChatTakeOver(chatGeneration)) return;
  mpuAfterStartupHandoff = true;
  const finishHandoff = function (runTask) {
    mpuAfterStartupHandoff = false;
    if (runTask && !mpuDidChatTakeOver(chatGeneration)) task();
    // A page-aware request owns the restart once it has started. If chat took
    // over, it may already have a timer or be waiting for its exit block.
    if (!mpuAiContextInProgress && mpuAutoTalk && !mpuAutoTalkTimer && !mpuMessageBlocking && !window.mpuChatModeActive) {
      startAutoTalk();
    }
  };
  mpu_waitForTypewriterComplete(function () {
    if (mpuDidChatTakeOver(chatGeneration)) {
      finishHandoff(false);
      return;
    }
    stopAutoTalk();
    setTimeout(function () {
      finishHandoff(true);
    }, MPU_AFTER_STARTUP_DELAY_MS);
  });
}

// ====== 防護・訪客イベントの播報ペース ======
// 一回の訪問（同じタブの sessionStorage）につき：最初の 2 輪は日常台詞だけ、
// 3 輪目からは 1/3 の確率でイベントを確認し、播報は 1 件まで。
// 全站共用の冷卻はサーバー側（check-spam-event）が持つ。
const MPU_EVENT_WARMUP_TICKS = 2;
const MPU_EVENT_CHECK_CHANCE = 1 / 3;
const MPU_EVENT_PACING_KEY = "mpu_event_pacing";
let mpuEventPacingFallback = { ticks: 0, played: false };

function mpu_readEventPacing() {
  try {
    const raw = window.sessionStorage.getItem(MPU_EVENT_PACING_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ticks: parseInt(parsed.ticks, 10) || 0, played: parsed.played === true };
    }
    return { ticks: 0, played: false };
  } catch (e) {
    return { ticks: mpuEventPacingFallback.ticks, played: mpuEventPacingFallback.played };
  }
}

function mpu_writeEventPacing(state) {
  mpuEventPacingFallback = { ticks: state.ticks, played: state.played };
  try {
    window.sessionStorage.setItem(MPU_EVENT_PACING_KEY, JSON.stringify(mpuEventPacingFallback));
  } catch (e) {
    // sessionStorage が使えないときはこのページの間だけ覚える
  }
}

/**
 * この自動会話の輪でイベントを確認するか（呼ぶたびに 1 輪と数える）
 *
 * @returns {boolean}
 */
function mpu_shouldCheckSpamEvent() {
  const state = mpu_readEventPacing();
  state.ticks += 1;
  mpu_writeEventPacing(state);
  if (state.ticks <= MPU_EVENT_WARMUP_TICKS || state.played) return false;
  return Math.random() < MPU_EVENT_CHECK_CHANCE;
}

function mpu_markSpamEventPlayed() {
  const state = mpu_readEventPacing();
  state.played = true;
  mpu_writeEventPacing(state);
}

/**
 * 檢查是否有 Akismet 攔截的垃圾留言事件
 *
 * @param {Function} callback - 回調函數，參數為 boolean（是否已處理垃圾留言事件）
 */
function mpu_checkSpamEvent(callback) {
  if (window.mpuSecretTimer?.isQuiet()) {
    callback?.(false);
    return;
  }
  const chatGeneration = window.mpuChatGeneration;
  const bubbleTaken = () => mpuDidChatTakeOver(chatGeneration) || mpuHasMessageBlock("grimoire-timer");
  const formData = new FormData();
  // [Fix] 傳送 session_id + history，讓後端在事件觸發後寫入 checksum
  const spamSessionId = typeof mpu_getOrCreateChatSessionId === "function"
    ? mpu_getOrCreateChatSessionId() : "";
  if (spamSessionId) {
    formData.append("session_id", spamSessionId);
  }
  if (typeof mpuChatHistory !== "undefined" && mpuChatHistory.length > 0) {
    formData.append("history", JSON.stringify(mpu_getChatHistoryForRequest()));
  }

  mpuFetch(mpuRestUrl + "check-spam-event", {
    method: "POST",
    body: formData,
    timeout: 15000,
    retries: 0,
    requestId: "mpu_check_spam_event",
    cancelPrevious: true,
  })
    .then(function (res) {
      if (res && res.has_event && res.msg) {
        mpu_markSpamEventPlayed();

        // The server has already saved the checksum. Keep the event in this
        // session's history even if chat takes over before it can be displayed.
        if (Array.isArray(window.mpuChatHistory) && (!spamSessionId || spamSessionId === window.mpuChatSessionId)) {
          window.mpuChatHistory.push({
            role: "user",
            content: "（システムイベントを感知した）",
            type: "synthetic",
            timestamp: Date.now(),
          });
          window.mpuChatHistory.push({
            role: "assistant",
            content: res.msg,
            type: "event",
            timestamp: Date.now(),
          });
          if (typeof mpu_saveChatHistory === "function") mpu_saveChatHistory();
        }

        if (bubbleTaken()) {
          callback(true);
          return;
        }
        if (res.action === "bot_alert") {
          mpuLogger.logF("autoTalkBotAlertDetected", "🛡️ Bot Alert: Bot の侵入を検出しました。Bot 名: %s", res.bot_name);
        } else if (res.action === "turnstile_block") {
          mpuLogger.logF("autoTalkTurnstileDefenseDetected", "🛡️ Turnstile 結界防御: 結界衝突イベントを検出しました。ブロック回数: %s", res.block_count);
        } else if (res.action === "bot_blocker_alert") {
          mpuLogger.logF("autoTalkBotBlockerDetected", "🛡️ Moelog Bot Blocker: 防御魔法のブロックイベントを検出しました。ブロック数: %s", res.block_count);
        } else if (res.action === "ai_crawler_alert") {
          mpuLogger.logF("autoTalkAiCrawlerDetected", "🤖 AI Crawler: AI クローラーの訪問を検出しました。crawler=%1$s、company=%2$s", res.crawler, res.company);
        } else if (res.action === "visitor_pulse_alert") {
          mpuLogger.logF("autoTalkVisitorPulseDetected", "🌍 Visitor Pulse: 訪問者パルス信号を検出しました。pulse_type=%s", res.pulse_type);
        } else if (res.action === "spam_alert") {
          mpuLogger.logF("autoTalkAkismetSpamDetected", "🛡️ Akismet スパム連携: スパムコメントイベントを検出しました。ブロック数: %s", res.spam_count);
        } else {
          mpuLogger.logF("autoTalkUnclassifiedSecurityEvent", "🛡️ Auto-talk イベント（未分類 action）: %s", res.action);
        }

        // 停止當前的自動對話計時器
        stopAutoTalk();

        // 隱藏當前訊息
        mpu_hidemsg(600);

        setTimeout(function () {
          if (bubbleTaken()) {
            callback(true);
            return;
          }
          // 顯示垃圾留言反應台詞
          const aiColor =
            typeof mpuAiTextColor !== "undefined" ? mpuAiTextColor : "#4a6fa5";
          const msg =
            '<span style="color: ' + aiColor + ';">' + res.msg + "</span>";

          mpu_showMsgText();
          mpu_typewriter(msg, "#ukagaka_msg");
          mpu_showmsg(400);

          // 顯示表情（smirk 或 alert）
          if (res.emoji && typeof window.mpuEmojiManager !== "undefined") {
            if (
              typeof window.mpuEmojiConfig === "undefined" ||
              !window.mpuEmojiConfig.baseUrl
            ) {
              if (typeof window.loadEmojiConfig === "function") {
                window
                  .loadEmojiConfig()
                  .then(function () {
                    if (!bubbleTaken()) mpuDisplayDialogueEmoji(res.emoji);
                  })
                  .catch(function (error) {
                    mpuLogger.warn(
                      "Akismet: Failed to load emoji config:",
                      error,
                    );
                  });
              }
            } else {
              mpuDisplayDialogueEmoji(res.emoji);
            }
          }

          // 觸發角色動畫
          if (
            typeof window.mpuCanvasManager !== "undefined" &&
            window.mpuCanvasManager.isCharacterMode
          ) {
            window.mpuCanvasManager.triggerCharacterAnimation();
          }

          // 等待打字完成後，通過回調告知已處理
          mpu_waitForTypewriterComplete(function () {
            callback(true);
          });
        }, 700);
      } else {
        // 沒有垃圾留言事件
        mpuLogger.logL("securityCheckNoEvent", "🛡️ Turnstile/Akismet/BotBlocker/Bot Check: イベントはありません");
        callback(false);
      }
    })
    .catch(function (error) {
      mpuLogger.warnF("securityCheckFailed", "Security Check: セキュリティチェックに失敗しました: %s", error);
      // 出錯時不阻擋正常的自動對話
      callback(false);
    });
}

// ====== 下一句對話 ======

function mpu_processOllamaQueue() {
  if (mpuOllamaRequestQueue.length === 0) {
    mpuLogger.logL("ollamaQueueEmpty", "mpu_processOllamaQueue: キューは空です");
    return;
  }

  setTimeout(function () {
    const nextTrigger = mpuOllamaRequestQueue.shift();
    mpuLogger.logF("ollamaQueueProcessingRequest", "mpu_processOllamaQueue: キュー内のリクエストを処理します。trigger=%1$s、残りキュー長=%2$s", nextTrigger, mpuOllamaRequestQueue.length);
    mpu_nextmsg(nextTrigger);
  }, mpuOllamaQueueDelay);
}

/** Check whether chat or the grimoire took over while a line was waiting to be shown. */
function mpuDidChatTakeOver(chatGeneration) {
  return window.mpuChatModeActive || window.mpuMenuModeActive || chatGeneration !== window.mpuChatGeneration;
}

/**
 * 記錄一句 LLM 自發台詞：更新重複檢查用的回應紀錄，並寫入對話歷史。
 * 顯示與否由呼叫端決定；聊天模式中到達的台詞只記錄、不顯示。
 * @param {string} rawMsg - 伺服器回傳的台詞
 * @param {string} out - 實際顯示用的台詞（含 auto_msg）
 */
function mpu_recordLlmAutoTalk(rawMsg, out) {
  mpuSetLastLLMResponse(rawMsg);

  if (mpuLLMResponseHistory.length >= mpuMaxResponseHistory) {
    mpuLLMResponseHistory.shift();
  }
  mpuLLMResponseHistory.push(rawMsg);

  // 將自發對話加入對話歷史，讓用戶開對話模式時 AI 記得剛才說過什麼
  if (
    typeof window.mpuChatHistory !== "undefined" &&
    Array.isArray(window.mpuChatHistory)
  ) {
    // synthetic user 錨點：讓 LLM 能在後續對話中看到自語的完整脈絡
    window.mpuChatHistory.push({
      role: "user",
      content: "（独り言）",
      type: "synthetic",
      timestamp: Date.now(),
    });
    window.mpuChatHistory.push({
      role: "assistant",
      content: out,
      type: "auto_talk",
      timestamp: Date.now(),
    });
    mpuLogger.logF("nextMessageSpontaneousAddedToHistory", "mpu_nextmsg: 自発会話を会話履歴に追加しました。現在の履歴長: %s", window.mpuChatHistory.length);
    if (typeof mpu_saveChatHistory === "function") {
      mpu_saveChatHistory();
      mpuLogger.logL("nextMessageHistorySaved", "mpu_nextmsg: 会話履歴を保存しました");
    } else {
      mpuLogger.warnL("nextMessageSaveHistoryMissing", "mpu_nextmsg: mpu_saveChatHistory 関数が存在しないため、会話履歴を保存できません");
    }
  } else {
    mpuLogger.warnL("nextMessageHistoryUnavailable", "mpu_nextmsg: window.mpuChatHistory が未初期化、または配列ではないため、会話履歴に追加できません");
  }
}

/**
 * 自發台詞的請求送出後，使用者已進入聊天模式時：台詞照常記入歷史（角色確實說過，
 * 聊天的上下文也需要它），但不顯示，避免覆蓋聊天畫面。
 * @param {Object} res - 伺服器回應
 * @param {string} out - 顯示用台詞（含 auto_msg）
 * @param {number} chatGeneration - 送出請求時的聊天世代
 * @param {string} sessionId - 送出請求時的聊天工作階段
 * @returns {boolean} 已被聊天模式接手時為 true，呼叫端應停止顯示
 */
function mpu_recordAutoTalkIfChatTookOver(res, out, chatGeneration = window.mpuChatGeneration, sessionId = window.mpuChatSessionId) {
  if (!mpuDidChatTakeOver(chatGeneration)) {
    return false;
  }
  if (res && res.msg && (!sessionId || sessionId === window.mpuChatSessionId)) {
    mpu_recordLlmAutoTalk(res.msg, out);
    mpuLogger.logL("nextMessageLlmResponseRecordedDuringChat", "mpu_nextmsg: 会話モード中に届いた自発会話を、表示せずに会話履歴へ記録しました");
  }
  return true;
}

/**
 * 顯示下一句對話
 * @param {string} trigger - 觸發方式：'auto'（自動）、'startup'（啟動）、undefined（手動）
 * @param {{generation: number, count: number}|null} retry - 只在等對話載入的重試時傳入：
 *     最初那次呼叫的角色切換次數與已重試次數。重試沿用最初的角色，切換後就停下，
 *     不會被當成新角色的新工作接著跑。
 */
function mpu_nextmsg(trigger, retry = null) {
  const isAuto = trigger === "auto";
  const isStartup = trigger === "startup";
  if (window.mpuMenuModeActive || ((isAuto || isStartup) && window.mpuSecretTimer?.isQuiet())) {
    if (isStartup) mpu_flushAfterStartup();
    return;
  }
  const isManual = !isAuto && !isStartup; // 手動觸發（使用者點擊按鈕）
  // 等待期間訪客切換了角色：這句屬於原本的角色，不能出現在新角色身上。
  const characterGeneration = retry ? retry.generation : window.mpuCharacterGeneration;
  const chatGeneration = window.mpuChatGeneration;
  // 切換前排定的重試屬於舊角色：在停計時器、淡出對話框等任何狀態變更之前就停下，
  // 不能動到新角色的畫面與自動對話。
  if (retry && characterGeneration !== window.mpuCharacterGeneration) {
    mpuLogger.logL("nextMessageRetrySkippedCharacterSwitch", "mpu_nextmsg: キャラクター切り替え前に予約された再試行のため、何もせずに終了します");
    return;
  }

  mpuLogger.logF("nextMessageCalled", "mpu_nextmsg が呼び出されました。trigger=%1$s、isAuto=%2$s、isStartup=%3$s、isManual=%4$s、mpuOllamaReplaceDialogue=%5$s", trigger, isAuto, isStartup, isManual, mpuOllamaReplaceDialogue);

  if (mpuMessageBlocking) {
    mpuLogger.logL("nextMessageSkippedMessageBlocking", "mpu_nextmsg: メッセージ表示がブロックされています（mpuMessageBlocking=true）。スキップします");
    return;
  }

  // 對話模式中不執行自動對話
  if (typeof mpuChatModeActive !== "undefined" && mpuChatModeActive) {
    mpuLogger.logL("nextMessageSkippedChatMode", "mpu_nextmsg: 会話モード中のため自動会話をスキップします");
    return;
  }

  // 裝飾物/觸摸對話進行中不執行自動對話
  if (mpuIsInteractionDialogActive()) {
    mpuLogger.logL("nextMessageSkippedInteractionDialog", "mpu_nextmsg: 装飾品またはタッチ会話中のため自動会話をスキップします");
    return;
  }

  if (isAuto && !mpuAutoTalk) {
    mpuLogger.logL("nextMessageAutoTalkDisabledExit", "mpu_nextmsg: 自動会話が無効のため終了します");
    return;
  }

  // 睡眠模式且尚未被喚醒時，跳過自動和啟動觸發（只接受手動觸發）
  if ((isAuto || isStartup) && mpu_isUnawokenSleepMode()) {
    mpuLogger.logF("nextMessageSkippedUnawokenSleepMode", "🌙 睡眠モードでまだ目を覚ましていないため、%s トリガーの会話をスキップし OK ボタンのみ受け付けます", trigger);
    return;
  }

  // 停止當前正在運行的自動對話計時器（如果有的話）
  // 因為我們即將開始一段新對話，需要重新計時
  stopAutoTalk();

  if ((isAuto || isStartup) && mpuAiContextInProgress) {
    mpuLogger.logL("nextMessageSkippedPageAwareInProgress", "mpu_nextmsg: ページ感知 AI が進行中のため、自動/起動会話をスキップします");
    return;
  }

  // 頁面感知即將觸發（3 秒內），避免 startup 的 BOT 對話搶先覆蓋頁面感知
  if (isStartup && mpuIsContextPending()) {
    mpuLogger.logL("nextMessageSkippedScheduledPageAwareStartup", "mpu_nextmsg: ページ感知が予約済みのため、BOT 会話の上書きを避けるため startup をスキップします");
    mpuSetOllamaRequesting(false);
    return;
  }

  if ((isAuto || isStartup) && mpuGreetInProgress) {
    mpuLogger.logL("nextMessageSkippedGreetingInProgress", "mpu_nextmsg: 初回訪問者への挨拶中のため、自動/起動会話をスキップします");
    return;
  }

  if (mpuOllamaReplaceDialogue && mpuOllamaRequesting) {
    if (isAuto) {
      mpuLogger.logL("nextMessageAutoSkippedOllamaBusy", "mpu_nextmsg: Ollama がリクエストを処理中のため、自動トリガーのリクエストをスキップします");
      return;
    }
    if (mpuOllamaRequestQueue.length < 2) {
      mpuLogger.logL("nextMessageQueuedOllamaBusy", "mpu_nextmsg: Ollama がリクエストを処理中のため、このリクエストをキューに追加します");
      mpuOllamaRequestQueue.push(trigger);
    } else {
      mpuLogger.logL("nextMessageSkippedQueueFull", "mpu_nextmsg: キューが満杯のため、このリクエストをスキップします");
    }
    // 注意：這裡不再啟動計時器
    // startup 觸發已被加入佇列，會在佇列處理時自然完成
    // 計時器會在最終的對話完成後由打字完成回調啟動
    return;
  }

  // Only automatic ticks can draw a story, before any normal dialogue or LLM work.
  if (isAuto && window.mpuStoryTalk && window.mpuStoryTalk.tryStart(mpuGetDialogStore())) return;

  // 手動點擊時不再立即重置計時器，改由打字完成後統一啟動

  const isStaleForCharacter = function () {
    return characterGeneration !== window.mpuCharacterGeneration;
  };
  // 不顯示的那一句不會觸發打字完成回呼，自動對話要另外接回來
  const resumeAutoTalkAfterTypewriter = function () {
    if (mpuAutoTalk && !mpuAutoTalkTimer) {
      mpu_waitForTypewriterComplete(function () {
        if (mpuAutoTalk && !mpuAutoTalkTimer && !mpuDidChatTakeOver(chatGeneration)) startAutoTalk();
      });
    }
  };
  // 伺服器已把這句記入 checksum，所以不顯示也要寫入歷史
  const recordForSwitchedCharacter = function (res, out) {
    if (res && res.msg) mpu_recordLlmAutoTalk(res.msg, out);
    mpuLogger.logL("nextMessageLlmResponseSkippedCharacterSwitch", "mpu_nextmsg: 応答待ちの間にキャラクターが切り替わったため、自発会話は履歴にのみ記録します");
    resumeAutoTalkAfterTypewriter();
  };

  // 🌙 睡眠模式喚醒時：讓整個對話框（包括 ZZZ 夢話文字）一起淡出
  if (!isStartup) {
    mpu_hidemsg(600);
  }

  if (mpuOllamaReplaceDialogue) {
    mpuLogger.logL("nextMessageUsingLlm", "mpu_nextmsg: LLM を使用して会話を生成します");

    mpuSetOllamaRequesting(true);
    const curNum = window.mpuInfo?.num || "default_1";
    const curMsgnum =
      parseInt(
        document.getElementById("ukagaka_msgnum")?.innerHTML || "0",
        10,
      ) || 0;

    const formData = new FormData();
    formData.append("cur_num", curNum);
    formData.append("cur_msgnum", curMsgnum);
    // 起動時の第一声だけが管理人の再訪あいさつを受け取れる
    formData.append("trigger", isStartup ? "startup" : isAuto ? "auto" : "manual");

    // 傳送上次訪問時間（用於問候語選擇）
    const lastVisitHours =
      typeof mpu_getHoursSinceLastVisit === "function"
        ? mpu_getHoursSinceLastVisit()
        : -1;
    formData.append("last_visit_hours", lastVisitHours);

    if (mpuLastLLMResponse) {
      formData.append("last_response", mpuLastLLMResponse);
    }

    if (mpuLLMResponseHistory.length > 0) {
      const recentHistory = mpuLLMResponseHistory.slice(-8);
      formData.append("response_history", JSON.stringify(recentHistory));
    }

    // [Fix] 傳送 session_id + history，讓後端記錄 LLM 自發對話的 checksum
    const nextmsgSessionId = typeof mpu_getOrCreateChatSessionId === "function"
      ? mpu_getOrCreateChatSessionId() : "";
    if (nextmsgSessionId) {
      formData.append("session_id", nextmsgSessionId);
    }
    if (typeof mpuChatHistory !== "undefined" && mpuChatHistory.length > 0) {
      formData.append("history", JSON.stringify(mpu_getChatHistoryForRequest()));
    }

    mpuLogger.logF("nextMessageSendingLlmPost", "mpu_nextmsg: LLM POST リクエストを送信します: %s", mpuRestUrl + "nextmsg");

    mpuFetch(mpuRestUrl + "nextmsg", {
      method: "POST",
      body: formData,
      timeout: 60000,
      retries: 1,
      requestId: "mpu_nextmsg_llm",
      cancelPrevious: true,
    })
      .then((res) => {
        mpuLogger.logF("nextMessageLlmResponse", "mpu_nextmsg: LLM 応答 = %s", res);

        if (isStaleForCharacter()) {
          recordForSwitchedCharacter(res, res && res.msg ? res.msg + (mpuGetDialogStore()?.auto_msg || "") : "");
          mpuSetOllamaRequesting(false);
          mpu_processOllamaQueue();
          return;
        }

        // Chat may already have closed, so check its generation before its exit block.
        const autoMsgSuffix = mpuGetDialogStore()?.auto_msg || "";
        if (mpu_recordAutoTalkIfChatTookOver(res, res && res.msg ? res.msg + autoMsgSuffix : "", chatGeneration, nextmsgSessionId)) {
          mpuSetOllamaRequesting(false);
          mpu_processOllamaQueue();
          return;
        }

        if (mpuMessageBlocking || mpuAiContextInProgress) {
          mpuLogger.logL("nextMessageLlmResponseSkippedPageAwareInProgress", "mpu_nextmsg: ページ感知 AI が進行中のため、LLM 応答の表示をスキップします");
          // 不顯示也要釋放請求旗標，否則之後每次自動 tick 都會被當成「忙碌」而略過，
          // 直到重新載入頁面（頁面感知在自動台詞請求進行中開始時即會發生）
          mpuSetOllamaRequesting(false);
          mpu_processOllamaQueue();
          return;
        }

        if (res && res.msg) {
          const out = res.msg + autoMsgSuffix;
          const visualReady = typeof mpuWaitForVisualReady === "function"
            ? mpuWaitForVisualReady()
            : Promise.resolve();

          return visualReady.then(function () {
            if (mpu_recordAutoTalkIfChatTookOver(res, out, chatGeneration, nextmsgSessionId)) return;
            // The response may have arrived before visual initialization. Re-check
            // competing flows after readiness so a later context/greet cannot be overwritten.
            if (mpuMessageBlocking || mpuAiContextInProgress || mpuGreetInProgress) {
              mpuLogger.logL("nextMessageLlmResponseSkippedPageAwareInProgress", "mpu_nextmsg: 視覚初期化の待機中に別の対話が開始されたため、LLM 応答の表示をスキップします");
              return;
            }
            if (isStaleForCharacter()) {
              recordForSwitchedCharacter(res, out);
              return;
            }

            // 觸發角色動畫（手動觸發時強制播放）
            if (
              typeof window.mpuCanvasManager !== "undefined" &&
              window.mpuCanvasManager.isCharacterMode
            ) {
              const forceAnimation = !isAuto && !isStartup;
              const skipBookFlip =
                forceAnimation && window.mpuSkipNextManualBookFlip === true;
              if (skipBookFlip) {
                window.mpuSkipNextManualBookFlip = false;
                window.mpuSkipBookFlipExpireToken = null;
              }

              // 喚醒動畫完成後顯示對話
              const isWakingUp =
                window.mpuCanvasManager.triggerCharacterAnimation(
                  forceAnimation,
                  function () {
                    // 歷史已在下面寫入；動畫期間換了角色就不再顯示
                    if (mpuDidChatTakeOver(chatGeneration) || isStaleForCharacter() || (typeof mpuStoryTalkIsPlaying === "function" && mpuStoryTalkIsPlaying())) return;
                    mpu_cancelTypewriter();
                    jQuery("#ukagaka_msg").html("");
                    mpu_showMsgText();
                    mpuDisplayDialogueEmoji(res.emoji || null);
                    mpu_typewriter(mpu_unescapeHTML(out), "#ukagaka_msg");
                    mpu_showmsg(400);
                  },
                  skipBookFlip
                );

              if (!isWakingUp) {
                mpu_showMsgText();
                mpuDisplayDialogueEmoji(res.emoji || null);
                mpu_typewriter(mpu_unescapeHTML(out), "#ukagaka_msg");
                mpu_showmsg(400);
              }
            } else {
              mpu_showMsgText();
              mpuDisplayDialogueEmoji(res.emoji || null);
              mpu_typewriter(mpu_unescapeHTML(out), "#ukagaka_msg");
              mpu_showmsg(400);
            }

            mpu_recordLlmAutoTalk(res.msg, out);

            if (res.msgnum !== undefined) {
              jQuery("#ukagaka_msgnum").html(res.msgnum);
            }

            // ⚠️ LLM 回應成功後，等待打字效果完成再啟動自動對話計時器
            if (mpuAutoTalk && !mpuAutoTalkTimer) {
              mpuLogger.logL("nextMessageLlmCompleteWaitingForTypewriter", "mpu_nextmsg: LLM 応答が完了しました。タイピング完了後に自動会話タイマーを開始します");
              mpu_waitForTypewriterComplete(function () {
                if (mpuAutoTalk && !mpuAutoTalkTimer && !mpuDidChatTakeOver(chatGeneration)) {
                  mpuLogger.logL("nextMessageTypewriterCompleteStartingAutoTalk", "mpu_nextmsg: タイピングが完了しました。自動会話タイマーを開始します");
                  startAutoTalk();
                }
              });
            }
          }).finally(function () {
            mpuSetOllamaRequesting(false);
            mpu_processOllamaQueue();
          });
        } else {
          mpuLogger.warnL("nextMessageLlmResponseMissingMessage", "mpu_nextmsg: LLM 応答に msg がありません", res);

          // 檢查是否為速率限制錯誤（請求過於頻繁）
          const isRateLimit =
            (res && res.error && (res.error.includes("請求過於頻繁") || res.error.includes("リクエストが多すぎます"))) ||
            (res && res.code === "rest_rate_limit_exceeded");

          if (isRateLimit) {
            const rateLimitMessage =
              typeof mpuL10n !== "undefined" && mpuL10n.apiMagicInsufficient
                ? mpuL10n.apiMagicInsufficient
                : "…ちょっと待って。API魔力が足りない";

            mpuSetLastLLMResponse("");
            mpuResetLLMResponseHistory();

            // 顯示 API 魔力不足提示，暫時阻擋自發對話
            mpu_showMsgText();
            mpu_typewriter(
              `<span style="color: ${mpuAiTextColor};">${rateLimitMessage}</span>`,
              "#ukagaka_msg",
            );
            mpu_showmsg(400);

            mpuAcquireMessageBlock("rate-limit-next-message");
            const waitTime = (mpuAiDisplayDuration || 8) * 1000;

            setTimeout(function () {
              mpuReleaseMessageBlock("rate-limit-next-message");

              // 顯示一條內建對話作為後備，避免角色一直沉默（冷卻期間換了角色就交給新角色）
              mpu_nextmsg_fallback(characterGeneration, 0, chatGeneration);

              // 若原本有自動對話，則在冷卻後恢復
              if (mpuAutoTalk && !mpuAutoTalkTimer && !mpuMessageBlocking && !window.mpuChatModeActive) {
                startAutoTalk();
              }
            }, waitTime);
          } else {
            mpuLogger.warnL("nextMessageLlmMissingMessageUsingFallback", "mpu_nextmsg: LLM 応答に msg がないため、フォールバック会話を使用します");
            mpuSetLastLLMResponse("");
            mpuResetLLMResponseHistory();
            mpu_nextmsg_fallback(characterGeneration, 0, chatGeneration);

            // ⚠️ 即使 fallback，也等待打字完成再啟動自動對話
            if (mpuAutoTalk && !mpuAutoTalkTimer) {
              mpuLogger.logL("nextMessageFallbackCompleteWaitingForTypewriter", "mpu_nextmsg: フォールバックが完了しました。タイピング完了後にタイマーを開始します");
              mpu_waitForTypewriterComplete(function () {
                if (mpuAutoTalk && !mpuAutoTalkTimer && !mpuDidChatTakeOver(chatGeneration)) {
                  startAutoTalk();
                }
              });
            }
          }
        }

        mpuSetOllamaRequesting(false);
        mpu_processOllamaQueue();
      })
      .catch((error) => {
        mpuSetOllamaRequesting(false);
        mpu_processOllamaQueue();
        if (mpuDidChatTakeOver(chatGeneration)) return;

        // ⚠️ 即使出錯，也等待打字完成再啟動自動對話
        if (mpuAutoTalk && !mpuAutoTalkTimer) {
          mpuLogger.logL("nextMessageErrorWaitingForTypewriter", "mpu_nextmsg: エラーが発生しました。タイピング完了後にタイマーを開始します");
          mpu_waitForTypewriterComplete(function () {
            if (mpuAutoTalk && !mpuAutoTalkTimer && !mpuDidChatTakeOver(chatGeneration)) {
              startAutoTalk();
            }
          });
        }

        if (mpuMessageBlocking || mpuAiContextInProgress) {
          mpuLogger.logL("nextMessageLlmErrorSkippedPageAwareInProgress", "mpu_nextmsg: ページ感知 AI が進行中のため、LLM エラー処理をスキップします");
          return;
        }
        // 錯誤屬於原本的角色：不在新角色身上顯示錯誤或後備台詞
        if (isStaleForCharacter()) return;
        mpuLogger.warn(
          "LLM dialogue generation failed, using fallback:",
          error,
        );

        if (mpuIsDebugMode()) {
          const errorMsg = error.message || "LLM 連接失敗";
          const debugMessage = `<span style="color: #ff4444;">[LLM 錯誤: ${errorMsg}]</span>`;
          mpu_showMsgText();
          mpu_typewriter(debugMessage, "#ukagaka_msg");
          mpu_showmsg(400);
          setTimeout(() => {
            if (mpuDidChatTakeOver(chatGeneration)) return;
            mpuSetLastLLMResponse("");
            mpu_nextmsg_fallback(characterGeneration, 0, chatGeneration);
          }, 2000);
        } else {
          mpuSetLastLLMResponse("");
          mpu_nextmsg_fallback(characterGeneration, 0, chatGeneration);
        }
      })
      .finally(function () {
        if (isStartup) mpu_flushAfterStartup(chatGeneration);
      });
    return;
  }

  const showBuiltInMessage = function () {
    if (mpuDidChatTakeOver(chatGeneration)) return;
    // 淡出期間換了角色：新角色載入對話時會自己說第一句
    if (isStaleForCharacter() || (typeof mpuStoryTalkIsPlaying === "function" && mpuStoryTalkIsPlaying())) {
      resumeAutoTalkAfterTypewriter();
      return;
    }
    const store = mpuGetDialogStore();

    if (!store) {
      mpuLogger.warnL("nextMessageWaitingForDialogLoad", "mpu_nextmsg: 会話がまだ読み込まれていません。読み込み完了を待機します...");
      const retryCount = retry ? retry.count : 0;
      if (retryCount < 3) {
        setTimeout(() => {
          if (!mpuDidChatTakeOver(chatGeneration)) {
            mpu_nextmsg(trigger, { generation: characterGeneration, count: retryCount + 1 });
          }
        }, 1000);
      } else {
        mpu_showMsgText();
        mpu_typewriter((window.mpuL10n && window.mpuL10n.dialogNotLoaded) || "ダイアログがまだ読み込まれていません。お待ちください...", "#ukagaka_msg");
        mpu_showmsg(400);
        mpuLogger.warnL("nextMessageDialogLoadTimeout", "mpu_nextmsg: 会話読み込みがタイムアウトしました。3 回再試行済みです");
      }
      return;
    }

    if (!Array.isArray(store.msg) || store.msg.length === 0) {
      const errorMsg =
        store.msg && store.msg.length === 0
          ? "對話文件為空，請檢查對話文件內容"
          : "訊息列表格式錯誤";
      mpu_typewriter(errorMsg, "#ukagaka_msg");
      mpu_showmsg(400);
      mpuLogger.warnF("nextMessageCannotDisplayDialog", "mpu_nextmsg: 会話を表示できません - store=%1$s、msgArray=%2$s", store ? "exists" : "null", store && Array.isArray(store.msg) ? `length=${store.msg.length}` : "not array");
      return;
    }

    const $msgnum = jQuery("#ukagaka_msgnum");
    let msgNum = parseInt($msgnum.html(), 10) || 0;
    msgNum = mpu_selectNextMessage(store, msgNum);

    const recordBuiltInHistory = function (text) {
      if (!text || !Array.isArray(window.mpuChatHistory)) return;
      window.mpuChatHistory.push({ role: "user", content: "（独り言）", type: "synthetic", timestamp: Date.now() });
      window.mpuChatHistory.push({ role: "assistant", content: text, type: "auto_talk", timestamp: Date.now() });
      if (typeof mpu_saveChatHistory === "function") mpu_saveChatHistory();
    };

    // 觸發角色動畫（手動觸發時強制播放）
    if (
      typeof window.mpuCanvasManager !== "undefined" &&
      window.mpuCanvasManager.isFrierenMode
    ) {
      // 喚醒動畫完成後顯示對話
      const skipBookFlip =
        isManual && window.mpuSkipNextManualBookFlip === true;
      if (skipBookFlip) {
        window.mpuSkipNextManualBookFlip = false;
        window.mpuSkipBookFlipExpireToken = null;
      }

      const isWakingUp = window.mpuCanvasManager.triggerCharacterAnimation(
        isManual,
        function () {
          if (mpuDidChatTakeOver(chatGeneration)) return;
          if (isStaleForCharacter() || (typeof mpuStoryTalkIsPlaying === "function" && mpuStoryTalkIsPlaying())) {
            resumeAutoTalkAfterTypewriter();
            return;
          }
          mpu_cancelTypewriter();
          jQuery("#ukagaka_msg").html("");
          mpu_showMsgText();
          recordBuiltInHistory(mpuDisplayBuiltInMessage(store, msgNum));
          $msgnum.html(msgNum);
          mpu_showmsg(400);
        },
        skipBookFlip
      );

      if (!isWakingUp) {
        mpu_showMsgText();
        recordBuiltInHistory(mpuDisplayBuiltInMessage(store, msgNum));
        $msgnum.html(msgNum);
        mpu_showmsg(400);
      }
    } else {
      mpu_showMsgText();
      recordBuiltInHistory(mpuDisplayBuiltInMessage(store, msgNum));
      $msgnum.html(msgNum);
      mpu_showmsg(400);
    }

    // ⚠️ 傳統對話流程：等待打字完成後重啟自動對話計時器
    if (mpuAutoTalk && !mpuAutoTalkTimer) {
      mpuLogger.logL("nextMessageTraditionalDialogWaitingForTypewriter", "mpu_nextmsg: 通常会話です。タイピング完了後にタイマーを開始します");
      mpu_waitForTypewriterComplete(function () {
        if (mpuAutoTalk && !mpuAutoTalkTimer && !mpuDidChatTakeOver(chatGeneration)) {
          startAutoTalk();
        }
      });
    }
  };

  // 上一句以 mpu_hidemsg(600) 淡出，只等 400ms 就換字的話，舊對話框還看得見時
  // 文字就被清空、開始打新的一句，看起來像閃一下。等淡出真正結束再換。
  setTimeout(function () {
    jQuery("#ukagaka_msgbox").promise().done(showBuiltInMessage);
  }, 400);
}

/**
 * 顯示一句內建台詞作為 LLM 失敗時的後備
 * @param {number} expectedGeneration - 請求送出時的角色切換次數。延遲期間換了角色就不顯示。
 * @param {number} retryCount - 這次後備已等對話載入重試了幾次。每次呼叫各自計數，
 *     過期而中途放棄的後備不會留下計數，影響之後的後備。
 * @param {number} chatGeneration - 原請求的聊天世代。
 */
function mpu_nextmsg_fallback(expectedGeneration = window.mpuCharacterGeneration, retryCount = 0, chatGeneration = window.mpuChatGeneration) {
  setTimeout(function () {
    if (expectedGeneration !== window.mpuCharacterGeneration) {
      mpuLogger.logL("nextMessageFallbackSkippedCharacterSwitch", "mpu_nextmsg_fallback: 待機中にキャラクターが切り替わったため、フォールバック会話を表示しません");
      return;
    }
    if (mpuDidChatTakeOver(chatGeneration)) {
      mpuLogger.logL("nextMessageSkippedChatMode", "mpu_nextmsg: 会話モード中のため自動会話をスキップします");
      return;
    }
    mpu_showMsgText();
    if (mpuMessageBlocking || mpuAiContextInProgress) {
      mpuLogger.logL("nextMessageFallbackSkippedPageAwareInProgress", "mpu_nextmsg_fallback: ページ感知 AI が進行中のため、表示をスキップします");
      return;
    }

    const store = mpuGetDialogStore();

    if (!store) {
      mpuLogger.warnL("nextMessageFallbackWaitingForDialogLoad", "mpu_nextmsg_fallback: 会話がまだ読み込まれていません。読み込み完了を待機します...");
      if (retryCount < 2) {
        setTimeout(() => {
          mpu_nextmsg_fallback(expectedGeneration, retryCount + 1, chatGeneration);
        }, 1500);
      } else {
        mpu_showMsgText();
        mpu_typewriter((window.mpuL10n && window.mpuL10n.dialogNotLoaded) || "ダイアログがまだ読み込まれていません。お待ちください...", "#ukagaka_msg");
        mpu_showmsg(400);
        mpuLogger.warnL("nextMessageFallbackDialogLoadTimeout", "mpu_nextmsg_fallback: 会話読み込みがタイムアウトしました。2 回再試行済みです");
      }
      return;
    }


    if (!Array.isArray(store.msg) || store.msg.length === 0) {
      const errorMsg =
        store.msg && store.msg.length === 0
          ? "對話文件為空，請檢查對話文件內容"
          : "訊息列表格式錯誤";
      mpu_typewriter(errorMsg, "#ukagaka_msg");
      mpu_showmsg(400);
      mpuLogger.warnF("nextMessageFallbackCannotDisplayDialog", "mpu_nextmsg_fallback: フォールバック会話を表示できません - store=%1$s、msgArray=%2$s", store ? "exists" : "null", store && Array.isArray(store.msg) ? `length=${store.msg.length}` : "not array");
      return;
    }

    const $msgnum = jQuery("#ukagaka_msgnum");
    let msgNum = parseInt($msgnum.html(), 10) || 0;
    msgNum = mpu_selectNextMessage(store, msgNum);

    mpu_showMsgText();
    const out = mpuDisplayBuiltInMessage(store, msgNum);

    // 觸發角色動畫
    if (
      typeof window.mpuCanvasManager !== "undefined" &&
      window.mpuCanvasManager.isFrierenMode
    ) {
      window.mpuCanvasManager.triggerCharacterAnimation();
    }

    $msgnum.html(msgNum);
    mpu_showmsg(400);

    // 將 fallback 對話加入歷史，確保互動對話模式有完整脈絡
    if (out && typeof window.mpuChatHistory !== "undefined" && Array.isArray(window.mpuChatHistory)) {
      window.mpuChatHistory.push({ role: "user", content: "（独り言）", type: "synthetic", timestamp: Date.now() });
      window.mpuChatHistory.push({ role: "assistant", content: out, type: "auto_talk", timestamp: Date.now() });
      if (typeof mpu_saveChatHistory === "function") mpu_saveChatHistory();
    }
  }, 400);
}

function mpuChange(num) {
  window.mpuSecretMenu?.close();
  const hasNum = typeof num !== "undefined" && num !== null && num !== "";
  if (window.mpuStoryTalk) window.mpuStoryTalk.cancel(hasNum ? "character-switch" : "menu");

  if (hasNum && typeof window.mpuCanvasManager === "undefined") {
    mpu_handle_error("Canvas 管理器未載入", "mpuChange:canvas_manager_check", {
      showToUser: true,
      userMessage: (window.mpuL10n && window.mpuL10n.animationLoadFailed) || "アニメーションモジュールの読み込みに失敗しました。ページを更新してください。",
    });
    return;
  }

  const formData = new FormData();
  if (hasNum) {
    formData.append("mpu_num", num);
  }
  const url = `${mpuRestUrl}change`;
  const changeToken = hasNum ? ++mpuChangeRequestToken : 0;
  // 被後來的切換取代（請求取消或晚到）的結果，不碰畫面
  const isSupersededChange = function () {
    return hasNum && changeToken !== mpuChangeRequestToken;
  };
  if (hasNum) window.mpuSecretTimer?.setCharacterChanging(true);

  document.body.style.cursor = "wait";

  // 記錄自動對話狀態，以便在窗口關閉後恢復
  const wasAutoTalkRunning = mpuAutoTalkTimer !== null;

  if (!hasNum) {
    // 顯示切換窗口時，停止自動對話計時器
    stopAutoTalk();
  }

  if (!jQuery("#ukagaka_msgbox").is(":hidden")) mpu_hidemsg(200);

  mpuFetch(url, {
    method: "POST",
    body: formData,
    cancelPrevious: true,
    // 切換角色共用一個 ID：新的切換會取消還沒回來的舊切換
    requestId: hasNum ? "mpu_change_switch" : "mpu_change_menu",
    timeout: 15000,
    retries: 1,
  })
    .then((res) => {
      if (isSupersededChange()) return;
      if (!hasNum) {
        if (!res || typeof res !== "object")
          throw new Error("Invalid change-list response.");
        const $msg = jQuery("#ukagaka_msg").empty();
        if (res.items && res.items.length > 0) {
          const $wrap = jQuery("<div>").addClass("ukagaka-list");
          $wrap.append(document.createTextNode((res.heading || "") + "："));
          $wrap.append(jQuery("<br>"));
          res.items.forEach(function (item) {
            const $row = jQuery("<div>").css({ padding: "3px 0", paddingLeft: "10px" });
            const $link = jQuery("<a>")
              .text(item.name)
              .css("cursor", "pointer")
              .on("click", function () { mpuChange(item.key); });
            $row.append($link);
            $wrap.append($row);
          });
          $msg.append($wrap);
        } else {
          $msg.text(res.empty_message || "");
        }
        mpu_showmsg(300);
        jQuery("#ukagaka").stop(true, true).fadeIn(200);
        document.body.style.cursor = "auto";
        return;
      }

      if (typeof res !== "object") throw new Error("Expected JSON, got HTML.");
      const payload = res || {};
      window.mpuSecretMenu?.close();
      window.mpuCharacterGeneration += 1;
      window.mpuSecretTimer?.updateReading();
      const previousStore = mpuGetDialogStore();
      if (previousStore) {
        previousStore.stories = null;
        delete previousStore.storiesGeneration;
      }
      const $canvas = jQuery("#cur_ukagaka");
      const $wrap = jQuery("#ukagaka");

      if (payload.num) {
        jQuery("#ukagaka_num").html(payload.num);
        if (window.mpuInfo) window.mpuInfo.num = payload.num;
      }
      if (typeof window.invalidateEmojiConfig === "function") {
        window.invalidateEmojiConfig();
      }
      if (window.mpuEmojiManager && typeof window.mpuEmojiManager.cleanup === "function") {
        window.mpuEmojiManager.cleanup();
      }

      if (
        payload.shell_info &&
        typeof window.mpuCanvasManager !== "undefined"
      ) {
        const $imgWrapper = jQuery("#ukagaka_img");
        $imgWrapper.fadeOut(120, function () {
          window.mpuCanvasManager.init(
            payload.shell_info,
            payload.name || "",
            payload.num || null,
          );
          $imgWrapper.fadeIn(180);
        });
      } else if (payload.shell) {
        if (typeof window.mpuCanvasManager !== "undefined") {
          const $imgWrapper = jQuery("#ukagaka_img");
          $imgWrapper.fadeOut(120, function () {
            window.mpuCanvasManager.init(
              {
                type: "single",
                url: payload.shell,
                images: [],
              },
              payload.name || "",
              payload.num || null,
            );
            $imgWrapper.fadeIn(180);
          });
        } else {
          mpuLogger.warnL("changeCanvasManagerMissingAfterAjax", "mpuChange: Ajax 成功後に Canvas マネージャーが存在しないことが判明しました。これは想定外です");
          mpu_handle_error(
            "Canvas 管理器未載入",
            "mpuChange:canvas_manager_fallback",
            {
              showToUser: true,
              userMessage: (window.mpuL10n && window.mpuL10n.animationLoadFailed) || "アニメーションモジュールの読み込みに失敗しました。ページを更新してください。",
            },
          );
        }
      }

      if (payload.msg)
        mpu_typewriter(mpu_unescapeHTML(payload.msg), "#ukagaka_msg");
      if (payload.name && $canvas.length) {
        $canvas.attr({ "data-alt": payload.name, title: payload.name });
      }
      if (payload.num) {
        // 名牌只顯示名字；空字串時 CSS :empty 會隱藏它
        jQuery("#ukagaka_msgbox .mpu-dialog-name").text(payload.name || "");
      }

      const msgListElem = document.getElementById("ukagaka_msglist");
      const useExternalDialog =
        payload.dialog_filename &&
        msgListElem &&
        msgListElem.getAttribute("data-load-external") === "true";

      if (useExternalDialog) {
        const currentFile = msgListElem.getAttribute("data-file") || "";
        const ext = currentFile.split(".").pop() || "json";
        const pure = `${payload.dialog_filename}.${ext}`;

        msgListElem.setAttribute("data-file", `dialogs/${pure}`);
        loadExternalDialog(pure);
      } else if (payload.msglist) {
        try {
          mpuSetDialogStore(
            typeof payload.msglist === "string"
              ? JSON.parse(payload.msglist)
              : payload.msglist
          );
        } catch (e) {
          mpu_handle_error(e, "mpuChange:parse_msglist");
          mpuSetDialogStore(null);
        }
      }

      $wrap.stop(true, true).fadeIn(200);
      mpu_showmsg(300);

      // 如果是從選單切換（有帶參數），則立即隱藏訊息框（不使用動畫）
      if (hasNum) {
        mpu_hidemsg(0);
      }

      // 恢復自動對話計時器（如果原本是開啟的）
      if (wasAutoTalkRunning && mpuAutoTalk && !useExternalDialog) {
        startAutoTalk();
      }
      document.body.style.cursor = "auto";
    })
    .catch((error) => {
      if (isSupersededChange()) return;
      mpu_handle_error(error, "mpuChange", {
        showToUser: true,
        userMessage:
          mpuIsDebugMode()
            ? `読み込みに失敗しました: ${error.message}`
            : ((window.mpuL10n && window.mpuL10n.loadingFailed) || "読み込みに失敗しました。後でもう一度お試しください。"),
      });
      jQuery("#ukagaka").stop(true, true).fadeIn(200);
      mpu_showmsg(200);
      document.body.style.cursor = "auto";
    })
    .finally(() => {
      if (hasNum && !isSupersededChange()) window.mpuSecretTimer?.setCharacterChanging(false);
    });
}

jQuery(function () {
  mpuInitObservationTracking();
});

// ========== ukagaka-story-talk.js ==========
/**
 * Handwritten story player. The existing Auto Talk scheduler owns all ticks;
 * this player never schedules normal dialogue or makes LLM requests.
 */
function mpuStoryBagKey(restUrl, personality) {
    const url = new URL(restUrl);
    url.hostname = url.hostname.toLowerCase();
    const site = url.href.replace(/\/+$/, "");
    let hash = 2166136261;
    for (let i = 0; i < site.length; i++) {
        hash = Math.imul(hash ^ site.charCodeAt(i), 16777619);
    }
    return `mpu_story_bag_v1_${(hash >>> 0).toString(16).padStart(8, "0")}_${personality}`;
}

function mpuCreateStoryTalk(overrides = {}) {
    const env = Object.assign({
        now: () => Date.now(),
        rng: () => Math.random(),
        storage: () => window.localStorage,
        restUrl: () => mpuRestUrl,
        generation: () => window.mpuCharacterGeneration,
        canStart: () => !document.hidden && mpuAutoTalk && !window.mpuChatModeActive && !window.mpuMenuModeActive
            && !window.mpuSecretTimer?.isQuiet()
            && !mpuMessageBlocking && !mpuAiContextInProgress && !mpuGreetInProgress
            && !mpuOllamaRequesting && !mpuIsInteractionDialogActive()
            && !mpu_isUnawokenSleepMode() && !mpuIsContextPending()
            && !jQuery("#ukagaka").is(":hidden")
            && !(window.mpuRobotHideRequested && jQuery("#ukagaka").is(":animated")),
        canContinue: () => !document.hidden && mpuAutoTalk && !window.mpuChatModeActive,
        canPlayManual: () => !document.hidden && window.mpuMenuModeActive && !window.mpuChatModeActive
            && !mpu_isUnawokenSleepMode() && !jQuery("#ukagaka").is(":hidden"),
        acquire: () => mpuAcquireMessageBlock("story-talk"),
        release: () => mpuReleaseMessageBlock("story-talk"),
        ownsBlock: () => mpuHasMessageBlock("story-talk"),
        runId: () => mpuGetTypewriterRunId(),
        speed: () => mpuTypewriterSpeed,
        // Story text is validated to contain no <, > or &, so wrapping it is safe.
        // The span only colors the bubble; history keeps the plain text.
        typewrite: (text, options) => mpu_typewriter(`<span class="mpu-story-line">${text}</span>`, "#ukagaka_msg", null, options),
        cancelTypewriter: () => mpu_cancelTypewriter(),
        emoji: (emoji) => mpuDisplayDialogueEmoji(emoji),
        show: () => mpu_showmsg(400),
        showText: () => mpu_showMsgText(),
        hide: () => mpu_hidemsg(600),
        afterFade: (callback) => jQuery("#ukagaka_msgbox").promise().done(callback),
        appendHistory: (text, timestamp) => {
            if (!Array.isArray(window.mpuChatHistory)) return;
            window.mpuChatHistory.push(
                { role: "user", content: "（独り言）", type: "synthetic", timestamp },
                { role: "assistant", content: text, type: "auto_talk", timestamp }
            );
            mpu_saveChatHistory();
        },
        setTimeout: (callback, ms) => setTimeout(callback, ms),
        clearTimeout: (timer) => clearTimeout(timer),
        reportError: (error) => {
            if (typeof mpu_handle_error === "function") mpu_handle_error(error, "Story Talk", { showToUser: false });
        },
    }, overrides);
    const memory = new Map();
    const memoryOnly = new Set();
    let current = null;

    function readBag(key) {
        if (memoryOnly.has(key)) return memory.get(key) || emptyBag();
        let saved;
        try {
            saved = env.storage().getItem(key);
        } catch (_) {
            // Access failures stay in memory for this page; a later successful
            // read of stale storage must not undo the in-memory progress.
            memoryOnly.add(key);
            return memory.get(key) || emptyBag();
        }
        try {
            const raw = JSON.parse(saved);
            if (!raw || raw.v !== 1 || !Array.isArray(raw.drawn)
                || raw.drawn.some((id) => typeof id !== "string")
                || !(raw.lastDrawn === null || typeof raw.lastDrawn === "string")
                || !Number.isSafeInteger(raw.cooldownUntil) || raw.cooldownUntil < 0) return emptyBag();
            memory.set(key, raw);
            return raw;
        } catch (_) {
            // Corrupt data is not a storage access failure. The next draw can
            // overwrite it with a valid bag and a persistent cooldown.
            return emptyBag();
        }
    }

    function emptyBag() {
        return { v: 1, drawn: [], lastDrawn: null, cooldownUntil: 0 };
    }

    function writeBag(key, bag) {
        memory.set(key, bag);
        if (memoryOnly.has(key)) return;
        try {
            env.storage().setItem(key, JSON.stringify(bag));
        } catch (_) {
            memoryOnly.add(key);
        }
    }

    function validCatalog(data) {
        if (!data || typeof data.personality !== "string" || !/^[a-zA-Z0-9_-]+$/.test(data.personality)
            || !data.config || !data.config.step_pause || !Array.isArray(data.stories) || !data.stories.length) return false;
        const c = data.config;
        const p = c.step_pause;
        return Number.isFinite(c.start_chance) && c.start_chance >= 0 && c.start_chance <= 1
            && Number.isFinite(c.cooldown_minutes) && c.cooldown_minutes >= 0 && c.cooldown_minutes <= 1440
            && Object.values(p).every((v) => Number.isInteger(v) && v >= 0 && v <= 10000)
            && ["base_ms", "per_char_ms", "min_ms", "max_ms"].every((key) => Number.isInteger(p[key]))
            && p.min_ms <= p.max_ms
            && new Set(data.stories.map((s) => s && s.id)).size === data.stories.length
            && data.stories.every((s) => s && /^[a-z][a-z0-9_-]{0,63}$/.test(s.id)
                && Array.isArray(s.steps) && s.steps.length >= 2 && s.steps.length <= 5
                && s.steps.every((step) => step && typeof step.text === "string" && step.text.trim()
                    && Array.from(step.text).length <= 120 && !/[<>&]/.test(step.text)
                    && (step.emoji === null || /^[a-zA-Z0-9_-]+\.png$/.test(step.emoji))
                    && (step.pause_ms === undefined || step.pause_ms === null
                        || (Number.isInteger(step.pause_ms) && step.pause_ms >= 0 && step.pause_ms <= 10000))));
    }

    // A step's own pause_ms wins over the length-based pause (e.g. a beat for a reaction).
    function pause(step, config) {
        if (Number.isInteger(step.pause_ms)) return step.pause_ms;
        const p = config.step_pause;
        return Math.min(p.max_ms, Math.max(p.min_ms, p.base_ms + p.per_char_ms * Array.from(step.text).length));
    }

    function schedule(session, callback, ms) {
        const timer = env.setTimeout(() => {
            session.timers.delete(timer);
            if (session !== current || session.finished) return;
            try { callback(); } catch (error) { failSession(session, error); }
        }, ms);
        session.timers.add(timer);
        return timer;
    }

    function finish(session, outcome) {
        if (session !== current || session.finished) return;
        session.finished = true;
        for (const timer of session.timers) env.clearTimeout(timer);
        session.timers.clear();
        current = null;
        // Release first; even a storage exception must never leave a message lock.
        env.release();
        if (session.manual) {
            session.onFinish?.(outcome);
            return;
        }
        const bag = readBag(session.bagKey);
        bag.cooldownUntil = Math.floor(env.now() + session.config.cooldown_minutes * 60000);
        writeBag(session.bagKey, bag);
    }

    function cancelSession(session, reason = "cancelled") {
        if (session !== current || session.finished) return;
        try {
            if (session.runId !== null && session.runId === env.runId()
                && !session.completedSteps.has(session.step)) env.cancelTypewriter();
        } finally { finish(session, reason); }
    }

    function failSession(session, error) {
        try { cancelSession(session); } finally {
            // Use the existing error path, without a new visible message or log key.
            try { env.reportError(error); } catch (_) { /* Logging must not break recovery. */ }
        }
    }

    function alive(session) {
        if (session !== current || session.finished) return false;
        const canContinue = session.manual ? env.canPlayManual() : env.canContinue();
        if (session.generation !== env.generation() || !canContinue || !env.ownsBlock()
            || (session.runId !== null && session.runId !== env.runId())) {
            cancelSession(session);
            return false;
        }
        return true;
    }

    function stepDone(session, index) {
        if (session !== current || session.finished || session.completedSteps.has(index) || !alive(session)) return;
        session.completedSteps.add(index);
        env.clearTimeout(session.watchdog);
        session.timers.delete(session.watchdog);
        if (!session.manual) env.appendHistory(session.story.steps[index].text, env.now());
        schedule(session, () => {
            if (!alive(session)) return;
            if (index + 1 < session.story.steps.length) playStep(session, index + 1);
            else finish(session, "completed");
        }, pause(session.story.steps[index], session.config));
    }

    function playStep(session, index) {
        if (!alive(session)) return;
        session.step = index;
        const step = session.story.steps[index];
        env.showText();
        env.emoji(step.emoji);
        session.runId = env.typewrite(step.text, {
            skipCharacterAnimation: index > 0,
            onComplete: () => {
                try { stepDone(session, index); } catch (error) { failSession(session, error); }
            },
        });
        const runId = session.runId;
        session.watchdog = schedule(session, () => {
            if (session.step === index && session.runId === runId && !session.completedSteps.has(index)) cancelSession(session);
        }, step.text.length * session.speed + 10000);
        if (index === 0 && !session.manual) env.show();
    }

    function tryStart(store) {
        if (current || !store || store.storiesGeneration !== env.generation() || !env.canStart()
            || !validCatalog(store.stories)) return false;
        const data = store.stories;
        let key;
        try { key = mpuStoryBagKey(env.restUrl(), data.personality); } catch (_) { return false; }
        const bag = readBag(key);
        const ids = data.stories.map((story) => story.id);
        bag.drawn = [...new Set(bag.drawn.filter((id) => ids.includes(id)))];
        if (env.now() < bag.cooldownUntil || env.rng() >= data.config.start_chance) return false;
        let available = data.stories.filter((story) => !bag.drawn.includes(story.id));
        if (!available.length) {
            bag.drawn = [];
            available = data.stories.filter((story) => ids.length === 1 || story.id !== bag.lastDrawn);
        }
        const selected = available[Math.floor(env.rng() * available.length)];
        bag.drawn.push(selected.id);
        bag.lastDrawn = selected.id;
        bag.cooldownUntil = Math.floor(env.now() + data.config.cooldown_minutes * 60000);
        writeBag(key, bag);
        return start({ story: selected, config: data.config, bagKey: key, manual: false });
    }

    function playById(store, storyId, { onFinish } = {}) {
        if (current || !store || store.storiesGeneration !== env.generation() || !env.canPlayManual()
            || !validCatalog(store.stories)) return false;
        const story = store.stories.stories.find((entry) => entry.id === storyId);
        if (!story) return false;
        return start({ story, config: store.stories.config, manual: true, onFinish });
    }

    function start({ story, config, bagKey, manual, onFinish }) {
        const session = {
            story: JSON.parse(JSON.stringify(story)),
            config: JSON.parse(JSON.stringify(config)),
            manual, onFinish,
            bagKey, generation: env.generation(), step: 0, runId: null,
            finished: false, completedSteps: new Set(), timers: new Set(),
            watchdog: null, speed: env.speed(),
        };
        current = session;
        try {
            env.acquire();
            const budget = 1000 + session.story.steps.reduce((sum, step) =>
                sum + step.text.length * session.speed + 10000 + pause(step, session.config), 0);
            schedule(session, () => cancelSession(session), budget);
            if (manual) {
                playStep(session, 0);
            } else {
                env.hide();
                schedule(session, () => env.afterFade(() => {
                    if (!alive(session)) return;
                    try { playStep(session, 0); } catch (error) { failSession(session, error); }
                }), 400);
            }
        } catch (error) { failSession(session, error); }
        return true;
    }

    return {
        tryStart,
        playById,
        isPlaying: () => current !== null,
        cancel: (reason) => { if (current) cancelSession(current, reason); },
        getStateForDebug: () => current ? {
            storyId: current.story.id, step: current.step, generation: current.generation,
            bagKey: current.bagKey, completedSteps: [...current.completedSteps],
        } : null,
    };
}

// Lazy initialization keeps module evaluation independent of later modules.
// features calls this on DOM ready, after mpuSpaEvents has been initialized.
function mpuInitStoryTalk() {
    if (window.mpuStoryTalk) return;
    window.mpuStoryTalk = mpuCreateStoryTalk();
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) window.mpuStoryTalk.cancel("hidden");
    });
    (window.mpuSpaEvents || []).forEach((eventName) => {
        document.addEventListener(eventName, () => window.mpuStoryTalk.cancel("spa"));
    });
}

function mpuStoryTalkIsPlaying() {
    return !!window.mpuStoryTalk && window.mpuStoryTalk.isPlaying();
}

// ========== ukagaka-secret-timer.js ==========
/** One quiet activity per tab. Tea survives a reload; the reading timers end with the page. */
window.mpuSecretTimer = (() => {
  const durations = Object.freeze({ tea: 3 * 60 * 1000, break: 15 * 60 * 1000, focus: 30 * 60 * 1000 });
  const isReading = (kind) => kind === "break" || kind === "focus";
  const flipDelay = () => 15000 + Math.floor(Math.random() * 5001);
  // A shell with a read sequence (the winter Frieren) sways her head now and then while idle.
  const swayDelay = () => 60000 + Math.floor(Math.random() * 120001);
  let storageKey, onUpdate, reducedMotion;
  let active = null, teaCompleted = false, temporary = false;
  let refreshTimer = null, readingTimer = null, readingGeneration = null, readingMode = null, readingTurn = 0;
  let characterChanging = false;

  function isQuiet() {
    return active !== null;
  }

  function getState() {
    if (active) return { kind: active.kind, seconds: Math.max(0, Math.ceil((active.endAt - Date.now()) / 1000)), temporary };
    return teaCompleted ? { kind: "tea", seconds: 0, completed: true, temporary } : null;
  }

  function clockText(seconds) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }

  function writeStorage() {
    if (temporary) return;
    try {
      // Only tea is resumed after a reload; a forgotten reading timer must not keep a new page quiet.
      if (active?.kind === "tea") sessionStorage.setItem(storageKey, JSON.stringify(active));
      else sessionStorage.removeItem(storageKey);
    } catch (_) { temporary = true; }
  }

  function restore() {
    let saved;
    try { saved = sessionStorage.getItem(storageKey); }
    catch (_) { temporary = true; return; }
    if (saved === null) return;
    let data;
    try { data = JSON.parse(saved); } catch (_) { /* Malformed storage is removed below. */ }
    const now = Date.now();
    if (data?.v === 1 && data.kind === "tea"
        && Number.isSafeInteger(data.startedAt) && Number.isSafeInteger(data.endAt)
        && data.startedAt >= 0 && data.startedAt <= now
        && data.endAt - data.startedAt === durations.tea) {
      if (data.endAt > now) {
        active = data;
        return;
      }
      teaCompleted = true;
    }
    writeStorage();
  }

  function characterVisible() {
    const ghost = document.getElementById("ukagaka");
    return !document.hidden && !window.mpuRobotHideRequested && ghost && jQuery(ghost).is(":visible");
  }

  function dialogueIdle() {
    return !window.mpuChatModeActive && !window.mpuChatRequesting && !window.mpuMenuModeActive
      && !window.mpuWakeRequestPromise && !mpuMessageBlocking && !mpuOllamaRequesting
      && !mpuAiContextInProgress && !mpuGreetInProgress && !mpuIsContextPending()
      && !mpuIsAfterStartupHandoff() && !mpuIsInteractionDialogActive()
      && !window.mpuStoryTalk?.isPlaying() && mpuTypewriterTimer === null;
  }

  function canPlay(sequence) {
    const frieren = window.mpuFrierenManager;
    return dialogueIdle() && !mpu_isUnawokenSleepMode()
      && window.mpuCanvasManager?.isCharacterMode && frieren?.isFrierenMode
      && frieren.isFrierenSequenceReady?.(sequence);
  }

  function updateTeaBubble() {
    const bubble = document.getElementById("ukagaka_think");
    if (!bubble) return;
    const ownsBubble = bubble.dataset.mpuThinkSource === "timer";
    const image = document.getElementById("ukagaka_img");
    if (active?.kind !== "tea" || active.endAt <= Date.now() || characterChanging
        || !characterVisible() || !dialogueIdle()
        || (image && (jQuery(image).is(":animated") || getComputedStyle(image).visibility === "hidden"))) {
      if (ownsBubble) mpuHideThinkBubble({ source: "timer" });
      return;
    }
    // Another owner can replace a timer immediately. Only claim an empty bubble.
    if (!bubble.hidden && !ownsBubble) return;
    const caption = window.mpuL10n?.secretMenu?.teaSteeping || "紅茶…";
    const text = `${caption} ${clockText(getState().seconds)}`;
    if (bubble.hidden || bubble.textContent !== text) mpuShowThinkBubble(text, { source: "timer", context: "tea" });
  }

  function setCharacterChanging(changing) {
    characterChanging = changing;
    updateReading();
    updateTeaBubble();
  }

  function stopReading() {
    clearTimeout(readingTimer);
    readingTimer = null;
    readingMode = null;
  }

  // Reading timers turn pages, every other turn a head sway when the shell has one.
  // Outside them, such a shell sways now and then on its own schedule.
  function updateReading() {
    if (readingGeneration !== window.mpuCharacterGeneration) {
      stopReading();
      readingGeneration = window.mpuCharacterGeneration;
    }
    const mode = isReading(active?.kind) ? "reading" : window.mpuFrierenManager?.frierenSequences?.read ? "sway" : null;
    if (!mode || characterChanging || reducedMotion?.matches || !characterVisible()) {
      stopReading();
      return;
    }
    if (readingTimer !== null && readingMode === mode) return;
    stopReading();
    readingMode = mode;
    readingTimer = setTimeout(() => {
      readingTimer = null;
      if (readingGeneration === window.mpuCharacterGeneration && characterVisible()) {
        const frieren = window.mpuFrierenManager;
        if (mode === "sway") {
          if (canPlay("read")) frieren.playFrierenReadAnimation();
        } else if (readingTurn % 2 === 1 && canPlay("read") && frieren.playFrierenReadAnimation?.()) {
          readingTurn++;
        } else if (canPlay("book_flip")) {
          frieren.playFrierenBookFlipAnimation();
          readingTurn++;
        }
      }
      updateReading();
    }, mode === "sway" ? swayDelay() : flipDelay());
  }

  function resumeAutoTalk() {
    if (!document.hidden && mpuAutoTalk && !window.mpuMenuModeActive && !mpuMessageBlocking
        && !mpuGreetInProgress && !mpuAiContextInProgress && mpuAutoTalkTimer === null) {
      startAutoTalk({ keepBubbleHidden: true });
    }
  }

  function announceCompletion(kind) {
    const box = document.getElementById("ukagaka_msgbox");
    if (!mpuAutoTalk || !document.hasFocus() || !characterVisible() || !dialogueIdle()
        || characterChanging || mpu_isUnawokenSleepMode() || document.getElementById("ukagaka_think")?.hidden === false
        || !box || getComputedStyle(box).visibility !== "visible"
        || jQuery(box).is(":animated") || box.dataset.mpuStreamState) return false;

    const strings = window.mpuL10n?.secretMenu;
    const line = kind === "tea" ? strings?.teaReady || "紅茶が入ったよ。"
      : kind === "break" ? strings?.breakReady || "そろそろ続きにしようか。"
        : strings?.restReady || "そろそろ一休みしようか。";
    mpuAcquireMessageBlock("grimoire-timer");
    stopAutoTalk();
    try {
      mpu_showMsgText();
      mpu_showmsg(0);
      mpu_typewriter(line, "#ukagaka_msg", null, { skipCharacterAnimation: true });
    } finally {
      mpu_waitForTypewriterComplete(() => {
        mpuReleaseMessageBlock("grimoire-timer");
        resumeAutoTalk();
      });
    }
    return true;
  }

  function refresh(allowSpeech = true) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
    if (active) {
      const remaining = active.endAt - Date.now();
      if (remaining <= 0) {
        const finishedKind = active.kind;
        teaCompleted = finishedKind === "tea";
        active = null;
        writeStorage();
        updateReading();
        updateTeaBubble();
        onUpdate?.();
        if (!(allowSpeech && announceCompletion(finishedKind))) resumeAutoTalk();
        return;
      }
      const delay = document.hidden ? remaining : (remaining % 1000 || 1000);
      refreshTimer = setTimeout(refresh, delay);
    }
    updateReading();
    updateTeaBubble();
    onUpdate?.();
  }

  function start(kind) {
    if (!Object.hasOwn(durations, kind)) return;
    const startedAt = Date.now();
    active = { v: 1, kind, startedAt, endAt: startedAt + durations[kind] };
    teaCompleted = false;
    readingTurn = 0;
    stopReading();
    stopAutoTalk();
    window.mpuStoryTalk?.cancel("quiet-mode");
    writeStorage();
    refresh(false);
  }

  function cancel() {
    const wasQuiet = isQuiet();
    active = null;
    teaCompleted = false;
    writeStorage();
    refresh(false);
    if (wasQuiet) resumeAutoTalk();
  }

  function init(siteHash, update) {
    onUpdate = update;
    if (!storageKey) {
      storageKey = `mpu_secret_grimoire_timer_v1_${siteHash}`;
      restore();
      reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
      reducedMotion.addEventListener("change", updateReading);
      document.addEventListener("visibilitychange", () => refresh(false));
    }
    refresh(false);
  }

  return { durations, init, start, cancel, isQuiet, getState, updateReading, updateTeaBubble, setCharacterChanging };
})();

// ========== ukagaka-secret-dungeon.js ==========
/** Secret Grimoire Dungeon Exploration engine and bubble UI (Phase 4A). */
(function (rootScope) {
  "use strict";

  const ELITE_SALT = 0x7E4B2D91;

  function createMulberry32(seed) {
    let state = seed >>> 0;
    return function nextUint32() {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), (state | 1) >>> 0) >>> 0;
      const u = Math.imul(t ^ (t >>> 7), (t | 61) >>> 0) >>> 0;
      t = (((t + u) >>> 0) ^ t) >>> 0;
      return (t ^ (t >>> 14)) >>> 0;
    };
  }

  function weightedPick(items, rng) {
    let total = 0;
    for (const item of items) total += item.weight | 0;
    if (total <= 0) return null;
    const roll = rng() % total;
    let cursor = 0;
    for (const item of items) {
      cursor += item.weight | 0;
      if (roll < cursor) return item;
    }
    return items[items.length - 1];
  }

  function rollRange(range, roll) {
    const min = range[0] | 0;
    const max = range[1] | 0;
    const span = max - min + 1;
    return span <= 1 ? min : min + (roll % span);
  }

  function computeLevel(exp) {
    let remaining = Math.max(0, exp | 0);
    let level = 1;
    while (remaining >= 100 * level) {
      remaining -= 100 * level;
      level += 1;
    }
    return { level, exp_into_level: remaining, exp_for_next: 100 * level };
  }

  function visibleChoices(choices, ownedSpells) {
    const replaced = new Set();
    for (const choice of choices) {
      if (choice.requires_spell && choice.replaces_choice && ownedSpells.has(choice.requires_spell)) {
        replaced.add(choice.replaces_choice);
      }
    }
    return choices.filter((choice) => {
      if (choice.requires_spell && !ownedSpells.has(choice.requires_spell)) return false;
      if (replaced.has(choice.id)) return false;
      return true;
    });
  }

  function indexEncounters(catalog) {
    const map = new Map();
    for (const enc of catalog.encounters || []) map.set(enc.id, enc);
    return map;
  }

  function indexElites(catalog) {
    const map = new Map();
    for (const enemy of catalog.elite_enemies || []) map.set(enemy.id, enemy);
    return map;
  }

  function generatePlan(catalog, regionId, seed, runContext = null) {
    const region = (catalog.regions || []).find((candidate) => candidate.id === regionId && candidate.ready);
    if (!region) return null;
    const quizAnswer = runContext && (runContext.quiz_answer === "opt_a" || runContext.quiz_answer === "opt_b")
      ? runContext.quiz_answer
      : null;
    const quizAvailable = quizAnswer !== null;
    const completedLandmarks = new Set(
      Array.isArray(runContext?.completed_landmarks) ? runContext.completed_landmarks : [],
    );
    const rng = createMulberry32(seed);
    const chestsForFloor = (floor) => catalog.encounters.filter(
      (enc) => enc.type === "chest" && enc.min_floor <= floor && enc.max_floor >= floor,
    );
    const encountersForFloor = (floor, usedIds) => catalog.encounters.filter(
      (enc) => !usedIds.has(enc.id) && enc.min_floor <= floor && enc.max_floor >= floor,
    );

    // Step 1: Take the first 3 allow_encounter: true nodes and reserve a guaranteed chest.
    const encounterNodes = region.path.filter((node) => node.allow_encounter);
    const candidates = encounterNodes.slice(0, 3).filter((node) => chestsForFloor(node.floor).length > 0);
    let guaranteedNodeId = null;
    let reservedChest = null;
    const usedIds = new Set();

    if (candidates.length > 0) {
      const guaranteedNode = candidates[rng() % candidates.length];
      guaranteedNodeId = guaranteedNode.id;
      reservedChest = weightedPick(chestsForFloor(guaranteedNode.floor), rng);
      if (reservedChest) usedIds.add(reservedChest.id);
    }

    // Step 2: Walk region.path in original order and attach encounters / chest states.
    const plan = [];
    const eliteSlotIndices = [];
    for (const node of region.path) {
      if (node.fixed_elite) {
        if (node.requires_landmark && !completedLandmarks.has(node.requires_landmark)) continue;
        plan.push({
          node_id: node.id, floor: node.floor, name: node.name, kind: "elite",
          enemy_id: node.fixed_elite, base_kind: null, is_fixed: true,
        });
        continue;
      }
      if (node.landmark) {
        plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "landmark", landmark_id: node.landmark });
        continue;
      }
      if (node.fixed_event) {
        plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "fixed_event", event_id: node.fixed_event });
        continue;
      }
      if (node.quiz_event) {
        if (quizAvailable && catalog.quiz_events?.[node.quiz_event]) {
          plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "quiz", event_id: node.quiz_event });
          continue;
        }
        // Spec §1.5: When site post data is insufficient, fall back to a normal encounter draw.
      } else if (!node.allow_encounter) {
        plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "empty_room" });
        continue;
      }

      let encounter = null;
      if (guaranteedNodeId && node.id === guaranteedNodeId && reservedChest) {
        encounter = reservedChest;
      } else {
        const pool = encountersForFloor(node.floor, usedIds);
        if (pool.length > 0) {
          encounter = weightedPick(pool, rng);
          if (encounter) usedIds.add(encounter.id);
        }
      }

      const slotIdx = plan.length;
      if (!encounter) {
        plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "empty_room" });
      } else if (encounter.type === "chest") {
        const chestOutcome = weightedPick(encounter.chest_outcomes, rng);
        plan.push({
          node_id: node.id, floor: node.floor, name: node.name, kind: "chest",
          encounter_id: encounter.id, chest_outcome_id: chestOutcome.id, chest_kind: chestOutcome.kind,
        });
      } else {
        plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "encounter", encounter_id: encounter.id });
      }
      if (node.allow_encounter && node.id !== guaranteedNodeId) {
        eliteSlotIndices.push(slotIdx);
      }
    }

    // Step 3 (Phase 6 Spec §7.1): Independent derived eliteRng overlay; always draws 3 values.
    const eliteEnemies = Array.isArray(catalog.elite_enemies) ? catalog.elite_enemies : [];
    if (eliteEnemies.length > 0) {
      const eliteRng = createMulberry32(((seed >>> 0) ^ ELITE_SALT) >>> 0);
      const r1 = eliteRng();
      const r2 = eliteRng();
      const r3 = eliteRng();

      const regionElites = [];
      let totalRate = 0;
      for (const enemy of eliteEnemies) {
        const rate = enemy.rate | 0;
        if (rate > 0 && Array.isArray(enemy.regions) && enemy.regions.includes(regionId)) {
          regionElites.push({ enemy, weight: rate });
          totalRate += rate;
        }
      }

      if (totalRate > 0 && eliteSlotIndices.length > 0 && (r1 % 100) < totalRate) {
        const pickedEntry = weightedPick(regionElites, () => r2);
        if (pickedEntry) {
          const targetIdx = eliteSlotIndices[r3 % eliteSlotIndices.length];
          const orig = plan[targetIdx];
          plan[targetIdx] = {
            node_id: orig.node_id,
            floor: orig.floor,
            name: orig.name,
            kind: "elite",
            enemy_id: pickedEntry.enemy.id,
            base_kind: orig.kind,
            is_fixed: false,
          };
        }
      }
    }

    return {
      region,
      plan,
      rng,
      guaranteed_node_id: guaranteedNodeId,
      reserved_chest_id: reservedChest ? reservedChest.id : null,
    };
  }

  function createRunSession(catalog, regionId, seed, initialState, runContext = null) {
    const init = initialState || {};
    const effectiveContext = runContext && Array.isArray(runContext.completed_landmarks)
      ? runContext
      : { ...(runContext || {}), completed_landmarks: Array.isArray(init.completed_landmarks) ? init.completed_landmarks : [] };
    const generated = generatePlan(catalog, regionId, seed, effectiveContext);
    if (!generated) return null;
    const quizAnswer = effectiveContext && (effectiveContext.quiz_answer === "opt_a" || effectiveContext.quiz_answer === "opt_b")
      ? effectiveContext.quiz_answer
      : null;
    const elites = indexElites(catalog);
    const defeatedSet = new Set();
    if (Array.isArray(init.defeated_enemies)) {
      for (const eid of init.defeated_enemies) {
        if (typeof eid === "string" && elites.has(eid)) defeatedSet.add(eid);
      }
    } else if (init.defeated_enemies && typeof init.defeated_enemies === "object") {
      for (const [eid, meta] of Object.entries(init.defeated_enemies)) {
        if (elites.has(eid) && meta && (meta.count | 0) > 0) defeatedSet.add(eid);
      }
    }
    return {
      catalog,
      catalog_hash: catalog.catalog_hash || "",
      region: generated.region,
      region_id: regionId,
      seed: seed >>> 0,
      plan: generated.plan,
      rng: generated.rng,
      guaranteed_node_id: generated.guaranteed_node_id,
      reserved_chest_id: generated.reserved_chest_id,
      encounters: indexEncounters(catalog),
      elites,
      index: 0,
      appraised: false,
      guardian_attempts: 0,
      quiz: effectiveContext?.quiz || null,
      quiz_answer: quizAnswer,
      teleported: false,
      rescued: false,
      rescued_by_enemy_id: null,
      rescued_by_enemy_name: "",
      completed: false,
      settled: false,
      gold: Math.max(0, Number.isInteger(init.gold) ? init.gold : catalog.initial_gold),
      exp: Math.max(0, Number.isInteger(init.exp) ? init.exp : 0),
      gold_delta: 0,
      exp_delta: 0,
      mimic_bites: 0,
      monsters_defeated: 0,
      owned_spells: new Set(Array.isArray(init.folk_spells) ? init.folk_spells : []),
      found_spells: [],
      owned_keys: new Set(Array.isArray(init.checkpoint_keys) ? init.checkpoint_keys : []),
      granted_keys: [],
      completed_landmarks: new Set(Array.isArray(init.completed_landmarks) ? init.completed_landmarks : []),
      new_landmarks: [],
      defeated_enemies: defeatedSet,
      defeated_deltas: {},
      first_defeated_ids: [],
      floor_reached: generated.region.start_floor,
      steps_log: [],
      steps: [],
      last_result: null,
    };
  }

  function applyRunAction(session, action) {
    if (!session || session.teleported || session.rescued || session.completed || session.index >= session.plan.length) {
      return { ok: false, error: "run_ended" };
    }
    const step = session.plan[session.index];
    const catalog = session.catalog;
    if (step.floor > session.floor_reached) session.floor_reached = step.floor;

    // Sub-step: chest appraisal charges gold once without advancing node or consuming settlement RNG.
    if (step.kind === "chest" && action === "appraise") {
      if (session.appraised || session.gold < catalog.appraisal_cost) {
        return { ok: false, error: "invalid_appraisal" };
      }
      session.gold -= catalog.appraisal_cost;
      session.gold_delta -= catalog.appraisal_cost;
      session.appraised = true;
      session.steps_log.push({ node_id: step.node_id, action: "appraise" });
      const record = {
        node_id: step.node_id, action: "appraise",
        gold_change: -catalog.appraisal_cost, chest_kind: step.chest_kind,
      };
      session.steps.push(record);
      return { ok: true, subStep: true, record, step };
    }

    // Sub-step: ineffective guardian attack on a non-combat ending landmark (strictly bounded, 0 settlement RNG).
    if (step.kind === "landmark") {
      const landmarkDef = catalog.landmarks[step.landmark_id];
      const guardianDef = landmarkDef?.guardian_encounter || null;
      const isFirstLm = !session.completed_landmarks.has(step.landmark_id);
      if (isFirstLm && guardianDef && action === guardianDef.ineffective_action.id) {
        if (session.guardian_attempts >= guardianDef.max_ineffective_attempts) {
          return { ok: false, error: "invalid_landmark_action" };
        }
        session.guardian_attempts += 1;
        session.steps_log.push({ node_id: step.node_id, action });
        const record = {
          node_id: step.node_id,
          action,
          sub_step: true,
          attempt: session.guardian_attempts,
          show_hint: session.guardian_attempts >= guardianDef.max_ineffective_attempts,
          gold_change: 0,
          exp_change: 0,
        };
        session.steps.push(record);
        return { ok: true, subStep: true, record, step };
      }
    }

    // Elite encounter resolution (Phase 6 Spec §5 & §7.2).
    if (step.kind === "elite") {
      if (action !== "fight" && action !== "avoid") {
        return { ok: false, error: "invalid_elite_action" };
      }
      const enemy = session.elites.get(step.enemy_id);
      if (!enemy) return { ok: false, error: "missing_outcome" };

      if (!step.is_fixed && step.base_kind === "encounter") {
        session.rng();
      }
      const goldRoll = session.rng();
      const expRoll = session.rng();
      session.rng(); // Fixed grant_spell on first clear; roll consumed for RNG alignment.

      const effectiveLevel = computeLevel(session.exp).level;
      session.steps_log.push({ node_id: step.node_id, action });

      if (action === "avoid") {
        const outcome = {
          id: "avoid",
          narration: { ja: `＊ ${enemy.name} をやり過ごした ＊` },
          fallback: enemy.avoid_fallback,
          emoji: enemy.emotion?.avoid || null,
          elite_outcome: "avoid",
        };
        const record = {
          node_id: step.node_id,
          action: "avoid",
          outcome_id: "avoid",
          enemy_id: enemy.id,
          effective_level: effectiveLevel,
          required_level: enemy.required_level | 0,
          first_clear: false,
          gold_change: 0,
          exp_change: 0,
          mimic_bite: false,
          monster_defeated: false,
          dropped_spell: null,
          duplicate_spell: false,
          granted_key: null,
          teleported: false,
          rescued: false,
        };
        session.steps.push(record);
        session.last_result = { step, outcome, record, enemy };
        session.appraised = false;
        session.guardian_attempts = 0;
        session.index += 1;
        if (session.index >= session.plan.length) session.completed = true;
        return { ok: true, subStep: false, record, outcome, step, enemy };
      }

      if (effectiveLevel < (enemy.required_level | 0)) {
        session.rescued = true;
        session.rescued_by_enemy_id = enemy.id;
        session.rescued_by_enemy_name = enemy.name;
        // The replica is a living copy, not a 残響 (echo) like the demons.
        const foeLabel = enemy.kind === "replica" ? enemy.name : `${enemy.name}の残響`;
        const outcome = {
          id: "rescued",
          narration: { ja: `＊ ${foeLabel}に阻まれ、フリーレンに助けられた ＊` },
          fallback: enemy.rescued_fallback,
          emoji: enemy.emotion?.rescued || null,
          elite_outcome: "rescued",
        };
        const record = {
          node_id: step.node_id,
          action: "fight",
          outcome_id: "rescued",
          enemy_id: enemy.id,
          effective_level: effectiveLevel,
          required_level: enemy.required_level | 0,
          first_clear: false,
          gold_change: 0,
          exp_change: 0,
          mimic_bite: false,
          monster_defeated: false,
          dropped_spell: null,
          duplicate_spell: false,
          granted_key: null,
          teleported: false,
          rescued: true,
        };
        session.steps.push(record);
        session.last_result = { step, outcome, record, enemy };
        session.appraised = false;
        session.guardian_attempts = 0;
        session.index += 1;
        return { ok: true, subStep: false, record, outcome, step, enemy };
      }

      // Victory!
      const isFirstClear = !session.defeated_enemies.has(enemy.id);
      let goldGain = rollRange(enemy.reward.gold, goldRoll);
      const expGain = rollRange(enemy.reward.exp, expRoll);
      let droppedSpell = null;
      let duplicateSpell = false;

      if (isFirstClear) {
        session.defeated_enemies.add(enemy.id);
        session.first_defeated_ids.push(enemy.id);
        if (enemy.first_clear_spell_id) {
          if (!session.owned_spells.has(enemy.first_clear_spell_id)) {
            droppedSpell = enemy.first_clear_spell_id;
            session.owned_spells.add(droppedSpell);
            session.found_spells.push(droppedSpell);
          } else {
            duplicateSpell = true;
            goldGain += catalog.duplicate_spell_gold | 0;
          }
        }
      }
      session.defeated_deltas[enemy.id] = (session.defeated_deltas[enemy.id] || 0) + 1;
      session.gold = Math.max(0, session.gold + goldGain);
      session.gold_delta += goldGain;
      session.exp += expGain;
      session.exp_delta += expGain;

      const outcome = {
        id: isFirstClear ? "first_victory" : "victory",
        narration: { ja: `＊ ${enemy.name} を討伐した！ ＊` },
        fallback: isFirstClear && enemy.first_victory_fallback ? enemy.first_victory_fallback : enemy.victory_fallback,
        emoji: enemy.emotion?.victory || null,
        elite_outcome: isFirstClear ? "first_victory" : "victory",
      };
      const record = {
        node_id: step.node_id,
        action: "fight",
        outcome_id: outcome.id,
        enemy_id: enemy.id,
        effective_level: effectiveLevel,
        required_level: enemy.required_level | 0,
        first_clear: isFirstClear,
        gold_change: goldGain,
        exp_change: expGain,
        mimic_bite: false,
        monster_defeated: false,
        dropped_spell: droppedSpell,
        duplicate_spell: duplicateSpell,
        granted_key: null,
        teleported: false,
        rescued: false,
      };
      session.steps.push(record);
      session.last_result = { step, outcome, record, enemy };
      session.appraised = false;
      session.guardian_attempts = 0;
      session.index += 1;
      if (session.index >= session.plan.length) session.completed = true;
      return { ok: true, subStep: false, record, outcome, step, enemy };
    }

    let outcome = null;
    if (step.kind === "chest") {
      const enc = session.encounters.get(step.encounter_id);
      if (action === "open") {
        outcome = enc.chest_outcomes.find((co) => co.id === step.chest_outcome_id) || null;
      } else if (action === "skip") {
        outcome = enc.skip_outcome;
      } else {
        return { ok: false, error: "invalid_chest_action" };
      }
    } else if (step.kind === "encounter" || step.kind === "fixed_event") {
      const source = step.kind === "encounter"
        ? session.encounters.get(step.encounter_id)
        : catalog.fixed_events[step.event_id];
      const available = visibleChoices(source.choices, session.owned_spells);
      const picked = available.find((ch) => ch.id === action);
      if (!picked) return { ok: false, error: "invalid_choice" };
      // Choice-based nodes always consume 1 outcome draw before the 3 fixed settlement draws (Spec §3.2).
      outcome = weightedPick(picked.outcomes, session.rng);
    } else if (step.kind === "landmark") {
      const landmark = catalog.landmarks[step.landmark_id];
      const guardian = landmark.guardian_encounter || null;
      const isFirst = !session.completed_landmarks.has(step.landmark_id);
      if (isFirst && guardian) {
        if (action !== guardian.peaceful_action.id) return { ok: false, error: "invalid_landmark_action" };
        outcome = landmark.first_clear;
      } else {
        if (action !== "complete") return { ok: false, error: "invalid_landmark_action" };
        outcome = isFirst ? landmark.first_clear : landmark.revisit;
      }
      if (isFirst) {
        session.completed_landmarks.add(step.landmark_id);
        session.new_landmarks.push(step.landmark_id);
      }
    } else if (step.kind === "quiz") {
      if (!session.quiz_answer || (action !== "opt_a" && action !== "opt_b")) {
        return { ok: false, error: "invalid_quiz_action" };
      }
      const quizDef = catalog.quiz_events?.[step.event_id];
      if (!quizDef) return { ok: false, error: "missing_outcome" };
      outcome = action === session.quiz_answer ? quizDef.correct_outcome : quizDef.wrong_outcome;
    } else if (step.kind === "empty_room") {
      if (action !== "proceed") return { ok: false, error: "invalid_empty_action" };
      outcome = catalog.empty_room.outcome;
    }

    if (!outcome) return { ok: false, error: "missing_outcome" };

    // Always consume EXACTLY 3 gameplayRng values for every node resolution (Spec §3.2).
    const goldRoll = session.rng();
    const expRoll = session.rng();
    const spellRoll = session.rng();

    let goldGain = rollRange(outcome.gold, goldRoll);
    const expGain = rollRange(outcome.exp, expRoll);
    let droppedSpell = null;
    let duplicateSpell = false;

    if (outcome.drop_folk_spell) {
      const eligible = catalog.folk_spells.filter((spell) => {
        const sources = Array.isArray(spell.drop_sources) && spell.drop_sources.length ? spell.drop_sources : ["random"];
        return sources.includes("random") && spell.min_floor <= step.floor;
      });
      const unowned = eligible.filter((spell) => !session.owned_spells.has(spell.id));
      if (unowned.length > 0) {
        const pickedSpell = unowned[spellRoll % unowned.length];
        droppedSpell = pickedSpell.id;
        session.owned_spells.add(droppedSpell);
        session.found_spells.push(droppedSpell);
      } else if (eligible.length > 0) {
        duplicateSpell = true;
        goldGain += catalog.duplicate_spell_gold | 0;
      }
    }
    if (outcome.grant_spell && !session.owned_spells.has(outcome.grant_spell)) {
      droppedSpell = outcome.grant_spell;
      session.owned_spells.add(droppedSpell);
      session.found_spells.push(droppedSpell);
    }

    session.gold = Math.max(0, session.gold + goldGain);
    session.gold_delta += goldGain;
    session.exp += expGain;
    session.exp_delta += expGain;
    if (outcome.mimic_bite) session.mimic_bites += 1;
    if (outcome.monster_defeated) session.monsters_defeated += 1;

    let grantedKey = null;
    if (outcome.grant_key && !session.owned_keys.has(outcome.grant_key)) {
      grantedKey = outcome.grant_key;
      session.owned_keys.add(grantedKey);
      session.granted_keys.push(grantedKey);
    }

    session.steps_log.push({ node_id: step.node_id, action });
    const record = {
      node_id: step.node_id,
      action,
      outcome_id: outcome.id,
      gold_change: goldGain,
      exp_change: expGain,
      mimic_bite: !!outcome.mimic_bite,
      monster_defeated: !!outcome.monster_defeated,
      dropped_spell: droppedSpell,
      duplicate_spell: duplicateSpell,
      granted_key: grantedKey,
      teleported: !!outcome.teleport_out,
    };
    session.steps.push(record);
    session.last_result = { step, outcome, record };

    session.appraised = false;
    session.guardian_attempts = 0;
    session.index += 1;
    if (outcome.teleport_out) session.teleported = true;
    else if (session.index >= session.plan.length) session.completed = true;

    return { ok: true, subStep: false, record, outcome, step };
  }

  function summarizeSession(session) {
    const levelInfo = computeLevel(session.exp);
    const status = session.teleported
      ? "teleported"
      : session.rescued
        ? "rescued"
        : session.completed
          ? "completed"
          : "retreated";
    return {
      region_id: session.region_id,
      catalog_hash: session.catalog_hash,
      guaranteed_node_id: session.guaranteed_node_id,
      reserved_chest_id: session.reserved_chest_id,
      plan: session.plan,
      status,
      floor_reached: session.floor_reached,
      gold: session.gold,
      gold_delta: session.gold_delta,
      exp: session.exp,
      exp_delta: session.exp_delta,
      level: levelInfo.level,
      exp_into_level: levelInfo.exp_into_level,
      exp_for_next: levelInfo.exp_for_next,
      mimic_bites: session.mimic_bites,
      monsters_defeated: session.monsters_defeated,
      found_spells: [...session.found_spells],
      owned_spells: [...session.owned_spells],
      granted_keys: [...session.granted_keys],
      checkpoint_keys: [...session.owned_keys],
      completed_landmarks: [...session.completed_landmarks],
      new_landmarks: [...session.new_landmarks],
      defeated_enemies: { ...session.defeated_deltas },
      first_defeated_ids: [...session.first_defeated_ids],
      defeated_enemy_ids: [...session.defeated_enemies],
      rescued_by_enemy_id: session.rescued_by_enemy_id,
      rescued_by_enemy_name: session.rescued_by_enemy_name,
      steps: [...session.steps],
    };
  }

  function replayRun(catalog, regionId, seed, initialState, stepsLog, runContext = null) {
    const session = createRunSession(catalog, regionId, seed, initialState, runContext);
    if (!session) return { ok: false, error: "invalid_region" };
    for (const entry of stepsLog || []) {
      if (!entry || typeof entry.node_id !== "string" || typeof entry.action !== "string") {
        return { ok: false, error: "malformed_step" };
      }
      if (session.teleported || session.rescued || session.completed || session.index >= session.plan.length) {
        return { ok: false, error: "extra_steps" };
      }
      if (entry.node_id !== session.plan[session.index].node_id) {
        return { ok: false, error: "node_mismatch" };
      }
      const res = applyRunAction(session, entry.action);
      if (!res.ok) return res;
    }
    return { ok: true, ledger: summarizeSession(session) };
  }

  // --- Flavor text helpers (separate flavorRng; never touches gameplayRng) ---
  function pickLocalizedText(map, lang) {
    if (!map || typeof map !== "object") return "";
    return map[lang] || map.ja || Object.values(map)[0] || "";
  }

  function pickLocalizedLine(poolMap, lang, flavorRng) {
    if (!poolMap || typeof poolMap !== "object") return "";
    const list = poolMap[lang] || poolMap.ja || Object.values(poolMap)[0];
    if (!Array.isArray(list) || !list.length) return "";
    return list[Math.floor(flavorRng() * list.length) % list.length];
  }

  function fillSlots(text, slots, flavorRng) {
    if (!text || !slots) return text || "";
    return text.replace(/\{([a-z][a-z0-9_-]*)\}/g, (match, key) => {
      const list = slots[key];
      if (!Array.isArray(list) || !list.length) return match;
      return list[Math.floor(flavorRng() * list.length) % list.length];
    });
  }

  function formatSigned(value) {
    return value > 0 ? `+${value}` : String(value);
  }

  function uniqueUnion(baseList, addedList) {
    const seen = new Set(Array.isArray(baseList) ? baseList : []);
    const out = [...seen];
    for (const item of Array.isArray(addedList) ? addedList : []) {
      if (!seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out;
  }

  function mergeDefeatedEnemies(currentMap, deltaMap, nowSec) {
    const out = {};
    if (currentMap && typeof currentMap === "object" && !Array.isArray(currentMap)) {
      for (const [eid, meta] of Object.entries(currentMap)) {
        if (meta && Number.isSafeInteger(meta.count) && meta.count > 0) {
          out[eid] = {
            count: meta.count,
            first_defeated_at: Number.isSafeInteger(meta.first_defeated_at) && meta.first_defeated_at >= 0 ? meta.first_defeated_at : 0,
          };
        }
      }
    }
    if (deltaMap && typeof deltaMap === "object" && !Array.isArray(deltaMap)) {
      for (const [eid, delta] of Object.entries(deltaMap)) {
        const inc = Number.isSafeInteger(delta) ? delta : 0;
        if (inc <= 0) continue;
        if (out[eid]) {
          out[eid].count += inc;
          if (!out[eid].first_defeated_at || (nowSec > 0 && nowSec < out[eid].first_defeated_at)) {
            out[eid].first_defeated_at = nowSec;
          }
        } else {
          out[eid] = { count: inc, first_defeated_at: nowSec };
        }
      }
    }
    return out;
  }

  function mergeSaveWithLedger(currentSave, ledger, finishedAt = Date.now()) {
    const nowSec = Math.floor(finishedAt / 1000);
    return {
      ...currentSave,
      gold: Math.max(0, currentSave.gold + ledger.gold_delta),
      exp: Math.max(0, currentSave.exp + ledger.exp_delta),
      total_runs: currentSave.total_runs + 1,
      completed_runs: currentSave.completed_runs + (ledger.status === "completed" ? 1 : 0),
      max_floor: Math.max(currentSave.max_floor, ledger.floor_reached),
      mimic_bites: currentSave.mimic_bites + ledger.mimic_bites,
      monsters_defeated: currentSave.monsters_defeated + ledger.monsters_defeated,
      folk_spells: uniqueUnion(currentSave.folk_spells, ledger.found_spells),
      checkpoint_keys: uniqueUnion(currentSave.checkpoint_keys, ledger.granted_keys),
      completed_landmarks: uniqueUnion(currentSave.completed_landmarks, ledger.new_landmarks),
      defeated_enemies: mergeDefeatedEnemies(currentSave.defeated_enemies, ledger.defeated_enemies, nowSec),
      recent_runs: [
        ...(Array.isArray(currentSave.recent_runs) ? currentSave.recent_runs : []),
        {
          region_id: ledger.region_id,
          floor_reached: ledger.floor_reached,
          status: ledger.status,
          gold_delta: ledger.gold_delta,
          exp_delta: ledger.exp_delta,
          found_spells: [...ledger.found_spells],
          mimic_bites: ledger.mimic_bites,
          defeated_enemies: ledger.defeated_enemies ? { ...ledger.defeated_enemies } : {},
          rescued_by_enemy_id: ledger.rescued_by_enemy_id || null,
          finished_at: finishedAt,
        },
      ].slice(-10),
    };
  }

  // Conclusive server rejection codes for POST /grimoire/progress that can never succeed on retry.
  // Transient errors (progress_busy, rest_cookie_invalid_nonce, rest_not_logged_in, 429, 5xx, network)
  // are intentionally excluded so unsettled runs stay safely queued until recovered.
  const PERMANENT_PROGRESS_ERROR_CODES = new Set([
    "invalid_run_token",
    "expired_run_token",
    "catalog_mismatch",
    "non_official_token",
    "token_user_mismatch",
    "reset_generation_mismatch",
    "run_superseded",
    "revision_conflict",
    "dungeon_unavailable",
    "invalid_step",
    "invalid_region",
    "extra_steps",
    "malformed_step",
    "node_mismatch",
    "invalid_appraisal",
    "invalid_chest_action",
    "invalid_choice",
    "invalid_landmark_action",
    "invalid_quiz_action",
    "invalid_elite_action",
    "invalid_empty_action",
    "missing_outcome",
  ]);

  function isPermanentProgressErrorCode(code) {
    return typeof code === "string" && PERMANENT_PROGRESS_ERROR_CODES.has(code);
  }

  function createDungeonController() {
    let siteHash = "";
    let storageUnavailable = false;
    const memory = new Map();
    const officialStates = new Map(); // "u<userId>:<personality>" -> sanitized official server state (admin only)
    const pendingQueues = new Map(); // "u<userId>:<personality>" -> array of unsettled official runs
    const flushInFlight = new Map(); // "u<userId>:<personality>" -> in-flight flush Promise
    const runSettlementAwards = new Map(); // run_id -> title_announcement from /progress
    const catalogCache = new Map(); // characterGeneration -> { available, catalog, lang, personality }
    let menuHost = null;
    let hostApi = null;
    let screen = null; // loading | starting | unavailable | entrance | status | node | result | sleeping | settlement
    let activeSettlementView = null; // { runId, awardEl } when settlement screen is currently mounted
    let currentCatalog = null;
    let effectiveLang = "ja";
    let activeRun = null;
    let lastSummary = null;
    let actionLocked = false;
    let asyncGeneration = 0;
    let pendingRequestId = null;
    let typewriterRunId = null;
    let sleepWatchTimer = null;
    const flavorRng = () => Math.random();

    function l10n(key, fallback) {
      return rootScope.mpuL10n?.secretMenu?.[key] || fallback;
    }

    function getAdminUserId() {
      const uid = Number(rootScope.mpuPreSettings?.current_user_id);
      return Number.isSafeInteger(uid) && uid > 0 ? uid : 0;
    }

    function isAdminMode() {
      if (typeof rootScope.__mpuDungeonTestSeed === "number") return false;
      return rootScope.mpuPreSettings?.is_admin === true && getAdminUserId() > 0 && !!getAdminNonce();
    }

    function getAdminNonce() {
      return rootScope.mpuRestNonce || rootScope.mpuPreSettings?.rest_nonce || "";
    }

    function officialScopeKey(personality, userId = getAdminUserId()) {
      return `u${userId}:${personality}`;
    }

    function currentUkagakaNum() {
      return typeof rootScope.mpuGetCurrentUkagakaNum === "function"
        ? rootScope.mpuGetCurrentUkagakaNum()
        : "";
    }

    function getRequestManager() {
      // mpuRequestManager is declared with top-level const in ukagaka-base.js (not attached to window).
      if (typeof mpuRequestManager !== "undefined" && mpuRequestManager) return mpuRequestManager;
      return rootScope.mpuRequestManager || null;
    }

    function cancelPendingAsync() {
      asyncGeneration += 1;
      activeSettlementView = null;
      if (pendingRequestId) {
        getRequestManager()?.cancel?.(pendingRequestId);
        pendingRequestId = null;
      }
      menuHost?.removeAttribute("aria-busy");
    }

    function cancelOwnedTypewriter() {
      const currentRunId = typeof rootScope.mpuGetTypewriterRunId === "function"
        ? rootScope.mpuGetTypewriterRunId()
        : null;
      if (typewriterRunId !== null && currentRunId === typewriterRunId
          && typeof rootScope.mpu_cancelTypewriter === "function") {
        rootScope.mpu_cancelTypewriter();
      }
      typewriterRunId = null;
    }

    function stopSleepWatcher() {
      if (sleepWatchTimer !== null) {
        clearInterval(sleepWatchTimer);
        sleepWatchTimer = null;
      }
    }

    function startSleepWatcher() {
      stopSleepWatcher();
      sleepWatchTimer = setInterval(() => {
        if (screen !== "node" && screen !== "result") {
          stopSleepWatcher();
          return;
        }
        if (isSleeping()) {
          stopSleepWatcher();
          renderSleeping();
        }
      }, 250);
    }

    function storageKeyFor(personality) {
      return `mpu_secret_grimoire_v1_${siteHash}_dungeon_${personality}`;
    }

    function pendingKeyFor(personality, userId = getAdminUserId()) {
      return `mpu_secret_grimoire_v1_${siteHash}_u${userId}_pending_${personality}`;
    }

    function readPendingQueue(personality, userId = getAdminUserId()) {
      if (!userId) return [];
      const scope = officialScopeKey(personality, userId);
      const key = pendingKeyFor(personality, userId);
      let list = null;
      if (!storageUnavailable) {
        try {
          const text = rootScope.localStorage.getItem(key);
          if (text !== null) {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed)) list = parsed;
          }
        } catch (_) {
          storageUnavailable = true;
        }
      }
      if (list === null) list = pendingQueues.get(scope) || [];
      const clean = list.filter((item) => item
        && typeof item.run_token === "string"
        && item.run_token
        && Array.isArray(item.steps_log)
        && (item.user_id === undefined || item.user_id === userId));
      pendingQueues.set(scope, clean);
      return clean;
    }

    function writePendingQueue(personality, list, userId = getAdminUserId()) {
      if (!userId) return;
      const scope = officialScopeKey(personality, userId);
      const clean = Array.isArray(list) ? list.slice(-5) : [];
      pendingQueues.set(scope, clean);
      if (storageUnavailable) return;
      const key = pendingKeyFor(personality, userId);
      try {
        if (!clean.length) rootScope.localStorage.removeItem(key);
        else rootScope.localStorage.setItem(key, JSON.stringify(clean));
      } catch (_) {
        storageUnavailable = true;
      }
    }

    function enqueuePendingSettlement(personality, entry, userId = getAdminUserId()) {
      if (!userId) return;
      const queue = readPendingQueue(personality, userId).filter((item) => item.run_id !== entry.run_id);
      queue.push({ ...entry, user_id: userId });
      writePendingQueue(personality, queue, userId);
    }

    async function postOfficialProgress(entry) {
      if (!rootScope.mpuRestUrl || typeof rootScope.fetch !== "function") {
        return { outcome: "transient" };
      }
      const nonce = getAdminNonce();
      if (!nonce) return { outcome: "transient", code: "missing_nonce" };
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
      try {
        const res = await rootScope.fetch(`${rootScope.mpuRestUrl}grimoire/progress`, {
          method: "POST",
          cache: "no-store",
          credentials: "same-origin",
          signal: controller ? controller.signal : undefined,
          headers: {
            "Content-Type": "application/json",
            "X-WP-Nonce": nonce,
          },
          body: JSON.stringify({
            cur_num: entry.cur_num || currentUkagakaNum(),
            run_token: entry.run_token,
            steps_log: entry.steps_log,
            reason: entry.reason || "complete",
          }),
        });
        let data = null;
        try {
          data = await res.json();
        } catch (_) {}
        if (data && typeof data === "object" && data.new_token) {
          rootScope.mpuRestNonce = data.new_token;
        }
        if (res.ok && data) {
          return { outcome: "settled", data };
        }
        const code = typeof data?.code === "string" ? data.code : "";
        if (isPermanentProgressErrorCode(code)) {
          return { outcome: "permanent", status: res.status, code, data };
        }
        return { outcome: "transient", status: res.status, code };
      } catch (_) {
        return { outcome: "transient" };
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    async function flushPendingSettlements(catalog) {
      if (!catalog || !isAdminMode()) return { flushed: true, synced: false };
      const userId = getAdminUserId();
      const personality = catalog.personality;
      const scope = officialScopeKey(personality, userId);
      if (flushInFlight.has(scope)) return flushInFlight.get(scope);
      const task = (async () => {
        let queue = readPendingQueue(personality, userId);
        let synced = false;
        let sawPermanentReject = false;
        while (queue.length > 0) {
          // Stop immediately if the active admin identity changed mid-flush.
          if (getAdminUserId() !== userId) {
            return { flushed: false, synced, sawPermanentReject };
          }
          const next = queue[0];
          const res = await postOfficialProgress(next);
          if (res.outcome === "settled") {
            if (res.data?.state) {
              officialStates.set(scope, sanitizeSave(res.data.state, catalog));
              synced = true;
            }
            const award = res.data?.title_announcement;
            if (award && typeof award.full_line === "string" && award.full_line.trim() && next.run_id) {
              if (screen === "settlement" && activeSettlementView && activeSettlementView.runId === next.run_id
                  && !isSleeping() && rootScope.mpuMenuModeActive) {
                presentSettlementAward(activeSettlementView.awardEl, award, next.cur_num);
              } else {
                runSettlementAwards.set(next.run_id, award);
              }
            }
            queue = queue.slice(1);
            writePendingQueue(personality, queue, userId);
          } else if (res.outcome === "permanent") {
            sawPermanentReject = true;
            queue = queue.slice(1);
            writePendingQueue(personality, queue, userId);
          } else {
            return { flushed: false, synced, sawPermanentReject, code: res.code || "" };
          }
        }
        if (sawPermanentReject && getAdminUserId() === userId) {
          await fetchOfficialState(catalog);
        }
        return { flushed: true, synced, sawPermanentReject };
      })();
      flushInFlight.set(scope, task);
      try {
        return await task;
      } finally {
        if (flushInFlight.get(scope) === task) {
          flushInFlight.delete(scope);
        }
      }
    }

    async function fetchOfficialState(catalog) {
      if (!catalog || !isAdminMode() || !rootScope.mpuRestUrl || typeof rootScope.fetch !== "function") {
        return null;
      }
      const userId = getAdminUserId();
      const scope = officialScopeKey(catalog.personality, userId);
      const nonce = getAdminNonce();
      if (!nonce) return null;
      const curNum = currentUkagakaNum();
      const url = `${rootScope.mpuRestUrl}grimoire/dungeon/state?cur_num=${encodeURIComponent(curNum)}`;
      try {
        const res = await rootScope.fetch(url, {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          headers: { "X-WP-Nonce": nonce },
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (data && typeof data === "object" && data.new_token) {
          rootScope.mpuRestNonce = data.new_token;
        }
        if (data?.available && data?.state && getAdminUserId() === userId) {
          const clean = sanitizeSave(data.state, catalog);
          officialStates.set(scope, clean);
          return clean;
        }
      } catch (_) {}
      return null;
    }

    async function fetchPendingTitleAnnouncement() {
      if (!isAdminMode() || !rootScope.mpuRestUrl || typeof rootScope.fetch !== "function") {
        return null;
      }
      const nonce = getAdminNonce();
      if (!nonce) return null;
      const curNum = currentUkagakaNum();
      const url = `${rootScope.mpuRestUrl}grimoire/dungeon/state?cur_num=${encodeURIComponent(curNum)}`;
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;
      try {
        const res = await rootScope.fetch(url, {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          signal: controller ? controller.signal : undefined,
          headers: { "X-WP-Nonce": nonce },
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (data && typeof data === "object" && data.new_token) {
          rootScope.mpuRestNonce = data.new_token;
        }
        const pending = data?.state?.pending_announcement;
        if (pending && typeof pending.full_line === "string" && pending.full_line.trim()
            && Array.isArray(pending.title_ids) && pending.title_ids.length > 0) {
          return pending;
        }
      } catch (_) {} finally {
        if (timer) clearTimeout(timer);
      }
      return null;
    }

    async function ackTitleAnnouncements(titleIds, curNumOverride = "") {
      if (!isAdminMode() || !rootScope.mpuRestUrl || typeof rootScope.fetch !== "function") {
        return false;
      }
      const ids = Array.isArray(titleIds) ? titleIds.filter((id) => typeof id === "string" && id) : [];
      if (!ids.length) return false;
      const nonce = getAdminNonce();
      if (!nonce) return false;
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
      try {
        const res = await rootScope.fetch(`${rootScope.mpuRestUrl}grimoire/titles/ack`, {
          method: "POST",
          cache: "no-store",
          credentials: "same-origin",
          signal: controller ? controller.signal : undefined,
          headers: {
            "Content-Type": "application/json",
            "X-WP-Nonce": nonce,
          },
          body: JSON.stringify({
            cur_num: curNumOverride || currentUkagakaNum(),
            title_ids: ids,
          }),
        });
        let data = null;
        try {
          data = await res.json();
        } catch (_) {}
        if (data && typeof data === "object" && data.new_token) {
          rootScope.mpuRestNonce = data.new_token;
        }
        return res.ok;
      } catch (_) {
        return false;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    function presentSettlementAward(awardEl, award, curNumOverride = "") {
      if (!awardEl || !award || typeof award.full_line !== "string" || !award.full_line.trim()) return;
      awardEl.hidden = false;
      awardEl.textContent = award.full_line.trim();
      ackTitleAnnouncements(award.title_ids || [], curNumOverride);
    }

    function defaultSave(catalog) {
      return {
        v: 1,
        gold: catalog.initial_gold,
        exp: 0,
        total_runs: 0,
        completed_runs: 0,
        max_floor: 1,
        mimic_bites: 0,
        monsters_defeated: 0,
        folk_spells: [],
        checkpoint_keys: [],
        completed_landmarks: [],
        defeated_enemies: {},
        recent_runs: [],
      };
    }

    function sanitizeSave(raw, catalog) {
      const base = defaultSave(catalog);
      if (!raw || typeof raw !== "object") return base;
      const spellIds = new Set(catalog.folk_spells.map((s) => s.id));
      const keyIds = new Set(catalog.regions.map((r) => r.clear_key).filter(Boolean));
      const landmarkIds = new Set(Object.keys(catalog.landmarks || {}));
      const eliteIds = new Set((catalog.elite_enemies || []).map((e) => e.id));
      const nonNeg = (val, fallback) => (Number.isSafeInteger(val) && val >= 0 ? val : fallback);
      const uniqueStrings = (arr, allow) => {
        if (!Array.isArray(arr)) return [];
        const seen = new Set();
        const out = [];
        for (const item of arr) {
          if (typeof item === "string" && (!allow || allow.has(item)) && !seen.has(item)) {
            seen.add(item);
            out.push(item);
          }
        }
        return out;
      };
      const cleanElites = {};
      if (raw.defeated_enemies && typeof raw.defeated_enemies === "object" && !Array.isArray(raw.defeated_enemies)) {
        for (const [eid, meta] of Object.entries(raw.defeated_enemies)) {
          if (!eliteIds.has(eid) || !meta || typeof meta !== "object") continue;
          const cnt = Number.isSafeInteger(meta.count) && meta.count > 0 ? meta.count : 0;
          if (cnt < 1) continue;
          cleanElites[eid] = {
            count: cnt,
            first_defeated_at: Number.isSafeInteger(meta.first_defeated_at) && meta.first_defeated_at >= 0 ? meta.first_defeated_at : 0,
          };
        }
      }
      return {
        v: 1,
        gold: nonNeg(raw.gold, base.gold),
        exp: nonNeg(raw.exp, 0),
        total_runs: nonNeg(raw.total_runs, 0),
        completed_runs: nonNeg(raw.completed_runs, 0),
        max_floor: Math.max(1, nonNeg(raw.max_floor, 1)),
        mimic_bites: nonNeg(raw.mimic_bites, 0),
        monsters_defeated: nonNeg(raw.monsters_defeated, 0),
        folk_spells: uniqueStrings(raw.folk_spells, spellIds),
        checkpoint_keys: uniqueStrings(raw.checkpoint_keys, keyIds),
        completed_landmarks: uniqueStrings(raw.completed_landmarks, landmarkIds),
        defeated_enemies: cleanElites,
        recent_runs: Array.isArray(raw.recent_runs) ? raw.recent_runs.slice(-10) : [],
      };
    }

    function loadSave(catalog) {
      if (isAdminMode()) {
        // Spec §5.1: Official admin saves live in user_meta (never silently merged from visitor localStorage).
        const scope = officialScopeKey(catalog.personality);
        const existing = officialStates.get(scope);
        if (existing) return sanitizeSave(existing, catalog);
        const fresh = defaultSave(catalog);
        officialStates.set(scope, fresh);
        return fresh;
      }
      const key = storageKeyFor(catalog.personality);
      let raw = null;
      if (!storageUnavailable) {
        try {
          const text = rootScope.localStorage.getItem(key);
          if (text !== null) raw = JSON.parse(text);
        } catch (_) {
          storageUnavailable = true;
        }
      }
      if (raw === null && memory.has(key)) raw = memory.get(key);
      const clean = sanitizeSave(raw, catalog);
      memory.set(key, clean);
      return clean;
    }

    function writeSave(catalog, saveData) {
      if (isAdminMode()) {
        officialStates.set(officialScopeKey(catalog.personality), sanitizeSave(saveData, catalog));
        return;
      }
      const key = storageKeyFor(catalog.personality);
      memory.set(key, saveData);
      if (storageUnavailable) return;
      try {
        rootScope.localStorage.setItem(key, JSON.stringify(saveData));
      } catch (_) {
        storageUnavailable = true;
      }
    }

    function settleActiveRun(reason) {
      if (!activeRun || activeRun.settled) return null;
      const run = activeRun;
      run.settled = true;
      activeRun = null;

      // Only persist if at least one step or appraisal was confirmed.
      const ledger = summarizeSession(run);
      const saveBefore = loadSave(run.catalog);
      const levelBefore = computeLevel(saveBefore.exp).level;
      const hasActivity = run.steps.length > 0;
      const adminSession = isAdminMode();
      let persisted = saveBefore;

      if (adminSession) {
        if (run.official && run.run_token) {
          const userId = getAdminUserId();
          if (hasActivity) {
            persisted = mergeSaveWithLedger(saveBefore, ledger);
            officialStates.set(officialScopeKey(run.catalog.personality, userId), persisted);
            enqueuePendingSettlement(run.catalog.personality, {
              run_id: run.run_id,
              run_token: run.run_token,
              steps_log: run.steps_log.map((entry) => ({ node_id: entry.node_id, action: entry.action })),
              reason,
              cur_num: currentUkagakaNum(),
            }, userId);
            flushPendingSettlements(run.catalog);
          } else {
            // Release active_run_id on server when admin retreats before taking any step.
            postOfficialProgress({
              run_id: run.run_id,
              run_token: run.run_token,
              steps_log: [],
              reason,
              cur_num: currentUkagakaNum(),
            });
          }
        }
        // Spec §5.2: When admin /start failed (run.official === false), local-only play never writes to official save.
      } else if (hasActivity) {
        // Visitor localStorage save: reload fresh save and merge deltas/unions so concurrent tabs never clobber.
        persisted = mergeSaveWithLedger(saveBefore, ledger);
        writeSave(run.catalog, persisted);
      }

      const displayGold = adminSession && !run.official ? ledger.gold : persisted.gold;
      const displayExp = adminSession && !run.official ? ledger.exp : persisted.exp;
      const levelAfter = computeLevel(displayExp);
      const summary = {
        ...ledger,
        run_id: run.run_id || "",
        official: !!run.official,
        gold: displayGold,
        exp: displayExp,
        level: levelAfter.level,
        exp_into_level: levelAfter.exp_into_level,
        exp_for_next: levelAfter.exp_for_next,
        owned_spells: adminSession && !run.official ? [...ledger.owned_spells] : [...persisted.folk_spells],
        checkpoint_keys: adminSession && !run.official ? [...ledger.checkpoint_keys] : [...persisted.checkpoint_keys],
        completed_landmarks: adminSession && !run.official ? [...ledger.completed_landmarks] : [...persisted.completed_landmarks],
        reason,
        has_activity: hasActivity,
        leveled_up: levelAfter.level > levelBefore,
        region_name: run.region.name,
        clear_key_name: run.region.clear_key_name,
      };
      lastSummary = summary;
      return summary;
    }

    function generateLocalSeed() {
      if (rootScope.crypto?.getRandomValues) {
        const buf = new Uint32Array(1);
        rootScope.crypto.getRandomValues(buf);
        return buf[0] >>> 0;
      }
      return (Math.floor(Math.random() * 0x100000000) >>> 0);
    }

    function isSleeping() {
      return typeof rootScope.mpu_isUnawokenSleepMode === "function" && !!rootScope.mpu_isUnawokenSleepMode();
    }

    function showEmoji(emoji) {
      if (emoji && typeof rootScope.mpuDisplayDialogueEmoji === "function") {
        rootScope.mpuDisplayDialogueEmoji(emoji);
      }
    }

    function makeButton(text, handler, options = {}) {
      const el = document.createElement("button");
      el.type = "button";
      el.textContent = text;
      if (options.reason) {
        el.setAttribute("aria-disabled", "true");
        el.setAttribute("aria-description", options.reason);
        el.title = options.reason;
      } else {
        el.addEventListener("click", (event) => {
          if (actionLocked) {
            event.stopPropagation();
            return;
          }
          handler(event);
        });
      }
      return el;
    }

    function makeRow(className, ...children) {
      const el = document.createElement("div");
      el.className = className ? `mpu-grimoire-row ${className}` : "mpu-grimoire-row";
      el.append(...children);
      return el;
    }

    function typeDialogue(element, text) {
      cancelOwnedTypewriter();
      if (typeof rootScope.mpu_typewriter === "function" && typeof rootScope.jQuery === "function") {
        const escaped = document.createElement("span");
        escaped.textContent = text;
        const watchGen = asyncGeneration;
        typewriterRunId = rootScope.mpu_typewriter(
          escaped.innerHTML.replace(/\n/g, "<br>"),
          rootScope.jQuery(element),
          null,
          {
            skipCharacterAnimation: true,
            onComplete: () => {
              if (watchGen === asyncGeneration && (screen === "node" || screen === "result") && isSleeping()) {
                stopSleepWatcher();
                renderSleeping();
              }
            },
          },
        );
      } else {
        element.textContent = text;
      }
    }

    function focusFirstButton() {
      menuHost?.querySelector('button:not([aria-disabled="true"])')?.focus();
    }

    function checkMidRunSleep() {
      if ((activeRun || screen === "node" || screen === "result") && isSleeping()) {
        stopSleepWatcher();
        renderSleeping();
        return true;
      }
      return false;
    }

    function renderSleeping() {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "sleeping";
      menuHost.replaceChildren();
      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      const line = document.createElement("div");
      line.className = "mpu-grimoire-dungeon-dialogue";
      line.textContent = l10n("sleeping", "……いまは寝ているみたい");
      reading.append(line);
      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("dungeonSleep", "記録して戻る"), () => {
          actionLocked = true;
          settleActiveRun("sleep");
          hostApi.exitToHome();
        }),
      );
      menuHost.append(reading, footer);
      focusFirstButton();
    }

    function renderUnavailable() {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "unavailable";
      menuHost.replaceChildren();
      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      reading.textContent = l10n("unavailable", "まだ読めないページ");
      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("back", "戻る"), () => hostApi.exitToHome()),
      );
      menuHost.append(reading, footer);
      focusFirstButton();
    }

    function renderEntrance(noticeText = "") {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "entrance";
      menuHost.replaceChildren();
      const save = loadSave(currentCatalog);
      const levelInfo = computeLevel(save.exp);

      const bar = document.createElement("div");
      bar.className = "mpu-grimoire-dungeon-bar";
      const left = document.createElement("span");
      left.textContent = `Lv.${levelInfo.level} · B${save.max_floor}F`;
      const right = document.createElement("span");
      right.textContent = `${save.gold}G`;
      bar.append(left, right);

      const body = document.createElement("div");
      body.className = "mpu-grimoire-dungeon-entrance";

      const intro = document.createElement("div");
      intro.className = "mpu-grimoire-dungeon-dialogue";
      intro.textContent = l10n("dungeonIntro", "どのあたりまで潜ってみようか。");
      body.append(intro);

      if (noticeText) {
        const notice = document.createElement("div");
        notice.className = "mpu-grimoire-dungeon-note";
        notice.textContent = noticeText;
        body.append(notice);
      }

      const ownedKeys = new Set(save.checkpoint_keys);
      for (const region of currentCatalog.regions) {
        if (region.requires_key && !ownedKeys.has(region.requires_key)) continue;
        const caption = `B${region.start_floor}F ${region.name}`;
        if (!region.ready) {
          body.append(makeRow("", makeButton(`${caption} · ${l10n("dungeonSoon", "準備中")}`, null, {
            reason: l10n("dungeonSoon", "準備中"),
          })));
        } else {
          body.append(makeRow("", makeButton(caption, () => startRegion(region.id))));
        }
      }

      if (storageUnavailable) {
        const note = document.createElement("div");
        note.className = "mpu-grimoire-dungeon-note";
        note.textContent = l10n("temporary", "このページだけ");
        body.append(note);
      }

      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("dungeonLog", "記録を見る"), () => renderStatus()),
        makeButton(l10n("back", "戻る"), () => hostApi.exitToHome()),
      );
      menuHost.append(bar, body, footer);
      focusFirstButton();
    }

    // Status panel: summary lines wrap normally, list items stay on one line each
    // so long names cannot stretch the dialog (shrunk to fit, then ellipsis).
    function fillStatusPanel(panel, summaryLines, itemLines) {
      panel.replaceChildren();
      for (const text of summaryLines) {
        const line = document.createElement("div");
        line.textContent = text;
        panel.append(line);
      }
      if (summaryLines.length > 0 && itemLines.length > 0) {
        const sep = document.createElement("div");
        sep.className = "mpu-grimoire-dungeon-sep";
        sep.setAttribute("aria-hidden", "true");
        panel.append(sep);
      }
      for (const text of itemLines) {
        const item = document.createElement("div");
        item.className = "mpu-grimoire-dungeon-item";
        item.textContent = `・${text}`;
        panel.append(item);
      }
    }

    function fitStatusItems(panel) {
      for (const item of panel.querySelectorAll(".mpu-grimoire-dungeon-item")) {
        const avail = item.clientWidth;
        const needed = item.scrollWidth;
        if (!avail || needed <= avail) continue;
        const scale = Math.max(0.72, Math.floor((avail / needed) * 100) / 100);
        item.style.fontSize = `${scale}em`;
        item.title = item.textContent.replace(/^・/, "");
      }
    }

    function paginate(list, page, pageSize) {
      const pageCount = Math.max(1, Math.ceil(list.length / pageSize));
      const safePage = ((page % pageCount) + pageCount) % pageCount;
      return {
        slice: list.slice(safePage * pageSize, safePage * pageSize + pageSize),
        safePage,
        pageCount,
      };
    }

    function renderStatus(activeTab = "log", listPage = 0) {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "status";
      menuHost.replaceChildren();
      const save = loadSave(currentCatalog);
      const levelInfo = computeLevel(save.exp);
      const elites = Array.isArray(currentCatalog.elite_enemies) ? currentCatalog.elite_enemies : [];
      const tab = activeTab === "elites" && elites.length > 0 ? "elites" : "log";

      const bar = document.createElement("div");
      bar.className = "mpu-grimoire-dungeon-bar";
      bar.textContent = tab === "elites"
        ? l10n("dungeonElites", "強敵討伐録")
        : l10n("dungeonLogHdr", "冒険の記録");

      let tabsRow = null;
      if (elites.length > 0) {
        const logTabBtn = makeButton(l10n("dungeonTabLog", "記録・魔法"), () => renderStatus("log", 0));
        logTabBtn.setAttribute("aria-pressed", String(tab === "log"));
        const eliteTabBtn = makeButton(l10n("dungeonTabElt", "強敵討伐録"), () => renderStatus("elites", 0));
        eliteTabBtn.setAttribute("aria-pressed", String(tab === "elites"));
        tabsRow = makeRow("mpu-grimoire-dungeon-tabs", logTabBtn, eliteTabBtn);
      }

      const panel = document.createElement("div");
      panel.className = "mpu-grimoire-dungeon-reading mpu-grimoire-dungeon-status";
      const footerButtons = [];
      const pageSize = 5;
      let pager = null;

      if (tab === "elites") {
        const defeatedMap = save.defeated_enemies || {};
        const defeatedCount = elites.filter((e) => (defeatedMap[e.id]?.count | 0) > 0).length;
        pager = paginate(elites, listPage, pageSize);
        const items = pager.slice.map((enemy) => {
          const cnt = defeatedMap[enemy.id]?.count | 0;
          return cnt > 0
            ? `${enemy.name}  ${cnt}${l10n("dungeonTimes", "回")}`
            : `？？？  ${l10n("dungeonUndef", "未討伐")}`;
        });
        fillStatusPanel(panel, [
          `${l10n("dungeonDefeat", "討伐済み")} ${defeatedCount} / ${elites.length}`,
        ], items);
      } else {
        const spells = save.folk_spells
          .map((spellId) => currentCatalog.folk_spells.find((s) => s.id === spellId))
          .filter(Boolean);
        pager = paginate(spells, listPage, pageSize);
        fillStatusPanel(panel, [
          `Lv.${levelInfo.level}  EXP ${levelInfo.exp_into_level}/${levelInfo.exp_for_next}`,
          `${l10n("dungeonGold", "所持金")} ${save.gold}G · ${l10n("dungeonFloor", "最深")} B${save.max_floor}F`,
          `${l10n("dungeonClears", "踏破")} ${save.completed_runs} · ${l10n("dungeonMimics", "ミミック")} ${save.mimic_bites}`,
          `${l10n("dungeonSpells", "民間魔法")} ${save.folk_spells.length}/${currentCatalog.folk_spells.length}`
            + (pager.pageCount > 1 ? `  (${pager.safePage + 1}/${pager.pageCount})` : ""),
        ], pager.slice.map((spell) => spell.name));
      }

      if (pager && pager.pageCount > 1) {
        const last = pager.safePage + 1 >= pager.pageCount;
        footerButtons.push(makeButton(
          last ? l10n("first", "最初へ") : l10n("next", "次へ"),
          () => renderStatus(tab, last ? 0 : pager.safePage + 1),
        ));
      }

      footerButtons.push(makeButton(l10n("back", "戻る"), () => renderEntrance()));
      const footer = makeRow("mpu-grimoire-footer mpu-grimoire-dungeon-footer", ...footerButtons);
      if (tabsRow) menuHost.append(bar, tabsRow, panel, footer);
      else menuHost.append(bar, panel, footer);
      fitStatusItems(panel);
      focusFirstButton();
    }

    function beginSessionWithSeed(regionId, seed, save, tokenMeta) {
      const runContext = tokenMeta?.quiz
        ? { quiz: tokenMeta.quiz, quiz_answer: tokenMeta.quiz.correct_choice }
        : null;
      activeRun = createRunSession(currentCatalog, regionId, seed, save, runContext);
      if (!activeRun) {
        actionLocked = false;
        renderEntrance();
        return;
      }
      activeRun.official = !!tokenMeta?.official;
      activeRun.run_id = tokenMeta?.run_id || "";
      activeRun.run_token = tokenMeta?.run_token || null;
      activeRun.llm_enabled = !!tokenMeta?.llm_enabled;
      renderCurrentNode();
    }

    function startRegion(regionId) {
      if (actionLocked) return;
      if (isSleeping()) {
        hostApi.exitToHome();
        return;
      }
      actionLocked = true;
      const initialSave = loadSave(currentCatalog);

      // Deterministic offline override hook used by Phase 4A/4C tests.
      if (typeof rootScope.__mpuDungeonTestSeed === "number") {
        const testQuiz = rootScope.__mpuDungeonTestQuiz || null;
        beginSessionWithSeed(regionId, rootScope.__mpuDungeonTestSeed >>> 0, initialSave, testQuiz ? { quiz: testQuiz } : null);
        return;
      }

      if (typeof rootScope.mpuFetch !== "function" || !rootScope.mpuRestUrl) {
        beginSessionWithSeed(regionId, generateLocalSeed(), initialSave, null);
        return;
      }

      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      screen = "starting";
      menuHost.replaceChildren();
      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      reading.textContent = "……";
      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("back", "戻る"), () => renderEntrance()),
      );
      menuHost.append(reading, footer);
      menuHost.setAttribute("aria-busy", "true");
      actionLocked = false;

      const startGen = asyncGeneration;
      const reqId = `mpu-grimoire-dungeon-start-${startGen}`;
      const curNum = currentUkagakaNum();
      const url = `${rootScope.mpuRestUrl}grimoire/dungeon/start`;
      const catalogRef = currentCatalog;

      (async () => {
        // Spec §5.2: Flush pending official settlement queue before starting a new run so active_run_id
        // does not supersede an unsettled run still waiting in the browser queue. If pending settlement
        // still fails to sync, block issuing a new official run rather than superseding the prior run.
        const adminStart = isAdminMode();
        const adminUserId = adminStart ? getAdminUserId() : 0;
        if (adminStart) {
          const flushResult = await flushPendingSettlements(catalogRef);
          if (startGen !== asyncGeneration || !menuHost || !rootScope.mpuMenuModeActive) return;
          if (!flushResult.flushed || readPendingQueue(catalogRef.personality, adminUserId).length > 0) {
            pendingRequestId = null;
            menuHost.removeAttribute("aria-busy");
            renderEntrance(l10n("dungeonSync", "前回の探索記録を同期できていません。少し待ってからもう一度お試しください。"));
            return;
          }
        }
        const save = loadSave(catalogRef);
        pendingRequestId = reqId;
        const headers = { "Content-Type": "application/json" };
        if (adminStart) {
          headers["X-WP-Nonce"] = getAdminNonce();
        }
        let response = null;
        try {
          response = await rootScope.mpuFetch(url, {
            method: "POST",
            cache: "no-store",
            timeout: 5000,
            retries: 0,
            requestId: reqId,
            headers,
            body: JSON.stringify({
              cur_num: curNum,
              region_id: regionId,
              gold: save.gold,
              exp: save.exp,
              owned_spells: save.folk_spells,
              completed_landmarks: save.completed_landmarks,
              defeated_enemies: Object.keys(save.defeated_enemies || {}),
            }),
          });
        } catch (_) {
          response = null;
        }
        if (startGen !== asyncGeneration || !menuHost || !rootScope.mpuMenuModeActive) return;
        pendingRequestId = null;
        menuHost.removeAttribute("aria-busy");
        if (isSleeping()) {
          hostApi.exitToHome();
          return;
        }
        const validToken = response
          && typeof response.run_token === "string"
          && response.run_token.length > 0
          && Number.isInteger(response.seed)
          && response.catalog_hash === catalogRef.catalog_hash;
        if (validToken) {
          if (typeof response.effective_language === "string" && response.effective_language) {
            effectiveLang = response.effective_language;
          }
          let runSave = save;
          if (response.official && response.state) {
            runSave = sanitizeSave(response.state, catalogRef);
            if (adminUserId > 0 && getAdminUserId() === adminUserId) {
              officialStates.set(officialScopeKey(catalogRef.personality, adminUserId), runSave);
            }
          }
          // Phase 6 Spec §7.5: Initialize rule state from the exact signed initial_state snapshot returned by /start.
          const sessionInit = response.initial_state && typeof response.initial_state === "object"
            ? {
              ...runSave,
              gold: Number.isInteger(response.initial_state.gold) ? response.initial_state.gold : runSave.gold,
              exp: Number.isInteger(response.initial_state.exp) ? response.initial_state.exp : runSave.exp,
              folk_spells: Array.isArray(response.initial_state.folk_spells) ? response.initial_state.folk_spells : runSave.folk_spells,
              checkpoint_keys: Array.isArray(response.initial_state.checkpoint_keys) ? response.initial_state.checkpoint_keys : runSave.checkpoint_keys,
              completed_landmarks: Array.isArray(response.initial_state.completed_landmarks) ? response.initial_state.completed_landmarks : runSave.completed_landmarks,
              defeated_enemies: Array.isArray(response.initial_state.defeated_enemies) ? response.initial_state.defeated_enemies : runSave.defeated_enemies,
            }
            : runSave;
          beginSessionWithSeed(regionId, response.seed >>> 0, sessionInit, {
            official: !!response.official,
            run_id: typeof response.run_id === "string" ? response.run_id : "",
            run_token: response.run_token,
            llm_enabled: !!response.llm_enabled,
            quiz: response.quiz && typeof response.quiz === "object" ? response.quiz : null,
          });
        } else {
          // Spec §4 & §5.2: when /start fails, play locally with fixed lines (no LLM mid-run, no official save).
          beginSessionWithSeed(regionId, generateLocalSeed(), save, null);
        }
      })();
    }

    function renderCurrentNode() {
      if (checkMidRunSleep()) return;
      cancelPendingAsync();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "node";
      menuHost.replaceChildren();

      const step = activeRun.plan[activeRun.index];
      const save = loadSave(currentCatalog);
      const bar = document.createElement("div");
      bar.className = "mpu-grimoire-dungeon-bar";
      const progressText = document.createElement("span");
      progressText.textContent = `B${step.floor}F · ${activeRun.index + 1}/${activeRun.plan.length}`;
      const rightStat = document.createElement("span");
      rightStat.textContent = step.kind === "elite"
        ? `Lv.${computeLevel(activeRun.exp).level}`
        : `${activeRun.gold}G`;
      bar.append(progressText, rightStat);

      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      const narrationEl = document.createElement("div");
      narrationEl.className = "mpu-grimoire-dungeon-narration";
      const dialogueEl = document.createElement("div");
      dialogueEl.className = "mpu-grimoire-dungeon-dialogue";
      reading.append(narrationEl, dialogueEl);

      const actionButtons = [];
      let narrationText = "";
      let dialogueText = "";

      if (step.kind === "chest") {
        const enc = activeRun.encounters.get(step.encounter_id);
        narrationText = pickLocalizedText(enc.narration, effectiveLang);
        if (activeRun.appraised) {
          const cluePool = step.chest_kind === "mimic" ? enc.appraisal.mimic_clue : enc.appraisal.treasure_clue;
          dialogueText = pickLocalizedLine(cluePool, effectiveLang, flavorRng);
          actionButtons.push(
            makeButton(l10n("dungeonOpen2", "それでも開ける"), () => submitAction("open")),
            makeButton(l10n("dungeonSkip", "素通りする"), () => submitAction("skip")),
          );
        } else {
          dialogueText = pickLocalizedLine(enc.intro_fallback, effectiveLang, flavorRng);
          actionButtons.push(makeButton(l10n("dungeonOpen", "開ける"), () => submitAction("open")));
          if (activeRun.gold >= currentCatalog.appraisal_cost) {
            actionButtons.push(makeButton(
              `${l10n("dungeonCheck", "鑑定")} ${currentCatalog.appraisal_cost}G`,
              () => submitAction("appraise"),
            ));
          } else {
            actionButtons.push(makeButton(l10n("dungeonSkip", "素通りする"), () => submitAction("skip")));
          }
        }
      } else if (step.kind === "encounter" || step.kind === "fixed_event") {
        const source = step.kind === "encounter"
          ? activeRun.encounters.get(step.encounter_id)
          : currentCatalog.fixed_events[step.event_id];
        narrationText = fillSlots(pickLocalizedText(source.narration, effectiveLang), currentCatalog.slots, flavorRng);
        const introPool = step.kind === "fixed_event" && save.total_runs >= 1 && source.revisit_fallback
          ? source.revisit_fallback
          : source.intro_fallback;
        dialogueText = fillSlots(pickLocalizedLine(introPool, effectiveLang, flavorRng), currentCatalog.slots, flavorRng);
        const choices = visibleChoices(source.choices, activeRun.owned_spells);
        for (const ch of choices) {
          actionButtons.push(makeButton(pickLocalizedText(ch.label, effectiveLang), () => submitAction(ch.id)));
        }
      } else if (step.kind === "landmark") {
        const landmark = currentCatalog.landmarks[step.landmark_id];
        const guard = landmark.guardian_encounter || null;
        const isFirst = !activeRun.completed_landmarks.has(step.landmark_id);
        if (isFirst && guard) {
          if (activeRun.guardian_attempts > 0) {
            showEmoji(guard.ineffective_action.emoji);
            narrationText = pickLocalizedText(guard.ineffective_action.narration, effectiveLang);
            const fbPool = activeRun.guardian_attempts >= guard.max_ineffective_attempts
              ? guard.ineffective_action.hint_fallback
              : guard.ineffective_action.fallback;
            dialogueText = pickLocalizedLine(fbPool, effectiveLang, flavorRng);
          } else {
            narrationText = pickLocalizedText(landmark.narration, effectiveLang);
            dialogueText = pickLocalizedLine(guard.intro_fallback, effectiveLang, flavorRng);
          }
          if (activeRun.guardian_attempts < guard.max_ineffective_attempts) {
            actionButtons.push(makeButton(
              pickLocalizedText(guard.ineffective_action.label, effectiveLang),
              () => submitAction(guard.ineffective_action.id),
            ));
          }
          actionButtons.push(makeButton(
            pickLocalizedText(guard.peaceful_action.label, effectiveLang),
            () => submitAction(guard.peaceful_action.id),
          ));
        } else {
          narrationText = pickLocalizedText(landmark.narration, effectiveLang);
          dialogueText = step.name;
          actionButtons.push(makeButton(
            pickLocalizedText(landmark.choice_label, effectiveLang),
            () => submitAction("complete"),
          ));
        }
      } else if (step.kind === "quiz") {
        const quizDef = currentCatalog.quiz_events[step.event_id];
        narrationText = pickLocalizedText(quizDef.narration, effectiveLang);
        const introLine = pickLocalizedLine(quizDef.intro_fallback, effectiveLang, flavorRng);
        dialogueText = activeRun.quiz?.question ? `${introLine}\n${activeRun.quiz.question}` : introLine;
        for (const qChoice of activeRun.quiz?.choices || []) {
          actionButtons.push(makeButton(qChoice.label, () => submitAction(qChoice.id)));
        }
      } else if (step.kind === "elite") {
        const enemy = activeRun.elites.get(step.enemy_id);
        const effLv = computeLevel(activeRun.exp).level;
        const alreadyDefeated = activeRun.defeated_enemies.has(enemy.id);
        showEmoji(enemy.emotion?.intro || null);
        narrationText = `${l10n("dungeonElite", "＊ 強敵出現 ＊")}\n${enemy.name}`;
        const introPool = effLv < (enemy.required_level | 0) && enemy.underlevel_fallback
          ? enemy.underlevel_fallback
          : alreadyDefeated && enemy.reencounter_fallback
            ? enemy.reencounter_fallback
            : enemy.intro_fallback;
        dialogueText = pickLocalizedLine(introPool, effectiveLang, flavorRng);
        // A game fact, not her words: keep it out of the typed line.
        const reqLvEl = document.createElement("div");
        reqLvEl.className = "mpu-grimoire-dungeon-reqlv";
        reqLvEl.textContent = `${l10n("dungeonReqLv", "討伐必要")} Lv.${enemy.required_level}`;
        reading.append(reqLvEl);
        actionButtons.push(
          makeButton(l10n("dungeonFight", "戦う"), () => submitAction("fight")),
          makeButton(l10n("dungeonAvoid", "回避する"), () => submitAction("avoid")),
        );
      } else {
        const empty = currentCatalog.empty_room;
        narrationText = pickLocalizedText(empty.narration, effectiveLang);
        const pool = save.total_runs >= 3 ? empty.revisit_fallback : empty.intro_fallback;
        dialogueText = pickLocalizedLine(pool, effectiveLang, flavorRng);
        actionButtons.push(makeButton(
          pickLocalizedText(empty.choice_label, effectiveLang),
          () => submitAction("proceed"),
        ));
      }

      narrationEl.textContent = narrationText;
      const choicesRow = makeRow("mpu-grimoire-dungeon-actions", ...actionButtons);
      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("dungeonLeave", "帰る"), () => retreatAndSettle()),
      );
      menuHost.append(bar, reading, choicesRow, footer);
      typeDialogue(dialogueEl, dialogueText);
      startSleepWatcher();
      focusFirstButton();
    }

    function submitAction(action) {
      if (actionLocked || !activeRun) return;
      if (checkMidRunSleep()) return;
      actionLocked = true;
      const result = applyRunAction(activeRun, action);
      if (!result.ok) {
        actionLocked = false;
        return;
      }
      if (result.subStep) {
        renderCurrentNode();
        return;
      }
      const step = result.step;
      const encounterId = step.kind === "chest" || step.kind === "encounter"
        ? step.encounter_id
        : step.kind === "fixed_event" || step.kind === "quiz"
          ? step.event_id
          : step.kind === "landmark"
            ? step.landmark_id
            : step.kind === "elite"
              ? step.enemy_id
              : "empty_room";
      const viewMeta = {
        stepIndex: activeRun.index,
        planLength: activeRun.plan.length,
        goldAfter: activeRun.gold,
        clearKeyName: activeRun.region.clear_key_name,
        run_id: activeRun.run_id || "",
        run_token: activeRun.run_token || null,
        llm_enabled: !!activeRun.llm_enabled,
        stepIndexInLog: activeRun.steps_log.length - 1,
        stepsLogSnapshot: activeRun.steps_log.map((entry) => ({ node_id: entry.node_id, action: entry.action })),
        encounterId,
      };
      // Settle immediately upon terminal resolution (landmark clear, trap warp, or elite rescue) so switching
      // to chat or navigating away before clicking "結果へ" never drops rewards, keys, or prior defeats.
      let settledSummary = null;
      if (activeRun.teleported || activeRun.rescued || activeRun.completed) {
        const endReason = activeRun.teleported ? "trap" : activeRun.rescued ? "rescued" : "complete";
        settledSummary = settleActiveRun(endReason);
        if (settledSummary) viewMeta.goldAfter = settledSummary.gold;
      }
      renderStepResult(result, viewMeta, settledSummary);
    }

    function renderStepResult(result, viewMeta, settledSummary = null) {
      if (checkMidRunSleep()) return;
      cancelPendingAsync();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "result";
      menuHost.replaceChildren();

      const { step, outcome, record } = result;
      showEmoji(outcome.emoji);

      const bar = document.createElement("div");
      bar.className = "mpu-grimoire-dungeon-bar";
      const left = document.createElement("span");
      left.textContent = `B${step.floor}F · ${viewMeta.stepIndex}/${viewMeta.planLength}`;
      const right = document.createElement("span");
      right.textContent = `${viewMeta.goldAfter}G`;
      bar.append(left, right);

      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      const narrationEl = document.createElement("div");
      narrationEl.className = "mpu-grimoire-dungeon-narration";
      narrationEl.textContent = fillSlots(
        pickLocalizedText(outcome.narration, effectiveLang),
        currentCatalog.slots,
        flavorRng,
      );

      const dialogueEl = document.createElement("div");
      dialogueEl.className = "mpu-grimoire-dungeon-dialogue";
      const pool = record.duplicate_spell && outcome.duplicate_fallback
        ? outcome.duplicate_fallback
        : outcome.fallback;
      const line = fillSlots(pickLocalizedLine(pool, effectiveLang, flavorRng), currentCatalog.slots, flavorRng);

      const deltaParts = [];
      if (record.gold_change !== 0) deltaParts.push(`G ${formatSigned(record.gold_change)}`);
      if (record.exp_change !== 0) deltaParts.push(`EXP ${formatSigned(record.exp_change)}`);
      if (record.mimic_bite) deltaParts.push(`${l10n("dungeonMimics", "ミミック")} +1`);
      if (record.dropped_spell) {
        const spell = currentCatalog.folk_spells.find((s) => s.id === record.dropped_spell);
        if (spell) deltaParts.push(`✦ ${spell.name}`);
      }
      if (record.granted_key) {
        const keyName = viewMeta.clearKeyName || record.granted_key;
        deltaParts.push(`🗝 ${keyName}`);
      }

      reading.append(narrationEl, dialogueEl);
      if (deltaParts.length) {
        const deltaEl = document.createElement("div");
        deltaEl.className = "mpu-grimoire-dungeon-delta";
        deltaEl.textContent = deltaParts.join(" · ");
        reading.append(deltaEl);
      }
      if (step.kind === "elite" && record.action === "fight" && !record.rescued && !settledSummary) {
        const saveHint = document.createElement("div");
        saveHint.className = "mpu-grimoire-dungeon-note";
        saveHint.textContent = l10n("dungeonHint", "帰るか、最後まで進むと記録されるよ。");
        reading.append(saveHint);
      }

      const isEnding = !!settledSummary;
      const footerButtons = [
        makeButton(
          isEnding ? l10n("dungeonResult", "結果へ") : l10n("next", "次へ"),
          () => {
            if (checkMidRunSleep()) return;
            actionLocked = true;
            if (isEnding) {
              renderSettlement(settledSummary);
            } else {
              renderCurrentNode();
            }
          },
        ),
      ];
      if (!isEnding) {
        footerButtons.push(makeButton(l10n("dungeonLeave", "帰る"), () => retreatAndSettle()));
      }
      const footer = makeRow("mpu-grimoire-footer mpu-grimoire-dungeon-footer", ...footerButtons);
      menuHost.append(bar, reading, footer);
      startSleepWatcher();
      focusFirstButton();

      const canNarrate = !!viewMeta.run_token
        && !!viewMeta.llm_enabled
        && typeof rootScope.mpuFetch === "function"
        && !!rootScope.mpuRestUrl
        && step.kind !== "landmark"
        && step.kind !== "empty_room"
        && !(step.kind === "elite" && record.outcome_id !== "first_victory" && record.outcome_id !== "victory" && record.outcome_id !== "rescued")
        && !(step.kind === "chest" && record.action === "skip");

      if (!canNarrate) {
        typeDialogue(dialogueEl, line);
        return;
      }

      dialogueEl.textContent = "……";
      menuHost.setAttribute("aria-busy", "true");
      const narrateGen = asyncGeneration;
      const reqId = `mpu-grimoire-dungeon-narrate-${narrateGen}`;
      pendingRequestId = reqId;

      rootScope.mpuFetch(`${rootScope.mpuRestUrl}grimoire/narrate`, {
        method: "POST",
        cache: "no-store",
        timeout: 8500,
        retries: 0,
        requestId: reqId,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          run_token: viewMeta.run_token,
          step_index: viewMeta.stepIndexInLog,
          steps_log: viewMeta.stepsLogSnapshot,
          node_id: record.node_id,
          encounter_id: viewMeta.encounterId,
          outcome_id: record.outcome_id,
        }),
      }).catch(() => null).then((response) => {
        if (narrateGen !== asyncGeneration || screen !== "result" || !menuHost || !rootScope.mpuMenuModeActive || isSleeping()) {
          return;
        }
        pendingRequestId = null;
        menuHost.removeAttribute("aria-busy");
        const spoken = response && typeof response.line === "string" ? response.line.trim() : "";
        if (spoken) {
          typeDialogue(dialogueEl, spoken);
          return;
        }
        const stopReasons = new Set(["daily_run_quota", "site_daily_cap", "llm_disabled"]);
        if (response && stopReasons.has(response.reason) && activeRun && activeRun.run_id === viewMeta.run_id) {
          activeRun.llm_enabled = false;
        }
        typeDialogue(dialogueEl, line);
      });
    }

    function retreatAndSettle() {
      if (actionLocked || !activeRun) return;
      actionLocked = true;
      const summary = settleActiveRun("retreat");
      if (summary && summary.has_activity) renderSettlement(summary);
      else renderEntrance();
    }

    function renderSettlement(summary) {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      activeSettlementView = null;
      screen = "settlement";
      menuHost.replaceChildren();

      const bar = document.createElement("div");
      bar.className = "mpu-grimoire-dungeon-bar";
      bar.textContent = summary.status === "completed"
        ? l10n("dungeonClear", "探索完了")
        : summary.status === "teleported"
          ? l10n("dungeonWarp", "玄関へ転移")
          : summary.status === "rescued"
            ? l10n("dungeonRescue", "救援帰還")
            : l10n("dungeonBack", "帰還");

      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading mpu-grimoire-dungeon-status";
      const summaryEl = document.createElement("div");
      const lines = [
        `${summary.region_name} · B${summary.floor_reached}F`,
        `${l10n("dungeonGold", "所持金")} ${summary.gold}G (${formatSigned(summary.gold_delta)}G)`,
        `EXP ${formatSigned(summary.exp_delta)} · Lv.${summary.level}${summary.leveled_up ? " UP!" : ""}`,
      ];
      const defeatedIds = Object.keys(summary.defeated_enemies || {});
      if (defeatedIds.length) {
        const eliteNames = defeatedIds
          .map((id) => (currentCatalog.elite_enemies || []).find((e) => e.id === id)?.name || id)
          .join("、");
        lines.push(`⚔ ${eliteNames}`);
      }
      if (summary.found_spells.length) {
        const names = summary.found_spells
          .map((id) => currentCatalog.folk_spells.find((s) => s.id === id)?.name || id)
          .join("、");
        lines.push(`✦ ${names}`);
      }
      if (summary.granted_keys.length) {
        lines.push(`🗝 ${summary.clear_key_name || summary.granted_keys[0]}`);
      }
      summaryEl.textContent = lines.join("\n");
      reading.append(summaryEl);

      // Phase 5B: Speak newly unlocked title award line once on settlement and ACK immediately.
      const awardEl = document.createElement("div");
      awardEl.className = "mpu-grimoire-dungeon-award";
      const bufferedAward = summary.run_id ? runSettlementAwards.get(summary.run_id) : null;
      if (bufferedAward && !isSleeping()) {
        runSettlementAwards.delete(summary.run_id);
        presentSettlementAward(awardEl, bufferedAward);
        reading.append(awardEl);
      } else if (summary.official && summary.run_id && !isSleeping()) {
        awardEl.hidden = true;
        reading.append(awardEl);
        activeSettlementView = { runId: summary.run_id, awardEl };
      }

      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("timerAgain", "もう一度"), () => startRegion(summary.region_id)),
        makeButton(l10n("back", "戻る"), () => renderEntrance()),
      );
      menuHost.append(bar, reading, footer);
      focusFirstButton();
    }

    function mount(hostElement, api) {
      cleanup("remount");
      menuHost = hostElement;
      hostApi = api;
      const gen = ++asyncGeneration;
      const charGen = rootScope.mpuCharacterGeneration || 0;
      const cached = catalogCache.get(charGen);

      const finishMount = async (entry) => {
        if (gen !== asyncGeneration || !menuHost || !rootScope.mpuMenuModeActive) return;
        if (isSleeping()) {
          hostApi.exitToHome();
          return;
        }
        if (!entry.available || !entry.catalog) {
          renderUnavailable();
          return;
        }
        currentCatalog = entry.catalog;
        effectiveLang = entry.lang || "ja";
        if (isAdminMode()) {
          await flushPendingSettlements(currentCatalog);
          await fetchOfficialState(currentCatalog);
          if (gen !== asyncGeneration || !menuHost || !rootScope.mpuMenuModeActive) return;
          if (isSleeping()) {
            hostApi.exitToHome();
            return;
          }
        }
        renderEntrance();
      };

      if (cached) {
        if (!isAdminMode()) {
          if (!cached.available || !cached.catalog) {
            renderUnavailable();
            return;
          }
          currentCatalog = cached.catalog;
          effectiveLang = cached.lang || "ja";
          renderEntrance();
          return;
        }
        screen = "loading";
        menuHost.replaceChildren();
        const loadingEl = document.createElement("div");
        loadingEl.className = "mpu-grimoire-dungeon-reading";
        loadingEl.textContent = "……";
        menuHost.append(loadingEl);
        menuHost.setAttribute("aria-busy", "true");
        finishMount(cached);
        return;
      }

      screen = "loading";
      menuHost.replaceChildren();
      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      reading.textContent = "……";
      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("back", "戻る"), () => hostApi.exitToHome()),
      );
      menuHost.append(reading, footer);
      menuHost.setAttribute("aria-busy", "true");

      const curNum = currentUkagakaNum();
      const reqId = `mpu-grimoire-dungeon-catalog-${gen}`;
      pendingRequestId = reqId;
      const url = `${rootScope.mpuRestUrl}grimoire/dungeon/catalog?cur_num=${encodeURIComponent(curNum)}`;
      rootScope.mpuFetch(url, {
        method: "GET",
        cache: "no-store",
        timeout: 5000,
        retries: 0,
        requestId: reqId,
      }).catch(() => null).then((response) => {
        if (gen !== asyncGeneration || !menuHost || !rootScope.mpuMenuModeActive) return;
        pendingRequestId = null;
        menuHost.removeAttribute("aria-busy");
        const entry = {
          available: !!response?.available && !!response?.catalog,
          catalog: response?.catalog || null,
          lang: response?.effective_language || "ja",
        };
        if (response) catalogCache.set(charGen, entry);
        finishMount(entry);
      });
    }

    function handleBack() {
      if (actionLocked) return true;
      if (screen === "node" || screen === "result") {
        if (activeRun) retreatAndSettle();
        else renderEntrance();
        return true;
      }
      if (screen === "sleeping") {
        actionLocked = true;
        settleActiveRun("sleep");
        hostApi?.exitToHome();
        return true;
      }
      if (screen === "starting" || screen === "status" || screen === "settlement") {
        renderEntrance();
        return true;
      }
      hostApi?.exitToHome();
      return true;
    }

    // Single unified exit cleanup path (Spec §2.3): never leaves stale timers, typewriters, or active runs.
    function cleanup() {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      activeSettlementView = null;
      activeRun = null;
      screen = null;
    }

    function init(hash) {
      siteHash = hash || "";
    }

    function getDebugState() {
      return {
        screen,
        siteHash,
        activeRun: activeRun ? summarizeSession(activeRun) : null,
        officialMode: isAdminMode(),
        adminUserId: getAdminUserId(),
        officialRun: !!activeRun?.official,
        pendingCount: currentCatalog ? readPendingQueue(currentCatalog.personality).length : 0,
        runTokenActive: !!activeRun?.run_token,
        llmEnabled: !!activeRun?.llm_enabled,
        lastSummary,
        storageUnavailable,
        sleepWatchActive: sleepWatchTimer !== null,
      };
    }

    return {
      init,
      mount,
      handleBack,
      cleanup,
      getDebugState,
      canAnnounceTitles: isAdminMode,
      fetchPendingTitleAnnouncement,
      ackTitleAnnouncements,
      // Exported deterministic engine functions for cross-language verification & Phase 4B/5A reuse.
      createMulberry32,
      weightedPick,
      rollRange,
      computeLevel,
      visibleChoices,
      generatePlan,
      createRunSession,
      applyRunAction,
      summarizeSession,
      replayRun,
      fillSlots,
      mergeSaveWithLedger,
      isPermanentProgressErrorCode,
    };
  }

  const dungeon = createDungeonController();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = dungeon;
  } else {
    rootScope.mpuSecretDungeon = dungeon;
  }
})(typeof window !== "undefined" ? window : globalThis);

// ========== ukagaka-secret-menu.js ==========
/** The grimoire borrows the main bubble while keeping its controls and preferences separate. */
window.mpuSecretMenu = (() => {
  const secret = "/frieren";
  const themes = ["default", "sapphire", "crimson", "forest"];
  const speeds = [70, 40, 20, 0];
  let root, ghost, box, menu, dock, toggle, message, cancelButton, cancelLabel, siteTheme, storageKey;
  let listeners, observer;
  let storageUnavailable = false;
  const memory = new Map();
  let unlocked = false, restoreHidden, returnFocus, view, opening;
  let openingLine, openingRequested, openingPending, openingTyped;
  let suppressTitleAnnouncement = false;
  let pendingTitleAck = null;
  let openingScene = Math.floor(Math.random() * 6);
  let progress = 0, lastKeyAt = 0, storyPage = 0, previewTimer = null, resumeMessage = null;
  let timerScreen;
  let commandPending = false, commandGeneration = 0;
  let pulseGeneration = 0, pulseRunId = null;

  function cancelPulseReading() {
    if (pulseRunId !== null && pulseRunId === mpuTypewriterRunId) mpu_cancelTypewriter();
    pulseRunId = null;
  }

  function effectDuration() {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : 400;
  }

  function cancelCommand() {
    commandGeneration += 1;
    commandPending = false;
    jQuery(box).stop(true, false).css("opacity", "");
  }

  function fadeInBubble() {
    const duration = effectDuration();
    // Start at zero even if a prior show/hide animation left jQuery's fade state behind.
    if (duration) jQuery(box).css("opacity", 0).fadeTo(duration, 1);
  }

  // Keep menu ownership until the fade finishes. Navigation or a handoff cancels the command.
  function runCommand(action) {
    if (commandPending || !window.mpuMenuModeActive) return;
    const duration = effectDuration();
    if (!duration) return action();
    clearTimeout(previewTimer);
    previewTimer = null;
    commandPending = true;
    const generation = ++commandGeneration;
    const $box = jQuery(box).stop(true, true);
    $box.fadeOut(duration, () => {
      if (generation !== commandGeneration || !window.mpuMenuModeActive || !box.isConnected) return;
      commandPending = false;
      // Restore display synchronously before the command decides whether to keep the bubble.
      $box.show();
      action();
      if ($box.is(":visible")) {
        mpu_showmsg(0);
        fadeInBubble();
      }
    });
  }

  function label(key, fallback) {
    return window.mpuL10n?.secretMenu?.[key] || fallback;
  }

  function read(key) {
    if (storageUnavailable) return memory.get(key) ?? null;
    try {
      const value = localStorage.getItem(storageKey + key);
      memory.set(key, value);
      return value;
    }
    catch (_) { storageUnavailable = true; return memory.get(key) ?? null; }
  }

  function save(key, value) {
    memory.set(key, value);
    if (storageUnavailable) return;
    try {
      if (value === null) localStorage.removeItem(storageKey + key);
      else localStorage.setItem(storageKey + key, value);
    } catch (_) { storageUnavailable = true; }
  }

  function button(text, action, options = {}) {
    const element = document.createElement("button");
    element.type = "button";
    element.textContent = text;
    if (options.reason) {
      element.setAttribute("aria-disabled", "true");
      element.setAttribute("aria-description", options.reason);
      element.title = options.reason;
    } else {
      element.addEventListener("click", (event) => {
        if (commandPending) {
          event.stopPropagation();
          return;
        }
        if (options.fade) runCommand(() => action(event));
        else action(event);
      });
    }
    return element;
  }

  function row(...children) {
    const element = document.createElement("div");
    element.className = "mpu-grimoire-row";
    element.append(...children);
    return element;
  }

  function visible() {
    return root?.isConnected && !window.mpuRobotHideRequested && !jQuery(ghost).is(":hidden");
  }

  function syncDock() {
    if (!toggle) return;
    toggle.hidden = !unlocked || !visible();
    const anchor = !toggle.hidden && window.mpuFrierenManager?.getDecorationAnchor?.("staff", "grimoire");
    const parent = anchor || dock;
    if (toggle.parentNode !== parent) {
      const focused = document.activeElement === toggle;
      parent.append(toggle);
      if (focused) toggle.focus({ preventScroll: true });
    }
    toggle.classList.toggle("is-orb", !!anchor);
    toggle.setAttribute("aria-expanded", String(!!window.mpuMenuModeActive));
    const state = window.mpuSecretTimer?.getState();
    const title = label("title", "秘密の魔導書");
    const activity = state?.completed ? label("timerDone", "完了") : state ? timerLabel(state.kind) : "";
    if (state) toggle.dataset.activity = state.completed ? "tea-ready" : state.kind;
    else delete toggle.dataset.activity;
    const description = activity ? `${title} · ${activity}` : title;
    toggle.title = description;
    toggle.setAttribute("aria-label", description);
  }

  function canOpen() {
    return visible() && !document.hidden && getComputedStyle(box).visibility === "visible"
      && (!window.mpuChatModeActive || box.classList.contains("chat-mode"))
      && !mpuChatRequesting && !window.mpuWakeRequestPromise && !mpuIsInteractionDialogActive()
      && !mpuHasMessageBlock("frieren-gift");
  }

  function open(source, page = "home", { isFirstUnlock = false } = {}) {
    if (window.mpuMenuModeActive || !canOpen()) return false;
    const $box = jQuery(box).stop(true, true);
    restoreHidden = $box.is(":hidden");
    returnFocus = source;
    if (window.mpuChatModeActive) mpu_toggleChatMode(false, { handoffToMenu: true });
    else window.mpuChatGeneration += 1;
    if (window.mpuChatExitBlocking) {
      window.mpuChatExitBlocking = false;
      mpuReleaseMessageBlock("chat-exit");
    }
    window.mpuMenuModeActive = true;
    window.mpuSecretTimer?.updateTeaBubble();
    stopAutoTalk();
    window.mpuStoryTalk?.cancel("menu");
    window.mpuFrierenManager?.closeGiftPicker?.();
    mpuClearStreamBadge();

    storyPage = 0;
    const sleeping = mpu_isUnawokenSleepMode();
    if (sleeping) {
      opening = "……";
    } else {
      const greetings = [label("opening", "何をしようか。"), label("otherOpening", "少し寄り道しようか。")];
      opening = greetings[Math.floor(Math.random() * greetings.length)];
    }
    openingRequested = false;
    openingPending = false;
    openingTyped = sleeping;
    pendingTitleAck = null;
    suppressTitleAnnouncement = isFirstUnlock || page !== "home";
    // Remove the current dialogue first, then show synchronously before render() so initial focus works.
    $box.hide();
    box.classList.add("menu-mode");
    mpu_showmsg(0);
    syncDock();
    render(page);
    fadeInBubble();
    return true;
  }

  function unlockAndOpen(source) {
    const isFirstUnlock = !unlocked;
    if (!open(source, "home", { isFirstUnlock })) return false;
    unlocked = true;
    const wasUnavailable = storageUnavailable;
    save("unlocked", "1");
    if (!wasUnavailable && storageUnavailable) {
      render("home");
      fadeInBubble();
    }
    syncDock();
    return true;
  }

  function consumeInputIfSecret() {
    if (!window.mpuChatModeActive) return false;
    const input = document.getElementById("mpu_user_input");
    if (input?.value.trim().toLowerCase() !== secret) return false;
    // A busy chat consumes the command locally and keeps the active reply intact.
    if (!mpuChatRequesting && unlockAndOpen(input)) input.value = "";
    return true;
  }

  function close({ forChat = false, hideBubble = false } = {}) {
    if (!window.mpuMenuModeActive) return;
    cancelCommand();
    cancelPulseReading();
    window.mpuSecretDungeon?.cleanup("close");
    pulseGeneration += 1;
    menu.removeAttribute("aria-busy");
    window.mpuMenuModeActive = false;
    window.mpuChatGeneration += 1;
    const wasPlaying = view === "playing";
    view = null;
    if (wasPlaying) window.mpuStoryTalk?.cancel("menu-closed");
    restoreStoryMessage();
    clearTimeout(previewTimer);
    pendingTitleAck = null;
    jQuery(box).stop(true, true);
    box.classList.remove("menu-mode", "menu-story-playing");
    menu.hidden = true;
    cancelButton.setAttribute("aria-label", cancelLabel);
    cancelButton.title = cancelLabel;
    mpuSyncOkButtonLabel();
    const keepBubbleHidden = restoreHidden || hideBubble;
    if (keepBubbleHidden) mpu_hidemsg(0);
    syncDock();
    if (!forChat && visible() && !document.hidden) {
      if (!mpuMessageBlocking) startAutoTalk({ keepBubbleHidden });
      if (returnFocus?.isConnected && returnFocus.getClientRects().length) returnFocus.focus();
      else if (toggle && !toggle.hidden) toggle.focus();
    }
    returnFocus = null;
    window.mpuSecretTimer?.updateReading();
    window.mpuSecretTimer?.updateTeaBubble();
  }

  // Closing by hand leaves no bubble behind; Auto Talk then starts from an empty stage.
  function dismiss() {
    close({ hideBubble: true });
  }

  function currentStories() {
    const store = mpuGetDialogStore();
    if (store?.storiesGeneration !== window.mpuCharacterGeneration || store.stories?.enabled === false) return [];
    return store.stories?.stories ?? [];
  }

  function changeTheme(theme) {
    root.dataset.mpuDialogTheme = theme || siteTheme;
    save("theme", theme);
  }

  function restoreStoryMessage() {
    if (!resumeMessage) return;
    const { children, scroll, placeholder, visibility } = resumeMessage;
    resumeMessage = null;
    message.replaceChildren(...children);
    message.style.visibility = visibility;
    message.scrollTop = scroll;
    if (placeholder === null) message.removeAttribute("data-mpu-placeholder");
    else message.setAttribute("data-mpu-placeholder", placeholder);
  }

  function playStory(id) {
    if (mpu_isUnawokenSleepMode() || mpuIsInteractionDialogActive()
        || mpuHasMessageBlock("frieren-gift")) return;
    resumeMessage = {
      children: Array.from(message.childNodes), scroll: message.scrollTop,
      placeholder: message.getAttribute("data-mpu-placeholder"), visibility: message.style.visibility,
    };
    view = "playing";
    menu.hidden = true;
    box.classList.replace("menu-mode", "menu-story-playing");
    setCancelLabel(label("stopStory", "追憶を止める"));
    mpuSyncOkButtonLabel();
    const started = window.mpuStoryTalk?.playById(mpuGetDialogStore(), id, {
      onFinish(outcome) {
        if (view !== "playing") return;
        restoreStoryMessage();
        if (outcome === "completed" || outcome === "menu-stop") render("stories");
        else close();
      },
    });
    if (!started) {
      restoreStoryMessage();
      render("stories");
    } else if (view === "playing") {
      cancelButton.focus();
    }
  }

  function back() {
    if (!window.mpuMenuModeActive) return false;
    if (commandPending) return true;
    if (view === "playing") window.mpuStoryTalk.cancel("menu-stop");
    else if (view === "home") runCommand(dismiss);
    else if (view === "pulse") runCommand(() => render("home"));
    else if (view === "dungeon") window.mpuSecretDungeon?.handleBack();
    else if (view === "timer-choices" && window.mpuSecretTimer.getState()) render("timer");
    else render("home");
    return true;
  }

  function handleOk() {
    if (view === "playing") back();
    return !!window.mpuMenuModeActive;
  }

  function setCancelLabel(text) {
    cancelButton.setAttribute("aria-label", text);
    cancelButton.title = text;
  }

  function render(nextView) {
    cancelCommand();
    cancelPulseReading();
    window.mpuSecretDungeon?.cleanup("render");
    pulseGeneration += 1;
    menu.removeAttribute("aria-busy");
    clearTimeout(previewTimer);
    menu.replaceChildren();
    menu.hidden = false;
    box.classList.remove("menu-story-playing");
    box.classList.add("menu-mode");
    setCancelLabel(nextView === "home" ? label("close", "閉じる") : label("back", "戻る"));
    mpuSyncOkButtonLabel();
    view = nextView;
    menu.dataset.view = view;
    if (view === "home") renderHome();
    else if (view === "stories") renderStories();
    else if (view === "pulse") renderPulse();
    else if (view === "dungeon") renderDungeon();
    else if (view === "timer" || view === "timer-choices") renderTimer();
    else renderSettings();
    menu.querySelector('button:not([aria-disabled="true"])')?.focus();
  }

  function renderHome() {
    const sleeping = mpu_isUnawokenSleepMode();
    const sleepReason = label("sleeping", "……いまは寝ているみたい");
    const storyReason = sleeping ? sleepReason
      : currentStories().length ? "" : label("noStory", "辿れる追憶がない");
    const timerReason = sleeping ? sleepReason : "";
    const unavailable = { reason: label("unavailable", "まだ読めないページ") };
    if (sleeping) {
      opening = "……";
      openingPending = false;
      openingTyped = true;
    } else if (!openingRequested) {
      requestOpening();
    }
    openingLine = document.createElement("span");
    openingLine.className = "mpu-grimoire-opening-line";
    menu.append(
      row(openingLine),
      row(button(label("stories", "追憶紀行"), () => render("stories"), { reason: storyReason }),
          button(label("settings", "術式調整"), () => render("settings"))),
      row(button(label("pulse", "魔力感知"), () => {
        // Check again after the fade: she may have fallen asleep while it was running.
        render(mpu_isUnawokenSleepMode() ? "home" : "pulse");
      }, { reason: sleeping ? sleepReason : "", fade: true }),
          button(label("timer", "茶香読書"), () => render("timer"), { reason: timerReason })),
      row(button(label("explore", "迷宮探索"), () => {
        render(mpu_isUnawokenSleepMode() ? "home" : "dungeon");
      }, { reason: sleeping ? sleepReason : window.mpuSecretDungeon ? "" : unavailable.reason, fade: true }),
          button(label("close", "閉じる"), dismiss, { fade: true })),
    );
    showOpening();
    if (storageUnavailable) menu.append(row(label("temporary", "このページだけ")));
  }

  function requestLlmOpening(generation) {
    const isFrieren = window.mpuPersonalityId === "Frieren" || mpuGetDialogStore()?.stories?.personality === "Frieren";
    if (!window.mpuAiEnabled || !isFrieren || mpu_isUnawokenSleepMode()) {
      openingPending = false;
      if (view === "home" && openingLine?.isConnected) showOpening();
      return;
    }
    openingPending = true;
    const body = new FormData();
    body.append("cur_num", mpuGetCurrentUkagakaNum());
    openingScene = (openingScene + 1 + Math.floor(Math.random() * 5)) % 6;
    body.append("scene", String(openingScene));
    mpuFetch(`${mpuRestUrl}grimoire/opening`, {
      method: "POST", body, timeout: 5000, retries: 0, dedupe: true, requestId: "mpu-grimoire-opening",
    }).catch(() => null).then((response) => {
      if (!window.mpuMenuModeActive || generation !== window.mpuChatGeneration) return;
      openingPending = false;
      if (typeof response?.line === "string" && response.line.trim()) opening = response.line.trim();
      if (view === "home" && openingLine?.isConnected) showOpening();
    });
  }

  function requestOpening() {
    openingRequested = true;
    if (mpu_isUnawokenSleepMode()) return;
    const generation = window.mpuChatGeneration;
    const dungeonApi = window.mpuSecretDungeon;
    // Phase 5B (§5.4.2): Admin opening on home checks pending title announcements first and replaces
    // the opening line (skipping the opening LLM call) when present. Skipped while sleeping, on
    // first-time /frieren unlock, or when opening directly into a non-home activity view.
    if (!suppressTitleAnnouncement && dungeonApi?.canAnnounceTitles?.() && typeof dungeonApi.fetchPendingTitleAnnouncement === "function") {
      openingPending = true;
      dungeonApi.fetchPendingTitleAnnouncement().catch(() => null).then((announcement) => {
        if (!window.mpuMenuModeActive || generation !== window.mpuChatGeneration || mpu_isUnawokenSleepMode()) return;
        if (announcement && typeof announcement.full_line === "string" && announcement.full_line.trim()) {
          openingPending = false;
          if (view !== "home") return;
          opening = announcement.full_line.trim();
          pendingTitleAck = { titleIds: announcement.title_ids || [] };
          showOpening();
          return;
        }
        requestLlmOpening(generation);
      });
      return;
    }
    requestLlmOpening(generation);
  }

  function formatLabel(key, fallback, ...values) {
    let index = 0;
    return label(key, fallback).replace(/%(?:(\d+)\$)?s/g, (_, position) => String(values[position ? Number(position) - 1 : index++] ?? ""));
  }

  function deviceTraits() {
    // Transmit only broad impressions; raw device measurements stay in this browser.
    const cores = navigator.hardwareConcurrency;
    const memory = navigator.deviceMemory;
    const navigation = performance.getEntriesByType?.("navigation")?.[0];
    const duration = navigation?.loadEventEnd > 0 ? navigation.loadEventEnd - navigation.startTime : 0;
    return {
      circuits: Number.isSafeInteger(cores) && cores > 0 ? cores <= 2 ? "low" : cores < 8 ? "medium" : "high" : "unknown",
      crystal: Number.isFinite(memory) && memory > 0 ? memory <= 2 ? "low" : memory < 8 ? "medium" : "high" : "unknown",
      casting: Number.isFinite(duration) && duration > 0 ? duration > 3000 ? "low" : duration > 1500 ? "medium" : "high" : "unknown",
    };
  }

  function pulseAvailable(data) {
    const count = (key) => Number.isSafeInteger(data?.[key]) && data[key] >= 0;
    if (data?.source === "slimstat") return count("online") && count("visits_7d")
      && (data.top_country_7d === null || (typeof data.top_country_7d === "string" && data.top_country_7d.length <= 80));
    return data?.source === "site" && count("posts") && count("comments")
      && (count("days_since_post") || data.days_since_post === -1);
  }

  function pulseFallback(data, traits) {
    const parts = [];
    if (!pulseAvailable(data)) parts.push(label("pulseUnknown", "この地の気配は、今はうまく読み取れないね。"));
    else if (data.source === "slimstat") {
      parts.push(formatLabel("pulseRecent", "最近30分ほどの間に訪ねた旅人は%s人。", data.online),
        formatLabel("pulseWeek", "この七日間の来訪は%s回だね。", data.visits_7d),
        data.top_country_7d ? formatLabel("pulseCountry", "一番多い出身地は%sみたい。", data.top_country_7d)
          : label("pulseNoOrigin", "出身地までは、まだ読み取れないね。"));
    } else {
      parts.push(formatLabel("pulseRecords", "この地の書庫には%1$s冊の記録と、%2$sの言葉が残っている。", data.posts, data.comments),
        data.days_since_post === -1 ? label("pulseNoPost", "新しい記録はまだないみたい。")
          : formatLabel("pulseLastPost", "新しい記録は%s日前のものだね。", data.days_since_post));
    }
    const descriptions = {
      circuits: { low: label("pulseCircuitL", "回路は控えめ"), medium: label("pulseCircuitM", "回路は安定"), high: label("pulseCircuitH", "回路は余裕がある") },
      crystal: { low: label("pulseCrystalL", "記憶水晶は小ぶり"), medium: label("pulseCrystalM", "記憶水晶は程よい"), high: label("pulseCrystalH", "記憶水晶は広々") },
      casting: { low: label("pulseCastingL", "術式はゆっくり"), medium: label("pulseCastingM", "術式は落ち着いている"), high: label("pulseCastingH", "術式は軽やか") },
    };
    const device = Object.entries(traits).map(([key, value]) => descriptions[key]?.[value]).filter(Boolean);
    if (device.length) parts.push(formatLabel("pulseDevice", "君の魔導具は、%sという感じかな。", device.join("、")));
    parts.push(label("pulseSteady", "……まあまあの魔力ね。"));
    return parts.join("\n");
  }

  function renderPulse() {
    const generation = pulseGeneration;
    const traits = deviceTraits();
    const character = mpuGetCurrentUkagakaNum();
    const reading = document.createElement("div");
    reading.className = "mpu-grimoire-pulse-reading";
    reading.textContent = "……";
    reading.setAttribute("role", "status");
    const footer = row(button(label("back", "戻る"), back));
    footer.classList.add("mpu-grimoire-footer", "mpu-grimoire-pulse-footer");
    menu.append(reading, footer);
    menu.setAttribute("aria-busy", "true");

    function current() {
      if (!window.mpuMenuModeActive || view !== "pulse" || generation !== pulseGeneration) return false;
      if (mpu_isUnawokenSleepMode()) {
        runCommand(() => render("home"));
        return false;
      }
      return true;
    }

    function speak(line) {
      if (!current()) return;
      const escaped = document.createElement("span");
      escaped.textContent = line;
      pulseRunId = mpu_typewriter(escaped.innerHTML.replace(/\n/g, "<br>"), jQuery(reading), null, {
        onComplete() { if (current()) menu.removeAttribute("aria-busy"); },
      });
    }

    // The narration response carries the server's report, so the counts are read once per visit.
    // Only when that request fails does the public report supply the facts for the fixed reading.
    async function readFacts() {
      try {
        return await mpuFetch(`${mpuRestUrl}grimoire/pulse`, {
          method: "GET", cache: "no-store", timeout: 5000, retries: 0,
          requestId: `mpu-grimoire-pulse-${generation}`,
        });
      } catch (_) {
        return null;
      }
    }

    (async () => {
      if (window.mpuAiEnabled) {
        const body = new FormData();
        body.append("cur_num", character);
        for (const [key, value] of Object.entries(traits)) body.append(key, value);
        let response = null;
        try {
          response = await mpuFetch(`${mpuRestUrl}grimoire/pulse/reading`, {
            method: "POST", body, timeout: 15000, retries: 0,
            requestId: `mpu-grimoire-pulse-reading-${generation}`,
          });
        } catch (_) { /* Fall back to the public report below. */ }
        if (response?.report && typeof response.report === "object") {
          const line = typeof response.line === "string" ? response.line.trim() : "";
          return speak(line || pulseFallback(response.report, traits));
        }
        if (!current()) return;
      }
      speak(pulseFallback(await readFacts(), traits));
    })();
  }

  function renderDungeon() {
    if (!window.mpuSecretDungeon) return render("home");
    window.mpuSecretDungeon.mount(menu, {
      exitToHome() {
        runCommand(() => render("home"));
      },
    });
  }

  function showOpening() {
    if (!openingLine || !openingLine.isConnected) return;
    if (openingPending) {
      openingLine.textContent = "……";
      return;
    }
    openingLine.title = opening;
    if (openingTyped) {
      openingLine.textContent = opening;
      return;
    }
    typeMenuLine(openingLine, opening, () => {
      if (view !== "home" || !window.mpuMenuModeActive || commandPending || !openingLine?.isConnected) return;
      openingTyped = true;
      if (pendingTitleAck && !mpu_isUnawokenSleepMode()) {
        const ack = pendingTitleAck;
        pendingTitleAck = null;
        window.mpuSecretDungeon?.ackTitleAnnouncements?.(ack.titleIds);
      }
    });
  }

  function typeMenuLine(element, text, onComplete) {
    clearTimeout(previewTimer);
    previewTimer = null;
    if (mpuTypewriterSpeed === 0) {
      element.textContent = text;
      if (typeof onComplete === "function") onComplete();
      return;
    }
    const characters = Array.from(text);
    let index = 0;
    element.textContent = "";
    function typeNext() {
      element.textContent += characters[index++];
      if (index < characters.length) {
        previewTimer = setTimeout(typeNext, mpuTypewriterSpeed);
      } else {
        previewTimer = null;
        if (typeof onComplete === "function") onComplete();
      }
    }
    if (characters.length) typeNext();
    else if (typeof onComplete === "function") onComplete();
  }

  function renderStories() {
    const stories = currentStories();
    const lastPage = Math.max(0, Math.ceil(stories.length / 4) - 1);
    storyPage = Math.min(storyPage, lastPage);
    for (const story of stories.slice(storyPage * 4, storyPage * 4 + 4)) {
      const title = story.title || story.id;
      const entry = button(title, () => playStory(story.id), { fade: true });
      entry.title = title;
      menu.append(row(entry));
    }
    const navigation = row(button(label("back", "戻る"), back));
    if (lastPage > 0) {
      navigation.append(button(storyPage === lastPage ? label("first", "最初へ") : label("next", "次へ"), () => {
        storyPage = storyPage === lastPage ? 0 : storyPage + 1;
        render("stories");
      }));
    }
    navigation.classList.add("mpu-grimoire-footer");
    menu.append(navigation);
  }

  function timerLabel(kind) {
    if (kind === "tea") return label("timerTea", "紅茶を淹れる");
    if (kind === "break") return label("timerBreak", "ひと休み");
    return label("timerFocus", "読書に集中");
  }

  function activityScreen(state) {
    return state?.completed ? "completed" : state?.kind ?? null;
  }

  function updateTimer() {
    syncDock();
    if (view !== "timer") return;
    if (timerScreen !== activityScreen(window.mpuSecretTimer.getState())) render("timer");
  }

  function renderTimer() {
    const timer = window.mpuSecretTimer;
    const state = timer.getState();
    const footer = row(button(label("back", "戻る"), back));
    footer.classList.add("mpu-grimoire-footer");
    if (!state || view === "timer-choices") {
      timerScreen = null;
      for (const kind of ["tea", "break", "focus"]) {
        const minutes = Math.round(timer.durations[kind] / 60000);
        menu.append(row(button(`${timerLabel(kind)} · ${minutes}${label("minutes", "分")}`, () => {
          if (mpu_isUnawokenSleepMode()) {
            render("home");
            return;
          }
          timer.start(kind);
          close({ hideBubble: true });
        }, { fade: true })));
      }
      menu.append(footer);
      return;
    }

    timerScreen = activityScreen(state);
    const status = row(state.completed ? label("teaReady", "紅茶が入ったよ。")
      : state.kind === "tea" ? label("teaSteeping", "紅茶…") : timerLabel(state.kind));
    status.setAttribute("role", "status");
    const actions = row(button(state.completed ? label("timerAgain", "もう一度") : label("timerChange", "切り替え"),
      () => render("timer-choices")));
    actions.append(button(state.completed ? label("timerDismiss", "通知を消す") : label("timerStop", "やめる"), () => timer.cancel(), { fade: true }));
    menu.append(status, actions);
    if (state.temporary) menu.append(row(label("temporary", "このページだけ")));
    menu.append(footer);
  }

  function renderSettings() {
    const colourRow = row();
    const speedRow = row();
    const preview = row();
    const resetSpeed = button(label("siteSpeed", "速さを元に戻す"), () => setSpeed(null));
    const noStyle = window.mpuPreSettings?.builtin_dialog_style === false;
    const themeLabels = [label("defaultTheme", "羊皮紙"), label("sapphireTheme", "青"),
      label("crimsonTheme", "赤"), label("forestTheme", "緑"), label("site", "サイト")];
    const activeTheme = read("theme");
    for (const [index, theme] of [...themes, null].entries()) {
      const option = button(theme ? "" : themeLabels[index], () => {
        changeTheme(theme);
        for (const swatch of colourRow.children) swatch.setAttribute("aria-pressed", String(swatch === option));
      }, { reason: noStyle ? label("noStyle", "配色はサイトの設定で固定されています") : "" });
      option.setAttribute("aria-label", themeLabels[index]);
      option.title = noStyle ? `${themeLabels[index]} · ${option.title}` : themeLabels[index];
      option.setAttribute("aria-pressed", String((themes.includes(activeTheme) ? activeTheme : null) === theme));
      if (theme) option.dataset.swatch = theme;
      colourRow.append(option);
    }
    const speedLabels = [label("slow", "遅"), label("normal", "普"), label("fast", "速"), label("instant", "即")];
    for (const [index, speed] of speeds.entries()) {
      const option = button(speedLabels[index], () => setSpeed(speed));
      option.title = speedLabels[index];
      speedRow.append(option);
    }

    function markSpeed() {
      const saved = read("speed");
      for (const [index, option] of [...speedRow.children].entries()) {
        option.setAttribute("aria-pressed", String(saved === String(speeds[index])));
      }
      resetSpeed.setAttribute("aria-pressed", String(saved === null));
    }

    function setSpeed(speed) {
      save("speed", speed === null ? null : String(speed));
      applySpeed();
      markSpeed();
      typeMenuLine(preview, label("preview", "魔導書を読んでみよう。"));
    }

    markSpeed();
    preview.textContent = label("preview", "魔導書を読んでみよう。");
    colourRow.classList.add("mpu-grimoire-palette");
    const footer = row(button(label("seal", "封印し直す"), () => {
      unlocked = false;
      save("unlocked", null);
      dismiss();
    }, { fade: true }), button(label("back", "戻る"), back));
    footer.classList.add("mpu-grimoire-footer");
    menu.append(colourRow, speedRow, preview, row(resetSpeed), footer);
  }

  function applySpeed() {
    const value = read("speed");
    mpuTypewriterSpeed = speeds.some((speed) => String(speed) === value)
      ? Number(value) : (parseInt(window.mpuPreSettings?.typewriter_speed, 10) || 40);
    mpuGetState().typewriter.speed = mpuTypewriterSpeed;
  }

  function resetSequence() { progress = 0; }

  function keydown(event) {
    const { key, target } = event;
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229
        || event.ctrlKey || event.altKey || event.metaKey) return resetSequence();
    const editable = 'input, textarea, select, iframe, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], [role="combobox"]';
    if (window.mpuMenuModeActive) {
      if (key === "Escape" && (target === document.body || target === toggle || event.composedPath().includes(box))
          && !target?.closest?.(editable)) {
        event.preventDefault();
        back();
      } else if (menu.contains(target) && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) {
        event.preventDefault();
        const buttons = [...menu.querySelectorAll("button")];
        const offset = view === "home" && (key === "ArrowUp" || key === "ArrowDown") ? 2 : 1;
        const direction = key === "ArrowLeft" || key === "ArrowUp" ? -1 : 1;
        buttons[(buttons.indexOf(target) + direction * offset + buttons.length) % buttons.length]?.focus();
      }
      return;
    }

    if (!progress && key !== "/") return;
    if (event.repeat || key?.length !== 1
        || target?.localName?.includes("-")
        || event.composedPath().some((node) => node.closest?.(editable))) return resetSequence();
    if (!canOpen()) return resetSequence();
    const now = Date.now();
    if (now - lastKeyAt > 2000) resetSequence();
    lastKeyAt = now;
    if (key.toLowerCase() === secret[progress]) progress += 1;
    else progress = key === "/" ? 1 : 0;
    if (progress === secret.length) {
      resetSequence();
      unlockAndOpen(document.activeElement);
    }
  }

  function teardown() {
    close({ forChat: true });
    listeners?.abort();
    observer?.disconnect();
    menu?.remove();
    toggle?.remove();
    root = null;
    resetSequence();
  }

  function init() {
    if (root?.isConnected && box?.isConnected) return syncDock();
    if (root) teardown();
    const host = document.getElementById("mp_ukagaka");
    if (!host) return;
    ghost = host.querySelector("#ukagaka");
    box = host.querySelector("#ukagaka_msgbox");
    dock = host.querySelector("#ukagaka-dock");
    message = box?.querySelector("#ukagaka_msg");
    cancelButton = box?.querySelector("#mpu_cancel_btn");
    if (!ghost || !box || !dock || !message || !cancelButton) return;
    root = host;
    siteTheme = root.dataset.mpuDialogTheme;
    cancelLabel = cancelButton.getAttribute("aria-label") || cancelButton.title;
    const url = new URL(mpuRestUrl, location.href);
    let hash = 2166136261;
    for (const char of (url.origin + url.pathname).replace(/\/+$/, "")) {
      hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    }
    const siteHash = (hash >>> 0).toString(16);
    storageKey = `mpu_secret_grimoire_v1_${siteHash}_`;
    unlocked = read("unlocked") === "1";
    const theme = read("theme");
    if (window.mpuPreSettings?.builtin_dialog_style !== false && themes.includes(theme)) root.dataset.mpuDialogTheme = theme;
    if (read("speed") !== null) applySpeed();

    menu = document.createElement("div");
    menu.id = "ukagaka_menu";
    menu.hidden = true;
    menu.setAttribute("role", "group");
    menu.setAttribute("aria-label", label("title", "秘密の魔導書"));
    message.after(menu);
    toggle = button("", (event) => {
      event.stopPropagation();
      if (window.mpuMenuModeActive) runCommand(dismiss);
      else open(toggle, !mpu_isUnawokenSleepMode() && window.mpuSecretTimer?.getState() ? "timer" : "home");
    });
    const icon = document.createElement("span");
    icon.className = "mpu-grimoire-toggle-icon";
    icon.textContent = "▤";
    icon.setAttribute("aria-hidden", "true");
    toggle.append(icon);
    toggle.id = "mpu_secret_menu_toggle";
    toggle.setAttribute("aria-label", label("title", "秘密の魔導書"));
    toggle.setAttribute("aria-controls", menu.id);
    toggle.title = label("title", "秘密の魔導書");
    dock.append(toggle);
    window.mpuSecretTimer?.init(siteHash, updateTimer);
    window.mpuSecretDungeon?.init(siteHash);
    syncDock();

    listeners = new AbortController();
    const options = { signal: listeners.signal };
    document.addEventListener("keydown", keydown, options);
    document.addEventListener("compositionstart", resetSequence, options);
    document.addEventListener("focusin", resetSequence, options);
    window.addEventListener("blur", resetSequence, options);
    document.addEventListener("visibilitychange", resetSequence, options);
    observer = new MutationObserver(() => { if (root && (!root.isConnected || !box.isConnected)) teardown(); });
    observer.observe(root.parentNode, { childList: true });
    observer.observe(box.parentNode, { childList: true });
  }

  function onNavigation() {
    resetSequence();
    close({ hideBubble: true });
    init();
  }

  return { init, onNavigation, close, syncDock, consumeInputIfSecret, back, handleOk };
})();

// ========== ukagaka-anime.js ==========
/**
 * MP Ukagaka Canvas 動畫管理器
 * 
 * 負責管理春菜圖片的 Canvas 繪製和動畫播放
 * 支援單張圖片和多張圖片動畫
 */

(function() {
    'use strict';

    /**
     * Canvas 動畫管理器
     */
    const mpuCanvasManager = {
        // 內部狀態
        canvas: null,
        ctx: null,
        isAnimated: false,
        images: [], // Image 對象陣列
        imageUrls: [], // 圖片 URL 陣列
        currentFrame: 0,
        animationTimer: null,
        frameInterval: 150, // 動畫幀間隔（毫秒）
        imagesLoaded: false, // 圖片是否已全部載入
        pendingAnimation: false, // 是否有待執行的動畫
        currentCharacterNum: null, // 當前角色 num
        currentCharacterName: null, // 當前角色 name
        loadGeneration: 0, // 角色載入世代；每次 init 遞增，非同步載入完成時比對以丟棄過期結果

        /**
         * @param {number} generation - 開始載入時的 loadGeneration
         * @returns {boolean} 該次載入是否仍屬目前的角色
         */
        isCurrentLoad: function(generation) {
            return generation === this.loadGeneration;
        },

        markInitialVisualReady: function(source) {
            const imgContainer = document.getElementById('ukagaka_img');
            if (imgContainer) {
                imgContainer.style.visibility = 'visible';
            }

            const msgbox = document.getElementById('ukagaka_msgbox');
            if (msgbox) {
                msgbox.style.visibility = 'visible';
            }

            if (typeof window.mpuMarkVisualReady === 'function') {
                window.mpuMarkVisualReady(source);
            }
        },

        /**
         * 初始化 Canvas
         * @param {Object} shellInfo - Shell 資訊對象 {type: 'single'|'folder', url: string, images: string[]}
         * @param {string} name - 春菜名稱
         * @param {string} num - 春菜編號（可選，用於角色識別）
         */
        init: function(shellInfo, name, num) {
            // 🔧 早期檢查：如果已經是芙莉蓮模式且角色沒變，直接跳過（必須在狀態重置之前）
            if (this.isFrieren(num) && 
                window.mpuFrierenManager && 
                window.mpuFrierenManager.isFrierenMode) {
                if (typeof mpuLogger !== 'undefined' && mpuLogger.log) {
                    mpuLogger.logL("animeSkipFrierenReinit", "⏭️ すでにフリーレンモードのため、再初期化をスキップします");
                }
                return;
            }
            
            // 之前角色尚未完成的非同步載入從此作廢
            this.loadGeneration++;

            // 清除之前的動畫
            this.stopAnimation();

            // 停止芙莉蓮動畫（如果存在）
            if (window.mpuFrierenManager) {
                window.mpuFrierenManager.stopFrierenAnimation();
            }
            
            // 重置狀態
            this.imagesLoaded = false;
            this.pendingAnimation = false;
            
            // 保存當前角色資訊
            this.currentCharacterName = name || null;
            this.currentCharacterNum = num || null;

            // 獲取 Canvas 元素
            this.canvas = document.getElementById('cur_ukagaka');
            if (!this.canvas) {
                mpuLogger.errorL('animeCanvasElementMissing', 'Canvas 要素が存在しません');
                return;
            }

            // 獲取 Canvas 上下文
            this.ctx = this.canvas.getContext('2d');
            if (!this.ctx) {
                mpuLogger.errorL('animeCanvasContextUnavailable', 'Canvas コンテキストを取得できません');
                return;
            }

            // 設置 title 和 alt
            if (name) {
                this.canvas.setAttribute('title', name);
                this.canvas.setAttribute('data-alt', name);
            }

            // 檢查是否為芙莉蓮
            if (this.isFrieren(num)) {
                // 使用芙莉蓮管理器處理
                if (window.mpuFrierenManager) {
                    // 芙莉蓮模式 - 首次初始化（重複初始化已在函數開頭被阻擋）
                    window.mpuFrierenManager.initFrierenMode(shellInfo, name);
                } else {
                    mpuLogger.warnAlways('animeFrierenManagerMissing', 'フリーレンマネージャーが読み込まれていないため、汎用モードを使用します');
                    // 降級為通用模式
                    this.initGenericMode(shellInfo);
                }
            } else {
                // 通用模式 - 清理芙莉蓮元素
                if (window.mpuFrierenManager && window.mpuFrierenManager.isFrierenMode) {
                    window.mpuFrierenManager.cleanupFrierenElements();
                }
                
                this.initGenericMode(shellInfo);
            }
        },
        
        /**
         * 初始化通用模式（非芙莉蓮角色）
         * @param {Object} shellInfo - Shell 資訊對象
         */
        initGenericMode: function(shellInfo) {
                // 根據 shellInfo 類型處理
                if (shellInfo && shellInfo.type === 'folder' && shellInfo.images && shellInfo.images.length > 0) {
                    // 多張圖片模式
                    this.isAnimated = true;
                    this.imageUrls = shellInfo.images.map(function(filename) {
                        return shellInfo.url + filename;
                    });
                    this.loadImages();
                } else {
                    // 單張圖片模式
                    this.isAnimated = false;
                    this.imagesLoaded = true; // 單張圖片視為已載入
                    const imageUrl = (shellInfo && shellInfo.url) ? shellInfo.url : '';
                    this.loadSingleImage(imageUrl);
            }
        },

        /**
         * 載入單張圖片
         * @param {string} imageUrl - 圖片 URL
         */
        loadSingleImage: function(imageUrl) {
            if (!imageUrl) {
                return;
            }

            const generation = this.loadGeneration;
            const img = new Image();
            img.crossOrigin = 'anonymous';
            
            img.onload = (function() {
                if (!this.isCurrentLoad(generation)) {
                    return;
                }
                // 設置 Canvas 尺寸
                this.canvas.width = img.width;
                this.canvas.height = img.height;
                
                // 繪製圖片
                this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
                this.ctx.drawImage(img, 0, 0);
                
                this.markInitialVisualReady('generic-single');
            }).bind(this);

            img.onerror = function() {
                mpuLogger.errorF('animeImageLoadFailed', '画像の読み込みに失敗しました：%s', imageUrl);
            };

            img.src = imageUrl;
        },

        /**
         * 載入多張圖片
         */
        loadImages: function() {
            if (!this.imageUrls || this.imageUrls.length === 0) {
                return;
            }

            const generation = this.loadGeneration;
            this.images = [];
            let loadedCount = 0;
            const totalImages = this.imageUrls.length;
            this.imagesLoaded = false; // 標記圖片是否已全部載入

            // 載入所有圖片
            for (let i = 0; i < this.imageUrls.length; i++) {
                const img = new Image();
                img.crossOrigin = 'anonymous';
                
                img.onload = (function(index) {
                    if (!this.isCurrentLoad(generation)) {
                        return;
                    }
                    loadedCount++;
                    
                    // 第一張圖片載入完成時，設置 Canvas 尺寸
                    if (loadedCount === 1) {
                        this.canvas.width = img.width;
                        this.canvas.height = img.height;
                    }
                    
                    // 所有圖片載入完成時，繪製第一幀
                    if (loadedCount === totalImages) {
                        this.imagesLoaded = true;
                        this.currentFrame = 0;
                        this.drawFrame(0);
                        
                        // 如果有待執行的動畫，現在執行
                        if (this.pendingAnimation) {
                            // 延遲一小段時間確保繪製完成
                            setTimeout((function() {
                                if (this.isCurrentLoad(generation)) {
                                    this.playAnimation();
                                }
                            }).bind(this), 50);
                        }
                        this.markInitialVisualReady('generic-multi');
                    }
                }).bind(this);

                img.onerror = (function(url) {
                    if (!this.isCurrentLoad(generation)) {
                        return;
                    }
                    mpuLogger.errorF('animeFrameImageLoadFailed', 'フレーム画像の読み込みに失敗しました：%s', url);
                    loadedCount++;
                    
                    // 即使有圖片載入失敗，也要檢查是否所有圖片都已處理
                    if (loadedCount === totalImages) {
                        this.imagesLoaded = true;
                        if (this.images.length > 0) {
                            this.currentFrame = 0;
                            this.drawFrame(0);
                            
                            // 如果有待執行的動畫，現在執行
                            if (this.pendingAnimation) {
                                // 延遲一小段時間確保繪製完成
                                setTimeout((function() {
                                    if (this.isCurrentLoad(generation)) {
                                        this.playAnimation();
                                    }
                                }).bind(this), 50);
                            }
                        }
                        this.markInitialVisualReady('generic-multi');
                    }
                }).bind(this);

                img.src = this.imageUrls[i];
                this.images.push(img);
            }
        },

        /**
         * 繪製指定幀
         * @param {number} frameIndex - 幀索引
         */
        drawFrame: function(frameIndex) {
            if (!this.ctx || !this.images || this.images.length === 0) {
                return;
            }

            // 確保索引在有效範圍內
            if (frameIndex < 0 || frameIndex >= this.images.length) {
                frameIndex = 0;
            }

            const img = this.images[frameIndex];
            if (!img || !img.complete || img.naturalWidth === 0) {
                // 圖片尚未載入完成，跳過
                return;
            }

            // 清除畫布
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            
            // 繪製當前幀
            this.ctx.drawImage(img, 0, 0);
            this.currentFrame = frameIndex;
        },

        /**
         * 播放動畫
         */
        playAnimation: function() {
            // 如果是角色動畫模式，委派給角色管理器處理
            if (this.isCharacterMode) {
                this.triggerCharacterAnimation();
                return;
            }
            
            // 如果不是動畫模式，不執行
            if (!this.isAnimated) {
                return;
            }

            // 如果圖片尚未載入完成，標記為待執行
            if (!this.imagesLoaded || !this.images || this.images.length === 0) {
                this.pendingAnimation = true;
                return;
            }

            // 標記動畫已執行
            this.pendingAnimation = false;

            // 停止之前的動畫
            this.stopAnimation();

            // 重置到第一幀
            this.currentFrame = 0;
            this.drawFrame(0);

            // 如果只有一張圖片，不需要動畫
            if (this.images.length <= 1) {
                return;
            }

            // 播放動畫
            let frameIndex = 1; // 從第二幀開始（第一幀已經繪製）

            this.animationTimer = setInterval((function() {
                if (frameIndex >= this.images.length) {
                    // 動畫完成，停留在最後一幀
                    this.stopAnimation();
                    return;
                }

                this.drawFrame(frameIndex);
                frameIndex++;
            }).bind(this), this.frameInterval);
        },

        /**
         * 停止動畫
         */
        stopAnimation: function() {
            if (this.animationTimer) {
                clearInterval(this.animationTimer);
                this.animationTimer = null;
            }
            // 同時停止芙莉蓮動畫（如果存在）
            if (window.mpuFrierenManager) {
                window.mpuFrierenManager.stopFrierenAnimation();
            }
        },

        /**
         * 檢查是否為動畫模式
         * @returns {boolean}
         */
        isAnimationMode: function() {
            return this.isAnimated;
        },
        
        /**
         * 檢查當前角色是否為內建芙莉蓮（設定 key 為 default_1）。
         * 不看顯示名稱：名字含「Frieren」的自建角色沒有 assets.json 等專用資產，
         * 誤進芙莉蓮渲染器只會畫不出來。
         * @param {string} num - 角色設定 key（可選，預設為目前角色）
         * @returns {boolean}
         */
        isFrieren: function(num) {
            const checkNum = num !== undefined ? num : this.currentCharacterNum;
            return checkNum === 'default_1';
        },
        
        /**
         * 觸發角色動畫（委派給角色管理器處理）
         * @param {boolean} forceAnimation - 可選，使用者主動觸發時設為 true，會忽略睡眠模式
         * @param {Function} onWakeUpComplete - 可選，當喚醒動畫完成後的回調函數
         * @param {boolean} skipBookFlip - 可選，是否跳過翻書動畫
         * @returns {boolean} 是否正在播放喚醒動畫
         */
        triggerCharacterAnimation: function(forceAnimation, onWakeUpComplete, skipBookFlip) {
            // 如果是角色動畫模式，委派給角色管理器處理
            if (window.mpuFrierenManager && window.mpuFrierenManager.isFrierenMode) {
                return window.mpuFrierenManager.triggerFrierenSpeaking(forceAnimation, onWakeUpComplete, skipBookFlip);
            }
            return false;
        },
        
        /**
         * 向後兼容：保留舊的函數名稱
         * @deprecated 請使用 triggerCharacterAnimation
         */
        triggerFrierenSpeaking: function(forceAnimation, onWakeUpComplete, skipBookFlip) {
            return this.triggerCharacterAnimation(forceAnimation, onWakeUpComplete, skipBookFlip);
        },
        
        /**
         * 檢查是否為角色動畫模式
         * @returns {boolean}
         */
        get isCharacterMode() {
            return window.mpuFrierenManager && window.mpuFrierenManager.isFrierenMode;
        },
        
        /**
         * 向後兼容：保留舊的屬性名稱
         * @deprecated 請使用 isCharacterMode
         */
        get isFrierenMode() {
            return this.isCharacterMode;
        },

        /**
         * 檢查當前角色是否有喚醒動畫
         * 這是一個通用方法，支援各種角色管理器
         * @returns {boolean} 是否有喚醒動畫
         */
        hasWakeUpAnimation: function() {
            // 如果是角色動畫模式，檢查角色管理器是否有喚醒動畫
            if (window.mpuFrierenManager && window.mpuFrierenManager.isFrierenMode) {
                // 芙莉蓮管理器：檢查 frierenWakeUpImages
                if (window.mpuFrierenManager.frierenWakeUpImages && 
                    window.mpuFrierenManager.frierenWakeUpImages.length > 0) {
                    return true;
                }
                // 如果角色管理器有 hasWakeUpAnimation 方法，使用它（其他人格可以實現）
                if (typeof window.mpuFrierenManager.hasWakeUpAnimation === 'function') {
                    return window.mpuFrierenManager.hasWakeUpAnimation();
                }
            }
            return false;
        }
    };

    // 將管理器暴露到全域
    window.mpuCanvasManager = mpuCanvasManager;

    /**
     * 角色本體在畫面上的矩形。
     * 角色元素可能比角色框大（例如 SVG 幀含四周留白與陰影）；元素上的
     * data-mpu-body-box="x,y,w,h"（CSS px，元素內座標）標出角色框，
     * 觸摸區與表情位置以它為準。沒有標記時即元素本身的矩形。
     * @param {HTMLElement} element
     * @returns {{left:number, top:number, width:number, height:number, right:number, bottom:number}}
     */
    window.mpuGetCharacterRect = function(element) {
        const rect = element.getBoundingClientRect();
        const box = element.dataset ? element.dataset.mpuBodyBox : '';
        if (!box || !element.offsetWidth) {
            return rect;
        }
        const parts = box.split(',').map(Number);
        const scale = rect.width / element.offsetWidth;
        const left = rect.left + parts[0] * scale;
        const top = rect.top + parts[1] * scale;
        const width = parts[2] * scale;
        const height = parts[3] * scale;
        return { left: left, top: top, width: width, height: height, right: left + width, bottom: top + height };
    };

})();

// ========== ukagaka-emoji.js ==========
(function() {
    'use strict';

    /**
     * 表情管理器：固定在芙莉蓮頭部右側顯示表情圖案
     * 
     * 根據 AI 對話內容的情緒自動選擇對應的表情（APNG），
     * 固定在芙莉蓮頭部右側顯示。APNG 動畫播放完成後自動消失。
     */
    const mpuEmojiManager = {
        // 當前顯示的表情元素
        currentEmoji: null,
        displayGeneration: 0,

        // 表情顯示持續時間（毫秒），APNG 動畫完成後自動移除
        displayDuration: 3000, // 3 秒

        /**
         * 顯示表情
         * @param {string} emojiName - 表情文件名（如 'happy.png'）
         */
        showEmoji: function(emojiName) {
            if (!emojiName || typeof emojiName !== 'string') {
                return;
            }

            const generation = ++this.displayGeneration;
            const curNum = typeof window.mpuGetCurrentUkagakaNum === 'function'
                ? window.mpuGetCurrentUkagakaNum()
                : '';

            // 如果已經有表情在顯示，先移除
            if (this.currentEmoji) {
                this.hideEmoji(this.currentEmoji);
            }

            const render = (config) => {
                if (generation !== this.displayGeneration) return;
                if (!config || config.curNum !== curNum || !config.baseUrl) return;
                if (typeof window.mpuGetCurrentUkagakaNum === 'function' && window.mpuGetCurrentUkagakaNum() !== curNum) return;

                // 構建完整路徑
                const emojiUrl = config.baseUrl + emojiName;

                // 獲取容器
                const imgContainer = document.getElementById('ukagaka_img');
                if (!imgContainer) {
                    if (typeof mpuLogger !== 'undefined' && mpuLogger.log) {
                        mpuLogger.logL("emojiContainerMissing", "mpuEmojiManager: #ukagaka_img コンテナが見つかりません");
                    }
                    return;
                }

                // 創建表情元素
                const emojiImg = document.createElement('img');
                emojiImg.className = 'frieren-emoji';
                emojiImg.alt = 'emoji';
                emojiImg.style.display = 'none';

                // 儲存表情 key（用於讀取位置/縮放配置）
                emojiImg.dataset.emojiKey = emojiName.replace(/\.[^.]+$/, '');

                // 應用縮放配置
                this.applyEmojiScale(emojiImg);

                // 添加到容器後再開始載入，onload 才顯示
                imgContainer.appendChild(emojiImg);
                this.currentEmoji = emojiImg;

                emojiImg.onload = () => {
                    if (generation !== this.displayGeneration || this.currentEmoji !== emojiImg) {
                        this.hideEmoji(emojiImg);
                        return;
                    }
                    if (typeof window.mpuGetCurrentUkagakaNum === 'function' && window.mpuGetCurrentUkagakaNum() !== curNum) {
                        this.hideEmoji(emojiImg);
                        return;
                    }
                    emojiImg.style.display = 'block';
                    this.updateEmojiPosition(emojiImg);
                };

                emojiImg.onerror = () => {
                    if (typeof mpuLogger !== 'undefined' && mpuLogger.warn) {
                        mpuLogger.warnF("emojiImageLoadFailed", "mpuEmojiManager: 表情画像の読み込みに失敗しました：%s", emojiUrl);
                    }
                    this.hideEmoji(emojiImg);
                };

                const self = this;
                setTimeout(() => {
                    if (generation === self.displayGeneration && self.currentEmoji === emojiImg) {
                        self.hideEmoji(emojiImg);
                    }
                }, this.displayDuration);

                emojiImg.src = emojiUrl;

                if (typeof mpuLogger !== 'undefined' && mpuLogger.log) {
                    mpuLogger.logF("emojiShown", "mpuEmojiManager: 表情を表示します：%s", emojiName);
                }
            };

            const config = window.mpuEmojiConfig;
            if (config && config.curNum === curNum) {
                render(config);
                return;
            }

            if (typeof window.loadEmojiConfig !== 'function') return;
            window.loadEmojiConfig(curNum).then(render).catch(error => {
                if (typeof mpuLogger !== 'undefined' && mpuLogger.warn) {
                    mpuLogger.warnF("emojiConfigLoadFailed", "mpuEmojiManager: 表情設定を読み込めませんでした：%s", error);
                }
            });
        },

        /**
         * 更新表情位置（計算芙莉蓮頭部右側位置）
         * @param {HTMLElement} emojiElement - 表情元素
         */
        updateEmojiPosition: function(emojiElement) {
            const imgContainer = document.getElementById('ukagaka_img');
            if (!imgContainer || !emojiElement) {
                return;
            }

            // 獲取芙莉蓮圖片元素（優先使用可見的元素）
            // 確保只獲取芙莉蓮圖片，不要獲取到裝飾品
            let frierenImg = null;
            
            // 優先檢查 Canvas（翻書動畫時會顯示）
            const canvas = imgContainer.querySelector('canvas');
            if (canvas && canvas.style.display !== 'none') {
                frierenImg = canvas;
            } else {
                // 如果 Canvas 不可見，檢查閒置 <img>
                const apngImg = document.getElementById('frieren_idle_apng');
                if (apngImg && apngImg.style.display !== 'none') {
                    frierenImg = apngImg;
                } else {
                    // 最後嘗試找 #cur_ukagaka，但要確保不是裝飾品
                    const curUkagaka = document.querySelector('#cur_ukagaka');
                    if (curUkagaka && !curUkagaka.classList.contains('frieren-decoration')) {
                        frierenImg = curUkagaka;
                    }
                }
            }
            
            if (!frierenImg) {
                // 如果找不到圖片，使用容器的默認位置
                const scale = emojiElement.dataset.emojiScale || 1;
                emojiElement.style.left = '100%';
                emojiElement.style.top = '20%';
                emojiElement.style.transform = `translateY(-50%) scale(${scale})`;
                return;
            }

            // 獲取容器和圖片的邊界矩形
            const containerRect = imgContainer.getBoundingClientRect();
            const imgRect = typeof window.mpuGetCharacterRect === 'function'
                ? window.mpuGetCharacterRect(frierenImg)
                : frierenImg.getBoundingClientRect();

            // 獲取當前表情的位置配置（從 JSON 讀取，若無則使用預設值）
            const emojiKey = emojiElement.dataset.emojiKey;
            let position = { offsetX: -105, offsetY: -88, headRatio: 0.25 };
            
            if (typeof mpuEmojiConfig !== 'undefined' && 
                mpuEmojiConfig.mappings && 
                mpuEmojiConfig.mappings[emojiKey] && 
                mpuEmojiConfig.mappings[emojiKey].position) {
                const cfg = mpuEmojiConfig.mappings[emojiKey].position;
                position = {
                    offsetX: cfg.offsetX ?? position.offsetX,
                    offsetY: cfg.offsetY ?? position.offsetY,
                    headRatio: cfg.headRatio ?? position.headRatio
                };
            }

            // 計算表情符號位置（相對於容器）
            // 頭部位置：圖片頂部 + headRatio% 高度 + offsetY
            const headY = (imgRect.top - containerRect.top) + (imgRect.height * position.headRatio) + position.offsetY;
            // 右側位置：圖片右邊緣 + offsetX
            const offsetX = (imgRect.left - containerRect.left) + imgRect.width + position.offsetX;

            // 設置位置（相對於容器），保留縮放設定
            const scale = emojiElement.dataset.emojiScale || 1;
            emojiElement.style.left = offsetX + 'px';
            emojiElement.style.top = headY + 'px';
            emojiElement.style.transform = `translateY(-50%) scale(${scale})`;
        },

        /**
         * 應用表情縮放配置
         * @param {HTMLElement} emojiElement - 表情元素
         */
        applyEmojiScale: function(emojiElement) {
            if (!emojiElement) {
                return;
            }

            // 獲取當前表情的縮放配置（從 JSON 讀取，若無則使用預設值 1.0）
            const emojiKey = emojiElement.dataset.emojiKey;
            let scale = 1.0;
            
            if (typeof mpuEmojiConfig !== 'undefined' && 
                mpuEmojiConfig.mappings && 
                mpuEmojiConfig.mappings[emojiKey] && 
                typeof mpuEmojiConfig.mappings[emojiKey].scale === 'number') {
                scale = mpuEmojiConfig.mappings[emojiKey].scale;
            }

            // 儲存縮放值到 dataset，供 updateEmojiPosition 使用
            emojiElement.dataset.emojiScale = scale;
        },

        /**
         * 隱藏表情
         * @param {HTMLElement} emojiElement - 表情元素（可選，如果不提供則移除當前表情）
         */
        hideEmoji: function(emojiElement) {
            const elementToRemove = emojiElement || this.currentEmoji;
            
            if (elementToRemove && elementToRemove.parentNode) {
                elementToRemove.parentNode.removeChild(elementToRemove);
                
                if (this.currentEmoji === elementToRemove) {
                    this.currentEmoji = null;
                }

                if (typeof mpuLogger !== 'undefined' && mpuLogger.log) {
                    mpuLogger.logL("emojiRemoved", "mpuEmojiManager: 表情を削除します");
                }
            }
        },

        /**
         * 更新所有表情的位置（響應視窗大小變化）
         */
        updatePosition: function() {
            if (this.currentEmoji) {
                this.updateEmojiPosition(this.currentEmoji);
            }
        },

        /**
         * 清理所有表情元素
         */
        cleanup: function() {
            this.displayGeneration++;
            if (this.currentEmoji) {
                this.hideEmoji(this.currentEmoji);
            }
        }
    };

    // 監聽視窗大小變化，更新表情位置
    let resizeTimer = null;
    window.addEventListener('resize', () => {
        if (resizeTimer) {
            clearTimeout(resizeTimer);
        }
        resizeTimer = setTimeout(() => {
            mpuEmojiManager.updatePosition();
        }, 100);
    });

    // 將管理器暴露到全域
    window.mpuEmojiManager = mpuEmojiManager;

    /**
     * 載入表情配置（延遲載入，避免在網頁原始碼中暴露路徑）
     */
    let emojiConfigGeneration = 0;
    let pendingEmojiConfig = null;

    function invalidateEmojiConfig() {
        emojiConfigGeneration++;
        pendingEmojiConfig = null;
        window.mpuEmojiConfig = undefined;
    }

    function loadEmojiConfig(requestedCurNum) {
        const curNum = requestedCurNum || (
            typeof window.mpuGetCurrentUkagakaNum === 'function'
                ? window.mpuGetCurrentUkagakaNum()
                : ''
        );
        const generation = emojiConfigGeneration;
        const cached = window.mpuEmojiConfig;

        if (cached && cached.curNum === curNum && cached.configGeneration === generation) {
            return Promise.resolve(cached);
        }
        if (pendingEmojiConfig && pendingEmojiConfig.curNum === curNum && pendingEmojiConfig.generation === generation) {
            return pendingEmojiConfig.promise;
        }
        if (typeof mpuRestUrl === 'undefined') {
            return Promise.reject(new Error('mpuRestUrl is not defined'));
        }

        const params = new URLSearchParams();
        if (curNum) params.set('cur_num', curNum);
        const query = params.toString();
        const url = `${mpuRestUrl}emoji-config${query ? `?${query}` : ''}`;
        const headers = { 'Content-Type': 'application/json' };
        if (typeof mpuRestNonce !== 'undefined') headers['X-WP-Nonce'] = mpuRestNonce;

        const promise = fetch(url, { method: 'GET', headers: headers })
            .then(response => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            })
            .then(data => {
                if (!data.success) throw new Error(data.error || 'Failed to load emoji config');
                const config = {
                    baseUrl: data.baseUrl || '',
                    supportedEmojis: data.supportedEmojis || [],
                    mappings: data.mappings || {},
                    curNum: curNum,
                    personalityId: data.personalityId || null,
                    configGeneration: generation,
                };
                const currentCurNum = typeof window.mpuGetCurrentUkagakaNum === 'function'
                    ? window.mpuGetCurrentUkagakaNum()
                    : curNum;
                if (generation === emojiConfigGeneration && currentCurNum === curNum) {
                    window.mpuEmojiConfig = config;
                }
                return config;
            })
            .finally(() => {
                if (pendingEmojiConfig && pendingEmojiConfig.promise === promise) {
                    pendingEmojiConfig = null;
                }
            });

        pendingEmojiConfig = { curNum: curNum, generation: generation, promise: promise };
        return promise;
    }

    // 在頁面載入完成後自動載入配置
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            loadEmojiConfig().catch(error => {
                if (typeof mpuLogger !== 'undefined' && mpuLogger.warn) {
                    mpuLogger.warn('Failed to load emoji config:', error);
                }
            });
        });
    } else {
        // DOM 已經載入完成，立即載入
        loadEmojiConfig().catch(error => {
            if (typeof mpuLogger !== 'undefined' && mpuLogger.warn) {
                mpuLogger.warn('Failed to load emoji config:', error);
            }
        });
    }

    // 暴露載入函數供外部調用
    window.loadEmojiConfig = loadEmojiConfig;
    window.invalidateEmojiConfig = invalidateEmojiConfig;

})();

// ========== ukagaka-context.js ==========
// ====== AI 上下文對話 ======
/**
 * 檢查頁面是否應該觸發 AI 對話
 * @param {string} triggerPages - 觸發條件字串，以逗號分隔（例如："is_single,is_page"）
 * @returns {boolean} 是否符合觸發條件
 */
function mpu_check_page_trigger(triggerPages) {
  if (!triggerPages) {
    mpuLogger.logL("contextTriggerPagesEmpty", "mpu_check_page_trigger: triggerPages が空のため false を返します");
    return false;
  }

  const conditions = triggerPages.split(",").map((s) => s.trim().toLowerCase());
  const path = window.location.pathname;
  const url = window.location.href;

  mpuLogger.logF("contextTriggerConditionsCheck", "mpu_check_page_trigger: チェック条件 = %s、path = %s", conditions, path);

  // 檢查各種 WordPress 條件
  for (let condition of conditions) {
    condition = condition.trim();
    if (!condition) continue;

    // is_single: 單篇文章頁面
    if (condition === "is_single") {
      // 排除首頁和歸檔頁面（優先檢查）
      // 只排除明確的首頁路徑，不排除可能是單篇文章的路徑
      const isRootPath = path === "/" || path === "";
      const normalizedPath = path.endsWith("/") ? path.slice(0, -1) : path;
      const pathParts = normalizedPath.split("/").filter((p) => p.length > 0);
      const firstPathPart = pathParts[0] || "";
      const isUrlEncoded = firstPathPart.includes("%");
      const hasHyphen = firstPathPart.includes("-");

      // 只有當路徑段只有一個，且不包含 URL 編碼，且不包含連字符，且不是日期格式或特殊頁面時，才視為首頁
      const isSubdirectoryHome =
        pathParts.length === 1 &&
        !isUrlEncoded &&
        !hasHyphen &&
        !path.match(/\/\d{4}\/\d{2}\/\d{2}\//) &&
        !path.match(/^\/(category|tag|author|search|archive|feed)/);

      const isHomePage = isRootPath || isSubdirectoryHome;
      const isSpecialPage = path.match(
        /^\/(category|tag|author|page|search|archive|feed|$)/,
      );
      const isPagination = path.match(/\/page\/\d+/);

      if (isHomePage || isSpecialPage || isPagination) {
        mpuLogger.logL("contextTriggerIsSingleExcludingHomeArchive", "mpu_check_page_trigger: is_single チェック - ホームページ/アーカイブページを除外します", {
            path,
            isHomePage,
            isSubdirectoryHome,
            isSpecialPage,
            isPagination,
            shouldTrigger: false,
          });
        continue; // 跳過此條件，檢查下一個
      }

      // 檢查是否為單篇文章：
      // 1. URL 有日期格式 /YYYY/MM/DD/
      // 2. 或者 DOM 中有實際的文章內容（entry-title + entry-content）
      // 3. 或者 DOM 中有 article、main、.entry-content 等容器元素（適用於 single page）
      const hasDatePath = path.match(/\/\d{4}\/\d{2}\/\d{2}\//);
      const hasArticleContent =
        document.querySelector(
          "article .entry-title, article .entry-content",
        ) ||
        document.querySelector(".hentry .entry-title") ||
        document.querySelector(".single .entry-title");
      // 放寬條件：只要有 article、main 或 .entry-content 容器
      const hasContentContainer =
        document.querySelector("article") ||
        document.querySelector("main") ||
        document.querySelector(".entry-content");

      const shouldTrigger =
        hasDatePath || hasArticleContent || hasContentContainer;

      mpuLogger.logL("contextTriggerIsSingleCheck", "mpu_check_page_trigger: is_single チェック", {
        path,
        hasDatePath,
        hasArticleContent,
        hasContentContainer,
        shouldTrigger,
      });

      if (shouldTrigger) {
        return true;
      }
    }
    // is_page: 頁面
    else if (condition === "is_page") {
      // 簡單檢查：頁面通常沒有日期格式，且不是分類/標籤等
      const isNotSpecial =
        path.length > 1 &&
        !path.match(/^\/(category|tag|author|search|archive|feed)/) &&
        !path.match(/\/\d{4}\/\d{2}\/\d{2}\//);

      mpuLogger.logL("contextTriggerIsPageCheck", "mpu_check_page_trigger: is_page チェック", {
        path,
        pathLength: path.length,
        isNotSpecial,
        shouldTrigger: isNotSpecial,
      });

      if (isNotSpecial) {
        return true;
      }
    }
    // is_home: 首頁
    else if (condition === "is_home" || condition === "is_front_page") {
      const isRootPath = path === "/" || path === "";
      const normalizedPath = path.endsWith("/") ? path.slice(0, -1) : path;
      const pathParts = normalizedPath.split("/").filter((p) => p.length > 0);
      const isSubdirectoryHome =
        pathParts.length === 1 &&
        !path.match(/\/\d{4}\/\d{2}\/\d{2}\//) &&
        !path.match(/^\/(category|tag|author|search|archive|feed)/);

      const isHomePagination = path.match(/^(\/[^\/]+)?\/page\/\d+$/);
      const hasMultipleArticles =
        document.querySelectorAll("article").length > 1;
      const hasSinglePostFeatures =
        document.querySelector("article.single") ||
        document.querySelector(".single article") ||
        path.match(/\/\d{4}\/\d{2}\/\d{2}\//);

      const isHome =
        isRootPath ||
        isSubdirectoryHome ||
        isHomePagination ||
        (hasMultipleArticles && !hasSinglePostFeatures);

      mpuLogger.logL("contextTriggerIsHomeFrontPageCheck", "mpu_check_page_trigger: is_home/is_front_page チェック", {
        path,
        normalizedPath,
        pathParts,
        isRootPath,
        isSubdirectoryHome,
        isHomePagination,
        hasMultipleArticles,
        hasSinglePostFeatures,
        isHome,
      });

      if (isHome) {
        return true;
      }
    }
    // is_archive: 歸檔頁面（包含 category、tag、author、date 等所有歸檔）
    else if (condition === "is_archive") {
      const isArchive = path.match(/^\/(category|tag|author|date)/);

      mpuLogger.logL("contextTriggerIsArchiveCheck", "mpu_check_page_trigger: is_archive チェック", {
        path,
        isArchive,
      });

      if (isArchive) {
        return true;
      }
    }
    // is_category: 分類頁面
    else if (condition === "is_category") {
      const isCategory = path.match(/^\/category\//);

      mpuLogger.logL("contextTriggerIsCategoryCheck", "mpu_check_page_trigger: is_category チェック", {
        path,
        isCategory,
      });

      if (isCategory) {
        return true;
      }
    }
    // is_tag: 標籤頁面
    else if (condition === "is_tag") {
      const isTag = path.match(/^\/tag\//);

      mpuLogger.logL("contextTriggerIsTagCheck", "mpu_check_page_trigger: is_tag チェック", {
        path,
        isTag,
      });

      if (isTag) {
        return true;
      }
    }
  }

  return false;
}

/**
 * 獲取頁面上下文資訊（標題、內容和發布日期）
 * @returns {{title: string, content: string, publishDate: string}} 包含頁面標題、內容和發布日期的物件
 */
function mpu_get_page_context() {
  let title = "";
  const titleElement =
    document.querySelector("article h1.entry-title") ||
    document.querySelector("article h2.entry-title") ||
    document.querySelector("article .entry-title") ||
    document.querySelector(".entry-title") ||
    document.querySelector("article h1:not(.site-title)") ||
    document.querySelector("article h2") ||
    document.querySelector("main h1:not(.site-title)") ||
    document.querySelector("main h2") ||
    document.querySelector("#content h1:not(.site-title)") ||
    document.querySelector("#content h2") ||
    document.querySelector("h1.post-title") ||
    document.querySelector("h2.post-title") ||
    document.querySelector("h1:not(.site-title)");

  if (titleElement && titleElement.textContent) {
    title = titleElement.textContent.trim();
  }

  // Fallback: 如果找不到文章標題元素，使用 document.title
  if (!title) {
    title = document.title;
  }

  let content = "";
  let publishDate = "";

  const article =
    document.querySelector("article") ||
    document.querySelector("main") ||
    document.querySelector(".entry-content") ||
    document.querySelector("#content");

  if (article) {
    // 抓取文字，將多個空白合併為一個，並限制長度
    content = article.innerText.replace(/\s+/g, " ").substring(0, 3000);
  }

  // 嘗試獲取文章發布日期（多種來源）
  // 1. WordPress 標準 <time> 元素（帶 datetime 屬性）
  const timeElement =
    document.querySelector("article time[datetime]") ||
    document.querySelector("time.entry-date[datetime]") ||
    document.querySelector("time.published[datetime]") ||
    document.querySelector("time[datetime]");
  if (timeElement && timeElement.getAttribute("datetime")) {
    publishDate = timeElement.getAttribute("datetime");
  }

  // 2. 如果沒有 datetime，嘗試從 time 元素的文字內容獲取
  if (!publishDate && timeElement && timeElement.textContent) {
    publishDate = timeElement.textContent.trim();
  }

  // 3. 嘗試從 meta 標籤獲取
  if (!publishDate) {
    const metaDate =
      document.querySelector("meta[property='article:published_time']") ||
      document.querySelector("meta[name='pubdate']") ||
      document.querySelector("meta[name='date']");
    if (metaDate && metaDate.content) {
      publishDate = metaDate.content;
    }
  }

  // 4. 嘗試從常見的日期選擇器獲取
  if (!publishDate) {
    const dateElement =
      document.querySelector(".entry-date") ||
      document.querySelector(".post-date") ||
      document.querySelector(".date") ||
      document.querySelector(".posted-on");
    if (dateElement && dateElement.textContent) {
      publishDate = dateElement.textContent.trim();
    }
  }

  return { title, content, publishDate };
}

/**
 * AI 上下文對話：根據當前頁面內容生成 AI 回應
 */
function mpu_chat_context() {
  if (window.mpuMenuModeActive || window.mpuSecretTimer?.isQuiet()) return;
  // 新增：如果正在對話模式中，直接取消頁面感知 AI
  if (typeof mpuChatModeActive !== "undefined" && mpuChatModeActive) {
    mpuLogger.logL("contextChatSkippedChatMode", "mpu_chat_context: 会話モード中のためページ感知 AI をスキップします");
    return;
  }

  // 🔧 如果頁面感知 AI 正在進行中（包含打字），跳過新的觸發
  if (mpuAiContextInProgress) {
    mpuLogger.logL("contextChatSkippedPageAwareInProgress", "mpu_chat_context: ページ感知処理中のため新しいトリガーをスキップします");
    return;
  }

  // 60 秒冷卻：芙莉蓮對某篇文章發表過感想後，60 秒內不再觸發頁面感知（跨 SPA 換頁與
  // 整頁重載皆有效，用 sessionStorage 存時間戳）。避免高機率設定（如本機 40%）下每換
  // 一頁就重新發表感想。顯示時長 mpuAiDisplayDuration 不受影響，此處僅作再觸發冷卻窗。
  const MPU_CONTEXT_COOLDOWN_MS = 60000;
  let mpuContextLastShown = 0;
  try {
    mpuContextLastShown = parseInt(sessionStorage.getItem("mpu_context_last_shown") || "0", 10) || 0;
  } catch (e) {
    mpuContextLastShown = 0;
  }
  if (mpuContextLastShown && Date.now() - mpuContextLastShown < MPU_CONTEXT_COOLDOWN_MS) {
    const remainSec = Math.ceil((MPU_CONTEXT_COOLDOWN_MS - (Date.now() - mpuContextLastShown)) / 1000);
    mpuLogger.log("mpu_chat_context: クールダウン中（残り" + remainSec + "秒）のためスキップします");
    return;
  }

  // 睡眠模式檢查：優先使用伺服器端時間（避免客戶端/伺服器時區差異）
  const isDeepSleep = mpu_isDeepSleepTime();
  if (isDeepSleep) {
    mpuLogger.logL("contextChatSkippedSleepMode", "🌙 睡眠モード（00:00-06:00）：ページ感知 AI をスキップし、キャラクターを休ませます");
    return;
  }

  const context = mpu_get_page_context();
  const contentLength = context.content ? context.content.length : 0;

  mpuLogger.logL("contextChatPageContextCheck", "mpu_chat_context: ページコンテキストチェック", {
    hasTitle: !!context.title,
    title: context.title,
    contentLength,
    hasContent: !!context.content,
  });

  if (!context.title && !context.content) {
    mpuLogger.logL("contextChatSkippedEmptyTitleContent", "mpu_chat_context: タイトルと本文がないためスキップします");
    return;
  }

  // 如果首次訪客打招呼正在進行中，跳過頁面感知 AI
  if (mpuGreetInProgress) {
    mpuLogger.logL("contextChatSkippedFirstVisitorGreeting", "mpu_chat_context: 初回訪問者への挨拶中のためスキップします");
    return;
  }

  if (contentLength < 300) {
    mpuLogger.logF("contextChatSkippedShortContent", "mpu_chat_context: 内容が 300 文字未満です（現在：%s）。スキップします", contentLength);
    return;
  }

  // 立即停止自動對話並設置標誌，防止自發對話在載入訊息顯示時打斷
  const chatGeneration = window.mpuChatGeneration;
  const characterGeneration = window.mpuCharacterGeneration;
  if (mpuAutoTalkTimer !== null) stopAutoTalk();

  mpuSetAiContextInProgress(true);

  // 設置阻擋標誌，完全阻止自發對話
  mpuAcquireMessageBlock("page-context");

  const showMainDialog = function () {
    if (jQuery("#ukagaka_msgbox").is(":hidden")) mpu_showmsg(200);
  };

  const canShowResponse = function () {
    return mpuAiContextInProgress && mpuHasMessageBlock("page-context") && !mpuGreetInProgress &&
      !mpuDidChatTakeOver(chatGeneration) && characterGeneration === window.mpuCharacterGeneration;
  };

  const finishPageContext = function () {
    if (!mpuHasMessageBlock("page-context")) return;
    mpuReleaseMessageBlock("page-context");
    mpuSetAiContextInProgress(false);
    // Startup may have handed over before auto-talk ever had a timer. If chat
    // took over, leave any timer that chat exit has already started alone.
    if (mpuAutoTalk && !window.mpuChatModeActive && !mpuMessageBlocking &&
        (!mpuDidChatTakeOver(chatGeneration) || mpuAutoTalkTimer === null)) {
      startAutoTalk();
    }
  };

  const showFallback = function () {
    if (canShowResponse()) {
      const dialogStore = mpuGetDialogStore();
      if (Array.isArray(dialogStore?.msg) && dialogStore.msg.length > 0) {
        showMainDialog();
        mpuDisplayBuiltInMessage(dialogStore, mpuRandomBuiltInIndex(dialogStore));
      } else if (typeof mpuClearSystemPlaceholder === "function") {
        mpuClearSystemPlaceholder("#ukagaka_msg");
      }
    }
    finishPageContext();
  };

  // 檢測是否為自己的日記（根據標題前綴）
  let loadingMessage;
  const diaryPrefix =
    typeof mpuL10n !== "undefined" && mpuL10n.diaryTitlePrefix
      ? mpuL10n.diaryTitlePrefix
      : "";
  const isOwnDiary =
    diaryPrefix && context.title && context.title.includes(diaryPrefix);

  if (isOwnDiary && typeof mpuL10n !== "undefined" && mpuL10n.loadingOwnDiary) {
    loadingMessage = mpuL10n.loadingOwnDiary;
  } else {
    loadingMessage =
      typeof mpuL10n !== "undefined" && mpuL10n.loadingArticle
        ? mpuL10n.loadingArticle
        : "…ああ、記事か。どれどれ…";
  }

  if (typeof mpuShowSystemPlaceholder === "function") {
    mpuShowSystemPlaceholder({
      context: "context",
      text: loadingMessage,
      showSpinner: false,
    });
    if (typeof mpuMarkSystemPlaceholder === "function") {
      mpuMarkSystemPlaceholder("#ukagaka_msg");
    }
  } else {
    showMainDialog();
    mpu_typewriter(
      `<span style="color: ${mpuAiTextColor};">${loadingMessage}</span>`,
      "#ukagaka_msg",
      null,
    { systemPlaceholder: true }, // §16.3-A：頁面感知 loading placeholder，跳過角色動畫
    );
  }

  const formData = new FormData();
  formData.append("page_title", context.title);
  formData.append("page_content", context.content);
  formData.append("publish_date", context.publishDate || "");
  // 告訴後端畫面上是哪個角色，切換角色後才會用該角色的人格回應
  formData.append("cur_num", mpuGetCurrentUkagakaNum());
  // [Fix] 傳送 session_id + history，讓後端在頁面感知 AI 成功後也能更新 checksum，
  // 防止下一輪 chat/user 驗證 400（裝飾品/身體點擊場景）。
  const contextSessionId = mpu_getOrCreateChatSessionId();
  if (contextSessionId) {
    formData.append("session_id", contextSessionId);
  }
  if (typeof window.mpuChatHistory !== "undefined" && window.mpuChatHistory.length > 0) {
    formData.append("history", JSON.stringify(mpu_getChatHistoryForRequest()));
  }

  // 記憶功能：將頁面感知對話存入對話歷史
  // 這樣當用戶切換到對話模式時，AI 會記得剛剛說過的話。
  // 伺服器已把這句記入 checksum，所以沒有顯示時也要寫入。
  const recordContextHistory = function (msg) {
    if (!Array.isArray(window.mpuChatHistory) || (contextSessionId && contextSessionId !== window.mpuChatSessionId)) {
      return;
    }
    // synthetic user 錨點：讓 LLM 能在後續對話中看到頁面感知的完整脈絡
    window.mpuChatHistory.push({
      role: "user",
      content: "（ページの内容を感知した）",
      type: "synthetic",
      timestamp: Date.now(),
    });
    window.mpuChatHistory.push({
      role: "assistant",
      content: msg,
      type: "context",
      timestamp: Date.now(),
    });

    if (typeof mpu_saveChatHistory === "function") {
      mpu_saveChatHistory();
      mpuLogger.logL("contextChatSavedToHistory", "mpu_chat_context: 会話を履歴に追加して保存しました");
    }
  };

  mpuFetch(mpuRestUrl + "chat/context", {
    method: "POST",
    body: formData,
    cancelPrevious: true,
    requestId: "mpu_chat_context",
    timeout: 60000,
    retries: 1,
  })
    .then((res) => {
      if (res && res.msg && !res.error) {
        recordContextHistory(res.msg);
        if (mpuDidChatTakeOver(chatGeneration)) {
          finishPageContext();
          return;
        }
        let aiResponse = mpu_unescapeHTML(res.msg);
        aiResponse = mpu_linkifyUrls(aiResponse);
        const visualReady = typeof mpuWaitForVisualReady === "function"
          ? mpuWaitForVisualReady()
          : Promise.resolve();

        return visualReady.then(function () {
          if (!canShowResponse()) {
            mpuLogger.logL("contextChatResponseSkippedCompetingFlow", "視覚初期化の待機中に別の対話状態へ移行したため、ページ感知応答の表示をスキップします");
            if (characterGeneration !== window.mpuCharacterGeneration && !mpuDidChatTakeOver(chatGeneration) && !mpuGreetInProgress) {
              mpuClearSystemPlaceholder("#ukagaka_msg");
            }
            finishPageContext();
            return;
          }

          showMainDialog();
          // 記錄感想顯示時間，啟動 60 秒再觸發冷卻（見 mpu_chat_context 開頭的 cooldown 守衛）。
          try {
            sessionStorage.setItem("mpu_context_last_shown", String(Date.now()));
          } catch (e) {}
          mpuDisplayDialogueEmoji(res.emoji || null);
          mpu_typewriter(
            `<span style="color: ${mpuAiTextColor};">${aiResponse}</span>`,
            "#ukagaka_msg",
          );

          // 觸發角色動畫（頁面感知是使用者觸發，強制播放動畫）
          if (
            typeof window.mpuCanvasManager !== "undefined" &&
            window.mpuCanvasManager.isCharacterMode
          ) {
            window.mpuCanvasManager.triggerCharacterAnimation(true);
          }

          // 🔧 計時邏輯：打字完成 → displayDuration → autoTalkInterval
          // 這樣用戶可以自由設定 AI 回應的顯示時間
          if (mpuAiDisplayTimer !== null) {
            clearTimeout(mpuAiDisplayTimer);
            mpuSetAiDisplayTimer(null);
          }

          mpu_waitForTypewriterComplete(function () {
            if (!canShowResponse()) {
              finishPageContext();
              return;
            }
            // 打字完成後，開始 displayDuration 計時
            const displayDurationMs = mpuAiDisplayDuration * 1000;
            mpuSetAiDisplayTimer(setTimeout(function () {
              mpuSetAiDisplayTimer(null);
              finishPageContext();
            }, displayDurationMs));
          });
        });
      } else {
        mpuLogger.warnF("contextChatAiFailedUseDefault", "AI 会話に失敗したため、既定の会話システムを使用します：%s", res);

        // 檢查是否是速率限制錯誤
        const isRateLimit =
          (res && res.error && (res.error.includes("請求過於頻繁") || res.error.includes("リクエストが多すぎます"))) ||
          (res && res.code === "rest_rate_limit_exceeded");

        if (isRateLimit && canShowResponse()) {
          const rateLimitMessage =
            typeof mpuL10n !== "undefined" && mpuL10n.apiMagicInsufficient
              ? mpuL10n.apiMagicInsufficient
              : "…ちょっと待って。API魔力が足りない";
          showMainDialog();
          mpu_typewriter(
            `<span style="color: ${mpuAiTextColor};">${rateLimitMessage}</span>`,
            "#ukagaka_msg",
          );

          const waitTime = (mpuAiDisplayDuration || 8) * 1000;
          setTimeout(showFallback, waitTime);
        } else {
          showFallback();
        }
      }
    })
    .catch((error) => {
      mpu_handle_error(error, "mpu_chat_context", {
        showToUser: false, // 已經有 fallback 處理，不需要顯示錯誤
      });

      showFallback();
    });
}

/**
 * 調試用：手動測試訪客資訊獲取
 * 在瀏覽器控制台輸入：mpu_test_visitor_info() 即可測試
 */
function mpu_test_visitor_info() {
  const visitorUrl = `${mpuRestUrl}visitor-info`;

  mpuFetch(visitorUrl, {
    timeout: 10000, // 10 秒超時
    retries: 1,
  })
    .then((visitorInfo) => {
      mpuLogger.logL("contextVisitorInfo", "訪問者情報：", {
        referrer: visitorInfo.referrer || "無",
        referrer_host: visitorInfo.referrer_host || "無",
        search_engine: visitorInfo.search_engine || "無",
        country: visitorInfo.slimstat_country || "無",
        city: visitorInfo.slimstat_city || "無",
      });
    })
    .catch((error) => {
      mpu_handle_error(error, "mpu_test_visitor_info");
    });
}

// ========== ukagaka-greeting.js ==========

/**
 * 首次訪客打招呼：根據訪客資訊生成個性化問候語
 * @param {Object} settings - 設定物件，包含 auto_talk 等選項
 * @returns {Promise} 完成時結束問候。若其他流程接手而跳過問候，回傳 false 讓下次仍可問候。
 */
function mpu_greet_first_visitor(settings) {
  if (window.mpuSecretTimer?.isQuiet()) return Promise.resolve(false);
  return new Promise((resolve) => {
    // 🌙 睡眠模式檢查：讓芙莉蓮好好睡覺，不打擾訪客
    const isDeepSleep = mpu_isDeepSleepTime();
    if (isDeepSleep) {
      mpuLogger.logL("greetingSkippedSleepMode", "🌙 睡眠モード：初回訪問者への挨拶をスキップし、キャラクターを休ませます");
      resolve();
      return;
    }

    const chatGeneration = window.mpuChatGeneration;
    if (mpuDidChatTakeOver(chatGeneration)) {
      resolve(false);
      return;
    }

    // 立即暫停自動對話，防止被打岔
    stopAutoTalk();

    // 打招呼結束後一律依設定恢復自動對話，不看進來時計時器是否在跑：
    // LLM 取代對話模式下 mpu_get_settings 把 startAutoTalk 延到 startup 回應後，
    // 而 startup 又因 mpuGreetInProgress 被跳過，進來時計時器本來就是 null，
    // 若以「原本有在跑」為條件，自發對話會永遠不再啟動。
    const finishGreeting = function (displayed) {
      if (settings.auto_talk === true && mpuAutoTalk && !window.mpuChatModeActive && !mpuMessageBlocking && !mpuAiContextInProgress &&
          (!mpuDidChatTakeOver(chatGeneration) || mpuAutoTalkTimer === null)) {
        startAutoTalk();
      }
      resolve(displayed);
    };

    // 送出時的角色切換世代。回應到達前訪客切換過角色，這句就只記入歷史。
    let characterGeneration = 0;
    let greetSessionId = "";

    // 將自發對話加入對話歷史，讓用戶開對話模式時 AI 記得剛才說過什麼。
    // 伺服器已把這句記入 checksum，所以沒有顯示時也要寫入。
    const recordGreetingHistory = function (msg) {
      if (greetSessionId && greetSessionId !== window.mpuChatSessionId) return;
      if (
        typeof window.mpuChatHistory === "undefined" ||
        !Array.isArray(window.mpuChatHistory)
      ) {
        mpuLogger.warnL("greetingChatHistoryUnavailable", "mpu_greet_first_visitor: window.mpuChatHistory が初期化されていないか配列ではないため、会話履歴に追加できません");
        return;
      }
      // synthetic user 錨點：讓 LLM 能在後續對話中看到初次問候的完整脈絡
      window.mpuChatHistory.push({
        role: "user",
        content: "（新しい訪客が来た）",
        type: "synthetic",
        timestamp: Date.now(),
      });
      window.mpuChatHistory.push({
        role: "assistant",
        content: msg,
        type: "greet",
        timestamp: Date.now(),
      });

      if (typeof mpu_saveChatHistory === "function") {
        mpu_saveChatHistory();
        mpuLogger.logL("greetingSavedToHistory", "mpu_greet_first_visitor: 挨拶を履歴に追加して保存しました");
      } else {
        mpuLogger.warnL("greetingSaveHistoryFunctionMissing", "mpu_greet_first_visitor: mpu_saveChatHistory 関数が存在しないため、会話履歴を保存できません");
      }
    };

    const showMainDialog = function () {
      if (jQuery("#ukagaka_msgbox").is(":hidden")) mpu_showmsg(200);
    };

    const showFallback = function () {
      if (mpuDidChatTakeOver(chatGeneration) || mpuMessageBlocking || mpuAiContextInProgress) {
        finishGreeting(false);
        return;
      }
      const dialogStore = mpuGetDialogStore();
      if (Array.isArray(dialogStore?.msg) && dialogStore.msg.length > 0) {
        showMainDialog();
        mpuDisplayBuiltInMessage(dialogStore, mpuRandomBuiltInIndex(dialogStore));
      } else if (typeof mpuClearSystemPlaceholder === "function") {
        mpuClearSystemPlaceholder("#ukagaka_msg");
      }
      finishGreeting();
    };

    // 先獲取訪客資訊
    const visitorUrl = `${mpuRestUrl}visitor-info`;

    mpuFetch(visitorUrl, {
      timeout: 10000, // 10 秒超時
      retries: 1,
    })
      .then((visitorInfo) => {
        if (mpuDidChatTakeOver(chatGeneration)) return;

        // 調試模式：記錄訪客資訊
        mpuLogger.logL("greetingVisitorInfo", "訪問者情報：", {
          referrer: visitorInfo.referrer || "無",
          referrer_host: visitorInfo.referrer_host || "無",
          search_engine: visitorInfo.search_engine || "無",
          country: visitorInfo.slimstat_country || "無",
        });

        // 顯示載入訊息
        const loadingMessage =
          typeof mpuL10n !== "undefined" && mpuL10n.unknownVisitor
            ? mpuL10n.unknownVisitor
            : "…あ、知らない人間だ…";
        if (typeof mpuShowSystemPlaceholder === "function") {
          mpuShowSystemPlaceholder({
            context: "greet",
            text: loadingMessage,
            showSpinner: false,
          });
          if (typeof mpuMarkSystemPlaceholder === "function") {
            mpuMarkSystemPlaceholder("#ukagaka_msg");
          }
        } else {
          showMainDialog();
          mpu_typewriter(
            `<span style="color: ${mpuAiTextColor};">${loadingMessage}</span>`,
            "#ukagaka_msg",
            null,
            { systemPlaceholder: true },
          );
        }

        const formData = new FormData();
        formData.append("referrer", visitorInfo.referrer || "");
        formData.append("referrer_host", visitorInfo.referrer_host || "");
        formData.append("search_engine", visitorInfo.search_engine || "");
        formData.append(
          "is_direct",
          visitorInfo.is_direct === true ? "true" : "false",
        );
        formData.append(
          "country",
          visitorInfo.slimstat_country || visitorInfo.country || "",
        );
        formData.append(
          "city",
          visitorInfo.slimstat_city || visitorInfo.city || "",
        );
        // 告訴後端畫面上是哪個角色，切換角色後才會用該角色的人格回應
        formData.append("cur_num", mpuGetCurrentUkagakaNum());
        characterGeneration = window.mpuCharacterGeneration;

        // [Fix] 傳送 session_id + history，讓後端記錄問候的 checksum
        greetSessionId = typeof mpu_getOrCreateChatSessionId === "function"
          ? mpu_getOrCreateChatSessionId() : "";
        if (greetSessionId) {
          formData.append("session_id", greetSessionId);
        }
        if (typeof window.mpuChatHistory !== "undefined" && window.mpuChatHistory.length > 0) {
          formData.append("history", JSON.stringify(mpu_getChatHistoryForRequest()));
        }

        return mpuFetch(mpuRestUrl + "chat/greet", {
          method: "POST",
          body: formData,
          cancelPrevious: true,
          requestId: "mpu_chat_greet",
          timeout: 60000,
          retries: 1,
        });
      })
      .then((res) => {
        const hasGreeting = res && res.msg && !res.error;
        if (hasGreeting) recordGreetingHistory(res.msg);
        if (mpuDidChatTakeOver(chatGeneration)) {
          finishGreeting(false);
          return;
        }

        if (hasGreeting) {
          let greetingMessage = mpu_unescapeHTML(res.msg);
          greetingMessage = mpu_linkifyUrls(greetingMessage);
          const visualReady = typeof mpuWaitForVisualReady === "function"
            ? mpuWaitForVisualReady()
            : Promise.resolve();

          return visualReady.then(function () {
            // A page-context or other blocking flow may have started while the
            // greeting response waited for character assets.
            if (mpuAiContextInProgress || mpuMessageBlocking || mpuDidChatTakeOver(chatGeneration)) {
              mpuLogger.logL("greetingSkippedCompetingFlow", "視覚初期化の待機中に別の対話が開始されたため、初回挨拶の表示をスキップします");
              // false means the greeting was not shown. The caller must not set
              // the first-visit cookie, so a later page load can retry it.
              finishGreeting(false);
              return;
            }

            // 等待期間訪客切換了角色：問候屬於原本的角色，只記入歷史、不顯示。
            // 回傳 false 讓呼叫端不寫入首訪 cookie，下次載入頁面時再打招呼。
            if (characterGeneration !== window.mpuCharacterGeneration) {
              mpuLogger.logL("greetingSkippedCharacterSwitch", "応答待ちの間にキャラクターが切り替わったため、初回挨拶は履歴にのみ記録します");
              mpuClearSystemPlaceholder("#ukagaka_msg");
              finishGreeting(false);
              return;
            }

            showMainDialog();
            mpu_typewriter(
              `<span style="color: ${mpuAiTextColor};">${greetingMessage}</span>`,
              "#ukagaka_msg",
            );

            // 觸發角色動畫（訪客問候是使用者觸發，強制播放動畫）
            if (
              typeof window.mpuCanvasManager !== "undefined" &&
              window.mpuCanvasManager.isCharacterMode
            ) {
              window.mpuCanvasManager.triggerCharacterAnimation(true);
            }

            // 顯示表情（如果有的話）
            if (res.emoji && typeof window.mpuEmojiManager !== "undefined") {
              mpuDisplayDialogueEmoji(res.emoji);
            }

            // 🔧 計時邏輯：打字完成 → displayDuration → autoTalkInterval
            if (mpuAiDisplayTimer !== null) {
              clearTimeout(mpuAiDisplayTimer);
              mpuSetAiDisplayTimer(null);
            }

            mpu_waitForTypewriterComplete(function () {
              if (mpuDidChatTakeOver(chatGeneration)) {
                finishGreeting();
                return;
              }
              // 打字完成後，開始 displayDuration 計時
              const displayDurationMs = mpuAiDisplayDuration * 1000;
              mpuSetAiDisplayTimer(setTimeout(function () {
                mpuSetAiDisplayTimer(null);
                finishGreeting();
              }, displayDurationMs));
            });
          });
        } else {
          mpuLogger.warnF("greetingFirstVisitorFailed", "初回訪問者への挨拶に失敗しました：%s", res);

          // 檢查是否是速率限制錯誤（請求過於頻繁）
          const isRateLimit =
            (res && res.error && (res.error.includes("請求過於頻繁") || res.error.includes("リクエストが多すぎます"))) ||
            (res && res.code === "rest_rate_limit_exceeded");

          if (isRateLimit && !mpuMessageBlocking && !mpuAiContextInProgress) {
            const rateLimitMessage =
              typeof mpuL10n !== "undefined" && mpuL10n.apiMagicInsufficient
                ? mpuL10n.apiMagicInsufficient
                : "…ちょっと待って。API魔力が足りない";
            showMainDialog();
            mpu_typewriter(
              `<span style="color: ${mpuAiTextColor};">${rateLimitMessage}</span>`,
              "#ukagaka_msg",
            );

            mpuAcquireMessageBlock("rate-limit-greeting");
            const waitTime = (mpuAiDisplayDuration || 8) * 1000;

            setTimeout(function () {
              mpuReleaseMessageBlock("rate-limit-greeting");
              showFallback();
            }, waitTime);
          } else {
            showFallback();
          }
        }
      })
      .catch((error) => {
        mpu_handle_error(error, "mpu_greet_first_visitor", {
          showToUser: false,
        });

        showFallback();
      });
  });
}

// ========== ukagaka-dialog.js ==========

// ====== 讀取外部對話 ======

// 每次載入對話檔就加一。被較新的載入取代、或送出後訪客切換了角色的舊載入，
// 晚到時不能改寫共用 store、顯示第一句或啟動自動對話。
let mpuDialogLoadToken = 0;
// 第一句延遲顯示的計時器。新的載入開始時取消，舊角色的第一句不會晚一步冒出來。
let mpuDialogFirstMessageTimer = null;

/**
 * 載入外部對話檔案
 * @param {string} file - 對話檔案名稱（路徑會被自動處理）
 * @param {boolean} skipFirstMessage - 是否跳過顯示第一句對話（用於 LLM 取代對話模式）
 */
function loadExternalDialog(file, skipFirstMessage = false) {
  const pure = (file || "").replace(/^.*[\\/]/, "");

  const loadToken = ++mpuDialogLoadToken;
  const characterGeneration = window.mpuCharacterGeneration;
  const quietAtLoad = window.mpuSecretTimer?.isQuiet();
  const showAutomaticLine = () => !quietAtLoad && !window.mpuSecretTimer?.isQuiet() && !window.mpuMenuModeActive;
  const isCurrentLoad = function () {
    return loadToken === mpuDialogLoadToken
      && characterGeneration === window.mpuCharacterGeneration;
  };
  if (mpuDialogFirstMessageTimer !== null) {
    clearTimeout(mpuDialogFirstMessageTimer);
    mpuDialogFirstMessageTimer = null;
  }

  const params = new URLSearchParams({
    file: pure,
    cur_num: typeof mpuGetCurrentUkagakaNum === "function" ? mpuGetCurrentUkagakaNum() : "",
  });

  const url = `${mpuRestUrl}dialog?${params.toString()}`;

  document.body.style.cursor = "wait";

  const msgElement = jQuery("#ukagaka_msg");
  const currentMsg = msgElement.text().trim();
  const initialMsg = msgElement.attr("data-initial-msg");
  const isInitialSystemMessage =
    msgElement.attr("data-initial-msg-system") === "1";
  const hasShownInitialMsg =
    initialMsg && currentMsg.indexOf(initialMsg) !== -1;

  // 初始訊息為 system placeholder（思考氣泡）時，主對話框維持隱藏，避免在自發
  // 對話載入前先閃出一個空白對話框；待 showFirstMessage 顯示真正的台詞時再淡入。
  if (showAutomaticLine() && jQuery("#ukagaka_msgbox").is(":hidden") && !isInitialSystemMessage) {
    mpu_showmsg(200);
  }

  // 檢查是否為睡眠模式且初始訊息為睡眠相關（優先使用伺服器端時間）
  let isDeepSleep = false;
  if (
    typeof window.mpuInfo !== "undefined" &&
    typeof window.mpuInfo.isDeepSleepTime !== "undefined"
  ) {
    isDeepSleep = window.mpuInfo.isDeepSleepTime;
  } else {
    // 備用：使用客戶端時間（向後兼容）
    const now = new Date();
    const hour = now.getHours();
    isDeepSleep = hour >= 0 && hour < 6;
  }
  // 使用隱藏標記檢測睡眠模式（由 PHP 端統一添加）
  const isSleepMessage =
    initialMsg && initialMsg.includes("<!-- mpu-sleep -->");

  if (showAutomaticLine() && !hasShownInitialMsg && !isInitialSystemMessage) {
    // 睡眠模式下，如果初始訊息是睡眠相關的，不要覆蓋它
    if (isDeepSleep && isSleepMessage) {
      mpuLogger.logL("dialogLoadingMessageSkippedSleepMessage", "🌙 睡眠モード：睡眠メッセージを検出したため、読み込みメッセージの表示をスキップします");
      // 不顯示載入訊息，保持睡眠訊息
    } else {
      const loadingMessage =
        typeof mpuL10n !== "undefined" && mpuL10n.thinkingMessage
          ? mpuL10n.thinkingMessage
          : "えっと…何を話せばいいかな…";
      // §16.3-A：thinking placeholder，跳過角色動畫
      mpu_typewriter(loadingMessage, "#ukagaka_msg", null, { systemPlaceholder: true });
    }
  }

  mpuFetch(url, {
    cancelPrevious: true,
    // 不分檔名：新的載入（例如切換角色）會取消還沒回來的舊載入
    requestId: "loadExternalDialog",
    timeout: 15000,
    retries: 1,
  })
    .then((resp) => {
      if (!isCurrentLoad()) {
        mpuLogger.logL("dialogStaleLoadDiscarded", "loadExternalDialog: 新しい読み込みまたはキャラクター切り替えの後に届いた会話データを破棄しました");
        return;
      }
      if (typeof resp !== "object") {
        throw new Error(resp.error || "Expected JSON response from server.");
      }

      if (resp && !resp.error && Array.isArray(resp.msg)) {
        // Bind to the generation captured when the request was sent, after
        // the load-token check. Personality is only a storage-key component.
        resp.storiesGeneration = characterGeneration;
        if (resp.msg.length === 0) {
          mpuLogger.warnL("dialogExternalFileEmpty", "loadExternalDialog: 会話ファイルが空です");
          mpuSetDialogStore({
            msg: [],
            auto_msg: resp.auto_msg || "",
            next_msg: resp.next_msg || 0,
            default_msg: resp.default_msg || 0,
            stories: resp.stories || null,
            storiesGeneration: characterGeneration,
          });
          if (skipFirstMessage || !showAutomaticLine()) {
            mpuLogger.logL("dialogExternalFileEmptyLlmFallback", "loadExternalDialog: LLM 置換会話モードのため会話ファイルが空です。LLM 生成に依存します");
            jQuery("#ukagaka").stop(true, true).fadeIn(200);
            document.body.style.cursor = "auto";
            return;
          }
          mpu_typewriter((window.mpuL10n && window.mpuL10n.dialogEmpty) || "ダイアログファイルが空です。内容を確認してください", "#ukagaka_msg");
          mpu_showmsg(400);
          jQuery("#ukagaka").stop(true, true).fadeIn(200);
          document.body.style.cursor = "auto";
          return;
        }

        try {
          mpuSetDialogStore(resp);
          mpuSetDialogNextMode(resp.next_msg == 1 ? "random" : "sequential");
          mpuSetDialogDefaultMsg(resp.default_msg == 1 ? 1 : 0);

          if (skipFirstMessage || !showAutomaticLine()) {
            mpuLogger.logL("dialogFallbackLoadedFirstLineSuppressed", "loadExternalDialog: LLM 置換会話モードでフォールバック会話データを読み込みましたが、最初の一文は表示しません");
            let first = 0;
            if (mpuDefaultMsg === 0 && resp.msg.length) {
              first = Math.floor(Math.random() * resp.msg.length);
            }
            jQuery("#ukagaka_msgnum").html(first);
            jQuery("#ukagaka").stop(true, true).fadeIn(200);
            document.body.style.cursor = "auto";
            return;
          }

          let firstMessageShown = false;

          const showFirstMessage = function () {
            if (!isCurrentLoad()) return;
            if (mpuDialogFirstMessageTimer !== null) {
              clearTimeout(mpuDialogFirstMessageTimer);
              mpuDialogFirstMessageTimer = null;
            }

            if (firstMessageShown) {
              mpuLogger.logL("dialogFirstLineDuplicateBlocked", "loadExternalDialog: 最初の会話文を重複表示しようとしたため阻止しました");
              return;
            }

            if (!showAutomaticLine()) {
              msgElement.removeAttr("data-initial-msg-system");
              return;
            }

            if (typeof mpuStoryTalkIsPlaying === "function" && mpuStoryTalkIsPlaying()) {
              firstMessageShown = true;
              msgElement.removeAttr("data-initial-msg-system");
              return;
            }

            // 睡眠模式檢查：如果在未喚醒的睡眠模式下，跳過第一句對話
            if (
              typeof mpu_isUnawokenSleepMode === "function" &&
              mpu_isUnawokenSleepMode()
            ) {
              mpuLogger.logL("dialogFirstLineSkippedUnawokenSleepMode", "🌙 睡眠モードでまだ目を覚ましていないため、最初の内蔵会話をスキップし、睡眠メッセージを維持します");
              firstMessageShown = true; // 標記為已處理，避免重複嘗試
              // 睡眠模式下不啟動自動對話
              return;
            }

            firstMessageShown = true;

            // 第一句也從不重複袋子抽，算進這一輪，之後的自發對話才不會馬上又抽到它。
            let first = 0;
            if (mpuDefaultMsg === 0 && resp.msg.length) {
              first = mpuDrawBuiltInIndex(resp);
            }
            // 從初始思考氣泡 placeholder 切換到真正的自發對話：清除氣泡並淡入主對話框。
            if (isInitialSystemMessage) {
              if (typeof mpuClearSystemPlaceholder === "function") {
                mpuClearSystemPlaceholder({ context: "initial" });
              }
              msgElement.removeAttr("data-initial-msg-system");
              if (jQuery("#ukagaka_msgbox").is(":hidden")) mpu_showmsg(200);
            }
            mpuDisplayBuiltInMessage(resp, first);
            jQuery("#ukagaka_msgnum").html(first);

            // 等待第一句對話打字完成後啟動自動對話
            if (mpuAutoTalk) {
              mpu_waitForTypewriterComplete(function () {
                if (isCurrentLoad()) startAutoTalk();
              });
            }
          };

          // 使用通用函數等待當前打字效果完成
          mpu_waitForTypewriterComplete(function () {
            if (!firstMessageShown && isCurrentLoad()) {
              mpuDialogFirstMessageTimer = setTimeout(showFirstMessage, 1000);
            }
          });
        } catch (e) {
          mpu_handle_error(e, "loadExternalDialog:process_data", {
            showToUser: showAutomaticLine(),
            userMessage:
              mpuIsDebugMode()
                ? `処理データの読み込みに失敗しました：${e.message}`
                : ((window.mpuL10n && window.mpuL10n.processingError) || "ダイアログデータの処理中にエラーが発生しました。後でもう一度お試しください。"),
          });
        }
      } else {
        const errorMsg = resp && resp.error ? resp.error : ((window.mpuL10n && window.mpuL10n.loadingFailed) || "読み込みに失敗しました。後でもう一度お試しください。");
        if (showAutomaticLine()) jQuery("#ukagaka_msg").html(errorMsg);

        if (!mpuGetDialogStore()) {
          mpuSetDialogStore({
            msg: [],
            auto_msg: "",
            next_msg: 0,
            default_msg: 0,
          });
          mpuLogger.warnF("dialogBackendErrorUseEmptyFallback", "loadExternalDialog: バックエンドがエラーを返したため、空の mpuMsgList をフォールバックとして設定します - %s", errorMsg);
        }
      }
      jQuery("#ukagaka").stop(true, true).fadeIn(200);
      document.body.style.cursor = "auto";
    })
    .catch((error) => {
      // 被較新的載入取消、或已換了角色：錯誤不屬於目前的畫面
      if (!isCurrentLoad()) return;
      mpu_handle_error(error, "loadExternalDialog", {
        showToUser: showAutomaticLine(),
        userMessage:
          mpuIsDebugMode()
            ? `ダイアログの読み込みに失敗しました：${error.message}`
            : ((window.mpuL10n && window.mpuL10n.dialogLoadFailed) || "ダイアログファイルの読み込みに失敗しました。後でもう一度お試しください。"),
      });

      if (!mpuGetDialogStore()) {
        mpuSetDialogStore({
          msg: [],
          auto_msg: "",
          next_msg: 0,
          default_msg: 0,
        });
        mpuLogger.warnL("dialogLoadFailedUseEmptyFallback", "loadExternalDialog: 読み込みに失敗したため、空の mpuMsgList をフォールバックとして設定します");
      }

      jQuery("#ukagaka").stop(true, true).fadeIn(200);
      document.body.style.cursor = "auto";
    });
}

// ========== ukagaka-chat-history.js ==========
// ====== 互動對話模式 ======
// 對話模式狀態
window.mpuChatModeActive = false;
window.mpuChatRequesting = false;
// 每次開關聊天就遞增。請求記下送出時的世代，回應到達時世代不同就是過期回應：
// 照常記入歷史，但不寫進目前畫面。
window.mpuChatGeneration = 0;
// 離開聊天時設下的 5 秒訊息阻擋是否仍由離開流程持有
window.mpuChatExitBlocking = false;
const MPU_CHAT_HISTORY_KEY = "mpu_chat_history";
const MPU_CHAT_SESSION_KEY = "mpu_chat_tab_session_id";
const MPU_MAX_CHAT_HISTORY = 40; // synthetic+assistant 各佔一則，20 個互動事件 = 40 entries

function mpu_generateChatSessionId() {
  if (
    typeof window !== "undefined" &&
    window.crypto &&
    typeof window.crypto.randomUUID === "function"
  ) {
    return window.crypto.randomUUID().replace(/-/g, "");
  }

  return (
    "mpu" +
    Date.now().toString(36) +
    Math.random().toString(36).slice(2, 12)
  ).toLowerCase();
}

function mpu_getOrCreateChatSessionId(forceNew = false) {
  if (!forceNew && window.mpuChatSessionId) {
    return window.mpuChatSessionId;
  }

  // Generate once per page instance. Browsers copy sessionStorage when a tab is
  // duplicated, so restoring an ID from it can make two live tabs share one
  // checksum session. Full navigation safely starts a new server checksum.
  window.mpuChatSessionId = mpu_generateChatSessionId();
  try {
    window.sessionStorage.setItem(MPU_CHAT_SESSION_KEY, window.mpuChatSessionId);
  } catch (e) {
    window.__mpuChatTabSessionId = window.mpuChatSessionId;
  }
  return window.mpuChatSessionId;
}

/**
 * 從 localStorage 載入對話歷史
 */
function mpu_loadChatHistory() {
  // 使用通用存儲函數，支援多層後備機制
  const stored = mpu_getLocal(MPU_CHAT_HISTORY_KEY);
  if (stored && Array.isArray(stored)) {
    window.mpuChatHistory = stored.slice(-MPU_MAX_CHAT_HISTORY);
    return true;
  }
  window.mpuChatHistory = [];
  return false;
}

/**
 * 儲存對話歷史到 localStorage
 */
function mpu_saveChatHistory() {
  // 使用通用存儲函數，支援多層後備機制
  const toSave = (window.mpuChatHistory || []).slice(-MPU_MAX_CHAT_HISTORY);
  mpu_setLocal(MPU_CHAT_HISTORY_KEY, toSave);
}

/**
 * Return the raw history window shared by request transport and persistence.
 * The backend applies the same 40-entry boundary before checksum filtering.
 *
 * @returns {Array}
 */
function mpu_getChatHistoryForRequest() {
  return (window.mpuChatHistory || []).slice(-MPU_MAX_CHAT_HISTORY);
}

/**
 * 找出某筆歷史在目前陣列中的位置。重新進入聊天時 mpu_loadChatHistory() 會換成
 * 從 storage 讀回的新陣列，原本的物件參考就找不到了，所以再以內容比對。
 *
 * @param {Object} entry
 * @returns {number} 找不到時為 -1
 */
function mpu_findChatHistoryEntry(entry) {
  const history = window.mpuChatHistory || [];
  const direct = history.indexOf(entry);
  if (direct !== -1) return direct;
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (m && m.role === entry.role && m.timestamp === entry.timestamp && m.content === entry.content) {
      return i;
    }
  }
  return -1;
}

/**
 * 把回應放在它所回答的那一輪之後。請求進行中，離開聊天的自語或送禮可能已先
 * 寫入歷史；直接 push 會讓回應和它的提問分開。
 *
 * @param {Object} userEntry - 送出時寫入的 user 訊息
 * @param {Object} assistantEntry
 */
function mpu_insertChatReply(userEntry, assistantEntry) {
  const index = mpu_findChatHistoryEntry(userEntry);
  if (index === -1) {
    window.mpuChatHistory.push(assistantEntry);
  } else {
    window.mpuChatHistory.splice(index + 1, 0, assistantEntry);
  }
  mpu_saveChatHistory();
}

/**
 * 撤回送出失敗的 user 訊息。最後一筆未必是它（離開聊天後會追加自語）。
 *
 * @param {Object} userEntry
 */
function mpu_removeChatHistoryEntry(userEntry) {
  const index = mpu_findChatHistoryEntry(userEntry);
  if (index !== -1) {
    window.mpuChatHistory.splice(index, 1);
    mpu_saveChatHistory();
  }
}

/**
 * 清除對話歷史
 */
function mpu_clearChatHistory() {
  window.mpuChatHistory = [];
  // 使用通用存儲函數刪除
  mpu_delLocal(MPU_CHAT_HISTORY_KEY);
  // 清空歷史時同步輪替 session，避免 checksum 將合法 reset 視為篡改
  mpu_getOrCreateChatSessionId(true);
}

// ========== ukagaka-chat-mode.js ==========
/**
 * OK 鈕（#mpu_ok_btn）的動作隨狀態改變：一般是下一句、對話模式是送出、
 * 禮物選單打開時是送出禮物（與附言）。讓 aria-label / title 跟著說實話。
 */
function mpuSyncOkButtonLabel() {
  const btn = document.getElementById("mpu_ok_btn");
  const labels = (typeof mpuL10n !== "undefined" && mpuL10n.okButtonLabels) || null;
  if (!btn || !labels) return;
  const picker = document.querySelector("#ukagaka_chat_input .mpu-gift-picker");
  let key = "next";
  if (document.getElementById("ukagaka_msgbox")?.classList?.contains("menu-story-playing")) {
    key = "stopStory";
  } else if (window.mpuChatModeActive) {
    key = picker && !picker.hidden ? "gift" : "send";
  }
  const label = labels[key];
  if (label) {
    btn.setAttribute("aria-label", label);
    btn.setAttribute("title", label);
  }
}

/**
 * 清除主對話框的串流狀態：屬性、標籤，以及名牌讓位用的標籤寬度。
 */
function mpuClearStreamBadge() {
  const msgbox = document.getElementById("ukagaka_msgbox");
  if (!msgbox) return;
  msgbox.removeAttribute("data-mpu-stream-state");
  msgbox.style.removeProperty("--mpu-internal-dialog-badge-width");
  jQuery(msgbox).children(".mpu-state-badge").remove();
}

/**
 * 切換對話模式
 * @param {boolean} enable - 是否啟用對話模式
 */
function mpu_toggleChatMode(enable, { handoffToMenu = false } = {}) {
  const $msgbox = jQuery("#ukagaka_msgbox");
  const $chatInput = jQuery("#ukagaka_chat_input");
  const $input = jQuery("#mpu_user_input");

  mpuClearStreamBadge();

  if (typeof enable === "undefined") {
    enable = !window.mpuChatModeActive;
  }

  if (enable) {
    window.mpuSecretMenu?.close({ forChat: true });
    if (window.mpuStoryTalk) window.mpuStoryTalk.cancel("chat");
    // 清醒時開聊天會直接顯示歡迎詞，不經過 triggerFrierenSpeaking，擺頭要在這裡停
    window.mpuFrierenManager?.interruptFrierenReadAnimation?.();
  }

  window.mpuChatModeActive = enable;
  if (enable) window.mpuSecretTimer?.updateTeaBubble();
  window.mpuChatGeneration += 1;
  mpuSyncOkButtonLabel();

  // 睡眠中按 OK 喚醒後設下的「略過下一次手動翻書」只屬於喚醒當下那次 OK。
  // 對話模式送出訊息不會消費它，若不在切換時清掉，離開對話後 8 秒內的手動「下一句」會被略過翻書。
  window.mpuSkipNextManualBookFlip = false;
  window.mpuSkipBookFlipExpireToken = null;

  if (enable) {
    // 進入對話模式
    mpuLogger.logL("chatModeEntered", "インタラクティブ会話モードに入りました");

    // 自動台詞送出時會把訊息框淡出（600ms）。淡出途中框仍算可見，下面的
    // 「隱藏就顯示」判斷會落空，淡出結束後聊天框就看不見了。先讓進行中的
    // 動畫直接跑完，再依實際狀態顯示。
    $msgbox.stop(true, true);

    // 離開聊天時設下的阻擋屬於已關閉的那次聊天。5 秒內重新進入時，離開的計時器
    // 因世代不同而不再動作，所以由這裡釋放；否則阻擋會留到下次離開為止，OK 鈕與
    // 送禮都會被擋住。其他互動（例如送禮）仍持有阻擋時不解除，由該流程收尾。
    if (window.mpuChatExitBlocking) {
      window.mpuChatExitBlocking = false;
      mpuReleaseMessageBlock("chat-exit");
    }

    // 暫停自動對話
    if (mpuAutoTalkTimer !== null) {
      stopAutoTalk();
    }

    // 載入對話歷史（用於上下文，但不顯示）
    mpu_loadChatHistory();

    // 觸發角色喚醒動畫（睡眠模式時會先喚醒）
    if (
      typeof window.mpuCanvasManager !== "undefined" &&
      window.mpuCanvasManager.isCharacterMode
    ) {
      // 檢查是否為睡眠模式（需要喚醒動畫）- 使用通用函數
      const needsWakeUp =
        typeof mpu_isUnawokenSleepMode === "function" &&
        mpu_isUnawokenSleepMode();

      if (needsWakeUp) {
        // 檢查是否有喚醒動畫文件（通用方法，支援各種角色管理器）
        const hasWakeUpAnimation =
          typeof window.mpuCanvasManager !== "undefined" &&
          typeof window.mpuCanvasManager.hasWakeUpAnimation === "function" &&
          window.mpuCanvasManager.hasWakeUpAnimation();
        const showChatAfterWake = function (reactionDisplayed) {
          $msgbox.addClass("chat-mode");
          $chatInput.slideDown(400, function () {
            if (!reactionDisplayed) {
              showWelcome();
            } else if ($msgbox.is(":hidden")) {
              mpu_showmsg(400);
            }
            setTimeout(() => $input.focus(), 250);
          });
        };
        const requestWakeThenShowChat = function () {
          if (typeof mpu_send_wake_up_request !== "function") {
            showChatAfterWake(false);
            return;
          }
          mpu_send_wake_up_request()
            .then(showChatAfterWake)
            .catch(function () {
              showChatAfterWake(false);
            });
        };

        if (hasWakeUpAnimation) {
          window.mpuForceWakeUpNextTime = true;
          // 有喚醒動畫：先淡出對話框（隱藏 ZZZ），等待喚醒動畫完成後再顯示
          $msgbox.fadeOut(1000, function () {
            // 在對話框隱藏後，開始喚醒動畫（skipBookFlip = true：不翻書）
            window.mpuCanvasManager.triggerCharacterAnimation(
              true,
              function () {
                // 喚醒動畫完成後，再取得被喚醒的第一句反應
                requestWakeThenShowChat();
              },
              true,
            ); // skipBookFlip = true：開啟對話時不翻書
          });
        } else {
          // 沒有喚醒動畫：直接取得被喚醒的第一句反應
          requestWakeThenShowChat();
        }
      } else {
        // 非睡眠模式：正常流程（不觸發動畫，只在回答問題時播放）
        $chatInput.slideDown(400);
        $msgbox.addClass("chat-mode");

        // 直接顯示歡迎訊息，不播放動畫
        showWelcome();
      }
    } else {
      // 非角色動畫模式：顯示輸入框並直接顯示歡迎訊息
      $chatInput.slideDown(400);
      $msgbox.addClass("chat-mode");
      showWelcome();
    }

    function showWelcome() {
      // 顯示歡迎訊息（不觸發動畫，只在回答問題時播放）
      const welcomeMsg =
        typeof mpuL10n !== "undefined" && mpuL10n.chatWelcome
          ? mpuL10n.chatWelcome
          : "有什麼想聊的嗎？";
      mpu_typewriter(welcomeMsg, "#ukagaka_msg", null, true); // true = skipCharacterAnimation

      // 確保對話框可見
      if ($msgbox.is(":hidden")) {
        mpu_showmsg(400);
      }

      // 聚焦輸入框
      setTimeout(() => $input.focus(), 250);
    }
  } else {
    if (handoffToMenu) {
      $chatInput.stop(true, true).hide();
      $msgbox.removeClass("chat-mode");
      return;
    }

    // 退出對話模式
    mpuLogger.logL("chatModeExited", "インタラクティブ会話モードを終了しました");

    // 隱藏輸入框
    $chatInput.slideUp(400);
    $msgbox.removeClass("chat-mode");

    // 設置訊息阻擋，防止退出後立即說話
    mpuAcquireMessageBlock("chat-exit");
    window.mpuChatExitBlocking = true;

    // 顯示「結束對話」的訊息（不觸發動畫，只在回答問題時播放）
    const exitMsg =
      typeof mpuL10n !== "undefined" && mpuL10n.chatExit
        ? mpuL10n.chatExit
        : "……";
    // 使用 skipAnimation 參數來跳過動畫
    mpu_typewriter(exitMsg, "#ukagaka_msg", null, true); // true = skipCharacterAnimation

    // 延遲 5 秒後恢復正常狀態。5 秒內又開關過聊天時，只有最後一次離開的計時器有效：
    // 否則前一次的計時器會提早解除阻擋，並多說一句離開台詞。
    const exitGeneration = window.mpuChatGeneration;
    setTimeout(() => {
      if (exitGeneration === window.mpuChatGeneration) {
        window.mpuChatExitBlocking = false;
        mpuReleaseMessageBlock("chat-exit");
        // 送禮、速率限制冷卻等流程仍持有阻擋時，之後的恢復交給該流程。
        if (mpuMessageBlocking) {
          return;
        }

        // Every quiet activity keeps the balloon closed, not only tea.
        if (window.mpuSecretTimer?.isQuiet()) {
          mpu_hidemsg(0);
          window.mpuSecretTimer.updateTeaBubble();
          return;
        }

        // 顯示一條隨機對話
        const store = mpuGetDialogStore();
        if (
          store &&
          Array.isArray(store.msg) &&
          store.msg.length > 0
        ) {
          const randomIdx = mpuRandomBuiltInIndex(store);
          const exitContent = mpuDisplayBuiltInMessage(store, randomIdx);
          // 將隨機對話加入歷史，確保下次開啟互動對話模式有完整脈絡
          if (exitContent && Array.isArray(window.mpuChatHistory)) {
            window.mpuChatHistory.push({ role: "user", content: "（独り言）", type: "synthetic", timestamp: Date.now() });
            window.mpuChatHistory.push({ role: "assistant", content: exitContent, type: "auto_talk", timestamp: Date.now() });
            if (typeof mpu_saveChatHistory === "function") mpu_saveChatHistory();
          }
        }

        // 恢復自動對話
        if (mpuAutoTalk) {
          startAutoTalk();
        }
      }
    }, 5000);
  }
}

// ========== ukagaka-chat-format.js ==========
/**
 * 把文字中的 HTML 特殊字元轉成實體，讓它只能當純文字顯示。
 *
 * @param {string} text - 原始文字
 * @returns {string} 跳脫後的文字
 */
function mpu_escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * 把 Markdown 連結的網址解析成可以放進 <a href> 的絕對網址。
 *
 * 以瀏覽器實際解析的結果為準（解析時會移除 Tab／換行，所以不能只看字串開頭）：
 * 絕對網址只接受 http(s)；相對網址解析後必須仍在本站。
 * javascript:、data:、//other.host、/<Tab>/other.host 等一律回傳 null。
 *
 * @param {string} url - 原始（未跳脫）網址
 * @returns {string|null} 正規化後的網址，或 null
 */
function mpu_resolveMarkdownHref(url) {
  const raw = String(url).trim();
  if (raw === "") return null;

  // 以目前頁面的網址為基準，#section、?page=2 這類相對連結才會留在這一頁
  const loc = typeof window !== "undefined" && window.location ? window.location : null;
  const base = loc && loc.href ? loc.href : null;
  const origin = loc && loc.origin ? loc.origin : null;
  let parsed;
  try {
    parsed = base ? new URL(raw, base) : new URL(raw);
  } catch (e) {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

  // 相對網址（沒寫 scheme）只能留在本站
  if (!/^https?:/i.test(raw) && parsed.origin !== origin) return null;

  return parsed.href;
}

/**
 * 在已跳脫的純文字上套用粗體與斜體。
 *
 * @param {string} escaped - 已經過 mpu_escapeHtml 的文字
 * @returns {string}
 */
function mpu_renderMarkdownEmphasis(escaped) {
  return (
    escaped
      // 處理粗體 **text** 或 __text__
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/__(.+?)__/g, "<strong>$1</strong>")
      // 處理斜體 *text* 或 _text_（排除已處理的粗體）
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/\b_([^_]+)_\b/g, "<em>$1</em>")
  );
}

/**
 * 輕量級 Markdown 解析（處理粗體、斜體、連結和行內代碼）
 *
 * 用於增強 AI 對話的閱讀體驗，將常見的 Markdown 語法轉換為 HTML。
 * 輸入是 LLM 的回覆，不可信任，所以不在整段 HTML 上做字串替換：
 * 先把行內代碼與連結切成獨立的 token（各自跳脫、各自產生 HTML），
 * 剩下的文字跳脫後才套粗體／斜體，最後一次換回 token。
 * 已產生的 HTML 不會再被後續的替換掃到，回覆裡原有的 HTML 也只會照字面顯示。
 *
 * @param {string} text - 原始文字
 * @returns {string} 轉換後的 HTML
 */
function mpu_parseMarkdown(text) {
  if (!text || typeof text !== "string") return text;

  // token 以私用區字元標記；先移除輸入中原有的這些字元，避免偽造 token
  const PUA_START = 0xe000;
  const TOKEN_BASE = 0xe100;
  const PUA_END = 0xf8ff;
  const OPEN = String.fromCharCode(PUA_START);
  const CLOSE = String.fromCharCode(PUA_START + 1);
  const tokens = [];
  const keep = (html) => {
    if (TOKEN_BASE + tokens.length > PUA_END) return html;
    tokens.push(html);
    return OPEN + String.fromCharCode(TOKEN_BASE + tokens.length - 1) + CLOSE;
  };
  const tokenPattern = new RegExp(
    OPEN + "([" + String.fromCharCode(TOKEN_BASE) + "-" + String.fromCharCode(PUA_END) + "])" + CLOSE,
    "g",
  );
  const tokenIndex = (ch) => ch.charCodeAt(0) - TOKEN_BASE;
  const codeRaw = [];

  let source = text.replace(
    new RegExp("[" + String.fromCharCode(PUA_START) + "-" + String.fromCharCode(PUA_END) + "]", "g"),
    "",
  );

  // 1. 行內代碼 `code`：內容一律當純文字
  source = source.replace(/`([^`]+)`/g, (match, code) => {
    codeRaw.push(match);
    return keep(
      '<code style="background:#f0f0f0;padding:1px 4px;border-radius:3px;font-family:monospace;font-size:0.9em;">' +
        mpu_escapeHtml(code) +
        "</code>",
    );
  });

  // 網址裡被當成代碼切走的部分，驗證前換回原本的字面文字
  const restoreCode = (value) =>
    value.replace(tokenPattern, (m, ch) => codeRaw[tokenIndex(ch)] || "");

  // 2. 連結 [text](url)：安全的網址才變成連結，其餘只留文字
  source = source.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (match, label, url) => {
    // 連結文字裡的代碼 token 在這裡就展開，因為連結本身也會變成 token
    const labelHtml = mpu_renderMarkdownEmphasis(mpu_escapeHtml(label)).replace(
      tokenPattern,
      (m, ch) => tokens[tokenIndex(ch)] || "",
    );
    const href = mpu_resolveMarkdownHref(restoreCode(url));
    if (!href) return keep(labelHtml);
    return keep(
      '<a href="' +
        mpu_escapeHtml(href) +
        '" target="_blank" rel="noopener noreferrer">' +
        labelHtml +
        "</a>",
    );
  });

  // 3. 其餘文字：跳脫後套粗體／斜體，最後一次換回 token（替換結果不會再被掃描）
  return mpu_renderMarkdownEmphasis(mpu_escapeHtml(source)).replace(
    tokenPattern,
    (m, ch) => tokens[tokenIndex(ch)] || "",
  );
}

// ========== ukagaka-chat-sse.js ==========
/**
 * 使用 SSE (Server-Sent Events) 獲取 AI 回應
 *
 * @param {string} url - 請求 URL
 * @param {object} options - Fetch 選項
 * @param {object} handlers - 事件處理器 { onEvent, onStart, onDelta, onStatus, onNonce, onDone, onError, onToolRequest, onToolResult }
 */
window.MPU_EVENTS = window.MPU_EVENTS || {
  STREAM_DELTA: "stream.delta",
  STREAM_STATUS: "stream.status",
  STREAM_DONE: "stream.done",
  STREAM_ERROR: "stream.error",
  TOOL_REQUEST: "tool.request",
  TOOL_RESULT: "tool.result",
  NONCE_REFRESH: "nonce.refresh",
};

function mpuNormalizeSseEvent(eventName, data) {
  const legacyMap = {
    start: window.MPU_EVENTS.STREAM_STATUS,
    delta: window.MPU_EVENTS.STREAM_DELTA,
    status: window.MPU_EVENTS.STREAM_STATUS,
    done: window.MPU_EVENTS.STREAM_DONE,
    error: window.MPU_EVENTS.STREAM_ERROR,
    tool_result: window.MPU_EVENTS.TOOL_RESULT,
    nonce: window.MPU_EVENTS.NONCE_REFRESH,
  };

  if (data && typeof data === "object" && data.kind && data.payload !== undefined) {
    return { name: data.kind, data: data.payload, envelope: data };
  }

  return { name: legacyMap[eventName] || eventName, data, envelope: null };
}

async function mpuFetchSSE(url, options, handlers) {
  const controller = options.controller || new AbortController();
  const signal = controller.signal;
  let terminalEventReceived = false;

  try {
    const sessionTok = typeof mpuEnsureSessionToken === 'function' ? await mpuEnsureSessionToken() : (window.mpuSessionToken || '');
    const response = await fetch(url, {
      ...options,
      signal,
      headers: {
        ...options.headers,
        "X-WP-Nonce": typeof mpuRestNonce !== "undefined" ? mpuRestNonce : "",
        "X-MPU-Session-Token": sessionTok,
      },
    });

    // [Fix Issue 2] JSON Fallback：若後端回傳 application/json (如 /debug_mcp 或標準錯誤)
    const contentType = response.headers.get("content-type");
    if (contentType && contentType.includes("application/json")) {
      const json = await response.json();
      if (response.ok) {
        if (handlers.onDone) handlers.onDone(json);
      } else {
        if (handlers.onError) handlers.onError(json);
      }
      return;
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(
        errorData.message || `HTTP error! status: ${response.status}`,
      );
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let lineBuffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      lineBuffer += decoder.decode(value, { stream: true });

      // [Fix Issue 1] 支援 Windows (\r\n\r\n) 與 Unix (\n\n) 換行符切分 Frame
      const frames = lineBuffer.split(/\r?\n\r?\n/);
      lineBuffer = frames.pop() || "";

      for (let frame of frames) {
        if (!frame.trim()) continue;

        // 拆分 Frame 內的每一行 (支援 \r\n 或 \n)
        const frameLines = frame.split(/\r?\n/);
        let eventName = "message";
        let dataStr = "";

        for (let line of frameLines) {
          if (line.startsWith("event: ")) {
            eventName = line.substring(7);
          } else if (line.startsWith("data: ")) {
            dataStr = line.substring(6);
          }
        }

        if (!dataStr) continue;

        let data;
        try {
          data = JSON.parse(dataStr);
        } catch (e) {
          data = dataStr;
        }

        const normalized = mpuNormalizeSseEvent(eventName, data);
        eventName = normalized.name;
        data = normalized.data;
        if (handlers.onEvent) handlers.onEvent(eventName, data, normalized.envelope);

        switch (eventName) {
          case window.MPU_EVENTS.STREAM_STATUS:
            if (data && (data.type === "executing_tool" || data.message)) {
              if (handlers.onStatus) handlers.onStatus(data);
            } else if (handlers.onStart) {
              handlers.onStart(data);
            }
            break;
          case "start":
            if (handlers.onStart) handlers.onStart(data);
            break;
          case window.MPU_EVENTS.STREAM_DELTA:
          case "delta":
            if (handlers.onDelta) handlers.onDelta(data);
            break;
          case "emotion":
            if (handlers.onEmotion) handlers.onEmotion(data);
            break;
          case "think":
            if (handlers.onThink) handlers.onThink(data);
            break;
          case "think_delta":
            if (handlers.onThinkDelta) handlers.onThinkDelta(data);
            break;
          case "status":
            if (handlers.onStatus) handlers.onStatus(data);
            break;
          case window.MPU_EVENTS.NONCE_REFRESH:
          case "nonce":
            if (data.new_token && typeof mpuRestNonce !== "undefined") {
              window.mpuRestNonce = data.new_token;
              mpuLogger.log("REST Nonce refreshed via SSE");
            }
            if (handlers.onNonce) handlers.onNonce(data);
            break;
          case window.MPU_EVENTS.STREAM_DONE:
          case "done":
            terminalEventReceived = true;
            if (handlers.onDone) handlers.onDone(data);
            return;
          case window.MPU_EVENTS.STREAM_ERROR:
          case "error":
            terminalEventReceived = true;
            if (handlers.onError) handlers.onError(data);
            return; // [Fix] 直接結束，避免 throw 導致 catch 再次觸發 onError
          case window.MPU_EVENTS.TOOL_REQUEST:
            if (handlers.onToolRequest) handlers.onToolRequest(data);
            break;
          case window.MPU_EVENTS.TOOL_RESULT:
            if (handlers.onToolResult) handlers.onToolResult(data);
            break;
          case "ping":
            break;
        }
      }
    }

    if (!terminalEventReceived && handlers.onError) {
      const error = new Error("SSE stream ended before completion.");
      error.code = "mpu_sse_incomplete";
      handlers.onError(error);
    }
  } catch (error) {
    if (error.name === "AbortError") {
      mpuLogger.log("SSE Request aborted");
      // [Fix 漏洞 8] 通知呼叫端清理歷史狀態
      if (handlers.onAbort) handlers.onAbort();
    } else {
      if (handlers.onError) handlers.onError(error);
    }
  }
}

// ========== ukagaka-chat-send.js ==========
let mpuChatAbortController = null;

/**
 * 發送用戶訊息
 */
function mpu_sendUserMessage() {
  if (window.mpuSecretMenu?.consumeInputIfSecret()) return;
  const $input = jQuery("#mpu_user_input");
  const message = $input.val().trim();

  if (!message || mpuChatRequesting) {
    if (mpuChatRequesting) {
      mpuLogger.logL("chatWaitingForResponse", "応答待ちです。しばらくお待ちください");
    }
    return;
  }

  // Accepted input replaces the previous status, including local commands.
  mpuClearStreamBadge();

  // 指令攔截：/reset 或 /clear 清除對話歷史（僅管理員）
  if (message === "/reset" || message === "/clear") {
    if (mpuPreSettings && mpuPreSettings.is_admin) {
      mpu_clearChatHistory();
      $input.val("");
      mpu_typewriter("（記憶を消去しました...）", "#ukagaka_msg");
      mpuLogger.logL("chatHistoryCleared", "会話履歴をクリアしました");
      return;
    }
    // 非管理員：不攔截，讓訊息流入下方 AI 路徑，由 visitor_rejection 引導角色拒絕
  }

  // 指令攔截：/remember 萃取並保存管理人記憶（僅管理員）
  // 非管理員不攔截，讓訊息流入下方 AI 路徑，由 visitor_rejection 引導角色拒絕
  if (message === "/remember" && mpuPreSettings && mpuPreSettings.is_admin) {
    $input.val("");
    const filteredHistory = (window.mpuChatHistory || [])
      .filter(function(m) {
        return (m.role === "user" || m.role === "assistant") && m.type !== "synthetic";
      })
      .slice(-20)
      .map(function(m) {
        return { role: m.role, content: (m.content || "").substring(0, 200) };
      });
    if (filteredHistory.length === 0) {
      mpu_typewriter("（会話履歴がないよ）", "#ukagaka_msg");
      return;
    }
    mpu_typewriter("（記憶を整理してる…）", "#ukagaka_msg");
    const nonce = (mpuPreSettings && mpuPreSettings.rest_nonce) ? mpuPreSettings.rest_nonce : "";
    fetch(mpuRestUrl + "memory/extract", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-WP-Nonce": nonce,
      },
      body: JSON.stringify({ history: filteredHistory }),
    })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (data.status === "updated") {
          mpu_typewriter("（記憶を更新したよ）", "#ukagaka_msg");
        } else if (data.status === "no_memory") {
          mpu_typewriter("（保存できる記憶はなかったね）", "#ukagaka_msg");
        } else {
          mpu_typewriter("（記憶の更新に失敗したよ）", "#ukagaka_msg");
        }
      })
      .catch(function() {
        mpu_typewriter("（記憶の更新に失敗したよ）", "#ukagaka_msg");
      });
    return;
  }

  // /visitor-info と /check-spam-event は管理員専用
  // 非管理員：不攔截，讓訊息流入下方 AI 路徑，由 visitor_rejection 引導角色拒絕

  // 指令攔截：/help 顯示可用指令
  if (message === "/help") {
    $input.val("");
    let helpText =
      "【コマンド一覧】<br>/help - このヘルプを表示";
    if (mpuPreSettings && mpuPreSettings.is_admin) {
      helpText +=
        "<br>【管理者専用】<br>/reset - 会話履歴を消去<br>/clear - 同上<br>/visitor-info - 訪客情報を照会<br>/check-spam-event - スパム状況を確認<br>/debug_mcp - MCPツール診断<br>/remember - フリーレンに記憶を保存させる";
    }
    mpu_typewriter(helpText, "#ukagaka_msg");
    return;
  }

  mpuLogger.logF("chatSendingUserMessage", "ユーザーメッセージを送信します：%s", message);
  const chatSessionId = mpu_getOrCreateChatSessionId();

  // 1. UI 防呆：清空並鎖定輸入框
  $input.val("").prop("disabled", true);
  mpuChatRequesting = true;

  // 如果有舊請求，中止它
  if (mpuChatAbortController) {
    mpuChatAbortController.abort();
  }
  mpuChatAbortController = new AbortController();

  // 添加用戶訊息到歷史（用於上下文，但不顯示）
  const userEntry = {
    role: "user",
    content: message,
    type: "chat",
    timestamp: Date.now(),
  };
  window.mpuChatHistory.push(userEntry);
  // [Fix] 立即存檔，防止 F5 導致歷史遺失造成 Checksum Mismatch
  mpu_saveChatHistory();

  // 回應到達前聊天被關閉或重新開啟時，這是過期回應：伺服器已把它記入 checksum，
  // 所以照常寫入歷史（接在它回答的那一輪之後），但不寫進目前的畫面。
  // 切換角色也一樣：回應屬於送出時的角色，不能顯示在新角色身上。
  const chatGeneration = window.mpuChatGeneration;
  const characterGeneration = window.mpuCharacterGeneration;
  const isStaleReply = function () {
    return chatGeneration !== window.mpuChatGeneration
      || characterGeneration !== window.mpuCharacterGeneration;
  };
  // 切換角色時畫面上沒有新台詞會蓋掉思考中的 placeholder，要自己清。
  const clearStalePlaceholder = function () {
    if (characterGeneration !== window.mpuCharacterGeneration) {
      mpuClearSystemPlaceholder("#ukagaka_msg");
    }
  };

  // 獲取頁面上下文（複用現有函數）
  const pageContext = mpu_get_page_context();

  // 準備 FormData
  const formData = new FormData();
  formData.append("message", message);
  formData.append("history", JSON.stringify(mpu_getChatHistoryForRequest()));
  // 告訴後端畫面上是哪個角色，切換角色後才會用該角色的人格回應
  formData.append("cur_num", mpuGetCurrentUkagakaNum());
  if (chatSessionId) {
    formData.append("session_id", chatSessionId);
  }
  formData.append("page_title", pageContext.title || "");
  formData.append(
    "page_content",
    (pageContext.content || "").substring(0, 2000),
  );

  // 判斷是否使用 Streaming (暫時預設啟用，若 provider 支援)
  const useStreaming =
    typeof mpuPreSettings !== "undefined" &&
    mpuPreSettings &&
    mpuPreSettings.streaming_enabled === true;

  if (useStreaming) {
    let fullResponse = "";
    const $msg = jQuery("#ukagaka_msg");
    mpuShowSystemPlaceholder({ context: "chat" });
    mpuMarkSystemPlaceholder($msg); // §16.3-A：直接 .html() 的 placeholder 需手動標記

    // Streaming typewriter queue — 區域 timer，絕不碰全域 mpuTypewriterTimer
    let streamTypewriterTimer = null;
    let streamDisplayedText = "";
    let streamPendingText = "";
    let streamDone = false;
    let streamDoneData = null;
    let streamFinalized = false;
    let streamEmotionApplied = false;
    let streamThinkText = "";
    const streamWatchdogMs = 45000;
    let streamWatchdogTimer = null;
    let streamTimedOut = false;
    const $msgbox = jQuery("#ukagaka_msgbox");

    function streamTimeoutMessage() {
      if (typeof mpuL10n !== "undefined" && mpuL10n.streamTimeout) {
        return mpuL10n.streamTimeout;
      }
      if (typeof mpuL10n !== "undefined" && mpuL10n.connectionError) {
        return mpuL10n.connectionError;
      }
      return "Connection timed out. Please try again.";
    }

    function streamErrorMessage(error) {
      if (
        error &&
        error.code === "mpu_sse_incomplete" &&
        typeof mpuL10n !== "undefined" &&
        mpuL10n.connectionError
      ) {
        return mpuL10n.connectionError;
      }
      if (error && error.message) return error.message;
      if (error && error.error) return error.error;
      if (typeof mpuL10n !== "undefined" && mpuL10n.connectionError) {
        return mpuL10n.connectionError;
      }
      return "Connection error. Please try again.";
    }

    function setStreamState(state) {
      $msgbox.attr("data-mpu-stream-state", state);
      const labels =
        (typeof mpuL10n !== "undefined" && mpuL10n.streamStates) || {};
      const label = labels[state] || "";
      let badge = $msgbox.children(".mpu-state-badge");
      if (badge.length === 0) {
        badge = jQuery('<span class="mpu-state-badge" aria-live="polite"></span>');
        $msgbox.append(badge);
      }
      badge.text(label);
      // 名牌與標籤同在上框線：把標籤實際寬度交給 CSS，名牌據此讓出空間
      $msgbox[0].style.setProperty("--mpu-internal-dialog-badge-width", badge.outerWidth() + "px");
    }

    function clearStreamState() {
      mpuClearStreamBadge();
    }

    function clearStreamWatchdog() {
      if (streamWatchdogTimer !== null) {
        clearTimeout(streamWatchdogTimer);
        streamWatchdogTimer = null;
      }
    }

    function armStreamWatchdog() {
      clearStreamWatchdog();
      if (streamFinalized) return;
      streamWatchdogTimer = setTimeout(() => {
        if (streamFinalized || !mpuChatRequesting) return;
        streamTimedOut = true;
        if (!isStaleReply()) setStreamState("timeout");
        if (mpuChatAbortController) {
          mpuChatAbortController.abort();
        }
      }, streamWatchdogMs);
    }

    function stopStreamTypewriter() {
      clearTimeout(streamTypewriterTimer);
      streamTypewriterTimer = null;
      streamPendingText = "";
      streamDone = false;
    }

    function rollbackLastUserMessage() {
      mpu_removeChatHistoryEntry(userEntry);
    }

    function releaseStreamInput() {
      mpuChatRequesting = false;
      mpuChatAbortController = null;
      $input.prop("disabled", false);
      if (window.mpuChatModeActive) $input.focus();
    }

    function handleStreamFailure(error, timedOut) {
      if (streamFinalized) return;
      streamFinalized = true;
      clearStreamWatchdog();
      // §16.3-A：失敗 / 中斷 / 逾時 / abort 一律清除 placeholder 標記，避免殘影
      mpuClearSystemPlaceholder($msg);

      const isBusy =
        !timedOut &&
        error &&
        (error.code === "mpu_chat_lock_busy" ||
          (error.data && error.data.status === 429));
      // 過期請求的失敗不屬於目前的畫面：只撤回歷史、解鎖輸入
      const stale = isStaleReply();

      if (stale) {
        clearStreamState();
      } else if (isBusy) {
        setStreamState("busy");
      } else if (timedOut) {
        setStreamState("timeout");
      } else if (error) {
        setStreamState("error");
      } else {
        clearStreamState();
      }
      stopStreamTypewriter();
      rollbackLastUserMessage();
      releaseStreamInput();
      if (stale) {
        mpuLogger.warn("SSE failed after chat was closed or reopened:", error);
      } else if (isBusy) {
        const busyMsg =
          (error && error.message) ||
          (typeof mpuL10n !== "undefined" &&
            mpuL10n.streamStates &&
            mpuL10n.streamStates.busy) ||
          "混雑中…";
        mpu_typewriter(busyMsg, "#ukagaka_msg");
        mpuLogger.warn("Chat lock busy:", error);
      } else if (timedOut) {
        mpu_typewriter(streamTimeoutMessage(), "#ukagaka_msg");
        mpuLogger.warn("SSE watchdog timeout");
      } else if (error) {
        const errorMsg = streamErrorMessage(error);
        mpu_typewriter(errorMsg, "#ukagaka_msg");
        mpuLogger.error("SSE Error:", error);
      }
    }

    function streamStartDrain() {
      if (streamTypewriterTimer !== null) return;
      streamTickDrain();
    }

    function streamTickDrain() {
      if (isStaleReply()) {
        // 畫面已不屬於這個請求：停止逐字顯示，剩下的只記入歷史
        streamPendingText = "";
      }
      if (streamPendingText.length === 0) {
        streamTypewriterTimer = null;
        if (streamDone) streamFinalize(streamDoneData);
        return;
      }
      const immediate = mpuTypewriterSpeed === 0;
      const chunkSize = immediate ? streamPendingText.length : Math.min(4, Math.max(1, Math.floor(streamPendingText.length / 80)));
      streamDisplayedText += streamPendingText.slice(0, chunkSize);
      streamPendingText = streamPendingText.slice(chunkSize);
      $msg.html(mpu_parseMarkdown(streamDisplayedText));
      if (immediate) {
        streamTypewriterTimer = null;
        if (streamDone) streamFinalize(streamDoneData);
      } else {
        streamTypewriterTimer = setTimeout(streamTickDrain, mpuTypewriterSpeed);
      }
    }

    function streamFinalize(data) {
      if (streamFinalized) return;
      streamFinalized = true;
      clearStreamWatchdog();
      clearStreamState();
      // §16.3-A：正式回應落定，清除 placeholder 標記（涵蓋無 delta 的 JSON fallback）
      mpuClearSystemPlaceholder($msg);
      mpuChatAbortController = null;
      const finalMsg = data.msg || fullResponse;
      const stale = isStaleReply();
      if (data.think && !stale) {
        mpuShowThinkBubble(data.think, { source: "llm", context: "chat" });
      }
      // [Fix] SSE 端點偶爾會回 JSON（例如 /debug_mcp redirect、非 streaming
      // provider 的同步 fallback）。這條路徑沒有 delta，streamTickDrain
      // 從沒跑過，$msg 還停在「（…えっと…）」placeholder。在這裡補渲染。
      if (!stale && streamDisplayedText === "" && streamPendingText === "" && finalMsg) {
        // msg_html 只有伺服器自己組的管理員報告（/debug_mcp）會帶；LLM 回覆一律走 Markdown 跳脫
        $msg.html(data.msg_html === true ? finalMsg : mpu_parseMarkdown(finalMsg));
      }
      mpu_insertChatReply(userEntry, {
        role: "assistant",
        content: finalMsg,
        type: "chat",
        timestamp: Date.now(),
      });
      mpuChatRequesting = false;
      $input.prop("disabled", false);
      if (window.mpuChatModeActive) $input.focus();
      if (stale) {
        mpuLogger.logL("chatStaleReplyRecorded", "会話モードを閉じた（または開き直した）後に届いた応答を、表示せずに会話履歴へ記録しました");
        return;
      }
      if (data.emoji && !streamEmotionApplied && typeof window.mpuEmojiManager !== "undefined") {
        mpuDisplayDialogueEmoji(data.emoji);
      }
      if (
        typeof window.mpuCanvasManager !== "undefined" &&
        window.mpuCanvasManager.isCharacterMode
      ) {
        window.mpuCanvasManager.triggerCharacterAnimation(true);
      }
    }

    armStreamWatchdog();
    mpuFetchSSE(
      mpuRestUrl + "chat/user-stream",
      {
        method: "POST",
        body: formData,
        controller: mpuChatAbortController,
      },
      {
        onEvent: (eventName) => {
          if (
            eventName === window.MPU_EVENTS.STREAM_DONE ||
            eventName === window.MPU_EVENTS.STREAM_ERROR
          ) {
            clearStreamWatchdog();
            return;
          }
          armStreamWatchdog();
        },
        onStart: (data) => {
          if (isStaleReply()) return;
          setStreamState("thinking");
          mpuLogger.log("SSE Started:", data);
        },
        onDelta: (data) => {
          if (data.text) {
            fullResponse += data.text;
          }
          // 過期串流不可碰畫面：第一個 delta 會清空訊息框，重開後的歡迎語會被清掉
          if (isStaleReply()) return;
          setStreamState("streaming");
          if (data.text) {
            if (streamDisplayedText === "" && streamPendingText === "") {
              // §16.3-A：首個正式 delta 抵達，placeholder 退場，清除標記
              mpuClearSystemPlaceholder($msg);
              $msg.empty();
            }
            streamPendingText += data.text;
            streamStartDrain();
          }
        },
        onStatus: (data) => {
          if (isStaleReply()) return;
          let statusMsg = "";

          if (data.type === "thinking_start") {
            setStreamState("thinking");
            return;
          }
          if (data.type === "thinking_end") {
            setStreamState(streamPendingText || streamDisplayedText ? "streaming" : "thinking");
            return;
          }

          if (data.type === "executing_tool" && data.tool) {
            // [Fix] 使用 mpuL10n 本地化模板
            const template =
              typeof mpuL10n !== "undefined" && mpuL10n.executingTool
                ? mpuL10n.executingTool
                : "正在執行工具：%s...";
            statusMsg = template.replace("%s", data.tool);
          } else if (data.message) {
            // Fallback
            statusMsg = data.message;
          }

          if (statusMsg) {
            setStreamState(data.type === "executing_tool" ? "tool" : "status");
            mpuShowSystemPlaceholder({ context: "chat", text: statusMsg });
            mpuMarkSystemPlaceholder($msg); // §16.3-A：status placeholder
          }
        },
        onToolRequest: (data) => {
          if (isStaleReply()) return;
          const toolName = data.tool || data.name || "";
          let statusMsg = data.message || "";

          if (!statusMsg && toolName) {
            const template =
              typeof mpuL10n !== "undefined" && mpuL10n.executingTool
                ? mpuL10n.executingTool
                : "正在執行工具：%s...";
            statusMsg = template.replace("%s", toolName);
          }

          if (statusMsg) {
            setStreamState("tool");
            mpuShowSystemPlaceholder({ context: "chat", text: statusMsg });
            mpuMarkSystemPlaceholder($msg); // §16.3-A：tool placeholder
          }
        },
        onEmotion: (data) => {
          if (isStaleReply()) return;
          if (!data || streamEmotionApplied) {
            if (window.console && console.debug) {
              console.debug("MPU stream ignored extra emotion event", data);
            }
            return;
          }
          const emoji = data.file || (data.tag ? `${data.tag}.png` : "");
          if (emoji && typeof window.mpuEmojiManager !== "undefined") {
            mpuDisplayDialogueEmoji(emoji);
            streamEmotionApplied = true;
          }
        },
        onThink: (data) => {
          if (isStaleReply()) return;
          if (data && data.text) {
            streamThinkText = data.text;
            mpuClearSystemPlaceholder($msg);
            mpuShowThinkBubble(streamThinkText, { source: "llm", context: "chat" });
            mpuLogger.log("SSE think:", streamThinkText);
          }
        },
        onThinkDelta: (data) => {
          if (isStaleReply()) return;
          if (data && data.text) {
            streamThinkText += data.text;
            mpuClearSystemPlaceholder($msg);
            mpuShowThinkBubble(streamThinkText, { source: "llm", context: "chat" });
            mpuLogger.log("SSE think delta:", data.text);
          }
        },
        onDone: (data) => {
          streamDone = true;
          streamDoneData = data;
          if (streamTypewriterTimer === null && streamPendingText.length === 0) {
            streamFinalize(data);
          }
          // 否則 streamTickDrain 跑完後自動呼叫 streamFinalize
        },
        onError: (error) => {
          handleStreamFailure(error, false);
        },
        onAbort: () => {
          handleStreamFailure(streamTimedOut ? new Error(streamTimeoutMessage()) : null, streamTimedOut);
        },
      },
    );
  } else {
    // 傳統同步模式
    $input.val("").prop("disabled", true);
    mpuShowSystemPlaceholder({ context: "chat" });
    mpuMarkSystemPlaceholder("#ukagaka_msg"); // §16.3-A：同步 chat placeholder（真實回應經 typewriter 自動清除）

    mpuFetch(mpuRestUrl + "chat/user", {
      method: "POST",
      body: formData,
      timeout: 60000,
      retries: 1,
      requestId: "mpu_user_chat",
      cancelPrevious: true,
    })
      .then((res) => {
        if (isStaleReply()) {
          if (res && res.msg && !res.error) {
            mpu_insertChatReply(userEntry, {
              role: "assistant",
              content: res.msg,
              timestamp: Date.now(),
            });
            mpuLogger.logL("chatStaleReplyRecorded", "会話モードを閉じた（または開き直した）後に届いた応答を、表示せずに会話履歴へ記録しました");
          }
          clearStalePlaceholder();
          return;
        }

        if (res && res.msg && !res.error) {
          const aiResponse = res.msg;
          if (res.think) {
            mpuShowThinkBubble(res.think, { source: "llm", context: "chat" });
          }
          mpu_insertChatReply(userEntry, {
            role: "assistant",
            content: aiResponse,
            timestamp: Date.now(),
          });
          // msg_html 只有伺服器自己組的管理員報告（/debug_mcp）會帶；LLM 回覆一律走 Markdown 跳脫
          mpu_typewriter(
            res.msg_html === true ? aiResponse : mpu_parseMarkdown(aiResponse),
            "#ukagaka_msg",
            null,
            true,
          );

          if (
            typeof window.mpuCanvasManager !== "undefined" &&
            window.mpuCanvasManager.isCharacterMode
          ) {
            window.mpuCanvasManager.triggerCharacterAnimation(true);
          }

          if (res.emoji && typeof window.mpuEmojiManager !== "undefined") {
            mpuDisplayDialogueEmoji(res.emoji);
          }
        } else {
          const errorMsg = res && res.error ? res.error : "抱歉，無法取得回應";
          mpu_typewriter(errorMsg, "#ukagaka_msg");
        }
      })
      .catch((error) => {
        // [Fix 漏洞 4] 錯誤時撤回已 push 的 user 訊息，防止下一輪 checksum mismatch
        mpu_removeChatHistoryEntry(userEntry);

        if (isStaleReply()) {
          mpuLogger.logL("chatModeClosedDiscardError", "会話モードが閉じているため、エラーメッセージを破棄します");
          clearStalePlaceholder();
          return;
        }

        mpu_handle_error(error, "mpu_sendUserMessage", { showToUser: false });
        // 優先顯示後端回傳的錯誤訊息（如權限不足），否則才用通用字串
        const syncErrorMsg = (error && error.message) ? error.message : "（…連線好像有點問題…）";
        mpu_typewriter(syncErrorMsg, "#ukagaka_msg");
      })
      .finally(() => {
        mpuChatRequesting = false;
        $input.prop("disabled", false);
        if (window.mpuChatModeActive) {
          $input.focus();
        }
      });
  }
}

// ========== ukagaka-chat-events.js ==========
// 綁定對話模式事件
jQuery(document).ready(function () {
  // 初始化：載入對話歷史
  if (typeof mpu_loadChatHistory === "function") {
    mpu_loadChatHistory();
    mpu_getOrCreateChatSessionId();
    mpuLogger.logF("chatHistoryLoadedOnPageLoad", "ページ読み込み：会話履歴を読み込みました。現在の記録数：%s", window.mpuChatHistory.length);
  }

  // 第三個按鈕點擊事件：根據設定決定是對話還是切換春菜
  jQuery("#mpu_chat_toggle").on("click", function (e) {
    e.preventDefault();
    if (mpuIsChatModeEnabled()) {
      // 啟用互動對話模式
      mpu_toggleChatMode();
    } else {
      // 執行原本的角色切換功能
      if (typeof mpuChange === "function") {
        mpuChange("");
      }
    }
  });

  // 輸入框 Enter 鍵發送
  jQuery("#mpu_user_input").on("keypress", function (e) {
    if (e.which === 13 && !e.shiftKey) {
      e.preventDefault();
      mpu_sendUserMessage();
    }
  });

  // OK 按鈕（✅）：對話模式中送出訊息，一般模式下一句
  jQuery("#mpu_ok_btn").on("click", function (e) {
    e.preventDefault();
    if (window.mpuSecretMenu?.handleOk() || window.mpuSecretMenu?.consumeInputIfSecret()) return;

    // 檢查是否正在處理裝飾物對話
    // 原本讀的是 mpuCanvasManager.decorationChatInProgress，該物件沒有這個屬性，
    // 守衛從未生效（實際靠 mpuMessageBlocking 擋下）。改用與自動對話相同的判斷。
    if (mpuIsInteractionDialogActive()) {
      mpuLogger.logL("chatButtonIgnoredDecorationDialogActive", "装飾品会話中のため、ボタンクリックを無視します");
      return;
    }

    // 檢查訊息是否被阻擋
    if (mpuMessageBlocking) {
      mpuLogger.logL("chatButtonIgnoredMessageBlocking", "メッセージがブロックされているため、ボタンクリックを無視します");
      return;
    }

    var handleOkAction = function () {
      if (mpuChatModeActive) {
        mpu_sendUserMessage();
      } else {
        mpu_nextmsg("");
      }
    };

    // 若處於睡眠且尚未喚醒，先播放喚醒動畫再送出（無論是否在對話模式）
    var needsWakeUp =
      typeof mpu_isUnawokenSleepMode === "function" &&
      mpu_isUnawokenSleepMode();
    var hasWakeUpAnimation =
      typeof window.mpuCanvasManager !== "undefined" &&
      window.mpuCanvasManager.isCharacterMode &&
      typeof window.mpuCanvasManager.hasWakeUpAnimation === "function" &&
      window.mpuCanvasManager.hasWakeUpAnimation();
    var handleWakeThenOkAction = function () {
      if (typeof mpu_send_wake_up_request !== "function") {
        handleOkAction();
        return;
      }
      mpu_send_wake_up_request()
        .then(function (reactionDisplayed) {
          if (!reactionDisplayed) {
            handleOkAction();
            return;
          }
          // 起床台詞已經打在框裡，走 mpu_nextmsg 會被 mpu_typewriter 清掉重打，
          // 等於白生成。但睡眠期間 startAutoTalk() 對「尚未喚醒」直接 return，
          // 計時鏈早就斷了，不接回去的話下一句要等使用者再按一次 OK。
          // 此處只重啟計時器，台詞留在畫面上，下一句照睡眠間隔自己來。
          if (typeof startAutoTalk === "function") {
            startAutoTalk();
          }
        })
        .catch(function () {
          handleOkAction();
        });
    };

    if (needsWakeUp) {
      if (!hasWakeUpAnimation) {
        handleWakeThenOkAction();
        return;
      }

      const $msgbox = jQuery("#ukagaka_msgbox");
      // 動畫途中に対話モードを出入りすると mpu_toggleChatMode() が旗標を清除する。
      // その後に届く完了回呼が旗標を立て直さないよう、押した時点の世代を覚えておく。
      const wakeChatGeneration = window.mpuChatGeneration;
      window.mpuForceWakeUpNextTime = true;
      // 有喚醒動畫：先淡出對話框（隱藏 ZZZ），等待喚醒動畫完成後再顯示
      $msgbox.fadeOut(1000, function () {
        // 在對話框隱藏後，開始喚醒動畫（skipBookFlip = true：不翻書）
        window.mpuCanvasManager.triggerCharacterAnimation(
          true,
          function () {
            if (wakeChatGeneration === window.mpuChatGeneration) {
              window.mpuSkipNextManualBookFlip = true;
              // chat 模式下 handleOkAction 會走 mpu_sendUserMessage，不會消費此旗標；
              // 設一個 8 秒上限的後備清理，避免旗標殘留影響後續手動互動。
              const expireToken = Date.now();
              window.mpuSkipBookFlipExpireToken = expireToken;
              setTimeout(function () {
                if (window.mpuSkipBookFlipExpireToken === expireToken) {
                  window.mpuSkipNextManualBookFlip = false;
                  window.mpuSkipBookFlipExpireToken = null;
                }
              }, 8000);
            }
            handleWakeThenOkAction();
          },
          true
        );
      });
      return;
    }

    handleOkAction();
  });

  // Cancel 按鈕（❌）：對話模式中退出對話，一般模式隱藏對話框
  jQuery("#mpu_cancel_btn").on("click", function (e) {
    e.preventDefault();
    if (window.mpuSecretMenu?.back()) return;

    // 對話模式中：cancel 直接退出，不受 mpuMessageBlocking 阻擋
    // （mpuMessageBlocking 是阻擋自動對話切換用，不應阻擋使用者主動退出）
    if (mpuChatModeActive) {
      mpu_toggleChatMode(false);
      mpuLogger.logL("chatModeExitRequested", "会話モードを終了します");
      return;
    }

    // 非對話模式：檢查是否正在處理裝飾物對話
    // 原本讀的是 mpuCanvasManager.decorationChatInProgress，該物件沒有這個屬性，
    // 守衛從未生效（實際靠 mpuMessageBlocking 擋下）。改用與自動對話相同的判斷。
    if (mpuIsInteractionDialogActive()) {
      mpuLogger.logL("chatButtonIgnoredDecorationDialogActive", "装飾品会話中のため、ボタンクリックを無視します");
      return;
    }

    // 非對話模式：檢查訊息是否被阻擋
    if (mpuMessageBlocking) {
      mpuLogger.logL("chatButtonIgnoredMessageBlocking", "メッセージがブロックされているため、ボタンクリックを無視します");
      return;
    }

    mpu_hidemsg("");
  });

  mpuLogger.logL("chatModeInitialized", "インタラクティブ会話モードを初期化しました");
});

// ========== ukagaka-chat-wake.js ==========
/**
 * 發送喚醒角色請求給後端
 */
function mpu_display_wake_reaction(res) {
  const fallbackPool =
    res && res.sleep_phase === "nap"
      ? [
          "……食べたばかりなんだけど。",
          "……少しだけ昼寝してたのに。",
          "……お腹いっぱいで、まだ眠い。",
          "……午後は眠いね。",
          "……もう少しだけ、目を閉じてたかった。",
        ]
      : res && res.sleep_phase === "oversleep"
      ? [
          "……もう少し寝ていたかったんだけど。",
          "……起こすの、少し早くない？",
          "……あと少しだけ寝るつもりだったのに。",
          "……二度寝の途中だったんだけど。",
          "……もう朝？ まだ眠い。",
          "……あと五分。人間の五分でいいから。",
          "……夢の続き、ちょうどいいところだったのに。",
          "……布団がまだ私を放してくれない。",
          "……起きる。起きるけど、今じゃなくてもいい。",
          "……まだ少し、夢の中にいたかった。",
          "……もう少し静かに起こしてほしかった。",
        ]
      : res && res.sleep_phase === "deep_sleep"
        ? [
            "……今、起こす必要あった？",
            "……うるさい。まだ寝てたんだけど。",
            "……なに。急ぎの用？",
            "……眠い。あとでいい？",
            "……せっかく寝てたのに。",
            "……まだ頭が起きてないんだけど。",
            "……もう少しだけ寝かせて。",
            "……まだ朝じゃないでしょ。",
            "……夢を見てたところ。",
            "……今の用件、明日でもよくない？",
            "……起きた。たぶん。まだ半分だけ。",
            "……急ぎじゃないなら、あとにして。",
          ]
        : [];
  const fallbackReaction =
    fallbackPool.length > 0
      ? fallbackPool[Math.floor(Math.random() * fallbackPool.length)]
      : "";
  const reaction = String((res && res.wake_reaction) || fallbackReaction).trim();
  if (!reaction) {
    return false;
  }

  const output =
    typeof mpu_parseMarkdown === "function" ? mpu_parseMarkdown(reaction) : reaction;
  // 與其他內建台詞相同：先換表情再打字。後端給的是偵測到的表情，
  // 偵測不到時是角色 sleep_mode.json 的 wake_reaction_emoji（備用台詞也適用）。
  if (typeof mpuDisplayDialogueEmoji === "function") {
    mpuDisplayDialogueEmoji((res && res.emoji) || null);
  }
  mpu_typewriter(output, "#ukagaka_msg", null, true);
  if (jQuery("#ukagaka_msgbox").is(":hidden")) {
    mpu_showmsg(400);
  }

  if (Array.isArray(window.mpuChatHistory)) {
    window.mpuChatHistory.push({
      role: "assistant",
      content: reaction,
      type: "wake_reaction",
      timestamp: Date.now(),
    });
    if (typeof mpu_saveChatHistory === "function") {
      mpu_saveChatHistory();
    }
  }

  return true;
}

function mpu_send_wake_up_request() {
  if (window.mpuWakeRequestPromise) {
    return window.mpuWakeRequestPromise;
  }

  if (typeof mpuLogger !== "undefined") {
    mpuLogger.logL("wakeRequestPreparing", "🌅 キャラクターを起こします。リクエスト送信を準備しています...");
  }

  // 取得當前角色 ID（後端 mpu_wake_ghost 必填 personality_id）
  // 注意：這裡必須嚴格綁定目前人格，不做 default_1 fallback，避免跨人格寫錯喚醒狀態
  var personalityId =
    typeof window.mpuPersonalityId !== "undefined" && window.mpuPersonalityId
      ? window.mpuPersonalityId
      : typeof window.mpuInitData !== "undefined" &&
          window.mpuInitData &&
          window.mpuInitData.personality_id
        ? window.mpuInitData.personality_id
        : "";
  var ukagakaNum =
    typeof window.mpuInitData !== "undefined" &&
    window.mpuInitData &&
    window.mpuInitData.ukagaka_num
      ? window.mpuInitData.ukagaka_num
      : typeof window.mpuInitParams !== "undefined" &&
          window.mpuInitParams &&
          window.mpuInitParams.ukagaka_num
        ? window.mpuInitParams.ukagaka_num
        : "";

  if (!personalityId && !ukagakaNum) {
    if (typeof mpuLogger !== "undefined") {
      mpuLogger.warnL("wakeRequestCancelledMissingIdentity", "目覚めリクエストをキャンセルしました：personality_id/ukagaka_num が不足しているため、人格状態の混乱を避けます");
    }
    return Promise.resolve(false);
  }

  // 發送喚醒請求
  var wakeFormData = new FormData();
  if (personalityId) {
    wakeFormData.append("personality_id", personalityId);
  }
  if (ukagakaNum) {
    wakeFormData.append("ukagaka_num", ukagakaNum);
  }

  window.mpuWakeRequestPromise = mpuFetch(mpuRestUrl + "wake-ghost", {
    method: "POST",
    body: wakeFormData,
    timeout: 60000,
  })
    .then(function (res) {
      if (res && res.success) {
        if (typeof mpuLogger !== "undefined") {
          mpuLogger.logF("wakeRequestSucceeded", "目覚めに成功しました：%s", res);
        }
        // 更新本地狀態，避免重複喚醒請求
        if (typeof window.mpuInfo !== "undefined") {
          window.mpuInfo.isDeepSleepTime = false;

          // 如果是深度睡眠期間的暫時喚醒，額外記錄狀態供後續參考
          if (res.is_temporary) {
            if (typeof mpuLogger !== "undefined") {
              mpuLogger.logL("wakeRequestTemporaryDuringDeepSleep", "これは深い睡眠中の一時的な目覚めです");
            }
            window.mpuInfo.isTemporaryWakeUp = true;
          }
        }
        return mpu_display_wake_reaction(res);
      } else {
        if (typeof mpuLogger !== "undefined") {
          mpuLogger.warnF("wakeRequestResponseFailed", "目覚めリクエストの応答が失敗しました：%s", res);
        }
      }
      return false;
    })
    .catch(function (err) {
      if (typeof mpuLogger !== "undefined") {
        mpuLogger.warnF("wakeRequestFailedNonBlocking", "目覚めリクエストに失敗しましたが、通常動作には影響しません：%s", err);
      }
      return false;
    })
    .finally(function () {
      window.mpuWakeRequestPromise = null;
    });

  return window.mpuWakeRequestPromise;
}

// ========== ukagaka-features.js ==========
// ====== 事件處理 ======
function mpuNormalizeInitialSystemPlaceholder(text) {
  let value = String(text || "").trim();
  value = value.replace(/^<!--.*?-->/g, "").trim();
  value = value.replace(/^[（(]+/, "").replace(/[）)]+$/, "").trim();
  value = value.replace(/^[….\s]*えっと[….\s]*/u, "").trim();
  return value || "えっと";
}

function mpuIsCharacterVisible() {
  const img = document.getElementById("ukagaka_img");
  const canvas = document.getElementById("cur_ukagaka");
  if (!img || !canvas) {
    return false;
  }
  const style = window.getComputedStyle ? window.getComputedStyle(img) : img.style;
  return (
    style.visibility !== "hidden" &&
    style.display !== "none" &&
    canvas.width > 0 &&
    canvas.height > 0
  );
}

function mpuShowInitialSystemPlaceholderWhenReady(msgElement, initialMsg) {
  const startedAt = Date.now();
  const chatGeneration = window.mpuChatGeneration;
  // First-time visitors may need several seconds for shell/decoration assets.
  // Do not show the initial system bubble before the character itself is visible.
  const timeout = 12000;

  function show() {
    const manifestText = typeof mpuGetThinkingPlaceholder === "function"
      ? mpuGetThinkingPlaceholder("initial")
      : "";
    mpuShowSystemPlaceholder({
      context: "initial",
      text: manifestText || mpuNormalizeInitialSystemPlaceholder(initialMsg),
    });
    mpuMarkSystemPlaceholder(msgElement);
  }

  function wait() {
    if (window.mpuSecretTimer?.isQuiet() || mpuDidChatTakeOver(chatGeneration)) return;
    if (mpuIsCharacterVisible() || Date.now() - startedAt > timeout) {
      show();
      return;
    }
    window.requestAnimationFrame(wait);
  }

  wait();
}

/**
 * 開場を誰が受け持つかを決める。
 *
 * 管理人の再訪あいさつが予約済みで起動時の第一声（startup）が走るなら、開場はそちらが受け取る。
 * 初訪 Cookie のない別の端末から戻った管理人を「新しい訪客」として迎えないよう、
 * 初回訪問者あいさつより優先し、その端末にも初訪 Cookie を付ける。
 *
 * @param {Object}  res            設定データ
 * @param {boolean} startupWillRun 起動時の LLM 第一声を送るか（睡眠中などは false）
 * @returns {{returnGreeting: boolean, firstVisitGreeting: boolean, markFirstVisitSeen: boolean}}
 */
function mpuPlanOpening(res, startupWillRun) {
  const returnGreeting = res.return_greeting_pending === true && startupWillRun === true;
  const greetFirstVisitEnabled = res.ai_enabled === true && res.ai_greet_first_visit === true;
  return {
    returnGreeting,
    firstVisitGreeting: greetFirstVisitEnabled && !returnGreeting,
    markFirstVisitSeen: returnGreeting && res.ai_greet_first_visit === true,
  };
}

jQuery(document).ready(function () {
  if (typeof mpuInitStoryTalk === "function") mpuInitStoryTalk();
  window.mpuSecretMenu?.init();
  mpuLogger.logL("featuresJqueryReady", "jQuery ready を実行しました");

  // 確保 jQuery.cookie 已初始化
  if (!mpu_init_jquery_cookie()) {
    mpuLogger.errorL('jqueryCookieInitFailed', 'jQuery.cookie を初期化できません。一部の機能が正常に動作しない可能性があります');
  } else {
    mpuLogger.logL("featuresJqueryCookieInitialized", "jQuery.cookie を正常に初期化しました");
  }

  // 顯示初始訊息的打字效果
  const msgElement = jQuery("#ukagaka_msg");
  if (window.mpuSecretTimer?.isQuiet()) {
    mpu_hidemsg(0);
  } else if (msgElement.length) {
    const initialMsg = msgElement.attr("data-initial-msg");
    if (initialMsg) {
      // 清空內容，然後用打字效果顯示
      msgElement.html("");
      // §16.3-A：是否為 system placeholder 由 PHP 端標記決定（睡眠台詞 → 播動畫；
      // 思考中／placeholder → 跳動畫），不再依賴 JS 字串黑名單
      const isSystemMsg = msgElement.attr("data-initial-msg-system") === "1";
      if (isSystemMsg) {
        mpu_hidemsg(0);
        mpuShowInitialSystemPlaceholderWhenReady(msgElement, initialMsg);
      } else {
        mpu_typewriter(initialMsg, "#ukagaka_msg", null, {
          systemPlaceholder: false,
        });
      }
    }
  }

  // 載入外部對話
  function initExternalDialog() {
    const msgListElem = document.getElementById("ukagaka_msglist");
    const isLLMReplaceEnabled = typeof mpuPreSettings !== 'undefined' && mpuPreSettings.ollama_replace === true;

    if (isLLMReplaceEnabled) {
      mpuLogger.logL("featuresLlmReplaceDialogueFallbackLoaded", "LLM 置換会話が有効ですが、フォールバックとして内蔵会話も読み込みます");
    }

    if (
      msgListElem &&
      msgListElem.getAttribute("data-load-external") === "true"
    ) {
      const dialogFile = msgListElem.getAttribute("data-file");
      if (dialogFile) {
        loadExternalDialog(dialogFile, isLLMReplaceEnabled);
      }
    } else {
      try {
        const jsonText = msgListElem ? msgListElem.innerHTML.trim() : "";
        if (jsonText) {
          const dialogStore = JSON.parse(jsonText);
          mpuSetDialogStore(dialogStore);

          if (dialogStore.next_msg !== undefined) {
            mpuSetDialogNextMode(
              dialogStore.next_msg == 1 ? "random" : "sequential"
            );
          }
          if (dialogStore.default_msg !== undefined) {
            mpuSetDialogDefaultMsg(dialogStore.default_msg == 1 ? 1 : 0);
          }
        }
      } catch (e) {
        mpu_handle_error(e, "jQuery.ready:init_dialog_data");
      }
      if (!isLLMReplaceEnabled && mpuAutoTalk && !mpuAutoTalkTimer) {
        startAutoTalk();
      }
    }
  }

  initExternalDialog();

  /**
   * 處理設定資料並初始化功能
   * @param {Object} res - 設定資料
   */
  function processSettings(res) {
    // 防止重複調用（可能由 mpuInitComplete 和預載資料同時觸發）
    if (mpuIsSettingsProcessed()) {
      mpuLogger.logL("featuresProcessSettingsAlreadyHandled", "processSettings: 設定は処理済みのため、重複呼び出しをスキップします");
      return;
    }
    mpuSetSettingsProcessed(true);
    
    if (!res || typeof res !== "object") {
      mpuLogger.warnF("featuresGetSettingsInvalidResponse", "mpu_get_settings: 無効な応答です：%s", res);
      return;
    }

    mpuLogger.logF("featuresGetSettingsReceived", "mpu_get_settings: 設定を受信しました = %s", JSON.stringify(res));
    mpuLogger.log("mpu_get_settings: auto_talk =", res.auto_talk, ", ollama_replace_dialogue =", res.ollama_replace_dialogue);

    mpuSetAutoTalkEnabled(res.auto_talk === true);
    mpuLogger.logF("featuresGetSettingsAutoTalkSet", "mpu_get_settings: mpuAutoTalk を設定しました = %s", mpuAutoTalk);

    if (res.auto_talk_interval) {
      const iv = parseInt(res.auto_talk_interval, 10);
      if (!isNaN(iv) && iv > 0) {
        const baseInterval = iv * 1000;
        
        // 保存基礎間隔（用於動態調整睡眠模式）
        mpuSetBaseAutoTalkInterval(baseInterval);
        
        // 初始設定：檢查當前是否為睡眠模式
        // 優先使用伺服器端時間判定（避免客戶端/伺服器時區差異）
        let interval = baseInterval;
        let isDeepSleep = false;
        if (typeof window.mpuInfo !== 'undefined' && typeof window.mpuInfo.isDeepSleepTime !== 'undefined') {
          isDeepSleep = window.mpuInfo.isDeepSleepTime;
        } else {
          // 備用：使用客戶端時間（向後兼容）
          const now = new Date();
          const hour = now.getHours();
          isDeepSleep = hour >= 0 && hour < 6;
        }
        
        if (isDeepSleep) {
          // 睡眠模式：使用 frequency_multiplier = 0.0667（間隔延長 15 倍）
          const multiplier = res.sleep_mode && res.sleep_mode.frequency_multiplier 
              ? res.sleep_mode.frequency_multiplier 
              : 0.0667;
          interval = Math.round(baseInterval / multiplier);
          mpuLogger.logF("featuresSleepModeIntervalAdjusted", "🌙 睡眠モードが有効です（00:00~06:00）。間隔を %1$s ms に調整しました（元：%2$s ms）", interval, baseInterval);
        }
        
        mpuSetAutoTalkInterval(interval);
      }
      mpuLogger.logF("featuresGetSettingsAutoTalkIntervalSet", "mpu_get_settings: mpuAutoTalkInterval を設定しました = %s ms", mpuAutoTalkInterval);
    }
    if (res.ai_text_color) {
      mpuSetAiTextColor(res.ai_text_color);
    }
    if (res.ai_display_duration) {
      mpuSetAiDisplayDuration(parseInt(res.ai_display_duration, 10) || 8);
    }
    mpuSetOllamaReplaceDialogue(!!res.ollama_replace_dialogue);
    mpuSetEnableChatMode(!!res.enable_chat_mode);
    mpuLogger.logF("featuresLlmReplaceDialogueSettings", "LLM 置換会話設定：%1$s、インタラクティブ会話モード：%2$s", mpuOllamaReplaceDialogue ? "啟用" : "停用", mpuIsChatModeEnabled() ? "啟用" : "停用");

    // 睡眠模式檢測（移到外面以便後續判斷使用）
    const isDeepSleep = mpu_isDeepSleepTime();
    
    // 檢查初始訊息是否為睡眠相關
    const msgElement = jQuery("#ukagaka_msg");
    const initialMsg = msgElement.length ? msgElement.attr("data-initial-msg") : "";
    // 使用隱藏標記檢測睡眠模式（由 PHP 端統一添加）
    const isSleepMessage = initialMsg && initialMsg.includes('<!-- mpu-sleep -->');

    const quiet = window.mpuSecretTimer?.isQuiet();
    if (mpuOllamaReplaceDialogue && !quiet) {
      if (isDeepSleep && isSleepMessage) {
        // 睡眠模式下，完全跳過初始的 LLM 對話觸發
        // 讓睡眠訊息保持顯示，直到自動對話計時器自然觸發（約 300 秒後）
        mpuLogger.logL("featuresSleepModeSkipInitialLlmTrigger", "🌙 睡眠モード：初回 LLM 会話トリガーをスキップし、睡眠メッセージの表示を維持します");
        mpuLogger.logF("featuresSleepMessageRetainedUntilAutoTalk", "🌙 睡眠メッセージは自動会話タイマーが作動するまで表示を維持します（約 %s 秒後）", Math.round(mpuGetBaseAutoTalkInterval() / 0.0667 / 1000));
      } else {
        // 正常模式下，立即觸發 LLM 對話
      mpuLogger.logL("featuresLlmReplaceDialogueDelayInitialTrigger", "LLM 置換会話が有効です。初期メッセージの完了後に LLM 会話をトリガーします");
      mpu_waitForTypewriterComplete(function() {
        setTimeout(function () {
          mpu_nextmsg('startup');
        }, 1500);
      });
      }
    }

    // ⚠️ 當 LLM 取代對話啟用時，應在 startup 完成後再啟動自動對話
    // 否則計時器會在 LLM 回應返回前就觸發，導致對話互相覆蓋
    const shouldDelayAutoTalk = !quiet && mpuOllamaReplaceDialogue && !(isDeepSleep && isSleepMessage);

    mpuLogger.logF("featuresAutoTalkTogglePreparing", "mpu_get_settings: startAutoTalk/stopAutoTalk の呼び出しを準備します。mpuAutoTalk=%1$s、shouldDelayAutoTalk=%2$s", mpuAutoTalk, shouldDelayAutoTalk);
    if (mpuAutoTalk && !shouldDelayAutoTalk) {
      startAutoTalk();
    } else if (!mpuAutoTalk) {
      stopAutoTalk();
    }
    // 如果 shouldDelayAutoTalk 為 true，startAutoTalk 會在 mpu_nextmsg callback 中被觸發
    setAutoTalkUI();
    if (quiet) return;

    // 開場の担当：再訪あいさつの予約が初回訪問者あいさつより優先（mpuPlanOpening 参照）
    const opening = mpuPlanOpening(res, shouldDelayAutoTalk);
    const returnGreetingReserved = opening.returnGreeting;
    if (opening.markFirstVisitSeen) {
      mpu_setCookie("mpu_first_visit_" + (document.domain || "default"), "1", 365, "/");
    }

    if (opening.firstVisitGreeting) {
      if (mpuGreetInProgress) {
        return;
      }

      const firstVisitCookie =
        "mpu_first_visit_" + (document.domain || "default");

      if (typeof jQuery.cookie === "undefined") {
        mpu_init_jquery_cookie();
      }

      if (typeof jQuery.cookie === "undefined") {
        const isFirstVisit = !mpu_getCookie(firstVisitCookie);
        if (isFirstVisit) {
          mpuSetGreetInProgress(true);
          mpu_greet_first_visitor(res)
            .then((greetingDisplayed) => {
              if (greetingDisplayed !== false) {
                mpu_setCookie(firstVisitCookie, "1", 365, "/");
              }
              mpuSetGreetInProgress(false);
            })
            .catch((error) => {
              mpu_handle_error(error, "首次訪客打招呼:catch", {
                showToUser: false,
              });
              mpuSetGreetInProgress(false);
            });
        }
        return;
      }

      const isFirstVisit = !jQuery.cookie(firstVisitCookie);

      if (isFirstVisit) {
        mpuSetGreetInProgress(true);
        mpu_greet_first_visitor(res)
          .then((greetingDisplayed) => {
            if (greetingDisplayed !== false) {
              if (typeof jQuery.cookie !== "undefined") {
                jQuery.cookie(firstVisitCookie, "1", {
                  expires: 365,
                  path: "/",
                });
              } else {
                mpu_setCookie(firstVisitCookie, "1", 365, "/");
              }
            }
            mpuSetGreetInProgress(false);
          })
          .catch((error) => {
            mpu_handle_error(error, "首次訪客打招呼:catch2", {
              showToUser: false,
            });
            mpuSetGreetInProgress(false);
          });
        return;
      }
    }

    if (res.ai_enabled === true) {
      mpuLogger.logF("featuresPageAwareAiEnabled", "ページ感知 AI が有効です。トリガーページ条件 = %s", res.ai_trigger_pages);
      const shouldTrigger = mpu_check_page_trigger(res.ai_trigger_pages);

      mpuLogger.logF("featuresPageAwareTriggerCheckResult", "ページ感知チェック結果：shouldTrigger = %s", shouldTrigger);

      if (shouldTrigger) {
        const probability = parseInt(res.ai_probability || 10, 10);
        const roll = Math.floor(Math.random() * 100) + 1;

        mpuLogger.logF("featuresPageAwareProbabilityCheck", "ページ感知の確率チェック：設定確率=%1$s%%、ロール=%2$s、トリガー=%3$s", probability, roll, roll <= probability);

        // 管理人の再訪あいさつが予約済みなら開場は起動時の第一声に譲り、ページ感知はその後に回す
        const returnGreetingFirst =
          roll <= probability &&
          returnGreetingReserved &&
          typeof mpuRunAfterStartup === "function";
        if (returnGreetingFirst) {
          mpuLogger.log("ページ感知 AI は再訪あいさつの後に回します");
          mpuRunAfterStartup(mpu_chat_context);
          return;
        }

        if (roll <= probability) {
          mpuLogger.logL("featuresPageAwareAiTriggerScheduled", "ページ感知 AI は 3 秒後にトリガーされます");
          // 設置旗標，讓 startup/auto-talk 在頁面感知觸發前不搶先顯示 BOT 對話
          mpuSetContextPending(true);
          setTimeout(function () {
            mpuSetContextPending(false);
            mpu_chat_context();
          }, 3000);
          return;
        } else {
          mpuLogger.logL("featuresPageAwareAiProbabilitySkipped", "ページ感知 AI は確率チェックを通過しなかったため、トリガーしません");
        }
      } else {
        mpuLogger.logL("featuresPageAwareAiPageTypeSkipped", "ページ感知 AI はページタイプチェックを通過しなかったため、トリガーしません");
      }
    } else {
      mpuLogger.logF("featuresPageAwareAiDisabled", "ページ感知 AI は有効ではありません（ai_enabled = %s）", res.ai_enabled);
    }
  }

  // 優先使用 mpu_init 預載的設定資料（性能優化）
  if (window.mpuSettings) {
    mpuLogger.logL("featuresUsingPreloadedSettings", "プリロード済み設定データを使用します");
    processSettings(window.mpuSettings);
  } else {
    // 監聽 mpuInitComplete 事件
    jQuery(document).one("mpuInitComplete", function(event, response) {
      if (response && response.settings) {
        mpuLogger.logL("featuresSettingsFromInitComplete", "mpuInitComplete イベントから設定を取得します");
        processSettings(response.settings);
      }
    });
    
    // Fallback：如果 500ms 內沒有收到資料，發送獨立 AJAX
    setTimeout(function() {
      if (!window.mpuSettings && !mpuIsSettingsLoaded()) {
        mpuLogger.logL("featuresFallbackGetSettingsAjax", "Fallback: 独立した mpu_get_settings AJAX を送信します");
        const settingsUrl = `${mpuRestUrl}settings`;
        
        mpuFetch(settingsUrl, {
          dedupe: true,
          requestId: "mpu_get_settings",
          timeout: 10000,
          retries: 2,
        })
          .then((res) => {
            mpuSetSettingsLoaded(true);
            processSettings(res);
          })
          .catch((error) => {
            mpuLogger.warn("Failed to get mpu_get_settings:", error);
          });
      }
    }, 500);
  }

  if (jQuery("#toggleAutoTalk").length === 0) {
    const btn =
      '<li class="auto-talk"><a id="toggleAutoTalk" href="#" title="自動對話"></a></li>';
    jQuery("#ukagaka-dock ul").append(btn);
    setAutoTalkUI();

    jQuery("#toggleAutoTalk").on("click", function (e) {
      e.preventDefault();
      if (mpuAutoTalk && !window.mpuMenuModeActive && window.mpuStoryTalk) window.mpuStoryTalk.cancel("autotalk-off");
      mpuSetAutoTalkEnabled(!mpuAutoTalk);
      if (mpuAutoTalk) startAutoTalk();
      else stopAutoTalk();
      setAutoTalkUI();
    });
  }

  jQuery("#show_msg").on("click", function (e) {
    e.preventDefault();
    if (window.mpuMenuModeActive) {
      window.mpuSecretMenu.close();
      return;
    }
    if (jQuery("#ukagaka_msgbox").is(":hidden")) {
      mpu_showmsg(400);
      mpu_setLocal("mpuMsg", "show");
    } else {
      if (window.mpuStoryTalk) window.mpuStoryTalk.cancel("hide");
      mpu_hidemsg(400);
      mpu_setLocal("mpuMsg", "hidden");
    }
  });

  jQuery("#ukagaka_img").on("click", function () {
    if (window.mpuMenuModeActive) return;
    if (typeof mpuStoryTalkIsPlaying === "function" && mpuStoryTalkIsPlaying()) return;
    if (jQuery("#ukagaka_msgbox").is(":hidden")) {
      mpu_showmsg(400);
    } else {
      mpu_hidemsg(400);
    }
  });

  jQuery("#mpu_extend").on("click", function () {
    window.mpuSecretMenu?.close();
    if (window.mpuStoryTalk) window.mpuStoryTalk.cancel("menu");
    const extendUrl = `${mpuRestUrl}extend`;

    document.body.style.cursor = "wait";
    if (jQuery("#ukagaka").is(":hidden")) mpu_showrobot(400);
    else if (!jQuery("#ukagaka_msgbox").is(":hidden")) mpu_hidemsg(200);

    mpuFetch(extendUrl, {
      timeout: 10000, // 10 秒超時
      retries: 1,
    })
      .then((res) => {
        if (window.mpuMenuModeActive || (typeof mpuStoryTalkIsPlaying === "function" && mpuStoryTalkIsPlaying())) {
          document.body.style.cursor = "auto";
          return;
        }
        if (!res || !res.label)
          throw new Error("Invalid extend response.");
        mpu_showmsg(400);
        const link = jQuery("<a>")
          .text(res.label)
          .on("click", function () { mpuChange(""); });
        jQuery("#ukagaka_msg").empty().append(link);
        document.body.style.cursor = "auto";
      })
      .catch((error) => {
        if (typeof mpuStoryTalkIsPlaying === "function" && mpuStoryTalkIsPlaying()) {
          mpu_handle_error(error, "mpu_extend", { showToUser: false });
          document.body.style.cursor = "auto";
          return;
        }
        mpu_handle_error(error, "mpu_extend", {
          showToUser: true,
          userMessage:
            mpuIsDebugMode()
              ? `読み込みに失敗しました: ${error.message}`
              : ((window.mpuL10n && window.mpuL10n.loadingFailed) || "読み込みに失敗しました。後でもう一度お試しください。"),
        });
        mpu_showmsg(400);
        document.body.style.cursor = "auto";
      });
  });

  // [!] 移除 scroll fadeIn/fadeOut 邏輯
  jQuery("#toTop").on("click", function (e) {
    e.preventDefault();
    e.stopPropagation(); // 防止 SPA 攔截此錨點點擊
    const startY = window.pageYOffset;
    const duration = 600;
    const startTime = performance.now();
    
    function easeOutCubic(t) {
      return 1 - Math.pow(1 - t, 3);
    }
    
    function step(currentTime) {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const ease = easeOutCubic(progress);
      
      window.scrollTo(0, startY * (1 - ease));
      
      if (progress < 1) {
        requestAnimationFrame(step);
      }
    }
    
    requestAnimationFrame(step);
  });

  jQuery("#mp_ukagaka").css("display", "block");
  jQuery("#remove").on("click", function (e) {
    e.preventDefault();
    const $ukagaka = jQuery("#ukagaka");
    if ($ukagaka.is(":hidden")) {
      mpu_showrobot(400);
      mpu_setLocal("mpuRobot", "show");
    } else {
      if (window.mpuStoryTalk) window.mpuStoryTalk.cancel("hide-robot");
      mpu_hiderobot(400);
      mpu_setLocal("mpuRobot", "hidden");
    }
    return false;
  });

  const robotState = mpu_getLocal("mpuRobot");
  if (robotState === "hidden") {
    jQuery("#ukagaka").css("display", "none");
    mpu_setDockLabel("#remove", mpuInfo.robot[0]);
  } else {
    mpu_setDockLabel("#remove", mpuInfo.robot[1]);
  }
  window.mpuSecretMenu?.syncDock();
});

jQuery(window).on("blur", function () {
  if (mpuAutoTalk) stopAutoTalk();
});
jQuery(window).on("focus", function () {
  if (mpuAutoTalk) startAutoTalk();
});
document.addEventListener("visibilitychange", function () {
  if (document.hidden) {
    stopAutoTalk();
  } else if (mpuAutoTalk) {
    startAutoTalk();
  }
});

// ====== SPA Navigation 支援 ======
// 預設支援的 SPA 事件列表（使用者可在此陣列添加自己主題的事件）
// 使用方式：在主題的 JS 中添加 window.mpuSpaEvents.push('your-custom-event');
window.mpuSpaEvents = window.mpuSpaEvents || [
  'moelogContentSwap',     // Moelog 
  'swup:contentReplaced',  // Swup.js
  'barba:after',           // Barba.js
  'turbo:load',            // Turbo (Hotwire)
  'astro:page-load'        // Astro View Transitions
];

/**
 * SPA 導航後的頁面感知處理函數
 * @param {Event} e - 事件物件
 */
let mpuSpaNavigationToken = 0;
function mpu_handleSpaNavigation(e) {
  window.mpuSecretMenu?.onNavigation();
  const token = ++mpuSpaNavigationToken;
  const quietAtNavigation = window.mpuSecretTimer?.isQuiet();
  mpuSetContextPending(true, "spa");
  const url = e.detail?.url || e.detail?.to?.url || window.location.href;
  mpuLogger.logL("featuresSpaNavigationContentChanged", "🔄 SPA ナビゲーション：ページ内容が変更されました", url);

  // 延遲一下讓新內容載入完成，然後檢查是否要觸發頁面感知對話
  setTimeout(function () {
    if (token !== mpuSpaNavigationToken) return;
    mpuSetContextPending(false, "spa");
    if (typeof mpuInitObservationTracking === "function") {
      if (window.mpuPageContext) window.mpuPageContext.postId = 0;
      mpuInitObservationTracking();
    }
    if (quietAtNavigation || window.mpuSecretTimer?.isQuiet()) return;

    // 檢查 AI 和頁面感知功能是否啟用
    if (
      typeof window.mpuSettings !== "undefined" &&
      window.mpuSettings.ai_enabled === true
    ) {
      const shouldTrigger = mpu_check_page_trigger(
        window.mpuSettings.ai_trigger_pages
      );

      if (shouldTrigger) {
        const probability = parseInt(window.mpuSettings.ai_probability || 10, 10);
        const roll = Math.floor(Math.random() * 100) + 1;

        mpuLogger.logF("featuresSpaPageAwareProbabilityCheck", "🎲 SPA ページ感知チェック：確率=%1$s、ロール=%2$s、トリガー=%3$s", probability, roll, roll <= probability);

        if (roll <= probability) {
          // 觸發頁面感知 AI 對話
          if (typeof mpu_chat_context === "function") {
            mpu_chat_context();
          }
        }
      }
    }
  }, 1000); // 等待 1 秒讓新頁面內容穩定
}

// 為所有已註冊的 SPA 事件添加監聽器
window.mpuSpaEvents.forEach(function(eventName) {
  document.addEventListener(eventName, mpu_handleSpaNavigation);
});

mpuLogger.logL("featuresScriptLoaded", "スクリプトの読み込みが完了しました");

// ====== 互動對話模式 ======
// 已移至 ukagaka-chat-send.js

