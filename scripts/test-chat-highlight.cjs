// 채팅 하이라이트(src/chatHighlight.js): 방장·매니저·운영자·인증 마크 채팅에 역할 표식을 달고
// content.css 가 상자 강조·왼쪽 막대·역할색 점을 그린다.
//
// 실측·결정(2026-11-13):
//  - 배지 모아 챗(별도 확장)은 하이라이트를 끄는 설정이 없다 → 그 확장이 있으면 상자 강조만 양보한다.
//  - 다른 확장(.tbcv2-highlight)이 같은 자리(> :first-child::before)에 마커를 그리는 줄은 막대를 쉰다.
//  - 치지직 채팅 줄 구조: _item_ > _container_ > _chatting_message_(padding 4px 6px). 가상 요소는 비어 있다.
//  - 매니저 배지를 단 채팅봇은 다시보기 '제외할 봇' 목록으로 가린다. 투명 닉네임은 이름을 읽지 않는다.
// 헤드리스(라이브 채팅 목록에 지어낸 줄 삽입): 역할마다 색이 맞고, 기본 봇 이름의 매니저 줄은 빠졌다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};

require(path.join(__dirname, "..", "src/chatHighlight.js"));
const HL = globalThis.CheeseChatHighlight;

// ── 1) 설정값 검사 ────────────────────────────────────────────────────────
{
  const d = HL.normalizeConfig(null);
  check(d.enabled === false && d.box && d.boxBackground && d.boxBorder && !d.bar && !d.dot && d.dotBlink && !d.bots && d.menu &&
    Object.values(d.roles).every((v) => v === true), "기본값: 꺼짐, 켜면 상자 강조, 메뉴 줄 표시, 네 역할 모두");
  const n = HL.normalizeConfig({ enabled: true, bar: "yes", dot: true, roles: { manager: false, extra: true }, junk: 1 });
  check(n.enabled && n.bar === false && n.dot && n.roles.manager === false && n.roles.streamer === true && !("extra" in n.roles) && !("junk" in n),
    "모르는 값은 버리고 잘못된 형식은 기본값");
}

// ── 2) 줄 판정 ────────────────────────────────────────────────────────────
function fakeRow({ role = "", mark = "", nickname = "", special = false, color = "rgb(1, 2, 3)", tnick = false } = {}) {
  const markEl = mark ? { getAttribute: () => `_icon_x _mark_y _is_${mark}_z` } : null;
  const nick = { textContent: nickname };
  return {
    role, special,
    querySelector(sel) {
      if (sel.includes("_chatting_message_")) return {};
      if (sel === ".cheese-tnick-mark") return tnick ? {} : null;
      if (sel.endsWith('[class*="_text_"]')) return nick;
      if (sel.endsWith('[class*="_nickname_"]')) return { color };
      return null;
    },
    querySelectorAll(sel) {
      return sel.includes("_mark_") && markEl ? [markEl] : [];
    },
  };
}
const badgeApi = {
  roleSignals: (row) => row,
  classifyBadgeRole: (row) => row.role,
  isSpecialMessageRow: (row) => row.special,
};
const view = { getComputedStyle: (el) => ({ color: el.color }) };
const all = HL.normalizeConfig({ enabled: true });
const bots = new Set(["빵떡", "나디아봇"].map(HL.normalizeBotName));
const cls = (opts, config = all) => HL.classifyRow(fakeRow(opts), config, bots, badgeApi, view);

check(cls({ role: "streamer" }).role === "streamer" && cls({ role: "manager", nickname: "가상매니저" }).role === "manager" &&
  cls({ role: "operator" }).role === "operator", "방장·매니저·운영자");
check(JSON.stringify(cls({ role: "partner", mark: "partner" })) === '{"role":"mark","variant":"partner"}' &&
  cls({ mark: "challenger" }).variant === "challenger" && cls({ mark: "official" }).variant === "official",
  "인증 마크는 종류(파트너·챌린저·공식)를 함께 단다");
check(cls({}) === null && cls({ role: "manager", special: true }) === null, "일반 채팅·후원 같은 특수 카드는 강조하지 않는다");
check(cls({ role: "manager", nickname: "빵떡" }) === null && cls({ role: "manager", nickname: "나디아 봇" }) === null,
  "매니저 배지 채팅봇(제외할 봇 목록, 공백 무시)은 기본으로 빼고");
check(cls({ role: "manager", nickname: "빵떡" }, HL.normalizeConfig({ enabled: true, bots: true })).role === "manager",
  "'매니저 배지 채팅봇도 강조'를 켜면 강조한다");
check(cls({ role: "streamer", nickname: "빵떡" }).role === "streamer", "봇 판정은 매니저 줄에만 쓴다");
check(cls({ role: "manager", nickname: "빵떡", color: "rgba(10, 20, 30, 0)" })?.role === "manager" &&
  cls({ role: "manager", nickname: "빵떡", tnick: true })?.role === "manager",
  "투명 닉네임은 이름을 읽지 않는다(봇이 아닌 것으로 본다)");
