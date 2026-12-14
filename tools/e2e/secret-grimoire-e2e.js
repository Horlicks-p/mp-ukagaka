/** Phase 1 desktop acceptance cases against both script loading modes. */
function registerGrimoireScenarios({ scenario, assert, useTransport, openLongPost }) {
  async function fixture(h, generateOpening = false) {
    h.fake.reset();
    const page = await h.awakePage();
    await h.quietAutoTalk(page);
    if (!generateOpening) {
      await page.route("**/grimoire/opening", (route) => route.fulfill({ json: { line: "" } }));
    }
    h.fake.reset();
    return page;
  }

  async function menuButton(page, key) {
    await settle(page);
    const name = await page.evaluate((key) => mpuL10n.secretMenu[key], key);
    return page.locator("#ukagaka_menu").getByRole("button", { name, exact: true });
  }

  async function settle(page) {
    await page.waitForFunction(() => !jQuery("#ukagaka_msgbox").is(":animated"));
  }

  async function secret(page) {
    await page.keyboard.type("/frieren");
    await page.locator("#ukagaka_msgbox.menu-mode").waitFor({ state: "visible" });
    await settle(page);
  }

  async function handoff(h) {
    const page = await fixture(h);
    const requestMark = h.fake.chatRequests().length;
    await page.evaluate(() => {
      const search = document.createElement("input");
      search.type = "search";
      search.id = "grimoire-test-search";
      document.body.prepend(search);
      search.focus();
    });
    await page.keyboard.type("/frieren");
    const search = page.locator("#grimoire-test-search");
    assert(await search.inputValue() === "/frieren" && !(await page.locator("#ukagaka_menu").isVisible()),
      "The global sequence intercepted a search field");
    await search.evaluate((field) => field.remove());
    await page.evaluate(() => { mpuSetAutoTalkEnabled(true); mpuSetBaseAutoTalkInterval(60000); mpu_hidemsg(0); });
    await secret(page);
    assert(!(await h.state(page)).chatMode, "Global secret entered chat");
    await page.evaluate(() => {
      const dialog = document.createElement("dialog");
      dialog.id = "grimoire-test-site-dialog";
      const control = document.createElement("button");
      control.textContent = "Site dialog control";
      dialog.append(control);
      document.body.append(dialog);
      dialog.showModal();
    });
    await page.keyboard.press("Escape");
    const siteDialog = page.locator("#grimoire-test-site-dialog");
    assert(await siteDialog.evaluate((dialog) => !dialog.open), "Grimoire intercepted Escape from the site's dialog");
    assert(await page.locator("#ukagaka_menu").isVisible(), "Escaping the site's dialog closed the grimoire");
    await siteDialog.evaluate((dialog) => dialog.remove());
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press("Escape");
    await settle(page);
    assert(!(await page.locator("#ukagaka_msgbox").isVisible()), "Closing the grimoire revealed a hidden bubble");
    assert((await h.state(page)).autoTalkTimer !== null, "Closing the grimoire failed to resume Auto Talk");

    await h.enterChat(page);
    const before = await h.state(page);
    for (const method of ["Enter", "OK"]) {
      await page.fill("#mpu_user_input", " /FRIEREN ");
      if (method === "Enter") await page.press("#mpu_user_input", "Enter");
      else await h.click(page, "#mpu_ok_btn");
      await page.locator("#ukagaka_menu").waitFor({ state: "visible" });
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      const menuState = await h.state(page);
      assert(menuState.autoTalkTimer === null && !menuState.chatMode, `${method}: chat still owns the bubble or timer`);
      assert(!menuState.messageBlockOwners.includes("chat-exit") && menuState.msg === before.msg, `${method}: normal chat exit ran`);
      assert(JSON.stringify(menuState.history) === JSON.stringify(before.history), `${method}: command entered chat history`);
      await h.enterChat(page);
      assert((await h.state(page)).autoTalkTimer === null, "Chat entry started Auto Talk");
    }
    assert(h.fake.chatRequests().length === requestMark, "Secret hit the provider");

    await h.exitChat(page);
    assert((await h.state(page)).messageBlockOwners.includes("chat-exit"), "Missed the five-second block");
    await page.evaluate(() => document.activeElement.blur());
    await secret(page);
    assert(!(await h.state(page)).messageBlockOwners.includes("chat-exit"), "Secret leaked the pending chat-exit block");
    await h.enterChat(page);

    await useTransport(page, "sse");
    h.fake.setChunkGap(3000);
    h.fake.queueReply("GRIMOIRE_STREAM_CONTINUES");
    await h.send(page, "hello after grimoire");
    await page.waitForFunction(() => mpuChatRequesting && document.querySelector("#ukagaka_msg").textContent.includes("GRIMOIRE"));
    await page.evaluate(() => {
      const input = document.getElementById("mpu_user_input");
      input.value = "/frieren";
      jQuery(input).trigger(jQuery.Event("keypress", { which: 13 }));
    });
    assert((await h.state(page)).chatRequesting && !(await page.locator("#ukagaka_menu").isVisible()), "Busy chat handed off to the grimoire");
    await h.waitChatIdle(page);
    const after = await h.state(page);
    assert(after.msg.includes("GRIMOIRE_STREAM_CONTINUES"), "Busy secret disrupted the existing SSE reply");
    assert(!after.history.some((entry) => entry.content === "/frieren"), "Busy secret entered chat history");
    assert(h.fake.chatRequests().length === requestMark + 1, "Busy secret sent another request");
    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));
    return { handoff: "global, Enter, OK, five-second exit and active SSE" };
  }

  async function manualStory(h) {
    const page = await fixture(h);
    await page.waitForFunction(() => mpuGetDialogStore()?.stories?.stories?.length > 4);
    const before = await h.state(page);
    const story = await page.evaluate(() => {
      const catalog = mpuGetDialogStore().stories;
      const key = mpuStoryBagKey(mpuRestUrl, catalog.personality);
      const picked = catalog.stories[4];
      picked.steps.forEach((step) => { step.pause_ms = 300; });
      return { key, bag: localStorage.getItem(key), title: picked.title, text: picked.steps.map((step) => step.text) };
    });
    await secret(page);
    await (await menuButton(page, "settings")).click();
    await page.locator('#ukagaka_menu [data-swatch="forest"]').click();
    for (const speed of ["slow", "normal", "fast", "instant"]) {
      const option = await menuButton(page, speed);
      assert(await option.getAttribute("title") === await option.textContent(), `${speed} has no full label tooltip`);
    }
    await (await menuButton(page, "instant")).click();
    await page.keyboard.press("Escape");
    await (await menuButton(page, "stories")).click();
    await (await menuButton(page, "next")).click();
    const storyButton = page.locator("#ukagaka_menu").getByRole("button", { name: story.title, exact: true });
    const mark = h.fake.chatRequests().length;
    await storyButton.click();
    for (const text of story.text) {
      await page.waitForFunction((text) => document.querySelector("#ukagaka_msg .mpu-story-line")?.textContent === text, text);
    }
    await storyButton.waitFor({ state: "visible" });
    const after = await h.state(page);
    assert(!after.autoTalkEnabled && after.autoTalkTimer === null, "Manual story turned on Auto Talk");
    assert(!after.messageBlockOwners.includes("story-talk"), "Manual story leaked the bubble block");
    assert(JSON.stringify(after.history) === JSON.stringify(before.history), "Pointing to a story changed chat history");
    assert(await page.evaluate(({ key, bag }) => localStorage.getItem(key) === bag, story), "Manual story changed the story bag");
    assert(h.fake.chatRequests().length === mark, "Manual story requested a provider response");

    for (const stop of ["#mpu_ok_btn", "#mpu_cancel_btn"]) {
      await storyButton.click();
      await settle(page);
      await h.click(page, stop);
      await storyButton.waitFor({ state: "visible" });
    }
    await page.keyboard.press("Escape");
    await (await menuButton(page, "close")).click();
    await settle(page);
    assert(!(await page.locator("#ukagaka_menu").isVisible()), "Home close button left the grimoire open");
    await page.reload();
    await page.locator("#mpu_secret_menu_toggle").waitFor({ state: "visible" });
    assert(await page.evaluate(() => mpuTypewriterSpeed === 0 && document.getElementById("mp_ukagaka").dataset.mpuDialogTheme === "forest"),
      "Reload lost the visitor's theme or immediate speed");
    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));
    return { story: story.title, steps: story.text.length, samePage: true, preferencesRestored: true };
  }

  async function startActivity(page, mode) {
    // Activity buttons read "<name> · <minutes>", so match the name at the start.
    const name = await page.evaluate((key) => mpuL10n.secretMenu[key], mode);
    const buttons = page.locator("#ukagaka_menu button").filter({ hasText: `${name} · ` });
    await buttons.first().click();
    await settle(page);
  }

  async function orbEffect(page) {
    return page.evaluate(() => getComputedStyle(document.querySelector("#mpu_secret_menu_toggle.is-orb"), "::after").animationName);
  }

  async function readHourglass(page) {
    return page.evaluate(() => window.mpuSecretTimer.getState());
  }

  async function dynamicOpening(h) {
    const page = await fixture(h, true);
    const before = await h.state(page);
    await page.evaluate(() => mpu_hidemsg(0));
    h.fake.queueReply("Here is the secret book.");
    const opening = page.locator(".mpu-grimoire-opening-line");
    await secret(page);
    const orb = page.locator("#mpu_secret_menu_toggle");
    await page.locator(".frieren-decoration-anchor #mpu_secret_menu_toggle").waitFor({ state: "visible" });
    const orbPosition = await orb.evaluate((button) => {
      const target = button.getBoundingClientRect();
      const staff = document.querySelector(".frieren-decoration.staff").getBoundingClientRect();
      return {
        aligned: Math.abs(target.left + target.width / 2 - (staff.left + staff.width * 85 / 110)) < 1
          && Math.abs(target.top + target.height / 2 - (staff.top + staff.height * 29 / 200)) < 1,
        effect: getComputedStyle(button, "::after").animationName,
      };
    });
    assert(orbPosition.aligned && orbPosition.effect === "mpu-grimoire-orb-pulse", "Opening misplaced the orb or skipped its pulse");
    await page.waitForFunction(() => document.querySelector(".mpu-grimoire-opening-line")?.textContent === "Here is the secret book.");
    const [{ body }] = h.fake.chatRequests();
    assert(!body.tools?.length, "Grimoire requested tools for its opening line");
    assert(JSON.stringify(body.messages).includes("秘密の魔導書を開く魔法"), "Grimoire prompt lacks the opening scene");
    assert(JSON.stringify((await h.state(page)).history) === JSON.stringify(before.history), "Opening wrote to chat history");
    assert((await h.state(page)).msg === before.msg, "Opening overwrote the old bubble text");
    await (await menuButton(page, "close")).click();
    await settle(page);
    await page.evaluate(() => document.activeElement?.blur());
    await page.waitForFunction(() => {
      const button = document.getElementById("mpu_secret_menu_toggle");
      const style = button && getComputedStyle(button, "::after");
      return button?.getAttribute("aria-expanded") === "false"
        && style?.animationName === "none" && Number(style?.opacity) === 0;
    });

    const sleepMark = h.fake.chatRequests().length;
    await page.evaluate(() => {
      window.__origIsUnawokenSleepMode = window.mpu_isUnawokenSleepMode;
      window.mpu_isUnawokenSleepMode = () => true;
    });
    await secret(page);
    const sleepState = await page.evaluate(() => {
      const buttons = Object.fromEntries([...document.querySelectorAll("#ukagaka_menu button")].map((btn) => [
        btn.textContent,
        { disabled: btn.getAttribute("aria-disabled") === "true", reason: btn.getAttribute("aria-description") || "" },
      ]));
      return {
        opening: document.querySelector(".mpu-grimoire-opening-line")?.textContent,
        focused: document.activeElement?.textContent,
        buttons,
        l10n: mpuL10n.secretMenu,
      };
    });
    assert(sleepState.opening === "……", `Sleeping grimoire spoke instead of ellipsis: ${sleepState.opening}`);
    assert(h.fake.chatRequests().length === sleepMark, "Sleeping grimoire called the LLM for an opening line");
    assert(sleepState.buttons[sleepState.l10n.stories]?.disabled && sleepState.buttons[sleepState.l10n.timer]?.disabled,
      `Sleeping grimoire did not lock stories and tea/reading: ${JSON.stringify(sleepState.buttons)}`);
    assert(sleepState.buttons[sleepState.l10n.pulse]?.disabled, "Sleeping grimoire did not lock mana sensing");
    assert(!sleepState.buttons[sleepState.l10n.settings]?.disabled && !sleepState.buttons[sleepState.l10n.close]?.disabled,
      `Sleeping grimoire disabled settings or close: ${JSON.stringify(sleepState.buttons)}`);
    assert(sleepState.focused === sleepState.l10n.settings, `Sleeping grimoire did not focus settings: ${sleepState.focused}`);
    await (await menuButton(page, "close")).click();
    await settle(page);
    await page.evaluate(() => {
      window.mpu_isUnawokenSleepMode = window.__origIsUnawokenSleepMode;
      delete window.__origIsUnawokenSleepMode;
    });

    h.fake.queueReply("A different page this time.");
    h.fake.setDelay(800);
    const received = page.waitForResponse((response) => response.url().endsWith("/grimoire/opening") && response.ok());
    await secret(page);
    await (await menuButton(page, "settings")).click();
    assert((await (await received).json()).line === "A different page this time.", "Second opening used the wrong line");
    assert(await opening.count() === 0, "A late opening reply rewrote the settings view");
    await (await menuButton(page, "back")).click();
    await page.waitForFunction(() => document.querySelector(".mpu-grimoire-opening-line")?.textContent === "A different page this time.");
    await orb.click();
    await settle(page);
    assert(!(await page.locator("#ukagaka_menu").isVisible()), "Clicking the orb did not close the menu");
    h.fake.queueReply("Opening from the staff.");
    await orb.click();
    await page.waitForFunction(() => document.querySelector(".mpu-grimoire-opening-line")?.textContent === "Opening from the staff.");
    await orb.click();
    await settle(page);
    await orb.focus();
    assert(await orb.evaluate((button) => {
      window.mpuFrierenManager.removeFrierenDecoration("staff");
      const target = button.getBoundingClientRect();
      const top = document.getElementById("toTop").getBoundingClientRect();
      return button.parentNode.id === "ukagaka-dock" && document.activeElement === button
        && document.querySelectorAll("#mpu_secret_menu_toggle").length === 1
        && (target.right <= top.left || target.left >= top.right);
    }), "Dock fallback moved focus, duplicated the control, or overlapped Go to Top");
    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));

    // Phase 5B regression: AI disabled on a fresh page must open cleanly on the very first summon
    // with all home buttons rendered, fallback opening line displayed, and zero errors/opening calls.
    const noAiPage = await fixture(h, true);
    let noAiOpeningCalls = 0;
    noAiPage.on("request", (req) => {
      if (req.url().endsWith("/grimoire/opening")) noAiOpeningCalls += 1;
    });
    await noAiPage.evaluate(() => {
      window.mpuAiEnabled = false;
      mpuTypewriterSpeed = 0;
    });
    await secret(noAiPage);
    await settle(noAiPage);
    const noAiState = await noAiPage.evaluate(() => ({
      active: !!window.mpuMenuModeActive,
      buttons: document.querySelectorAll("#ukagaka_menu button").length,
      opening: (document.querySelector(".mpu-grimoire-opening-line")?.textContent || "").trim(),
    }));
    assert(noAiState.active && noAiState.buttons === 6 && noAiState.opening.length > 0 && noAiState.opening !== "……",
      `AI-disabled first open failed: ${JSON.stringify(noAiState)}`);
    assert(noAiOpeningCalls === 0, `AI-disabled first open still called /grimoire/opening: ${noAiOpeningCalls}`);
    assert(noAiPage.unhandledErrors.length === 0, `AI-disabled first open errors: ${noAiPage.unhandledErrors.join("; ")}`);
    await noAiPage.context().close();

    return { generated: true, lateReply: true, aiDisabledFirstOpen: true };
  }

  async function hourglass(h) {
    const page = await fixture(h);
    await page.evaluate(() => { mpuSetAutoTalkEnabled(true); mpuSetBaseAutoTalkInterval(60000); });
    await secret(page);
    await (await menuButton(page, "timer")).click();
    await startActivity(page, "timerTea");
    const tea = await readHourglass(page);
    assert(tea.kind === "tea" && tea.seconds > 176 && tea.seconds <= 180, "Tea did not start at 3 minutes");
    assert(!(await page.locator("#ukagaka_menu").isVisible()) && !(await page.locator("#ukagaka_msgbox").isVisible()),
      "Starting tea left the menu or main bubble open");
    assert(await orbEffect(page) === "mpu-grimoire-orb-pulse", "The orb did not pulse while tea was steeping");
    assert((await h.state(page)).autoTalkTimer === null, "Tea left the Auto Talk timer running");
    const countdown = page.locator('#ukagaka_think[data-mpu-think-source="timer"]');
    await countdown.waitFor({ state: "visible" });
    const initial = await countdown.textContent();
    await page.waitForFunction((text) => document.getElementById("ukagaka_think").textContent !== text, initial);
    const toggle = page.locator("#mpu_secret_menu_toggle");
    assert((await toggle.getAttribute("data-activity")) === "tea" && !(await toggle.textContent()).match(/\d/),
      "Tea did not use a number-free activity indicator");

    for (const source of ["system", "llm"]) {
      await page.evaluate((source) => mpuShowThinkBubble("Current owner", { source }), source);
      await page.waitForTimeout(1150);
      assert((await page.locator("#ukagaka_think").getAttribute("data-mpu-think-source")) === source,
        `Tea took over the ${source} bubble`);
      await page.evaluate(() => mpuHideThinkBubble());
      await countdown.waitFor({ state: "visible" });
    }
    await h.enterChat(page);
    assert(!(await countdown.isVisible()), "Tea bubble stayed visible in chat");
    const historyAtExit = (await h.state(page)).history.length;
    await h.exitChat(page);
    await countdown.waitFor({ state: "visible" });
    assert(!(await page.locator("#ukagaka_msgbox").isVisible()), "Exiting chat reopened the main bubble during tea");
    assert((await h.state(page)).history.length === historyAtExit, "Exiting chat added an automatic line during tea");
    await page.evaluate(() => mpu_hiderobot(0));
    assert(!(await countdown.isVisible()), "Tea bubble stayed visible with the character hidden");
    await page.evaluate(() => mpu_showrobot(0));
    await countdown.waitFor({ state: "visible" });

    await toggle.click();
    assert(!(await countdown.isVisible()), "Tea bubble stayed visible over its controls");
    assert((await readHourglass(page)).kind === "tea", "Opening the controls cancelled tea");
    await (await menuButton(page, "timerChange")).click();
    assert(await page.evaluate(() => !jQuery("#ukagaka_msgbox").is(":animated")), "Switching to timer choices faded");
    assert(await page.locator("#ukagaka_menu button").count() === 4, "Activities should be tea, a 15-minute break, 30-minute focus and back");
    await startActivity(page, "timerBreak");
    const rest = await readHourglass(page);
    assert(rest.kind === "break" && rest.seconds > 895 && rest.seconds <= 900, "Break did not start at 15 minutes");
    assert(!(await page.locator("#ukagaka_msgbox").isVisible()), "Reading did not close the bubble");
    assert((await h.state(page)).autoTalkTimer === null, "Reading left the Auto Talk timer running");
    assert(!(await countdown.isVisible()), "Reading inherited the tea bubble");

    await page.evaluate(() => {
      window.__grimoireReadTurns = 0;
      const original = mpuFrierenManager.playFrierenBookFlipAnimation;
      mpuFrierenManager.playFrierenBookFlipAnimation = function () {
        window.__grimoireReadTurns++;
        return original.apply(this, arguments);
      };
    });
    await page.waitForFunction(() => window.__grimoireReadTurns > 0, null, { timeout: 23000 });
    await toggle.click();
    await (await menuButton(page, "timerStop")).click();
    await (await menuButton(page, "back")).click();
    await (await menuButton(page, "close")).click();
    await settle(page);
    assert((await readHourglass(page)) === null, "Stop left a timer active");
    assert((await h.state(page)).autoTalkTimer !== null, "Stopping break did not restore Auto Talk");
    assert(await page.evaluate(() => !window.mpuSecretTimer.isQuiet()), "Stopping break left Quiet Mode active");
    return { tea: true, reading: true, bookFlip: true, resumes: true };
  }

  async function quiet(h) {
    const page = await fixture(h);
    await page.evaluate(() => { mpuSetAutoTalkEnabled(true); mpuSetOllamaReplaceDialogue(true); });
    h.fake.setDelay(4500);
    h.fake.queueReply("QUIET_LATE_AUTOMATIC_LINE");
    await page.evaluate(() => mpu_nextmsg("auto"));
    await page.waitForFunction(() => mpuGetState().llm.ollamaRequesting);
    await secret(page);
    await (await menuButton(page, "timer")).click();
    await startActivity(page, "timerFocus");
    await page.waitForFunction(() => mpuChatHistory.some((entry) => entry.content.includes("QUIET_LATE_AUTOMATIC_LINE")));
    let s = await h.state(page);
    assert(!s.msg.includes("QUIET_LATE_AUTOMATIC_LINE") && s.autoTalkTimer === null, "A late automatic line took the bubble during Quiet Mode");
    assert(s.history.filter((entry) => entry.content.includes("QUIET_LATE_AUTOMATIC_LINE")).length === 1, "Late line was duplicated");

    h.fake.setDelay(0);
    await useTransport(page, "sse");
    await h.enterChat(page);
    await h.send(page, "quiet user chat");
    await h.waitChatIdle(page);
    assert((await h.state(page)).history.some((entry) => entry.content === "quiet user chat"), "Quiet blocked a manual chat");
    h.fake.queueReply("QUIET_MANUAL_GIFT");
    await page.click("#mpu_gift_picker_button");
    await page.click("#mpu_gift_picker .mpu-gift-picker-item");
    await page.waitForFunction(() => mpuChatHistory.some((entry) => entry.type === "give" && entry.content.includes("QUIET_MANUAL_GIFT")));
    await h.typewriterIdle(page);

    // Leaving chat during a reading timer closes the balloon again, as it does for tea.
    const historyAtExit = (await h.state(page)).history.length;
    await h.exitChat(page);
    await page.waitForFunction(() => !mpuHasMessageBlock("chat-exit") && !mpuMessageBlocking, null, { timeout: 8000 });
    await page.locator("#ukagaka_msgbox").waitFor({ state: "hidden", timeout: 2000 });
    assert(await page.evaluate(() => window.mpuSecretTimer.isQuiet()), "Exiting chat ended the focus timer");
    assert((await h.state(page)).history.length === historyAtExit, "Exiting chat added an automatic line during focus");

    await page.reload();
    await page.waitForFunction(() => window.mpuGetState?.().flags.settingsLoaded);
    assert(await page.evaluate(() => !window.mpuSecretTimer.isQuiet()), "Reload kept a reading timer");
    assert((await readHourglass(page)) === null, "Reload restored a reading timer");
    await page.evaluate(() => window.mpuSecretTimer.start("focus"));
    await page.waitForFunction(() => !mpuIsContextPending());
    const mark = h.fake.chatRequests().length;
    await page.evaluate(async () => {
      mpuSetAutoTalkEnabled(false);
      mpuSetAutoTalkEnabled(true);
      window.dispatchEvent(new Event("blur"));
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new CustomEvent("moelogContentSwap"));
      mpu_nextmsg("auto");
      mpu_nextmsg("startup");
      mpu_chat_context();
      await mpu_greet_first_visitor({ auto_talk: true });
    });
    await page.waitForFunction(() => !mpuIsContextPending());
    assert(await page.evaluate(() => window.mpuSecretTimer.isQuiet()), "Automatic entry points ended Quiet Mode");
    assert((await readHourglass(page)).kind === "focus", "Focus timer was replaced");
    assert((await h.state(page)).autoTalkTimer === null && h.fake.chatRequests().length === mark, "SPA, focus or startup restarted automatic speech");

    h.fake.queueReply("QUIET_MANUAL_NEXT");
    await page.evaluate(() => { mpuSetOllamaReplaceDialogue(true); mpu_showmsg(0); });
    await h.click(page, "#mpu_ok_btn");
    await page.waitForFunction(() => mpuChatHistory.some((entry) => entry.content.includes("QUIET_MANUAL_NEXT")));
    await h.typewriterIdle(page);
    assert((await h.state(page)).msg.includes("QUIET_MANUAL_NEXT"), "Quiet suppressed a manual next line");

    h.fake.queueReply("QUIET_MANUAL_TOUCH");
    await page.evaluate(() => window.mpuFrierenManager.handleTouchZone("head"));
    await page.waitForFunction(() => mpuChatHistory.some((entry) => entry.type === "touch_zone" && entry.content.includes("QUIET_MANUAL_TOUCH")));
    await page.waitForFunction(() => !mpuIsInteractionDialogActive());
    assert((await h.state(page)).autoTalkTimer === null, "Finishing a manual interaction restarted Auto Talk during Quiet Mode");

    await h.enterChat(page);
    const msg = (await h.state(page)).msg;
    await page.evaluate(() => {
      mpuSetAutoTalkEnabled(false);
      mpuSecretTimer.start("tea");
    });
    await page.evaluate(() => {
      const realTime = Date.now.bind(Date);
      Date.now = () => realTime() + 3 * 60000;
    });
    await page.waitForFunction(() => window.mpuSecretTimer.getState()?.completed);
    s = await h.state(page);
    assert(s.chatMode && s.msg === msg && s.autoTalkTimer === null, "Expiry interrupted chat or changed the Auto Talk preference");
    const toggle = page.locator("#mpu_secret_menu_toggle");
    assert((await toggle.getAttribute("data-activity")) === "tea-ready", "Expiry did not mark tea complete");
    assert(await orbEffect(page) === "none", "Finished tea kept pulsing instead of glowing gold");
    await toggle.click();
    await (await menuButton(page, "timerDismiss")).click();
    await settle(page);
    assert((await readHourglass(page)) === null && !(await toggle.getAttribute("data-activity")), "Dismissal left a completion indicator");
    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));
    return { focus: true, lateHistory: true, chatGiftOkAndTouch: true, reload: true, quietExpiry: true };
  }

  async function transitions(h) {
    const page = await fixture(h);
    const before = await h.state(page);
    const summoned = await page.evaluate(() => {
      mpu_showmsg(0);
      for (const key of "/frieren") document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      const activeEl = document.activeElement;
      return {
        animating: jQuery("#ukagaka_msgbox").is(":animated"),
        opacity: Number(jQuery("#ukagaka_msgbox").css("opacity")),
        active: !!window.mpuMenuModeActive,
        focusedInMenu: !!activeEl && document.getElementById("ukagaka_menu")?.contains(activeEl),
        focusedText: activeEl?.textContent || "",
      };
    });
    assert(summoned.active && summoned.animating && summoned.opacity < 1, `Visible dialogue did not restart with a full bubble fade-in: ${JSON.stringify(summoned)}`);
    assert(summoned.focusedInMenu, `Summoning did not focus the first menu button: ${JSON.stringify(summoned)}`);
    await settle(page);
    await page.keyboard.press("ArrowRight");
    assert(await page.evaluate(() => document.activeElement?.textContent === mpuL10n.secretMenu.settings),
      "ArrowRight did not move focus from the initial menu button");
    assert((await h.state(page)).msg === before.msg, "Summoning erased the previous dialogue");
    // A bubble that was showing before the book is not brought back when the book is closed by hand.
    for (const how of ["close", "cancel", "escape"]) {
      if (how === "close") await (await menuButton(page, "close")).click();
      else if (how === "cancel") await h.click(page, "#mpu_cancel_btn");
      else {
        await page.evaluate(() => document.activeElement.blur());
        await page.keyboard.press("Escape");
      }
      assert(await page.evaluate(() => jQuery("#ukagaka_msgbox").is(":animated")), `${how} closed without a fade-out`);
      await settle(page);
      assert(!(await page.locator("#ukagaka_msgbox").isVisible()), `${how} left the previous dialogue on screen`);
      await page.evaluate(() => mpu_showmsg(0));
      await secret(page);
    }
    await (await menuButton(page, "settings")).click();
    assert(await page.evaluate(() => !jQuery("#ukagaka_msgbox").is(":animated")), "Settings navigation faded");
    await page.locator('#ukagaka_menu [data-swatch="forest"]').click();
    assert(await page.evaluate(() => !jQuery("#ukagaka_msgbox").is(":animated")), "Changing a setting faded");
    await (await menuButton(page, "back")).click();
    await (await menuButton(page, "timer")).click();
    const delayed = await page.evaluate(() => {
      document.querySelector("#ukagaka_menu button").click();
      const result = { quiet: mpuSecretTimer.isQuiet(), animating: jQuery("#ukagaka_msgbox").is(":animated") };
      mpu_toggleChatMode(true);
      return result;
    });
    assert(!delayed.quiet && delayed.animating, "Tea started before the fade-out finished");
    await page.waitForTimeout(550);
    assert(await page.evaluate(() => mpuChatModeActive && !mpuSecretTimer.isQuiet()), "Cancelled tea ran after chat took over");
    await page.fill("#mpu_user_input", "/frieren");
    await page.press("#mpu_user_input", "Enter");
    await page.locator("#ukagaka_msgbox.menu-mode").waitFor({ state: "visible" });
    await settle(page);
    await (await menuButton(page, "timer")).click();
    await page.evaluate(() => {
      const tea = document.querySelector("#ukagaka_menu button");
      tea.click();
      tea.click();
    });
    await settle(page);
    assert((await readHourglass(page))?.kind === "tea", "Repeated click lost the timer command");
    await page.evaluate(() => mpuSecretTimer.cancel());
    await page.emulateMedia({ reducedMotion: "reduce" });
    await secret(page);
    assert(await page.evaluate(() => !jQuery("#ukagaka_msgbox").is(":animated")), "Reduced motion still faded in");
    await (await menuButton(page, "close")).click();
    assert(await page.evaluate(() => !mpuMenuModeActive && !jQuery("#ukagaka_msgbox").is(":animated")), "Reduced motion delayed close");
    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));
    return { summon: true, delayedCommand: true, cancelledOnChat: true, repeatedClick: true, reducedMotion: true };
  }

  async function spaNavigation(h) {
    const page = await fixture(h);
    await openLongPost(h, page);
    await h.quietAutoTalk(page);
    await page.route("**/grimoire/pulse/reading", (route) => route.fulfill({
      json: { line: "SPA_READING", report: { source: "site", posts: 1, comments: 0, days_since_post: 0 } },
    }));
    await page.evaluate(() => {
      mpuTypewriterSpeed = 0;
      window.mpuSettings.ai_enabled = false;
      mpuSetAutoTalkEnabled(true);
      mpuSetBaseAutoTalkInterval(60000);
    });
    const before = await h.state(page);
    for (const view of ["home", "settings", "pulse", "dungeon"]) {
      await page.evaluate(() => {
        document.getElementById("ukagaka_msg").textContent = "PREVIOUS_AUTO_LINE";
        mpu_showmsg(0);
      });
      await secret(page);
      if (view !== "home") await (await menuButton(page, view === "dungeon" ? "explore" : view)).click();
      await page.waitForFunction((view) => document.getElementById("ukagaka_menu").dataset.view === view, view);
      await settle(page);
      assert((await h.state(page)).autoTalkTimer === null, `${view}: open menu started Auto Talk`);
      // The theme retains the character runtime outside the swapped article.
      const afterSwap = await page.evaluate(() => {
        const main = document.querySelector("main");
        if (main && !main.contains(document.getElementById("mp_ukagaka"))) {
          main.replaceChildren(...main.cloneNode(true).childNodes);
        }
        for (let i = 0; i < 2; i++) document.dispatchEvent(new CustomEvent("moelogContentSwap", {
          detail: { url: location.href, type: "spa", container: main },
        }));
        return {
          active: window.mpuMenuModeActive,
          hidden: document.getElementById("ukagaka_menu").hidden,
          display: getComputedStyle(document.getElementById("ukagaka_menu")).display,
          bubble: jQuery("#ukagaka_msgbox").is(":visible"),
          timer: mpuAutoTalkTimer !== null,
        };
      });
      assert(!afterSwap.active && afterSwap.hidden && afterSwap.display === "none",
        `${view}: SPA left a closed menu visible: ${JSON.stringify(afterSwap)}`);
      assert(!afterSwap.bubble, `${view}: SPA exposed the previous dialogue`);
      assert(afterSwap.timer, `${view}: SPA failed to restore the Auto Talk preference after closing`);
      await secret(page);
      // A queued SPA page-aware callback must also respect a newly opened book.
      await page.evaluate(() => {
        window.mpuSettings.ai_enabled = true;
        window.mpuSettings.ai_probability = 100;
        window.mpuSettings.ai_trigger_pages = "is_single,is_page";
        mpuSetBaseAutoTalkInterval(200);
        startAutoTalk();
        mpu_chat_context();
      });
      await page.waitForTimeout(1250);
      assert((await h.state(page)).autoTalkTimer === null && await page.locator("#ukagaka_menu").isVisible()
        && !(await page.locator("#ukagaka_msg").isVisible()), `${view}: delayed SPA work took over the reopened book`);
      await page.evaluate(() => {
        window.mpuSettings.ai_enabled = false;
        mpuSetBaseAutoTalkInterval(60000);
        document.activeElement.blur();
      });
      await page.keyboard.press("Escape");
      await settle(page);
    }
    assert(JSON.stringify((await h.state(page)).history) === JSON.stringify(before.history), "SPA polluted chat history");
    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));
    return { singlePost: true, views: ["home", "settings", "pulse", "dungeon"], repeatedEvents: true, reopenedBook: true };
  }

  async function pulse(h) {
    const page = await fixture(h);
    const publicReport = await page.evaluate(async () => {
      const response = await fetch(`${mpuRestUrl}grimoire/pulse`);
      return { status: response.status, data: await response.json(), cache: response.headers.get("cache-control") };
    });
    assert(publicReport.status === 200 && publicReport.data.source === "site", "Public fallback REST report failed");
    assert(Object.keys(publicReport.data).sort().join() === "comments,days_since_post,posts,source", "Public report exposed unexpected fields");
    assert(["posts", "comments", "days_since_post"].every((key) => Number.isInteger(publicReport.data[key])), "REST counts are not integers");
    assert(publicReport.cache.includes("no-store"), "REST report can be cached across viewers");
    const before = await h.state(page);
    const providerMark = h.fake.chatRequests().length;
    const spoken = "This archive holds a record of travelers passing through. Your mana channels are ample, your memory crystal is spacious, and your spell unfolds lightly.";
    h.fake.queueReply(spoken);
    await page.evaluate(() => {
      mpuTypewriterSpeed = 30;
      Object.defineProperty(navigator, "hardwareConcurrency", { value: 8, configurable: true });
      Object.defineProperty(navigator, "deviceMemory", { value: 8, configurable: true });
    });
    await secret(page);
    const pulseName = await page.evaluate(() => mpuL10n.secretMenu.pulse);
    const entering = await page.evaluate((name) => {
      [...document.querySelectorAll("#ukagaka_menu button")].find((button) => button.textContent === name).click();
      return { animating: jQuery("#ukagaka_msgbox").is(":animated"), requested: window.__mpuProbe.requests.filter((r) => r.url.endsWith("/grimoire/pulse")).length };
    }, pulseName);
    assert(entering.animating && entering.requested === 1, "Mana sensing skipped fade-out or requested data before it finished");
    await page.locator(".mpu-grimoire-pulse-reading").waitFor({ state: "visible" });
    await page.waitForFunction((full) => {
      const text = document.querySelector(".mpu-grimoire-pulse-reading")?.textContent;
      return text && text !== "……" && text.length < full.length && mpuTypewriterTimer !== null;
    }, spoken);
    await page.waitForFunction(() => !document.getElementById("ukagaka_menu").hasAttribute("aria-busy"));
    await settle(page);
    assert(await page.locator(".mpu-grimoire-pulse-reading").textContent() === spoken, "LLM reading did not finish typing");
    assert(await page.evaluate(() => window.__mpuProbe.requests.filter((r) => r.url.endsWith("/grimoire/pulse")).length) === 1,
      "A successful reading also fetched the public report");
    const { body } = h.fake.chatRequests()[providerMark];
    assert(!body.tools?.length, "Mana reading enabled LLM tools");
    const input = JSON.parse(body.messages.find((message) => message.role === "user").content);
    assert(input.observations.source === "site" && input.device_traits.circuits === "high" && input.device_traits.crystal === "high", "LLM did not receive server facts and coarse traits");
    assert(Object.keys(input).sort().join() === "device_traits,observations", "Narration prompt included unrelated context");
    await page.evaluate(() => { mpuTypewriterSpeed = 0; });
    const back = await menuButton(page, "back");
    await back.click();
    assert(await page.evaluate(() => jQuery("#ukagaka_msgbox").is(":animated")), "Leaving mana sensing skipped fade-out");
    await settle(page);

    let report = { source: "slimstat", online: 2, visits_7d: 100, top_country_7d: "China" };
    let hold = null, release, failReading = true;
    const requests = [];
    await page.route("**/grimoire/pulse", async (route) => {
      requests.push({ method: route.request().method(), body: route.request().postData(), url: route.request().url() });
      await route.fulfill({ json: report });
    });
    await page.route("**/grimoire/pulse/reading", async (route) => {
      requests.push({ method: route.request().method(), body: route.request().postData(), url: route.request().url() });
      if (hold) await hold;
      if (failReading) await route.fulfill({ status: 503, json: { message: "Provider unavailable" } });
      else await route.fulfill({ json: { line: spoken, report } });
    });
    async function openReport() {
      await (await menuButton(page, "pulse")).click();
      await page.locator(".mpu-grimoire-pulse-reading").waitFor({ state: "visible" });
      await settle(page);
    }
    async function reportReady() {
      await page.waitForFunction(() => !document.getElementById("ukagaka_menu").hasAttribute("aria-busy"));
    }
    await openReport();
    await reportReady();
    const live = await page.locator(".mpu-grimoire-pulse-reading").textContent();
    assert(live.includes("2") && live.includes("30") && live.includes("100") && live.includes("China"), "Fallback reading lost its observed visitor facts");
    assert(!/GB|CPU|RAM|cores/.test(live), "Fallback exposed raw hardware instead of magical traits");
    assert(requests.every((request) => request.method === "GET" ? request.body === null && !request.url.includes("?")
      : !/hardwareConcurrency|deviceMemory|loadEventEnd|visits_7d|prompt/.test(request.body)), "Raw measurements or client-supplied facts entered the request");
    assert(requests.map((request) => request.method).join() === "POST,GET", "A failed reading did not fall back to the public report");
    await (await menuButton(page, "back")).click();
    await settle(page);
    failReading = false;
    await page.evaluate(() => { mpuTypewriterSpeed = 30; });
    await openReport();
    await page.waitForFunction(() => mpuTypewriterTimer !== null);
    assert(requests.slice(2).map((request) => request.method).join() === "POST", "A successful reading fetched the report twice");
    await (await menuButton(page, "back")).click();
    await settle(page);
    assert(await page.evaluate(() => mpuTypewriterTimer === null), "Returning from a reading left its typewriter running");
    await page.evaluate(() => { mpuTypewriterSpeed = 0; });
    failReading = true;
    report = { source: "slimstat", online: "<img src=x onerror=alert(1)>", visits_7d: 100, top_country_7d: null };
    await openReport();
    await reportReady();
    assert(await page.locator("#ukagaka_menu").evaluate((menu) => menu.textContent.includes(mpuL10n.secretMenu.pulseUnknown) && !menu.querySelector("img")), "Malformed report was rendered as data or HTML");
    await (await menuButton(page, "back")).click();
    await settle(page);

    report = { source: "slimstat", online: 999, visits_7d: 999, top_country_7d: null };
    failReading = false;
    hold = new Promise((resolve) => { release = resolve; });
    await openReport();
    await (await menuButton(page, "back")).click();
    await settle(page);
    await (await menuButton(page, "settings")).click();
    const received = page.waitForResponse((response) => response.url().endsWith("/grimoire/pulse/reading"));
    release();
    hold = null;
    await received;
    await page.waitForTimeout(100);
    assert(await page.locator(".mpu-grimoire-palette").isVisible() && await page.locator(".mpu-grimoire-pulse-reading").count() === 0, "Late mana report replaced settings");
    await (await menuButton(page, "back")).click();

    const requestMark = requests.length;
    await page.evaluate((name) => {
      window.__pulseSleepOriginal = mpu_isUnawokenSleepMode;
      [...document.querySelectorAll("#ukagaka_menu button")].find((button) => button.textContent === name).click();
      window.mpu_isUnawokenSleepMode = () => true;
    }, pulseName);
    await settle(page);
    assert(requests.length === requestMark && await page.locator(".mpu-grimoire-pulse-reading").count() === 0, "Falling asleep during the fade still requested a report");
    const sleepingPulse = await menuButton(page, "pulse");
    assert(await sleepingPulse.getAttribute("aria-disabled") === "true", "Sleeping or napping did not lock mana sensing");
    await sleepingPulse.evaluate((button) => button.click());
    assert(requests.length === requestMark, "A sleeping mana button sent a request");
    await (await menuButton(page, "close")).click();
    await settle(page);
    await page.evaluate(() => { window.mpu_isUnawokenSleepMode = window.__pulseSleepOriginal; delete window.__pulseSleepOriginal; });
    assert(JSON.stringify((await h.state(page)).history) === JSON.stringify(before.history), "Mana sensing changed chat history");
    assert(h.fake.chatRequests().length === providerMark + 1, "Mana sensing made unexpected provider calls");
    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));
    return { publicRest: true, weeklyFacts: true, coarseTraits: true, realLlm: true, typewriter: true, fallback: true, fades: true, lateReply: true, sleepLock: true };
  }

  async function dungeon(h) {
    const page = await fixture(h);
    await page.evaluate(() => {
      mpuTypewriterSpeed = 0;
      mpuSetAutoTalkEnabled(true);
      mpuSetBaseAutoTalkInterval(60000);
    });
    const providerMark = h.fake.chatRequests().length;
    const before = await h.state(page);

    // 1. Public REST catalog strips prompt_hint and returns no-store.
    const catRes = await page.evaluate(async () => {
      const response = await fetch(`${mpuRestUrl}grimoire/dungeon/catalog`);
      const text = await response.text();
      return { status: response.status, cache: response.headers.get("cache-control"), text, data: JSON.parse(text) };
    });
    assert(catRes.status === 200 && catRes.data.available && catRes.data.personality === "Frieren", "Dungeon catalog REST failed");
    assert(!catRes.text.includes("prompt_hint"), "Public dungeon catalog leaked prompt_hint");
    assert(catRes.cache.includes("no-store"), "Dungeon catalog missing no-store header");

    // 2. Full B1-B3 clear with seed 10: settle immediately upon landmark completion BEFORE clicking "結果へ".
    // Switching to chat on the final result screen must NOT lose corridor_pass, rust_removal, or clear count.
    await page.evaluate(() => { window.__mpuDungeonTestSeed = 10; });
    await secret(page);
    await (await menuButton(page, "explore")).click();
    await settle(page);
    await page.locator(".mpu-grimoire-dungeon-entrance").waitFor({ state: "visible" });
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();

    for (let step = 0; step < 4; step++) {
      await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
      await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    }
    // Step 5 (b3_camp landmark): resolve action, stay on final result screen ("結果へ" visible), then hand off to chat!
    await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
    const resultBtnText = await page.locator(".mpu-grimoire-dungeon-footer button").first().textContent();
    assert(resultBtnText === await page.evaluate(() => mpuL10n.secretMenu.dungeonResult),
      `Expected final result button before handoff, got: ${resultBtnText}`);
    await h.enterChat(page);
    assert((await h.state(page)).chatMode, "Chat handoff from final landmark result failed");
    await h.exitChat(page);
    await page.evaluate(() => document.activeElement?.blur());
    await secret(page);
    await (await menuButton(page, "explore")).click();
    await settle(page);

    // Entrance must already reflect persisted B4F unlock (corridor_pass) and Status must show spell + 1 clear!
    const b4Btn = page.locator("#ukagaka_menu button", { hasText: "B4F" });
    await b4Btn.waitFor({ state: "visible" });
    assert(await b4Btn.getAttribute("aria-disabled") !== "true", "Ready B4F region should be enabled once corridor_pass is obtained");

    await (await menuButton(page, "dungeonLog")).click();
    const statusText = await page.locator(".mpu-grimoire-dungeon-status").textContent();
    const expectedSpellFraction = `1/${catRes.data.catalog.folk_spells.length}`;
    assert(statusText.includes("銅像の錆を綺麗に取る魔法") && statusText.includes(expectedSpellFraction), `Status missing persisted spell after pre-summary handoff: ${statusText}`);
    assert(statusText.includes(`${await page.evaluate(() => mpuL10n.secretMenu.dungeonClears)} 1`), `Status missing persisted clear count: ${statusText}`);
    await (await menuButton(page, "back")).click();

    // 3. Revisit with rust_removal: b1_alcove offers "錆を落とす", clicking "結果へ" shows settlement without re-granting pass or double-settling.
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
    await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    const cleanBtn = page.locator(".mpu-grimoire-dungeon-actions button", { hasText: "錆を落とす" });
    await cleanBtn.waitFor({ state: "visible" });
    await cleanBtn.click();
    await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    for (let step = 2; step < 5; step++) {
      await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
      await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    }
    const clearBar = await page.locator(".mpu-grimoire-dungeon-bar").textContent();
    const revisitText = await page.locator(".mpu-grimoire-dungeon-reading").textContent();
    assert(clearBar.includes(await page.evaluate(() => mpuL10n.secretMenu.dungeonClear)), `Expected clear title, got: ${clearBar}`);
    assert(!revisitText.includes("🗝"), `Revisit should not grant corridor_pass again: ${revisitText}`);
    await (await menuButton(page, "back")).click();
    await (await menuButton(page, "dungeonLog")).click();
    const statusAfterRevisit = await page.locator(".mpu-grimoire-dungeon-status").textContent();
    assert(statusAfterRevisit.includes(`${await page.evaluate(() => mpuL10n.secretMenu.dungeonClears)} 2`), `Expected exactly 2 clears (no double settle): ${statusAfterRevisit}`);
    await (await menuButton(page, "back")).click();

    // 3b. Phase 4C three-region chain: clear B4F-B6F (corridor -> archive_key), then clear B7F-B10F
    //     (Library Keeper quiz wrong answer does not block + B10F non-combat guardian loop cap -> eternal_warm_tea).
    await page.evaluate(() => { window.__mpuDungeonTestSeed = 11; });
    await page.locator("#ukagaka_menu button", { hasText: "B4F" }).click();
    // Step 0 (warp_trap): click "慎重に迂回" (last) to avoid trap warp.
    await page.locator(".mpu-grimoire-dungeon-actions button").last().click();
    await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    for (let step = 1; step < 6; step++) {
      await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
      await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    }
    const corridorSummary = await page.locator(".mpu-grimoire-dungeon-reading").textContent();
    assert(corridorSummary.includes("書庫の鍵"), `B6F clear missing archive_key: ${corridorSummary}`);
    await (await menuButton(page, "back")).click();

    const b7Btn = page.locator("#ukagaka_menu button", { hasText: "B7F" });
    await b7Btn.waitFor({ state: "visible" });
    await page.evaluate(() => {
      window.__mpuDungeonTestSeed = 17;
      window.__mpuDungeonTestQuiz = {
        id: "oldest_year",
        question: "「この書庫で一番古い記録が残されたのは何年？」",
        choices: [
          { id: "opt_a", label: "2020年" },
          { id: "opt_b", label: "2018年" },
        ],
        correct_choice: "opt_a",
      };
    });
    await b7Btn.click();
    // Step 0 (sleeping_gargoyle on seed 17): click "脇道へ回る" (last) to avoid gargoyle warp.
    await page.locator(".mpu-grimoire-dungeon-actions button").last().click();
    await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    // Step 1 (b7_keeper_desk quiz): pick WRONG option ("2018年") and verify progress continues cleanly!
    const quizDialogue = await page.locator(".mpu-grimoire-dungeon-dialogue").textContent();
    assert(quizDialogue.includes("一番古い記録"), `Library Keeper quiz question missing: ${quizDialogue}`);
    await page.locator(".mpu-grimoire-dungeon-actions button", { hasText: "2018年" }).click();
    await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    // Steps 2-3 (archive_chest, forgotten_tea_table) + Step 4 (revolte elite -> avoid via last button)
    for (let step = 2; step < 5; step++) {
      const btnLoc = step === 4
        ? page.locator(".mpu-grimoire-dungeon-actions button").last()
        : page.locator(".mpu-grimoire-dungeon-actions button").first();
      await btnLoc.click();
      await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    }
    // Step 5 (b10_sanctum non-combat ending): attack twice -> loop cap hides attack & shows hint -> peaceful solution!
    const guardAttack = page.locator(".mpu-grimoire-dungeon-actions button", { hasText: "ゾルトラーク" });
    await guardAttack.waitFor({ state: "visible" });
    await guardAttack.click();
    await guardAttack.waitFor({ state: "visible" });
    await guardAttack.click();
    assert(await guardAttack.count() === 0, "B10F ineffective attack button did not disappear after hitting loop cap");
    const hintText = await page.locator(".mpu-grimoire-dungeon-dialogue").textContent();
    assert(hintText.includes("隣に座って"), `B10F guardian hint missing after loop cap: ${hintText}`);
    await page.locator(".mpu-grimoire-dungeon-actions button", { hasText: "隣で魔導書を読み始める" }).click();
    await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    const archiveSummary = await page.locator(".mpu-grimoire-dungeon-reading").textContent();
    assert(archiveSummary.includes("紅茶がいつまでも冷めない魔法"), `B10F clear missing commemorative spell: ${archiveSummary}`);
    await page.evaluate(() => { window.__mpuDungeonTestQuiz = null; });
    await (await menuButton(page, "back")).click();

    // 4. Chest appraisal double-click safety + immediate retreat retains -20G fee (seed 5: chest at b1_entry).
    const goldBefore = await page.evaluate(() => Number(document.querySelector(".mpu-grimoire-dungeon-bar span:last-child").textContent.replace("G", "")));
    await page.evaluate(() => { window.__mpuDungeonTestSeed = 5; });
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll(".mpu-grimoire-dungeon-actions button")].find((b) => b.textContent.includes("20G"));
      btn.click();
      btn.click();
    });
    const goldAfterAppraise = await page.evaluate(() => Number(document.querySelector(".mpu-grimoire-dungeon-bar span:last-child").textContent.replace("G", "")));
    assert(goldAfterAppraise === goldBefore - 20, `Appraisal charged wrong amount: before=${goldBefore} after=${goldAfterAppraise}`);
    await (await menuButton(page, "dungeonLeave")).click();
    const retreatText = await page.locator(".mpu-grimoire-dungeon-reading").textContent();
    assert(retreatText.includes("-20G"), `Retreat after appraisal lost -20G delta: ${retreatText}`);
    await (await menuButton(page, "back")).click();

    // 5. Exit matrix (9/9): trap warp, Esc (+ typewriter cancellation), cancel X, chat handoff, SPA navigation,
    // character switch, mid-run sleep while waiting/typing (no click), localStorage fallback, close restores Auto Talk.
    await page.evaluate(() => { window.__mpuDungeonTestSeed = 7; });
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
    await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    const warpBar = await page.locator(".mpu-grimoire-dungeon-bar").textContent();
    assert(warpBar.includes(await page.evaluate(() => mpuL10n.secretMenu.dungeonWarp)), `Trap soft-fail did not show warp title: ${warpBar}`);
    await (await menuButton(page, "back")).click();

    // Esc while dialogue is actively typing must cancel owned typewriter timer and stop sleep watcher.
    await page.evaluate(() => {
      window.__mpuDungeonTestSeed = 5;
      mpuTypewriterSpeed = 40;
    });
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.waitForFunction(() => mpuTypewriterTimer !== null);
    await page.keyboard.press("Escape");
    await page.locator(".mpu-grimoire-dungeon-entrance").waitFor({ state: "visible" });
    assert(await page.evaluate(() => mpuTypewriterTimer === null && !window.mpuSecretDungeon.getDebugState().sleepWatchActive),
      "Esc from dungeon left typewriter or sleep watcher running");
    assert((await h.state(page)).autoTalkTimer === null, "Staying in menu after Esc started Auto Talk");
    await page.evaluate(() => { mpuTypewriterSpeed = 0; });

    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await h.click(page, "#mpu_cancel_btn");
    await page.locator(".mpu-grimoire-dungeon-entrance").waitFor({ state: "visible" });
    assert((await h.state(page)).autoTalkTimer === null, "Staying in menu after cancel X started Auto Talk");

    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await h.enterChat(page);
    assert((await h.state(page)).chatMode && (await h.state(page)).autoTalkTimer === null, "Chat handoff from dungeon failed");
    await h.exitChat(page);

    await page.evaluate(() => document.activeElement?.blur());
    await secret(page);
    await (await menuButton(page, "explore")).click();
    await settle(page);
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.evaluate(() => document.dispatchEvent(new CustomEvent("moelogContentSwap")));
    assert(await page.evaluate(() => !window.mpuMenuModeActive && window.mpuSecretDungeon.getDebugState().activeRun === null && !window.mpuSecretDungeon.getDebugState().sleepWatchActive),
      "SPA navigation did not clean up active dungeon run");

    // Character switch exit (#9): switching character mid-typing cleans up dungeon, typewriter, and sleep watcher.
    const originalChar = await page.evaluate(() => window.mpuGetCurrentUkagakaNum());
    await page.evaluate(() => {
      document.activeElement?.blur();
      mpuTypewriterSpeed = 40;
    });
    await secret(page);
    await (await menuButton(page, "explore")).click();
    await settle(page);
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.waitForFunction(() => mpuTypewriterTimer !== null);
    await page.evaluate(() => window.mpuChange("asuna_e2e"));
    assert(await page.evaluate(() => !window.mpuMenuModeActive && window.mpuSecretDungeon.getDebugState().activeRun === null && !window.mpuSecretDungeon.getDebugState().sleepWatchActive && mpuTypewriterTimer === null),
      "Character switch did not clean up active dungeon run or typewriter");
    await page.waitForFunction(() => window.mpuGetCurrentUkagakaNum() === "asuna_e2e", null, { timeout: 30000 });
    await page.evaluate((num) => window.mpuChange(num), originalChar);
    await page.waitForFunction((num) => window.mpuGetCurrentUkagakaNum() === num, originalChar, { timeout: 30000 });
    await h.quietAutoTalk(page);
    await page.evaluate(() => {
      mpuSetAutoTalkEnabled(true);
      mpuSetBaseAutoTalkInterval(60000);
    });

    // Mid-run sleep while actively typing (WITHOUT clicking any button) must auto-transition to sleep screen and cancel typewriter.
    await page.evaluate(() => {
      document.activeElement?.blur();
      mpuTypewriterSpeed = 40;
    });
    await secret(page);
    await (await menuButton(page, "explore")).click();
    await settle(page);
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.waitForFunction(() => mpuTypewriterTimer !== null);
    await page.evaluate(() => {
      window.__dungeonSleepOrig = window.mpu_isUnawokenSleepMode;
      window.mpu_isUnawokenSleepMode = () => true;
    });
    const sleepSettle = await menuButton(page, "dungeonSleep");
    await sleepSettle.waitFor({ state: "visible", timeout: 5000 });
    assert(await page.evaluate(() => mpuTypewriterTimer === null && !window.mpuSecretDungeon.getDebugState().sleepWatchActive),
      "Mid-run sleep transition left typewriter or sleep watcher running");
    await sleepSettle.click();
    await settle(page);
    assert(await (await menuButton(page, "explore")).getAttribute("aria-disabled") === "true", "Sleeping did not lock explore button");
    await page.evaluate(() => {
      window.mpu_isUnawokenSleepMode = window.__dungeonSleepOrig;
      delete window.__dungeonSleepOrig;
      delete window.__mpuDungeonTestSeed;
      mpuTypewriterSpeed = 0;
    });

    await (await menuButton(page, "close")).click();
    await settle(page);
    assert((await h.state(page)).autoTalkTimer !== null, "Closing menu after dungeon did not restore Auto Talk");

    // 6. localStorage unavailable degrades cleanly to in-memory play without unhandled errors.
    await page.evaluate(() => {
      window.__dungeonOrigGetItem = Storage.prototype.getItem;
      window.__dungeonOrigSetItem = Storage.prototype.setItem;
      Storage.prototype.getItem = () => { throw new Error("blocked"); };
      Storage.prototype.setItem = () => { throw new Error("blocked"); };
      window.__mpuDungeonTestSeed = 2;
    });
    await secret(page);
    await (await menuButton(page, "explore")).click();
    await settle(page);
    await page.locator(".mpu-grimoire-dungeon-note").waitFor({ state: "visible" });
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
    await (await menuButton(page, "dungeonLeave")).click();
    await (await menuButton(page, "back")).click();
    await (await menuButton(page, "back")).click();
    await settle(page);
    await (await menuButton(page, "close")).click();
    await settle(page);
    await page.evaluate(() => {
      Storage.prototype.getItem = window.__dungeonOrigGetItem;
      Storage.prototype.setItem = window.__dungeonOrigSetItem;
      delete window.__dungeonOrigGetItem;
      delete window.__dungeonOrigSetItem;
      delete window.__mpuDungeonTestSeed;
    });

    assert(h.fake.chatRequests().length === providerMark, "Phase 4A dungeon made unexpected LLM requests");
    assert(JSON.stringify((await h.state(page)).history) === JSON.stringify(before.history), "Dungeon polluted chat history");
    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));
    return { catalog: true, clearAndPass: true, revisitCleanRust: true, appraisalDoubleClick: true, exitsSleepAndMemory: true };
  }

  async function dungeonLlm(h) {
    const page = await fixture(h);
    await page.evaluate(() => {
      mpuTypewriterSpeed = 0;
      mpuSetAutoTalkEnabled(true);
      mpuSetBaseAutoTalkInterval(60000);
    });
    const before = await h.state(page);
    const providerMark = h.fake.chatRequests().length;

    // 1. Real /grimoire/dungeon/start + /grimoire/narrate with fake Ollama:
    // Queue 4 distinct LLM lines for steps 1-4 (step 5 is b3_camp landmark -> fixed text only, no /narrate).
    const llmStep1 = "少し落ち着いたね。足元の埃もそれほどひどくないよ。";
    const llmStep2 = "古い像だね。昔の旅人の気配がわずかに残っている。";
    const llmStep3 = "……なるほど、こういう仕掛けだったのか。";
    const llmStep4 = "意外とあっさり片付いたね。先へ進もうか。";
    h.fake.queueReply(llmStep1);
    h.fake.queueReply(llmStep2);
    h.fake.queueReply(llmStep3);
    h.fake.queueReply(llmStep4);

    const narrateCalls = [];
    const startCalls = [];
    page.on("response", async (res) => {
      const url = res.url();
      if (url.endsWith("/grimoire/dungeon/start")) {
        try { startCalls.push({ status: res.status(), cache: res.headers()["cache-control"] || "", data: await res.json() }); } catch (_) {}
      } else if (url.endsWith("/grimoire/narrate")) {
        try { narrateCalls.push({ status: res.status(), cache: res.headers()["cache-control"] || "", data: await res.json() }); } catch (_) {}
      }
    });

    await secret(page);
    await (await menuButton(page, "explore")).click();
    await settle(page);
    await page.locator(".mpu-grimoire-dungeon-entrance").waitFor({ state: "visible" });
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.locator(".mpu-grimoire-dungeon-actions button").first().waitFor({ state: "visible" });

    assert(startCalls.length === 1 && startCalls[0].status === 200 && startCalls[0].data.run_token, "Dungeon /start did not issue run_token");
    assert(startCalls[0].cache.includes("no-store"), "Dungeon /start missing no-store header");
    const runSeed = startCalls[0].data.seed;
    assert(await page.evaluate(() => window.mpuSecretDungeon.getDebugState().runTokenActive && window.mpuSecretDungeon.getDebugState().llmEnabled),
      "Active run did not adopt server run_token");

    // Resolve step 1 (always pick first action; avoid chest skip so step 1 is narratable).
    await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
    await page.waitForFunction(() => !document.getElementById("ukagaka_menu").hasAttribute("aria-busy"));
    const step1Dialogue = await page.locator(".mpu-grimoire-dungeon-dialogue").textContent();
    assert(step1Dialogue === llmStep1, `Expected LLM narration on step 1, got: ${step1Dialogue}`);
    assert(narrateCalls.length === 1 && narrateCalls[0].cache.includes("no-store"), "Dungeon /narrate missing no-store");

    // Verify provider payload had NO tools and ONLY structured server event_facts (no free-text prompt or chat history).
    const firstReq = h.fake.chatRequests()[providerMark].body;
    assert(!firstReq.tools?.length, "Dungeon /narrate enabled LLM tools");
    const promptJson = JSON.parse(firstReq.messages.find((m) => m.role === "user").content);
    assert(Object.keys(promptJson).join(",") === "event_facts", "Dungeon prompt leaked unexpected top-level keys");
    assert(typeof promptJson.event_facts.floor === "number" && typeof promptJson.event_facts.scene_hint === "string",
      "Dungeon event_facts missing server replay fields");

    // Walk remaining nodes up to settlement (or early warp trap if server seed rolled warp_trap).
    let stepsDone = 1;
    while (stepsDone < 5) {
      const footerBtn = page.locator(".mpu-grimoire-dungeon-footer button").first();
      const footerLabel = await footerBtn.textContent();
      await footerBtn.click();
      if (footerLabel === await page.evaluate(() => mpuL10n.secretMenu.dungeonResult)) break;
      await page.locator(".mpu-grimoire-dungeon-actions button").first().waitFor({ state: "visible" });
      await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
      await page.waitForFunction(() => !document.getElementById("ukagaka_menu").hasAttribute("aria-busy"));
      stepsDone += 1;
      const isEnd = await page.locator(".mpu-grimoire-dungeon-footer button").first().textContent()
        === await page.evaluate(() => mpuL10n.secretMenu.dungeonResult);
      if (isEnd) {
        await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
        break;
      }
    }
    // Landmark (step 5) never triggers /narrate; narrateCalls must never exceed 4 for B1-B3.
    assert(narrateCalls.length <= 4, `Expected at most 4 /narrate calls (landmark is fixed), got ${narrateCalls.length}`);
    await (await menuButton(page, "back")).click();

    const leaveResultToEntrance = async () => {
      const leaveName = await page.evaluate(() => mpuL10n.secretMenu.dungeonLeave);
      const leaveBtn = page.locator("#ukagaka_menu").getByRole("button", { name: leaveName, exact: true });
      if (await leaveBtn.count()) {
        await leaveBtn.click();
      } else {
        await (await menuButton(page, "dungeonResult")).click();
      }
      await (await menuButton(page, "back")).click();
      await page.locator(".mpu-grimoire-dungeon-entrance").waitFor({ state: "visible" });
    };

    // 2. Malformed LLM output falls back cleanly to fixed dialogue without breaking progression.
    h.fake.queueReply("# Heading\n| col |\n| --- |\n| bad |");
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.locator(".mpu-grimoire-dungeon-actions button").first().waitFor({ state: "visible" });
    await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
    await page.waitForFunction(() => !document.getElementById("ukagaka_menu").hasAttribute("aria-busy"));
    const fallbackText = await page.locator(".mpu-grimoire-dungeon-dialogue").textContent();
    assert(fallbackText && fallbackText !== "……" && !fallbackText.includes("# Heading"),
      `Malformed LLM output did not fall back to fixed line: ${fallbackText}`);
    await leaveResultToEntrance();

    // 3. Leaving result screen actually aborts in-flight fetch via mpuRequestManager and ignores late replies.
    let releaseNarrate;
    const holdNarrate = new Promise((resolve) => { releaseNarrate = resolve; });
    await page.route("**/grimoire/narrate", async (route) => {
      await holdNarrate;
      await route.fulfill({ json: { line: "LATE_DUNGEON_LINE_MUST_NOT_APPEAR", cached: false, reason: "ok" } });
    });
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.locator(".mpu-grimoire-dungeon-actions button").first().waitFor({ state: "visible" });
    await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
    await page.waitForFunction(() => document.getElementById("ukagaka_menu").hasAttribute("aria-busy") && mpuRequestManager.activeRequests.size > 0);
    await page.evaluate(() => {
      const entries = [...mpuRequestManager.activeRequests.entries()].filter(([id]) => id.startsWith("mpu-grimoire-dungeon-narrate-"));
      window.__dungeonAbortedCtrl = entries.length ? entries[0][1] : null;
    });
    await page.keyboard.press("Escape");
    // Esc returns to settlement for an active run, or directly to entrance if step 0 was a terminal warp trap.
    await page.locator(".mpu-grimoire-dungeon-status, .mpu-grimoire-dungeon-entrance").waitFor({ state: "visible" });
    const abortCheck = await page.evaluate(() => {
      const aborted = !!window.__dungeonAbortedCtrl?.signal?.aborted;
      const remaining = [...mpuRequestManager.activeRequests.keys()].filter((id) => id.startsWith("mpu-grimoire-dungeon-narrate-")).length;
      delete window.__dungeonAbortedCtrl;
      return { aborted, remaining };
    });
    assert(abortCheck.aborted && abortCheck.remaining === 0,
      `Leaving dungeon result screen did not abort in-flight /narrate fetch: ${JSON.stringify(abortCheck)}`);
    releaseNarrate();
    await page.waitForTimeout(150);
    const bodyAfterLate = await page.locator("#ukagaka_menu").textContent();
    assert(!bodyAfterLate.includes("LATE_DUNGEON_LINE_MUST_NOT_APPEAR"), "Late /narrate reply overwrote screen");
    await page.unroute("**/grimoire/narrate");
    if (await page.locator(".mpu-grimoire-dungeon-status").count()) {
      await (await menuButton(page, "back")).click();
    }
    await page.locator(".mpu-grimoire-dungeon-entrance").waitFor({ state: "visible" });

    // 4. When /start fails (503), the entire run stays local with fixed lines and NEVER calls /narrate mid-run.
    const narrateCountBeforeOffline = narrateCalls.length;
    await page.route("**/grimoire/dungeon/start", (route) => route.fulfill({ status: 503, json: { code: "offline" } }));
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.locator(".mpu-grimoire-dungeon-actions button").first().waitFor({ state: "visible" });
    assert(await page.evaluate(() => !window.mpuSecretDungeon.getDebugState().runTokenActive && !window.mpuSecretDungeon.getDebugState().llmEnabled),
      "Failed /start still marked run as LLM-enabled");
    await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
    const offlineLine = await page.locator(".mpu-grimoire-dungeon-dialogue").textContent();
    assert(offlineLine && offlineLine !== "……", "Offline fallback run did not display fixed dialogue");
    assert(narrateCalls.length === narrateCountBeforeOffline, "Failed /start run still called /narrate mid-run");
    await page.unroute("**/grimoire/dungeon/start");

    await leaveResultToEntrance();
    await (await menuButton(page, "back")).click();
    await settle(page);
    await (await menuButton(page, "close")).click();
    await settle(page);

    assert(Number.isInteger(runSeed), "Server seed was not an integer");
    assert(JSON.stringify((await h.state(page)).history) === JSON.stringify(before.history), "Dungeon LLM polluted chat history");
    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));
    return { startToken: true, realLlmNarrate: true, noTools: true, malformedFallback: true, fetchAborted: true, lateReplyIgnored: true, failedStartStaysFixed: true };
  }

  async function dungeonAdmin(h) {
    h.fake.reset();
    const providerMark = h.fake.chatRequests().length;
    const adminBase = `${h.site.url}/wp-admin/options-general.php?page=mp-ukagaka/options.php`;

    // 1. Open cur_page=10 first: normalize clean state if a prior scenario in this Playground ran dungeon steps,
    //    verify site daily LLM quota status, and disable dungeon LLM to prove Phase 5A official save works without LLM.
    const adminPage = await h.newPage();
    await adminPage.goto(`${adminBase}&cur_page=10`, { waitUntil: "load", timeout: 120000 });
    const panelText = await adminPage.locator(".mpu-grimoire-admin").textContent();
    assert(/\d+\s*\/\s*100/.test(panelText), `Expected site daily LLM quota status in admin panel: ${panelText}`);
    if ((await adminPage.locator(".mpu-grimoire-runs li").count()) > 0 || !panelText.includes("Lv.1")) {
      adminPage.once("dialog", (dialog) => dialog.accept());
      await Promise.all([
        adminPage.waitForNavigation({ waitUntil: "load" }),
        adminPage.click('form:has(input[name="mpu_action"][value="reset_grimoire_progress"]) button[type="submit"]'),
      ]);
    }
    await adminPage.uncheck("#grimoire_dungeon_llm_enabled");
    await Promise.all([
      adminPage.waitForNavigation({ waitUntil: "load" }),
      adminPage.click('form:has(input[name="mpu_action"][value="save_grimoire_settings"]) button[type="submit"]'),
    ]);
    assert(!(await adminPage.isChecked("#grimoire_dungeon_llm_enabled")), "Saving dungeon LLM disabled flag failed");

    // 2. Sidebar mini card appears on cur_page=0 at Lv.1 and links to cur_page=10 (zero LLM calls).
    await adminPage.goto(`${adminBase}&cur_page=0`, { waitUntil: "load", timeout: 120000 });
    const miniCard = adminPage.locator(".mpu-grimoire-mini-card");
    await miniCard.waitFor({ state: "visible", timeout: 15000 });
    const miniCardText = await miniCard.textContent();
    assert(miniCardText.includes("Lv.1"), `Sidebar mini card missing initial level: ${miniCardText}`);
    assert((await miniCard.locator('a[href*="cur_page=10"]').count()) >= 1, "Sidebar mini card missing cur_page=10 link");
    await adminPage.context().close();

    // 3. Play on frontend as logged-in admin (LLM disabled):
    //    - Verify account-scoped pending queue isolation (u999 entry untouched by user 1)
    //    - Verify /start returns official=true with llm_enabled=false
    //    - Verify transient 409 progress_busy keeps item queued (never dropped)
    //    - Verify 503 during retry blocks starting a new official run (no /start call, sync notice shown)
    //    - Verify once /progress recovers, retry settles Run A cleanly and persists to user_meta.
    const page = await fixture(h);
    const frontProviderMark = h.fake.chatRequests().length;
    await page.evaluate(() => { mpuTypewriterSpeed = 0; });

    // Seed a foreign user's pending queue entry and verify user 1 never sends or deletes it.
    const foreignKey = await page.evaluate(() => {
      const uid = Number(window.mpuPreSettings?.current_user_id || 0);
      if (uid <= 0) return "";
      const hash = window.mpuSecretDungeon?.getDebugState?.()?.siteHash || "";
      const fk = `mpu_secret_grimoire_v1_${hash}_u999_pending_Frieren`;
      window.localStorage.setItem(fk, JSON.stringify([{
        user_id: 999,
        run_id: "foreign_run_999",
        run_token: "foreign.token",
        steps_log: [{ node_id: "b1_entry", action: "rest" }],
        reason: "retreat",
      }]));
      return fk;
    });
    assert(foreignKey.includes("_u999_pending_Frieren"), `Missing admin current_user_id or foreign key: ${foreignKey}`);

    const startEvents = [];
    page.on("response", async (res) => {
      if (res.url().endsWith("/grimoire/dungeon/start")) {
        try { startEvents.push({ status: res.status(), data: await res.json() }); } catch (_) {}
      }
    });

    let progressPhase = "busy"; // busy -> 503 -> pass
    await page.route("**/grimoire/progress", async (route) => {
      if (progressPhase === "busy") {
        progressPhase = "unavailable";
        await route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ code: "progress_busy", message: "Progress update is currently in progress." }),
        });
        return;
      }
      if (progressPhase === "unavailable") {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ code: "service_unavailable", message: "Temporary outage" }),
        });
        return;
      }
      await route.continue();
    });

    await secret(page);
    await (await menuButton(page, "explore")).click();
    await settle(page);
    await page.locator(".mpu-grimoire-dungeon-entrance").waitFor({ state: "visible", timeout: 15000 });
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await page.locator(".mpu-grimoire-dungeon-actions button").first().waitFor({ state: "visible", timeout: 15000 });
    assert(startEvents.length === 1 && startEvents[0].data.official === true && startEvents[0].data.llm_enabled === false,
      `Expected official=true with llm_enabled=false on /start: ${JSON.stringify(startEvents)}`);

    // Resolve step 0 and leave -> first /progress returns 409 progress_busy; entry MUST remain queued.
    const busyWait = page.waitForResponse((res) => res.url().endsWith("/grimoire/progress") && res.status() === 409);
    await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
    const leaveName = await page.evaluate(() => mpuL10n.secretMenu.dungeonLeave);
    const leaveBtn = page.locator("#ukagaka_menu").getByRole("button", { name: leaveName, exact: true });
    if (await leaveBtn.count()) await leaveBtn.click();
    else await (await menuButton(page, "dungeonResult")).click();
    await busyWait;
    await settle(page);
    const afterBusyState = await page.evaluate(() => window.mpuSecretDungeon.getDebugState());
    assert(afterBusyState.pendingCount === 1, `409 progress_busy dropped pending queue: ${JSON.stringify(afterBusyState)}`);

    // Return to entrance (from settlement screen) and try starting Run B while /progress returns 503.
    await (await menuButton(page, "back")).click();
    await page.locator(".mpu-grimoire-dungeon-entrance").waitFor({ state: "visible", timeout: 15000 });
    const outageWait = page.waitForResponse((res) => res.url().endsWith("/grimoire/progress") && res.status() === 503);
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    await outageWait;
    await page.locator(".mpu-grimoire-dungeon-note").waitFor({ state: "visible", timeout: 15000 });
    assert(startEvents.length === 1, `503 pending flush still issued a new /dungeon/start: count=${startEvents.length}`);
    const afterOutageState = await page.evaluate(() => window.mpuSecretDungeon.getDebugState());
    assert(afterOutageState.pendingCount === 1, `503 outage dropped pending queue: ${JSON.stringify(afterOutageState)}`);

    // Recover /progress: clicking B1F now flushes Run A (200) cleanly before starting Run B.
    progressPhase = "pass";
    await page.unroute("**/grimoire/progress");
    const progressWait = page.waitForResponse((res) => res.url().endsWith("/grimoire/progress"));
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    const progressRes = await progressWait;
    const progressData = await progressRes.json();
    await page.locator(".mpu-grimoire-dungeon-actions button").first().waitFor({ state: "visible", timeout: 15000 });
    await page.waitForFunction(() => window.mpuSecretDungeon.getDebugState().pendingCount === 0, null, { timeout: 15000 });
    assert(progressRes.status() === 200 && progressData.receipt?.has_activity === true,
      `Official /progress settlement failed after recovery: status=${progressRes.status()} body=${JSON.stringify(progressData)}`);
    assert(startEvents.length === 2, `Expected Run B /start after pending Run A settled: count=${startEvents.length}`);

    // Verify foreign u999 pending entry is completely intact.
    const foreignStillPresent = await page.evaluate((fk) => {
      const val = window.localStorage.getItem(fk);
      window.localStorage.removeItem(fk);
      return Boolean(val && val.includes("foreign_run_999"));
    }, foreignKey);
    assert(foreignStillPresent, "Foreign account pending queue entry was touched or deleted");

    // 3b. Phase 5B Timing 1: Complete Run B (B1F-B3F) to unlock exploration titles (first_expedition + ruins_pioneer),
    //     verify settlement screen shows merged single award line and ACKs via POST /grimoire/titles/ack.
    async function clickSafeDungeonStep() {
      const actions = page.locator(".mpu-grimoire-dungeon-actions button");
      await actions.first().waitFor({ state: "visible", timeout: 15000 });
      const avoidLabel = await page.evaluate(() => mpuL10n.secretMenu.dungeonAvoid || "");
      const safeTexts = ["慎重に迂回", "脇道へ回る", "素通りする"];
      if (avoidLabel) safeTexts.unshift(avoidLabel);
      for (const safeText of safeTexts) {
        const safeBtn = actions.filter({ hasText: safeText });
        if (await safeBtn.count()) {
          await safeBtn.first().click();
          return;
        }
      }
      await actions.first().click();
    }

    for (let step = 0; step < 4; step++) {
      await clickSafeDungeonStep();
      await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    }
    const runBProgressWait = page.waitForResponse((res) => res.url().endsWith("/grimoire/progress") && res.status() === 200);
    await clickSafeDungeonStep(); // b3_camp landmark -> settles Run B
    const runBProgressData = await (await runBProgressWait).json();
    const runBExpectedAward = runBProgressData.title_announcement?.full_line || "";
    assert(runBExpectedAward.includes("ほかにも称号が増えたみたいだね") && runBProgressData.title_announcement?.count >= 2,
      `Expected merged multi-title announcement from Run B /progress: ${JSON.stringify(runBProgressData.title_announcement)}`);
    const settlementAckWait = page.waitForResponse((res) => res.url().endsWith("/grimoire/titles/ack") && res.status() === 200);
    await page.locator(".mpu-grimoire-dungeon-footer button").first().click(); // "結果へ"
    const settlementAward = page.locator(".mpu-grimoire-dungeon-award");
    await settlementAward.waitFor({ state: "visible", timeout: 15000 });
    const settlementAwardText = await settlementAward.textContent();
    assert(settlementAwardText.trim() === runBExpectedAward,
      `Settlement title award mismatch: expected=${runBExpectedAward} got=${settlementAwardText}`);
    const settlementAckData = await (await settlementAckWait).json();
    assert(Array.isArray(settlementAckData.remaining) && settlementAckData.remaining.length === 0,
      `Settlement ACK left remaining titles: ${JSON.stringify(settlementAckData)}`);

    // 3c. Phase 5B Timing 2: Clear B4F-B6F (corridor -> unlocks corridor_walker and possibly gold_saver), leave BEFORE
    //     settlement so unlocked titles stay in pending_announcements, then verify:
    //     - Sleeping open does NOT announce or ACK
    //     - Awake open replaces opening line with merged award_line, skips /grimoire/opening, and ACKs
    //     - Reopen does NOT repeat the announcement
    await (await menuButton(page, "back")).click();
    await page.locator("#ukagaka_menu button", { hasText: "B4F" }).click();
    for (let step = 0; step < 5; step++) {
      await clickSafeDungeonStep();
      await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    }
    const runCProgressWait = page.waitForResponse((res) => res.url().endsWith("/grimoire/progress") && res.status() === 200);
    await clickSafeDungeonStep(); // b6_sealed_door landmark -> unlocks corridor_walker (+ optional gold_saver)
    const runCProgressData = await (await runCProgressWait).json();
    const runCExpectedAward = runCProgressData.title_announcement?.full_line || "";
    const runCPrimaryName = runCProgressData.title_announcement?.primary_name || "";
    assert(runCExpectedAward && runCPrimaryName,
      `Expected pending title announcement from Run C /progress: ${JSON.stringify(runCProgressData.title_announcement)}`);
    // Close grimoire directly before clicking "結果へ" so unlocked titles remain unannounced in user_meta.
    const orb = page.locator("#mpu_secret_menu_toggle");
    await orb.click();
    await settle(page);

    let ackCount = 0;
    let openingReqCount = 0;
    page.on("request", (req) => {
      if (req.url().endsWith("/grimoire/titles/ack")) ackCount += 1;
      if (req.url().endsWith("/grimoire/opening")) openingReqCount += 1;
    });

    // Sleeping open must defer pending announcement and never ACK.
    await page.evaluate(() => {
      window.__origIsUnawokenSleepMode5b = window.mpu_isUnawokenSleepMode;
      window.mpu_isUnawokenSleepMode = () => true;
    });
    await orb.click();
    await settle(page);
    const sleepOpening = await page.locator(".mpu-grimoire-opening-line").textContent();
    assert(sleepOpening === "……", `Sleeping open announced title instead of ellipsis: ${sleepOpening}`);
    assert(ackCount === 0, `Sleeping open prematurely ACKed pending title: ackCount=${ackCount}`);
    await orb.click();
    await settle(page);

    // Awake open with typing enabled: closing mid-typing MUST NOT ACK so the title replays next time.
    await page.evaluate(() => {
      window.mpu_isUnawokenSleepMode = window.__origIsUnawokenSleepMode5b;
      delete window.__origIsUnawokenSleepMode5b;
      mpuTypewriterSpeed = 40;
    });
    const openingMarkBeforeAward = openingReqCount;
    await orb.click();
    await page.waitForFunction((expected) => {
      const txt = (document.querySelector(".mpu-grimoire-opening-line")?.textContent || "").trim();
      return txt.length >= 2 && txt !== "……" && txt.length < expected.length;
    }, runCExpectedAward, { timeout: 15000 });
    // Close mid-typing before the typewriter finishes.
    await orb.click();
    await settle(page);
    await page.waitForTimeout(250);
    assert(ackCount === 0, `Mid-typing close prematurely ACKed pending title: ackCount=${ackCount}`);
    assert(openingReqCount === openingMarkBeforeAward, "Title announcement open still called /grimoire/opening LLM");

    // Reopen and allow typing to complete -> full award_line appears and ACK fires ONLY on completion.
    await page.evaluate(() => { mpuTypewriterSpeed = 10; });
    const openAckWait = page.waitForResponse((res) => res.url().endsWith("/grimoire/titles/ack") && res.status() === 200);
    await orb.click();
    await page.waitForFunction((expected) => (document.querySelector(".mpu-grimoire-opening-line")?.textContent || "").trim() === expected, runCExpectedAward, { timeout: 15000 });
    const openAckData = await (await openAckWait).json();
    assert(Array.isArray(openAckData.remaining) && openAckData.remaining.length === 0,
      `Opening ACK left remaining titles: ${JSON.stringify(openAckData)}`);
    assert(openingReqCount === openingMarkBeforeAward, "Title announcement open still called /grimoire/opening LLM");
    await page.evaluate(() => { mpuTypewriterSpeed = 0; });
    await orb.click();
    await settle(page);

    // Reopen must NOT repeat the already-ACKed announcement.
    const stateCheckWait = page.waitForResponse((res) => res.url().includes("/grimoire/dungeon/state") && res.status() === 200);
    await orb.click();
    await stateCheckWait;
    await settle(page);
    const reopenLine = await page.locator(".mpu-grimoire-opening-line").textContent();
    assert(!reopenLine.includes(runCPrimaryName), `Reopening grimoire repeated ACKed title: ${reopenLine}`);
    await orb.click();
    await settle(page);

    // 4. Reopen cur_page=10: recent run short travelogues are visible, then reset clears progress cleanly.
    const adminPage2 = await h.newPage();
    await adminPage2.goto(`${adminBase}&cur_page=10`, { waitUntil: "load", timeout: 120000 });
    assert(await adminPage2.locator(".mpu-grimoire-runs li").count() === 3, "Persisted runs did not appear in admin recent travelogue");
    adminPage2.once("dialog", (dialog) => dialog.accept());
    await Promise.all([
      adminPage2.waitForNavigation({ waitUntil: "load" }),
      adminPage2.click('form:has(input[name="mpu_action"][value="reset_grimoire_progress"]) button[type="submit"]'),
    ]);
    assert(await adminPage2.locator(".mpu-grimoire-runs li").count() === 0, "Reset did not clear recent runs in admin panel");
    // Restore LLM enabled option so subsequent scenarios in the same Playground instance stay clean.
    await adminPage2.check("#grimoire_dungeon_llm_enabled");
    await Promise.all([
      adminPage2.waitForNavigation({ waitUntil: "load" }),
      adminPage2.click('form:has(input[name="mpu_action"][value="save_grimoire_settings"]) button[type="submit"]'),
    ]);
    await adminPage2.context().close();

    assert(h.fake.chatRequests().length === frontProviderMark && providerMark === 0, "Admin panel + LLM-disabled official run made unexpected LLM calls");
    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));
    return { sidebarCard: true, llmDisabledOfficialStart: true, busyAndOutageGuarded: true, foreignQueueIsolated: true, settlementTitleAward: true, openingTitleAwardAndSleepDefer: true, progressPersisted: true, adminPanelAndReset: true, zeroLlmCalls: true };
  }

  async function dungeonElite(h) {
    h.fake.reset();
    const page = await fixture(h, true);
    await page.evaluate(() => { mpuTypewriterSpeed = 0; });

    // 1. Seed 1 spawns Qual (required Lv.3) at b1_entry. Even with LLM enabled, elite steps must NEVER call /narrate.
    let narrateCalls = 0;
    page.on("request", (req) => {
      if (req.url().endsWith("/grimoire/narrate")) narrateCalls += 1;
    });

    // 1a. Local Lv.1 player fights Qual -> rescued immediately (before pressing result button), zero /narrate calls.
    await page.evaluate(() => { window.__mpuDungeonTestSeed = 1; });
    await secret(page);
    await (await menuButton(page, "explore")).click();
    await settle(page);
    await page.locator(".mpu-grimoire-dungeon-entrance").waitFor({ state: "visible" });
    const providerMark = h.fake.chatRequests().length;
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    const eliteIntroText = await page.locator(".mpu-grimoire-dungeon-narration").textContent();
    assert(eliteIntroText.includes("腐敗の賢老クヴァール"), `Expected Qual intro on seed 1, got: ${eliteIntroText}`);
    const barText = await page.locator(".mpu-grimoire-dungeon-bar").textContent();
    assert(barText.includes("Lv.1"), `Expected effective Lv.1 in elite header bar, got: ${barText}`);
    // The required level is a right-aligned fact line of its own, never part of the typed dialogue.
    const reqLv = page.locator(".mpu-grimoire-dungeon-reqlv");
    assert((await reqLv.textContent()).includes("Lv.3"), `Missing required Lv.3 line: ${await reqLv.textContent()}`);
    assert(await reqLv.evaluate((el) => getComputedStyle(el).textAlign) === "right", "Required level is not right-aligned");
    const eliteLine = await page.locator(".mpu-grimoire-dungeon-dialogue").textContent();
    assert(!eliteLine.includes("Lv."), `Required level leaked into the dialogue: ${eliteLine}`);
    await (await menuButton(page, "dungeonFight")).click();
    const resultBtn = await menuButton(page, "dungeonResult");
    await resultBtn.waitFor({ state: "visible" });
    assert(narrateCalls === 0, `Elite rescue called /narrate: ${narrateCalls}`);
    // Verify immediate settlement happened BEFORE clicking the result button.
    assert(await page.evaluate(() => window.mpuSecretDungeon.getDebugState().lastSummary?.status === "rescued"),
      "Rescued elite run did not settle immediately");
    await resultBtn.click();
    const rescueHeader = await page.locator(".mpu-grimoire-dungeon-bar").textContent();
    const expectedRescueLbl = await page.evaluate(() => mpuL10n.secretMenu.dungeonRescue);
    assert(rescueHeader.includes(expectedRescueLbl), `Expected rescued settlement header (${expectedRescueLbl}), got: ${rescueHeader}`);
    await (await menuButton(page, "back")).click();

    // 1b. Raise local visitor EXP to 300 (Lv.3) and fight Qual -> victory, grants mini_alarm_clock, shows honest save hint.
    await page.evaluate(() => {
      const hash = window.mpuSecretDungeon.getDebugState().siteHash;
      const key = `mpu_secret_grimoire_v1_${hash}_dungeon_Frieren`;
      const cur = JSON.parse(window.localStorage.getItem(key) || "{}");
      cur.exp = 300;
      window.localStorage.setItem(key, JSON.stringify(cur));
    });
    await page.locator("#ukagaka_menu button", { hasText: "B1F" }).click();
    const lv3Bar = await page.locator(".mpu-grimoire-dungeon-bar").textContent();
    assert(lv3Bar.includes("Lv.3"), `Expected effective Lv.3 in elite header bar, got: ${lv3Bar}`);
    await (await menuButton(page, "dungeonFight")).click();
    const winNarration = await page.locator(".mpu-grimoire-dungeon-narration").textContent();
    const winNote = await page.locator(".mpu-grimoire-dungeon-note").textContent();
    const winDelta = await page.locator(".mpu-grimoire-dungeon-delta").textContent();
    const expectedHint = await page.evaluate(() => mpuL10n.secretMenu.dungeonHint);
    assert(winNarration.includes("討伐した") && !winNarration.includes("記録した"), `Unexpected victory wording: ${winNarration}`);
    assert(winNote.includes(expectedHint), `Missing honest save hint (${expectedHint}): ${winNote}`);
    assert(winDelta.includes("朝決まった時間に起きれるようになる魔法"), `Missing Qual first-clear spell: ${winDelta}`);
    assert(narrateCalls === 0, `Elite victory called /narrate: ${narrateCalls}`);
    await (await menuButton(page, "dungeonLeave")).click();
    await (await menuButton(page, "back")).click();

    // 1c. Frontend status -> Elite Log tab displays Qual defeat count (1 / 11) and 3-page pagination across 11 elites.
    const entranceFooterBtns = await page.locator(".mpu-grimoire-dungeon-footer button").count();
    assert(entranceFooterBtns === 2, `Entrance footer must stay 2 buttons, got ${entranceFooterBtns}`);
    await (await menuButton(page, "dungeonLog")).click();
    await (await menuButton(page, "dungeonTabElt")).click();
    const eliteLogText = await page.locator(".mpu-grimoire-dungeon-status").textContent();
    const expectedDefeatLbl = await page.evaluate(() => mpuL10n.secretMenu.dungeonDefeat);
    assert(eliteLogText.includes(`${expectedDefeatLbl} 1 / 11`) && eliteLogText.includes("腐敗の賢老クヴァール"),
      `Unexpected frontend elite log text: ${eliteLogText}`);
    // Verify 5-per-page pagination cycles across 3 pages for 11 elites (1-5 -> 6-10 -> 11 -> back to 1-5).
    const nextBtn = await menuButton(page, "next");
    await nextBtn.waitFor({ state: "visible" });
    await nextBtn.click();
    const page2Text = await page.locator(".mpu-grimoire-dungeon-status").textContent();
    assert(!page2Text.includes("腐敗の賢老クヴァール") && (page2Text.includes("？？？") || page2Text.includes("???")),
      `Page 2 of elite log unexpected: ${page2Text}`);
    await (await menuButton(page, "next")).click();
    await (await menuButton(page, "first")).click();
    const backToPage1Text = await page.locator(".mpu-grimoire-dungeon-status").textContent();
    assert(backToPage1Text.includes("腐敗の賢老クヴァール"), `First button did not return to page 1: ${backToPage1Text}`);
    await (await menuButton(page, "back")).click();

    // 1d. Phase 6B B10F 7-step revisit with frieren_replica: Lv.14 rescued -> Lv.15 victory + mini_body_swap -> 2 / 11!
    await page.evaluate(() => {
      const hash = window.mpuSecretDungeon.getDebugState().siteHash;
      const key = `mpu_secret_grimoire_v1_${hash}_dungeon_Frieren`;
      const cur = JSON.parse(window.localStorage.getItem(key) || "{}");
      cur.exp = 9100; // Lv.14 (< Lv.15 required for frieren_replica)
      cur.checkpoint_keys = ["corridor_pass", "archive_key"];
      cur.completed_landmarks = ["b3_camp", "b6_sealed_door", "b10_sanctum"];
      window.localStorage.setItem(key, JSON.stringify(cur));
      window.__mpuDungeonTestSeed = 0;
      window.__mpuDungeonTestQuiz = {
        id: "oldest_year",
        question: "「この書庫で一番古い記録が残されたのは何年？」",
        choices: [
          { id: "opt_a", label: "2020年" },
          { id: "opt_b", label: "2018年" },
        ],
        correct_choice: "opt_a",
      };
    });
    // Re-enter entrance so newly written checkpoint_keys unlock B7F button.
    await (await menuButton(page, "back")).click();
    await settle(page);
    await (await menuButton(page, "explore")).click();
    await settle(page);
    await page.locator("#ukagaka_menu button", { hasText: "B7F" }).click();
    // Walk 5 steps to b10_mirror_hall (seed 0: pedestal, quiz, nameless_demon_archive, archive_chest, mimic_chest).
    for (let step = 0; step < 5; step++) {
      await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
      await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    }
    const replicaBar = await page.locator(".mpu-grimoire-dungeon-bar").textContent();
    const replicaIntro = await page.locator(".mpu-grimoire-dungeon-narration").textContent();
    assert(replicaBar.includes("B10F") && replicaBar.includes("6/7") && replicaBar.includes("Lv.14"),
      `Expected B10F 6/7 Lv.14 at mirror hall, got: ${replicaBar}`);
    assert(replicaIntro.includes("フリーレンの複製体"), `Expected frieren_replica intro, got: ${replicaIntro}`);
    await (await menuButton(page, "dungeonFight")).click();
    await (await menuButton(page, "dungeonResult")).waitFor({ state: "visible" });
    assert(narrateCalls === 0, `Replica rescue called /narrate: ${narrateCalls}`);
    await (await menuButton(page, "dungeonResult")).click();
    await (await menuButton(page, "back")).click();

    // Raise Lv.15 (10500 EXP) -> fight frieren_replica -> victory + mini_body_swap -> advance to B10F 7/7 -> clear!
    await page.evaluate(() => {
      const hash = window.mpuSecretDungeon.getDebugState().siteHash;
      const key = `mpu_secret_grimoire_v1_${hash}_dungeon_Frieren`;
      const cur = JSON.parse(window.localStorage.getItem(key) || "{}");
      cur.exp = 10500;
      window.localStorage.setItem(key, JSON.stringify(cur));
    });
    await page.locator("#ukagaka_menu button", { hasText: "B7F" }).click();
    for (let step = 0; step < 5; step++) {
      await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
      await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    }
    await (await menuButton(page, "dungeonFight")).click();
    const replicaDelta = await page.locator(".mpu-grimoire-dungeon-delta").textContent();
    assert(replicaDelta.includes("心と体が入れ替わる魔法"), `Missing frieren_replica spell reward: ${replicaDelta}`);
    assert(narrateCalls === 0, `Replica victory called /narrate: ${narrateCalls}`);
    await page.locator(".mpu-grimoire-dungeon-footer button").first().click(); // Next -> B10F 7/7 b10_sanctum
    const sanctumBar = await page.locator(".mpu-grimoire-dungeon-bar").textContent();
    assert(sanctumBar.includes("B10F") && sanctumBar.includes("7/7"), `Expected B10F 7/7 sanctum revisit, got: ${sanctumBar}`);
    await page.locator(".mpu-grimoire-dungeon-actions button").first().click();
    await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
    await (await menuButton(page, "back")).click();
    await (await menuButton(page, "dungeonLog")).click();
    await (await menuButton(page, "dungeonTabElt")).click();
    const eliteLogAfterReplica = await page.locator(".mpu-grimoire-dungeon-status").textContent();
    assert(eliteLogAfterReplica.includes(`${expectedDefeatLbl} 2 / 11`),
      `Expected 2 / 11 after defeating Qual + Replica, got: ${eliteLogAfterReplica}`);
    await (await menuButton(page, "back")).click();
    await page.evaluate(() => {
      delete window.__mpuDungeonTestSeed;
      window.__mpuDungeonTestQuiz = null;
    });
    await (await menuButton(page, "back")).click();
    await settle(page);
    await (await menuButton(page, "close")).click();
    await settle(page);

    // 2. Admin cur_page=10 shows Elite Log card (0 / 11 -> ？？？) and sidebar mini card elite count (0/11).
    const adminBase = `${h.site.url}/wp-admin/options-general.php?page=mp-ukagaka/options.php`;
    const adminPage = await h.newPage();
    await adminPage.goto(`${adminBase}&cur_page=10`, { waitUntil: "load", timeout: 120000 });
    const elitesCardText = (await adminPage.locator(".mpu-grimoire-elites-card").textContent() || "").replace(/\s+/g, " ").trim();
    assert(elitesCardText.includes("0 / 11") && (elitesCardText.includes("？？？") || elitesCardText.includes("???")) && !elitesCardText.includes("クヴァール") && !elitesCardText.includes("ソリテール"),
      `Undefeated elites exposed name in admin panel: ${elitesCardText}`);
    const miniText = await adminPage.locator(".mpu-grimoire-mini-card").textContent();
    assert(/0\/11/.test(miniText), `Sidebar mini card missing elite count 0/11: ${miniText}`);
    // Temporarily disable dungeon LLM during the 3 prerequisite clears (B1->B4->B7) to prove fixed-line full clear works
    // and avoid spending the 20/min /grimoire/narrate rate limit before testing Phase 6C elite narration.
    await adminPage.uncheck("#grimoire_dungeon_llm_enabled");
    await Promise.all([
      adminPage.waitForNavigation({ waitUntil: "load" }),
      adminPage.click('form:has(input[name="mpu_action"][value="save_grimoire_settings"]) button[type="submit"]'),
    ]);

    assert(h.fake.chatRequests().length === providerMark, "Phase 6A/6B offline elite test made unexpected LLM provider calls");

    // 3. Phase 6C real LLM narration E2E (real official /dungeon/start + /grimoire/narrate -> fake Ollama capture).
    // Clear B1-B3 -> B4-B6 -> B7-B10 first visit (LLM disabled) so b10_mirror_hall (frieren_replica) appears on 100% of revisit seeds.
    const realNarrateReqs = [];
    page.on("request", (req) => {
      if (req.url().endsWith("/grimoire/narrate")) {
        try { realNarrateReqs.push(req.postDataJSON()); } catch (_) {}
      }
    });
    const historyBefore6c = (await h.state(page)).history;
    await secret(page);
    await (await menuButton(page, "explore")).click();
    await settle(page);
    await page.locator(".mpu-grimoire-dungeon-entrance").waitFor({ state: "visible" });

    async function clickSafeRealStep() {
      const actions = page.locator(".mpu-grimoire-dungeon-actions button");
      await actions.first().waitFor({ state: "visible", timeout: 15000 });
      const avoidLabel = await page.evaluate(() => mpuL10n.secretMenu.dungeonAvoid || "");
      const safeTexts = ["隣で魔導書を読み始める", "慎重に迂回", "脇道へ回る", "素通りする", "視線を外す", "そのままにする", "先を急ぐ"];
      if (avoidLabel) safeTexts.unshift(avoidLabel);
      for (const safeText of safeTexts) {
        const btn = actions.filter({ hasText: safeText });
        if (await btn.count()) {
          await btn.first().click();
          return;
        }
      }
      await actions.first().click();
    }

    async function clearRealRegion(floorPrefix, stepCount) {
      await page.locator("#ukagaka_menu button", { hasText: floorPrefix }).click();
      for (let i = 0; i < stepCount; i++) {
        await clickSafeRealStep();
        await page.waitForFunction(() => !document.getElementById("ukagaka_menu").hasAttribute("aria-busy"));
        await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
      }
      await (await menuButton(page, "back")).click();
      await page.locator(".mpu-grimoire-dungeon-entrance").waitFor({ state: "visible" });
    }

    // Unlock corridor_pass -> archive_key -> b10_sanctum via real official runs with LLM disabled (0 /narrate calls).
    await clearRealRegion("B1F", 5);
    await clearRealRegion("B4F", 6);
    await clearRealRegion("B7F", 6);
    assert(realNarrateReqs.length === 0, `Expected 0 /narrate calls while dungeon LLM was disabled, got ${realNarrateReqs.length}`);

    // Re-enable dungeon LLM for Phase 6C elite narration assertions (3a/3b/3c).
    await adminPage.check("#grimoire_dungeon_llm_enabled");
    await Promise.all([
      adminPage.waitForNavigation({ waitUntil: "load" }),
      adminPage.click('form:has(input[name="mpu_action"][value="save_grimoire_settings"]) button[type="submit"]'),
    ]);
    await adminPage.context().close();

    async function walkArchiveToMirrorHall() {
      await page.locator("#ukagaka_menu button", { hasText: "B7F" }).click();
      for (let step = 0; step < 5; step++) {
        await clickSafeRealStep();
        await page.waitForFunction(() => !document.getElementById("ukagaka_menu").hasAttribute("aria-busy"));
        await page.locator(".mpu-grimoire-dungeon-footer button").first().click();
      }
      await page.locator(".mpu-grimoire-dungeon-actions button").first().waitFor({ state: "visible", timeout: 15000 });
      const bar = await page.locator(".mpu-grimoire-dungeon-bar").textContent();
      const nar = await page.locator(".mpu-grimoire-dungeon-narration").textContent();
      assert(bar.includes("B10F") && bar.includes("6/7") && nar.includes("フリーレンの複製体"),
        `Did not reach b10_mirror_hall on real server run: bar=${bar} nar=${nar}`);
    }

    // 3a. Elite avoid on real LLM run must NOT call /narrate or Ollama.
    await walkArchiveToMirrorHall();
    const narrateBeforeAvoid = realNarrateReqs.length;
    h.fake.reset();
    await (await menuButton(page, "dungeonAvoid")).click();
    await page.waitForFunction(() => !document.getElementById("ukagaka_menu").hasAttribute("aria-busy"));
    assert(realNarrateReqs.length === narrateBeforeAvoid, "Elite avoid sent /narrate request");
    assert(h.fake.chatRequests().length === 0, "Elite avoid called LLM provider");
    await (await menuButton(page, "dungeonLeave")).click();
    await (await menuButton(page, "back")).click();

    // 3b. Elite rescued calls /narrate with replica + rescued guardrails, zero level numbers, and keeps immediate settlement.
    await walkArchiveToMirrorHall();
    h.fake.reset();
    const replicaRescuedLine = "自分の複製体は厄介だね。ここは私に任せて一度戻ろう。";
    h.fake.queueReply(replicaRescuedLine);
    await (await menuButton(page, "dungeonFight")).click();
    await page.waitForFunction(() => !document.getElementById("ukagaka_menu").hasAttribute("aria-busy"));
    const rescuedDialogue = await page.locator(".mpu-grimoire-dungeon-dialogue").textContent();
    assert(rescuedDialogue === replicaRescuedLine, `Expected rescued LLM line, got: ${rescuedDialogue}`);
    const lastRescuedReq = realNarrateReqs[realNarrateReqs.length - 1];
    assert(lastRescuedReq?.node_id === "b10_mirror_hall" && lastRescuedReq?.outcome_id === "rescued",
      `Unexpected rescued /narrate payload: ${JSON.stringify(lastRescuedReq)}`);
    assert(h.fake.chatRequests().length === 1, `Expected 1 provider call for rescued, got ${h.fake.chatRequests().length}`);
    const rescuedBody = h.fake.chatRequests()[0].body;
    const rescuedUser = JSON.parse(rescuedBody.messages.find((m) => m.role === "user").content);
    const rescuedSys = rescuedBody.messages.find((m) => m.role === "system").content;
    assert(Object.keys(rescuedUser.event_facts).join(",") === "enemy_name,lore,outcome,first_clear,scene_hint",
      `Unexpected elite event_facts keys: ${Object.keys(rescuedUser.event_facts).join(",")}`);
    assert(rescuedUser.event_facts.enemy_name === "フリーレンの複製体" && rescuedUser.event_facts.outcome === "rescued" && rescuedUser.event_facts.first_clear === false,
      `Unexpected rescued event_facts: ${JSON.stringify(rescuedUser.event_facts)}`);
    assert(rescuedUser.event_facts.scene_hint.includes("引き上げて出直そう") && !rescuedUser.event_facts.scene_hint.includes("残響"),
      `Unexpected replica rescued scene_hint: ${rescuedUser.event_facts.scene_hint}`);
    assert(!JSON.stringify(rescuedUser).includes("required_level") && !JSON.stringify(rescuedUser).includes("Lv."),
      "Elite event_facts leaked level information");
    assert(rescuedSys.includes("フリーレン自身の複製体") && rescuedSys.includes("決して呼ばない") && rescuedSys.includes("敵は倒しておらず") && rescuedSys.includes("二人だけ") && rescuedSys.includes("敗北・苦戦"),
      `Missing replica/rescued guardrails in system prompt: ${rescuedSys}`);
    assert(await page.evaluate(() => window.mpuSecretDungeon.getDebugState().lastSummary?.status === "rescued"),
      "Rescued elite run with LLM narration did not settle immediately");
    await (await menuButton(page, "dungeonResult")).click();
    await (await menuButton(page, "back")).click();

    // 3c. Malformed LLM output on elite step falls back cleanly to fixed line without blocking settlement or polluting chat history.
    await walkArchiveToMirrorHall();
    h.fake.reset();
    h.fake.queueReply("# Invalid Heading\n| col |\n| --- |");
    await (await menuButton(page, "dungeonFight")).click();
    await page.waitForFunction(() => !document.getElementById("ukagaka_menu").hasAttribute("aria-busy"));
    const degradedDialogue = await page.locator(".mpu-grimoire-dungeon-dialogue").textContent();
    assert(degradedDialogue && degradedDialogue !== "……" && !degradedDialogue.includes("# Invalid Heading"),
      `Elite LLM malformed output did not fall back cleanly: ${degradedDialogue}`);
    await (await menuButton(page, "dungeonResult")).click();
    await (await menuButton(page, "back")).click();
    await (await menuButton(page, "back")).click();
    await settle(page);
    await (await menuButton(page, "close")).click();
    await settle(page);
    assert(JSON.stringify((await h.state(page)).history) === JSON.stringify(historyBefore6c),
      "Elite LLM narration polluted mpuChatHistory");

    // Clean up official admin progress so subsequent scenarios in this Playground start fresh.
    const resetPage = await h.newPage();
    await resetPage.goto(`${adminBase}&cur_page=10`, { waitUntil: "load", timeout: 120000 });
    resetPage.once("dialog", (dialog) => dialog.accept());
    await Promise.all([
      resetPage.waitForNavigation({ waitUntil: "load" }),
      resetPage.click('form:has(input[name="mpu_action"][value="reset_grimoire_progress"]) button[type="submit"]'),
    ]);
    await resetPage.context().close();

    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));
    return { qualRescueImmediate: true, qualVictoryAndSpell: true, eliteLogPagination: true, b10ReplicaRescueAndVictory: true, zeroNarrateCalls: true, frontendEliteTab: true, adminEliteCardAndMini: true, eliteLlmAvoidFixed: true, eliteLlmRescued: true, eliteLlmMalformedFallback: true };
  }

  for (const scriptDebug of [false, true]) {
    const loading = scriptDebug ? "debug" : "bundle";
    const options = { scriptDebug, integrity: "block" };
    scenario(`grimoire-${loading}-handoff`, "browser + wp (real SSE)", handoff, options);
    scenario(`grimoire-${loading}-manual-story`, "browser + wp", manualStory, options);
    scenario(`grimoire-${loading}-hourglass`, "browser + wp", hourglass, options);
    scenario(`grimoire-${loading}-quiet`, "browser + wp (real REST/provider capture)", quiet, options);
    scenario(`grimoire-${loading}-opening`, "browser + wp (real REST/provider capture)", dynamicOpening, options);
    scenario(`grimoire-${loading}-transitions`, "browser + wp", transitions, options);
    scenario(`grimoire-${loading}-spa`, "browser + wp (single article)", spaNavigation, options);
    scenario(`grimoire-${loading}-pulse`, "browser + wp (REST + replayed SlimStat reports)", pulse, options);
    scenario(`grimoire-${loading}-dungeon`, "browser + wp", dungeon, { ...options, ghost: "FrierenAndAsuna" });
    scenario(`grimoire-${loading}-dungeon-llm`, "browser + wp (real REST/provider capture)", dungeonLlm, options);
    scenario(`grimoire-${loading}-dungeon-admin`, "browser + wp (official save & cur_page=10)", dungeonAdmin, options);
    scenario(`grimoire-${loading}-dungeon-elite`, "browser + wp (Phase 6A/6B/6C elites & LLM narration)", dungeonElite, options);
  }
}

module.exports = { registerGrimoireScenarios };
