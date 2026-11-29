// 다시보기 구간 반복 저장(abLoopStore.js): 구간 더하기·고치기·지우기·되돌리기, 공유 코드·파일, 재생 순서,
// 그리고 content 브리지·플레이어 패널·관리 화면·설정(백업 키)에 이어 붙였는지.
// 실제 다시보기에서 저장·차례 재생·멈춤·2번 반복·코드 넣기·관리 화면에서 열기는 헤드리스 실측으로 확인했다.
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const S = require("../src/abLoopStore.js");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const CH = "0123456789abcdef0123456789abcdef"; // 지어낸 채널

(async () => {
  let st = S.normalize(null);
  let r = S.addSegment(st, "123", { name: "", a: 62, b: 95.44 }, { title: "지어낸 다시보기", channelId: CH, channelName: "지어낸채널", duration: 3000, thumb: "https://evil.example/x.jpg" });
  assert.equal(r.segment.name, "01:02–01:35", "이름을 비우면 시간 이름");
  assert.equal(r.segment.b, 95.4, "0.1초 단위");
  assert.equal(r.state.videos["123"].title, "지어낸 다시보기");
  assert.equal(r.state.videos["123"].thumb, "", "치지직·네이버 밖 썸네일은 받지 않는다");
  st = r.state;
  st = S.addSegment(st, "123", { name: "후렴", a: 10, b: 20 }).state;
  assert.deepEqual(st.videos["123"].segments.map((seg) => seg.name), ["후렴", "01:02–01:35"], "시작 시각 순서");
  assert.equal(S.addSegment(st, "123", { a: 10, b: 20.02 }).duplicate, true, "같은 시간은 다시 넣지 않는다");
  assert.equal(S.addSegment(st, "123", { a: 10, b: 10.5 }).error, "range", "1초보다 짧은 구간은 안 된다");
  assert.deepEqual([S.addSegment(st, "123", { a: 30, b: 12 }).segment.a, S.addSegment(st, "123", { a: 30, b: 12 }).segment.b], [12, 30], "A·B 가 바뀌면 바꿔 끼운다");
  assert.equal(S.addSegment(st, "x1", { a: 1, b: 5 }).error, "video");

  const timeNamed = st.videos["123"].segments[1];
  let u = S.updateSegment(st, "123", timeNamed.id, { a: 70 });
  assert.equal(u.segment.name, "01:10–01:35", "시간 이름 구간은 시간을 고치면 이름도 따라간다");
  u = S.updateSegment(st, "123", st.videos["123"].segments[0].id, { b: 25 });
  assert.equal(u.segment.name, "후렴", "붙인 이름은 그대로");
  assert.equal(S.updateSegment(st, "123", st.videos["123"].segments[0].id, { b: 10.2 }).error, "range");

  const removed = S.removeSegments(st, "123", [st.videos["123"].segments[0].id]);
  assert.equal(removed.removed.length, 1);
  const back = S.restoreSegments(removed.state, "123", removed.removed);
  assert.equal(back.restored, 1);
  assert.equal(back.state.videos["123"].segments[0].id, st.videos["123"].segments[0].id, "되돌리면 id 도 그대로");
  const gone = S.removeSegments(st, "123", st.videos["123"].segments.map((seg) => seg.id));
  assert.equal(gone.state.videos["123"], undefined, "구간이 모두 없으면 다시보기도 지운다");

  // 공유 코드: 이름·시간만, 제목은 담지 않는다. 같은 구간은 건너뛴다.
  const code = await S.encodeShareCode(st, ["123"]);
  assert.ok(code.startsWith("CAB1:"));
  const decoded = await S.decodeShareCode(`  ${code}\n`);
  assert.deepEqual(decoded.map((v) => [v.videoNo, v.segments.map((seg) => [seg.name, seg.a, seg.b])]), [["123", [["후렴", 10, 20], ["01:02–01:35", 62, 95.4]]]]);
  const merged = S.mergeImported(S.normalize(null), decoded);
  assert.equal(merged.added, 2);
  assert.equal(merged.state.videos["123"].title, "", "받은 구간에는 제목이 없다(열 때 채운다)");
  assert.equal(S.mergeImported(st, decoded).skipped, 2);
  await assert.rejects(S.decodeShareCode("CPL1:abc"), /CAB1:/);
  await assert.rejects(S.decodeShareCode("CAB1:@@"), /올바르지/);

  // 파일: 제목·채널은 믿지 않는다.
  const file = S.exportFile(st);
  file.videos[0].title = "거짓 제목";
  const parsed = S.parseFile(JSON.stringify(file));
  assert.equal(parsed[0].title, undefined);
  assert.equal(parsed[0].segments.length, 2);
  assert.throws(() => S.parseFile({ format: "cheese-platter-playlist" }), /구간 반복 파일이 아닙니다/);

  // 이름의 제어·방향 문자는 뺀다.
  assert.equal(S.normalizeSegment({ name: "a‮b\u0000c", a: 1, b: 3 }).name, "abc");

  // 재생 순서
  const segs = st.videos["123"].segments;
  assert.deepEqual(S.playOrder(segs, "order", segs[1].id), { ids: segs.map((seg) => seg.id), index: 1 });
  assert.equal(S.playOrder(segs, "shuffle", segs[1].id).ids[0], segs[1].id, "무작위는 고른 구간부터");
  assert.deepEqual(S.normalizePrefs({ cheeseVodAbPlayMode: "zz", cheeseVodAbRepeatEach: 4, cheeseVodAbListEnd: "stop" }), { mode: "one", repeat: 1, end: "stop" });

  // 채널별 묶음
  const two = S.addSegment(st, "456", { a: 1, b: 5 }, { channelId: CH, channelName: "지어낸채널" }).state;
  const groups = S.channelsOf(two);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].videos.length, 2);
  assert.equal(groups[0].segments, 3);

  // 이어 붙이기
  const manifest = JSON.parse(read("manifest.json"));
  const contentScripts = manifest.content_scripts.find((entry) => entry.js.includes("src/content.js")).js;
  assert.ok(contentScripts.indexOf("src/abLoopStore.js") >= 0 && contentScripts.indexOf("src/abLoopStore.js") < contentScripts.indexOf("src/content.js"), "content.js 앞에 싣는다");
  const war = manifest.web_accessible_resources.flatMap((entry) => entry.resources);
  for (const file of ["abLoop.html", "src/abLoop.js", "src/abLoop.css", "src/abLoopStore.js"]) assert.ok(war.includes(file), `${file} 공개`);
  for (const script of ["scripts/build-chrome-package.sh", "scripts/build-firefox-package.sh"]) assert.match(read(script), /copy_path "abLoop\.html"/);
  const content = read("src/content.js");
  assert.match(content, /data\?\.source !== "cheese-ab-segments"/);
  assert.match(content, /performance\.timeOrigin < Number\(pending\.at\) - 1000/, "표식은 그 뒤에 열린 문서만 쓴다");
  const mixer = read("src/audioMixer.js");
  assert.match(mixer, /if \(abSegReachedEnd\(video\)\) return;/, "B 에 닿으면 차례 재생부터 본다");
  assert.match(mixer, /abSegPanelHtml\(\) \+/);
  const settings = read("src/settings.js");
  for (const key of ["cheeseVodAbPlayMode", "cheeseVodAbRepeatEach", "cheeseVodAbListEnd"]) {
    assert.match(settings, new RegExp(`SETTINGS_STORAGE_KEYS[\\s\\S]*?"${key}"`), `${key} 설정 내보내기`);
    assert.match(settings, new RegExp(`key === "${key}"`), `${key} 불러오기 검사`);
  }
  assert.match(settings, /SETTINGS_FULL_DATA_KEYS = new Set\(\[[\s\S]*?"cheeseVodAbSegments"/, "저장 구간은 전체 백업");
  assert.doesNotMatch(settings.match(/SETTINGS_FULL_DATA_KEYS = new Set\(\[[\s\S]*?\]\);/)[0], /"cheeseVodAbPendingPlay"/, "여는 표식은 백업하지 않는다");
  assert.match(read("src/settingsBoot.js"), /"src\/abLoopStore\.js"/);
  const html = read("settings.html");
  assert.ok(html.includes('data-new-feature="vod-ab-segments"') && html.includes('id="openAbLoop"'));
  // 플레이어는 자기 위 누름 뒤 초점을 .pzp-pc 로 가져가 패널 글자 칸(코드 넣기 등)을 눌러도 칠 수 없었다.
  // 실제 다시보기에서 칸 밖을 누른 뒤 다시 눌러도 초점이 칸에 남고 글자가 들어가는 것을 확인했다.
  {
    const mixerSrc = fs.readFileSync(path.join(__dirname, "../src/audioMixer.js"), "utf8");
    const panelFn = mixerSrc.slice(mixerSrc.indexOf("function createAbLoopPanel()"), mixerSrc.indexOf("function createAbLoopButton()"));
    assert.match(panelFn, /for \(const type of \["pointerdown", "mousedown", "pointerup", "mouseup"\]\) \{\s*panel\.addEventListener\(type, \(e\) => e\.stopPropagation\(\)\);/,
      "구간 반복 패널 안 누름은 플레이어로 보내지 않는다");
    const css = fs.readFileSync(path.join(__dirname, "../src/audioMixer.css"), "utf8");
    assert.ok(!/\.cheese-ab-seg-item\.is-playing \{[^}]*box-shadow/.test(css), "재생 중 구간 줄에 왼쪽 막대 그림자 없음");
  }
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
