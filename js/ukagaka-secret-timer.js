/** One hourglass per tab. The deadline, rather than the refresh timer, owns elapsed time. */
window.mpuSecretTimer = (() => {
  const minutes = Object.freeze({ tea: 3, break: 15, focus: 25 });
  let storageKey, onUpdate, reducedMotion;
  let active = null, completedKind = null, temporary = false;
  let refreshTimer = null, readingTimer = null, readingGeneration = null;

  function isQuiet() {
    return active !== null && active.kind !== "tea";
  }

  function getState() {
    if (active) return { kind: active.kind, seconds: Math.max(0, Math.ceil((active.endAt - Date.now()) / 1000)), temporary };
    return completedKind ? { kind: completedKind, seconds: 0, completed: true, temporary } : null;
  }

  function writeStorage() {
    if (temporary) return;
    try {
      if (active) sessionStorage.setItem(storageKey, JSON.stringify(active));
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
    if (data?.v === 1 && Object.hasOwn(minutes, data.kind)
        && Number.isSafeInteger(data.startedAt) && Number.isSafeInteger(data.endAt)
        && data.startedAt >= 0 && data.startedAt <= now
        && data.endAt - data.startedAt === minutes[data.kind] * 60000) {
      if (data.endAt > now) {
        active = data;
        return;
      }
      completedKind = data.kind;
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
      && !window.mpuStoryTalk?.isPlaying() && mpuTypewriterTimer === null
      && !mpu_isUnawokenSleepMode();
  }

  function canRead() {
    const frieren = window.mpuFrierenManager;
    return isQuiet() && !reducedMotion?.matches && characterVisible() && dialogueIdle()
      && window.mpuCanvasManager?.isCharacterMode && frieren?.isFrierenMode
      && frieren.isFrierenSequenceReady?.("book_flip");
  }

  function stopReading() {
    clearTimeout(readingTimer);
    readingTimer = null;
  }

  function updateReading() {
    if (readingGeneration !== window.mpuCharacterGeneration) {
      stopReading();
      readingGeneration = window.mpuCharacterGeneration;
    }
    if (!canRead()) {
      stopReading();
      return;
    }
    if (readingTimer !== null) return;
    readingTimer = setTimeout(() => {
      readingTimer = null;
      if (readingGeneration === window.mpuCharacterGeneration && active?.endAt > Date.now() && canRead()) {
        window.mpuFrierenManager.playFrierenBookFlipAnimation();
      }
      updateReading();
    }, 15000 + Math.floor(Math.random() * 5001));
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
        || !box || getComputedStyle(box).visibility !== "visible"
        || jQuery(box).is(":animated") || box.dataset.mpuStreamState) return false;

    const strings = window.mpuL10n?.secretMenu;
    const line = kind === "tea" ? strings?.teaReady || "紅茶が入ったよ。"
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
        const wasQuiet = isQuiet();
        completedKind = active.kind;
        active = null;
        writeStorage();
        updateReading();
        onUpdate?.();
        if (!(allowSpeech && announceCompletion(completedKind)) && wasQuiet) resumeAutoTalk();
        return;
      }
      const delay = document.hidden ? remaining : (remaining % 1000 || 1000);
      refreshTimer = setTimeout(refresh, delay);
    }
    updateReading();
    onUpdate?.();
  }

  function start(kind) {
    if (!Object.hasOwn(minutes, kind)) return;
    const wasQuiet = isQuiet();
    const startedAt = Date.now();
    active = { v: 1, kind, startedAt, endAt: startedAt + minutes[kind] * 60000 };
    completedKind = null;
    stopReading();
    if (isQuiet()) {
      stopAutoTalk();
      window.mpuStoryTalk?.cancel("quiet-mode");
    }
    writeStorage();
    refresh(false);
    if (wasQuiet && !isQuiet()) resumeAutoTalk();
  }

  function cancel() {
    const wasQuiet = isQuiet();
    active = null;
    completedKind = null;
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

  return { init, start, cancel, isQuiet, getState, updateReading, minutes };
})();
