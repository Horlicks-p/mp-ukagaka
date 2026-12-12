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
