// 멀티뷰: '자리를 바꿔도 메인 유지'(설정, 기본 꺼짐). 켜면 칸을 끌어 놓아도 위치만 바뀌고 메인은 그대로다.
// 의견: 메인은 항상 한 자리(큰 칸·그리드 첫 칸)에 고정되는데, 메인을 둔 채 위치만 바꾸고 싶다.
// 사용자 결정(2026-11-14): 설정으로 고르기(기본 꺼짐 = 지금과 같음), 위치는 이번 화면에서만(저장 안 함).
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SRC = fs.readFileSync(path.join(__dirname, "../src/multiviewWatch.js"), "utf8");
const HTML = fs.readFileSync(path.join(__dirname, "../settings.html"), "utf8");
const SETTINGS = fs.readFileSync(path.join(__dirname, "../src/settings.js"), "utf8");
let failed = 0;
const check = (ok, name) => {
  if (ok) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};
const fn = (name) => {
  let at = SRC.indexOf(`  function ${name}(`);
  if (at < 0) at = SRC.indexOf(`  async function ${name}(`);
  if (at < 0) throw Error(`함수를 찾지 못했다: ${name}`);
  return SRC.slice(at, SRC.indexOf("\n  }\n", at) + 4);
};

// 진짜 cellBaseAreas·swapCells 를 작은 대역과 돌린다.
const ctx = {
  LAYOUTS: { SLOTS: ["m", "a", "b", "c"] },
  state: { chosen: ["A", "B", "C", "D"].map((channelId) => ({ channelId })), mainId: "A" },
  layoutCalls: 0,
  mainCalls: [],
};
vm.createContext(ctx);
vm.runInContext(
  `let keepMainOnSwap = false; let cellPosAreas = null;
   function orderedChannels() { return state.chosen.slice(); }
   function applyLayout() { layoutCalls += 1; }
   function setMain(id) { mainCalls.push(id); state.mainId = id; state.chosen = [state.chosen.find((c) => c.channelId === id), ...state.chosen.filter((c) => c.channelId !== id)]; }
   ${fn("cellBaseAreas")}
   ${fn("swapCells")}
   this.api = { cellBaseAreas, swapCells, setKeep: (v) => { keepMainOnSwap = v; }, pos: () => cellPosAreas };`,
  ctx,
);
const { api } = ctx;
const areas = () => Object.fromEntries(api.cellBaseAreas());

check(JSON.stringify(areas()) === JSON.stringify({ A: "m", B: "a", C: "b", D: "c" }), "처음 자리: 순서대로(메인 = 첫 자리)");
api.setKeep(true);
api.swapCells("A", "D");
check(JSON.stringify(areas()) === JSON.stringify({ A: "c", B: "a", C: "b", D: "m" }) && ctx.state.chosen[0].channelId === "A" &&
  ctx.mainCalls.length === 0, "켜면: 메인 A 를 다른 칸과 바꿔도 위치만 바뀌고 메인은 A 그대로");
api.swapCells("B", "A");
check(JSON.stringify(areas()) === JSON.stringify({ A: "a", B: "c", C: "b", D: "m" }), "이어서 바꿔도 위치표를 이어 쓴다");
api.setKeep(false);
api.swapCells("D", "C");
check(api.pos() === null && JSON.stringify(areas()) === JSON.stringify({ A: "m", B: "a", D: "b", C: "c" }),
  "끄면: 예전처럼 순서를 바꾸고 위치표는 처음 자리로");
// 실행 중인 멀티뷰에서 배치·채널 수가 바뀌어도 옮겨 둔 메인 자리를 지킨다(사용자 결정, 2026-11-14).
api.setKeep(true);
ctx.state.chosen = ["A", "B", "C", "D"].map((channelId) => ({ channelId }));
vm.runInContext(`cellPosAreas = null;`, ctx);
api.swapCells("A", "D"); // A(메인) → c, D → m
ctx.state.chosen = ["A", "B", "C"].map((channelId) => ({ channelId })); // D 를 뺐다(채널 수 4 → 3)
check(JSON.stringify(areas()) === JSON.stringify({ A: "m", B: "a", C: "b" }),
  "채널 수가 줄어 자리 이름(c)이 없어지면 그 채널만 빈 자리(m)로, 나머지는 그대로");
ctx.state.chosen = ["A", "B", "C", "D"].map((channelId) => ({ channelId }));
vm.runInContext(`cellPosAreas = { A: "c", B: "a", C: "b", D: "m" };`, ctx);
ctx.state.chosen = ["A", "B", "C", "D", "E"].map((channelId) => ({ channelId })); // E 를 더했다(4 → 5)
ctx.LAYOUTS.SLOTS = ["m", "a", "b", "c", "d"];
check(JSON.stringify(areas()) === JSON.stringify({ A: "c", B: "a", C: "b", D: "m", E: "d" }),
  "채널을 더해도 메인 A 는 c 그대로, 새 채널은 남은 자리로");
