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

// ── 후원 연동 ──
// 설정 다듬기: 단위·리롤 금액은 1 이상 정수(쉼표 허용), 모르는 값은 기본
{
  const s = W.normalizeDonationSettings({ unit: "1,500", match: "contains", reroll: { on: true, amount: 0, amountMode: "exact", needCommand: false, command: "  !다시  ", mode: "manual", limit: 200 } });
  assert.equal(s.unit, 1500);
  assert.equal(s.match, "contains");
  assert.deepEqual(s.reroll, { on: true, amount: 5000, amountMode: "exact", needCommand: false, command: "!다시", mode: "manual", limit: W.REROLL_LIMIT_MAX });
  const d = W.normalizeDonationSettings(null);
  assert.equal(d.unit, 1000);
  assert.equal(d.match, "exact");
  assert.equal(d.reroll.on, false);
  assert.equal(d.reroll.command, "!리롤");
}

function donationWheel(settings) {
  const wheel = W.createWheel();
  W.setItems(wheel, [
    { id: "a", label: "가짜치킨", command: "!치킨", weight: 1 },
    { id: "b", label: "가짜치킨버거", command: "!치킨버거", weight: 1 },
    { id: "c", label: "가짜피자", command: "!피자", weight: 2 },
  ]);
  W.setDonationSettings(wheel, settings);
  W.setDonationOn(wheel, true, 1000);
  return wheel;
}
const don = (id, amount, msg, extra = {}) => ({ id, amount, msg, nick: "가짜닉", anon: false, time: 5000, ...extra });

// 완전 일치: 띄어쓰기·대소문자·호환 글자 무시, 다른 말이 붙으면 안 맞음. 넓이 = 기본 + 치즈 ÷ 단위
{
  const wheel = donationWheel({ unit: 1000 });
  assert.equal(W.applyDonation(wheel, don("d1", 1500, " ! 치 킨 "), 5000).itemId, "a");
  assert.equal(W.applyDonation(wheel, don("d2", 1000, "!치킨 먹자"), 5000).itemId, "", "완전 일치는 다른 말이 붙으면 안 맞음");
  assert.equal(W.applyDonation(wheel, don("d1", 1500, "!치킨"), 5000), null, "같은 donationId 는 한 번만");
  assert.equal(wheel.donation.bonus.a, 1500);
  const active = W.activeItems(wheel);
  assert.equal(active.find((i) => i.id === "a").weight, 2.5, "1 + 1500/1000");
  assert.equal(wheel.items.find((i) => i.id === "a").weight, 1, "기본 넓이는 그대로");
  assert.equal(wheel.donation.log.length, 2, "안 맞은 후원도 기록");
  assert.equal(wheel.donation.log[0].itemId, "");
}

// 포함: 가장 긴 명령어가 이긴다
{
  const wheel = donationWheel({ match: "contains" });
  assert.equal(W.applyDonation(wheel, don("d1", 1000, "오늘은 !치킨버거 가자"), 5000).itemId, "b");
  assert.equal(W.applyDonation(wheel, don("d2", 1000, "!치킨 고고"), 5000).itemId, "a");
}

// 꺼짐·막힘·금액 0·오래된 후원은 세지 않는다
{
  const wheel = donationWheel({});
  W.setDonationBlocked(wheel, "후원 금액 숨김");
  assert.equal(W.applyDonation(wheel, don("d1", 1000, "!치킨"), 5000), null, "막힘");
  W.setDonationBlocked(wheel, "");
  assert.equal(W.applyDonation(wheel, don("d2", 0, "!치킨"), 5000), null, "금액 0(숨김)");
  assert.equal(W.applyDonation(wheel, don("d3", 1000, "!치킨", { time: 1 }), 5 * 60 * 1000), null, "2분 넘게 지난 후원");
  W.setDonationOn(wheel, false);
  assert.equal(W.applyDonation(wheel, don("d4", 1000, "!치킨"), 5000), null, "꺼짐");
  assert.deepEqual(wheel.donation.bonus, {});
}

// 익명: 닉네임을 남기지 않는다
{
  const wheel = donationWheel({});
  const entry = W.applyDonation(wheel, don("d1", 1000, "!피자", { anon: true, nick: "새어나가면안됨" }), 5000);
  assert.equal(entry.anon, true);
  assert.equal(entry.nick, "");
}

