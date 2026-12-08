// 설정 '따라잡는 동안 재생바 계속 표시'(기본 켬): 끄면 따라잡는 동안 재생바를 붙잡지 않는다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const mixer = read("src/audioMixer.js");
const content = read("src/content.js");
const html = read("settings.html");

assert.match(content, /syncControlsFree: false, \/\/ /, "content.js 기본값: 계속 표시(false)");
assert.match(mixer, /syncControlsFree: false, \/\/ /, "audioMixer 기본값도 계속 표시");
assert.match(mixer, /featureFlags\.syncControlsFree = f\.syncControlsFree === true;/, "설정을 받는다");
assert.match(mixer, /if \(player && !featureFlags\.syncControlsFree\) keepControlsVisible\(player, "sync"\);/,
  "끄면 따라잡는 동안 재생바를 붙잡지 않는다");
assert.match(mixer, /if \(featureFlags\.syncControlsFree && typeof releaseControlsVisible === "function"\) releaseControlsVisible\("sync"\);/,
  "따라잡는 중에 끄면 바로 놓는다");
const row = html.slice(html.indexOf('data-new-feature="sync-controls-free"'), html.indexOf('data-feature="syncControlsFree"') + 80);
assert.ok(html.indexOf('data-panel="catchup"') < html.indexOf('data-feature="syncControlsFree"'), "실시간 따라잡기 탭에 있다");
assert.match(row, /따라잡는 동안 재생바 계속 표시/);
assert.match(row, /data-settings-search-aliases="[^"]*재생바/);
assert.match(row, /data-feature="syncControlsFree" data-feature-inverted/, "스위치 켬 = 계속 표시(숨김 값 반전)");
assert.ok(!/기본 켬|기본 꺼짐/.test(row), "설명에 기본값 문구를 쓰지 않는다");
console.log("전부 통과");
