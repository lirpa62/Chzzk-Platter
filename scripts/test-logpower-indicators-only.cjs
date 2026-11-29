// 통나무파워 '표시만' 배지: 보유 통나무파워 표시를 꺼도 자동 획득 중이면 숫자 없이 '적립 중'·1시간 타이머만 보인다.
// 예전에는 두 표시가 보유량 배지 안에만 있어, 보유량 표시를 끄면 적립 판정·타이머까지 멈춰 보이지 않았다.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const content = read("src/content.js");
const css = read("src/content.css");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const between = (start, end) => {
  const at = content.indexOf(start);
  assert.ok(at >= 0, start);
  const stop = content.indexOf(end, at);
  assert.ok(stop > at, end);
  return content.slice(at, stop);
};

// 1) 언제 배지를 그리나
{
  const ctx = vm.createContext({ featureFlags: {}, logPowerProgressMode: "badge", logPowerTimerMode: "badge" });
  vm.runInContext(`${between("  function logPowerIndicatorsOnly()", "  // ── ")}`.split("\n  // 통나무파워 배지(보유량이나 표시만)를 그릴지.")[0] +
    between("  // 통나무파워 배지(보유량이나 표시만)를 그릴지.", "\n  }\n") + "\n  }\n" +
    "this.only = logPowerIndicatorsOnly; this.wanted = logPowerBadgeWanted;", ctx);
  const set = (flags, progress = "badge", timer = "badge") => {
    ctx.featureFlags = flags;
    ctx.logPowerProgressMode = progress;
    ctx.logPowerTimerMode = timer;
  };
  set({ chatLogPower: true, chatLogPowerAuto: false });
  check(ctx.wanted() && !ctx.only(), "보유량 표시를 켜면 지금처럼 숫자 배지");
  set({ chatLogPower: false, chatLogPowerAuto: true });
  check(ctx.wanted() && ctx.only(), "보유량 표시를 끄고 자동 획득 중이면 표시만 배지");
  set({ chatLogPower: false, chatLogPowerAuto: true }, "off", "tooltip");
  check(ctx.wanted() && ctx.only(), "표시 위치가 하나라도 '끔'이 아니면 표시만 배지");
  set({ chatLogPower: false, chatLogPowerAuto: true }, "off", "off");
  check(!ctx.wanted(), "두 표시 위치가 모두 '끔'이면 배지를 그리지 않는다");
  set({ chatLogPower: false, chatLogPowerAuto: false });
  check(!ctx.wanted(), "자동 획득도 꺼져 있으면 배지를 그리지 않는다(타이머가 시작되지 않는다)");
}

// 2) 표시만 배지는 보일 것이 있을 때만 드러난다
{
  const elements = new Map();
  for (const name of ["progress", "tip-progress", "timer", "tip-timer"]) elements.set(`.cheese-logpower-${name}`, { hidden: true });
  const classes = new Set();
  const badge = {
    hidden: false,
    querySelector: (key) => elements.get(key),
    classList: { contains: (key) => classes.has(key), toggle: (key, value) => (value ? classes.add(key) : classes.delete(key)) },
  };
  const ctx = vm.createContext({
    document: { getElementById: () => badge }, LOGPOWER_BADGE_ID: "badge",
    getCurrentLiveChannelId: () => "A",
    logPowerHourChannelId: "", logPowerHourEndsAt: 0,
    logPowerWatchActive: false, logPowerWatchActiveChannelId: "A", logPowerWatchActiveUntil: 0,
    logPowerProgressMode: "badge", logPowerTimerMode: "badge", logPowerEarningColor: false,
    reportMultiviewLogPower: () => {},
    logPowerIndicatorsOnly: () => true,
  });
  vm.runInContext(`${between("  function updateLogPowerIndicators()", "  // ── 1시간 보상 획득 토스트")}\nthis.update = updateLogPowerIndicators;`, ctx);
  ctx.update();
  check(badge.hidden === true && classes.has("is-indicators-only"), "적립 중도 타이머도 아니면 표시만 배지는 숨는다");
  ctx.logPowerWatchActive = true;
  ctx.update();
  check(badge.hidden === false && elements.get(".cheese-logpower-progress").hidden === false, "적립 중이면 '적립 중'만 보인다");
  ctx.logPowerWatchActive = false;
  ctx.logPowerHourChannelId = "A";
  ctx.logPowerHourEndsAt = Date.now() + 60000;
  ctx.update();
  check(badge.hidden === false && elements.get(".cheese-logpower-timer").hidden === false, "1시간 타이머가 돌면 타이머가 보인다");
  ctx.logPowerTimerMode = "tooltip";
  ctx.update();
  check(badge.hidden === false && elements.get(".cheese-logpower-tip-timer").hidden === false,
    "툴팁 위치면 아이콘만 남고 툴팁에 타이머가 있다");
  ctx.logPowerTimerMode = "off";
  ctx.update();
  check(badge.hidden === true, "그 표시의 위치가 '끔'이면 배지도 숨는다");
  ctx.logPowerIndicatorsOnly = () => false;
  ctx.update();
  check(badge.hidden === false && !classes.has("is-indicators-only"), "보유량 표시를 켜면 늘 보이는 숫자 배지로 돌아간다");
}

// 3) 적립 판정·타이머·배지 경로가 보유량 스위치 대신 '배지를 그릴지'를 본다
check(/const on = logPowerBadgeWanted\(\) && !!channelId;\n    if \(!on\) \{\n      stopLogPowerTimer\(\);/.test(content),
  "배지·적립 추적을 켜고 끄는 곳(applyLogPowerBadge)");
check(/if \(!logPowerBadgeWanted\(\)\) return;\n    logPowerHourChannelId = channelId;/.test(content), "1시간 타이머 카운트다운");
check(/const amount = on && featureFlags\.chatLogPower && logPowerCachedAmount != null/.test(content),
  "멀티뷰 헤더에는 보유량 표시를 켰을 때만 보유량을 보낸다");
check(/applyLogPowerBadge\(\);\n        updateLogPowerIndicators\(\); \/\/ 배지 표시\/색 즉시 반영/.test(content),
  "표시 위치를 바꾸면 표시만 배지가 생기거나 사라진다");
check(/#cheese-logpower-badge\[hidden\] \{\n  display: none !important;/.test(css) &&
  /#cheese-logpower-badge\.is-indicators-only \.cheese-logpower-text,\n#cheese-logpower-badge\.is-indicators-only \.cheese-logpower-tooltip-value \{\n  display: none;/.test(css),
  "표시만 배지는 숫자·툴팁 보유량을 숨긴다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
