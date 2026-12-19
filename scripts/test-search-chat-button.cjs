// 검색 결과 채널 카드의 '채팅' 버튼: 컨트롤 줄 맨 앞, 누르면 그 채널 라이브 페이지(/live/<id>).
// 방송 중 붉은 계열·오프라인 회색 계열(채널 홈 라이브 바로가기와 같은 색).
// 헤드리스 실측(2026-11-14, /search):
//   - 방송 중인 채널 카드는 프로필 링크가 /live/<id>, 아니면 /<id> → 둘 다 받아야 방송 중 카드를 놓치지 않는다.
//   - spaNavigate 는 같은 주소의 링크를 찾아 누르는데, 버튼 자신이 그 링크라 자기 자신을 누르며 이동하지 않았다.
const fs = require("node:fs");
const path = require("node:path");

const SRC = fs.readFileSync(path.join(__dirname, "../src/content.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "../src/content.css"), "utf8");
const HTML = fs.readFileSync(path.join(__dirname, "../settings.html"), "utf8");
const SETTINGS = fs.readFileSync(path.join(__dirname, "../src/settings.js"), "utf8");
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
const fn = (name) => {
  let at = SRC.indexOf(`  function ${name}(`);
  if (at < 0) at = SRC.indexOf(`  async function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  return SRC.slice(at, SRC.indexOf("\n  }\n", at));
};
const ensure = fn("ensureSearchChatButtons");
check(/=== "\/search"/.test(ensure) && /featureFlags\.searchChatButton === false/.test(ensure), "검색 페이지에서만, 설정으로 끌 수 있다");
check(/:scope > \[class\*="_follow_"\]/.test(ensure) && /a\[class\*="_thumbnail_"\]\[href\]/.test(ensure), "팔로우 영역과 프로필 링크가 있는 채널 카드만");
check(ensure.includes('match(/^\\/(?:live\\/)?([a-f0-9]{32})(?:[/?#]|$)/i)'), "프로필 링크가 /<id> 든 /live/<id> 든 채널을 찾는다");
check(/const href = `\/live\/\$\{channelId\}`/.test(ensure) && /control\.firstElementChild !== button\) control\.prepend\(button\)/.test(ensure),
  "라이브 페이지 주소로, 컨트롤 줄 맨 앞에 둔다");
check(/live === true \? "is-live" : live === false \? "is-offline" : "is-loading"/.test(ensure), "방송 중·오프라인·확인 중");
check(/event\.ctrlKey \|\| event\.metaKey/.test(ensure) && /spaNavigate\(event\.currentTarget\.getAttribute\("href"\)\)/.test(ensure),
  "보통 클릭은 페이지를 다시 읽지 않고 옮기고, Ctrl·⌘ 클릭은 새 탭");
check(/#\$\{CUSTOM_FOLLOW_NAV_ID\}, \.\$\{SEARCH_CHAT_BUTTON_CLASS\}[,`]/.test(fn("spaNavigate")), "spaNavigate 가 버튼 자신을 다시 누르지 않는다");
check(!/cheese-channel-live-button/.test(ensure), "채널 홈 버튼 클래스는 쓰지 않는다(채널 페이지가 아니면 그 클래스를 지운다)");
check(/searchChatFetching\.size >= SEARCH_CHAT_FETCH_MAX/.test(fn("fetchSearchChannelLive")) &&
  /mapSetCapped\(channelLiveStatus, channelId, next, 200\)/.test(fn("fetchSearchChannelLive")), "상태는 같은 30초 캐시, 동시 4개까지");
check(/\.cheese-search-chat-button\.is-live \{\s*background-color: #ff5454;/.test(CSS) &&
  /\.cheese-search-chat-button\.is-offline,\s*\.cheese-search-chat-button\.is-loading \{\s*background-color: rgba\(125, 125, 125, 0\.18\);/.test(CSS),
  "색은 채널 홈 라이브 바로가기와 같다");
check(/height: 34px;[\s\S]{0,80}border-radius: 17px;/.test(CSS.slice(CSS.indexOf(".cheese-search-chat-button {"))), "크기는 옆 치지직 캡슐 버튼(34px)과 같다");
check(HTML.includes('data-feature="searchChatButton"') && /"searchChatButton",/.test(SETTINGS) && /"searchChatButton",/.test(SRC),
  "설정 스위치, 기본 켬(설정 화면·content.js 양쪽)");
check(/button\.dataset\.tip = tipText;/.test(ensure) && /button\.removeAttribute\("title"\)/.test(ensure) &&
  /addEventListener\("mouseenter", showTip\)/.test(ensure) && /addEventListener\("focus", showTip\)/.test(ensure),
  "기본 말풍선(title) 대신 호버·포커스 때 치지직 모양 말풍선");
check(/\.cheese-search-chat-tip \{[^}]*top: calc\(100% \+ 2px\);[^}]*height: 24px;[^}]*border-radius: 6px;[^}]*background-color: var\(--sem-color-surface-neutral-base, var\(--cheese-platter-surface-neutral-base\)\);[^}]*color: var\(--sem-color-content-neutral-cool-stronger, var\(--cheese-platter-content-neutral-cool-stronger\)\);/.test(CSS),
  "말풍선 크기는 치지직 _label_hkeol_ + _bottom_hkeol_ 과 같고, 색은 치지직 말풍선 변수");
check(SRC.includes('".cheese-search-chat-button",\n    ".cheese-memo-window"'), "버튼·말풍선 변화로 페이지 점검을 다시 돌리지 않는다");
if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
