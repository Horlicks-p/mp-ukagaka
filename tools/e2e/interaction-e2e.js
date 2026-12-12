/**
 * Interaction handoff flow tests (plan: Interaction_Reliability, phase 1).
 *
 * Boots a disposable Playground with this checkout mounted, points the plugin
 * at a scripted fake Ollama, and drives the real frontend bundle in Edge.
 * Nothing here reaches a paid model or a real database.
 *
 * Layers (reported per scenario, never merged):
 *   browser - real bundle + DOM + Playground REST, provider is the fake
 *   wp      - REST called directly; asserts on what the fake provider received
 *
 * The CLI's PHP build ships cURL, so chat runs over real server-side SSE (PHP
 * cURL -> fake NDJSON). Frontend-only SSE edge cases that the fake cannot
 * produce (error events, JSON fallback, watchdog) replay the endpoint instead.
 *
 * Usage: npm --prefix tools/node run test:interaction [-- --only=<name>[,<name>...]] [-- --headed]
 */
const { chromium } = require("../node/node_modules/playwright");
const fs = require("node:fs");
const path = require("node:path");
const { startPlayground, root } = require("./lib/playground");
const { startFakeOllama } = require("./lib/fake-ollama");
const { createStoryFixture, registerStoryScenarios, STORY_CONTROL_PHP } = require("./story-talk-e2e");
const { registerGrimoireScenarios } = require("./secret-grimoire-e2e");
const { startVisibilityBrowser } = require("./lib/visibility-browser");

const args = process.argv.slice(2);
const only = (args.find((a) => a.startsWith("--only=")) || "").slice(7);
const exclude = (args.find((a) => a.startsWith("--exclude=")) || "").slice(10);
const headed = args.includes("--headed");
const verbose = args.includes("--verbose");
const port = Number((args.find((a) => a.startsWith("--port=")) || "").slice(7)) || 9431;

const AUTO_TALK_INTERVAL_S = 3;
const outputDir = path.join(__dirname, "output");

// Site-local target hours. Frieren sleeps from 22/23 to 07, oversleeps to 09
// and may nap 12:30-13:30, so awake tests sit at 18:00 and sleep tests at 03:00.
const AWAKE_HOUR = 18;
const ASLEEP_HOUR = 3;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function firstLine(text) {
  return String(text || "").split("\n")[0];
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Etc/GMT zone whose local hour is `targetHour` right now (POSIX sign is inverted). */
function zoneForLocalHour(targetHour) {
  let offset = targetHour - new Date().getUTCHours();
  if (offset > 14) offset -= 24;
  if (offset < -12) offset += 24;
  if (offset === 0) return "UTC";
  return `Etc/GMT${offset > 0 ? "-" : "+"}${Math.abs(offset)}`;
}

// Ghost overrides for sites that must not run as Frieren. Asuna is a
// placeholder ghost with no wake animation and no ghost-specific manager, which
// is exactly the generic branch the Frieren site cannot reach.
const GHOST_SETUP = {
  Frieren: "",
  Asuna: `$o['current_personality'] = 'Asuna';
$o['ukagakas']['default_1'] = array_merge($o['ukagakas']['default_1'], array(
  'name' => 'アスナ',
  'shell' => plugins_url('mp-ukagaka/ghost/Asuna/shell/'),
  'dialog_filename' => 'Frieren',
));`,
  // Frieren stays the admin's character; Asuna is a second one visitors can switch to.
  FrierenAndAsuna: `$o['ukagakas']['asuna_e2e'] = array_merge($o['ukagakas']['default_1'], array(
  'name' => 'アスナ',
  'shell' => plugins_url('mp-ukagaka/ghost/Asuna/shell/'),
  'dialog_filename' => 'Asuna',
  'show' => true,
));`,
};

// Scenarios are grouped by site profile; each profile boots its own disposable
// site. "block" turns checksum enforcement on, so a history that drifted from the
// server's copy makes the next chat turn fail instead of only logging.
// ai: "off" keeps a fresh install's defaults (no LLM, built-in dialogue only).
function siteProfile(s) {
  return {
    ghost: s.ghost || "Frieren",
    integrity: s.integrity || "audit",
    ai: s.ai || "fake",
    dialogFixture: s.dialogFixture || "",
    storyFixture: s.storyFixture === true,
    scriptDebug: s.scriptDebug === true,
  };
}

function profileKey(profile) {
  return `${profile.ghost}, checksum ${profile.integrity}`
    + (profile.ai === "off" ? ", no AI" : "")
    + (profile.dialogFixture ? `, ${profile.dialogFixture} dialogue fixture` : "")
    + (profile.storyFixture ? ", stories" : "")
    + (profile.scriptDebug ? ", SCRIPT_DEBUG" : "");
}

function blueprintFor(fakeUrl, { ghost, integrity, ai, dialogFixture, scriptDebug, storyFixture }) {
  const aiSettings = ai === "off" ? "" : `$o = array_merge($o, array(
  'ai_enabled' => true,
  'llm_provider' => 'ollama',
  'ollama_endpoint' => '${fakeUrl}',
  'llm_ollama_endpoint' => '${fakeUrl}',
  'ollama_model' => 'fake:latest',
  'llm_ollama_model' => 'fake:latest',
  'llm_replace_dialogue' => true,
  'auto_talk' => true,
  'auto_talk_interval' => ${AUTO_TALK_INTERVAL_S},
  'typewriter_speed' => 5,
  'ai_greet_first_visit' => false,
  'ai_probability' => 0,
  'enable_chat_mode' => true,
  'chat_integrity_mode' => '${integrity}',
));`;
  const php = `<?php
require '/wordpress/wp-load.php';
$o = get_option('mp_ukagaka');
if (!is_array($o) || empty($o)) { $o = mpu_default_opt(); }
${aiSettings}
${storyFixture ? "$o['ai_trigger_pages'] = '';" : ""}
${GHOST_SETUP[ghost]}
${dialogFixture ? `$o['external_file_format'] = '${dialogFixture}';
$o['default_msg'] = 1;` : ""}
update_option('mp_ukagaka', $o);
update_option('timezone_string', '${zoneForLocalHour(AWAKE_HOUR)}');
update_option('gmt_offset', '');
`;
  return {
    landingPage: "/",
    login: true,
    steps: [
      ...(scriptDebug ? [{ step: "defineWpConfigConsts", consts: { SCRIPT_DEBUG: true }, method: "rewrite-wp-config" }] : []),
      ...(storyFixture ? [
        { step: "mkdir", path: "/wordpress/wp-content/mu-plugins" },
        { step: "writeFile", path: "/wordpress/wp-content/mu-plugins/mpu-story-e2e.php", data: STORY_CONTROL_PHP },
      ] : []),
      { step: "activatePlugin", pluginPath: "mp-ukagaka/mp-ukagaka.php" },
      { step: "runPHP", code: php },
    ],
  };
}

// ---------------------------------------------------------------------------
// In-page instrumentation. Installed before the bundle runs; it only wraps
// globals after they exist, so it never changes behaviour on its own.
// ---------------------------------------------------------------------------
const PAGE_PROBE = () => {
  const probe = {
    autoTalkSets: [],   // { at, id } for every non-null timer handed to mpuSetAutoTalkTimer
    autoTalkLeaks: 0,   // a new timer stored while the previous one was never cleared/fired
    nextmsgCalls: [],   // { at, trigger }
    typewriter: [],     // { at, text }
    requests: [],       // { at, url, status }
    msgChanges: [],     // { at, text } every text change of #ukagaka_msg, including direct .html() writes
    blocking: [],       // { at, value } every effective owner-set synchronization
    emoji: [],
  };
  window.__mpuProbe = probe;

  const origFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : input.url;
    const entry = { at: Date.now(), url, method: (init && init.method) || "GET", status: null };
    probe.requests.push(entry);
    return origFetch(input, init).then((res) => { entry.status = res.status; return res; },
      (err) => { entry.status = "error:" + (err && err.name); throw err; });
  };

  function wrapWhenReady() {
    if (typeof window.mpuSetAutoTalkTimer !== "function" || typeof window.mpu_nextmsg !== "function"
      || typeof window.mpuSyncMessageBlocking !== "function") {
      return false;
    }
    const origSet = window.mpuSetAutoTalkTimer;
    let live = null;
    window.mpuSetAutoTalkTimer = function (timer) {
      if (timer !== null && timer !== undefined) {
        if (live !== null) probe.autoTalkLeaks += 1;
        live = timer;
        probe.autoTalkSets.push({ at: Date.now(), id: timer });
      } else {
        live = null;
      }
      return origSet.apply(this, arguments);
    };
    const origNext = window.mpu_nextmsg;
    window.mpu_nextmsg = function (trigger) {
      probe.nextmsgCalls.push({ at: Date.now(), trigger: trigger === undefined ? "" : trigger });
      return origNext.apply(this, arguments);
    };
    const origBlockingSync = window.mpuSyncMessageBlocking;
    window.mpuSyncMessageBlocking = function () {
      const result = origBlockingSync.apply(this, arguments);
      probe.blocking.push({ at: Date.now(), value: window.mpuGetState().llm.messageBlocking });
      return result;
    };
    const origType = window.mpu_typewriter;
    window.mpu_typewriter = function (text, target, speed, options) {
      const entry = { at: Date.now(), text: String(text), completeAt: null };
      probe.typewriter.push(entry);
      if (options && typeof options.onComplete === "function") {
        const complete = options.onComplete;
        options = { ...options, onComplete() { entry.completeAt = Date.now(); return complete.apply(this, arguments); } };
      }
      return origType.call(this, text, target, speed, options);
    };
    const origEmoji = window.mpuDisplayDialogueEmoji;
    window.mpuDisplayDialogueEmoji = function (emoji) {
      probe.emoji.push({ at: Date.now(), emoji });
      return origEmoji.apply(this, arguments);
    };
    return true;
  }
  document.addEventListener("DOMContentLoaded", () => {
    const box = document.getElementById("ukagaka_msg");
    if (!box) return;
    let last = null;
    new MutationObserver(() => {
      const text = box.textContent;
      if (text !== last) {
        last = text;
        probe.msgChanges.push({ at: Date.now(), text });
      }
    }).observe(box, { childList: true, subtree: true, characterData: true });
  });
  if (!wrapWhenReady()) {
    document.addEventListener("DOMContentLoaded", function retry() {
      if (!wrapWhenReady()) setTimeout(retry, 0);
    });
  }
  // Keep the visitor "active" so the 60 s idle rule never skips a tick mid-test.
  setInterval(() => {
    if (typeof window.mpuSetLastUserActionTime === "function") window.mpuSetLastUserActionTime(Date.now());
  }, 2000);
};

// ---------------------------------------------------------------------------
// Harness helpers
// ---------------------------------------------------------------------------
class Harness {
  constructor(site, fake, browser) {
    this.site = site;
    this.fake = fake;
    this.browser = browser;
  }

  async newPage() {
    const context = this.nativeVisibilityContext || await this.browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript(PAGE_PROBE);
    if (this.storyFixture) await context.addInitScript(() => {
      // Current themes render three dock controls. Legacy/custom themes may
      // also provide show_msg and mpu_extend, whose handlers are still supported.
      document.addEventListener("DOMContentLoaded", () => {
        const controls = document.createElement("div");
        controls.style.cssText = "position:fixed;top:100px;left:10px;z-index:9999999;background:white";
        controls.dataset.storyFixture = "legacy-controls";
        for (const id of ["show_msg", "mpu_extend"]) if (!document.getElementById(id)) {
          const button = document.createElement("button"); button.type = "button"; button.id = id;
          button.textContent = id; button.style.cssText = "min-width:80px;min-height:32px"; controls.append(button);
        }
        document.body.append(controls);
      });
    });
    const page = await context.newPage();
    if (this.nativeVisibilityContext) await page.bringToFront();
    page.setDefaultTimeout(60000);
    this.currentPage = page;
    const consoleErrors = [];
    page.unhandledErrors = [];
    page.on("pageerror", (err) => { consoleErrors.push(String(err)); page.unhandledErrors.push(String(err)); });
    page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
    page.consoleErrors = consoleErrors;
    page.httpErrors = [];
    page.on("response", async (response) => {
      if (!/\/wp-json\/mp-ukagaka\/|admin-ajax\.php/.test(response.url())) return;
      try {
        const body = await response.text();
        if (/^\s*(?:<br|<b>|<html|<!DOCTYPE)/i.test(body)) page.httpErrors.push({ url: response.url(), status: response.status(), body: body.slice(0, 5000) });
      } catch (_) { /* A cancelled response has no body. */ }
    });
    return page;
  }

  async open(page) {
    await page.goto(this.site.url + "/", { waitUntil: "load", timeout: 120000 });
    await page.waitForFunction(() => window.__mpuProbe && typeof window.mpuGetState === "function"
      && window.mpuGetState().flags.settingsLoaded === true, null, { timeout: 60000 });
    await page.evaluate(() => (typeof window.mpuWaitForVisualReady === "function" ? window.mpuWaitForVisualReady() : null));
  }

