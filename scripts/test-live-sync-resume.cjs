// 지연이 클 때 배속 따라잡기가 버퍼가 바닥나 멈추면, 데이터가 다시 들어올 때 이어서 따라잡는지
// (audioMixer.js 의 armSyncResume·trySyncResume 과 startSyncCatchUp 을 떼어 vm 으로 돌린다).
// 실측 모양(2026-12-08): 1.5배속 55초 동안 앞쪽 버퍼 82→1초, 버퍼가 바닥나 멈춤 → 빈틈 건너뛰기 → 지연 46초에서 1배속.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const mixer = fs.readFileSync(path.join(__dirname, "..", "src/audioMixer.js"), "utf8");
const resumeSrc = mixer.slice(mixer.indexOf("  const SYNC_RESUME_WINDOW_MS"), mixer.indexOf("  // 따라잡기 세션이 버퍼 부족으로 끝날 때"));
const armSrc = mixer.slice(mixer.indexOf("  function armSyncResume("), mixer.indexOf("  // 1초마다(updateSyncButtonState)"));
const trySrc = mixer.slice(mixer.indexOf("  function trySyncResume("), mixer.indexOf("\n  }\n", mixer.indexOf("  function trySyncResume(")) + 4);
const startSrc = mixer.slice(mixer.indexOf("  function startSyncCatchUp("), mixer.indexOf("  function stopSyncCatchUp() {"));
assert.ok(resumeSrc && armSrc && trySrc && startSrc, "구간을 찾지 못했다");

function makeCtx({ lat, ahead, longRate = true, source = "manual" }) {
  const timers = [];
  const listeners = {};
  const video = {
    paused: false, seeking: false, readyState: 4, playbackRate: 1, isConnected: true,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: () => {},
  };
  const state = { raised: 0, started: [], diag: [], lat, ahead };
  const ctx = {
    SYNC_MODE: "rate", SYNC_RATE: 1.5, SYNC_PROGRESS_EPS_S: 0.3, SYNC_NO_PROGRESS_MS: 4000, SYNC_MAX_DURATION_MS: 30000,
    SYNC_CATCH_UP_CHECK_MS: 250, SYNC_MIN_BUFFER_AHEAD_S: 0.5, SYNC_ADAPT_WATCH_MS: 10000, SYNC_LONG_RATE_TIME_MARGIN: 1.5,
    syncCfg: { enable: 3, target: 2 }, syncCatchUp: null, syncIntendedRate: 0, syncSkipMode: false,
    findCorePlayer: () => ({}), findVideo: () => video, findPlayer: () => null,
    getLiveLatencySeconds: () => state.lat,
    setPlaybackRate: (_c, v, r) => { v.playbackRate = r; },
    syncBufferAhead: () => state.ahead, syncTargetS: () => 2, syncJumpLatencyS: () => 12,
    syncLongRateFor: () => longRate, isSyncBufferStarved: () => state.ahead < 1,
    skipWithinBuffer: () => true, raiseSyncAdapt: () => { state.raised += 1; },
    updateSyncButtonState: () => {}, keepControlsVisible: () => {}, setSyncTooltip: () => {}, jumpToLiveEdge: () => {},
    unlockHlsForRewind: () => {}, diagEvent: (kind) => state.diag.push(kind),
    document: { hidden: true, querySelector: () => null },
    window: { setTimeout: (fn) => { timers.push(fn); return timers.length; }, clearTimeout: () => {} },
    Date,
  };
  ctx.stopSyncCatchUp = () => { ctx.syncResume = null; ctx.syncCatchUp = null; video.playbackRate = 1; };
  vm.createContext(ctx);
  vm.runInContext(`var syncAdaptWatch = null;
${resumeSrc}
${armSrc}
${trySrc}
${startSrc}
this.start = startSyncCatchUp; this.tryResume = trySyncResume;
this.getResume = () => syncResume; this.setResume = (v) => { syncResume = v; };
this.tries = () => syncResumeTries;
// 테스트용: stopSyncCatchUp 이 syncResume 을 비우게(실제 함수와 같다)
this.stopSyncCatchUp = () => { syncResume = null; this.syncCatchUp = null; };`, ctx);
  ctx.stopSyncCatchUp = () => { ctx.setResume(null); ctx.syncCatchUp = null; video.playbackRate = 1; };
  const origStart = ctx.start;
  ctx.startSpy = (opts) => { state.started.push(opts); return origStart(opts); };
  const drain = () => { while (timers.length && ctx.syncCatchUp) timers.shift()(); };
  return { ctx, state, video, drain, listeners };
}

