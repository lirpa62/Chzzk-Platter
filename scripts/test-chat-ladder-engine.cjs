// 사다리 타기 엔진: 입력·경로·짝의 유일성·공개 시각·중복 실행·사본 격리.
"use strict";
const assert = require("node:assert/strict");
require("../src/chatLadderEngine.js");
const L = globalThis.CheeseChatLadderEngine;
let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`  PASS ${name}`); }
const config = (n = 3) => ({ title: "가짜 팀 정하기", rows: Array.from({ length: n }, (_, i) => ({ name: `가짜참가${i + 1}`, result: `가짜결과${i + 1}` })) });
function rng(seed) { return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296); }

test("입력 개수·빈 이름·빈 결과를 검사한다", () => {
  for (const v of [null, {}, config(1), config(17), { rows: [{ name: "가짜", result: "" }, { name: "가짜둘", result: "가짜결과" }] }]) {
    assert.ok(L.configError(v));
    assert.equal(L.build(L.createLadder(), v), false);
  }
  assert.equal(L.configError(config(16)), "");
  assert.equal(L.configError({ rows: [{ name: 4, result: "가짜" }, { name: "가짜", result: "가짜" }] }) !== "", true);
});
test("입력과 목록을 길이·개수 한도 안에서 다듬는다", () => {
  const v = L.normalizeConfig({ title: "  가짜   제목  ", rows: [...config(20).rows, null] });
  assert.equal(v.rows.length, 16);
  assert.equal(v.title, "가짜 제목");
  assert.equal(L.cleanText("가".repeat(40)).length, 30);
  const lists = L.normalizeLists([{ name: " 가짜 목록 ", ...config() }, { name: "가짜 목록", ...config(4) }, { name: "", ...config() }, null, { name: "가짜빈", rows: [] }]);
  assert.equal(lists.length, 1);
  assert.equal(lists[0].name, "가짜 목록");
  assert.equal(L.normalizeLists(Array.from({ length: 24 }, (_, i) => ({ name: `가짜${i}`, ...config() }))).length, 20);
});
test("2~16명, 씨앗 100개에서 가로줄은 겹치지 않고 모든 짝이 일대일이다", () => {
  for (let n = 2; n <= 16; n += 1) for (let seed = 0; seed < 100; seed += 1) {
    const s = L.createLadder();
    assert.ok(L.build(s, config(n), 1000, rng(seed)));
    const b = s.board;
    assert.deepEqual([...b.exits].sort((a, z) => a - z), Array.from({ length: n }, (_, i) => i));
    for (const row of b.rungs) for (let i = 0; i < row.length; i += 1) {
      assert.ok(row[i] >= 0 && row[i] < n - 1);
      if (i) assert.ok(row[i] - row[i - 1] > 1);
    }
    for (let i = 0; i < n; i += 1) {
      const p = L.trace(b, i);
      assert.deepEqual(p[0], { x: i, y: 0 });
      assert.deepEqual(p.at(-1), { x: b.exits[i], y: b.rungs.length + 1 });
      for (let j = 1; j < p.length; j += 1) {
        const a = p[j - 1], z = p[j];
        assert.ok(z.y >= a.y);
        assert.ok(z.x === a.x || (z.y === a.y && Math.abs(z.x - a.x) === 1));
        if (z.x !== a.x) assert.ok(b.rungs[z.y - 1].includes(Math.min(a.x, z.x)));
      }
    }
  }
});
test("같은 난수는 같은 사다리를 만들고 도착 순서는 처음 섞은 순서와 같다", () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const random = rng(seed), target = Array.from({ length: 16 }, (_, i) => i);
    for (let i = 15; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [target[i], target[j]] = [target[j], target[i]]; }
    const a = L.createLadder(), b = L.createLadder();
    L.build(a, config(16), 1000, rng(seed)); L.build(b, config(16), 1000, rng(seed));
    assert.deepEqual(a, b);
    target.forEach((person, exit) => assert.equal(a.board.exits[person], exit));
  }
});
test("한 명씩 공개하고 진행 중 실행·재생성을 거절한다", () => {
  const s = L.createLadder();
  assert.equal(L.reveal(s), false);
  L.build(s, config(), 0, rng(3));
  assert.ok(L.reveal(s, false, 1000));
  assert.deepEqual(s.runs, [{ index: 0, at: 1200 }]);
  assert.deepEqual(L.revealed(s, 4399), []);
  assert.equal(L.reveal(s, true, 4399), false);
  assert.equal(L.build(s, config(), 4399), false);
  assert.deepEqual(L.revealed(s, 4400), [0]);
  assert.ok(L.reveal(s, false, 4400));
  assert.deepEqual(s.runs.map((r) => r.index), [0, 1]);
});
test("모두 공개는 남은 사람만 같은 시각에 시작하고 늦게 연 창도 완료 상태를 얻는다", () => {
  const s = L.createLadder(); L.build(s, config(), 0, rng(1));
  L.reveal(s, false, 1000);
  assert.ok(L.reveal(s, true, 4400));
  assert.deepEqual(s.runs.map((r) => r.at), [1200, 4600, 4600]);
  assert.deepEqual(L.revealed(s, 999999), [0, 1, 2]);
  assert.equal(L.reveal(s, true, 999999), false);
  assert.ok(L.build(s, config(2), 999999, rng(4)));
  assert.equal(s.board.id, 2); assert.deepEqual(s.runs, []);
});
test("사본·입력·저장 목록 사이에 진행 상태가 섞이지 않는다", () => {
  const s = L.createLadder(), c = config(); L.build(s, c, 0, rng(2));
  c.rows[0].name = "가짜바꿈";
  const snap = L.snapshot(s); snap.board.rows[0].name = "가짜사본"; snap.board.rungs[0].push(99); snap.runs.push({ index: 99, at: 0 });
  assert.equal(s.board.rows[0].name, "가짜참가1"); assert.equal(s.runs.length, 0);
  assert.deepEqual(Object.keys(L.normalizeLists([{ name: "가짜", ...s.board, runs: [{ index: 0, at: 0 }] }])[0]).sort(), ["name", "rows", "title"]);
  assert.deepEqual(L.trace(s.board, -1), []); assert.equal(L.snapshot(null), null);
});
test("설정 백업 값 검사는 엔진과 같은 목록을 만들고 진행 상태를 버린다", () => {
  const fs = require("node:fs"), vm = require("node:vm");
  const source = fs.readFileSync(require("node:path").join(__dirname, "../src/settings.js"), "utf8");
  const extract = (name) => source.match(new RegExp("  function " + name + "\\([\\s\\S]*?\\n  }"))[0];
  const api = {};
  vm.runInNewContext(extract("normalizeChatLadderConfig") + extract("normalizeWatchTimeFullData") + extract("normalizeImportedSettingValue") + "; api.data = normalizeWatchTimeFullData; api.setting = normalizeImportedSettingValue;", { api });
  const data = [{ name: " 가짜   목록 ", ...config(20), runs: [{ index: 0, at: 1000 }], rungs: [[1]] }, { name: "가짜 목록", ...config() }, { name: "가짜빈", rows: [{ name: "", result: "" }] }];
  assert.deepEqual(JSON.parse(JSON.stringify(api.data("cheeseChatLadderLists", data))), L.normalizeLists(data));
  const draft = api.data("cheeseChatLadder", { ...config(), list: " 가짜 목록 ", board: {}, runs: [] });
  assert.deepEqual(Object.keys(draft).sort(), ["list", "rows", "title"]);
  assert.equal(draft.list, "가짜 목록");
  assert.equal(api.data("cheeseChatLadder", []), undefined);
  assert.equal(api.data("cheeseChatLadderLists", [null, {}]), undefined);
  assert.equal(api.setting("cheeseChatLadderObsBg", "chroma"), "chroma");
  assert.equal(api.setting("cheeseChatLadderObsBg", "가짜"), undefined);
  assert.equal(api.setting("cheeseChatLadderObsScale", 90), 90);
  assert.equal(api.setting("cheeseChatLadderObsScale", 91), undefined);
  assert.equal(api.setting("cheeseChatLadderObsSize", "custom"), "custom");
  assert.equal(api.setting("cheeseChatLadderObsCustomSize", { width: 100, height: 200 }), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(api.setting("cheeseChatLadderObsCustomSize", { width: 600, height: 500 }))), { width: 600, height: 500 });
});
console.log(`\n${passed}개 묶음 통과`);