  /** Switch the site clock by timezone so the server decides sleep vs awake. */
  async setSiteHour(page, hour) {
    const zone = zoneForLocalHour(hour);
    const result = await page.evaluate(async (tz) => {
      const base = window.mpuRestUrl.replace(/mp-ukagaka\/v1\/?$/, "");
      const res = await fetch(base + "wp/v2/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-WP-Nonce": window.mpuPreSettings.rest_nonce },
        body: JSON.stringify({ timezone: tz }),
      });
      return { status: res.status, body: await res.json() };
    }, zone);
    assert(result.status === 200 && result.body.timezone === zone,
      `could not set site timezone to ${zone}: ${JSON.stringify(result).slice(0, 300)}`);
  }

  async captureFailure(name, error) {
    const page = this.currentPage;
    if (!page || page.isClosed()) return null;
    fs.mkdirSync(outputDir, { recursive: true });
    const base = path.join(outputDir, name);
    try {
      await page.screenshot({ path: base + ".png" });
      const snapshot = {
        error: error ? String(error.stack || error.message) : null,
        state: await this.state(page),
        probe: await this.probe(page),
        consoleErrors: page.consoleErrors,
        httpErrors: page.httpErrors,
      };
      fs.writeFileSync(base + ".json", JSON.stringify(snapshot, null, 2));
    } catch (error) {
      return `capture failed: ${firstLine(error.message)}`;
    }
    return path.relative(root, base) + ".{png,json}";
  }

  async state(page) {
    return page.evaluate(() => {
      const s = window.mpuGetState();
      return {
        autoTalkEnabled: s.autoTalk.enabled,
        autoTalkTimer: s.autoTalk.timer,
        messageBlocking: s.llm.messageBlocking,
        messageBlockOwners: Array.isArray(s.llm.messageBlockOwners) ? s.llm.messageBlockOwners.slice() : [],
        ollamaRequesting: s.llm.ollamaRequesting,
        chatMode: window.mpuChatModeActive === true,
        chatRequesting: window.mpuChatRequesting === true,
        unawokenSleep: typeof window.mpu_isUnawokenSleepMode === "function" && window.mpu_isUnawokenSleepMode(),
        msg: (document.getElementById("ukagaka_msg") || {}).textContent || "",
        inputDisabled: !!(document.getElementById("mpu_user_input") || {}).disabled,
        history: (window.mpuChatHistory || []).map((h) => ({ role: h.role, type: h.type || "", content: h.content, at: h.timestamp })),
      };
    });
  }

  async probe(page) {
    return page.evaluate(() => JSON.parse(JSON.stringify(window.__mpuProbe)));
  }

  async typewriterIdle(page, timeout = 30000) {
    await page.waitForFunction(() => window.mpuGetState().typewriter.timer === null, null, { timeout });
  }
}

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------
const scenarios = [];
function scenario(name, layer, fn, options = {}) {
  scenarios.push({ name, layer, fn, ...options });
}

scenario("awake-autotalk-single-chain", "browser", async (h) => {
  h.fake.reset();
  const page = await h.newPage();
  await h.setSiteHourVia(page, AWAKE_HOUR);
  await h.open(page);
  const s0 = await h.state(page);
  assert(!s0.unawokenSleep, "precondition: site must be awake");
  assert(s0.autoTalkEnabled, "precondition: auto talk enabled");

  // Watch six intervals (slack for slower machines). One chain means ticks are spaced by at least the
  // interval and no timer is ever overwritten while still pending.
  const t0 = Date.now();
  await sleep(AUTO_TALK_INTERVAL_S * 1000 * 6);
  const p = await h.probe(page);
  const autos = p.nextmsgCalls.filter((c) => c.trigger === "auto" && c.at >= t0);
  assert(autos.length >= 2, `expected auto talk to tick, got ${autos.length}`);
  for (let i = 1; i < autos.length; i++) {
    const gap = autos[i].at - autos[i - 1].at;
    assert(gap >= AUTO_TALK_INTERVAL_S * 1000 * 0.9, `auto ticks ${gap} ms apart: more than one chain`);
  }
  assert(p.autoTalkLeaks === 0, `${p.autoTalkLeaks} auto-talk timer(s) overwritten while pending`);
  const llmCalls = h.fake.chatRequests().length;
  assert(llmCalls >= autos.length - 1, `auto ticks did not reach the provider (${llmCalls} calls)`);
  return { autoTicks: autos.length, providerCalls: llmCalls };
});

scenario("sleep-ok-wake-resumes-autotalk", "browser", async (h) => {
  h.fake.reset();
  const page = await h.newPage();
  await h.setSiteHourVia(page, ASLEEP_HOUR);
  await h.open(page);
  const s0 = await h.state(page);
  assert(s0.unawokenSleep, "precondition: site must be asleep and not yet woken");

  // Asleep: ticks must not reach the model, and no timer chain may run.
  const callsBeforeWait = h.fake.chatRequests().length;
  await sleep(AUTO_TALK_INTERVAL_S * 1000 * 2);
  const asleepCalls = h.fake.chatRequests().length - callsBeforeWait;
  assert(asleepCalls === 0, `${asleepCalls} provider call(s) while asleep`);
  const pAsleep = await h.probe(page);
  assert(pAsleep.nextmsgCalls.filter((c) => c.trigger === "auto").length === 0, "auto talk ran while asleep");

  h.fake.queueReply("……起きた。WAKE_LINE_MARKER");
  const tClick = Date.now();
  await page.click("#mpu_ok_btn");
  await page.waitForFunction(() => (window.mpuChatHistory || []).some((m) => m.type === "wake_reaction"), null, { timeout: 90000 });
  await h.typewriterIdle(page);
  const s1 = await h.state(page);
  assert(s1.msg.includes("WAKE_LINE_MARKER"), `wake reaction not fully on screen: "${s1.msg}"`);
  const wake = s1.history.filter((m) => m.type === "wake_reaction");
  assert(wake.length === 1, `wake reaction stored ${wake.length} times`);
  const shown = (await h.probe(page)).typewriter.filter((t) => t.at >= tClick);
  assert(shown.some((t) => t.text.includes(wake[0].content.slice(0, 8))), "wake reaction was never typed out");
  assert(!s1.unawokenSleep, "still reported as unawoken after the wake reaction");
  assert(s1.autoTalkTimer !== null, "auto talk was not resumed after the wake reaction");

  // The wake line must stay until the resumed chain's first tick, which then
  // runs as a single chain.
  const tResume = Date.now();
  const wakeShownAt = shown.find((t) => t.text.includes("WAKE_LINE_MARKER")).at;
  await sleep(AUTO_TALK_INTERVAL_S * 1000 * 4);
  const p = await h.probe(page);
  const autos = p.nextmsgCalls.filter((c) => c.trigger === "auto" && c.at >= tResume);
  assert(autos.length >= 1, "auto talk never ticked after waking");
  for (let i = 1; i < autos.length; i++) {
    assert(autos[i].at - autos[i - 1].at >= AUTO_TALK_INTERVAL_S * 1000 * 0.9, "more than one auto-talk chain after waking");
  }
  assert(p.autoTalkLeaks === 0, `${p.autoTalkLeaks} auto-talk timer(s) overwritten while pending`);
  const replacedAt = p.typewriter.find((t) => t.at > wakeShownAt && !t.text.includes("WAKE_LINE_MARKER"));
  assert(!replacedAt || replacedAt.at - wakeShownAt >= AUTO_TALK_INTERVAL_S * 1000 * 0.9,
    `wake reaction replaced after ${replacedAt && replacedAt.at - wakeShownAt} ms`);
  const wakeRequest = p.requests.filter((r) => r.url.includes("wake-ghost"));
  assert(wakeRequest.length === 1, `wake-ghost requested ${wakeRequest.length} times`);
  return { providerCallsWhileAsleep: asleepCalls, autoTicksAfterWake: autos.length, wakeReaction: wake[0].content };
});

Harness.prototype.setSiteHourVia = async function (page, hour) {
  // Settings are written through the REST API, which needs a page with a nonce.
  await page.goto(this.site.url + "/", { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.waitForFunction(() => window.mpuPreSettings && window.mpuPreSettings.rest_nonce, null, { timeout: 60000 });
  await this.setSiteHour(page, hour);
};

/** Click like a user; the dock and OK/cancel anchors are zero-sized around their image. */
Harness.prototype.click = async function (page, selector) {
  const target = page.locator(`${selector} img`);
  if (await target.count()) {
    await target.first().click();
  } else {
    await page.locator(selector).click();
  }
};

Harness.prototype.awakePage = async function () {
  const page = await this.newPage();
  await this.setSiteHourVia(page, AWAKE_HOUR);
  await this.open(page);
  assert(!(await this.state(page)).unawokenSleep, "precondition: site must be awake");
  // The startup line is requested ~2 s after load and is not gated by auto talk;
  // hand the page over only after it has finished, so it cannot land mid-scenario.
  await page.waitForFunction(() => window.__mpuProbe.nextmsgCalls.some((c) => c.trigger === "startup")
    && window.mpuGetState().llm.ollamaRequesting === false, null, { timeout: 30000 });
  await this.typewriterIdle(page);
  return page;
};

/**
 * Stop auto talk for scenarios about chat or gifts, so no auto tick can draw a
 * scripted reply meant for the chat request.
 */
Harness.prototype.quietAutoTalk = async function (page) {
  await page.evaluate(() => { window.mpuSetAutoTalkEnabled(false); window.stopAutoTalk(); });
  await page.waitForFunction(() => window.mpuGetState().llm.ollamaRequesting === false, null, { timeout: 30000 });
  await this.typewriterIdle(page);
};

Harness.prototype.enterChat = async function (page) {
  assert(await page.evaluate(() => window.mpuIsChatModeEnabled()), "precondition: chat mode must be enabled in settings");
  await this.click(page, "#mpu_chat_toggle");
  await page.waitForFunction(() => window.mpuChatModeActive === true
    && jQuery("#mpu_user_input").is(":visible"), null, { timeout: 30000 });
  await this.typewriterIdle(page);
  // The chat box must end up visible, not merely have been shown mid-fade.
  await page.waitForFunction(() => {
    const $box = jQuery("#ukagaka_msgbox");
    return $box.is(":visible") && !$box.is(":animated");
  }, null, { timeout: 5000 }).catch(() => {
    throw new Error("chat opened but the message box is hidden");
  });
};

Harness.prototype.exitChat = async function (page) {
  await this.click(page, "#mpu_cancel_btn");
  await page.waitForFunction(() => window.mpuChatModeActive === false, null, { timeout: 10000 });
};

Harness.prototype.send = async function (page, text) {
  await page.fill("#mpu_user_input", text);
  await page.press("#mpu_user_input", "Enter");
};

Harness.prototype.waitChatIdle = async function (page, timeout = 90000) {
  await page.waitForFunction(() => window.mpuChatRequesting === false, null, { timeout });
  await this.typewriterIdle(page);
};

function countAssistant(history, marker) {
  return history.filter((m) => m.role === "assistant" && String(m.content).includes(marker)).length;
}

function typedAfter(probe, at, marker) {
  return probe.typewriter.filter((t) => t.at >= at && t.text.includes(marker));
}

/** Any moment after `at` where the message box showed `marker`, however it got there. */
function shownAfter(probe, at, marker) {
  return typedAfter(probe, at, marker).length > 0
    || probe.msgChanges.some((c) => c.at >= at && c.text.includes(marker));
}

// --- chat handoff -----------------------------------------------------------

scenario("chat-entered-while-autotalk-waiting", "browser", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await page.waitForFunction(() => window.mpuGetState().autoTalk.timer !== null, null, { timeout: 30000 });
  await h.enterChat(page);
  const tEnter = Date.now();
  const callsAtEnter = h.fake.chatRequests().length;

  await sleep(AUTO_TALK_INTERVAL_S * 1000 * 3);
  let p = await h.probe(page);
  const autosInChat = p.nextmsgCalls.filter((c) => c.trigger === "auto" && c.at >= tEnter);
  assert(autosInChat.length === 0, `${autosInChat.length} auto tick(s) ran during chat`);
  assert(h.fake.chatRequests().length === callsAtEnter, "provider was called during an idle chat");
  const s = await h.state(page);
  assert(s.autoTalkTimer === null, "an auto-talk timer is pending during chat");

  await h.exitChat(page);
  const tExit = Date.now();
  await sleep(5000 + AUTO_TALK_INTERVAL_S * 1000 * 3);
  p = await h.probe(page);
  const autos = p.nextmsgCalls.filter((c) => c.trigger === "auto" && c.at >= tExit);
  assert(autos.length >= 1, "auto talk did not resume after leaving chat");
  assert(autos[0].at - tExit >= 5000, `auto talk resumed ${autos[0].at - tExit} ms after leaving (expected >= 5000)`);
  for (let i = 1; i < autos.length; i++) {
    assert(autos[i].at - autos[i - 1].at >= AUTO_TALK_INTERVAL_S * 1000 * 0.9, "more than one auto-talk chain after chat");
  }
  assert(p.autoTalkLeaks === 0, `${p.autoTalkLeaks} auto-talk timer(s) overwritten while pending`);
  return { autoTicksAfterExit: autos.length, firstTickAfterExitMs: autos[0].at - tExit };
});

scenario("chat-entered-while-autotalk-llm-in-flight", "browser", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  h.fake.setDelay(6000);
  h.fake.setReplyFor(() => "AUTO_LINE_LATE");
  // Wait for an auto tick to be waiting on the provider, then open chat.
  await page.waitForFunction(() => window.mpuGetState().llm.ollamaRequesting === true, null, { timeout: 30000 });
  const tEnter = Date.now();
  await h.enterChat(page);
  await page.waitForFunction(() => window.mpuGetState().llm.ollamaRequesting === false, null, { timeout: 30000 });
  await sleep(1500);
  await h.typewriterIdle(page);
  const s = await h.state(page);
  const p = await h.probe(page);
  assert(h.fake.chatRequests().some((r) => r.reply === "AUTO_LINE_LATE"), "the auto-talk request never got its reply; nothing was tested");
  assert(!shownAfter(p, tEnter, "AUTO_LINE_LATE"), "an auto-talk reply requested before chat was shown in the chat box");
  // Rule (phase 2): a late reply is not shown but is still recorded, as the
  // character did say it and the chat context needs it.
  const stored = s.history.filter((m) => m.role === "assistant" && String(m.content).includes("AUTO_LINE_LATE"));
  assert(stored.length === 1 && stored[0].type === "auto_talk",
    `late auto-talk reply stored as ${JSON.stringify(stored.map((m) => m.type))}, expected one auto_talk`);
  assert(s.chatMode, "chat mode was left");

  // The request must also be released, or every later auto tick is skipped as "busy".
  h.fake.setDelay(0);
  h.fake.setReplyFor((n) => `AFTER_CHAT_${n}`);
  await h.exitChat(page);
  const tExit = Date.now();
  await sleep(5000 + AUTO_TALK_INTERVAL_S * 1000 * 3);
  const resumed = h.fake.chatRequests().filter((r) => r.at >= tExit && String(r.reply).startsWith("AFTER_CHAT_"));
  assert(resumed.length >= 1, "auto talk never reached the provider after leaving chat (request flag left set?)");
  return { msg: s.msg, providerCallsAfterExit: resumed.length };
});

