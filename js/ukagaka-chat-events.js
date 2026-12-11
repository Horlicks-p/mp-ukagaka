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
