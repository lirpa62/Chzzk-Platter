// 말풍선 붙잡기(keepControlsAlive)를 놓을 때 재생바 숨김을 치지직에 돌려준다.
//
// 증상: 믹서 버튼 휠로 게인을 바꾼 직후('게인 n%' 말풍선이 떠 있는 동안) 마우스를 플레이어 밖으로 빼면 재생바가 내려가지 않았다.
// 헤드리스 실측(라이브, 2026-11-14) 재생바 클래스(pzp-pc--controls) 시간순:
//   고치기 전: 뺀 순간 치지직이 뗌(823ms) → 2ms 뒤 말풍선 붙잡기가 되붙임 → 7초 뒤에도 그대로.
//   휠 없이 빼면 0.5초 안에 내려감. 휠 뒤 2초 기다렸다 빼도 남았다(그 사이 치지직 자동 숨김을 되살림).
//   고친 뒤: 말풍선이 끝나는 1.9초쯤 떼어짐. 휠 뒤 플레이어 위에서 계속 움직이면 치지직 규칙대로 남고, 빼면 바로 내려감.
const fs = require("node:fs");
const path = require("node:path");
const SRC = fs.readFileSync(path.join(__dirname, "../src/audioMixer.js"), "utf8");
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
const at = SRC.indexOf("  function keepControlsAlive(on) {");
const fn = SRC.slice(at, SRC.indexOf("\n  }\n", at));
check(at > 0, "keepControlsAlive 를 찾았다");
check((fn.match(/controlsRestoredByUs\.set\(player, performance\.now\(\)\)/g) || []).length === 2,
  "붙잡는 동안 우리가 되살린 때를 남긴다(처음 붙일 때·치지직이 뗀 것을 되붙일 때)");
check(/const restoredAt = controlsRestoredByUs\.get\(player\);\s*if \(!restoredAt \|\| playerPointerMovedAt > restoredAt\) return;/.test(fn),
  "되살린 적이 없거나, 그 뒤 플레이어 위에서 움직였으면 치지직에 맡긴다");
check(/if \(controlsHolders\.size > 0 \|\| seekBarHovered \|\| seekBarDragging\) return;\s*controlsRestoredByUs\.delete\(player\);\s*player\.classList\.remove\(CONTROLS_CLASS\);/.test(fn),
  "다른 붙잡기(패널·되감기 바)가 없을 때만 숨김을 돌려준다");
check(/if \(e\.target\?\.closest\?\.\("\.pzp-pc"\)\) playerPointerMovedAt = performance\.now\(\);/.test(SRC),
  "플레이어 위 포인터 움직임 시각을 따로 센다(패널 붙잡기와 달리 controlsRoot 가 없다)");
if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