scenario("chat-entered-while-first-visit-greeting-is-in-flight", "browser (greet response replayed)", async (h) => {
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  const marker = "LATE_FIRST_VISIT_GREETING";
  const greetUrl = /\/chat\/greet\/?(?:\?|$)/;
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route(greetUrl, async (route) => {
    await held;
    await route.fulfill({ json: { msg: marker } });
  });

  try {
    await Promise.all([
      page.waitForRequest(greetUrl, { timeout: 10000 }),
      page.evaluate(() => { window.__mpuGreetingResult = mpu_greet_first_visitor({ auto_talk: false }); }),
    ]);
    await h.enterChat(page);
    await h.typewriterIdle(page);
    const welcome = (await h.state(page)).msg;
    const tReply = Date.now();
    release();
    assert(await page.evaluate(() => window.__mpuGreetingResult) === false, "skipped greeting must leave the first-visit cookie eligible for retry");
    const s = await h.state(page);
    assert(s.chatMode && s.msg === welcome, "the late greeting changed the active chat bubble");
    assert(!shownAfter(await h.probe(page), tReply, marker), "the late greeting entered the typewriter");
    const stored = s.history.filter((m) => m.role === "assistant" && m.type === "greet" && m.content === marker);
    assert(stored.length === 1, "the returned greeting must be stored once for checksum alignment");
    return { msg: s.msg, savedGreetings: stored.length };
  } finally {
    release();
  }
});

// Both transports run against the real server: SSE streams through PHP cURL
// from the fake's NDJSON; JSON is forced by turning streaming off in the page.
async function useTransport(page, transport) {
  await page.evaluate((t) => { window.mpuPreSettings.streaming_enabled = t === "sse"; }, transport);
}

scenario("chat-close-twice-within-exit-delay", "browser", async (h) => {
  // Leaving chat blocks messages for 5 s, then says one line and resumes auto
  // talk. Closing, reopening and closing again inside that window must behave
  // like the last close only: one exit line, blocking held 5 s from that close.
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  const monologues = async () => (await h.state(page)).history.filter((m) => m.content === "（独り言）").length;
  const before = await monologues();

  await h.enterChat(page);
  await h.exitChat(page);
  const tFirstExit = Date.now();
  await h.enterChat(page);
  await h.exitChat(page);
  const tLastExit = Date.now();
  assert(tLastExit - tFirstExit < 4500, `reopen took ${tLastExit - tFirstExit} ms; the overlap was not exercised`);

  await sleep(5000 + 3000);
  const p = await h.probe(page);
  const added = (await monologues()) - before;
  const released = p.blocking.find((b) => b.at >= tLastExit && b.value === false);
  const detail = {
    exitLinesAdded: added,
    releasedMsAfterLastClose: released ? released.at - tLastExit : null,
  };
  assert(added === 1, `${added} exit lines written for one final close: ${JSON.stringify(detail)}`);
  assert(released && released.at - tLastExit >= 4900,
    `message blocking released early after the last close: ${JSON.stringify(detail)}`);
  return detail;
});

scenario("chat-close-then-reopen-and-stay", "browser", async (h) => {
  // Close chat (blocks messages for 5 s), reopen within those 5 s and stay.
  // The exit block belongs to the closed chat; the reopened chat must not keep
  // it, or the OK button and gifts stay disabled for as long as chat is open.
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await h.enterChat(page);
  await h.exitChat(page);
  await h.enterChat(page);
  await sleep(5000 + 2000);
  const s = await h.state(page);
  assert(s.chatMode, "chat was left");
  assert(!s.messageBlocking, "message blocking from the earlier close is still held in the reopened chat");

  // And the reopened chat is usable through the OK button, not only Enter.
  h.fake.queueReply("REOPEN_OK_REPLY");
  await page.fill("#mpu_user_input", "sent with OK");
  await h.click(page, "#mpu_ok_btn");
  await h.waitChatIdle(page);
  const s2 = await h.state(page);
  assert(s2.msg.includes("REOPEN_OK_REPLY"), `OK did not send in the reopened chat: "${s2.msg}"`);
  return { msg: s2.msg };
});

scenario("rate-limit-block-survives-chat-close-reopen", "browser", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await page.evaluate(() => window.mpuAcquireMessageBlock("rate-limit-next-message"));
  await h.enterChat(page);
  await h.exitChat(page);
  await h.enterChat(page);

  const held = await h.state(page);
  assert(held.messageBlocking, "reopening chat released the rate-limit cooldown block");
  assert(held.messageBlockOwners.includes("rate-limit-next-message"), "rate-limit owner was lost");
  assert(!held.messageBlockOwners.includes("chat-exit"), "reopening chat did not release its own exit owner");

  await page.evaluate(() => window.mpuReleaseMessageBlock("rate-limit-next-message"));
  const released = await h.state(page);
  assert(!released.messageBlocking, "rate-limit cooldown release left message blocking stuck");
  return { heldOwners: held.messageBlockOwners, releasedOwners: released.messageBlockOwners };
});

scenario("rate-limit-release-preserves-chat-exit-block", "browser", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await page.evaluate(() => window.mpuAcquireMessageBlock("rate-limit-next-message"));
  await h.enterChat(page);
  await h.exitChat(page);
  await page.evaluate(() => window.mpuReleaseMessageBlock("rate-limit-next-message"));

  const held = await h.state(page);
  assert(held.messageBlocking, "rate-limit cooldown release cleared the chat-exit block");
  assert(held.messageBlockOwners.includes("chat-exit"), "chat-exit owner was lost");
  assert(!held.messageBlockOwners.includes("rate-limit-next-message"), "rate-limit owner was not released");

  await sleep(5000 + 1000);
  const released = await h.state(page);
  assert(!released.messageBlocking, "chat-exit block did not release after its delay");
  return { heldOwners: held.messageBlockOwners, releasedOwners: released.messageBlockOwners };
});

// A gift holds messageBlocking until its reaction has been typed. Leaving and
// re-entering chat must not lift a block the exit flow does not own.
async function startSlowGift(h, page, delayMs) {
  await h.quietAutoTalk(page);
  await h.enterChat(page);
  h.fake.setDelay(delayMs);
  h.fake.queueReply("SLOW_GIFT_REPLY");
  await page.click("#mpu_gift_picker_button");
  await page.click("#mpu_gift_picker .mpu-gift-picker-item");
  await page.waitForFunction(() => window.mpuFrierenManager.giveItemInProgress === true, null, { timeout: 10000 });
}

async function assertGiftFinishesOnce(h, page) {
  await page.waitForFunction(() => window.mpuFrierenManager.giveItemInProgress === false, null, { timeout: 90000 });
  const s = await h.state(page);
  assert(s.history.filter((m) => m.type === "give").length === 1, "gift reaction not stored exactly once");
  // The gift's own finish must lift the block it kept, or nothing ever will.
  assert(!s.messageBlocking, "message blocking still held after the gift finished");
}

scenario("gift-in-flight-close-reopen-keeps-block", "browser", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await startSlowGift(h, page, 9000);
  await h.exitChat(page);
  await h.enterChat(page);
  const s = await h.state(page);
  const giftRunning = await page.evaluate(() => window.mpuFrierenManager.giveItemInProgress);
  assert(giftRunning, "precondition: the gift must still be in flight");
  assert(s.messageBlocking, "reopening chat released the block held by the in-flight gift");
  await assertGiftFinishesOnce(h, page);
  return { blockingWhileGiftRan: s.messageBlocking };
});

scenario("gift-in-flight-close-and-stay-keeps-block", "browser", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await startSlowGift(h, page, 9000);
  await h.exitChat(page);
  const tExit = Date.now();
  await sleep(5000 + 1000);
  const giftRunning = await page.evaluate(() => window.mpuFrierenManager.giveItemInProgress);
  const s = await h.state(page);
  assert(giftRunning, `precondition: the gift must still be in flight ${Date.now() - tExit} ms after leaving`);
  assert(s.messageBlocking, "the exit timer released the block held by the in-flight gift");
  await assertGiftFinishesOnce(h, page);
  return { blockingWhileGiftRan: s.messageBlocking };
});

scenario("ok-ignored-during-interaction-dialog", "browser (flag set directly)", async (h) => {
  // Isolates the guard: the touch/decoration flag is set without messageBlocking,
  // which used to hide that the OK button read the flag from the wrong object.
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await page.evaluate(() => {
    window.mpuFrierenManager.decorationChatInProgress = true;
    window.mpuSetMessageBlocking(false);
  });
  const t = Date.now();
  await h.click(page, "#mpu_ok_btn");
  await sleep(1500);
  const p = await h.probe(page);
  const calls = p.nextmsgCalls.filter((c) => c.at >= t);
  await page.evaluate(() => { window.mpuFrierenManager.decorationChatInProgress = false; });
  assert(calls.length === 0, `OK advanced the dialogue during a touch/decoration dialog (${calls.length} call)`);
  return { nextmsgCalls: calls.length };
});

/**
 * Rule (phase 2): a reply that arrives after chat was closed or reopened is not
 * shown, but it is stored once, right after the user turn it answers. The server
 * already counted it in the checksum, so dropping it would break the next turn
 * under block mode.
 */
function assertLateReplyRecorded(s, userText, marker) {
  const at = s.history.findIndex((m) => m.role === "user" && m.content === userText);
  assert(at !== -1, "the user turn was lost");
  const stored = countAssistant(s.history, marker);
  assert(stored === 1, `late reply stored ${stored} times, expected once`);
  const next = s.history[at + 1];
  assert(next && next.role === "assistant" && String(next.content).includes(marker),
    `late reply is not right after its user turn: ${s.history.map((m) => `${m.role}:${m.type}`).join(" ")}`);
}

// Guards the guard: on the "block" site a tampered history must be rejected,
// otherwise the late-reply scenarios would pass without proving anything.
scenario("checksum-block-rejects-tampered-history", "browser + wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await h.enterChat(page);
  h.fake.queueReply("BEFORE_TAMPER");
  await h.send(page, "before tamper");
  await h.waitChatIdle(page);
  await page.evaluate(() => {
    const reply = window.mpuChatHistory.filter((m) => m.role === "assistant").pop();
    reply.content = "TAMPERED";
    mpu_saveChatHistory();
  });
  const mark = h.fake.chatRequests().length;
  h.fake.queueReply("AFTER_TAMPER");
  await h.send(page, "after tamper");
  await h.waitChatIdle(page);
  const s = await h.state(page);
  assert(h.fake.chatRequests().length === mark, "a tampered history still reached the provider; block mode is not active");
  assert(!s.msg.includes("AFTER_TAMPER"), "a tampered history still got a reply");
  return { msg: s.msg };
}, { integrity: "block" });

