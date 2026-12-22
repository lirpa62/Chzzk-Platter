// '끈 버튼은 단축키도 끄기'를 껐을 때(표시만 숨김): 되살린 버튼은 CSS 로 꼭 가려지고,
// 다시보기 '사용' 스위치인 재생 속도·구간 반복은 끄면 버튼까지 꺼진다.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const CONTENT = read("src/content.js");
const CSS = read("src/content.css");
let failed = 0;
const check = (cond, label) => {
  console.log((cond ? "  PASS " : "  FAIL ") + label);
  if (!cond) failed += 1;
};
const pick = (re) => CONTENT.match(re)[0];
const code =
  pick(/  function getEffectiveFeatureFlags\(\) \{[\s\S]*?\n  \}\n/) +
  pick(/  const PLAYER_HIDE_ONLY_FLAGS = \[[\s\S]*?\n  \];\n/) +
  pick(/  function applyPlayerHideOnlyClasses\(\) \{[\s\S]*?\n  \}\n/);

function run(playerDisableHidden, featureFlags) {
  const classes = new Set();
  const sandbox = {
    playerDisableHidden,
    featureFlags,
    IS_MULTIVIEW_CHAT_FRAME: false,
    IS_MULTIVIEW_FRAME: false,
    IS_POPUP_PLAYER_FRAME: false,
    document: { documentElement: { classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) } } },
  };
  vm.runInNewContext(`${code}; applyPlayerHideOnlyClasses(); out = { flags: getEffectiveFeatureFlags(), keys: PLAYER_HIDE_ONLY_FLAGS };`, sandbox);
  return { ...sandbox.out, classes };
}

for (const disable of [true, false]) {
  const off = run(disable, { speedButton: true, abLoopButton: true });
  check(off.flags.speedButton === true && off.flags.abLoopButton === true,
    `단축키도 끄기 ${disable ? "켬" : "끔"}: 끈 재생 속도·구간 반복은 만들지 않는다`);
  const on = run(disable, { speedButton: false, abLoopButton: false });
  check(on.flags.speedButton === false && on.flags.abLoopButton === false,
    `단축키도 끄기 ${disable ? "켬" : "끔"}: 켠 재생 속도·구간 반복은 만든다`);
}
const hideOnly = run(false, { audioMixer: true, streamStats: true });
check(hideOnly.flags.audioMixer === false && hideOnly.classes.has("cheese-player-hide-audioMixer"),
  "표시만 숨김: 믹서는 기능을 살리고 CSS 로 가린다");
const missing = [...hideOnly.keys].filter((key) => !new RegExp(`html\\.cheese-player-hide-${key}\\s`).test(CSS));
check(missing.length === 0, `되살리는 버튼마다 가리는 CSS 규칙이 있다(빠짐: ${missing.join(", ") || "없음"})`);
console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
process.exit(failed ? 1 : 0);
