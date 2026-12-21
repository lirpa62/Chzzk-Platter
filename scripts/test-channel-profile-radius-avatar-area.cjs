// 채널 프로필 모서리: 홈 추천 채널 카드(_card_ > _avatar_area_ > img._avatar_)에도 적용한다.
//
// 증상: 방송 중 링 색(테두리 색상)은 바뀌는데 모서리는 그대로 둥글었다.
// 원인: 카드 링크(_link_)가 카드 전체를 덮는 형제 요소라 '링크 안·_profile_·_thumbnail_' 규칙에 걸리지 않았다.
//   링 색은 markChannelLiveRingBefore 가 [class*="_avatar"] 로 따로 찾아 바뀌었다.
// 치지직 CSS 실측: _avatar_area_{border-radius:50%} > img{border-radius:inherit},
//   LIVE 배지 bottom:-4px·기념일 폭죽 top:-16px 로 칸 밖에 걸친다 → 칸을 자르면 안 된다.
const fs = require("node:fs");
const path = require("node:path");

const SRC = fs.readFileSync(path.join(__dirname, "../src/content.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "../src/content.css"), "utf8");
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
// 표식을 붙이는 반복문은 applyChannelProfileRadius 에서 root 를 받는 함수로 옮겼다(사이드바 새 줄에도 쓴다).
const at = SRC.indexOf("  function markChannelProfileRadiusTargets(");
const apply = SRC.slice(at, SRC.indexOf("\n  }\n", at));

check(/'div\[class\*="_avatar_area_"\]:not\(\.cheese-channel-profile-radius-target\)'/.test(apply),
  "홈 추천 채널 카드의 프로필 칸(_avatar_area_)을 찾는다");
check(/:scope > img\[class\*="_avatar_"\]/.test(apply) && /isChannelProfileRadiusExcluded\(area\)/.test(apply),
  "칸 바로 아래 프로필 이미지가 있을 때만, 채팅 등 제외 구역은 빼고 붙인다");
check(/area\.classList\.add\(\s*CHANNEL_PROFILE_RADIUS_TARGET_CLASS,\s*CHANNEL_PROFILE_UNCLIPPED_TARGET_CLASS,?\s*\)/.test(apply),
  "모서리 대상 + 칸을 자르지 않는 표시를 함께 붙인다");
check(/const CHANNEL_PROFILE_UNCLIPPED_TARGET_CLASS =\s*"cheese-channel-profile-unclipped-target";/.test(SRC), "자르지 않는 표시 클래스");
check(/html\.cheese-channel-profile-radius-enabled\s*\.cheese-channel-profile-unclipped-target \{\s*overflow: visible !important;/.test(CSS),
  "그 칸은 overflow visible 이라 LIVE 배지·기념일 폭죽이 잘리지 않는다");

// 사이드바 프로필 링은 ::before 로 상자 바깥(-2px)까지 그리고 호버 때 1px → 3px 로 두꺼워진다. 래퍼를 자르면
// 호버해도 링이 커지지 않았다(헤드리스: 모서리 옵션을 켜면 호버 링 = 평소 링). 이미지가 바로 아래면 자르지 않는다.
check(/html\.cheese-channel-profile-radius-enabled\s*#sidebar\s*\.cheese-channel-profile-radius-target:not\(a\):has\(> img\) \{\s*overflow: visible !important;/.test(CSS),
  "사이드바 프로필(이미지가 바로 아래)은 자르지 않아 호버 링이 커진다");

if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
