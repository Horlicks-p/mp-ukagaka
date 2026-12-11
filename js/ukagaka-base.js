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
