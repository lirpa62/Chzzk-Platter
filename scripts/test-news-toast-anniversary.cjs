// 새 소식 토스트: 팔로잉 채널 기념일(당일·하루 전)을 알린다.
//
// 데이터: followings 의 channel.anniversary(content.js normalizeChannelAnniversary → { type, at, label }).
//   이틀 뒤 생일도 들어 있다 → 치지직 번들과 같은 판정: 한국 시간 날짜가 오늘 'today', 내일 'tomorrow',
//   등급 승급은 시각이 지나야 today 이고 tomorrow 안내는 없다.
// 사용자 결정(2026-11-14): 당일·하루 전 각각 켜고 끄기, 묶어서 보기/따로 보기,
//   대상 = 전체 팔로잉 / 알림 켠 채널만 / 즐겨찾기만 / 그룹 선택.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const MODULE = read("src/newsToast.js");
const CONTENT = read("src/content.js");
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
check(d.anniversaryToday === true && d.anniversaryTomorrow === false && d.anniversaryView === "each" &&
  d.anniversaryTarget === "all" && Array.isArray(d.anniversaryGroups) && d.anniversaryGroups.length === 0,
  "기본: 당일 켬·하루 전 끔·따로 보기·전체 팔로잉");
const n = T.normalizeSettings({ anniversaryTarget: "x", anniversaryView: "y", anniversaryGroups: ["g1", "g1", 3, "", "g2"] });
check(n.anniversaryTarget === "all" && n.anniversaryView === "each" && JSON.stringify(n.anniversaryGroups) === '["g1","g2"]',
  "모르는 값은 기본값, 그룹은 문자열만 중복 없이");

console.log("언제인지(한국 시간)");
const at = (s) => Date.parse(s);
const bday = { type: "BIRTHDAY", at: "2026-11-15 00:00:00", label: "생일" };
check(T.anniversaryWhen(bday, at("2026-11-14T15:00:00Z")) === "today", "한국 11/15 00:00 → 당일");
check(T.anniversaryWhen(bday, at("2026-11-13T15:00:00Z")) === "tomorrow", "한국 11/14 00:00 → 하루 전");
check(T.anniversaryWhen(bday, at("2026-11-13T14:59:59Z")) === "", "이틀 전은 아무것도 아니다");
const up = { type: "PARTNER_UPGRADE", at: "2026-11-15 15:00:00" };
check(T.anniversaryWhen(up, at("2026-11-14T03:00:00Z")) === "" && T.anniversaryWhen(up, at("2026-11-15T05:00:00Z")) === "" &&
  T.anniversaryWhen(up, at("2026-11-15T06:00:00Z")) === "today", "등급 승급: 하루 전 안내 없음, 시각 뒤에만 당일");

console.log("대상·카드");
const now = at("2026-11-14T15:30:00Z"); // 한국 11/15 00:30
const A = "a".repeat(32), B = "b".repeat(32), C = "c".repeat(32), D = "d".repeat(32);
const followings = [
  { channelId: A, name: "가상하나", imageUrl: "https://x/a.png", anniversary: bday, notification: true, live: true },
  { channelId: B, name: "가상둘", imageUrl: "https://x/b.png", anniversary: { type: "FIRST_BROADCAST", at: "2026-11-15 00:00:00", label: "방송 4주년" }, notification: false },
  { channelId: C, name: "가상셋", imageUrl: "", anniversary: { type: "BIRTHDAY", at: "2026-11-16 00:00:00", label: "생일" }, notification: true },
  { channelId: D, name: "가상넷", anniversary: null },
];
const run = (patch, extra = {}) => T.anniversaryEntries({ followings, settings: T.normalizeSettings({ ...patch }), now, ...extra });
const all = run({});
check(all.length === 2 && all.every((e) => e.when === "today"), "기본(당일만): 오늘인 두 채널");
const a = all.find((e) => e.channelId === A);
check(a.id === `anniv:${A}:2026-11-15:today` && a.url === `https://chzzk.naver.com/live/${A}` &&
  a.image === "https://x/a.png?type=f120_120_na" && a.at === 0 && a.source === "anniversary",
  "채널마다 날짜가 든 id(하루 한 번), 방송 중이면 라이브로, 프로필 작은 그림, 시각 없음");
check(all.find((e) => e.channelId === B).url === `https://chzzk.naver.com/${B}`, "방송 중이 아니면 채널 홈으로");
const b = all.find((e) => e.channelId === B);
check(a.label === "기념일 · 오늘" && a.title === "🎉 가상하나님의 생일" && a.body === "오늘은 가상하나님의 생일입니다! 축하하러 가 볼까요?" && a.fullBody === true,
  "당일·방송 중: '기념일 · 오늘' / '🎉 이름님의 생일' / '오늘은 이름님의 생일입니다! 축하하러 가 볼까요?'(줄임 없음)");
check(b.title === "🎉 가상둘님의 방송 4주년" && b.body === "오늘은 가상둘님의 방송 4주년입니다!", "당일·방송 안 함: '오늘은 이름님의 방송 4주년입니다!'");
check(T.shortAnniversaryName("토키노 메이사") === "토키노 메..." && T.shortAnniversaryName("서새봄냥 짱") === "서새봄냥 ..." &&
  T.shortAnniversaryName("다섯글자임") === "다섯글자임", "제목 이름은 빈칸 포함 5자까지, 넘으면 '...'");
check(run({ anniversaryTomorrow: true }).some((e) => e.channelId === C && e.when === "tomorrow" && e.label === "기념일 · 내일" &&
  e.title === "🎉 가상셋님의 생일" && e.body === "내일은 가상셋님의 생일입니다!"), "하루 전: '기념일 · 내일' / '내일은 이름님의 생일입니다!'");
