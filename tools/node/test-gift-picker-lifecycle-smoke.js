/**
 * Gift picker lifecycle smoke test.
 *
 * ghost/Frieren/frieren-interactions.js の setupGiftPicker() / unbindFrierenContainerEvents() を
 * 最小の偽 DOM 上で動かし、キャラクター切り替え時に 🎁 ボタン・ピッカー・document／入力コンテナの
 * リスナー・observer がすべて撤去され、フリーレンに戻った時に作り直されることを確かめる。
 */

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "../..");
const source = fs.readFileSync(path.join(root, "ghost/Frieren/frieren-interactions.js"), "utf8");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/** addEventListener / removeEventListener を数えるだけのイベントターゲット。 */
function listenerTarget(target) {
  target.listeners = [];
  target.addEventListener = (type, handler, options) => {
    target.listeners.push({ type, handler, capture: options === true || Boolean(options && options.capture) });
  };
  target.removeEventListener = (type, handler, options) => {
    const capture = options === true || Boolean(options && options.capture);
    const index = target.listeners.findIndex(
      (entry) => entry.type === type && entry.handler === handler && entry.capture === capture,
    );
    if (index >= 0) target.listeners.splice(index, 1);
  };
  return target;
}

function createHarness() {
  const byId = new Map();

  function element(tag) {
    const node = listenerTarget({
      tagName: tag.toUpperCase(),
      children: [],
      parent: null,
      attributes: {},
      hidden: false,
      classList: { add() {} },
      setAttribute(name, value) {
        this.attributes[name] = String(value);
        if (name === "id") this.id = String(value);
      },
      append(...nodes) {
        nodes.forEach((child) => {
          child.parent = this;
          this.children.push(child);
          if (child.id) byId.set(child.id, child);
        });
      },
      appendChild(child) {
        this.append(child);
      },
      replaceChildren(...nodes) {
        this.children = [];
        this.append(...nodes);
      },
      replaceWith() {},
      querySelector() {
        return null;
      },
      focus() {},
      remove() {
        if (this.parent) {
          this.parent.children = this.parent.children.filter((child) => child !== this);
          this.parent = null;
        }
        if (this.id && byId.get(this.id) === this) byId.delete(this.id);
      },
    });
    return node;
  }

  const input = element("input");
  input.id = "mpu_user_input";
  byId.set(input.id, input);
  const container = element("div");
  container.id = "ukagaka_chat_input";
  byId.set(container.id, container);

  const observers = [];
  class FakeMutationObserver {
    constructor(callback) {
      this.callback = callback;
      this.connected = false;
      observers.push(this);
    }
    observe() {
      this.connected = true;
    }
    disconnect() {
      this.connected = false;
    }
  }

  const document = listenerTarget({
    getElementById: (id) => byId.get(id) || null,
    createElement: element,
  });

  let labelSyncs = 0;
  const manager = {};
  const windowStub = {
    mpuFrierenManager: manager,
    mpuPersonalityItems: {
      itemsBaseUrl: "https://example.test/items/",
      items: [
        { id: "merkur_pudding", name: "メルクーアプリン", image: "pudding.png" },
        { id: "grimoire", name: "魔導書", image: "grimoire.png" },
      ],
    },
    mpuSyncOkButtonLabel: () => {
      labelSyncs += 1;
    },
  };

  const context = vm.createContext({
    window: windowStub,
    document,
    MutationObserver: FakeMutationObserver,
    String,
    Array,
    Math,
  });
  vm.runInContext(source, context);

  return {
    manager,
    document,
    container,
    observers,
    labelSyncs: () => labelSyncs,
  };
}

const h = createHarness();

h.manager.setupGiftPicker();
assert(h.document.getElementById("mpu_gift_picker_button"), "setup must add the 🎁 button");
assert(h.document.getElementById("mpu_gift_picker"), "setup must add the picker");
assert(h.document.listeners.length === 3, `setup must add 3 document listeners, got ${h.document.listeners.length}`);
assert(h.container.listeners.length === 1, "setup must add the capture keydown on the chat input container");
assert(h.observers.length === 1 && h.observers[0].connected, "setup must observe the picker's hidden attribute");

// 同じキャラクターで二重に呼ばれても増えない
h.manager.setupGiftPicker();
assert(h.document.listeners.length === 3, "a second setup without teardown must not add listeners");

// 別キャラクターへ切り替え
const syncsBefore = h.labelSyncs();
h.manager.unbindFrierenContainerEvents();
assert(!h.document.getElementById("mpu_gift_picker_button"), "teardown must remove the 🎁 button");
assert(!h.document.getElementById("mpu_gift_picker"), "teardown must remove the picker");
assert(h.container.children.length === 0, "the chat input container must be left empty");
assert(h.document.listeners.length === 0, "teardown must remove every document listener");
assert(h.container.listeners.length === 0, "teardown must remove the container listener");
assert(!h.observers[0].connected, "teardown must disconnect the observer");
assert(h.labelSyncs() === syncsBefore + 1, "teardown must resync the OK button label");

// 二重撤去は何もしない
h.manager.unbindFrierenContainerEvents();
assert(h.document.listeners.length === 0, "a second teardown must be a no-op");

// フリーレンに戻ると作り直される
h.manager.setupGiftPicker();
assert(h.document.getElementById("mpu_gift_picker_button"), "returning to Frieren must rebuild the 🎁 button");
assert(h.document.listeners.length === 3, "returning to Frieren must rebind exactly 3 document listeners");
assert(h.container.listeners.length === 1, "returning to Frieren must rebind the container listener");
assert(h.observers.length === 2 && h.observers[1].connected, "returning to Frieren must observe the new picker");

console.log("gift picker lifecycle smoke: ok");
