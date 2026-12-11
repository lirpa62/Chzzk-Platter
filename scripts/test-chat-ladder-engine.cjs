// 사다리 타기 엔진: 입력·경로·짝의 유일성·공개 시각·중복 실행·사본 격리.
"use strict";
const assert = require("node:assert/strict");
require("../src/chatLadderEngine.js");
const L = globalThis.CheeseChatLadderEngine;
let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`  PASS ${name}`); }
const config = (n = 3) => ({ title: "가짜 팀 정하기", rows: Array.from({ length: n }, (_, i) => ({ name: `가짜참가${i + 1}`, result: `가짜결과${i + 1}` })) });
function rng(seed) { return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296); }

test("입력 개수·빈 이름·빈 결과를 검사한다", () => {
  for (const v of [null, {}, config(1), config(49), { rows: [{ name: "가짜", result: "" }, { name: "가짜둘", result: "가짜결과" }] }]) {
    assert.ok(L.configError(v));
    assert.equal(L.build(L.createLadder(), v), false);
  }
  assert.equal(L.configError(config(48)), "");
  assert.equal(L.configError({ rows: [{ name: 4, result: "가짜" }, { name: "가짜", result: "가짜" }] }) !== "", true);
});
test("입력과 목록을 길이·개수 한도 안에서 다듬는다", () => {
  const v = L.normalizeConfig({ title: "  가짜   제목  ", rows: [...config(60).rows, null] });
  assert.equal(v.rows.length, 48);
  assert.equal(v.title, "가짜 제목");
  assert.equal(L.cleanText("가".repeat(40)).length, 30);
  const lists = L.normalizeLists([{ name: " 가짜 목록 ", ...config() }, { name: "가짜 목록", ...config(4) }, { name: "", ...config() }, null, { name: "가짜빈", rows: [] }]);
  assert.equal(lists.length, 1);
  assert.equal(lists[0].name, "가짜 목록");
  assert.equal(L.normalizeLists(Array.from({ length: 24 }, (_, i) => ({ name: `가짜${i}`, ...config() }))).length, 20);
});
test("2~48명, 씨앗 32개에서 가로줄은 겹치지 않고 모든 짝이 일대일이다", () => {
  for (let n = 2; n <= 48; n += 1) for (let seed = 0; seed < 32; seed += 1) {
    const s = L.createLadder();
    assert.ok(L.build(s, config(n), 1000, rng(seed)));
    const b = s.board;
    assert.deepEqual([...b.exits].sort((a, z) => a - z), Array.from({ length: n }, (_, i) => i));
    for (const row of b.rungs) for (let i = 0; i < row.length; i += 1) {
      assert.ok(row[i] >= 0 && row[i] < n - 1);
      if (i) assert.ok(row[i] - row[i - 1] > 1);
    }
    for (let i = 0; i < n; i += 1) {
      const p = L.trace(b, i);
      assert.deepEqual(p[0], { x: i, y: 0 });
      assert.deepEqual(p.at(-1), { x: b.exits[i], y: b.rungs.length + 1 });
      for (let j = 1; j < p.length; j += 1) {
        const a = p[j - 1], z = p[j];
        if (z.x === a.x) assert.ok(z.y >= a.y);
        if (z.x !== a.x) {
          assert.equal(Math.abs(z.x - a.x), 1);
          const row = Math.round((a.y + z.y) / 2) - 1;
          assert.ok(b.rungs[row].includes(Math.min(a.x, z.x)));
          if (z.y !== a.y) assert.ok(b.slants[row].includes(Math.min(a.x, z.x)));
        }
      }
    }
  }
});
test("같은 난수는 같은 사다리를 만들고 도착 순서는 처음 섞은 순서와 같다", () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const random = rng(seed), target = Array.from({ length: 16 }, (_, i) => i);
    for (let i = 15; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [target[i], target[j]] = [target[j], target[i]]; }
    const a = L.createLadder(), b = L.createLadder();
    L.build(a, config(16), 1000, rng(seed)); L.build(b, config(16), 1000, rng(seed));
    assert.deepEqual(a, b);
    target.forEach((person, exit) => assert.equal(a.board.exits[person], exit));
  }
});
test("한 명씩 공개하고 진행 중 실행·재생성을 거절한다", () => {
  const s = L.createLadder();
  assert.equal(L.reveal(s), false);
  L.build(s, config(), 0, rng(3));
  assert.ok(L.reveal(s, false, 1000));
  assert.deepEqual(s.runs, [{ index: 0, at: 1200 }]);
  assert.deepEqual(L.revealed(s, 4399), []);
  assert.equal(L.reveal(s, true, 4399), false);
  assert.equal(L.build(s, config(), 4399), false);
  assert.deepEqual(L.revealed(s, 4400), [0]);
  assert.ok(L.reveal(s, false, 4400));
  assert.deepEqual(s.runs.map((r) => r.index), [0, 1]);
});
test("모두 공개는 남은 사람만 같은 시각에 시작하고 늦게 연 창도 완료 상태를 얻는다", () => {
  const s = L.createLadder(); L.build(s, config(), 0, rng(1));
  L.reveal(s, false, 1000);
  assert.ok(L.reveal(s, true, 4400));
  assert.deepEqual(s.runs.map((r) => r.at), [1200, 4600, 4600]);
  assert.deepEqual(L.revealed(s, 999999), [0, 1, 2]);
  assert.equal(L.reveal(s, true, 999999), false);
  assert.ok(L.build(s, config(2), 999999, rng(4)));
  assert.equal(s.board.id, 2); assert.deepEqual(s.runs, []);
});
test("사본·입력·저장 목록 사이에 진행 상태가 섞이지 않는다", () => {
  const s = L.createLadder(), c = config(); L.build(s, c, 0, rng(2));
  c.rows[0].name = "가짜바꿈";
  const snap = L.snapshot(s); snap.board.rows[0].name = "가짜사본"; snap.board.rungs[0].push(99); snap.runs.push({ index: 99, at: 0 });
  assert.equal(s.board.rows[0].name, "가짜참가1"); assert.equal(s.runs.length, 0);
  assert.deepEqual(Object.keys(L.normalizeLists([{ name: "가짜", ...s.board, runs: [{ index: 0, at: 0 }] }])[0]).sort(), ["name", "rows", "title"]);
  assert.deepEqual(L.trace(s.board, -1), []); assert.equal(L.snapshot(null), null);
});
test("설정 백업 값 검사는 엔진과 같은 목록을 만들고 진행 상태를 버린다", () => {
  const fs = require("node:fs"), vm = require("node:vm");
  const source = fs.readFileSync(require("node:path").join(__dirname, "../src/settings.js"), "utf8");
  const extract = (name) => source.match(new RegExp("  function " + name + "\\([\\s\\S]*?\\n  }"))[0];
  const api = {};
  vm.runInNewContext(extract("normalizeChatLadderConfig") + extract("normalizeWatchTimeFullData") + extract("normalizeImportedSettingValue") + "; api.data = normalizeWatchTimeFullData; api.setting = normalizeImportedSettingValue;", { api });
  const data = [{ name: " 가짜   목록 ", ...config(20), runs: [{ index: 0, at: 1000 }], rungs: [[1]] }, { name: "가짜 목록", ...config() }, { name: "가짜빈", rows: [{ name: "", result: "" }] }];
  assert.deepEqual(JSON.parse(JSON.stringify(api.data("cheeseChatLadderLists", data))), L.normalizeLists(data));
  const draft = api.data("cheeseChatLadder", { ...config(), list: " 가짜 목록 ", board: {}, runs: [] });
  assert.deepEqual(Object.keys(draft).sort(), ["list", "rows", "title"]);
  assert.equal(draft.list, "가짜 목록");
  assert.equal(api.data("cheeseChatLadder", []), undefined);
  assert.equal(api.data("cheeseChatLadderLists", [null, {}]), undefined);
  assert.equal(api.setting("cheeseChatLadderObsBg", "chroma"), "chroma");
  assert.equal(api.setting("cheeseChatLadderObsBg", "가짜"), undefined);
  assert.equal(api.setting("cheeseChatLadderObsResultsWidth", 15), 15);
  assert.equal(api.setting("cheeseChatLadderObsResultsWidth", 45), 45);
  for (const width of [14, 46, 24.5, "가짜", null]) assert.equal(api.setting("cheeseChatLadderObsResultsWidth", width), undefined);
  assert.equal(api.setting("cheeseChatLadderObsScale", 90), 90);
  assert.equal(api.setting("cheeseChatLadderObsScale", 91), undefined);
  assert.equal(api.setting("cheeseChatLadderObsSize", "custom"), "custom");
  assert.equal(api.setting("cheeseChatLadderObsCustomSize", { width: 100, height: 200 }), undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(api.setting("cheeseChatLadderObsCustomSize", { width: 600, height: 500 }))), { width: 600, height: 500 });
});
test("프리셋은 순서·팀·당첨·벌칙 결과를 인원에 맞춰 채운다", () => {
  assert.deepEqual(L.presetResults({ type: "order" }, 4), ["1번", "2번", "3번", "4번"]);
  assert.deepEqual(L.presetResults({ type: "teams", count: 2 }, 5), ["1팀", "2팀", "1팀", "2팀", "1팀"]);
  assert.deepEqual(L.presetResults({ type: "winner", count: 2 }, 5), ["당첨", "당첨", "미당첨", "미당첨", "미당첨"]);
  assert.deepEqual(L.presetResults({ type: "penalty", count: 1 }, 3), ["벌칙", "통과", "통과"]);
  const c = { ...config(4), rows: config(4).rows.map((row) => ({ name: row.name, result: "" })), preset: { type: "teams", count: 99 } };
  assert.equal(L.configError(c), "");
  assert.deepEqual(L.normalizeConfig(c).preset, { type: "teams", count: 4 });
  assert.deepEqual(L.normalizePreset({ type: "winner", count: -1 }, 4), { type: "winner", count: 1 });
  assert.equal(L.normalizePreset({ type: "가짜" }, 4), null);
  const lists = L.normalizeLists([{ name: "가짜 프리셋", ...c }]);
  assert.deepEqual(lists[0].preset, { type: "teams", count: 4 });
});
test("초기화는 진행 중 거절하고 끝난 뒤 사다리와 공개 기록을 비운다", () => {
  const s = L.createLadder(); L.build(s, config(), 0, rng(1)); L.reveal(s, false, 1000);
  assert.equal(L.reset(s, 2000), false);
  assert.ok(L.reset(s, 4400));
  assert.equal(s.board, null); assert.deepEqual(s.runs, []);
  L.build(s, config(), 5000, rng(2)); assert.equal(s.board.id, 3);
});
test("이동 구간은 창 크기와 관계없이 논리 좌표에서 정해지고 0~1 경계를 지킨다", () => {
  const s = L.createLadder(); L.build(s, config(16), 0, rng(9));
  for (let i = 0; i < 16; i += 1) {
    assert.deepEqual(L.pathProgress(s.board, i, 0).at(-1), { x: i, y: 0 });
    assert.deepEqual(L.pathProgress(s.board, i, 1), L.trace(s.board, i));
    assert.deepEqual(L.pathProgress(s.board, i, -3), L.pathProgress(s.board, i, 0));
    assert.deepEqual(L.pathProgress(s.board, i, 4), L.pathProgress(s.board, i, 1));
    const half = L.pathProgress(s.board, i, .5);
    assert.ok(half.length > 1 && half.length < L.trace(s.board, i).length);
  }
  assert.deepEqual(L.pathProgress(null, 0, .5), []);
});
test("30자를 넘는 참가자·결과와 프리셋 백업 값을 같은 규칙으로 다듬는다", () => {
  const fs = require("node:fs"), vm = require("node:vm");
  const source = fs.readFileSync(require("node:path").join(__dirname, "../src/settings.js"), "utf8");
  const extract = (name) => source.match(new RegExp("  function " + name + "\\([\\s\\S]*?\\n  }"))[0];
  const api = {}; vm.runInNewContext(extract("normalizeChatLadderConfig") + "; api.normalize = normalizeChatLadderConfig;", { api });
  for (const type of ["order", "teams", "winner", "penalty", "가짜"]) {
    const c = { title: "가짜 프리셋", rows: [{ name: "가".repeat(40), result: "나".repeat(40) }, { name: "가짜둘", result: "가짜결과" }], preset: { type, count: 99 } };
    assert.deepEqual(JSON.parse(JSON.stringify(api.normalize(c))), L.normalizeConfig(c));
    assert.equal(L.normalizeConfig(c).rows[0].name.length, 30);
    if (type === "가짜") assert.equal(L.normalizeConfig(c).rows[0].result.length, 30);
  }
});
test("25~48명은 균등한 두 사다리로 나누고 전체 결과를 공유한다", () => {
  for (let n=25;n<=48;n+=1) {
    const s=L.createLadder(); L.build(s,config(n),0,rng(n));
    assert.equal(s.board.panels.length,2);
    assert.equal(s.board.panels[0].count,Math.ceil(n/2));
    assert.equal(s.board.panels[1].count,Math.floor(n/2));
    assert.ok(s.board.panels.every(p=>p.count<=24));
    assert.ok(!s.board.rungs.some(row=>row.includes(s.board.panels[1].start-1)));
    assert.deepEqual([...s.board.resultOrder].sort((a,b)=>a-b),Array.from({length:n},(_,i)=>i));
    assert.deepEqual(s.board.exits.map((_,i)=>L.resultFor(s.board,i)).sort(),config(n).rows.map(r=>r.result).sort());
  }
  const groups=new Set();
  for(let seed=0;seed<64;seed+=1){const s=L.createLadder();L.build(s,config(48),0,rng(seed));groups.add(s.board.resultOrder.indexOf(0)<24?'위':'아래');}
  assert.deepEqual([...groups].sort(),['아래','위']);
});
test("모든 사다리에 대각선이 있고 같은 짝에 도착한다", () => {
  const s=L.createLadder();L.build(s,config(48),0,rng(2));
  assert.ok(s.board.slants.some(row=>row.length));
  let diagonal=0;
  for(let i=0;i<48;i+=1){const path=L.trace(s.board,i);for(let j=1;j<path.length;j+=1)if(path[j].x!==path[j-1].x&&path[j].y!==path[j-1].y)diagonal+=1;}
  assert.ok(diagonal>0);
});
test("참가자 섞기는 이름·결과 입력을 보존하고 시작 전 모든 창에 같은 순서를 보낸다", () => {
  const s=L.createLadder();L.build(s,config(48),0,rng(8));const rows=JSON.stringify(s.board.rows),before=[...s.board.order],exits=[...s.board.exits];
  assert.ok(L.shuffleParticipants(s,1,rng(3)));assert.notDeepEqual(s.board.order,before);
  assert.deepEqual([...s.board.order].sort((a,b)=>a-b),before);assert.equal(JSON.stringify(s.board.rows),rows);assert.deepEqual(s.board.exits,exits);
  assert.equal(L.nameAt(s.board,0),s.board.rows[s.board.order[0]].name);
  const snap=L.snapshot(s);assert.deepEqual(snap.board.order,s.board.order);
  L.reveal(s,false,100);assert.equal(L.shuffleParticipants(s,1000,rng(4)),false);assert.equal(L.shuffleParticipants(s,99999,rng(4)),false);
});
test("기울어진 연결선은 한 개씩이며 서로 교차하지 않는다", () => {
  for (let seed = 0; seed < 32; seed += 1) {
    const s = L.createLadder(); L.build(s, config(48), 0, rng(seed));
    const lines = s.board.slants.flatMap((row, y) => row.map((edge) => L.rungEndpoints(s.board, y, edge)));
    const cross = (a, b, c) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    for (let i=0;i<lines.length;i+=1) for(let j=i+1;j<lines.length;j+=1) {
      const [a,b]=lines[i], [c,d]=lines[j];
      assert.ok(!(cross(a,b,c)*cross(a,b,d)<=0 && cross(c,d,a)*cross(c,d,b)<=0));
    }
    for(let slot=0;slot<48;slot+=1) {
      const path=L.trace(s.board,slot);
      for(let i=1;i<path.length;i+=1) if(path[i].x!==path[i-1].x) {
        const row=Math.round((path[i].y+path[i-1].y)/2)-1;
        const ends=L.rungEndpoints(s.board,row,Math.min(path[i].x,path[i-1].x));
        assert.deepEqual([path[i-1],path[i]].sort((a,b)=>a.x-b.x),ends);
      }
    }
  }
});
test("프리셋 결과를 순번·팀·당첨·벌칙 순서로 정렬하고 같은 그룹은 참가자 순서를 지킨다", () => {
  const b={...config(6),order:[3,0,4,1,5,2],exits:[4,1,5,0,3,2],resultOrder:[1,4,0,5,2,3]};
  const all=[0,1,2,3,4,5];
  b.preset={type:"order",count:1};assert.deepEqual(L.resultGroups(b,all),[{label:"",indices:[5,3,0,2,1,4]}]);
  b.preset={type:"teams",count:2};assert.deepEqual(L.resultGroups(b,all),[{label:"1팀",indices:[1,5,0]},{label:"2팀",indices:[3,2,4]}]);
  assert.deepEqual(L.resultGroups(b,[0,2,3]),[{label:"1팀",indices:[0]},{label:"2팀",indices:[3,2]}]);
  for(const type of ["winner","penalty"]){b.preset={type,count:2};assert.deepEqual(L.resultGroups(b,all),[{label:"",indices:[3,5,1,0,2,4]}]);}
  delete b.preset;assert.deepEqual(L.resultGroups(b,[4,2,0]),[{label:"",indices:[4,2,0]}]);
  assert.deepEqual(all,[0,1,2,3,4,5]);
});
console.log(`\n${passed}개 묶음 통과`);
