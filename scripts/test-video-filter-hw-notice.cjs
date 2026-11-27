// 비디오 필터 하드웨어 가속 안내: 가속이 꺼진 브라우저에서 필터를 켜면 프레임이 크게 떨어지는데,
// 예전에는 선명한 프리셋을 직접 고를 때만 안내해 버튼·Shift+V 로 켠 필터가 원인인 줄 알 수 없었다.
// - 가속 꺼짐: 보정이 걸린 필터가 켜질 때마다(자동 켜기는 탭에서 한 번)
// - 판정 불가: 선명도가 높을 때만 / 가속 켜짐·'원본' 프리셋·설정에서 끔: 안내하지 않는다
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const VF = read("src/videoFilter.js");
const C = read("src/content.js");
const S = read("src/settings.js");
const H = read("settings.html");
const fn = (src, name) => {
  const at = src.indexOf(`\n  function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  return src.slice(at, src.indexOf("\n  }\n", at) + 4);
};

let failed = 0;
const check = (ok, name) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed += 1;
};

function makeCtx({ gpu, sharpness = 30, effective = true, notice = true, enabled = true, continued = false } = {}) {
  const ctx = {
    toasts: [],
    accelContinuedThisTab: continued,
    videoFilterHwNotice: notice,
    SHARPEN_HEAVY_THRESHOLD: 30,
    state: { enabled, filters: { sharpness } },
    hasEffectiveFilter: () => effective,
    isGpuAccelerated: () => gpu,
    showHwToast: (accelOff) => ctx.toasts.push(accelOff),
  };
  vm.createContext(ctx);
  vm.runInContext(`let hwNoticeAutoShown = false;\n${fn(VF, "maybeShowHwNotice")}\nthis.notice = maybeShowHwNotice;`, ctx);
  return ctx;
}

console.log("[판정]");
{
  const c = makeCtx({ gpu: false, sharpness: 0 });
  c.notice();
  check(c.toasts.join() === "true", "가속 꺼짐: 선명도가 없어도 보정이 걸린 필터면 '가속 꺼짐' 안내");
  c.notice();
  check(c.toasts.length === 2, "가속 꺼짐: 켤 때마다 안내한다");
}
{
  const c = makeCtx({ gpu: false });
  c.notice({ auto: true });
  c.notice({ auto: true });
  check(c.toasts.length === 1, "페이지 진입 자동 켜기는 탭에서 한 번만");
  c.notice();
  check(c.toasts.length === 2, "자동 켜기 뒤에도 직접 켤 때는 안내한다");
}
{
  const c = makeCtx({ gpu: true });
  c.notice();
  check(c.toasts.length === 0, "가속 켜짐이면 안내하지 않는다");
}
{
  const lo = makeCtx({ gpu: null, sharpness: 12 });
  lo.notice();
  const hi = makeCtx({ gpu: null, sharpness: 30 });
  hi.notice();
  check(lo.toasts.length === 0 && hi.toasts.join() === "false", "판정 불가: 선명도가 높을 때만 '선명도' 안내");
}
{
  const c = makeCtx({ gpu: false, effective: false });
  c.notice();
  check(c.toasts.length === 0, "'원본'처럼 보정이 없으면 안내하지 않는다");
}
{
  const c = makeCtx({ gpu: false, notice: false });
  c.notice();
  check(c.toasts.length === 0, "설정에서 끄면 안내하지 않는다");
}
{
  const c = makeCtx({ gpu: false, enabled: false });
  c.notice();
  check(c.toasts.length === 0, "필터가 꺼져 있으면 안내하지 않는다");
}

{
  const c = makeCtx({ gpu: false, continued: true });
  c.notice();
  check(c.toasts.length === 0, "확인 카드에서 '그대로 켜기'를 고른 탭은 켠 뒤 안내를 다시 띄우지 않는다");
}

console.log("\n[켜기 전 확인 카드]");
function gateCtx({ gpu, notice = true, continued = false, effective = true } = {}) {
  const ctx = {
    calls: [],
    videoFilterHwNotice: notice,
    accelContinuedThisTab: continued,
    state: { filters: { mark: "now" } },
    hasEffectiveFilter: () => (ctx.state.filters.none ? false : effective),
    isGpuAccelerated: () => gpu,
    showAccelConfirm: (run) => ctx.calls.push(["card", run]),
  };
  vm.createContext(ctx);
  vm.runInContext([fn(VF, "filtersHaveEffect"), fn(VF, "needsAccelConfirm"), fn(VF, "runAfterAccelConfirm"),
    "this.gate = runAfterAccelConfirm; this.needs = needsAccelConfirm;"].join("\n"), ctx);
  return ctx;
}
{
  const c = gateCtx({ gpu: false });
  let ran = 0;
  const direct = c.gate(() => { ran += 1; });
  check(direct === false && ran === 0 && c.calls.length === 1, "가속 꺼짐이 확실하면 바로 켜지 않고 확인 카드를 띄운다");
  c.calls[0][1]();
  check(ran === 1, "카드에서 '그대로 켜기'를 고르면 미뤄 둔 켜기를 실행한다");
  check(c.state.filters.mark === "now", "다른 프리셋 값으로 판정해도 지금 필터 값을 바꾸지 않는다");
}
for (const [opts, name] of [
  [{ gpu: null }, "판정 불가(null)면 묻지 않고 켠다(가속이 켜진 사람까지 막지 않는다)"],
  [{ gpu: true }, "가속 켜짐이면 묻지 않는다"],
  [{ gpu: false, notice: false }, "설정에서 끄면 묻지 않는다"],
  [{ gpu: false, continued: true }, "이 탭에서 '그대로 켜기'를 고른 뒤에는 묻지 않는다"],
]) {
  const c = gateCtx(opts);
  let ran = 0;
  check(c.gate(() => { ran += 1; }) === true && ran === 1 && c.calls.length === 0, name);
}
{
  const c = gateCtx({ gpu: false });
  check(c.needs({ none: true }) === false && c.needs({}) === true, "켤 프리셋이 '원본'처럼 보정이 없으면 묻지 않는다");
}
{
  const card = fn(VF, "showAccelConfirm");
  check(/accelContinuedThisTab = true;/.test(card) && /data-vf-accel-remember[\s\S]*videoFilterHwNotice = false;[\s\S]*save-hw-notice/.test(card),
    "'그대로 켜기'는 이 탭 기억, '다음부터 묻지 않고 켜기'는 설정을 끈다");
  check(/브라우저를 다시 시작/.test(card), "가속 설정은 브라우저를 다시 시작해야 적용된다고 안내한다");
  check(/IS_FIREFOX \? "주소 복사" : "가속 설정 열기"/.test(card) && /type: "open-hw-settings"/.test(card), "Chrome 은 설정 열기, Firefox 는 주소 복사");
  check(/e\.key !== "Escape"/.test(card) && /pointerdown/.test(card), "Esc·카드 밖 누르기는 취소");
}

console.log("\n[켜는 경로]");
{
  const h = fn(VF, "handleButtonClick");
  check(/runAfterAccelConfirm\(\(\) => \{\s*setEnabled\(true\);\s*maybeShowHwNotice\(\); \/\/ 버튼·Shift\+V/.test(h), "버튼·Shift+V 로 켤 때(확인 카드 뒤)");
  check(/if \(isAccelConfirmOpen\(\)\) \{\s*closeAccelConfirm\(\);\s*return;/.test(h), "카드가 떠 있을 때 다시 누르면 닫는다");
}
check(/if \(userSelected && !state\.enabled && needsAccelConfirm\(presetSnapshot\(p\)\)\)/.test(fn(VF, "applyPreset")), "꺼진 필터를 프리셋으로 켤 때도 묻는다");
check(/applyCustomPresetConfirmed\(id\);/.test(VF) && /needsAccelConfirm\(cloneFilters\(saved\.filters\)\)/.test(fn(VF, "applyCustomPresetConfirmed")), "커스텀 프리셋으로 켤 때도 묻는다");
check(/if \(!state\.enabled\) \{[\s\S]*needsAccelConfirm\(filters\)[\s\S]*showAccelConfirm\(\(\) => cyclePreset\(direction\)\)/.test(fn(VF, "cyclePreset")), "휠로 프리셋을 바꿔 켤 때도 묻는다");
check(/if \(t\.checked && needsAccelConfirm\(\)\) \{\s*t\.checked = false;/.test(VF), "패널 전원 스위치는 확인 전까지 꺼진 채로 둔다");
check(/setEnabled\(true\);\n\s*maybeShowHwNotice\(\{ auto: true \}\);/.test(fn(VF, "maybeAutoEnableFilter")), "자동 켜기");
check(/if \(userSelected\) maybeShowHwNotice\(\);/.test(fn(VF, "applyPreset")), "프리셋을 직접 고를 때");
check((VF.match(/setEnabled\(on\);\n\s*if \(on\) maybeShowHwNotice\(\);/g) || []).length === 2, "패널 전원 스위치로 켤 때(두 경로)");
check(/videoFilterHwNotice = e\.data\.videoFilterHwNotice !== false;/.test(VF), "플래그 메시지로 설정을 받는다");
check(/type: "save-hw-notice", enabled: false/.test(VF), "토스트 '그만 보기'가 설정을 끈다");

{
  const B = read("src/background.js");
  check(/data\.type === "open-hw-settings"[\s\S]{0,500}hw-settings-opened[\s\S]{0,300}CHEESE_OPEN_ACCEL_SETTINGS[\s\S]{0,120}reply\(resp\?\.ok === true\)/.test(C), "content.js 가 설정 열기를 배경에 넘기고 결과를 돌려준다");
  check(/message\.type === "CHEESE_OPEN_ACCEL_SETTINGS"[\s\S]{0,400}url: "chrome:\/\/settings\/system"/.test(B), "배경이 가속 설정 탭을 연다");
}

console.log("\n[켜짐 표시 색]");
{
  const css = (f) => read(f);
  check(/\.cheese-video-filter-button\.is-active \.pzp-ui-icon__svg \{\s*color: #ffd23f;/.test(css("src/videoFilter.css")) && !/b06cff/.test(css("src/videoFilter.css").replace(/\/\*[\s\S]*?\*\//g, "")),
    "비디오 필터: 켜지면 아이콘 전체 노랑(보라는 남기지 않는다)");
  check(/\.cheese-audio-mixer-button\.is-active \.pzp-ui-icon__svg \{\s*color: #00ffa3;/.test(css("src/audioMixer.css")), "오디오 믹서: 켜지면 아이콘 전체 민트");
  check(/\.cheese-clip-audio-mixer-button\.is-active:not\(\.is-error\) svg \{\s*color: var\(--cheese-platter-clip-mixer-on/.test(css("src/clipAudioMixer.css")) &&
    /button\.cheese-embed-clip-mixer-button\.is-active:not\(\.is-error\) svg \{\s*color: #00ffa3;/.test(css("src/embedClipMixer.css")),
    "클립·퍼 간 클립 믹서도 같은 방식(오류 중에는 흰 선 + 빨간 점)");
  check(/\.cheese-clip-video-filter-button\.is-active svg \{\s*color: var\(--cheese-platter-clip-filter-on/.test(css("src/clipVideoFilter.css")), "클립 비디오 필터도 노랑");
  // 클립 버튼은 영상 밖 페이지 배경 위라 밝은 테마에서는 진한 색을 쓴다.
  const root = css("src/clipAudioMixer.css").slice(0, css("src/clipAudioMixer.css").indexOf(".theme_dark"));
  const dark = css("src/clipAudioMixer.css").slice(css("src/clipAudioMixer.css").indexOf(".theme_dark"));
  check(/--cheese-platter-clip-mixer-on: #00a368;/.test(root) && /--cheese-platter-clip-filter-on: #b88500;/.test(root) &&
    /--cheese-platter-clip-mixer-on: #00ffa3;/.test(dark) && /--cheese-platter-clip-filter-on: #ffd23f;/.test(dark),
    "클립: 밝은 테마는 진한 민트·노랑, 어두운 테마는 플레이어와 같은 색");
}

console.log("\n[클립 비디오 필터]");
{
  const CV = read("src/clipVideoFilter.js");
  const click = fn(CV, "onButtonClick");
  check(/if \(needsAccelConfirm\(\)\) \{\s*showAccelConfirm\(enableNow\);\s*return;/.test(click), "클립 버튼으로 켤 때도 가속이 꺼져 있으면 먼저 묻는다");
  check(/getElementById\(ACCEL_CONFIRM_ID\)\) \{\s*closeAccelConfirm\(\);\s*return;/.test(click), "카드가 떠 있을 때 다시 누르면 닫는다");
  const needs = fn(CV, "needsAccelConfirm");
  check(/!hwNotice \|\| accelContinued/.test(needs) && /!filtersHaveEffect\(\)/.test(needs) && /isGpuAccelerated\(\) === false/.test(needs),
    "같은 조건(설정·이 프레임에서 그대로 켜기·보정 없음·가속 꺼짐 확실)");
  check(/hwNotice = data\?\.\[HW_NOTICE_KEY\] !== false;/.test(CV) && /changes\[HW_NOTICE_KEY\]/.test(CV) && /HW_NOTICE_KEY = "cheeseVideoFilterHwNotice"/.test(CV),
    "플레이어와 같은 설정 키를 읽고 바뀌면 다시 읽는다");
  const card = fn(CV, "showAccelConfirm");
  check(/chrome\.storage\.local\.set\(\{ \[HW_NOTICE_KEY\]: false \}\)/.test(card) && /CHEESE_OPEN_ACCEL_SETTINGS/.test(card) && /브라우저를 다시 시작/.test(card),
    "'다음부터 묻지 않고 켜기'·설정 열기·다시 시작 안내");
  check(/closeAccelConfirm\(\); \/\/ 다른 클립으로/.test(fn(CV, "hideButtonDuringTransition")), "다른 클립으로 넘어가면 카드를 닫는다");
}

console.log("\n[처음 켜는 채널]");
// 필터를 저장한 적 없는 채널은 content.js 가 filters 없이 보낸다. 중립값으로 채우면 프리셋 이름만
// '화질 향상'이고 켜도 화면이 그대로였다(버튼은 켜짐, 안내도 뜨지 않음).
check(/filters: saved\.filters \? cloneFilters\(saved\.filters\) : base\.filters,/.test(VF) && /const base = DEFAULT_STATE\(\);/.test(VF),
  "저장값이 없으면 초기 프리셋('화질 향상') 값으로 시작한다");

console.log("\n[설정 연결]");
check(/videoFilterHwNotice, \/\/ /.test(C) && /videoFilterHwNotice = data\?\.\[VIDEO_FILTER_HW_NOTICE_KEY\] !== false;/.test(C) &&
  /changes\[VIDEO_FILTER_HW_NOTICE_KEY\] \|\|/.test(C), "content.js 가 읽고·바뀌면 다시 보낸다");
check(/data\.type === "save-hw-notice"[\s\S]{0,200}VIDEO_FILTER_HW_NOTICE_KEY/.test(C), "content.js 가 '그만 보기'를 저장한다");
const keys = S.slice(S.indexOf("const SETTINGS_STORAGE_KEYS"), S.indexOf("];", S.indexOf("const SETTINGS_STORAGE_KEYS")));
check(keys.includes('"cheeseVideoFilterHwNotice"'), "내보내기·불러오기·백업 키 목록");
const norm = fn(S, "normalizeImportedSettingValue");
const nctx = { CheeseNewsToast: { SETTINGS_KEY: "-" }, CheeseChatHighlight: {} };
vm.runInNewContext(`${norm}\nthis.n = normalizeImportedSettingValue;`, nctx);
check(nctx.n("cheeseVideoFilterHwNotice", false) === false && nctx.n("cheeseVideoFilterHwNotice", "x") === undefined, "불러오기 값 검사(참·거짓만)");
check(/data-new-feature="video-filter-hw-notice"/.test(H) && /<input type="checkbox" data-video-filter-hw-notice \/>/.test(H) &&
  /data-settings-search-aliases="하드웨어 가속 경고/.test(H), "설정 행(NEW 배지·검색어·스위치)");
check(/\[data-video-filter-hw-notice\]/.test(S), "설정 스위치 연결");

console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
process.exit(failed ? 1 : 0);
