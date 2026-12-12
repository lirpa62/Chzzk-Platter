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
// 설정 다듬기: 단위·리롤 금액은 1 이상 정수(쉼표 허용), 모집 시간은 고르는 값만, 모르는 값은 기본
{
  const s = W.normalizeDonationSettings({ unit: "1,500", match: "contains", recruitSec: 60, register: { on: true, amount: 500 }, subtract: { on: true, command: " !마이너스 " }, reroll: { on: true, amount: 0, amountMode: "atLeast", needCommand: false, command: "  !다시  ", mode: "manual", limit: 200, windowSec: 20 } });
  assert.equal(s.unit, 1500);
  assert.equal(s.match, "contains");
  assert.equal(s.recruitSec, 60);
  assert.deepEqual(s.register, { on: true, command: "!등록", amount: 10000 }, "등록 금액 1,000 미만이면 기본");
  assert.deepEqual(s.subtract, { on: true, command: "!마이너스" });
  assert.deepEqual(s.reroll, { on: true, amount: 10000, windowSec: 20, needCommand: false, command: "!다시", mode: "manual", limit: W.REROLL_LIMIT_MAX }, "이상·정확히(amountMode)는 없다");
  assert.equal(W.normalizeDonationSettings({ unit: 999 }).unit, 1000, "넓이 단위 최소 1,000");
  assert.equal(W.normalizeDonationSettings({ reroll: { amount: 999 } }).reroll.amount, 10000, "리롤 금액 최소 1,000");
  assert.equal(W.normalizeDonationSettings({ reroll: { windowSec: 7 } }).reroll.windowSec, 30);
  const d = W.normalizeDonationSettings({ recruitSec: 7 });
  assert.equal(d.unit, 1000);
  assert.equal(d.match, "exact");
  assert.equal(d.recruitSec, 180, "고르는 값이 아니면 3분");
  assert.equal(d.reroll.on, false);
  assert.equal(d.reroll.command, "!리롤");
}

function donationWheel(settings, recruit = true) {
  const wheel = W.createWheel();
  W.setItems(wheel, [
    { id: "a", label: "가짜치킨", command: "!치킨", weight: 1 },
    { id: "b", label: "가짜치킨버거", command: "!치킨버거", weight: 1 },
    { id: "c", label: "가짜피자", command: "!피자", weight: 2 },
  ]);
  W.setDonationSettings(wheel, settings);
  W.setDonationOn(wheel, true, 1000);
  if (recruit) W.startRecruit(wheel, 1000);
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
  assert.equal(W.activeItems(wheel).find((i) => i.id === "a").weight, 2.5, "1 + 1500/1000");
  assert.equal(wheel.items.find((i) => i.id === "a").weight, 1, "기본 넓이는 그대로");
  assert.equal(wheel.donation.log.length, 2, "안 맞은 후원도 기록");
}

// 포함: 가장 긴 명령어가 이긴다
{
  const wheel = donationWheel({ match: "contains" });
  assert.equal(W.applyDonation(wheel, don("d1", 1000, "오늘은 !치킨버거 가자"), 5000).itemId, "b");
  assert.equal(W.applyDonation(wheel, don("d2", 1000, "!치킨 고고"), 5000).itemId, "a");
}

