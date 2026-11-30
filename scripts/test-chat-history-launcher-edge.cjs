"use strict";
// 채팅 이어보기 '이전 채팅' 런처의 상단 판정(isChatHistoryAtNativeOldestEdge)이 런처 자신의 높이로 뒤집히지 않는지 본다.
// 런처는 채팅 목록 위 같은 세로 줄에 끼어, 보이면 스크롤 칸이 44px 줄고 maxScroll 이 그만큼 커진다. 예전에는 상단 근처에서
// 보임 → 상단 아님 → 숨김 → 상단 → 보임이 0.2초마다 되풀이돼 런처와 그 위아래가 깜빡였다(실측 maxScroll 18 ↔ 62).
const assert = require("assert");
const vm = require("vm");
const { readFileSync } = require("fs");

const source = readFileSync("src/content.js", "utf8");
const match = source.match(/\n {2}function isChatHistoryAtNativeOldestEdge\(\) \{[\s\S]*?\n {2}\}\n/);
assert.ok(match, "isChatHistoryAtNativeOldestEdge");

function run({ reverse = true, scrollTop, scrollHeight, clientHeight, launcherShown }) {
  const sandbox = {
    chatHistoryNativeScrollElement: { isConnected: true, scrollTop, scrollHeight, clientHeight },
    chatHistoryObservedRowParent: { isConnected: true },
    chatHistoryNativeColumnReverse: reverse,
    chatHistoryLauncher: { hidden: !launcherShown, isConnected: true, offsetHeight: launcherShown ? 30 : 0 },
    getComputedStyle: () => ({ marginTop: "7px", marginBottom: "7px" }),
  };
  vm.runInNewContext(`${match[0]}\nthis.result = isChatHistoryAtNativeOldestEdge();`, sandbox);
  return sandbox.result;
}

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`  ok - ${name}`); };

test("짧은 목록 상단: 런처가 보인 뒤에도(칸 44px 줄어듦) 계속 상단으로 본다", () => {
  // 실측 값: 런처 숨김 scrollHeight 388 / clientHeight 370, 보임 clientHeight 326
  assert.strictEqual(run({ scrollTop: 0, scrollHeight: 388, clientHeight: 370, launcherShown: false }), true);
  assert.strictEqual(run({ scrollTop: 0, scrollHeight: 388, clientHeight: 326, launcherShown: true }), true);
});

test("column-reverse 상단 근처(48px 안): 보임 전후가 같다", () => {
  // 숨김 maxScroll 1000, 지금 -960(상단까지 40px) → 상단. 보이면 maxScroll 1044 지만 런처 몫을 빼면 같다.
  assert.strictEqual(run({ scrollTop: -960, scrollHeight: 1500, clientHeight: 500, launcherShown: false }), true);
  assert.strictEqual(run({ scrollTop: -960, scrollHeight: 1500, clientHeight: 456, launcherShown: true }), true);
});

test("상단에서 멀면 런처가 보이든 말든 상단이 아니다", () => {
  assert.strictEqual(run({ scrollTop: -400, scrollHeight: 1500, clientHeight: 500, launcherShown: false }), false);
  assert.strictEqual(run({ scrollTop: -400, scrollHeight: 1500, clientHeight: 456, launcherShown: true }), false);
});

test("일반 방향 목록은 scrollTop 48 이하가 상단", () => {
  assert.strictEqual(run({ reverse: false, scrollTop: 30, scrollHeight: 1500, clientHeight: 456, launcherShown: true }), true);
  assert.strictEqual(run({ reverse: false, scrollTop: 300, scrollHeight: 1500, clientHeight: 500, launcherShown: false }), false);
});

console.log(`전부 통과 (${passed})`);
