// 사이드바 치즈팜 숨김: 치지직이 치즈팜을 맨 위 메뉴에서 '인기 카테고리' 구역 안 배너로 옮겼다
// (nav > ul > li > div._banner_ > a[href="/cheezefarm"], 실측 2026-11-28).
// - li 바로 아래 a 만 보던 규칙이 맞지 않아 치즈팜을 숨겨도 남았다.
// - 인기 카테고리 숨김이 nav 를 통째로 숨겨 치즈팜까지 사라졌다.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const content = fs.readFileSync(path.join(__dirname, "..", "src", "content.js"), "utf8");

assert.ok(content.includes('hiddenSel.push(`aside#sidebar li:has(> [class*="_banner_"] > a[href="/cheezefarm"])`);'),
  "치즈팜 숨김은 인기 카테고리 안 배너도 숨긴다");
assert.ok(/if \(featureFlags\.sbCheezefarm\) \{\s*hiddenSel\.push/.test(content), "치즈팜 숨김이 켜졌을 때만");
assert.ok(content.includes('`aside#sidebar nav.${SIDEBAR_POPCAT_FARM_ONLY_CLASS} > :not(:has(a[href="/cheezefarm"])) { display: none !important; }`'),
  "인기 카테고리만 숨기면 치즈팜 배너가 든 목록만 남긴다");

// applySidebarSections 의 인기 카테고리 분기
const at = content.indexOf('      else if (label.includes("인기카테고리")) {');
assert.ok(at >= 0, "인기 카테고리 분기");
const branch = content.slice(at + "      else ".length, content.indexOf("\n      }\n", at) + 8);
function run(flags, hasFarm) {
  const classes = new Set();
  const ctx = {
    featureFlags: flags,
    label: "인기카테고리치즈팜",
    SIDEBAR_POPCAT_FARM_ONLY_CLASS: "farm-only",
    nav: {
      querySelector: (sel) => (sel === 'a[href="/cheezefarm"]' && hasFarm ? {} : null),
      classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
    },
    hidden: null,
  };
  vm.createContext(ctx);
  vm.runInContext(`${branch}\nthis.result = hidden;`, ctx);
  return { hidden: ctx.result, farmOnly: classes.has("farm-only") };
}
assert.deepEqual(run({ sbPopularCategory: true, sbCheezefarm: false }, true), { hidden: false, farmOnly: true },
  "인기 카테고리만 숨김: 구역은 두고 치즈팜만 남긴다");
assert.deepEqual(run({ sbPopularCategory: true, sbCheezefarm: true }, true), { hidden: true, farmOnly: false },
  "둘 다 숨김: 구역째 숨긴다");
assert.deepEqual(run({ sbPopularCategory: false, sbCheezefarm: true }, true), { hidden: false, farmOnly: false },
  "치즈팜만 숨김: 구역은 그대로(배너는 CSS 규칙이 숨긴다)");
assert.deepEqual(run({ sbPopularCategory: true, sbCheezefarm: false }, false), { hidden: true, farmOnly: false },
  "구역 안에 치즈팜이 없으면 예전처럼 통째로 숨긴다");
console.log("전부 통과");
