const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../../js/ukagaka-secret-timer.js"), "utf8");
const storageKey = "mpu_secret_grimoire_timer_v1_test";
const initialTime = 9000000;

function setup({ disk = new Map(), now = initialTime, denied = false } = {}) {
  const queue = new Map(), events = new Map(), flips = [], lines = [];
  const blocks = new Set();
  let previousTimerId = 0, restarts = 0, storyCancelled = 0, onTyped;
  const motion = { matches: false, addEventListener(_, update) { this.update = update; } };
  const bubble = { hidden: true, dataset: {}, textContent: "" };
  const document = { hidden: false, hasFocus: () => true,
    addEventListener: (name, callback) => events.set(name, callback),
    getElementById: (id) => id === "ukagaka_think" ? bubble : { dataset: {} } };
  const ctx = vm.createContext({ document, Date: { now: () => now }, Math: Object.assign(Object.create(Math), { random: () => 0 }),
    matchMedia: () => motion,
    jQuery: () => ({ is: (selector) => selector === ":visible" }),
    getComputedStyle: () => ({ visibility: "visible" }),
    setTimeout(fn, delay) { const id = ++previousTimerId; queue.set(id, { at: now + delay, fn }); return id; },
    clearTimeout: (id) => queue.delete(id),
    sessionStorage: {
      getItem: (key) => { if (denied) throw Error("blocked"); return disk.get(key) ?? null; },
      setItem: (key, value) => disk.set(key, value), removeItem: (key) => disk.delete(key),
    },
    mpuAutoTalk: true, mpuAutoTalkTimer: null, mpuTypewriterTimer: null, mpuOllamaRequesting: false,
    mpuGreetInProgress: false, mpuAiContextInProgress: false, mpuMessageBlocking: false,
    mpuIsContextPending: () => false, mpuIsAfterStartupHandoff: () => false, mpuIsInteractionDialogActive: () => false,
    mpu_isUnawokenSleepMode: () => ctx.asleep === true,
    mpuCharacterGeneration: 0, mpuCanvasManager: { isCharacterMode: true },
    mpuStoryTalk: { isPlaying: () => false, cancel: (reason) => { assert.equal(reason, "quiet-mode"); storyCancelled++; } },
    mpuFrierenManager: { isFrierenMode: true, isFrierenSequenceReady: () => true,
      playFrierenBookFlipAnimation: () => flips.push(now) },
    stopAutoTalk: () => { ctx.mpuAutoTalkTimer = null; },
    startAutoTalk: () => { restarts++; ctx.mpuAutoTalkTimer = restarts; },
    mpuAcquireMessageBlock: (owner) => { blocks.add(owner); ctx.mpuMessageBlocking = true; },
    mpuReleaseMessageBlock: (owner) => { blocks.delete(owner); ctx.mpuMessageBlocking = blocks.size > 0; },
    mpu_showmsg: () => {}, mpu_showMsgText: () => {},
    mpuShowThinkBubble(text, { source }) { bubble.hidden = false; bubble.textContent = text; bubble.dataset.mpuThinkSource = source; },
    mpuHideThinkBubble({ source } = {}) {
      if (source && bubble.dataset.mpuThinkSource !== source) return;
      bubble.hidden = true; bubble.textContent = ""; delete bubble.dataset.mpuThinkSource;
    },
    mpu_typewriter: (line) => lines.push(line), mpu_waitForTypewriterComplete: (finish) => { onTyped = finish; },
  });
  ctx.window = ctx;
  vm.runInContext(source, ctx);
  const timer = ctx.mpuSecretTimer;
  timer.init("test", () => {});
  return {
    timer, ctx, disk, queue, flips, lines, blocks, motion, bubble,
    get restarts() { return restarts; }, get storyCancelled() { return storyCancelled; },
    finishTyping: () => onTyped(),
    visibility(hidden) { document.hidden = hidden; events.get("visibilitychange")(); },
    advance(ms) {
      const deadline = now + ms;
      for (;;) {
        const next = [...queue].filter(([, task]) => task.at <= deadline).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        queue.delete(next[0]); now = next[1].at; next[1].fn();
      }
      now = deadline;
    },
    jump(ms) { now += ms; },
  };
}

{
  const h = setup();
  h.timer.start("tea");
  assert.equal(h.timer.getState().seconds, 180);
  const tea = JSON.parse(h.disk.get(storageKey));
  assert.equal(tea.endAt - tea.startedAt, 180000);
  assert.equal(h.queue.size, 1);
  h.timer.start("focus");
  assert.equal(h.timer.isQuiet(), true);
  assert.equal(h.timer.getState().seconds, 1800);
  // Reading timers are not saved: a reload ends them.
  assert.equal(h.disk.has(storageKey), false);
  assert.equal(h.queue.size, 2);
  assert.equal(h.bubble.hidden, true);
  assert.equal(h.storyCancelled, 2);
  h.timer.cancel();
  assert.equal(h.timer.getState(), null);
  assert.equal(h.queue.size, 0);
  assert.equal(h.restarts, 1);
  assert.equal(h.disk.has(storageKey), false);
}

