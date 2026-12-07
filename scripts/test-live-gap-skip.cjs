// 라이브: 받아 둔 구간 사이 빈틈에서 멈추면 다음 구간으로 건너뛰는지(audioMixer.js 의 gapTick 을 떼어 vm 으로 돌린다).
// 실측 모양: 재생 위치가 첫 구간 끝(앞쪽 0초), 21초 앞에 16초짜리 다음 구간, readyState 2, 위치 그대로.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = fs.readFileSync(path.join(__dirname, "..", "src/audioMixer.js"), "utf8");
const from = src.indexOf("  const GAP_MIN_MS");
const to = src.indexOf("  window.setInterval(gapTick, 1000);");
let fails = 0;
const ok = (cond, label) => {
  console.log(`  ${cond ? "PASS" : "FAIL"} ${label}`);
  if (!cond) fails += 1;
};
if (from < 0 || to < from) {
  console.log("  FAIL 빈틈 건너뛰기 구간을 찾지 못했다");
  process.exit(1);
}

function makeCtx(rangeList, t) {
  const video = {
    paused: false, ended: false, seeking: false, readyState: 2, currentTime: t,
    buffered: { length: rangeList.length, start: (i) => rangeList[i][0], end: (i) => rangeList[i][1] },
  };
  const ctx = {
    video,
    now: 1_000_000,
    path: "/live/" + "a".repeat(32),
    diag: [],
    ended: false,
  };
  ctx.Date = { now: () => ctx.now };
  ctx.location = { get pathname() { return ctx.path; } };
  ctx.findVideo = () => video;
  ctx.liveLooksEnded = () => ctx.ended;
  ctx.diagEvent = (kind, data) => ctx.diag.push([kind, data]);
  vm.createContext(ctx);
  vm.runInContext(`let ourSeekUntil = 0;\n${src.slice(from, to)}\nthis.tick = gapTick; this.next = bufferGapNextStart; this.seekUntil = () => ourSeekUntil;`, ctx);
  return ctx;
}
const run = (c, seconds) => {
  for (let s = 0; s < seconds; s += 1) {
    c.tick();
    c.now += 1000;
  }
};

console.log("[빈틈 건너뛰기]");
{
  const c = makeCtx([[3542.04, 3633.01], [3654.0, 3670.0]], 3633.01);
  ok(c.next(c.video) === 3654.0, "구간 끝에 서 있고 앞에 구간이 있으면 그 시작을 찾는다");
  run(c, 4);
  ok(c.video.currentTime === 3633.01, "4초 전에는 건드리지 않는다");
  run(c, 2);
  ok(Math.abs(c.video.currentTime - 3654.1) < 1e-9, `멈춘 지 4초 넘으면 다음 구간 시작으로(${c.video.currentTime})`);
  ok(c.diag.length === 1 && c.diag[0][0] === "gap-skip" && c.diag[0][1].v === 21, "진단 기록에 gap-skip 과 빈틈 크기");
  ok(c.seekUntil() > 0, "우리가 일으킨 seek 으로 표시(사용자 되감기로 보지 않음)");
}
{
  const c = makeCtx([[3542.04, 3640.0]], 3633.01);
  run(c, 10);
  ok(c.video.currentTime === 3633.01 && !c.diag.length, "구간 안에서 버퍼링 중이면 건드리지 않는다");
}
{
  const c = makeCtx([[3542.04, 3633.01]], 3633.01);
  run(c, 10);
  ok(c.video.currentTime === 3633.01 && !c.diag.length, "앞에 받아 둔 구간이 없으면(그냥 데이터를 기다림) 건드리지 않는다");
}
{
  const c = makeCtx([[3542.04, 3633.01], [3700.0, 3710.0]], 3633.01);
  run(c, 10);
  ok(c.video.currentTime === 3633.01, "빈틈이 60초보다 크면 건드리지 않는다");
}
{
  const c = makeCtx([[3542.04, 3633.01], [3654.0, 3670.0]], 3633.01);
  c.video.paused = true;
  run(c, 10);
  ok(c.video.currentTime === 3633.01, "일시정지는 건드리지 않는다");
  c.video.paused = false;
  c.ended = true;
  run(c, 10);
  ok(c.video.currentTime === 3633.01, "방송이 끝났으면 건드리지 않는다");
  c.ended = false;
  c.path = "/video/123";
  run(c, 10);
  ok(c.video.currentTime === 3633.01, "라이브가 아니면 건드리지 않는다");
}
{
  // 옮겨도 다시 굳으면 같은 자리에서 2번까지만
  const c = makeCtx([[3542.04, 3633.01], [3654.0, 3670.0]], 3633.01);
  const video = c.video;
  let sets = 0;
  let t = 3633.01;
  Object.defineProperty(video, "currentTime", { get: () => t, set: () => { sets += 1; } });
  run(c, 30);
  ok(sets === 2, `옮겨도 위치가 그대로면 2번까지만 시도(${sets})`);
}

console.log(fails ? `\n${fails} FAIL` : "\nALL PASS");
process.exit(fails ? 1 : 0);
