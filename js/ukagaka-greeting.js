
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
