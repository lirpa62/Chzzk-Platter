// 채팅 하이라이트(src/chatHighlight.js): 방장·매니저·운영자·인증 마크 채팅에 역할 표식을 달고
// content.css 가 상자 강조·왼쪽 막대·역할색 점을 그린다.
//
// 실측·결정(2026-11-13):
//  - 배지 모아 챗(별도 확장)은 하이라이트를 끄는 설정이 없다 → 그 확장이 있으면 상자 강조만 양보한다.
//  - 다른 확장(.tbcv2-highlight)이 같은 자리(> :first-child::before)에 마커를 그리는 줄은 막대를 쉰다.
//  - 치지직 채팅 줄 구조: _item_ > _container_ > _chatting_message_(padding 4px 6px). 가상 요소는 비어 있다.
//  - 매니저 배지를 단 채팅봇은 다시보기 '제외할 봇' 목록으로 가린다. 투명 닉네임은 이름을 읽지 않는다.
// 헤드리스(라이브 채팅 목록에 지어낸 줄 삽입): 역할마다 색이 맞고, 기본 봇 이름의 매니저 줄은 빠졌다.
//  - 배지 모아 챗은 인증 마크 채팅의 닉네임·메시지 글자를 마크 색으로 칠한다(배경·테두리를 지워도) → 같게 한다.
//    닉네임을 칠하면 투명 닉네임 이름이 드러나므로 투명 닉네임이 아님을 확인한 줄만 칠한다.
//  - 멀티뷰 채팅(라이브 칸·다시보기 목록)도 모양·대상은 이 설정, 켜고 끄기는 멀티뷰 스위치(기본 켬).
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
    hasAttribute: (k) => attrs.has(k),
    toggleAttribute: (k, on) => (on ? attrs.set(k, "") : attrs.delete(k)),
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

// ── 3-1) 인증 마크 줄: 닉네임 글자색 표식(data-cheese-hl-nick)은 투명 닉네임이 아닐 때만 ──────
{
  function markController(opts) {
    const attrs = new Map();
    const state = { ...opts };
    const base = fakeRow({ role: "partner", mark: "partner", nickname: "가상파트너" });
    const rowEl = {
      ...base,
      querySelector(sel) {
        if (sel === ".cheese-tnick-mark") return state.tnick ? {} : null;
        if (sel.endsWith('[class*="_nickname_"]')) return { color: state.color };
        return base.querySelector(sel);
      },
      getAttribute: (k) => attrs.get(k) ?? null,
      setAttribute: (k, v) => attrs.set(k, v),
      removeAttribute: (k) => attrs.delete(k),
      hasAttribute: (k) => attrs.has(k),
      toggleAttribute: (k, on) => (on ? attrs.set(k, "") : attrs.delete(k)),
    };
    const aside = { querySelectorAll: () => [rowEl] };
    const doc = {
      documentElement: { classList: { toggle() {}, remove() {} } },
      querySelector: () => null,
      querySelectorAll: (sel) => (sel.startsWith("aside#aside-chatting, aside#vod-aside") ? [aside] : [rowEl]),
    };
    const ctl = HL.createController({ document: doc, view: { ...view, MutationObserver: class { observe() {} disconnect() {} } }, badgeApi });
    return { ctl, attrs, state };
  }
  const plain = markController({ color: "rgb(120, 170, 220)" });
  plain.ctl.configure({ enabled: true }, []);
  check(plain.attrs.get("data-cheese-hl") === "mark" && plain.attrs.has("data-cheese-hl-nick"), "인증 마크 줄은 닉네임도 칠한다");
  // 우리 색이 칠해진 뒤에는 계산값이 바뀌어 다시 잴 수 없다 → 표식만 본다.
  plain.state.color = "rgba(0, 0, 0, 0)";
  plain.ctl.configure({ enabled: true }, []);
  check(plain.attrs.has("data-cheese-hl-nick"), "한 번 확인한 줄은 계산값이 바뀌어도 그대로");
  plain.state.tnick = true;
  plain.ctl.configure({ enabled: true }, []);
  check(!plain.attrs.has("data-cheese-hl-nick"), "투명 닉네임 표식이 붙으면 닉네임 색을 걷는다");
  const clear = markController({ color: "rgba(10, 20, 30, 0)" });
  clear.ctl.configure({ enabled: true }, []);
  check(clear.attrs.get("data-cheese-hl") === "mark" && !clear.attrs.has("data-cheese-hl-nick"),
    "투명 닉네임(글자색 알파 0)은 닉네임을 칠하지 않는다(메시지 글자만)");
}

