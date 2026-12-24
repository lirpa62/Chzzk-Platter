// 플레이어 버튼 기본 위치: 되감기·재생 속도·실시간 따라잡기·앞으로는 재생 버튼과 볼륨 사이가 기본이다
// (재생 속도는 2026-11-28). 오른쪽(샵 뒤) 기본 순서는 탭 음소거·스크린샷·댓글 타임스탬프·내 채팅 기록·
// 채팅 활성도·방장·매니저 채팅·구간 반복이고, 화질 바꾸기·라디오 모드·스트림 정보는 설정 앞(PIP 뒤)이다.
// 위치를 한 번이라도 옮긴 사람(cheesePlayerButtonSide 저장값이 있음)은 저장값을 그대로 쓰고, 저장값에 이 넷이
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
const LEFT_DEFAULT = "rewind,speed,sync,forward";
// 2026-11-29: 구간 반복(abLoop, 다시보기)은 방장·매니저 채팅 뒤.
const RIGHT_DEFAULT = "tabMute,screenshot,commentTs,chatRecap,chatGraph,roleChat,abLoop,quality,radio,streamStats";
check(LEFT_DEFAULT.split(",").every((k) => fresh.side[k] === "left" && fresh.slot[k].after === "pzp-playback-switch") &&
  fresh.order.left.join() === LEFT_DEFAULT, `처음 쓰는 사람: 되감기·재생 속도·따라잡기·앞으로는 재생 뒤(왼쪽) ${JSON.stringify(fresh.order)}`);
// 2026-12-24: 화질 바꾸기·라디오 모드·스트림 정보는 설정 바로 앞(PIP 뒤).
const BEFORE_SETTING = ["quality", "radio", "streamStats"];
const defaultAfter = (k) => (BEFORE_SETTING.includes(k) ? "pzp-pip-button" : "custom__shop-button");
check(fresh.order.right.join() === RIGHT_DEFAULT && RIGHT_DEFAULT.split(",").every((k) => fresh.slot[k].grp === "right" && fresh.slot[k].after === defaultAfter(k)),
  "오른쪽 기본: 샵 뒤, 화질 바꾸기·라디오 모드·스트림 정보는 설정 앞(PIP 뒤)");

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
// 따라잡기가 생기기 전 저장값(구형 seek 하나): 빠진 버튼은 예전 기본(오른쪽·샵 뒤)
const old = ctx.normalize({ side: { seek: "right", streamStats: "left" } });
check(["rewind", "sync", "forward"].every((k) => old.side[k] === "right" && old.slot[k].after === "custom__shop-button") && old.side.streamStats === "left",
  "저장값에 빠진 버튼은 예전 기본(오른쪽 샵 뒤)이라 옮겨 둔 배치를 흐트러뜨리지 않는다");

