"use strict";
// 다시보기 댓글 스포 방지: 가 본 가장 먼 위치 기준 판정, 영상별 상태(화면 스위치는 이 영상만), 치지직 댓글의 가장 늦은 시각,
// 설정 행·플래그·CSS 연결을 함수 단위로 확인한다.
const assert = require("assert");
const vm = require("vm");
const { readFileSync } = require("fs");

const source = readFileSync("src/content.js", "utf8");
const css = readFileSync("src/content.css", "utf8");
const html = readFileSync("settings.html", "utf8");
const pick = (re) => {
  const match = source.match(re);
  assert.ok(match, String(re));
  return match[0];
};
const fn = (name) => pick(new RegExp(`\\n {2}function ${name}\\([\\s\\S]*?\\n {2}\\}\\n`));

const code = [
  pick(/const COMMENT_SPOILER_ARM_DELAY_MS = \d+;/),
  pick(/const COMMENT_SPOILER_MEMORY_LIMIT = \d+;/),
  pick(/const commentSpoilerState = \{[\s\S]*?\n {2}\};/),
  "const commentSpoilerMemory = new Map();",
  fn("parseClockToSeconds"),
  fn("isCommentSpoilerFeatureOn"),
  fn("isCommentSpoilerActive"),
  fn("isCommentSpoilerMarkerHidden"),
  fn("rememberCommentSpoilerVideo"),
  fn("enterCommentSpoilerVideo"),
  fn("handleCommentSpoilerTime"),
  fn("handleCommentSpoilerLoadStart"),
  fn("getCommentSpoilerVideo"),
  fn("getCommentBoxLatestSeconds"),
].join("\n");

class FakeVideo {
  constructor(t) { this.currentTime = t; }
}
const sandbox = {
  featureFlags: { commentSpoiler: true, commentSpoilerAlways: false },
  currentVideoNo: "100",
  getCurrentVideoNo: () => sandbox.currentVideoNo,
  HTMLVideoElement: FakeVideo,
  video: new FakeVideo(0),
  document: { querySelector: () => sandbox.video },
  applied: 0,
  applyCommentSpoiler: () => { sandbox.applied += 1; },
  now: 1_000_000,
  Date: { now: () => sandbox.now },
};
vm.runInNewContext(
  `${code}\nthis.s = commentSpoilerState; this.mem = commentSpoilerMemory;
   this.enter = enterCommentSpoilerVideo; this.hidden = isCommentSpoilerMarkerHidden;
   this.time = handleCommentSpoilerTime; this.loadStart = handleCommentSpoilerLoadStart;
   this.latest = getCommentBoxLatestSeconds; this.active = isCommentSpoilerActive;`,
  sandbox,
);
const { s, enter, hidden, time, loadStart, latest, active } = sandbox;
const tick = (t) => { sandbox.video.currentTime = t; time({ target: sandbox.video }); };

let passed = 0;
const test = (name, run) => { run(); passed += 1; console.log(`  ok - ${name}`); };

test("새 영상은 설정 '항상 켜기' 값으로 시작한다", () => {
  enter("100");
  assert.equal(s.on, false);
  sandbox.featureFlags.commentSpoilerAlways = true;
  enter("200");
  sandbox.currentVideoNo = "200";
  assert.equal(s.on, true);
  assert.equal(active(), true);
});

test("영상이 바뀐 직후에는 재생 위치를 세지 않는다(이전 영상 위치가 남는 사이)", () => {
  sandbox.video.currentTime = 9000;
  time({ target: sandbox.video });
  assert.equal(s.reach, 0);
  sandbox.now += 2000;
  tick(30);
  assert.equal(s.reach, 30);
});

test("재생 위치보다 뒤의 마커만 가리고, 지나면 보인다", () => {
  assert.equal(hidden({ seconds: 20 }), false);
  assert.equal(hidden({ seconds: 600 }), true);
  s.nextThreshold = 600;
  const before = sandbox.applied;
  tick(601);
  assert.equal(hidden({ seconds: 600 }), false);
  assert.ok(sandbox.applied > before, "다음 시각을 지나면 다시 맞춘다");
});

test("되감아도 한 번 보인 것은 다시 가리지 않는다", () => {
  tick(10);
  assert.equal(s.reach, 601);
  assert.equal(hidden({ seconds: 600 }), false);
});

