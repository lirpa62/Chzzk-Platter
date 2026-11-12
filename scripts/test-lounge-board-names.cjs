// 라운지 소식: 보드 탭 이름을 라운지 글 응답의 boardName 으로 쓰고, 모를 때는 LOUNGE_TABS 이름을 쓴다.
//
// 치지직이 보드 이름을 바꿨다(실측: 19번 '싱드컵🎶' → 'Muzzk 🎶'). 이름을 확장에 적어 두면 바뀔 때마다 고쳐야 했다.
// 응답 모양(실측): content.feeds[].board = { boardId: 19, boardName: "Muzzk 🎶", exposure: true, type: "COMMON" }.
// 글이 하나도 없는 보드는 board 가 오지 않아 이름을 알 수 없다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const content = fs.readFileSync(path.join(__dirname, "..", "src/content.js"), "utf8");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const fnSrc = (name) => {
  const found = content.match(new RegExp(`\\n  (?:async )?function ${name}\\(`));
  assert.ok(found, name);
  return content.slice(found.index, content.indexOf("\n  }\n", found.index) + 4);
};
const tabs = content.match(/\n  const LOUNGE_TABS = \[[\s\S]*?\n  \];/)[0];
const helper = content.match(/\n  let loungeBoardNames = \{\};[^\n]*\n  const loungeTabName = [^\n]+/)[0];

const buttons = { 19: { textContent: "Muzzk🎶" }, 1: { textContent: "공지사항" } };
const ctx = vm.createContext({
  Number,
  String,
  document: {
    querySelectorAll: (selector) => {
      const m = selector.match(/data-lounge-tab="(\d+)"/);
      return m && buttons[m[1]] ? [buttons[m[1]]] : [];
    },
  },
});
vm.runInContext(`
  const LOUNGE_MODAL_ID = "cheese-lounge-modal";
  ${tabs}
  ${helper}
  ${fnSrc("rememberLoungeBoardName")}
  this.tabs = LOUNGE_TABS;
  this.name = (id) => loungeTabName(LOUNGE_TABS.find((t) => t.id === id));
  this.remember = rememberLoungeBoardName;
`, ctx);

check(ctx.name(19) === "Muzzk🎶" && ctx.name(1) === "공지사항", "받기 전에는 LOUNGE_TABS 이름을 쓴다");
ctx.remember(19, [{ feed: { feedId: 1 }, board: { boardId: 19, boardName: "Muzzk 🎶", exposure: true, type: "COMMON" } }]);
check(ctx.name(19) === "Muzzk 🎶", "글 응답의 boardName 을 탭 이름으로 쓴다");
check(buttons[19].textContent === "Muzzk 🎶", "이미 열려 있는 라운지 창의 탭 글자도 바꾼다");
ctx.remember(1, []);
check(ctx.name(1) === "공지사항", "글이 없는 보드는 이름이 안 와서 LOUNGE_TABS 이름을 쓴다");
ctx.remember(1, [{ board: { boardId: 2, boardName: "다른 보드" } }]);
check(ctx.name(1) === "공지사항", "다른 보드의 이름은 쓰지 않는다");
ctx.remember(1, [{ board: { boardId: 1, boardName: "   " } }]);
check(ctx.name(1) === "공지사항", "빈 이름은 쓰지 않는다");
ctx.remember(1, [{ board: { boardId: "1", boardName: "가".repeat(60) } }]);
check(ctx.name(1).length === 40, "지나치게 긴 이름은 40자로 자른다");

check(/rememberLoungeBoardName\(boardId, feeds\);/.test(fnSrc("fetchLoungeFeed")), "라운지 글을 받을 때마다 보드 이름을 기억한다");
check(/label: `라운지 · \$\{loungeTabName\(tab\)\}`/.test(content), "새 소식 토스트의 라운지 이름표도 같은 이름을 쓴다");
check(/escapeHtml\(loungeTabName\(t\)\)/.test(content), "라운지 창 탭 버튼은 이름을 이스케이프해 그린다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
