// 방제·카테고리 변경(liveChangeStore.js): 비교·묶기·되돌리기·보관 기간·토스트 카드, 설정·연결.
// 사용자 결정(2026-11-17): 보이는 탭 하나에서 1분마다(전용 팔로잉이 1분 안에 받은 목록이면 그것을), 멀티뷰 시청 화면도 포함(2026-11-17 고침),
//   5분 안에 다시 고치면 카드·기록을 고쳐 쓰고 처음 값으로 되돌리면 거둔다, 수신함 '방송 변경' 탭, 기본 30일 보관,
//   알릴 채널 기본 즐겨찾기+알림 켠 채널(그룹 선택 지원). 채널·방제는 지어낸 값이다.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const STORE = read("src/liveChangeStore.js");
const TOAST = read("src/newsToast.js");
const CONTENT = read("src/content.js");
const HTML = read("settings.html");
const SETTINGS = read("src/settings.js");
const MANIFEST = JSON.parse(read("manifest.json"));
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
const ctx = vm.createContext({});
ctx.globalThis = ctx;
vm.runInContext(STORE, ctx);
vm.runInContext(TOAST, ctx);
const L = ctx.CheeseLiveChange;
const T = ctx.CheeseNewsToast;
const A = "a".repeat(32), B = "b".repeat(32), C = "c".repeat(32), ME = "e".repeat(32);
const live = (id, title, category, name = `가상${id[0]}`) => ({ channelId: id, channelName: name, channelImageUrl: "https://x/p.png", title, category });
const MIN = 60000;

console.log("보관 기간");
check(L.normalizeRetentionDays(null) === 30 && L.normalizeRetentionDays("") === 30 && L.normalizeRetentionDays("x") === 30, "기본 30일, 빈 칸은 기본값(최소값으로 지우지 않는다)");
check(L.normalizeRetentionDays(0) === 1 && L.normalizeRetentionDays(999) === 365 && L.normalizeRetentionDays(7.4) === 7, "1~365일, 반올림");

console.log("비교");
const ids = new Set([A, B]);
const t0 = Date.parse("2026-11-17T12:00:00Z");
let r = L.diffLive({ state: null, live: [live(A, "가짜 방송", "게임"), live(C, "대상 아님", "")], ids, account: ME, now: t0 });
check(r.changes.length === 0 && Object.keys(r.state.channels).join() === A && r.state.account === ME, "처음은 기준만 잡고, 대상 채널만 둔다");
const s1 = r.state;
r = L.diffLive({ state: s1, live: [live(A, "가짜 방송 2부", "게임"), live(B, "새로 켬", "토크")], ids, account: ME, now: t0 + MIN });
check(r.changes.length === 1 && r.changes[0].c === A && r.changes[0].title.from === "가짜 방송" && r.changes[0].title.to === "가짜 방송 2부" &&
  !r.changes[0].category && r.changes[0].prevSeenAt === t0 && r.changes[0].approx === false, "방제만 바뀜(새로 켠 채널은 기준만)");
r = L.diffLive({ state: s1, live: [live(A, "", "토크")], ids, account: ME, now: t0 + MIN });
check(r.changes.length === 1 && !r.changes[0].title && r.changes[0].category.to === "토크" && r.state.channels[A].title === "가짜 방송",
  "빈 방제는 바뀐 것으로 보지 않고 예전 값을 둔다");
r = L.diffLive({ state: s1, live: [live(A, "다른 방제", "게임")], ids, account: "f".repeat(32), now: t0 + MIN });
check(r.changes.length === 0, "계정이 바뀌면 기준을 다시 잡는다");
r = L.diffLive({ state: s1, live: [live(A, "다른 방제", "게임")], ids, account: ME, now: t0 + 10 * MIN });
check(r.changes[0]?.approx === true, "마지막 확인이 3분보다 오래면 '확인한 시각'(approx)");
r = L.diffLive({ state: s1, live: [], ids, account: ME, now: t0 + MIN });
check(Object.keys(r.state.channels).length === 0, "방송이 끝난 채널은 빠진다(다시 켜면 기준부터)");

