// 새 소식 토스트: 수신함 알림과 커뮤니티·라운지 새 글을 치지직 페이지에 쌓이는 토스트로 보여 준다.
// 실측(2026-11-05): 목록 GET 은 읽음 처리하지 않는다. limit=50 은 거부(30002), 20 은 된다.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const vm = require("node:vm");

const read = (file) => readFileSync(join(__dirname, "..", file), "utf8");
const MODULE = read("src/newsToast.js");
const CSS = read("src/content.css");
const HTML = read("settings.html");
const CONTENT = read("src/content.js");
const SETTINGS = read("src/settings.js");

let passed = 0;
const check = (condition, label) => {
  assert.ok(condition, label);
  console.log(`  PASS ${label}`);
  passed += 1;
};

const ctx = vm.createContext({ URL });
ctx.globalThis = ctx;
vm.runInContext(MODULE, ctx);
const T = ctx.CheeseNewsToast;

console.log("[설정] 기본값과 정규화");
{
  const d = T.normalizeSettings(null);
  check(d.enabled === false, "기본은 꺼짐");
  check(d.fullscreen === "after", "전체 화면 기본은 끝난 뒤 보여 주기");
  check(d.returnMin === 10, "돌아왔을 때 기본 10분");
  check(d.max === 3, "쌓을 최대 개수 기본 3개");
  const bad = T.normalizeSettings({ max: 99, x: -5, returnMin: 0, duration: 7, click: "x", enter: "x", exit: "x", vertical: "x", fullscreen: "x" });
  check(bad.max === 10 && bad.x === 0 && bad.returnMin === 1, "범위 밖 숫자는 한계값으로 맞춘다");
  check(bad.duration === 5 && bad.click === "new" && bad.enter === "left" && bad.exit === "right" && bad.vertical === "top" && bad.fullscreen === "after", "모르는 값은 기본값으로");
  check(T.normalizeSettings({ duration: "0" }).duration === 0, "닫을 때까지(0)를 받는다");
  check(T.normalizeSettings({ community: false }).community === false && T.normalizeSettings({}).lounge === true, "종류별 스위치");
}

console.log("\n[고르기] 처음·중복·오래된 소식");
{
  const now = Date.UTC(2026, 10, 5, 12);
  const at = (minutes) => now - minutes * 60000;
  const entries = [{ id: "a", at: at(1) }, { id: "b", at: at(5) }];
  const first = T.selectFresh({ entries, seenIds: undefined, now, maxAge: 600000 });
  check(first.fresh.length === 0 && first.nextSeen.join() === "a,b", "처음 켜면 지금 있는 소식은 띄우지 않고 기준선으로 삼는다");
  const next = T.selectFresh({ entries: [...entries, { id: "c", at: at(0) }], seenIds: ["a", "b"], now, maxAge: 600000 });
  check(next.fresh.map((e) => e.id).join() === "c", "새 소식만 고른다");
  const again = T.selectFresh({ entries, seenIds: next.nextSeen, now, maxAge: 600000 });
  check(again.fresh.length === 0, "본 소식은 다시 띄우지 않는다");
  const old = T.selectFresh({ entries: [{ id: "old", at: at(60) }, { id: "new", at: at(3) }], seenIds: [], now, maxAge: 600000 });
  check(old.fresh.map((e) => e.id).join() === "new", "시간 밖의 소식은 띄우지 않는다");
  check(old.nextSeen.includes("old"), "시간 밖의 소식도 본 것으로 남겨 나중에 뜨지 않게 한다");
  check(T.selectFresh({ entries: [{ id: "n" }], seenIds: [], now, maxAge: 1 }).fresh.length === 1, "시각을 모르는 소식은 시간으로 거르지 않는다");
  const many = Array.from({ length: 600 }, (_, i) => ({ id: `i${i}` }));
  check(T.selectFresh({ entries: many, seenIds: [], now, maxAge: 1 }).nextSeen.length === 500, "본 소식 기록은 500개로 제한한다");

  check(T.maxAgeMs({ returnMin: 10, periodMs: 3600000, returning: true }) === 600000, "돌아왔을 때는 설정한 시간만 본다");
  check(T.maxAgeMs({ returnMin: 10, periodMs: 3600000, returning: false }) === 3900000, "보고 있을 때는 확인 주기보다 늦은 소식도 놓치지 않는다");
  check(T.maxAgeMs({ returnMin: 30, periodMs: 60000, returning: false }) === 1800000, "설정한 시간이 더 길면 그 시간을 쓴다");
}

console.log("\n[수신함] 응답 해석");
{
  // 실측 응답 모양(글자는 지어 낸 값).
  const item = (id, type, extra = {}) => ({
    notificationId: id, notificationType: type, content: "내용", customTitle: "제목", landingPcUrl: "/live/abc",
    mainImageUrl: "https://nng-phinf.pstatic.net/a.png", createdDate: "2026-11-05T22:41:48.000+09", read: false, ...extra,
  });
  const body = { code: 200, content: { totalCount: 4, last: false, result: {
    today: [item(1, "GLIVE_LIVE_OPEN"), item(2, "GLIVE_VIDEO_UPLOAD", { landingPcUrl: "/video/1" })],
    recentWeek: [
      item(3, "SOMETHING_ELSE", { landingPcUrl: null, customTitle: null }),
      item(5, "CHZZK_SUBSCRIPTION_GIFT", { customTitle: "🎁구독권을 선물받았어요", content: "익명의 후원자님이 보낸 구독권 도착!", landingPcUrl: "https://chzzk.naver.com/abc" }),
    ],
    recentMonth: [item(4, "GLIVE_LIVE_OPEN", { read: true })], etc: [],
  } } };
  const on = T.normalizeSettings({ enabled: true });
  const entries = T.inboxEntries(body, on);
  check(entries.map((e) => e.id).join() === "1,2,5", "묶음을 모두 읽고, 이미 읽은 알림과 모르는 종류는 뺀다");
  check(entries.map((e) => e.label).join() === "라이브,동영상,구독권", "종류별 이름");
  check(entries[0].url === "https://chzzk.naver.com/live/abc", "상대 주소를 치지직 주소로 바꾼다");
  check(entries[2].url === "https://chzzk.naver.com/abc" && entries[2].title.includes("선물받았어요"), "구독권 선물: 전체 주소와 제목을 그대로 쓴다");
  const bare = T.inboxEntries({ code: 200, content: { result: { today: [item(9, "GLIVE_LIVE_OPEN", { landingPcUrl: null, customTitle: null })] } } }, on);
  check(bare[0].url === "" && bare[0].title === "라이브", "주소·제목이 없어도 띄울 수 있다");
  check(T.normalizeSettings(null).gift === true && !("other" in T.normalizeSettings({ other: true })), "구독권 선물은 켜짐이 기본이고, 그 밖의 알림 설정은 없다");
  // 실측(2026-11-12): 커뮤니티 새 글은 전체 주소, 드롭스 획득은 네이버 게임 기준 상대 주소로 온다.
  const CH = "0123456789abcdef0123456789abcdef";
  const more = { code: 200, content: { result: { today: [
    item(21, "CHZZK_FOLLOWING_CHANNEL_POST_CREATED", { customTitle: "가나다님의 새 글", content: "글 내용", landingPcUrl: `https://chzzk.naver.com/${CH}/community/detail/123456` }),
    item(22, "CHZZK_DROPS_REWARD", { customTitle: "드롭스 획득! 테스트 게임", content: "보상 이름", landingPcUrl: "/profile#drops" }),
  ] } } };
  const extra = T.inboxEntries(more, on);
  check(extra.map((e) => `${e.kind}:${e.label}`).join() === "post:커뮤니티,dropsWon:드롭스 획득", "치지직 알림의 커뮤니티 새 글·드롭스 획득도 띄운다");
  check(extra[0].url === `https://chzzk.naver.com/${CH}/community/detail/123456` && extra[0].channelId === CH && extra[0].commentId === "123456",
    "커뮤니티 글: 글 주소와 채널·글 번호(치즈 플래터 커뮤니티 읽음 기록용)");
  check(extra[1].url === "https://game.naver.com/profile#drops" && extra[1].title === "드롭스 획득! 테스트 게임",
    "드롭스 획득: 상대 주소를 네이버 게임 프로필 드롭스 화면으로 푼다(치지직 주소가 아니다)");
  check(T.inboxEntries(more, T.normalizeSettings({ post: false })).map((e) => e.kind).join() === "dropsWon" &&
    T.inboxEntries(more, T.normalizeSettings({ dropsWon: false })).map((e) => e.kind).join() === "post", "두 종류를 따로 끌 수 있다");
  check(T.postKey({ url: `https://chzzk.naver.com/${CH}/community/detail/123456` }) === `${CH}:123456` &&
    T.postKey({ url: `https://chzzk.naver.com/${CH}/community/detail/${encodeURIComponent("12:34")}` }) === `${CH}:12:34` &&
    T.postKey({ url: "https://chzzk.naver.com/live/abc" }) === "", "같은 글 찾기: 채널·글 번호로 맞춘다");
  check(T.relativeTime(1000, 1000 + 86400000) === "1일 전" && T.relativeTime(1000, 1000 + 3600000) === "1시간 전", "오래 떠 있는 카드는 일 단위까지 표시한다");
  check(entries[0].at === Date.UTC(2026, 10, 5, 13, 41, 48), "시간대 +09 를 읽는다");
  check(entries[0].source === "inbox", "소식 창은 수신함을 연다");
  check(T.inboxEntries(body, T.normalizeSettings({ live: false })).map((e) => e.id).join() === "2,5", "라이브 시작을 끌 수 있다");
  check(T.inboxEntries(body, T.normalizeSettings({ video: false, gift: false })).map((e) => e.id).join() === "1", "동영상·구독권 선물을 끌 수 있다");
  check(T.inboxEntries({ code: 30002 }, on).length === 0, "오류 응답은 빈 목록");
  check(T.inboxUrl("javascript:alert(1)") === "" && T.inboxUrl("http://a.com") === "", "https 주소만 받는다");
  check(T.inboxEntries({ content: { result: { today: [item(9, "GLIVE_LIVE_OPEN", { content: "1<2 그리고 3>2" })] } } }, on)[0].body === "1<2 그리고 3>2", "제목의 부등호를 태그로 보고 지우지 않는다");
  check(T.normalizeSettings({ inboxMin: 7 }).inboxMin === 2 && T.normalizeSettings({ inboxMin: "5" }).inboxMin === 5, "확인 주기 값 검사");
}

