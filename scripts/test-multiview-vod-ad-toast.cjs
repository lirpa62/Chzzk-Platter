"use strict";
// 멀티뷰 다시보기: 광고 중 채팅 입력 잠금.
const assert = require("node:assert/strict");
const vm = require("node:vm");
const path = require("node:path");
const { readFileSync } = require("node:fs");
const read = (file) => readFileSync(path.join(__dirname, "..", file), "utf8");
const watch = read("src/multiviewWatch.js");
const local = read("src/replayLocalChat.js");
const cut = (from, to) => {
  const start = watch.indexOf(from);
  const end = watch.indexOf(to, start);
  assert.ok(start >= 0 && end > start, from);
  return watch.slice(start, end);
};
let passed = 0;
const check = (ok, label) => { assert.ok(ok, label); passed += 1; console.log(`  PASS ${label}`); };

// ── 광고 중 입력 잠금 ──
{
  const T = { calls: [], source: "video:1", ad: undefined };
  vm.runInNewContext(`
    const vodLocalChatForm = {};
    const vodChatSourceId = T.source;
    const cells = { get: (id) => (id === "video:1" ? { dataset: { adPlaying: T.ad } } : undefined) };
    ${cut("    function syncVodComposerAd()", "    const vodBadgeChatAnchor")}
    T.sync = syncVodComposerAd;
  `, { T, Boolean, CheeseReplayLocalChat: { setComposerBlocked: (form, blocked, reason) => T.calls.push([blocked, reason]) } });
  T.sync(); T.ad = "true"; T.sync(); T.ad = "false"; T.sync();
  check(T.calls.map(([blocked]) => blocked).join() === "false,true,false", "보고 있는 칸이 광고 중일 때만 잠근다");
  check(T.calls[1][1] === "광고 중에는 입력할 수 없습니다", "잠긴 까닭을 입력칸에 적는다");
  check(/pane\.sourceId\(\) === channelId\) pane\.syncAd\(\);/.test(cut('if (data.type === "FRAME_AD_STATUS")', 'if (data.type === "FRAME_QUALITY_STATE")')),
    "칸이 광고 시작·끝을 알리면 그 다시보기를 보는 채팅만 맞춘다");
  check(/vodChatSourceId = selectedId;\s*vodChatRenderSignature = "";\s*syncVodComposerAd\(\);/.test(watch),
    "광고 중인 다시보기로 채팅을 바꿔도 바로 잠근다");
  check(/\[COMPOSER_SET_BLOCKED\] = \(next, reason = BLOCKED_PLACEHOLDER\)/.test(local) &&
    /input\.placeholder = blocked \? reason : placeholder;/.test(local), "까닭을 주지 않으면 예전 문구를 쓴다");
}
console.log(`\n전부 통과(${passed}개)`);
