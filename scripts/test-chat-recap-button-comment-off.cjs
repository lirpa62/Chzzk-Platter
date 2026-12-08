// 다시보기 '내 채팅 기록' 단추: 댓글 타임스탬프를 꺼 둔 사람에게도 붙는다.
// 증상: 댓글 타임스탬프 단추를 끄면 새로고침 뒤 '내 채팅 기록' 단추가 사라졌다(설정을 껐다 켜면 그때만 붙음).
// 원인: initCommentTimestampMarkers 가 댓글 타임스탬프가 꺼져 있으면 바로 끝나 ensureChatRecapButton 까지 가지 않았다.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const content = fs.readFileSync(path.join(__dirname, "..", "src/content.js"), "utf8");
const fn = (name) => {
  const at = content.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, name);
  return content.slice(at, content.indexOf("\n  }\n", at) + 5);
};

function run({ hidden, videoNo, openVideoNo = "", recapOn = true }) {
  const calls = [];
  const ctx = {
    VIDEO_COMMENT_BUTTON_CLASS: "cheese-video-comment-button",
    chatRecapOn: recapOn,
    chatRecapOpenVideoNo: openVideoNo,
    commentMarkerState: { videoNo: "", markers: [] },
    document: { querySelectorAll: () => [] },
    loadChatRecapClickAction: async () => {},
    loadCommentMarkersEnabled: async () => {},
    loadCommentFeatureEnabled: async () => {},
    loadCommentTsClickAction: async () => {},
    loadCommentTimestampMarkers: async () => calls.push("loadMarkers"),
    isCommentTimestampHidden: () => hidden,
    getCurrentVideoNo: () => videoNo,
    closeCommentTimestampPanel: () => calls.push("closeComment"),
    resetCommentTimestampMarkers: () => calls.push("resetMarkers"),
    ensureCommentTimestampButton: () => calls.push("commentButton"),
    ensureChatRecapButton: () => calls.push("recapButton"),
    closeChatRecapPanel: () => calls.push("closeRecap"),
    ensureRecapVodChannel: async () => calls.push("recapChannel"),
    scheduleCommentMarkerRender: () => {},
  };
  vm.createContext(ctx);
  vm.runInContext(`${fn("initCommentTimestampMarkers")}\n${fn("syncVodChatRecap")}\nthis.init = initCommentTimestampMarkers;`, ctx);
  ctx.init();
  return calls;
}

// 쓰는 설정과 같게: 댓글 타임스탬프 끔(cheeseFeatureHidden.commentTimestamp = true), 내 채팅 기록 켬
let calls = run({ hidden: true, videoNo: "123" });
assert.ok(calls.includes("recapButton"), `댓글 타임스탬프를 꺼도 '내 채팅 기록' 단추를 붙인다(${calls})`);
assert.ok(calls.includes("recapChannel"), "영상 채널도 확보한다(내 채팅 기록 켬)");
assert.ok(!calls.includes("commentButton") && !calls.includes("loadMarkers"), "댓글 타임스탬프 단추·마커는 여전히 만들지 않는다");

calls = run({ hidden: true, videoNo: "123", openVideoNo: "99" });
assert.ok(calls.includes("closeRecap"), "다른 영상에서 열어 둔 패널은 닫는다");
calls = run({ hidden: true, videoNo: "123", openVideoNo: "123" });
assert.ok(!calls.includes("closeRecap"), "같은 영상에서 열어 둔 패널은 그대로");
calls = run({ hidden: true, videoNo: "" });
assert.ok(calls.includes("closeRecap") && !calls.includes("recapButton"), "다시보기가 아니면 패널을 닫고 단추를 붙이지 않는다");
calls = run({ hidden: true, videoNo: "123", recapOn: false });
assert.ok(!calls.includes("recapChannel"), "내 채팅 기록을 끄면 채널을 받지 않는다");

// 댓글 타임스탬프를 켠 경우는 예전과 같다
calls = run({ hidden: false, videoNo: "123" });
assert.deepEqual(calls.filter((c) => c !== "resetMarkers"), ["commentButton", "recapButton", "recapChannel", "loadMarkers"], "켠 경우: 두 단추 + 마커 불러오기");

console.log("전부 통과");
