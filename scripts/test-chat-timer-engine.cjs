// 타이머 엔진: 거꾸로 세기·스톱워치·지금 시각의 상태 바꾸기, 끝 동작, 표시 글자, 보기 설정 검사.
"use strict";
const assert = require("node:assert/strict");
require("../src/chatTimerEngine.js");
const T = globalThis.CheeseChatTimerEngine;
let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`  PASS ${name}`); }
const at = (t, ms, opts = {}) => T.view(t, opts, ms);

test("거꾸로 세기: 시작·멈춤·이어서는 시각으로 센다", () => {
  const t = T.createTimer();
  assert.equal(at(t, 0).main, "5:00");
  assert.equal(T.start(t, 1000), true);
  assert.equal(T.start(t, 2000), false);
  assert.equal(at(t, 1000 + 400).main, "5:00"); // 0.01초 없으면 초를 올림
  assert.equal(at(t, 1000 + 1000).main, "4:59");
  assert.equal(at(t, 1000 + 1500, { centis: true }).main + at(t, 2500, { centis: true }).cs, "4:58.50");
  T.pause(t, 61000);
  assert.equal(at(t, 999999).main, "4:00");
  T.start(t, 100000);
  assert.equal(at(t, 130000).main, "3:30");
});
test("남은 시간 색: 1분 → 주황, 10초 → 빨강(짧은 타이머는 25%·10%)", () => {
  const t = T.createTimer();
  T.start(t, 0);
  assert.equal(at(t, 239000).tone, "ok");
  assert.equal(at(t, 240500).tone, "warn");
  assert.equal(at(t, 291000).tone, "danger");
  const short = T.createTimer();
  T.setup(short, { total: 20000 }, 0);
  T.start(short, 0);
  assert.equal(at(short, 14000).tone, "ok");
  assert.equal(at(short, 16000).tone, "warn");
  assert.equal(at(short, 18500).tone, "danger");
});
test("0에서 멈춤: 0:00 에서 멈추고 settle 하면 '다시 시작'이 처음부터 센다", () => {
  const t = T.createTimer();
  T.setup(t, { total: 10000, end: "stop" }, 0);
  T.start(t, 0);
  assert.equal(T.endsAt(t), 10000);
  const v = at(t, 15000);
  assert.deepEqual([v.main, v.ended, v.over, v.tone], ["0:00", true, false, "over"]);
  assert.equal(T.settle(t, 15000), true);
  assert.equal(t.running, false);
  assert.equal(t.base, 10000);
  T.start(t, 20000);
  assert.equal(at(t, 21000).main, "0:09");
});
test("넘은 시간 계속: +0:12 로 세고, 더하면 다시 남은 시간", () => {
  const t = T.createTimer();
  T.setup(t, { total: 10000, end: "over" }, 0);
  T.start(t, 0);
  const v = at(t, 22000);
  assert.deepEqual([v.sign, v.main, v.over, v.ended], ["+", "0:12", true, true]);
  assert.equal(T.settle(t, 22000), false);
  T.adjust(t, 60000, 22000);
  assert.equal(at(t, 22000).main, "0:48");
});
test("더하기·빼기: 시작 전이면 정한 시간, 빼기는 0 아래로 내리지 않고, 남은 시간은 99:59:59 까지", () => {
  const t = T.createTimer();
  T.adjust(t, 60000, 0);
  assert.equal(t.total, 360000);
  T.start(t, 0);
  T.adjust(t, -60000, 10000);
  assert.equal(at(t, 10000).main, "4:50");
  T.adjust(t, -600000, 10000);
  assert.equal(at(t, 10000).main, "0:00");
  assert.equal(t.running, false); // 0에서 멈춤이면 바로 끝남
  T.adjust(t, 30000, 10000);
  assert.equal(at(t, 10000).main, "0:30");
  T.start(t, 10000);
  T.adjust(t, T.MAX_MS * 2, 10000);
  assert.equal(at(t, 10000).main, "99:59:59");
  // 앞으로 당긴 만큼 정한 시간도 늘어 막대 비율이 1 을 넘지 않는다
  assert.ok(at(t, 10000).ratio <= 1);
});
test("시간은 시작 전에만 바뀌고 1초~99:59:59 로 자른다", () => {
  const t = T.createTimer();
  T.setup(t, { total: 0 }, 0);
  assert.equal(t.total, 1000);
  T.setup(t, { total: 1e12 }, 0);
  assert.equal(t.total, T.MAX_MS);
  assert.equal(at(t, 0).main, "99:59:59");
  T.start(t, 0);
  assert.equal(T.setup(t, { total: 5000 }, 1), false);
  assert.equal(t.total, T.MAX_MS);
});
test("방식을 바꾸면 처음부터, fresh 는 한 번 정하면 꺼진다", () => {
  const t = T.createTimer();
  assert.equal(t.fresh, true);
  T.start(t, 0);
  assert.equal(T.setup(t, { mode: "up" }, 5000), true);
  assert.deepEqual([t.mode, t.running, t.base, t.fresh], ["up", false, 0, false]);
  assert.equal(T.setup(t, { mode: "bogus" }, 0), false);
});
test("스톱워치: 시작 시간부터 세고 구간 기록을 남긴다", () => {
  const t = T.createTimer();
  T.setup(t, { mode: "up", start: 90000 }, 0);
  assert.equal(at(t, 0).main, "1:30");
  assert.equal(T.lap(t, 0), false);
  T.start(t, 0);
  assert.equal(at(t, 3723456, { centis: true }).main + at(t, 3723456, { centis: true }).cs, "1:03:33.45");
  T.lap(t, 10000);
  T.lap(t, 25000);
  assert.deepEqual(t.laps.map((lap) => [lap.n, lap.at, lap.split]), [[1, 100000, 10000], [2, 115000, 15000]]);
  for (let i = 0; i < 120; i += 1) T.lap(t, 30000 + i);
  assert.equal(t.laps.length, T.LAP_MAX);
  assert.equal(t.laps.at(-1).n, 122);
  T.reset(t);
  assert.deepEqual([t.laps.length, t.base, t.running], [0, 0, false]);
});
test("지금 시각: 24시간·12시간(AM/PM·오전/오후)·초·날짜·요일", () => {
  const d = new Date(2026, 11, 16, 21, 4, 7).getTime(); // 수요일
  const t = T.createTimer();
  T.setup(t, { mode: "clock" }, 0);
  assert.equal(T.start(t, 0), false);
  assert.deepEqual([at(t, d).main, at(t, d).ampm], ["21:04:07", ""]);
  assert.deepEqual([at(t, d, { hour: "12a" }).main, at(t, d, { hour: "12a" }).ampm], ["9:04:07", "PM"]);
  assert.equal(at(t, d, { hour: "12k" }).ampm, "오후");
  assert.equal(at(t, new Date(2026, 0, 1, 0, 5).getTime(), { hour: "12k" }).main, "12:05:00");
  assert.equal(at(t, new Date(2026, 0, 1, 0, 5).getTime(), { hour: "12k" }).ampm, "오전");
  assert.equal(at(t, d, { seconds: false }).main, "21:04");
  assert.equal(at(t, d, { date: true }).sub, "2026.12.16");
  assert.equal(at(t, d, { weekday: true }).sub, "수요일");
  assert.equal(at(t, d, { date: true, weekday: true }).sub, "2026.12.16 (수)");
});
test("글자 칸 모양 키는 숫자만 바뀌면 같다", () => {
  assert.equal(T.shapeKey({ sign: "", ampm: "", main: "4:59", cs: ".12" }), T.shapeKey({ sign: "", ampm: "", main: "1:23", cs: ".99" }));
  assert.notEqual(T.shapeKey({ sign: "", ampm: "", main: "9:59", cs: "" }), T.shapeKey({ sign: "", ampm: "", main: "10:00", cs: "" }));
});
test("되살리기: 이상한 값은 기본값, 도는 중이면 시작 시각을 지킨다", () => {
  const t = T.normalizeTimer({ id: 3, mode: "up", total: -5, start: 1e15, end: "over", running: true, startedAt: 1234, base: 50, laps: [{ n: 1, at: 5, split: 5 }, { at: "x" }], fresh: false });
  assert.deepEqual([t.mode, t.total, t.start, t.end, t.running, t.startedAt, t.base, t.laps.length, t.fresh], ["up", 1000, T.MAX_MS, "over", true, 1234, 50, 1, false]);
  assert.equal(T.normalizeTimer(null).mode, "down");
  assert.equal(T.normalizeTimer({ running: true }).running, false);
});
test("보기 설정: 허용한 값만, 색은 #rrggbb, 제목 30자·크기·정렬·글자색", () => {
  const v = T.normalizeSettings({ shape: "ring", font: "digital", color: "#FFAA00", cardColor: "red", title: ` ${"가".repeat(40)} `, hour: "12k", downSec: 99 * 3600 + 3600, upSec: -3, centis: true, blink: false });
  assert.deepEqual([v.shape, v.font, v.color, v.cardColor, v.title.length, v.hour, v.downSec, v.upSec, v.centis, v.blink],
    ["ring", "digital", "#ffaa00", "", 30, "12k", T.MAX_MS / 1000, 0, true, false]);
  const d = T.normalizeSettings(null);
  assert.deepEqual([d.mode, d.downSec, d.shape, d.font, d.seconds, d.date], ["down", 300, "number", "default", true, false]);
  const title = T.normalizeSettings({ titleSize: "xl", titleColor: "#ABCDEF", titleAlign: "right" });
  assert.deepEqual([title.titleSize, title.titleColor, title.titleAlign], ["xl", "#abcdef", "right"]);
  assert.deepEqual([d.titleSize, d.titleColor, d.titleAlign], ["m", "", "center"]);
  const bad = T.normalizeSettings({ titleSize: "huge", titleColor: "blue", titleAlign: "justify" });
  assert.deepEqual([bad.titleSize, bad.titleColor, bad.titleAlign], ["m", "", "center"]);
});
test("후원 설정: 1,000치즈 이상·1초~24시간·명령어 기본 !시간·알림 켬", () => {
  const d = T.normalizeDonationSettings(null);
  assert.deepEqual([d.unit, d.sec, d.needCommand, d.command, d.toast], [1000, 60, false, "!시간", true]);
  const v = T.normalizeDonationSettings({ unit: "5,000", sec: 999999, needCommand: true, command: "  !연장  ", toast: false });
  assert.deepEqual([v.unit, v.sec, v.needCommand, v.command, v.toast], [5000, 24 * 3600, true, "!연장", false]);
  const bad = T.normalizeDonationSettings({ unit: 10, sec: 0, command: "" });
  assert.deepEqual([bad.unit, bad.sec, bad.command], [1000, 60, "!시간"]);
});
test("후원으로 시간 더하기: 단위마다 더하고 남는 금액은 버림, 같은 후원은 한 번", () => {
  const t = T.createTimer();
  T.setup(t, { total: 60000 }, 0);
  T.start(t, 0);
  const dn = T.createDonation();
  assert.equal(T.applyDonation(t, dn, {}, { id: "a", amount: 3500, time: 1000 }, 1000), null); // 꺼져 있음
  T.setDonationOn(dn, true, 1000);
  const e = T.applyDonation(t, dn, { unit: 1000, sec: 60 }, { id: "a", amount: 3500, nick: "치즈", time: 2000 }, 2000);
  assert.deepEqual([e.add, e.reason, e.nick, e.amount], [180000, "", "치즈", 3500]);
  assert.equal(at(t, 2000).main, "3:58");
  assert.equal(T.applyDonation(t, dn, {}, { id: "a", amount: 3500, time: 2000 }, 2000), null);
  const low = T.applyDonation(t, dn, { unit: 2000, sec: 60 }, { id: "c", amount: 1000, time: 2000 }, 2000);
  assert.deepEqual([low.add, low.reason], [0, "low"]); // 기록은 남긴다(리모컨 '금액 모자람')
  const anon = T.applyDonation(t, dn, { unit: 1000, sec: 30 }, { id: "d", amount: 1000, anon: true, nick: "숨김", time: 2000 }, 2000);
  assert.deepEqual([anon.add, anon.anon, anon.nick], [30000, true, ""]);
  assert.deepEqual(dn.log.map((x) => x.seq), [1, 2, 3]);
});
test("후원 명령어·방식·켜기 전 후원·오래된 후원", () => {
  const t = T.createTimer();
  const dn = T.createDonation();
  T.setDonationOn(dn, true, 100000);
  const set = { unit: 1000, sec: 60, needCommand: true, command: "!시간" };
  assert.equal(T.applyDonation(t, dn, set, { id: "a", amount: 1000, msg: "안녕", time: 100000 }, 100000).reason, "nocommand");
  // 시작 전이면 정할 시간에 더한다
  const e = T.applyDonation(t, dn, set, { id: "b", amount: 2000, msg: "화이팅 ! 시 간", time: 100000 }, 100000);
  assert.deepEqual([e.add, t.total], [120000, 420000]);
  assert.equal(T.applyDonation(t, dn, {}, { id: "c", amount: 1000, time: 90000 }, 100000), null); // 켜기 전
  assert.equal(T.applyDonation(t, dn, {}, { id: "d", amount: 1000, time: 1000 }, 200000), null); // 2분 넘게 지난 것
  T.setup(t, { mode: "up" }, 100000);
  assert.equal(T.applyDonation(t, dn, {}, { id: "e", amount: 1000, time: 100000 }, 100000).reason, "mode");
  T.setDonationBlocked(dn, "금액 숨김");
  assert.equal(T.applyDonation(t, dn, {}, { id: "f", amount: 1000, time: 100000 }, 100000), null);
});
test("0에서 멈춘 뒤 후원: 남은 0 에서 더하고 멈춘 채로, 99:59:59 면 max", () => {
  const t = T.createTimer();
  T.setup(t, { total: 10000, end: "stop" }, 0);
  T.start(t, 0);
  const dn = T.createDonation();
  T.setDonationOn(dn, true, 0);
  const e = T.applyDonation(t, dn, { unit: 1000, sec: 60 }, { id: "a", amount: 1000, time: 15000 }, 15000);
  assert.deepEqual([e.add, t.running, at(t, 15000).main], [60000, false, "1:00"]);
  T.adjust(t, T.MAX_MS, 15000);
  assert.equal(T.applyDonation(t, dn, { unit: 1000, sec: 60 }, { id: "b", amount: 1000, time: 15000 }, 15000).reason, "max");
  // 되살리기: 이상한 기록은 버리고 seq 는 이어서
  const r = T.normalizeDonation({ on: true, seen: ["a", 3], log: [{ seq: 7, at: 1, amount: 1000, add: 60000 }, null, { seq: "x" }], seq: 2 });
  assert.deepEqual([r.on, r.seen, r.log.length, r.seq], [true, ["a"], 1, 7]);
  assert.equal(T.clearDonationLog(r), true);
  assert.equal(T.clearDonationLog(r), false);
});
test("싣는 곳·설정 백업: 엔진은 chatPoll.js 앞, 보기 설정·OBS 키는 내보내기에 넣고 값 검사", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
  const manifest = JSON.parse(read("manifest.json"));
  const js = manifest.content_scripts.find((c) => (c.js || []).includes("src/chatPoll.js")).js;
  assert.ok(js.indexOf("src/chatTimerEngine.js") >= 0 && js.indexOf("src/chatTimerEngine.js") < js.indexOf("src/chatPoll.js"));
  const html = read("chatPoll.html");
  assert.ok(html.indexOf("src/chatTimerEngine.js") < html.indexOf("src/chatPollPage.js"));
  assert.ok(/src\/coloris\.min\.js/.test(html) && /src\/coloris\.min\.css/.test(html));
  assert.ok(/data-kind-tab="timer"/.test(html));
  assert.ok(!/<select\b/.test(html.slice(html.indexOf('id="ckMain"'), html.indexOf("<!-- 항목 룰렛:"))));
  const settings = read("src/settings.js");
  for (const key of ["cheeseChatTimer", "cheeseChatTimerDonation", "cheeseChatTimerObsBg", "cheeseChatTimerObsScale", "cheeseChatTimerObsSize", "cheeseChatTimerObsCustomSize"]) {
    assert.ok(settings.includes(`"${key}", //`), key);
  }
  assert.ok(/key === "cheeseChatTimer"\) return normalizeChatTimerSettings/.test(settings));
  assert.ok(/key === "cheeseChatTimerDonation"\) return normalizeChatTimerDonationSettings/.test(settings));
  // 진행 상태(시작 시각·구간 기록)는 이 탭 sessionStorage 에만
  assert.ok(!settings.includes("cheesePlatterChatTimer"));
});
console.log(`chat timer engine: ${passed} passed`);