test("미리 본 마커는 재생 위치 앞이어도 보인다", () => {
  assert.equal(hidden({ seconds: 3000 }), true);
  s.peekMarkers.add("3000");
  assert.equal(hidden({ seconds: 3000 }), false);
});

test("화면 스위치는 이 영상만: 끄고 다른 영상에 가면 설정 값으로, 돌아오면 끈 채로", () => {
  s.on = false;
  enter("300");
  sandbox.currentVideoNo = "300";
  assert.equal(s.on, true);
  assert.equal(s.reach, 0);
  enter("200");
  sandbox.currentVideoNo = "200";
  assert.equal(s.on, false);
  assert.equal(s.reach, 601);
  assert.ok(s.peekMarkers.has("3000"));
});

test("꺼져 있거나 다른 영상 상태면 가리지 않는다", () => {
  s.on = true;
  sandbox.currentVideoNo = "999";
  assert.equal(hidden({ seconds: 99999 }), false);
  sandbox.currentVideoNo = "200";
  sandbox.featureFlags.commentSpoiler = false;
  assert.equal(hidden({ seconds: 99999 }), false);
  sandbox.featureFlags.commentSpoiler = true;
  assert.equal(hidden({ seconds: 99999 }), true);
});

test("새 영상을 불러오기 시작하면 그 사이 센 위치를 버린다(처음 보는 영상만)", () => {
  enter("400");
  sandbox.currentVideoNo = "400";
  s.reach = 7000;
  loadStart({ target: sandbox.video });
  assert.equal(s.reach, 0);
  s.reach = 50;
  sandbox.now += 5000;
  loadStart({ target: sandbox.video });
  assert.equal(s.reach, 50, "들어온 지 오래면 건드리지 않는다");
});

test("치지직 댓글의 가장 늦은 시각(시각 단추 글자)", () => {
  const box = (labels) => ({ querySelectorAll: () => labels.map((textContent) => ({ textContent })) });
  assert.equal(latest(box(["3:40", "2:11:57", "5:51:50"])), 5 * 3600 + 51 * 60 + 50);
  assert.equal(latest(box([])), -1);
  assert.equal(latest(box(["x"])), -1);
});

test("설정·플래그·그리기 연결", () => {
  assert.match(source, /commentSpoiler: true,/);
  assert.match(source, /commentSpoilerAlways: false,/);
  // 스위치 표시는 기본 켬, '항상 켜기'는 기본 끔.
  assert.ok(/"commentSpoiler"/.test(pick(/const FEATURE_DEFAULT_TRUE = new Set\(\[[\s\S]*?\]\);/)));
  assert.ok(!/"commentSpoilerAlways"/.test(pick(/const FEATURE_DEFAULT_TRUE = new Set\(\[[\s\S]*?\]\);/)));
  assert.match(readFileSync("src/settings.js", "utf8"), /DEFAULT_CHECKED = new Set\(\[[\s\S]*?"commentSpoiler",[\s\S]*?\]\);/);
  assert.ok(source.includes("<span>타임스탬프 스포 방지</span>"));
  assert.match(html, /data-feature="commentSpoiler"/);
  assert.match(html, /data-feature="commentSpoilerAlways"/);
  assert.match(html, /data-new-feature="comment-spoiler"/);
  assert.ok(fn("renderCommentTimestampMarkers").includes("!isCommentSpoilerMarkerHidden(marker)"));
  assert.ok(fn("renderCommentTimestampPanelItem").includes("is-spoiler-hidden"));
  assert.ok(fn("renderCommentTimestampPanel").includes("renderCommentSpoilerPanelToggle()"));
  assert.ok(fn("init").includes("syncCommentSpoilerGuard();"));
  assert.match(css, /\[data-cheese-spoiler="hidden"\] > \[class\*="_content_"\] > \[class\*="_text_"\] \{/);
  assert.match(css, /li\.is-spoiler-hidden strong \{/);
  assert.ok(!/<select/.test(html.slice(html.indexOf('data-feature="commentSpoiler"') - 3000, html.indexOf('data-feature="commentSpoilerAlways"'))));
});

console.log(`\n전부 통과(${passed}개)`);
