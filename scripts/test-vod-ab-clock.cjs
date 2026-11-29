// 구간 반복 패널의 시간 조절판: 시간 칸(A·B)에 커서가 있으면 그 줄 아래에 시·분·초 ▲▼ 를 펼친다.
// 빈 칸을 누르면 지금 재생 위치를 넣어 두고, 고치지 않고 벗어나면 비워 둔다(Enter 면 그대로 쓴다).
// 값을 바꾸지 않고 들어갔다 나오면 점을 다시 적용하지 않는다(0.1초 단위 점이 초 단위로 깎이지 않게).
// 실제 다시보기(헤드리스)에서 확인: 빈 A 클릭 → 02:05(재생 위치)·조절판, ↑ → 03:05, 초 ▲×2 → 03:07, Enter 적용,
// 빈 B 클릭 → 02:05 제안, 그대로 벗어남 → 빈칸, A 들어갔다 나옴 → 03:07 유지.
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const js = fs.readFileSync(path.join(__dirname, "..", "src/audioMixer.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "src/audioMixer.css"), "utf8");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};

check(/const AB_CLOCK_UNITS = \[\["시", 3600\], \["분", 60\], \["초", 1\]\];/.test(js), "시·분·초 세 열");
check(/input\.closest\("\.cheese-ab-loop-row"\)\?\.after\(clock\);/.test(js), "조절판은 패널 안, 고친 칸 줄 바로 아래에 펼친다");
check(/clock\.addEventListener\("mousedown", \(e\) => e\.preventDefault\(\)\);/.test(js), "조절판 버튼은 칸의 커서를 가져가지 않는다");
check(/if \(!input\.value\.trim\(\)\) \{\s*input\.value = formatAbTime\(abNowSeconds\(\)\);\s*input\.dataset\.abSuggested = input\.value;/.test(js),
  "빈 칸에 들어가면 지금 재생 위치를 넣어 둔다");
check(/if \(!accepted && input\.dataset\.abSuggested && input\.value\.trim\(\) === input\.dataset\.abSuggested\) \{/.test(js),
  "넣어 둔 값을 고치지 않고 벗어나면 비워 둔다");
check(/if \(!accepted && input\.value\.trim\(\) === String\(input\.dataset\.abOriginal \?\? ""\)\.trim\(\)\) return;/.test(js),
  "값을 바꾸지 않았으면 다시 적용하지 않는다");
check(/e\.key === "ArrowUp" \|\| e\.key === "ArrowDown"[\s\S]{0,200}stepAbClock\(e\.target, abClockUnitAt\(e\.target\) \* \(e\.shiftKey \? 10 : 1\)/.test(js),
  "↑↓ 는 커서 자리 단위로, Shift 는 10배");
check(/e\.stopPropagation\(\); \/\/ 플레이어 휠/.test(js), "조절판 휠은 플레이어로 가지 않는다");
check(/\.cheese-ab-clock\[hidden\] \{\s*display: none;/.test(css), "숨김 상태 스타일");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