{
  const h = setup();
  h.timer.start("break");
  // Math.random() is 0 here, so every page turn waits the minimum 15 seconds.
  h.advance(14999);
  assert.equal(h.flips.length, 0);
  h.advance(1);
  assert.deepEqual(h.flips, [initialTime + 15000]);
  h.advance(15000);
  assert.deepEqual(h.flips, [initialTime + 15000, initialTime + 30000]);
  h.visibility(true);
  h.advance(15000);
  assert.equal(h.flips.length, 2);
  h.visibility(false);
  // A role change resets the delay, as does switching the motion preference.
  h.ctx.mpuCharacterGeneration++;
  h.timer.updateReading();
  h.advance(14999);
  assert.equal(h.flips.length, 2);
  h.advance(1);
  assert.equal(h.flips.length, 3);
  h.motion.matches = true;
  h.motion.update();
  h.advance(22000);
  assert.equal(h.flips.length, 3);
  h.motion.matches = false;
  h.ctx.asleep = true;
  h.motion.update();
  h.advance(22000);
  assert.equal(h.flips.length, 3);
  h.ctx.asleep = false;
  h.ctx.mpuFrierenManager.isFrierenMode = false;
  h.advance(22000);
  assert.equal(h.flips.length, 3);
}

{
  const h = setup();
  h.ctx.mpuAutoTalkTimer = 777;
  h.timer.start("tea");
  assert.equal(h.ctx.mpuAutoTalkTimer, null);
  assert.equal(h.bubble.dataset.mpuThinkSource, "timer");
  h.advance(180000);
  assert.equal(h.timer.getState().completed, true);
  assert.equal(h.bubble.hidden, true);
  assert.equal(h.flips.length, 0);
  assert.equal(h.lines.length, 1);
  assert.ok(h.blocks.has("grimoire-timer"));
  assert.equal(h.ctx.mpuAutoTalkTimer, null);
  h.finishTyping();
  assert.equal(h.blocks.size, 0);
  assert.equal(h.restarts, 1);
  h.advance(60000);
  assert.equal(h.lines.length, 1);
}

{
  const h = setup();
  h.timer.start("tea");
  assert.equal(h.bubble.textContent, "紅茶… 3:00");
  h.advance(1000);
  assert.equal(h.bubble.textContent, "紅茶… 2:59");
  for (const source of ["system", "llm"]) {
    h.ctx.mpuShowThinkBubble("Owner has priority", { source });
    h.advance(2000);
    assert.equal(h.bubble.dataset.mpuThinkSource, source);
    assert.equal(h.bubble.textContent, "Owner has priority");
    h.ctx.mpuHideThinkBubble();
    h.advance(1000);
    assert.equal(h.bubble.dataset.mpuThinkSource, "timer");
  }
  for (const flag of ["mpuMenuModeActive", "mpuChatModeActive", "mpuRobotHideRequested"]) {
    h.ctx[flag] = true;
    h.timer.updateTeaBubble();
    assert.equal(h.bubble.hidden, true, flag);
    h.ctx[flag] = false;
    h.advance(1000);
    assert.equal(h.bubble.dataset.mpuThinkSource, "timer", flag);
  }
  h.timer.setCharacterChanging(true);
  h.advance(2000);
  assert.equal(h.bubble.hidden, true);
  h.timer.setCharacterChanging(false);
  assert.equal(h.bubble.dataset.mpuThinkSource, "timer");
  h.visibility(true);
  assert.equal(h.bubble.hidden, true);
  h.visibility(false);
  assert.equal(h.bubble.dataset.mpuThinkSource, "timer");
  h.ctx.asleep = true;
  h.advance(1000);
  assert.equal(h.bubble.dataset.mpuThinkSource, "timer");
  h.timer.cancel();
  assert.equal(h.bubble.hidden, true);
  assert.equal(h.restarts, 1);
}

{
  const h = setup();
  h.timer.start("tea");
  h.ctx.mpuShowThinkBubble("Still thinking", { source: "llm" });
  h.advance(180000);
  assert.equal(h.timer.getState().completed, true);
  assert.equal(h.lines.length, 0);
  assert.equal(h.bubble.textContent, "Still thinking");
}

{
  // A reload ends reading, even when an older tab saved a tea timer first.
  const h = setup();
  h.timer.start("tea");
  h.timer.start("focus");
  const reload = setup({ disk: h.disk, now: initialTime + 10000 });
  assert.equal(reload.timer.isQuiet(), false);
  assert.equal(reload.timer.getState(), null);
}

