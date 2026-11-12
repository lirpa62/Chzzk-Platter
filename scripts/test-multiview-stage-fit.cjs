// 멀티뷰 시청 화면 바깥 여백(fitStage): 채팅은 화면 가장자리에 붙이고 영상은 남은 칸 가운데에 둔다.
//
// 예전에는 남는 자리를 채팅+영상 덩어리 양 끝에 똑같이 나눠 두어 채팅도 가장자리에서 떨어졌다.
//  · 일반 배치(채팅 옆·아래): 스테이지 여백을 두지 않는다 — 격자 래퍼가 채팅을 뺀 자리 가운데에 격자를 둔다.
//  · 채팅 위 영상: 영상 쪽 끝에 여백, 영상 열과 손잡이 사이에 같은 폭(--mv-core-gap, 손잡이 열을 넓힌다).
//  · 빈 칸 채팅·채팅이 없을 때: 양 끝 여백(채팅이 격자 안 칸이거나 없다).
//  · 크게 보기 중에는 여백을 푼다.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const L = require("../src/multiviewLayouts.js");
const watch = fs.readFileSync(path.join(__dirname, "../src/multiviewWatch.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "../src/multiview.css"), "utf8");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};
const sliceFn = (name) => {
  const at = watch.indexOf(`  function ${name}(`);
  assert.ok(at >= 0, `${name} 를 찾지 못했다`);
  return watch.slice(at, watch.indexOf("\n  }\n", at) + 4);
};
const constSrc = (name) => {
  const m = watch.match(new RegExp(`\\n  const ${name} = [^;]+;`));
  assert.ok(m, name);
  return m[0];
};

// 스테이지 1600×800, 채팅 300px(+손잡이·간격). 격자 비율에 따라 남는 자리가 생긴다.
function run({ kind, ratio, side = "right", fixed = { x: 0, y: 0 }, expanded = false, chatW = 300 }) {
  const props = new Map();
  const classes = new Set(expanded ? ["has-expanded-cell"] : []);
  const stage = {
    style: {
      padding: "",
      setProperty: (k, v) => props.set(k, v),
      removeProperty: (k) => props.delete(k),
      getPropertyValue: (k) => props.get(k) || "",
    },
    classList: {
      toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
      contains: (name) => classes.has(name),
    },
    getBoundingClientRect: () => ({ width: 1600, height: 800 }),
  };
  const nodes = {
    mvStage: stage,
    // 일반 배치: 격자 래퍼는 채팅 몫을 뺀 나머지를 채운다.
    mvFramesFit: { getBoundingClientRect: () => ({ width: 1600 - fixed.x, height: 800 - fixed.y }) },
    mvChat: { getBoundingClientRect: () => ({ width: chatW }) },
  };
  const ctx = {
    $: (id) => nodes[id],
    getComputedStyle: () => ({
      paddingLeft: "0", paddingRight: "0", paddingTop: "0", paddingBottom: "0",
      flexDirection: fixed.y ? "column" : "row", columnGap: "2px",
    }),
    scheduleTrackHandles: () => {},
    clampQuickSize: () => {},
    stageFit: { kind, ratio, side },
  };
  vm.createContext(ctx);
  vm.runInContext(`${constSrc("STAGE_FIT_CHAT_GRIP_PX")}\n${sliceFn("fitStage")}\nfitStage();`, ctx);
  return { padding: stage.style.padding, gap: props.get("--mv-core-gap") || "", fitted: classes.has("is-fitted") };
}

// 일반 배치 + 옆 채팅: 여백 없음(채팅은 가장자리, 격자는 래퍼 가운데)
let r = run({ kind: "frames", ratio: 16 / 9, fixed: { x: 306, y: 0 } });
check(r.padding === "" && !r.fitted, `일반 배치·옆 채팅: 스테이지 여백을 두지 않아 채팅이 가장자리에 붙는다 (${JSON.stringify(r)})`);
r = run({ kind: "frames", ratio: 16 / 9, fixed: { x: 0, y: 220 } });
check(r.padding === "" && !r.fitted, "일반 배치·아래 채팅: 위아래 여백도 두지 않는다(채팅이 아래 가장자리)");
// 채팅이 없으면(접음) 양 끝 여백 그대로
r = run({ kind: "frames", ratio: 16 / 9 / 2 });
check(/^0px \d+px$/.test(r.padding) && r.fitted, `채팅이 없으면 남는 자리는 양 끝에 같게 (${r.padding})`);

// 채팅 위 영상: 1600 − (300 + 6 + 4) = 1290 폭, 높이 800 → 격자 4:3 이면 1067 폭 → 남는 223 → 111 씩
r = run({ kind: "core", ratio: 4 / 3, side: "right" });
check(r.padding === "0px 0px 0px 111px" && r.gap === "111px" && r.fitted,
  `채팅 위 영상·채팅 오른쪽: 여백은 왼쪽 끝에만, 같은 폭을 영상과 손잡이 사이에 (${JSON.stringify(r)})`);
r = run({ kind: "core", ratio: 4 / 3, side: "left" });
check(r.padding === "0px 111px 0px 0px" && r.gap === "111px", `채팅 위 영상·채팅 왼쪽: 오른쪽 끝에만 (${r.padding})`);
r = run({ kind: "core", ratio: 3 });
check(/^\d+px 0px$/.test(r.padding) && r.gap === "", `채팅 위 영상에서 위아래만 남으면 예전처럼 위아래 여백만 (${JSON.stringify(r)})`);

// 빈 칸 채팅: 채팅이 격자 안 칸 → 양 끝
r = run({ kind: "stage", ratio: 3 / 2 });
check(/^0px \d+px$/.test(r.padding) && r.fitted, "빈 칸 채팅: 양 끝에 같게");

// 크게 보기 중에는 푼다
r = run({ kind: "core", ratio: 4 / 3, expanded: true });
check(r.padding === "" && r.gap === "" && !r.fitted, "크게 보기 중에는 여백과 손잡이 사이 빈 자리를 모두 푼다");

// 손잡이 열과 CSS
const grid = L.chatTopStageGrid(L.layoutById("bottom-3-chat-top-2"), "right");
check(grid.columns.includes("calc(6px + var(--mv-core-gap, 0px))"), "채팅 위 영상 격자의 손잡이 열이 빈 자리만큼 넓어진다");
check(/\.mv-stage\.is-chat-top-layout\[data-chat-side="right"\] \.mv-chat-resize \{\s*justify-self: end;/.test(css) &&
  /\.mv-stage\.is-chat-top-layout\[data-chat-side="left"\] \.mv-chat-resize \{\s*justify-self: start;/.test(css),
  "손잡이(6px)는 넓어진 열 안에서 채팅 쪽에 붙는다");

console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
console.log("전부 통과");
