// 오디오 믹서·비디오 필터 프리셋 추가를 간단하게: 저장 창 하나(이름만, 이름 미리 채움, 고친 원본이 내 프리셋이면
// 덮어쓰기), 내장 프리셋 '복제'(이름 끝 '+', 고치면 그 프리셋에 바로 저장), 이름 바꾸기 창의 '값 고치기'.
// 예전 흐름(이름+고급/전문가 고르기 → 저장·취소 상태)은 남아 있지 않아야 한다.
// 이름 칸 Enter 는 창 단계에서 처리한다(플레이어 단축키를 막느라 전파를 끊어 패널 듣기에 닿지 않았다).
// 실제 다시보기에서 복제·바로 저장·덮어쓰기·Enter 저장을 헤드리스로 확인했다.
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");
const pick = (source, re, label) => {
  const m = source.match(re);
  assert.ok(m, `${label} 를 찾지 못함`);
  return m[0];
};

for (const [file, prefix] of [["src/audioMixer.js", "cheese-mixer"], ["src/videoFilter.js", "cheese-vf"]]) {
  const src = read(file);
  // 예전 흐름이 남지 않았다
  for (const gone of ["customDraft", "draftBackup", "customCreatorOpen", "custom-create-start", "custom-draft-save", "data-custom-new-name", "renderCustomPresetCreator", "beginCustomPreset"]) {
    assert.ok(!src.includes(gone), `${file}: ${gone} 가 남아 있다`);
  }
  // 커스텀 탭 '프리셋 추가' = 헤드와 같은 저장 창
  assert.match(src, /if \(action === "custom-new"\) \{\s*openQuickSaveModal\(\);/, `${file}: 커스텀 탭 추가도 저장 창`);
  assert.match(src, /data-action="quicksave-overwrite"/, `${file}: 덮어쓰기`);
  assert.match(src, /value="\$\{escapeAttribute\(suggestedPresetName\(\)\)\}"/, `${file}: 이름 미리 채움`);
  assert.match(src, new RegExp(`class="${prefix}-preset-copy" data-action="preset-duplicate"`), `${file}: 내장 프리셋 복제 버튼`);
  assert.match(src, /data-action="custom-edit-live"/, `${file}: 이름 바꾸기 창의 값 고치기`);
  assert.match(src, /if \(writeLiveEdit\(\)\) return;/, `${file}: 고치는 중이면 그 프리셋에 담는다`);
  assert.match(src, /function closePanel\(\) \{\s*stopLiveEdit\(\);/, `${file}: 패널을 닫으면 바로 고치기를 끝낸다`);
  // 이름 칸 Enter·Esc 는 창 단계에서, 한글 조합 중에는 저장하지 않는다
  assert.match(src, /e\.stopImmediatePropagation\(\);\s*if \(e\.type === "keydown"\) handlePresetNameKey\(e\);/, `${file}: 창 단계에서 Enter 처리`);
  assert.match(src, /if \(!panel \|\| e\.isComposing \|\| e\.keyCode === 229\) return;/, `${file}: 조합 중 Enter 무시`);

  // 이름 맞추기(7자 한도에서 붙이는 표시가 잘리지 않게)
  const ctx = { CUSTOM_PRESET_NAME_MAX_LENGTH: 7, state: { customPresets: [] } };
  vm.createContext(ctx);
  vm.runInContext(`
    ${pick(src, /function normalizePresetName\(value\) \{[\s\S]*?\n  \}\n/, "normalizePresetName")}
    function normalizeCustomPresets(v) { return Array.isArray(v) ? v : []; }
    ${pick(src, /function fitPresetName\(base, tail = ""\) \{[\s\S]*?\n  \}\n/, "fitPresetName")}
    ${pick(src, /function uniquePresetName\(base, tail = ""\) \{[\s\S]*?\n  \}\n/, "uniquePresetName")}
    this.unique = uniquePresetName;`, ctx);
  assert.equal(ctx.unique("저챗·라디오", "+"), "저챗·라디오+");
  assert.equal(ctx.unique("음악 균형 강화", "+"), "음악 균형+", "7자에 맞춰 줄이고 끝 공백은 뗀다");
  assert.ok(ctx.unique("아주아주아주긴이름", "+").length <= 7 && ctx.unique("아주아주아주긴이름", "+").endsWith("+"), "긴 이름은 줄이고 '+'는 남긴다");
  ctx.state.customPresets = [{ name: "저챗·라디오+" }];
  assert.equal(ctx.unique("저챗·라디오", "+"), "저챗·라디+2", "겹치면 번호(7자 안)");
}

// 믹서는 '바로 고치기' 중에 프리셋 목록을 슬라이더마다 저장하지 않는다(손을 뗀 뒤 한 번).
assert.match(read("src/audioMixer.js"), /liveSaveTimer = window\.setTimeout\(flushLivePresetSave, 600\);/);
console.log("전부 통과");