{
  // The rest timers end on their own and say a line when the bubble is free.
  for (const [kind, ms, line] of [["break", 900000, "そろそろ続きにしようか。"], ["focus", 1800000, "そろそろ一休みしようか。"]]) {
    const h = setup();
    h.timer.start(kind);
    assert.equal(h.bubble.hidden, true, kind);
    h.advance(ms - 1000);
    assert.equal(h.timer.isQuiet(), true, kind);
    h.advance(1000);
    assert.equal(h.timer.isQuiet(), false, kind);
    assert.equal(h.timer.getState(), null, kind);
    assert.deepEqual(h.lines, [line], kind);
    h.finishTyping();
    assert.equal(h.restarts, 1, kind);
  }
}

{
  const h = setup();
  h.timer.start("tea");
  const reload = setup({ disk: h.disk, now: initialTime + 10000 });
  assert.equal(reload.timer.getState().seconds, 170);
  assert.equal(reload.bubble.textContent, "紅茶… 2:50");
  reload.visibility(true);
  reload.jump(170000);
  reload.visibility(false);
  assert.equal(reload.timer.getState().completed, true);
  assert.equal(reload.timer.isQuiet(), false);
  assert.equal(reload.lines.length, 0);
  assert.equal(reload.disk.has(storageKey), false);
}

{
  const disk = new Map();
  disk.set(storageKey, JSON.stringify({ v: 1, kind: "focus", startedAt: 0, endAt: 1500000 }));
  const expired = setup({ disk });
  assert.equal(expired.timer.getState(), null);
  assert.equal(expired.lines.length, 0);
  assert.equal(disk.has(storageKey), false);
  disk.set(storageKey, '{"v":1,"kind":"constructor","startedAt":0,"endAt":1}');
  const invalid = setup({ disk });
  assert.equal(invalid.timer.getState(), null);
  assert.equal(disk.has(storageKey), false);

  const h = setup({ denied: true });
  h.ctx.mpuAutoTalk = false;
  h.timer.start("tea");
  assert.equal(h.timer.getState().temporary, true);
  h.advance(180000);
  assert.equal(h.timer.getState().completed, true);
  assert.equal(h.restarts, 0);
  assert.equal(h.lines.length, 0);
}

{
  // A shell with a read sequence sways every 1-3 minutes while idle (Math.random() is 0: 60 s).
  const h = setup();
  const sways = [];
  const frieren = h.ctx.mpuFrierenManager;
  assert.equal(h.queue.size, 0, "no sway schedule without a read sequence");
  frieren.frierenSequences = { read: [{}] };
  frieren.playFrierenReadAnimation = () => { sways.push(h.ctx.Date.now()); return true; };
  h.timer.updateReading();
  h.advance(59999);
  assert.equal(sways.length, 0);
  h.advance(1);
  assert.deepEqual(sways, [initialTime + 60000]);
  h.timer.updateReading();
  h.advance(60000);
  assert.equal(sways.length, 2, "an earlier updateReading call does not push the next sway back");

  // Not while the dialogue is busy, asleep, hidden, or with reduced motion.
  h.ctx.mpuChatModeActive = true;
  h.advance(60000);
  h.ctx.mpuChatModeActive = false;
  h.ctx.asleep = true;
  h.advance(60000);
  h.ctx.asleep = false;
  assert.equal(sways.length, 2);
  h.motion.matches = true;
  h.motion.update();
  assert.equal(h.queue.size, 0);
  h.motion.matches = false;
  h.motion.update();
  h.visibility(true);
  h.advance(60000);
  assert.equal(sways.length, 2);
  h.visibility(false);
  h.advance(60000);
  assert.equal(sways.length, 3);

  // A reading timer replaces the idle schedule and alternates page turns with sways.
  const swaysBefore = sways.length;
  h.timer.start("focus");
  const readStart = h.ctx.Date.now();
  h.advance(60000);
  assert.deepEqual(h.flips, [readStart + 15000, readStart + 45000]);
  assert.deepEqual(sways.slice(swaysBefore), [readStart + 30000, readStart + 60000]);

  // A sway that cannot start yields that turn to a page turn.
  frieren.playFrierenReadAnimation = () => false;
  h.advance(30000);
  assert.deepEqual(h.flips.slice(2), [readStart + 75000, readStart + 90000]);

  // After the reading timer, the idle sway schedule comes back.
  frieren.playFrierenReadAnimation = () => { sways.push(h.ctx.Date.now()); return true; };
  h.timer.cancel();
  const cancelledAt = h.ctx.Date.now();
  const before = sways.length;
  h.advance(60000);
  assert.deepEqual(sways.slice(before), [cancelledAt + 60000]);

  // Switching to a character without the sequence ends the schedule.
  delete frieren.frierenSequences;
  h.ctx.mpuCharacterGeneration++;
  h.timer.updateReading();
  assert.equal(h.queue.size, 0);
}

console.log("Secret Grimoire hourglass tests passed (deadline, storage, reading and reminder ownership).");
