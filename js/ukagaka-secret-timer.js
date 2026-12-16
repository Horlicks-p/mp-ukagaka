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