console.log("묶기·되돌리기");
const ch = (title, category, extra = {}) => ({ c: A, n: "가상a", img: "", prevSeenAt: 0, approx: false,
  ...(title ? { title } : {}), ...(category ? { category } : {}), ...extra });
let a = L.applyChanges([], [ch({ from: "가짜 방송", to: "가짜 방송 2부" })], t0);
check(a.events.length === 1 && a.events[0].type === "upsert" && a.records[0].title.to === "가짜 방송 2부" && a.records[0].steps.length === 1, "새 기록");
const id = a.records[0].id;
a = L.applyChanges(a.records, [ch({ from: "가짜 방송 2부", to: "가짜 방송 2부!" })], t0 + 2 * MIN);
check(a.records.length === 1 && a.records[0].id === id && a.records[0].title.from === "가짜 방송" && a.records[0].title.to === "가짜 방송 2부!" &&
  a.records[0].steps.length === 2 && a.events[0].type === "upsert", "5분 안에 또 고치면 같은 기록을 '처음 → 마지막'으로");
a = L.applyChanges(a.records, [ch(null, { from: "게임", to: "토크" })], t0 + 4 * MIN);
check(a.records.length === 1 && a.records[0].category.to === "토크" && a.records[0].title, "카테고리도 같은 기록에 붙는다");
const both = a.records;
a = L.applyChanges(both, [ch({ from: "가짜 방송 2부!", to: "가짜 방송" })], t0 + 5 * MIN);
check(a.records.length === 1 && !a.records[0].title && a.records[0].category && a.events[0].type === "upsert", "방제를 처음 값으로 되돌리면 방제 줄만 지운다");
a = L.applyChanges(a.records, [ch(null, { from: "토크", to: "게임" })], t0 + 6 * MIN);
check(a.records.length === 0 && a.events[0].type === "retract" && a.events[0].id === id, "남은 것이 없으면 기록을 지운다(retract)");
a = L.applyChanges(both, [ch({ from: "가짜 방송 2부!", to: "새 방제" })], t0 + 10 * MIN);
check(a.records.length === 2 && a.records[1].title.from === "가짜 방송 2부!", "마지막 변경에서 5분이 지나면 새 기록");
check(L.applyChanges([], [ch({ from: "x", to: "y" }, null, { approx: true })], t0).records[0].approx === true, "approx 를 기록에 남긴다");

console.log("보관·정리");
const old = { ...both[0], u: t0 - 40 * 86400000 };
check(L.pruneRecords([old, both[0]], 30, t0).length === 1 && L.pruneRecords([old], 60, t0).length === 1, "보관 기간이 지난 기록을 뺀다");
const log = L.normalizeLog({ accounts: { [ME]: [both[0], { c: "nope" }], bad: [both[0]] } });
check(Object.keys(log.accounts).join() === ME && log.accounts[ME].length === 1 && log.v === 1, "모양이 틀린 계정·기록은 버린다");
check(L.normalizeRecord({ c: A, at: t0, n: "<b>", title: { from: "a", to: "b" }, steps: [] }).n === "<b>", "이름은 글자 그대로(그릴 때 이스케이프)");

console.log("토스트 카드");
const e1 = L.toastEntry(both[0], { title: true, category: true });
check(e1.id === `livechg:${id}` && e1.rev === 3 && e1.label === "방송 변경" && e1.title === "🔄 가상a · 방제·카테고리 변경" &&
  e1.body === "[방제] 가짜 방송 → 가짜 방송 2부!\n[카테고리] 게임 → 토크" && e1.url === `https://chzzk.naver.com/live/${A}` && e1.fullBody,
  "방제·카테고리 둘 다면 두 줄, 같은 기록은 같은 id(rev = 바뀐 횟수)");
