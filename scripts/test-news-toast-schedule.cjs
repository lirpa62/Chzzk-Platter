// 새 소식 토스트: 대상 채널의 편성표 일정을 '새 일정'·'시작 N분 전'으로 알린다. 편성표 미리보기는 내 채널 일정을 강조한다.
//
// 실측(2026-11-14, program-schedules): 일정 { seq, scheduleDate "YYYY-MM-DD HH:MM:SS"(KST), scheduleTitle,
//   channel { channelId, channelName, channelImageUrl, openLive }, watchParty { watchPartyChannels: [] } }.
//   전체 필터는 filterId 빈 값('ALL' 은 다음 묶음을 받을 때 400 "유효하지 않은 필터 값"), 30개 ≈ 13~19시간.
// 사용자 결정: 미리보기 강조 + '내 채널만' 칩, 토스트는 새 일정·시작 전 둘 다(치지직 '알림받기'는 생방송 시작
//   알림이라 겹치지 않음), 대상 = 즐겨찾기+알림(기본) / 전체 팔로잉 / 알림 켠 채널 / 즐겨찾기 / 그룹 선택.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const MODULE = read("src/newsToast.js");
const CONTENT = read("src/content.js");
const CSS = read("src/content.css");
const HTML = read("settings.html");
const SETTINGS = read("src/settings.js");
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
const ctx = vm.createContext({ URL });
ctx.globalThis = ctx;
vm.runInContext(MODULE, ctx);
const T = ctx.CheeseNewsToast;

console.log("설정");
const d = T.normalizeSettings(null);
check(d.scheduleFound === true && d.scheduleSoon === true && d.scheduleSoonMin === 10 && d.scheduleTarget === "favnotify" &&
  Array.isArray(d.scheduleGroups) && d.scheduleGroups.length === 0, "기본: 새 일정·시작 전 켬, 10분 전, 즐겨찾기+알림");
const n = T.normalizeSettings({ scheduleSoonMin: 7, scheduleTarget: "x", scheduleGroups: ["g", "g", 1] });
check(n.scheduleSoonMin === 10 && n.scheduleTarget === "favnotify" && JSON.stringify(n.scheduleGroups) === '["g"]', "모르는 값은 기본값");

console.log("시각·대상");
check(T.scheduleStartMs("2026-11-14 21:00:00") === Date.parse("2026-11-14T12:00:00Z"), "편성표 시각은 한국 시간");
const A = "a".repeat(32), B = "b".repeat(32), C = "c".repeat(32), H = "d".repeat(32);
const followings = [{ channelId: A, notification: true }, { channelId: B, notification: false }, { channelId: C, notification: false }];
const ids = (patch, extra = {}) => [...T.scheduleTargetIds(T.normalizeSettings(patch), { followings, ...extra })].sort().join();
check(ids({}, { favorites: [B] }) === [A, B].join(), "즐겨찾기+알림 = 즐겨찾기 ∪ 알림 켠 채널");
check(ids({ scheduleTarget: "all" }) === [A, B, C].join(), "전체 팔로잉");
check(ids({ scheduleTarget: "notify" }) === A, "알림 켠 채널");
check(ids({ scheduleTarget: "favorite" }, { favorites: [C] }) === C, "즐겨찾기");
check(ids({ scheduleTarget: "groups", scheduleGroups: ["g2"] }, { groups: [{ id: "g1", channelIds: [A] }, { id: "g2", channelIds: [C] }] }) === C, "그룹 선택");

console.log("일정 맞추기");
const now = Date.parse("2026-11-14T11:00:00Z"); // 한국 20:00
const item = (seq, kst, ch, extra = {}) => ({ seq, scheduleDate: kst, scheduleTitle: `가상 일정 ${seq}`, channel: { channelId: ch, channelName: `가상${seq}`, channelImageUrl: "https://x/p.png" }, watchParty: { watchPartyChannels: [] }, ...extra });
const items = [
  item(1, "2026-11-14 21:00:00", A),
  item(2, "2026-11-15 09:30:00", H, { watchParty: { watchPartyChannels: [{ channelId: B, channelName: "가상같이", channelImageUrl: "" }] } }),
  item(3, "2026-11-14 19:40:00", A), // 20분 지남 → 뺀다
  item(4, "2026-11-14 22:00:00", H), // 대상 아님
  item(1, "2026-11-14 21:00:00", A), // 같은 일정이 다시 와도 한 번
];
const matched = T.matchSchedules({ items, ids: new Set([A, B]), now });
check(matched.length === 2 && matched[0].seq === "1" && matched[1].seq === "2", "대상 채널 일정만, 지난 일정·중복은 빼고 시작 순");
check(matched[1].channelId === B && matched[1].watchParty === true, "진행 채널이 아니어도 같이보기 채널이면 그 채널로");
const found = T.scheduleFoundEntries(matched, now);
check(found.length === 2 && found[1].id === `sched:1:${A}:found` && found[1].title === "📅 가상1 · 오늘 21:00" &&
  found[0].title === "📅 가상같이 · 내일 09:30" && found[0].body === "같이보기 · 가상 일정 2" && found[1].label === "편성표 · 새 일정" &&
  found[1].url === `https://chzzk.naver.com/${A}` && found[1].at === 0, "새 일정: 일정마다 한 번(id), 가까운 일정이 맨 앞(나중에 넣음)");
