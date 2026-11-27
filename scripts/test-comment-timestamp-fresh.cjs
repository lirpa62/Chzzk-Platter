// 댓글 타임스탬프: 영상에 들어올 때마다(새로고침·SPA 이동) 배경 캐시(30분)를 건너뛰고 댓글을 새로 받는다.
// 서비스 워커가 깨어 있는 동안 메모리 캐시가 새로고침을 넘어 남아, 댓글을 고치고 새로고침해도
// (강력 새로고침 포함) 고치기 전 타임스탬프가 그대로였다. 페이지마다 첫 요청만 새로 받게 했을 때는
// 다른 화면에 갔다 SPA 로 돌아오면 여전히 고치기 전 값이었다.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const bg = read("src/background.js");
const content = read("src/content.js");
const topFn = (src, name) => {
  const at = src.indexOf(`\nasync function ${name}(`);
  assert.ok(at >= 0, name);
  return src.slice(at, src.indexOf("\n}\n", at) + 3);
};

(async () => {
  // 배경: fresh 면 캐시를 읽지 않고 새로 받는다. 새로 받은 값은 다시 캐시에 둔다.
  let text = "00:10 첫 장면";
  let pages = 0;
  const ctx = {
    commentTimestampCache: new Map(),
    COMMENT_TIMESTAMP_CACHE_VERSION: 6,
    COMMENT_TIMESTAMP_CACHE_TTL_MS: 30 * 60 * 1000,
    COMMENT_TIMESTAMP_MAX_PAGES: 5,
    COMMENT_TIMESTAMP_PAGE_SIZE: 50,
    Date,
    fetchCommentPage: async () => {
      pages += 1;
      return { comments: { data: [{ content: text }], totalCount: 1 } };
    },
    collectCommentEntries: (items) => (items || []).map((c) => c.content),
    buildTimestampMarkers: (entries) => entries.slice(),
  };
  vm.createContext(ctx);
  vm.runInContext(`${topFn(bg, "fetchCommentTimestamps")}\nthis.f = fetchCommentTimestamps;`, ctx);

  let r = await ctx.f("123");
  assert.equal(r.markers[0], "00:10 첫 장면");
  text = "00:10 첫 장면\n00:20 고친 뒤 더한 줄";
  r = await ctx.f("123");
  assert.equal(pages, 1, "fresh 가 아니면 30분 캐시를 쓴다");
  assert.equal(r.markers[0], "00:10 첫 장면");
  r = await ctx.f("123", { fresh: true });
  assert.equal(pages, 2, "fresh 면 캐시가 있어도 새로 받는다");
  assert.equal(r.markers[0], "00:10 첫 장면\n00:20 고친 뒤 더한 줄", "고친 댓글이 반영된다");
  r = await ctx.f("123");
  assert.equal(pages, 2, "새로 받은 값은 다시 캐시에 둔다");
  assert.equal(r.markers[0], "00:10 첫 장면\n00:20 고친 뒤 더한 줄");

  // 메시지 연결
  assert.ok(/fetchCommentTimestamps\(message\.payload\?\.videoNo, \{\s*fresh: message\.payload\?\.fresh === true,\s*\}\)/.test(bg),
    "배경이 fresh 를 넘긴다");
  const loader = content.slice(content.indexOf("  async function loadCommentTimestampMarkers("),
    content.indexOf("\n  }\n", content.indexOf("  async function loadCommentTimestampMarkers(")));
  assert.ok(/payload: \{ videoNo, fresh: true \}/.test(loader), "content.js 는 영상에 들어올 때마다 fresh 로 받는다");
  assert.ok(!/commentTimestampFetchedVideos/.test(content), "페이지마다 첫 요청만 새로 받던 기록은 없앴다");
  // 영상이 바뀔 때만 부른다(같은 영상에 머무는 동안 다시 받지 않는다).
  const calls = content.match(/[^n] loadCommentTimestampMarkers\(/g) || [];
  assert.equal(calls.length, 1, "부르는 곳은 한 군데");
  const init = content.slice(content.indexOf("  function initCommentTimestampMarkers("));
  assert.ok(/if \(commentMarkerState\.videoNo !== videoNo\) \{[\s\S]*?void loadCommentTimestampMarkers\(videoNo\);/.test(init.slice(0, 3000)),
    "보는 영상이 바뀔 때만 부른다");
  console.log("전부 통과");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
