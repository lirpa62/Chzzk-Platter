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
ok(kept && kept.m === "가짜알림문", "남기는 줄에 본문이 없으면 내 구독 알림 문구를 채운다(보관함에서 문구가 사라지지 않게)");
ok(burst[5].m === "", "원본 줄은 바꾸지 않는다");
const noVod = collapse([
  { t: CHAT_T, m: "가짜알림문", n: "900002", v: 77, i: "fake-id", d: gift(), c: C1 },
  { t: PAY_T, m: "", d: gift(), c: C1 },
]);
ok(noVod.length === 1 && noVod[0].t === PAY_T && noVod[0].n === "900002" && noVod[0].v === 77 && noVod[0].i === "fake-id" && noVod[0].m === "가짜알림문", "다시보기 위치가 없는 결제 내역 줄에는 다른 줄의 위치·ID 를 채운다");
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

// ── 저장할 때 정리(writeMerged): 새 중복을 막고, 쌓인 중복은 그 달 기록이 다음에 저장될 때 정리된다 ──
(async () => {
  const api = sandbox.CheeseChatRecapStore;
  const data = {};
  const storage = {
    async get(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(list.filter((k) => k in data).map((k) => [k, data[k]]));
    },
    async set(obj) { Object.assign(data, JSON.parse(JSON.stringify(obj))); },
    async remove(keys) { for (const k of [].concat(keys)) delete data[k]; },
  };
  const KEY = `chatRecap:${"ab".repeat(16)}:${C1}:2026-08`;
  // 이미 쌓인 모양: 진단과 같은 여섯 줄 + 칸 순서만 다른 같은 채팅 두 줄 + 보통 채팅.
  const plainA = { t: CHAT_T - 60000, m: "같은 채팅", d: { kind: "DONATION", type: "CHAT", amount: 1000, src: "history" } };
  const plainB = { d: { src: "history", amount: 1000, type: "CHAT", kind: "DONATION" }, m: "같은 채팅", t: CHAT_T - 60000 };
  data[KEY] = { v: 2, at: 1, parts: 0, items: [...burst.map(({ c, ...row }) => row), plainA, plainB, { t: CHAT_T - 120000, m: "보통 채팅" }] };
  const state = await api.readForMerge(storage, KEY, [{ t: CHAT_T + 300000, m: "새 채팅" }]);
  await api.writeMerged(storage, state, [...state.items, { t: CHAT_T + 300000, m: "새 채팅" }], 5000);
  const saved = data[KEY].items;
  const gifts = saved.filter((r) => r.d?.kind === "GIFT_RECEIVED");
  ok(gifts.length === 1 && gifts[0].t === PAY_T && gifts[0].m === "가짜알림문" && gifts[0].v === 10615, `다음 저장 때 쌓인 같은 선물 여섯 줄이 한 줄로(본문·위치 보존)`);
  ok(saved.filter((r) => r.m === "같은 채팅").length === 1, "칸 순서만 다른 같은 줄도 한 줄로");
  ok(saved.some((r) => r.m === "보통 채팅") && saved.some((r) => r.m === "새 채팅") && saved.length === 4, `다른 기록은 그대로(저장 ${saved.length}줄)`);
  ok(saved.every((r, i) => !i || saved[i - 1].t <= r.t), "시간순 유지");
  const src = read("src/chatRecapStore.js");
  ok(/const items = sortItems\(normalizeStoredRecapRows\(sourceItems\)\)/.test(src), "모든 저장이 거치는 writeMerged 안에서 정리한다");

  // 연결: 채팅 리캡(lastData.donations 의 출처)·보관함·통계가 같은 함수를 쓴다.
ok(/out\.donations = STORE_API\.collapseRepeatedGiftReceived\(/.test(read("src/chatRecap.js")), "채팅 리캡 loadRecap 이 접는다(모든 선물 집계의 출처)");
ok(/STORE_API\.collapseRepeatedGiftReceived\(channelRows/.test(read("src/chatArchive.js")), "보관함이 채널별로 접는다(채널 개수도 맞음)");
ok(/STORE_API\.collapseRepeatedGiftReceived\(rows/.test(read("src/supportStats.js")), "후원·구독 통계도 같은 함수를 쓴다");

  console.log(failed ? `\n${failed} FAIL` : "\nALL PASS");
  process.exit(failed ? 1 : 0);
})();