// settings.js toState(같은 기본·초기화)
const S = read("src/settings.js");
const settingsCode = [
  sliceFrom(S, "  const PLAYER_BTN_KEYS = [", "];"),
  sliceFrom(S, "  const RIGHT_ONLY_BUTTON_KEYS = [", "];"),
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
check(sFresh.order.left.join() === LEFT_DEFAULT && LEFT_DEFAULT.split(",").every((k) => sFresh.slot[k].after === "pzp-playback-switch") &&
  sFresh.order.right.join() === RIGHT_DEFAULT && RIGHT_DEFAULT.split(",").every((k) => sFresh.slot[k].after === defaultAfter(k)), "설정 화면 기본·위치 초기화도 같다");
const sKept = sctx.toState(savedRight);
check(["rewind", "sync", "forward"].every((k) => sKept.slot[k].grp === "right") && sKept.slot.rewind.after === "pzp-pip-button", "설정 화면도 저장값을 그대로 보인다");
const sOld = sctx.toState({ side: { seek: "right" } });
check(["rewind", "sync", "forward"].every((k) => sOld.slot[k].grp === "right" && sOld.slot[k].after === "custom__shop-button"), "설정 화면: 빠진 버튼은 예전 기본");

// 저장 뒤에 생긴 버튼(구간 반복)은 기본 순서에서 바로 뒤 버튼(화질 바꾸기) 앞, 같은 자리에 끼운다.
{
  const savedNoAb = { side: { quality: "right", streamStats: "right", tabMute: "right" },
    order: { left: [], right: ["streamStats", "quality", "tabMute"] },
    slot: { quality: { grp: "right", after: "pzp-pip-button" } } };
  const c = ctx.normalize(savedNoAb);
  const r = c.order.right;
  check(r.indexOf("abLoop") === r.indexOf("quality") - 1 && c.slot.abLoop.after === c.slot.quality.after,
    `저장한 배치에 없던 구간 반복은 화질 바꾸기 바로 앞·같은 자리 ${JSON.stringify({ r, ab: c.slot.abLoop, q: c.slot.quality })}`);
  const st = sctx.toState(savedNoAb);
  const sr = st.order.right;
  check(sr.indexOf("abLoop") === sr.indexOf("quality") - 1 && st.slot.abLoop.after === st.slot.quality.after,
    `설정 화면도 같다 ${JSON.stringify({ sr, ab: st.slot.abLoop, q: st.slot.quality })}`);
}

// 옮긴 적이 있으면 세 버튼도 저장한 자리를 쓰고, 저장값에 자리가 없으면 예전 기본(샵 뒤)이나 뒤 버튼 옆에 둔다.
for (const [name, f] of [["content", ctx.normalize], ["설정 화면", sctx.toState]]) {
  const a = f(savedRight).slot;
  check(["quality", "streamStats", "radio"].every((k) => a[k].after === "custom__shop-button"), `${name}: 옮긴 적 있으면 세 버튼은 저장한 자리 그대로(라디오는 그 옆)`);
  const b = f({ side: { tabMute: "left" } }).slot;
  check(["quality", "streamStats", "radio"].every((k) => b[k].after === "custom__shop-button"), `${name}: 자리가 저장되지 않은 옛 저장값은 예전 기본`);
}
check(/cachedStorageRemove\(PLAYER_BUTTON_SIDE_KEY\);\n\s*render\(\);/.test(S), "위치 초기화는 저장값을 지워 앞으로 바뀔 기본값도 따라간다");

// 예전 '위치 초기화'가 저장해 둔 옛 기본값은 업데이트 때 한 번 지운다. 하나라도 옮긴 것은 그대로 둔다.
const B = read("src/background.js");
const oldBlock = B.match(/const PLAYER_BUTTON_OLD_DEFAULT_ONCE_KEY = [\s\S]*?\nasync function clearOldDefaultPlayerButtonSideOnce\(reason\) \{[\s\S]*?\n\}\n/)[0];
const migrate = async (reason, stored) => {
  const store = structuredClone(stored);
  const c = { PLAYER_BUTTON_SIDE_STORAGE_KEY: "cheesePlayerButtonSide", chrome: { storage: { local: {
    get: async (keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
    set: async (o) => Object.assign(store, o), remove: async (k) => { delete store[k]; } } } } };
  vm.runInNewContext(`${oldBlock}\nthis.fn = clearOldDefaultPlayerButtonSideOnce;`, c);
  await c.fn(reason);
  return store;
};
const oldDefault = (drop = []) => {
  const order = { left: LEFT_DEFAULT.split(","), right: RIGHT_DEFAULT.split(",").filter((k) => !drop.includes(k)) };
  const side = {}, slot = {};
  for (const grp of ["left", "right"]) for (const k of order[grp]) { side[k] = grp; slot[k] = { grp, after: grp === "left" ? "pzp-playback-switch" : "custom__shop-button" }; }
  return { side, order, slot };
};
const migrated = (async () => {
  const KEY = "cheesePlayerButtonSide";
  check(!(KEY in await migrate("update", { [KEY]: oldDefault() })) && !(KEY in await migrate("update", { [KEY]: oldDefault(["radio"]) })) &&
    !(KEY in await migrate("update", { [KEY]: oldDefault(["radio", "abLoop"]) })), "옛 기본값과 똑같은 저장값(위치 초기화)은 지워 새 기본을 따른다");
  const swapped = oldDefault(["radio"]);
  swapped.order.right.reverse();
  const moved = oldDefault(["radio"]);
  moved.slot.tabMute.after = "custom__clip-button";
  check(KEY in await migrate("update", { [KEY]: swapped }) && KEY in await migrate("update", { [KEY]: moved }) && KEY in await migrate("update", { [KEY]: { side: { tabMute: "left" } } }),
    "순서나 자리를 하나라도 옮긴 저장값은 그대로 둔다");
  check(KEY in await migrate("update", { [KEY]: oldDefault(), cheesePlayerButtonOldDefaultCleared: true }), "한 번만 한다(그 뒤 직접 옛 배치로 옮긴 것은 유지)");
})();

// audioMixer.js 첫 그리기 기본
const A = read("src/audioMixer.js");
const pbs = sliceFrom(A, "  const playerButtonSide = {", "\n  };");
const pbsVal = vm.runInNewContext(`(${pbs.replace(/^\s*const playerButtonSide = /, "").replace(/;\s*$/, "")})`);
check(pbsVal.order.left.join() === LEFT_DEFAULT && pbsVal.order.right.join() === RIGHT_DEFAULT &&
  LEFT_DEFAULT.split(",").every((k) => pbsVal.side[k] === "left" && pbsVal.slot[k].after === "pzp-playback-switch"),
  "audioMixer.js 첫 그리기 기본도 같다");
check(RIGHT_DEFAULT.split(",").filter((k) => pbsVal.slot[k]).every((k) => pbsVal.slot[k].after === defaultAfter(k)), "audioMixer.js 오른쪽 자리도 같다");
// 화질 바꾸기 버튼 위치를 바꿔도 클립 버튼 앞에 고정됐다: audioMixer.js 목록에 quality 가 없어 설정이 보낸
// 좌우·순서·자리를 버렸다. 세 파일의 버튼 목록이 같아야 한다.
const keysOf = (src, start) => JSON.stringify(vm.runInNewContext(`(${sliceFrom(src, start, "];").slice(start.length - 1).replace(/;$/, "")})`));
const contentKeys = keysOf(C, "  const PLAYER_BUTTON_KEYS = [");
check(keysOf(A, "  const PLAYER_BTN_KEYS = [") === contentKeys, `audioMixer.js 버튼 목록이 content.js 와 같다(화질 바꾸기 포함) ${contentKeys}`);
check(keysOf(S, "  const PLAYER_BTN_KEYS = [") === contentKeys, "settings.js 버튼 목록도 같다");
// 채팅 활성도·방장·매니저 채팅 버튼은 위치 설정·좁을 때 숨김을 받지 못했다(버튼 목록에 없었다).
const pbsKeys = sliceFrom(A, "  const playerButtonSide = {", "\n  };");
check(["roleChat", "chatGraph"].every((k) => JSON.parse(contentKeys).includes(k) && new RegExp(`${k}: \\{ grp: "right"`).test(pbsKeys) &&
  new RegExp(`${k}: \\[`).test(sliceFrom(A, "  const PLAYER_BTN_KEY_CLASSES = {", "\n  };")) &&
  new RegExp(`${k}: "cheese-`).test(sliceFrom(C, "  const PLAYER_COMPACT_BUTTON_CLASSES = {", "\n  };"))),
  "채팅 활성도·방장·매니저 채팅도 위치 설정(기본 자리·옮길 클래스)과 좁을 때 숨김 목록에 있다");
const rightOnly = vm.runInNewContext(`(${sliceFrom(S, "  const RIGHT_ONLY_BUTTON_KEYS = [", "];").replace(/^.*?=\s*/s, "").replace(/;$/, "")})`);
const forced = ctx.normalize({ side: { roleChat: "left", chatGraph: "left" } });
check(["roleChat", "chatGraph"].every((k) => rightOnly.includes(k) && forced.side[k] === "right"),
  "두 버튼은 오른쪽 전용이다(저장값이 왼쪽이어도 오른쪽, 설정 화면도 왼쪽 드롭을 막는다)");

migrated.then(() => {
  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
});
