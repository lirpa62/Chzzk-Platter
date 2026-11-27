// 플레이어 버튼 기본 위치: 되감기·실시간 따라잡기·앞으로는 재생 버튼과 볼륨 사이가 기본이다.
// 위치를 한 번이라도 옮긴 사람(cheesePlayerButtonSide 저장값이 있음)은 저장값을 그대로 쓰고, 저장값에 이 셋이
// 빠져 있으면 예전 기본(오른쪽·샵 뒤)을 쓴다. content.js·settings.js·audioMixer.js 가 같은 기본을 쓰는지 본다.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
let failed = 0;
const check = (ok, name) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed += 1;
};
const sliceFrom = (src, start, endMarker) => {
  const at = src.indexOf(start);
  if (at < 0) throw Error(`찾지 못했다: ${start}`);
  return src.slice(at, src.indexOf(endMarker, at) + endMarker.length);
};

// content.js normalizePlayerButtonSide
const C = read("src/content.js");
const contentCode = [
  sliceFrom(C, "  const PLAYER_BUTTON_KEYS = [", "];"),
  sliceFrom(C, "  const PLAYER_BUTTON_SIDE_DEFAULT = {", "];"), // DEFAULT + SEEK_KEYS
  sliceFrom(C, "  const PLAYER_BTN_ANCHORS = {", "\n  };"),
  sliceFrom(C, "  const PLAYER_BUTTON_SLOT_DEFAULT = {", "\n  };"),
  sliceFrom(C, "  function migrateSeekKey(v) {", "\n  }\n"),
  sliceFrom(C, "  function normalizePlayerButtonSide(vRaw) {", "\n  }\n"),
  "this.normalize = normalizePlayerButtonSide;",
].join("\n");
const ctx = {};
vm.runInNewContext(contentCode, ctx);
const fresh = ctx.normalize(null);
check(["rewind", "sync", "forward"].every((k) => fresh.side[k] === "left" && fresh.slot[k].after === "pzp-playback-switch") &&
  fresh.order.left.join() === "rewind,sync,forward", `처음 쓰는 사람: 되감기·따라잡기·앞으로는 재생 뒤(왼쪽) ${JSON.stringify(fresh.order)}`);
check(fresh.side.streamStats === "right" && fresh.slot.streamStats.after === "custom__shop-button", "나머지 버튼은 그대로 오른쪽 샵 뒤");

// 옮긴 적 있는 사람: 설정이 저장하는 꼴(side·order·slot 전부)
const allRight = {};
for (const k of ctx.normalize(null).order.left.concat(ctx.normalize(null).order.right)) allRight[k] = "right";
const savedRight = {
  side: allRight,
  order: { left: [], right: ["screenshot", "rewind", "sync", "forward", "speed", "commentTs", "chatRecap", "tabMute", "streamStats", "quality"] },
  slot: Object.fromEntries(Object.keys(allRight).map((k) => [k, { grp: "right", after: k === "rewind" ? "pzp-pip-button" : "custom__shop-button" }])),
};
const kept = ctx.normalize(savedRight);
check(["rewind", "sync", "forward"].every((k) => kept.side[k] === "right") && kept.slot.rewind.after === "pzp-pip-button" &&
  kept.order.right.slice(0, 4).join() === "screenshot,rewind,sync,forward", "옮긴 적 있으면 저장한 위치·순서를 그대로 쓴다");
const savedLeft = { side: { rewind: "left", forward: "left", sync: "left" }, slot: { rewind: { grp: "left", after: "live_time" }, forward: { grp: "left", after: "live_time" }, sync: { grp: "left", after: "live_time" } }, order: { left: ["forward", "sync", "rewind"], right: [] } };
const keptLeft = ctx.normalize(savedLeft);
check(keptLeft.slot.rewind.after === "live_time" && keptLeft.order.left.join() === "forward,sync,rewind", "왼쪽 다른 자리로 옮긴 것도 그대로");
// 따라잡기가 생기기 전 저장값(구형 seek 하나): 셋 다 예전 기본(오른쪽·샵 뒤)
const old = ctx.normalize({ side: { seek: "right", streamStats: "left" } });
check(["rewind", "sync", "forward"].every((k) => old.side[k] === "right" && old.slot[k].after === "custom__shop-button") && old.side.streamStats === "left",
  "저장값에 빠진 버튼은 예전 기본(오른쪽 샵 뒤)이라 옮겨 둔 배치를 흐트러뜨리지 않는다");

// settings.js toState(같은 기본·초기화)
const S = read("src/settings.js");
const settingsCode = [
  sliceFrom(S, "  const PLAYER_BTN_KEYS = [", "];"),
  sliceFrom(S, "  const PLAYER_BTN_NATIVE = {", "\n  };"),
  sliceFrom(S, "    function nativeClasses(grp) {", "\n    }\n"),
  sliceFrom(S, "    function migrateSeek(v) {", "\n    }\n"),
  sliceFrom(S, "    const PLAYER_BTN_SEEK_KEYS = [", "];"),
  sliceFrom(S, "    function toState(savedRaw) {", "\n    }\n"),
  "this.toState = toState;",
].join("\n");
const sctx = {};
vm.runInNewContext(settingsCode, sctx);
const sFresh = sctx.toState(null);
check(sFresh.order.left.join() === "rewind,sync,forward" && ["rewind", "sync", "forward"].every((k) => sFresh.slot[k].after === "pzp-playback-switch"),
  "설정 화면 기본·위치 초기화도 재생 뒤");
const sKept = sctx.toState(savedRight);
check(["rewind", "sync", "forward"].every((k) => sKept.slot[k].grp === "right") && sKept.slot.rewind.after === "pzp-pip-button", "설정 화면도 저장값을 그대로 보인다");
const sOld = sctx.toState({ side: { seek: "right" } });
check(["rewind", "sync", "forward"].every((k) => sOld.slot[k].grp === "right" && sOld.slot[k].after === "custom__shop-button"), "설정 화면: 빠진 버튼은 예전 기본");

// audioMixer.js 첫 그리기 기본
const A = read("src/audioMixer.js");
const pbs = sliceFrom(A, "  const playerButtonSide = {", "\n  };");
check(/rewind: "left"/.test(pbs) && /left: \["rewind", "sync", "forward"\]/.test(pbs) && /sync: \{ grp: "left", after: "pzp-playback-switch" \}/.test(pbs),
  "audioMixer.js 첫 그리기 기본도 같다");
// 화질 바꾸기 버튼 위치를 바꿔도 클립 버튼 앞에 고정됐다: audioMixer.js 목록에 quality 가 없어 설정이 보낸
// 좌우·순서·자리를 버렸다. 세 파일의 버튼 목록이 같아야 한다.
const keysOf = (src, start) => JSON.stringify(vm.runInNewContext(`(${sliceFrom(src, start, "];").slice(start.length - 1).replace(/;$/, "")})`));
const contentKeys = keysOf(C, "  const PLAYER_BUTTON_KEYS = [");
check(keysOf(A, "  const PLAYER_BTN_KEYS = [") === contentKeys, `audioMixer.js 버튼 목록이 content.js 와 같다(화질 바꾸기 포함) ${contentKeys}`);
check(keysOf(S, "  const PLAYER_BTN_KEYS = [") === contentKeys, "settings.js 버튼 목록도 같다");

console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
process.exit(failed ? 1 : 0);
