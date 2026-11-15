// 전용 팔로잉: 갱신 주기마다 방송 중 프로필 링이 치지직 색으로 돌아가지 않는다(사용자 지정 링 색).
// 실기기 로그(2026-11-14, 70초): 목록을 다시 그릴 때마다 방송 중 프로필 11~12개의 표식(data-cheese-live-ring)이
//   모두 사라지고 링이 치지직 색(#00ffa3→#027f80)으로 돌아갔다. 다른 페이지 변화로 init 이 돈 48초에만 잠깐 되돌아옴.
// 원인: 링 색은 표식이 있어야 칠해지는데, 이 목록 안 변화는 '확장이 만든 변화'라 init(표식 붙이기)이 돌지 않았다.
const fs = require("node:fs");
const path = require("node:path");
const SRC = fs.readFileSync(path.join(__dirname, "../src/content.js"), "utf8");
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
const at = SRC.indexOf("  function renderCustomFollowList(");
const fn = SRC.slice(at, SRC.indexOf("\n  }\n", at));
check(/applyCustomFollowHtml\(ourNav, parts\.join\(""\)\);[\s\S]*?ensurePopupPlayerDraggable\(\);[\s\S]*?markChannelLiveRingBefore\(\);\s*$/.test(fn),
  "목록을 그린 직후 같은 작업 안에서 방송 중 링 표식을 붙인다");
check(/표시할 채널이 없습니다\.<\/div>`,\s*\);\s*markChannelLiveRingBefore\(\);/.test(fn), "채널이 없고 그룹만 그릴 때도");
check(SRC.includes('"#cheese-custom-follow",'), "(전제) 이 목록 안 변화는 init 을 깨우지 않는다 — 그래서 직접 붙여야 한다");
if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