check(cls({ role: "manager", nickname: "가상매니저" }, HL.normalizeConfig({ enabled: true, roles: { manager: false } })) === null,
  "끈 역할은 강조하지 않는다");

// ── 3) 감시자: 꺼짐이면 아무것도 붙이지 않고, 켜면 표식·<html> 클래스 ───────────────
{
  const classes = new Set();
  const attrs = new Map();
  const rowEl = {
    ...fakeRow({ role: "manager", nickname: "가상매니저" }),
    getAttribute: (k) => attrs.get(k) ?? null,
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
  };
  let observed = 0;
  const aside = { querySelectorAll: () => [rowEl] };
  const doc = {
    documentElement: { classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) } },
    querySelector: () => null,
    querySelectorAll: (sel) => (sel.startsWith("aside#aside-chatting, aside#vod-aside") ? [aside] : sel.includes("data-cheese-hl") ? [...(attrs.size ? [rowEl] : [])] : [rowEl]),
  };
  const ctl = HL.createController({
    document: doc,
    view: { ...view, MutationObserver: class { observe() { observed++; } disconnect() {} } },
    badgeApi,
  });
  ctl.configure({ enabled: false }, []);
  ctl.sync();
  check(observed === 0 && classes.size === 0 && attrs.size === 0, "꺼져 있으면 채팅창을 감시하지 않는다");
  ctl.configure({ enabled: true, bar: true, dot: true, dotBlink: false, boxBorder: false }, []);
  check(observed === 1 && attrs.get("data-cheese-hl") === "manager", "켜면 채팅창을 감시하고 이미 있는 줄에도 표식을 단다");
  check(["cheese-hl-box", "cheese-hl-no-border", "cheese-hl-bar", "cheese-hl-dot"].every((c) => classes.has(c)) &&
    !classes.has("cheese-hl-dot-blink") && !classes.has("cheese-hl-no-bg"), "켠 모양만 <html> 클래스로 건다");
  ctl.configure({ enabled: false }, []);
  check(attrs.size === 0 && !classes.has("cheese-hl-box"), "끄면 표식과 클래스를 걷는다");
}

// ── 4) CSS·연결 ───────────────────────────────────────────────────────────
const css = read("src/content.css");
check(/html\.cheese-hl-box:not\(\.cheese-hl-yield-box\)\s*\[data-cheese-hl\]:not\(\.chzzk-badge-moa-chat-highlight\)\s*> \[class\*="_container_"\],/.test(css),
  "상자 강조: 배지 모아 챗이 있으면(페이지 표식·줄 클래스) 양보");
