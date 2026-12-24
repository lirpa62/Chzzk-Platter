// 헤더가 비좁아 숨긴 라운지 소식 버튼을 다시 맞출 때(ensureLoungeButton) 숨김 표시를 지우지 않는다.
// 예전: 맞출 때마다 className 을 새로 써서 숨김이 풀리고 다음 프레임에 다시 숨겼다. 그 사이 왼쪽 버튼들이 44px 밀렸다.
// 재생목록 버튼 두 개가 헤더에 있으면 비좁아지고, 그 위에 마우스를 올려 카드가 뜨면 이 함수가 계속 불려 끝없이 깜빡였다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "content.js"), "utf8");
const at = source.indexOf("\n  function ensureLoungeButton() {");
assert.ok(at > 0, "ensureLoungeButton");
const fn = source.slice(at, source.indexOf("\n  }\n", at) + 4);

let writes = 0;
const el = (cls = "") => {
  const node = { parentElement: null, nextElementSibling: null, dataset: {}, attrs: {}, addEventListener() {}, setAttribute(k, v) { this.attrs[k] = v; },
    querySelector: () => ({}), appendChild(child) { child.parentElement = this; }, insertAdjacentElement(_, item) { this.nextElementSibling = item; item.parentElement = this.parentElement; } };
  let value = cls;
  Object.defineProperty(node, "className", { get: () => value, set: (v) => { value = v; writes += 1; } });
  node.classList = { [Symbol.iterator]: () => value.split(/\s+/).filter(Boolean)[Symbol.iterator](), contains: (name) => value.split(/\s+/).includes(name), toggle() {} };
  return node;
};
const HIDDEN = /HEADER_LOUNGE_RESPONSIVE_HIDDEN_CLASS =\s*"([^"]+)"/.exec(source)[1];
const box = el("_box_1");
const inboxItem = el("_item_1");
inboxItem.parentElement = box;
const inbox = el("_btn_1");
inbox.closest = () => inboxItem;
let button = null;
const ctx = vm.createContext({ Array, Boolean, String, HEADER_LOUNGE_RESPONSIVE_HIDDEN_CLASS: HIDDEN, LOUNGE_BUTTON_ID: "lounge", LOUNGE_MODAL_ID: "modal",
  featureFlagsLoaded: true, featureFlags: { loungeNews: false },
  document: { documentElement: el(), getElementById: (id) => (id === "header" ? el() : id === "lounge" ? button : null), createElement: () => el() },
  findHeaderInboxButton: () => inbox, isInsideProfilePopover: () => false, syncPeriodicNewsRefresh() {}, syncHeaderInboxCommunityDot() {}, removeLoungeButton() {},
  closeLoungeModal() {}, openLoungeModal() {}, setNativeButtonTip() {}, syncLoungeDot() {}, scheduleHeaderNavFit() {} });
vm.runInContext(`${fn}\nthis.ensure = ensureLoungeButton;`, ctx);

ctx.ensure();
const item = inboxItem.nextElementSibling;
button = item && Object.assign(el("_btn_1"), { parentElement: item, id: "lounge" });
assert.equal(item.className, "_item_1 cheese-lounge-header-item");
console.log("  PASS 수신함 오른쪽에 수신함과 같은 클래스로 둔다");
item.className += ` ${HIDDEN}`; // 헤더 맞춤이 자리가 모자라 숨겼다
ctx.ensure();
assert.ok(item.classList.contains(HIDDEN), "숨김 표시가 지워졌다");
console.log("  PASS 비좁아 숨긴 표시는 다시 맞춰도 남는다");
writes = 0;
const before = item.className;
ctx.ensure();
assert.equal(item.className, before);
console.log("전부 통과");