// 1) 지연이 클 때 배속 + 버퍼 바닥 → 기준을 늦추지 않고 이어 하기를 건다
{
  const t = makeCtx({ lat: 60, ahead: 80 });
  t.ctx.start({ source: "manual" });
  assert.equal(t.video.playbackRate, 1.5, "배속으로 따라잡기 시작");
  t.state.lat = 45;
  t.state.ahead = 0.3;
  t.drain();
  assert.equal(t.ctx.syncCatchUp, null, "버퍼가 바닥나면 멈춘다");
  assert.equal(t.state.raised, 0, "지연이 클 때 배속이면 기준을 늦추지 않는다");
  assert.equal(t.ctx.getResume()?.source, "manual", "같은 경로로 이어 하기를 건다");

  // 데이터가 아직 없으면 기다린다
  t.video.readyState = 2;
  assert.equal(t.ctx.tryResume(45), false, "재생 전(readyState<3)이면 기다린다");
  t.video.readyState = 4;
  t.state.ahead = 1;
  assert.equal(t.ctx.tryResume(45), false, "받아 둔 앞쪽이 2초 미만이면 기다린다");
  // 빈틈 건너뛰기 뒤 데이터가 들어와 재생 중 → 이어서 따라잡는다
  t.state.ahead = 15.9;
  t.state.lat = 46;
  assert.equal(t.ctx.tryResume(46), true, "재생되고 앞쪽이 2초 넘으면 이어 한다");
  assert.equal(t.video.playbackRate, 1.5, "이어서 배속");
  assert.ok(t.state.diag.includes("catchup-resume"), "진단 기록에 catchup-resume");
  assert.equal(t.ctx.tries(), 1, "이어 한 횟수를 센다");
}

// 2) 3번까지만
{
  const t = makeCtx({ lat: 60, ahead: 80 });
  t.ctx.start({ source: "manual" });
  for (let i = 0; i < 5; i += 1) {
    t.state.ahead = 0.3;
    t.state.lat = 40;
    t.drain();
    t.state.ahead = 10;
    t.ctx.tryResume(40);
  }
  assert.equal(t.ctx.tries(), 3, "이어 하기는 3번까지");
  t.drain();
  assert.equal(t.ctx.getResume(), null, "횟수를 다 쓰면 더 걸지 않는다");
}

// 3) 지연이 작은 배속(longRate 아님)은 예전처럼 기준을 늦추고 이어 하지 않는다
{
  const t = makeCtx({ lat: 6, ahead: 5, longRate: false });
  t.ctx.start({ source: "auto" });
  t.state.lat = 5;
  t.state.ahead = 0.3;
  t.drain();
  assert.equal(t.state.raised, 1, "가까운 지연에서 버퍼가 바닥나면 기준을 늦춘다(예전 그대로)");
  assert.equal(t.ctx.getResume(), null, "이어 하기는 걸지 않는다");
}

// 4) 목표 근처(남은 지연 3초 이하)면 이어 하지 않는다 · 30초 지나면 버린다 · 지연이 시작 기준 아래면 버린다
{
  const t = makeCtx({ lat: 60, ahead: 80 });
  t.ctx.start({ source: "manual" });
  t.state.lat = 4.5;
  t.state.ahead = 0.3;
  t.drain();
  assert.equal(t.ctx.getResume(), null, "목표(2초)까지 3초 이하로 남았으면 이어 하지 않는다");
  t.ctx.setResume({ source: "manual", until: Date.now() - 1 });
  assert.equal(t.ctx.tryResume(40), false);
  assert.equal(t.ctx.getResume(), null, "30초가 지나면 버린다");
  t.ctx.setResume({ source: "manual", until: Date.now() + 1000 });
  assert.equal(t.ctx.tryResume(2.5), false);
  assert.equal(t.ctx.getResume(), null, "지연이 시작 기준 아래로 줄었으면 버린다");
}

