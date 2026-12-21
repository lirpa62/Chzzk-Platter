// 방송 중 프로필 테두리 사용자 지정: ::before 로 그리는 링의 색도 바꾼다.
//
// 실측(2026-11-13): 사이드바·채널 홈·시청 화면 채널 아이콘은 방송 중 링을 ::before(가운데를 mask 로
// 뚫은 그라디언트)로 그려, 요소 배경을 바꿔도 원래 색(#00ffa3→#027f80)이 위에 덮여 보였다.
// 검색·팔로잉 채널 탭은 예전처럼 요소 배경으로 그린다. 배너 프로필의 ::before 는 어둡게 덮는 막이다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const content = read("src/content.js");
const css = read("src/content.css");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const fnSrc = (src, name) => {
  const at = src.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, name);
  return src.slice(at, src.indexOf("\n  }\n", at) + 4);
};

{
  const attrs = new Map();
  const make = (name, before) => ({
    name, before,
    getAttribute: (k) => attrs.get(`${name}:${k}`) ?? null,
    setAttribute: (k, v) => attrs.set(`${name}:${k}`, v),
  });
  const ring = { content: '""', maskImage: "linear-gradient(#fff 0px, #fff 0px), linear-gradient(#fff 0px, #fff 0px)", backgroundImage: "linear-gradient(rgb(0, 255, 163) 0%, rgb(2, 127, 128) 100%)" };
  const dimmer = { content: '""', maskImage: "none", backgroundImage: "none" };
  const els = [make("sidebar", ring), make("banner", dimmer), make("old", { content: "none", maskImage: "none", backgroundImage: "none" })];
  let selector = "";
  const ctx = {
    IS_TOP_FRAME: true,
    channelLiveProfileBackground: { enabled: true },
    CHANNEL_LIVE_RING_ATTR: "data-cheese-live-ring",
    isChannelProfileRadiusExcluded: () => false,
    getComputedStyle: (el, pseudo) => (pseudo === "::before" ? el.before : {}),
    document: { querySelectorAll: (sel) => { selector = sel; return els; } },
  };
  vm.runInNewContext(`${fnSrc(content, "markChannelLiveRingBefore")} this.mark = markChannelLiveRingBefore;`, vm.createContext(ctx));
  ctx.mark();
  check(attrs.get("sidebar:data-cheese-live-ring") === "before", "가운데를 뚫은 그라디언트 ::before 는 링으로 표시한다");
  check(attrs.get("banner:data-cheese-live-ring") === "none" && attrs.get("old:data-cheese-live-ring") === "none",
    "덮는 막 ::before 나 ::before 가 없는 예전 방식은 링으로 보지 않는다");
  check(/:not\(\[data-cheese-live-ring\]\)/.test(selector), "한 번 잰 요소는 다시 재지 않는다");
  attrs.clear();
  ctx.channelLiveProfileBackground.enabled = false;
  ctx.mark();
  check(attrs.size === 0, "사용자 지정을 끄면 재지 않는다");
  check(/\[data-cheese-live-ring="before"\]\[class\*="_is_live_"\]::before \{\s*background: linear-gradient\(\s*var\(--cheese-channel-live-profile-angle\)/.test(css),
    "CSS: ::before 링의 색을 사용자 색으로 바꾼다");
  check(/\.cheese-channel-profile-radius-target\[class\*="_is_live_"\]:not\(\s*\[data-cheese-live-ring="before"\]\s*\)/.test(css),
    "CSS: ::before 링 요소에는 요소 배경 링을 겹쳐 그리지 않는다");
  check(/markChannelLiveRingBefore\(root\);\n  \}\n\n  \/\/ 치지직은 방송 중 링을/.test(content) &&
    /markChannelProfileRadiusTargets\(document\);/.test(content) &&
    /"--cheese-channel-live-profile-end",[\s\S]{0,120}\);\n    markChannelLiveRingBefore\(\);/.test(content),
    "새로 그린 프로필(페이지 갱신)과 설정을 켤 때 링을 잰다");
}


console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
