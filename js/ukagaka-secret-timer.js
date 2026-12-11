/** One quiet activity per tab. Only tea has a deadline. */
window.mpuSecretTimer = (() => {
  const teaDuration = 3 * 60 * 1000;
  const readingInterval = 20 * 1000;
  let storageKey, onUpdate, reducedMotion;
  let active = null, teaCompleted = false, temporary = false;
  let refreshTimer = null, readingTimer = null, readingGeneration = null;
  let characterChanging = false;

  function isQuiet() {
    return active !== null;
  }

  function getState() {
    if (active?.kind === "reading") return { kind: "reading", temporary };
    if (active) return { kind: "tea", seconds: Math.max(0, Math.ceil((active.endAt - Date.now()) / 1000)), temporary };
    return teaCompleted ? { kind: "tea", seconds: 0, completed: true, temporary } : null;
  }

  function clockText(seconds) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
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
    if (data?.v === 1 && data.kind === "reading") {
      active = { v: 1, kind: "reading" };
      return;
    }
    if (data?.v === 1 && data.kind === "tea"
        && Number.isSafeInteger(data.startedAt) && Number.isSafeInteger(data.endAt)
        && data.startedAt >= 0 && data.startedAt <= now
        && data.endAt - data.startedAt === teaDuration) {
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

  function canFlipPage() {
    const frieren = window.mpuFrierenManager;
    return dialogueIdle() && !mpu_isUnawokenSleepMode()
      && window.mpuCanvasManager?.isCharacterMode && frieren?.isFrierenMode
      && frieren.isFrierenSequenceReady?.("book_flip");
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
  }

  function updateReading() {
    if (readingGeneration !== window.mpuCharacterGeneration) {
      stopReading();
      readingGeneration = window.mpuCharacterGeneration;
    }
    if (active?.kind !== "reading" || characterChanging || reducedMotion?.matches || !characterVisible()) {
      stopReading();
      return;
    }
    if (readingTimer !== null) return;
    readingTimer = setTimeout(() => {
      readingTimer = null;
      if (readingGeneration === window.mpuCharacterGeneration && characterVisible() && canFlipPage()) {
        window.mpuFrierenManager.playFrierenBookFlipAnimation();
      }
      updateReading();
    }, readingInterval);
  }

  function resumeAutoTalk() {
    if (!document.hidden && mpuAutoTalk && !window.mpuMenuModeActive && !mpuMessageBlocking
        && !mpuGreetInProgress && !mpuAiContextInProgress && mpuAutoTalkTimer === null) {
      startAutoTalk({ keepBubbleHidden: true });
    }
  }

  function announceCompletion() {
    const box = document.getElementById("ukagaka_msgbox");
    if (!mpuAutoTalk || !document.hasFocus() || !characterVisible() || !dialogueIdle()
        || characterChanging || mpu_isUnawokenSleepMode() || document.getElementById("ukagaka_think")?.hidden === false
        || !box || getComputedStyle(box).visibility !== "visible"
        || jQuery(box).is(":animated") || box.dataset.mpuStreamState) return false;

    const line = window.mpuL10n?.secretMenu?.teaReady || "紅茶が入ったよ。";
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
    if (active?.kind === "tea") {
      const remaining = active.endAt - Date.now();
      if (remaining <= 0) {
        teaCompleted = true;
        active = null;
        writeStorage();
        updateReading();
        updateTeaBubble();
        onUpdate?.();
        if (!(allowSpeech && announceCompletion())) resumeAutoTalk();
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
    if (kind !== "tea" && kind !== "reading") return;
    active = { v: 1, kind };
    if (kind === "tea") {
      active.startedAt = Date.now();
      active.endAt = active.startedAt + teaDuration;
    }
    teaCompleted = false;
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

  return { init, start, cancel, isQuiet, getState, updateReading, updateTeaBubble, setCharacterChanging };
})();