// 5) 따라잡는 중 구간 끝에 닿았는데 바로 앞에 받아 둔 구간이 있으면(받지 못한 빈틈) 멈추지 않고 건너뛰어 이어 간다.
//    실측 모양: [[34,127],[148,164]] 에서 127 에 닿음 → 예전엔 멈추고 4.7초 굳은 뒤 빈틈 건너뛰기.
{
  // 루프 한 틱을 직접 돌리는 작은 실행기
  const t = makeCtx({ lat: 90, ahead: 80 });
  let ranges = [[34, 127]];
  t.video.currentTime = 40;
  t.video.buffered = { get length() { return ranges.length; }, start: (i) => ranges[i][0], end: (i) => ranges[i][1] };
  const timers = [];
  t.ctx.window.setTimeout = (fn) => { timers.push(fn); return timers.length; };
  t.ctx.start({ source: "manual" });
  ranges = [[34, 127], [148, 164]];
  t.video.currentTime = 126.8;
  t.state.ahead = 0.2;
  t.state.lat = 63;
  timers.shift()();
  assert.ok(Math.abs(t.video.currentTime - 148.1) < 1e-9, `다음 구간 시작으로 건너뛴다(${t.video.currentTime})`);
  assert.ok(t.ctx.syncCatchUp, "따라잡기는 멈추지 않는다");
  assert.equal(t.video.playbackRate, 1.5, "배속 그대로");
  assert.equal(t.state.raised, 0);
  assert.ok(t.state.diag.includes("gap-skip"), "진단 기록에 gap-skip");
  // 우리 seek 중 waiting: 건너뛰기 모드로 오해하지 않는다
  t.video.seeking = true;
  t.state.ahead = 16;
  t.listeners.waiting();
  assert.ok(t.ctx.syncCatchUp && t.ctx.syncSkipMode === false, "우리 seek 이 낸 waiting 은 보지 않는다");
  // seek 중 루프 틱은 기다린다(멈추지 않는다)
  t.video.readyState = 1;
  timers.shift()();
  assert.ok(t.ctx.syncCatchUp && timers.length === 1, "건너뛴 직후 seek·데이터 채우는 동안은 기다린다");
  // 실측: 우리 seek 도중 플레이어가 배속을 1로 돌린다 → '사용자가 느리게 돌림'으로 보고 멈추지 않고 다시 올린다
  t.video.playbackRate = 1;
  t.video.seeking = false;
  t.video.readyState = 4;
  t.state.lat = 40;
  timers.shift()();
  assert.ok(t.ctx.syncCatchUp && t.video.playbackRate === 1.5, "우리 seek 직후 1배속으로 돌아가도 배속을 다시 올려 이어 간다");
  assert.ok(t.state.diag.includes("catchup-rate-restore"), "진단 기록에 catchup-rate-restore");
  // 우리 seek 과 무관하게(3초 지나) 사용자가 느리게 돌리면 예전처럼 멈춘다
  t.ctx.syncCatchUp.ownSeekUntil = 0;
  t.video.playbackRate = 1;
  timers.shift()();
  assert.equal(t.ctx.syncCatchUp, null, "그 밖에 배속이 내려가면 사용자가 돌린 것으로 보고 멈춘다(예전 그대로)");
}
{
  // 앞에 받아 둔 구간이 없으면 예전처럼 멈추고 이어 하기를 건다
  const t = makeCtx({ lat: 90, ahead: 80 });
  t.video.currentTime = 40;
  t.video.buffered = { length: 1, start: () => 34, end: () => 127 };
  const timers = [];
  t.ctx.window.setTimeout = (fn) => { timers.push(fn); return timers.length; };
  t.ctx.start({ source: "manual" });
  t.video.currentTime = 126.8;
  t.state.ahead = 0.2;
  t.state.lat = 63;
  timers.shift()();
  assert.equal(t.ctx.syncCatchUp, null, "다음 구간이 없으면 멈춘다");
  assert.equal(t.ctx.getResume()?.source, "manual", "그리고 이어 하기를 건다");
}

// 6) 연결
assert.match(mixer, /if \(trySyncResume\(lat\)\) return;/, "1초마다 버튼 상태를 맞출 때 이어 하기를 본다");
assert.match(mixer, /function stopSyncCatchUp\(\) \{\s*syncResume = null;/, "멈추면(사용자가 끔 포함) 이어 하기를 비운다");
assert.match(mixer, /syncUserBehind = true;\s*syncResume = null;/, "사용자가 다시 과거로 옮기면 이어 하지 않는다");
assert.match(mixer, /if \(!resume\) syncResumeTries = 0;/, "새로 누른 따라잡기는 횟수를 새로 센다");
console.log("전부 통과");
