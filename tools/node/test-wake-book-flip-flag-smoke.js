/**
 * Wake book-flip flag smoke test.
 *
 * js/ukagaka-chat-events.js の OK ボタン処理を vm 上で動かし、睡眠中に OK で起こした時の
 * 「次の手動翻書を略過」旗標が、喚醒動画の途中で対話モードを出入りした場合に立て直されないことを確かめる。
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "../..");
const source = fs.readFileSync(path.join(root, "js/ukagaka-chat-events.js"), "utf8");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function createHarness() {
  const handlers = {};
  let pendingWakeCallback = null;
  const timers = [];

  const jQuery = (selector) => {
    if (typeof selector === "object") {
      return { ready: (callback) => callback() };
    }
    return {
      on: (event, handler) => {
        handlers[`${selector}:${event}`] = handler;
      },
      fadeOut: (duration, callback) => callback(),
    };
  };

  const windowStub = {
    mpuChatGeneration: 0,
    mpuChatHistory: [],
    mpuSkipNextManualBookFlip: false,
    mpuCanvasManager: {
      isCharacterMode: true,
      hasWakeUpAnimation: () => true,
      triggerCharacterAnimation: (skipBookFlip, callback) => {
        pendingWakeCallback = callback;
      },
    },
  };

  const context = vm.createContext({
    window: windowStub,
    document: {},
    jQuery,
    mpuLogger: { logL() {}, logF() {} },
    mpuIsInteractionDialogActive: () => false,
    mpuMessageBlocking: false,
    mpuChatModeActive: true,
    mpu_isUnawokenSleepMode: () => true,
    mpu_send_wake_up_request: () => Promise.resolve(true),
    mpu_sendUserMessage: () => {},
    mpu_nextmsg: () => {},
    startAutoTalk: () => {},
    setTimeout: (callback, delay) => {
      timers.push({ callback, delay });
      return timers.length;
    },
    Date,
    Promise,
  });
  vm.runInContext(source, context);

  return {
    windowStub,
    clickOk: () => handlers["#mpu_ok_btn:click"]({ preventDefault() {} }),
    finishWakeAnimation: () => {
      const callback = pendingWakeCallback;
      pendingWakeCallback = null;
      callback();
    },
    // mpu_toggleChatMode() の該当部分：世代を進めて旗標を消す
    toggleChatMode: () => {
      windowStub.mpuChatGeneration += 1;
      windowStub.mpuSkipNextManualBookFlip = false;
      windowStub.mpuSkipBookFlipExpireToken = null;
    },
  };
}

// 動画の途中で対話モードを抜けた：完了回呼が旗標を立て直してはいけない
{
  const h = createHarness();
  h.clickOk();
  h.toggleChatMode();
  h.finishWakeAnimation();
  assert(
    h.windowStub.mpuSkipNextManualBookFlip === false,
    "leaving chat mode during the wake animation must keep the skip-flip flag cleared",
  );
}

// 世代が変わらなければ従来どおり旗標を立てる
{
  const h = createHarness();
  h.clickOk();
  h.finishWakeAnimation();
  assert(h.windowStub.mpuSkipNextManualBookFlip === true, "an uninterrupted wake must still set the skip-flip flag");
  assert(h.windowStub.mpuSkipBookFlipExpireToken !== null, "the flag must still get its 8 s expiry");
}

console.log("wake book-flip flag smoke: ok");
