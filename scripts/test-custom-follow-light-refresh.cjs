// 전용 팔로잉 목록: 주기 갱신은 라이브 목록만 받고, 새로고침·새 탭은 저장해 둔 목록부터 그리며,
// 첫 요청과 주기 요청은 페이지 본문 요청이 끝난 뒤로 미룬다.
//
// 갱신마다 전체 팔로잉(약 200KB)과 라이브 목록(약 60KB)을 함께 받았다(치지직 API 는 압축하지 않는다). 5초 주기면
// 느린 회선에서 시간의 3할 가까이를 이 요청이 차지해 채널 페이지 동영상 목록이 늦게 떴다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const content = fs.readFileSync(path.join(__dirname, "..", "src/content.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "src/content.css"), "utf8");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const fnSrc = (name) => {
  const found = content.match(new RegExp(`\\n  (?:async )?function ${name}\\(`));
  assert.ok(found, name);
  return content.slice(found.index, content.indexOf("\n  }\n", found.index) + 4);
};
const constSrc = (name) => {
  const found = content.match(new RegExp(`\\n  const ${name} = [^;]+;`));
  assert.ok(found, name);
  return found[0];
};

const ctx = vm.createContext({ Date, Set, Map, Promise, console, JSON, Number, String, Array, Math, setTimeout, clearTimeout });
vm.runInContext(`
  ${constSrc("CUSTOM_FOLLOW_FULL_REFRESH_MS")}
  ${constSrc("CUSTOM_FOLLOW_OPENDATE_TTL_MS")}
  ${constSrc("CUSTOM_FOLLOW_TAG_TTL_MS")}
  ${constSrc("CUSTOM_FOLLOW_SNAPSHOT_KEY")}
  ${constSrc("CUSTOM_FOLLOW_SNAPSHOT_MAX_AGE_MS")}
  ${constSrc("PAGE_SETTLE_QUIET_MS")}
  ${constSrc("PAGE_SETTLE_AFTER_NAV_MS")}
  const CheeseVerifiedMark = { fields: () => ({}) };
  const parseCleanupDateStr = () => NaN;
  const normalizeCustomFollowTags = (t) => (Array.isArray(t) ? t : []);
  const getCachedCustomFollowTags = () => null;
  const mapSetCapped = (m, k, v) => m.set(k, v);
  let customFollowSubscribedIds = new Set();
  const customFollowOpenDateCache = new Map();
  const customFollowTagCache = new Map();
  let customFollowAllList = null;
  let customFollowKnownIds = new Set();
  let customFollowLiveOnlyIds = new Set();
  let customFollowFullRefreshAt = 0;
  let customFollowLoading = false;
  let customFollowItems = [];
  let customFollowDataReady = false;
  let customFollowRetryTimer = 0;
  let customFollowInitialState = "idle";
  let customFollowRefreshSec = 5;
  let customFollowSort = "popular";
  const featureFlags = { sbFollowGroupEnabled: false, sbFollowGroupTags: false };
  let headerFollowLiveItems = [];
  let headerFollowLiveInfoFetchedAt = 0;
  let account = "a".repeat(32);
  const currentClipVaultAccountId = () => account;
  let stored = {};
  const store = { get: async (k) => ({ [k]: stored[k] }), set: async (o) => { Object.assign(stored, o); } };
  const customFollowSessionStorage = () => store;
  const T = this;
  T.calls = { live: 0, all: 0, commits: [], saves: [], enrich: 0, refresh: [] };
  T.nextLive = [];
  T.nextAll = [];
  T.liveFails = false;
  const canRefreshCustomFollowList = () => true;
  const refreshHeaderFollowLiveInfo = async () => { T.calls.live += 1; if (T.liveFails) return; headerFollowLiveItems = T.nextLive; headerFollowLiveInfoFetchedAt = Date.now() + T.calls.live; };
  const refreshCustomFollowSubscriptions = async () => {};
  const fetchAllFollowings = async ({ onFirstPage }) => { T.calls.all += 1; onFirstPage?.(T.nextAll); return T.nextAll; };
  const commitCustomFollowItems = (items) => { customFollowDataReady = true; customFollowItems = items; T.calls.commits.push(items.map((it) => it.channelId + (it.live ? ":live" : "") + (it.openDate ? "@" + it.openDate : ""))); return true; };
  const enrichCustomFollowLiveMetadata = async () => { T.calls.enrich += 1; };
  const scheduleCustomFollowSnapshotSave = (o) => { T.calls.saves.push(o?.immediate === true); };
  const scheduleCustomFollowRetry = () => {};
  const waitForPageSettle = async () => {};
  ${fnSrc("mergeCustomFollowItems")}
  ${fnSrc("rememberCustomFollowFullList")}
  ${fnSrc("applyCachedCustomFollowOpenDates")}
  ${fnSrc("finishCustomFollowRefresh")}
  ${fnSrc("refreshCustomFollowLiveOnly")}
  ${fnSrc("refreshCustomFollowList")}
  ${fnSrc("readCustomFollowSnapshot")}
  ${fnSrc("normalizeFetchedFollowingsSnapshot")}
  ${fnSrc("restoreCustomFollowSnapshot")}
  T.merge = mergeCustomFollowItems;
  T.refresh = refreshCustomFollowList;
  T.read = readCustomFollowSnapshot;
  T.restore = restoreCustomFollowSnapshot;
  T.state = () => ({ allList: customFollowAllList, fullAt: customFollowFullRefreshAt, items: customFollowItems, liveOnly: [...customFollowLiveOnlyIds], known: [...customFollowKnownIds], odCache: customFollowOpenDateCache });
  T.set = (o) => {
    if ("fullAt" in o) customFollowFullRefreshAt = o.fullAt;
    if ("account" in o) account = o.account;
    if ("stored" in o) stored = o.stored;
    if ("sort" in o) customFollowSort = o.sort;
  };
`, ctx);

