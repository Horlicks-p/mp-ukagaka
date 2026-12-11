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