console.log("\n[드롭스] 응답 해석");
{
  // 실측 모양(프로필 드롭스 화면의 claims·challenges, 이름은 지어 낸 값).
  const reward = (no, extra = {}) => ({ rewardNo: no, title: `보상 ${no}`, categoryValue: "테스트 게임", conditionForMinutes: 90,
    imageUrl: "https://nng-phinf.pstatic.net/r.png", campaign: { state: "RUNNING" }, ...extra });
  const challenges = [reward(3, { challengeStatus: "NOT_WON" }), reward(4, { challengeStatus: "IN_PROGRESS" }), reward(5),
    reward(6, { challengeStatus: "NOT_WON", imageUrl: "javascript:x" })];
  const list = T.dropsEntries(challenges, 1234);
  check(list.map((e) => e.id).join() === "lost:3,lost:6", "추첨 미당첨만 소식으로 만든다(획득은 치지직 수신함 알림으로 받는다)");
  check(list[0].label === "드롭스 미당첨" && list[0].at === 1234 && list[0].url === "https://game.naver.com/profile#drops",
    "미당첨은 시각이 없어 확인한 때를 쓰고, 누르면 프로필 드롭스 화면");
  check(list[1].image === "", "https 가 아닌 이미지는 비운다");
  check(list.every((e) => e.source === "drops"), "드롭스 종류로 띄운다");
  check(T.dropsActive([reward(1, { challengeStatus: "IN_PROGRESS" })]) && T.dropsActive([reward(1, { challengeStatus: "DRAWING_WAITING" })]),
    "진행·추첨 대기 중이면 도전 중");
  check(!T.dropsActive([reward(1, { challengeStatus: "IN_PROGRESS", campaign: { state: "TERMINATED" } }), reward(2, { challengeStatus: "NOT_WON" })]),
    "끝난 캠페인과 결과가 난 추첨은 도전 중이 아니다");
  check(T.dropsActive([reward(1, { accumWatchMinutes: 30 })]) && !T.dropsActive([reward(1, { accumWatchMinutes: 90 })]) && !T.dropsActive([reward(1)]),
    "상태 값이 없으면 시청 시간이 쌓이는 중일 때만 도전 중");
  const d = T.normalizeSettings(null);
  check(d.dropsWon === true && d.dropsLost === true && d.post === true, "드롭스 획득·미당첨, 치지직 알림 커뮤니티 글은 켜짐이 기본");
  const old = T.normalizeSettings({ drops: false });
  check(old.dropsWon === false && old.dropsLost === false && !("drops" in old), "예전 '드롭스 획득·미당첨' 스위치 값은 두 스위치로 옮긴다");
  const split = T.normalizeSettings({ drops: false, dropsWon: true });
  check(split.dropsWon === true && split.dropsLost === false, "새 스위치 값이 있으면 그것을 쓴다");
  check(!/coupon-code|\/claim`|\.put\(|method: "PUT"/.test(MODULE), "쿠폰 코드·신청 요청은 부르지 않는다");
}

console.log("\n[효과] 나타나고 사라지는 애니메이션");
{
  const shift = (enter, exit, phase) => {
    const frames = T.animationFrames(enter, exit, phase);
    return frames ? JSON.parse(JSON.stringify(frames)) : null;
  };
  check(shift("down", "right", "enter")[0].translate === "0px -70px", "위에서 아래로");
  check(shift("up", "right", "enter")[0].translate === "0px 70px", "아래에서 위로");
  check(shift("right", "right", "enter")[0].translate === "-120px 0px", "왼쪽에서 오른쪽으로");
  check(shift("left", "right", "enter")[0].translate === "120px 0px", "오른쪽에서 왼쪽으로");
  check(shift("fade", "right", "enter")[0].translate === "0px 0px" && shift("fade", "right", "enter")[0].opacity === 0, "페이드 인");
  check(shift("down", "right", "enter")[1].opacity === undefined && shift("down", "up", "exit")[0].opacity === undefined, "보이는 쪽 투명도는 카드의 현재 값을 쓴다");
  const effect = (raw) => { const n = T.normalizeSettings(raw); return [n.effectMs, n.effectCustom]; };
  check(effect({}).join() === "400,false", "효과 시간 기본은 0.4초");
  check(effect({ effectMs: 1500 }).join() === "1000,false" && effect({ effectMs: 7 }).join() === "50,true", "효과 시간은 0.05~1.00초로 제한한다");
  check(effect({ effectMs: 330 }).join() === "350,true", "효과 시간은 0.05초 단위로 맞춘다");
  check(effect({ effectMs: 600, effectCustom: true }).join() === "600,true" && effect({ effectMs: "abc" }).join() === "400,false", "커스텀을 고르면 프리셋과 같은 값이어도 커스텀으로 남고, 잘못된 값은 기본값");
  check(T.stepTimeMs(400, 1) === 450 && T.stepTimeMs(400, -1) === 350 && T.stepTimeMs(1000, 1) === 1000 && T.stepTimeMs(50, -1) === 50, "증감 버튼은 0.05초씩이고 범위 끝에서 멈춘다");
  check(T.returnStopIndex(1) === 0 && T.RETURN_STOPS[T.returnStopIndex(10)] === 10 && T.RETURN_STOPS[T.returnStopIndex(7)] === 5 && T.RETURN_STOPS[T.returnStopIndex(1440)] === 1440, "돌아왔을 때 슬라이더는 가장 가까운 자리에 놓인다");
  check(T.RETURN_STOPS.length === 19 && /data-news-toast-range="returnMin"/.test(HTML) && /max="18"/.test(HTML), "슬라이더 칸 수가 값 목록과 맞다");
  check(T.formatTimeMs(50) === "0.05초" && T.formatTimeMs(1000) === "1.00초", "시간 표시");
  check(T.EFFECT_PRESETS.join() === "200,400,600,800,1000", "1.5초는 없다");
  // 없어진 '반대 방향' 값은 나타나는 효과에 맞는 값으로 옮긴다.
  const moved = (enter) => T.normalizeSettings({ enter, exit: "reverse" }).exit;
  check(moved("down") === "up" && moved("up") === "down" && moved("left") === "right" && moved("right") === "left", "옛 값 반대 방향: 방향은 반대쪽으로 옮긴다");
  check(moved("fade") === "fade" && moved("zoom") === "zoom" && moved("none") === "none", "옛 값 반대 방향: 나머지는 짝이 되는 효과로 옮긴다");
  check(T.normalizeSettings({}).enter === "left" && T.normalizeSettings({}).exit === "right", "기본은 오른쪽에서 들어와 오른쪽으로 나간다");
  check(shift("left", "fade", "exit")[1].opacity === 0 && shift("left", "fade", "exit")[1].translate === "0px 0px", "페이드 아웃은 제자리에서 사라진다");
  check(shift("left", "none", "exit") === null, "효과 없음은 바로 사라진다");
  check(shift("left", "zoom", "exit")[1].scale === "0.8" && shift("left", "unfold", "exit")[1].scale === "1 0.1" && shift("left", "blur", "exit")[1].filter === "blur(10px)", "축소·접기·흐림");
  const popIn = shift("pop", "fade", "enter"), popOut = shift("left", "pop", "exit");
  check(popIn.length === 3 && popIn[1].scale === "1.06" && popIn[1].offset === 0.65 && popIn[2].scale === "1", "튕김: 살짝 커졌다 제 크기로 돌아온다");
  check(Math.abs(popOut[1].offset - 0.35) < 1e-9 && popOut[2].scale === "0.7", "튕김의 반대는 시간 순서도 거꾸로다");
  // 사라지는 효과를 직접 고르면 나타난 효과와 상관없고, 고른 방향으로 움직인다.
  check(shift("fade", "up", "exit")[1].translate === "0px -70px" && shift("fade", "down", "exit")[1].translate === "0px 70px", "같은 방향 값은 사라질 때도 같은 쪽으로 움직인다: 위아래");
  check(shift("fade", "left", "exit")[1].translate === "-120px 0px" && shift("fade", "right", "exit")[1].translate === "120px 0px", "같은 방향 값은 사라질 때도 같은 쪽으로 움직인다: 좌우");
  check(!/"reverse"|반대 방향/.test(HTML.slice(HTML.indexOf('data-news-toast-seg="exit"') - 900, HTML.indexOf('data-news-toast-seg="effectMs"'))), "설정에 반대 방향이 없다");
  const labels = (key) => [...HTML.slice(HTML.indexOf(`data-news-toast-seg="${key}"`)).split("</div>")[0].matchAll(/aria-checked="false"\s*>\s*([^<]+?)\s*</g)].map((m) => m[1]).slice(0, 4).join();
  check(labels("enter") === labels("exit") && labels("exit").startsWith("위 → 아래"), "나타나는 효과와 사라지는 효과의 방향 표기가 같다");
  check(shift("left", "zoom", "exit")[1].scale === "0.8" && shift("left", "zoom", "exit")[1].translate === "0px 0px", "나타난 방향과 상관없이 고른 효과로 사라진다");
  for (const kind of ["zoom", "pop", "unfold", "blur"]) check(T.normalizeSettings({ enter: kind, exit: kind }).enter === kind && T.normalizeSettings({ enter: kind, exit: kind }).exit === kind, `새 효과 ${kind} 를 저장할 수 있다`);
  check(T.normalizeSettings({ enter: "reverse" }).enter === "left", "나타나는 효과에 반대 방향은 없다");
  check(shift("none", "right", "enter") === null, "효과 없이 나타남");
  check(shift("down", "none", "exit") === null, "효과 없이 사라짐");
}

console.log("\n[읽음] 눌러서 연 글의 빨간 점");
{
  const fn = CONTENT.slice(CONTENT.indexOf("function markNewsToastRead"), CONTENT.indexOf("function openNewsToastPanel"));
  const run = (readMap, items, entry, latestMap = {}) => {
    const out = { writes: [], synced: 0, lounge: [] };
    const box = {
      inboxCommunityReadMap: readMap,
      INBOX_COMMUNITY_READ_KEY: "readKey",
      loungeLatestMap: latestMap,
      markLoungeTabRead: (id) => out.lounge.push(id),
      makeInboxCommunityReadBaseline: () => { const b = {}; items.forEach((i) => { if (b[i.channelId] == null) b[i.channelId] = i.commentId; }); return b; },
      syncInboxCommunityUnreadFromCache: () => { out.synced += 1; },
      chrome: { storage: { local: { set: (v) => out.writes.push(v) } } },
    };
    vm.runInNewContext(`${fn}\nmarkNewsToastRead(${JSON.stringify(entry)})`, box);
    out.map = box.inboxCommunityReadMap;
    return out;
  };
  const items = [{ channelId: "a", commentId: "a2" }, { channelId: "a", commentId: "a1" }, { channelId: "b", commentId: "b1" }];
  const opened = run({ a: "a1", b: "b0" }, items, { source: "community", channelId: "a", commentId: "a2" });
  check(opened.map.a === "a2" && opened.map.b === "b0", "최신 글을 열면 그 채널만 읽음으로 기록한다(다른 채널 점은 남는다)");
  check(opened.writes[0]?.readKey?.a === "a2" && opened.synced === 1, "저장하고 빨간 점을 바로 다시 계산한다");
  const older = run({ a: "a0" }, items, { source: "community", channelId: "a", commentId: "a1" });
  check(older.map.a === "a0" && older.writes.length === 0, "더 새 글이 있으면 읽음으로 기록하지 않는다");
  check(run(null, items, { source: "community", channelId: "a", commentId: "a2" }).writes.length === 0, "기준선이 없으면 기록하지 않는다");
  check(run({ a: "a2" }, items, { source: "community", channelId: "a", commentId: "a2" }).writes.length === 0, "이미 읽었으면 다시 저장하지 않는다");
  check(run({}, items, { source: "lounge", boardId: "n", feedId: 7 }, { n: 7 }).lounge.join() === "n", "라운지 최신 글을 열면 게시판을 읽음 처리한다");
  check(run({}, items, { source: "lounge", boardId: "n", feedId: 6 }, { n: 7 }).lounge.length === 0, "라운지도 더 새 글이 있으면 그대로 둔다");
  check(run({}, items, { source: "inbox", id: "1" }).writes.length === 0, "수신함 알림은 치지직 읽음 상태라 건드리지 않는다");
  check(/onOpen: markNewsToastRead/.test(CONTENT) && !/notification\/read/.test(CONTENT.slice(CONTENT.indexOf("function markNewsToastRead"), CONTENT.indexOf("function openNewsToastPanel"))), "카드 열기에 연결하고 읽음 API 는 부르지 않는다");
  check(/channelId: item\.channelId,\s*commentId: item\.commentId/.test(CONTENT) && /boardId: tab\.id,\s*feedId: item\.feedId/.test(CONTENT), "카드에 읽음 기록에 필요한 값을 담는다");
}

console.log("\n[쌓기] 겹침과 펼침");
{
  const collapsed = T.layoutStack({ heights: [70, 90, 60, 80], expanded: false, direction: 1, availableHeight: 800 });
  check(collapsed.cards.every((c) => c.height === 70), "겹친 카드는 맨 앞 카드 높이에 맞춘다");
  check(collapsed.cards[1].y === 9 && collapsed.cards[1].scale < 1 && collapsed.cards[3].visible === false, "뒤 카드 둘만 살짝 보인다");
  check(collapsed.height === 88, "자리는 맨 앞 카드 + 보이는 층");
  check(T.layoutStack({ heights: [70, 90], expanded: false, direction: -1, availableHeight: 800 }).cards[1].y === -9, "아래쪽 위치에서는 위로 겹친다");
  const expanded = T.layoutStack({ heights: [70, 90], expanded: true, direction: 1, availableHeight: 800, clearHeight: 28 });
  check(expanded.cards[1].y === 78 && expanded.cards[1].height === 90 && expanded.clearY === 176, "펼치면 원래 높이로 차례로 놓는다");
  check(T.layoutStack({ heights: [70, 90], expanded: true, direction: -1, availableHeight: 800 }).cards[1].y === -78, "아래쪽 위치에서는 위로 펼친다");
  const tight = T.layoutStack({ heights: [100, 100, 100], expanded: true, direction: 1, availableHeight: 220 });
  check(tight.scroll === true && tight.viewHeight === 220 && tight.contentHeight === 316 && tight.cards.every((c) => c.visible), "화면을 넘으면 카드를 숨기지 않고 스크롤한다");
  const tightClear = T.layoutStack({ heights: [100, 100, 100], expanded: true, direction: -1, availableHeight: 220, clearHeight: 28 });
  check(tightClear.height === 220 && tightClear.viewHeight === 184 && tightClear.clearY === -192, "스크롤할 때 모두 지우기는 카드 영역 끝에 고정한다");
  check(T.layoutStack({ heights: [100], expanded: true, direction: 1, availableHeight: 220 }).scroll === false, "화면에 들어가면 스크롤하지 않는다");
  check(T.normalizeSettings({ max: 0 }).max === 0 && T.normalizeSettings({ max: "0" }).max === 0 && T.normalizeSettings({ max: 99 }).max === 10 && T.normalizeSettings({}).max === 3, "최대 개수 0 은 제한 없음");
  // 증상: 펼친 채 닫기(X)로 하나를 지우면 접혀 이어서 닫기 불편했다. 원인(헤드리스 실측): 누른 닫기 버튼이 카드와 함께
  // 사라지며 relatedTarget 없는 focusout 이 와 접었다. 마우스가 스택 위에 있으면 펼친 채 둔다.
  check(/addEventListener\("focusout", \(event\) => \{\s*if \(root\.contains\(event\.relatedTarget\)\) return;[\s\S]{0,300}if \(root\.matches\(":hover"\)\) return;\s*setExpanded\(false\);/.test(MODULE),
    "닫기로 카드를 지워 포커스가 사라져도 마우스가 위에 있으면 펼친 채 둔다");
}

async function lockTests() {
console.log("\n[잠금] Firefox 콘텐츠 스크립트");
{
  // 증상: Firefox 에서 실제 소식 토스트가 하나도 뜨지 않았다(테스트 카드는 뜸). 원인(헤드리스 Firefox 실측): 확장 쪽 함수를
  // navigator.locks.request 콜백으로 넘기면 'Permission denied to access property "then"' 으로 실패해 카드 목록에 넣지 못했다.
  // 콜백을 exportFunction 으로 내보내고 페이지 쪽 Promise 를 돌려주면 일이 끝날 때까지 잠금을 쥔 채 성공한다.
  const vmMod = require("node:vm");
  const grab = (name) => {
    const at = MODULE.indexOf(`  ${MODULE.includes(`  async function ${name}(`) ? "async " : ""}function ${name}(`);
    return MODULE.slice(at, MODULE.indexOf("\n  }\n", at) + 4);
  };
  const code = ["lockCallback", "lockHold", "lockedRun"].map(grab).join("\n");
  const run = async (firefox) => {
    const log = [];
    class PagePromise extends Promise {}
    const ctx = {
      Promise, Error, log,
      window: firefox ? { wrappedJSObject: { Promise: PagePromise } } : {},
      navigator: { locks: { request: async (name, cb) => {
        log.push(`cb exported=${cb.exported === true}`);
        const held = cb();
        log.push(`held page=${held instanceof PagePromise} thenable=${typeof held?.then === "function"}`);
        await held;
        log.push("released");
      } } },
    };
    if (firefox) ctx.exportFunction = (fn) => Object.assign((...a) => fn(...a), { exported: true });
    ctx.globalThis = ctx;
    vmMod.createContext(ctx);
    vmMod.runInContext(`${code}\nthis.lockedRun = lockedRun;`, ctx);
    const order = [];
    const value = await ctx.lockedRun("t", async () => { order.push("task"); await new Promise((r) => setTimeout(r, 20)); order.push("task end"); return [1, 2]; });
    return { value, log, order };
  };
  const ff = await run(true);
  check(JSON.stringify(ff.value) === "[1,2]" && ff.log[0] === "cb exported=true" && ff.log[1] === "held page=true thenable=true" && ff.log[2] === "released",
    "Firefox: 내보낸 콜백이 페이지 Promise 를 돌려주고 결과는 바깥 변수로 받는다");
  check(ff.order.join() === "task,task end", "Firefox: 일이 끝날 때까지 잠금을 쥔다");
  const cr = await run(false);
  check(JSON.stringify(cr.value) === "[1,2]" && cr.log[0] === "cb exported=false" && cr.log[1] === "held page=false thenable=true", "Chrome: 예전처럼 그대로 넘긴다");
  check(!/locks\.request\("cheese-news-toast/.test(MODULE) && (MODULE.match(/lockedRun\("cheese-news-toast/g) || []).length === 4,
    "모든 잠금(목록·드롭스·기념일·편성표)이 같은 도우미를 거친다");
}
}

console.log("\n[연결]");
{
  const manifest = JSON.parse(read("manifest.json"));
  const entry = manifest.content_scripts.find((e) => (e.js || []).includes("src/content.js"));
  check(entry.js.indexOf("src/newsToast.js") >= 0 && entry.js.indexOf("src/newsToast.js") < entry.js.indexOf("src/content.js"), "content.js 앞에 싣는다");
  {
    const scripts = settingsPageScripts(read);
    check(scripts.includes("src/newsToast.js") && scripts.indexOf("src/newsToast.js") < scripts.indexOf("src/settings.js"), "설정 화면에도 싣는다");
  }
  check(/"cheeseNewsToast",/.test(SETTINGS) && /key === CheeseNewsToast\.SETTINGS_KEY/.test(SETTINGS), "설정 내보내기·불러오기에 포함하고 값을 검사한다");
  check(!/"cheeseNewsToastSeen"/.test(SETTINGS), "본 소식 기록은 내보내지 않는다");
  check(/\["\[data-news-toast-enabled\]", "\[data-news-toast-child\]"\]/.test(read("src/settingsUi.js")), "전체 스위치를 끄면 하위 설정을 잠근다");
  check(/!IS_TOP_FRAME \|\| location\.hostname !== "chzzk\.naver\.com" \|\| isStandaloneChatPopup\(\)/.test(CONTENT), "칸·스튜디오·독립 채팅 창에는 띄우지 않는다");
  check(/stored\?\.loading !== true\) reportInboxCommunityToast\(\)/.test(CONTENT), "다른 탭이 받아 온 커뮤니티 글도 살핀다(받는 중인 저장은 제외)");
  check(/if \(firstSeen\) saveLoungeRead\(\);\s*syncLoungeDot\(\);[\s\S]{0,200}newsToast\?\.report\(\s*"lounge"/.test(CONTENT), "라운지 확인 뒤 알린다");
  const code = MODULE.split("\n").filter((line) => !line.trim().startsWith("//")).join("\n");
  check(!/notification\/read|READ_KEY|ReadMap/.test(code), "읽음 상태를 건드리지 않는다");
  check(!/innerHTML = (?!BELL_SVG|CLOSE_SVG)/.test(code), "소식 내용은 HTML 로 넣지 않는다");
  for (const value of ["down", "up", "right", "left", "fade", "none", "after", "inside", "new", "current", "panel", "top-left", "bottom-right"]) {
    assert.ok(HTML.includes(`data-news-toast-value="${value}"`), `설정에 ${value} 가 없다`);
  }
  check(true, "설정에 위치·효과·클릭·전체 화면 선택지가 모두 있다");
}

// 실제 DOM.
const dir = mkdtempSync(join(tmpdir(), "cheese-news-"));
const b = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
let buf = "", seq = 0;
const pend = new Map();
b.stdio[4].on("data", (c) => {
  buf += c;
  for (let e; (e = buf.indexOf("\0")) >= 0;) {
    const raw = buf.slice(0, e);
    buf = buf.slice(e + 1);
    if (!raw) continue;
    const m = JSON.parse(raw), j = pend.get(m.id);
    if (!j) continue;
    pend.delete(m.id);
    m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result);
  }
});
const call = (m, p = {}, s) => new Promise((res, rej) => {
  const id = ++seq;
  pend.set(id, { resolve: res, reject: rej });
  b.stdio[3].write(JSON.stringify({ id, method: m, params: p, sessionId: s }) + "\0");
});
const cleanup = () => {
  try { b.kill(); } catch {}
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await lockTests();
  console.log("\n[화면] 쌓기·시간·클릭·전체 화면");
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  await call("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
  const ev = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
    return r.result.value;
  };
  const cssStart = CSS.indexOf("/* 새 소식 토스트.");
  const cssEnd = CSS.indexOf("/* 채팅창 접힘 상태 복원 마스킹");
  await ev(`(()=>{
    document.head.innerHTML='<style>'+${JSON.stringify(CSS.slice(cssStart, cssEnd))}+'</style>';
    window.open=(u,t)=>{window.opened=[u,t];return null;};
    window.store={};window.listeners=[];
    window.fakeStorage={local:{
      get:async(k)=>{const o={};(Array.isArray(k)?k:[k]).forEach(x=>{if(x in store)o[x]=store[x]});return o},
      set:async(v)=>{const ch={};for(const k in v){ch[k]={newValue:v[k]};store[k]=v[k]}listeners.forEach(l=>l(ch,'local'))},
      remove:async(k)=>{delete store[k]},
    },onChanged:{addListener:(l)=>listeners.push(l)}};
    window.eval(${JSON.stringify(MODULE)});
    window.fs=null;Object.defineProperty(document,'fullscreenElement',{get:()=>window.fs,configurable:true});
    window.hide=false;Object.defineProperty(document,'hidden',{get:()=>window.hide,configurable:true});
    return true;})()`);
  const start = (settings, createOptions = "") => ev(`(async()=>{
    listeners.forEach(l=>l({cheeseNewsToast:{newValue:{enabled:false,enter:'none',exit:'none'}}},'local')); // 앞 케이스의 토스트를 끈다
    document.querySelectorAll('.cheese-news-toast-stack').forEach(e=>e.remove());
    store={cheeseNewsToast:${JSON.stringify({ enabled: true, enter: "none", exit: "none", arrival: "together", ...settings })},cheeseNewsToastSeen:{community:[],lounge:[]}};
    window.panels=[];listeners.length=0;
    window.calls=[];window.inbox={unread:0,items:[],listCode:200};window.drops={claims:[],challenges:[],code:200};
    window.fakePath='/';window.liveDetail={code:200,content:{status:'OPEN',dropsCampaignNo:null}};window.fakeFetch=async(u)=>{calls.push(u);if(u.endsWith('/live-detail'))return liveDetail;if(u.includes('/drops/rewards/'))return{code:drops.code,content:u.endsWith('/claims')?{claimList:drops.claims}:{challengeList:drops.challenges}};return u.endsWith('/new')?{code:200,content:{hasUnRead:inbox.unread>0,unReadCount:inbox.unread}}:{code:inbox.listCode,content:{result:{today:inbox.items}}}};
    window.openedEntries=[];window.nt=CheeseNewsToast.create({openPanel:(e)=>panels.push(e.id),storage:fakeStorage,fetchJson:fakeFetch,path:()=>fakePath,${createOptions}});
    await nt.report('community',[]);return true;})()`);
  const entry = (id, minutes = 0, extra = {}) => ({ id, source: "community", label: "커뮤니티", title: `제목 ${id}`, body: "<img src=x onerror=alert(1)>", at: Date.now() - minutes * 60000, url: `https://chzzk.naver.com/${id}`, ...extra });
  const send = async (...entries) => { await ev(`nt.report('community',${JSON.stringify(entries)})`); await wait(30); };
  const cards = () => ev(`[...document.querySelectorAll('.cheese-news-toast-card')].map(c=>c.querySelector('strong').textContent)`);
  const stack = `document.querySelector('.cheese-news-toast-stack')`;

  await start({ max: 3, duration: 0 });
  await send(entry("a", 3), entry("b", 2));
  check((await cards()).length === 2, "새 소식을 카드로 띄운다");
  const zOrder = await ev(`[...document.querySelectorAll('.cheese-news-toast-card')].sort((x,y)=>y.style.zIndex-x.style.zIndex).map(c=>c.querySelector('strong').textContent).join()`);
  check(zOrder === "제목 b,제목 a", "최신 소식이 맨 앞에 온다");
  check((await ev(`document.querySelector('.cheese-news-toast-body').innerHTML`)).startsWith("&lt;img"), "소식 내용을 글자로 넣는다");
  await send(entry("a", 3));
  check((await cards()).length === 2, "같은 소식은 다시 띄우지 않는다");

  await send(entry("c", 1), entry("d", 0, { body: "긴 내용 ".repeat(40) }));
  check((await cards()).length === 3, "최대 개수까지만 쌓는다");
  check((await ev(`document.querySelector('.cheese-news-toast-more:not([hidden])').textContent`)) === "외 1건", "넘친 소식은 ‘외 N건’으로 표시한다");
  check((await cards()).join().indexOf("제목 a") < 0, "오래된 소식부터 뺀다");

  check((await ev(`document.querySelectorAll('.cheese-news-toast-card.is-behind').length`)) === 2, "겹친 뒤 카드는 빈 판만 보인다");
  check((await ev(`getComputedStyle(document.querySelector('.is-behind .cheese-news-toast-main')).visibility`)) === "hidden", "뒤 카드 글자가 비치지 않는다");
  const collapsedH = await ev(`${stack}.offsetHeight`);
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'))`);
  const expandedH = await ev(`${stack}.offsetHeight`);
  check(expandedH > collapsedH * 2, `마우스를 올리면 펼쳐진다(${collapsedH}→${expandedH})`);
  check((await ev(`document.querySelector('.cheese-news-toast-clear').hidden`)) === false, "펼치면 모두 지우기가 보인다");
  check((await ev(`document.querySelectorAll('.cheese-news-toast-card.is-behind').length`)) === 0, "펼치면 모든 카드 내용이 보인다");
  await wait(320);
  check(await ev(`[...document.querySelectorAll('.cheese-news-toast-card')].every(c=>c.offsetHeight>=c.querySelector('.cheese-news-toast-main').offsetHeight)`), "펼친 카드는 내용이 잘리지 않는다");
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseleave'))`);
  check((await ev(`${stack}.offsetHeight`)) === collapsedH, "빼면 다시 겹친다");
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'));document.querySelector('.cheese-news-toast-clear').click()`);
  await wait(480);
  check((await cards()).length === 0 && (await ev(`${stack}===null`)), "모두 지우면 스택도 사라진다");

  for (const [x, label, edge] of [[100, "오른쪽", "left"], [0, "왼쪽", "right"]]) {
    await start({ x, vertical: "top", duration: 0, max: 3 });
    await send(entry(`edge${x}a`), entry(`edge${x}b`));
    await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'))`);
    const gap = await ev(`Math.abs(document.querySelector('.cheese-news-toast-clear').getBoundingClientRect().${edge}-${stack}.getBoundingClientRect().${edge})`);
    check(gap < 1, `스택이 ${label}에 있으면 모두 지우기를 안쪽(${edge === "left" ? "왼쪽" : "오른쪽"} 끝)에 둔다`);
  }

  // 표시 시간이 '계속'이면 오래 떠 있으니 '…분 전'이 도착 당시 값에 멈추면 안 된다.
  await start({ duration: 0, max: 3 }, "timeRefreshMs:60");
  await ev(`nt.report('community',[{id:'tick',source:'community',title:'t',at:Date.now()-59850}])`);
  await wait(30);
  const tickTexts = () => ev(`[...document.querySelectorAll('.cheese-news-toast-card')].filter(c=>c.querySelector('strong').textContent==='t').map(c=>c.querySelector('.cheese-news-toast-meta span:nth-child(2)').textContent).join()`);
  const before = await tickTexts();
  await wait(300);
  const after = await tickTexts();
  check(before.includes("방금") && after.includes("1분 전"), `떠 있는 카드의 시간이 저절로 바뀐다(${before}→${after})`);
  await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:false,enter:'none',exit:'none'}})`);
  await wait(320);

  await start({ duration: 3, max: 3 });
  await send(entry("t1"));
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'))`);
  await wait(3200);
  check((await cards()).length === 1, "마우스를 올린 동안에는 사라지지 않는다");
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseleave'))`);
  await wait(3200);
  check((await cards()).length === 0, "표시 시간이 지나면 사라진다");

  for (const [click, label] of [["new", "새 탭"], ["current", "현재 탭"], ["panel", "소식 창"], ["none", "아무것도 안 함"]]) {
    await start({ click, duration: 0 });
    await ev(`window.opened=null`);
    await send(entry(`click-${click}`));
    if (click === "current") continue; // 페이지가 넘어가므로 코드로 확인
    await ev(`document.querySelector('.cheese-news-toast-main').click()`);
    await wait(30);
    if (click === "new") check((await ev(`opened[0]`)).endsWith("click-new"), `클릭: ${label}에서 연다`);
    if (click === "panel") check((await ev(`panels[0]`)) === "click-panel", `클릭: ${label}을 연다`);
    if (click === "none") check((await cards()).length === 1 && (await ev(`opened`)) === null, `클릭: ${label}`);
  }
  check(/navigate\?\.\(entry\.url\) !== true\) \{\s*void remove\(item\)\.finally\(\(\) => location\.assign\(entry\.url\)\)/.test(MODULE), "클릭: 현재 탭은 다시 읽지 않고 옮길 수 없을 때만, 목록에서 뺀 뒤 전체 이동한다");
  check(/target\.origin !== location\.origin\) return false;\s*spaNavigate\(/.test(CONTENT), "치지직 안 주소만 페이지를 다시 읽지 않고 옮긴다");

  // 눌러서 열 때만 읽음으로 기록한다.
  await start({ click: "new", duration: 0, max: 3 }, "onOpen:(e)=>openedEntries.push(e.id)");
  await send(entry("r1", 2), entry("r2", 1));
  const cardOf = (title) => `[...document.querySelectorAll('.cheese-news-toast-card')].find(c=>c.querySelector('strong').textContent==='${title}')`;
  await ev(`${cardOf("제목 r1")}.querySelector('.cheese-news-toast-close').click()`);
  await wait(30);
  check((await ev(`openedEntries.length`)) === 0, "닫기만 하면 읽음으로 기록하지 않는다");
  await ev(`${cardOf("제목 r2")}.querySelector('.cheese-news-toast-main').click()`);
  await wait(30);
  check((await ev(`openedEntries.join()`)) === "r2", "카드를 눌러 열면 그 소식만 읽음으로 기록한다");
  await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:true,enter:'none',exit:'none',click:'none',duration:0}})`);
  await send(entry("r3", 0));
  await ev(`${cardOf("제목 r3")}.querySelector('.cheese-news-toast-main').click()`);
  await wait(30);
  check((await ev(`openedEntries.includes('r3')`)) === false, "클릭 동작이 안 함이면 읽음으로 기록하지 않는다");

  // 현재 탭: 페이지를 다시 읽지 않고 옮기면 나머지 카드는 그대로 있다.
  await start({ click: "current", duration: 0, max: 3 }, "navigate:(u)=>{window.navigated=u;return true}");
  await send(entry("n1", 2), entry("n2", 1));
  const here = await cards();
  await ev(`document.querySelector('.cheese-news-toast-card:last-of-type .cheese-news-toast-main').click()`);
  await wait(30);
  check((await ev(`navigated`)).includes("/n") && (await cards()).length === here.length - 1, "현재 탭: 누른 카드만 사라지고 옮긴 뒤에도 나머지가 남는다");

  // 탭 공유: 두 탭이 같은 저장소를 본다(화면에서는 스택이 둘).
  const cardsKey = "cheeseNewsToastCards";
  const stored = () => ev(`(store.${cardsKey}?.items||[]).map(c=>c.entry.id).join()`);
  const stacks = `document.querySelectorAll('.cheese-news-toast-stack')`;
  const stackCards = (i) => ev(`[...${stacks}[${i}].querySelectorAll('.cheese-news-toast-card')].map(c=>c.querySelector('strong').textContent).join()`);
  await start({ duration: 0, max: 3 });
  await ev(`window.tab2=CheeseNewsToast.create({storage:fakeStorage,fetchJson:fakeFetch})`);
  await wait(30);
  await send(entry("s1", 2), entry("s2", 1));
  check((await ev(`${stacks}.length`)) === 2 && (await stackCards(0)).includes("제목 s1") && (await stackCards(1)).includes("제목 s2"), "한 탭이 받은 소식이 다른 탭에도 뜬다");
  await ev(`tab2.report('community',${JSON.stringify([entry("s1", 2)])})`);
  await wait(30);
  check((await cards()).length === 4, "같은 소식을 다른 탭이 다시 받아도 한 번만 뜬다");
  await ev(`${stacks}[1].querySelector('.cheese-news-toast-close').click()`);
  await wait(30);
  check((await cards()).length === 2 && (await stored()).split(",").length === 1, "한 탭에서 닫으면 모든 탭에서 사라진다");
  await ev(`${stacks}[0].dispatchEvent(new MouseEvent('mouseenter'))`);
  await send(entry("s3", 0));
  await ev(`${stacks}[0].querySelector('.cheese-news-toast-clear').click()`);
  await wait(30);
  check((await cards()).length === 0 && (await stored()) === "", "모두 지우기도 모든 탭에 적용된다");
  await ev(`${stacks}[0]?.dispatchEvent(new MouseEvent('mouseleave'))`);

  await start({ duration: 3, max: 3 });
  await ev(`window.tab2=CheeseNewsToast.create({storage:fakeStorage,fetchJson:fakeFetch})`);
  await wait(30);
  await send(entry("s4"));
  await wait(3250);
  check((await cards()).length === 0 && (await stored()) === "", "표시 시간이 끝나면 모든 탭에서 사라진다");

  // 숨은 탭은 효과 없이 맞춰 두고, 돌아오면 이미 떠 있다.
  await start({ duration: 3, max: 3, enter: "fade", exit: "fade" });
  await ev(`window.animated2=0;window.oa2=Element.prototype.animate;Element.prototype.animate=function(f,o){animated2+=1;return oa2.call(this,f,o)};hide=true`);
  await ev(`fakeStorage.local.set({${cardsKey}:{items:[{entry:${JSON.stringify(entry("h1"))},sharedAt:Date.now()}],overflow:0}})`);
  await wait(30);
  check((await cards()).length === 1 && (await ev(`animated2`)) === 0, "숨은 탭: 다른 탭이 받은 카드를 효과 없이 맞춰 둔다");
  await wait(3200);
  check((await cards()).length === 1, "숨은 탭: 표시 시간을 세지 않는다");
  await ev(`hide=false;window.dispatchEvent(new Event('focus'));Element.prototype.animate=oa2`);
  await wait(30);
  check((await cards()).length === 1, "돌아오면 카드가 이미 떠 있다");

  // 페이지를 새로 읽으면 저장소대로 그린다. 뒤로-앞으로 캐시도 얼어 있던 동안의 변경을 맞춘다.
  await start({ duration: 0, max: 3 });
  const seedCards = (extra) => `store.${cardsKey}={items:[${extra}],overflow:0}`;
  await send(entry("b1", 2), entry("b2", 1));
  await ev(`window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));store.${cardsKey}={items:store.${cardsKey}.items.filter(c=>c.entry.id==='b1'),overflow:0};window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))`);
  await wait(40);
  check((await cards()).join() === "제목 b1", "뒤로 가기: 다른 페이지에서 닫은 카드는 돌아오지 않는다");
  await start({ duration: 0, max: 3 });
  await ev(`${seedCards(`{entry:${JSON.stringify(entry("r1"))},sharedAt:1}`)};nt=CheeseNewsToast.create({storage:fakeStorage,fetchJson:fakeFetch})`);
  await wait(60);
  check((await cards()).join().includes("제목 r1"), "새로 읽은 페이지: ‘계속’ 카드는 오래되어도 남는다");
  await start({ duration: 5, max: 3, returnMin: 10 });
  await ev(`${seedCards(`{entry:${JSON.stringify(entry("old"))},sharedAt:Date.now()-601000},{entry:${JSON.stringify(entry("new"))},sharedAt:Date.now()-1000}`)};window.fresh=CheeseNewsToast.create({storage:fakeStorage,fetchJson:fakeFetch})`);
  await wait(60);
  check((await stored()) === "new", "새로 읽은 페이지: 오래된 카드는 ‘돌아왔을 때’ 시간으로 거른다");
  await ev(`store.${cardsKey}={items:[{entry:{id:'bad',url:'javascript:alert(1)',title:'x'}}],overflow:0};listeners.forEach(l=>l({${cardsKey}:{newValue:store.${cardsKey}}},'local'))`);
  await wait(30);
  check((await cards()).every((t) => t !== "x"), "저장된 값의 주소가 https 가 아니면 그리지 않는다");
  await ev(`store.${cardsKey}={items:[{entry:${JSON.stringify(entry("off"))},sharedAt:Date.now()}],overflow:0}`);
  await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:false,enter:'none',exit:'none'}})`);
  await wait(60);
  check((await ev(`(store.${cardsKey}?.items||[]).length`)) === 0, "기능을 끄면 목록도 비운다");

  // 한 번에 받은 소식이 차례로 들어온다.
  check(T.normalizeSettings({}).arrival === "sequence" && T.normalizeSettings({ arrival: "x" }).arrival === "sequence" && T.normalizeSettings({ arrival: "together" }).arrival === "together", "도착 방식 기본은 차례로");
  await start({ duration: 0, max: 5, arrival: "sequence" });
  await send(entry("q1", 3), entry("q2", 2), entry("q3", 1));
  check((await cards()).join() === "제목 q1", "차례로: 가장 오래된 소식부터 바로 들어온다");
  check((await stored()).split(",").length === 3, "차례로: 목록에는 바로 들어가 다른 탭과 어긋나지 않는다");
  await wait(300);
  check((await cards()).length === 2, "차례로: 0.3초 뒤 다음 소식이 들어온다");
  await wait(320);
  check((await cards()).length === 3 && (await ev(`[...document.querySelectorAll('.cheese-news-toast-card')].sort((x,y)=>y.style.zIndex-x.style.zIndex)[0].querySelector('strong').textContent`)) === "제목 q3", "차례로: 가장 최근 소식이 맨 앞에 쌓인다");
  await send(entry("q4", 0));
  check((await cards()).length === 4, "차례로: 하나만 오면 기다리지 않는다");

  await start({ duration: 0, max: 5, arrival: "sequence" });
  await send(entry("w1", 3), entry("w2", 2), entry("w3", 1));
  await ev(`fakeStorage.local.set({${cardsKey}:{items:store.${cardsKey}.items.filter(c=>c.entry.id!=='w3'),overflow:0}})`);
  await wait(700);
  check((await cards()).length === 2 && !(await cards()).join().includes("w3"), "차례로: 기다리는 사이 다른 탭에서 닫은 소식은 들어오지 않는다");

  await start({ duration: 0, max: 5, arrival: "sequence" });
  await send(entry("x1", 3), entry("x2", 2), entry("x3", 1));
  await wait(310);
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'));document.querySelector('.cheese-news-toast-clear').click()`);
  await wait(400);
  check((await cards()).length === 0 && (await stored()) === "", "차례로: 모두 지우면 기다리던 소식도 지운다");

  await start({ duration: 0, max: 5, arrival: "sequence" });
  await send(entry("y1", 3), entry("y2", 2), entry("y3", 1));
  await ev(`hide=true`);
  await wait(320);
  check((await cards()).length === 3, "차례로: 기다리는 사이 탭을 떠나면 한꺼번에 맞춰 둔다");
  await ev(`hide=false`);

  await start({ duration: 0, max: 5, arrival: "sequence" });
  await ev(`hide=true;fakeStorage.local.set({${cardsKey}:{items:${JSON.stringify([entry("z1", 2), entry("z2", 1)].map((e) => ({ entry: e, sharedAt: 1 })))},overflow:0}});hide=false`);
  await wait(20);
  check((await cards()).length === 2, "차례로: 숨은 탭은 기다리지 않고 맞춰 둔다");

  check(T.normalizeSettings({}).arrivalGapMs === 300 && T.normalizeSettings({ arrivalGapMs: 620 }).arrivalGapMs === 600 && T.normalizeSettings({ arrivalGapMs: 5000 }).arrivalGapMs === 1000 && T.normalizeSettings({ arrivalGapMs: 1 }).arrivalGapMs === 50, "차례로 간격은 0.05~1.00초, 기본 0.3초");
  await start({ duration: 0, max: 5, arrival: "sequence", arrivalGapMs: 100 });
  await send(entry("g1", 3), entry("g2", 2), entry("g3", 1));
  await wait(190);
  check((await cards()).length === 3, "차례로: 정한 간격으로 들어온다(0.1초)");
  await start({ duration: 0, max: 5, arrival: "sequence", arrivalGapMs: 1000 });
  await send(entry("g4", 3), entry("g5", 2));
  await wait(400);
  check((await cards()).length === 1, "차례로: 간격이 길면 그만큼 기다린다(1초)");

  await start({ duration: 0, max: 5, arrival: "together" });
  await send(entry("t1", 2), entry("t2", 1), entry("t3", 0));
  check((await cards()).length === 3, "한꺼번에: 동시에 나타난다");

  // 모두 지우기는 도착 방식을 따른다.
  const clearAll = `${stack}.dispatchEvent(new MouseEvent('mouseenter'));document.querySelector('.cheese-news-toast-clear').click()`;
  await start({ duration: 0, max: 0, arrival: "sequence", arrivalGapMs: 200, effectMs: 200, effectCustom: false });
  await send(entry("c1", 3), entry("c2", 2), entry("c3", 1));
  await wait(450);
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'))`);
  const placedCards = `(()=>{const o={};document.querySelectorAll('.cheese-news-toast-card').forEach(c=>o[c.querySelector('strong').textContent]=Math.round(c.getBoundingClientRect().top));return o})()`;
  await wait(320);
  const beforeClear = await ev(placedCards);
  await ev(`document.querySelector('.cheese-news-toast-clear').click()`);
  await wait(30);
  check((await cards()).join() === "제목 c3,제목 c2" || (await cards()).join() === "제목 c2,제목 c3", "모두 지우기(차례로): 오래된 소식부터 사라진다");
  check((await stored()) === "", "모두 지우기(차례로): 목록은 바로 비워 다른 탭에도 적용된다");
  const midClear = await ev(placedCards);
  check(midClear["제목 c3"] === beforeClear["제목 c3"] && midClear["제목 c2"] === beforeClear["제목 c2"], "모두 지우기(차례로): 남은 카드는 자리를 옮기지 않는다");
  await wait(200);
  check((await cards()).join() === "제목 c3", "모두 지우기(차례로): 간격을 두고 다음 카드가 사라진다");
  await wait(420);
  check((await cards()).length === 0 && (await ev(`${stack}===null`)), "모두 지우기(차례로): 끝나면 스택도 사라진다");

  await start({ duration: 0, max: 0, arrival: "sequence", arrivalGapMs: 100, effectMs: 200, effectCustom: false, enter: "none", exit: "none" });
  await send(...Array.from({ length: 14 }, (_, i) => entry(`v${i}`, (14 - i) / 2, { body: "내용 ".repeat(30) })));
  await wait(1500);
  await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'))`);
  await wait(320);
  const seen = await ev(`(()=>{const r=document.querySelector('.cheese-news-toast-scroll').getBoundingClientRect();return [...document.querySelectorAll('.cheese-news-toast-card')].filter(c=>{const b=c.getBoundingClientRect();return b.bottom>r.top&&b.top<r.bottom}).length})()`);
  check(seen < 14, `제한 없음: 화면에 보이는 카드는 일부다(${seen}장)`);
  await ev(`document.querySelector('.cheese-news-toast-clear').click()`);
  await wait(20);
  check((await cards()).length <= seen, "모두 지우기(차례로): 화면 밖 카드는 바로 지운다");
  await wait(100 * seen + 300);
  check((await cards()).length === 0, `모두 지우기(차례로): 보이는 카드만 기다려 금방 끝난다(${seen}장)`);

  await start({ duration: 0, max: 5, arrival: "sequence", arrivalGapMs: 100, enter: "none", exit: "none", effectMs: 200, effectCustom: false });
  await send(entry("n1", 2), entry("n2", 1));
  await wait(150);
  await ev(clearAll);
  await send(entry("n3", 0));
  check((await cards()).join().includes("제목 n3"), "모두 지우는 중에 온 새 소식은 지워지지 않는다");
  await wait(400);
  check((await cards()).join() === "제목 n3" && (await ev(`${stack}!==null`)), "모두 지운 뒤에도 새 소식은 남는다");

  await start({ duration: 0, max: 5, arrival: "together", effectMs: 200, effectCustom: false });
  await send(entry("o1", 2), entry("o2", 1), entry("o3", 0));
  await ev(clearAll);
  await wait(30);
  check((await cards()).length === 0, "모두 지우기(한꺼번에): 동시에 사라진다");
  await wait(300);

  // 제한 없음과 스크롤.
  for (const vertical of ["top", "bottom"]) {
    await start({ duration: 0, max: 0, vertical });
    const many = Array.from({ length: 14 }, (_, i) => entry(`m${i}`, (14 - i) / 2, { body: "내용 ".repeat(30) }));
    await send(...many);
    check((await cards()).length === 14 && (await ev(`document.querySelector('.cheese-news-toast-more:not([hidden])')`)) === null, `제한 없음(${vertical}): 모두 쌓고 ‘외 N건’이 없다`);
    await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'))`);
    await wait(320);
    const box = await ev(`(()=>{const s=document.querySelector('.cheese-news-toast-scroll'),r=s.getBoundingClientRect(),clear=document.querySelector('.cheese-news-toast-clear').getBoundingClientRect(),front=[...document.querySelectorAll('.cheese-news-toast-card')].find(c=>c.querySelector('strong').textContent==='제목 m13').getBoundingClientRect();
      return {scrollable:s.scrollHeight>s.clientHeight,overflowY:getComputedStyle(s).overflowY,overscroll:getComputedStyle(s).overscrollBehaviorY,top:r.top,bottom:r.bottom,clearTop:clear.top,clearBottom:clear.bottom,frontTop:front.top,frontBottom:front.bottom,vh:innerHeight,scrollTop:s.scrollTop,max:s.scrollHeight-s.clientHeight}})()`);
    check(box.scrollable && box.overflowY === "auto" && box.overscroll === "contain", `제한 없음(${vertical}): 펼치면 스크롤되고 휠이 페이지로 넘어가지 않는다`);
    check(box.frontTop >= box.top - 1 && box.frontBottom <= box.bottom + 1, `제한 없음(${vertical}): 가장 최근 소식부터 보인다`);
    check(box.top >= 0 && box.bottom <= box.vh && box.clearTop >= 0 && box.clearBottom <= box.vh, `제한 없음(${vertical}): 카드 영역과 모두 지우기가 화면 안에 있다`);
    check(vertical === "top" ? box.clearTop >= box.bottom : box.clearBottom <= box.top, `제한 없음(${vertical}): 모두 지우기는 스크롤 영역 밖에 고정된다`);
    const scrolled = await ev(`(()=>{const s=document.querySelector('.cheese-news-toast-scroll');s.scrollTop=${vertical === "top" ? "s.scrollHeight" : "0"};const r=s.getBoundingClientRect(),last=[...document.querySelectorAll('.cheese-news-toast-card')].find(c=>c.querySelector('strong').textContent==='제목 m0').getBoundingClientRect();return last.top>=r.top-1&&last.bottom<=r.bottom+1})()`);
    check(scrolled, `제한 없음(${vertical}): 끝까지 스크롤하면 가장 오래된 소식이 보인다`);
    await ev(`${stack}.dispatchEvent(new MouseEvent('mouseleave'))`);
    await wait(40);
    check((await ev(`${stack}.classList.contains('is-scroll')`)) === false, `제한 없음(${vertical}): 빼면 다시 겹친다`);
    await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:false,enter:'none',exit:'none'}})`);
    await wait(40);
  }

  // 페이지에 자리를 차지하는 스크롤 막대가 있어도 카드의 스크롤 막대가 화면 안에 있어야 한다.
  await ev(`(()=>{const s=document.createElement('style');s.id='page-bar';s.textContent='html{overflow-y:scroll}html::-webkit-scrollbar{width:15px}';document.head.appendChild(s)})()`);
  for (const [x, side] of [[100, "오른쪽 끝"], [0, "왼쪽 끝"]]) {
    await start({ duration: 0, max: 0, vertical: "top", x });
    await send(...Array.from({ length: 14 }, (_, i) => entry(`bar${i}`, (14 - i) / 2, { body: "내용 ".repeat(30) })));
    await ev(`${stack}.dispatchEvent(new MouseEvent('mouseenter'))`);
    await wait(320);
    const bar = await ev(`(()=>{const s=document.querySelector('.cheese-news-toast-scroll').getBoundingClientRect(),c=document.querySelector('.cheese-news-toast-card').getBoundingClientRect(),w=document.documentElement.clientWidth;return {pageBar:innerWidth-w,right:s.right,left:s.left,cardLeft:c.left,cardRight:c.right,w}})()`);
    check(bar.pageBar === 15, `페이지 스크롤 막대(${side}): 시험 조건대로 막대가 자리를 차지한다`);
    check(bar.left >= 0 && bar.right <= bar.w, `페이지 스크롤 막대(${side}): 카드 스크롤 막대가 화면 안에 있다`);
    check(x === 100 ? bar.w - bar.cardRight === 12 : bar.cardLeft === 12, `페이지 스크롤 막대(${side}): 카드와 화면 끝 사이가 12px 이다`);
    await ev(`${stack}.dispatchEvent(new MouseEvent('mouseleave'))`);
    await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:false,enter:'none',exit:'none'}})`);
    await wait(40);
  }
  await ev(`document.getElementById('page-bar').remove()`);

  // 테스트 패널.
  await start({ duration: 3, vertical: "top", x: 100, enter: "none", exit: "none", click: "panel", arrival: "sequence" });
  const lab = `document.querySelector('.cheese-news-toast-lab')`;
  const labBtn = (key, value) => `document.querySelector('.cheese-news-toast-lab [data-lab-key="${key}"][data-lab-value="${value}"]')`;
  await ev(`fakeStorage.local.set({cheeseNewsToastTest:Date.now()})`);
  await wait(40);
  check((await ev(`${lab}!==null`)) && (await cards()).join() === "테스트 알림 1", "토스트 알림 테스트: 패널을 띄우고 가장 오래된 테스트 카드부터 들어온다");
  check((await ev(`(store.cheeseNewsToastCards?.items||[]).length`)) === 0, "토스트 알림 테스트: 테스트 카드는 다른 탭과 공유하지 않는다");
  check((await ev(`${labBtn("arrival", "sequence")}.getAttribute('aria-checked')`)) === "true", "토스트 알림 테스트: 저장된 도착 방식을 보여 준다");
  await wait(320);
  check((await cards()).length === 2, "토스트 알림 테스트: 실제 알림과 같은 0.3초 간격으로 다음 카드가 들어온다");
  await wait(320);
  check((await cards()).length === 3, "토스트 알림 테스트: 세 카드가 차례로 쌓인다");
  check((await ev(`[...document.querySelectorAll('.cheese-news-toast-card')].sort((x,y)=>y.style.zIndex-x.style.zIndex)[0].querySelector('strong').textContent`)) === "테스트 알림 3", "토스트 알림 테스트: 마지막에 온 카드가 맨 앞에 온다");
  check((await ev(`${labBtn("corner", "top-right")}.getAttribute('aria-checked')`)) === "true", "토스트 알림 테스트: 지금 설정을 패널에 보여 준다");
  await wait(3300);
  check((await cards()).length === 3, "토스트 알림 테스트: 카드는 표시 시간이 지나도 남는다");
  await ev(`document.querySelector('.cheese-news-toast-main:not([style*=hidden])').click()`);
  await wait(30);
  check((await ev(`panels.length`)) === 0 && (await cards()).length === 3, "테스트 카드를 눌러도 다른 화면을 열지 않는다");
  const beforeLeft = await ev(`${stack}.getBoundingClientRect().left`);
  await ev(`${labBtn("corner", "bottom-left")}.click()`);
  await wait(30);
  const placedAt = await ev(`(()=>{const r=${stack}.getBoundingClientRect();return {left:r.left,bottomGap:innerHeight-r.bottom}})()`);
  check(placedAt.left < beforeLeft && placedAt.left < 20 && placedAt.bottomGap < 40, "패널에서 위치를 고르면 바로 옮겨 간다");
  check((await ev(`store.cheeseNewsToast.vertical`)) === "top", "패널에서 바꿔도 적용 전에는 저장하지 않는다");
  await ev(`(()=>{const s=document.querySelector('.cheese-news-toast-lab input[type=range]');s.value='40';s.dispatchEvent(new Event('input'))})()`);
  await wait(30);
  check((await ev(`${stack}.getBoundingClientRect().left`)) > placedAt.left + 100, "패널 슬라이더가 좌우 위치에 바로 반영된다");
  const labRanges = `document.querySelectorAll('.cheese-news-toast-lab input[type=range]')`;
  check(/#5b4bd6/.test(await ev(`getComputedStyle(${labRanges}[0]).accentColor.replace(/rgb\\((\\d+), (\\d+), (\\d+)\\)/,(m,r,g,b)=>'#'+[r,g,b].map(n=>Number(n).toString(16).padStart(2,'0')).join(''))`)) && (await ev(`getComputedStyle(${labRanges}[0]).height`)) === "4px", "패널 슬라이더는 설정 화면과 같은 모양이다");
  const firstIds = await ev(`[...document.querySelectorAll('.cheese-news-toast-card')].length`);
  await ev(`window.animated=[];window.animatedTargets=[];window.oa=Element.prototype.animate;Element.prototype.animate=function(f,o){animated.push(JSON.stringify(f)+JSON.stringify(o));animatedTargets.push(this.className);return oa.call(this,f,o)}`);
  await ev(`${labBtn("arrival", "together")}.click()`);
  await wait(30);
  check((await ev(`${labBtn("arrival", "together")}.getAttribute('aria-checked')`)) === "true", "한꺼번에 보기를 고를 수 있다");
  await ev(`${labBtn("effectMs", "600")}.click()`);
  await wait(30);
  await wait(800);
  check((await cards()).length === 3, "효과 시간을 고르면 다시 보여 준다");
  // 나타나는 효과를 고르면 사라지는 효과 없이 나타나는 효과만 보인다.
  await ev(`animated.length=0;animatedTargets.length=0;${labBtn("enter", "right")}.click()`);
  await wait(30);
  check(firstIds === 3 && (await cards()).length === 3, "나타나는 효과를 고르면 바로 다시 나타난다");
  check((await ev(`animated.length`)) === 3 && (await ev(`animated.every(f=>f.includes('-120px 0px')&&f.includes('"fill":"none"')&&f.includes('"duration":600'))`)) === true, "나타나는 효과를 고르면 고른 시간으로 나타나는 효과만 재생한다");
  await wait(700);
  // 사라지는 효과를 고르면 나타나는 효과 없이 사라지는 효과만 보인다.
  await ev(`animated.length=0;${labBtn("exit", "fade")}.click()`);
  await wait(30);
  check((await cards()).length >= 3 && (await ev(`animated.length`)) === 3 && (await ev(`animated.every(f=>f.includes('"fill":"forwards"'))`)) === true, "사라지는 효과를 고르면 사라지는 효과만 재생한다");
  await wait(620);
  check((await cards()).length === 0, "사라지는 효과가 끝나면 카드가 사라진다");
  await wait(400);
  check((await cards()).length === 3 && (await ev(`animated.length`)) === 3, "사라진 뒤 효과 없이 되돌아와 다음 테스트을 할 수 있다");
  // 차례로 보기에서도 고른 효과만 보인다.
  await ev(`animated.length=0;${labBtn("arrival", "sequence")}.click();${labBtn("enter", "zoom")}.click()`);
  await wait(30);
  check((await cards()).length === 1 && (await ev(`animated.every(f=>f.includes('"fill":"none"'))`)) === true, "차례로 보기: 나타나는 효과를 고르면 지우는 효과 없이 하나부터 들어온다");
  await ev(`${labBtn("arrival", "together")}.click()`);
  await wait(40);
  await ev(`animated.length=0;${labBtn("exit", "zoom")}.click()`);
  await wait(30);
  check((await ev(`animated.every(f=>f.includes('"fill":"forwards"'))`)) === true, "사라지는 중에 다시 골라도 나타나는 효과가 끼지 않는다");
  await wait(1100);
  check((await cards()).length === 3, "다시 고른 뒤에도 카드 세 장으로 돌아온다");
  await ev(`${labBtn("exit", "fade")}.click()`);
  await wait(1100);
  check((await ev(`animatedTargets.every(c=>c==='cheese-news-toast-card'||c.startsWith('cheese-news-toast-card '))`)) === true, "틀에 잘리지 않도록 카드 전체를 움직인다");
  await ev(`[...document.querySelectorAll('.cheese-news-toast-lab-actions button')].find(b=>b.textContent==='취소').click()`);
  await wait(320);
  check((await ev(`${lab}===null`)) && (await cards()).length === 0, "취소: 패널과 테스트 카드를 닫는다");
  check((await ev(`store.cheeseNewsToast.vertical`)) === "top" && (await ev(`store.cheeseNewsToast.enter`)) === "none", "취소: 저장값이 그대로다");
  await ev(`fakeStorage.local.set({cheeseNewsToastTest:Date.now()})`);
  await wait(40);
  check((await ev(`${labBtn("corner", "top-right")}.getAttribute('aria-checked')`)) === "true", "취소한 값은 다음 테스트에 남지 않는다");
  await ev(`${labBtn("corner", "bottom-left")}.click();${labBtn("enter", "fade")}.click();${labBtn("exit", "fade")}.click();${labBtn("arrival", "together")}.click()`);
  await wait(30);
  const labStepper = `document.querySelector('.cheese-news-toast-lab-stepper')`;
  check((await ev(`${labStepper}.hidden`)) === true, "패널: 프리셋이면 증감 버튼을 숨긴다");
  await ev(`${labBtn("effectMs", "custom")}.click()`);
  await wait(30);
  check((await ev(`${labStepper}.hidden`)) === false && (await ev(`${labBtn("effectMs", "custom")}.getAttribute('aria-checked')`)) === "true", "패널: 커스텀을 고르면 증감 버튼이 보인다");
  await ev(`${labStepper}.querySelector('[data-step="1"]').click()`);
  await wait(30);
  check((await ev(`${labStepper}.querySelector('output').textContent`)) === "0.45초", "패널: + 를 누르면 0.05초 늘어난다");
  await ev(`for(let i=0;i<20;i++)${labStepper}.querySelector('[data-step="1"]').click()`);
  await wait(30);
  check((await ev(`${labStepper}.querySelector('output').textContent`)) === "1.00초" && (await ev(`${labStepper}.querySelector('[data-step="1"]').disabled`)) === true, "패널: 1.00초에서 멈추고 + 가 잠긴다");
  await ev(`${labStepper}.querySelector('[data-step="-1"]').click()`);
  await ev(`${labStepper}.querySelector('[data-step="-1"]').click()`);
  await ev(`${labStepper}.querySelector('[data-step="-1"]').click()`);
  await ev(`${labStepper}.querySelector('[data-step="-1"]').click()`);
  await wait(30);
  await ev(`(()=>{const r=${labStepper}.querySelector('input');r.value='250';r.dispatchEvent(new Event('input'))})()`);
  await wait(30);
  check((await ev(`${labStepper}.querySelector('output').textContent`)) === "0.25초", "패널: 슬라이더로 효과 시간을 옮긴다");
  await ev(`(()=>{const r=${labStepper}.querySelector('input');r.value='800';r.dispatchEvent(new Event('input'))})()`);
  await wait(30);
  check((await ev(`store.cheeseNewsToast.effectMs`)) === undefined, "효과 시간도 적용 전에는 저장하지 않는다");
  await ev(`[...document.querySelectorAll('.cheese-news-toast-lab-actions button')].find(b=>b.textContent==='적용').click()`);
  await wait(1000);
  const applied = await ev(`store.cheeseNewsToast`);
  check(applied.vertical === "bottom" && applied.x === 0 && applied.enter === "fade" && applied.exit === "fade" && applied.effectMs === 800 && applied.effectCustom === true && applied.arrival === "together", "적용: 위치와 효과, 커스텀 효과 시간, 도착 방식을 저장한다");
  check(applied.duration === 3 && applied.click === "panel" && applied.enabled === true, "적용: 다른 설정은 그대로 둔다");
  check((await ev(`${lab}===null`)) && (await cards()).length === 0, "적용: 패널과 테스트 카드를 닫는다");
  await ev(`Element.prototype.animate=oa`);

  // 패널 구성: 효과 버튼은 탭으로 한쪽씩만 보인다.
  await start({ duration: 0, enter: "pop", exit: "fade", arrival: "together" });
  await call("Emulation.setDeviceMetricsOverride", { width: 1200, height: 1000, deviceScaleFactor: 1, mobile: false }, sessionId);
  await ev(`fakeStorage.local.set({cheeseNewsToastTest:Date.now()})`);
  await wait(40);
  const labTab = (side) => `document.querySelector('[data-lab-tab="${side}"]')`;
  const visibleEffects = `[...document.querySelectorAll('.cheese-news-toast-lab [data-lab-key="enter"],.cheese-news-toast-lab [data-lab-key="exit"]')].filter(b=>b.offsetParent!==null)`;
  check((await ev(`${visibleEffects}.length`)) === 10 && (await ev(`${visibleEffects}.every(b=>b.dataset.labKey==='enter')`)), "패널: 처음에는 나타나는 효과 버튼 10개만 보인다");
  check((await ev(`${labTab("enter")}.textContent`)) === "나타남: 튕김" && (await ev(`${labTab("exit")}.textContent`)) === "사라짐: 페이드 아웃", "패널: 다른 쪽에 고른 값도 탭 이름으로 보인다");
  await ev(`window.animTabs=0;window.oa3=Element.prototype.animate;Element.prototype.animate=function(f,o){animTabs+=1;return oa3.call(this,f,o)};${labTab("exit")}.click()`);
  await wait(30);
  check((await ev(`${visibleEffects}.length`)) === 10 && (await ev(`${visibleEffects}.every(b=>b.dataset.labKey==='exit')`)) && (await ev(`animTabs`)) === 0, "패널: 탭을 바꿔도 재생하지 않는다");
  check((await ev(`${labTab("exit")}.getAttribute('aria-selected')`)) === "true", "패널: 고른 탭을 표시한다");
  await ev(`Element.prototype.animate=oa3;${labBtn("exit", "up")}.click()`);
  await wait(30);
  check((await ev(`${labTab("exit")}.textContent`)) === "사라짐: 아래 → 위", "패널: 줄인 버튼을 고르면 탭에 전체 이름이 보인다");
  check((await ev(`${labBtn("exit", "up")}.textContent`)) === "↑" && (await ev(`${labBtn("exit", "up")}.title`)) === "아래 → 위" && (await ev(`${labBtn("exit", "up")}.getAttribute('aria-label')`)) === "아래 → 위", "패널: 화살표 버튼은 말풍선과 접근성 이름에 전체 이름을 쓴다");
  const labBox = await ev(`(()=>{const p=document.querySelector('.cheese-news-toast-lab');return {h:p.offsetHeight,clipped:[...p.querySelectorAll('button')].filter(b=>b.offsetParent&&b.scrollWidth>b.clientWidth+1&&!b.dataset.labTab).map(b=>b.textContent)}})()`);
  check(labBox.h <= 640, `패널: 높이를 줄였다(${labBox.h}px)`);
  check(labBox.clipped.length === 0, `패널: 버튼 글자가 잘리지 않는다(${labBox.clipped.join()})`);
  await call("Emulation.setDeviceMetricsOverride", { width: 1200, height: 800, deviceScaleFactor: 1, mobile: false }, sessionId);
  await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:false,enter:'none',exit:'none'}})`);
  await wait(40);

  // 효과 보기: 실제는 뒤쪽 카드부터 도착 간격대로, 보기 쉽게는 맨 앞부터 효과가 끝난 뒤 다음 카드.
  await start({ duration: 3, enter: "none", exit: "none", effectMs: 200, effectCustom: false, arrival: "sequence", arrivalGapMs: 100 });
  await ev(`fakeStorage.local.set({cheeseNewsToastTest:Date.now()})`);
  await wait(300);
  check((await cards()).length === 3 && (await ev(`${labBtn("labView", "real")}.getAttribute('aria-checked')`)) === "true", "효과 보기: 기본은 실제이고 정한 간격으로 들어온다");
  check((await ev(`document.querySelector('.cheese-news-toast-lab-hint').textContent`)).includes("뒤쪽"), "효과 보기: 실제의 설명을 보여 준다");
  await ev(`${labBtn("exit", "none")}.click()`);
  await wait(30);
  check(!(await cards()).join().includes("테스트 알림 1") && (await cards()).join().includes("테스트 알림 3"), "실제: 먼저 온 뒤쪽 카드부터 사라진다");
  await wait(120);
  check((await cards()).join() === "테스트 알림 3", "실제: 도착 간격대로 사라진다");
  await wait(700);
  await ev(`${labBtn("labView", "clear")}.click()`);
  await wait(2450);
  check((await ev(`document.querySelector('.cheese-news-toast-lab-hint').textContent`)).includes("맨 앞"), "효과 보기: 보기 쉽게의 설명으로 바뀐다");
  check((await cards()).length === 3, "보기 쉽게: 다시 세 장이 된다");
  await ev(`${labBtn("exit", "none")}.click()`);
  await wait(30);
  check(!(await cards()).join().includes("테스트 알림 3") && (await cards()).join().includes("테스트 알림 1"), "보기 쉽게: 맨 앞 카드부터 사라진다");
  await wait(130);
  check((await cards()).length === 2, "보기 쉽게: 효과 시간과 쉬는 시간이 지나야 다음 카드가 사라진다");
  await wait(1500);
  await ev(`${labBtn("enter", "none")}.click()`);
  await wait(30);
  check((await cards()).length === 1, "보기 쉽게: 나타날 때도 하나부터");
  await wait(150);
  check((await cards()).length === 1, "보기 쉽게: 효과 시간과 쉬는 시간이 지나야 다음 카드가 들어온다");
  await ev(`store.cheeseNewsToast.arrivalGapMs`);
  const gapStepper = `document.querySelector('[data-lab-stepper="arrivalGapMs"]')`;
  check((await ev(`${gapStepper}.hidden`)) === false && (await ev(`${gapStepper}.querySelector('output').textContent`)) === "0.10초", "패널: 차례로면 간격 조절이 보인다");
  await ev(`${gapStepper}.querySelector('[data-step="1"]').click()`);
  check((await ev(`${gapStepper}.querySelector('output').textContent`)) === "0.15초" && (await ev(`store.cheeseNewsToast.arrivalGapMs`)) === 100, "패널: 간격을 바꿔도 적용 전에는 저장하지 않는다");
  await ev(`${labBtn("arrival", "together")}.click()`);
  check((await ev(`${gapStepper}.hidden`)) === true, "패널: 한꺼번에면 간격 조절을 숨긴다");
  await ev(`${labBtn("arrival", "sequence")}.click();[...document.querySelectorAll('.cheese-news-toast-lab-actions button')].find(b=>b.textContent==='적용').click()`);
  await wait(30);
  check((await ev(`store.cheeseNewsToast.arrivalGapMs`)) === 150, "패널: 적용하면 간격을 저장한다");
  await wait(320);

  // 숨은 탭과 새로 연 탭의 테스트 신호.
  await start({ duration: 0 });
  await ev(`hide=true;fakeStorage.local.set({cheeseNewsToastTest:Date.now()})`);
  await wait(30);
  check((await ev(`${lab}===null`)), "숨은 탭은 테스트을 바로 시작하지 않는다");
  await ev(`hide=false;window.dispatchEvent(new Event('focus'))`);
  await wait(40);
  check((await ev(`${lab}!==null`)), "숨은 탭으로 돌아오면 테스트을 시작한다");
  await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:false,enter:'none',exit:'none'}})`);
  await wait(40);
  check((await ev(`${lab}===null`)), "기능을 끄면 패널도 닫는다");
  await start({ duration: 0 });
  await ev(`store.cheeseNewsToastTestOpen=Date.now();nt=CheeseNewsToast.create({storage:fakeStorage,fetchJson:fakeFetch})`);
  await wait(60);
  check((await ev(`${lab}!==null`)) && (await ev(`'cheeseNewsToastTestOpen' in store`)) === false, "새로 연 치지직 탭이 테스트을 시작하고 신호를 지운다");
  await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:false,enter:'none',exit:'none'}})`);
  await wait(40);

  await start({ fullscreen: "after", duration: 0 });
  await ev(`fs=document.body`);
  await send(entry("f1"));
  check((await cards()).length === 0, "전체 화면(끝난 뒤): 전체 화면 중에는 띄우지 않는다");
  await ev(`fs=null;document.dispatchEvent(new Event('fullscreenchange'))`);
  await wait(30);
  check((await cards()).length === 1, "전체 화면(끝난 뒤): 끝나면 보여 준다");

  await start({ fullscreen: "inside", duration: 0 });
  await ev(`window.player=document.createElement('div');document.body.appendChild(player);fs=player`);
  await send(entry("f2"));
  check((await ev(`player.contains(${stack})`)) === true, "전체 화면(안에): 전체 화면 요소 안에 넣는다");
  await ev(`fs=null;document.dispatchEvent(new Event('fullscreenchange'))`);
  check((await ev(`${stack}.parentElement===document.body`)) === true, "전체 화면이 끝나면 페이지로 옮긴다");

  await start({ duration: 0 });
  await ev(`hide=true`);
  await send(entry("h1"));
  check((await cards()).length === 0 && !(await ev(`(store.cheeseNewsToastSeen.community||[]).includes('h1')`)), "숨은 탭은 띄우지도, 본 것으로 남기지도 않는다");
  await ev(`hide=false`);
  await send(entry("h1", 5));
  check((await cards()).length === 1, "돌아오면 그 사이 소식을 보여 준다");
  await send(entry("h2", 30));
  check((await cards()).length === 1, "돌아온 직후에는 설정한 시간보다 오래된 소식을 띄우지 않는다");

  await start({ vertical: "bottom", x: 0, duration: 0 });
  await send(entry("p1"));
  const box = await ev(`(()=>{const r=${stack}.getBoundingClientRect();return{left:r.left,bottom:innerHeight-r.bottom}})()`);
  check(box.left === 12 && box.bottom === 16, "왼쪽 아래 위치");
  await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:true,vertical:'top',x:50,enter:'none',exit:'none',duration:0}})`);
  await wait(30);
  const mid = await ev(`(()=>{const r=${stack}.getBoundingClientRect();return{center:r.left+r.width/2,top:r.top}})()`);
  check(Math.abs(mid.center - 600) < 2 && mid.top === 68, "슬라이더 값이 좌우 위치에 바로 반영된다");

  {
    // 배경이 브라우저 알림으로 이미 알린 라이브 시작은 토스트에서 뺀다(background.js).
    const item = (id) => `{notificationId:${id},notificationType:'GLIVE_LIVE_OPEN',customTitle:'방송 ${id}',content:'시작',landingPcUrl:'/live/x',createdDate:new Date().toISOString().replace('Z','+00'),read:false}`;
    await start({ duration: 0, max: 5 });
    await wait(60);
    await ev(`store.cheeseLiveStartNotifyShown=['201'];inbox.items=[${item(202)},${item(201)}]`);
    await ev(`listeners.forEach(l=>l({cheeseNewsToast:{newValue:{...store.cheeseNewsToast}}},'local'))`);
    await wait(60);
    check((await cards()).join() === "방송 202", "브라우저 알림으로 알린 방송은 토스트로 다시 띄우지 않는다");
    check((await ev(`store.cheeseNewsToastSeen.inbox`)).includes("201"), "브라우저 알림으로 알린 방송도 본 것으로 남긴다");
    await ev(`delete store.cheeseLiveStartNotifyShown;inbox.items=[]`);
  }
  {
    // 수신함: 기준선 → 새 알림. 안 읽은 수는 믿지 않는다(실측: 새 알림이 와도 44 그대로).
    const ni = (id, read = false) => `{notificationId:${id},notificationType:'GLIVE_LIVE_OPEN',customTitle:'방송 ${id}',content:'시작',landingPcUrl:'/live/x',createdDate:new Date().toISOString().replace('Z','+00'),read:${read}}`;
    const poll = () => ev(`listeners.forEach(l=>l({cheeseNewsToast:{newValue:{...store.cheeseNewsToast}}},'local'))`).then(() => wait(60));
    await start({ duration: 0, max: 5 });
    await wait(60); // 시작할 때 한 번 확인한다
    check(Array.isArray(await ev(`store.cheeseNewsToastSeen.inbox`)) && (await cards()).length === 0, "안 읽은 알림이 없어도 기준선을 잡는다");
    await ev(`inbox.unread=1;inbox.items=[${ni(100)},${ni(99, true)}];calls.length=0`);
    await poll();
    check((await cards()).join() === "방송 100", "기준선 뒤 첫 알림을 놓치지 않고, 읽은 알림은 뺀다");
    await ev(`calls.length=0`);
    await poll();
    check((await cards()).length === 1, "새 알림이 없으면 카드를 더하지 않는다");
    check((await ev(`calls.filter(u=>u.includes('/notification')).length>0&&calls.filter(u=>u.includes('/notification')).every(u=>u.includes('limit=20'))`)) && !(await ev(`calls.some(u=>u.includes('/read'))`)), "목록만 받고 읽음 처리 주소를 부르지 않는다");
    await ev(`inbox.items=[${ni(101)},${ni(100)}]`);
    await poll();
    check((await cards()).length === 2, "안 읽은 수가 그대로여도 보고 있는 탭에 새 알림을 띄운다");
    await ev(`inbox.listCode=401;inbox.items=[${ni(103)},${ni(101)},${ni(100)}]`);
    await poll();
    check((await cards()).length === 2, "로그인이 풀려 목록을 못 받으면 띄우지 않는다");
    await ev(`inbox.listCode=200;inbox.items=[${ni(101)},${ni(100)}]`);
    await ev(`hide=true;inbox.unread=3;inbox.items=[${ni(102)},${ni(101)},${ni(100)}];calls.length=0`);
    await poll();
    check((await ev(`calls.length`)) === 0, "숨은 탭에서는 확인하지 않는다(드롭스 포함)");
    await ev(`hide=false;window.dispatchEvent(new Event('focus'))`);
    await wait(60);
    const backCards = (await cards()).length;
    assert.ok(backCards === 2 || backCards === 3, `돌아옴 카드 ${backCards}`);
  }
  {
    await start({ duration: 0, live: false, video: false, gift: false, post: false, dropsWon: false, dropsLost: false });
    await ev(`calls.length=0;inbox.unread=5`);
    await ev(`listeners.forEach(l=>l({cheeseNewsToast:{newValue:{...store.cheeseNewsToast}}},'local'))`);
    await wait(40);
    check((await ev(`calls.length`)) === 0, "수신함 종류와 드롭스를 모두 끄면 요청하지 않는다");
  }
  {
    // 드롭스: 들어올 때 기준선 → 새 획득·미당첨. 받는 간격은 도전 중이면 5분, 아니면 1시간(들어올 때는 10분).
    const kst = `new Date(Date.now()+9*3600e3).toISOString().slice(0,19).replace('T',' ')`;
    const enter = () => ev(`listeners.forEach(l=>l({cheeseNewsToast:{newValue:{...store.cheeseNewsToast}}},'local'))`).then(() => wait(80));
    const dropCalls = () => ev(`calls.filter(u=>u.includes('/drops/'))`);
    await start({ duration: 0, max: 5, live: false, video: false, gift: false, post: false, dropsWon: false });
    await ev(`drops.claims=[{rewardNo:1,title:'옛 보상',categoryValue:'게임',conditionForMinutes:60,createdDate:'2026-01-01 00:00:00'}]`);
    await wait(80);
    const first = await dropCalls();
    check(first.length === 1 && /\/drops\/rewards\/challenges$/.test(first[0]), `페이지에 들어오면 드롭스 도전 중 목록만 받는다(획득 목록은 받지 않음) ${JSON.stringify(first)}`);
    check(Array.isArray(await ev(`store.cheeseNewsToastSeen.drops`)) && (await cards()).length === 0, "처음에는 기준선만 잡고 띄우지 않는다");
    await ev(`calls.length=0`);
    await enter();
    check((await dropCalls()).length === 0, "방금 받았으면 다시 받지 않는다(탭끼리 나눠 쓰는 마지막 확인)");
    await ev(`window.tab2=CheeseNewsToast.create({storage:fakeStorage,fetchJson:fakeFetch})`);
    await wait(80);
    check((await dropCalls()).length === 0, "다른 탭이 열려도 같은 시각을 보고 다시 받지 않는다");
    await ev(`drops.claims=[{rewardNo:2,title:'새 보상',categoryValue:'게임',conditionForMinutes:60,createdDate:${kst}},...drops.claims];
      drops.challenges=[{rewardNo:3,title:'추첨 보상',categoryValue:'게임',rewardType:'CODE_LOTTERY',challengeStatus:'NOT_WON',campaign:{state:'TERMINATED'}}];
      store.cheeseNewsToastDropsCheck={at:Date.now()-11*60000,active:false};calls.length=0`);
    await enter();
    const got = await ev(`[...document.querySelectorAll('.cheese-news-toast-card')].map(c=>c.querySelector('.cheese-news-toast-meta span').textContent+':'+c.querySelector('strong').textContent)`);
    // 같은 문서에 두 탭(nt·tab2)이 각자 같은 카드를 그린다. 받기는 한 탭만 한다.
    check([...new Set(got)].sort().join() === "드롭스 미당첨:추첨 보상", `10분이 지나 들어오면 다시 받아 새 미당첨을 띄운다(획득은 수신함 알림으로) (${got})`);
    check((await dropCalls()).length === 1, "두 탭이 함께 들어와도 한 번만 받는다");
    check((await ev(`store.cheeseNewsToastDropsCheck.active`)) === false, "도전 중인 드롭스가 없으면 긴 간격으로 둔다");
    await ev(`store.cheeseNewsToastDropsCheck={at:Date.now()-6*60000,active:false};calls.length=0`);
    await enter();
    check((await dropCalls()).length === 0, "도전 중이 아니면 6분 전에 받은 것은 다시 받지 않는다");
    await ev(`drops.challenges=[{rewardNo:4,title:'진행',challengeStatus:'IN_PROGRESS',campaign:{state:'RUNNING'}}];store.cheeseNewsToastDropsCheck={at:Date.now()-6*60000,active:true};calls.length=0`);
    await enter();
    check((await dropCalls()).length === 0, "도전 중이어도 드롭스 방송을 보고 있지 않으면 6분 전에 받은 것은 다시 받지 않는다");
    await ev(`store.cheeseNewsToastDropsCheck={at:Date.now()-31*60000,active:true};calls.length=0`);
    await enter();
    check((await dropCalls()).length === 1 && (await ev(`store.cheeseNewsToastDropsCheck.active`)) === true, "도전 중이면 30분이 지나면 다시 받고 그 간격을 이어 간다");
    check(!(await ev(`calls.some(u=>u.endsWith('/live-detail'))`)), "라이브 화면이 아니면 방송 정보를 받지 않는다");
    const CH = "0123456789abcdef0123456789abcdef";
    await ev(`fakePath='/live/${CH}';liveDetail={code:200,content:{status:'OPEN',dropsCampaignNo:1989}};store.cheeseNewsToastDropsCheck={at:Date.now()-6*60000,active:false};calls.length=0`);
    await enter();
    check((await dropCalls()).length === 1, "드롭스 방송을 보는 중이면 5분이 지나면 다시 받는다");
    check((await ev(`calls.filter(u=>u.endsWith('/${CH}/live-detail')).length`)) === 1, "방송 정보는 이 방송에 대해 한 번만 받는다");
    await ev(`store.cheeseNewsToastDropsCheck={at:Date.now()-4*60000,active:false};calls.length=0`);
    await enter();
    check((await ev(`calls.length`)) === 0, "드롭스 방송이어도 5분 전에는 다시 받지 않고 방송 정보도 다시 받지 않는다");
    const CH2 = "fedcba9876543210fedcba9876543210";
    await ev(`fakePath='/live/${CH2}';liveDetail={code:200,content:{status:'OPEN',dropsCampaignNo:null}};store.cheeseNewsToastDropsCheck={at:Date.now()-6*60000,active:false};calls.length=0`);
    await enter();
    check((await ev(`calls.filter(u=>u.endsWith('/${CH2}/live-detail')).length`)) === 1 && (await dropCalls()).length === 0, "드롭스가 없는 방송으로 옮기면 방송 정보를 새로 받고 긴 간격으로 돌아간다");
    await ev(`fakePath='/'`);
    check(!(await ev(`calls.some(u=>u.includes('coupon-code')||u.endsWith('/claim'))`)), "쿠폰 코드·신청 주소는 부르지 않는다");
    await ev(`drops.code=401;store.cheeseNewsToastDropsCheck={at:0,active:false};drops.claims=[{rewardNo:9,title:'로그아웃',createdDate:${kst}}]`);
    const before = (await cards()).length;
    await enter();
    check((await cards()).length === before, "로그인이 풀려 목록을 못 받으면 띄우지 않는다");
    await ev(`drops.code=200;store.cheeseNewsToast={...store.cheeseNewsToast,dropsLost:false};store.cheeseNewsToastDropsCheck={at:0,active:false};calls.length=0`);
    await enter();
    check((await dropCalls()).length === 0, "드롭스 미당첨 알림을 끄면 드롭스 목록을 받지 않는다");
  }
  {
    // 같은 커뮤니티 글은 치지직 알림과 치즈 플래터 커뮤니티 소식 중 먼저 온 하나만. 드롭스 획득은 수신함 알림으로 뜬다.
    const CH = "0123456789abcdef0123456789abcdef";
    const postUrl = (n) => `https://chzzk.naver.com/${CH}/community/detail/${n}`;
    const noti = (id, type, url, title) => `{notificationId:${id},notificationType:'${type}',customTitle:'${title}',content:'내용',landingPcUrl:'${url}',createdDate:new Date().toISOString().replace('Z','+00'),read:false}`;
    const poll = () => ev(`listeners.forEach(l=>l({cheeseNewsToast:{newValue:{...store.cheeseNewsToast}}},'local'))`).then(() => wait(80));
    await start({ duration: 0, max: 10, live: false, video: false, gift: false, dropsLost: false });
    await poll(); // 수신함 기준선
    await send(entry("c1", 0, { title: "치즈 플래터 글", url: postUrl(1) }));
    await ev(`inbox.items=[${noti(301, "CHZZK_FOLLOWING_CHANNEL_POST_CREATED", postUrl(1), "가나다님의 새 글")},${noti(302, "CHZZK_FOLLOWING_CHANNEL_POST_CREATED", postUrl(2), "라마바님의 새 글")},${noti(303, "CHZZK_DROPS_REWARD", "/profile#drops", "드롭스 획득! 테스트 게임")}]`);
    await poll();
    let got = await cards();
    check(got.includes("치즈 플래터 글") && !got.includes("가나다님의 새 글"), `치즈 플래터 커뮤니티 소식으로 먼저 뜬 글은 치지직 알림으로 다시 띄우지 않는다 (${got})`);
    check(got.includes("라마바님의 새 글"), "다른 글은 치지직 알림 커뮤니티 새 글로 뜬다");
    check(got.includes("드롭스 획득! 테스트 게임"), "드롭스 획득은 치지직 수신함 알림으로 뜬다");
    check(!(await ev(`calls.some(u=>u.includes('/drops/'))`)), "드롭스 미당첨을 끄면 드롭스 목록은 받지 않는다(획득은 수신함으로 충분)");
    await send(entry("c2", 0, { title: "같은 글(치즈 플래터)", url: postUrl(2) }));
    got = await cards();
    check(!got.includes("같은 글(치즈 플래터)"), "반대로 치지직 알림으로 먼저 뜬 글은 치즈 플래터 커뮤니티 소식으로 다시 띄우지 않는다");
    await send(entry("c3", 0, { title: "새 글(치즈 플래터)", url: postUrl(3) }));
    check((await cards()).includes("새 글(치즈 플래터)"), "처음 보는 글은 그대로 띄운다");
  }
  {
    // 멀티뷰 시청 화면은 body 를 통째로 바꿔 세운다. 떠 있던 카드가 새 body 로 따라와야 한다.
    await start({ duration: 0 });
    await send(entry("mv1"));
    check((await cards()).includes("제목 mv1"), "카드가 뜬다");
    await ev(`(()=>{const b=document.createElement('body');document.documentElement.replaceChild(b,document.body);})()`);
    await wait(60);
    const moved = await ev(`(()=>{const s=document.querySelector('.cheese-news-toast-stack');return !!s&&s.parentElement===document.body&&s.querySelectorAll('.cheese-news-toast-card').length})()`);
    check(moved === 1, `body 가 바뀌어도(멀티뷰 시청 화면) 떠 있던 카드가 새 body 로 옮겨 남는다 (${moved})`);
  }
  await start({ vertical: "top", x: 50, duration: 0 });
  await ev(`fakeStorage.local.set({cheeseNewsToastTest:Date.now()})`);
  await wait(30);
  check((await cards()).length >= 1, "토스트 알림 테스트 신호로 테스트 알림을 띄운다");
  await ev(`fakeStorage.local.set({cheeseNewsToast:{enabled:false,enter:'none',exit:'none'}})`);
  await wait(320);
  check((await cards()).length === 0, "끄면 떠 있던 토스트도 지운다");

  console.log(`\n전부 통과 (${passed}개)`);
  await call("Target.closeTarget", { targetId });
  cleanup();
  process.exit(0);
})().catch((e) => { console.error(e); cleanup(); process.exit(1); });

// settings.html 은 settingsBoot.js 하나를 싣고, 나머지 스크립트는 그 SCRIPTS 순서대로 싣는다.
function settingsPageScripts(read) {
  if (!/<script src="src\/settingsBoot\.js"><\/script>/.test(read("settings.html"))) return [];
  const list = /const SCRIPTS = \[([\s\S]*?)\];/.exec(read("src/settingsBoot.js"));
  return list ? [...list[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
}
