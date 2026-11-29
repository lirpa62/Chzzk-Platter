// 채팅창 너비 조절: 손잡이 더블클릭으로 치지직 원래 폭, 다시보기 폭 규칙은 조절한 폭이 있을 때만.
// 다시보기 채팅창 폭은 <style> 의 `width: var(--cheese-chat-resized-width) !important` 로 강제한다. 변수만 지우면
// 이 규칙이 무효값인 채로 이겨 폭이 auto(최소 220px)가 됐다(조절 전에도, 더블클릭으로 되돌려도).
// 실측(헤드리스 실제 치지직 다시보기): 기능 끔 353 → 고친 뒤 기능 켬 353 · 끌어서 473 · 더블클릭 353.
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const content = fs.readFileSync(path.join(__dirname, "..", "src/content.js"), "utf8");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};

check(/handle\.addEventListener\("dblclick", \(e\) => \{[\s\S]{0,200}chatWidthValue = 0;\s*applyChatLayout\(\);[\s\S]{0,120}saveChatWidth\(\);/.test(content),
  "손잡이 더블클릭은 저장한 폭을 지우고 다시 적용한다");
check(/html\.cheese-chat-width-resize-enabled\.\$\{CHAT_WIDTH_CUSTOM_CLASS\} aside#vod-aside \{\s*width: var\(--cheese-chat-resized-width\) !important;/.test(content),
  "다시보기 폭 규칙은 조절한 폭이 있을 때(cheese-chat-width-custom)만 건다");
check(/root\.style\.setProperty\("--cheese-chat-resized-width", `\$\{w\}px`\);\s*root\.classList\.add\(CHAT_WIDTH_CUSTOM_CLASS\);/.test(content),
  "폭을 정하면 클래스를 붙인다");
check((content.match(/classList\.remove\(CHAT_WIDTH_CUSTOM_CLASS\)/g) || []).length >= 2,
  "저장 폭이 없을 때·기능을 끌 때 클래스를 뗀다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
