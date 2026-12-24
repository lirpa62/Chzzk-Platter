// 회선이 느려 라이브 지연이 계속 늘 때
//  1) 자동 따라잡기: 지연이 즉시 이동 기준(12초)을 넘으면 모두 '과거를 보는 중'으로 보고 발동하지 않아
//     버튼을 눌러야만 따라잡았다 → 사용자가 직접 과거로 옮긴 경우에만 막는다.
//  2) 네트워크 느림 안내: 버퍼가 바닥난 버퍼링이 1분에 3번 이상이면 화질을 한 단계 낮추자고 권한다
//     (치지직 라이브에는 '자동' 화질이 없다). 화질은 버튼을 누를 때만 바꾼다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const mixer = read("src/audioMixer.js");
const content = read("src/content.js");
const css = read("src/audioMixer.css");
const settingsHtml = read("settings.html");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const fnSrc = (name) => {
  const at = mixer.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, name);
  return mixer.slice(at, mixer.indexOf("\n  }\n", at) + 4);
};
const constValue = (name) => {
  const match = mixer.match(new RegExp(`const ${name} = ([^;]+);`));
  assert.ok(match, name);
  return vm.runInNewContext(match[1]);
};

// ── 1) 자동 따라잡기 발동 판단(updateSyncButtonState 원본) ─────────────────
{
  const ctx = vm.createContext({ Date, Number, Math });
  vm.runInContext(
    `var SYNC_BUTTON_CLASS="x", syncCatchUp=null, syncCfg={enable:3,target:2}, syncLastUnstableAt=0,
      syncFreshLiveEntry=false, freshEntryDeadline=0, lastAutoCatchUpAt=0, syncAutoCooldownMs=15000,
      SYNC_AUTO_COOLDOWN_MAX_MS=120000, syncUserBehind=false, lat=0, fired=0, onLive=false, lastOnLiveSeenAt=0;
    function playerOnLive(){return onLive;}
    var btn={classList:{toggle(){},add(){},remove(){}}};
    var document={querySelector:()=>btn};
    function ensureSeekListener(){} function autoSyncActive(){return true;} function decaySyncAdapt(){}
    function getLiveLatencySeconds(){return lat;} function syncEnableS(){return 3;} function syncJumpLatencyS(){return 12;}
    function canFreshEntryCatchUp(){return true;} function canAutoCatchUp(){return true;}
    function startSyncCatchUp(){fired++;} function setSyncButtonLocked(){} function setSyncIcon(){}
    function setSyncTooltip(){} function updateSyncTooltipFromPointer(){}
    function trySyncResume(){return false;} // 버퍼가 바닥나 멈춘 따라잡기 이어 하기(여기서는 걸려 있지 않음)
    ${fnSrc("updateSyncButtonState")}
    this.run=(latency,behind,live=false)=>{lat=latency;syncUserBehind=behind;onLive=live;fired=0;updateSyncButtonState();return {fired,behind:syncUserBehind};};`,
    ctx,
  );
  check(ctx.run(8, false).fired === 1, "시작 기준~즉시 이동 기준 사이 지연은 예전처럼 자동으로 따라잡는다");
  check(ctx.run(30, false).fired === 1, "저절로 30초까지 밀린 지연(회선 느림)도 자동으로 따라잡는다");
  check(ctx.run(30, true).fired === 0, "사용자가 직접 과거로 옮겨 보는 중이면 큰 지연은 끌어오지 않는다");
  check(ctx.run(8, true).fired === 1, "과거로 옮긴 뒤라도 지연이 즉시 이동 기준 아래면 예전처럼 따라잡는다(멈춤 시간은 canAutoCatchUp 이 본다)");
  check(ctx.run(2, true).behind === false, "지연이 시작 기준 아래로 돌아오면(라이브 복귀) 과거 표시를 푼다");
  check(ctx.run(30, true, true).behind === false, "치지직이 라이브 지점이라고 표시하면(라이브 버튼) 과거 표시를 푼다");
}
{
  // 직접 되감으면 과거 표시를 세운다(onUserSeeked 원본).
  const ctx = vm.createContext({ Date, Number,
    SYNC_BACK_SEEK_MIN_S: constValue("SYNC_BACK_SEEK_MIN_S"),
    SYNC_USER_SEEK_PAUSE_MS: constValue("SYNC_USER_SEEK_PAUSE_MS"),
    SYNC_SHORT_REWIND_PAUSE_MS: constValue("SYNC_SHORT_REWIND_PAUSE_MS"),
    SYNC_SEEK_GESTURE_WINDOW_MS: constValue("SYNC_SEEK_GESTURE_WINDOW_MS") });
  vm.runInContext(
    `var ourSeekUntil=0,rewindButtonSeekUntil=0,lastUserSeekAt=0,autoCatchUpPauseUntil=0,preSeekLatency=NaN,
      lastSeekGestureAt=0,syncUserBehind=false,latency=[],lastLiveLatencyAt=0,lastLiveLatencyValue=null,
      lastOnLiveSeenAt=0,onLive=false,SYNC_PRE_SEEK_FRESH_MS=${constValue("SYNC_PRE_SEEK_FRESH_MS")},
      SYNC_ONLIVE_RECENT_MS=${constValue("SYNC_ONLIVE_RECENT_MS")};
    function getLiveLatencySeconds(){const v=latency.shift();lastLiveLatencyValue=v;lastLiveLatencyAt=Date.now();return v;}
    ${fnSrc("onUserSeeking")}${fnSrc("playerOnLive").replace(/findPlayer\(\)\?\.classList\.contains\("pzp-pc--onlive"\) === true/, "onLive")}${fnSrc("onUserSeeked")}
    this.seek=(before,after,gesture)=>{syncUserBehind=false;lastLiveLatencyAt=0;lastSeekGestureAt=gesture?Date.now():0;latency=[before,after];
      onUserSeeking();onUserSeeked();return syncUserBehind;};
    // 실측 순서: 1초마다 잰 값(옮기기 전) → seeking 때는 이미 옮긴 뒤라 잰 값이 '후'와 같다
    this.seekLate=({ticked,atSeeking,after,gesture=true,wasLive=false,nowLive=false})=>{syncUserBehind=false;
      lastLiveLatencyValue=ticked;lastLiveLatencyAt=Date.now();lastOnLiveSeenAt=wasLive?Date.now()-500:0;onLive=nowLive;
      lastSeekGestureAt=gesture?Date.now():0;latency=[atSeeking,after];onUserSeeking();onUserSeeked();return syncUserBehind;};`,
    ctx,
  );
  check(ctx.seek(4, 30, true) === true, "재생바로 과거로 옮기면 '직접 과거를 보는 중'으로 표시한다");
  check(ctx.seek(4, 30, false) === false, "조작 없이 지연이 늘어난 seek(재연결·화질 변경)는 과거 보기로 치지 않는다");
  check(ctx.seek(30, 4, true) === false, "라이브 쪽으로 옮기면 과거 보기가 아니다");
  check(ctx.seekLate({ ticked: 3.9, atSeeking: 3095.8, after: 3095.8 }) === true,
    "타임머신으로 50분 뒤로: seeking 때 잰 값이 이미 '옮긴 뒤'여도 1초 전에 잰 값으로 과거 이동을 안다");
  check(ctx.seekLate({ ticked: 3095.8, atSeeking: 3095.8, after: 3095.8, wasLive: true, nowLive: false }) === true,
    "라이브 지점 표시가 있다가 조작으로 빠지면 지연 값과 상관없이 과거로 간 것이다");
  check(ctx.seekLate({ ticked: 41, atSeeking: 30, after: 30, wasLive: false, nowLive: false }) === false,
    "회선 탓에 이미 밀려 라이브 표시가 없던 중 앞으로 옮긴 것은 과거 보기가 아니다");
  check(ctx.seekLate({ ticked: 3.9, atSeeking: 3095.8, after: 3095.8, gesture: false }) === false,
    "조작 없는 seek(재연결)는 크게 밀려도 과거 보기가 아니다");
}
check(/function armFreshLiveEntry\(\) \{[^}]*syncUserBehind = false;/.test(mixer), "새 방송에 들어가면 과거 표시를 푼다");

