// 채팅 하이라이트 코치마크: 한 번만, 라이브 채팅창 더보기 버튼 아래에 '여기서 켤 수 있다' 안내.
//
// 하이라이트는 기본으로 꺼져 있고 켜는 곳이 채팅 더보기 메뉴라, 설정을 열지 않으면 알 수 없다.
// 치지직 번들 실측: 더보기 버튼 = button[aria-haspopup][aria-label=$t('live_chatting_header.more_menu')]
//   ('더보기 메뉴'), 메뉴는 그 아래 top: calc(100% - 2px), right: 8px.
// 헤드리스 실제 라이브(로그아웃): 버튼 2.4초, 안내 5.4초에 뜸, 꼬리 가운데 = 버튼 가운데(1482px),
//   [메뉴 열기] → 메뉴 열림·하이라이트 줄 빛남, 새로고침 뒤 다시 뜨지 않음.
const fs = require("node:fs");
const path = require("node:path");

const SRC = fs.readFileSync(path.join(__dirname, "../src/content.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "../src/content.css"), "utf8");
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
  const at = SRC.indexOf(`  function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  return SRC.slice(at, SRC.indexOf("\n  }\n", at));
};

const ensure = fn("ensureChatHighlightCoach");
check(/!IS_TOP_FRAME \|\| IS_MULTIVIEW_CHAT_FRAME \|\| !chatHlCoachLoaded \|\| chatHlCoachSeen/.test(ensure),
  "저장값을 읽기 전·이미 본 뒤·멀티뷰 채팅 칸·하위 프레임에서는 띄우지 않는다");
check(/if \(!canAddChatHighlightMenuRow\(\)\)/.test(ensure), "메뉴에 하이라이트 줄을 넣지 않는 설정이면 띄우지 않는다");
check(/chatHighlightConfig\?\.enabled === true\) \{\s*markChatHighlightCoachSeen\(\);/.test(ensure), "이미 켜서 쓰고 있으면 본 것으로 친다");
check(/button\.getAttribute\("aria-expanded"\) !== "true"/.test(ensure) && /fs\.contains\(button\)/.test(ensure),
  "메뉴가 열려 있거나 버튼이 안 보이면(채팅 접힘·전체 화면) 숨긴다");
check(/CHAT_HL_COACH_DELAY_MS = 2500/.test(SRC) && /chatHlCoachReadyAt = now \+ CHAT_HL_COACH_DELAY_MS/.test(ensure), "채팅창이 자리 잡은 뒤(2.5초)에 띄운다");
check(/'aside#aside-chatting button\[aria-haspopup="true"\]\[aria-label="더보기 메뉴"\]'/.test(fn("findLiveChatMoreButton")), "라이브 채팅창 더보기 버튼");
check(/event\.stopPropagation\(\);/.test(ensure) && /setTimeout\(\(\) => \{\s*findLiveChatMoreButton\(\)\?\.click\(\);\s*pulseChatHighlightMenuRow\(\);/.test(ensure),
  "[메뉴 열기]: 치지직의 바깥 클릭 닫기에 걸리지 않게 멈추고 다음 틱에 메뉴를 연 뒤 줄을 빛낸다");
check(/event\.target\?\.closest\?\.\("button"\) === more\) \{\s*markChatHighlightCoachSeen\(\);/.test(fn("bindChatHighlightCoach")),
  "직접 더보기 메뉴를 열어도 본 것으로 친다");
check(/chrome\.storage\.local\.set\(\{ \[CHAT_HL_COACH_KEY\]: true \}\)/.test(fn("markChatHighlightCoachSeen")), "본 기록을 저장한다");
check(/changes\[CHAT_HL_COACH_KEY\]/.test(SRC) && /setChatHighlightCoachSeen\(data\?\.\[CHAT_HL_COACH_KEY\]\);/.test(SRC), "시작할 때 읽고, 다른 탭에서 닫으면 따라 닫는다");
check(/ensureChatHighlightCoach\(\); \/\/ 채팅 하이라이트 안내/.test(SRC), "페이지 변화마다 위치·표시를 맞춘다");
check(!SETTINGS.includes("cheeseChatHighlightCoachSeen"), "확인 기록이라 설정 내보내기·백업에 넣지 않는다");
check(/\.cheese-chat-hl-coach::before \{[^}]*right: var\(--cheese-coach-tail-right/.test(CSS) &&
  /\[data-cheese-chat-hl-row\]\[data-cheese-coach-pulse\]/.test(CSS), "꼬리가 버튼을 가리키고, 열린 메뉴의 줄이 빛난다");

if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
