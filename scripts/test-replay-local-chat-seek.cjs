"use strict";
// 재생 위치를 옮겨 치지직 채팅 목록이 비어 있는 동안에는 로컬 채팅도 거둔다.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const path = require("node:path");
const { readFileSync } = require("node:fs");
const read = (file) => readFileSync(path.join(__dirname, "..", file), "utf8");
const source = read("src/replayLocalChat.js");
const watch = read("src/multiviewWatch.js");
let passed = 0;
const check = (ok, label) => { assert.ok(ok, label); passed += 1; console.log(`  PASS ${label}`); };

const start = source.indexOf("    const NATIVE_WAIT_MS");
const end = source.indexOf("    function reconcileRows()");
assert.ok(start > 0 && end > start);
const T = { now: 1000, native: 0, local: 2, loading: false, timers: [], reconciles: 0 };
const row = (local) => ({ matches: () => true, hasAttribute: () => local });
vm.runInNewContext(`
  const ROW_SELECTOR = "", LOCAL_ROW_ATTR = "";
  const Date = { now: () => T.now };
  const window = { setTimeout: (fn, ms) => { T.timers.push({ fn, at: T.now + ms }); return T.timers.length; } };
  const activeAside = { isConnected: true, querySelector: () => (T.loading ? {} : null) };
  const activeList = { get children() { return T.rows(); } };
  const scheduleReconcile = () => { T.reconciles += 1; };
  ${source.slice(start, end)}
  T.hold = shouldHoldLocalRows; T.seek = waitForNativeRows; T.sent = () => { nativeWaitUntil = 0; };
`, { T, Boolean });
T.rows = () => [...Array(T.native).fill(row(false)), ...Array(T.local).fill(row(true))];
const pass = (ms) => {
  T.now += ms;
  const due = T.timers.filter((timer) => timer.at <= T.now);
  T.timers = T.timers.filter((timer) => timer.at > T.now);
  due.forEach((timer) => timer.fn());
};

check(T.hold() === false, "채팅이 없는 다시보기에서는 내 채팅을 그대로 보인다");
T.native = 16; T.seek();
check(T.hold() === false, "치지직 채팅이 있으면 옮긴 직후라도 거두지 않는다");
T.native = 0; T.loading = true;
check(T.hold() === true, "목록이 비고 로딩 표시가 뜨면 거둔다");
pass(3000); T.hold(); T.loading = false;
pass(1700);
check(T.hold() === true, "로딩 표시가 사라진 뒤에도 치지직 채팅이 붙을 때까지 기다린다");
T.native = 16;
check(T.hold() === false, "치지직 채팅이 붙으면 함께 돌아온다");

pass(9000); // 앞에서 걸어 둔 타이머를 흘려보낸다
T.native = 0; T.reconciles = 0; T.seek();
assert.equal(T.hold(), true);
pass(4100);
check(T.reconciles === 1 && T.hold() === false,
  "채팅이 없는 구간이면 기다린 뒤 멈춘 영상에서도 스스로 다시 보인다");
T.seek(); assert.equal(T.hold(), true); T.sent();
check(T.hold() === false, "방금 쓴 채팅은 기다리지 않고 보인다");

check(/if \(shouldHoldLocalRows\(\)\) \{\s*removeRows\(\);\s*return;/.test(source) &&
  /"seeking", whileAttached\(\(\) => \{\s*waitForNativeRows\(\);/.test(source) &&
  /"seeked", whileAttached\(waitForNativeRows\)/.test(source), "재생 위치를 옮길 때와 옮긴 뒤에 기다리기 시작한다");
check(/const loadingArchived = snapshot\.status === "loading" && !archived\.length;\s*const local = vodLocalChatEnabled && !loadingArchived\s*\?/.test(watch),
  "멀티뷰 다시보기도 채팅을 새로 받는 동안에는 내 채팅을 거둔다");
console.log(`\n전부 통과(${passed}개)`);
