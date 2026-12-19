const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const script = fs.readFileSync(
  path.join(__dirname, "../src/multiviewTooltip.js"),
  "utf8",
);
const listeners = new Map();
const windowListeners = new Map();

class FakeElement {
  constructor(attributes = {}) {
    this.attributes = new Map(Object.entries(attributes));
    this.style = {};
    this.hidden = false;
    this.isConnected = true;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  setAttribute(name, value) {
    this.attributes.set(name, value);
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  toggleAttribute(name, force) {
    if (force) this.attributes.set(name, "");
    else this.attributes.delete(name);
    return Boolean(force);
  }

  closest(selector) {
    if (selector === "#mvChat") return this.inChat ? {} : null;
    return selector === "[data-tooltip]" && this.hasAttribute("data-tooltip")
      ? this
      : null;
  }

  matches(selector) {
    if (selector === ":focus-visible") return this.focusVisible === true;
    return selector.startsWith("button,");
  }

  contains(node) {
    return node === this;
  }

  getBoundingClientRect() {
    return { left: 100, right: 140, top: 100, bottom: 120, width: 40, height: 20 };
  }
}

const tooltip = new FakeElement();
tooltip.getBoundingClientRect = () => ({ width: 80, height: 24 });
const document = {
  body: { appendChild() {} },
  documentElement: { clientWidth: 1000, clientHeight: 800 },
  createElement: () => tooltip,
  getElementById: () => null,
  addEventListener(type, callback) {
    listeners.set(type, callback);
  },
};
const window = {
  addEventListener(type, callback) {
    windowListeners.set(type, callback);
  },
};

vm.runInNewContext(script, {
  Element: FakeElement,
  document,
  window,
  getComputedStyle: () => ({ display: "inline" }),
  MutationObserver: class {
    observe() {}
  },
});

const button = new FakeElement({ "data-tooltip": "모든 방송에서 인기 정렬" });
listeners.get("pointerover")({ target: button, relatedTarget: null });
assert.equal(tooltip.hidden, false, "포인터 진입 시 툴팁을 표시한다");

listeners.get("focusin")({ target: button });
listeners.get("pointerup")({ target: button });
assert.equal(tooltip.hidden, true, "포인터를 놓으면 툴팁을 닫는다");
listeners.get("click")({ target: button });
assert.equal(tooltip.hidden, true, "클릭하면 포커스가 남아도 툴팁을 닫는다");
windowListeners.get("resize")();
assert.equal(tooltip.hidden, true, "목록 갱신 중 위치 계산이 발생해도 툴팁을 다시 열지 않는다");

listeners.get("pointerout")({ target: button, relatedTarget: {} });
listeners.get("pointerover")({ target: button, relatedTarget: null });
assert.equal(tooltip.hidden, false, "버튼을 벗어난 뒤 다시 진입하면 툴팁을 표시한다");

// 크게 보기: 누른 뒤 칸 플레이어(iframe)에서 돌아온 포커스로 focusin 이 한 번 더 와도
// 닫아 둔 툴팁('원래 크기로')을 다시 열지 않는다(마우스 포커스는 :focus-visible 아님).
const expand = new FakeElement({ "data-tooltip": "크게 보기" });
listeners.get("pointerover")({ target: expand, relatedTarget: null });
listeners.get("focusin")({ target: expand });
listeners.get("pointerup")({ target: expand });
listeners.get("click")({ target: expand });
expand.setAttribute("data-tooltip", "원래 크기로 (Esc)");
listeners.get("focusin")({ target: expand });
assert.equal(tooltip.hidden, true, "누른 뒤 마우스 포커스로 다시 오는 focusin 은 툴팁을 열지 않는다");
listeners.get("pointerout")({ target: expand, relatedTarget: {} });
assert.equal(tooltip.hidden, true, "마우스가 떠나면 닫힌 채로 남는다");

// 키보드로 옮긴 포커스(:focus-visible)는 예전처럼 툴팁을 띄운다.
const keyboardButton = new FakeElement({ "data-tooltip": "메인으로" });
keyboardButton.focusVisible = true;
listeners.get("focusin")({ target: keyboardButton });
assert.equal(tooltip.hidden, false, "키보드 포커스에는 툴팁을 띄운다");
assert.equal(tooltip.textContent, "메인으로");
listeners.get("focusout")({ target: keyboardButton, relatedTarget: null });
assert.equal(tooltip.hidden, true, "키보드 포커스가 떠나면 닫는다");

// 채팅 패널 안(방송 시각 전환 등)의 말풍선만 테마 색 표시를 단다. 영상 칸 위는 어두운 색 그대로.
const chatButton = new FakeElement({ "data-tooltip": "재생 시간과 실제 방송 시각 전환" });
chatButton.inChat = true;
listeners.get("pointerover")({ target: chatButton, relatedTarget: null });
assert.equal(tooltip.hidden, false);
assert.equal(tooltip.hasAttribute("data-tone-chat"), true, "채팅 패널 안 말풍선은 테마 색");
listeners.get("pointerout")({ target: chatButton, relatedTarget: {} });
listeners.get("pointerover")({ target: button, relatedTarget: null });
assert.equal(tooltip.hasAttribute("data-tone-chat"), false, "채팅 밖으로 옮기면 표시를 뗀다");

console.log("multiview tooltip tests passed");