const e2 = L.toastEntry(both[0], { title: true, category: false });
check(e2.label === "방송 변경 · 방제" && e2.title === "✏️ 가상a · 방제 변경" && e2.body === "[방제] 가짜 방송 → 가짜 방송 2부!", "켠 종류만 싣는다");
check(L.toastEntry({ ...both[0], title: undefined }, { title: true, category: false }) === null, "실을 것이 없으면 null(카드를 거둔다)");
check(L.toastEntry({ ...both[0], category: { from: "", to: "토크" } }, { title: false, category: true }).body === "[카테고리] 카테고리 없음 → 토크", "빈 카테고리는 '카테고리 없음'");

console.log("대상");
const followings = [{ channelId: A, notification: true }, { channelId: B }, { channelId: C }];
const tid = (target, groups, extra = {}) => [...L.targetIds(target, groups, { followings, ...extra })].sort().join();
check(tid("favnotify", [], { favorites: [B] }) === [A, B].join() && tid("all") === [A, B, C].join() && tid("notify") === A &&
  tid("favorite", [], { favorites: [C] }) === C && tid("groups", ["g2"], { groups: [{ id: "g1", channelIds: [A] }, { id: "g2", channelIds: [C] }] }) === C,
  "즐겨찾기+알림(기본)·전체·알림 켠·즐겨찾기·그룹");

console.log("설정 값");
const d = T.normalizeSettings(null);
check(d.liveTitle === true && d.liveCategory === true && d.liveChangeTarget === "favnotify" && d.liveChangeGroups.length === 0, "기본: 방제·카테고리 켬, 즐겨찾기+알림");
const n = T.normalizeSettings({ liveTitle: false, liveChangeTarget: "x", liveChangeGroups: ["g", "g", 3] });
check(n.liveTitle === false && n.liveChangeTarget === "favnotify" && JSON.stringify(n.liveChangeGroups) === '["g"]', "모르는 값은 기본값");

console.log("연결");
check(/Math\.abs\(now - last\) < LC\.PERIOD_MS - 3000/.test(TOAST) && /lockedRun\("cheese-live-change-check", claim\)/.test(TOAST) && L.PERIOD_MS === 60000,
  "1분에 한 번, 탭끼리 나눠 받는다");
check(/if \(liveChangeBusy \|\| !liveChangeWanted\(\) \|\| document\.hidden\) return;/.test(TOAST), "보이는 탭에서만");
check(!/skipLiveChange/.test(CONTENT) && !/skipLiveChange/.test(read("src/newsToast.js")), "멀티뷰 시청 화면에서도 확인하고 토스트를 띄운다");
check(/Date\.now\(\) - headerFollowLiveInfoFetchedAt < LIVE_CHANGE_REUSE_MS/.test(CONTENT) && /const LIVE_CHANGE_REUSE_MS = 55 \* 1000;/.test(CONTENT),
  "전용 팔로잉·헤더 팔로잉이 1분 안에 받은 라이브 목록이면 따로 요청하지 않는다");
check(/if \(openAt && change\.prevSeenAt && openAt > change\.prevSeenAt\) continue;/.test(TOAST), "껐다 다시 켠 방송(시작 시각이 지난번에 본 뒤)은 변경이 아니다");
check(/liveHistoryOn: \(\) => featureFlagsLoaded && featureFlags\.inboxLiveChange === false/.test(CONTENT) &&
  /\(liveChangeToastOn\(\) \|\| liveHistoryOn\?\.\(\) === true\)/.test(TOAST), "토스트를 꺼도 수신함 탭이 켜져 있으면 기록한다");
