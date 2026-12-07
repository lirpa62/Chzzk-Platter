// 되감아 있는 동안 버퍼 한도: 앞쪽 목표를 올리고 지난 구간을 30초로 줄였다가, 라이브로 돌아오면 원래대로.
// (audioMixer.js 의 되감기 보호 구간을 떼어 vm 으로 돌린다.) 실측한 치지직 설정값을 그대로 쓴다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const mixer = fs.readFileSync(path.join(__dirname, "..", "src/audioMixer.js"), "utf8");
const from = mixer.indexOf("  const REWIND_BACK_BUFFER_S");
const to = mixer.indexOf("  window.setInterval(keepRewindBuffer, 1000);");
assert.ok(from > 0 && to > from, "되감기 버퍼 구간을 찾지 못했다");

// 실측(2026-12-08, macOS 1080p): maxBufferLength 30 · maxMaxBufferLength 15 · maxBufferSize 60MB · backBufferLength 90
const chzzkConfig = () => ({ maxBufferLength: 30, maxMaxBufferLength: 15, maxBufferSize: 60000000, backBufferLength: 90 });
function makeHls(bitrate = 8384000) {
  return {
    config: chzzkConfig(),
    levels: [{ bitrate }],
    currentLevel: 0,
    streamController: { synchronizeToLiveEdge() { return "orig"; } },
  };
}
function makeCtx({ grid = false, hls = makeHls() } = {}) {
  const video = { currentTime: 60, seekable: { length: 1, start: () => 56, end: () => 150 } };
  const state = { hls, diag: [] };
  const mc = grid ? { _hlsController: { _hls: hls } } : { _hls: hls };
  const ctx = {
    REWIND_LOCK_MIN_BEHIND_S: 5,
    location: { pathname: "/live/" + "a".repeat(32) },
    findVideo: () => video,
    findCorePlayer: () => ({ player: { _mediaController: state.mc } }),
    diagEvent: (kind, data) => state.diag.push([kind, data]),
  };
  state.mc = mc;
  vm.createContext(ctx);
  vm.runInContext(`${mixer.slice(from, to)}
this.lock = lockHlsForRewind; this.unlock = unlockHlsForRewind; this.keep = keepRewindBuffer;
this.getLiveHls = getLiveHls; this.locked = () => hlsSeekLocked; this.target = rewindForwardTarget;`, ctx);
  return { ctx, state, video };
}

