// 나만의 재생목록의 구간 항목: 저장한 반복 구간(다시보기 + A·B)을 담아 그 구간만 보고 다음 항목으로 넘어간다.
// 저장 모양(end·label), 공유 코드·파일 왕복, 시작을 끝 뒤로 옮기면 구간이 풀리는 것, 편집 화면 '반복 구간' 탭과
// 재생(구간 끝을 지나면 다음 항목, 목록 끝이면 멈춤) 연결을 확인한다.
// 실제 다시보기에서 두 구간(100.4–106.2, 200–205)을 차례로 보고 205.1초에 멈추는 것을 헤드리스로 확인했다.
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../src/playlistStore.js");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

(async () => {
  const seg = S.normalizeItem({ type: "video", videoNo: "123", start: 100.4, end: 106.24, label: "  첫‮ 구간 " });
  assert.equal(seg.start, 100);
  assert.equal(seg.end, 106.2, "끝은 0.1초까지");
  assert.equal(seg.label, "첫 구간", "이름의 방향 문자는 뗀다");
  assert.equal(S.segmentKey(seg), "video:123@100-106.2");
  assert.equal(S.segmentText(seg), "첫 구간 · 1:40–1:46");
  assert.equal(S.segmentText({ start: 200, end: 205, label: "03:20–03:25" }), "3:20–3:25", "시간 이름은 두 번 쓰지 않는다");
  const plain = S.normalizeItem({ type: "video", videoNo: "123", start: 100, end: 100.5, label: "x" });
  assert.ok(!("end" in plain) && !("label" in plain), "1초보다 짧으면 구간이 아니다");
  assert.equal(S.segmentKey(plain), "");

  let state = S.createList(S.normalize(null), "목록").state;
  const listId = state.lists[0].id;
  state = S.addItems(state, listId, [seg, { type: "video", videoNo: "5", start: 3, duration: 60 }]).state;
  assert.equal(Math.round(S.totalDuration(S.findList(state, listId))), 6 + 57, "구간은 구간 길이만 센다");
  const itemId = S.findList(state, listId).items[0].id;
  const moved = S.setStart(state, listId, itemId, 106).state;
  assert.ok(!("end" in S.findList(moved, listId).items[0]), "시작을 끝 가까이 옮기면 '여기부터' 항목이 된다");

  const list = S.findList(state, listId);
  const decoded = await S.decodeShareCode(await S.encodeShareCode(list));
  assert.deepEqual(decoded.items.map((i) => [i.videoNo, i.start, i.end, i.label]), [["123", 100, 106.2, "첫 구간"], ["5", 3, undefined, undefined]]);
  const parsed = S.parseFile(JSON.stringify(S.exportFile(state, null)));
  assert.deepEqual(parsed[0].items.map((i) => [i.start, i.end, i.label]), [[100, 106.2, "첫 구간"], [3, undefined, undefined]]);

  // 편집 화면: '반복 구간' 탭, 구간 저장소를 읽는다, 줄 = 구간 표시
  const html = read("playlist.html");
  assert.match(html, /data-add-tab="segment"/);
  assert.match(html, /data-add-body="segment"/);
  assert.ok(html.indexOf("src/abLoopStore.js") > html.indexOf("src/playlistStore.js"), "편집 화면이 구간 저장소를 싣는다");
  const page = read("src/playlist.js");
  assert.match(page, /if \(tab === "segment"\) void loadSegments\(\);/);
  assert.match(page, /changes\[AB\.KEY\] && add\.tab === "segment"/, "구간을 고치면 탭이 따라간다");
  assert.match(page, /class="pl-seg-badge"/);

  // 재생: 구간 끝을 '지나갈' 때만 다음으로(끝 뒤로 옮긴 것은 아님), 목록 끝이면 멈춤, 같은 영상의 0초 구간도 되돌아감
  const content = read("src/content.js");
  assert.match(content, /if \(!\(before < item\.end && now >= item\.end && now - before <= 2\)\) return;/);
  assert.match(content, /if \(playlistPlayback\.finished && video\.isConnected\) video\.pause\(\);/);
  assert.match(content, /if \(item\.start \|\| item\.end\) seekVideoToCommentTimestamp\(item\.start \|\| 0\);/);
  assert.match(content, /segment \? `구간 \$\{segment\}`/, "재생 패널 줄에 구간 표시");
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