// ── 4) CSS·연결 ───────────────────────────────────────────────────────────
const css = read("src/content.css");
// 치지직은 프로필 팝업(role="alertdialog", 클래스 _container_…)을 누른 채팅 줄 안에 메시지 상자와 나란히
// 붙인다(헤드리스 실측). 줄 바로 아래 _container_ 를 모두 잡으면 팝업이 상자·막대·position:relative 를 받아
// 반투명해지고 뒤 채팅이 비쳤다.
{
  const hlBlock = css.slice(css.indexOf("/* ── 채팅 하이라이트"), css.indexOf("/* 인증 마크 채팅 글자색"));
  const all = hlBlock.match(/> \[class\*="_container_"\][^\s,{]*/g) || [];
  check(all.length >= 10 && all.every((sel) => sel.includes(':not([role="alertdialog"])')),
    "하이라이트 상자·막대·점 규칙은 줄 안의 프로필 팝업(alertdialog)을 건너뛴다");
}
check(/html\.cheese-hl-box:not\(\.cheese-hl-yield-box\)\s*\[data-cheese-hl\]:not\(\.chzzk-badge-moa-chat-highlight\)\s*> \[class\*="_container_"\]:not\(\[role="alertdialog"\]\),/.test(css),
  "상자 강조: 배지 모아 챗이 있으면(페이지 표식·줄 클래스) 양보");
// 실측(실기기): 배지 모아 챗에서 배경색·테두리 선을 모두 지워도 우리가 양보해 상자가 하나도 없었다.
check(/html\.cheese-hl-box\.chzzk-badge-moa-no-chat-bg\.chzzk-badge-moa-no-chat-border\s*\[data-cheese-hl\]\s*> \[class\*="_container_"\]:not\(\[role="alertdialog"\]\),/.test(css) &&
  /html\.cheese-hl-box\s*\[data-cheese-hl\]\.chzzk-badge-moa-chat-filtered-no-bg\.chzzk-badge-moa-chat-filtered-no-border\s*> \[class\*="_container_"\]:not\(\[role="alertdialog"\]\) \{\s*border: 1px solid rgb\(var\(--cheese-hl-rgb\) \/ 0\.58\) !important;/.test(css),
  "배지 모아 챗에서 배경·테두리를 모두 지웠으면(전체·숨김·제외 줄) 우리가 그린다(그쪽 투명 처리를 !important 로 이김)");
check(/> \[class\*="_container_"\]:not\(\[role="alertdialog"\]\)::before \{\s*content: "";\s*position: absolute;\s*top: 0;\s*bottom: 0;\s*left: 0;\s*width: 5px;/.test(css),
  "왼쪽 막대: 5px, 메시지 상자 높이 전체(헤드리스 28/28, 두 줄 48/48)");
// 실측(실기기): 상자 강조와 같이 켜면 막대 왼쪽으로 상자 테두리가 조금 보였다.
check(/html\.cheese-hl-bar\.cheese-hl-box\s*\[data-cheese-hl\]:not\(\.tbcv2-highlight\)\s*> \[class\*="_container_"\]:not\(\[role="alertdialog"\]\)::before,\s*html\.cheese-hl-bar\s*\[data-cheese-hl\]\.chzzk-badge-moa-chat-highlight:not\(\.tbcv2-highlight\)\s*> \[class\*="_container_"\]:not\(\[role="alertdialog"\]\)::before \{\s*top: -1px;\s*bottom: -1px;\s*left: -1px;/.test(css),
  "상자(우리·배지 모아 챗)가 있으면 막대가 1px 바깥에서 테두리를 덮는다");
check(!/border-radius: 5px 1px 1px 5px/.test(css), "막대 모서리는 상자 모서리에 맞춰 깎지 않는다(막대 그대로 2px)");
check(/html\.cheese-hl-bar\s*\[data-cheese-hl\]:not\(\.tbcv2-highlight\)\s*> \[class\*="_container_"\]:not\(\[role="alertdialog"\]\)::before \{/.test(css),
  "왼쪽 막대: 다른 확장이 마커를 그리는 줄은 양보");
check(/html\.cheese-hl-dot\s*\[data-cheese-hl\]\s*> \[class\*="_container_"\]:not\(\[role="alertdialog"\]\)\s*> \[class\*="_chatting_message_"\]::before \{[^}]*var\(--chat-scale, 1\)/.test(css) &&
  /@keyframes cheese-hl-dot-blink/.test(css) && /prefers-reduced-motion: reduce\)[^@]*cheese-hl-dot-blink[\s\S]{0,200}animation: none;/.test(css),
  "역할색 점: 메시지 맨 앞, 채팅 크기를 따르고 동작 줄이기면 깜빡이지 않는다");
check(/\.theme_dark \[data-cheese-hl="streamer"\] \{\s*--cheese-hl-rgb: 255 105 125;/.test(css) &&
  /\[data-cheese-hl="mark"\]\[data-cheese-hl-mark="challenger"\]/.test(css), "역할·마크 종류별 색(다크 방장은 분홍)");

const manifest = read("manifest.json");
check(/"src\/multiviewBadgeChat\.js",[\s\S]*"src\/chatHighlight\.js",[^\]]*"src\/content\.js"/.test(manifest), "content.js 앞에 싣는다(역할 판정 모듈 뒤)");
check(/roleSignals,\s*isSpecialMessageRow,/.test(read("src/multiviewBadgeChat.js")), "멀티뷰 배지 채팅의 판정 함수를 내보낸다");
const content = read("src/content.js");
check(/if \(!CHAT_HIGHLIGHT_API \|\| !badgeApi\?\.roleSignals\) return;/.test(content) &&
  /IS_MULTIVIEW_CHAT_FRAME\s*\? \{ \.\.\.chatHighlightConfig, enabled: multiviewChatHighlightOn \}/.test(content) &&
  /multiviewChatHighlightOn = data\?\.\[MULTIVIEW_CHAT_HIGHLIGHT_KEY\] !== false;/.test(content) &&
  /if \(changes\[MULTIVIEW_CHAT_HIGHLIGHT_KEY\]\) \{[\s\S]{0,200}if \(IS_MULTIVIEW_CHAT_FRAME\) applyChatHighlight\(\);/.test(content),
  "멀티뷰 채팅 칸: 모양·대상은 공용 설정, 켜고 끄기는 멀티뷰 스위치(기본 켬)");
// 2026-11-29: 멀티뷰 채팅 칸에도 메뉴 줄을 넣는다. 그 칸의 줄은 공용 켜기가 아니라 멀티뷰 스위치를 바꾼다.
check(/canAddChatHighlightMenuRow\(\) \{\s*return Boolean\(CHAT_HIGHLIGHT_API\) && chatHighlightConfig\?\.menu !== false;/.test(content) &&
  /function chatHighlightOn\(\) \{\s*return IS_MULTIVIEW_CHAT_FRAME \? multiviewChatHighlightOn : chatHighlightConfig\?\.enabled === true;/.test(content) &&
  /if \(IS_MULTIVIEW_CHAT_FRAME\) \{\s*multiviewChatHighlightOn = !multiviewChatHighlightOn;[\s\S]{0,300}\[MULTIVIEW_CHAT_HIGHLIGHT_KEY\]: multiviewChatHighlightOn/.test(content),
  "멀티뷰 채팅 칸 메뉴 줄은 멀티뷰 하이라이트 스위치를 켜고 끈다(공용 켜기 스위치는 그대로)");
check(/\[data-cheese-hl="mark"\]\[data-cheese-hl-nick\]\s*button\[class\*="_nickname_"\]\s*\[class\*="_nickname_"\],\s*\[data-cheese-hl="mark"\]\s*\[class\*="_chatting_message_"\]\s*> \[class\*="_text_"\] \{\s*color: var\(--cheese-hl-text\) !important;/.test(css) &&
  /\.theme_dark \[data-cheese-hl="mark"\]\[data-cheese-hl-mark="challenger"\] \{\s*--cheese-hl-text: #fbbf24;/.test(css) &&
  /\[data-cheese-hl="mark"\]\[data-cheese-hl-mark="official"\] \{\s*--cheese-hl-text: #1d4ed8;/.test(css),
  "인증 마크 글자색: 배지 모아 챗과 같은 색, 닉네임은 확인한 줄만");

const badgeChat = read("src/multiviewBadgeChat.js");
check(!/data-cheese-mv-badge-role="manager"\]:not/.test(badgeChat) && !/HideChatBackground|no-chat-bg/.test(badgeChat),
  "멀티뷰 라이브 칸의 예전 상자 강조·배경/테두리 숨김은 없앴다(공용이 그린다)");
const watch = read("src/multiviewWatch.js");
check(/const VOD_HIGHLIGHT_KEYS = \["cheeseChatHighlight", "cheeseMultiviewChatHighlight", "cheeseVodRoleChatBots"\];/.test(watch) &&
  /function vodHighlightFor\(message\)/.test(watch) &&
  /renderVodChatRow\(message, vodChatTimeMode, vodChatShowTime, \{ highlight: true \}\)/.test(watch) &&
  /hl\.role === "mark" && !message\.transparentNick \? " data-cheese-hl-nick"/.test(watch) &&
  /\$\{vodHighlightRevision\}/.test(watch),
  "멀티뷰 다시보기 채팅: 목록 본문 줄에만 역할 표식, 설정이 바뀌면 다시 그린다");
check(/const mark = CheeseVerifiedMark\.kind\(profile, user, userProfile, message\) \|\| "";/.test(read("src/multiviewVodChat.js")),
  "다시보기 채팅은 인증 마크 종류를 메시지에 담는다");
const mvCss = read("src/multiview.css");
check(/:is\(#mvVodChatList, \.mv-vod-chat-list\)\.is-hl-box \.mv-vod-chat-row\[data-cheese-hl\]/.test(mvCss) &&
  /:is\(#mvVodChatList, \.mv-vod-chat-list\)\.is-hl-bar \.mv-vod-chat-row\[data-cheese-hl\]::before/.test(mvCss) &&
  /:is\(#mvVodChatList, \.mv-vod-chat-list\)\.is-hl-dot \.mv-vod-chat-row\[data-cheese-hl\] \.mv-vod-chat-inline::before/.test(mvCss) &&
  /\.mv-badge-chat-list \.mv-vod-chat-row\.is-badge-manager:not\(\.is-special\)/.test(mvCss) &&
  !/^\.mv-vod-chat-row\.is-badge-manager/m.test(mvCss),
  "멀티뷰 CSS: 목록은 공용 모양, 모아보기 팝업 카드는 예전 모양 그대로");
check(/chatHighlightController\?\.sync\(\);/.test(content) && /if \(changes\[CHAT_HIGHLIGHT_KEY\]\) \{\s*setChatHighlightConfig/.test(content) &&
  /if \(chatHighlightController\) applyChatHighlight\(\); \/\/ 채팅 하이라이트도 같은 봇 목록을 쓴다/.test(content),
  "새 채팅창에 붙이고, 설정·봇 목록이 바뀌면 다시 적용한다");
check(/canAddChatHighlightMenuRow\(\)/.test(content) && /chatHighlightConfig\?\.menu !== false/.test(content) &&
  /const CHAT_HL_ROW_LABELS = \["채팅 하이라이트", "하이라이트"\];/.test(content),
  "채팅 더보기 메뉴의 하이라이트 켜짐/꺼짐 줄(설정으로 끔, 좁으면 이름 줄임)");
check(/const CHAT_HL_STYLE_ROWS = \[\["box", "상자 강조"\], \["bar", "왼쪽 막대"\], \["dot", "역할색 점"\]\];/.test(content) &&
  /bindChatFlyoutRow\(row, "highlight"\);/.test(content) && /function buildChatHighlightFlyout\(el, renders\)/.test(content) &&
  !/data-cheese-chat-hl-style/.test(content + css),
  "메뉴: 상자 강조·왼쪽 막대·역할색 점은 하이라이트 줄 옆 패널에서 바꾼다(동작은 test-chat-menu-flyout)");

const settingsJs = read("src/settings.js");
const settingsHtml = read("settings.html");
check(/"cheeseMultiviewChatHighlight",/.test(settingsJs.slice(settingsJs.indexOf("const SETTINGS_STORAGE_KEYS"), settingsJs.indexOf("];", settingsJs.indexOf("const SETTINGS_STORAGE_KEYS")))) &&
  /\["\[data-multiview-chat-highlight\]", "cheeseMultiviewChatHighlight", true\]/.test(settingsJs) &&
  /key === "cheeseMultiviewChatHighlight"\) \{\s*return typeof value === "boolean"/.test(settingsJs) &&
  settingsHtml.includes('<input type="checkbox" data-multiview-chat-highlight />') &&
  !/data-multiview-badge-chat-hide-chat-(background|border)/.test(settingsHtml),
  "멀티뷰 설정: 배경색·테두리 숨기기 두 줄 대신 채팅 하이라이트 켜기(기본 켬)");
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
