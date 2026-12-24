// 기본 팔로잉 목록 + 자동 펼침 + 팔로우 갱신 주기에서 생기던 깜빡임.
//
// 증상(실측 2026-12-21, 팔로우 283개):
//   - 30초마다 우리 갱신이 '새로고침'을 누르면 목록이 283 → 55 로 줄고, 자동 펼침이 '더보기'를
//     250ms 간격으로 5번 눌러 약 1.3초 동안 늘어난다. 항목은 클릭 뒤 20~35ms 안에 늘어난다.
//   - 줄어든 동안 사이드바가 짧아져 스크롤이 위로 튄다.
//   - 넓은 화면(T)에서 돌아오면 치지직이 첫 펼침 직후 55 → 5 로 되돌려, 무진전 대기로 1.7초 멈췄다.
//   - 새 #sidebar 에 숨긴 구역이 30ms 디바운스 동안 표식 없이 보였다.
//   - 넓은 화면(T)에서 돌아온 뒤 치지직이 목록을 3~10번 다시 받아 283 → 5·55 로 되돌렸다(실측 2026-12-22·25).
//
// ⚠ 옵저버 순서·타이밍이 핵심이라 실제 브라우저에서, 원본 함수를 그대로 올려 잰다.
const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync, readFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const http = require("node:http");

const SRC = readFileSync(join(__dirname, "..", "src", "content.js"), "utf8");