console.log("[되감아 있는 동안 버퍼 한도]");
{
  const { ctx, state } = makeCtx();
  ctx.lock();
  const c = state.hls.config;
  // 140MB×8/8.384Mbps − 30 = 103.6 → 103초
  assert.equal(c.maxBufferLength, 103, "앞쪽 목표: 예산(140MB)에서 지난 구간 몫(30초)을 뺀 만큼");
  assert.equal(c.maxMaxBufferLength, 103, "maxMaxBufferLength(실측 15)도 같이 올린다 — 이것이 실제 한도였다");
  assert.equal(c.backBufferLength, 30, "지난 구간은 30초로 줄인다");
  assert.equal(c.maxBufferSize, 60000000, "바이트 한도는 건드리지 않는다");
  assert.equal(String(state.hls.streamController.synchronizeToLiveEdge()), "undefined", "강제 동기화는 막는다(예전 그대로)");
  assert.ok(state.diag.some(([k]) => k === "rewind-buffer"), "진단 기록에 rewind-buffer");
  // 받아 두는 전체 = 지난 30초 + 앞쪽 103초 = 133초 × 1.048MB ≈ 139MB < 크롬 영상 버퍼 한도(약 150MB)
  assert.ok(((30 + c.maxBufferLength) * 8384000) / 8 <= 140e6, "전체가 140MB 안");
  ctx.unlock();
  assert.deepEqual({ ...c }, chzzkConfig(), "풀면 원래 값으로 돌린다");
  assert.equal(state.hls.streamController.synchronizeToLiveEdge(), "orig", "강제 동기화도 원래대로");
  assert.equal(ctx.locked(), false);
}
{
  // 실측: 걸고 나서 치지직이 maxMaxBufferLength 를 15 로 다시 썼다(나머지 둘은 남음). 쥐는 동안은 고정하고,
  // 플레이어가 쓴 값은 기억했다가 놓을 때 그 값으로 돌린다.
  const { ctx, state } = makeCtx();
  ctx.lock();
  const c = state.hls.config;
  c.maxMaxBufferLength = 15; // 치지직 쪽 다시 쓰기
  assert.equal(c.maxMaxBufferLength, 103, "쥐는 동안 플레이어가 15 로 다시 써도 103 그대로(hls.js 가 읽는 값)");
  c.backBufferLength = 90;
  assert.equal(c.backBufferLength, 30, "지난 구간도 쥔다");
  c.maxMaxBufferLength = 20; // 그 사이 플레이어가 바라는 값이 바뀜
  ctx.unlock();
  assert.equal(c.maxMaxBufferLength, 20, "놓으면 플레이어가 마지막으로 쓴 값으로");
  assert.equal(c.backBufferLength, 90);
  assert.equal(c.maxBufferLength, 30, "쓰지 않은 값은 원래 값으로");
  assert.ok(Object.getOwnPropertyDescriptor(c, "maxMaxBufferLength").writable, "놓은 뒤에는 보통 값(getter/setter 아님)");
  assert.ok(state.diag.some(([k, d]) => k === "rewind-buffer-held" && d.v === 3), "쥐는 동안 막은 쓰기 횟수를 진단 기록에");
}
{
  // hls.js 가 버퍼가 꽉 차(QuotaExceeded) 한도를 반으로 줄이는 쓰기는 받아들인다(메모리 안전)
  const { ctx, state } = makeCtx();
  ctx.lock();
  const c = state.hls.config;
  c.maxMaxBufferLength = c.maxMaxBufferLength / 2;
  assert.equal(c.maxMaxBufferLength, 51.5, "반으로 줄이는 쓰기는 받아들인다");
  ctx.unlock();
  assert.equal(c.maxMaxBufferLength, 15, "놓으면 원래 값으로");
}
{
  // 비트레이트가 높으면 앞쪽 목표를 줄이고, 원래 목표보다 작아지지는 않는다
  assert.equal(makeCtx().ctx.target(16000000, 15), 40, "16Mbps: 140MB×8/16M − 30 = 40초");
  assert.equal(makeCtx().ctx.target(40000000, 15), 15, "너무 높으면 원래 앞쪽 목표(15초) 그대로");
  assert.equal(makeCtx().ctx.target(3000000, 15), 150, "낮으면 150초까지");
}
{
  // 그리드(P2P): hls.js 가 _mediaController._hlsController._hls 에 있다
  const { ctx, state } = makeCtx({ grid: true });
  assert.equal(ctx.getLiveHls(), state.hls, "그리드에서도 hls.js 를 찾는다");
  ctx.lock();
  assert.equal(state.hls.config.backBufferLength, 30, "그리드에서도 건다");
  assert.equal(String(state.hls.streamController.synchronizeToLiveEdge()), "undefined", "그리드에서도 되감기 보호가 걸린다");
  ctx.unlock();
  assert.deepEqual({ ...state.hls.config }, chzzkConfig());
}
{
  // 되감아 있는 동안 플레이어가 새로 만들어지면(화질 전환) 새 설정에 다시 건다. 옛 설정은 돌려 둔다.
  const { ctx, state, video } = makeCtx();
  ctx.lock();
  const old = state.hls;
  const fresh = makeHls(5000000);
  state.mc._hls = fresh;
  ctx.keep();
  assert.deepEqual({ ...old.config }, chzzkConfig(), "옛 플레이어 설정은 원래대로");
  assert.equal(fresh.config.backBufferLength, 30, "새 플레이어에 다시 건다");
  assert.equal(fresh.config.maxBufferLength, 150, "5Mbps: 140MB×8/5M − 30 = 194 → 상한 150초");
  // 라이브 끝 근처로 돌아오면(치지직 라이브 단추 등) 푼다
  video.currentTime = 147;
  ctx.keep();
  assert.equal(ctx.locked(), false, "라이브 끝에서 5초 안이면 푼다");
  assert.deepEqual({ ...fresh.config }, chzzkConfig(), "원래 값으로");
}
{
  // 라이브 페이지가 아니면 푼다
  const { ctx, state } = makeCtx();
  ctx.lock();
  ctx.location.pathname = "/video/123";
  ctx.keep();
  assert.equal(ctx.locked(), false);
  assert.deepEqual({ ...state.hls.config }, chzzkConfig());
}
// 연결
assert.match(mixer, /function lockHlsForRewind\(\) \{[\s\S]*?patchHlsSync\(hls\);\s*applyRewindBuffer\(hls\);/, "되감기 보호를 걸 때 버퍼 한도도 건다");
assert.match(mixer, /function unlockHlsForRewind\(\) \{[\s\S]*?restoreRewindBuffer\(\);/, "풀 때 되돌린다");
assert.ok(!/backBufferLength\s*=\s*Infinity/.test(mixer.replace(/\/\/.*$/gm, "")), "지난 구간을 늘리는 코드는 없다");
console.log("전부 통과");