// ── 2) 네트워크 느림 안내 ────────────────────────────────────────────────
function noticeCtx({ starved = true, flags = {} } = {}) {
  const ctx = vm.createContext({ Date, Number, Math,
    NET_LAG_WINDOW_MS: constValue("NET_LAG_WINDOW_MS"),
    NET_LAG_MIN_STALLS: constValue("NET_LAG_MIN_STALLS"),
    SYNC_MENU_QUIET_MS: constValue("SYNC_MENU_QUIET_MS"),
    SYNC_SEEK_GESTURE_WINDOW_MS: constValue("SYNC_SEEK_GESTURE_WINDOW_MS"),
    NET_LAG_SEEK_QUIET_MS: constValue("NET_LAG_SEEK_QUIET_MS") });
  vm.runInContext(
    `var netLagStalls=[],netLagLastStallAt=0,netLagQuietUntil=0,lastPlayerMenuAt=0,lastSeekGestureAt=0,ourSeekUntil=0,
      netLagLastSeekAt=0, seeking=false, shown=0, starved=${starved};
    function isSyncBufferStarved(){return starved;} function showNetLagNotice(){shown++;}
    ${fnSrc("onNetLagWaiting")}
    this.wait=()=>{onNetLagWaiting({currentTarget:{seeking}});return shown;};
    this.set=(o)=>{for(const k in o) eval(k+'='+JSON.stringify(o[k]));};`,
    ctx,
  );
  return ctx;
}
{
  const ctx = noticeCtx();
  ctx.wait();
  check(ctx.wait() === 0, "버퍼링 2번은 아직 안내하지 않는다");
  check(ctx.wait() === 1, "버퍼가 바닥난 버퍼링이 1분에 3번이면 안내한다");
}
{
  const ctx = noticeCtx({ starved: false });
  ctx.wait(); ctx.wait();
  check(ctx.wait() === 0, "버퍼가 남았는데 멈춘 것(디코딩 부담)은 세지 않는다");
}
{
  const ctx = noticeCtx();
  ctx.set({ lastPlayerMenuAt: Date.now() });
  ctx.wait(); ctx.wait();
  check(ctx.wait() === 0, "화질·설정 메뉴를 누른 직후의 버퍼링은 세지 않는다");
  ctx.set({ lastPlayerMenuAt: 0, lastSeekGestureAt: Date.now() });
  ctx.wait(); ctx.wait();
  check(ctx.wait() === 0, "위치를 옮긴 직후의 버퍼링은 세지 않는다");
  ctx.set({ lastSeekGestureAt: 0, netLagQuietUntil: Date.now() + 20000 });
  ctx.wait(); ctx.wait();
  check(ctx.wait() === 0, "화질을 낮춘 직후(스트림을 다시 받는 동안)는 세지 않는다");
  ctx.set({ netLagQuietUntil: 0, netLagLastSeekAt: Date.now() });
  ctx.wait(); ctx.wait();
  check(ctx.wait() === 0, "seek 직후의 버퍼링(타임머신에서 라이브로 돌아오며 플레이어가 연달아 seek)은 세지 않는다");
  ctx.set({ netLagLastSeekAt: 0, seeking: true });
  ctx.wait(); ctx.wait();
  check(ctx.wait() === 0, "seek 중인 버퍼링은 세지 않는다");
}
{
  const ctx = noticeCtx();
  ctx.set({ netLagStalls: [Date.now() - 70000, Date.now() - 65000] });
  check(ctx.wait() === 0, "1분보다 오래된 버퍼링은 세지 않는다");
}
{
  // 한 단계 아래 화질(netLagQualityStep 원본)
  const step = (choices, locked = false) => {
    const ctx = vm.createContext({});
    vm.runInContext(`function playerQualitySnapshot(){return {ready:true,locked:${locked},choices:${JSON.stringify(choices)}};}
      ${fnSrc("netLagQualityStep")} this.r=netLagQualityStep();`, ctx);
    return ctx.r;
  };
  const list = (sel) => ["1080", "720", "480", "360", "144"].map((v) => ({ value: v, label: `${v}p`, selected: v === sel }));
  check(step(list("720")).next.value === "480", "720p 에서는 480p 를 권한다");
  check(step(list("144")).next === null, "가장 낮은 화질이면 권할 것이 없다");
  check(step([{ value: "auto", label: "자동", selected: true }, ...list("")]) === null, "'자동'(다시보기)이면 권하지 않는다");
  check(step(list("1080"), true).locked === true, "최대 화질 고정(존중 끔)이면 잠김을 알린다");
}