function sliceFn(name) {
  const at = SRC.indexOf(`  function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  const end = SRC.indexOf("\n  }\n", at);
  if (end < at) throw Error(`함수 끝을 찾지 못했다: ${name}`);
  return SRC.slice(at, end + 4);
}

const FNS = [
  "getSidebarNavLabel",
  "findSidebarFollowNav",
  "getNativeFollowList",
  "applyFollowOfflineFromMutations",
  "applySidebarSections",
  "shouldExpandFollow",
  "findFollowMoreButton",
  "findFollowCollapseButton",
  "setFollowAutoExpandVisualState",
  "syncFollowAutoExpandVisualState",
  "stopFollowAutoExpand",
  "followPathKey",
  "rememberFollowListFull",
  "findSidebarScroller",
  "onSidebarScrollCapture",
  "holdFollowListDuringExpand",
  "releaseFollowListHold",
  "startFollowFirstLoadWatch",
  "stopFollowFirstLoadWatch",
  "followListRequestKind",
  "isFollowFirstLoadPending",
  "waitFollowFirstLoad",
  "finishFollowFirstLoadWait",
  "unwatchFollowGrowth",
  "watchFollowGrowth",
  "requestFollowCollapse",
  "countFollowItems",
  "driveFollowAutoExpand",
  "ensureFollowExpansion",
  "isCustomFollowOwnedSidebarNode",
  "isCustomFollowOwnedSidebarMutation",
  "collectAddedSidebarNavs",
  "ensureSidebarObserver",
  "isChannelProfileLink",
  "isCompactSquareProfileImage",
  "isChannelProfileThumbnail",
  "isChannelProfileRadiusExcluded",
  "elementsRoot",
  "markChannelProfileRadiusTargets",
  "markChannelLiveRingBefore",
];

const FIRST_LOAD_STATE = SRC.match(/^ {2}(?:const|let) (?:FOLLOW_FIRST_LOAD|followFirstLoad)\w* = [^;]*;/gm).join("\n");

const PAGE = `(()=>{
  const FOLLOW_AUTO_EXPANDING_CLASS = "cheese-follow-auto-expanding";
  const SIDEBAR_HIDE_ITEM_CLASS = "cheese-sb-hide";
  const SIDEBAR_POPCAT_FARM_ONLY_CLASS = "cheese-popcat-farm-only";
  const SIDEBAR_SERVICES_MV_ONLY_CLASS = "cheese-services-mv-only";
  const SIDEBAR_SECTION_NAV_SELECTOR = 'nav[class*="_section_"]';
  let sidebarMultiviewPosition = "services";
  const IS_TOP_FRAME = true;
  const CHANNEL_PROFILE_RADIUS_TARGET_CLASS = "cheese-channel-profile-radius-target";
  const CHANNEL_PROFILE_POPUP_TARGET_CLASS = "cheese-channel-profile-popup-target";
  const CHANNEL_PROFILE_UNCLIPPED_TARGET_CLASS = "cheese-channel-profile-unclipped-target";
  const CHANNEL_LIVE_RING_ATTR = "data-cheese-live-ring";
  const CHANNEL_PROFILE_RADIUS_EXCLUDED_SELECTOR = "aside#aside-chatting,[role='log']";
  const channelLiveProfileBackground = { enabled: true };
  const featureFlags = window.featureFlags = {
    sidebar: false, sbFollowAutoExpand: true, sbFollowCustom: false, sbFollow: false,
    sbFollowOffline: false, sbPopularCategory: true, sbCheezefarm: false,
    sbBroadcastSchedule: true, sbPartner: false, sbServices: true, sbMultiview: true, sbShortcuts: true,
  };
  let followExpandWanted = false, followAutoExpandTimer = 0, followAutoExpandTries = 0;
  let followAutoExpandPrevCount = -1, followAutoExpandNoProgress = 0, followCollapseAfterExpand = false;
  let followAutoExpandWatch = null, followListHold = null, followListFull = null, followListScroll = null;
  let followUserCollapsed = false;
  let sidebarObserver = null, sidebarObservedRoot = null, sidebarObserverTimer = 0, sidebarWasExpanded = false;
  ${FIRST_LOAD_STATE}
  const noop = () => {};
  const isSidebarExpanded = () => true;
  const isExtensionContextAlive = () => true;
  const applyFollowOffline = noop, applyFollowOfflineToItems = noop, applySidebarResize = noop,
    ensureHeaderFollowNav = noop, handleSidebarExpandTransition = noop, ensureFollowCollapseHeaderButton = noop,
    ensureCustomFollowList = noop, ensureCustomFollowCollapsedControls = noop, ensureSidebarMultiview = noop,
    applySidebarPush = noop, scheduleSidebarPushSettle = noop;
  ${FNS.map(sliceFn).join("\n")}

  // ── 가짜 치지직: 더보기는 delay 뒤 50개씩, 다 받으면 '접기', 새로고침은 55개로 줄인다.
  const mock = window.mock = { total: 283, loaded: 5, delay: 25, failMore: false, resetOnce: false, clicks: [], counts: [] };
  const style = document.createElement("style");
  style.textContent =
    "body{margin:0} aside#sidebar{position:fixed;left:0;top:0;width:240px;height:600px;overflow-y:auto}" +
    "li{height:30px;margin:0;list-style:none} ul{margin:0;padding:0} .cheese-sb-hide,nav.cheese-follow-first-load-wait{display:none}" +
    "._is_live_x{position:relative} ._is_live_x::before{content:'';position:absolute;inset:0;" +
    "background-image:linear-gradient(red,blue);-webkit-mask-image:radial-gradient(transparent 60%,#000 61%);mask-image:radial-gradient(transparent 60%,#000 61%)}";
  document.head.appendChild(style);

  function li(i) {
    const el = document.createElement("li");
    const live = i % 3 === 0;
    el.innerHTML = '<a href="/' + "a".repeat(32) + '"><div class="_profile_x' + (live ? " _is_live_x" : "") + '"><img width="26" height="26"></div>채널' + i + "</a>";
    return el;
  }
  function render(nav) {
    const ul = nav.querySelector("ul");
    while (ul.children.length > mock.loaded) ul.lastElementChild.remove();
    while (ul.children.length < mock.loaded) ul.appendChild(li(ul.children.length));
    nav.querySelector("button._more_button_x").setAttribute("aria-label", mock.loaded < mock.total ? "더보기" : "접기");
    mock.counts.push([performance.now(), mock.loaded]);
  }
  window.makeFollowNav = () => {
    const nav = document.createElement("nav");
    nav.className = "_section_x";
    nav.setAttribute("aria-label", "팔로우");
    nav.innerHTML = '<div class="_header_x"><h2 class="_title_x">팔로우</h2><button aria-label="새로고침"></button></div>' +
      '<ul class="_list_x"></ul><div class="_box_x"><button class="_more_button_x" aria-label="더보기"></button></div>';
    nav.querySelector("button._more_button_x").addEventListener("click", (e) => {
      const label = e.currentTarget.getAttribute("aria-label");
      mock.clicks.push([performance.now(), label, e.isTrusted, followAutoExpandTries]);
      if (label === "접기") { mock.loaded = 5; render(nav); return; }
      if (mock.failMore) return;
      setTimeout(() => {
        mock.loaded = Math.min(mock.total, mock.loaded + 50);
        render(nav);
        if ((mock.resetOnce || mock.resetAlways) && mock.loaded === 55) {
          mock.resetOnce = false;
          setTimeout(() => { mock.loaded = 5; render(nav); }, 10);
        }
      }, mock.delay);
    });
    render(nav);
    return nav;
  };
  window.makeSectionNav = (title, aria) => {
    const nav = document.createElement("nav");
    nav.className = "_section_y";
    if (aria) nav.setAttribute("aria-label", title);
    nav.innerHTML = '<div class="_header_y"><h2 class="_title_y">' + title + '</h2></div><ul><li>항목</li></ul>';
    return nav;
  };
  window.newSidebar = () => {
    document.getElementById("sidebar")?.remove();
    const aside = document.createElement("aside");
    aside.id = "sidebar";
    document.body.appendChild(aside);
    return aside;
  };
  window.refresh = () => { mock.loaded = 55; render(findSidebarFollowNav()); };
  window.api = {
    ensureSidebarObserver, ensureFollowExpansion, requestFollowCollapse, markChannelProfileRadiusTargets,
    rememberFollowListFull, followListRequestKind, isWaiting: () => Boolean(followFirstLoad?.nav),
    state: () => ({ timer: followAutoExpandTimer, tries: followAutoExpandTries, hold: Boolean(followListHold), full: followListFull }),
  };
  // ── 치지직 사이드바의 목록 상태(번들 index-BlQmBD2g.js, 2026-12-25 확인)를 그대로 옮긴 것 ──
  //   - 받기: followings/live → followings?size=505. 응답은 '받기를 만들 때의 줄 수·펼침 상태'로 되돌린다.
  //   - 펼침 상태가 바뀌면 받기를 새로 만들어 또 요청한다. 마운트 때는 effect 두 개가 겹쳐 두 벌 요청한다.
  //   - 응답이 바꾼 상태는 다음 작업에서 묶어 그리고, 클릭은 바로 그린다(React 18).
  window.mountChzzkSidebar = (runs = 2) => {
    const log = { live: 0, all: 0, to5: 0, frames: [], fullAt: 0, seenAt: 0 };
    const sb = newSidebar();
    let state = { all: 0, shown: 0, expanded: false };
    let made = state; // 받기를 만들 때의 상태
    let nav = null;
    const queue = [];
    let seq = 0;
    const get = (url) => new Promise((resolve) => {
      const x = new XMLHttpRequest();
      x.open("GET", url + "t=" + performance.now() + "-" + (seq += 1)); // 같은 주소면 HTTP 캐시 잠금으로 차례로 간다
      x.onloadend = () => resolve(Number(x.responseText));
      x.send();
    });
    const load = async () => {
      const { shown, expanded } = made;
      log.live += 1;
      await get("/service/v1/channels/followings/live?");
      log.all += 1;
      const all = await get("/service/v1/channels/followings?page=0&size=505&sortType=FOLLOW&");
      queue.push(() => ({ all, expanded: shown > 5, shown: Math.min(all, expanded ? shown : 5) }));
      const ch = new MessageChannel();
      ch.port1.onmessage = flush;
      ch.port2.postMessage(0);
    };
    const flush = () => {
      if (!queue.length || !sb.isConnected) return;
      const before = state;
      while (queue.length) state = queue.shift()(state);
      if (!nav) {
        nav = document.createElement("nav");
        nav.className = "_section_x";
        nav.setAttribute("aria-label", "팔로우");
        nav.innerHTML = '<div class="_header_x"><h2 class="_title_x">팔로우</h2></div><ul class="_list_x"></ul>' +
          '<div class="_box_x"><button class="_more_button_x"></button></div>';
        nav.querySelector("button").addEventListener("click", () => {
          queue.push((s) => s.shown < s.all
            ? { ...s, shown: Math.min(s.all, s.shown + 50), expanded: true }
            : { ...s, shown: 5, expanded: false });
          queueMicrotask(flush);
        });
        log.seenAt = performance.now();
      }
      const ul = nav.querySelector("ul");
      while (ul.children.length > state.shown) ul.lastElementChild.remove();
      while (ul.children.length < state.shown) ul.appendChild(li(ul.children.length));
      nav.querySelector("button").setAttribute("aria-label", state.shown < state.all ? "더보기" : "접기");
      if (!nav.isConnected) sb.append(nav);
      if (before.shown > 5 && state.shown === 5) log.to5 += 1;
      if (state.shown === state.all && !log.fullAt) log.fullAt = performance.now();
      if (state.expanded !== before.expanded) { made = state; load(); }
    };
    for (let i = 0; i < runs; i += 1) load();
    const tick = () => {
      if (!sb.isConnected) return;
      log.frames.push([nav?.querySelectorAll("li").length || 0, nav ? nav.getClientRects().length === 0 : false]);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    api.ensureSidebarObserver(); // 사이드바가 바뀐 순간 바로 옮겨 단다(scheduleInitFromMutations)
    return (window.chzzk = {
      report: () => ({
        live: log.live, all: log.all, to5: log.to5, end: state.shown,
        partial: log.frames.filter(([n, hidden]) => n > 0 && n < state.all && !hidden).length,
        hidden: log.frames.filter(([, hidden]) => hidden).length,
        wait: Math.round(log.fullAt - log.seenAt),
        left: document.querySelectorAll(".cheese-follow-first-load-wait").length,
        top: sb.scrollTop,
      }),
    });
  };
  // 스크롤 위치를 매 프레임 기록한다(가장 작게 내려간 값을 본다).
  window.trackScroll = () => {
    const out = { min: Infinity, samples: 0, stop: false };
    const tick = () => {
      const sb = document.getElementById("sidebar");
      if (sb) { out.min = Math.min(out.min, sb.scrollTop); out.samples += 1; }
      if (!out.stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return out;
  };
  window.until = (fn, ms = 3000) => new Promise((resolve) => {
    const t0 = performance.now();
    const loop = () => (fn() || performance.now() - t0 > ms ? resolve(performance.now() - t0) : setTimeout(loop, 5));
    loop();
  });
  return true;
})()`;

// 주소(pathname)를 쓰므로 data: 가 아닌 http 페이지에서 돈다.
// 팔로잉 목록 요청은 정한 시간 뒤에 답한다. allDelays 는 505 요청 차례대로 쓰고, 다 쓰면 60ms.
let allDelays = [];
const server = http.createServer((req, res) => {
  if (req.url.includes("/channels/followings")) {
    const ms = req.url.includes("/live") ? 30 : allDelays.shift() ?? 60;
    setTimeout(() => {
      res.writeHead(200, { "content-type": "text/plain", "cache-control": "no-store" });
      res.end("283");
    }, ms);
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end("<!doctype html><html><head></head><body></body></html>");
});
const dir = mkdtempSync(join(tmpdir(), "cheese-fae-"));
const b = spawn(
  process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`],
  { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] },
);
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

let failed = 0;
const ok = (c, l) => {
  console.log((c ? "  PASS " : "  FAIL ") + l);
  if (!c) failed += 1;
};
const cleanup = () => {
  try { b.kill(); } catch {}
  try { server.close(); } catch {}
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
};

(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const ev = async (e) => {
    const r = await call("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  await call("Page.enable", {}, sessionId);
  const fresh = async (extra = "") => {
    await call("Page.navigate", { url: `${base}/live/abc` }, sessionId);
    await ev(`new Promise((r) => document.readyState === "complete" ? r(true) : addEventListener("load", () => r(true)))`);
    await ev(PAGE);
    await ev(`(()=>{ const sb = newSidebar(); sb.appendChild(makeFollowNav()); ${extra} api.ensureSidebarObserver(); return true; })()`);
  };

  console.log("[처음 펼침] 항목이 늘면 250ms 를 기다리지 않고 다음 더보기를 누른다");
  {
    await fresh();
    const ms = await ev(`until(() => mock.loaded === 283 && !api.state().timer)`);
    const clicks = await ev(`mock.clicks.filter(c => !c[2]).length`);
    ok(clicks === 6, `더보기 6번으로 다 펼친다 (${clicks})`);
    ok(ms < 600, `5 → 283 이 짧게 끝난다 (${Math.round(ms)}ms, 예전 약 1,500ms)`);
    const gaps = await ev(`mock.clicks.slice(1).map((c, i) => c[0] - mock.clicks[i][0])`);
    ok(gaps.every((g) => g < 150), `클릭 사이가 로드 시간만큼만 (${gaps.map(Math.round).join(", ")}ms)`);
    ok(await ev(`api.state().full?.height === 283 * 30`), "다 펼친 높이를 기억한다");
  }

  console.log("\n[새로고침] 줄었다 다시 펼치는 동안 스크롤과 높이를 유지한다");
  {
    // 앞 시나리오 그대로 이어 간다(다 펼친 상태).
    await ev(`document.getElementById("sidebar").scrollTop = 4000; true`);
    await new Promise((r) => setTimeout(r, 100));
    await ev(`window.__track = trackScroll(); mock.clicks.length = 0; true`);
    await ev(`api.rememberFollowListFull(); refresh(); true`);
    const held = await ev(`document.querySelector("#sidebar ul").style.minHeight`);
    ok(held === `${283 * 30}px`, `줄어든 순간 높이를 붙잡는다 (${held})`);
    const ms = await ev(`until(() => mock.loaded === 283 && !api.state().timer)`);
    await new Promise((r) => setTimeout(r, 80));
    const track = await ev(`(__track.stop = true, { min: __track.min, samples: __track.samples })`);
    ok(track.min === 4000, `스크롤이 위로 튀지 않는다 (가장 낮은 값 ${track.min}, 프레임 ${track.samples})`);
    ok(ms < 400, `55 → 283 이 짧게 끝난다 (${Math.round(ms)}ms, 예전 약 1,300ms)`);
    ok(await ev(`document.querySelector("#sidebar ul").style.minHeight === ""`), "다 펼치면 붙잡은 높이를 놓는다");
    ok(await ev(`!api.state().hold`), "붙잡은 상태가 남지 않는다");
  }

  console.log("\n[모서리·링 표식] 새로 만든 줄에 그리기 전에 표식이 붙는다(init 을 기다리지 않음)");
  {
    // 예전: init(250ms + 유휴)에서만 붙어 새 줄이 2~3프레임 치지직 기본 모서리·링으로 그려졌다(실측 100~170ms).
    const seen = await ev(`(async () => {
      api.markChannelProfileRadiusTargets(document); // 이미 있던 줄은 init 이 붙여 둔 상태
      const ul = document.querySelector("#sidebar ul._list_x");
      let worst = 0, frames = 0;
      const stopAt = performance.now() + 600;
      // 우리 옵저버보다 나중에 만든 옵저버 = 같은 변화를 우리 다음에 본다(그리기 전 상태)
      const check = new MutationObserver(() => {
        const unmarked = [...ul.querySelectorAll('div[class*="_profile_"]')].filter(
          (p) => !p.classList.contains("cheese-channel-profile-radius-target") ||
            (p.matches('[class*="_is_live_"]') && p.getAttribute("data-cheese-live-ring") !== "before"),
        ).length;
        worst = Math.max(worst, unmarked);
        frames += 1;
      });
      check.observe(ul, { childList: true });
      refresh();
      await until(() => mock.loaded === 283 && !api.state().timer);
      check.disconnect();
      return { worst, frames };
    })()`);
    ok(seen.frames > 0 && seen.worst === 0, `표식 없는 프로필이 한 번도 보이지 않는다 (최대 ${seen.worst}, 변화 ${seen.frames}번)`);
    const ring = await ev(`document.querySelector("#sidebar ._is_live_x").getAttribute("data-cheese-live-ring")`);
    ok(ring === "before", `::before 링을 링으로 잰다 (${ring})`);
  }

  console.log("\n[되돌림] 치지직이 펼치는 도중 55 → 5 로 되돌려도 멈추지 않는다");
  {
    await fresh(`mock.resetOnce = true;`);
    const ms = await ev(`until(() => mock.loaded === 283 && !api.state().timer)`);
    const loaded = await ev(`mock.loaded`);
    ok(loaded === 283, `끝까지 펼친다 (${loaded})`);
    ok(ms < 800, `무진전 대기 없이 이어 간다 (${Math.round(ms)}ms, 예전 약 1.7초 멈춤)`);
    // 되돌리기 직전에 누른 클릭의 로드가 되돌린 목록에 더해지므로 6 + 2 번까지 누를 수 있다.
    const clicks = await ev(`mock.clicks.length`);
    ok(clicks <= 8, `되돌린 만큼만 더 누른다 (${clicks})`);
  }

  console.log("\n[계속 되돌림] 치지직이 매번 되돌려도 50회 상한에서 멈춘다");
  {
    // 클릭 때의 세션 안 횟수를 본다. 멈춘 뒤 옵저버가 새 세션을 다시 시작하는 것은 예전부터 같다.
    await fresh(`mock.resetAlways = true;`);
    await new Promise((r) => setTimeout(r, 2500));
    const tries = await ev(`(mock.resetAlways = false, mock.clicks.map((c) => c[3]))`);
    const max = Math.max(...tries);
    ok(max <= 50, `한 번의 펼침에서 50번까지만 누른다 (가장 큰 값 ${max})`);
    // 진행 중인 로드마다 또 누르면 클릭이 겹겹이 쌓인다(고치기 전 시험: 2.5초에 1,100번, 간격 약 2ms).
    // 로드 한 번(가짜 25ms)에 클릭 한 번이면 클릭 사이가 로드 시간보다 짧을 수 없다.
    const gap = await ev(`Math.min(...mock.clicks.slice(1).map((c, i) => c[0] - mock.clicks[i][0]))`);
    ok(gap >= 15, `로드 한 번에 한 번만 누른다 (가장 짧은 간격 ${Math.round(gap)}ms, 2.5초에 ${tries.length}번)`);
  }

  console.log("\n[무진전] 더보기가 듣지 않으면 연속 3회 뒤 멈춘다");
  {
    // ⚠ 멈춘 뒤 사이드바 옵저버가 다시 시작해 약 1.1초마다 한 번씩 누르는 것은 예전부터 같다
    //   (HEAD 코드로 재어도 2.5초에 3번). 여기서는 한 번의 펼침 안에서 판정이 지켜지는지만 본다.
    await fresh(`mock.failMore = true;`);
    const ms = await ev(`until(() => !api.state().timer)`);
    const clicks = await ev(`mock.clicks.length`);
    ok(clicks === 1, `한 번 누르고 더 누르지 않는다 (클릭 ${clicks})`);
    ok(ms >= 1000 && ms < 1300, `250 + 400 × 2ms 기다린 뒤 멈춘다 (${Math.round(ms)}ms)`);
  }

  console.log("\n[사용자 접기] 붙잡은 동안 접으면 높이를 놓는다");
  {
    await fresh();
    await ev(`until(() => mock.loaded === 283 && !api.state().timer)`);
    await ev(`mock.delay = 200; refresh(); true`);
    ok(await ev(`api.state().hold`), "새로고침 뒤 붙잡는다");
    await ev(`api.requestFollowCollapse(); true`);
    await ev(`until(() => !api.state().timer, 1500)`);
    await ev(`until(() => mock.loaded === 5, 1500)`);
    ok(await ev(`document.querySelector("#sidebar ul").style.minHeight === "" && !api.state().hold`), "접은 뒤 높이를 놓는다");
  }

  console.log("\n[전용 목록] 전용 팔로잉 목록이 켜져 있으면 예전처럼 250ms 간격이다");
  {
    await fresh(`featureFlags.sbFollowCustom = true;`);
    await ev(`until(() => mock.loaded === 283 && !api.state().timer)`);
    const gaps = await ev(`mock.clicks.slice(1).map((c, i) => c[0] - mock.clicks[i][0])`);
    ok(gaps.length > 0 && gaps.every((g) => g >= 240), `간격 그대로 (${gaps.map(Math.round).join(", ")}ms)`);
    ok(await ev(`!api.state().full && !api.state().hold`), "높이를 기억·붙잡지 않는다");
  }

  console.log("\n[넓은 화면에서 돌아옴] 새 #sidebar 의 구역에 그리기 전에 숨김 표식이 붙고, 스크롤을 되돌린다");
  {
    await fresh();
    await ev(`until(() => mock.loaded === 283 && !api.state().timer)`);
    await ev(`document.getElementById("sidebar").scrollTop = 3000; true`);
    await new Promise((r) => setTimeout(r, 100));
    // T: #sidebar 가 빠졌다가 새로 붙는다. 새 사이드바는 비어 있고 구역은 뒤에 그려진다.
    const seen = await ev(`(async () => {
      document.getElementById("sidebar").remove();
      await new Promise((r) => setTimeout(r, 50));
      const sb = newSidebar();
      api.ensureSidebarObserver(); // 사이드바가 바뀐 순간 바로 옮겨 단다(scheduleInitFromMutations)
      await new Promise((r) => setTimeout(r, 120));
      const out = {};
      // 우리 옵저버보다 나중에 만든 옵저버는 같은 변화를 우리 다음에 본다 → 그리기 전 상태
      const check = new MutationObserver(() => {
        sb.querySelectorAll('nav[class*="_section_"]').forEach((nav) => {
          const t = nav.querySelector('[class*="_title_"]').textContent;
          if (!(t in out)) out[t] = nav.classList.contains("cheese-sb-hide");
        });
        const ul = sb.querySelector("ul._list_x");
        if (ul && !("minHeight" in out)) { out.minHeight = ul.style.minHeight; out.top = sb.scrollTop; }
      });
      check.observe(sb, { childList: true, subtree: true });
      mock.loaded = 5;
      sb.append(makeFollowNav(), makeSectionNav("인기 카테고리", true), makeSectionNav("방송 일정"), makeSectionNav("서비스 바로가기"));
      await new Promise((r) => setTimeout(r, 0));
      check.disconnect();
      return out;
    })()`);
    ok(seen["인기 카테고리"] === true, "인기 카테고리가 붙자마자 숨는다");
    ok(seen["방송 일정"] === true, "방송 일정이 붙자마자 숨는다");
    ok(seen["서비스 바로가기"] === true, "서비스 바로가기가 붙자마자 숨는다");
    ok(seen.minHeight === `${283 * 30}px`, `팔로우 목록 높이를 붙잡는다 (${seen.minHeight})`);
    ok(seen.top === 3000, `빠지기 전 스크롤로 되돌린다 (${seen.top})`);
    const ms = await ev(`until(() => mock.loaded === 283 && !api.state().timer)`);
    ok(ms < 600, `다시 펼침이 짧게 끝난다 (${Math.round(ms)}ms)`);
    ok(await ev(`document.getElementById("sidebar").scrollTop === 3000`), "다 펼친 뒤에도 위치가 그대로다");
  }

  console.log("\n[다시 받기] 넓은 화면에서 돌아온 뒤 첫 요청이 모두 끝나고 펼쳐 치지직이 목록을 되풀이해 받지 않는다");
  {
    // 첫 화면은 펼쳐 둔 상태(높이·스크롤 기억)로 만들고, 넓은 화면에 갔다가 돌아온다.
    const back = async (delays, { before = "", ms = 1500, runs = 2 } = {}) => {
      await fresh();
      await ev(`until(() => mock.loaded === 283 && !api.state().timer)`);
      await ev(`document.getElementById("sidebar").scrollTop = 3000; true`);
      await new Promise((r) => setTimeout(r, 100));
      await ev(`${before} document.getElementById("sidebar").remove(); true`);
      await new Promise((r) => setTimeout(r, 150));
      allDelays = [...delays];
      await ev(`mountChzzkSidebar(${runs}); true`);
      await new Promise((r) => setTimeout(r, ms));
      return ev(`chzzk.report()`);
    };
    // 실측: 둘째 응답은 첫 응답보다 34~46ms 늦다.
    const a = await back([60, 100]);
    ok(a.all === 3 && a.live === 3, `요청은 처음 두 벌과 펼침 한 벌뿐 (live ${a.live}, 505 ${a.all})`);
    ok(a.to5 === 0, `5개로 되돌아가지 않는다 (${a.to5})`);
    ok(a.end === 283 && a.left === 0, `끝까지 펼치고 숨김을 푼다 (${a.end}, 숨김 ${a.left})`);
    ok(a.partial === 0, `덜 펼친 목록이 그려진 프레임이 없다 (${a.partial}, 숨긴 프레임 ${a.hidden})`);
    ok(a.top === 3000, `빠지기 전 스크롤로 되돌린다 (${a.top})`);

    const slow = await back([60, 800], { ms: 420 });
    ok(slow.wait >= 280 && slow.wait < 420, `둘째 응답이 늦으면 상한까지만 기다린다 (${slow.wait}ms)`);
    ok(slow.end === 283 && slow.left === 0 && slow.partial === 0, `상한 뒤에는 바로 펼친다 (${slow.end}, 숨김 ${slow.left})`);

    const none = await back([60, 100], { before: "window.PerformanceObserver = undefined;", ms: 300 });
    ok(none.hidden === 0 && none.wait < 150, `신호를 받을 수 없으면 기다리지 않는다 (${none.wait}ms, 숨긴 프레임 ${none.hidden})`);

    const one = await back([60], { runs: 1, ms: 700 });
    ok(one.all === 2 && one.wait < 150, `한 벌만 요청하면 기다리지 않는다 (505 ${one.all}, ${one.wait}ms)`);

    const custom = await back([60, 100], { before: "featureFlags.sbFollowCustom = true;", ms: 300 });
    ok(custom.hidden === 0, `전용 목록이 켜져 있으면 구역을 숨기지 않는다 (${custom.hidden})`);
    const off = await back([60, 100], { before: "featureFlags.sbFollowAutoExpand = false;", ms: 500 });
    ok(off.hidden === 0 && off.end === 5 && off.all === 2, `자동 펼침을 끄면 그대로 둔다 (${off.end}개, 505 ${off.all})`);

    // 기다리는 사이 다시 넓은 화면으로 갔다가 돌아온다.
    await back([60, 260], { ms: 130 });
    const waiting = await ev(`api.isWaiting()`);
    allDelays = [60, 100];
    await ev(`document.getElementById("sidebar").remove(); mountChzzkSidebar(); true`);
    await new Promise((r) => setTimeout(r, 1500));
    const again = await ev(`chzzk.report()`);
    ok(waiting && again.end === 283 && again.left === 0 && !(await ev(`api.isWaiting()`)), `기다리는 중에 사이드바가 바뀌어도 새 사이드바에서 끝까지 펼친다 (${again.end})`);

    const kinds = await ev(`[
      "https://api.chzzk.naver.com/service/v1/channels/followings/live",
      "https://api.chzzk.naver.com/service/v1/channels/followings?page=0&size=505&sortType=FOLLOW",
      "https://api.chzzk.naver.com/service/v1/channels/followings?page=0&size=1&sortType=FOLLOW",
      "https://api.chzzk.naver.com/service/v1/channels/following-lives?sortType=RECOMMEND",
      "https://api.chzzk.naver.com/service/v1/channels/followings",
    ].map(api.followListRequestKind).join()`);
    ok(kinds === "live,all,,,", `사이드바 목록 요청만 센다 (${kinds})`);
  }

  console.log("\n[페이지 이동] 다른 페이지 기억 위치로는 새 사이드바 스크롤을 옮기지 않는다");
  {
    await fresh();
    await ev(`until(() => mock.loaded === 283 && !api.state().timer)`);
    await ev(`document.getElementById("sidebar").scrollTop = 3000; true`);
    await new Promise((r) => setTimeout(r, 100));
    const top = await ev(`(async () => {
      history.replaceState(null, "", "/lives");
      const sb = newSidebar();
      api.ensureSidebarObserver();
      mock.loaded = 5;
      sb.append(makeFollowNav());
      await new Promise((r) => setTimeout(r, 0));
      const t = sb.scrollTop;
      history.replaceState(null, "", "/live/abc");
      return t;
    })()`);
    ok(top === 0, `스크롤을 옮기지 않는다 (${top})`);
  }

  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  cleanup();
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  cleanup();
  process.exit(1);
});