const soon = T.scheduleSoonEntries(matched, 10, Date.parse("2026-11-14T11:52:00Z"));
check(soon.length === 1 && soon[0].id === `sched:1:${A}:soon` && soon[0].title === "⏰ 가상1 · 8분 뒤 시작" &&
  soon[0].url === `https://chzzk.naver.com/live/${A}` && soon[0].label === "편성표 · 곧 시작", "시작 10분 전 안에 들면 '곧 시작'(라이브로)");
check(T.scheduleSoonEntries(matched, 10, Date.parse("2026-11-14T11:40:00Z")).length === 0, "아직 이르면 알리지 않는다");
check(T.scheduleSoonEntries(matched, 10, Date.parse("2026-11-14T12:03:00Z")).length === 0, "시작 2분이 지나면 알리지 않는다");

console.log("연결");
check(/\["anniversary", "schedule", "fever", "giftExpire"\]\.includes\(source\) && !Array\.isArray\(seen\[source\]\) \? \[\] : seen\[source\]/.test(MODULE),
  "편성표도 기준선 없이 처음 켠 때부터 알린다");
check(/checkedWithin\(last, SCHEDULE_PERIOD_MS, now\)/.test(MODULE) && /lockedRun\("cheese-news-toast-schedule", claim\)/.test(MODULE) &&
  /\[SCHEDULE_CACHE_KEY\]: \{ at: Date\.now\(\), items: matched \}/.test(MODULE), "30분에 한 번 탭끼리 나눠 받고, 맞춘 일정은 저장소에 둔다");
check(/setInterval\(\(\) => void tickScheduleSoon\(\), SCHEDULE_SOON_TICK_MS\)/.test(MODULE) && /const SCHEDULE_SOON_TICK_MS = 30000;/.test(MODULE),
  "시작 전 알림은 저장된 일정을 30초마다 보고 알린다(요청 없음)");
check(/schedKey\(previous\) !== schedKey\(savedSettings\)/.test(MODULE), "편성표 설정이 바뀔 때만 다시 받는다");
check(/const params = new URLSearchParams\(\{ filterId: "" \}\);/.test(CONTENT) && /for \(let page = 0; page < 4; page \+= 1\)/.test(CONTENT) &&
  /lastAt > Date\.now\(\) \+ NEWS_TOAST_SCHEDULE_HORIZON_MS/.test(CONTENT), "일정은 전체 필터(빈 값)로 최대 4묶음·48시간까지");
check(/loadSchedules: loadNewsToastSchedules/.test(CONTENT) && /\["anniversary", "schedule", "fever", "giftExpire"\]\.includes\(entry\.source\)/.test(CONTENT),
  "content.js 연결, '소식 창 열기'여도 채널을 연다");
check(/memo\.account === account && memo\.value && Date\.now\(\) - memo\.at < NEWS_TOAST_FOLLOWINGS_FRESH_MS/.test(CONTENT),
  "팔로잉 목록은 10분 동안 기념일·편성표·미리보기가 나눠 쓴다");

console.log("편성표 미리보기 강조");
check(/data-schedule-ids="\$\{escapeAttribute\(scheduleItemChannelIds\(item\)\.join\(" "\)\)\}"/.test(CONTENT), "줄마다 진행·같이보기 채널 id");
check(/row\.classList\.toggle\("is-mine", mine\);/.test(CONTENT) && /markScheduleRows\(popover\);\s*\}\s*\n\s*\/\/ 다음 묶음은/.test(CONTENT),
  "그린 뒤·이어 붙인 뒤 내 채널 줄을 표시한다");
check(/data-schedule-mine aria-pressed/.test(CONTENT) && /scheduleMineOnly && \(Number\(list\.dataset\.count\) \|\| 0\) >= SCHEDULE_MINE_ONLY_MAX_ITEMS/.test(CONTENT),
  "'내 채널만' 칩, 줄이 숨어 목록이 짧으면 이어 받는다");
