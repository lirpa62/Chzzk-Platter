// 스트림 정보: 떨어진 프레임·버퍼·회선 속도를 더한다(치지직 재생 통계의 Frames·Buffer·Bandwidth 와 같은 값).
//
// 치지직 플레이어 번들(player-vendor)의 재생 통계 실측:
//  - Frames dropped = video.getVideoPlaybackQuality() 의 droppedVideoFrames / totalVideoFrames
//  - Buffer = 재생 위치가 든 받아 둔 구간의 끝 − 재생 위치
//  - Bandwidth = hls.js 추정(hlsjsBandwidthEstimate) — 우리는 player._mediaController._hls.bandwidthEstimate 를 읽는다
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const mixer = fs.readFileSync(path.join(__dirname, "..", "src/audioMixer.js"), "utf8");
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

const ctx = vm.createContext({ Number, Math });
vm.runInContext(`${fnSrc("bufferAheadSeconds")}\n${fnSrc("hlsBandwidthBps")}\nthis.ahead = bufferAheadSeconds; this.bw = hlsBandwidthBps;`, ctx);
const ranges = (...pairs) => ({ length: pairs.length, start: (i) => pairs[i][0], end: (i) => pairs[i][1] });

check(Math.abs(ctx.ahead({ currentTime: 100, buffered: ranges([90, 102.6]) }) - 2.6) < 1e-9, "버퍼: 재생 위치가 든 구간의 끝까지(2.6초)");
check(Math.abs(ctx.ahead({ currentTime: 50, buffered: ranges([0, 10], [49.95, 55]) }) - 5) < 1e-9, "여러 구간이면 재생 위치가 든 구간만 본다");
check(ctx.ahead({ currentTime: 103, buffered: ranges([90, 102.6]) }) === 0, "재생 위치가 받아 둔 구간 밖이면 0초");
check(ctx.ahead({ currentTime: 0, buffered: ranges() }) === null && ctx.ahead(null) === null, "받아 둔 구간이 없거나 영상이 없으면 모름");
check(ctx.ahead({ currentTime: 1, buffered: { length: 1, start: () => { throw new Error("x"); } } }) === null, "버퍼를 읽다 오류가 나면 모름");

check(ctx.bw({ player: { _mediaController: { _hls: { bandwidthEstimate: 46113000 } } } }) === 46113000, "회선 속도: hls.js 추정값(bps)");
check(ctx.bw({ player: { _mediaController: { _hls: { bandwidthEstimate: NaN } } } }) === null && ctx.bw({}) === null && ctx.bw(null) === null,
  "추정값이 없거나 hls 가 없으면(다시보기 등) 모름");
const getterThrows = { player: { _mediaController: { get _hls() { throw new Error("x"); } } } };
check(ctx.bw(getterThrows) === null, "읽다 오류가 나면 모름(플레이어 함수는 부르지 않는다)");

const collect = fnSrc("collectStreamInfo");
check(/getVideoPlaybackQuality\?\.\(\)/.test(collect) && /info\.droppedFrames = /.test(collect), "떨어진 프레임은 브라우저 표준 값으로 잰다");
check(/const bps = hlsBandwidthBps\(core\);/.test(collect) && /info\.buffer = /.test(collect), "버퍼·회선 속도를 모은다");
const render = fnSrc("renderStatsPanel");
check(/statsRow\("떨어진 프레임", i\.droppedFrames\)/.test(render) &&
  /<div class="cheese-stats-group-title">네트워크<\/div>[\s\S]*statsRow\("버퍼", i\.buffer\)[\s\S]*statsRow\("회선 속도"/.test(render),
  "패널: 비디오에 떨어진 프레임, 네트워크 묶음에 버퍼·회선 속도(추정)");
check(/버퍼 \$\{ahead\.toFixed\(1\)\}초/.test(fnSrc("updateLatencyPlaceholder")), "채팅 입력창 지연 표시에 버퍼를 함께 보인다");
check(!/sessionId|Session ID/.test(render), "재생 세션 식별자는 보이지 않는다");
// 실측: 라이브 버퍼는 약 1초마다 1.2→2.3초 톱니. 1초 간격으로 재면 같은 자리만 재서 한 값에 멈춰 보였다.
check(/const STATS_REFRESH_MS = 500;/.test(mixer), "패널은 치지직 재생 통계처럼 0.5초마다 다시 잰다");
check(/statsMissStreak \* STATS_REFRESH_MS >= 3000/.test(mixer), "영상이 안 잡혀 닫는 기준은 그대로 약 3초");
check(/if \(panel\.__cheeseStatsHtml !== html\)/.test(render), "글자가 그대로면 패널을 다시 그리지 않는다");
check(/const LATENCY_PLACEHOLDER_REFRESH_MS = 500;/.test(mixer) &&
  /setInterval\(updateLatencyPlaceholder, LATENCY_PLACEHOLDER_REFRESH_MS\)/.test(mixer),
  "채팅 입력창 지연·버퍼 문구도 0.5초마다 고친다");
check(/Date\.now\(\) - lastLiveLatencyAt < 1500/.test(fnSrc("measureLatencyAndBuffer")) &&
  /measureLatencyAndBuffer\(latencyPlaceholderBuffer\)/.test(fnSrc("updateLatencyPlaceholder")),
  "지연은 1.5초 안에 잰 값을 다시 써서 플레이어 찾기를 더 자주 하지 않는다");

// 멀티뷰 통합 스트림 정보: 버퍼 열(치지직 재생 통계가 있어 회선 속도·떨어진 프레임은 넣지 않는다).
{
  const watch = fs.readFileSync(path.join(__dirname, "..", "src/multiviewWatch.js"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "..", "multiviewWatch.html"), "utf8");
  check(/const bufferSec = bufferAheadSeconds\(video\);[\s\S]{0,120}bufferSec: Number\.isFinite\(bufferSec\) \? bufferSec : null,/.test(fnSrc("getStreamStatsSnapshot")),
    "멀티뷰 칸은 스트림 정보 패널과 같은 버퍼 값을 보낸다(0초도 보냄)");
  check(/bufferSec: num\(raw\.bufferSec\)/.test(watch) && /`<td>\$\{fmtBuffer\(st\.bufferSec\)\}<\/td>`/.test(watch) &&
    html.includes("<th>지연</th><th>버퍼</th><th>따라잡기</th>") && /colspan="6" class="mv-stats-state"/.test(watch),
    "멀티뷰 스트림 정보 표: 지연 옆에 버퍼 열");
  check(/const STATS_POLL_MS = 750;/.test(watch),
    "멀티뷰 통계는 0.75초마다(1초면 약 1초 톱니의 같은 자리만 재서 버퍼가 멈춘다)");
}

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