for (const transport of ["sse", "json"]) {
  scenario(`chat-close-keeps-late-reply-${transport}`, `browser + wp (${transport})`, async (h) => {
    h.fake.reset();
    const page = await h.awakePage();
    await h.quietAutoTalk(page);
    await useTransport(page, transport);
    await h.enterChat(page);
    // Longer than the 5 s exit line, so the reply lands after that line is in
    // history and only an insert-after-its-turn keeps the pair together.
    h.fake.setDelay(7000);
    h.fake.queueReply("CLOSED_REPLY");
    await h.send(page, "hello before closing");
    await page.waitForFunction(() => window.mpuChatRequesting === true, null, { timeout: 10000 });
    await h.exitChat(page);
    const tExit = Date.now();
    await page.waitForFunction(() => window.mpuChatRequesting === false, null, { timeout: 60000 });
    await sleep(500);
    const s = await h.state(page);
    const p = await h.probe(page);
    assert(h.fake.chatRequests().some((r) => r.reply === "CLOSED_REPLY"), "the provider never answered; nothing was tested");
    assert(!shownAfter(p, tExit, "CLOSED_REPLY"), "reply for a closed chat was shown");
    assert(!s.inputDisabled, "chat input stayed disabled");
    assertLateReplyRecorded(s, "hello before closing", "CLOSED_REPLY");
    const exitLine = s.history.find((m) => m.type === "auto_talk");
    const reply = s.history.find((m) => m.role === "assistant" && String(m.content).includes("CLOSED_REPLY"));
    assert(exitLine && exitLine.at < reply.at,
      "the exit line was not written before the late reply arrived; the ordering was not exercised");

    // Next turn: runs on a checksum "block" site, so it only succeeds if the
    // history still matches what the server stored.
    await h.enterChat(page);
    h.fake.queueReply("NEXT_TURN_REPLY");
    await h.send(page, "next turn");
    await h.waitChatIdle(page);
    assert((await h.state(page)).msg.includes("NEXT_TURN_REPLY"), "next turn was rejected or not shown (checksum drift?)");
    return { history: s.history.map((m) => `${m.role}:${m.type}`).join(" ") };
  }, { integrity: "block" });

  scenario(`chat-reopen-keeps-late-reply-off-screen-${transport}`, `browser + wp (${transport})`, async (h) => {
    h.fake.reset();
    const page = await h.awakePage();
    await h.quietAutoTalk(page);
    await useTransport(page, transport);
    await h.enterChat(page);
    h.fake.setDelay(5000);
    h.fake.queueReply("STALE_REPLY");
    await h.send(page, "hello before reopening");
    await page.waitForFunction(() => window.mpuChatRequesting === true, null, { timeout: 10000 });
    await h.exitChat(page);
    await h.enterChat(page);
    const tReopen = Date.now();
    await page.waitForFunction(() => window.mpuChatRequesting === false, null, { timeout: 60000 });
    await sleep(500);
    await h.typewriterIdle(page);
    const s = await h.state(page);
    const p = await h.probe(page);
    assert(h.fake.chatRequests().some((r) => r.reply === "STALE_REPLY"), "the provider never answered; nothing was tested");
    assert(!shownAfter(p, tReopen, "STALE_REPLY"), "reply from the previous chat session appeared in the reopened chat");
    assert(s.chatMode && !s.inputDisabled, "reopened chat is not usable after the stale reply");
    assertLateReplyRecorded(s, "hello before reopening", "STALE_REPLY");

    // The reopened chat keeps working and carries the late reply as context.
    h.fake.setDelay(0);
    h.fake.queueReply("FRESH_REPLY");
    const mark = h.fake.chatRequests().length;
    await h.send(page, "hello after reopening");
    await h.waitChatIdle(page);
    const s2 = await h.state(page);
    assert(s2.msg.includes("FRESH_REPLY"), `next turn was rejected or not shown (checksum drift?): "${s2.msg}"`);
    const sent = JSON.stringify(h.fake.chatRequests().slice(mark).map((r) => r.body && r.body.messages));
    assert(sent.includes("STALE_REPLY"), "the late reply was not sent as context on the next turn");
    return { msg: s2.msg };
  }, { integrity: "block" });
}

scenario("sse-server-provider-cut", "browser + wp (sse)", async (h) => {
  // The provider drops the connection after the first chunk. Exercises the PHP
  // cURL stream client and the SSE error path end to end.
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await useTransport(page, "sse");
  await h.enterChat(page);
  h.fake.queueReply("CUT_REPLY_FIRST_HALF_SECOND_HALF");
  h.fake.cutStreamAfter(1);
  await h.send(page, "cut me");
  await page.waitForFunction(() => window.mpuChatRequesting === false, null, { timeout: 90000 });
  await h.typewriterIdle(page);
  const s = await h.state(page);
  const streamState = await page.evaluate(() => jQuery("#ukagaka_msgbox").attr("data-mpu-stream-state") || "");
  assert(!s.inputDisabled, "chat input stayed disabled");
  const stored = s.history.filter((m) => m.role === "assistant" && String(m.content).includes("CUT_REPLY")).length;
  const users = s.history.filter((m) => m.role === "user" && m.content === "cut me").length;
  // Provider and transport diagnostics stay in the server log, never on screen.
  assert(!/curl|transfer closed/i.test(s.msg), `raw transport error shown to the visitor: "${s.msg}"`);
  assert(streamState === "error", `expected error state, got "${streamState}"`);
  assert(stored === 0 && users === 0, "a cut stream left the turn in history");
  return { streamState, msg: s.msg };
});


scenario("sse-provider-emitted-error", "browser + wp (sse)", async (h) => {
  // Gemini and Claude emit their own 'error' event (raw text) before returning
  // WP_Error. Ollama does the same when its tool-loop guard trips, which the fake
  // can provoke by asking for the same tool call every turn.
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await useTransport(page, "sse");
  await h.enterChat(page);
  h.fake.alwaysToolCall({ name: "e2e_loop_tool", arguments: { q: 1 } });
  const mark = h.fake.chatRequests().length;
  await h.send(page, "loop me");
  await page.waitForFunction(() => window.mpuChatRequesting === false, null, { timeout: 90000 });
  await h.typewriterIdle(page);
  const s = await h.state(page);
  const streamState = await page.evaluate(() => jQuery("#ukagaka_msgbox").attr("data-mpu-stream-state") || "");
  const turns = h.fake.chatRequests().length - mark;
  assert(turns >= 2, `the tool loop never repeated (${turns} provider call); the guard was not reached`);
  assert(!/e2e_loop_tool|ツール|tool call/i.test(s.msg), `provider's own error text shown to the visitor: "${s.msg}"`);
  assert(streamState === "error", `expected error state, got "${streamState}"`);
  assert(!s.inputDisabled, "chat input stayed disabled");
  return { msg: s.msg, providerTurns: turns };
});

// --- SSE terminal paths (frontend half; the stream endpoint is replayed) ------

function sseBody(frames) {
  return frames.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join("");
}

async function withStreamingChat(h, handler) {
  const page = await h.awakePage();
  await page.evaluate(() => { window.mpuPreSettings.streaming_enabled = true; });
  const calls = [];
  await page.route((url) => url.href.includes("chat/user-stream") || url.href.includes("chat%2Fuser-stream"), async (route) => {
    calls.push(Date.now());
    await handler(route, calls.length);
  });
  await h.enterChat(page);
  return { page, calls };
}

async function assertStreamCleanup(h, page, { marker, expectReply, userText }) {
  await page.waitForFunction(() => window.mpuChatRequesting === false, null, { timeout: 70000 });
  await h.typewriterIdle(page);
  const s = await h.state(page);
  assert(!s.inputDisabled, "chat input stayed disabled");
  const stored = countAssistant(s.history, marker);
  const users = s.history.filter((m) => m.role === "user" && m.content === userText).length;
  if (expectReply) {
    assert(stored === 1, `reply stored ${stored} times`);
    assert(s.msg.includes(marker), `reply not on screen: "${s.msg}"`);
    assert(users === 1, `user turn stored ${users} times`);
  } else {
    assert(stored === 0, "failed stream left an assistant turn in history");
    assert(users === 0, "failed stream left the user turn in history (not rolled back)");
  }
  const leftovers = await page.evaluate(() => ({
    placeholder: document.querySelectorAll('#ukagaka_msg[data-mpu-placeholder="system"]').length,
    streamState: jQuery("#ukagaka_msgbox").attr("data-mpu-stream-state") || "",
  }));
  assert(leftovers.placeholder === 0, "stream cleanup left the system placeholder marker on #ukagaka_msg");
  return { msg: s.msg, ...leftovers };
}

scenario("sse-complete", "browser (SSE replayed)", async (h) => {
  const { page, calls } = await withStreamingChat(h, (route) => route.fulfill({
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
    body: sseBody([["start", {}], ["delta", { text: "SSE_OK " }], ["delta", { text: "done." }], ["done", { msg: "SSE_OK done." }]]),
  }));
  await h.send(page, "sse hello");
  const out = await assertStreamCleanup(h, page, { marker: "SSE_OK", expectReply: true, userText: "sse hello" });
  assert(out.streamState === "", `stream state badge left as "${out.streamState}"`);
  assert(calls.length === 1, `stream requested ${calls.length} times`);
  return out;
});

scenario("sse-json-fallback", "browser (SSE replayed)", async (h) => {
  const { page } = await withStreamingChat(h, (route) => route.fulfill({
    status: 200,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ msg: "JSON_FALLBACK_REPLY" }),
  }));
  await h.send(page, "json hello");
  return assertStreamCleanup(h, page, { marker: "JSON_FALLBACK_REPLY", expectReply: true, userText: "json hello" });
});

scenario("sse-ends-without-done", "browser (SSE replayed)", async (h) => {
  const { page } = await withStreamingChat(h, (route) => route.fulfill({
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
    body: sseBody([["start", {}], ["delta", { text: "PARTIAL_TEXT" }]]),
  }));
  await h.send(page, "cut hello");
  const out = await assertStreamCleanup(h, page, { marker: "PARTIAL_TEXT", expectReply: false, userText: "cut hello" });
  assert(out.streamState === "error", `expected error state, got "${out.streamState}"`);
  return out;
});

scenario("sse-error-event", "browser (SSE replayed)", async (h) => {
  const { page } = await withStreamingChat(h, (route) => route.fulfill({
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
    body: sseBody([["start", {}], ["error", { message: "PROVIDER_FAILED_MSG" }]]),
  }));
  await h.send(page, "err hello");
  const out = await assertStreamCleanup(h, page, { marker: "PROVIDER_FAILED_MSG", expectReply: false, userText: "err hello" });
  assert(out.msg.includes("PROVIDER_FAILED_MSG"), `error message not shown: "${out.msg}"`);
  return out;
});

scenario("sse-transport-failure", "browser (SSE replayed)", async (h) => {
  const { page } = await withStreamingChat(h, (route) => route.abort("connectionreset"));
  await h.send(page, "net hello");
  const out = await assertStreamCleanup(h, page, { marker: "__none__", expectReply: false, userText: "net hello" });
  assert(out.streamState === "error", `expected error state, got "${out.streamState}"`);
  return out;
});

scenario("sse-watchdog-timeout", "browser (SSE replayed)", async (h) => {
  // Never answer: the 45 s watchdog must abort, roll back and release input.
  const { page } = await withStreamingChat(h, () => new Promise(() => {}));
  await h.send(page, "slow hello");
  const out = await assertStreamCleanup(h, page, { marker: "__none__", expectReply: false, userText: "slow hello" });
  assert(out.streamState === "timeout", `expected timeout state, got "${out.streamState}"`);
  return out;
});

async function assertNoStreamBadge(page, context) {
  const state = await page.evaluate(() => ({
    badge: document.querySelectorAll("#ukagaka_msgbox > .mpu-state-badge").length,
    attribute: document.querySelector("#ukagaka_msgbox").hasAttribute("data-mpu-stream-state"),
  }));
  assert(state.badge === 0 && !state.attribute, `${context}: stale stream badge ${JSON.stringify(state)}`);
}

// The OK button's label follows what it does, and a long name plate stops
// before the × and the stream state label on the same frame line.
scenario("dialog-ok-label-and-plate-room", "browser (SSE replayed)", async (h) => {
  const { page } = await withStreamingChat(h, (route) => route.fulfill({
    status: 200,
    contentType: "text/event-stream",
    body: sseBody([["error", { message: "PLATE_ROOM" }]]),
  }));
  const labels = await page.evaluate(() => mpuL10n.okButtonLabels);
  const okLabel = () => page.evaluate(() => {
    const b = document.getElementById("mpu_ok_btn");
    return { aria: b.getAttribute("aria-label"), title: b.getAttribute("title") };
  });
  const expectLabel = async (key, context) => {
    const l = await okLabel();
    assert(l.aria === labels[key] && l.title === labels[key], `${context}: OK label ${JSON.stringify(l)}, expected "${labels[key]}"`);
  };
  await expectLabel("send", "chat open");
  await page.click(".mpu-gift-picker-button");
  await expectLabel("gift", "picker open");
  await page.keyboard.press("Escape");
  await expectLabel("send", "picker closed");

  // A DIY-length name; the plate must stop 4px before whatever is to its right.
  await page.evaluate(() => {
    document.querySelector(".mpu-dialog-name").textContent = "フリーレン・ザ・グレート・マジシャン・オブ・ザ・ノース";
  });
  const gaps = () => page.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect() : null; };
    const plate = r(".mpu-dialog-name"), badge = r("#ukagaka_msgbox > .mpu-state-badge"), x = r("#mpu_cancel_btn");
    return {
      toX: Math.round(x.left - plate.right),
      toBadge: badge ? Math.round(badge.left - plate.right) : null,
      badgeToX: badge ? Math.round(x.left - badge.right) : null,
      badgeWidthVar: document.getElementById("ukagaka_msgbox").style.getPropertyValue("--mpu-internal-dialog-badge-width"),
    };
  });
  const idle = await gaps();
  assert(idle.toX >= 4, `name plate runs into the ×: ${JSON.stringify(idle)}`);
  await h.send(page, "plate room");
  await h.waitChatIdle(page);
  const busy = await gaps();
  assert(busy.toBadge !== null, "error badge never appeared");
  assert(busy.toBadge >= 4 && busy.badgeToX >= 0, `name plate or badge overlaps: ${JSON.stringify(busy)}`);
  await h.exitChat(page);
  const after = await gaps();
  assert(after.badgeWidthVar === "", `badge width left on the box after the badge was cleared: ${JSON.stringify(after)}`);
  await expectLabel("next", "chat closed");
  return { idle, busy };
});

scenario("sse-badge-chat-toggle", "browser (SSE replayed)", async (h) => {
  const { page } = await withStreamingChat(h, (route) => route.fulfill({
    status: 200,
    contentType: "text/event-stream",
    body: sseBody([["error", { message: "BADGE_ERROR" }]]),
  }));
  await h.send(page, "badge toggle");
  await h.waitChatIdle(page);
  assert(await page.locator(".mpu-state-badge").count() === 1, "error badge never appeared");
  await h.exitChat(page);
  await assertNoStreamBadge(page, "chat closed");
  await h.enterChat(page);
  await assertNoStreamBadge(page, "chat reopened");
});

