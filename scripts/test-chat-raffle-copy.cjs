// 채팅 추첨: 당첨자마다 뽑을 때의 구독 조건(sub)을 기록하고, 당첨자 복사가 조건이 다른 뽑기를 나눠 묶는지 본다.
// 실행: node scripts/test-chat-raffle-copy.cjs
const fs = require("fs");
const path = require("path");
const vm = require("vm");

let failed = 0;
const ok = (cond, name) => {
  if (cond) console.log(`  PASS ${name}`);
  else {
    failed += 1;
    console.log(`  FAIL ${name}`);
  }
};

const root = path.join(__dirname, "..");
const ctx = vm.createContext({ console, crypto: require("crypto").webcrypto });
vm.runInContext(fs.readFileSync(path.join(root, "src/chatRaffleEngine.js"), "utf8"), ctx);
const RAFFLE = ctx.CheeseChatRaffleEngine;

// ── 엔진: 뽑을 때 구독 조건 기록 ──
const raffle = RAFFLE.createRaffle({ title: "가짜 추첨", winners: 1 }, 1000);
const person = (nick, subscribed, subMonths = 0, subTier = 0) => ({ nick, transparent: false, tIndex: 0, badges: [], role: "", subscribed, subMonths, subTier, bot: false, at: 1000 });
raffle.entrants.set("u1", person("가짜하나", true, 5, 1));
raffle.entrants.set("u2", person("가짜둘", false));
raffle.entrants.set("u3", person("가짜셋", true, 12, 2));
RAFFLE.closeRaffle(raffle, 2000);
RAFFLE.setFilters(raffle, { subscribersOnly: true, subMonthMode: "min", subMonths: 3 });
RAFFLE.draw(raffle, 1, new Set(), 3000);
RAFFLE.setFilters(raffle, { subscribersOnly: false });
RAFFLE.draw(raffle, 1, new Set(), 4000);
const subs = raffle.winners.map((w) => w.sub);
ok(subs.length === 2 && subs[0] && subs[0].mode === "min" && subs[0].months === 3 && subs[0].tier === "any", `구독자만으로 뽑은 당첨자는 조건을 기록한다(${JSON.stringify(subs[0])})`);
ok(subs[1] === null, "구독자만이 아닐 때 뽑은 당첨자는 null");
const snap = RAFFLE.snapshot(raffle, new Set());
ok(snap.winners.length === 2 && snap.winners[0].sub?.mode === "min" && snap.winners[1].sub === null, "스냅숏 당첨자에도 sub");

// ── 화면: copyText 나눠 묶기 ──
const page = fs.readFileSync(path.join(root, "src/chatPollPage.js"), "utf8");
const grab = (name) => {
  const m = page.match(new RegExp(`\\n  function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n`));
  if (!m) throw new Error(`함수 없음: ${name}`);
  return m[0];
};
const pctx = vm.createContext({ RAFFLE, state: { copy: { marker: "number", custom: "" } } });
vm.runInContext(grab("subMonthText") + grab("winnerSubLabel") + grab("copyText"), pctx);
const copy = (winners, marker = "number") => {
  pctx.state.copy.marker = marker;
  return vm.runInContext(`copyText(${JSON.stringify({ title: "가짜 추첨", winners })})`, pctx);
};
const sub3 = { mode: "min", months: 3, tier: "any" };
ok(copy([{ name: "가짜하나", sub: null }, { name: "가짜둘", sub: null }]) === "가짜 추첨\n1. 가짜하나\n2. 가짜둘", "조건이 하나뿐(구독 조건 없음)이면 예전처럼 한 목록");
ok(copy([{ name: "가짜하나", sub: sub3 }, { name: "가짜둘", sub: sub3 }]) === "가짜 추첨\n[구독 3개월 이상]\n1. 가짜하나\n2. 가짜둘", "모두 같은 구독 조건이면 한 목록 위에 그 조건([구독 3개월 이상])");
ok(copy([{ name: "가짜하나", sub: { mode: "any", months: 1, tier: "any" } }], "dot") === "가짜 추첨\n[구독자만]\n· 가짜하나", "개월·티어 조건 없는 구독자만이면 [구독자만]");
const mixed = copy([{ name: "가짜하나", sub: sub3 }, { name: "가짜둘", sub: null }, { name: "가짜셋", sub: sub3 }, { name: "가짜넷", sub: { mode: "any", months: 1, tier: "2" } }]);
ok(mixed === "가짜 추첨\n[구독 3개월 이상]\n1. 가짜하나\n2. 가짜셋\n\n[구독 조건 없음]\n1. 가짜둘\n\n[구독자만(2티어)]\n1. 가짜넷", `조건이 섞이면 먼저 나온 조건 순으로 묶고 번호는 묶음마다 1부터(${JSON.stringify(mixed)})`);
ok(copy([{ name: "가짜하나", sub: sub3 }, { name: "가짜둘" }], "dash") === "가짜 추첨\n[구독 3개월 이상]\n- 가짜하나\n\n[구독 조건 없음]\n- 가짜둘", "다른 양식('-')도 같고, sub 가 없는 예전 당첨자는 구독 조건 없음");

console.log(failed ? `${failed} FAIL` : "ALL PASS");
process.exit(failed ? 1 : 0);
