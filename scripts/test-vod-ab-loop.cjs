// 다시보기 구간 반복(audioMixer.js): 시각 읽기·쓰기, 버튼을 플레이어 버튼 목록(배치·좁을 때 숨김·설정)에 모두 올렸는지,
// 단축키([ A · ] B · \ 풀기)와 기본 숨김. 실제 반복은 헤드리스 실측(다시보기에서 34.9초 → 31.9초로 되풀이)으로 확인했다.
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const mixer = read("src/audioMixer.js");
const content = read("src/content.js");
const settings = read("src/settings.js");
const html = read("settings.html");
const css = read("src/audioMixer.css");
const pick = (source, re, label) => {
  const m = source.match(re);
  assert.ok(m, `${label} 를 찾지 못함`);
  return m[0];
};

const ctx = {};
vm.createContext(ctx);
vm.runInContext(`${pick(mixer, /function formatAbTime\(seconds\) \{[\s\S]*?\n  \}\n/, "formatAbTime")}
${pick(mixer, /function parseAbTime\(text\) \{[\s\S]*?\n  \}\n/, "parseAbTime")}
this.f = formatAbTime; this.p = parseAbTime;`, ctx);
assert.equal(ctx.f(31.9), "00:31");
assert.equal(ctx.f(3723), "1:02:03");
assert.equal(ctx.p("1:02:03"), 3723);
assert.equal(ctx.p("62:03"), 3723);
assert.equal(ctx.p("95"), 95);
assert.equal(ctx.p("1:2:3:4"), null);
assert.equal(ctx.p("abc"), null);
assert.equal(ctx.p(""), null);

// 플레이어 버튼 목록 세 곳(배치)·좁을 때 숨김 클래스·설정 라벨·다시보기 전용 표시
for (const [name, source] of [["audioMixer", mixer], ["content", content], ["settings", settings]]) {
  assert.match(source, /"roleChat",\n\s*"abLoop",\n\s*"quality",/, `${name} 버튼 목록에 abLoop`);
}
assert.match(mixer, /abLoop: \[AB_LOOP_CONTROL_CLASS\]/);
assert.match(content, /abLoop: "cheese-ab-loop-control",/);
assert.match(settings, /abLoop: "구간 반복",/);
assert.match(settings, /VOD_ONLY_KEYS = new Set\(\[[^\]]*"abLoop"/);
// 기본 숨김(두 곳), 멀티뷰 칸에서는 두지 않는다, 설정 스위치는 숨김 값을 뒤집어 저장한다
assert.match(content, /"speedButton",\n\s*\/\/[^\n]*\n\s*"abLoopButton",/);
assert.match(settings, /"speedButton",\n\s*"abLoopButton",\n/); // 뒤에 다른 기본 켬 항목이 붙어도 된다
assert.match(content, /flags\.abLoopButton = true;/);
assert.match(settings, /map\.abLoopButton = !vodAbLoopButtonInput\.checked;/);
assert.ok(html.includes("data-vod-ab-loop-button") && html.includes('data-new-feature="vod-ab-loop"'));
// 단축키: 수식 키 없이 [ ] \ , 입력 중에는 쓰지 않는다
assert.match(mixer, /e\.code === "BracketLeft" \|\| e\.key === "\[" \) setAbPoint\("a"\)|e\.code === "BracketLeft" \|\| e\.key === "\["\) setAbPoint\("a"\)/);
assert.match(mixer, /e\.code === "BracketRight" \|\| e\.key === "\]"\) setAbPoint\("b"\)/);
assert.match(mixer, /e\.code === "Backslash" \|\| e\.key === "\\\\"\) clearAbLoop\(\)/);
// 재생 속도 래퍼 클래스를 같이 쓰지 않는다(재생 속도 코드가 그 클래스로 자기 래퍼를 찾는다)
assert.match(mixer, /wrap\.className = AB_LOOP_CONTROL_CLASS;/);
assert.match(css, /\.cheese-ab-loop-control:hover \.cheese-ab-loop-panel/);
// 좁을 때 숨김 기본: 저장값이 없으면 기본 규칙(따라잡기 말고 모두 숨김)에 들고, 저장한 목록에는 업데이트 때 한 번 더한다.
const settingsCompact = settings.match(/function defaultCompactKeys\(\) \{\s*return new Set\(PLAYER_BTN_KEYS\.filter\(\(k\) => k !== "sync"\)\);/);
assert.ok(settingsCompact, "설정 화면 기본 '좁을 때 숨김'은 따라잡기 말고 모두(구간 반복 포함)");
const bg = read("src/background.js");
const block = bg.match(/const PLAYER_COMPACT_ADDED_KEY = [\s\S]*?\nasync function addPlayerCompactDefaultsOnce\(\) \{[\s\S]*?\n\}\n/)[0];
assert.match(bg, /await addPlayerCompactDefaultsOnce\(\);/);
(async () => {
  const run = async (initial) => {
    const store = { ...initial };
    const c = { chrome: { storage: { local: {
      get: async (keys) => Object.fromEntries([].concat(keys).filter((k) => k in store).map((k) => [k, store[k]])),
      set: async (obj) => Object.assign(store, obj),
    } } } };
    vm.createContext(c);
    vm.runInContext(`${block}\nthis.run = addPlayerCompactDefaultsOnce;`, c);
    await c.run();
    return store;
  };
  let store = await run({ cheesePlayerButtonCompact: ["quality"] });
  assert.deepEqual(store.cheesePlayerButtonCompact, ["quality", "abLoop", "speed", "radio"], "저장한 '좁을 때 숨김' 목록에 구간 반복·재생 속도를 더한다");
  store = await run({ cheesePlayerButtonCompact: ["quality"], cheesePlayerButtonCompactAdded: ["abLoop", "speed", "radio"] });
  assert.deepEqual(store.cheesePlayerButtonCompact, ["quality"], "한 번만(그 뒤 눈 아이콘으로 바꾼 것은 그대로)");
  store = await run({ cheesePlayerButtonCompact: ["quality", "abLoop"], cheesePlayerButtonCompactAdded: ["abLoop"] });
  assert.deepEqual(store.cheesePlayerButtonCompact, ["quality", "abLoop", "speed", "radio"], "구간 반복을 이미 더한 이용자에게도 재생 속도는 한 번 더한다");
  assert.deepEqual(store.cheesePlayerButtonCompactAdded, ["abLoop", "speed", "radio"], "더한 기록을 남긴다");
  store = await run({});
  assert.equal(store.cheesePlayerButtonCompact, undefined, "저장값이 없으면 손대지 않는다(기본 규칙이 이미 숨김)");
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