// 실측(실기기): 배지 모아 챗에서 배경색·테두리 선을 모두 지워도 우리가 양보해 상자가 하나도 없었다.
check(/html\.cheese-hl-box\.chzzk-badge-moa-no-chat-bg\.chzzk-badge-moa-no-chat-border\s*\[data-cheese-hl\]\s*> \[class\*="_container_"\],/.test(css) &&
  /html\.cheese-hl-box\s*\[data-cheese-hl\]\.chzzk-badge-moa-chat-filtered-no-bg\.chzzk-badge-moa-chat-filtered-no-border\s*> \[class\*="_container_"\] \{\s*border: 1px solid rgb\(var\(--cheese-hl-rgb\) \/ 0\.58\) !important;/.test(css),
  "배지 모아 챗에서 배경·테두리를 모두 지웠으면(전체·숨김·제외 줄) 우리가 그린다(그쪽 투명 처리를 !important 로 이김)");
check(/> \[class\*="_container_"\]::before \{\s*content: "";\s*position: absolute;\s*top: 0;\s*bottom: 0;\s*left: 0;\s*width: 5px;/.test(css),
  "왼쪽 막대: 5px, 메시지 상자 높이 전체(헤드리스 28/28, 두 줄 48/48)");
// 실측(실기기): 상자 강조와 같이 켜면 막대 왼쪽으로 상자 테두리가 조금 보였다.
check(/html\.cheese-hl-bar\.cheese-hl-box\s*\[data-cheese-hl\]:not\(\.tbcv2-highlight\)\s*> \[class\*="_container_"\]::before,\s*html\.cheese-hl-bar\s*\[data-cheese-hl\]\.chzzk-badge-moa-chat-highlight:not\(\.tbcv2-highlight\)\s*> \[class\*="_container_"\]::before \{\s*top: -1px;\s*bottom: -1px;\s*left: -1px;/.test(css),
  "상자(우리·배지 모아 챗)가 있으면 막대가 1px 바깥에서 테두리를 덮는다");
check(!/border-radius: 5px 1px 1px 5px/.test(css), "막대 모서리는 상자 모서리에 맞춰 깎지 않는다(막대 그대로 2px)");
check(/html\.cheese-hl-bar\s*\[data-cheese-hl\]:not\(\.tbcv2-highlight\)\s*> \[class\*="_container_"\]::before \{/.test(css),
  "왼쪽 막대: 다른 확장이 마커를 그리는 줄은 양보");
check(/html\.cheese-hl-dot\s*\[data-cheese-hl\]\s*> \[class\*="_container_"\]\s*> \[class\*="_chatting_message_"\]::before \{[^}]*var\(--chat-scale, 1\)/.test(css) &&
  /@keyframes cheese-hl-dot-blink/.test(css) && /prefers-reduced-motion: reduce\)[^@]*cheese-hl-dot-blink[\s\S]{0,200}animation: none;/.test(css),
  "역할색 점: 메시지 맨 앞, 채팅 크기를 따르고 동작 줄이기면 깜빡이지 않는다");
check(/\.theme_dark \[data-cheese-hl="streamer"\] \{\s*--cheese-hl-rgb: 255 105 125;/.test(css) &&
  /\[data-cheese-hl="mark"\]\[data-cheese-hl-mark="challenger"\]/.test(css), "역할·마크 종류별 색(다크 방장은 분홍)");

const manifest = read("manifest.json");
check(/"src\/multiviewBadgeChat\.js",[\s\S]*"src\/chatHighlight\.js",\s*"src\/content\.js"/.test(manifest), "content.js 앞에 싣는다(역할 판정 모듈 뒤)");
check(/roleSignals,\s*isSpecialMessageRow,/.test(read("src/multiviewBadgeChat.js")), "멀티뷰 배지 채팅의 판정 함수를 내보낸다");
const content = read("src/content.js");
check(/if \(!CHAT_HIGHLIGHT_API \|\| !badgeApi\?\.roleSignals \|\| IS_MULTIVIEW_CHAT_FRAME\) return;/.test(content),
  "멀티뷰 채팅 칸은 그쪽 하이라이터가 맡는다");
check(/chatHighlightController\?\.sync\(\);/.test(content) && /if \(changes\[CHAT_HIGHLIGHT_KEY\]\) \{\s*setChatHighlightConfig/.test(content) &&
  /if \(chatHighlightController\) applyChatHighlight\(\); \/\/ 채팅 하이라이트도 같은 봇 목록을 쓴다/.test(content),
  "새 채팅창에 붙이고, 설정·봇 목록이 바뀌면 다시 적용한다");
check(/canAddChatHighlightMenuRow\(\)/.test(content) && /chatHighlightConfig\?\.menu !== false/.test(content) &&
  /const CHAT_HL_ROW_LABELS = \["채팅 하이라이트", "하이라이트"\];/.test(content),
  "채팅 더보기 메뉴의 하이라이트 켜짐/꺼짐 줄(설정으로 끔, 좁으면 이름 줄임)");
check(/const CHAT_HL_STYLE_ROWS = \[\["box", "상자 강조"\], \["bar", "왼쪽 막대"\], \["dot", "역할색 점"\]\];/.test(content) &&
  /if \(styleKey\) row\.toggleAttribute\("data-cheese-off", !enabled\);/.test(content) &&
  /const key = styleKey \|\| "enabled";/.test(content) &&
  /\[data-cheese-chat-hl-style\]\[data-cheese-off\] \{\s*display: none !important;/.test(css),
  "메뉴: 하이라이트를 켜면 아래에 상자 강조·왼쪽 막대·역할색 점 켜짐/꺼짐 줄이 보인다");

const settingsJs = read("src/settings.js");
const settingsHtml = read("settings.html");
check(/"cheeseChatHighlight",/.test(settingsJs.slice(settingsJs.indexOf("const SETTINGS_STORAGE_KEYS"), settingsJs.indexOf("];", settingsJs.indexOf("const SETTINGS_STORAGE_KEYS")))) &&
  /if \(key === "cheeseChatHighlight"\) \{[\s\S]{0,200}CheeseChatHighlight\.normalizeConfig\(value\)/.test(settingsJs),
  "설정 내보내기·불러오기에 들어가고 같은 값 검사를 쓴다");
check(/"src\/chatHighlight\.js",\s*"src\/settings\.js"|"src\/chatHighlight\.js",[\s\S]*"src\/settings\.js"/.test(read("src/settingsBoot.js")), "설정 화면도 chatHighlight.js 를 싣는다");
check(["data-chat-hl-enabled", "data-chat-hl-box", "data-chat-hl-box-bg", "data-chat-hl-box-border", "data-chat-hl-bar", "data-chat-hl-dot",
  "data-chat-hl-dot-blink", "data-chat-hl-bots", "data-chat-hl-menu"].every((a) => settingsHtml.includes(`<input type="checkbox" ${a} />`)) &&
  ["streamer", "manager", "operator", "mark"].every((r) => settingsHtml.includes(`data-chat-hl-role="${r}"`)) &&
  /data-new-feature="chat-highlight"/.test(settingsHtml), "설정 행(스위치 9개·역할 4개·NEW 배지)");
check(!/└ 채팅 메뉴에 하이라이트 표시/.test(settingsHtml) &&
  !/\["\[data-chat-hl-enabled\]", "[^"]*data-chat-hl-menu/.test(read("src/settingsUi.js")),
  "메뉴 줄 스위치는 하이라이트가 꺼져도 잠그지 않는다(메뉴에서 켜는 데 쓰인다)");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
