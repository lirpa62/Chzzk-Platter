// 자동 갱신 주기 '커스텀' 버튼: 저장값이 끔·30·60 이어도 커스텀을 고를 수 있다.
// 증상: 전용 팔로잉 목록 자동 갱신 주기를 끔·30·60 으로 둔 뒤 설정을 다시 열어 커스텀을 누르면 입력값이 30 으로 바뀌고
//   '30초' 버튼이 켜져 커스텀이 골라지지 않았다(입력값을 바꾼 뒤에야 골라짐).
// 원인: 커스텀 기본값(30)이 프리셋과 같았고, 활성 버튼을 값으로만 정했다.
const fs = require("node:fs");
const path = require("node:path");
const SRC = fs.readFileSync(path.join(__dirname, "../src/settings.js"), "utf8");
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
const preset = (name) => JSON.parse(SRC.match(new RegExp(`const ${name} = (\\[[^\\]]*\\]);`))[1]);
const def = (name) => Number(SRC.match(new RegExp(`const ${name} = (\\d+);`))[1]);
check(!preset("CF_REFRESH_PRESETS").includes(def("CF_REFRESH_CUSTOM_DEFAULT")), "전용 팔로잉: 커스텀 기본값이 프리셋과 겹치지 않는다");
check(!preset("FOLLOW_PRESETS").includes(def("FOLLOW_CUSTOM_DEFAULT")), "팔로우 갱신: 커스텀 기본값이 프리셋과 겹치지 않는다");
check(/if \(cfRefreshCustomSec && CF_REFRESH_PRESETS\.includes\(typed\)\) \{\s*cfRefreshCustomSec\.value = String\(CF_REFRESH_CUSTOM_DEFAULT\);/.test(SRC),
  "전용 팔로잉: 입력칸이 프리셋 값이면 커스텀 기본값으로 바꿔 커스텀이 골라진다");
check(/if \(followCustomSec && FOLLOW_PRESETS\.includes\(Math\.round\(Number\(followCustomSec\.value\)\)\)\) \{\s*followCustomSec\.value = String\(FOLLOW_CUSTOM_DEFAULT\);/.test(SRC),
  "팔로우 갱신: 같은 처리");
if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