// 후원 모집: 켜도 모집 전에는 더하지 않고, 모집 시간 안에만 더한다. 끝나면(또는 마감) 더하지 않는다. 다시 모집하면 다시 더한다.
{
  const wheel = donationWheel({ recruitSec: 60 }, false);
  assert.equal(W.isRecruiting(wheel, 5000), false);
  const before = W.applyDonation(wheel, don("d1", 1000, "!치킨"), 5000);
  assert.equal(before.closed, true, "모집 전 항목 후원은 '모집 시간 아님'");
  assert.equal(before.add, 0);
  assert.ok(W.startRecruit(wheel, 10000));
  assert.equal(wheel.donation.recruitUntil, 70000);
  assert.ok(W.isRecruiting(wheel, 69999));
  assert.equal(W.applyDonation(wheel, don("d2", 2000, "!치킨", { time: 20000 }), 20000).add, 2);
  assert.equal(W.applyDonation(wheel, don("d3", 2000, "!치킨", { time: 70000 }), 70000).closed, true, "끝난 뒤");
  assert.equal(wheel.donation.bonus.a, 2000);
  W.startRecruit(wheel, 80000);
  assert.ok(W.stopRecruit(wheel, 90000), "마감");
  assert.equal(W.applyDonation(wheel, don("d4", 1000, "!치킨", { time: 90000 }), 90000).closed, true);
  W.setDonationOn(wheel, false);
  W.setDonationOn(wheel, true, 100000);
  assert.equal(wheel.donation.recruitUntil, 0, "다시 켜면 모집은 처음부터");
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

// 리롤은 결과가 나온 뒤 '리롤 받는 시간' 안에만 센다. 그 전·확정 뒤는 세지 않는다.
const T0 = 1000; // 돌린 시각
const AFTER = T0 + W.SPIN_MS + 1000; // 멈춘 뒤 1초
function spun(wheel, at = T0) {
  W.spinWheel(wheel, at, () => 0.5);
  return wheel;
}
const donAt = (id, amount, msg, at, extra = {}) => ({ id, amount, msg, nick: "가짜닉", anon: false, time: at, ...extra });

// 리롤: 리롤 금액의 배수만, 배수만큼. 명령어를 고르면 메시지가 명령어여야 하고 '상관없이'면 메시지가 없어도 된다.
{
  const cases = [
    [{ amount: 10000, needCommand: true }, 10000, "!리롤", 1],
    [{ amount: 10000, needCommand: true }, 20000, "!리롤", 2],
    [{ amount: 10000, needCommand: true }, 15000, "!리롤", 0],
    [{ amount: 10000, needCommand: true }, 30000, "!리롤 가자", 0], // 완전 일치라 안 맞음
    [{ amount: 10000, needCommand: true }, 10000, "", 0],
    [{ amount: 10000, needCommand: false }, 10000, "", 1],
    [{ amount: 10000, needCommand: false }, 30000, "아무 말", 3],
    [{ amount: 10000, needCommand: false }, 5000, "", 0],
  ];
  cases.forEach(([reroll, amount, msg, want], index) => {
    const wheel = spun(donationWheel({ reroll: { on: true, ...reroll } }));
    const entry = W.applyDonation(wheel, donAt(`r${index}`, amount, msg, AFTER), AFTER);
    assert.equal(entry.rerolls, want, `리롤 경우 ${index}`);
    assert.equal(entry.reroll, want > 0);
    assert.equal(wheel.donation.pending, want);
  });
  const off = spun(donationWheel({ reroll: { on: false, amount: 1000, needCommand: false } }));
  assert.equal(W.applyDonation(off, donAt("x", 5000, "", AFTER), AFTER).reroll, false, "리롤 꺼짐");
}

// 리롤 받는 시간: 결과 전에는 안 세고, 멈춘 뒤 windowSec 까지만. 지나면 확정. 확정을 누르면 바로 닫힌다.
{
  const wheel = donationWheel({ reroll: { on: true, amount: 1000, needCommand: false, mode: "manual", windowSec: 10 } });
  const before = W.applyDonation(wheel, donAt("w0", 1000, "", 2000), 2000);
  assert.equal(before.reason, "rerollClosed", "첫 결과 전");
  assert.equal(wheel.donation.pending, 0);
  spun(wheel);
  assert.ok(W.isRerollOpen(wheel, T0 + 100), "도는 중에도 받는다");
  const end = T0 + W.SPIN_MS + 10000;
  assert.equal(W.rerollWindowEnd(wheel), end);
  assert.equal(W.isConfirmed(wheel, end - 1), false);
  assert.ok(W.isConfirmed(wheel, end), "시간이 지나면 확정");
  assert.equal(W.applyDonation(wheel, donAt("w1", 1000, "", end), end).reason, "rerollClosed", "지난 뒤");
  const wheel2 = spun(donationWheel({ reroll: { on: true, amount: 1000, needCommand: false, mode: "manual" } }));
  assert.ok(W.rerollConfirm(wheel2), "확정");
  assert.ok(W.isConfirmed(wheel2, AFTER));
  assert.equal(W.applyDonation(wheel2, donAt("w2", 1000, "", AFTER), AFTER).reason, "rerollClosed", "확정 뒤");
  W.applyDonation(wheel2, donAt("w3", 1000, "!치킨", AFTER), AFTER);
  assert.equal(wheel2.donation.bonus.a, 1000, "확정 뒤에도 모집 중이면 항목 후원은 더한다");
}

// 항목 명령어가 맞으면 항목에만: '상관없이'여도 리롤로 세지 않는다(모집 시간이 아니어도 마찬가지)
{
  const wheel = spun(donationWheel({ reroll: { on: true, amount: 10000, needCommand: false } }));
  const entry = W.applyDonation(wheel, donAt("d1", 10000, "!피자", AFTER), AFTER);
  assert.equal(entry.itemId, "c");
  assert.equal(entry.kind, "add");
  assert.equal(entry.add, 10);
  assert.equal(entry.reroll, false);
  assert.equal(wheel.donation.pending, 0);
  W.stopRecruit(wheel, AFTER + 1);
  const closed = W.applyDonation(wheel, donAt("d2", 10000, "!피자", AFTER + 2), AFTER + 2);
  assert.equal(closed.closed, true);
  assert.equal(closed.reroll, false, "모집이 끝난 항목 후원도 리롤이 아니다");
}

// 등록: '!등록 이름' + 등록 금액 이상이면 새 항목(명령어 '!이름', 넓이 1). 모집 중에만, 같은 이름·가득·금액 모자람은 안 함.
{
  const wheel = donationWheel({ register: { on: true, amount: 5000 } });
  const ok1 = W.applyDonation(wheel, don("g1", 5000, " ! 등록   가짜 라면 "), 5000);
  assert.equal(ok1.kind, "register");
  assert.equal(ok1.reason, "");
  const added = wheel.items.at(-1);
  assert.deepEqual([added.label, added.command, added.weight], ["가짜 라면", "!가짜라면", 1]);
  assert.deepEqual(wheel.donation.registered, [added.id]);
  assert.equal(W.applyDonation(wheel, don("g2", 4000, "!등록 가짜우동"), 5000).reason, "low");
  assert.equal(W.applyDonation(wheel, don("g3", 5000, "!등록 가짜라면"), 5000).reason, "exists", "띄어쓰기만 다른 같은 이름");
  assert.equal(W.applyDonation(wheel, don("g4", 5000, "!등록"), 5000).reason, "noname");
  W.stopRecruit(wheel, 6000);
  assert.equal(W.applyDonation(wheel, don("g5", 5000, "!등록 가짜우동", { time: 7000 }), 7000).reason, "closed");
  // 리모컨이 등록 전 목록을 보내도 등록 항목은 남고, 받아 간 목록을 보내면 기다림에서 빠진다.
  W.setItems(wheel, wheel.items.slice(0, 3));
  assert.equal(wheel.items.at(-1).id, added.id, "리모컨이 모르는 등록 항목은 남긴다");
  W.setItems(wheel, wheel.items.map((item) => ({ ...item })));
  assert.deepEqual(wheel.donation.registered, [], "받아 간 뒤에는 기다림에서 지운다");
  W.setItems(wheel, wheel.items.slice(0, 3));
  assert.equal(wheel.items.length, 3, "받아 간 뒤 리모컨에서 지우면 지워진다");
  const off = donationWheel({});
  assert.equal(W.applyDonation(off, don("g6", 10000, "!등록 가짜"), 5000).kind, "none", "등록 꺼짐");
}

// 빼기: '!빼기 항목(명령어나 이름)' 이면 치즈 ÷ 단위만큼, 후원으로 더한 넓이까지만(기본 넓이 아래로는 안 뺌). 모집 중에만.
{
  const wheel = donationWheel({ subtract: { on: true } });
  W.applyDonation(wheel, don("s0", 3000, "!치킨"), 5000);
  const s1 = W.applyDonation(wheel, don("s1", 1000, "!빼기 !치킨"), 5000);
  assert.deepEqual([s1.kind, s1.itemId, s1.add], ["subtract", "a", -1]);
  assert.equal(wheel.donation.bonus.a, 2000);
  const s2 = W.applyDonation(wheel, don("s2", 5000, "!빼기 가짜치킨"), 5000);
  assert.equal(s2.add, -2, "더한 넓이(2)까지만 뺀다");
  assert.equal(wheel.donation.bonus.a, undefined);
  assert.equal(W.activeItems(wheel).find((i) => i.id === "a").weight, 1, "기본 넓이는 그대로");
  assert.equal(W.applyDonation(wheel, don("s3", 1000, "!빼기 !치킨"), 5000).reason, "floor", "더한 넓이가 없으면 못 뺀다");
  assert.equal(W.applyDonation(wheel, don("s4", 1000, "!빼기 없는것"), 5000).reason, "notarget");
  const off = donationWheel({ reroll: { on: true, amount: 1000, needCommand: false } });
  spun(off);
  assert.equal(W.applyDonation(off, donAt("s5", 1000, "!빼기 !치킨", AFTER), AFTER).kind, "reroll", "빼기 꺼짐이면 보통 후원");
}

// 자동 리롤: 멈춰 있으면 지금부터 3초 뒤, 도는 중이면 멈춘 뒤 3초 뒤. 연속 자동 상한에 닿으면 기다린다.
{
  const wheel = spun(donationWheel({ reroll: { on: true, amount: 1000, needCommand: false, mode: "auto", limit: 1 } }));
  W.applyDonation(wheel, donAt("d1", 2000, "", AFTER), AFTER);
  assert.equal(wheel.donation.pending, 2);
  assert.ok(W.tickReroll(wheel, AFTER));
  assert.equal(wheel.donation.nextAt, AFTER + W.REROLL_DELAY_MS);
  assert.equal(W.tickReroll(wheel, AFTER + 2000), false, "타이머 전");
  assert.ok(W.tickReroll(wheel, AFTER + 3000, () => 0.1), "3초 뒤 돌린다");
  assert.equal(wheel.spin.at, AFTER + 3000);
  assert.equal(wheel.donation.pending, 1);
  assert.equal(wheel.donation.autoUsed, 1);
  assert.equal(W.tickReroll(wheel, AFTER + 4000), false, "연속 자동 1회 상한 → 기다림");
  assert.equal(wheel.donation.nextAt, 0);
  assert.ok(W.rerollNext(wheel, AFTER + 3000 + W.SPIN_MS + 10), "스트리머가 남은 리롤을 돌린다");
  assert.equal(wheel.donation.pending, 0);
  assert.ok(W.rerollConfirm(wheel));
  assert.equal(wheel.donation.autoUsed, 0, "확정하면 연속 수 0");
}
{
  const wheel = spun(donationWheel({ reroll: { on: true, amount: 1000, needCommand: false, mode: "auto" } }), 10000);
  W.applyDonation(wheel, donAt("d1", 1000, "", 11000), 11000);
  W.tickReroll(wheel, 11000);
  assert.equal(wheel.donation.nextAt, 10000 + W.SPIN_MS + W.REROLL_DELAY_MS, "도는 중이면 멈춘 뒤 3초");
}
// 리롤이 여럿 남았을 때: 자동으로 돌린 바로 그때 다음 차례를 '이 결과가 멈춘 뒤 3초'로 잡는다
// (다른 후원·명령이 들어오지 않아도 숫자 타이머가 멈춘 뒤에 시작한다).
{
  const wheel = spun(donationWheel({ reroll: { on: true, amount: 1000, needCommand: false, mode: "auto" } }));
  W.applyDonation(wheel, donAt("d1", 3000, "", AFTER), AFTER);
  assert.equal(wheel.donation.pending, 3);
  W.tickReroll(wheel, AFTER);
  assert.ok(W.tickReroll(wheel, AFTER + W.REROLL_DELAY_MS, () => 0.1));
  assert.equal(wheel.donation.pending, 2);
  assert.equal(wheel.donation.nextAt, AFTER + W.REROLL_DELAY_MS + W.SPIN_MS + W.REROLL_DELAY_MS, "돌린 결과가 멈춘 뒤 3초");
  assert.equal(W.tickReroll(wheel, AFTER + W.REROLL_DELAY_MS + 1000), false, "도는 동안에는 차례를 바꾸지 않는다");
  assert.ok(W.tickReroll(wheel, wheel.donation.nextAt, () => 0.2), "멈춘 뒤 3초에 다음 리롤");
  assert.equal(wheel.donation.pending, 1);
  assert.ok(W.tickReroll(wheel, wheel.donation.nextAt, () => 0.3), "마지막 리롤");
  assert.equal(wheel.donation.pending, 0);
  assert.equal(wheel.donation.nextAt, 0, "남은 리롤이 없으면 비운다");
}
// 일시정지: 숫자 타이머를 멈추고 돌지 않는다. 재개하면 다시 3초부터. 확정은 남은 리롤을 버리고 일시정지도 푼다.
{
  const wheel = spun(donationWheel({ reroll: { on: true, amount: 1000, needCommand: false, mode: "auto" } }));
  W.applyDonation(wheel, donAt("d1", 2000, "", AFTER), AFTER);
  W.tickReroll(wheel, AFTER);
  assert.ok(W.rerollPause(wheel));
  assert.equal(wheel.donation.nextAt, 0);
  assert.equal(W.tickReroll(wheel, 60000), false, "멈춘 동안은 돌지 않는다");
  assert.equal(wheel.spin.at, T0);
  assert.ok(W.rerollResume(wheel));
  assert.ok(W.tickReroll(wheel, 61000));
  assert.equal(wheel.donation.nextAt, 61000 + W.REROLL_DELAY_MS, "재개하면 다시 3초");
  W.rerollPause(wheel);
  assert.ok(W.rerollConfirm(wheel));
  assert.equal(wheel.donation.pending, 0);
  assert.equal(wheel.donation.paused, false);
  const manual = spun(donationWheel({ reroll: { on: true, amount: 1000, needCommand: false, mode: "manual" } }));
  W.applyDonation(manual, donAt("m1", 1000, "", AFTER), AFTER);
  assert.equal(W.rerollPause(manual), false, "수동에는 일시정지가 없다");
}
// 수동: 자동으로 돌지 않는다
{
  const wheel = spun(donationWheel({ reroll: { on: true, amount: 1000, needCommand: false, mode: "manual" } }));
  W.applyDonation(wheel, donAt("d1", 1000, "", AFTER), AFTER);
  assert.equal(W.tickReroll(wheel, AFTER), false);
  assert.equal(W.tickReroll(wheel, 60000), false);
  assert.equal(wheel.spin.at, T0);
  assert.ok(W.rerollConfirm(wheel));
  assert.equal(wheel.donation.pending, 0, "확정은 남은 리롤을 버린다");
}

// 끄면 남은 리롤은 버리고 쌓인 넓이는 둔다 · 비우기 · 스냅숏 · 제목
{
  const wheel = spun(donationWheel({ reroll: { on: true, amount: 1000, needCommand: false } }));
  W.applyDonation(wheel, donAt("d1", 2000, "!치킨", AFTER), AFTER);
  W.applyDonation(wheel, donAt("d2", 1000, "", AFTER), AFTER);
  assert.equal(wheel.donation.pending, 1);
  W.setDonationOn(wheel, false);
  assert.equal(wheel.donation.pending, 0);
  assert.equal(wheel.donation.bonus.a, 2000);
  assert.ok(W.setTitle(wheel, "  가짜  점심 룰렛 "));
  assert.equal(W.setTitle(wheel, "가짜 점심 룰렛"), false);
  const snap = W.snapshot(wheel);
  assert.equal(snap.title, "가짜 점심 룰렛");
  assert.equal(snap.donation.bonus.a, 2000);
  assert.equal(snap.donation.seen, undefined, "센 id 는 창으로 보내지 않는다");
  assert.equal(W.activeItems({ items: snap.items, removed: snap.removed, donation: snap.donation }).find((i) => i.id === "a").weight, 3, "스냅숏으로도 같은 넓이");
  assert.ok(W.clearBonus(wheel));
  assert.equal(W.activeItems(wheel).find((i) => i.id === "a").weight, 1);
}

// 들어온 후원 지우기·되돌리기(새 후원이 오면 되돌리기는 사라진다) · 새 룰렛(지난 기록을 돌려주고 처음으로)
{
  const wheel = spun(donationWheel({ reroll: { on: true, amount: 1000, needCommand: false } }));
  W.setTitle(wheel, "가짜 룰렛");
  W.applyDonation(wheel, donAt("n1", 2000, "!치킨", AFTER), AFTER);
  W.applyDonation(wheel, donAt("n2", 1000, "", AFTER), AFTER);
  assert.ok(W.clearDonationLog(wheel));
  assert.equal(W.snapshot(wheel).donation.logUndo, true);
  assert.ok(W.undoDonationLog(wheel));
  assert.equal(wheel.donation.log.length, 2);
  W.clearDonationLog(wheel);
  W.applyDonation(wheel, donAt("n3", 1000, "", AFTER), AFTER);
  assert.equal(W.snapshot(wheel).donation.logUndo, false, "새 후원이 오면 되돌리기 없음");
  assert.equal(W.undoDonationLog(wheel), false);
  const archive = W.newRound(wheel, 99000);
  assert.equal(archive.title, "가짜 룰렛");
  assert.deepEqual(archive.items.map((i) => [i.label, i.weight, i.bonus]), [["가짜치킨", 1, 2], ["가짜치킨버거", 1, 0], ["가짜피자", 2, 0]]);
  assert.equal(archive.history.length, 1);
  assert.equal(archive.log.length, 1);
  assert.equal(archive.settings.reroll.amount, 1000);
  assert.deepEqual([wheel.title, wheel.items.length, wheel.spin, wheel.history.length, wheel.donation.log.length, wheel.donation.pending, wheel.donation.recruitUntil], ["", 0, null, 0, 0, 0, 0]);
  assert.deepEqual(wheel.donation.bonus, {});
  assert.equal(wheel.donation.on, true, "후원 연동 켜짐은 그대로");
  assert.equal(wheel.donation.seen.includes("n1"), true, "센 후원 id 는 그대로(같은 후원을 다시 세지 않게)");
}

console.log("전부 통과");