// ── 연결 ────────────────────────────────────────────────────────────────
check(/function netLagWatchWanted\(\) \{[\s\S]*?window\.top === window &&[\s\S]*?!multiviewSlotId &&[\s\S]*?\/live\//.test(mixer),
  "라이브 본 화면에서만(멀티뷰·팝업 칸 제외) 감시한다");
check(/const reason = applyPlayerQualityChoice\(step\.next\.value\);/.test(mixer), "화질 버튼과 같은 경로로 바꿔 직접 고른 화질로 기록한다");
check(/netLagDismissedPage = currentPageKey;/.test(mixer) && /if \(netLagDismissedPage === currentPageKey\) return;/.test(mixer),
  "닫으면 그 방송에서는 다시 띄우지 않는다");
{
  // 설정 수신부에서 감시를 갱신하는 지점까지 실행한다. 중간에 다른 설정도 바뀔 수 있다.
  const receiver = [...mixer.matchAll(/window\.addEventListener\("message", \(e\) => \{([\s\S]*?)^  \}\);/gm)]
    .find((match) => match[1].includes('"cheese-feature-flags"'))?.[1];
  const update = receiver?.match(/^[\s\S]*?\bensureNetLagWatch\(\);/)?.[0];
  assert.ok(update, "기능 설정 메시지를 받을 때 네트워크 감시를 갱신한다");
  const window = {};
  window.top = window;
  const calls = [];
  const receive = vm.runInNewContext(`
    "use strict";
    ${fnSrc("netLagWatchWanted")}
    function ensureNetLagWatch() { calls.push(netLagWatchWanted()); }
    (e) => { ${update} }
  `, { window, calls, featureFlags: {}, featureFlagsReceived: false, liveRewindRestricted: false,
    multiviewSlotId: "", location: { pathname: "/live/test" } });
  for (const hidden of [true, false]) {
    calls.length = 0;
    receive({ source: window, data: { source: "cheese-feature-flags", flags: { networkLagNotice: hidden } } });
    check(calls.length === 1 && calls[0] === !hidden,
      hidden ? "안내를 끄면 즉시 감시를 멈춘다" : "안내를 켜면 즉시 감시를 시작한다");
  }
}
check(content.includes("networkLagNotice: false,"), "content.js 기본값은 표시");
check(/data-feature="networkLagNotice"\s+data-feature-inverted/.test(settingsHtml), "설정 화면: 표시 스위치(숨김 값 반전)");
check(settingsHtml.includes('data-new-feature="network-lag-notice"'), "설정 화면 NEW 표시");
check(css.includes(".cheese-net-lag-notice {"), "안내 스타일");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
