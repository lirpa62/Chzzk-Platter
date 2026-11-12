// 채팅 더보기 메뉴: 치지직 '채팅 사이즈' 아래 '치즈 플래터 채팅 사이즈' 줄과 좁은 채팅창의 팝업 위치.
//
// 실측(2026-11-13):
//  - 메뉴 줄 구조: _wrapper_ > div._button_._is_static_ > [_contents_(아이콘·이름), _value_ > _size_area_ >
//    (− , _scale_text_, + _plus_)]. 라이브는 클릭 뒤 0.12초보다 늦게 그려질 때가 있었다.
//  - 다시보기 메뉴는 style="right: 57px; min-width: 284px" 로 떠, 채팅창이 좁으면 왼쪽이 잘렸다.
//  - 우리 줄 이름이 길어 채팅창 260px 에서 −/+ 가 팝업 밖으로 밀려났다(누르면 팝업이 닫힘).
//  - 채팅창 최소 폭 220px(메뉴 212px, 안쪽 184px)에서는 치지직 줄도 210px 이 필요해 + 가 26px 나갔다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const content = read("src/content.js");
const css = read("src/content.css");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const fnSrc = (name) => {
  const at = content.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, name);
  return content.slice(at, content.indexOf("\n  }\n", at) + 4);
};

// ── 1) −/+ 한 번에 10% 단위, 80~200%, 치지직이 100% 일 때만 ─────────────────
{
  const saved = [];
  let native = 100;
  const ctx = {
    Math,
    chatFontScaleValue: 1.15,
    CHAT_FONT_SCALE_KEY: "cheeseChatFontScale",
    CHAT_SCALE_ROW_MIN: 80,
    CHAT_SCALE_ROW_MAX: 200,
    normalizeChatFontScale: (v) => Math.min(2, Math.max(0.8, v)),
    readNativeChatScale: () => native,
    applyChatFontScale: () => {},
    chrome: { storage: { local: { set: (v) => { saved.push(v.cheeseChatFontScale); return Promise.resolve(); } } } },
  };
  vm.runInNewContext(`${fnSrc("chatScaleRowPercent")}${fnSrc("stepChatScaleFromMenu")}
    this.step = stepChatScaleFromMenu; this.get = () => chatFontScaleValue;`, vm.createContext(ctx));
  ctx.step(1);
  check(ctx.get() === 1.2 && saved.at(-1) === 1.2, "115% 에서 + 는 120%(10% 단위로 맞춘다)하고 저장한다");
  ctx.step(-1); ctx.step(-1);
  check(Math.abs(ctx.get() - 1.0) < 1e-9, "− 두 번이면 100%");
  ctx.step(-1); ctx.step(-1); ctx.step(-1);
  check(Math.abs(ctx.get() - 0.8) < 1e-9 && saved.length === 5, "80% 아래로는 내려가지 않고 저장도 하지 않는다");
  native = 130;
  ctx.step(1);
  check(Math.abs(ctx.get() - 0.8) < 1e-9 && saved.length === 5, "치지직 채팅 사이즈가 100% 가 아니면 바꾸지 않는다");
}

// ── 2) 좁은 채팅창에서 팝업을 채팅창 안으로 당긴다 ──────────────────────────
{
  const run = (aside, popupBox, right) => {
    const set = {};
    const popup = {
      closest: () => ({ getBoundingClientRect: () => aside }),
      getBoundingClientRect: () => popupBox,
      style: { setProperty: (k, v) => { set[k] = v; } },
    };
    popup.hasAttribute = () => false;
    popup.querySelectorAll = () => [];
    const ctx = { Math, parseFloat, getComputedStyle: () => ({ right: `${right}px` }) };
    vm.runInNewContext(`${fnSrc("fitChatMenuPopup")}${fnSrc("compactChatMenuPopup")} this.fit = fitChatMenuPopup;`, vm.createContext(ctx));
    ctx.fit(popup);
    return set;
  };
  const a = run({ left: 1000, right: 1300, width: 300 }, { left: 959, right: 1243, width: 284 }, 57);
  check(a.right === "12px" && !a["min-width"], "왼쪽이 41px 넘치면 그만큼 오른쪽으로 당긴다(채팅창 안쪽 4px)");
  const b = run({ left: 1000, right: 1260, width: 260 }, { left: 919, right: 1203, width: 284 }, 57);
  check(b["min-width"] === "252px" && b["max-width"] === "252px" && b.right === "4px", "채팅창이 팝업보다 좁으면 폭을 채팅창에 맞춘다");
  const c = run({ left: 1000, right: 1400, width: 400 }, { left: 1059, right: 1343, width: 284 }, 57);
  check(Object.keys(c).length === 0, "넘치지 않으면 손대지 않는다");
}

