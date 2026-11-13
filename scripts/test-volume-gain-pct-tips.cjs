// 볼륨·게인 % 표시가 두 곳에 겹쳐 보이지 않게 한다.
//
// 1) 게인 막대 위 휠: '게인 % 표시'가 켜져 있으면 막대 위 % 툴팁만 보이고 버튼 위 '게인 N%' 말풍선은 띄우지 않는다.
//    헤드리스(믹서 켬): 막대 휠 → 말풍선 없음·막대 툴팁 105%, 믹서 버튼 휠은 예전처럼 말풍선.
// 2) 볼륨 아이콘 호버: 치지직 말풍선('음소거 (m)')과 슬라이더 위 % 툴팁이 겹쳤다(헤드리스 실측).
//    아이콘 위에서는 우리 툴팁을 숨기고 치지직 말풍선 뒤에 ' · 30%'를 붙인다(슬라이더로 옮기면 다시 보임).
//    글자는 플레이어가 음소거 상태에 따라 바꾸므로 속성 + CSS ::after 로만 붙인다.
const fs = require("node:fs");
const path = require("node:path");
const SRC = fs.readFileSync(path.join(__dirname, "../src/audioMixer.js"), "utf8");
const CSS = fs.readFileSync(path.join(__dirname, "../src/audioMixer.css"), "utf8");
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
const fn = (name) => {
  const at = SRC.indexOf(`  function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  return SRC.slice(at, SRC.indexOf("\n  }\n", at));
};
const nudge = fn("nudgeGain");
check(/function nudgeGain\(direction, \{ quiet = false \} = \{\}\)/.test(nudge) &&
  (nudge.match(/if \(!quiet\) showPresetOsd\(/g) || []).length === 2, "nudgeGain 은 quiet 면 '게인 N%' 말풍선을 띄우지 않는다");
check(/nudgeGain\(direction, \{ quiet: gainPctOn \}\);\s*if \(gainPctOn\) showGainTooltip\(slider\);/.test(SRC),
  "게인 막대 휠: % 표시가 켜져 있으면 막대 툴팁만");
check(/\} else if \(mixerWheelAction === "gain"\) nudgeGain\(direction\);/.test(SRC), "믹서 버튼 휠은 예전처럼 말풍선");
const over = fn("onVolumePointerOver");
check(/if \(isVolumeIconTarget\(e\.target\)\) \{[\s\S]*syncVolumeButtonTip\(wrap\);\s*hideVolumeTooltipNow\(wrap\);\s*return;/.test(over),
  "볼륨 아이콘 위: 우리 툴팁을 숨기고 치지직 말풍선에 % 를 붙인다");
check(/volumeTooltipHovering = true;\s*showVolumeTooltip\(wrap\);/.test(over), "슬라이더 위: 예전처럼 우리 툴팁");
const sync = fn("syncVolumeButtonTip");
check(/\.pzp-pc__volume-button \.pzp-button__tooltip/.test(sync) && /if \(!volumePctOn \|\| !slider\) \{\s*tip\.removeAttribute\("data-cheese-vol-pct"\);/.test(sync) &&
  !/textContent =/.test(sync), "치지직 글자는 건드리지 않고 속성으로만, '볼륨 % 표시'를 끄면 뗀다");
check(/syncVolumeButtonTip\(anchor\);/.test(fn("ensureVolumeTooltip")), "볼륨이 바뀌면(aria-valuenow) 말풍선 % 도 바뀐다");
check(/\.pzp-pc__volume-button \.pzp-button__tooltip\[data-cheese-vol-pct\]::after \{\s*content: " · " attr\(data-cheese-vol-pct\);/.test(CSS),
  "CSS: '음소거 (m) · 30%'");
if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