// 실측: 편성표 전체 약 12묶음·323개. 한도 300 이면 끝 바로 앞에서 멈추고 자리 막대가 남아 끝없이 받는 것처럼 보였다.
check(/const SCHEDULE_MINE_ONLY_MAX_ITEMS = 1500;/.test(CONTENT) &&
  /list\.querySelector\("\[data-schedule-more\]"\)\?\.replaceWith\([\s\S]{0,300}data-schedule-retry="more">더 불러오기<\/button>/.test(CONTENT),
  "'내 채널만'은 끝까지 받을 만큼 이어 받고, 한도에 닿으면 자리 막대 대신 '더 불러오기' 버튼");
check(/\.cheese-schedule-row\.is-mine::before \{/.test(CSS) && /\.is-mine-only \.cheese-schedule-day-group:not\(:has\(\.is-mine\)\)/.test(CSS),
  "CSS: 강조 막대, '내 채널만'이면 다른 줄·빈 날짜 숨김");

check(/const color = fav \? SCHEDULE_MINE_FAV_COLOR : group \? group\.color : "";/.test(CONTENT) && /const SCHEDULE_MINE_FAV_COLOR = "#f5b400";/.test(CONTENT) &&
  /const mine = fav \|\| notify \|\| !!group;/.test(CONTENT), "색: 즐겨찾기 노랑 → 그룹 색 → 알림 켠 채널(초록), 그룹 채널도 강조");
check(/\.cheese-schedule-row\.is-mine::before \{\s*position: absolute;\s*top: 0;\s*bottom: 0;\s*left: 0;\s*width: 5px;\s*border-radius: 3px;/.test(CSS) &&
  /\.theme_dark \.cheese-schedule-row\.is-mine \{\s*background: color-mix\(in srgb, var\(--cheese-mine-color-used\) 26%/.test(CSS),
  "막대는 줄 높이 전체·5px, 배경은 그 색으로(다크모드 더 진하게)");
check(/\.cheese-schedule-channel \{\s*display: flex;\s*align-items: center;/.test(CSS) && /cheese-schedule-channel-name/.test(CONTENT),
  "★·●·🔔 를 채널 이름과 세로 가운데로");

// 헤드리스: '내 채널만'으로 연달아 받을 때 자리 막대가 0.66초에 11번 지워졌다 새로 붙어 반짝임이 매번 처음부터 돌았다.
check(/const keepTail = Boolean\(tail\?\.hasAttribute\("data-schedule-more"\) && entry\.next && !moreError\);/.test(CONTENT) &&
  /if \(keepTail\) tail\.insertAdjacentHTML\("beforebegin", html\);/.test(CONTENT),
  "이어 받을 때 끝의 자리 막대를 두고 그 앞에 넣는다(반짝임이 다시 시작되지 않게)");

// '내 채널만'은 내 방송 채널처럼 읽혀 '관심 채널만'으로 바꿨다(사용자 결정). 강조는 설정에서 끌 수 있다(기본 켬).
check(/>관심 채널만<\/button>/.test(CONTENT) && !/내 채널만/.test(CONTENT + CSS + HTML), "칩 이름 '관심 채널만'");
check(/const SCHEDULE_HIGHLIGHT_KEY = "cheeseSidebarScheduleHighlight";/.test(CONTENT) &&
  /applyScheduleHighlightSetting\(data\?\.\[SCHEDULE_HIGHLIGHT_KEY\] !== false\)/.test(CONTENT) &&
  /if \(!scheduleHighlightOn\) \{\s*popover\.querySelectorAll\("\.cheese-schedule-row\.is-mine, \.cheese-schedule-row\[data-mine\]"\)/.test(CONTENT) &&
  /\(scheduleHighlightOn\s*\? `<button type="button" class="cheese-schedule-filter cheese-schedule-mine-chip/.test(CONTENT),
  "강조 끄기: 줄 표시를 걷고 칩을 빼며, 바로 반영한다");
check(HTML.includes("data-sidebar-schedule-highlight") && /\["\[data-sidebar-schedule-highlight\]", "cheeseSidebarScheduleHighlight", true\]/.test(SETTINGS) &&
  /"cheeseSidebarScheduleHighlight",/.test(SETTINGS) && /\["\[data-sidebar-schedule-popover\]", "\[data-sidebar-schedule-highlight\]"\]/.test(read("src/settingsUi.js")),
  "설정: 편성표 미리보기 하위 옵션(기본 켬, 백업 키, 부모가 꺼지면 잠김)");

console.log("설정 화면");
for (const key of ["scheduleFound", "scheduleSoon"]) check(HTML.includes(`data-news-toast-type="${key}"`), `스위치 ${key}`);
check(HTML.includes('data-news-toast-seg="scheduleSoonMin"') && HTML.includes('data-news-toast-seg="scheduleTarget"') &&
  HTML.includes("data-news-toast-sched-groups"), "몇 분 전·대상·그룹 체크");
check(/\["sched", "scheduleTarget", "scheduleGroups"\]/.test(SETTINGS) && !/cheeseNewsToastSchedule(Cache|Check)/.test(SETTINGS),
  "그룹 체크는 기념일과 같은 목록, 확인 기록·일정 캐시는 백업에 넣지 않는다");

if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