scenario("sse-badge-new-input", "browser (SSE replayed)", async (h) => {
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  const { page, calls } = await withStreamingChat(h, async (route, count) => {
    if (count === 1) {
      return route.fulfill({ status: 200, contentType: "text/event-stream",
        body: sseBody([["error", { message: "BADGE_ERROR" }]]) });
    }
    await pending;
    return route.fulfill({ status: 200, contentType: "text/event-stream",
      body: sseBody([["start", {}], ["done", { msg: "BADGE_RETRY_OK" }]]) });
  });
  try {
    await h.send(page, "badge error");
    await h.waitChatIdle(page);
    assert(await page.locator(".mpu-state-badge").count() === 1, "error badge never appeared");
    await h.send(page, "");
    assert(await page.locator(".mpu-state-badge").count() === 1, "empty input cleared the badge");
    await h.send(page, "badge retry");
    await page.waitForFunction(() => window.mpuChatRequesting === true);
    await assertNoStreamBadge(page, "new request before first SSE event");
    assert(await page.locator('#ukagaka_msg[data-mpu-placeholder="system"]').count() === 1,
      "new request placeholder was not set");
    release();
    await assertStreamCleanup(h, page, { marker: "BADGE_RETRY_OK", expectReply: true, userText: "badge retry" });
    assert(calls.length === 2, `unexpected request count: ${calls.length}`);
    // Local commands also replace the prior error display.
    await page.evaluate(() => {
      jQuery("#ukagaka_msgbox").attr("data-mpu-stream-state", "error")
        .append('<span class="mpu-state-badge">error</span>');
    });
    await h.send(page, "/help");
    await assertNoStreamBadge(page, "local command");
  } finally {
    release();
  }
});

scenario("sse-badge-closed-watchdog", "browser (SSE replayed)", async (h) => {
  const { page } = await withStreamingChat(h, () => new Promise(() => {}));
  await h.send(page, "closed watchdog");
  await h.exitChat(page);
  await assertNoStreamBadge(page, "pending request closed");
  await page.evaluate(() => {
    window.__badgeInsertions = 0;
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && (node.matches(".mpu-state-badge") || node.querySelector(".mpu-state-badge"))) {
            window.__badgeInsertions++;
          }
        }
      }
    }).observe(document.querySelector("#ukagaka_msgbox"), { childList: true, subtree: true });
  });
  await assertStreamCleanup(h, page, { marker: "__none__", expectReply: false, userText: "closed watchdog" });
  await assertNoStreamBadge(page, "watchdog cleanup");
  const insertions = await page.evaluate(() => window.__badgeInsertions);
  assert(insertions === 0, `stale watchdog recreated stream badge ${insertions} time(s)`);
});

// --- page-aware context vs. auto talk --------------------------------------

/** Create a post long enough for page-aware context (>= 300 chars) and open it. */
async function openLongPost(h, page) {
  const link = await page.evaluate(async () => {
    const base = window.mpuRestUrl.replace(/mp-ukagaka\/v1\/?$/, "");
    const body = "フリーレンは千年以上生きたエルフの魔法使いで、勇者ヒンメルたちと魔王を倒した。".repeat(12);
    const res = await fetch(base + "wp/v2/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-WP-Nonce": window.mpuPreSettings.rest_nonce },
      body: JSON.stringify({ title: "E2E 長文テスト", content: "<p>" + body + "</p>", status: "publish" }),
    });
    const json = await res.json();
    return json.link;
  });
  assert(link, "could not create the test post");
  await page.goto(link, { waitUntil: "load", timeout: 120000 });
  await page.waitForFunction(() => window.__mpuProbe && typeof window.mpuGetState === "function"
    && window.mpuGetState().flags.settingsLoaded === true, null, { timeout: 60000 });
  await page.evaluate(() => (typeof window.mpuWaitForVisualReady === "function" ? window.mpuWaitForVisualReady() : null));
  await h.typewriterIdle(page);
}

scenario("page-aware-during-autotalk-llm", "browser + wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await openLongPost(h, page);

  // An auto-talk request is waiting on the provider when page-aware starts
  // (as on an SPA page change). mpu_chat_context() is what both triggers call.
  // Let the startup line finish first, so the request caught below is an auto tick.
  await page.waitForFunction(() => window.mpuGetState().llm.ollamaRequesting === false
    && window.__mpuProbe.nextmsgCalls.some((c) => c.trigger === "startup"), null, { timeout: 30000 });
  await h.typewriterIdle(page);
  // Both requests wait 6 s at the provider; the auto tick's arrives first, so its
  // reply lands while page-aware is still running. Replies are chosen by content
  // because PHP reaches the provider some time after the browser sends.
  h.fake.setDelay(6000);
  h.fake.setReplyFor((n, body) => (JSON.stringify(body || {}).includes("E2E 長文テスト") ? "CONTEXT_LINE" : `AUTO_${n}`));
  const tArm = Date.now();
  await page.waitForFunction((t) => window.mpuGetState().llm.ollamaRequesting === true
    && window.__mpuProbe.nextmsgCalls.some((c) => c.trigger === "auto" && c.at >= t), tArm, { timeout: 30000 });
  const tContext = Date.now();
  await page.evaluate(() => {
    try { sessionStorage.removeItem("mpu_context_last_shown"); } catch (e) { /* no storage */ }
    mpu_chat_context();
  });
  await page.waitForFunction(() => window.mpuGetState().llm.aiContextInProgress === true, null, { timeout: 10000 });
  await page.waitForFunction(() => window.mpuGetState().llm.aiContextInProgress === false, null, { timeout: 90000 });
  const tContextEnd = Date.now();
  // Later auto ticks should be answered at once, so a pending request is not
  // mistaken for a stuck one.
  h.fake.setDelay(0);
  const p0 = await h.probe(page);
  const contextShown = shownAfter(p0, tContext, "CONTEXT_LINE");

  // Expected: auto talk is back within an interval or two after page-aware ends.
  await sleep(AUTO_TALK_INTERVAL_S * 1000 * 4);
  const s = await h.state(page);
  // Counted on arrival at the provider; page-aware requests carry the post title.
  const autoCalls = h.fake.chatRequests().filter((r) => r.at >= tContextEnd
    && !JSON.stringify(r.body || {}).includes("E2E 長文テスト"));
  const p = await h.probe(page);
  const ticks = p.nextmsgCalls.filter((c) => c.trigger === "auto" && c.at >= tContextEnd).length;
  const detail = {
    contextShown,
    contextMs: tContextEnd - tContext,
    autoTicksAfterContext: ticks,
    providerCallsAfterContext: autoCalls.length,
    ollamaRequestingStuck: s.ollamaRequesting,
  };
  assert(contextShown, "page-aware line was not shown");
  assert(autoCalls.length >= 1,
    `auto talk did not reach the provider within ${AUTO_TALK_INTERVAL_S * 4}s after page-aware ended: ${JSON.stringify(detail)}`);
  return detail;
});

// --- gift handoff (browser + what the provider actually received) -----------

function providerMessages(request) {
  return (request.body && Array.isArray(request.body.messages)) ? request.body.messages : [];
}

scenario("chat-gift-chat", "browser + wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await h.enterChat(page);

  h.fake.queueReply("REPLY_ONE_MARK");
  let mark = h.fake.chatRequests().length;
  await h.send(page, "CHAT_TURN_ONE");
  await h.waitChatIdle(page);
  assert((await h.state(page)).msg.includes("REPLY_ONE_MARK"), "first chat reply not shown");

  h.fake.queueReply("GIFT_REPLY_MARK");
  mark = h.fake.chatRequests().length;
  await page.click("#mpu_gift_picker_button");
  await page.click("#mpu_gift_picker .mpu-gift-picker-item");
  await page.waitForFunction(() => (window.mpuChatHistory || []).some((m) => m.type === "give"), null, { timeout: 90000 });
  await h.typewriterIdle(page);
  const giftCalls = h.fake.chatRequests().slice(mark);
  assert(giftCalls.length === 1, `gift made ${giftCalls.length} provider calls`);
  const giftMsgs = providerMessages(giftCalls[0]);
  const giftText = JSON.stringify(giftMsgs);
  assert(giftText.includes("CHAT_TURN_ONE") && giftText.includes("REPLY_ONE_MARK"),
    "gift request to the provider did not carry the preceding chat turn");
  const last = giftMsgs[giftMsgs.length - 1] || {};
  assert(last.role === "user" && !String(last.content).includes("CHAT_TURN_ONE"),
    "gift prompt is not the final user message");
  let s = await h.state(page);
  assert(s.msg.includes("GIFT_REPLY_MARK"), "gift reply not shown");
  assert(countAssistant(s.history, "GIFT_REPLY_MARK") === 1, `gift reply stored ${countAssistant(s.history, "GIFT_REPLY_MARK")} times`);

  h.fake.queueReply("REPLY_TWO_MARK");
  mark = h.fake.chatRequests().length;
  await h.send(page, "CHAT_TURN_TWO");
  await h.waitChatIdle(page);
  const nextCalls = h.fake.chatRequests().slice(mark);
  assert(nextCalls.length === 1, `second chat made ${nextCalls.length} provider calls`);
  const nextText = JSON.stringify(providerMessages(nextCalls[0]));
  assert(nextText.includes("GIFT_REPLY_MARK"), "the next chat turn did not carry the gift reaction to the provider");
  assert((nextText.match(/GIFT_REPLY_MARK/g) || []).length === 1, "gift reaction reached the provider more than once");
  s = await h.state(page);
  assert(countAssistant(s.history, "GIFT_REPLY_MARK") === 1, "gift reply duplicated in history after the next turn");
  assert(s.msg.includes("REPLY_TWO_MARK"), "second chat reply not shown");
  return {
    giftProviderMessages: giftMsgs.length,
    giftFinalUserPrompt: String(last.content).slice(0, 80),
    history: s.history.map((m) => `${m.role}:${m.type}`).join(" "),
  };
});

scenario("gift-rest-unknown-item", "wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  // Otherwise the startup line or an auto tick can reach the provider mid-test.
  await h.quietAutoTalk(page);
  const mark = h.fake.chatRequests().length;
  const res = await page.evaluate(async () => {
    const fd = new FormData();
    fd.append("item_id", "no_such_item_e2e");
    fd.append("session_id", mpu_getOrCreateChatSessionId());
    fd.append("history", "[]");
    try {
      return { ok: true, body: await mpuFetch(mpuRestUrl + "touch/give", { method: "POST", body: fd, retries: 0 }) };
    } catch (error) {
      return { ok: false, message: error.message };
    }
  });
  assert(h.fake.chatRequests().length === mark, "an unknown item still reached the provider");
  assert(!res.ok || (res.body && res.body.error), `unknown item was accepted: ${JSON.stringify(res)}`);
  return res;
});

// --- rapid repeats ----------------------------------------------------------

scenario("rapid-chat-send", "browser", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await h.enterChat(page);
  h.fake.setDelay(2000);
  const mark = h.fake.chatRequests().length;
  await page.fill("#mpu_user_input", "double send");
  await page.locator("#mpu_ok_btn").dblclick();
  await page.locator("#mpu_ok_btn").click();
  await h.waitChatIdle(page);
  const p = await h.probe(page);
  const posts = p.requests.filter((r) => r.url.includes("chat/user") || r.url.includes("chat%2Fuser"));
  assert(posts.length === 1, `chat endpoint hit ${posts.length} times`);
  assert(h.fake.chatRequests().length - mark === 1, "provider called more than once");
  const s = await h.state(page);
  assert(s.history.filter((m) => m.role === "user" && m.content === "double send").length === 1, "user turn duplicated");
  return { posts: posts.length };
});

scenario("rapid-gift", "browser", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await h.enterChat(page);
  h.fake.setDelay(2000);
  const mark = h.fake.chatRequests().length;
  await page.click("#mpu_gift_picker_button");
  // The picker closes on the first click, so repeat through the handler the way
  // a second item click or a key repeat would reach it.
  await page.evaluate(() => {
    const item = document.querySelector("#mpu_gift_picker .mpu-gift-picker-item");
    item.click();
    item.click();
  });
  await page.waitForFunction(() => (window.mpuChatHistory || []).some((m) => m.type === "give"), null, { timeout: 60000 });
  await h.typewriterIdle(page);
  await sleep(1000);
  const p = await h.probe(page);
  const gives = p.requests.filter((r) => r.url.includes("touch/give") || r.url.includes("touch%2Fgive"));
  assert(gives.length === 1, `touch/give hit ${gives.length} times`);
  assert(h.fake.chatRequests().length - mark === 1, "provider called more than once");
  const s = await h.state(page);
  assert(s.history.filter((m) => m.type === "give").length === 1, "gift reaction duplicated in history");
  return { gives: gives.length };
});

