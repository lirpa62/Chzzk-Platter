"use strict";
// '이전 채팅' 패널에 들어갈 저장 채팅 고르기(getChatHistoryPanelItems): 채팅창 맨 위 채팅보다 오래된 것만.
// 예전에는 '지금 채팅창에 없는 ID'만 빼서, 위로 올릴 때 치지직이 새로 그린 줄 중 아직 ID 가 없는 줄의 저장분
// (채팅창 맨 위보다 새 채팅)이 패널 끝에 섞였다.
const assert = require("assert");
const vm = require("vm");
const { readFileSync } = require("fs");

const source = readFileSync("src/content.js", "utf8");
const grab = (name) => {
  const match = source.match(new RegExp(`\\n {2}function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n {2}\\}\\n`));
  assert.ok(match, name);
  return match[0];
};

// 가짜 채팅 줄: id·시각 속성만 있다.
function row({ id, time, history = false }) {
  const attrs = {};
  if (id) attrs["data-cheese-history-id"] = id;
  if (time) attrs["data-cheese-history-epoch-ms"] = String(time);
  if (history) attrs["data-cheese-chat-history"] = "1";
  return {
    getAttribute: (name) => (name in attrs ? attrs[name] : null),
    hasAttribute: (name) => name in attrs,
    querySelector: () => null,
  };
}

function pick(nativeRows, buffer) {
  const sandbox = {
    CHAT_HISTORY_MARK: "data-cheese-chat-history",
    CHAT_HISTORY_EPOCH_MARK: "data-cheese-history-epoch-ms",
    CHAT_HISTORY_ID_MARK: "data-cheese-history-id",
    chatHistoryObservedRowParent: { isConnected: true },
    chatHistoryBuffer: buffer,
    chatHistoryRows: () => nativeRows,
    normalizeChatHistoryId: (v) => String(v || ""),
    normalizeChatHistoryItems: (items) => items.slice().sort((a, b) => a.time - b.time),
    isStoredChatMissionHtml: () => false,
  };
  vm.runInNewContext(
    `${grab("currentChatHistoryNativeIds")}\n${grab("currentChatHistoryNativeOldestTime")}\n${grab("getChatHistoryPanelItems")}\nthis.out = getChatHistoryPanelItems().map((i) => i.id).join(",");`,
    sandbox,
  );
  return sandbox.out;
}

const T = (m, s = 0) => Date.UTC(2026, 10, 30, 12, m, s); // 21:mm KST 쯤
let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`  ok - ${name}`); };

test("채팅창 맨 위(21:15)보다 오래된 저장 채팅만, ID 가 아직 없는 줄의 저장분(21:20)은 뺀다", () => {
  const buffer = [
    { id: "a", time: T(10), html: "" },
    { id: "b", time: T(14), html: "" },
    { id: "c", time: T(15), html: "" }, // 채팅창 맨 위
    { id: "d", time: T(20), html: "" }, // 채팅창에 있지만 줄에 ID 가 아직 없다
    { id: "e", time: T(25), html: "" },
  ];
  const native = [row({ id: "c", time: T(15) }), row({ time: T(20) }), row({ id: "e", time: T(25) })];
  assert.strictEqual(pick(native, buffer), "a,b");
});

test("채팅창 줄 시각을 모르면 예전처럼 ID 로만 뺀다", () => {
  const buffer = [{ id: "a", time: T(10), html: "" }, { id: "c", time: T(15), html: "" }];
  assert.strictEqual(pick([row({ id: "c" })], buffer), "a");
});

test("패널에 다시 그린 '이전 채팅' 줄은 채팅창 맨 위 계산에 넣지 않는다", () => {
  const buffer = [{ id: "a", time: T(10), html: "" }, { id: "b", time: T(12), html: "" }, { id: "c", time: T(15), html: "" }];
  const native = [row({ id: "a", time: T(10), history: true }), row({ id: "c", time: T(15) })];
  assert.strictEqual(pick(native, buffer), "a,b");
});

console.log(`전부 통과 (${passed})`);