// ── 2-1) 최소 폭에서 사이즈 버튼이 메뉴 밖으로 나가면 좁은 모양 ───────────────
{
  const attrsFor = (rights) => {
    const attrs = new Set();
    const popup = {
      hasAttribute: (k) => attrs.has(k),
      setAttribute: (k) => attrs.add(k),
      getBoundingClientRect: () => ({ right: 1381 }),
      querySelectorAll: () => rights.map((right) => ({ getBoundingClientRect: () => ({ right }) })),
    };
    const c = vm.createContext({});
    vm.runInContext(`${fnSrc("compactChatMenuPopup")} this.compact = compactChatMenuPopup;`, c);
    c.compact(popup);
    return attrs.has("data-cheese-menu-compact");
  };
  check(attrsFor([1315, 1341, 1367, 1393]) === true, "220px: 치지직 + 가 메뉴 끝(1381)을 넘으면 좁은 모양");
  check(attrsFor([1315, 1341, 1367]) === false, "버튼이 모두 안에 있으면 그대로 둔다");
  check(/\[data-cheese-menu-compact\] \[class\*="_contents_"\] > svg \{\s*display: none !important;/.test(css) &&
    /\[data-cheese-menu-compact\] > \[class\*="_wrapper_"\] > \* \{\s*column-gap: 10px !important;/.test(css),
    "CSS: 좁은 모양은 줄 앞 아이콘을 숨기고 이름·값 사이를 10px 로");
}

// ── 3) 연결·모양 ──────────────────────────────────────────────────────────
check(/for \(const delay of \[120, 300, 700\]\) setTimeout\(ensureChatScaleMenuRows, delay\);/.test(content),
  "메뉴는 클릭으로만 열리므로 클릭 뒤 몇 번 찾는다(라이브는 늦게 그려짐)");
const ensure = fnSrc("ensureChatScaleMenuRows");
check(/text\.closest\(`\[\$\{CHAT_SCALE_ROW_ATTR\}\]`\)\) return;/.test(ensure) &&
  /!row\.nextElementSibling\?\.hasAttribute\(CHAT_SCALE_ROW_ATTR\)/.test(ensure) && /row\.after\(createChatScaleMenuRow\(row\)\)/.test(ensure),
  "치지직 줄 바로 아래에 한 줄만 넣는다");
check(/const canAdd = featureFlags\.chatScaleMenuRow !== false && !moaHasChat\("chatFontScale"\);/.test(ensure) && /fitChatMenuPopup\(popup\);/.test(ensure),
  "우리 배율을 안 쓰는 곳(모아보기가 배율을 맡을 때)에는 줄을 넣지 않되, 잘림은 고친다");

// ── 3-1) 독립 채팅 팝업 메뉴(실측: '클린봇'·'채팅 규칙'만, 크기 조절은 채팅창 위쪽 _scale_ 상자) ──
{
  const popupFn = fnSrc("ensurePopupChatMenuRows");
  check(/if \(!isStandaloneChatPopup\(\)\) return;/.test(popupFn) && /ensurePopupChatMenuRows\(canAdd\);/.test(ensure),
    "독립 채팅 팝업에서만 따로 넣는다");
  check(/row\.querySelector\('button \[class\*="_value_"\]'\)/.test(popupFn) && /createPopupChatScaleMenuRow\(template, nativeScale\)/.test(popupFn) &&
    /createChatHighlightMenuRow\(template\)/.test(popupFn), "'클린봇'처럼 값 있는 줄을 본떠 사이즈·하이라이트 줄을 넣는다");
  const build = fnSrc("createPopupChatScaleMenuRow");
  check(/const item = document\.createElement\("div"\);/.test(build) && /nativeScale\.cloneNode\(true\)/.test(build) &&
    /removeAttribute\("disabled"\)/.test(build), "줄 <button> 은 div 로 바꾸고(안에 −/+ 버튼), −/값/+ 는 위쪽 치지직 크기 상자를 복제한다");
  check(/\[data-cheese-chat-scale-item\] \[class\*="_value_"\] > \* \{\s*position: static !important;/.test(css),
    "복제한 크기 상자는 원래 떠 있는 상자라(position:absolute) 줄 안에서는 일반 배치(겹침 실측)");
}
const create = fnSrc("createChatScaleMenuRow");
check(/nativeRow\.cloneNode\(true\)/.test(create) && /label\.textContent = CHAT_SCALE_ROW_LABELS\[0\]/.test(create), "치지직 줄을 복제해 이름만 바꾼다(치지직 클래스·모양)");

// ── 4) 좁으면 이름을 줄인다 ───────────────────────────────────────────────
{
  const labels = content.match(/const CHAT_SCALE_ROW_LABELS = (\[[^\]]+\]);/);
  const names = JSON.parse(labels[1]);
  check(names.join(" → ") === "치즈 플래터 채팅 사이즈 → 플래터 채팅 사이즈 → 플래터 사이즈 → 치즈 사이즈", "이름 줄이는 순서");
  const pick = (room) => {
    const label = { textContent: names[0], clientWidth: room, get scrollWidth() { return this.textContent.length * 13; } };
    const ctx = vm.createContext({ CHAT_SCALE_ROW_LABELS: names });
    vm.runInContext(`${fnSrc("fitChatScaleRowLabel")} this.fit = fitChatScaleRowLabel;`, ctx);
    ctx.fit({ querySelector: () => label });
    return label.textContent;
  };
  check(pick(400) === "치즈 플래터 채팅 사이즈" && pick(130) === "플래터 채팅 사이즈" && pick(100) === "플래터 사이즈" &&
    pick(80) === "치즈 사이즈" && pick(40) === "치즈 사이즈", "한 줄에 들어가는 가장 긴 이름(마지막 것도 넘치면 말줄임)");
  check(/fitChatMenuPopup\(popup\);[\s\S]{0,200}fitChatScaleRowLabel\(ours\)/.test(fnSrc("ensureChatScaleMenuRows")),
    "메뉴 폭·좁은 모양을 정한 뒤 이름을 고른다");
}

// ── 5) 설정에서 끈다 ──────────────────────────────────────────────────────
{
  const settingsHtml = read("settings.html");
  const settingsJs = read("src/settings.js");
  const ensure5 = fnSrc("ensureChatScaleMenuRows");
  check(/featureFlags\.chatScaleMenuRow !== false/.test(ensure5) &&
    /if \(!canAdd\) document\.querySelectorAll\(`\[\$\{CHAT_SCALE_ROW_ATTR\}\]`\)\.forEach\(\(row\) => row\.remove\(\)\);/.test(ensure5),
    "끄면 줄을 넣지 않고 남은 줄도 뺀다(잘림 보정은 그대로)");
  const block = (src, name) => src.slice(src.indexOf(name), src.indexOf("]);", src.indexOf(name)));
  check(/"chatScaleMenuRow",/.test(block(content, "const FEATURE_DEFAULT_TRUE")) && /chatScaleMenuRow: true,/.test(content) &&
    /"chatScaleMenuRow",/.test(block(settingsJs, "const DEFAULT_CHECKED")), "기본 켬(content.js·설정 화면)");
  check(/data-new-feature="chat-scale-menu-row"[\s\S]{0,600}data-settings-search-aliases="[^"]*치즈 플래터 채팅 사이즈[\s\S]{0,600}data-feature="chatScaleMenuRow"/.test(settingsHtml),
    "설정 행(NEW 배지·검색어)");
}
check(/renderChatScaleMenuRows\(\);\n  \}/.test(fnSrc("applyChatFontScale")), "배율이 바뀌면(치지직 크기 변경 포함) 열린 줄을 다시 그린다");
const render = fnSrc("renderChatScaleMenuRow");
check(/const enabled = readNativeChatScale\(\) === 100;/.test(render) && /row\.toggleAttribute\("data-disabled", !enabled\)/.test(render),
  "치지직이 100% 가 아니면 잠근다");
check(/\[data-cheese-chat-scale-row\]\[data-disabled\] \[class\*="_contents_"\]/.test(css) &&
  /\[data-cheese-chat-scale-row\] \[class\*="_contents_"\] > span \{[^}]*white-space: nowrap;/.test(css) &&
  /\[data-cheese-chat-scale-row\] \[class\*="_value_"\] \{\s*flex: none;/.test(css),
  "CSS: 잠기면 흐리게, 이름 칸만 줄어들고(한 줄) −/+ 는 줄이지 않는다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