ctx.state.chosen = ["A", "B", "X", "D", "E"].map((channelId) => ({ channelId })); // C 를 X 로 바꿨다
check(JSON.stringify(areas()) === JSON.stringify({ A: "c", B: "a", X: "b", D: "m", E: "d" }), "채널을 바꾸면 그 자리를 이어받는다");
vm.runInContext(`cellPosAreas = { A: "m", B: "a" };`, ctx);
ctx.state.chosen = ["A", "B"].map((channelId) => ({ channelId }));
areas();
check(api.pos() === null, "처음 자리와 같아지면 표를 버린다");

console.log("연결");
check(/cell\.style\.gridArea = areaOf\(baseAreas\.get\(channel\.channelId\) \|\| LAYOUTS\.SLOTS\[index\]\);/.test(SRC) && !/cellPosKey/.test(SRC),
  "칸 자리는 위치표를 거치고, 배치·채널 수가 바뀌어도 표를 버리지 않는다");
check(/if \(!keepMainOnSwap && cellPosAreas\) \{\s*cellPosAreas = null;\s*applyLayout\(\);/.test(SRC), "설정을 끄면 바로 처음 자리로");
check(/cellPosAreas = keepMainOnSwap \? Object\.fromEntries\(cellBaseAreas\(\)\) : null;/.test(fn("setMain")),
  "켜 두면 '메인으로'를 눌러도 칸은 제자리(메인만 바뀜)");
check(/const slot = cellBaseAreas\(\)\.get\(channelId\);/.test(fn("swapChatInset")), "빈 칸 채팅과 바꿀 때도 칸의 지금 자리를 쓴다");
check(SRC.indexOf("let cellPosAreas = null;") > 0 && SRC.indexOf("let cellPosAreas = null;") < SRC.indexOf("function swapCells("),
  "상태 변수는 자리 바꾸기 함수보다 먼저 선언(TDZ)");
check(HTML.includes("data-multiview-keep-main") && /\["\[data-multiview-keep-main\]", "cheeseMultiviewKeepMainOnSwap", false\]/.test(SETTINGS) &&
  /"cheeseMultiviewKeepMainOnSwap",/.test(SETTINGS), "설정 스위치(기본 꺼짐, 백업 키)");
check(!/KEEP_MAIN|cellPosAreas/.test(fn("saveHandoff")), "옮긴 위치는 저장하지 않는다(이번 화면에서만)");

// 시청 화면: '메인 채널' 팝오버 아래 스위치 두 개(사용자 결정 2026-11-14), 위 막대의 '메인 따라가기' 버튼은 뺐다.
const WATCH_HTML = fs.readFileSync(path.join(__dirname, "../multiviewWatch.html"), "utf8");
check(/id="mvMainFollowChat"/.test(SRC) && /id="mvMainKeepPos"\$\{keepMainOnSwap \? " checked" : ""\}/.test(SRC) && !/id="mvChatFollow"/.test(WATCH_HTML),
  "'메인 채널' 팝오버에 '채팅도 메인 따라가기'·'자리를 바꿔도 메인 유지' 스위치, 위 막대 버튼은 없음");
check(/if \(event\.target\?\.id === "mvMainKeepPos"\) \{[\s\S]{0,300}chrome\.storage\?\.local\?\.set\(\{ \[KEEP_MAIN_KEY\]: keepMainOnSwap \}\)/.test(SRC),
  "팝오버 스위치는 설정 화면과 같은 값을 저장한다");
check(SRC.indexOf("let keepMainOnSwap = false;") < SRC.indexOf("function swapCells(") && /renderTopbar\(\); \/\/ '메인 채널' 팝오버의 스위치를 맞춘다/.test(SRC),
  "설정 화면에서 바꿔도 팝오버 스위치가 따라 바뀐다");

// 코치마크: '메인 따라가기'가 '메인 채널' 팝오버로 옮겨졌다고 한 번 알린다(사용자 요청 2026-11-14).
check(/const MAIN_COACH_KEY = "cheeseMultiviewMainOptionsCoachSeen";/.test(SRC) && /let mainCoachSeen = true;/.test(SRC) &&
  /if \(name === "main" && open && !mainCoachSeen\) \{\s*markMainCoachSeen\(\);\s*pulseMainOptions\(\);/.test(SRC),
  "코치마크: 저장값을 읽기 전엔 안 띄움, '메인 채널'을 직접 열어도 본 것으로 치고 스위치를 빛낸다");
check(/data-mv-coach-open/.test(SRC) && /if \(pop\?\.hidden\) togglePopover\("main"\);/.test(SRC) && !/cheeseMultiviewMainOptionsCoachSeen/.test(SETTINGS),
  "[열어 보기]로 팝오버를 연다, 확인 기록은 설정 백업에 넣지 않는다");

if (failed) {
  console.log(`\n${failed}개 실패`);
  process.exit(1);
}
console.log("\n전부 통과");