scenario("sleep-ok-wake-no-animation-stub", "browser (stubbed branch)", async (h) => {
  // No real non-Frieren ghost is configured in this site, so the "no wake
  // animation" branch is reached by stubbing the capability check only.
  h.fake.reset();
  const page = await h.newPage();
  await h.setSiteHourVia(page, ASLEEP_HOUR);
  await h.open(page);
  assert((await h.state(page)).unawokenSleep, "precondition: site must be asleep");
  await page.evaluate(() => { window.mpuCanvasManager.hasWakeUpAnimation = () => false; });
  h.fake.queueReply("……起きた。NOANIM_WAKE_MARK");
  await page.locator("#mpu_ok_btn").dblclick();
  await page.waitForFunction(() => (window.mpuChatHistory || []).some((m) => m.type === "wake_reaction"), null, { timeout: 90000 });
  await h.typewriterIdle(page);
  const s = await h.state(page);
  const p = await h.probe(page);
  assert(p.requests.filter((r) => r.url.includes("wake-ghost")).length === 1, "double OK sent more than one wake request");
  assert(s.history.filter((m) => m.type === "wake_reaction").length === 1, "wake reaction stored more than once");
  assert(s.msg.includes("NOANIM_WAKE_MARK"), `wake reaction not on screen: "${s.msg}"`);
  assert(s.autoTalkTimer !== null, "auto talk not resumed after waking");
  return { msg: s.msg };
});

scenario("sleep-ok-wake-non-frieren", "browser", async (h) => {
  h.fake.reset();
  const page = await h.newPage();
  await h.setSiteHourVia(page, ASLEEP_HOUR);
  await h.open(page);
  const s0 = await h.state(page);
  const ghost = await page.evaluate(() => ({
    frierenManager: typeof window.mpuFrierenManager !== "undefined" && !!window.mpuFrierenManager.isFrierenMode,
    wakeAnimation: !!(window.mpuCanvasManager && window.mpuCanvasManager.hasWakeUpAnimation && window.mpuCanvasManager.hasWakeUpAnimation()),
    title: (document.getElementById("cur_ukagaka") || {}).dataset?.title || "",
  }));
  assert(!ghost.frierenManager, "precondition: this site must not run the Frieren manager");
  assert(!ghost.wakeAnimation, "precondition: ghost must have no wake animation");
  assert(s0.unawokenSleep, "precondition: site must be asleep and not yet woken");

  const callsBeforeWait = h.fake.chatRequests().length;
  await sleep(AUTO_TALK_INTERVAL_S * 1000 * 2);
  assert(h.fake.chatRequests().length === callsBeforeWait, "provider called while asleep");

  h.fake.queueReply("……おはよう。ASUNA_WAKE_MARK");
  await h.click(page, "#mpu_ok_btn");
  await page.waitForFunction(() => (window.mpuChatHistory || []).some((m) => m.type === "wake_reaction")
    || (window.__mpuProbe.requests.some((r) => r.url.includes("wake-ghost") && r.status !== null)), null, { timeout: 90000 });
  await sleep(500);
  await h.typewriterIdle(page);
  const s1 = await h.state(page);
  const p = await h.probe(page);
  const wakeRequests = p.requests.filter((r) => r.url.includes("wake-ghost")).length;
  assert(wakeRequests === 1, `wake-ghost requested ${wakeRequests} times`);
  assert(!s1.unawokenSleep, "still reported as unawoken after OK");
  assert(s1.autoTalkTimer !== null || p.nextmsgCalls.length > 0, "neither the wake reaction path nor the OK fallback resumed talking");
  const tResume = Date.now();
  await sleep(AUTO_TALK_INTERVAL_S * 1000 * 4);
  const p2 = await h.probe(page);
  const autos = p2.nextmsgCalls.filter((c) => c.trigger === "auto" && c.at >= tResume);
  assert(autos.length >= 1, "auto talk never ticked after waking");
  for (let i = 1; i < autos.length; i++) {
    assert(autos[i].at - autos[i - 1].at >= AUTO_TALK_INTERVAL_S * 1000 * 0.9, "more than one auto-talk chain after waking");
  }
  assert(p2.autoTalkLeaks === 0, `${p2.autoTalkLeaks} auto-talk timer(s) overwritten while pending`);
  return { ghost: ghost.title, wakeReactionStored: s1.history.filter((m) => m.type === "wake_reaction").length, msg: s1.msg, autoTicksAfterWake: autos.length };
}, { ghost: "Asuna" });

// A visitor who switches to another character must chat with that character,
// not the admin's. The switch lives in a cookie and in #ukagaka_num.
scenario("chat-follows-switched-character", "browser + wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await page.evaluate(() => window.mpuChange("asuna_e2e"));
  await page.waitForFunction(() => window.mpuGetCurrentUkagakaNum() === "asuna_e2e", null, { timeout: 30000 });
  await h.enterChat(page);

  h.fake.queueReply("ASUNA_REPLY_MARK");
  const mark = h.fake.chatRequests().length;
  await h.send(page, "WHO_ARE_YOU");
  await h.waitChatIdle(page);
  const calls = h.fake.chatRequests().slice(mark);
  assert(calls.length === 1, `chat made ${calls.length} provider calls`);
  const system = providerMessages(calls[0]).filter((m) => m.role === "system").map((m) => String(m.content)).join("\n");
  assert(system.includes("アスナ"), "the system prompt does not speak as the switched-to character");
  assert(!system.includes("フリーレン"), "the system prompt still speaks as the admin's character");

  const emoji = await page.evaluate(async () => {
    const res = await fetch(`${window.mpuRestUrl}emoji-config?cur_num=${encodeURIComponent(window.mpuGetCurrentUkagakaNum())}`);
    return res.json();
  });
  assert(emoji.personalityId === "Asuna", `emoji-config resolved ${emoji.personalityId}`);
  assert((await h.state(page)).msg.includes("ASUNA_REPLY_MARK"), "reply not shown");
  return { systemPromptChars: system.length, emojiPersonality: emoji.personalityId };
}, { ghost: "FrierenAndAsuna" });

// A reply that was asked of one character must not appear on the character the
// visitor switched to while it was pending. Like a reply to a closed chat, it is
// still written to history, because the server already counted it.
for (const transport of ["sse", "json"]) {
  scenario(`chat-switch-keeps-late-reply-off-screen-${transport}`, `browser + wp (${transport})`, async (h) => {
    h.fake.reset();
    const page = await h.awakePage();
    await h.quietAutoTalk(page);
    await useTransport(page, transport);
    await h.enterChat(page);
    h.fake.setDelay(5000);
    h.fake.queueReply("SWITCHED_AWAY_REPLY");
    await h.send(page, "hello before switching");
    await page.waitForFunction(() => window.mpuChatRequesting === true, null, { timeout: 10000 });
    const tSwitch = Date.now();
    await page.evaluate(() => window.mpuChange("asuna_e2e"));
    await page.waitForFunction(() => window.mpuGetCurrentUkagakaNum() === "asuna_e2e", null, { timeout: 30000 });
    await page.waitForFunction(() => window.mpuChatRequesting === false, null, { timeout: 60000 });
    await sleep(500);

    const s = await h.state(page);
    const p = await h.probe(page);
    assert(h.fake.chatRequests().some((r) => r.reply === "SWITCHED_AWAY_REPLY"), "the provider never answered; nothing was tested");
    assert(!shownAfter(p, tSwitch, "SWITCHED_AWAY_REPLY"), "the old character's reply was shown on the new character");
    assert(!s.msg.includes("SWITCHED_AWAY_REPLY"), "the old character's reply is in the message box");
    assert(!s.inputDisabled, "chat input stayed disabled");
    // The old thinking placeholder must not stay. Here the new character's first line also clears it,
    // so this passes without the explicit clear; that clear covers a switch that shows no line.
    const leftovers = await page.evaluate(() => ({
      placeholder: document.querySelectorAll('#ukagaka_msg[data-mpu-placeholder="system"]').length,
      think: !!document.querySelector("#ukagaka_think.is-visible"),
    }));
    assert(leftovers.placeholder === 0 && !leftovers.think, "the old character's thinking placeholder stayed on the new character");
    assertLateReplyRecorded(s, "hello before switching", "SWITCHED_AWAY_REPLY");
    return { history: s.history.map((m) => `${m.role}:${m.type}`).join(" ") };
  }, { ghost: "FrierenAndAsuna" });
}

// Switching away and back mid-stream still drops the rest of the reply: the
// half streamed while another character was up is gone, so showing the
// remainder would leave a broken line.
scenario("chat-switch-round-trip-drops-rest-of-stream", "browser + wp (sse)", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await useTransport(page, "sse");
  await h.enterChat(page);
  h.fake.setChunkGap(8000);
  h.fake.queueReply("RT_FRONT_PART_RT_BACK__PART_");
  const original = await page.evaluate(() => window.mpuGetCurrentUkagakaNum());
  await h.send(page, "hello before the round trip");
  await page.waitForFunction(() => document.getElementById("ukagaka_msg").textContent.includes("RT_FRONT_PART"), null, { timeout: 30000 });
  const tSwitch = Date.now();
  await page.evaluate(() => window.mpuChange("asuna_e2e"));
  await page.waitForFunction(() => window.mpuGetCurrentUkagakaNum() === "asuna_e2e", null, { timeout: 30000 });
  await page.evaluate((num) => window.mpuChange(num), original);
  await page.waitForFunction((num) => window.mpuGetCurrentUkagakaNum() === num, original, { timeout: 30000 });
  await page.waitForFunction(() => window.mpuChatRequesting === false, null, { timeout: 60000 });
  await sleep(500);

  const s = await h.state(page);
  const p = await h.probe(page);
  assert(!shownAfter(p, tSwitch, "RT_BACK__PART"), "the rest of the reply was shown after switching back");
  assert(!s.inputDisabled, "chat input stayed disabled");
  assertLateReplyRecorded(s, "hello before the round trip", "RT_FRONT_PART_RT_BACK__PART_");
  return { history: s.history.map((m) => `${m.role}:${m.type}`).join(" ") };
}, { ghost: "FrierenAndAsuna" });

// The same for a page-aware line: kept in history, not shown, and its locks released.
scenario("page-aware-switch-keeps-late-line-off-screen", "browser + wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await openLongPost(h, page);
  await h.quietAutoTalk(page);
  h.fake.setDelay(5000);
  h.fake.setReplyFor((n, body) => (JSON.stringify(body || {}).includes("E2E 長文テスト") ? "SWITCHED_CONTEXT_LINE" : `AUTO_${n}`));
  await page.evaluate(() => {
    try { sessionStorage.removeItem("mpu_context_last_shown"); } catch (e) { /* no storage */ }
    mpu_chat_context();
  });
  await page.waitForFunction(() => window.mpuGetState().llm.aiContextInProgress === true, null, { timeout: 10000 });
  const tSwitch = Date.now();
  await page.evaluate(() => window.mpuChange("asuna_e2e"));
  await page.waitForFunction(() => window.mpuGetCurrentUkagakaNum() === "asuna_e2e", null, { timeout: 30000 });
  await page.waitForFunction(() => window.mpuGetState().llm.aiContextInProgress === false, null, { timeout: 60000 });
  await sleep(500);

  const s = await h.state(page);
  const p = await h.probe(page);
  assert(h.fake.chatRequests().some((r) => r.reply === "SWITCHED_CONTEXT_LINE"), "the provider never answered; nothing was tested");
  assert(!shownAfter(p, tSwitch, "SWITCHED_CONTEXT_LINE"), "the old character's page-aware line was shown on the new character");
  assert(s.history.some((m) => m.type === "context" && String(m.content).includes("SWITCHED_CONTEXT_LINE")),
    "the page-aware line was not written to history");
  assert(!s.messageBlockOwners.includes("page-context"), "the page-context block was not released");
  return { history: s.history.map((m) => `${m.role}:${m.type}`).join(" ") };
}, { ghost: "FrierenAndAsuna" });

// The test site has no Asuna dialogue file; serve one so a switch behaves as it
// does on a real site (her first line is shown) instead of showing a load error.
async function routeAsunaDialog(page) {
  await page.route(/\/dialog\?.*file=Asuna/, (route) => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ msgall: 1, auto_msg: "", msg: ["ASUNA_FIRST_LINE", "ASUNA_SECOND_LINE"], msg_emojis: [null, null], next_msg: 0, default_msg: 1 }),
  }));
}

// A dialogue load that was still pending when the visitor switched characters
// must not overwrite the new character's dialogue or speak its first line.
scenario("dialog-switch-drops-late-dialog-load", "browser + wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await routeAsunaDialog(page);
  await page.route(/\/dialog\?.*file=Frieren/, async (route) => {
    await sleep(4000);
    try {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ msgall: 0, auto_msg: "", msg: ["LATE_FRIEREN_LINE"], msg_emojis: [null], next_msg: 0, default_msg: 1 }),
      });
    } catch (e) { /* the newer load cancelled it */ }
  });
  await page.evaluate(() => loadExternalDialog(document.getElementById("ukagaka_msglist").getAttribute("data-file")));
  await sleep(300);
  const tSwitch = Date.now();
  await page.evaluate(() => window.mpuChange("asuna_e2e"));
  await page.waitForFunction(() => window.mpuGetCurrentUkagakaNum() === "asuna_e2e", null, { timeout: 30000 });
  await sleep(6000);
  await h.typewriterIdle(page);

  const store = await page.evaluate(() => (mpuGetDialogStore() || {}).msg || []);
  const p = await h.probe(page);
  assert(store.includes("ASUNA_FIRST_LINE"), `Asuna's dialogue is not loaded: ${JSON.stringify(store)}`);
  assert(!store.includes("LATE_FRIEREN_LINE"), "the late Frieren load overwrote Asuna's dialogue");
  assert(!shownAfter(p, tSwitch, "LATE_FRIEREN_LINE"), "the late Frieren line was shown on Asuna");
  return { store };
}, { ghost: "FrierenAndAsuna" });

