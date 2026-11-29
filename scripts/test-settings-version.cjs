// 설정 화면 제목 옆에 지금 확장 버전(매니페스트 version)을 보인다.
// 실제 확장 설정 화면(팝업·탭 보기, 라이트·다크)에서 'v<버전>' 알약이 제목 옆에 뜨는 것을 헤드리스로 확인했다.
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

assert.match(read("settings.html"), /<h1>기능 설정 <span class="settings-version" id="settingsVersion" hidden><\/span><\/h1>/);
const js = read("src/settings.js");
assert.match(js, /const version = chrome\.runtime\?\.getManifest\?\.\(\)\.version \|\| "";/);
assert.match(js, /versionEl\.textContent = `v\$\{version\}`;/);
assert.match(read("src/settings.css"), /\.settings-version\[hidden\] \{\s*display: none;/);
console.log("전부 통과");
