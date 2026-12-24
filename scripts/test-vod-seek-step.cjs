// 다시보기 되감기·앞으로 간격(cheeseVodSeekStepS, 1~120초, 치지직 기본 5초)과 재생 속도 패널 단축키 표.
//
// 치지직 다시보기 방향키는 플레이어(.pzp-pc, tabindex 0)에 포커스가 있을 때만 5초 이동한다(실측: 포커스 없음·
// 플레이어 밖 클릭·마우스만 올림은 이동 없음). 간격을 바꾸면 그 경우에만 가로채 같은 간격으로 맞추고, 5초면
// 치지직 방향키를 그대로 둔다. audioMixer.js·content.js·settings.js 의 함수를 떼어 돌린다.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const A = read("src/audioMixer.js");
const C = read("src/content.js");
const S = read("src/settings.js");
const H = read("settings.html");
const U = read("src/settingsUi.js");
let passed = 0;
const check = (ok, label) => {
  assert.ok(ok, label);
  passed += 1;
  console.log(`  PASS ${label}`);
};
const sliceFn = (src, name, indent = "  ") => {
  const at = src.indexOf(`\n${indent}function ${name}(`);
  assert.ok(at >= 0, `${name} 를 찾지 못했다`);
  return src.slice(at, src.indexOf(`\n${indent}}\n`, at) + indent.length + 3);
};

// ── 값 정리 ─────────────────────────────────────────────────────────────────
const cctx = {};
vm.runInNewContext(`${sliceFn(C, "normalizeVodSeekStep")}; this.f = normalizeVodSeekStep;`, cctx);
check([cctx.f(undefined), cctx.f(null), cctx.f("x"), cctx.f(0), cctx.f(7.4), cctx.f(500)].join() === "5,5,5,1,7,120",
  "content.js: 저장값 없음·이상값은 5초(치지직 기본), 1~120 으로 자른다");
const sctx = {};
vm.runInNewContext(`const VOD_SEEK_STEP_DEFAULT = 5; ${sliceFn(S, "clampVodSeekStep")}; this.f = clampVodSeekStep;`, sctx);
check([sctx.f(""), sctx.f("15"), sctx.f(-3), sctx.f(999)].join() === "5,15,1,120", "설정 화면: 빈 칸은 5초, 범위 밖은 자른다");
check(/"cheeseSeekStepS",\s*"cheeseVodSeekStepS",/.test(S), "설정 내보내기·불러오기·백업 키에 들어 있다");
check(/key === "cheeseVodSeekStepS"[\s\S]{0,200}value >= 1 && value <= 120/.test(S), "불러오기 값 검사(1~120 숫자만)");

// ── 전달 ────────────────────────────────────────────────────────────────────
check(/vodSeekStepS: vodSeekStepValue/.test(C) && /changes\[VOD_SEEK_STEP_KEY\] \|\|/.test(C) && /VOD_SEEK_STEP_KEY,\n\s*CLIP_EDITOR_ARROW_STEP_KEY/.test(C),
  "content.js: 처음 읽기·바뀔 때 MAIN 으로 전달");
check(/const nv = Number\(e\.data\.vodSeekStepS\);[\s\S]{0,400}refreshSeekButtonLabels\(\)/.test(A), "audioMixer.js: 받으면 떠 있는 버튼 숫자를 바꾼다");
check(!/VOD_SEEK_STEP_S\b/.test(A) && (A.match(/vodSeekStepS/g) || []).length >= 8, "audioMixer.js: 버튼·이동·아이콘이 모두 설정 간격을 쓴다");

// ── 아이콘 숫자 크기 ────────────────────────────────────────────────────────
const ictx = {};
vm.runInNewContext(`const currentSeekStep = () => 5; ${["seekIconFontSize", "seekIconTextY", "seekIconTextFit", "rewindIcon"].map((n) => sliceFn(A, n)).join("\n")}; this.f = rewindIcon;`, ictx);
const fsOf = (n) => Number(/font-size="([\d.]+)"/.exec(ictx.f(n))[1]);
check(fsOf(5) === 9 && fsOf(30) === 8 && fsOf(120) === 6 && /textLength="9.6"/.test(ictx.f(120)) && !/textLength/.test(ictx.f(30)),
  "세 자리 간격은 글자를 줄이고 폭을 맞춰 원 안에 넣는다");

// ── 방향키 가로채기 ─────────────────────────────────────────────────────────
const hctx = vm.createContext({});
vm.runInContext(`
  const VOD_NATIVE_SEEK_STEP_S = 5;
  let vodSeekStepS = 5;
  const featureFlags = { vodSeekButtons: true, vodGlobalArrowSeek: false, liveRewind: false };
  let liveSeekBarOn = false;
  const isLiveSeekPage = () => false;
  const isVodSeekPage = () => true;
  const isTypingTarget = () => false;
  const isArrowConsumingTarget = () => false;
  const findPlayer = () => ({});
  const inPlayer = { closest: (sel) => (sel === ".pzp-pc" ? {} : null) };
  const outside = { closest: () => null };
  const document = { activeElement: null };
  ${sliceFn(A, "seekHotkeyAllowed")}
  this.allowed = ({ step = 5, buttons = true, global = false, focus = "none" }) => {
    vodSeekStepS = step;
    featureFlags.vodSeekButtons = buttons;
    featureFlags.vodGlobalArrowSeek = global;
    document.activeElement = focus === "player" ? inPlayer : focus === "out" ? outside : null;
    return seekHotkeyAllowed({ target: document.activeElement });
  };
`, hctx);
const al = hctx.allowed;
check(al({ step: 5, focus: "player" }) === false, "5초 + 플레이어 포커스: 치지직 방향키 그대로");
check(al({ step: 10, focus: "player" }) === true, "10초 + 플레이어 포커스: 가로채 10초로 맞춘다");
check(al({ step: 10, focus: "out" }) === false && al({ step: 10 }) === false,
  "10초 + 포커스가 플레이어 밖: 치지직도 움직이지 않는 상황이라 가로채지 않는다");