// 리롤 조건: [명령어 | 상관없이] × [이상 | 정확히]
{
  const cases = [
    [{ amount: 5000, amountMode: "atLeast", needCommand: true }, 5000, "!리롤", true],
    [{ amount: 5000, amountMode: "atLeast", needCommand: true }, 9000, "!리롤 가자", false], // 완전 일치라 안 맞음
    [{ amount: 5000, amountMode: "atLeast", needCommand: true }, 4000, "!리롤", false],
    [{ amount: 5000, amountMode: "exact", needCommand: true }, 6000, "!리롤", false],
    [{ amount: 5000, amountMode: "exact", needCommand: false }, 5000, "아무 말", true],
    [{ amount: 5000, amountMode: "atLeast", needCommand: false }, 10000, "", true],
  ];
  cases.forEach(([reroll, amount, msg, want], index) => {
    const wheel = donationWheel({ reroll: { on: true, ...reroll } });
    assert.equal(W.applyDonation(wheel, don(`r${index}`, amount, msg), 5000).reroll, want, `리롤 경우 ${index}`);
    assert.equal(wheel.donation.pending, want ? 1 : 0);
  });
  const off = donationWheel({ reroll: { on: false, amount: 1000, needCommand: false } });
  assert.equal(W.applyDonation(off, don("x", 5000, ""), 5000).reroll, false, "리롤 꺼짐");
}

// 항목 명령어 + 리롤(메시지 상관없이)이면 둘 다: 넓이를 더하고 리롤도 쌓는다
{
  const wheel = donationWheel({ reroll: { on: true, amount: 5000, needCommand: false } });
  const entry = W.applyDonation(wheel, don("d1", 5000, "!피자"), 5000);
  assert.equal(entry.itemId, "c");
  assert.equal(entry.add, 5);
  assert.equal(entry.reroll, true);
}

// 자동 리롤: 멈춰 있으면 지금부터 3초 뒤, 도는 중이면 멈춘 뒤 3초 뒤. 연속 자동 상한에 닿으면 기다린다.
{
  const wheel = donationWheel({ reroll: { on: true, amount: 1000, needCommand: false, mode: "auto", limit: 1 } });
  W.applyDonation(wheel, don("d1", 1000, ""), 5000);
  W.applyDonation(wheel, don("d2", 1000, ""), 5000);
  assert.equal(wheel.donation.pending, 2);
  assert.ok(W.tickReroll(wheel, 5000));
  assert.equal(wheel.donation.nextAt, 5000 + W.REROLL_DELAY_MS);
  assert.equal(W.tickReroll(wheel, 7000), false, "타이머 전");
  assert.ok(W.tickReroll(wheel, 8000, () => 0.1), "3초 뒤 돌린다");
  assert.equal(wheel.spin.at, 8000);
  assert.equal(wheel.donation.pending, 1);
  assert.equal(wheel.donation.autoUsed, 1);
  assert.equal(W.tickReroll(wheel, 9000), false, "연속 자동 1회 상한 → 기다림");
  assert.equal(wheel.donation.nextAt, 0);
  assert.ok(W.rerollNext(wheel, 8000 + W.SPIN_MS + 10), "스트리머가 남은 리롤을 돌린다");
  assert.equal(wheel.donation.pending, 0);
  assert.ok(W.rerollConfirm(wheel));
  assert.equal(wheel.donation.autoUsed, 0, "확정하면 연속 수 0");
}
{
  const wheel = donationWheel({ reroll: { on: true, amount: 1000, needCommand: false, mode: "auto" } });
  W.spinWheel(wheel, 10000, () => 0.5);
  W.applyDonation(wheel, don("d1", 1000, ""), 11000);
  W.tickReroll(wheel, 11000);
  assert.equal(wheel.donation.nextAt, 10000 + W.SPIN_MS + W.REROLL_DELAY_MS, "도는 중이면 멈춘 뒤 3초");
}
// 수동: 자동으로 돌지 않는다
{
  const wheel = donationWheel({ reroll: { on: true, amount: 1000, needCommand: false, mode: "manual" } });
  W.applyDonation(wheel, don("d1", 1000, ""), 5000);
  assert.equal(W.tickReroll(wheel, 5000), false);
  assert.equal(W.tickReroll(wheel, 60000), false);
  assert.equal(wheel.spin, null);
  assert.ok(W.rerollConfirm(wheel));
  assert.equal(wheel.donation.pending, 0, "확정은 남은 리롤을 버린다");
}

// 끄면 남은 리롤은 버리고 쌓인 넓이는 둔다 · 비우기 · 스냅숏
{
  const wheel = donationWheel({ reroll: { on: true, amount: 1000, needCommand: false } });
  W.applyDonation(wheel, don("d1", 2000, "!치킨"), 5000);
  W.setDonationOn(wheel, false);
  assert.equal(wheel.donation.pending, 0);
  assert.equal(wheel.donation.bonus.a, 2000);
  const snap = W.snapshot(wheel);
  assert.equal(snap.donation.bonus.a, 2000);
  assert.equal(snap.donation.seen, undefined, "센 id 는 창으로 보내지 않는다");
  assert.equal(W.activeItems({ items: snap.items, removed: snap.removed, donation: snap.donation }).find((i) => i.id === "a").weight, 3, "스냅숏으로도 같은 넓이");
  assert.ok(W.clearBonus(wheel));
  assert.equal(W.activeItems(wheel).find((i) => i.id === "a").weight, 1);
}

console.log("전부 통과");
