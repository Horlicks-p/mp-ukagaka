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
    const title = label("title", "封印の魔導書");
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
    menu.setAttribute("aria-label", label("title", "封印の魔導書"));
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
    toggle.setAttribute("aria-label", label("title", "封印の魔導書"));
    toggle.setAttribute("aria-controls", menu.id);
    toggle.title = label("title", "封印の魔導書");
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
