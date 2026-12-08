// 항목 룰렛 엔진(chatWheelEngine.js): 넓이 비율대로 고르기·당첨 항목 빼고 다시·되돌리기·비율 글자·항목 다듬기.
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");

require(path.join(__dirname, "..", "src/chatWheelEngine.js"));
const W = globalThis.CheeseChatWheelEngine;

// 다듬기: 이름 30자·명령어 20자·넓이 0.01~1,000,000(소수 둘째 자리), 겹치거나 없는 id 는 새로, 30줄까지
{
  const items = W.normalizeItems([
    { id: "a", label: "  가짜  점심 ", command: "!점심", weight: "3" },
    { id: "a", label: "가짜저녁", weight: 0 },
    { label: "x".repeat(40), command: "y".repeat(30), weight: 0.001 },
    { id: "b", label: "", weight: 2000000 },
    null,
  ]);
  assert.equal(items.length, 4);
  assert.deepEqual(items[0], { id: "a", label: "가짜 점심", command: "!점심", weight: 3 });
  assert.notEqual(items[1].id, "a", "겹친 id 는 새로");
  assert.equal(items[1].weight, 1, "0 이하 넓이는 1");
  assert.equal(items[2].label.length, 30);
  assert.equal(items[2].command.length, 20);
  assert.equal(items[2].weight, 0.01, "가장 작은 넓이 0.01");
  assert.equal(items[3].weight, 1000000, "가장 큰 넓이");
  assert.equal(items[3].label, "", "이름 빈 줄도 남긴다(적는 중)");
  assert.equal(W.normalizeItems(Array.from({ length: 40 }, (_, i) => ({ label: `가짜${i}` }))).length, 30, "30줄까지");
}

// 넓이 비율대로: random 이 [0,1) 에서 칸 경계에 따라 고른다
{
  const wheel = W.createWheel();
  W.setItems(wheel, [
    { id: "a", label: "가짜점심", weight: 3 },
    { id: "b", label: "가짜저녁", weight: 1 },
    { id: "c", label: "", weight: 5 }, // 이름 없는 줄은 돌림판에 오르지 않는다
  ]);
  assert.equal(W.activeItems(wheel).length, 2);
  assert.ok(W.spinWheel(wheel, 1000, () => 0.74), "0.74 × 4 = 2.96 → 첫 칸(0~3)");
  assert.equal(wheel.spin.items[wheel.spin.pick].id, "a");
  assert.deepEqual(wheel.spin.counts, [3, 1]);
  assert.ok(wheel.spin.offset >= 0.12 && wheel.spin.offset <= 0.88);
  assert.ok(!W.spinWheel(wheel, 2000, () => 0.9), "도는 중에는 다시 돌리지 않는다");
  assert.ok(W.spinWheel(wheel, 1000 + W.SPIN_MS, () => 0.76), "0.76 × 4 = 3.04 → 둘째 칸");
  assert.equal(wheel.spin.items[wheel.spin.pick].id, "b");
  assert.deepEqual(wheel.history.map((h) => h.label), ["가짜저녁", "가짜점심"], "결과 기록(최근 것부터)");
}

// 아주 작은 넓이도 칸을 가진다(0.01 : 0.99)
{
  const wheel = W.createWheel();
  W.setItems(wheel, [{ id: "a", label: "가짜작은", weight: 0.01 }, { id: "b", label: "가짜큰", weight: 0.99 }]);
  W.spinWheel(wheel, 0, () => 0.005);
  assert.equal(wheel.spin.items[wheel.spin.pick].id, "a", "0.005 → 1% 칸");
  assert.equal(W.percentText(0.01, 1), "1%");
  assert.equal(W.percentText(0.01, 4.01), "0.25%");
  assert.equal(W.percentText(3, 4.01), "74.8%");
  assert.equal(W.percentText(1, 2), "50%");
  assert.equal(W.percentText(0.0001, 1000), "0.01%", "아주 작아도 0.01% 로 보인다");
}

// 당첨 항목 빼고 다시 → 되돌리기
{
  const wheel = W.createWheel();
  W.setItems(wheel, [{ id: "a", label: "가짜1" }, { id: "b", label: "가짜2" }, { id: "c", label: "가짜3" }]);
  W.spinWheel(wheel, 0, () => 0.1); // a
  assert.ok(!W.spinWithoutPick(wheel, 100), "도는 중에는 빼고 다시 안 됨");
  assert.ok(W.spinWithoutPick(wheel, W.SPIN_MS, () => 0.1), "a 를 빼고 b·c 로");
  assert.deepEqual(wheel.removed, ["a"]);
  assert.equal(wheel.spin.items.length, 2);
  assert.ok(!wheel.spin.items.some((item) => item.id === "a"));
  assert.ok(!W.spinWithoutPick(wheel, W.SPIN_MS * 2), "빼면 하나만 남으면 돌리지 않는다");
  assert.equal(wheel.removed.length, 1);
  assert.ok(W.restoreRemoved(wheel, W.SPIN_MS * 2));
  assert.deepEqual(wheel.removed, []);
  // 사라진 줄은 뺀 항목에서도 지운다
  W.spinWheel(wheel, W.SPIN_MS * 3, () => 0.1);
  W.spinWithoutPick(wheel, W.SPIN_MS * 4, () => 0.1);
  assert.equal(wheel.removed.length, 1);
  W.setItems(wheel, wheel.items.filter((item) => item.id !== wheel.removed[0]));
  assert.deepEqual(wheel.removed, []);
}

// 돌린 때와 항목이 같은가(같으면 결과를, 다르면 새 항목 돌림판을 그린다)
{
  const wheel = W.createWheel();
  W.setItems(wheel, [{ id: "a", label: "가짜1", weight: 1 }, { id: "b", label: "가짜2", weight: 1 }]);
  W.spinWheel(wheel, 0, () => 0.2);
  assert.ok(W.spinMatchesItems(wheel));
  W.setItems(wheel, [{ id: "a", label: "가짜1", weight: 2 }, { id: "b", label: "가짜2", weight: 1 }]);
  assert.ok(!W.spinMatchesItems(wheel), "넓이를 바꾸면 다름");
  W.setItems(wheel, [{ id: "a", label: "가짜1", weight: 1, command: "!새" }, { id: "b", label: "가짜2", weight: 1 }]);
  assert.ok(W.spinMatchesItems(wheel), "명령어만 바꾸면 돌림판은 그대로");
  assert.equal(wheel.spin.items[0].command, "", "돌린 때의 항목은 따로 남는다");
  assert.ok(!W.spinWheel(W.createWheel()), "항목이 없으면 돌리지 않는다");
  const snap = W.snapshot(wheel);
  snap.spin.items[0].label = "바뀜";
  assert.equal(wheel.spin.items[0].label, "가짜1", "snapshot 은 사본");
}

console.log("전부 통과");
