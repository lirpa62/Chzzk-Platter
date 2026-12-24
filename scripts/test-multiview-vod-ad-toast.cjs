"use strict";
// 멀티뷰 다시보기: 광고 중 채팅 입력 잠금, 모아보기 토스트의 이모티콘 그림.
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

// ── 토스트 이모티콘 ──
{
  // 채팅 줄 그리기의 결과(글자 + <img>)만 풀어 주는 작은 template.
  const template = () => ({
    set innerHTML(html) {
      const text = (value) => value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
      this.content = { childNodes: html.split(/(<img [^>]*>)/).filter(Boolean).map((part) => part.startsWith("<img ")
        ? { nodeName: "IMG", getAttribute: (name) => part.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? null }
        : { nodeName: "#text", textContent: text(part) }) };
    },
  });
  const box = { document: { createElement: template }, vodChatEmojiMap: { b_2: "https://ssl.pstatic.net/b2.png" },
    esc: (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") };
  vm.runInNewContext(`${cut("    function renderVodChatText(message)", "    function renderVodChatSpecialCard(")}\nthis.parts = vodChatTextParts;`, box);
  const parts = JSON.parse(JSON.stringify(box.parts({ text: "안녕 {:a_1:}{:b_2:} <반가워>", emojis: { a_1: "https://ssl.pstatic.net/a1.png" } })));
  assert.deepEqual(parts, [{ t: "안녕 " }, { e: "https://ssl.pstatic.net/a1.png", a: "a_1" },
    { e: "https://ssl.pstatic.net/b2.png", a: "b_2" }, { t: " <반가워>" }]);
  check(true, "채팅에 딸려 온 그림과 공용 이모티콘을 모두 그림 조각으로 나눈다");
  assert.deepEqual(JSON.parse(JSON.stringify(box.parts({ text: "{:x:}", emojis: { x: "https://example.com/x.png" } }))), [{ t: "x" }]);
  check(true, "치지직 그림 주소가 아니면 글자로 둔다");
  check(watch.includes("parts: vodChatTextParts({ ...newest, text: toastText })"), "토스트에 그림 조각을 넘긴다");
}
console.log(`\n전부 통과(${passed}개)`);
