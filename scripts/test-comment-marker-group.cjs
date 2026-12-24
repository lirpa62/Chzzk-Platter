"use strict";
const assert = require("assert");
const vm = require("vm");
const { readFileSync } = require("fs");

const source = readFileSync("src/content.js", "utf8");
const pick = (re) => {
  const match = source.match(re);
  assert.ok(match, String(re));
  return match[0];
};
const code = [
  pick(/const COMMENT_MARKER_GROUP_GAP_PX = \d+;/),
  pick(/const COMMENT_MARKER_GROUP_MAX_SPAN_PX = \d+;/),
  pick(/\n {2}function groupCommentMarkersByPixel\([\s\S]*?\n {2}\}\n/),
].join("\n");
const sandbox = {};
vm.runInNewContext(`${code}\nthis.group = groupCommentMarkersByPixel; this.GAP = COMMENT_MARKER_GROUP_GAP_PX; this.SPAN = COMMENT_MARKER_GROUP_MAX_SPAN_PX;`, sandbox);
const { group, GAP, SPAN } = sandbox;

const at = (...seconds) => seconds.map((s) => ({ seconds: s }));
const shape = (groups) => groups.map((g) => g.map((m) => m.seconds));

let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`  ok - ${name}`); };

// 1000초 영상, 폭 1000px → 1초 = 1px.
test("떨어진 마커는 하나씩 둔다", () => {
  assert.deepEqual(shape(group(at(100, 200, 300), 1000, 1000)), [[100], [200], [300]]);
});

test("이웃이 정해 둔 거리 안이면 묶는다", () => {
  assert.deepEqual(shape(group(at(100, 100 + GAP - 1, 300), 1000, 1000)), [[100, 100 + GAP - 1], [300]]);
  assert.deepEqual(shape(group(at(100, 100 + GAP), 1000, 1000)), [[100], [100 + GAP]]);
});

test("이웃끼리 이어지면 한 묶음이지만 묶음 폭은 정해 둔 만큼까지", () => {
  const seconds = [];
  for (let s = 0; s <= 200; s += GAP - 2) seconds.push(100 + s);
  const groups = group(at(...seconds), 1000, 1000);
  groups.forEach((g) => assert.ok(g[g.length - 1].seconds - g[0].seconds <= SPAN));
  assert.equal(groups.flat().length, seconds.length);
});

test("이웃 묶음의 점(첫·끝 가운데)끼리는 정해 둔 거리 이상 떨어진다", () => {
  const seconds = [];
  for (let i = 0; i < 300; i += 1) seconds.push(Math.round((i * 7919) % 997) + 1);
  seconds.sort((a, b) => a - b);
  const groups = group(at(...seconds), 1000, 1000);
  const centers = groups.map((g) => (g[0].seconds + g[g.length - 1].seconds) / 2);
  centers.slice(1).forEach((c, i) => assert.ok(c - centers[i] >= GAP, `${centers[i]} → ${c}`));
});

test("폭이 넓어지면(전체 화면) 덜 묶인다", () => {
  const markers = at(100, 105, 110, 115);
  assert.equal(group(markers, 1000, 1000).length, 1);
  assert.equal(group(markers, 1000, 4000).length, 4);
});

test("폭을 아직 모르면 묶지 않는다", () => {
  assert.deepEqual(shape(group(at(100, 101), 1000, 0)), [[100], [101]]);
  assert.deepEqual(shape(group(at(100), 0, 1000)), []);
});

test("묶음 툴팁은 줄 수를 정해 두고 나머지는 눌러서 보게 한다", () => {
  assert.match(source, /const COMMENT_MARKER_GROUP_TOOLTIP_LINES = 4;/);
  const fn = pick(/\n {2}function buildCommentMarkerGroupPreviewInner\([\s\S]*?\n {2}\}\n/);
  assert.ok(fn.includes("group.slice(0, COMMENT_MARKER_GROUP_TOOLTIP_LINES)"));
  assert.ok(fn.includes("눌러서 고르기"));
});

test("묶음 숫자는 재생바 누름 영역 위에 두고 구간은 누름을 막지 않는 괄호로 그린다", () => {
  const box = {};
  vm.runInNewContext(
    `const escapeAttribute = String, formatSeconds = String;
     ${pick(/\n {2}function formatCommentMarkerGroupRange\([\s\S]*?\n {2}\}\n/)}
     ${pick(/\n {2}function renderCommentMarkerGroup\([\s\S]*?\n {2}\}\n/)}
     this.render = renderCommentMarkerGroup;`, box);
  const html = box.render(at(100, 150, 300), 2, 1000);
  assert.match(html, /is-group" style="left:20%"[^>]*data-group-index="2"/);
  assert.match(html, /marker-range" style="left:20%;--cheese-marker-span:20%"/);
  assert.match(box.render(at(100, 100), 0, 1000), /--cheese-marker-span:0%/);
  const css = readFileSync("src/content.css", "utf8");
  assert.match(css, /\.cheese-search-comment-marker\.is-group,\n\.pzp-pc--fullscreen \.cheese-search-comment-marker\.is-group \{\n {2}bottom: calc\(100% \+ 6px\);/);
  const range = css.match(/\n\.cheese-search-comment-marker-range \{[^}]*\}/)[0];
  assert.ok(range.includes("pointer-events: none") && range.includes("min-width: 8px"));
});

test("마커 레이어의 z-index 를 재생바 안에 가둬 단추 말풍선을 덮지 않는다", () => {
  assert.match(source, /sliderRoot\.style\.isolation = "isolate";/);
});

console.log(`\n전부 통과(${passed}개)`);