const id = (n) => String(n).repeat(32).slice(0, 32);
const A = id(1), B = id(2), C = id(3), D = id(4);
const ch = (channelId, openLive = false) => ({ channelId, name: "채널" + channelId[0], imageUrl: "", achievementBadgeUrls: [], followDate: null, openLive });
const live = (channelId) => ({ channelId, channelName: "채널" + channelId[0], channelImageUrl: "", achievementBadgeUrls: [], category: "talk", title: "방송", count: "1", countRaw: 1, openDate: null, party: null, tags: [], tagsKnown: false });

(async () => {
  // ── 합치기: 예전 전체 목록의 openLive 는 믿지 않는다 ──
  const stale = [ch(A, true), ch(B, false), ch(C, true)];
  const byId = (items) => Object.fromEntries(items.map((it) => [it.channelId, it.live]));
  check(byId(ctx.merge(stale, [live(B)]))[A] === true, "새로 받은 전체 목록이면 openLive 를 그대로 쓴다");
  const fromList = byId(ctx.merge(stale, [live(B)], { liveFromList: true, liveOnlyIds: new Set([C]) }));
  check(fromList[A] === false && fromList[B] === true, "예전 전체 목록이면 라이브 여부는 방금 받은 라이브 목록으로만 정한다(끝난 방송이 남지 않게)");
  check(fromList[C] === true, "전체 목록에서 openLive 인데 라이브 목록에 없던 채널은 라이브로 둔다(가끔 받는 전체 목록과 번갈아 깜빡이지 않게)");

  // ── 처음: 전체 목록을 받는다 ──
  ctx.nextAll = [ch(A, true), ch(B), ch(C)];
  ctx.nextLive = [live(A)];
  await ctx.refresh({ full: false });
  check(ctx.calls.all === 1 && ctx.calls.live === 1, "전체 목록이 없으면 주기 갱신이어도 전체를 받는다");
  check(ctx.calls.saves.at(-1) === true, "전체를 받으면 바로 저장한다");

  // ── 주기 갱신: 라이브 목록만 ──
  ctx.nextLive = [live(B)];
  await ctx.refresh({ full: false });
  check(ctx.calls.all === 1 && ctx.calls.live === 2, "주기 갱신은 라이브 목록만 받는다(전체 약 200KB 는 건너뜀)");
  check(JSON.stringify(ctx.calls.commits.at(-1)) === JSON.stringify([A, B + ":live", C]), "오프라인 → 라이브(B), 라이브 → 오프라인(A)이 주기 갱신에서 바로 반영된다");
  check(ctx.calls.saves.at(-1) === false, "주기 갱신은 몰아서 저장한다(15초에 한 번)");

  // ── 라이브 목록을 못 받으면 그대로 ──
  const commitsBefore = ctx.calls.commits.length;
  ctx.liveFails = true;
  await ctx.refresh({ full: false });
  ctx.liveFails = false;
  check(ctx.calls.commits.length === commitsBefore && ctx.calls.all === 1, "라이브 목록을 못 받으면 이전 목록을 두고 전체도 받지 않는다");

  // ── 처음 보는 채널이 방송 중 → 새 팔로우 → 전체 ──
  ctx.nextAll = [ch(A), ch(B), ch(C), ch(D, true)];
  ctx.nextLive = [live(B), live(D)];
  await ctx.refresh({ full: false });
  check(ctx.calls.all === 2, "처음 보는 채널이 방송 중이면(그사이 새 팔로우) 전체 목록을 다시 받는다");
  ctx.nextLive = [live(D)];
  await ctx.refresh({ full: false });
  check(ctx.calls.all === 2, "다시 받은 뒤에는 같은 채널로 또 받지 않는다");

  // ── 10분이 지나면 전체 ──
  ctx.set({ fullAt: Date.now() - 10 * 60 * 1000 - 1 });
  await ctx.refresh({ full: false });
  check(ctx.calls.all === 3, "전체 목록을 받은 지 10분이 지나면 주기 갱신에서 다시 받는다(언팔로우·오프라인 정보)");
  await ctx.refresh();
  check(ctx.calls.all === 4, "새로고침 버튼·그룹 창 같은 직접 호출은 늘 전체를 받는다");

  // ── 시작 시각 캐시를 바로 입힌다 ──
  ctx.set({ sort: "recent" });
  ctx.state().odCache.set(D, { at: Date.now(), openDate: 123 });
  await ctx.refresh({ full: false });
  check(ctx.calls.commits.at(-2).includes(D + ":live@123"), "첫 확정부터 받아 둔 시작 시각을 입혀 방송 시작순이 흐트러지지 않는다");
  check(ctx.calls.enrich >= 1, "방송 시작순이면 보강을 거친다(받아 둔 채널은 요청하지 않음)");

  // ── 저장해 둔 목록 읽기 ──
  const acc = "a".repeat(32);
  const snap = { v: 1, account: acc, fullAt: Date.now() - 1000, liveAt: Date.now() - 2000, all: [ch(A), ch(B), ch(C)], live: [live(C)], liveOnly: [], od: [[C, Date.now(), 456]], tags: [] };
  ctx.set({ stored: { cheeseCustomFollowSnapshot: snap } });
  check((await ctx.read())?.account === acc, "같은 계정·10분 안이면 저장해 둔 목록을 쓴다");
  ctx.set({ account: "b".repeat(32) });
  check((await ctx.read()) === null, "다른 계정이면 쓰지 않는다(다른 사람 팔로잉이 보이지 않게)");
  ctx.set({ account: "" });
  check((await ctx.read()) === null, "로그인 계정을 모르면 쓰지 않는다");
  ctx.set({ account: acc, stored: { cheeseCustomFollowSnapshot: { ...snap, liveAt: Date.now() - 11 * 60 * 1000 } } });
  check((await ctx.read()) === null, "라이브 상태가 10분보다 오래됐으면 쓰지 않는다");
  ctx.set({ stored: { cheeseCustomFollowSnapshot: { ...snap, v: 2 } } });
  check((await ctx.read()) === null, "모양이 다르면 쓰지 않는다");

  ctx.restore({ ...snap, all: [...snap.all, { channelId: "bad" }, ch(A)] });
  const restored = ctx.state();
  check(restored.items.length === 3 && restored.items.find((it) => it.channelId === C).live === true, "저장해 둔 목록을 그대로 그린다(잘못된·겹친 채널은 뺀다)");
  check(restored.items.find((it) => it.channelId === C).openDate === 456 || restored.odCache.get(C)?.openDate, "저장해 둔 시작 시각도 되살린다");
  check(restored.fullAt === snap.fullAt, "전체 목록을 받은 시각도 되살려 10분 규칙이 이어진다");

  // ── 첫 로드 흐름(정적) ──
  const initial = fnSrc("startCustomFollowInitialLoad");
  check(/readCustomFollowSnapshot\(\)[\s\S]*restoreCustomFollowSnapshot\(snapshot\)[\s\S]*await waitForPageSettle\(\)/.test(initial), "첫 로드: 저장해 둔 목록을 먼저 그리고 본문 요청이 끝나길 기다린다");
  check(/Date\.now\(\) - snapshot\.liveAt < sec \* 1000/.test(initial) && /refreshCustomFollowList\(\{ full: !customFollowAllList \}\)/.test(initial), "저장해 둔 라이브 상태가 갱신 주기보다 새것이면 첫 요청은 주기에 맡긴다");
  const ensure = fnSrc("ensureCustomFollowList");
  check(/customFollowInitialState === "idle"\) \{\s*void startCustomFollowInitialLoad\(\);/.test(ensure), "목록을 처음 그릴 때 첫 로드 흐름을 탄다");
  const timer = fnSrc("startCustomFollowRefreshTimer");
  check(/await waitForPageSettle\(\);[\s\S]*refreshCustomFollowList\(\{ full: false \}\)/.test(timer), "주기 갱신은 본문 요청 뒤에 라이브 목록만 받는다");
  check(/generation !== customFollowRefreshGeneration/.test(timer) && /customFollowRefreshGeneration \+= 1/.test(fnSrc("stopCustomFollowRefreshTimer")), "타이머를 다시 켜도 갱신 고리가 겹치지 않는다");
  check(/saveCustomFollowSnapshot/.test(content) && /cheeseCustomFollowSnapshot/.test(content) && !/cheeseCustomFollowSnapshot/.test(fs.readFileSync(path.join(__dirname, "..", "src/settings.js"), "utf8")), "저장해 둔 목록은 보는 동안의 상태라 설정 내보내기·백업에 넣지 않는다");

  // ── 본문 요청 뒤로 미루기 ──
  const settle = vm.createContext({});
  vm.runInContext(`
    ${constSrc("PAGE_SETTLE_QUIET_MS")}
    ${constSrc("PAGE_SETTLE_AFTER_NAV_MS")}
    let pageApiLastDoneAt = 0, pageNavAt = 0;
    const location = { href: "https://chzzk.naver.com/x" };
    let pageSettleHref = location.href;
    const document = { readyState: "complete" };
    ${fnSrc("isPageSettled")}
    this.at = (o) => { if ("api" in o) pageApiLastDoneAt = o.api; if ("nav" in o) pageNavAt = o.nav; if ("href" in o) location.href = o.href; if ("ready" in o) document.readyState = o.ready; };
    this.settled = isPageSettled;
  `, settle);
  settle.at({ api: 9800, nav: 0 });
  check(settle.settled(10000) === false, "치지직 API 응답이 막 끝났으면(0.7초 안) 기다린다");
  check(settle.settled(10600) === true, "0.7초 동안 조용하면 보낸다");
  settle.at({ ready: "interactive" });
  check(settle.settled(20000) === false, "문서를 다 받기 전에는 보내지 않는다");
  settle.at({ ready: "complete", nav: 30000, api: 100 });
  check(settle.settled(30900) === false, "페이지를 옮긴 뒤 응답이 아직 하나도 안 왔으면 기다린다");
  settle.at({ api: 31000 });
  check(settle.settled(31800) === true, "옮긴 뒤 응답이 오고 조용해지면 보낸다");
  settle.at({ href: "https://chzzk.naver.com/y" });
  check(settle.settled(50000) === false && settle.settled(52100) === true, "Navigation API 가 없어도 주소가 바뀐 것을 보고 기다린다");
  check(/api\\\.chzzk\\\.naver\\\.com\\\/\(\?!polling\\\/\)/.test(fnSrc("watchPageApiRequests")), "계속 오는 실시간 상태(polling)는 세지 않는다");
  check(/PAGE_SETTLE_MAX_MS/.test(fnSrc("waitForPageSettle")), "아무리 늦어도 5초 뒤에는 보낸다");

  // ── 스켈레톤 ──
  const render = fnSrc("renderCustomFollowList");
  check(/cheese-cf-skeleton/.test(render) && !/팔로잉 목록 불러오는 중…/.test(render), "첫 로드 동안 글자 대신 채널 줄 스켈레톤을 둔다");
  check(/#sidebar:not\(\[class\*="_is_expanded_"\]\) #cheese-custom-follow \.cheese-cf-skeleton-lines \{\s*display: none;/.test(css), "접힌 사이드바에서는 프로필 자리만 보인다");

  console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
