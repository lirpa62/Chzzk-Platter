// 파티 후원 기록(실측 2026-11-30).
// - 요청 훅(missionDonate.js, MAIN): POST commercial/v1/party-donate 를 잡아 후원한 채널·금액·익명·파티 번호를 알린다.
// - content.js: 대기 목록(party-donations/my/active)에서 같은 금액·2분 안 항목을 찾아 내역 번호·파티 이름·상태를 붙인다.
// - 저장소 병합: 다시보기 채팅 행과 합쳐져도 훅이 아는 상태·번호가 남는다(본문은 보지 않고 금액·5초 안 시각).
// - 리캡 가져오기: 대기·확정 내역을 저장된 행에 맞춘다(번호 우선, 없으면 금액·2분).
// 채널·파티 이름은 지어낸 값이다.
"use strict";
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "..");
const read = (file) => readFileSync(join(root, file), "utf8");
const checks = [];
const check = (condition, label) => {
  assert.ok(condition, label);
  checks.push(label);
};

const WATCHED = "a".repeat(32); // 후원한(보던) 채널
const HOST = "b".repeat(32); // 파티 호스트 채널

(async () => {
  // 1) 요청 훅
  {
    const posted = [];
    const response = {
      ok: true,
      clone: () => ({ json: async () => ({ code: 200, message: null, content: { partyNo: 101, partyDonationSettingNo: 7 } }) }),
    };
    function FakeXhr() {}
    FakeXhr.prototype.open = function () {};
    FakeXhr.prototype.send = function () {};
    const window = {
      fetch: async () => response,
      postMessage: (data) => posted.push(data),
    };
    const ctx = {
      window,
      XMLHttpRequest: FakeXhr,
      location: { href: `https://chzzk.naver.com/live/${WATCHED}`, pathname: `/live/${WATCHED}`, origin: "https://chzzk.naver.com" },
      URL,
      URLSearchParams,
      Date,
      JSON,
      Number,
      String,
      Promise,
    };
    vm.createContext(ctx);
    vm.runInContext(read("src/missionDonate.js"), ctx);
    const body = JSON.stringify({
      partyNo: 101, partyDonationSettingNo: 7, donationType: "PARTY", channelId: WATCHED, liveId: 555,
      payType: "CURRENCY", payAmount: 1000, anonymous: true, replaceProhibitWord: false,
    });
    await window.fetch("https://api.chzzk.naver.com/commercial/v1/party-donate", { method: "POST", body });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const msg = posted[0];
    check(msg?.source === "cheese-mission-donate" && msg.type === "party" && msg.channelId === WATCHED &&
      msg.amount === 1000 && msg.anonymous === true && msg.partyNo === 101 && msg.liveId === 555 && msg.at > 0,
    `party-donate 요청을 잡아 후원한 채널·금액·익명·파티 번호를 알린다 ${JSON.stringify(msg)}`);
    posted.length = 0;
    await window.fetch("https://api.chzzk.naver.com/service/v1/donations/party-donations/my/active?page=0&size=50");
    check(posted.length === 0, "다른 요청(내역 조회 등)은 잡지 않는다");

    // 치지직은 party-donate 를 XHR 로 보낸다(실측).
    const xhr = new ctx.XMLHttpRequest();
    const listeners = {};
    xhr.addEventListener = (type, fn) => { listeners[type] = fn; };
    xhr.open("POST", "https://api.chzzk.naver.com/commercial/v1/party-donate");
    xhr.send(JSON.stringify({ partyNo: 202, donationType: "PARTY", channelId: WATCHED, liveId: 9, payType: "CURRENCY", payAmount: 3000, anonymous: false }));
    xhr.status = 200;
    xhr.response = JSON.stringify({ code: 200, message: null, content: { partyNo: 202, partyDonationSettingNo: 8 } });
    listeners.loadend?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    const viaXhr = posted[0];
    check(viaXhr?.type === "party" && viaXhr.amount === 3000 && viaXhr.anonymous === false && viaXhr.partyNo === 202 && viaXhr.channelId === WATCHED,
      `XHR 로 보낸 party-donate 도 잡는다 ${JSON.stringify(viaXhr)}`);
  }

  // 2) content.js: 대기 목록에서 같은 후원 찾기
  {
    const src = read("src/content.js");
    const pick = (name) => {
      const m = src.match(new RegExp(`\\n  (?:async )?function ${name}\\([\\s\\S]*?\\n  \\}\\n`));
      assert.ok(m, name);
      return m[0];
    };
    const url = src.match(/\n  const PARTY_DONATION_ACTIVE_URL =\n?\s*"[^"]+";/)[0];
    const at = new Date(2026, 10, 30, 2, 18, 27).getTime();
    const ctx = {
      Date, Number, String, Math, Array,
      fetch: async () => ({
        ok: true,
        json: async () => ({ content: { data: [
          { partyDonationNo: 1, payAmount: 1000, status: "HOLDING", hostChannelId: HOST, partyName: "지어낸파티", donationDateTime: "2026-11-30 01:00:00" },
          { partyDonationNo: 2, payAmount: 5000, status: "HOLDING", hostChannelId: HOST, partyName: "지어낸파티", donationDateTime: "2026-11-30 02:18:28" },
          { partyDonationNo: 79361, payAmount: 1000, status: "HOLDING", hostChannelId: HOST, hostChannelName: "호스트", partyName: "지어낸파티", donationDateTime: "2026-11-30 02:18:28" },
        ] } }),
      }),
    };
    vm.createContext(ctx);
    vm.runInContext(`${url}\n${pick("parsePartyDonationDate")}\n${pick("findActivePartyDonation")}\nthis.find = findActivePartyDonation;`, ctx);
    const found = await ctx.find(at, 1000);
    check(found?.partyDonationNo === 79361, "대기 목록에서 금액이 같고 2분 안인 항목을 고른다(시각이 먼 같은 금액, 같은 시각의 다른 금액은 빼고)");
    check((await ctx.find(at + 10 * 60000, 1000)) === null, "2분 넘게 떨어진 항목은 같은 후원으로 보지 않는다");
    check(/type: "PARTY",\s*amount,\s*src: "party",\s*status: String\(found\?\.status \|\| "HOLDING"\)/.test(src),
      "훅 기록은 src:\"party\"·상태(못 찾으면 HOLDING)로 후원한 채널에 남는다");
  }

  // 3) 저장소 병합: 다시보기 채팅 행과 합쳐져도 훅 정보가 남는다
  {
    const ctx = { globalThis: {}, JSON, Number, String, Math, Map, Set, Array, Object, Promise };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(read("src/chatRecapStore.js"), ctx);
    const STORE = ctx.CheeseChatRecapStore;
    const keyOf = (d) => (d ? `${d.kind}:${d.type}|${d.amount}` : "");
    const hook = { t: 1_000_000, m: "", d: { kind: "DONATION", type: "PARTY", amount: 1000, src: "party", status: "HOLDING", partyDonationNo: 79361, anonymous: true, hostChannelId: HOST } };
    const chat = { t: 1_002_000, m: "", n: "123", v: 50, i: "x1", d: { kind: "DONATION", type: "PARTY", amount: 1000, src: "chat", partyName: "지어낸파티", partyNo: 101 } };
    const result = STORE.reconcileCompleteVodRows([hook], [chat], "123", keyOf);
    const row = result.items[0];
    check(result.items.length === 1 && row.n === "123" && row.v === 50 && row.t === 1_000_000 &&
      row.d.src === "party" && row.d.status === "HOLDING" && row.d.partyDonationNo === 79361 && row.d.partyName === "지어낸파티",
    `다시보기 채팅 행과 합쳐도 대기 상태·내역 번호·후원 시각이 남고 파티 이름은 채워진다 ${JSON.stringify(result.items)}`);
    const matches = STORE.matchUnlinkedLiveRows([hook], [{ t: 1_003_000, m: "응원해요", d: chat.d }], keyOf, 5000);
    check(matches.has(0), "파티 후원은 본문이 달라도(훅이 메시지를 못 읽음) 금액·5초 안 시각으로 다시보기 채팅과 잇는다");
    const notParty = { t: 1_000_000, m: "", d: { kind: "DONATION", type: "CHAT", amount: 1000, src: "chat" } };
    check(!STORE.matchUnlinkedLiveRows([notParty], [{ t: 1_001_000, m: "다른 말", d: notParty.d }], keyOf, 5000).has(0),
      "일반 후원은 지금처럼 본문까지 같아야 잇는다");
  }

  // 4) 리캡 가져오기: 대기·확정 내역을 저장된 행에 맞춘다
  {
    const src = read("src/chatRecap.js");
    const pick = (name) => {
      const m = src.match(new RegExp(`\\n  (?:async )?function ${name}\\([\\s\\S]*?\\n  \\}\\n`));
      assert.ok(m, name);
      return m[0];
    };
    const ctx = { Date, Number, String, Math, HASH_RE: /^[0-9a-f]{32}$/ };
    vm.createContext(ctx);
    vm.runInContext(`const PARTY_MATCH_WINDOW_MS = 120000;\n${pick("parseHistoryDate")}\n${pick("partyDonationEntry")}\n${pick("isPartyRow")}\n${pick("partyEntryMatches")}\n${pick("applyPartyEntry")}\n` +
      "this.entry = partyDonationEntry; this.matches = partyEntryMatches; this.apply = applyPartyEntry;", ctx);
    const at = new Date(2026, 10, 30, 2, 18, 27).getTime();
    const holding = ctx.entry({ partyDonationNo: 79361, payAmount: 1000, status: "HOLDING", hostChannelId: HOST, hostChannelName: "호스트", partyName: "지어낸파티", donationText: null, donationDateTime: "2026-11-30 02:18:28" }, false);
    check(holding.no === 79361 && holding.status === "HOLDING" && holding.hostChannelId === HOST && holding.t === at + 1000, "대기 내역 항목을 읽는다");
    const done = ctx.entry({ partyDonationNo: 79361, payAmount: 1000, hostChannelId: HOST, donationDateTime: "2026-11-30 02:18:28" }, true);
    check(done.status === "COMPLETED", "확정 목록 항목에 상태가 없으면 COMPLETED 로 본다");
    // 실측(2026-12-08) 확정 목록 모양: status "COMPLETED" 가 그대로 온다(이름은 지어낸 값).
    const real = ctx.entry({ partyDonationNo: 79361, payAmount: 1000, status: "COMPLETED", hostChannelName: "지어낸호스트", hostChannelId: HOST,
      hostChannelProfileImageUrl: "https://nng-phinf.pstatic.net/x.jpg", partyName: "지어낸파티", donationText: null, donationDateTime: "2026-11-30 02:18:28" }, true);
    check(real.status === "COMPLETED" && real.no === 79361 && real.partyName === "지어낸파티", "실측 확정 항목(status COMPLETED)을 읽는다");
    const hookRow = { t: at, m: "", d: { kind: "DONATION", type: "PARTY", amount: 1000, src: "party", status: "HOLDING" } };
    check(ctx.matches(hookRow, done), "번호가 아직 없는 훅 행은 금액·2분 안 시각으로 맞춘다");
    check(!ctx.matches({ ...hookRow, d: { ...hookRow.d, partyDonationNo: 5 } }, done), "번호가 있으면 번호가 같아야 한다");
    check(!ctx.matches({ ...hookRow, d: { ...hookRow.d, amount: 2000 } }, done), "금액이 다르면 다른 후원이다");
    const applied = ctx.apply(hookRow, done, WATCHED);
    check(applied.t === at && applied.d.status === "COMPLETED" && applied.d.partyDonationNo === 79361 &&
      applied.d.hostChannelId === HOST && applied.d.src === "party",
    `확정되면 상태·번호·호스트를 고치고 후원 시각은 그대로 둔다 ${JSON.stringify(applied)}`);
    check(!("hostChannelId" in ctx.apply(hookRow, done, HOST).d), "호스트 채널에서 후원했으면 호스트를 따로 적지 않는다");
    check(/hostOnly: true/.test(src) && /fetchPartyDonationList\("active"\)/.test(src) && /fetchPartyDonationList\("completed", d\.getFullYear\(\), d\.getMonth\(\) \+ 1\)/.test(src),
      "가져오기는 대기 목록과 달별 확정 목록을 읽고, 훅 기록이 없는 후원은 호스트 채널에 hostOnly 로 남긴다");
  }

  // 5) 보이는 곳: 대기 표시
  {
    const archive = read("src/chatArchive.js");
    const content = read("src/content.js");
    check(/partyHolding\(d\) \? `\$\{text\} · 대기` : text/.test(archive), "내 채팅 보관함: 대기 중인 파티 후원은 '· 대기'를 붙인다");
    check(/if \(holding\) el\.textContent \+= " · 대기";/.test(content), "다시보기 내 채팅 패널: 대기 중인 파티 후원은 '· 대기'를 붙인다");
  }

  console.log(checks.map((label) => `  PASS ${label}`).join("\n"));
  console.log("전부 통과");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
