// 팔로잉 라이브 미리보기: 회선이 버틸 수 있는 화질로 시작하고, 그 뒤는 hls.js 가 오르내리게 둔다.
//
// 예전에는 1080p 로 시작해 고정했다. 2초 조각 하나가 1.7~2.1MB(1080p 8.4Mbps)라 첫 화면까지 Slow 4G 15초
// (그중 첫 조각 12초), Fast 4G 3초가 걸렸다. 같은 조각이 360p 는 약 0.2MB, 720p 는 약 0.8MB 다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const content = fs.readFileSync(path.join(__dirname, "..", "src/content.js"), "utf8");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const fnSrc = (name) => {
  const found = content.match(new RegExp(`\\n  function ${name}\\(`));
  assert.ok(found, name);
  return content.slice(found.index, content.indexOf("\n  }\n", found.index) + 4);
};
const constSrc = (name) => {
  const found = content.match(new RegExp(`\\n  const ${name} = [^;]+;`));
  assert.ok(found, name);
  return found[0];
};

const ctx = vm.createContext({ Date, Number, Math });
vm.runInContext(`
  ${constSrc("FOLLOW_PREVIEW_BANDWIDTH_TTL_MS")}
  ${constSrc("FOLLOW_PREVIEW_BANDWIDTH_SAFETY")}
  let followPreviewBandwidthBps = 0;
  let followPreviewBandwidthAt = 0;
  const navigator = { connection: null };
  ${fnSrc("rememberFollowPreviewBandwidth")}
  ${fnSrc("getFollowPreviewBandwidthBps")}
  ${fnSrc("pickFollowPreviewStartLevel")}
  this.remember = rememberFollowPreviewBandwidth;
  this.bps = getFollowPreviewBandwidthBps;
  this.pick = pickFollowPreviewStartLevel;
  this.setDownlink = (d) => { navigator.connection = d == null ? null : { downlink: d }; };
  this.reset = () => { followPreviewBandwidthBps = 0; followPreviewBandwidthAt = 0; };
`, ctx);

// 치지직 마스터 플레이리스트 순서(실측): 720p, 480p, 360p, 144p, 1080p
const levels = [
  { height: 720, bitrate: 3192000 },
  { height: 480, bitrate: 1692000 },
  { height: 360, bitrate: 696000 },
  { height: 144, bitrate: 192000 },
  { height: 1080, bitrate: 8384000 },
];
const h = (i) => levels[i].height;

check(h(ctx.pick(levels, 0)) === 1080, "회선을 모르면 지금처럼 가장 높은 화질(1080p)로 시작한다");
check(h(ctx.pick(levels, 20e6)) === 1080, "빠른 회선이면 1080p 로 시작한다");
check(h(ctx.pick(levels, 8.1e6)) === 720, "Fast 4G(8.1Mbps)는 720p — 1080p(8.4Mbps)는 이어 받지 못한다");
check(h(ctx.pick(levels, 1.45e6)) === 360, "Slow 4G(1.45Mbps)는 360p");
check(h(ctx.pick(levels, 100e3)) === 144, "어느 화질도 안 들면 가장 낮은 화질");
check(ctx.pick([{ height: 720, bitrate: 3e6 }, { height: 720, bitrate: 5e6 }], 6e6) === 1, "같은 높이면 비트레이트가 높은 쪽");

ctx.reset();
ctx.setDownlink(null);
check(ctx.bps() === 0, "브라우저 추정도 없으면 0(가장 높은 화질)");
ctx.setDownlink(10);
check(ctx.bps() === 0, "downlink 10Mbps 는 상한에서 잘린 값이라 '빠름'으로 본다");
ctx.setDownlink(1.45);
check(ctx.bps() === 1.45e6, "브라우저 추정(Mbps)을 쓴다");
ctx.remember(5e6);
check(ctx.bps() === 4e6, "직전 미리보기에서 잰 값이 있으면 그 8할을 먼저 쓴다");
ctx.remember(NaN);
ctx.remember(0);
check(ctx.bps() === 4e6, "잘못된 값은 기억하지 않는다");

const attach = fnSrc("attachFollowPreviewSource");
check(/hls\.startLevel = pickFollowPreviewStartLevel\(\s*levels,\s*getFollowPreviewBandwidthBps\(\),?\s*\)/.test(attach), "목록을 받으면 회선에 맞춘 화질로 시작한다");
check(!/hls\.currentLevel\s*=/.test(attach), "화질을 고정하지 않는다(재생 중 hls.js 가 오르내림)");
check(/Hls\.Events\.FRAG_LOADED[\s\S]{0,80}rememberFollowPreviewBandwidth\(hls\.bandwidthEstimate\)/.test(attach), "받은 조각으로 잰 회선 속도를 다음 미리보기에 쓴다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