// An autonomous LLM line asked of one character is written to history but not
// shown on the character the visitor switched to while it was pending.
scenario("autotalk-switch-keeps-late-line-off-screen", "browser + wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await routeAsunaDialog(page);
  h.fake.setDelay(5000);
  h.fake.setReplyFor(() => "SWITCHED_AUTO_LINE");
  await page.evaluate(() => window.mpu_nextmsg());
  await page.waitForFunction(() => window.mpuGetState().llm.ollamaRequesting === true, null, { timeout: 10000 });
  const tSwitch = Date.now();
  await page.evaluate(() => window.mpuChange("asuna_e2e"));
  await page.waitForFunction(() => window.mpuGetCurrentUkagakaNum() === "asuna_e2e", null, { timeout: 30000 });
  await page.waitForFunction(() => window.mpuGetState().llm.ollamaRequesting === false, null, { timeout: 60000 });
  await sleep(1500);
  await h.typewriterIdle(page);

  const s = await h.state(page);
  const p = await h.probe(page);
  assert(h.fake.chatRequests().some((r) => r.reply === "SWITCHED_AUTO_LINE"), "the provider never answered; nothing was tested");
  assert(!shownAfter(p, tSwitch, "SWITCHED_AUTO_LINE"), "the old character's autonomous line was shown on the new character");
  const stored = s.history.filter((m) => m.role === "assistant" && String(m.content).includes("SWITCHED_AUTO_LINE"));
  assert(stored.length === 1 && stored[0].type === "auto_talk",
    `late autonomous line stored as ${JSON.stringify(stored.map((m) => m.type))}, expected one auto_talk`);
  return { history: s.history.map((m) => `${m.role}:${m.type}`).join(" ") };
}, { ghost: "FrierenAndAsuna" });

// Clicking two characters in a row keeps the last one, even when the first
// switch is the slower one to come back.
scenario("rapid-switch-keeps-last-choice", "browser + wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await routeAsunaDialog(page);
  const original = await page.evaluate(() => window.mpuGetCurrentUkagakaNum());
  await page.route((url) => /v1\/change|v1%2Fchange/.test(url.toString()), async (route) => {
    if (String(route.request().postData() || "").includes("asuna_e2e")) await sleep(3000);
    try { await route.continue(); } catch (e) { /* the newer switch cancelled it */ }
  });
  await page.evaluate(() => window.mpuChange("asuna_e2e"));
  await sleep(300);
  await page.evaluate((num) => window.mpuChange(num), original);
  await sleep(5000);
  await h.typewriterIdle(page);

  const shown = await page.evaluate(() => window.mpuGetCurrentUkagakaNum());
  assert(shown === original, `screen shows ${shown}, expected the last choice ${original}`);
  return { shown };
}, { ghost: "FrierenAndAsuna" });

// A failed autonomous line falls back to a built-in line after a short delay.
// If the visitor switches characters inside that delay, the fallback belongs
// to the old request and must not speak on the new character. The fallback
// call is held until the switch has finished, then released with its own
// arguments, so the switch lands inside the delay every time.
scenario("autotalk-fallback-skipped-after-switch", "browser + wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await routeAsunaDialog(page);
  await page.evaluate(() => {
    window.__heldFallbacks = [];
    const orig = window.mpu_nextmsg_fallback;
    window.mpu_nextmsg_fallback = function () {
      const args = arguments;
      window.__heldFallbacks.push(() => orig.apply(this, args));
    };
  });
  // The server answers a provider failure with a built-in line itself; the
  // client fallback runs only when the /nextmsg request fails.
  await page.route((url) => /v1\/nextmsg|v1%2Fnextmsg/.test(url.toString()), (route) => route.fulfill({
    status: 500, contentType: "application/json", body: JSON.stringify({ code: "e2e_failure", message: "E2E failure" }),
  }));
  await page.evaluate(() => window.mpu_nextmsg());
  await page.waitForFunction(() => window.__heldFallbacks.length > 0, null, { timeout: 30000 });
  await page.evaluate(() => window.mpuChange("asuna_e2e"));
  await page.waitForFunction(() => window.mpuGetCurrentUkagakaNum() === "asuna_e2e", null, { timeout: 30000 });
  await page.waitForFunction(() => document.getElementById("ukagaka_msg").textContent.includes("ASUNA_FIRST_LINE"), null, { timeout: 30000 });
  await h.typewriterIdle(page);
  await sleep(500);

  const historyBefore = (await h.state(page)).history.length;
  const tRelease = Date.now();
  await page.evaluate(() => window.__heldFallbacks.forEach((run) => run()));
  await sleep(1500);
  await h.typewriterIdle(page);

  const s = await h.state(page);
  const p = await h.probe(page);
  const typed = p.typewriter.filter((t) => t.at >= tRelease && t.text.trim() !== "");
  assert(typed.length === 0, `the old request's fallback spoke on the new character: ${JSON.stringify(typed.map((t) => t.text))}`);
  assert(s.history.length === historyBefore, "the old request's fallback was written to history");
  return { typedAfterRelease: typed.length };
}, { ghost: "FrierenAndAsuna" });

// A fallback waiting for the dialogue to load retries twice. A chain that a
// switch made stale must not use up those retries for the next fallback.
scenario("fallback-retries-survive-a-stale-chain", "browser + wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await routeAsunaDialog(page);
  await page.evaluate(() => {
    window.__fallbackCalls = 0;
    const orig = window.mpu_nextmsg_fallback;
    window.mpu_nextmsg_fallback = function () {
      window.__fallbackCalls += 1;
      return orig.apply(this, arguments);
    };
  });

  // Stale chain: no dialogue yet, so it schedules a retry; then the visitor switches.
  await page.evaluate(() => { mpuSetDialogStore(null); window.mpu_nextmsg_fallback(); });
  await sleep(450);
  await page.evaluate(() => window.mpuChange("asuna_e2e"));
  await page.waitForFunction(() => window.mpuGetCurrentUkagakaNum() === "asuna_e2e", null, { timeout: 30000 });
  await sleep(3000);
  await h.typewriterIdle(page);
  assert(await page.evaluate(() => window.__fallbackCalls) === 2, "precondition: the stale chain did not retry once");

  // A fresh fallback while the dialogue is missing gets both of its retries.
  await page.evaluate(() => { window.__fallbackCalls = 0; mpuSetDialogStore(null); window.mpu_nextmsg_fallback(); });
  await sleep(6500);
  const calls = await page.evaluate(() => window.__fallbackCalls);
  assert(calls === 3, `the fallback ran ${calls} times, expected 3 (first try and two retries)`);
  return { calls };
}, { ghost: "FrierenAndAsuna" });

// A built-in line waiting for the dialogue to load retries every second. A
// retry scheduled before a switch belongs to the old character: it must stop,
// not carry on as new-character work and type a line (or the "not loaded"
// notice) on the new character, and must not hide her message box or stop her
// auto-talk timer first. Asuna's dialogue is held back so the old retries run
// while the switch has already happened and the store is empty.
scenario("nextmsg-retry-stops-after-switch", "browser + wp", async (h) => {
  h.fake.reset();
  const page = await h.awakePage();
  await h.quietAutoTalk(page);
  await page.route(/\/dialog\?.*file=Asuna/, async (route) => {
    await sleep(4000);
    try {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({ msgall: 1, auto_msg: "", msg: ["ASUNA_FIRST_LINE", "ASUNA_SECOND_LINE"], msg_emojis: [null, null], next_msg: 0, default_msg: 1 }),
      });
    } catch (e) { /* page closed */ }
  });
  await page.evaluate(() => {
    mpuSetOllamaReplaceDialogue(false);
    mpuSetDialogStore(null);
    window.mpu_nextmsg();
  });
  await sleep(300);
  const tSwitch = Date.now();
  await page.evaluate(() => window.mpuChange("asuna_e2e"));
  await page.waitForFunction(() => window.mpuGetCurrentUkagakaNum() === "asuna_e2e", null, { timeout: 30000 });
  // From here on, count what mpu_nextmsg itself does to the screen and timer.
  await page.evaluate(() => {
    window.__nextmsgSideEffects = [];
    for (const name of ["mpu_hidemsg", "stopAutoTalk"]) {
      const orig = window[name];
      window[name] = function () {
        if (String(new Error().stack).includes("mpu_nextmsg")) window.__nextmsgSideEffects.push(name);
        return orig.apply(this, arguments);
      };
    }
  });
  await page.waitForFunction(() => document.getElementById("ukagaka_msg").textContent.includes("ASUNA_"), null, { timeout: 30000 });
  await sleep(3000);
  await h.typewriterIdle(page);

  const sideEffects = await page.evaluate(() => window.__nextmsgSideEffects);
  assert(sideEffects.length === 0, `the old retry chain touched the new character: ${JSON.stringify(sideEffects)}`);
  const p = await h.probe(page);
  const notLoaded = await page.evaluate(() => (window.mpuL10n && window.mpuL10n.dialogNotLoaded) || "ダイアログがまだ読み込まれていません");
  const typed = p.typewriter.filter((t) => t.at >= tSwitch).map((t) => t.text);
  const asunaLines = typed.filter((t) => t.includes("ASUNA_"));
  assert(asunaLines.length === 1, `Asuna spoke ${asunaLines.length} lines after the switch, expected only her own first line: ${JSON.stringify(asunaLines)}`);
  assert(!typed.some((t) => t.includes(notLoaded.slice(0, 10))), "the old retry chain typed its \"not loaded\" notice on the new character");
  return { typed };
}, { ghost: "FrierenAndAsuna" });