check(/"inboxLiveChange",/.test(CONTENT) && /inboxLiveChange: false, \/\/ 수신함 방송 변경 탭/.test(CONTENT) && /"inboxLiveChange",/.test(SETTINGS),
  "수신함 방송 변경 탭은 기본 숨김");
{
  const start = CONTENT.indexOf("      const logPower = featureFlags.inboxLogPower !== true;");
  const code = CONTENT.slice(start, CONTENT.indexOf("\n    }\n", start));
  const width = (flags) => {
    const on = new Set();
    new Function("featureFlags", "document", code)(flags, { documentElement: { classList: { toggle: (name, value) => (value ? on.add(name) : on.delete(name)) } } });
    return on.has("cheese-inbox-wide") ? 560 : 450;
  };
  const f = (liveChange, logPower, drops) => width({ inboxLiveChange: !liveChange, inboxLogPower: !logPower, inboxDrops: !drops });
  check(f(1, 1, 1) === 560 && f(1, 0, 1) === 450 && f(1, 1, 0) === 450 && f(0, 1, 1) === 450 && f(0, 0, 0) === 450,
    "세 탭을 모두 켜면 수신함을 560px 로, 둘까지는 치지직 기본 450px 그대로(켠 탭 폭을 더해 고른다)");
  check(/html\.cheese-inbox-wide\s[\s\S]{0,120}width: 560px !important;/.test(read("src/content.css")) && !/cheese-inbox-wide(?:r|st)/.test(CONTENT + read("src/content.css")),
    "쓰지 않게 된 500px·660px 단계는 남기지 않는다");
}
const contentJs = MANIFEST.content_scripts.find((cs) => cs.js.includes("src/content.js")).js;
const notify = MANIFEST.content_scripts.find((cs) => cs.js.includes("src/inboxDrops.js"));
check(contentJs.indexOf("src/liveChangeStore.js") >= 0 && contentJs.indexOf("src/liveChangeStore.js") < contentJs.indexOf("src/newsToast.js") &&
  notify.js.indexOf("src/liveChangeStore.js") < notify.js.indexOf("src/inboxLiveChange.js") && notify.css.includes("src/inboxLiveChange.css") &&
  /"src\/liveChangeStore\.js",\s*\n\s*"src\/newsToast\.js"/.test(read("src/settingsBoot.js")),
  "매니페스트·설정 화면에서 공용 모듈을 먼저 싣는다");

console.log("설정 화면·백업");
for (const key of ["liveTitle", "liveCategory"]) check(HTML.includes(`data-news-toast-type="${key}"`), `스위치 ${key}`);
check(HTML.includes('data-news-toast-seg="liveChangeTarget"') && HTML.includes("data-news-toast-live-groups") &&
  /\["live", "liveChangeTarget", "liveChangeGroups"\]/.test(SETTINGS), "알릴 채널·그룹 체크(편성표와 같은 목록)");
// 알릴 채널은 토스트를 꺼도 바꿀 수 있어야 한다(수신함 기록도 이 채널만).
check(/<li class="settings-item settings-item-stacked" data-new-feature="news-toast-live-change">\s*<div>\s*<span class="settings-item-name" data-settings-search-aliases="방송 변경 대상/.test(HTML),
  "알릴 채널 줄은 토스트 스위치에 잠기지 않는다");
check(/\.settings-segmented\[data-news-toast-seg="anniversaryTarget"\] button,\s*\.settings-segmented\[data-news-toast-seg="liveChangeTarget"\] button \{\s*justify-content: center;\s*text-align: center;\s*line-height: 1\.3;\s*word-break: keep-all;/.test(read("src/settings.css")),
  "알릴 채널 버튼 글자는 편성표·기념일과 같은 모양(가운데, 낱말 단위 줄바꿈)");
check(HTML.includes('data-feature="inboxLiveChange"') && HTML.includes("data-live-change-days") && /min="1"\s*max="365"/.test(HTML), "수신함 탭 스위치·보관 기간 1~365일");
check(/"cheeseLiveChangeRetentionDays", \/\//.test(SETTINGS) && /key === "cheeseLiveChangeRetentionDays"/.test(SETTINGS), "보관 일수는 설정 내보내기(값 검사)");
check(/\n    "cheeseLiveChangeLog",\n/.test(SETTINGS) && /if \(key === "cheeseLiveChangeLog"\) \{[\s\S]{0,200}CheeseLiveChange\.normalizeLog\(value\)/.test(SETTINGS),
  "기록은 전체 백업(불러올 때 모양 검사)");
check(!/"cheeseLiveChange(State|Check)"/.test(SETTINGS), "비교 기준·마지막 확인은 백업에 넣지 않는다");

if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