check(run({ anniversaryTomorrow: true }).map((e) => e.when).join() === "tomorrow,today,today", "하루 전을 먼저 넣어 당일 카드가 맨 앞에 보인다");
check(run({ anniversaryToday: false, anniversaryTomorrow: true }).every((e) => e.when === "tomorrow"), "당일을 끄면 내일만");
check(run({ anniversaryTarget: "notify" }).map((e) => e.channelId).join() === A, "알림 켠 채널만");
check(run({ anniversaryTarget: "favorite" }, { favorites: [B] }).map((e) => e.channelId).join() === B, "즐겨찾기만");
check(run({ anniversaryTarget: "groups", anniversaryGroups: ["g2"] }, { groups: [{ id: "g1", channelIds: [A] }, { id: "g2", channelIds: [B] }] })
  .map((e) => e.channelId).join() === B, "고른 그룹의 채널만");

console.log("묶어서 보기");
const bundled = T.bundleAnniversaryEntries(run({ anniversaryTomorrow: true }));
const todayCard = bundled.find((e) => e.when === "today");
check(bundled.length === 2 && todayCard.title === "오늘 기념일 2명" && todayCard.body === "가상하나님의 생일 · 가상둘님의 방송 4주년" &&
  /^anniv-bundle:2026-11-15:today:/.test(todayCard.id) && todayCard.url === `https://chzzk.naver.com/live/${A}`,
  "같은 날 기념일은 카드 하나(이름을 늘어놓고, 누르면 맨 앞 채널), 한 채널뿐인 날은 그대로");

const many = Array.from({ length: 7 }, (_, i) => ({ channelId: String(i).repeat(32).slice(0, 32).replace(/\d/g, "e"), name: `채널${i}`, when: "today", annLabel: "생일", id: `anniv:x:2026-11-15:today`, fullBody: true }));
const big = T.bundleAnniversaryEntries(many)[0];
check(big.body === "채널0님의 생일 · 채널1님의 생일 · 채널2님의 생일 · 채널3님의 생일 · 채널4님의 생일 · ..." && big.fullBody === true,
  "묶음은 5채널까지 모두 보이고(줄임 없음) 6채널부터 '...'");

console.log("연결");
check(/seenIds: \["anniversary", "schedule", "fever", "giftExpire"\]\.includes\(source\) && !Array\.isArray\(seen\[source\]\) \? \[\] : seen\[source\]/.test(MODULE),
  "기념일은 기준선을 잡지 않아 처음 켠 날에도 알린다");
check(/deliver\(typeof combine === "function" \? combine\(fresh\) : fresh\)/.test(MODULE), "이미 알린 채널을 거른 뒤에 묶는다");
check(/last\.day === kstDay\(now\) && now - \(Number\(last\.at\) \|\| 0\) < ANNIVERSARY_PERIOD_MS/.test(MODULE) &&
  /lockedRun\("cheese-news-toast-anniversary", claim\)/.test(MODULE), "30분에 한 번(날이 바뀌면 바로), 탭끼리 나눠 받는다");
check(/annKey\(previous\) !== annKey\(savedSettings\)/.test(MODULE), "기념일 설정이 바뀔 때만 다시 확인한다(위치·효과를 바꿔도 목록을 다시 받지 않는다)");
check(/loadFollowings: loadNewsToastFollowings/.test(CONTENT) &&
  /customFollowAllList && Date\.now\(\) - customFollowFullRefreshAt < NEWS_TOAST_FOLLOWINGS_FRESH_MS/.test(CONTENT),
  "전용 팔로잉이 10분 안에 받은 목록이 있으면 다시 받지 않는다");
check(/notification: ch\.personalData\?\.following\?\.notification === true/.test(CONTENT), "팔로잉 목록에서 알림 켬 여부를 받는다");
check(/if \(\["anniversary", "schedule", "fever", "giftExpire"\]\.includes\(entry\.source\)\) \{\s*if \(entry\.url\) window\.open/.test(CONTENT), "'소식 창 열기'로 설정해도 기념일 카드는 그 채널을 연다");
for (const key of ["anniversaryToday", "anniversaryTomorrow"]) {
  check(HTML.includes(`data-news-toast-type="${key}"`), `설정 스위치 ${key}`);
}
check(HTML.indexOf('data-news-toast-value="each"') < HTML.indexOf('data-news-toast-value="bundle"') && !HTML.includes("등급 승급은 미리 알리지 않습니다"),
  "설정: 따로 보기가 앞, 하루 전 설명에서 승급 안내를 뺐다");
check(/body\.className = entry\.fullBody \? "cheese-news-toast-body is-full"/.test(MODULE) &&
  /\.cheese-news-toast-body\.is-full \{\s*display: block;\s*-webkit-line-clamp: unset;/.test(read("src/content.css")), "기념일 카드 본문은 두 줄 제한을 풀었다");
check(HTML.includes('data-news-toast-seg="anniversaryView"') && HTML.includes('data-news-toast-seg="anniversaryTarget"') &&
  HTML.includes("data-news-toast-anniv-groups"), "보기 방식·대상·그룹 체크 목록");
check(/const ANNIV_GROUPS_KEY = "cheeseFollowCustomGroups";/.test(SETTINGS), "그룹 목록은 전용 팔로잉 그룹에서 읽는다");
check(!/cheeseNewsToastAnniversaryCheck/.test(SETTINGS), "확인 시각은 설정 내보내기·백업에 넣지 않는다");

if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