// Records the message box every frame from before the bundle runs: whether it
// shows, how opaque it is, the dialogue text and whether the think bubble is up.
const BOX_PROBE = () => {
  window.__mpuBox = [];
  let last = "";
  const sample = () => {
    const box = document.getElementById("ukagaka_msgbox");
    const msg = document.getElementById("ukagaka_msg");
    const think = document.getElementById("ukagaka_think");
    if (box && msg) {
      const cs = getComputedStyle(box);
      const row = {
        at: Date.now(),
        opacity: cs.display === "none" || cs.visibility === "hidden" ? 0 : Number(cs.opacity),
        text: msg.textContent,
        think: !!(think && think.classList.contains("is-visible")),
      };
      const key = `${row.opacity}|${row.text}|${row.think}`;
      if (key !== last) {
        window.__mpuBox.push(row);
        last = key;
      }
    }
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
};

// Without an LLM (a fresh install's defaults) the box must stay closed under
// the initial think bubble until the first line arrives, and on OK it must
// finish fading out before the next line replaces the text. Before 2.36.2 the
// box opened empty for about two seconds on load, and on OK the text changed
// while the old box was still a third visible.
scenario("builtin-msgbox-fade-timing", "browser", async (h) => {
  const page = await h.newPage();
  await page.addInitScript(BOX_PROBE);
  await h.open(page);
  assert(!(await page.evaluate(() => window.mpuOllamaReplaceDialogue === true)), "precondition: no LLM");
  assert(!(await h.state(page)).unawokenSleep, "precondition: site must be awake");

  await page.waitForFunction(() => window.__mpuBox.some((r) => r.text !== "" && r.opacity > 0.9), null, { timeout: 30000 });
  await h.typewriterIdle(page);
  const load = await page.evaluate(() => window.__mpuBox.slice());
  assert(load.some((r) => r.think), "precondition: the initial think bubble never showed");
  const openEmpty = load.filter((r) => r.opacity >= 0.1 && r.text.trim() === "");
  assert(openEmpty.length === 0,
    `box was open with no text on load (up to opacity ${Math.max(...openEmpty.map((r) => r.opacity)).toFixed(2)})`);

  // Keep auto talk from changing the line while OK is observed.
  await page.evaluate(() => { window.mpuSetAutoTalkEnabled(false); window.stopAutoTalk(); });
  const before = (await h.state(page)).msg;
  await page.evaluate(() => { window.__mpuBox.length = 0; });
  await h.click(page, "#mpu_ok_btn");
  await page.waitForFunction((old) => {
    const text = document.getElementById("ukagaka_msg").textContent;
    return text !== "" && text !== old;
  }, before, { timeout: 15000 });
  await h.typewriterIdle(page);
  await page.waitForFunction(() => !jQuery("#ukagaka_msgbox").is(":animated"), null, { timeout: 5000 });
  const ok = await page.evaluate(() => window.__mpuBox.slice());
  const firstChange = ok.find((r) => r.text !== before);
  assert(firstChange, "the text never changed after OK");
  assert(firstChange.opacity <= 0.05,
    `text changed while the old box was still visible (opacity ${firstChange.opacity.toFixed(2)})`);
  assert(ok[ok.length - 1].opacity > 0.99, "the box did not fade back in after OK");
  return { loadSamples: load.length, okTextChangedAtOpacity: firstChange.opacity };
}, { ai: "off" });

for (const format of ["txt", "json"]) {
  scenario(`builtin-dialog-emotion-${format}`, "browser + wp", async (h) => {
    const page = await h.newPage();
    await h.open(page);
    await page.waitForFunction((marker) => document.getElementById("ukagaka_msg").textContent.includes(marker),
      `E2E_${format.toUpperCase()}_EMOTION`, { timeout: 30000 });
    await h.typewriterIdle(page);
    await page.waitForFunction(() => {
      const emoji = document.querySelector("#ukagaka_img img.frieren-emoji");
      return emoji && emoji.complete && emoji.style.display !== "none" && /\/ghost\/Frieren\/emojis\/laugh\.png(?:\?|$)/.test(emoji.src);
    }, null, { timeout: 15000 });

    const result = await page.evaluate(() => {
      const emoji = document.querySelector("#ukagaka_img img.frieren-emoji");
      return {
        text: document.getElementById("ukagaka_msg").textContent,
        emoji: emoji ? emoji.src : "",
        dialogRequests: window.__mpuProbe.requests.filter((request) => request.url.includes("/dialog?")).length,
      };
    });
    assert(!result.text.includes("[laugh]"), `${format}: emotion tag leaked into visible text`);
    assert(result.emoji.includes("/ghost/Frieren/emojis/laugh.png"), `${format}: wrong emoji URL ${result.emoji}`);
    assert(result.dialogRequests >= 1, `${format}: frontend did not load the real /dialog endpoint`);

    await page.evaluate(() => { window.mpuSetAutoTalkEnabled(false); window.stopAutoTalk(); });
    const advance = async (marker) => {
      await h.click(page, "#mpu_ok_btn");
      await page.waitForFunction((expected) => document.getElementById("ukagaka_msg").textContent.includes(expected),
        marker, { timeout: 15000 });
      await h.typewriterIdle(page);
      return page.evaluate(() => ({
        text: document.getElementById("ukagaka_msg").textContent,
        emoji: !!document.querySelector("#ukagaka_img img.frieren-emoji"),
      }));
    };

    const plain = await advance(`E2E_${format.toUpperCase()}_PLAIN`);
    assert(!plain.emoji, `${format}: untagged next line did not clear the previous emoji`);

    const unknown = await advance(`E2E_${format.toUpperCase()}_UNKNOWN`);
    assert(unknown.text.includes("[unknown_tag]"), `${format}: unknown tag was removed`);
    assert(!unknown.emoji, `${format}: unknown tag displayed an emoji`);

    const cross = await advance(`E2E_${format.toUpperCase()}_CROSS`);
    assert(!cross.text.includes("[calm]"), `${format}: installed cross-personality tag leaked into text`);
    assert(!cross.emoji, `${format}: cross-personality tag displayed another personality's emoji`);
    result.followups = { plain, unknown, cross };
    return result;
  }, { ai: "off", dialogFixture: format });
}

// Saves the theme through the real settings form (nonce, sanitizer, option)
// and loads the front page in a fresh context, so the cache is cold. Last in
// the file: saving the general form also normalises the e2e-only settings
// (typewriter speed below the form's minimum), which later scenarios rely on.
scenario("dialog-theme-switch", "browser", async (h) => {
  const THEMES = ["default", "sapphire", "crimson", "forest"];
  const save = async (value) => {
    const admin = await h.newPage();
    await admin.goto(h.site.url + "/wp-admin/options-general.php?page=mp-ukagaka/options.php&cur_page=0", { waitUntil: "load", timeout: 120000 });
    if (THEMES.includes(value)) {
      // Choosing a theme swaps the preview beside the menu.
      await admin.selectOption("#dialog_theme", value);
      await admin.waitForFunction((v) => {
        const img = document.getElementById("dialog_theme_preview");
        return img.complete && img.naturalWidth > 0 && img.currentSrc.endsWith(`/previews/${v}.png`);
      }, value, { timeout: 10000 });
    } else {
      // Post a value that is not one of the options, to test the sanitizer.
      await admin.evaluate((v) => {
        const select = document.getElementById("dialog_theme");
        select.add(new Option(v, v));
        select.value = v;
      }, value);
    }
    await admin.evaluate(() => { document.getElementById("dialog_theme").form.noValidate = true; });
    await Promise.all([admin.waitForNavigation({ waitUntil: "load" }), admin.click('input[name="submit1"]')]);
    await admin.context().close();
  };
  const load = async () => {
    const page = await h.newPage();
    const images = [];
    page.on("request", (r) => {
      const m = r.url().match(/\/images\/(msgbox-[a-z]+\.svg|dialog-themes\/[a-z]+\/[a-z]+\.svg)/);
      if (m) images.push(m[1]);
    });
    await h.open(page);
    await h.quietAutoTalk(page);
    // Counted before this test forces the box visible: whether the box was shown
    // yet or not, only the selected theme's four images may have loaded.
    await page.waitForTimeout(500);
    const preloaded = [...new Set(images)].sort();
    await page.evaluate(() => {
      jQuery("#ukagaka_msgbox").css({ display: "", visibility: "visible" });
      jQuery("#ukagaka_msg").stop(true, true).text("そうだね。もう少しだけ、ここにいようか。魔導書の続きは、また後で読めばいいし。");
    });
    await page.waitForFunction(() => document.getElementById("ukagaka_msgbox").getBoundingClientRect().width > 0);
    await page.waitForTimeout(300);
    const look = await page.evaluate(() => {
      const box = document.getElementById("ukagaka_msgbox");
      const rect = (s) => {
        const r = document.querySelector(s).getBoundingClientRect();
        return [r.left, r.top, r.width, r.height].map(Math.round).join(",");
      };
      const before = getComputedStyle(box, "::before");
      return {
        theme: document.getElementById("mp_ukagaka").dataset.mpuDialogTheme,
        frame: getComputedStyle(box).borderImageSource,
        plate: getComputedStyle(document.querySelector(".mpu-dialog-name")).borderImageSource,
        cancel: getComputedStyle(document.getElementById("mpu_cancel_btn")).borderImageSource,
        outline: getComputedStyle(document.querySelector(".mpu-dialog-ok-outline")).fill,
        frameDark: getComputedStyle(document.getElementById("mp_ukagaka")).getPropertyValue("--mpu-internal-dialog-frame-dark").trim(),
        geometry: {
          box: rect("#ukagaka_msgbox"), msg: rect("#ukagaka_msg"), plate: rect(".mpu-dialog-name"),
          cancel: rect("#mpu_cancel_btn"), ok: rect("#mpu_ok_btn"),
          hexagram: [before.right, before.bottom, before.width, before.height].join(","),
        },
      };
    });
    await page.context().close();
    return { ...look, preloaded, images: [...new Set(images)].sort() };
  };
  const hex = (c) => "#" + c.match(/\d+/g).slice(0, 3).map((n) => (+n).toString(16).padStart(2, "0")).join("");

  const seen = {};
  try {
    for (const theme of THEMES) {
      await save(theme);
      const look = await load();
      assert(look.theme === theme, `${theme}: page rendered data-mpu-dialog-theme="${look.theme}"`);
      const want = theme === "default"
        ? ["msgbox-frame.svg", "msgbox-hexagram.svg", "msgbox-nameplate.svg", "msgbox-sparkle.svg"]
        : ["frame", "hexagram", "nameplate", "sparkle"].map((n) => `dialog-themes/${theme}/${n}.svg`);
      assert(JSON.stringify(look.images) === JSON.stringify(want),
        `${theme}: downloaded ${JSON.stringify(look.images)}, expected only ${JSON.stringify(want)}`);
      const frameFile = theme === "default" ? "msgbox-frame.svg" : `dialog-themes/${theme}/frame.svg`;
      const plateFile = theme === "default" ? "msgbox-nameplate.svg" : `dialog-themes/${theme}/nameplate.svg`;
      assert(look.frame.includes(frameFile), `${theme}: frame is ${look.frame}`);
      assert(look.plate.includes(plateFile) && look.cancel.includes(plateFile), `${theme}: plates are ${look.plate} / ${look.cancel}`);
      assert(hex(look.outline) === look.frameDark, `${theme}: ▼ outline ${look.outline}, frame-dark ${look.frameDark}`);
      assert(JSON.stringify(look.preloaded) === JSON.stringify(want), `${theme}: preloaded ${JSON.stringify(look.preloaded)}`);
      seen[theme] = look;
    }
    for (const theme of THEMES.slice(1)) {
      assert(JSON.stringify(seen[theme].geometry) === JSON.stringify(seen.default.geometry),
        `${theme} moved something: ${JSON.stringify(seen[theme].geometry)} vs default ${JSON.stringify(seen.default.geometry)}`);
    }
    await save("../../x");
    const bad = await load();
    assert(bad.theme === "default", `invalid posted theme rendered as "${bad.theme}"`);
  } finally {
    await save("default");
  }
  return { geometry: seen.default.geometry };
});

// ---------------------------------------------------------------------------
async function runScenario(harness, s) {
  const started = Date.now();
  if (s.requiresHeaded && headed && !harness.nativeVisibilityContext) {
    const native = await startVisibilityBrowser(chromium);
    const isolated = new Harness(harness.site, harness.fake, native.browser);
    isolated.storyFixture = harness.storyFixture;
    isolated.nativeVisibilityContext = native.context;
    try { return await runScenario(isolated, s); } finally { await native.stop(); }
  }
  if (s.requiresHeaded && !headed) {
    const detail = { reason: "Headless Edge keeps tabs visible; run with --headed to verify real visibilitychange." };
    console.log(`SKIP  [${s.layer}] ${s.name}: ${detail.reason}`);
    return { name: s.name, layer: s.layer, status: "SKIP", ms: 0, detail };
  }
  let status = "PASS";
  let detail = null;
  try {
    detail = await s.fn(harness);
    if (s.knownIssue) {
      status = "XPASS";
      detail = { note: `known issue no longer reproduces: ${s.knownIssue}`, ...detail };
    }
  } catch (error) {
    // A known issue only counts as XFAIL when it fails on its own assertion;
    // any other error (harness, timeout) is a real failure.
    const expected = s.knownIssue && (!s.failsWith || String(error.message).includes(s.failsWith));
    status = expected ? "XFAIL" : "FAIL";
    detail = { error: firstLine(error.message), knownIssue: s.knownIssue };
    detail.evidence = await harness.captureFailure(s.name, error);
  }
  if (harness.currentPage) {
    await harness.currentPage.context().close().catch(() => {});
    harness.currentPage = null;
  }
  const ms = Date.now() - started;
  console.log(`${status.padEnd(5)} [${s.layer}] ${s.name} (${(ms / 1000).toFixed(1)}s)`);
  if (detail) console.log("      " + JSON.stringify(detail));
  return { name: s.name, layer: s.layer, status, ms, detail };
}

registerStoryScenarios({ scenario, assert, sleep, root, outputDir, openLongPost });
registerGrimoireScenarios({ scenario, assert, useTransport, openLongPost });

async function main() {
  // --only takes one name prefix or several, comma-separated
  const prefixes = only ? only.split(",") : [];
  const excluded = exclude ? exclude.split(",") : [];
  const selected = scenarios.filter((s) => (!only || prefixes.some((p) => s.name.startsWith(p)))
    && !excluded.some((p) => s.name.startsWith(p)));
  assert(selected.length > 0, `no scenario matches --only=${only}`);

  const results = [];
  // One disposable site per ghost; the ghost is fixed in the site's options.
  const profiles = [...new Map(selected.map((s) => [profileKey(siteProfile(s)), siteProfile(s)])).values()];
  const fake = await startFakeOllama();
  console.log(`fake ollama: ${fake.url}`);
  // The fake server keeps Node alive, so it must be stopped even when the
  // browser fails to launch (Edge missing, launch error).
  let browser = null;
  try {
    browser = await chromium.launch({ channel: "msedge", headless: !headed || selected.every((s) => s.requiresHeaded) });
    const harness = new Harness(null, fake, browser);
    for (const [index, profile] of profiles.entries()) {
      console.log(`booting Playground for ${profileKey(profile)} (first run downloads WordPress)...`);
      const storyFixture = profile.storyFixture ? createStoryFixture() : null;
      harness.storyFixture = storyFixture;
      harness.site = await startPlayground({
        port: port + index,
        workers: storyFixture ? 1 : undefined,
        blueprint: blueprintFor(fake.url, profile),
        mounts: [
          ...(storyFixture ? [{ source: storyFixture.path, target: "/wordpress/wp-content/plugins/mp-ukagaka/ghost/Frieren" }] : []),
          ...(storyFixture ? [{ source: storyFixture.dialogs, target: "/wordpress/wp-content/plugins/mp-ukagaka/dialogs" }] : []),
          ...(profile.dialogFixture ? [{
            source: path.join(root, "tools", "e2e", "fixtures", `dialog-emotion-${profile.dialogFixture}`),
            target: "/wordpress/wp-content/plugins/mp-ukagaka/dialogs",
          }] : []),
          ...(profile.ghost === "Asuna" || profile.dialogFixture ? [{
            source: path.join(root, "tools", "e2e", "fixtures", "personality-asuna"),
            target: "/wordpress/wp-content/plugins/mp-ukagaka/ghost/Asuna",
          }] : []),
        ],
        log: verbose ? (t) => process.stdout.write(t) : () => {},
      });
      console.log(`playground: ${harness.site.url}`);
      harness.site.scriptDebug = profile.scriptDebug;
      try {
        for (const s of selected.filter((x) => profileKey(siteProfile(x)) === profileKey(profile))) {
          results.push(await runScenario(harness, s));
        }
      } finally {
        await harness.site.stop();
        if (storyFixture) storyFixture.cleanup();
      }
    }
  } finally {
    if (browser) await browser.close();
    await fake.stop();
  }

  const failed = results.filter((r) => r.status === "FAIL" || r.status === "XPASS");
  fs.mkdirSync(outputDir, { recursive: true });
  const report = JSON.stringify({ at: new Date().toISOString(), selection: only || "all", exclude, results }, null, 2);
  fs.writeFileSync(path.join(outputDir, `interaction-results-${port}.json`), report);
  fs.writeFileSync(path.join(outputDir, "interaction-results.json"), report);
  console.log(`
${results.length} scenarios: ` + ["PASS", "FAIL", "XFAIL", "XPASS", "SKIP"]
    .map((k) => `${results.filter((r) => r.status === k).length} ${k}`).join(", "));
  process.exitCode = failed.length > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
