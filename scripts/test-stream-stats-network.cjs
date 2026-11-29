// 스트림 정보: 프레임 드랍·버퍼·회선 속도를 더한다(치지직 재생 통계의 Frames·Buffer·Bandwidth 와 같은 값).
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
check(ctx.bw({ player: { _mediaController: { _hlsController: { _hls: { bandwidthEstimate: 31000000 } } } } }) === 31000000,
  "회선 속도: 그리드(P2P) 제어 객체면 안쪽 _hlsController._hls 에서 읽는다");
check(ctx.bw({ player: { _mediaController: { _hls: { bandwidthEstimate: NaN } } } }) === null && ctx.bw({}) === null && ctx.bw(null) === null,
  "추정값이 없거나 hls 가 없으면(다시보기 등) 모름");
const getterThrows = { player: { _mediaController: { get _hls() { throw new Error("x"); } } } };
check(ctx.bw(getterThrows) === null, "읽다 오류가 나면 모름(플레이어 함수는 부르지 않는다)");

const collect = fnSrc("collectStreamInfo");
check(/getVideoPlaybackQuality\?\.\(\)/.test(collect) && /info\.droppedFrames = /.test(collect), "프레임 드랍은 브라우저 표준 값으로 잰다");
check(/const bps = hlsBandwidthBps\(core\);/.test(collect) && /info\.buffer = /.test(collect), "버퍼·회선 속도를 모은다");
const render = fnSrc("renderStatsPanel");
check(/\["프레임 드랍", i\.droppedFrames, STATS_TIPS\.dropped\]/.test(render) && !/떨어진 프레임/.test(render) &&
  /groups\.push\(\["네트워크", \[\s*\["버퍼", i\.buffer, STATS_TIPS\.buffer\],\s*\["회선 속도"/.test(render),
  "패널: 비디오에 프레임 드랍, 네트워크 묶음에 버퍼·회선 속도(추정)");
// 줄 이름에 마우스를 올리면 짧은 설명(패널 밖 말풍선). 방송 쪽 프레임 드랍과 구분한다.
check(/dropped: "내 브라우저가 제때 그리지 못해 건너뛴 프레임[^"]*방송하는 쪽에서 버린 프레임은 세지 않습니다\."/.test(mixer) &&
  ["latency", "buffer", "bandwidth", "resolution", "fps", "videoBitrate", "gpu", "sampleRate"].every((k) => new RegExp(`\\b${k}: "`).test(mixer)) &&
  /class="cheese-stats-tip" data-stats-tip="\$\{tip\}"/.test(render) && !/title=/.test(render),
  "줄 이름 설명: 프레임 드랍(내 화면 쪽만 셈)·레이턴시·버퍼·회선·해상도·FPS·비트레이트·하드웨어 가속·샘플 속도");
// 패널은 폭 280px·세로 스크롤이라 말풍선을 패널 안에 그리면 잘린다 → 같은 플레이어 영역(root)에 둔다.
const showTip = fnSrc("showStatsTip");
check(/root\.appendChild\(tip\)/.test(showTip) && /Math\.min\(left, box\.width - w - 4\)/.test(showTip) &&
  /if \(top < 4\) top = at\.bottom - box\.top/.test(showTip),
  "말풍선은 패널 밖 플레이어 영역에, 줄 이름 위(모자라면 아래)·플레이어 안쪽으로 놓는다");
check(/bindStatsTips\(panel, root\);/.test(fnSrc("openStatsPanel")) && /hideStatsTip\(\);/.test(fnSrc("closeStatsPanel")) &&
  /addEventListener\("scroll", hideStatsTip/.test(fnSrc("bindStatsTips")),
  "패널을 열 때 말풍선을 붙이고, 닫거나 스크롤하면 숨긴다");
const css = fs.readFileSync(path.join(__dirname, "../src/audioMixer.css"), "utf8");
check(/\.cheese-stream-stats-tip \{[^}]*z-index: 2147483647;[^}]*background: rgba\(20, 24, 34, 0\.96\);[^}]*pointer-events: none;/.test(css),
  "말풍선은 패널 위, 믹서 말풍선과 같은 모양, 마우스를 가로막지 않는다");
check(/버퍼 \$\{ahead\.toFixed\(1\)\}초/.test(fnSrc("updateLatencyPlaceholder")), "채팅 입력창 지연 표시에 버퍼를 함께 보인다");
check(!/sessionId|Session ID/.test(render), "재생 세션 식별자는 보이지 않는다");
// 실측: 라이브 버퍼는 약 1초마다 1.2→2.3초 톱니. 1초 간격으로 재면 같은 자리만 재서 한 값에 멈춰 보였다.
check(/const STATS_REFRESH_MS = 500;/.test(mixer), "패널은 치지직 재생 통계처럼 0.5초마다 다시 잰다");
check(/statsMissStreak \* STATS_REFRESH_MS >= 3000/.test(mixer), "영상이 안 잡혀 닫는 기준은 그대로 약 3초");
check(/if \(panel\.__cheeseStatsLayout !== layout\)/.test(render) && /if \(cell\.textContent !== text\) cell\.textContent = text;/.test(render),
  "줄 구성이 그대로면 값 글자만 바꾼다(통째로 다시 그리면 띄워 둔 설명이 사라진다)");
check(/const LATENCY_PLACEHOLDER_REFRESH_MS = 500;/.test(mixer) &&
  /setInterval\(updateLatencyPlaceholder, LATENCY_PLACEHOLDER_REFRESH_MS\)/.test(mixer),
  "채팅 입력창 지연·버퍼 문구도 0.5초마다 고친다");
check(/Date\.now\(\) - lastLiveLatencyAt < 1500/.test(fnSrc("measureLatencyAndBuffer")) &&
  /measureLatencyAndBuffer\(latencyPlaceholderBuffer\)/.test(fnSrc("updateLatencyPlaceholder")),
  "지연은 1.5초 안에 잰 값을 다시 써서 플레이어 찾기를 더 자주 하지 않는다");

// 멀티뷰 통합 스트림 정보: 버퍼 열(치지직 재생 통계가 있어 회선 속도·프레임 드랍은 넣지 않는다).
{
  const watch = fs.readFileSync(path.join(__dirname, "..", "src/multiviewWatch.js"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "..", "multiviewWatch.html"), "utf8");
  check(/const bufferSec = bufferAheadSeconds\(video\);[\s\S]{0,120}bufferSec: Number\.isFinite\(bufferSec\) \? bufferSec : null,/.test(fnSrc("getStreamStatsSnapshot")),
    "멀티뷰 칸은 스트림 정보 패널과 같은 버퍼 값을 보낸다(0초도 보냄)");
  check(/bufferSec: num\(raw\.bufferSec\)/.test(watch) && /`<td>\$\{fmtBuffer\(st\.bufferSec\)\}<\/td>`/.test(watch) &&
    /<th class="mv-stats-tip" data-tooltip="[^"]+">지연<\/th><th class="mv-stats-tip" data-tooltip="[^"]+">버퍼<\/th><th class="mv-stats-tip" data-tooltip="[^"]+">따라잡기<\/th>/.test(html) && /colspan="6" class="mv-stats-state"/.test(watch),
    "멀티뷰 스트림 정보 표: 지연 옆에 버퍼 열, 지연·버퍼·따라잡기 머리글에 짧은 설명");
  check(/const STATS_POLL_MS = 750;/.test(watch),
    "멀티뷰 통계는 0.75초마다(1초면 약 1초 톱니의 같은 자리만 재서 버퍼가 멈춘다)");
}

// 치지직 재생 통계처럼 플레이어 위 반투명 창: 머리줄 끌기·모서리 크기·플레이어 안쪽 맞춤·자리 기억, 바깥을 눌러도 안 닫힘.
// 실제 다시보기에서 끌기·크기·작은 플레이어 맞춤·다시 열기 자리·두 번 눌러 처음 자리를 헤드리스로 확인했다.
{
  const open = fnSrc("openStatsPanel");
  check(/data-stats-drag/.test(open) && /data-stats-resize/.test(open) && /bindStatsDrag\(panel\);/.test(open) &&
    !/keepControlsVisible/.test(open), "스트림 정보: 끌기·크기 손잡이, 컨트롤 바는 붙잡지 않는다");
  check(/for \(const type of \["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "contextmenu"\]\)/.test(open),
    "창 안 누름은 플레이어로 보내지 않는다(재생/일시정지·전체 화면)");
  const position = fnSrc("positionStatsPanel");
  check(/rw - pw - edge/.test(position) && /rh - ph - edge/.test(position), "플레이어 안쪽으로 맞춘다");
  check(/const STATS_RECT_KEY = "cheeseStreamStats\.rect";/.test(mixer) && /saveStatsRect\(\);/.test(fnSrc("bindStatsDrag")), "자리·크기를 기억한다");
  check(/바깥을 눌러도 닫지 않는다/.test(mixer) && !/!e\.target\.closest\?\.\(`#\$\{STATS_PANEL_ID\}`\)/.test(mixer), "바깥을 눌러도 닫지 않는다");
  check(/\.cheese-stream-stats-panel \{[^}]*background: rgb\(10 12 18 \/ 66%\);/.test(css), "배경은 반투명");
}

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
