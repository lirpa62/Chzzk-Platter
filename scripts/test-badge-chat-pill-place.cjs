#!/usr/bin/env node
// 배지 채팅 모아보기 알림 버튼의 자리와 그리기 방식.
// - 새로 연 라이브 페이지에서는 채팅 접기 버튼이 알림 버튼보다 늦게 생긴다. 늦게 생겨도 그 오른쪽으로 비켜야 한다.
// - 알림 버튼에 backdrop-filter 를 쓰면 그림자까지 포함한 범위가 영상과 겹쳐 RTX VSR 이 꺼진다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const source = read("src/multiviewBadgeChat.js");

const fn = source.match(/\n    function placePillBesideFold\(\) \{[\s\S]*?\n    \}\n/)?.[0];
assert.ok(fn, "placePillBesideFold 가 있다");
const rect = (left, width) => ({ left, width, right: left + width });
let fold = null;
const ctx = {
  popoverAnchor: { style: { left: "" } },
  popoverHeadingParent: { querySelector: () => fold, getBoundingClientRect: () => rect(1567, 353) },
};
vm.runInNewContext(`${fn}\nthis.place = placePillBesideFold;`, ctx);
const makeFold = (icon) => ({ getBoundingClientRect: () => rect(1567, 44), querySelector: () => icon && { getBoundingClientRect: () => icon } });

assert.equal(ctx.place(), false, "접기 버튼이 아직 없으면 기본 자리");
assert.equal(ctx.popoverAnchor.style.left, "");
fold = makeFold(rect(1575, 28));
assert.equal(ctx.place(), true, "나중에 생기면 자리를 옮긴다");
assert.equal(ctx.popoverAnchor.style.left, "40px", "아이콘 오른쪽 끝 + 4px");
assert.equal(ctx.place(), false, "같은 자리면 다시 쓰지 않는다");
fold = makeFold(null);
ctx.place();
assert.equal(ctx.popoverAnchor.style.left, "46px", "아이콘을 못 재면 버튼 칸 끝 + 2px");
fold = null;
assert.equal(ctx.place(), true, "접기 버튼이 없어지면 기본 자리로 돌아간다");
assert.equal(ctx.popoverAnchor.style.left, "");
assert.match(source, /foldObserver\.observe\(popoverHeadingParent, \{ childList: true \}\)/, "머리줄에 접기 버튼이 늦게 붙는 것을 지켜본다");
assert.match(source, /foldObserver\?\.disconnect\(\);/, "없앨 때 감시도 푼다");

const pill = source.slice(source.indexOf("`.cheese-mv-badge-chat-trigger { --pill-bg"), source.indexOf("`.cheese-mv-badge-chat-trigger:hover"));
assert.ok(pill.includes("box-shadow:var(--pill-shadow)"), "라이브 알림 버튼 규칙을 찾았다");
const css = read("src/multiview.css");
const vodPill = css.slice(css.indexOf(".mv-badge-chat-trigger {"), css.indexOf("}", css.indexOf(".mv-badge-chat-trigger {")));
for (const [name, rule] of [["라이브", pill], ["멀티뷰 다시보기", vodPill]]) {
  assert.doesNotMatch(rule.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, ""), /backdrop-filter/, `${name} 알림 버튼은 뒤 화면 흐림을 쓰지 않는다`);
}
console.log("전부 통과");
