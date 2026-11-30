// 선물받은 구독권 한 번이 여러 줄로 남은 경우(결제 내역 줄 + 선물 줄로 바뀐 내 구독 알림 줄들)를
// 채팅 리캡·보관함·후원·구독 통계가 한 번으로 본다. chatRecapStore.collapseRepeatedGiftReceived 를 실제 파일로 돌린다.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let failed = 0;
const ok = (c, l) => {
  console.log((c ? "  PASS " : "  FAIL ") + l);
  if (!c) failed += 1;
};

const sandbox = { globalThis: {} };
sandbox.globalThis = sandbox;
vm.runInNewContext(read("src/chatRecapStore.js"), sandbox);
const collapse = sandbox.CheeseChatRecapStore.collapseRepeatedGiftReceived;
ok(typeof collapse === "function", "저장소 모듈이 collapseRepeatedGiftReceived 를 내보낸다");

const C1 = "11".repeat(16);
const C2 = "22".repeat(16);
const CHAT_T = Date.UTC(2026, 7, 16, 13, 57, 2) + 924; // 채팅 시각(밀리초 있음)
const PAY_T = Date.UTC(2026, 7, 16, 13, 57, 4); // 결제 내역 시각(초 단위)
const gift = (extra = {}) => ({ kind: "GIFT_RECEIVED", tier: 1, month: 1, anonymous: false, who: "가짜보낸이", src: "history", ...extra });

// 진단에서 본 모양 그대로: 라이브 줄 4개(같은 시각·본문) + 다시보기 줄 1개 + 결제 내역 줄 1개.
const burst = [
  ...Array.from({ length: 4 }, () => ({ t: CHAT_T, m: "가짜알림문", d: gift(), c: C1 })),
  { t: CHAT_T, m: "가짜알림문", n: "900001", v: 10614, d: gift(), c: C1 },
  { t: PAY_T, m: "", n: "900001", v: 10615, d: gift(), c: C1 },
];
const other = [
  { t: PAY_T - 200 * 24 * 3600 * 1000, m: "", d: gift({ who: "" , anonymous: true }), c: C1 }, // 다른 날 선물
  { t: PAY_T + 1000, m: "", d: gift(), c: C2 }, // 다른 채널, 같은 시각대
  { t: PAY_T + 2000, m: "", d: gift({ tier: 2 }), c: C1 }, // 같은 채널, 다른 티어
  { t: PAY_T, m: "채팅", c: C1 }, // 일반 채팅
  { t: PAY_T + 500, m: "", d: { kind: "GIFT_SENT", tier: 1, quantity: 1, src: "history" }, c: C1 },
  { t: PAY_T + 600, m: "", d: { kind: "GIFT_SENT", tier: 1, quantity: 1, src: "history" }, c: C1 }, // 선물한 것은 그대로
];
const out = collapse([...burst, ...other]);
const c1Tier1 = out.filter((r) => r.c === C1 && r.d?.kind === "GIFT_RECEIVED" && r.d.tier === 1);
ok(c1Tier1.length === 2, `한 선물의 여섯 줄은 한 줄로(같은 채널·티어 선물 ${c1Tier1.length}줄 = 그날 1 + 다른 날 1)`);
const kept = c1Tier1.find((r) => Math.abs(r.t - PAY_T) < 10000);
ok(kept && kept.t === PAY_T && kept.v === 10615, "남기는 줄은 결제 내역 시각(초 단위) 줄");
ok(out.some((r) => r.c === C2 && r.d?.kind === "GIFT_RECEIVED"), "다른 채널 선물은 남긴다");
ok(out.some((r) => r.c === C1 && r.d?.tier === 2), "같은 채널이라도 다른 티어는 남긴다");
ok(out.filter((r) => r.d?.kind === "GIFT_SENT").length === 2, "선물한 구독권은 건드리지 않는다");
ok(out.some((r) => r.m === "채팅" && !r.d), "일반 채팅은 그대로");
ok(out.length === burst.length + other.length - 5, `전체 ${burst.length + other.length}줄 → ${out.length}줄`);

// 보낸 사람이 남기는 줄에 없으면 다른 줄에서 채운다. 원본은 바꾸지 않는다.
const noWho = [
  { t: CHAT_T, m: "", d: gift({ who: "가짜이름" }), c: C1 },
  { t: PAY_T, m: "", d: gift({ who: "" }), c: C1 },
];
const merged = collapse(noWho);
ok(merged.length === 1 && merged[0].t === PAY_T && merged[0].d.who === "가짜이름" && noWho[1].d.who === "", "보낸 사람은 빈 쪽을 채우고 원본 줄은 바꾸지 않는다");

// 바꿀 것이 없으면 같은 배열을 돌려준다.
const plain = [{ t: 1, m: "a", c: C1 }];
ok(collapse(plain) === plain, "중복이 없으면 같은 배열");
ok(collapse([]).length === 0 && collapse(null).length === 0, "빈 값도 처리");

// 연결: 채팅 리캡(lastData.donations 의 출처)·보관함·통계가 같은 함수를 쓴다.
ok(/out\.donations = STORE_API\.collapseRepeatedGiftReceived\(/.test(read("src/chatRecap.js")), "채팅 리캡 loadRecap 이 접는다(모든 선물 집계의 출처)");
ok(/STORE_API\.collapseRepeatedGiftReceived\(channelRows/.test(read("src/chatArchive.js")), "보관함이 채널별로 접는다(채널 개수도 맞음)");
ok(/STORE_API\.collapseRepeatedGiftReceived\(rows/.test(read("src/supportStats.js")), "후원·구독 통계도 같은 함수를 쓴다");

console.log(failed ? `\n${failed} FAIL` : "\nALL PASS");
process.exit(failed ? 1 : 0);
