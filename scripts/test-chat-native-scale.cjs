// 치지직 자체 채팅 크기(100~170%): 우리 폰트 배율 양보, 기기 아이콘 따라가기.
//
// 실측(2026-11-13):
//  - 채팅 메뉴 −/+ 로 100~170%, 10% 단위. localStorage "chatScale" = "110" 꼴,
//    채팅 목록 상자(라이브 _wrapper_, 다시보기 _list_)와 _floating_ 에 style="--chat-scale: 1.1".
//    글자는 14px → 15.4px 로 커지는데 기기 아이콘은 12.88px 그대로였다(scale_NNN 클래스가 없어짐).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const content = read("src/content.js");
const css = read("src/content.css");
const ts = read("src/chatTimestamp.js");
const settingsHtml = read("settings.html");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const fnSrc = (src, name) => {
  const at = src.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, name);
  return src.slice(at, src.indexOf("\n  }\n", at) + 4);
};

// ── 1) 우리 폰트 배율은 치지직 채팅 크기를 바꾸면 쉰다 ─────────────────────
{
  const store = new Map();
  const classes = new Set();
  const props = new Map();
  const listeners = [];
  let box = null; // 채팅 상자(style="--chat-scale: …"). 없으면(채팅 접힘) 저장값을 본다.
  const ctx = {
    JSON, Number,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null) },
    document: {
      documentElement: {
        classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
        style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) },
      },
      addEventListener: (type, fn) => listeners.push([type, fn]),
      querySelector: (sel) => (sel === 'aside [style*="--chat-scale"]' ? box : null),
    },
    window: { addEventListener: (type, fn) => listeners.push([type, fn]) },
    setTimeout: (fn) => fn(),
    chatFontScaleValue: 1.2,
    chatFontScaleSpecial: false,
    normalizeChatFontScale: (v) => v,
    moaHasChat: () => false,
    isStandaloneChatPopup: () => false,
    syncChatSpecialCardMarks: () => {},
    renderChatScaleMenuRows: () => {}, // 채팅 메뉴 줄은 test-chat-scale-menu-row.cjs
    ensureChatScaleMenuRows: () => {},
  };
  const start = content.indexOf("\n  let nativeChatScaleSeen = 100;");
  vm.runInNewContext(
    `${content.slice(start, content.indexOf("\n  function applyChatFontScale(", start))}
     ${fnSrc(content, "applyChatFontScale")}
     this.apply = applyChatFontScale; this.read = readNativeChatScale;`,
    vm.createContext(ctx),
  );
  ctx.apply();
  check(classes.has("cheese-chat-font-scale-enabled") && props.get("--cheese-chat-font-scale") === "1.2",
    "치지직 크기를 바꾼 적이 없으면(저장값 없음) 우리 배율을 쓴다");
  store.set("chatScale", "130");
  listeners.find(([t]) => t === "click")[1]();
  check(!classes.has("cheese-chat-font-scale-enabled") && !props.has("--cheese-chat-font-scale"),
    "치지직 크기 버튼을 누른 뒤 130% 면 우리 배율은 쉰다(같은 탭은 storage 이벤트가 없어 클릭 뒤 다시 읽는다)");
  store.set("chatScale", "100");
  listeners.find(([t]) => t === "storage")[1]({ key: "chatScale" });
  check(classes.has("cheese-chat-font-scale-enabled"), "다른 탭에서 100% 로 되돌리면 우리 배율이 돌아온다");
  for (const [raw, want] of [["170", 170], ["175", 100], ["95", 100], ["abc", 100], ["115", 100]]) {
    store.set("chatScale", raw);
    assert.equal(ctx.read(), want, raw);
  }
  checks.push("저장값은 100~170, 10 단위만 치지직 배율로 본다(그 밖은 100)");
  // 실측: 독립 채팅 팝업은 + 를 눌러도 저장하지 않고 채팅 상자의 --chat-scale 만 바꾼다.
  store.delete("chatScale");
  box = { style: { getPropertyValue: (k) => (k === "--chat-scale" ? "1.1" : "") } };
  check(ctx.read() === 110, "채팅 상자의 --chat-scale 을 먼저 읽는다(팝업 채팅은 저장값이 없다)");
  box = null;
  store.set("chatScale", "120");
  check(ctx.read() === 120, "채팅 상자가 없으면(채팅 접힘) 저장값을 본다");
  check(!/!isStandaloneChatPopup\(\)/.test(fnSrc(content, "applyChatFontScale")),
    "독립 채팅 팝업에서도 우리 배율을 쓴다(치지직 크기가 100% 가 아니면 쉰다)");
}

// ── 2) 기기 아이콘은 치지직 --chat-scale 을 물려받는다 ──────────────────────
{
  const ctx = { String, Number };
  vm.runInNewContext(
    `${fnSrc(ts, "readChatOsNativeScale")}${fnSrc(ts, "setChatOsNativeScale")}
     this.read = readChatOsNativeScale; this.set = setChatOsNativeScale;`,
    vm.createContext(ctx),
  );
  check(ctx.read({ classList: ["_item_x", "_is_scaled_jbnq0_48"] }) === null, "scale_NNN 클래스가 없으면 아이콘 배율을 정하지 않는다");
  check(ctx.read({ classList: ["chat_scale_130"] }) === "1.3", "예전 scale_NNN 클래스가 있으면 그 값");
  const style = new Map([["--cheese-chat-os-native-scale", "1"]]);
  const icon = { style: { getPropertyValue: (k) => style.get(k) || "", setProperty: (k, v) => style.set(k, v), removeProperty: (k) => style.delete(k) } };
  ctx.set(icon, null);
  check(!style.has("--cheese-chat-os-native-scale"), "배율을 모르면 아이콘에 남은 변수를 지워 CSS 가 --chat-scale 을 쓰게 한다");
  check(css.includes("var(--cheese-chat-os-native-scale, var(--chat-scale, 1))") &&
    !css.includes("var(--cheese-chat-os-native-scale, 1)"),
    "기기 아이콘·투명 닉네임 표시 크기는 치지직 --chat-scale 을 기본값으로 쓴다");
}

check(/치지직 채팅\s+메뉴에서 채팅 크기를 100%가 아닌 값으로 바꾸면 이 배율은 쉬고\s+치지직 크기를 따릅니다/.test(settingsHtml),
  "설정: 채팅 폰트 크기 설명에 치지직 채팅 크기에 양보한다고 적는다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
