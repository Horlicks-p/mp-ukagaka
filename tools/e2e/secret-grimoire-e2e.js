/** Phase 1 desktop acceptance cases against both script loading modes. */
function registerGrimoireScenarios({ scenario, assert, useTransport }) {
  async function fixture(h) {
    h.fake.reset();
    const page = await h.awakePage();
    await h.quietAutoTalk(page);
    h.fake.reset();
    return page;
  }

  async function menuButton(page, key) {
    const name = await page.evaluate((key) => mpuL10n.secretMenu[key], key);
    return page.locator("#ukagaka_menu").getByRole("button", { name, exact: true });
  }

  async function secret(page) {
    await page.keyboard.type("/frieren");
    await page.locator("#ukagaka_msgbox.menu-mode").waitFor({ state: "visible" });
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
      await h.click(page, stop);
      await storyButton.waitFor({ state: "visible" });
    }
    await page.keyboard.press("Escape");
    await (await menuButton(page, "close")).click();
    assert(!(await page.locator("#ukagaka_menu").isVisible()), "Home close button left the grimoire open");
    await page.reload();
    await page.locator("#mpu_secret_menu_toggle").waitFor({ state: "visible" });
    assert(await page.evaluate(() => mpuTypewriterSpeed === 0 && document.getElementById("mp_ukagaka").dataset.mpuDialogTheme === "forest"),
      "Reload lost the visitor's theme or immediate speed");
    assert(page.unhandledErrors.length === 0, page.unhandledErrors.join("; "));
    return { story: story.title, steps: story.text.length, samePage: true, preferencesRestored: true };
  }

  for (const scriptDebug of [false, true]) {
    const loading = scriptDebug ? "debug" : "bundle";
    const options = { scriptDebug, integrity: "block" };
    scenario(`grimoire-${loading}-handoff`, "browser + wp (real SSE)", handoff, options);
    scenario(`grimoire-${loading}-manual-story`, "browser + wp", manualStory, options);
  }
}

module.exports = { registerGrimoireScenarios };