check(al({ step: 10, buttons: false, focus: "player" }) === false, "버튼을 끄면 간격도 쓰지 않는다(치지직 5초)");
check(al({ step: 5, global: true }) === true && al({ step: 30, global: true, focus: "out" }) === true,
  "포커스 없이 방향키 이동을 켜면 어디서나 설정 간격");

// ── 설정 화면 ───────────────────────────────────────────────────────────────
const row = H.slice(H.indexOf('data-new-feature="vod-seek-step"') - 40, H.indexOf("data-vod-seek-step\n") + 200);
check(/data-settings-search-aliases="[^"]*되감기 간격/.test(row) && /min="1"\s+max="120"/.test(row) && /data-vod-seek-step-reset/.test(row),
  "설정: '└ 이동 간격' 행(NEW 배지·검색 별칭·1~120·5초 버튼)");
check(!/기본 (켬|끔|꺼짐|켜짐)/.test(row) && !/치지직 기본 이동 간격\(5초\)의/.test(H), "설명에 기본 켬·끔 문구가 없고 상위 설명의 5초 고정 문구를 뺐다");
check(U.includes(`['[data-feature="vodSeekButtons"]', '[data-feature="vodGlobalArrowSeek"], [data-vod-seek-step], [data-vod-seek-step-reset]']`),
  "되감기·앞으로 버튼을 끄면 간격 입력도 잠근다");

// ── 재생 속도 패널 단축키 ──────────────────────────────────────────────────
const panel = sliceFn(A, "createSpeedPanel");
check(/cheese-speed-panel-keys/.test(panel) && /<kbd>&gt;<\/kbd><em>빠르게<\/em>/.test(panel) &&
  /<kbd>&lt;<\/kbd><em>느리게<\/em>/.test(panel) && /<kbd>\?<\/kbd><em>1x<\/em>/.test(panel),
  "재생 속도 패널에 Shift + > · < · ? 단축키 표");
{
  // > < 는 치지직이 처리한다(2026-12 추가). 우리가 막으면 치지직의 배속 표시가 뜨지 않는다. ? 만 우리가 처리한다.
  const at = A.indexOf("if (!isVodSeekPage() || featureFlags.speedButton) return;");
  const body = A.slice(A.lastIndexOf("(e) => {", at), A.indexOf("\n    },\n    true,", at)) + "\n    }";
  const press = (code, key, extra = {}, { step = "preset", ad = false } = {}) => {
    const log = [];
    const ctx = vm.createContext({ performance: { now: () => 1000 }, SPEED_NATIVE_KEY_WINDOW_MS: 400, vodSpeedNativeKeyUntil: 0,
      isVodSeekPage: () => true, featureFlags: { speedButton: false }, isTypingTarget: () => false,
      document: { activeElement: null, querySelector: () => ({}) }, resetPlaybackSpeed: () => log.push("1x"), stepPlaybackSpeed: () => log.push("step"),
      vodSpeedWheelStep: step, isSpeedAdVisible: () => ad, stepPlaybackSpeedFine: (d) => log.push(`fine${d}`), showSpeedOsd: () => log.push("osd"), speedOsdTimer: 0, hideSpeedOsd() {} });
    vm.runInContext(`this.fn = ${body}`, ctx);
    ctx.fn({ code, key, shiftKey: true, target: null, preventDefault: () => log.push("prevent"), stopPropagation: () => log.push("stop"), ...extra });
    return [log.join(), ctx.vodSpeedNativeKeyUntil];
  };
  assert.deepEqual([press("Period", ">"), press("Comma", "<")], [["", 1400], ["", 1400]]);
  check(true, "Shift + > · < 는 막지 않고 치지직에 맡긴다(바뀐 속도만 이어받는다)");
  assert.deepEqual([press("Slash", "?"), press("KeyB", "B"), press("Period", ".", { shiftKey: false })], [["1x,osd,prevent,stop", 0], ["", 0], ["", 0]]);
  check(true, "Shift + ? 만 우리가 1배속으로 되돌린다");
  const fine = { step: "fine" };
  assert.deepEqual([press("Period", ">", {}, fine), press("Comma", "<", {}, fine)], [["fine1,osd,prevent,stop", 0], ["fine-1,osd,prevent,stop", 0]]);
  check(true, "조절 단위가 0.05배면 단축키도 0.05배씩 바꾸고 배속 표시를 띄운다(치지직이 또 바꾸지 않게 막는다)");
  assert.deepEqual(press("Period", ">", {}, { step: "fine", ad: true }), ["", 0]);
  check(true, "0.05배 단위여도 광고 중에는 바꾸지 않는다");
}
check(/\.cheese-speed-panel-keys kbd \{/.test(read("src/audioMixer.css")), "단축키 표 모양(CSS)");

console.log(`\n전부 통과 (${passed})`);
