// 채팅 투표(내 방송): 소켓 채팅(cmd 93101)을 commentBlock.js 가 넘기고, chatPoll.js 가 표를 세며,
// chatPoll.html(조작 창·OBS 창)이 그 상태를 그린다. 엔진 단위 시험 + 실제 확장을 헤드리스로 띄운 끝까지 흐름.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
// 룰렛 후원 연동 켜짐(치지직 탭·리모컨 두 곳의 WHEEL_DONATION_ENABLED). 꺼 둔 판에서는 후원 시험 대신 숨김·거절을 본다.
const wheelDonationFlag = (p) => read(p).match(/const WHEEL_DONATION_ENABLED = (true|false);/)?.[1];
const WHEEL_DONATION_ON = wheelDonationFlag("src/chatPollPage.js") === "true";
let failed = 0;
const ok = (c, l) => {
  console.log((c ? "  PASS " : "  FAIL ") + l);
  if (!c) failed += 1;
};

// ── 엔진 ──
const sandbox = {};
sandbox.globalThis = sandbox;
vm.runInNewContext(read("src/chatPollEngine.js"), sandbox);
const E = sandbox.CheeseChatPollEngine;
const numberDef = E.normalizeDefinition({ title: " 저녁 ", mode: "number", command: "!투표", options: [{ label: "치킨" }, { label: "피자" }, { label: "" }, { label: "떡볶이" }], durationSec: 60 });
ok(numberDef.options.length === 3 && numberDef.title === "저녁", "빈 항목은 버리고 제목을 다듬는다");
ok(E.parseVote(numberDef, "!투표 2") === 1 && E.parseVote(numberDef, "!투표2") === 1 && E.parseVote(numberDef, "! 투표 3번") === 2 && E.parseVote(numberDef, "！투표 1") === 0, "번호 방식: 띄어쓰기·'번'·전각 느낌표를 같게 본다");
ok(E.parseVote(numberDef, "!투표 4") === -1 && E.parseVote(numberDef, "!투표 2번 할까") === -1 && E.parseVote(numberDef, "투표 2") === -1 && E.parseVote(numberDef, "ㅋㅋ !투표 1") === -1, "없는 번호·뒤에 말이 붙은 채팅·명령어 없는 채팅은 표가 아니다");
const keywordDef = E.normalizeDefinition({ mode: "keyword", options: [{ label: "성공", keyword: "!성공" }, { label: "실패", keyword: "!실패" }, { label: "중복", keyword: "! 성공" }] });
ok(keywordDef.options.length === 2, "명령어 방식: 띄어쓰기만 다른 같은 명령어는 하나만 둔다");
ok(E.parseVote(keywordDef, "! 실패") === 1 && E.parseVote(keywordDef, "!성공") === 0 && E.parseVote(keywordDef, "!성공이요") === -1, "명령어 방식: '! 실패'도 실패, 말이 붙으면 아니다");
ok(E.definitionError(E.normalizeDefinition({ options: [{ label: "하나" }] })) !== "", "항목이 둘보다 적으면 시작하지 않는다");
const numberContains = { ...numberDef, match: "contains" };
ok(E.parseVote(numberContains, "ㅋㅋ !투표 2 가자") === 1 && E.parseVote(numberContains, "!투표 12") === -1 && E.parseVote(numberContains, "투표 2") === -1, "포함되면(번호): 채팅 안의 '!투표 2'도 표, 두 자리 번호는 없는 항목이면 아니다");
const keywordContains = { ...keywordDef, match: "contains" };
ok(E.parseVote(keywordContains, "!성공이요 ㅋㅋ") === 0 && E.parseVote(keywordContains, "!성공 아니면 !실패") === -1, "포함되면(명령어): 들어 있으면 표, 두 항목이 다 있으면 애매해서 세지 않는다");
ok(E.normalizeDefinition({ options: [] }).match === "exact", "기본은 정확히 일치");
const tState = E.timerState({ status: "running", startedAt: 0, endsAt: 100000 }, 30000);
ok(tState.tone === "ok" && E.timerState({ status: "running", startedAt: 0, endsAt: 100000 }, 70000).tone === "warn" && E.timerState({ status: "running", startedAt: 0, endsAt: 100000 }, 95000).tone === "danger", "남은 시간 색: 반 넘게 초록, 5분의 1 넘게 주황, 그 아래 빨강");
ok(!tState.shake && E.timerState({ status: "running", startedAt: 0, endsAt: 100000 }, 91000).shake, "10초 이하면 흔들림");
ok(E.CHROMA_COLORS.every((c) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); return !(g > r + 40 && g > b + 40); }), "크로마키 색에는 초록 계열이 없다");

const T0 = 1_000_000;
const poll = E.createPoll(numberDef, T0);
const chat = (uid, msg, extra = {}) => ({ uid, msg, time: T0 + 1000, nick: `가짜${uid}`, transparent: false, ...extra });
E.applyChats(poll, [chat("a", "!투표 1"), chat("b", "!투표 2"), chat("a", "!투표 3"), chat("c", "안녕"), chat("t1", "!투표 2", { transparent: true, nick: "" }), chat("t2", "!투표 2", { transparent: true, nick: "" }), chat("t1", "!투표 1", { transparent: true })], T0 + 1000);
let snap = E.snapshot(poll, T0 + 2000);
ok(snap.total === 4 && snap.options.map((o) => o.votes).join(",") === "1,2,1", `한 사람 마지막 표만 센다(${snap.options.map((o) => o.votes).join(",")})`);
ok(snap.chatCount === 7 && snap.voteChatCount === 6, "확인한 채팅 수와 표 채팅 수");
const names = snap.options.flatMap((o) => o.voters.map((v) => v.alias || v.name));
ok(names.includes("투명 닉네임 1") && names.includes("투명 닉네임 2") && !names.some((n) => n === "" || /undefined/.test(n)), `투명 닉네임은 사람별 번호 별칭(${names.join(", ")})`);
ok(snap.options[0].voters[0].alias === "투명 닉네임 1" && snap.options[0].voters[0].name === "가짜t1" && snap.options[0].voters[0].transparent, "투표자 목록은 최근 표부터(투명 닉네임은 이름·번호 별칭·표시를 함께)");
ok(!JSON.stringify(snap).includes('"a"') && !/uid/.test(JSON.stringify(snap)), "창으로 넘기는 모양에 사람 해시를 넣지 않는다");
E.applyChats(poll, [{ uid: "late", msg: "!투표 1", time: T0 + 61000 }], T0 + 30000);
ok(E.snapshot(poll, T0 + 30000).total === 4, "마감 시각 뒤에 보낸 채팅은 세지 않는다");
ok(E.extendPoll(poll, 30, T0 + 30000) && poll.endsAt === T0 + 90000, "+30초 연장");
{
  const free = E.createPoll({ title: "제한 없음", mode: "number", command: "!투표", options: [{ label: "가" }, { label: "나" }], durationSec: 0 }, T0);
  ok(free && free.endsAt === 0 && !E.extendPoll(free, 60, T0 + 1000) && free.endsAt === 0, "'제한 없음' 투표는 연장하지 않는다(마감이 생기지 않는다)");
}
ok(E.snapshot(poll, T0 + 95000).status === "ended" && !E.applyChats(poll, [chat("z", "!투표 1")], T0 + 95000), "시간이 지나면 끝난 것으로 보고 더 받지 않는다");
const endless = E.createPoll({ ...numberDef, durationSec: 0 }, T0);
ok(endless.endsAt === 0 && E.isOpen(endless, T0 + 9e9) && E.endPoll(endless, T0 + 5) && endless.status === "ended", "제한 없음은 종료 버튼으로 끝낸다");
// 익명 투표: 표는 세되 사람 정보(닉네임·배지·채팅)를 남기지 않고, 중복은 소금 섞은 값으로만 가린다.
{
  const anon = E.createPoll({ ...numberDef, anonymous: true }, T0);
  E.applyChats(anon, [chat("x1", "!투표 1", { nick: "가짜익명하나" }), chat("x2", "!투표 2", { nick: "가짜익명둘" }), chat("x1", "!투표 3", { nick: "가짜익명하나" })], T0 + 2000);
  const s1 = E.snapshot(anon, T0 + 2000);
  const json = JSON.stringify(s1) + JSON.stringify([...anon.votes.keys()]) + JSON.stringify([...anon.people.values()]);
  ok(s1.anonymous && s1.total === 2 && s1.options.map((o) => o.votes).join() === "0,1,1", `익명: 한 사람 마지막 표만(${s1.options.map((o) => o.votes).join()})`);
  ok(s1.options.every((o) => !o.voters.length) && !anon.people.size && !/가짜익명/.test(json) && ![...anon.votes.keys()].some((k) => k === "x1" || k === "x2") && !JSON.stringify(s1).includes(anon.salt), "익명: 투표자 목록·닉네임·사람 해시·소금을 남기지 않는다");
  ok(E.normalizeDefinition({ ...numberDef }).anonymous === false, "기본은 공개 투표");
}
// 룰렛: 마감한 투표에서 표 수에 비례해 한 항목(표 없는 항목은 빠짐). 진행 중이거나 표가 없으면 돌리지 않는다.
{
  const live = E.createPoll(numberDef, T0);
  E.applyChats(live, [chat("r1", "!투표 1"), chat("r2", "!투표 1"), chat("r3", "!투표 1"), chat("r4", "!투표 3")], T0 + 2000);
  ok(!E.spinRoulette(live, T0 + 3000), "진행 중인 투표는 룰렛을 돌리지 않는다");
  E.endPoll(live, T0 + 4000);
  ok(E.spinRoulette(live, T0 + 5000, () => 0.5) && live.roulette.pick === 0 && live.roulette.counts.join() === "3,0,1", `표 수 비례(3:0:1, 0.5 → 1번): ${JSON.stringify(live.roulette)}`);
  ok(E.spinRoulette(live, T0 + 6000, () => 0.9) && live.roulette.pick === 2 && live.roulette.id === 2 && live.roulette.offset >= 0.12 && live.roulette.offset <= 0.88, "다시 돌리면 새로(0.9 → 3번), 멈출 자리는 칸 안쪽");
  ok(!E.closeRoulette(live, T0 + 6000 + 1000) && E.snapshot(live, T0 + 6000).roulette.pick === 2, "도는 동안에는 룰렛을 닫지 않는다");
  ok(E.snapshot(live, T0 + 6000).roulette.pick === 2 && E.closeRoulette(live) && E.snapshot(live, T0 + 6000).roulette === null, "스냅숏에 룰렛, 닫으면 없음");
  const empty = E.createPoll(numberDef, T0);
  E.endPoll(empty, T0 + 10);
  ok(!E.spinRoulette(empty, T0 + 20), "표가 없으면 돌리지 않는다");
}
// 돌림판 바늘·전구: 멈출 자리는 전구 바로 아래가 아니고(칸 안에서만 옮김), 되감기는 사이에 멈출 자리의 일부만.
{
  const src = read("src/chatPollPage.js");
  const pinSrc = src.slice(src.indexOf("  const BULB_GAP = 30;"), src.indexOf("  function setPinAngle("));
  const P = {};
  vm.runInNewContext(`${pinSrc}; out.bulbRel = bulbRel; out.pinNeed = pinNeed; out.pinRestOk = pinRestOk; out.release = PIN_RELEASE; out.settleTarget = settleTarget; out.rouletteFrames = rouletteFrames;`, { out: P });
  const rotOf = (t) => 2160 - t;
  ok(P.bulbRel(2160) === 0 && P.bulbRel(2160 + 29) === -1 && P.bulbRel(2160 + 4) === 4, "전구 위치: 0 = 12시, 음수 = 다가오는 중");
  const needs = [-6, -2, -1, 0, 1, 2, 4].map((r) => P.pinNeed(r));
  ok(needs[0] === 0 && needs[1] > 0 && needs[1] < needs[2] && needs[2] < needs[3] && needs[3] < needs[4] && needs[4] < needs[5] && needs[6] === 0 && P.release.deg >= 20 && P.release.rel > 0, `전구가 바늘 끝에 닿으면 밀고(가까이 올수록 더), 꼭대기를 넘으면 풀린다(${JSON.stringify({ needs, release: P.release })})`);
  let bad = 0;
  let outside = 0;
  for (let i = 0; i < 2000; i += 1) {
    const start = (i * 37) % 300;
    const sweep = 8 + ((i * 13) % 120);
    const slice = { start, sweep };
    const t = P.settleTarget(start + sweep * (0.12 + ((i * 0.618) % 1) * 0.76), slice, rotOf);
    if (!P.pinRestOk(P.bulbRel(rotOf(t)))) bad += 1;
    if (t < start || t > start + sweep) outside += 1;
  }
  ok(bad === 0 && outside === 0, `멈출 자리는 바늘이 전구 꼭대기에 올라앉은 자리가 아니고 칸 밖으로 나가지 않는다(안 되는 자리 ${bad}, 칸 밖 ${outside})`);
  const kinds = { plain: 0, rollback: 0, squeak: 0, rest: 0 };
  const degOf = (frame) => parseFloat(frame.transform.match(/-?[0-9.]+/)[0]);
  for (let i = 0; i < 900; i += 1) {
    const rot = 2000 + i * 0.37;
    if (!P.pinRestOk(P.bulbRel(rot))) continue;
    const plan = P.rouletteFrames(rot, { id: i, offset: 0.5 });
    kinds[plan.kind] += 1;
    if (P.pinNeed(P.bulbRel(rot)) > 0) kinds.rest += 1;
    const last = degOf(plan.frames[plan.frames.length - 1]);
    if (Math.abs(last - rot) > 0.01) kinds.badEnd = rot;
    if (plan.kind === "rollback") {
      // 다음 전구가 바늘을 반쯤 밀고, 되돌아오는 거리는 짧게(7° 안), 멈춘 자리에서는 닿지 않는다.
      const far = degOf(plan.frames[1]);
      const push = P.pinNeed(P.bulbRel(far));
      if (!(push >= P.release.deg * 0.45 && push < P.release.deg && far - rot > 0 && far - rot <= 7 && P.pinNeed(P.bulbRel(rot)) === 0)) kinds.badRollback = rot;
    }
    if (plan.kind === "squeak") {
      // 넘기 직전(밀린 채)에서 0.8~0.93 동안 넘는 자리를 지나 조금 뒤에 멈춘다.
      const before = P.bulbRel(degOf(plan.frames[1]));
      const over = P.bulbRel(degOf(plan.frames[2]));
      if (!(before < P.release.rel && P.pinNeed(before) > 0 && over > P.release.rel && plan.frames[1].offset === 0.8 && plan.frames[2].offset === 0.93)) kinds.badSqueak = rot;
    }
  }
  ok(kinds.plain > 0 && kinds.rollback > 0 && kinds.squeak > 0 && kinds.rest > 0 && !kinds.badEnd && !kinds.badRollback && !kinds.badSqueak, `끝 모습: 그냥 멈춤·살짝 되감기·아슬아슬 천천히 넘기·걸쳐 멈춤(${JSON.stringify(kinds)})`);
}
// 투표자 채팅 보기: 투표한 사람의 채팅(끝난 뒤에도)을 모으고, 고른 사람만 넘긴다(사람 해시 대신 투표 안 번호).
{
  const sp = E.createPoll({ ...numberDef, durationSec: 0 }, T0);
  E.applyChats(sp, [chat("s1", "!투표 1"), chat("s2", "!투표 2"), chat("s3", "!투표 2"), chat("s4", "안녕")], T0 + 1000);
  E.applyChats(sp, [chat("s1", "치킨 최고", { time: T0 + 2000 }), chat("s4", "아무 말", { time: T0 + 2000 })], T0 + 2000);
  let ss = E.snapshot(sp, T0 + 3000);
  const vid1 = ss.options[0].voters[0].vid;
  ok(vid1 > 0 && ss.spotlight.length === 0, "투표자마다 번호(채팅 보기용)");
  ok(E.toggleSpotlight(sp, vid1) && E.snapshot(sp).spotlight[0].chats.map((c) => c.msg).join() === "!투표 1,치킨 최고" && E.snapshot(sp).spotlight[0].option === 0, "닉네임을 누르면 그 사람 채팅(표 채팅 포함)과 고른 항목");
  ok(!JSON.stringify(E.snapshot(sp)).includes('"s1"'), "채팅 보기에도 사람 해시를 넘기지 않는다");
  E.endPoll(sp, T0 + 4000);
  ok(E.applyChats(sp, [chat("s1", "끝나고 한 말", { time: T0 + 5000 })], T0 + 5000) && E.snapshot(sp).spotlight[0].chats.length === 3, "투표가 끝난 뒤에도 고른 투표자의 채팅을 모은다");
  ok(E.toggleSpotlight(sp, vid1) && E.snapshot(sp).spotlight.length === 0, "한 번 더 누르면 닫는다");
  E.randomSpotlight(sp, 1, -1, () => 0);
  ss = E.snapshot(sp);
  ok(ss.spotlight.length === 2 && new Set(ss.spotlight.map((p) => p.option)).size === 2, "항목마다 무작위 1명(표가 있는 항목마다)");
  ok(E.clearSpotlight(sp) && E.snapshot(sp).spotlight.length === 0, "채팅 보기 모두 닫기");
  // 고른 항목들만(여러 개): 1번만 담은 배열이면 1번 항목 투표자만.
  E.randomSpotlight(sp, 2, [1], () => 0);
  ss = E.snapshot(sp);
  ok(ss.spotlight.length === 2 && ss.spotlight.every((p) => p.option === 1), "고른 항목들(배열)에서만 무작위");
  E.randomSpotlight(sp, 1, [0, 1], () => 0);
  ok(new Set(E.snapshot(sp).spotlight.map((p) => p.option)).size === 2, "항목 둘을 고르면 둘 다에서");
  E.clearSpotlight(sp);
}

// ── 추첨 엔진 ──
vm.runInNewContext(read("src/chatRaffleEngine.js"), sandbox);
const R = sandbox.CheeseChatRaffleEngine;
{
  const CH = "c".repeat(32);
  const isBot = (nick) => nick === "가짜봇";
  const def = R.normalizeDefinition({ title: "", entry: "command", command: "!참여", winners: 2, durationSec: 60 });
  ok(def.title === "채팅 추첨" && def.filters.streamer === false && def.filters.managers && def.filters.bots === false && !def.filters.subscribersOnly && def.filters.excludeDrawn && def.filters.excludePrevious === false, "추첨 기본: 스트리머 본인·채팅봇은 빼고, 이미 뽑힌 사람 제외 켬, 이전 추첨 당첨자 제외 끔");
  ok(R.isEntry(def, "! 참여 합니다") && R.isEntry(def, "！참여") && !R.isEntry(def, "참여") && !R.isEntry(def, "ㅋㅋ !참여"), "명령어 참여: 명령어로 시작하면 참여(띄어쓰기·전각 무시), 앞에 말이 붙으면 아니다");
  ok(R.isEntry(R.normalizeDefinition({ entry: "chat" }), "안녕"), "채팅한 사람 모두: 아무 채팅이나 참여");
  const raffle = R.createRaffle(def, T0);
  const c = (uid, msg, extra = {}) => ({ uid, msg, time: T0 + 1000, nick: `가짜${uid}`, transparent: false, role: "common_user", subscribed: false, ...extra });
  R.applyChats(raffle, [
    c(CH, "!참여", { nick: "가짜방장", role: "streamer" }),
    c("m1", "!참여", { role: "streaming_chat_manager" }),
    c("b1", "!참여", { nick: "가짜봇", role: "streaming_chat_manager" }),
    c("s1", "!참여", { subscribed: true }),
    c("n1", "!참여"),
    c("n1", "!참여 또"),
    c("x1", "안녕"),
    c("t1", "!참여", { transparent: true, nick: "숨은이름" }),
  ], { channelId: CH, isBot }, T0 + 1000);
  let snap = R.snapshot(raffle, new Set(), T0 + 2000);
  ok(snap.total === 6 && snap.eligible === 4 && snap.excluded.streamer === 1, `참여 6명(여러 번 쳐도 한 번), 스트리머 본인·채팅봇은 기본으로 빠진다(${snap.total}/${snap.eligible})`);
  ok(snap.entrants.find((p) => p.a === "투명 닉네임 1")?.t === 1 && !JSON.stringify(snap).includes('"n1"'), "투명 닉네임은 번호 별칭, 사람 해시는 넘기지 않는다");
  ok(snap.entrants.find((p) => p.n === "가짜봇")?.x === 1 && !snap.entrants.find((p) => p.a)?.x, "봇 목록에 있는 닉네임은 봇(투명 닉네임은 비교하지 않음)");
  ok(snap.entrants[0].n === "가짜방장" && snap.entrants[0].o === "streamer" && snap.entrants.length === 6, "참여자는 참여 순서로 모두(빠진 이유를 함께)");
  ok(snap.badges.length <= 1 && snap.entrants.every((p) => !p.b || p.b.every((i) => typeof i === "number")), "배지 주소는 표로 한 번만, 참여자는 번호로 가리킨다");
  R.setFilters(raffle, { managers: false, bots: false, subscribersOnly: true });
  ok(R.eligibleIds(raffle, new Set()).join() === "s1", "매니저·봇 빼기 + 구독자만 → 구독자 한 명");
  R.setFilters(raffle, { managers: true, bots: true, subscribersOnly: false });
  // 구독 개월 조건(구독자만일 때): 누적 개월(accumulativeMonth)로 이상·이하·정확히.
  {
    const months = R.createRaffle(def, T0);
    R.applyChats(months, [
      c("m3", "!참여", { subscribed: true, subMonths: 3 }),
      c("m6", "!참여", { subscribed: true, subMonths: 6 }),
      c("m14", "!참여", { subscribed: true, subMonths: 14 }),
      c("m0", "!참여", { subscribed: true }),
      c("nn", "!참여"),
    ], { channelId: CH, isBot }, T0 + 1000);
    const ids = (filters) => {
      R.setFilters(months, filters);
      return R.eligibleIds(months, new Set()).join();
    };
    ok(ids({ subscribersOnly: true, subMonthMode: "any" }) === "m3,m6,m14,m0" && ids({ subMonthMode: "min", subMonths: 6 }) === "m6,m14" && ids({ subMonthMode: "max", subMonths: 6 }) === "m3,m6,m0" && ids({ subMonthMode: "exact", subMonths: 6 }) === "m6" && ids({ subscribersOnly: false }) === "m3,m6,m14,m0,nn", "구독 개월: 상관없음·6개월 이상·이하·정확히, 구독자만을 끄면 조건도 안 쓴다(개월 모름은 '이하'만 지나감)");
    R.setFilters(months, { subscribersOnly: true, subMonthMode: "min", subMonths: 6 });
    const ms = R.snapshot(months, new Set(), T0 + 2000);
    ok(ms.excluded.subMonths === 2 && ms.excluded.notSub === 1 && ms.entrants.find((p) => p.n === "가짜m14").m === 14 && ms.entrants.find((p) => p.n === "가짜m3").o === "subMonths" && !ms.entrants.find((p) => p.n === "가짜nn").m, `빠진 이유 '구독 개월 조건'과 참여자 개월(${JSON.stringify(ms.excluded)})`);
    R.applyChats(months, [c("m6", "!참여 또", { subscribed: true, subMonths: 7 })], { channelId: CH, isBot }, T0 + 1500);
    R.draw(months, 1, new Set(), T0 + 3000, () => 0);
    ok(R.snapshot(months, new Set(), T0 + 3000).winners[0].subMonths === 7, "당첨자 구독 개월(가장 최근 채팅 값)");
    const nf = R.normalizeFilters({ subMonthMode: "weird", subMonths: 99999 });
    ok(nf.subMonthMode === "any" && nf.subMonths === 999 && R.SUB_MONTHS_MAX === 999 && R.normalizeFilters({ subMonths: -3 }).subMonths === 1 && R.normalizeFilters({}).subMonths === 6, "구독 개월 값 검사(모양·1~999)");
    // 구독 티어: 상관없음 | 1티어 | 2티어(정확히 그 티어). 티어를 모르면(0) 티어를 고를 때 빠진다.
    const tiers = R.createRaffle(def, T0);
    R.applyChats(tiers, [c("t1", "!참여", { subscribed: true, subMonths: 3, subTier: 1 }), c("t2", "!참여", { subscribed: true, subMonths: 3, subTier: 2 }), c("t0", "!참여", { subscribed: true, subMonths: 3 }), c("tn", "!참여")], { channelId: CH, isBot }, T0 + 1000);
    const tierIds = (filters) => {
      R.setFilters(tiers, filters);
      return R.eligibleIds(tiers, new Set()).join();
    };
    ok(tierIds({ subscribersOnly: true, subTier: "any" }) === "t1,t2,t0" && tierIds({ subTier: "1" }) === "t1" && tierIds({ subTier: "2" }) === "t2" && tierIds({ subscribersOnly: false, subTier: "2" }) === "t1,t2,t0,tn", "구독 티어: 상관없음·1티어·2티어, 구독자만을 끄면 티어 조건도 안 쓴다");
    R.setFilters(tiers, { subscribersOnly: true, subTier: "2" });
    const ts = R.snapshot(tiers, new Set(), T0 + 2000);
    ok(ts.excluded.subTier === 2 && ts.entrants.find((p) => p.n === "가짜t1").o === "subTier" && ts.entrants.find((p) => p.n === "가짜t2").k === 2, `빠진 이유 '구독 티어 조건'과 참여자 티어(${JSON.stringify(ts.excluded)})`);
    ok(R.normalizeFilters({ subTier: "3" }).subTier === "any" && R.normalizeFilters({ subTier: 2 }).subTier === "2" && R.normalizeFilters({}).subTier === "any", "구독 티어 값 검사");
  }
  ok(!R.applyChats(raffle, [c("late", "!참여", { time: T0 + 61000 })], { channelId: CH, isBot }, T0 + 30000), "마감 시각 뒤에 보낸 채팅은 참여가 아니다");
  const drawn = new Set(); // 이전 추첨 당첨자(이번 추첨에는 없다)
  let i = 0;
  const seq = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const picked = R.draw(raffle, 2, drawn, T0 + 5000, () => seq[i++ % seq.length]);
  ok(picked.length === 2 && raffle.status === "open" && new Set(picked).size === 2 && !picked.includes(CH), `모집 중에도 뽑을 수 있고 모집은 계속된다(두 명, 스트리머 제외): ${picked.join(",")}`);
  snap = R.snapshot(raffle, drawn, T0 + 5000);
  ok(snap.winners.length === 2 && snap.winners.every((w) => w.fresh) && snap.drawSeq === 1 && snap.pool.length >= 2 && !snap.pool.some((p) => p.name === "가짜방장"), "당첨자·슬롯 이름(대상에서 빠진 사람은 넣지 않음)·뽑기 번호");
  R.closeRaffle(raffle, T0 + 5500);
  R.applyChats(raffle, [c(picked[0], "감사합니다", { time: T0 + 6000 }), c("n9", "!참여", { time: T0 + 6000 })], { channelId: CH, isBot }, T0 + 6000);
  snap = R.snapshot(raffle, drawn, T0 + 7000);
  ok(snap.winners[0].chats.length === 1 && snap.winners[0].chats[0].msg === "감사합니다" && snap.total === 6, "마감 뒤: 당첨자 채팅은 모으고, 새 참여는 받지 않는다");
  const more = R.draw(raffle, 1, drawn, T0 + 8000, () => 0);
  ok(more.length === 1 && !picked.includes(more[0]) && R.snapshot(raffle, drawn).winners.filter((w) => w.fresh).length === 1, "더 뽑기: 이미 뽑힌 사람은 빼고, 이번 뽑기만 새 당첨자로 표시");
  const before = raffle.winners.map((w) => w.uid);
  const re = R.redraw(raffle, 0, drawn, T0 + 9000, () => 0);
  ok(re.length === 1 && !before.includes(re[0]) && raffle.winners.length === 3 && raffle.winners[0].uid !== before[0], "다시 뽑기: 그 사람을 빼고 새로 한 명");
  ok(R.draw(R.createRaffle(def, T0), 1, new Set(), T0).length === 0, "참여자가 없으면 아무도 뽑지 않는다");
  // 이미 뽑힌 사람 제외를 끄면 '더 뽑기'에서 앞선 당첨자도 다시 대상이 된다(다시 뽑기로 뺀 사람은 늘 빠진다).
  R.setFilters(raffle, { excludeDrawn: false });
  const again = R.eligibleIds(raffle, new Set());
  ok(again.includes(raffle.winners[0].uid) && !again.includes(before[0]), "이미 뽑힌 사람 제외를 끄면 당첨자도 대상, 다시 뽑기로 뺀 사람은 빠진다");
  R.setFilters(raffle, { excludeDrawn: true });
  // 이전 추첨 당첨자 제외: 새 추첨에서 앞선 추첨 당첨자(previous)를 뺀다.
  const next = R.createRaffle({ ...def, filters: { excludePrevious: true } }, T0);
  R.applyChats(next, [c("n1", "!참여"), c("s1", "!참여", { subscribed: true })], { channelId: CH, isBot }, T0 + 1000);
  const prevSet = new Set(["n1"]);
  const nextSnap = R.snapshot(next, prevSet, T0 + 1000);
  ok(nextSnap.eligible === 1 && nextSnap.excluded.previous === 1 && R.eligibleIds(next, prevSet).join() === "s1", "이전 추첨 당첨자 제외를 켜면 새 추첨에서 앞선 당첨자를 뺀다");
  R.setFilters(next, { excludePrevious: false });
  ok(R.eligibleIds(next, prevSet).length === 2, "끄면(기본) 앞선 당첨자도 대상");
  // 다시 뽑을 사람이 없으면 당첨자를 그대로 둔다.
  const solo = R.createRaffle({ ...def, durationSec: 0 }, T0);
  R.applyChats(solo, [c("only", "!참여")], { channelId: CH, isBot }, T0 + 10);
  R.draw(solo, 1, new Set(), T0 + 20, () => 0);
  ok(R.redraw(solo, 0, new Set(), T0 + 30, () => 0).length === 0 && solo.winners.length === 1 && solo.winners[0].uid === "only" && !solo.removed.has("only"), "다시 뽑을 사람이 없으면 당첨자를 그대로 둔다");
  // 자동 다시 뽑기: 정한 시간 동안 당첨자 채팅이 없으면 차례가 된다.
  const auto = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 30 }, T0);
  ok(auto.def.autoRedrawSec === 30 && R.normalizeDefinition({ autoRedrawSec: 45 }).autoRedrawSec === 45 && R.normalizeAutoRedraw(3) === 10 && R.normalizeAutoRedraw(9999) === 600 && R.normalizeAutoRedraw(47) === 45 && R.normalizeAutoRedraw(0) === 0, "자동 다시 뽑기 시간: 끔 또는 10초~10분(5초 단위, '직접')");
  R.applyChats(auto, [c("a1", "!참여"), c("a2", "!참여"), c("a3", "!참여")], { channelId: CH, isBot }, T0 + 10);
  R.draw(auto, 2, new Set(), T0 + 1000, () => 0);
  const [w1, w2] = auto.winners.map((w) => w.uid);
  R.applyChats(auto, [c(w1, "저요", { time: T0 + 5000 })], { channelId: CH, isBot }, T0 + 5000);
  ok(R.dueRedraws(auto, T0 + 20000).length === 0 && R.dueRedraws(auto, T0 + 31000).join() === "1", "채팅 없는 당첨자만, 30초가 지나면 다시 뽑을 차례");
  R.setAutoRedraw(auto, 0, T0 + 20000);
  ok(R.dueRedraws(auto, T0 + 99000).length === 0, "끄면 차례가 없다");
  // 껐다 다시 켜면 그 전에 뽑힌 당첨자는 기다리지 않는다(켜기 전 당첨자는 늘 빼기). 켠 뒤 뽑은 사람부터 센다.
  // (⚠ 아주 예전에는 당첨된 때부터 계속 세어 다시 켜자마자 다시 뽑혔고, 그다음에는 켠 때부터 함께 셌다.)
  R.setAutoRedraw(auto, 30, T0 + 35000);
  ok(R.dueRedraws(auto, T0 + 999000).length === 0 && R.nextRedrawAt(auto) === 0, `다시 켜도 그 전 당첨자는 기다리지 않는다(다음 차례 ${R.nextRedrawAt(auto)})`);
  R.draw(auto, 1, new Set(), T0 + 36000, () => 0, T0 + 36000);
  ok(R.nextRedrawAt(auto) === T0 + 36000 + 30000 && R.dueRedraws(auto, T0 + 66000).join() === "2", `켠 뒤 뽑은 당첨자는 30초를 센다(다음 차례 +${(R.nextRedrawAt(auto) - T0) / 1000}초)`);
  R.setAutoRedraw(auto, 60, T0 + 40000);
  ok(R.nextRedrawAt(auto) === T0 + 36000 + 60000, "켠 채로 시간만 바꾸면 처음부터 세지 않고 이어서 센다");
  R.setAutoRedraw(auto, 0, T0 + 41000);
  ok(w2 && R.snapshot(auto, new Set()).autoRedrawSec === 0, "스냅숏에 자동 다시 뽑기 시간");
  // 한 명씩 확인하며 뽑기: 한 명만 뽑고, 채팅하면 확정 → (자동) 3초 뒤 다음 한 명, 채팅이 없으면 그 자리를 다시 뽑는다.
  {
    const sq = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 30, sequential: "auto" }, T0);
    ok(sq.def.sequential === "auto" && R.normalizeDefinition({ sequential: "x" }).sequential === "off", "한 명씩 뽑기 모드: off | auto | manual");
    R.applyChats(sq, [c("q1", "!참여"), c("q2", "!참여"), c("q3", "!참여"), c("q4", "!참여")], { channelId: CH, isBot }, T0 + 10);
    R.drawStart(sq, 3, new Set(), T0 + 1000, () => 0);
    ok(sq.winners.length === 1 && sq.seqRemaining === 2 && R.seqDueAt(sq) === 0, "3명을 뽑으면 한 명만 뽑고 둘은 남긴다(확정 전에는 다음 차례 없음)");
    const first = sq.winners[0].uid;
    R.applyChats(sq, [c(first, "저 여기요", { time: T0 + 4000 })], { channelId: CH, isBot }, T0 + 4000);
    ok(R.seqDueAt(sq) === T0 + 4000 + R.SEQ_NEXT_DELAY_MS && R.snapshot(sq, new Set()).seq.confirmed, "채팅하면 확정, 3초 뒤가 다음 한 명 차례");
    R.drawNext(sq, new Set(), T0 + 8000, () => 0);
    ok(sq.winners.length === 2 && sq.seqRemaining === 1 && R.seqDueAt(sq) === 0, "다음 한 명을 뽑으면 남은 수가 준다");
    ok(sq.winners[0].card === false && sq.winners[1].card === true, "다음 한 명을 뽑으면 확정된 앞 당첨자 카드는 닫는다");
    ok(R.dueRedraws(sq, T0 + 8000 + 31000).join() === "1", "새 당첨자가 채팅이 없으면 그 자리를 다시 뽑을 차례(자동 다시 뽑기 그대로)");
    R.setWait(sq, 1, "clear", T0 + 9000);
    ok(R.seqDueAt(sq) === T0 + 9000 + R.SEQ_NEXT_DELAY_MS, "'당첨 확정'(타이머 지우기)도 확정으로 본다");
    ok(R.cancelSequence(sq) && sq.seqRemaining === 0 && R.seqDueAt(sq) === 0, "남은 뽑기 그만");
    const sm = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 30, sequential: "manual" }, T0);
    R.applyChats(sm, [c("m1", "!참여"), c("m2", "!참여")], { channelId: CH, isBot }, T0 + 10);
    R.drawStart(sm, 2, new Set(), T0 + 1000, () => 0);
    R.applyChats(sm, [c(sm.winners[0].uid, "네", { time: T0 + 2000 })], { channelId: CH, isBot }, T0 + 2000);
    ok(sm.seqRemaining === 1 && R.seqDueAt(sm) === 0 && R.snapshot(sm, new Set()).seq.confirmed, "직접 누르기: 확정돼도 자동으로 뽑지 않는다");
    const off = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 0, sequential: "auto" }, T0);
    R.applyChats(off, [c("o1", "!참여"), c("o2", "!참여")], { channelId: CH, isBot }, T0 + 10);
    R.drawStart(off, 2, new Set(), T0 + 1000, () => 0);
    ok(off.winners.length === 2 && off.seqRemaining === 0, "'채팅 없으면 다시 뽑기'가 꺼져 있으면 한 번에 다 뽑는다");
    const mix = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 30, sequential: "off" }, T0);
    R.applyChats(mix, [c("x1", "!참여"), c("x2", "!참여"), c("x3", "!참여"), c("x4", "!참여")], { channelId: CH, isBot }, T0 + 10);
    R.drawStart(mix, 2, new Set(), T0 + 1000, () => 0);
    R.setSequential(mix, "auto");
    R.drawStart(mix, 2, new Set(), T0 + 2000, () => 0);
    ok(R.dueRedraws(mix, T0 + 2000 + 31000).join() === "2", "한 명씩 뽑기를 새로 시작하면 앞 당첨자들은 더 기다리지 않는다(지금 한 명만 다시 뽑을 차례)");
    // 뽑는 중에 한 명씩 뽑기를 끄면 남은 인원을 한 번에 뽑는다(⚠ 예전에는 남은 수를 버려, 첫 한 명만 30초마다 다시 뽑혔다).
    const so = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 30, sequential: "auto" }, T0);
    R.applyChats(so, [c("s1", "!참여"), c("s2", "!참여"), c("s3", "!참여"), c("s4", "!참여")], { channelId: CH, isBot }, T0 + 10);
    R.drawStart(so, 3, new Set(), T0 + 1000, () => 0);
    ok(R.takeSequenceRest(so) === 0 && so.seqRemaining === 2, "한 명씩 뽑는 중에는 남은 수를 넘기지 않는다");
    R.setSequential(so, "off");
    const rest = R.takeSequenceRest(so);
    ok(rest === 2 && so.seqRemaining === 0, `한 명씩 뽑기를 끄면 남은 수(2)를 받아 한 번에 뽑는다(${rest})`);
    R.draw(so, rest, new Set(), T0 + 5000, () => 0);
    ok(so.winners.length === 3, "끈 뒤 남은 두 명까지 당첨자 3명");
    const sr = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 30, sequential: "manual" }, T0);
    R.applyChats(sr, [c("r1", "!참여"), c("r2", "!참여"), c("r3", "!참여")], { channelId: CH, isBot }, T0 + 10);
    R.drawStart(sr, 3, new Set(), T0 + 1000, () => 0);
    R.setAutoRedraw(sr, 0, T0 + 2000);
    ok(R.takeSequenceRest(sr) === 2, "'채팅 없으면 다시 뽑기'를 꺼도(한 명씩 뽑기가 꺼짐) 남은 수를 한 번에 뽑는다");
  }
  // 기다리기는 OBS 에 카드가 다 뜬 뒤(revealAt)부터 센다.
  const late = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 30 }, T0);
  R.applyChats(late, [c("l1", "!참여"), c("l2", "!참여"), c("l3", "!참여"), c("l4", "!참여"), c("l5", "!참여")], { channelId: CH, isBot }, T0 + 10);
  const revealAt = T0 + 1000 + R.revealDuration(2, false);
  R.draw(late, 2, new Set(), T0 + 1000, () => 0, revealAt);
  ok(R.revealDuration(1, false) === 3400 + 720 && R.revealDuration(2, false) === 3400 + 2400 + 1800 + 720 && R.revealDuration(2, true) === 0 && R.revealDuration(1, true) === 0, "OBS 연출 시간(한 명 4.1초, 두 명이면 한 명씩 이어서, 바로 발표면 한 명이어도 0)");
  ok(R.MAX_WINNERS >= 1000 && R.clampWinners(300) === 300 && R.revealDuration(R.SLOT_MAX, false) > 0 && R.revealDuration(R.SLOT_MAX + 1, false) === 0, "뽑기 인원은 상한 없이(대상 수까지), 50명을 넘으면 슬롯 없이 바로 발표");
  {
    const ro = R.createRaffle({ ...def, durationSec: 60 }, T0);
    R.applyChats(ro, [c("r1", "!참여")], { channelId: CH, isBot }, T0 + 10);
    R.draw(ro, 1, new Set(), T0 + 1000, () => 0);
    R.closeRaffle(ro, T0 + 1500);
    ok(!R.isCollecting(ro, T0 + 2000) && R.reopenRaffle(ro, 30, T0 + 2000) && R.isCollecting(ro, T0 + 3000) && ro.endsAt === T0 + 32000 && ro.winners.length === 1, "추가 모집: 마감한 추첨을 다시 모집 중으로(당첨자는 그대로)");
    R.applyChats(ro, [c("r2", "!참여", { time: T0 + 5000 })], { channelId: CH, isBot }, T0 + 5000);
    ok(ro.entrants.size === 2 && !R.reopenRaffle(ro, 30, T0 + 6000), "추가 모집 중에 참여를 더 받는다(모집 중에는 다시 열지 않는다)");
  }
  ok(R.dueRedraws(late, T0 + 1000 + 31000).length === 0 && R.dueRedraws(late, revealAt + 30000).length === 2 && R.nextRedrawAt(late) === revealAt + 30000, "자동 다시 뽑기는 카드가 다 뜬 뒤부터 센다");
  // 동시에 다시 뽑을 차례면 한 번의 뽑기로 묶는다(OBS 가 한 명씩 차례로 보여 준다).
  const seqBefore = late.drawSeq;
  const again2 = R.redrawMany(late, R.dueRedraws(late, revealAt + 30000), new Set(), revealAt + 30000, () => 0, revealAt + 40000);
  ok(again2.length === 2 && late.drawSeq === seqBefore + 1 && late.lastDraw.length === 2 && late.winners.length === 2 && late.winners.every((w) => w.waitFrom === revealAt + 40000), "동시에 두 명을 다시 뽑으면 한 번의 뽑기(새 당첨자 둘)");
  const again3 = R.redrawMany(late, [0, 1], new Set(), revealAt + 50000, () => 0);
  ok(again3.length === 1 && late.winners.length === 2, "대신 뽑을 사람이 하나뿐이면 한 명만 바꾸고 나머지는 그대로");
  // 기다리기 멈추기·이어서·지우기, 당첨자 제외
  const wt = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 30 }, T0);
  R.applyChats(wt, [c("w1", "!참여"), c("w2", "!참여"), c("w3", "!참여")], { channelId: CH, isBot }, T0 + 10);
  R.draw(wt, 2, new Set(), T0 + 1000, () => 0, T0 + 1000);
  ok(R.setWait(wt, 0, "pause", T0 + 11000) && R.dueRedraws(wt, T0 + 99000).join() === "1" && R.nextRedrawAt(wt) === T0 + 31000, "타이머 멈추면 그 당첨자는 다시 뽑지 않는다(남은 20초가 멈춤)");
  ok(R.setWait(wt, 0, "resume", T0 + 61000) && wt.winners[0].waitFrom === T0 + 51000 && R.dueRedraws(wt, T0 + 80000).includes(0) === false && R.dueRedraws(wt, T0 + 81000).includes(0), "이어서 하면 멈춘 곳부터(남은 20초)");
  ok(R.setWait(wt, 1, "clear") && !R.dueRedraws(wt, T0 + 999000).includes(1) && R.snapshot(wt, new Set()).winners[1].waitOff, "타이머 지우면 그 당첨자는 자동으로 다시 뽑지 않는다");
  const removedUid = wt.winners[1].uid;
  ok(R.removeWinner(wt, 1) && wt.winners.length === 1 && !R.eligibleIds(wt, new Set()).includes(removedUid), "당첨자 제외: 다시 뽑지 않고 빼며 이번 추첨에서 다시 뽑히지 않는다");
  // '채팅 없으면 다시 뽑기'를 켜기 전 당첨자는 늘 뺀다(옵션 없음): 켠 뒤 당첨자부터 기다린다.
  {
    const r = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 0, redrawSkipEarly: false }, T0);
    R.applyChats(r, [c("e1", "!참여"), c("e2", "!참여"), c("e3", "!참여"), c("e4", "!참여")], { channelId: CH, isBot }, T0 + 10);
    R.draw(r, 1, new Set(), T0 + 1000, () => 0, T0 + 1000);
    R.setAutoRedraw(r, 30, T0 + 60000);
    R.draw(r, 1, new Set(), T0 + 61000, () => 0, T0 + 61000);
    const snap = R.snapshot(r, new Set(), T0 + 70000);
    ok(!("redrawSkipEarly" in R.normalizeDefinition({})) && typeof R.setRedrawSkipEarly === "undefined" && R.dueRedraws(r, T0 + 999000).join() === "1" && R.nextRedrawAt(r) === T0 + 91000 && snap.winners[0].waitOff && !snap.winners[1].waitOff && !R.setWait(r, 0, "pause", T0 + 70000), "켜기 전 당첨자는 늘 빼기: 그 사람은 기다리지 않고(타이머 없음) 켠 뒤 당첨자만 다시 뽑는다(옛 저장값 false 여도)");
  }
  // 채팅창 강조(highlightIds): 최근 뽑기 당첨자 + 채팅을 기다리는 당첨자. 새로 뽑으면 앞 당첨자는 끈다.
  {
    const h = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 0 }, T0);
    R.applyChats(h, ["h1", "h2", "h3", "h4", "h5"].map((id) => c(id, "!참여")), { channelId: CH, isBot }, T0 + 10);
    R.draw(h, 2, new Set(), T0 + 1000, () => 0, T0 + 1000);
    const first = R.highlightIds(h).join();
    R.draw(h, 1, new Set(), T0 + 2000, () => 0, T0 + 2000);
    const second = R.highlightIds(h);
    const hw = R.createRaffle({ ...def, durationSec: 0, autoRedrawSec: 30 }, T0);
    R.applyChats(hw, ["w1", "w2", "w3"].map((id) => c(id, "!참여")), { channelId: CH, isBot }, T0 + 10);
    R.draw(hw, 1, new Set(), T0 + 1000, () => 0, T0 + 1000);
    const waiter = hw.winners[0].uid;
    R.draw(hw, 1, new Set(), T0 + 2000, () => 0, T0 + 2000);
    const both = R.highlightIds(hw).length;
    R.applyChats(hw, [c(waiter, "저요", { time: T0 + 3000 })], { channelId: CH, isBot }, T0 + 3000);
    const afterChat = R.highlightIds(hw);
    R.setWinnerCard(h, 2, false);
    const cardClosed = R.highlightIds(h).length;
    R.setWinnerCard(h, 2, true);
    ok(cardClosed === 0 && first.split(",").length === 2 && second.length === 1 && second[0] === h.winners[2].uid && both === 2 && afterChat.length === 1 && !afterChat.includes(waiter) && R.highlightIds(null).length === 0,
      `채팅창 강조: 최근 뽑기만(${first} → ${second.length}명), 채팅을 기다리는 앞 당첨자는 남고 채팅하면 끈다(${both} → ${afterChat.length})`);
  }
  const free = R.createRaffle({ ...def, durationSec: 0 }, T0);
  ok(free.endsAt === 0 && R.isCollecting(free, T0 + 9e9) && !R.extendRaffle(free, 60, T0), "직접 마감 추첨은 연장하지 않는다");
  ok(R.timerState({ status: "open", startedAt: 0, endsAt: 0 }).text === "모집 중" && R.timerState({ status: "closed" }).text === "모집 마감", "모집 시간 글자");
}

// ── 대화 엔진 ──
vm.runInNewContext(read("src/chatTalkEngine.js"), sandbox);
const TK = sandbox.CheeseChatTalkEngine;
// 리모컨 창 크기·자리 기억 값 검사(background.js)
{
  const bg = read("src/background.js");
  const src = bg.match(/const CHAT_POLL_CONTROL_BOUNDS_KEY[^\n]*\nfunction normalizeChatPollControlBounds[\s\S]*?\n}\n/)[0];
  const box = {};
  vm.runInNewContext(`${src}; this.f = normalizeChatPollControlBounds;`, box);
  const f = box.f;
  ok(JSON.stringify(f({ width: 1000, height: 700, left: -1200, top: 30 })) === JSON.stringify({ width: 1000, height: 700, left: -1200, top: 30 }) && f({ width: 100, height: 700 }) === null && f(null) === null && f({ width: 9999, height: 9999 }).width === 3840 && !("left" in f({ width: 900, height: 700, left: -32000, top: -32000 })), "기억한 리모컨 크기·자리 검사(너무 작으면 버림, 화면 밖 값은 자리만 버림)");
}
// 채팅 프로필 팝업 '대화하기': 대화 후보 목록에 없는 사람도 프로필로 상대로 넣는다.
{
  const CH = "c".repeat(32);
  const tk = TK.createTalk(T0);
  const U1 = "1".repeat(32);
  ok(TK.addUser(tk, { uid: U1, nick: "가짜팝업손님", role: "common_user", subscribed: true, subMonths: 3, badges: ["https://ssl.pstatic.net/b.png"] }, { channelId: CH }, T0 + 1000) === "added" && tk.partners.length === 1 && tk.recent.get(U1)?.nick === "가짜팝업손님" && tk.recent.get(U1).subMonths === 3, "addUser: 목록에 없던 사람도 프로필로 상대");
  ok(TK.addUser(tk, { uid: U1, nick: "가짜팝업손님" }, { channelId: CH }, T0 + 2000) === "partner" && tk.partners.length === 1, "addUser: 이미 상대면 그대로");
  ok(TK.addUser(tk, { uid: "k1" }, { channelId: CH }) === "" && TK.addUser(tk, null) === "", "addUser: 해시가 아니면 넣지 않는다");
  TK.applyChats(tk, [{ uid: U1, msg: "들어왔어요", time: T0 + 3000, nick: "가짜팝업손님" }], { channelId: CH }, T0 + 3000);
  ok(tk.partners[0].chats.length === 1 && tk.recent.get(U1).count === 1, "addUser 로 넣은 상대의 채팅도 모은다");
  for (let i = 2; i <= 10; i += 1) TK.addUser(tk, { uid: String(i % 10).repeat(31) + "a", nick: `가짜${i}` }, { channelId: CH }, T0 + 4000);
  ok(tk.partners.length === 10 && TK.addUser(tk, { uid: "f".repeat(32), nick: "가짜넘침" }, { channelId: CH }, T0 + 5000) === "full", "addUser: 10명이면 넣지 않는다");
}
{
  const CH = "c".repeat(32);
  const isBot = (nick) => nick === "가짜봇";
  const c = (uid, text, at, extra = {}) => ({ uid, msg: text, time: at, nick: `가짜${uid}`, role: "common_user", ...extra });
  const tk = TK.createTalk(T0);
  TK.applyChats(tk, [c("a", "안녕", T0), c("b", "하이", T0 + 1000), c("bot", "알림", T0 + 1000, { nick: "가짜봇" }), c(CH, "방장", T0 + 1000, { role: "streamer" }), c("old", "옛날", T0 - 10 * 60000)], { channelId: CH, isBot }, T0 + 2000);
  let snap = TK.snapshot(tk, T0 + 2000);
  ok(snap.total === 3 && snap.eligible === 2 && snap.recent[0].n !== "가짜a" && snap.recent.map((p) => p.n).includes("가짜a") && snap.excluded.bot === 1 && !snap.recent.some((p) => p.r === "streamer"), `최근 5분 채팅한 사람(오래된 사람·스트리머 본인 빼고), 무작위 대상은 봇 빼고(${JSON.stringify({ total: snap.total, eligible: snap.eligible, excluded: snap.excluded })})`);
  ok(!JSON.stringify(snap).includes('"a"') && !/uid/.test(JSON.stringify(snap)), "창으로 넘기는 모양에 사람 해시를 넣지 않는다(번호 v 만)");
  ok(TK.setWindow(tk, 30) && TK.snapshot(tk, T0 + 2000).total === 4 && TK.setWindow(tk, 5) && !TK.setWindow(tk, 7) && tk.windowMin === 5, "최근 시간 바꾸기(30분이면 오래된 사람도), 없는 값은 5분");
  {
    const far = TK.setWindow(tk, 0) && tk.windowMin === 0 ? TK.snapshot(tk, T0 + 999 * 60000) : null;
    ok(far && far.total === 4 && TK.setWindow(tk, null) && tk.windowMin === 5 && TK.snapshot(tk, T0 + 999 * 60000).total === 0, `'제한 없음'(0)이면 오래전에 채팅한 사람도 후보, 빈 값은 5분(${far?.total})`);
  }
  const picked = TK.pick(tk, 1, T0 + 3000, () => 0);
  ok(picked.length === 1 && tk.partners.length === 1 && TK.snapshot(tk, T0 + 3000).eligible === 1 && TK.snapshot(tk, T0 + 3000).pickSeq === 1, "무작위 한 명을 상대로(상대는 무작위 대상에서 빠진다)");
  const partnerUid = tk.partners[0].uid;
  TK.applyChats(tk, [c(partnerUid, "반가워요 {:e1:}", T0 + 4000, { emojis: { e1: "https://ssl.pstatic.net/e.png" } }), c(partnerUid, "옛 채팅", T0 + 1000)], { channelId: CH, isBot }, T0 + 4000);
  snap = TK.snapshot(tk, T0 + 4000);
  ok(snap.partners[0].chats.length === 1 && snap.partners[0].chats[0].emojis.e1 && snap.partners[0].fresh, "상대가 된 뒤 보낸 채팅만 모은다(이모티콘 주소도)");
  const botVid = snap.recent.find((p) => p.n === "가짜봇").v;
  ok(TK.addByVid(tk, botVid, T0 + 5000) && tk.partners.length === 2, "목록에서 고르면 조건(봇)과 상관없이 상대");
  ok(TK.removeByVid(tk, botVid) && tk.partners.length === 1, "상대 하나 빼기");
  ok(TK.endTalk(tk) && !tk.partners.length && TK.snapshot(tk, T0 + 6000).excluded.talked === 2 && TK.snapshot(tk, T0 + 6000).talkedCount === 2, "대화 끝내기: 상대를 비우고 이미 대화한 사람은 무작위에서 뺀다");
  ok(TK.setFilters(tk, { excludeTalked: false }) && TK.snapshot(tk, T0 + 6000).eligible === 2 && TK.clearTalked(tk) && tk.talked.size === 0, "이미 대화한 사람 제외 끄기·기억 지우기");
  TK.setFilters(tk, { subscribersOnly: true });
  ok(TK.pick(tk, 3, T0 + 6000, () => 0).length === 0, "조건에 맞는 사람이 없으면 고르지 않는다");
  TK.setFilters(tk, { subscribersOnly: false });
  // 채팅봇은 칩 없이 늘 뺀다(옛 저장값 bots: true 여도), 구독 티어는 추첨과 같다(티어를 모르면 티어 조건에서 빠짐).
  {
    const t2 = TK.createTalk(T0);
    TK.applyChats(t2, [c("s1", "1티어", T0, { subscribed: true, subMonths: 3, subTier: 1 }), c("s2", "2티어", T0, { subscribed: true, subMonths: 12, subTier: 2 }), c("s3", "모름", T0, { subscribed: true, subMonths: 5 }), c("bb", "봇", T0, { nick: "가짜봇" })], { channelId: CH, isBot }, T0 + 1000);
    TK.setFilters(t2, { bots: true });
    const noBot = TK.snapshot(t2, T0 + 1000);
    TK.setFilters(t2, { subscribersOnly: true, subTier: "2" });
    const tier2 = TK.snapshot(t2, T0 + 1000);
    TK.setFilters(t2, { subTier: "any", subMonthMode: "min", subMonths: 4 });
    const min4 = TK.snapshot(t2, T0 + 1000);
    ok(!("bots" in t2.filters) && noBot.eligible === 3 && noBot.excluded.bot === 1 && tier2.eligible === 1 && tier2.excluded.subTier === 2 && tier2.recent.find((p) => p.n === "가짜s2")?.k === 2 && min4.eligible === 2, `대화: 채팅봇은 늘 빼고, 구독자만이면 구독 티어·개월로 거른다(${JSON.stringify({ noBot: noBot.eligible, tier2: tier2.eligible, min4: min4.eligible })})`);
  }
  ok(TK.pick(tk, 99, T0 + 6000, () => 0).length === 2 && TK.clampCount(99) === TK.PARTNER_MAX, "한 번에 여럿(대상 수까지, 10명까지)");
  // 스트리머 본인 채팅: 첫 상대를 정한 뒤 것만 모으고(OBS 대화방 오른쪽), 대화가 끝나면 비운다.
  const t2 = TK.createTalk(T0);
  TK.applyChats(t2, [c("p", "안녕", T0), c(CH, "고르기 전", T0 + 500)], { channelId: CH, isBot }, T0 + 500);
  ok(!t2.host.length && TK.pick(t2, 1, T0 + 1000, () => 0).length === 1, "상대가 없으면 스트리머 채팅을 모으지 않는다");
  TK.applyChats(t2, [c(CH, "어서 와요", T0 + 2000), c("p", "네", T0 + 2500)], { channelId: CH, isBot }, T0 + 2500);
  const s2 = TK.snapshot(t2, T0 + 3000);
  ok(s2.host.length === 1 && s2.host[0].msg === "어서 와요" && s2.partners[0].chats.length === 1 && t2.chatSeq === 2, `대화 중 스트리머 채팅(host)과 상대 채팅(chatSeq 로 셈)(${JSON.stringify({ host: s2.host, seq: t2.chatSeq })})`);
  ok(TK.endTalk(t2) && !TK.snapshot(t2, T0 + 3000).host.length, "대화 끝내기: 스트리머 채팅도 비운다");
  // 스트리머 본인은 어떤 길로도 상대가 되지 않는다(조건 칩·목록 클릭·프로필 팝업). 채팅은 늘 host(오른쪽).
  const t3 = TK.createTalk(T0);
  TK.applyChats(t3, [c("p", "안녕", T0), c(CH, "방장 채팅", T0 + 100, { role: "streamer" })], { channelId: CH, isBot }, T0 + 100);
  const streamerVid = t3.recent.get(CH).vid;
  TK.setFilters(t3, { streamer: true });
  ok(!("streamer" in t3.filters) && !TK.addByVid(t3, streamerVid, T0 + 200) && TK.addUser(t3, { uid: CH, nick: "가짜방장" }, { channelId: CH }, T0 + 200) === "" && TK.pick(t3, 10, T0 + 200, () => 0).length === 1 && !TK.partnerIds(t3).includes(CH), "스트리머 본인은 칩·목록·팝업·무작위 어느 쪽으로도 상대가 되지 않는다");
  TK.applyChats(t3, [c(CH, "어서 와요", T0 + 1000, { role: "streamer" })], { channelId: CH, isBot }, T0 + 1000);
  ok(t3.host.length === 1 && t3.partners[0].chats.length === 0, "방장 채팅은 host(OBS·리모컨 오른쪽)로 모은다");
}

// ── 정적 ──
const manifest = JSON.parse(read("manifest.json"));
const entry = manifest.content_scripts.find((c) => (c.js || []).includes("src/chatPoll.js"));
ok(entry && entry.js.join() === "src/chatPollEngine.js,src/chatRaffleEngine.js,src/chatTalkEngine.js,src/chatWheelEngine.js,src/chatLadderEngine.js,src/chatTimerEngine.js,src/chatPoll.js" && !entry.all_frames && entry.matches.join() === "https://chzzk.naver.com/*", "치지직 최상위 페이지에만 싣는다(엔진 먼저)");
ok(["scripts/build-chrome-package.sh", "scripts/build-firefox-package.sh"].every((p) => read(p).includes('copy_path "chatPoll.html"')), "두 패키지 빌드에 창 페이지를 넣는다");
const block = read("src/commentBlock.js");
ok(/if \(pollFeedOn\) \{[\s\S]{0,80}forwardPollChats\(data\)[\s\S]{0,80}if \(chatBlockedHashes\.size\) filterBlockedChats\(data\);/.test(block), "차단 목록이 비어도 투표 중이면 채팅을 넘긴다");
ok(/transparent,\s*nick: String\(profile\?\.nickname/.test(block), "투명 닉네임도 이름을 넘기되 '투명' 표시를 붙인다(조작 창에서만 쓴다)");
ok(/badges: pollBadges\(profile\)/.test(block) && /viewerBadges/.test(block) && /subscription\?\.badge/.test(block), "닉네임 앞 배지(역할·구독·시청자 배지)를 넘긴다");
const settings = read("settings.html");
ok(/data-new-feature="chat-poll"[\s\S]{0,40}data-settings-search-aliases[\s\S]{0,3000}data-feature="chatPoll"/.test(settings), "설정에 NEW·검색어를 단 채팅 투표 스위치");
ok(/data-tab="emoticon"[^>]*>\s*최근 이모티콘\s*<\/button>\s*<button[^>]*data-tab="streamTools"[^>]*>\s*방송 편의 도구\(내 방송\)\s*<\/button>/.test(settings) &&
  /data-panel="streamTools"\s+aria-label="방송 편의 도구"[\s\S]{0,3000}data-feature="chatPoll"/.test(settings) &&
  !/data-panel="chat"\s+aria-label="방송 편의 도구"/.test(settings), "방송 편의 도구 설정은 '최근 이모티콘' 아래 따로 된 탭 '방송 편의 도구(내 방송)'");
const settingsJs = read("src/settings.js");
ok(/"cheeseChatPollObsLayout"/.test(settingsJs) && /"cheeseChatPollObsBg"/.test(settingsJs) && /key === "cheeseChatPollObsLayout"/.test(settingsJs), "OBS 모양·배경은 설정 백업에 넣고 값 검사");
ok(!/cheeseChatPollDraft/.test(settingsJs), "만들기 폼 기억은 이 브라우저 편의값이라 백업에 넣지 않는다");

// ── 헤드리스: 가짜 치지직 라이브 페이지(내 채널) ──
const MY = "ab".repeat(16);
const OTHER = "cd".repeat(16);
const FAKE_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>가짜 라이브</title></head><body>
<div id="layout"><main style="height:600px">방송</main>
<aside id="aside-chatting" style="width:340px;height:600px;display:flex;flex-direction:column">
<div class="_header_x" style="display:flex;align-items:center;justify-content:space-between;height:44px;padding:0 8px;position:relative"><button type="button" style="width:96px">새 채팅 없음</button><h2 style="position:absolute;left:50%;transform:translateX(-50%);margin:0;font-size:16px">채팅</h2><span style="display:flex;gap:4px"><button type="button">-</button><button type="button">+</button><button type="button">⋮</button></span></div><div class="_list_x" style="flex:1;overflow-y:auto"><div class="_list_bottom_x"></div></div></aside></div></body></html>`;

const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-poll-"));
// ⚠ IntensiveWakeUpThrottling 끔: 시험이 길어 숨은 리모컨 창이 5분을 넘기면 이어진 타이머가 1분에 한 번으로 늦춰져, 가짜 음성의
//   끝 알림(setTimeout)이 오지 않아 읽기가 멈춘 채 TTS 시험이 실패했다(실측: 1초 간격으로 읽다가 멈춤, 이 플래그면 통과).
const b = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run", "--disable-features=IntensiveWakeUpThrottling", "--window-size=1200,900", "--screen-info={1600x1400}"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let buf = "", seq = 0;
const pend = new Map();
const listeners = [];
b.stdio[4].on("data", (c) => {
  buf += c;
  for (let e; (e = buf.indexOf("\0")) >= 0; ) {
    const raw = buf.slice(0, e);
    buf = buf.slice(e + 1);
    if (!raw) continue;
    const m = JSON.parse(raw);
    if (m.id && pend.has(m.id)) {
      const j = pend.get(m.id);
      pend.delete(m.id);
      m.error ? j.reject(Error(JSON.stringify(m.error))) : j.resolve(m.result);
    } else if (m.method) listeners.forEach((f) => f(m));
  }
});
const call = (method, params = {}, sessionId) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pend.set(id, { resolve, reject });
    b.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// 리모컨 머리줄 'OBS 내용 크기'([−] 숫자 % [+] 칸)에 값을 넣는다(지금 탭 종류의 OBS 내용 크기). ⚠ 예전에는 OBS 조작 줄 [−][100%][+], 그다음 펼침 메뉴.
const pickObsScale = (page, value) => page.ev(`(() => { const s = document.getElementById('cpObsScale'); const input = document.getElementById('cpObsScaleInput'); if (!s || s.hidden || !input) return false; input.value = '${value}'; input.dispatchEvent(new Event('change', { bubbles: true })); return input.value === '${value}'; })()`);
const cleanup = () => {
  try { b.kill(); } catch {}
  try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 3 }); } catch {}
};

(async () => {
  try {
    const { id: extId } = await call("Extensions.loadUnpacked", { path: ROOT });
    const attach = async (url) => {
      const { targetId } = await call("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
      const ev = async (expression) => {
        const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId);
        if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
        return r.result.value;
      };
      const until = async (expression, ms = 8000) => {
        const end = Date.now() + ms;
        while (Date.now() < end) {
          if (await ev(expression).catch(() => false)) return true;
          await wait(100);
        }
        return false;
      };
      return { targetId, s: sessionId, ev, until, url };
    };

    // 기능 켜기(설정 스위치와 같은 저장값)
    const ext = await attach();
    await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=0` }, ext.s);
    await ext.until("!!window.__cheeseChatPollPage");
    ok(await ext.until(`document.getElementById('cpLink').textContent === '치지직 탭 없음' && !document.getElementById('cpNotice').hidden`), "연결된 탭이 없으면 알린다");
    ok(await ext.ev(`document.querySelector('[data-hide-target="obs"]').getAttribute('aria-pressed') === 'false' && document.querySelector('[data-hide-target="control"]').getAttribute('aria-pressed') === 'false' && !document.querySelector('[data-hide-target="card"]')`), "결과 가리기 기본값: 리모컨·OBS 모두 보임(만들기 질문은 아무것도 고르지 않은 채, 채팅창 카드는 없앰)");
    // 한 번 정하면 되는 설정은 접어 두고 요약 칩만: 추첨 옵션·보기 설정·OBS 모양 설정(만들기 옵션은 질문 하나씩).
    const folds0 = await ext.ev(`[...document.querySelectorAll('[data-fold]')].map((f) => ({ key: f.dataset.fold, hidden: f.querySelector('.cp-fold-body').hidden, chips: f.querySelectorAll('.cp-fold-summary .cp-fold-chip').length }))`);
    ok(folds0.length === 2 && !folds0.some((f) => f.key === "viewSettings" || f.key === "obsSettings") && folds0.every((f) => f.hidden === (f.key !== "ttsSettings")) && folds0.filter((f) => f.key !== "raffleOptions").every((f) => f.chips > 0), `접기 묶음은 기본으로 접혀 있고 요약 칩이 보인다('읽기 설정'만 처음부터 펼침, '보기 설정'은 없앰)(${JSON.stringify(folds0)})`);
    ok(await ext.ev(`!!document.querySelector('.cp-header .cp-header-hide [data-hide-target="obs"]') && !document.querySelector('.cp-obs-settings [data-hide-target]') && !document.querySelector('[data-fold="viewSettings"], [data-close-mode]') && !document.querySelector('.cp-header-card, [data-card-show]')`), "결과 가리기는 머리줄, '보기 설정' 묶음·채팅창 카드 설정은 없다");
    ok(await ext.ev(`!document.getElementById('cpShowTransparent') && !document.getElementById('crShowTransparent') && !document.querySelector('[data-obs-transparent]')`), "투명 닉네임 보기 옵션은 없다(늘 실제 닉네임)");
    // '결과 가리기'와 'OBS 내용 크기'는 머리줄 간격(10px)으로 붙는다. ⚠ 예전에는 둘이 빈 자리를 나눠 가져 크게 떨어졌다.
    const hideGap = await ext.ev(`(() => { const head = document.querySelector('.cp-header').getBoundingClientRect(), s = document.getElementById('cpObsScale'); return { below: !s.closest('.cp-header') && !!s.closest('#cpObsRow') && s.getBoundingClientRect().top >= head.bottom }; })()`);
    ok(hideGap.below, `'OBS 내용 크기'는 머리줄이 아니라 그 아래 OBS 줄에 있다(${JSON.stringify(hideGap)})`);
    await ext.ev(`(() => { for (const t of document.querySelectorAll('.cp-fold-toggle[aria-expanded="false"]')) t.click(); return 1; })()`);
    ok(await ext.until(`[...document.querySelectorAll('[data-fold]')].every((f) => !f.querySelector('.cp-fold-body').hidden && f.querySelector('.cp-fold-toggle').getAttribute('aria-expanded') === 'true') && JSON.parse(localStorage.getItem('cheeseChatPollFolds')).raffleOptions === true`), "접기 묶음을 누르면 펼쳐지고 펼침 상태를 기억한다");
    // 처음부터 펼친 '읽기 설정'도 접으면 접힌 채로 기억한다.
    await ext.ev(`document.querySelector('[data-fold="ttsSettings"] .cp-fold-toggle').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-fold="ttsSettings"] .cp-fold-body').hidden && JSON.parse(localStorage.getItem('cheeseChatPollFolds')).ttsSettings === false`), "처음 펼친 '읽기 설정'도 접으면 접힌 채로 기억한다");
    await ext.ev(`document.querySelector('[data-fold="ttsSettings"] .cp-fold-toggle').click(); 1`);
    await ext.until(`!document.querySelector('[data-fold="ttsSettings"] .cp-fold-body').hidden`);
    // 리모컨에는 OBS 결과 창 설정 팝오버가 없다: 머리줄에는 'OBS 창 열기' 단추만, 설정은 OBS 창 조작 줄에서 바꾼다.
    ok(await ext.ev(`!document.getElementById('cpObsPop') && !document.querySelector('.cp-obs-settings') && !document.getElementById('cpOpenObs').closest('.cp-header') && !!document.getElementById('cpOpenObs').closest('#cpObsRow') && !document.getElementById('cpOpenObs').hidden && getComputedStyle(document.querySelector('#cpOpenObs > span')).display !== 'none' && /OBS 창 열기/.test(document.getElementById('cpOpenObs').textContent)`), "머리줄 아래 OBS 줄에 'OBS 창 열기' 단추(글자까지, 설정 팝오버 없음)");
    // 긴 설명은 늘 펼쳐 두지 않고 '?' 단추 말풍선으로 보인다(창이 길어져 스크롤하지 않게).
    ok(await ext.ev(`[...document.querySelectorAll('#cpControl p.cp-help')].every((p) => p.id === 'cpModeHelp' || p.id === 'cpMatchHelp' || p.id === 'crEntryHelp' || p.classList.contains('cr-seq-note') || p.closest('.cp-obs-settings') || p.closest('.cp-tts-settings') || p.id === 'ctRecentEmpty' || p.id === 'ctVoiceNote' || p.closest('#clGame, #clInputs'))`), "펼쳐 둔 설명은 투표 방식·일치 방식·참여 방식·OBS 결과 창 안내(와 한 명씩 뽑기 잠김)만 남는다");
    const infos = await ext.ev(`[...document.querySelectorAll('.cp-info')].map((b) => b.closest('.cp-field')?.querySelector(':scope > span')?.firstChild?.textContent.trim() || b.closest('h3')?.firstChild?.textContent.trim() || b.getAttribute('aria-label'))`);
    ok(infos.length === 33 && ["결과 가리기 설명", "저장한 목록 설명", "저장한 목록 설명", "항목별 투표자", "투표자 채팅 보기 설명", "누구를 추첨 대상으로 할까요?", "추첨 대상", "한 명씩 확인하며 뽑기", "추가 모집·새 추첨 만들기·추첨 닫기의 차이", "당첨자", "TTS 말하기 설명", "읽는 순서", "목소리", "돌림판 룰렛 설명", "대화 설명", "대화 후보로 볼 채팅 친 시간", "무작위로 고를 때 조건", "대화 후보", "지난 투표", "후원 연동", "명령어 맞추기", "후원 모집 시간", "후원으로 항목 등록 설명", "후원으로 넓이 빼기 설명", "후원으로 리롤 설명", "리롤 받는 시간", "리롤 돌리기", "읽어 주기", "AI 목소리", "목소리", "대화 상대마다 다른 목소리", "욕설", "음량"].every((name, i) => infos[i] === name), `설명 단추 자리(${JSON.stringify(infos)})`);
    // 말풍선은 창 안에 들어오게 띄운다(오른쪽 열 끝 단추도).
    await call("Emulation.setDeviceMetricsOverride", { width: 920, height: 700, deviceScaleFactor: 1, mobile: false }, ext.s);
    await ext.ev(`(() => { document.getElementById('cpOpenObs').scrollIntoView({ block: 'center' }); return 1; })()`);
    await wait(150);
    const tipAt = await ext.ev(`(() => { const r = document.getElementById('cpOpenObs').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: tipAt.x, y: tipAt.y }, ext.s);
    const tip = await ext.ev(`(() => { const t = document.getElementById('cpTooltip'); const r = t.getBoundingClientRect(); return { shown: !t.hidden, text: t.textContent, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, bg: getComputedStyle(t).backgroundColor }; })()`);
    ok(tip.shown && /창 캡처/.test(tip.text) && tip.inside, `'?' 위에 마우스를 올리면 창 안에 말풍선(${JSON.stringify(tip)})`);
    // Esc 뒤에는 열기 단추의 키보드 설명이 새로 나온다. 마우스 이탈은 팝오버를 닫기 전에 잰다.
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 }, ext.s);
    ok(await ext.until(`document.getElementById('cpTooltip').hidden`, 2000), "마우스를 떼면 말풍선이 사라진다");
    await ext.ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 1`);
    await ext.ev(`(() => { document.querySelector('.cp-header-hide .cp-info').focus(); return 1; })()`);
    ok(await ext.until(`!document.getElementById('cpTooltip').hidden && /막대 틀은 남김/.test(document.getElementById('cpTooltip').textContent)`, 2000), "키보드 포커스로도 말풍선");
    // 말풍선 글 강조(줄 머리 '이름:'은 색, '…'은 굵게)와 테마(밝은 리모컨 흰 말풍선, 어두운 리모컨 회색). 너비는 놓인 자리와 상관없다
    // (⚠ 예전에는 창 오른쪽 끝 단추의 말풍선이 남은 폭만큼 줄어 줄이 어색하게 바뀌었다).
    const tipLook = await ext.ev(`(async () => {
      const theme = document.documentElement.dataset.theme;
      const b = document.createElement('button'); b.type = 'button'; b.textContent = '?'; b.style.cssText = 'position:fixed;top:300px;left:4px;';
      b.dataset.help = '가짜 이름: 설명이 조금 긴 줄입니다 설명이 조금 긴 줄입니다\\n- 가짜 둘: \\'가짜 단추\\'를 누릅니다';
      document.body.append(b);
      const read = async () => { b.blur(); await new Promise(requestAnimationFrame); b.focus(); await new Promise(requestAnimationFrame); const t = document.getElementById('cpTooltip'); const key = t.querySelector('.cp-tip-key'); return { w: Math.round(t.getBoundingClientRect().width), bg: getComputedStyle(t).backgroundColor, keys: [...t.querySelectorAll('.cp-tip-key')].map((n) => n.textContent).join('|'), keyColor: key && getComputedStyle(key).color, textColor: getComputedStyle(t).color, name: t.querySelector('.cp-tip-name')?.textContent, same: t.textContent === b.dataset.help }; };
      document.documentElement.dataset.theme = 'light';
      const left = await read();
      b.style.left = ''; b.style.right = '4px';
      const right = await read();
      document.documentElement.dataset.theme = 'dark';
      const dark = await read();
      document.documentElement.dataset.theme = theme;
      b.blur(); b.remove();
      return { left, right, dark };
    })()`);
    ok(tipLook.left.keys === "가짜 이름:|가짜 둘:" && tipLook.left.name === "'가짜 단추'" && tipLook.left.same && tipLook.left.keyColor !== tipLook.left.textColor, `말풍선: 줄 머리 '이름:'은 다른 색, '…'은 굵게(글은 그대로)(${JSON.stringify(tipLook.left)})`);
    ok(tipLook.left.bg === "rgb(255, 255, 255)" && tipLook.dark.bg === "rgb(44, 47, 52)" && tipLook.dark.keyColor !== tipLook.left.keyColor, `말풍선 바탕은 리모컨 테마를 따른다(${JSON.stringify({ light: tipLook.left.bg, dark: tipLook.dark.bg })})`);
    ok(Math.abs(tipLook.left.w - tipLook.right.w) <= 1, `창 오른쪽 끝 단추의 말풍선도 너비가 같다(${tipLook.left.w} / ${tipLook.right.w})`);
    await ext.ev(`document.activeElement.blur(); window.scrollTo(0, 0); 1`);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
    // 이 아래 시험은 결과가 보이는 상태에서 확인한다.
    await ext.ev(`chrome.storage.local.set({ cheeseFeatureHidden: { chatPoll: true }, cheeseChatPollObsHide: false }).then(() => 1)`);

    // 가짜 치지직 페이지: 문서와 API 응답을 대신 준다.
    const live = await attach();
    let myId = MY;
    let donationExposure = true; // 후원 금액 공개(chat-setting exposureDonationAmount)
    await call("Fetch.enable", { patterns: [{ urlPattern: "https://chzzk.naver.com/*", requestStage: "Request" }, { urlPattern: "*comm-api.game.naver.com/*" }, { urlPattern: "*api.chzzk.naver.com/*" }] }, live.s);
    listeners.push((m) => {
      if (m.sessionId !== live.s || m.method !== "Fetch.requestPaused") return;
      const u = m.params.request.url;
      let body = JSON.stringify({ code: 200, content: {} });
      let type = "application/json";
      if (/getUserStatus/.test(u)) body = JSON.stringify({ code: 200, content: { userIdHash: myId, loggedIn: true } });
      else if (/\/donations\/chat-setting/.test(u)) body = JSON.stringify({ code: 200, content: { donationActive: true, minCurrencyPayAmount: 1000, exposureDonationAmount: donationExposure } });
      else if (/^https:\/\/chzzk\.naver\.com\/live\//.test(u) && m.params.resourceType === "Document") {
        body = FAKE_PAGE;
        type = "text/html; charset=utf-8";
      }
      void call("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: type }, { name: "access-control-allow-origin", value: "https://chzzk.naver.com" }, { name: "access-control-allow-credentials", value: "true" }], body: Buffer.from(body).toString("base64") }, live.s).catch(() => {});
    });
    await call("Page.enable", {}, live.s);
    await call("Page.navigate", { url: `https://chzzk.naver.com/live/${MY}` }, live.s);
    ok(await live.until(`!!document.querySelector('aside#aside-chatting > .cheese-chat-poll-button')`, 15000), "내 방송이면 채팅창에 '투표' 버튼");
    ok(await live.ev(`document.documentElement.hasAttribute('data-cheese-chat-poll-eligible')`), "내 방송이면 채팅 메뉴 '채팅 투표' 줄을 넣어도 된다는 표시");
    ok(await live.ev(`(() => { const b = document.querySelector('.cheese-chat-poll-button'); return !b.hasAttribute('title') && b.dataset.cheeseTip === '방송 편의 도구 리모컨 열기\\n(투표·추첨·대화·TTS·룰렛·사다리·타이머)' && b.getAttribute('aria-label') === '방송 편의 도구'; })()`), "'도구' 버튼 말풍선은 직접 그린 것(title 없음)");
    // 말풍선은 body 에 붙인 고정 위치 요소(채팅 머리 쌓임 맥락 밖 → 고정 메시지에 가려지지 않음).
    await live.ev(`document.querySelector('.cheese-chat-poll-button').dispatchEvent(new MouseEvent('mouseenter')); 1`);
    const btnTip = await live.ev(`(() => { const t = document.querySelector('body > .cheese-chat-poll-tip'); const b = document.querySelector('.cheese-chat-poll-button').getBoundingClientRect(); if (!t || t.hidden) return null; const cs = getComputedStyle(t); const r = t.getBoundingClientRect(); return { pos: cs.position, z: Number(cs.zIndex), below: r.top >= b.bottom, text: t.textContent, lines: Math.round((r.height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) / parseFloat(cs.lineHeight)) }; })()`);
    ok(btnTip && btnTip.pos === "fixed" && btnTip.z > 100000 && btnTip.below && btnTip.text === "방송 편의 도구 리모컨 열기\n(투표·추첨·대화·TTS·룰렛·사다리·타이머)" && btnTip.lines === 2, `'도구' 버튼 말풍선은 body 에 고정 위치로(고정 메시지에 가려지지 않게), 괄호는 다음 줄로 두 줄: ${JSON.stringify(btnTip)}`);
    await live.ev(`document.querySelector('.cheese-chat-poll-button').dispatchEvent(new MouseEvent('mouseleave')); 1`);
    ok(await live.ev(`document.querySelector('.cheese-chat-poll-tip').hidden`), "마우스가 떠나면 말풍선을 내린다");
    // 머리줄 오른쪽 단추 묶음(채팅 크기·메뉴) 바로 왼쪽, 제목과 같은 줄.
    const place = await live.ev(`(() => { const b = document.querySelector('.cheese-chat-poll-button').getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(document.querySelector('aside h2')); const t = r.getBoundingClientRect(); const others = [...document.querySelectorAll('._header_x button')].map((x) => x.getBoundingClientRect()); const group = others.filter((o) => o.left >= t.right); const first = Math.min(...group.map((o) => o.left)); return { gap: Math.round(first - b.right), dy: Math.round((b.top + b.height / 2) - (t.top + t.height / 2)), clearTitle: b.left > t.right, overlap: others.some((o) => b.left < o.right && b.right > o.left && b.top < o.bottom && b.bottom > o.top) }; })()`);
    ok(place.gap >= 4 && place.gap <= 10 && place.clearTitle && Math.abs(place.dy) <= 2 && !place.overlap, `'투표·추첨' 버튼은 오른쪽 단추 묶음 바로 왼쪽 같은 줄: ${JSON.stringify(place)}`);
    // 채팅창을 좁히면 아이콘만 있는 작은 버튼으로 제목 옆에 남는다(바로 아래로 내려가지 않는다).
    const measure = `(() => { const btn = document.querySelector('.cheese-chat-poll-button'); const b = btn.getBoundingClientRect(); const r = document.createRange(); r.selectNodeContents(document.querySelector('aside h2')); const t = r.getBoundingClientRect(); const others = [...document.querySelectorAll('._header_x button')].map((x) => x.getBoundingClientRect()); return { compact: btn.classList.contains('is-compact'), icons: [...btn.querySelectorAll('svg')].filter((x) => x.getBoundingClientRect().width > 0).length, label: [...btn.querySelectorAll('.cheese-chat-poll-btn-text')].map((x) => getComputedStyle(x).display !== 'none' ? x.textContent : '').join(''), order: [...btn.children].map((x) => x.tagName === 'svg' || x.tagName === 'SVG' ? 'i' : x.textContent).join(''), dy: Math.round((b.top + b.height / 2) - (t.top + t.height / 2)), overlap: others.some((o) => b.left < o.right && b.right > o.left && b.top < o.bottom && b.bottom > o.top) }; })()`;
    // 좁으면 아이콘(말풍선 + 반짝이 배지) 하나만.
    await live.ev(`document.querySelector('aside#aside-chatting').style.width = '300px'; 1`);
    await wait(1300);
    const narrowBtn = await live.ev(measure);
    ok(narrowBtn.compact && narrowBtn.icons === 1 && narrowBtn.label === "" && Math.abs(narrowBtn.dy) <= 2 && !narrowBtn.overlap, `채팅창을 좁히면 아이콘 하나 버튼으로 제목 옆 같은 줄(${JSON.stringify(narrowBtn)})`);
    await live.ev(`document.querySelector('aside#aside-chatting').style.width = '460px'; 1`);
    await wait(1300);
    const wideBtn = await live.ev(measure);
    ok(!wideBtn.compact && wideBtn.label === "도구" && wideBtn.order === "i도구" && wideBtn.icons === 1 && !wideBtn.overlap, `넓히면 [아이콘]도구: ${JSON.stringify(wideBtn)}`);
    // 채팅 메뉴 줄과 같은 아이콘(말풍선 + 반짝이 배지)
    {
      const rowIcon = read("src/content.js").match(/const CHAT_POLL_ROW_ICON =\s*'(<svg[^']*)'/)?.[1] || "";
      const rowPaths = [...rowIcon.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join("|");
      const btnPaths = await live.ev(`[...document.querySelectorAll('.cheese-chat-poll-button svg path')].map((p) => p.getAttribute('d')).join('|')`);
      ok(rowPaths && btnPaths === rowPaths && rowPaths.startsWith("M14.7 6.3a1 1 0 0 0 0 1.4") && !/<circle/.test(rowIcon), `채팅창 '도구' 버튼과 채팅 메뉴 줄은 같은 아이콘(lucide wrench)(${btnPaths.slice(0, 40)}…)`);
    }
    ok(!/is-short|label-short/.test(read("src/chatPoll.js")), "'투표'만 있는 중간 단계는 없다");
    // '아이콘만' 옵션(cheeseFeatureHidden.chatPollButtonIcon): 넓어도 아이콘 두 개만, 오른쪽 단추 묶음 옆 같은 줄.
    await ext.ev(`chrome.storage.local.get('cheeseFeatureHidden').then((d) => chrome.storage.local.set({ cheeseFeatureHidden: { ...(d.cheeseFeatureHidden || {}), chatPollButtonIcon: true } })).then(() => 1)`);
    await wait(1300);
    const iconBtn = await live.ev(measure);
    ok(iconBtn.compact && iconBtn.label === "" && iconBtn.icons === 1 && Math.abs(iconBtn.dy) <= 2 && !iconBtn.overlap, `'아이콘만' 옵션: 넓어도 아이콘만(${JSON.stringify(iconBtn)})`);
    // 배지 모아보기 버튼과 같은 글꼴(채팅창 제목 h2 에서 가져옴)·높이 32px, 아이콘만이면 32×32
    const iconBox = await live.ev(`(() => { const b = document.querySelector('.cheese-chat-poll-button'); const r = b.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), font: getComputedStyle(b).fontFamily === getComputedStyle(document.querySelector('aside#aside-chatting h2')).fontFamily }; })()`);
    ok(iconBox.w === 32 && iconBox.h === 32 && iconBox.font, `아이콘만 버튼은 32×32, 글꼴은 채팅창 제목과 같다(${JSON.stringify(iconBox)})`);
    await ext.ev(`chrome.storage.local.get('cheeseFeatureHidden').then((d) => chrome.storage.local.set({ cheeseFeatureHidden: { ...(d.cheeseFeatureHidden || {}), chatPollButtonIcon: false } })).then(() => 1)`);
    await wait(1300);
    ok(!(await live.ev(measure)).compact, "'아이콘만'을 끄면 다시 글자 버튼");
    ok(await live.ev(`Math.round(document.querySelector('.cheese-chat-poll-button').getBoundingClientRect().height) === 32`), "글자 버튼 높이도 32px(배지 모아보기 버튼과 같게)");
    await live.ev(`document.querySelector('aside#aside-chatting').style.width = '340px'; 1`);
    await wait(1300);

    // 조작 창을 이 탭에 묶는다.
    const tabId = await ext.ev(`chrome.tabs.query({}).then((tabs) => tabs.find((t) => (t.url || '').includes('/live/${MY}'))?.id || 0)`);
    ok(tabId > 0, `치지직 탭 번호(${tabId})`);
    await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=${tabId}` }, ext.s);
    // OBS 색 시험은 어두운 카드 기준(저장값이 없으면 '치지직 따라가기'라 헤드리스에서는 밝게 그린다 → 따라가기는 따로 시험).
    await ext.until("!!window.__cheeseChatPollPage");
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsBg: 'dark', cheeseChatRaffleObsBg: 'dark', cheeseChatTalkObsBg: 'dark' }).then(() => 1)`);
    ok(await ext.until(`document.getElementById('cpLink').textContent === '내 방송 연결됨' && !document.getElementById('cpForm').hidden`), "조작 창: 내 방송 연결됨, 만들기 폼");
    ok(await ext.ev(`document.getElementById('cpOpenObsOnStart').checked`), "'투표 시작할 때 OBS 결과 창도 열기'는 처음부터 켜져 있다");
    // 사다리 타기: A안 배치·정본 동기화·공개 시각·목록·OBS. 참가자와 결과는 지어낸 값만 쓴다.
    {
      const ladderViewport = await ext.ev(`({ width: innerWidth, height: innerHeight })`);
      const clickLadder = async (selector, page = ext) => {
        await call('Page.bringToFront', {}, page.s);
        if (page === ext) await ext.until(`document.getElementById('clGame').getAttribute('aria-busy')!=='true'`);
        // 숨은 창에 입력을 보내면 휠 응답이 멈추거나 이전 배치 좌표를 눌렀다. 보이는 창의 다음 프레임에서 좌표를 잰다.
        const point = await page.ev(`(async () => { const n = document.querySelector(${JSON.stringify(selector)}); n.scrollIntoView({ block: 'center' }); await new Promise(requestAnimationFrame); const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
        await call("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...point }, page.s);
        await call("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...point }, page.s);
      };
      const ladderState = () => ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => r.ladder)`);
      await clickLadder('[data-kind-tab="ladder"]');
      ok(await ext.until(`!document.getElementById('clGame').hidden && !document.getElementById('clInputs').hidden && document.getElementById('clBuild').disabled && document.querySelectorAll('#clRows .cl-row').length === 2`), "사다리: 빈 두 줄과 만들기 잠금");
      ok(await ext.ev(`(() => { const a = document.getElementById('clGame').getBoundingClientRect(), b = document.getElementById('clInputs').getBoundingClientRect(); return a.right < b.left && Math.abs(a.top - b.top) < 2 && document.querySelector('.cp-tts-settings').hidden && !document.querySelector('#clInputs select') && document.title.includes('사다리 타기'); })()`), "사다리 A안: 왼쪽 사다리·오른쪽 입력, 채팅 읽기 숨김·직접 그린 메뉴");
      ok(await ext.ev(`(()=>{const n=document.getElementById('clOpenObs'),a=n.getBoundingClientRect(),h=n.closest('.cp-result-head'),b=h.getBoundingClientRect();return h.parentElement.id==='clGame' && !n.closest('.cp-header') && Math.abs(a.right-b.right)<1 && !!n.querySelector('svg rect') && n.firstElementChild.tagName.toLowerCase()==='svg' && document.getElementById('cpOpenObs').hidden;})()`), '사다리 OBS 열기: 제목 오른쪽 끝·Lucide 아이콘, 공통 OBS 창 열기 단추 숨김');
      const addRowY = await ext.ev(`document.getElementById('clAdd').getBoundingClientRect().top`);
      await clickLadder('#clAdd');
      const deleteCenter=await ext.ev(`(() => {const a=document.querySelector('[data-ladder-remove]').getBoundingClientRect(),b=document.querySelector('[data-ladder-remove] svg').getBoundingClientRect();return {x:b.x+b.width/2-a.x-a.width/2,y:b.y+b.height/2-a.y-a.height/2};})()`);
      ok(Math.abs(deleteCenter.x)<.5 && Math.abs(deleteCenter.y)<.5, `사다리: 줄 삭제 아이콘을 단추 가운데 배치(${JSON.stringify(deleteCenter)})`);
      ok(Math.abs(await ext.ev(`document.getElementById('clAdd').getBoundingClientRect().top`)-addRowY)<1, '사다리: 행 추가 단추는 목록 위에서 같은 위치 유지');
      ok(await ext.ev(`(() => {const h=document.querySelectorAll('.cl-grid-head > span'),a=getComputedStyle(h[1]),b=getComputedStyle(h[2]);return a.borderStyle==='solid' && b.borderStyle==='solid' && a.backgroundColor!==b.backgroundColor;})()`), '사다리: 입력의 참가자·결과도 서로 다른 상자로 구분');
      await call('Page.bringToFront',{},ext.s);
      const ladderKey = async (key, code, modifiers=0) => {
        await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,modifiers,windowsVirtualKeyCode:{Enter:13,Tab:9,ArrowDown:40}[key]},ext.s);
        await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,modifiers},ext.s);
      };
      await ext.ev(`document.querySelector('[data-ladder-row="0"][data-ladder-field="name"]').focus();1`);
      await ladderKey('Enter','Enter');
      ok(await ext.ev(`document.activeElement.dataset.ladderRow==='1' && document.activeElement.dataset.ladderField==='name'`), '사다리 입력: Enter는 바로 아래 참가자 칸으로 이동');
      await ladderKey('Tab','Tab');
      ok(await ext.ev(`document.activeElement.dataset.ladderRow==='1' && document.activeElement.dataset.ladderField==='result'`), '사다리 입력: Tab은 같은 줄 결과 칸으로 이동');
      await ladderKey('Tab','Tab');
      ok(await ext.ev(`document.activeElement.dataset.ladderRow==='2' && document.activeElement.dataset.ladderField==='name'`), '사다리 입력: 결과에서 Tab은 삭제 단추를 건너 다음 참가자로 이동');
      await ladderKey('Tab','Tab',8);
      ok(await ext.ev(`document.activeElement.dataset.ladderRow==='1' && document.activeElement.dataset.ladderField==='result'`), '사다리 입력: Shift+Tab은 반대 순서로 이동');
      const addTools=await ext.ev(`(()=>{const a=document.getElementById('clAdd').getBoundingClientRect(),b=document.querySelector('.cl-add-many').getBoundingClientRect(),c=document.querySelector('.cl-add-many .cp-spin').getBoundingClientRect(),d=document.getElementById('clAddMany').getBoundingClientRect(),e=document.querySelector('.cl-add-divider').getBoundingClientRect();return {difference:Math.abs(a.width-b.width),heights:[a.height,c.height,d.height],divider:e.width,right:document.querySelector('.cl-add-many .cp-spin-btns').getBoundingClientRect().left>document.getElementById('clAddCount').getBoundingClientRect().right-1};})()`);
      ok(addTools.difference<1 && new Set(addTools.heights).size===1 && addTools.divider===1 && addTools.right, `사다리 행 추가: 반반 배치·가운데 구분선·오른쪽 증감 단추·같은 높이(${JSON.stringify(addTools)})`);
      await clickLadder('[data-spin="up"][data-spin-for="clAddCount"]');
      ok(await ext.ev(`document.getElementById('clAddCount').value==='6' && document.getElementById('clAddMany').textContent==='6행 추가'`), '사다리 행 추가: 증감 단추와 추가 인원 글자 동기화');
      await clickLadder('[data-spin="down"][data-spin-for="clAddCount"]');
      const addWheel=await ext.ev(`(()=>{const r=document.getElementById('clAddCount').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()`);
      await call('Input.dispatchMouseEvent',{type:'mouseWheel',...addWheel,deltaX:0,deltaY:-80},ext.s);
      ok(await ext.until(`document.getElementById('clAddCount').value==='6' && document.getElementById('clAddMany').textContent==='6행 추가'`), '사다리 행 추가: 마우스 휠로 인원 변경');
      await ext.ev(`document.getElementById('clAddCount').focus();1`);await ladderKey('ArrowDown','ArrowDown');
      ok(await ext.ev(`document.getElementById('clAddCount').value==='5' && document.getElementById('clAddMany').textContent==='5행 추가'`), '사다리 행 추가: 방향키로 인원 변경');
      await ext.ev(`(() => { const names = ['가짜하늘', '가짜구름', '가짜별빛'], results = ['가짜1번 팀', '가짜2번 팀', '가짜쉬기']; document.querySelectorAll('#clRows .cl-row').forEach((row, i) => { for (const [field, value] of [['name', names[i]], ['result', results[i]]]) { const n = row.querySelector('[data-ladder-field="' + field + '"]'); n.value = value; n.dispatchEvent(new Event('input', { bubbles: true })); } }); const t = document.getElementById('clTitle'); t.value = '가짜 팀 정하기'; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      ok(await ext.until(`!document.getElementById('clBuild').disabled && document.getElementById('clCount').textContent === '3/48명'`), "사다리: 참가자와 결과를 모두 적으면 생성 가능");
      ok(await ext.ev(`document.querySelector('#clInputs .cl-grid-head').textContent.includes('참가자') && !document.getElementById('clInputs').textContent.includes('채팅 참여 없이') && [...document.querySelectorAll('#clRows input')].every((n) => n.maxLength === 30)`), "사다리: 참가자 문구와 30자 입력 한도");
      await ext.ev(`document.querySelector('[data-ladder-field="name"]').focus(); document.querySelector('[data-ladder-field="name"]').select(); 1`);
      await call("Input.insertText", { text: "가".repeat(40) }, ext.s);
      ok(await ext.ev(`document.querySelector('[data-ladder-field="name"]').value.length === 30`), "사다리: 신뢰된 입력도 참가자 30자를 넘지 않는다");
      await ext.ev(`(() => { const n = document.querySelector('[data-ladder-field="name"]'); n.value = '가짜하늘'; n.dispatchEvent(new Event('input', {bubbles:true})); const r = document.querySelector('[data-ladder-field="result"]'); r.focus(); r.select(); return 1; })()`);
      await call("Input.insertText", { text: "나".repeat(40) }, ext.s);
      ok(await ext.ev(`document.querySelector('[data-ladder-field="result"]').value.length === 30`), "사다리: 신뢰된 입력도 결과 30자를 넘지 않는다");
      const resultValues = `[...document.querySelectorAll('#clRows [data-ladder-field="result"]')].map((n) => n.value).join('|')`;
      await clickLadder('[data-ladder-preset="order"]');
      ok(await ext.until(`${resultValues} === '1번|2번|3번' && !window.__cheeseChatPollPage.state.ladder.board`), "사다리 프리셋: 순서만 채우고 게임은 시작하지 않는다");
      await clickLadder('[data-ladder-preset="teams"]');
      ok(await ext.until(`${resultValues} === '1팀|2팀|1팀' && !document.getElementById('clPresetOptions').hidden`), "사다리 프리셋: 2팀으로 균등하게 나눈다");
      // 숨은 창에서는 CSS 전환이 멈춰 행렬이 단위행렬로 남았다. 실제로 보이는 창에서 아이콘 방향을 잰다.
      await call('Page.bringToFront', {}, ext.s);
      await clickLadder('#clPresetCount .cp-select-button');
      ok(await ext.until(`document.querySelector('#clPresetCount .cp-select-button svg path')?.getAttribute('d')==='m6 9 6 6 6-6' && document.getElementById('clPresetCount').classList.contains('is-open') && new DOMMatrix(getComputedStyle(document.querySelector('#clPresetCount .cp-select-button svg')).transform).a<-.99`), '사다리: 펼침 메뉴의 Lucide 화살표가 열림 방향을 표시');
      await clickLadder('#clPresetCount .cp-select-item[data-value="3"]');
      ok(await ext.until(`${resultValues} === '1팀|2팀|3팀'`), "사다리 프리셋: 직접 그린 메뉴로 팀 수 변경");
      await clickLadder('[data-ladder-preset="winner"]');
      ok(await ext.until(`${resultValues} === '당첨|미당첨|미당첨'`), "사다리 프리셋: 당첨자 한 명과 나머지 미당첨");
      await clickLadder('#clPresetCount .cp-select-button');
      await clickLadder('#clPresetCount .cp-select-item[data-value="2"]');
      ok(await ext.until(`${resultValues} === '당첨|당첨|미당첨'`), "사다리 프리셋: 당첨 인원 변경");
      await clickLadder('[data-ladder-preset="penalty"]');
      ok(await ext.until(`${resultValues} === '벌칙|통과|통과'`), "사다리 프리셋: 벌칙자 한 명과 나머지 통과");
      await clickLadder('#clAdd');
      ok(await ext.until(`${resultValues} === '벌칙|통과|통과|통과'`), "사다리 프리셋: 행을 더해도 결과를 자동 입력");
      await clickLadder('[data-ladder-remove="3"]');
      await ext.ev(`(() => { const results = ['가짜1번 팀','가짜2번 팀','가짜쉬기']; document.querySelectorAll('#clRows [data-ladder-field="result"]').forEach((n,i) => { n.value = results[i]; n.dispatchEvent(new Event('input',{bubbles:true})); }); return 1; })()`);
      ok(await ext.ev(`!window.__cheeseChatPollPage.state.ladderEdit.preset && !document.querySelector('[data-ladder-preset][aria-pressed="true"]')`), "사다리 프리셋: 결과를 직접 고치면 프리셋 선택을 푼다");
      await clickLadder('#clBuild');
      ok(await ext.until(`window.__cheeseChatPollPage.state.ladder?.board?.rows.length === 3 && !!document.querySelector('#clStage .cl-svg')`), "사다리: 치지직 탭이 가로줄·결과 짝을 정한다");
      await clickLadder('#clOpenObs');
      ok(await ext.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').endsWith('&view=obs&kind=ladder')))`), "사다리: 머리줄에서 전용 OBS 창 열기");
      await ext.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => (t.url || '').endsWith('&view=obs&kind=ladder')).map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
      const firstBoard = await ladderState();
      ok(await ext.ev(`document.getElementById('clStage').classList.contains('is-concealed') && getComputedStyle(document.querySelector('#clStage .cl-rungs')).visibility === 'hidden' && !document.querySelector('#clStage .cl-cover').hidden && !!document.querySelector('#clStage .cl-cover-icon svg') && document.querySelector('#clStage .cl-cover-panel').textContent.includes('시작하기') && [...document.querySelectorAll('#clStage svg > line')].every((n) => n.getAttribute('x1') === n.getAttribute('x2'))`), "사다리: 시작 전 가로줄은 가리고 직선·물음표·안내만 보인다");
      ok(await ext.ev(`(() => { const a = document.getElementById('clStage').getBoundingClientRect(), b = document.getElementById('clResultsSection').getBoundingClientRect(); return b.left >= a.right && Math.abs(a.top-b.top) < 2; })()`), "사다리 리모컨: 공개 결과는 사다리 오른쪽");
      ok(firstBoard.board.exits.length === 3 && new Set(firstBoard.board.exits).size === 3 && !firstBoard.runs.length && !(await ext.ev(`document.getElementById('clStage').textContent.includes('가짜쉬기')`)), "사다리: 결과 짝은 일대일, 공개 전에는 결과 글자 없음");
      const lobs = await attach();
      await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs&kind=ladder` }, lobs.s);
      ok(await lobs.until(`!!document.querySelector('.cl-obs-stage .cl-svg') && document.title.includes('사다리 타기 OBS') && document.body.dataset.obsKind === 'ladder'`), "사다리 OBS: 전용 종류·제목과 사다리");
      ok(await lobs.ev(`JSON.stringify(window.__cheeseChatPollPage.state.ladder) === ${JSON.stringify(JSON.stringify(firstBoard))}`), "사다리: 리모컨·OBS는 같은 정본을 받는다");
      ok(await lobs.ev(`document.querySelector('[data-obs-ctl="ladderNext"]').textContent === '시작하기' && document.querySelector('.cl-obs-stage').classList.contains('is-concealed') && !!document.querySelector('.cl-name-group .cl-group-label') && !!document.querySelector('.cl-result-group .cl-group-label')`), "사다리 OBS: 시작하기 단추와 참가자·결과 상자");
      const mirror = await attach();
      await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=${tabId}` }, mirror.s);
      ok(await mirror.until(`window.__cheeseChatPollPage?.state.tab === 'ladder' && document.querySelectorAll('#clRows input').length === 6 && document.querySelector('#clRows input').value === '가짜하늘' && window.__cheeseChatPollPage.state.ladder?.board?.id === ${firstBoard.board.id}`), "사다리: 다시 연 리모컨은 탭·입력을 기억하고 정본을 복원한다");
      await call("Target.closeTarget", { targetId: mirror.targetId });
      await clickLadder('#clNext');
      ok(await ext.until(`window.__cheeseChatPollPage.state.ladder.runs.length === 1 && document.getElementById('clBuild').disabled && document.querySelector('#clRows input').disabled && document.getElementById('clAll').disabled`), "사다리: 한 명씩 시작하면 생성·입력·중복 공개 잠금");
      const run = await ladderState();
      const deniedBusy = await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'ladderAll' })`);
      ok(deniedBusy?.ok === false && run.runs[0].at > 0, "사다리: 치지직 탭도 진행 중 중복 명령을 거절한다");
      ok((await ext.ev(`chrome.tabs.sendMessage(${tabId}, {type:'chatPoll:cmd',cmd:'ladderReset'})`))?.ok === false && (await ext.ev(`document.getElementById('clReset').disabled && [...document.querySelectorAll('[data-ladder-preset]')].every((n)=>n.disabled)`)), "사다리: 진행 중 초기화와 프리셋도 잠근다");
      ok(await lobs.until(`document.querySelector('[data-obs-ctl="ladderNext"]').textContent === '다음 한 명' && document.querySelector('.cl-cover').hidden && getComputedStyle(document.querySelector('.cl-rungs')).visibility === 'visible'`), "사다리: 시작하면 가로줄 공개, 단추는 다음 한 명");
      ok(await lobs.until(`window.__cheeseChatPollPage.state.ladder.runs[0]?.at === ${run.runs[0].at} && document.querySelectorAll('.cl-obs-results .cl-pair').length === 0`), "사다리: OBS도 같은 시작 시각, 도착 전 결과를 가린다");
      ok(await ext.until(`document.querySelectorAll('#clResults .cl-pair').length === 1 && !document.getElementById('clAll').disabled`, 6000), "사다리: 도착한 한 명의 결과만 공개하고 잠금을 푼다");
      ok(await lobs.until(`document.querySelectorAll('.cl-obs-results .cl-pair').length === 1 && document.querySelectorAll('.cl-result.is-revealed').length === 1`), "사다리 OBS: 도착한 칸만 결과 공개");
      ok(await lobs.until(`!!document.querySelector('.cl-celebration-card') && document.querySelectorAll('.cl-celebration-pair').length === 1 && !!document.querySelector('.cp-confetti')`), "사다리: 도착하면 가운데 참가자·결과와 꽃가루");
      ok(await ext.until(`(() => { const card=document.querySelector('#clGame .cl-play-area > .cl-celebration .cl-celebration-card'); if(!card) return false; const a=card.getBoundingClientRect(), b=document.getElementById('clGame').getBoundingClientRect(); return a.left>=b.left && a.right<=b.right+1 && a.top>=b.top && a.bottom<=b.bottom+1 && !card.querySelector('button'); })()`), "사다리: 리모컨 축하 카드는 clGame 안에만 표시하고 닫기 버튼 없음");
      ok(await lobs.ev(`!!document.querySelector('body > .cl-celebration .cl-celebration-card') && !document.querySelector('.cl-celebration button')`), "사다리: OBS 축하 카드는 화면 가운데 표시하고 닫기 버튼 없음");
      ok(await ext.ev(`Number(document.querySelector('.cl-celebration').dataset.until)===${run.runs[0].at + 3200 + 4000}`) && await lobs.ev(`Number(document.querySelector('.cl-celebration').dataset.until)===${run.runs[0].at + 3200 + 4000}`), '사다리 축하 카드: 두 창 모두 결과 도착 시각부터 4초 뒤에 닫힘');
      const colorCheck=`(() => {const path=document.querySelector('.cl-path[data-ladder-person="0"]'),name=document.querySelector('.cl-name[data-ladder-person="0"]'),result=document.querySelector('.cl-result.is-revealed[data-ladder-person="0"]'),pair=document.querySelector('.cl-results .cl-pair[data-ladder-person="0"]');const color=getComputedStyle(path).stroke;return getComputedStyle(name).color===color && getComputedStyle(result).borderTopColor===color && getComputedStyle(pair).borderTopColor===color && getComputedStyle(pair.querySelector('b')).color===color;})()`;
      ok(await ext.ev(colorCheck) && await lobs.ev(colorCheck), '사다리: 참가자 경로·이름·공개 칸·결과 카드의 색 일치');
      const baseline = await lobs.ev(`(() => { const nodes=[...document.querySelectorAll('.cl-result')].map((n)=>n.getBoundingClientRect()); return {delta:Math.max(...nodes.map(r=>r.top+r.height/2))-Math.min(...nodes.map(r=>r.top+r.height/2)),heights:nodes.map(r=>r.height)}; })()`);
      ok(baseline.delta <= 1 && new Set(baseline.heights).size === 1, `사다리: 공개 결과와 물음표의 높이·중앙선 일치(${JSON.stringify(baseline)})`);
      await clickLadder('#cpObsControls [data-obs-ctl="ladderAll"]', lobs);
      ok(await ext.until(`window.__cheeseChatPollPage.state.ladder.runs.length === 3`), "사다리: OBS 조작 줄에서 남은 사람 모두 내려가기");
      ok(await lobs.ev(`!document.querySelector('.cl-celebration')`) && await ext.ev(`!document.querySelector('.cl-celebration')`), "사다리: 다음 진행을 시작하면 이전 축하 카드를 내린다");
      const allRun = await ladderState();
      ok(allRun.runs[1].at === allRun.runs[2].at && allRun.runs[0].at !== allRun.runs[1].at, "사다리: 이미 공개한 사람을 빼고 같은 시각에 출발");
      ok(await ext.until(`document.querySelectorAll('#clResults .cl-pair').length === 3 && !document.getElementById('clBuild').disabled && document.getElementById('clNext').disabled`, 6000), "사다리: 전원 공개 후 다음 공개 잠금, 새 사다리는 생성 가능");
      const pairs = firstBoard.board.rows.map((row, i) => row.name + '→' + firstBoard.board.rows[firstBoard.board.exits[i]].result).join('|');
      ok(await lobs.until(`[...document.querySelectorAll('.cl-obs-results .cl-pair')].map((n) => n.textContent).join('|') === ${JSON.stringify(pairs)}`), "사다리: 모든 결과가 엔진의 경로 도착 칸과 일치");
      ok(await lobs.until(`document.querySelectorAll('.cl-celebration-pair').length === 2`), "사다리: 모두 내려가면 새로 도착한 사람을 가운데 함께 표시");
      ok((await Promise.all([lobs.until(`!document.querySelector('.cl-celebration')`,6000), ext.until(`!document.querySelector('.cl-celebration')`,6000)])).every(Boolean), "사다리: 닫기 버튼 없이 축하 카드를 자동으로 내린다");
      const late = await attach();
      await call("Page.navigate", { url: lobs.url || `chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs&kind=ladder` }, late.s);
      ok(await late.until(`document.querySelectorAll('.cl-obs-results .cl-pair').length === 3 && [...document.querySelectorAll('.cl-path')].every((p) => p.style.strokeDashoffset === '0')`), "사다리: 뒤늦게 연 OBS는 완료 위치와 결과를 바로 표시");
      ok(await late.ev(`!document.querySelector('.cl-celebration') && !document.querySelector('.cp-confetti')`), "사다리: 늦게 연 창에서 지난 당첨 연출을 반복하지 않는다");
      await call("Target.closeTarget", { targetId: late.targetId });
      for (const bg of ['light', 'dark', 'chroma']) {
        await ext.ev(`chrome.storage.local.set({ cheeseChatLadderObsBg: '${bg}' }).then(() => 1)`);
        ok(await lobs.until(`document.body.dataset.obsBg === '${bg}' && document.querySelectorAll('.cl-obs-results .cl-pair').length === 3 && !!document.querySelector('.cl-obs-stage svg')`), `사다리 OBS: ${bg} 배경에서도 결과 유지`);
      }
      const lobsViewport = await lobs.ev(`({width:innerWidth,height:innerHeight})`);
      const readLadderSize = () => lobs.ev(`(() => { const plot=document.querySelector('.cl-plot'), stage=document.querySelector('.cl-obs-stage').getBoundingClientRect(), side=document.querySelector('#cpObsCard .cl-result-side').getBoundingClientRect(), card=document.getElementById('cpObsCard').getBoundingClientRect(), bar=document.getElementById('cpObsControls').getBoundingClientRect(); return {w:plot.clientWidth,h:plot.clientHeight,right:side.left>=stage.right,bottom:card.bottom<=bar.top+1,overflow:document.documentElement.scrollWidth-innerWidth}; })()`);
      await call('Emulation.setDeviceMetricsOverride',{width:900,height:650,deviceScaleFactor:1,mobile:false},lobs.s);
      await lobs.until(`document.querySelector('.cl-svg').viewBox.baseVal.width === document.querySelector('.cl-plot').clientWidth && document.querySelector('.cl-svg').viewBox.baseVal.height === document.querySelector('.cl-plot').clientHeight`);
      const smallLadder = await readLadderSize();
      await call('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false},lobs.s);
      await lobs.until(`document.querySelector('.cl-svg').viewBox.baseVal.width === document.querySelector('.cl-plot').clientWidth && document.querySelector('.cl-svg').viewBox.baseVal.height === document.querySelector('.cl-plot').clientHeight`);
      const bigLadder = await readLadderSize();
      ok(bigLadder.w > smallLadder.w+300 && bigLadder.h > smallLadder.h+200 && bigLadder.right && bigLadder.bottom && bigLadder.overflow<=0, `사다리 OBS: 창 너비·높이에 맞춰 상한 없이 확대, 결과는 오른쪽(${JSON.stringify({small:smallLadder,big:bigLadder})})`);
      await call('Emulation.setDeviceMetricsOverride',{width:900,height:500,deviceScaleFactor:1,mobile:false},lobs.s);
      await lobs.until(`document.querySelector('.cl-svg').viewBox.baseVal.height === document.querySelector('.cl-plot').clientHeight`);
      const shortLadder = await readLadderSize();
      ok(shortLadder.h < bigLadder.h && shortLadder.bottom && shortLadder.right && shortLadder.overflow<=0, "사다리 OBS: 낮은 창에서도 조작 줄 위에 맞춰 축소");
      await call('Emulation.setDeviceMetricsOverride',{...lobsViewport,deviceScaleFactor:1,mobile:false},lobs.s);
      await clickLadder('[data-ladder-preset="order"]');
      // 저장한 목록은 룰렛처럼 머리줄 단추 + 팝오버(⚠ 예전에는 참가자·결과 칸 맨 아래)
      ok(await ext.ev(`(() => { const b = document.getElementById('clListsButton'), s = document.getElementById('cpObsScale'); return !!b.closest('.cp-header') && !b.hidden && document.getElementById('clListsPop').hidden && !document.querySelector('#clInputs #clListSelect') && !!s.closest('#cpObsRow') && !s.hidden && document.getElementById('cpOpenObs').hidden; })()`), "사다리 머리줄: '저장한 목록' 단추(팝오버), OBS 줄에는 'OBS 내용 크기'만");
      await clickLadder('#clListsButton');
      ok(await ext.until(`!document.getElementById('clListsPop').hidden && document.getElementById('clListsButton').getAttribute('aria-expanded') === 'true' && document.getElementById('clListSave').getBoundingClientRect().height > 0`), "사다리 '저장한 목록' 단추를 누르면 팝오버");
      await ext.ev(`document.getElementById('clListName').value = '가짜 팀 목록'; 1`);
      await clickLadder('#clListSave');
      ok(await ext.until(`chrome.storage.local.get('cheeseChatLadderLists').then((d) => d.cheeseChatLadderLists?.[0]?.rows.length === 3 && Object.keys(d.cheeseChatLadderLists[0]).sort().join() === 'name,preset,rows,title' && d.cheeseChatLadderLists[0].preset.type === 'order')`), "사다리 목록: 입력만 저장하고 진행·공개 기록은 제외");
      await ext.ev(`(() => { const input = document.querySelector('#clRows input'); input.value = '가짜수정'; input.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      await clickLadder('#clListSelect .cp-select-button');
      await clickLadder('#clListSelect .cp-select-item[data-value="0"]');
      ok(await ext.until(`document.querySelector('#clRows input').value === '가짜하늘' && document.getElementById('clListStatus').textContent.includes('불러왔습니다')`), "사다리 목록: 펼침 메뉴로 참가자·결과·제목 불러오기");
      await clickLadder('#clListDelete');
      ok(await ext.ev(`document.getElementById('clListDelete').classList.contains('is-confirm') && window.__cheeseChatPollPage.state.ladderLists.length === 1`), "사다리 목록: 한 번 누르면 지우기 확인");
      await clickLadder('#clListDelete');
      ok(await ext.until(`window.__cheeseChatPollPage.state.ladderLists.length === 0 && document.querySelectorAll('#clRows input').length === 6`), "사다리 목록: 두 번 누르면 목록만 지우고 지금 입력은 유지");
      await clickLadder('#clBuild');
      ok(await lobs.until(`window.__cheeseChatPollPage.state.ladder.board.id === ${firstBoard.board.id + 1} && document.querySelectorAll('.cl-obs-results .cl-pair').length === 0 && !document.querySelector('.cl-result.is-revealed')`), "사다리: 새로 만들면 모든 창의 공개 결과 초기화");
      await ext.ev(`window.__ladderDisableCount=0;new MutationObserver(ms=>{window.__ladderDisableCount+=ms.length;}).observe(document.querySelector('#clRows input'),{attributes:true,attributeFilter:['disabled']});window.__ladderStable={panel:document.querySelector('#clStage .cl-panel'),svg:document.querySelector('#clStage .cl-svg'),name:document.querySelector('#clStage .cl-name'),input:document.querySelector('#clRows input'),count:document.querySelectorAll('#clStage .cl-rail').length};1`);
      const stableId=(await ladderState()).board.id;
      await clickLadder('#clBuild');
      ok(await ext.until(`window.__cheeseChatPollPage.state.ladder.board.id>${stableId} && document.querySelector('#clStage .cl-panel')===window.__ladderStable.panel && document.querySelector('#clStage .cl-svg')===window.__ladderStable.svg && document.querySelector('#clStage .cl-name')===window.__ladderStable.name && document.querySelector('#clRows input')===window.__ladderStable.input && !!document.querySelector('#clStage .cl-rail')`), '사다리 새로 만들기: 패널·이름·SVG·입력 유지, 같은 프레임에서 선 갱신');
      const stableShuffleId=(await ladderState()).board.id;
      await clickLadder('#clShuffle');
      ok(await ext.until(`window.__cheeseChatPollPage.state.ladder.board.id>${stableShuffleId} && document.querySelector('#clStage .cl-panel')===window.__ladderStable.panel && document.querySelector('#clStage .cl-svg')===window.__ladderStable.svg && document.querySelector('#clStage .cl-name')===window.__ladderStable.name && document.querySelector('#clRows input')===window.__ladderStable.input && window.__ladderDisableCount===0`), '사다리 섞기: 패널과 입력을 통째로 교체하지 않는다');
      ok(await ext.ev(`(()=>{const a=document.querySelector('#clStage .cl-group-label').getBoundingClientRect(),b=document.getElementById('clStage').getBoundingClientRect();return a.top>=b.top;})()`), '사다리: 참가자 라벨의 윗부분이 영역 안에 보인다');
      const longLadderName = '가짜참가' + '가'.repeat(26);
      await ext.ev(`(() => { const input=document.querySelector('#clRows [data-ladder-field="name"]'); input.value=${JSON.stringify(longLadderName)}; input.dispatchEvent(new Event('input',{bubbles:true})); return 1; })()`);
      await clickLadder('#clBuild');
      const ellipsisCheck = `(() => { const n=document.querySelector('.cl-name-text'); if(!n) return false; const css=getComputedStyle(n), r=n.getBoundingClientRect(); return n.textContent===${JSON.stringify(longLadderName)} && css.textOverflow==='ellipsis' && css.whiteSpace==='nowrap' && n.scrollWidth>n.clientWidth && r.height<=parseFloat(css.lineHeight)+1; })()`;
      ok(await ext.until(ellipsisCheck) && await lobs.until(ellipsisCheck), "사다리: 긴 참가자는 리모컨·OBS에서 한 줄 말줄임, 원래 이름은 보존");
      await ext.ev(`document.getElementById('clListName').value='가짜 유지 목록'; 1`);
      if (await ext.ev(`document.getElementById('clListsPop').hidden`)) await clickLadder('#clListsButton');
      await clickLadder('#clListSave');
      await ext.until(`window.__cheeseChatPollPage.state.ladderLists.length===1`);
      await clickLadder('#clReset');
      ok(await ext.ev(`document.getElementById('clReset').classList.contains('is-confirm') && window.__cheeseChatPollPage.state.ladderEdit.rows.length===3 && !!window.__cheeseChatPollPage.state.ladder.board`), "사다리 초기화: 한 번 누르면 입력과 진행을 유지하며 확인");
      await clickLadder('#clReset');
      ok(await ext.until(`window.__cheeseChatPollPage.state.ladder.board===null && window.__cheeseChatPollPage.state.ladderEdit.rows.length===2 && [...document.querySelectorAll('#clRows input')].every(n=>n.value==='') && document.getElementById('clTitle').value==='' && !window.__cheeseChatPollPage.state.ladderEdit.preset && window.__cheeseChatPollPage.state.ladderLists.length===1`), "사다리 초기화: 두 번 누르면 입력·제목·프리셋·진행을 비우고 저장 목록 유지");
      ok(await lobs.until(`!document.querySelector('.cl-obs-stage svg') && document.querySelectorAll('.cl-obs-results .cl-pair').length===0 && !document.querySelector('.cl-celebration')`), "사다리 초기화: OBS의 사다리·결과·가운데 카드도 비운다");
      // 인원 추가와 상하 배치는 같은 입력을 보존하고 모든 창에서 같은 정본을 그린다.
      const addPosition = await ext.ev(`document.getElementById('clAdd').getBoundingClientRect().top`);
      await ext.ev(`document.getElementById('clAddCount').value='23'; 1`);
      await clickLadder('#clAddMany');
      ok(await ext.until(`document.querySelectorAll('#clRows .cl-row').length===25`) && Math.abs(await ext.ev(`document.getElementById('clAdd').getBoundingClientRect().top`) - addPosition)<1, "사다리: N행 추가 뒤에도 추가 단추 위치 유지");
      await clickLadder('[data-ladder-preset="order"]');
      await ext.ev(`(() => { document.querySelectorAll('#clRows [data-ladder-field="name"]').forEach((n,i)=>{n.value='가짜참가'+(i+1);n.dispatchEvent(new Event('input',{bubbles:true}));}); return 1; })()`);
      await clickLadder('#clBuild');
      const foldedCheck = (a,b) => `(() => { const panels=[...document.querySelectorAll('.cl-stage .cl-panel')]; if(panels.length!==2) return false; const groups=panels.map(p=>[...p.children].map(n=>n.classList.contains('cl-name-group')?'참가자':n.classList.contains('cl-result-group')?'결과':'사다리').join('|')); return panels[0].querySelectorAll('.cl-name').length===${a} && panels[1].querySelectorAll('.cl-name').length===${b} && groups.join('/')==='참가자|사다리|결과/결과|사다리|참가자' && panels.every(p=>p.querySelector('.cl-plot').clientHeight>0); })()`;
      ok(await ext.until(foldedCheck(13,12)) && await lobs.until(foldedCheck(13,12)), "사다리 25명: 리모컨·OBS 13명/12명, 참가자는 바깥쪽·결과는 안쪽");
      const beforeShuffle = await ladderState();
      await clickLadder('#clShuffle');
      ok(await ext.until(`JSON.stringify(window.__cheeseChatPollPage.state.ladder.board.order)!==${JSON.stringify(JSON.stringify(beforeShuffle.board.order))}`), "사다리: 리모컨 섞기 단추로 참가자 위치 변경");
      const remoteShuffle = await ladderState();
      const shuffledNames = remoteShuffle.board.order.map(i=>remoteShuffle.board.rows[i].name).join('|');
      ok(await lobs.until(`JSON.stringify(window.__cheeseChatPollPage.state.ladder.board.order)===${JSON.stringify(JSON.stringify(remoteShuffle.board.order))} && [...document.querySelectorAll('.cl-name-text')].map(n=>n.textContent).join('|')===${JSON.stringify(shuffledNames)}`) && JSON.stringify(remoteShuffle.board.rows)===JSON.stringify(beforeShuffle.board.rows) && JSON.stringify(remoteShuffle.board.rungs)===JSON.stringify(beforeShuffle.board.rungs), "사다리: 섞은 위치를 OBS에 동기화하고 이름·결과 입력과 경로 보존");
      await clickLadder('[data-obs-ctl="ladderShuffle"]',lobs);
      ok(await ext.until(`JSON.stringify(window.__cheeseChatPollPage.state.ladder.board.order)!==${JSON.stringify(JSON.stringify(remoteShuffle.board.order))}`), "사다리: OBS 조작 줄에서도 참가자 섞기");
      await ext.ev(`document.getElementById('clAddCount').value='99'; 1`);
      await clickLadder('#clAddMany');
      ok(await ext.until(`document.querySelectorAll('#clRows .cl-row').length===48 && document.getElementById('clAdd').disabled && document.getElementById('clAddMany').disabled && document.querySelectorAll('#clRows [data-ladder-field="result"]')[47].value==='48번'`), "사다리: 여러 행 추가는 48명에서 멈추고 프리셋도 함께 채운다");
      await ext.ev(`(() => { document.querySelectorAll('#clRows [data-ladder-field="name"]').forEach((n,i)=>{n.value='가짜참가'+(i+1);n.dispatchEvent(new Event('input',{bubbles:true}));});return 1; })()`);
      await clickLadder('#clBuild');
      ok(await ext.until(foldedCheck(24,24)) && await lobs.until(foldedCheck(24,24)), "사다리 48명: 양쪽 24명, 두 사다리를 가운데로 진행");
      ok(await lobs.ev(`document.querySelectorAll('.cl-slant').length>=2 && [...document.querySelectorAll('.cl-slant')].every(n=>n.getAttribute('x1')!==n.getAttribute('x2') && n.getAttribute('y1')!==n.getAttribute('y2'))`), "사다리: 인접 세로선을 잇는 기울어진 연결선");
      const obsFont = await lobs.ev(`parseFloat(getComputedStyle(document.querySelector('.cl-node')).fontSize)`);
      // 내용 크기는 리모컨 머리줄 'OBS 내용 크기'에서(OBS 조작 줄에는 없다)
      ok(await lobs.ev(`!document.querySelector('[data-obs-ctl^="obsScale"], .cp-obs-ctl-group.is-scale')`), "사다리 OBS 조작 줄에는 내용 크기 단추가 없다(리모컨으로 옮김)");
      ok(await pickObsScale(ext, 110), "리모컨 'OBS 내용 크기'에서 110% 고르기");
      ok(await lobs.until(`parseFloat(getComputedStyle(document.querySelector('.cl-node')).fontSize)>${obsFont}`) && await ext.until(`chrome.storage.local.get('cheeseChatLadderObsScale').then(d=>d.cheeseChatLadderObsScale===110)`), "사다리 OBS: 리모컨에서 고른 내용 크기를 따르고 저장");
      await pickObsScale(ext, 100);
      ok(await lobs.until(`Math.abs(parseFloat(getComputedStyle(document.querySelector('.cl-node')).fontSize)-${obsFont})<0.5`) && await ext.ev(`document.getElementById('cpObsScaleInput').value==='100'`), "사다리 OBS: 100%로 되돌리기");
      const sideWidth = await lobs.ev(`document.querySelector('.cl-obs-layout .cl-result-side').getBoundingClientRect().width`);
      const grip = await lobs.ev(`(() => {const r=document.querySelector('.cl-side-grip').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
      await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...grip},lobs.s);
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:grip.x-80,y:grip.y},lobs.s);
      await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:grip.x-80,y:grip.y},lobs.s);
      ok(await lobs.until(`document.querySelector('.cl-obs-layout .cl-result-side').getBoundingClientRect().width>${sideWidth+30} && Number(document.querySelector('.cl-side-grip').getAttribute('aria-valuenow'))>24`) && await ext.ev(`chrome.storage.local.get('cheeseChatLadderObsResultsWidth').then(d=>d.cheeseChatLadderObsResultsWidth>24)`), "사다리 OBS: 결과 경계를 끌어 너비 변경·저장");
      await lobs.ev(`document.querySelector('.cl-side-grip').focus(); 1`);
      await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Home',code:'Home',windowsVirtualKeyCode:36},lobs.s);
      await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Home',code:'Home',windowsVirtualKeyCode:36},lobs.s);
      ok(await lobs.until(`document.querySelector('.cl-side-grip').getAttribute('aria-valuenow')==='24'`), "사다리 OBS: 키보드로 결과 너비 복원");
      await call('Emulation.setDeviceMetricsOverride',{width:1600,height:1100,deviceScaleFactor:1,mobile:false},lobs.s);
      await lobs.until(`document.querySelector('.cl-svg').viewBox.baseVal.height===document.querySelector('.cl-plot').clientHeight`);
      await clickLadder('#clAll');
      ok(await lobs.until(`document.querySelectorAll('.cl-path').length===48 && document.querySelector('[data-obs-ctl="ladderShuffle"]').disabled`) && await ext.ev(`document.getElementById('clShuffle').disabled`), "사다리: 48명 모두 시작하면 섞기를 잠근다");
      ok((await ext.ev(`chrome.tabs.sendMessage(${tabId},{type:'chatPoll:cmd',cmd:'ladderShuffle'})`))?.ok===false, "사다리: 치지직 탭도 시작 뒤 섞기를 거절한다");
      ok(await lobs.until(`document.querySelectorAll('.cl-obs-results .cl-pair').length===48`,7000), "사다리 48명: 모두 공개 완료");
      const foldedBoard = (await ladderState()).board;
      const foldedPairs = foldedBoard.rows.map((row,i)=>{const slot=foldedBoard.exits.findIndex(exit=>foldedBoard.resultOrder[exit]===i);return foldedBoard.rows[foldedBoard.order[slot]].name+'→'+row.result;}).join('|');
      ok(await ext.until(`[...document.querySelectorAll('#clResults .cl-pair')].map(n=>n.textContent).join('|')===${JSON.stringify(foldedPairs)}`) && await lobs.until(`[...document.querySelectorAll('.cl-obs-results .cl-pair')].map(n=>n.textContent).join('|')===${JSON.stringify(foldedPairs)}`), "사다리 48명: 상하 경로·전체 결과 순열이 두 창에서 같은 짝");
      ok(await lobs.ev(`(() => { const panel=document.querySelector('.cl-panel.is-reversed'), a=panel.querySelector('.cl-name-group').getBoundingClientRect(), b=panel.querySelector('.cl-result-group').getBoundingClientRect(), plot=panel.querySelector('.cl-plot'), p=panel.querySelector('.cl-path').getAttribute('d').match(/[-\\d.]+/g).map(Number);return a.top>b.bottom && p[1]>p[p.length-1] && [...panel.querySelectorAll('.cl-marker')].every(n=>Number(n.getAttribute('cy'))<plot.clientHeight/2); })()`), "사다리 아래쪽: 바깥 참가자에서 가운데 결과로 올라가 도착");
      ok(await lobs.ev(`document.querySelector('.cl-celebration-card').scrollHeight>document.querySelector('.cl-celebration-card').clientHeight && ['.cl-celebration-card','.cl-obs-layout .cl-result-side','.cp-select-list'].every(s=>getComputedStyle(document.querySelector(s)).scrollbarWidth==='thin')`), "사다리 48명: 축하 카드·공개 결과·펼침 메뉴의 커스텀 스크롤");
      // 실제 배치 비교용 이미지는 임시 폴더에만 남긴다.
      await lobs.until(`!document.querySelector('.cl-celebration')`,6000);
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:10,y:10},lobs.s);
      for (const bg of ['light','dark','chroma']) {
        await ext.ev(`chrome.storage.local.set({cheeseChatLadderObsBg:'${bg}'}).then(()=>1)`);
        await lobs.until(`document.body.dataset.obsBg==='${bg}'`);
        const screenshot = await call('Page.captureScreenshot',{format:'png'},lobs.s);
        fs.writeFileSync(path.join(os.tmpdir(),`chzzk-ladder-v4-48-${bg}.png`),Buffer.from(screenshot.data,'base64'));
        ok(await lobs.ev(`document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.cl-plot')].every(n=>n.clientHeight>100)`), `사다리 48명: ${bg} 배경에서 창 넘침 없이 두 경로 표시`);
      }
      const originalPlotWidth = await lobs.ev(`document.querySelector('.cl-plot').clientWidth`);
      await clickLadder('.cl-results-popout',lobs);
      const resultsUrl = `chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs&kind=ladder&part=results`;
      ok(await ext.until(`chrome.tabs.query({}).then(tabs=>tabs.some(t=>t.url===${JSON.stringify(resultsUrl)}))`), "사다리 OBS: 공개된 결과만 별도 창으로 열기");
      ok(await lobs.until(`document.querySelector('.cl-obs-layout .cl-result-side').hidden && document.querySelector('.cl-side-grip').hidden && document.querySelector('.cl-plot').clientWidth>${originalPlotWidth+100}`), "사다리 OBS: 결과를 분리하면 본창에서 제외하고 사다리 확대");
      const resultsTarget=(await call('Target.getTargets',{})).targetInfos.find(t=>t.url===resultsUrl);
      if(resultsTarget){
        const session=(await call('Target.attachToTarget',{targetId:resultsTarget.targetId,flatten:true})).sessionId;
        const readResults=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},session)).result.value;
        let ready=false;
        for(let i=0;i<50&&!ready;i+=1){ready=await readResults(`document.querySelectorAll('.cl-obs-results .cl-pair').length===48 && document.querySelector('.cl-obs-stage').hidden && !document.querySelector('#cpObsControls:not([hidden])') && document.querySelector('.cl-results-popout').hidden && document.title.includes('(공개된 결과)')`).catch(()=>false);if(!ready)await wait(100);}
        ok(ready,"사다리 OBS 분리 창: 공개 결과만 표시하고 조작 줄·사다리 숨김");
        for(const [width,columns] of [[400,1],[600,2],[840,3],[1100,4]]) {
          await call('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false},session);
          await wait(100);
          ok(await readResults(`getComputedStyle(document.querySelector('.cl-obs-results')).gridTemplateColumns.split(' ').length===${columns} && document.documentElement.scrollWidth<=innerWidth`), `사다리 OBS 분리 창: ${width}px에서 ${columns}열, 가로 넘침 없음`);
        }

        ok(await readResults(`[...document.querySelectorAll('.cl-obs-results .cl-pair')].map(n=>n.textContent).join('|')===${JSON.stringify(foldedPairs)}`),"사다리 OBS 분리 창: 본창과 같은 결과");
      }else ok(false,"사다리 OBS 분리 창 찾기");
      await ext.ev(`chrome.tabs.query({}).then(tabs=>Promise.all(tabs.filter(t=>t.url===${JSON.stringify(resultsUrl)}).map(t=>chrome.tabs.remove(t.id)))).then(()=>1)`);
      ok(await lobs.until(`!document.querySelector('.cl-obs-layout .cl-result-side').hidden && !document.querySelector('.cl-side-grip').hidden && document.querySelectorAll('.cl-obs-results .cl-pair').length===48 && Math.abs(document.querySelector('.cl-plot').clientWidth-${originalPlotWidth})<2`), "사다리 OBS: 분리 창을 닫으면 원래 너비·위치에 결과 복귀");
      await call('Emulation.setDeviceMetricsOverride',{...lobsViewport,deviceScaleFactor:1,mobile:false},lobs.s);
      await clickLadder('#clReset');await clickLadder('#clReset');
      await ext.until(`!window.__cheeseChatPollPage.state.ladder.board`);
      // 네 프리셋은 공개 결과와 동시에 내려간 축하 카드에서 같은 정렬을 쓴다.
      await ext.ev(`document.getElementById('clAddCount').value='10';1`);await clickLadder('#clAddMany');
      await ext.ev(`document.querySelectorAll('#clRows [data-ladder-field="name"]').forEach((n,i)=>{n.value='가짜참가'+(i+1);n.dispatchEvent(new Event('input',{bubbles:true}));});1`);
      for(const preset of ['order','teams','winner','penalty']) {
        await clickLadder(`[data-ladder-preset="${preset}"]`);
        const previousPresetId=(await ladderState()).board?.id||0;
        await clickLadder('#clBuild');
        await ext.until(`window.__cheeseChatPollPage.state.ladder?.board?.id>${previousPresetId}`);
        const presetBoardId=(await ladderState()).board.id;
        ok(await ext.until(`window.__cheeseChatPollPage.state.ladder?.board?.id===${presetBoardId} && !document.querySelector('#clStage .cl-result[data-ladder-tone]')`) && await lobs.until(`window.__cheeseChatPollPage.state.ladder?.board?.id===${presetBoardId} && !document.querySelector('.cl-obs-stage .cl-result[data-ladder-tone]')`), `사다리 프리셋 ${preset}: 도착 전 결과 칸에는 강조 배경 없음`);
        ok(await ext.ev(`document.getElementById('clCopyResults').hidden`), `사다리 프리셋 ${preset}: 공개 전에는 '결과 복사'가 없다`);
        await clickLadder('#clAll');
        ok(await ext.until(`document.querySelectorAll('#clResults .cl-pair').length===12 && document.querySelectorAll('.cl-celebration-pair').length===12`,7000) && await lobs.until(`document.querySelectorAll('.cl-obs-results .cl-pair').length===12 && document.querySelectorAll('.cl-celebration-pair').length===12`), `사다리 프리셋 ${preset}: 모두 내려가기 뒤 두 창에 12명 공개`);
        const expected=preset==='order'?Array.from({length:12},(_,i)=>(i+1)+'번'):preset==='teams'?[...Array(6).fill('1팀'),...Array(6).fill('2팀')]:[preset==='winner'?'당첨':'벌칙',...Array(11).fill(preset==='winner'?'미당첨':'통과')];
        const sortedCheck=`(()=>{const a=[...document.querySelectorAll('.cl-results .cl-pair strong')].map(n=>n.textContent),b=[...document.querySelectorAll('.cl-celebration-pair strong')].map(n=>n.textContent);return JSON.stringify(a)===${JSON.stringify(JSON.stringify(expected))} && JSON.stringify(b)===${JSON.stringify(JSON.stringify(expected))};})()`;
        ok(await ext.ev(sortedCheck) && await lobs.ev(sortedCheck), `사다리 프리셋 ${preset}: 공개 결과·축하 카드의 순번/팀/당첨/벌칙 우선 정렬`);
        // 프리셋 결과 복사(공개된 사람만): 순서 = 한 줄에 한 명, 편 = 팀마다 한 줄, 당첨자·벌칙자 = 뽑힌 사람 한 줄.
        if (preset === "order") ok(await ext.ev(`getComputedStyle(document.querySelector('.cl-result-side-head')).flexDirection === 'column'`), "공개된 결과 머리는 위아래로(제목 → 결과 복사)");
        await ext.ev(`document.getElementById('clCopyResults').click(); 1`);
        const copied = await ext.until(`(window.__cheeseChatPollPage.lastCopy || '').includes(${JSON.stringify({ order: "순서 정하기", teams: "편 나누기", winner: "당첨자 뽑기", penalty: "벌칙자 뽑기" }[preset])}) && !document.getElementById('clCopyDone').hidden`) ? (await ext.ev(`window.__cheeseChatPollPage.lastCopy`)).split("\n") : [];
        const copyOk = preset === "order" ? copied.length === 13 && /^1번 가짜참가\d+$/.test(copied[1]) && /^12번 가짜참가\d+$/.test(copied[12])
          : preset === "teams" ? copied.length === 3 && /^1팀: (가짜참가\d+, ){5}가짜참가\d+$/.test(copied[1]) && /^2팀: /.test(copied[2])
            : copied.length === 2 && new RegExp(`^${preset === "winner" ? "당첨" : "벌칙"}: 가짜참가\\d+$`).test(copied[1]);
        ok(copyOk && (await ext.ev(`!document.getElementById('clCopyResults').hidden`)), `사다리 프리셋 ${preset}: '결과 복사'가 정한 결과를 글자로 복사한다(${JSON.stringify(copied)})`);
        const backgroundCheck=`(()=>{
          const mode=${JSON.stringify(preset)};
          const pairs=[...document.querySelectorAll('.cl-results .cl-pair')], cards=[...document.querySelectorAll('.cl-celebration-pair')], cells=[...document.querySelectorAll('.cl-result-group .cl-result')];
          const color=n=>getComputedStyle(n).backgroundColor;
          if(mode==='order')return [...pairs,...cards,...cells].every(n=>!n.dataset.ladderTone);
          if(mode==='teams'){
            const groups=[...document.querySelectorAll('.cl-results > .cl-team')];
            if(groups.length!==2 || color(groups[0])===color(groups[1]))return false;
            return ['1','2'].every(team=>{
              const matching=[...pairs,...cards,...cells].filter(n=>n.dataset.ladderTeam===team);
              return matching.length===18 && new Set(matching.map(color)).size===1 && matching.every(n=>color(n)!=='rgba(0, 0, 0, 0)');
            });
          }
          const matching=[...pairs,...cards,...cells].filter(n=>n.dataset.ladderTone===mode),rest=pairs.filter(n=>!n.dataset.ladderTone);
          return matching.length===3 && rest.length===11 && new Set(matching.map(color)).size===1 && color(matching[0])!==color(rest[0]);
        })()`;
        ok(await ext.ev(backgroundCheck) && await lobs.ev(backgroundCheck), `사다리 프리셋 ${preset}: 공개 결과·축하 카드·사다리 칸의 팀/당첨/벌칙 배경 일치`);
        if(preset==='teams'){
          const teamsCheck=`(()=>{const a=[...document.querySelectorAll('.cl-results > .cl-team')],b=[...document.querySelectorAll('.cl-celebration-list > .cl-team')];return [a,b].every(groups=>groups.length===2&&groups.map(n=>n.querySelector('.cl-team-title').textContent).join('|')==='1팀|2팀'&&groups.every(n=>{const names=[...n.querySelectorAll('b')].map(n=>Number(n.textContent.replace('가짜참가','')));return names.length===6&&names.every((v,i)=>!i||names[i-1]<v);}));})()`;
          ok(await ext.ev(teamsCheck)&&await lobs.ev(teamsCheck),'사다리 편 나누기: 팀별 상자·머리글과 참가자 입력 순서 유지');
        }
        if(preset==='penalty'){
          await call('Page.bringToFront',{},ext.s);
          await ext.ev(`window.scrollTo(0,0);document.querySelector('.cl-celebration-card').scrollTop=0;1`);
          const cardPoint=await ext.ev(`(()=>{const n=document.querySelector('.cl-celebration-card'),r=n.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+Math.min(r.height/2,180),page:scrollY};})()`);
          await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:cardPoint.x,y:cardPoint.y,deltaX:0,deltaY:200},ext.s);await wait(150);
          ok(await ext.ev(`document.querySelector('.cl-celebration-card').scrollTop>0 && scrollY===${cardPoint.page}`),'사다리 축하 카드: 카드 안에서만 스크롤');
          await ext.ev(`const c=document.querySelector('.cl-celebration-card');c.scrollTop=c.scrollHeight;1`);
          await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:cardPoint.x,y:cardPoint.y,deltaX:0,deltaY:500},ext.s);await wait(150);
          ok(await ext.ev(`scrollY===${cardPoint.page}`),'사다리 축하 카드: 맨 아래에서 휠을 움직여도 뒤쪽 창은 그대로');
          const cardBounds=`(()=>{const c=document.querySelector('.cl-celebration-card'),a=c.getBoundingClientRect(),b=c.parentElement.getBoundingClientRect();return a.top>=b.top && a.bottom<=b.bottom && a.left>=b.left && a.right<=b.right && getComputedStyle(c).overscrollBehaviorY==='contain';})()`;
          ok(await ext.ev(cardBounds)&&await lobs.ev(cardBounds),'사다리 축하 카드: 리모컨·OBS 영역 안에 스크롤과 카드 경계 유지');
        }
      }
      await clickLadder('#clReset');await clickLadder('#clReset');await ext.until(`!window.__cheeseChatPollPage.state.ladder.board`);
      await call("Emulation.setDeviceMetricsOverride", { width: 520, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
      ok(await ext.ev(`(() => { const a = document.getElementById('clGame').getBoundingClientRect(), b = document.getElementById('clInputs').getBoundingClientRect(); return b.top >= a.bottom && document.documentElement.scrollWidth <= innerWidth; })()`), "사다리: 좁은 창은 세로 배치, 페이지 가로 넘침 없음");
      // 헤드리스에서는 크기 흉내를 해제해도 520px로 남아, 다음 시험의 580px 폼이 넘쳤다. 시험 전 뷰포트를 명시해 복원한다.
      await call("Emulation.setDeviceMetricsOverride", { ...ladderViewport, deviceScaleFactor: 1, mobile: false }, ext.s);
      await ext.until(`innerWidth === ${ladderViewport.width}`);
      await ext.ev(`window.scrollTo(0, 0); 1`);
      await call("Target.closeTarget", { targetId: lobs.targetId });
      await clickLadder('[data-kind-tab="poll"]');
      await ext.ev(`window.scrollTo(0, 0); 1`);
      ok(await ext.until(`document.getElementById('clGame').hidden && document.getElementById('clInputs').hidden && !document.getElementById('cpForm').hidden`), "사다리: 투표 탭으로 돌아가면 기존 만들기 화면");
      ok(await ext.ev(`!document.getElementById('cpOpenObs').hidden`), '사다리에서 돌아오면 다른 탭의 공통 OBS 창 열기 단추 유지');
    }

    // 만들기 화면은 만들기만 가운데(머리줄 결과 가리기·보기 설정·OBS 결과 창은 숨김).
    const createLayout = await ext.ev(`(() => { const f = document.getElementById('cpForm').getBoundingClientRect(); const right = document.querySelector('.cp-columns > .cp-col:last-child'); return { create: document.getElementById('cpControl').classList.contains('is-create'), right: getComputedStyle(right).display, hide: getComputedStyle(document.querySelector('.cp-header-hide')).display, center: Math.abs((f.left + f.right) / 2 - innerWidth / 2) <= 12, w: Math.round(f.width) }; })()`);
    ok(createLayout.create && createLayout.right === "none" && createLayout.hide === "none" && createLayout.center && createLayout.w <= 580, `만들기 화면은 만들기만 가운데(결과 가리기·보기 설정·OBS 결과 창 숨김): ${JSON.stringify(createLayout)}`);
    const helpBold = await ext.ev(`[...document.querySelectorAll('#cpModeHelp strong')].map((x) => x.textContent)`);
    ok(helpBold.includes("'!투표 1'"), `투표 방식 안내의 핵심어는 굵게(${JSON.stringify(helpBold)})`);

    // 단계식 만들기: 첫 질문 하나만 크게, Enter·'다음'으로 넘어가며 답은 요약 줄로 쌓인다(새 질문이 위).
    const wiz0 = await ext.ev(`(() => { const box = document.querySelector('[data-wizard="poll"]'); const shown = [...box.querySelectorAll(':scope > .cp-step')].filter((n) => !n.hidden); return { step: box.dataset.current, shown: shown.length, q: box.querySelector('.cp-step.is-current .cp-step-q').textContent, focusable: !!box.querySelector('.cp-step.is-current #cpTitle') }; })()`);
    ok(wiz0.step === "title" && wiz0.shown === 1 && wiz0.q === "어떤 걸 물어볼까요?" && wiz0.focusable, `만들기는 첫 질문 하나만(${JSON.stringify(wiz0)})`);
    await ext.ev(`(() => { const t = document.getElementById('cpTitle'); t.value = '가짜 단계 투표'; t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return 1; })()`);
    ok(await ext.until(`(() => { const box = document.querySelector('[data-wizard="poll"]'); const sum = box.querySelector('[data-step="title"] .cp-step-sum'); const how = box.querySelector('[data-step="how"]'); return box.dataset.current === 'how' && !sum.hidden && sum.querySelector('.cp-step-sum-value').textContent === '가짜 단계 투표' && how.getBoundingClientRect().top < sum.getBoundingClientRect().top; })()`), "Enter 로 다음 질문, 답한 질문은 아래 요약 줄(새 질문이 위)");
    await ext.ev(`(() => { const c = document.getElementById('cpCommand'); c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return 1; })()`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'options'`), "투표 방법(명령어 + 번호)에서 Enter 로 항목 질문");
    await ext.ev(`document.querySelector('[data-step="options"] .cp-step-next').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'options' && /두 개 이상/.test(document.querySelector('[data-step="options"] .cp-step-error').textContent)`), `항목이 모자라면 넘어가지 않고 그 자리에서 알려 준다: ${await ext.ev(`JSON.stringify({ step: document.querySelector('[data-wizard="poll"]').dataset.current, err: document.querySelector('[data-step="options"] .cp-step-error').textContent, labels: [...document.querySelectorAll('[data-option-label]')].map((i) => i.value) })`)}`);
    await ext.ev(`(() => { const [a, b] = document.querySelectorAll('[data-option-label]'); a.value = '가짜 하나'; a.dispatchEvent(new Event('input', { bubbles: true })); b.value = '가짜 둘'; b.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-step="options"] .cp-step-next').click(); return 1; })()`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'time' && document.querySelector('[data-step="options"] .cp-step-sum-value').textContent === '가짜 하나, 가짜 둘'`), "항목을 채우면 시간 질문(항목은 요약 줄로)");
    // 위쪽 '이전 질문'·'처음으로'(첫 질문에서는 숨김, 지난 설정이 없으면 '처음으로'만)
    const nav0 = await ext.ev(`(() => { const nav = document.querySelector('[data-wizard="poll"] .cp-wizard-nav'); const r = nav.getBoundingClientRect(); const cur = document.querySelector('[data-wizard="poll"] .cp-step.is-current').getBoundingClientRect(); return { shown: !nav.hidden && r.height > 0, above: r.bottom <= cur.top + 1, home: nav.querySelector('[data-wizard-home]').textContent.trim(), prev: nav.querySelector('[data-wizard-prev]').textContent.trim() }; })()`);
    ok(nav0.shown && nav0.above && nav0.home === "처음으로" && nav0.prev === "이전 질문", `첫 질문이 아니면 맨 위에 '이전 질문'·'처음으로'(${JSON.stringify(nav0)})`);
    await ext.ev(`document.querySelector('[data-wizard="poll"] [data-wizard-prev]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'options'`), "'이전 질문'은 바로 앞 질문으로");
    await ext.ev(`document.querySelector('[data-wizard="poll"] [data-wizard-home]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'title' && document.activeElement?.id === 'cpTitle' && document.querySelector('[data-wizard="poll"] .cp-wizard-nav').hidden`), "'처음으로'는 첫 질문으로(첫 질문에서는 이동 줄을 숨김)");
    // 만들던 입력은 브라우저를 닫기 전까지만(chrome.storage.session), localStorage 에는 두지 않는다.
    const draftStore = await ext.ev(`(async () => ({ session: (await chrome.storage.session.get('cheeseChatPollDraft')).cheeseChatPollDraft?.title, local: localStorage.getItem('cheeseChatPollDraft') }))()`);
    ok(draftStore.session === "가짜 단계 투표" && draftStore.local === null, `만들던 입력은 브라우저 세션 저장소에만(${JSON.stringify(draftStore)})`);
    await ext.ev(`document.querySelector('[data-step="title"] .cp-step-next').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'time'`), "고친 뒤 '다음'은 가장 멀리 간 질문으로 돌아간다");
    // '직접' 시간 조절판(재생목록 시작 시간 조절판과 같은 모양)
    await ext.ev(`document.querySelector('[data-duration="custom"]').click(); 1`);
    // '항목 추가'는 'OBS 창 열기'와 같은 단추 모양으로 항목 목록 폭 가득, 항목 지우기는 마우스를 올리면 붉게.
    const addBtn = await ext.ev(`(() => { const b = document.getElementById('cpAddOption'); const o = document.getElementById('cpOpenObs'); const cs = getComputedStyle(b), os = getComputedStyle(o); return { cls: b.classList.contains('cp-button'), w: Math.round(b.getBoundingClientRect().width), list: Math.round(document.getElementById('cpOptions').getBoundingClientRect().width), radius: cs.borderTopLeftRadius === os.borderTopLeftRadius, svg: !!b.querySelector('svg') }; })()`);
    ok(addBtn.cls && addBtn.radius && addBtn.svg && Math.abs(addBtn.w - addBtn.list) <= 1, `'항목 추가'는 'OBS 창 열기'와 같은 단추, 항목 폭 가득(${JSON.stringify(addBtn)})`);
    ok(/\.cp-option-remove:hover:not\(:disabled\) \{[^}]*popup-alert-text/.test(read("src/chatPollPage.css")), "항목 지우기에 마우스를 올리면 '창 닫기'처럼 붉게");
    const clock0 = await ext.ev(`({ shown: !document.getElementById('cpCustomDuration').hidden, cols: document.querySelectorAll('#cpCustomDuration .cp-clock-col').length, min: document.querySelector('[data-clock-part="60"]').textContent, sec: document.querySelector('[data-clock-part="1"]').textContent, input: !!document.getElementById('cpCustomSeconds') })`);
    ok(clock0.shown && clock0.cols === 2 && clock0.min === "2" && clock0.sec === "00" && !clock0.input, `'직접'을 고르면 숫자 칸 대신 분·초 조절판(${JSON.stringify(clock0)})`);
    const roll0 = await ext.ev(`(() => { const c = document.getElementById('cpCustomDuration'); const r = c.getBoundingClientRect(); const step = c.closest('.cp-step-body').getBoundingClientRect(); return { spans: c.querySelectorAll('[data-clock-part] .cp-clock-roll').length, guide: [...c.querySelectorAll('.cp-clock-guide li')].map((li) => li.textContent), noHelp: !c.querySelector('[data-clock-part][data-help]'), center: Math.abs((r.left + r.right) / 2 - (step.left + step.right) / 2) <= 2, big: parseFloat(getComputedStyle(c.querySelector('output')).fontSize) >= 28 }; })()`);
    ok(roll0.spans === 3 && roll0.guide.join("|") === "숫자를 눌러 분·초 바로 적기|마우스 휠로 올리고 내리기" && roll0.noHelp && roll0.center && roll0.big, `'직접'을 고르면 조절판이 가운데에 크게, 분·초 숫자를 굴려 보이고 안내는 말풍선 대신 옆 글로(${JSON.stringify(roll0)})`);
    ok(await ext.until(`!document.querySelector('#cpCustomDuration .cp-clock-roll') && document.querySelector('[data-clock-part="60"]').textContent === '2'`, 3000), "굴리기가 끝나면 숫자만 남는다");
    ok(await ext.ev(`document.querySelector('[data-wizard="poll"]').dataset.current === 'time'`), "'직접'은 고른 뒤 바로 넘어가지 않는다(시간을 정한다)");
    const btnBox = await ext.ev(`(() => { const b = document.querySelector('[data-clock-unit="60"] [data-clock-step="1"]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x: btnBox.x, y: btnBox.y, button: "left", clickCount: 1 }, ext.s);
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: btnBox.x, y: btnBox.y, button: "left", clickCount: 1 }, ext.s);
    ok(await ext.until(`document.querySelector('[data-clock-part="60"]').textContent === '3'`), "분 ▲ 를 누르면 1분 오른다");
    await ext.ev(`(() => { const b = document.querySelector('[data-clock-unit="5"] [data-clock-step="1"]'); b.focus(); b.click(); return 1; })()`);
    ok(await ext.until(`document.querySelector('[data-clock-part="1"]').textContent === '05'`), "키보드로 누른 초 ▲ 는 5초 오른다");
    await ext.ev(`document.querySelector('[data-clock-unit="60"]').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); 1`);
    ok(await ext.until(`document.querySelector('[data-clock-part="60"]').textContent === '4'`), "분 열 위 휠로 올린다");
    // 숫자를 누르면 그 자리에서 바로 적는다.
    const typeInto = async (part, text, key) => {
      await ext.ev(`document.querySelector('[data-clock-part="${part}"]').click(); 1`);
      await ext.until(`document.activeElement?.classList.contains('cp-clock-input')`);
      await call("Input.insertText", { text }, ext.s).catch(() => {});
      await ext.ev(`(() => { const i = document.activeElement; i.value = ${JSON.stringify(text)}; i.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true, cancelable: true })); return 1; })()`);
    };
    await typeInto("60", "7", "Enter");
    await typeInto("1", "37", "Enter");
    ok(await ext.until(`document.querySelector('[data-clock-part="60"]').textContent === '7' && document.querySelector('[data-clock-part="1"]').textContent === '37'`), "분·초 숫자를 눌러 바로 적는다(초는 5초 단위로 맞추지 않음)");
    await typeInto("60", "9", "Escape");
    ok(await ext.until(`document.querySelector('[data-clock-part="60"]').textContent === '7' && !document.querySelector('.cp-clock-input')`), "Esc 는 적던 것을 버린다");
    await ext.ev(`document.querySelector('[data-clock-reset]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-clock-part="60"]').textContent === '2' && document.querySelector('[data-clock-part="1"]').textContent === '00'`), "초기화는 2분으로");
    await ext.ev(`document.querySelector('[data-clock-unit="60"]').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); document.querySelector('[data-clock-unit="60"]').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); 1`);
    await ext.ev(`(() => { const b = document.querySelector('[data-clock-unit="5"] [data-clock-step="1"]'); b.focus(); b.click(); return 1; })()`);
    await ext.ev(`document.querySelector('[data-step="time"] .cp-step-next').click(); 1`);
    const fin = await ext.ev(`(() => { const box = document.querySelector('[data-wizard="poll"]'); const node = box.querySelector('[data-step="finish"]'); return { step: box.dataset.current, buttons: [...node.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.textContent), fold: !!node.querySelector('[data-fold], .cp-fold-summary') }; })()`);
    ok(fin.step === "finish" && fin.buttons.join("|") === "투표 시작|옵션 더 정하기" && !fin.fold, `마지막 질문은 '투표 시작'과 '옵션 더 정하기' 버튼만(${JSON.stringify(fin)})`);
    await ext.ev(`document.querySelector('[data-wizard="poll"] [data-wizard-more]').click(); 1`);
    const anonQ = await ext.ev(`(() => { const box = document.querySelector('[data-wizard="poll"]'); const cur = box.querySelector('.cp-step.is-current'); return { step: box.dataset.current, q: cur.querySelector('.cp-step-q').textContent, choices: [...cur.querySelectorAll('[data-anon]')].map((b) => b.querySelector('b').textContent) }; })()`);
    ok(anonQ.step === "anon" && anonQ.q === "누가 어디에 투표했는지 남길까요?" && anonQ.choices.join() === "공개 투표,익명 투표", `옵션 첫 질문: 공개·익명 투표(${JSON.stringify(anonQ)})`);
    await ext.ev(`document.querySelector('[data-step="anon"] [data-anon="off"]').click(); 1`);
    await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'match'`);
    const more0 = await ext.ev(`(() => { const box = document.querySelector('[data-wizard="poll"]'); const cur = box.querySelector('.cp-step.is-current'); return { step: box.dataset.current, q: cur.querySelector('.cp-step-q').textContent, choices: [...cur.querySelectorAll('.cp-choices button')].map((b) => b.querySelector('b').textContent), shownBodies: [...box.querySelectorAll('.cp-step-body')].filter((b) => !b.hidden).length }; })()`);
    ok(more0.step === "match" && more0.choices.join() === "정확히 일치,포함되면" && more0.shownBodies === 1, `'옵션 더 정하기': 옵션을 한꺼번에 펼치지 않고 질문 하나씩, 선택 버튼으로(${JSON.stringify(more0)})`);
    await ext.ev(`document.querySelector('[data-step="match"] [data-match="contains"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'hide' && document.querySelector('[data-step="match"] .cp-step-sum-value').textContent === '포함되면'`), "고르면 바로 다음 옵션 질문(고른 것은 요약 줄로)");
    await ext.ev(`document.querySelector('[data-step="hide"] .cp-step-next').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'obsLayout'`) && (await ext.ev(`!document.querySelector('[data-step="card"]')`)), "여러 개 고르는 질문(결과 가리기)은 '다음'으로 → OBS 그래프 질문(채팅창 카드 질문은 없앰)");
    ok(await ext.ev(`document.querySelector('[data-step="hide"] .cp-step-q').textContent === '투표하는 동안 결과를 어디에서 숨길까요?' && document.querySelector('[data-step="hide"] .cp-step-sum-value').textContent === '숨기지 않기'`), "결과 가리기 질문은 '숨길까요'(고르기와 헷갈리지 않게), 안 고르면 '숨기지 않기'");
    // OBS 그래프 모양: 고르거나 마우스를 올리면 예시 그래프가 채워지는 움직임으로 보이고, 고른 뒤 바로 넘어가지 않는다.
    const layoutBefore = await ext.ev(`window.__cheeseChatPollPage.state.obsLayout`);
    const lp0 = await ext.ev(`(() => { const p = document.querySelector('[data-layout-preview]'); const r = p.getBoundingClientRect(); return { q: document.querySelector('[data-step="obsLayout"] .cp-step-q').textContent, layout: p.dataset.layoutPreview, play: p.classList.contains('is-play'), w: Math.round(r.width), h: Math.round(r.height), bars: getComputedStyle(p.querySelector('.cp-lp-bars')).display, anim: getComputedStyle(p.querySelector('.cp-lp-row i b')).animationName, color: getComputedStyle(p.querySelector('.cp-lp-row i b')).backgroundColor }; })()`);
    ok(lp0.q === "OBS 결과 창에 어떤 그래프로 보여 줄까요?" && lp0.layout === layoutBefore && lp0.play && lp0.w > 200 && lp0.h > 100 && (layoutBefore !== "bars" || (lp0.bars === "grid" && lp0.anim === "cp-lp-grow" && lp0.color !== "rgba(0, 0, 0, 0)")), `OBS 그래프 질문은 고른 모양의 예시 그래프를 채워지는 움직임으로 보인다(${JSON.stringify(lp0)})`);
    await ext.ev(`document.querySelector('[data-step="obsLayout"] [data-obs-layout="pie"]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); 1`);
    const lp1 = await ext.ev(`(() => { const p = document.querySelector('[data-layout-preview]'); return { layout: p.dataset.layoutPreview, pie: getComputedStyle(p.querySelector('.cp-lp-pie')).display, bars: getComputedStyle(p.querySelector('.cp-lp-bars')).display, arcs: p.querySelectorAll('.cp-lp-pie .cp-lp-arc').length, anim: getComputedStyle(p.querySelector('.cp-lp-arc')).animationName, legend: p.querySelectorAll('.cp-lp-pie .cp-lp-legend li').length }; })()`);
    const pieBox = await ext.ev(`(() => { const svg = document.querySelector('.cp-lp-pie svg'); const [x, y, w, h] = svg.getAttribute('viewBox').split(' ').map(Number); const c = svg.querySelector('.cp-lp-arc'); const r = Number(c.getAttribute('r')) + parseFloat(getComputedStyle(c).strokeWidth) / 2; return { fits: x <= 18 - r && y <= 18 - r && x + w >= 18 + r && y + h >= 18 + r, bg: getComputedStyle(document.querySelector('.cp-lp-card')).backgroundColor, text: getComputedStyle(document.querySelector('.cp-lp-card')).color, pageText: getComputedStyle(document.body).color }; })()`);
    ok(pieBox.fits && pieBox.text === pieBox.pageText, `도넛은 그림 상자 안에 다 들어가고(잘리지 않음), 예시 카드 글자색은 리모컨 테마를 따른다(${JSON.stringify(pieBox)})`);
    ok(lp1.layout === "pie" && lp1.pie === "grid" && lp1.bars === "none" && lp1.arcs === 3 && lp1.anim === "cp-lp-arc" && lp1.legend === 3, `'파이'에 마우스를 올리면 도넛 예시를 그린다(${JSON.stringify(lp1)})`);
    await ext.ev(`document.querySelector('[data-layout-choices]').dispatchEvent(new MouseEvent('mouseleave')); 1`);
    ok(await ext.ev(`document.querySelector('[data-layout-preview]').dataset.layoutPreview === ${JSON.stringify(layoutBefore)}`), "마우스가 떠나면 고른 모양으로 돌아간다");
    const otherLayout = layoutBefore === "strip" ? "bars" : "strip";
    await ext.ev(`document.querySelector('[data-step="obsLayout"] [data-obs-layout="${otherLayout}"]').click(); 1`);
    await wait(500);
    ok(await ext.ev(`document.querySelector('[data-wizard="poll"]').dataset.current === 'obsLayout' && window.__cheeseChatPollPage.state.obsLayout === '${otherLayout}' && document.querySelector('[data-layout-preview]').dataset.layoutPreview === '${otherLayout}'`), "그래프 모양은 골라도 바로 넘어가지 않는다(예시를 보고 '다음')");
    await ext.ev(`document.querySelector('[data-step="obsLayout"] [data-obs-layout="${layoutBefore}"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.obsLayout === ${JSON.stringify(layoutBefore)}`);
    await ext.ev(`document.querySelector('[data-step="obsLayout"] .cp-step-next').click(); 1`);
    const vq = await ext.ev(`(() => { const box = document.querySelector('[data-wizard="poll"]'); const cur = box.querySelector('.cp-step.is-current'); return { step: box.dataset.current, q: cur.querySelector('.cp-step-q').textContent, choices: [...cur.querySelectorAll('[data-obs-voters]')].map((b) => b.querySelector('b').textContent) }; })()`);
    ok(vq.step === "obsVoters" && vq.q === "OBS 결과 창에 누가 투표했는지도 보일까요?" && vq.choices.join() === "숨기기,최근 6명,모두", `OBS 그래프 다음은 항목별 투표자 질문(${JSON.stringify(vq)})`);
    // 투표자 질문 안 미리보기, '모두'를 고르면 '참여자가 많을 때' 질문(미리보기)이 이어진다.
    const pw = (expr) => ext.ev(`(() => { const box = document.querySelector('[data-wizard="poll"]'); ${expr} })()`);
    const votersBefore = await ext.ev(`window.__cheeseChatPollPage.state.obsVoters`);
    const pv0 = await pw(`const p = box.querySelector('[data-step="obsVoters"] [data-step-opv]'); const s = p.querySelector('.opv-screen'); return { v: p.dataset.value, screen: s?.className || '', anim: s ? [...s.querySelectorAll('*')].some((n) => getComputedStyle(n).animationName !== 'none') : false };`);
    const pvOther = votersBefore === "all" ? "recent" : "all";
    const pv1 = await pw(`const b = box.querySelector('[data-step="obsVoters"] [data-obs-voters="${pvOther}"]'); b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); const p = box.querySelector('[data-step="obsVoters"] [data-step-opv]'); const shown = p.dataset.value; b.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); return { shown, back: p.dataset.value };`);
    ok(pv0.v === votersBefore && pv0.screen.includes(`is-obsVoters-${votersBefore}`) && (votersBefore === "off" || pv0.anim) && pv1.shown === pvOther && pv1.back === votersBefore, `투표자 질문: 지금 값 미리보기, 다른 답에 올리면 그 미리보기(${JSON.stringify({ pv0, pv1 })})`);
    ok(await pw(`return box.querySelector('[data-step="obsList"]').hidden === ${votersBefore !== "all"};`), "투표자가 '모두'가 아니면 '참여자가 많을 때' 질문은 숨어 있다");
    await ext.ev(`document.querySelector('[data-step="obsVoters"] [data-obs-voters="all"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'obsList'`), "투표자 '모두'를 고르면 '참여자가 많을 때' 질문");
    const pl0 = await pw(`const p = box.querySelector('[data-step="obsList"] [data-step-opv]'); const s = p.querySelector('.opv-screen'); return { q: box.querySelector('[data-step="obsList"] .cp-step-q').textContent, v: p.dataset.value, anim: s ? [...s.querySelectorAll('*')].some((n) => getComputedStyle(n).animationName !== 'none') : false };`);
    ok(pl0.v === (await ext.ev(`window.__cheeseChatPollPage.state.obsListMode`)) && pl0.anim && /투표자가 많아지면/.test(pl0.q), `투표 '참여자가 많을 때' 질문 미리보기(${JSON.stringify(pl0)})`);
    await pw(`box.querySelector('[data-step="obsList"] [data-obs-list][aria-pressed="true"]').click(); return 1;`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'obsBg' && document.querySelector('[data-wizard="poll"] [data-step="obsList"] .cp-step-sum-value').textContent.length > 0 && !document.querySelector('[data-step="obsSize"], [data-obs-size]')`), "고르면 바로 다음(OBS 배경 — 창 크기 질문은 없다), 요약 줄로 남는다");
    if (votersBefore !== "all") {
      await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsVoters: '${votersBefore}' }).then(() => 1)`);
      await ext.until(`window.__cheeseChatPollPage.state.obsVoters === '${votersBefore}'`);
    }
    await ext.ev(`document.querySelector('[data-wizard="poll"] [data-step="obsBg"] .cp-step-skip').click(); 1`);
    const more1 = await ext.ev(`(() => { const box = document.querySelector('[data-wizard="poll"]'); return { step: box.dataset.current, sums: [...box.querySelectorAll('.cp-step-sum')].filter((b) => !b.hidden && !b.closest('.cp-step').hidden).map((b) => b.querySelector('.cp-step-sum-label').textContent), more: box.querySelector('[data-wizard-more]').hidden }; })()`);
    ok(more1.step === "finish" && ["익명", "일치 방식", "결과 가리기", "OBS 모양", "OBS 투표자", "OBS 배경"].every((k) => more1.sums.includes(k)) && more1.more, `'나머지는 그대로 두기'는 마지막 질문으로(남은 옵션은 요약 줄로 고칠 수 있고, '옵션 더 정하기'는 숨김): ${JSON.stringify(more1)}`);
    await ext.ev(`document.querySelector('[data-step="match"] [data-step-goto]').click(); document.querySelector('[data-step="match"] [data-match="exact"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'finish' && document.querySelector('[data-step="match"] .cp-step-sum-value').textContent === '정확히 일치'`), "요약 줄로 옵션을 고치면 마지막 질문으로 돌아온다");

    // 조작 창 높이: 항목을 늘려 '투표 시작' 단추가 창 밖으로 밀리면 창을 늘린다(팝업 창일 때만, 늘리기만).
    {
      const controlUrl0 = `chrome-extension://${extId}/chatPoll.html?tab=${tabId}`;
      const winId = await ext.ev(`chrome.windows.create({ url: ${JSON.stringify(controlUrl0)}, type: 'popup', width: 920, height: 520, top: 40, left: 40 }).then((w) => w.id)`);
      let popupTarget = null;
      for (let i = 0; i < 50 && !popupTarget; i++) {
        const { targetInfos } = await call("Target.getTargets");
        popupTarget = targetInfos.find((t) => t.type === "page" && t.url === controlUrl0 && t.targetId !== ext.targetId);
        if (!popupTarget) await wait(100);
      }
      const { sessionId: ps } = await call("Target.attachToTarget", { targetId: popupTarget.targetId, flatten: true });
      const pev = async (expression) => (await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, ps)).result.value;
      for (let i = 0; i < 80 && !(await pev(`!!document.getElementById('cpForm') && !document.getElementById('cpForm').hidden`)); i++) await wait(100);
      // 헤드리스는 새 창을 --window-size 높이로 만든다. 낮춘 뒤(필요한 높이는 그대로라 다시 늘지 않는다) 항목을 늘린다.
      await pev(`chrome.windows.getCurrent().then((w) => chrome.windows.update(w.id, { height: 520 })).then(() => 1)`);
      await wait(400);
      const before = await pev(`chrome.windows.getCurrent().then((w) => ({ h: w.height, inner: innerHeight }))`);
      // 항목 질문까지 가서 항목을 늘린다(지금 질문의 '다음' 단추가 창 밖으로 밀리면 창을 늘린다).
      await pev(`(() => { document.querySelector('[data-step="title"] .cp-step-next').click(); document.querySelector('[data-step="how"] .cp-step-next').click(); return 1; })()`);
      await wait(200);
      await pev(`(() => { for (let i = 0; i < 6; i++) document.getElementById('cpAddOption').click(); return 1; })()`);
      let after = null;
      for (let i = 0; i < 30; i++) {
        await wait(150);
        after = await pev(`chrome.windows.getCurrent().then((w) => ({ h: w.height, inner: innerHeight, startBottom: Math.round(document.querySelector('.cp-step.is-current .cp-step-next').getBoundingClientRect().bottom), scroll: scrollY, options: document.querySelectorAll('[data-option-label]').length }))`);
        if (after.h > before.h + 20 && after.startBottom <= after.inner) break;
      }
      ok(after.h > before.h + 20 && after.startBottom <= after.inner, `항목을 늘리면 조작 창이 늘어 지금 질문의 '다음'이 보인다(${JSON.stringify({ before, after })})`);
      // 사람이 줄인 창은 다시 늘리지 않는다(필요한 높이가 그대로면).
      await pev(`chrome.windows.getCurrent().then((w) => chrome.windows.update(w.id, { height: 500 })).then(() => 1)`);
      await wait(600);
      await pev(`document.getElementById('cpTitle').dispatchEvent(new Event('input', { bubbles: true })); 1`);
      await wait(600);
      ok((await pev(`chrome.windows.getCurrent().then((w) => w.height)`)) <= 510, "필요한 높이가 그대로면 사람이 줄인 창을 되돌리지 않는다");
      // 리모컨 창 크기·자리 기억: 바꾼 크기를 적어 두고(다음에 열 때 background.js 가 이 값으로 연다).
      await pev(`chrome.windows.getCurrent().then((w) => chrome.windows.update(w.id, { width: 980, height: 640, left: 60, top: 50 })).then(() => 1)`);
      let savedBounds = null;
      for (let i = 0; i < 40; i++) {
        await wait(150);
        savedBounds = await ext.ev(`chrome.storage.local.get('cheeseChatPollControlBounds').then((d) => d.cheeseChatPollControlBounds || null)`);
        if (savedBounds?.width === 980 && savedBounds?.height === 640) break;
      }
      ok(savedBounds?.width === 980 && savedBounds?.height === 640 && Number.isFinite(savedBounds.left) && Number.isFinite(savedBounds.top), `리모컨 창 크기·자리를 기억한다(${JSON.stringify(savedBounds)})`);
      await ext.ev(`chrome.storage.local.remove('cheeseChatPollControlBounds').then(() => 1)`);
      await ext.ev(`chrome.windows.remove(${winId}).then(() => 1)`);
      await wait(1200);
      // 위 창이 항목 초안을 바꿨으니 원래대로 돌린다.
      await call("Page.reload", {}, ext.s);
      await ext.until(`!!window.__cheeseChatPollPage && !document.getElementById('cpForm').hidden`);
      await ext.ev(`(() => { while (document.querySelectorAll('[data-option-label]').length > 2) { const rm = document.querySelector('[data-remove-option]:not(:disabled)'); if (!rm) break; rm.click(); } return document.querySelectorAll('[data-option-label]').length; })()`);
    }

    // 방식을 '항목마다 명령어' → '명령어+번호' → 다시 '항목마다 명령어'로 바꿔도 적어 둔 명령어가 남는다.
    await ext.ev(`(() => {
      document.querySelector('[data-mode="keyword"]').click();
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      const kws = document.querySelectorAll('[data-option-keyword]');
      set(kws[0], '!가짜하나'); set(kws[1], '!가짜둘');
      document.querySelector('[data-mode="number"]').click();
      set(document.getElementById('cpTitle'), '방식 바꾸기 시험');
      document.querySelector('[data-mode="keyword"]').click();
      return 1;
    })()`);
    ok(await ext.until(`[...document.querySelectorAll('[data-option-keyword]')].map((i) => i.value).join() === '!가짜하나,!가짜둘'`), "방식을 바꿨다 돌아와도 항목마다 적은 명령어가 남는다");
    await ext.ev(`document.querySelector('[data-mode="number"]').click(); 1`);

    // 만들기 중에는 OBS 줄(OBS 창 열기·내용 크기)을 숨기고, 시작한 뒤에 보인다.
    ok(await ext.ev(`document.getElementById('cpControl').classList.contains('is-create') && getComputedStyle(document.getElementById('cpObsRow')).display === 'none'`), "투표 만들기 중에는 OBS 줄을 숨긴다");
    // 만들기 → 시작
    await ext.ev(`(() => {
      const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.getElementById('cpTitle'), '가짜 저녁 메뉴');
      const labels = document.querySelectorAll('[data-option-label]');
      set(labels[0], '치킨'); set(labels[1], '피자');
      document.getElementById('cpAddOption').click();
      set(document.querySelectorAll('[data-option-label]')[2], '떡볶이');
      document.querySelector('[data-match="contains"]').click();
      document.querySelector('[data-match="exact"]').click();
      const obsOnStart = document.getElementById('cpOpenObsOnStart');
      obsOnStart.checked = true;
      obsOnStart.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('cpStart').click();
      return 1;
    })()`);
    ok(await ext.until(`!document.getElementById('cpResult').hidden && document.getElementById('cpResultTitle').textContent === '가짜 저녁 메뉴' && /^4:0[0-5]$/.test(document.getElementById('cpTime').textContent)`), "시작하면 진행 화면('직접' 4분 5초로 시작)");
    ok(await ext.ev(`!document.getElementById('cpControl').classList.contains('is-create') && getComputedStyle(document.getElementById('cpObsRow')).display !== 'none' && getComputedStyle(document.getElementById('cpOpenObs')).display !== 'none'`), "투표를 시작하면 OBS 줄이 보인다");
    ok(await ext.ev(`[...document.querySelectorAll('#cpRunningActions [data-extend]')].map((b) => b.textContent + '=' + b.dataset.extend).join(',')`) === "+10초=10,+30초=30,+1분=60", "연장 버튼은 +10초 · +30초 · +1분");
    await ext.ev(`document.querySelector('[data-extend="10"]').click(); 1`);
    await wait(300);
    await ext.ev(`document.querySelector('[data-extend="60"]').click(); 1`);
    ok(await ext.until(`/^5:(0[0-9]|1[0-5])$/.test(document.getElementById('cpTime').textContent)`), "+10초와 +1분을 누르면 70초 늘어난다");
    await wait(500);
    ok(await live.ev(`!document.querySelector('.cheese-chat-poll-card')`), "치지직 채팅창 위에는 진행 카드를 띄우지 않는다(리모컨·OBS 창에서 본다)");
    ok(await ext.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').includes('chatPoll.html?tab=${tabId}&view=obs')))`, 5000), "'투표 시작할 때 OBS 결과 창도 열기'를 켜면 시작과 함께 OBS 창이 열린다");
    ok(await ext.ev(`localStorage.getItem('cheeseChatPollObsOnStart') === 'true'`), "그 선택을 기억한다(브라우저를 다시 열어도)");
    ok(await ext.ev(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').endsWith('chatPoll.html?tab=${tabId}&view=obs&kind=poll')))`), "투표 시작으로 연 OBS 창은 투표용(&kind=poll)");
    await wait(1500);
    const obsWin = await ext.ev(`chrome.tabs.query({}).then(async (tabs) => { const t = tabs.find((x) => (x.url || '').includes('chatPoll.html?tab=${tabId}&view=obs')); if (!t) return null; const w = await chrome.windows.get(t.windowId); return { type: w.type, height: w.height }; })`);
    ok(obsWin && obsWin.type === "popup" && Math.abs(obsWin.height - 380) > 4, `OBS 창은 처음 결과를 그릴 때 높이를 내용에 맞춘다(${JSON.stringify(obsWin)})`);
    // 넓으면 두 열(왼쪽: 투표·항목별 투표자 / 오른쪽: 보기 설정·OBS), 좁으면 한 줄로 쌓는다.
    await call("Emulation.setDeviceMetricsOverride", { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(200);
    const wide = await ext.ev(`(() => { const r = (sel) => document.querySelector(sel).getBoundingClientRect(); const res = r('#cpResult'), vs = r('.cp-columns > .cp-col:last-child'); return { side: vs.left > res.right - 1, sameTop: Math.abs(vs.top - res.top) < 2 }; })()`);
    ok(wide.side && wide.sameTop, `넓은 창: 투표 | OBS 결과 창(${JSON.stringify(wide)})`);
    // 투표한 사람이 없는 항목은 무작위 메뉴에서 고를 수 없다(아직 표 없음 → 모두 못 고름).
    ok(await ext.ev(`[...document.querySelectorAll('#cpSpotOption .cp-select-item:not([data-value="-1"])')].every((i) => i.getAttribute('aria-disabled') === 'true')`), "표가 없는 항목은 무작위 메뉴에서 비활성");
    // 더 넓으면 세 열: 결과 | 항목별 투표자 | 보기 설정·OBS.
    await call("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(200);
    const three = await ext.ev(`(() => { const r = (sel) => document.querySelector(sel).getBoundingClientRect(); const res = r('#cpResult'), vot = r('#cpVotersSection'), vs = r('.cp-columns > .cp-col:last-child'); return { voters: vot.left > res.right - 1 && Math.abs(vot.top - res.top) < 2, settings: vs.left > vot.right - 1 && Math.abs(vs.top - res.top) < 2, w: [res.width, vot.width, vs.width].map(Math.round) }; })()`);
    ok(three.voters && three.settings && three.w.every((w) => w > 300), `더 넓은 창: 결과 | 항목별 투표자 | OBS 결과 창(${JSON.stringify(three)})`);
    await call("Emulation.setDeviceMetricsOverride", { width: 480, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(200);
    const narrow = await ext.ev(`(() => { const top = (sel) => document.querySelector(sel).getBoundingClientRect().top; return [top('#cpResult'), top('.cp-columns > .cp-col:last-child')]; })()`);
    ok(narrow[0] < narrow[1], `좁은 창: 한 줄로 쌓인다(${narrow.map(Math.round).join(" < ")})`);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);

    // 소켓 채팅을 흉내 낸다: 페이지가 소켓 글자를 JSON.parse 하는 순간을 commentBlock.js 가 본다.
    const sock = (items) => live.ev(`(() => { JSON.parse(${JSON.stringify(JSON.stringify({ cmd: 93101, bdy: items }))}); return 1; })()`);
    const msg = (uid, text, nick, transparent = false) => ({
      uid, msg: text, msgTypeCode: 1, msgTime: Date.now(),
      profile: JSON.stringify({ nickname: nick, userRoleCode: "common_user", viewerBadges: [{ badge: { imageUrl: "https://ssl.pstatic.net/static/nng/glive/fake/badge.png" } }], streamingProperty: { nicknameColor: { colorCode: transparent ? "SS001" : "CC000" } } }),
    });
    // 가짜 배지는 실제 주소가 없어 404 뒤 지워졌다(main에서도 재현). 리모컨에도 OBS와 같은 그림 응답을 둔다.
    const PNG_1PX = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    await call("Fetch.enable", { patterns: [{ urlPattern: "https://ssl.pstatic.net/static/nng/glive/fake/*" }] }, ext.s);
    listeners.push((m) => {
      if (m.sessionId !== ext.s || m.method !== "Fetch.requestPaused") return;
      void call("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "image/png" }], body: PNG_1PX }, ext.s).catch(() => {});
    });
    await sock([msg("u1", "!투표 1", "가짜하나"), msg("u2", "! 투표 2", "가짜둘"), msg("u3", "안녕", "가짜셋"), msg("t1", "!투표 2", "숨은이름", true)]);
    await sock([msg("u1", "!투표 3", "가짜하나"), { uid: "x", msg: "후원", msgTypeCode: 10, profile: "{}" }]);
    ok(await ext.until(`document.getElementById('cpTotal').textContent.startsWith('참여 3명')`), "소켓 채팅으로 표를 센다(참여 3명)");
    await ext.until(`[...document.querySelectorAll('.cp-bar')].map((b) => b.querySelector('.cp-bar-num').textContent).join('|') === '0표 · 0%|2표 · 66.7%|1표 · 33.3%'`);
    const bars = await ext.ev(`[...document.querySelectorAll('.cp-bar')].map((b) => b.querySelector('.cp-bar-num').textContent)`);
    ok(bars.join("|") === "0표 0%|2표 66.7%|1표 33.3%", `마지막 표로 바꾼다(${bars.join(" | ")})`);
    ok(await ext.ev(`[...document.querySelectorAll('.cp-voter-group')].every((d) => !d.open)`), "항목별 투표자는 기본으로 접혀 있다");
    await ext.ev(`document.getElementById('cpVotersToggleAll').click(); 1`);
    ok(await ext.until(`[...document.querySelectorAll('.cp-voter-group')].every((d) => d.open) && document.getElementById('cpVotersToggleAll').textContent === '모두 접기'`), "모두 펼치기");
    await ext.ev(`document.getElementById('cpVotersToggleAll').click(); 1`);
    ok(await ext.until(`[...document.querySelectorAll('.cp-voter-group')].every((d) => !d.open) && document.getElementById('cpVotersToggleAll').textContent === '모두 펼치기'`), "모두 접기");
    await ext.ev(`[...document.querySelectorAll('.cp-voter-group summary')].forEach((s) => s.click()); 1`);
    await wait(100);
    const voters = await ext.ev(`document.getElementById('cpVoters').textContent`);
    ok(/가짜하나/.test(voters) && /숨은이름/.test(voters) && !/투명/.test(voters), "펼치면: 투명 닉네임도 실제 닉네임(투명 표시 없음)");
    ok(await ext.ev(`!/투명/.test(document.getElementById('cpVoters').textContent) && !document.querySelector('#cpVoters .is-transparent, #cpVoters .cp-tnick-tag, #cpVoters [title*="숨긴"]')`), "투명 닉네임인지 알 수 있는 표시(글자·모양·말풍선)가 없다");
    ok(await ext.ev(`!!document.querySelector('.cp-voter-group li img.cp-badge[src*="badge.png"]')`), "닉네임 앞에 배지");
    // 접기: 다시 그려도(표가 들어와도) 접힌 채로 남는다.
    await ext.ev(`document.querySelector('.cp-voter-group[data-index="1"] summary').click(); 1`);
    await sock([msg("u5", "!투표 1", "가짜다섯")]);
    await ext.until(`document.getElementById('cpTotal').textContent.startsWith('참여 4명')`);
    ok(await ext.ev(`!document.querySelector('.cp-voter-group[data-index="1"]').open && document.querySelector('.cp-voter-group[data-index="0"]').open`), "접은 항목은 새 표가 들어와도 접힌 채(예전엔 다시 펼쳐졌다)");
    await ext.ev(`document.querySelector('.cp-voter-group[data-index="1"] summary').click(); 1`); // 접어 둔 '피자'를 다시 펼친다
    await wait(100);
    await sock([msg("u6", "!투표 3", "가짜여섯")]);
    await ext.until(`document.getElementById('cpTotal').textContent.startsWith('참여 5명')`);
    // 채팅이 흘러도 '도구' 버튼이 움직이지 않는다: 위로 밀려 잘린 채팅 줄이 머리줄 높이에 걸쳐도.
    const pos0 = await live.ev(`({ btn: document.querySelector('.cheese-chat-poll-button').style.top })`);
    await live.ev(`(() => { const list = document.querySelector('._list_x'); for (let i = 0; i < 30; i++) { const row = document.createElement('div'); row.style.cssText = 'height:40px'; row.innerHTML = '<button type="button">닉' + i + '</button> 채팅'; list.prepend(row); } list.scrollTop = 0; const first = list.firstElementChild; first.style.marginTop = '-900px'; return 1; })()`);
    await wait(1300);
    const pos1 = await live.ev(`({ btn: document.querySelector('.cheese-chat-poll-button').style.top })`);
    ok(pos0.btn === pos1.btn && !(await live.ev(`!!document.querySelector('.cheese-chat-poll-card')`)), `잘린 채팅 줄이 머리줄 높이에 걸쳐도 버튼이 그대로, 진행 카드는 없다(${JSON.stringify(pos0)} → ${JSON.stringify(pos1)})`);
    // 조작 창 결과 가리기
    await ext.ev(`document.querySelector('[data-hide-target="control"]').click(); 1`);
    ok(await ext.until(`[...document.querySelectorAll('.cp-bar-num')].every((n) => n.textContent === '?명 ?%') && document.getElementById('cpVotersSection').hidden && /참여 \\d+명|참여 [0-9]+명/.test(document.getElementById('cpTotal').textContent)`), "조작 창 결과 가리기: '?명 | ?%', 투표자 숨김, 전체 참여자 수는 보임");
    await ext.ev(`document.querySelector('[data-hide-target="control"]').click(); 1`);
    ok(await ext.until(`!document.getElementById('cpVotersSection').hidden`), "다시 누르면 보인다");

    // OBS 창
    const obs = await attach();
    // 가짜 배지·이모티콘 주소(pstatic)는 실제로 없어 그림이 지워진다(오류 나면 지우는 코드) → 작은 그림으로 대신 응답한다.
    await call("Fetch.enable", { patterns: [{ urlPattern: "https://ssl.pstatic.net/static/nng/glive/fake/*" }] }, obs.s);
    listeners.push((m) => {
      if (m.sessionId !== obs.s || m.method !== "Fetch.requestPaused") return;
      void call("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "image/png" }], body: PNG_1PX }, obs.s).catch(() => {});
    });
    await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs` }, obs.s);
    ok(await obs.until(`document.querySelectorAll('.cp-obs-row').length === 3 && document.querySelector('.cp-obs-title').textContent === '가짜 저녁 메뉴'`), "OBS 창: 막대형");
    ok(await obs.ev(`!/숨은이름|가짜하나/.test(document.body.textContent)`), "OBS 창은 기본으로 투표자 이름을 보이지 않는다");
    // 남은 시간 진행 바: 제목 줄 아래 카드 폭 전체, 시간이 지날수록 차오르고 색 단계는 남은 시간 글자와 같다. 끝은 물결, 그 위를 동물이 달린다.
    const pb0 = await obs.ev(`(() => { const bar = document.querySelector('.cp-obs-progress'); const fill = bar.querySelector('.cp-obs-progress-fill'); const top = document.querySelector('.cp-obs-top'); return { shown: !bar.hidden && bar.getBoundingClientRect().height >= 10, below: bar.previousElementSibling === top, full: Math.abs(bar.getBoundingClientRect().width - document.querySelector('.cp-obs-row').getBoundingClientRect().width) <= 2, tone: fill.dataset.tone, timeTone: document.querySelector('.cp-obs-time').dataset.tone, wave: getComputedStyle(fill, '::after').animationName, runner: bar.querySelector('.cp-obs-runner').dataset.kind, legs: getComputedStyle(bar.querySelector('.cp-run-f')).animationName, frames: bar.querySelectorAll('.cp-run-f').length, color: getComputedStyle(bar.querySelector('.cp-obs-runner svg')).fill, w: parseFloat(fill.style.width) }; })()`);
    ok(pb0.shown && pb0.below && pb0.full && pb0.tone === pb0.timeTone && pb0.wave === "cp-obs-wave-progress" && pb0.runner === "cat" && pb0.legs === "cp-run-frame" && pb0.frames === 4 && pb0.color === "rgb(255, 255, 255)" && pb0.w >= 0 && pb0.w < 50, `OBS 진행 바: 제목 아래 폭 전체, 남은 시간과 같은 색 단계, 물결 끝 위로 실루엣 고양이가 4장을 바꿔 가며 달린다(${JSON.stringify(pb0)})`);
    await obs.ev(`(() => { const s = window.__cheeseChatPollPage.state.snapshot; const real = Date.now; const off = s.startedAt + (s.endsAt - s.startedAt) * 0.9 - real(); Date.now = () => real() + off; window.__realNow = real; return 1; })()`);
    ok(await obs.until(`document.querySelector('.cp-obs-progress-fill').dataset.tone === 'danger' && parseFloat(document.querySelector('.cp-obs-progress-fill').style.width) > 85 && getComputedStyle(document.querySelector('.cp-obs-progress-fill')).getPropertyValue('--run-speed').trim() === '0.055s'`, 4000), "시간이 거의 다 되면 빨강, 더 빨리 달린다");
    await obs.ev(`(() => { Date.now = window.__realNow; return 1; })()`);
    // OBS 조작 줄: 창 맨 아래 52px, 진행 중 투표는 [+30초][투표 마감][새 투표]. 카드는 줄 위에 들어간다.
    const ctl0 = await obs.ev(`(() => { const bar = document.getElementById('cpObsControls'); const r = bar.getBoundingClientRect(); const card = document.getElementById('cpObsCard').getBoundingClientRect(); return { shown: !bar.hidden, h: Math.round(r.height), bottom: Math.round(r.bottom) === innerHeight, fixed: getComputedStyle(bar).position, labels: [...bar.querySelectorAll('[data-obs-ctl]:not([data-obs-ctl="foldBar"])')].map((b) => b.textContent), above: card.bottom <= r.top + 1, danger: (() => { const d = getComputedStyle(bar.querySelector('[data-obs-ctl="stop"]')); return d.borderTopColor === 'rgb(240, 62, 62)' && d.color === 'rgb(255, 135, 135)'; })(), order: [...bar.querySelectorAll('[data-obs-ctl="hide"], [data-obs-menu="voters"]')].map((b) => b.dataset.obsCtl || b.dataset.obsMenu).join() }; })()`);
    ok(ctl0.shown && ctl0.h >= 52 && ctl0.bottom && ctl0.fixed === "fixed" && ctl0.labels.join() === "새 투표,리모컨,읽어 주기,+30초,투표 마감,막대,띠,파이,결과 가리기" && ctl0.danger && ctl0.order === "voters,hide" && ctl0.above, `OBS 조작 줄(진행 중 투표): 새 투표·리모컨이 앞, 투표 마감은 평소에도 붉게, 투표자 다음 결과 가리기(${JSON.stringify(ctl0)})`);
    ok(await obs.ev(`!!document.querySelector('#cpObsControls [data-obs-menu="voters"]') && !document.querySelector('.cp-obs-controls-crop') && !/자르기/.test(document.getElementById('cpObsControls').textContent)`), "투표자 보기 칸이 있고 자르기 안내는 없다");
    // 그래프 모양을 조작 줄에서 바꾼다(리모컨 저장값도 같이).
    const layoutNow = await obs.ev(`window.__cheeseChatPollPage.state.obsLayout`);
    const layoutOther = layoutNow === "pie" ? "bars" : "pie";
    await obs.ev(`document.querySelector('[data-obs-ctl="layout:${layoutOther}"]').click(); 1`);
    ok(await obs.until(`document.body.dataset.obsLayout === '${layoutOther}' && document.querySelector('[data-obs-ctl="layout:${layoutOther}"]').getAttribute('aria-pressed') === 'true'`) && (await ext.until(`window.__cheeseChatPollPage.state.obsLayout === '${layoutOther}'`)), "OBS 조작 줄에서 그래프 모양을 바꾸면 리모컨 값도 바뀐다");
    await obs.ev(`document.querySelector('[data-obs-ctl="layout:${layoutNow}"]').click(); 1`);
    await obs.until(`document.body.dataset.obsLayout === '${layoutNow}'`);
    const endsBefore = await ext.ev(`window.__cheeseChatPollPage.state.snapshot.endsAt`);
    await obs.ev(`document.querySelector('[data-obs-ctl="extend30"]').click(); 1`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.snapshot.endsAt === ${endsBefore} + 30000`), "OBS 조작 줄 '+30초'로 투표를 연장한다");
    await obs.ev(`document.querySelector('[data-obs-menu="runner"]').click(); 1`);
    await obs.until(`!!document.querySelector('[data-obs-ctl="pick:runner:off"]')`);
    await obs.ev(`document.querySelector('[data-obs-ctl="pick:runner:off"]').click(); 1`);
    ok(await obs.until(`document.querySelector('.cp-obs-runner').hidden && !document.querySelector('.cp-obs-progress').hidden`), "'없음'이면 동물 없이 바만");
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsRunner: 'cat' }).then(() => 1)`);
    // OBS 머리: 참여자 수는 제목 바로 옆(예전엔 한 줄 가운데에 떠 있었다).
    const head = await obs.ev(`(() => { const t = document.querySelector('.cp-obs-top .cp-obs-title').getBoundingClientRect(); const c = document.querySelector('.cp-obs-top .cp-obs-count').getBoundingClientRect(); const m = document.querySelector('.cp-obs-top .cp-obs-time').getBoundingClientRect(); return { gap: Math.round(c.left - t.right), timeRight: Math.round(innerWidth - m.right) }; })()`);
    ok(head.gap >= 4 && head.gap <= 16 && head.timeRight < 60, `OBS 막대형: 참여자 수는 제목 옆, 남은 시간은 오른쪽(${JSON.stringify(head)})`);
    await ext.ev(`document.querySelector('[data-obs-voters="recent"]').click(); 1`);
    ok(await obs.until(`/가짜하나/.test(document.body.textContent) && /숨은이름/.test(document.body.textContent) && !/투명 닉네임 1/.test(document.body.textContent)`), "OBS 투표자 최근 6명: 투명 닉네임도 실제 닉네임");
    // 최근 6명 / 모두
    await sock(Array.from({ length: 9 }, (_, i) => msg(`m${i}`, "!투표 1", `가짜많이${i}`)));
    ok(await obs.until(`document.querySelector('.cp-obs-row .cp-obs-voters').querySelectorAll(':scope > span:not(.is-more)').length === 6 && /외 [0-9]+명/.test(document.querySelector('.cp-obs-row .cp-obs-voters').textContent)`), "최근 6명: 6명 + '외 N명'");
    await ext.ev(`document.querySelector('[data-obs-voters="all"]').click(); 1`);
    ok(await obs.until(`document.querySelector('.cp-obs-row .cp-obs-voters').querySelectorAll(':scope > span:not(.is-more)').length >= 10 && !/외 [0-9]+명/.test(document.querySelector('.cp-obs-row .cp-obs-voters').textContent)`), "모두: 그 항목 투표자를 전부");
    ok(await ext.ev(`chrome.storage.local.get('cheeseChatPollObsVoters').then((d) => d.cheeseChatPollObsVoters === 'all')`), "투표자 보기 방식을 기억한다(off|recent|all)");
    // 결과 가리기(OBS): 막대 틀은 남기고 채우지 않으며 수치는 ?, 투표자는 숨긴다.
    await ext.ev(`document.querySelector('[data-hide-target="obs"]').click(); 1`);
    ok(await obs.until(`document.body.dataset.obsHide === '1' && getComputedStyle(document.querySelector('.cp-obs-track')).display !== 'none' && document.querySelector('.cp-obs-fill').style.width === '0%' && [...document.querySelectorAll('.cp-obs-num')].every((n) => n.textContent === '?% · ?명') && getComputedStyle(document.querySelector('.cp-obs-voters')).display === 'none' && /치킨/.test(document.body.textContent)`), "OBS 결과 가리기: 막대 틀은 남기고 채우지 않음, '?% · ?명', 투표자 숨김");
    await ext.ev(`document.querySelector('[data-hide-target="obs"]').click(); 1`);
    // 밝은 카드
    // 배경은 OBS 창 오른쪽 위 단추로 바꾼다(누를 때마다 어두운 → 밝은 → 크로마키). 리모컨에서는 뺐다.
    // 타이머 탭만 미리보기 위에 배경 칩이 있다(미리보기 바탕과 OBS 창이 같은 값).
    ok(await ext.ev(`!document.querySelector('#cpControl [data-obs-bg]:not(.cp-step [data-obs-bg]):not(.ck-bg-chips [data-obs-bg]), [data-obs-controls]')`), "리모컨에는 배경·조작 줄 보이기가 없다(타이머 미리보기 칩 빼고)");
    // 투표·추첨 OBS 창: 위쪽 탭 줄(늘 보임, 브라우저 탭처럼 카드와 이어짐) 오른쪽 끝에 배경·창 닫기 단추가 늘 보인다.
    const tabBar = await obs.ev(`(() => { const bar = document.getElementById('cpObsTabs'); const b = document.getElementById('cpObsBgButton'), x = document.getElementById('cpObsClose'); if (!bar || !b || !x) return null; const tab = bar.querySelector('.cp-obs-tab[aria-selected="true"]'); const card = document.getElementById('cpObsCard'); const tr = tab.getBoundingClientRect(), cr = card.getBoundingClientRect(); return { shown: !bar.hidden && bar.getBoundingClientRect().height > 0, inTools: b.parentElement === x.parentElement && b.parentElement.classList.contains('cp-obs-tab-tools'), pos: getComputedStyle(b).position + ',' + getComputedStyle(x).position, opacity: getComputedStyle(b).opacity + ',' + getComputedStyle(x).opacity, joined: Math.abs(tr.bottom - cr.top) < 1.5, radius: getComputedStyle(tab).borderBottomLeftRadius + '/' + getComputedStyle(tab).borderTopLeftRadius, sameBg: getComputedStyle(tab).backgroundColor === getComputedStyle(card).backgroundColor, help: /배경: 다크 모드/.test(b.dataset.help) && !b.title }; })()`);
    ok(tabBar && tabBar.shown && tabBar.inTools && tabBar.pos === "static,static" && tabBar.opacity === "1,1" && tabBar.joined && tabBar.radius.startsWith("0px/") && tabBar.sameBg && tabBar.help, `OBS 탭 줄: 늘 보이고 고른 탭은 카드와 같은 바탕으로 이어지며(아래 모서리 0), 오른쪽 끝 배경·창 닫기 단추가 늘 보인다(${JSON.stringify(tabBar)})`);
    await obs.ev(`document.getElementById('cpObsBgButton').click(); 1`);
    ok(await obs.until(`document.body.dataset.obsBg === 'light' && getComputedStyle(document.querySelector('.cp-obs-card')).backgroundColor === 'rgb(255, 255, 255)'`) && (await ext.until(`chrome.storage.local.get('cheeseChatPollObsBg').then((d) => d.cheeseChatPollObsBg === 'light')`)), "OBS 배경 단추: 밝은 카드(저장)");
    // 배경 단추 아이콘·색: 밝은 = sun(흰 단추), 크로마키 = wand-sparkles, 그다음 '치지직 따라가기'(치지직 테마대로 밝은·어두운 카드)
    ok(await obs.ev(`(() => { const b = document.getElementById('cpObsBgButton'); return b.dataset.mode === 'light' && b.dataset.icon === 'light' && getComputedStyle(b).backgroundColor === 'rgb(255, 255, 255)'; })()`), "밝은 카드: 해 아이콘·흰 단추");
    await obs.ev(`document.getElementById('cpObsBgButton').click(); 1`);
    ok(await obs.until(`document.body.dataset.obsBg === 'chroma' && document.getElementById('cpObsBgButton').dataset.icon === 'chroma'`), "크로마키: 마법봉 아이콘");
    await obs.ev(`document.getElementById('cpObsBgButton').click(); 1`);
    ok(await obs.until(`(() => { const b = document.getElementById('cpObsBgButton'); const theme = window.__cheeseChatPollPage.state.chzzkTheme; return b.dataset.icon === 'auto' && b.dataset.mode === 'auto-' + theme && document.body.dataset.obsBg === theme && /치지직 따라가기/.test(b.dataset.help); })()`) && (await ext.until(`chrome.storage.local.get('cheeseChatPollObsBg').then((d) => d.cheeseChatPollObsBg === 'auto')`)), "치지직 따라가기: 치지직 테마대로 밝은·어두운 카드(저장 auto)");
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsBg: 'dark' }).then(() => 1)`);
    await obs.until(`document.body.dataset.obsBg === 'dark'`);
    ok(await obs.ev(`!!document.querySelector('.cp-obs-voters img.cp-badge')`), "OBS 투표자에도 배지");
    ok(await obs.until(`/숨은이름/.test(document.body.textContent) && !/투명 닉네임 1/.test(document.body.textContent)`), "OBS 에도 투명 닉네임은 늘 실제 닉네임");
    // 투표 OBS 닉네임은 칩, 누르면 그 사람 채팅 카드(조작 창에도 같은 카드).
    ok(await obs.ev(`(() => { const chip = document.querySelector('.cp-obs-voters > span[data-vid]'); const cs = chip && getComputedStyle(chip); return !!chip && parseFloat(cs.borderTopLeftRadius) > 10 && cs.backgroundColor !== 'rgba(0, 0, 0, 0)'; })()`), "투표 OBS 닉네임은 칩 모양");
    const chipName = await obs.ev(`document.querySelector('.cp-obs-voters > span[data-vid]').textContent`);
    await obs.ev(`document.querySelector('.cp-obs-voters > span[data-vid]').click(); 1`);
    ok(await obs.until(`!!document.querySelector('.cr-obs-pop.is-poll .cp-obs-spot')`) && (await ext.until(`document.querySelectorAll('#cpSpotlight .cp-spot-card').length === 1`)), `OBS 닉네임 칩을 누르면 그 사람 채팅 카드(OBS·조작 창): ${chipName}`);
    // 카드를 눌러도 크게 보기가 없다(채팅은 카드 안에서 스크롤). 닫기 단추는 lucide x·손가락 모양(말풍선 없음).
    await obs.ev(`document.querySelector('.cr-obs-pop.is-poll .cp-obs-spot').click(); 1`);
    await wait(300);
    ok(await obs.ev(`!document.querySelector('.is-focus') && !!document.querySelector('.cr-obs-pop.is-poll .cp-obs-spot .cr-obs-close svg')`) && (await ext.ev(`document.querySelectorAll('#cpSpotlight .cp-spot-card').length === 1`)), "OBS 채팅 카드를 눌러도 크게 보지 않는다(카드 그대로, lucide x 닫기 단추)");
    // 닉네임 옆 읽어 주기 스피커(기본 켬). 누르면 꺼지고 카드는 그대로(카드를 닫거나 다른 동작을 하지 않는다).
    const spotSpk = `document.querySelector('.cr-obs-pop.is-poll .cp-obs-spot .cr-obs-winner-name > [data-obs-tts]')`;
    ok(await obs.ev(`${spotSpk}?.getAttribute('aria-pressed') === 'true' && document.querySelector('#cpObsControls [data-obs-ctl="tts"]')?.getAttribute('aria-pressed') === 'true'`), "투표자 OBS 카드 닉네임 옆 스피커(기본 켬), 조작 줄 '읽어 주기'(기본 켬)");
    // 조작 줄 '읽어 주기'를 끄면 투표 탭 스위치(cards.poll)도 꺼지고, 다시 켜면 돌아온다.
    await obs.ev(`document.querySelector('#cpObsControls [data-obs-ctl="tts"]').click(); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatTts').then((d) => d.cheeseChatTts?.cards?.poll === false)`) && (await obs.until(`document.querySelector('#cpObsControls [data-obs-ctl="tts"]').getAttribute('aria-pressed') === 'false'`)), "OBS 조작 줄 '읽어 주기'로 투표자 채팅 읽기를 끈다(리모컨 스위치와 같은 값)");
    await obs.ev(`document.querySelector('#cpObsControls [data-obs-ctl="tts"]').click(); 1`);
    await ext.until(`chrome.storage.local.get('cheeseChatTts').then((d) => d.cheeseChatTts?.cards?.poll === true)`);
    await obs.ev(`${spotSpk}.click(); 1`);
    ok(await obs.until(`${spotSpk}?.getAttribute('aria-pressed') === 'false'`) && (await obs.ev(`!!document.querySelector('.cr-obs-pop.is-poll .cp-obs-spot')`)), "투표자 카드 스피커를 누르면 꺼지고 카드는 그대로");
    await obs.ev(`${spotSpk}.click(); 1`);
    await obs.until(`${spotSpk}?.getAttribute('aria-pressed') === 'true'`);
    ok(await obs.ev(`(() => { const c = document.querySelector('.cp-obs-spot'); const b = c.querySelector('.cr-obs-close'); return getComputedStyle(c).cursor !== 'zoom-in' && getComputedStyle(b).cursor === 'pointer' && !b.dataset.help; })()`), "카드는 돋보기 모양이 아니고, 닫기 단추는 손가락(말풍선 없음)");
    await obs.ev(`document.querySelector('.cr-obs-pop.is-poll [data-close-spot]').click(); 1`);
    ok(await obs.until(`!document.querySelector('.cr-obs-pop.is-poll')`) && (await ext.until(`!document.querySelector('#cpSpotlight .cp-spot-card')`)), "닫기 단추를 누르면 그 사람 채팅 보기를 닫는다");
    // 채팅 카드는 대화 OBS 카드와 같은 말풍선: 채팅이 없으면 점 세 개, 사람마다 최근 10개까지만 남아도 새 채팅은 바로 보이고
    // (⚠ 예전에는 개수만 보고 다시 그리지 않아 읽어 주기만 했다), 맨 아래를 따라가며, 위로 올려 보면 '최신으로' 단추가 새 채팅을 보인다.
    await obs.ev(`[...document.querySelectorAll('.cp-obs-voters > span[data-vid]')].find((c) => c.textContent.includes('가짜하나')).click(); 1`);
    ok(await obs.until(`(() => { const box = document.querySelector('.cr-obs-pop.is-poll .cp-obs-spot .cr-obs-chats'); if (!box) return false; return box.querySelector('.ct-typing i') ? !box.querySelector('.ct-bubble:not(.ct-typing)') : !!box.querySelector('.ct-msg > .ct-bubble'); })()`), "투표자 카드: 채팅이 없으면 점 세 개, 있으면 대화 OBS 와 같은 말풍선");
    for (let i = 1; i <= 12; i += 1) await sock([msg("u1", `가짜 카드 채팅 ${i}번`, "가짜하나")]);
    // ⚠ 헤드리스에서 채팅 12개를 잇달아 보내면 마지막 것이 8초를 넘겨 그려진 적이 있다(전체 실행 중 부하) → 15초까지 본다.
    ok(await obs.until(`/가짜 카드 채팅 12번/.test(document.querySelector('.cr-obs-pop.is-poll .cr-obs-chats')?.textContent || '')`, 15000) && (await ext.until(`/가짜 카드 채팅 12번/.test(document.querySelector('#cpSpotlight .cr-winner-chats')?.textContent || '')`, 15000)), "10개가 찬 뒤 새 채팅도 OBS·리모컨 카드에 바로 보인다");
    const spotList = `document.querySelector('.cr-obs-pop.is-poll .cr-obs-chats')`;
    ok(await obs.until(`(() => { const l = ${spotList}; return l.scrollHeight > l.clientHeight && l.scrollHeight - l.scrollTop - l.clientHeight < 4 && !!l.querySelector('.ct-msg > .ct-bubble[data-tts-key]'); })()`), "OBS 채팅 카드는 맨 아래(최신)에서 시작하고 말풍선은 대화 카드와 같은 .ct-bubble");
    await obs.ev(`(() => { const l = ${spotList}; l.scrollTop = 0; l.dispatchEvent(new Event('scroll')); return 1; })()`);
    await wait(200);
    await sock([msg("u1", "가짜 올려 본 뒤 채팅", "가짜하나")]);
    ok(await obs.until(`(() => { const l = ${spotList}; const j = l.querySelector('.ct-jump'); return /가짜 올려 본 뒤 채팅/.test(l.textContent) && l.scrollTop < 40 && !!j && !j.hidden && /가짜 올려 본 뒤 채팅/.test(j.textContent); })()`), "위로 올려 보는 동안 새 채팅이 오면 그 자리 그대로, '최신으로' 단추가 새 채팅을 미리 보인다");
    await obs.ev(`${spotList}.querySelector('.ct-jump-btn').click(); 1`);
    ok(await obs.until(`(() => { const l = ${spotList}; return l.scrollHeight - l.scrollTop - l.clientHeight < 4 && l.querySelector('.ct-jump').hidden; })()`), "'최신으로'를 누르면 맨 아래로");
    await obs.ev(`document.querySelector('.cr-obs-pop.is-poll [data-close-spot]').click(); 1`);
    await obs.until(`!document.querySelector('.cr-obs-pop.is-poll')`);
    // 조작 창: 목록 닉네임을 누르면 채팅 카드, 항목마다 무작위.
    await ext.ev(`document.getElementById('cpVotersToggleAll').textContent === '모두 펼치기' && document.getElementById('cpVotersToggleAll').click(); 1`);
    await ext.until(`!!document.querySelector('.cp-voter-group li[data-vid]')`);
    // 접기·펼치기 아이콘은 lucide chevron(브라우저 기본 삼각형 없음), 펼치면 아래로 돈다.
    ok(await ext.ev(`(() => { const s = document.querySelector('.cp-voter-group[open] > summary'); const cs = getComputedStyle(s); const a = getComputedStyle(s, '::after'); return cs.listStyleType === 'none' && /svg/.test(a.maskImage || a.webkitMaskImage || '') && a.transform !== 'none'; })()`), "항목별 투표자 접기·펼치기는 lucide chevron(펼치면 아래로)");
    await ext.ev(`document.querySelector('.cp-voter-group li[data-vid]').click(); 1`);
    ok(await ext.until(`document.querySelectorAll('#cpSpotlight .cp-spot-card').length === 1 && !!document.querySelector('.cp-voter-group li.is-spot') && !document.getElementById('cpSpotClear').hidden`), "조작 창 목록의 닉네임을 눌러도 그 사람 채팅 카드");
    await ext.ev(`document.getElementById('cpSpotRandom').click(); 1`);
    const spotN = await ext.until(`document.querySelectorAll('#cpSpotlight .cp-spot-card').length >= 2`);
    ok(spotN && (await obs.until(`document.querySelectorAll('.cr-obs-pop.is-poll .cp-obs-spot').length >= 2`)), "항목마다 무작위 1명: 표가 있는 항목마다 카드(OBS 에도)");
    // 두 장 이상이면 OBS 창에 '모두 닫기'(추첨 당첨자 카드와 같은 자리).
    ok(await obs.until(`!!document.querySelector('.cr-obs-pop.is-poll .cr-obs-pop-group > .cr-obs-close-all[data-close-all-spots] svg')`), "투표 채팅 카드가 두 장 이상이면 OBS 창에 '모두 닫기'");
    await obs.ev(`document.querySelector('.cr-obs-pop.is-poll [data-close-all-spots]').click(); 1`);
    ok(await obs.until(`!document.querySelector('.cr-obs-pop.is-poll')`) && (await ext.until(`!document.querySelector('#cpSpotlight .cp-spot-card')`)), "OBS '모두 닫기'로 채팅 카드를 모두 닫는다(조작 창에서도)");
    await ext.ev(`document.getElementById('cpSpotClear').click(); 1`);
    ok(await ext.until(`!document.querySelector('#cpSpotlight .cp-spot-card')`) && (await obs.until(`!document.querySelector('.cr-obs-pop.is-poll')`)), "채팅 보기 모두 닫기");
    // 항목 하나에서만 무작위: '1 치킨'에서 두 명.
    // 항목 고르기는 직접 그린 펼침 메뉴(브라우저 기본 select 아님).
    ok(await ext.ev(`!document.querySelector('.cp-spot-tools select') && document.querySelectorAll('#cpSpotOption .cp-select-item').length === 4`), "무작위 항목 고르기는 직접 그린 메뉴(모든 항목 + 항목 셋)");
    await ext.ev(`document.querySelector('#cpSpotOption .cp-select-button').click(); 1`);
    ok(await ext.until(`!document.querySelector('#cpSpotOption .cp-select-list').hidden`), "누르면 펼쳐진다");
    await ext.ev(`document.querySelector('#cpSpotOption .cp-select-item[data-value="0"]').click(); 1`);
    ok(await ext.until(`!document.querySelector('#cpSpotOption .cp-select-list').hidden && document.querySelector('#cpSpotOption .cp-select-label').textContent === '1 치킨'`), "항목을 고르면 메뉴는 열린 채(여러 개 고르기) 단추에 고른 항목");
    await ext.ev(`document.querySelector('#cpSpotOption .cp-select-item[data-value="2"]').click(); 1`);
    ok(await ext.until(`document.querySelector('#cpSpotOption .cp-select-label').textContent === '항목 2개: 1·3' && document.querySelectorAll('#cpSpotOption .cp-select-item[aria-selected="true"]').length === 2`), "항목 둘을 고르면 '항목 2개: 1·3'");
    await ext.ev(`document.querySelector('#cpSpotOption .cp-select-item[data-value="2"]').click(); document.querySelector('#cpSpotOption .cp-select-button').click(); 1`);
    ok(await ext.until(`document.querySelector('#cpSpotOption .cp-select-list').hidden && document.querySelector('#cpSpotOption .cp-select-label').textContent === '1 치킨'`), "한 번 더 누르면 빼고, 단추를 누르면 닫힌다");
    await ext.ev(`(() => { const n = document.getElementById('cpSpotCount'); n.value = '2'; document.getElementById('cpSpotRandom').click(); return 1; })()`);
    ok(await ext.until(`(() => { const cards = [...document.querySelectorAll('#cpSpotlight .cp-spot-card')]; return cards.length === 2 && cards.every((c) => c.querySelector('.cp-spot-option b')?.textContent === '1' && c.querySelector('.cp-spot-option span')?.textContent === '치킨'); })()`), "항목 하나(1 치킨)만 골라 무작위 두 명");
    const chipInfo = await ext.ev(`(() => { const chip = document.querySelector('#cpSpotlight .cp-spot-option'); const cs = getComputedStyle(chip); const name = chip.closest('.cr-winner-head').querySelector('.cr-winner-name').getBoundingClientRect(); const r = chip.getBoundingClientRect(); return { display: cs.display, align: cs.alignItems, radius: parseFloat(cs.borderTopLeftRadius), dy: Math.round((r.top + r.height / 2) - (name.top + name.height / 2)), h: Math.round(r.height) }; })()`);
    ok(/^(inline-)?flex$/.test(chipInfo.display) && chipInfo.align === "center" && chipInfo.radius > 10 && Math.abs(chipInfo.dy) <= 2, `채팅 카드의 항목은 가운데 정렬된 둥근 칩(닉네임과 같은 줄 가운데): ${JSON.stringify(chipInfo)}`);
    ok(await obs.until(`document.querySelectorAll('.cr-obs-pop.is-poll .cp-obs-spot .cr-obs-close.is-small').length === 2`), "OBS 여러 장 카드에도 카드마다 닫기 단추");
    await obs.ev(`document.querySelector('.cr-obs-pop.is-poll .cp-obs-spot [data-close-spot]').click(); 1`);
    ok(await obs.until(`document.querySelectorAll('.cr-obs-pop.is-poll .cp-obs-spot').length === 1`) && (await ext.until(`document.querySelectorAll('#cpSpotlight .cp-spot-card').length === 1`)), "카드의 닫기 단추로 그 카드만 닫는다");
    // 한 장뿐이면 창 너비 가득이 아니라 알맞은 폭으로 가운데(⚠ 예전에는 창 너비 가득).
    const oneGeom = await obs.ev(`(() => { const c = document.querySelector('.cr-obs-pop.is-poll .cp-obs-spot').getBoundingClientRect(); return { w: Math.round(c.width), cx: Math.round(c.left + c.width / 2 - innerWidth / 2), ww: innerWidth }; })()`);
    ok(oneGeom.w <= 720 && oneGeom.w < oneGeom.ww - 40 && Math.abs(oneGeom.cx) <= 2, `채팅 카드가 한 장이면 알맞은 폭으로 가운데: ${JSON.stringify(oneGeom)}`);
    await obs.ev(`document.querySelector('.cr-obs-pop.is-poll [data-close-spot]').click(); 1`);
    ok(await obs.until(`!document.querySelector('.cr-obs-pop.is-poll')`) && (await ext.until(`!document.querySelector('#cpSpotlight .cp-spot-card')`)), "닫기 단추로 닫는다");
    // 채팅 카드가 한 장뿐이면 카드 바깥을 눌러도 닫힌다.
    await obs.ev(`document.querySelector('.cp-obs-voters > span[data-vid]').click(); 1`);
    await obs.until(`!!document.querySelector('.cr-obs-pop.is-poll .cp-obs-spot')`);
    ok(await obs.ev(`getComputedStyle(document.querySelector('.cr-obs-pop.is-poll')).cursor === 'pointer'`), "한 장일 때 바깥은 손가락 모양(누르면 닫힘)");
    await obs.ev(`document.querySelector('.cr-obs-pop.is-poll').click(); 1`);
    ok(await obs.until(`!document.querySelector('.cr-obs-pop.is-poll')`) && (await ext.until(`!document.querySelector('#cpSpotlight .cp-spot-card')`)), "채팅 카드가 한 장이면 바깥을 눌러 닫는다");
    ok(!/\.cr-obs-chats p::before/.test(read("src/chatPollPage.css")), "말풍선 꼬리 없음(둥근 모서리만)");
    // 내용이 창보다 크면 창 크기는 그대로 두고 배율을 줄여 한 화면에 담고, 창이 넉넉해지면 고른 크기로 돌아간다.
    await call("Emulation.setDeviceMetricsOverride", { width: 700, height: 240, deviceScaleFactor: 1, mobile: false }, obs.s);
    const shrunk = await obs.until(`(() => { const z = parseFloat(document.getElementById('cpObs').style.zoom); const r = document.getElementById('cpObsCard').getBoundingClientRect(); return z < 1 && z >= 0.3 && r.bottom <= innerHeight + 1; })()`, 4000);
    const shrunkInfo = await obs.ev(`({ zoom: document.getElementById('cpObs').style.zoom, fit: document.getElementById('cpObs').dataset.fit, bottom: Math.round(document.getElementById('cpObsCard').getBoundingClientRect().bottom), h: innerHeight })`);
    ok(shrunk, `내용이 넘치면 배율을 줄여 창 안에 담는다: ${JSON.stringify(shrunkInfo)}`);
    await call("Emulation.clearDeviceMetricsOverride", {}, obs.s);
    ok(await obs.until(`document.getElementById('cpObs').style.zoom === '1' && !document.getElementById('cpObs').dataset.fit`, 4000), "창이 넉넉해지면 고른 크기(100%)로 돌아간다");
    await ext.ev(`document.getElementById('cpSpotClear').click(); document.querySelector('#cpSpotOption .cp-select-button').click(); document.querySelector('#cpSpotOption .cp-select-item[data-value="-1"]').click(); document.getElementById('cpSpotCount').value = '1'; 1`);
    await ext.until(`!document.querySelector('#cpSpotlight .cp-spot-card')`);
    ok(!/×/.test(read("src/chatPollPage.js") + read("chatPoll.html")) && (await ext.ev(`document.querySelector('.cp-voter-group li') ? true : true`)), "닫기·지우기 단추에 '×' 글자 대신 lucide x");
    const obsColors = await obs.ev(`[...document.querySelectorAll('.cp-obs-row')].map((r) => r.style.getPropertyValue('--poll-color'))`);
    ok(new Set(obsColors).size === 3, `막대 색이 항목마다 다르다(${obsColors.join(",")})`);
    // 막대: 칠 말(!투표 1)은 항목 색 테두리 칩으로 이름과 나눈다.
    const cmdChip = await obs.ev(`(() => { const c = document.querySelector('.cp-obs-row .cp-obs-name .cp-obs-cmd'); const cs = getComputedStyle(c); return { text: c.textContent, label: c.nextElementSibling.textContent, border: cs.borderTopWidth, radius: parseFloat(cs.borderTopLeftRadius) }; })()`);
    ok(cmdChip.text === "!투표 1" && cmdChip.label === "치킨" && cmdChip.border === "2px" && cmdChip.radius > 10, `막대: 칠 말은 테두리 칩, 이름은 따로(${JSON.stringify(cmdChip)})`);
    ok(await obs.ev(`document.querySelector('.cp-obs-how .cr-obs-cmd')?.textContent === '!투표' && document.querySelector('.cp-obs-how').textContent === '채팅에 !투표 번호'`), "투표 OBS: '채팅에 [!투표] 번호'의 명령어도 강조 칩");
    // 숫자 굴리기: 수치의 숫자 자리마다 0~9 띠(글자는 그대로), 표가 바뀌면 그 자리 띠가 옮겨 간다.
    const roll = await obs.ev(`(() => { const num = document.querySelector('.cp-obs-row .cp-obs-num'); const d = num.querySelector('.cp-roll'); return { text: num.textContent, digits: num.querySelectorAll('.cp-roll').length, strip: d && getComputedStyle(d, '::before').content.includes('9'), fill: d && getComputedStyle(d).webkitTextFillColor, count: document.querySelector('.cp-obs-top .cp-obs-count .cp-roll') ? true : false }; })()`);
    ok(/^\d+% · \d+표$/.test(roll.text) && roll.digits >= 3 && roll.strip && roll.fill === "rgba(0, 0, 0, 0)" && roll.count, `OBS 숫자는 자리마다 굴리는 띠(글자는 그대로): ${JSON.stringify(roll)}`);
    await ext.ev(`document.querySelector('[data-obs-voters="off"]').click(); 1`);
    // 결과 가리기면 띠도 똑같이 나누고 비율을 숨긴다(아래 띠 시험 뒤에 확인).
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsBg: 'chroma' }).then(() => { document.querySelector('[data-obs-layout="strip"]').click(); return 1; })`);
    ok(await obs.until(`document.body.dataset.obsBg === 'chroma' && getComputedStyle(document.body).backgroundColor === 'rgb(0, 177, 64)' && document.querySelectorAll('.cp-obs-seg:not(.is-empty)').length === 3`), "조작 창에서 고른 크로마키·띠를 OBS 창이 바로 따른다");
    const strip = await obs.ev(`({ labels: [...document.querySelectorAll('.cp-obs-seg-label')].map((n) => n.textContent), cmds: [...document.querySelectorAll('.cp-obs-cmd-cell')].map((n) => n.textContent), nums: [...document.querySelectorAll('.cp-obs-strip-details .cp-obs-num')].map((n) => n.textContent), detailCmds: [...document.querySelectorAll('.cp-obs-strip-details .cp-obs-cmd')].map((n) => n.textContent), cmdAbove: document.querySelector('.cp-obs-cmds').getBoundingClientRect().bottom <= document.querySelector('.cp-obs-strip').getBoundingClientRect().top + 1, detailsBelow: document.querySelector('.cp-obs-strip-details').getBoundingClientRect().top >= document.querySelector('.cp-obs-strip').getBoundingClientRect().bottom, colors: [...document.querySelectorAll('.cp-obs-seg')].map((n) => getComputedStyle(n).backgroundColor), wave: getComputedStyle(document.querySelector('.cp-obs-seg:not(.is-last)'), '::after').animationName })`);
    ok(strip.labels.join(",") === "치킨,피자,떡볶이" && strip.cmds.join(",") === "!투표 1,!투표 2,!투표 3" && strip.cmdAbove, `띠: 칸 안에 항목 이름, 칸 위에 칠 말(${strip.labels.join(",")} / ${strip.cmds.join(",")})`);
    ok(strip.detailsBelow && strip.nums.length === 3 && strip.nums.every((p) => /^\d+% · \d+표$/.test(p)) && strip.detailCmds.join(",") === "!투표 1,!투표 2,!투표 3", `띠 아래 항목마다 투표율·표 수(${strip.nums.join(" / ")})`);
    await ext.ev(`document.querySelector('[data-obs-voters="recent"]').click(); 1`);
    ok(await obs.until(`document.querySelectorAll('.cp-obs-strip-details .cp-obs-voters:not([hidden]) > span[data-vid]').length >= 3`), "띠 아래에 항목별 투표자 명단(항목별 투표자 설정을 따름)");
    // 띠 칸에 실제 마우스를 올리면 파이와 같은 범례 말풍선(기본 title 말풍선 없음).
    const segAt = await obs.ev(`(() => { const r = document.querySelector('.cp-obs-seg:not(.is-empty)').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: segAt.x, y: segAt.y }, obs.s);
    await wait(150);
    const segTip = await obs.ev(`(() => { const t = document.querySelector('.cp-obs-pie-tip'); return t && !t.hidden ? t.textContent : null; })()`);
    ok(segTip && /!투표 1/.test(segTip) && /치킨/.test(segTip) && (await obs.ev(`!document.querySelector('.cp-obs-seg[title]')`)), `띠 칸에 마우스를 올리면 범례 말풍선: ${segTip}`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2 }, obs.s);
    // 좁은 창(300px)에서도 글자가 카드 밖으로 나가지 않는다(⚠ 범례 수치가 카드 밖으로 나갔다).
    await call("Emulation.setDeviceMetricsOverride", { width: 300, height: 700, deviceScaleFactor: 1, mobile: false }, obs.s);
    await wait(500);
    const stripNarrow = await obs.ev(`(() => { const card = document.getElementById('cpObsCard').getBoundingClientRect(); const over = [...document.querySelectorAll('#cpObsCard .cp-obs-num, #cpObsCard .cp-obs-legend-item, #cpObsCard .cp-obs-strip, #cpObsCard .cp-obs-time')].filter((n) => n.getClientRects().length && n.getBoundingClientRect().right > card.right + 1).map((n) => n.className); return { over, w: Math.round(card.width) }; })()`);
    ok(!stripNarrow.over.length, `띠: 좁은 창에서도 카드 안(${JSON.stringify(stripNarrow)})`);
    await call("Emulation.clearDeviceMetricsOverride", {}, obs.s);
    await wait(300);
    // 물결: 칸 끝 8px 는 비우고 다음 칸이 ::before 로 채운다(튀어나온 곳·들어간 곳이 같은 곡선).
    ok(await obs.ev(`(() => { const segs = [...document.querySelectorAll('.cp-obs-seg:not(.is-empty)')]; return /linear-gradient/.test(getComputedStyle(segs[0]).backgroundImage) && Math.abs(parseFloat(getComputedStyle(segs[1], '::before').width) - 8) < 0.1 /* 자동 축소 배율 반올림(7.99px) */ && getComputedStyle(segs[0], '::before').content === 'none' && segs[0].classList.contains('is-first'); })()`), "띠 물결: 앞 칸 끝은 비우고 다음 칸이 채워 들어간 곳도 같은 곡선");
    ok(await obs.ev(`(() => { const items = [...document.querySelectorAll('.cp-obs-strip-details .cp-obs-legend-item')]; const cs = getComputedStyle(items[0]); return cs.borderLeftWidth === cs.borderTopWidth && cs.borderTopWidth === cs.borderRightWidth && parseFloat(cs.borderTopWidth) > 0 && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && items.every((i) => i.querySelector('.cp-obs-legend-bar > i')); })()`), "띠 아래 항목은 항목 색 테두리(왼쪽 띠 아님)·바탕 상자·얇은 막대로 나뉜다");
    await ext.ev(`document.querySelector('[data-obs-voters="off"]').click(); 1`);
    ok(strip.wave === "cp-obs-wave", "칸 경계는 움직이는 물결");
    await ext.ev(`document.querySelector('[data-hide-target="obs"]').click(); 1`);
    ok(await obs.until(`(() => { const b = [...document.querySelectorAll('.cp-obs-seg')].map((n) => n.style.flexBasis); return b.every((x) => x === b[0]) && [...document.querySelectorAll('.cp-obs-strip-details .cp-obs-num')].every((n) => n.textContent === '?% · ?표'); })()`), "결과 가리기면 띠도 똑같이 나누고 비율은 '?%'");
    // 파이(도넛): 조각은 비율대로, 가운데 참여자 수, 옆 범례. 가리면 같은 크기 회색.
    await ext.ev(`document.querySelector('[data-obs-layout="pie"]').click(); 1`);
    ok(await obs.until(`document.querySelectorAll('.cp-obs-pie-slice.is-hidden-result').length === 3 && [...document.querySelectorAll('.cp-obs-pie-slice')].every((c) => c.style.strokeDasharray === document.querySelector('.cp-obs-pie-slice').style.strokeDasharray) && document.querySelector('.cp-obs-pie-num').textContent === '?'`), "파이: 결과 가리기면 같은 크기 회색 조각, 가운데 '?'");
    await ext.ev(`document.querySelector('[data-hide-target="obs"]').click(); 1`);
    ok(await obs.until(`!document.querySelector('.cp-obs-pie-slice.is-hidden-result')`), "결과를 보이면 조각에 항목 색");
    await wait(900);
    const pie = await obs.ev(`(() => { const slices = [...document.querySelectorAll('.cp-obs-pie-slice')].map((c) => parseFloat(c.style.strokeDasharray)); const body = document.querySelector('.cp-obs-pie-body'); const chart = document.querySelector('.cp-obs-pie').getBoundingClientRect(); const legend = document.querySelector('.cp-obs-legend').getBoundingClientRect(); return { slices, total: document.querySelector('.cp-obs-pie-total').textContent, count: window.__cheeseChatPollPage.state.snapshot.total + '명', legend: [...document.querySelectorAll('.cp-obs-legend .cp-obs-cmd')].map((n) => n.textContent), side: legend.left >= chart.right - 1, many: body.classList.contains('is-many') }; })()`);
    ok(pie.slices.length === 3 && pie.slices[0] > pie.slices[1] && pie.slices[0] > 60 && pie.total === pie.count && pie.legend.join(",") === "!투표 1,!투표 2,!투표 3" && pie.side && !pie.many, `파이: 조각은 비율대로, 가운데 참여자 수, 범례는 옆(${JSON.stringify(pie)})`);
    const pieCenter = await obs.ev(`(() => { const n = getComputedStyle(document.querySelector('.cp-obs-pie-num')); const unit = getComputedStyle(document.querySelector('.cp-obs-pie-total small')); const label = getComputedStyle(document.querySelector('.cp-obs-pie-center > span')); return { num: parseFloat(n.fontSize), unit: parseFloat(unit.fontSize), label: parseFloat(label.fontSize), weight: n.fontWeight, color: n.color }; })()`);
    ok(pieCenter.num >= 28 && pieCenter.num > pieCenter.unit && pieCenter.label >= 13 && pieCenter.weight === "900" && pieCenter.color === "rgb(255, 212, 59)", `파이 가운데: 참여자 수는 크고 노랗게, '명'·'참여'도 읽을 만한 크기(${JSON.stringify(pieCenter)})`);
    // 조각에 마우스를 올리면 그 항목 범례 말풍선(마우스 옆).
    // 실제 마우스(신뢰된 입력)로 1번 조각 위(3시 방향 고리)에 올린다. ⚠ 가운데 글자 상자가 도넛을 덮어 말풍선이 안 나왔다.
    const ring = await obs.ev(`(() => { const r = document.querySelector('.cp-obs-pie svg').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2 + r.width * 0.38), y: Math.round(r.top + r.height / 2) }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: ring.x, y: ring.y }, obs.s);
    await wait(150);
    const pieTip = await obs.ev(`(() => { const t = document.querySelector('.cp-obs-pie-tip'); return t && !t.hidden ? { text: t.textContent, left: parseInt(t.style.left), top: parseInt(t.style.top), hit: document.elementFromPoint(${ring.x}, ${ring.y})?.getAttribute('class') } : { hit: document.elementFromPoint(${ring.x}, ${ring.y})?.getAttribute('class') }; })()`);
    ok(pieTip && /!투표 1/.test(pieTip.text) && /치킨/.test(pieTip.text) && /\d+% · \d+표/.test(pieTip.text) && pieTip.left >= ring.x, `파이 조각에 실제 마우스를 올리면 범례 말풍선: ${JSON.stringify(pieTip)}`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 }, obs.s);
    await wait(150);
    ok(await obs.ev(`document.querySelector('.cp-obs-pie-tip').hidden`), "조각 밖으로 나가면 말풍선을 내린다");
    await ext.ev(`document.querySelector('[data-obs-voters="recent"]').click(); 1`);
    ok(await obs.until(`document.querySelectorAll('.cp-obs-legend .cp-obs-voters:not([hidden]) > span[data-vid]').length >= 3 && document.querySelector('.cp-obs-pie-voters').hidden`), "파이: 최근 6명이면 범례 안에 투표자");
    await ext.ev(`document.querySelector('[data-obs-voters="all"]').click(); 1`);
    ok(await obs.until(`!document.querySelector('.cp-obs-pie-voters').hidden && document.querySelectorAll('.cp-obs-pie-voters .cp-obs-voters > span[data-vid]').length >= 14 && !document.querySelector('.cp-obs-legend .cp-obs-voters:not([hidden])') && document.querySelector('.cp-obs-pie-voters').getBoundingClientRect().top >= document.querySelector('.cp-obs-pie').getBoundingClientRect().bottom`), "파이: 모두면 도넛 아래 항목마다 따로");
    ok(await obs.ev(`(() => { const g = getComputedStyle(document.querySelector('.cp-obs-pie-group:not([hidden])')); return parseFloat(g.borderTopWidth) > 0 && g.borderTopWidth === g.borderLeftWidth && parseFloat(g.paddingTop) >= 6 && parseFloat(getComputedStyle(document.querySelector('.cp-obs-pie-voters')).rowGap) >= 12; })()`), "파이 '모두' 투표자: 항목마다 테두리 상자로 나뉜다(간격 12px)");
    // '모두'면 범례가 낮으니 넓은 OBS 창에서는 도넛을 키우고 범례는 오른쪽(항목이 많아도).
    // 높이 = 700 + 아래 조작 줄 + 위 탭 줄.
    await call("Emulation.setDeviceMetricsOverride", { width: 900, height: 700, deviceScaleFactor: 1, mobile: false }, obs.s);
    await wait(300);
    // 위쪽 탭 줄(늘 보임)도 더한다 — 카드가 쓰는 높이를 예전(700)과 같게.
    const pieBar = await obs.ev(`Math.ceil(document.getElementById('cpObsControls').getBoundingClientRect().height + (document.getElementById('cpObsTabs')?.getBoundingClientRect().height || 0))`);
    await call("Emulation.setDeviceMetricsOverride", { width: 900, height: 700 + pieBar, deviceScaleFactor: 1, mobile: false }, obs.s);
    await wait(300);
    const pieWide = await obs.ev(`(() => { const body = document.querySelector('.cp-obs-pie-body'); const read = () => { const c = document.querySelector('.cp-obs-pie').getBoundingClientRect(); const l = document.querySelector('.cp-obs-legend').getBoundingClientRect(); return { chart: Math.round(c.width), side: l.left >= c.right - 1 }; }; const normal = read(); body.classList.add('is-many'); const many = read(); body.classList.remove('is-many'); return { all: body.classList.contains('is-all'), normal, many }; })()`);
    await call("Emulation.clearDeviceMetricsOverride", {}, obs.s);
    ok(pieWide.all && pieWide.normal.chart > 300 && pieWide.normal.side && pieWide.many.side && pieWide.many.chart > 300, `'모두'+넓은 창: 도넛을 키우고 범례는 오른쪽(항목이 많아도): ${JSON.stringify(pieWide)}`);
    // 좁은 창(300px)에서도 글자가 카드 밖으로 나가지 않는다(⚠ 범례 수치가 카드 밖으로 나갔다).
    await call("Emulation.setDeviceMetricsOverride", { width: 300, height: 700, deviceScaleFactor: 1, mobile: false }, obs.s);
    await wait(500);
    const pieNarrow = await obs.ev(`(() => { const card = document.getElementById('cpObsCard').getBoundingClientRect(); const over = [...document.querySelectorAll('#cpObsCard .cp-obs-num, #cpObsCard .cp-obs-legend-item, #cpObsCard .cp-obs-strip, #cpObsCard .cp-obs-time')].filter((n) => n.getClientRects().length && n.getBoundingClientRect().right > card.right + 1).map((n) => n.className); return { over, w: Math.round(card.width) }; })()`);
    ok(!pieNarrow.over.length, `파이: 좁은 창에서도 카드 안(${JSON.stringify(pieNarrow)})`);
    await call("Emulation.clearDeviceMetricsOverride", {}, obs.s);
    await wait(300);
    await ext.ev(`document.querySelector('[data-obs-voters="off"]').click(); document.querySelector('[data-obs-layout="strip"]').click(); 1`);
    await obs.until(`!!document.querySelector('.cp-obs-strip')`);
    ok(strip.colors.every((c) => { const [r, g, b] = c.match(/\d+/g).map(Number); return !(g > r + 40 && g > b + 40); }), `크로마키에서는 초록 계열 색을 쓰지 않는다(${strip.colors.join(" ")})`);
    ok(await obs.ev(`document.documentElement.scrollWidth <= innerWidth && getComputedStyle(document.documentElement).overflowY === 'hidden'`), "OBS 창에는 스크롤 막대 자리가 없다");

    // 종료
    ok(await ext.ev(`['ok', 'warn', 'danger'].includes(document.getElementById('cpTime').dataset.tone)`), "조작 창 남은 시간에 색 단계");
    // 테마: 기본은 치지직을 따라가고, 버튼으로 라이트 → 다크 → 자동.
    await live.ev(`document.documentElement.classList.add('theme_dark'); 1`);
    ok(await ext.until(`document.documentElement.dataset.theme === 'dark'`, 3000), "치지직을 다크로 바꾸면 표가 없어도 조작 창이 바로 다크(자동)");
    ok(await ext.ev(`(() => { const b = document.getElementById('cpTheme'); return !b.hasAttribute('title') && /치지직 따라가기/.test(b.dataset.tip); })()`), "테마 버튼 말풍선은 직접 그린 것(title 없음)");
    await sock([msg("u7", "!투표 1", "가짜일곱")]);
    await ext.ev(`document.getElementById('cpTheme').click(); 1`);
    ok(await ext.until(`document.documentElement.dataset.theme === 'light' && document.getElementById('cpTheme').dataset.themeMode === 'light'`), "테마 버튼: 라이트로 고정");
    await ext.ev(`document.getElementById('cpTheme').click(); document.getElementById('cpTheme').click(); 1`);
    ok(await ext.until(`document.getElementById('cpTheme').dataset.themeMode === 'auto' && document.documentElement.dataset.theme === 'dark'`), "다시 누르면 다크 → 자동(치지직 따라가기)");
    await live.ev(`document.documentElement.classList.remove('theme_dark'); 1`);

    await ext.ev(`document.getElementById('cpStop').click(); 1`);
    ok(await ext.until(`document.getElementById('cpTime').textContent === '투표 마감' && !document.getElementById('cpEndedActions').hidden`), "지금 종료 → 결과");
    ok(await ext.ev(`(() => { const bars = document.getElementById('cpBars'); const lead = bars.querySelector('.cp-bar.is-lead'); return bars.classList.contains('is-ended') && !!lead && getComputedStyle(lead.querySelector('.cp-bar-label'), '::after').content === 'none' && parseFloat(getComputedStyle(lead).borderTopWidth) > 0; })()`), "조작 창: 끝나면 가장 많이 받은 항목을 테두리로 표시('최다' 칩 없음)");
    ok(/\.cp-button\.is-danger:hover:not\(:disabled\) \{[^}]*background: #e03131[^}]*color: #fff/.test(read("src/chatPollPage.css")), "'지금 종료'·'모집 마감'은 마우스를 올리면 붉은 바탕·흰 글자");
    const totalAtEnd = await ext.ev(`document.getElementById('cpTotal').textContent.split(' · ')[0]`);
    await sock([msg("u9", "!투표 1", "늦은이")]);
    await wait(500);
    ok((await ext.ev(`document.getElementById('cpTotal').textContent.split(' · ')[0]`)) === totalAtEnd, `종료 뒤 채팅은 세지 않는다(${totalAtEnd})`);
    // 룰렛: 마감 뒤 '룰렛 돌리기' → OBS 에 큰 돌림판(표 있는 항목만), 멈추면 결과, 채팅창 카드에 한 줄. 닫으면 원래대로.
    ok(await ext.ev(`!document.getElementById('cpRoulette').hidden && document.getElementById('cpRouletteBox').hidden`), "마감하면 '룰렛 돌리기'");
    // 바늘 튕김은 rAF 로 그리므로 OBS 창을 앞에 둔다(가려진 창은 rAF 가 멈춘다).
    await call("Page.bringToFront", {}, obs.s);
    await ext.ev(`document.getElementById('cpRoulette').click(); 1`);
    ok(await obs.until(`document.querySelector('.cp-obs-card').classList.contains('is-roulette') && document.querySelectorAll('.cp-obs-roulette .cp-roulette-slice').length === window.__cheeseChatPollPage.state.snapshot.options.filter((o) => o.votes).length && document.querySelector('.cp-obs-roulette .cp-roulette-spinner').getAnimations().length === 1`), "OBS: 본문 대신 큰 돌림판이 돈다(표 있는 항목만)");
    ok(await obs.until(`(document.querySelector('.cp-obs-roulette .cp-roulette')._kicks || 0) >= 3 && document.querySelector('.cp-obs-roulette .cp-roulette-pointer').getAnimations().length <= 1`, 4000), "전구가 바늘을 지날 때마다 바늘이 튕긴다");
    ok(await obs.ev(`(() => { const s = document.querySelector('.cp-obs-roulette .cp-roulette-stage'); return !!s.querySelector('.cp-roulette-mount .cp-roulette-rim') && s.querySelectorAll('.cp-roulette-spinner .cp-roulette-frame .cp-roulette-bulb').length === 12 && !!s.querySelector('.cp-roulette-spinner .cp-roulette-wheel') && !s.querySelector('.cp-roulette-spinner .cp-roulette-pointer') && !!s.querySelector('svg.cp-roulette-pointer') && s.querySelector('.cp-roulette-hub').textContent === '룰렛' && getComputedStyle(s.querySelector('.cp-roulette-label')).fill === 'rgb(255, 255, 255)'; })()`), "돌림판 모양: 전구 테두리는 칸과 함께 돌고, 받침·핀 바늘·가운데 단추는 그대로, 어두운 카드는 흰 글자");
    ok(await ext.until(`!document.getElementById('cpRouletteBox').hidden && document.getElementById('cpRoulette').hidden && document.getElementById('cpRouletteAgain').disabled && document.getElementById('cpRouletteClose').disabled`), "리모컨에도 같은 돌림판(도는 동안 '다시 돌리기'·'룰렛 닫기' 잠금)");
    ok(await obs.until(`document.querySelector('#cpObsControls [data-obs-ctl="rouletteClose"]')?.disabled === true`), "OBS 조작 줄 '룰렛 닫기'도 도는 동안 잠김");
    // 두 열이면 돌림판은 오른쪽 열 맨 위('보기 설정' 위): 왼쪽 열 결과 아래에 두면 기본 창 높이에서 보이지 않았다.
    // 창 너비가 바뀔 때(matchMedia change) 옮기므로, 그 이벤트가 오도록 리모컨 탭을 앞으로 가져온다(뒤 탭은 그리기가 멈춘다).
    const animsBefore = await ext.ev(`document.querySelector('#cpRouletteHost .cp-roulette-spinner').getAnimations().length`);
    await call("Page.bringToFront", {}, ext.s);
    await call("Emulation.setDeviceMetricsOverride", { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(300);
    const rlTwo = await ext.ev(`(() => { const box = document.getElementById('cpRouletteBox'); const b = box.getBoundingClientRect(); const vs = document.querySelector('.cp-columns > .cp-col:last-child').getBoundingClientRect(); const res = document.getElementById('cpResult').getBoundingClientRect(); return { side: box.parentElement === document.querySelector('.cp-columns > .cp-col:last-child'), above: Math.abs(b.top - vs.top) < 2 && Math.abs(b.left - vs.left) < 2 && b.left > res.right, top: Math.abs(b.top - res.top) < 2, inView: b.bottom <= innerHeight, spinner: !!document.querySelector('#cpRouletteHost .cp-roulette-spinner') }; })()`);
    ok(rlTwo.side && rlTwo.above && rlTwo.top && rlTwo.inView && rlTwo.spinner && animsBefore === 1, `두 열 리모컨은 돌림판을 오른쪽 열 맨 위에 놓고 그 자리에서 돈다(${JSON.stringify({ ...rlTwo, animsBefore })})`);
    await call("Emulation.setDeviceMetricsOverride", { width: 1320, height: 860, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(300);
    const rlay = await ext.ev(`(() => { const box = document.getElementById('cpRouletteBox').getBoundingClientRect(); const voters = document.getElementById('cpVotersSection').getBoundingClientRect(); const result = document.getElementById('cpResult').getBoundingClientRect(); return { vw: innerWidth, middle: Math.abs(box.left - voters.left) < 2 && box.bottom <= voters.top + 1 && box.left > result.right, top: Math.abs(box.top - result.top) < 2 }; })()`);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
    await call("Page.bringToFront", {}, obs.s);
    ok(rlay.vw >= 1180 && rlay.middle && rlay.top, `넓은 리모컨은 돌림판을 가운데 열 맨 위에(항목별 투표자는 그 아래)(${JSON.stringify(rlay)})`);
    ok(await obs.until(`document.querySelector('.cp-obs-roulette .cp-roulette').classList.contains('is-done')`, 10000), "다 돌면 결과");
    ok(await obs.ev(`(() => { const r = document.querySelector('.cp-obs-roulette .cp-roulette'); const s = window.__cheeseChatPollPage.state.snapshot; return r.classList.contains('is-reveal') && !!document.querySelector('canvas.cp-confetti') && r.querySelector('.cp-roulette-hub').textContent === String(s.roulette.pick + 1); })()`), "멈추면 꽃가루, 가운데 단추에 고른 번호");
    ok(await ext.until(`!!document.querySelector('#cpRouletteHost .cp-roulette.is-done')`), "리모컨 돌림판도 멈춤");
    const ctlLabels = `[...document.querySelectorAll('#cpObsControls [data-obs-ctl]:not([data-obs-ctl="foldBar"])')].map((b) => b.textContent + (b.disabled ? '(잠김)' : '')).join()`;
    ok(await obs.until(`${ctlLabels} === '새 투표,리모컨,다시 돌리기,룰렛 닫기,같은 투표 다시' && !document.querySelector('#cpObsControls [data-obs-menu="voters"]') && document.querySelector('[data-obs-ctl="roulette"]').classList.contains('is-accent')`), `룰렛을 띄운 동안 OBS 조작 줄에는 모양·결과 가리기·투표자 없이 새 투표·리모컨·다시 돌리기·룰렛 닫기·같은 투표 다시(${await obs.ev(ctlLabels)})`);
    await wait(800);
    const pinCode = read("src/chatPollPage.js").slice(read("src/chatPollPage.js").indexOf("  const BULB_GAP = 30;"), read("src/chatPollPage.js").indexOf("  function setPinAngle("));
    const pinEnd = await obs.ev(`(() => { ${pinCode}; const r = document.querySelector('.cp-obs-roulette .cp-roulette'); const rot = parseFloat(r.querySelector('.cp-roulette-spinner').style.getPropertyValue('--rot')); const rel = ((((rot % 30) + 30) % 30) + 15) % 30 - 15; const m = new DOMMatrix(getComputedStyle(r.querySelector('.cp-roulette-pointer')).transform); const pin = r.querySelector('.cp-roulette-pointer').getBoundingClientRect(); const stage = r.querySelector('.cp-roulette-dial').getBoundingClientRect(); const bulb = r.querySelector('.cp-roulette-bulb').getBoundingClientRect(); return { rel, deg: Math.atan2(m.b, m.a) * 180 / Math.PI, want: -pinNeed(rel), okRest: pinRestOk(rel), headAbove: pin.top + pin.height * 0.36 < stage.top + stage.height * 0.5 * (1 - 45.6 / 50) - 1, ticking: !!r._ticking }; })()`);
    ok(pinEnd.okRest && Math.abs(pinEnd.deg - pinEnd.want) < 0.5 && pinEnd.headAbove && !pinEnd.ticking, `멈추면 바늘은 전구 바로 위가 아니고, 걸친 전구만큼 밀린 채 머리는 전구 고리 위(${JSON.stringify(pinEnd)})`);
    // OBS 목록: 항목별 표 수·비율(돌린 때 표), 고른 항목 강조, 넓은 창이면 돌림판 오른쪽.
    const legend = await obs.ev(`(() => { const r = document.querySelector('.cp-obs-roulette .cp-roulette'); const s = window.__cheeseChatPollPage.state.snapshot; const total = s.roulette.counts.reduce((a, b) => a + b, 0); const items = [...r.querySelectorAll('.cp-roulette-legend li')]; const pick = items[s.roulette.pick]; return { n: items.length, want: s.options.length, texts: items.map((li) => li.querySelector('b').textContent), expect: s.roulette.counts.map((c) => c + '표 (' + Math.round(c / total * 100) + '%)'), pickBorder: getComputedStyle(pick).borderTopColor, right: r.querySelector('.cp-roulette-legend').getBoundingClientRect().left >= r.querySelector('.cp-roulette-stage').getBoundingClientRect().right }; })()`);
    ok(legend.n === legend.want && legend.texts.join() === legend.expect.join() && legend.pickBorder !== "rgba(0, 0, 0, 0)" && legend.right, `OBS 돌림판 옆에 항목별 표 수·비율(${JSON.stringify(legend)})`);
    // 테마: 리모컨 밝은·어두운 테마마다 칸 색·글자색이 다르다.
    const themed = await ext.ev(`(() => { const root = document.documentElement; const before = root.dataset.theme; const read = () => { const s = document.querySelector('#cpRouletteHost .cp-roulette-slice'); return [getComputedStyle(s).fill, getComputedStyle(document.querySelector('#cpRouletteHost .cp-roulette-bulb')).fill, getComputedStyle(document.querySelector('#cpRouletteHost .cp-roulette-mount .cp-roulette-rim')).fill]; }; root.dataset.theme = 'light'; const light = read(); root.dataset.theme = 'dark'; const dark = read(); root.dataset.theme = before; const s = document.querySelector('#cpRouletteHost .cp-roulette-slice'); return { light, dark, cLight: s.style.getPropertyValue('--c-light'), cDark: s.style.getPropertyValue('--c-dark') }; })()`);
    const hex = (h) => { const n = parseInt(h.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
    ok(themed.light[0] === hex(themed.cLight) && themed.dark[0] === hex(themed.cDark) && themed.light[0] !== themed.dark[0] && themed.light[2] === "rgb(255, 255, 255)" && themed.dark[2] === "rgb(38, 38, 38)" && themed.light[1] !== themed.dark[1] && themed.dark[1] !== "rgb(255, 255, 255)", `리모컨 돌림판은 밝은·어두운 테마마다 색이 다르다(${JSON.stringify(themed)})`);
    // 다 돈 뒤 숨겼다 보이거나(리모컨 투표↔추첨 탭) 떼었다 붙여도(OBS 배경 바꿨다 되돌리기) 다시 돌지 않는다.
    await ext.ev(`document.querySelector('[data-kind-tab="raffle"]').click(); 1`);
    await wait(200);
    await ext.ev(`document.querySelector('[data-kind-tab="poll"]').click(); 1`);
    await ext.until(`document.getElementById('cpRouletteHost').getClientRects().length > 0`);
    const remoteStill = await ext.ev(`(() => { const w = document.querySelector('#cpRouletteHost .cp-roulette-spinner'); const m = new DOMMatrix(getComputedStyle(w).transform); const want = new DOMMatrix('rotate(' + w.style.getPropertyValue('--rot') + ')'); return { anims: w.getAnimations().length, same: Math.abs(m.a - want.a) < 0.001 && Math.abs(m.b - want.b) < 0.001, m: [m.a, m.b], want: [want.a, want.b], hidden: document.getElementById('cpRouletteBox').hidden }; })()`);
    ok(remoteStill.anims === 0 && remoteStill.same && !remoteStill.hidden, `리모컨: 추첨 탭에 갔다 와도 멈춘 자리 그대로(${JSON.stringify(remoteStill)})`);
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsBg: 'light' }).then(() => 1)`);
    await obs.until(`document.body.dataset.obsBg === 'light'`);
    const lightObs = await obs.ev(`(() => { const r = document.querySelector('.cp-obs-roulette .cp-roulette'); const s = r.querySelector('.cp-roulette-slice'); return { fill: getComputedStyle(s).fill, want: s.style.getPropertyValue('--c-light'), label: getComputedStyle(r.querySelector('.cp-roulette-label')).fill, rim: getComputedStyle(r.querySelector('.cp-roulette-mount .cp-roulette-rim')).fill }; })()`);
    ok(lightObs.fill === hex(lightObs.want) && lightObs.label === "rgb(31, 35, 40)" && lightObs.rim === "rgb(255, 255, 255)", `OBS 밝은 카드: 밝은 돌림판(항목 색·진한 글자·흰 테두리)(${JSON.stringify(lightObs)})`);
    await obs.ev(`document.querySelectorAll('canvas.cp-confetti').forEach((c) => c.remove()); 1`);
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsBg: 'dark' }).then(() => 1)`);
    await obs.until(`document.body.dataset.obsBg === 'dark'`);
    await wait(300);
    ok(await obs.ev(`(() => { const r = document.querySelector('.cp-obs-roulette .cp-roulette'); const w = r.querySelector('.cp-roulette-spinner'); return w.getAnimations().length === 0 && r.classList.contains('is-done') && !r.classList.contains('is-reveal') && !document.querySelector('canvas.cp-confetti'); })()`), "OBS: 배경을 바꿨다 되돌려도 다시 돌지 않고 꽃가루도 다시 터지지 않는다");
    const spinEnd = await obs.ev(`(() => { const s = window.__cheeseChatPollPage.state.snapshot; const r = s.roulette; const total = r.counts.reduce((a, b) => a + b, 0); let start = 0; for (let i = 0; i < r.pick; i += 1) start += r.counts[i] / total * 360; const sweep = r.counts[r.pick] / total * 360; const rot = parseFloat(getComputedStyle(document.querySelector('.cp-obs-roulette .cp-roulette-spinner')).getPropertyValue('--rot')); const at = (((-rot) % 360) + 360) % 360; return { pick: r.pick, inSlice: at >= start && at <= start + sweep, name: document.querySelector('.cp-obs-roulette .cp-roulette-name').textContent, label: s.options[r.pick].label }; })()`);
    ok(spinEnd.inSlice && spinEnd.name === spinEnd.label, `바늘은 고른 칸 안에 멈추고 결과는 그 항목(${JSON.stringify(spinEnd)})`);
    // 띠 모양에서도 룰렛 머리줄은 막대·파이와 같다(제목 · 참여 수 알약 · 오른쪽 투표 마감, 한 줄).
    const headOf = `(() => { const card = document.querySelector('.cp-obs-card'); const t = card.querySelector('.cp-obs-title').getBoundingClientRect(); const c = card.querySelector('.cp-obs-count'); const cr = c.getBoundingClientRect(); const m = card.querySelector('.cp-obs-time').getBoundingClientRect(); return { oneLine: Math.abs(t.bottom - cr.bottom) < 12 && Math.abs(cr.bottom - m.bottom) < 12, order: t.right <= cr.left + 1 && cr.right <= m.left, right: Math.abs(m.right - (card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight))) < 2, pill: getComputedStyle(c).borderTopLeftRadius, time: card.querySelector('.cp-obs-time').textContent, fs: Math.round(parseFloat(getComputedStyle(card.querySelector('.cp-obs-title')).fontSize)) }; })()`;
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsLayout: 'bars' }).then(() => 1)`);
    await obs.until(`document.body.dataset.obsLayout === 'bars' && document.querySelector('.cp-obs-card').classList.contains('is-roulette')`);
    const headBars = await obs.ev(headOf);
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsLayout: 'strip' }).then(() => 1)`);
    await obs.until(`document.body.dataset.obsLayout === 'strip' && document.querySelector('.cp-obs-card').classList.contains('is-roulette')`);
    const headStrip = await obs.ev(headOf);
    ok(headStrip.oneLine && headStrip.order && headStrip.right && headStrip.pill === headBars.pill && headStrip.fs === headBars.fs && headStrip.time === "투표 마감", `띠 모양 룰렛 머리줄도 막대와 같다(${JSON.stringify({ headBars, headStrip })})`);
    // 막대에서 돌리고 닫은 뒤 띠에서 다시 돌리고 막대로 돌아와도 지금 결과(⚠ 예전에는 보관한 막대 카드의 예전 돌림판이 남았다).
    await ext.ev(`document.getElementById('cpRouletteClose').click(); 1`);
    await obs.until(`!document.querySelector('.cp-obs-card').classList.contains('is-roulette')`);
    await ext.ev(`document.getElementById('cpRoulette').click(); 1`);
    await obs.until(`document.querySelector('.cp-obs-roulette .cp-roulette')?.classList.contains('is-done')`, 10000);
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsLayout: 'bars' }).then(() => 1)`);
    ok(await obs.until(`(() => { const s = window.__cheeseChatPollPage.state.snapshot; const host = document.querySelector('.cp-obs-roulette'); return document.body.dataset.obsLayout === 'bars' && !!host && host.dataset.rid.includes(':' + s.roulette.at + ':') && host.querySelector('.cp-roulette-name').textContent === s.options[s.roulette.pick].label; })()`), "모양을 바꿔도 지금 돌린 룰렛 결과(예전 결과가 남지 않는다)");
    await ext.ev(`document.getElementById('cpRouletteClose').click(); 1`);
    ok(await obs.until(`!document.querySelector('.cp-obs-card').classList.contains('is-roulette')`) && (await ext.until(`document.getElementById('cpRouletteBox').hidden && !document.getElementById('cpRoulette').hidden`)), "룰렛 닫기: OBS·리모컨 원래대로");
    // 도는 동안 좌우 스크롤이 생기거나 세로 길이가 바뀌지 않는다(네모 판 모서리가 돌며 튀어나오던 것).
    // 리모컨 탭을 앞에 두고 새로 돌린다(뒤 탭에서 건 애니메이션은 앞으로 오면 시계가 뛰어 끝나 버린다).
    await call("Page.bringToFront", {}, ext.s);
    await call("Emulation.setDeviceMetricsOverride", { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(200);
    await ext.ev(`document.getElementById('cpRoulette').click(); 1`);
    await ext.until(`document.querySelector('#cpRouletteHost .cp-roulette-spinner')?.getAnimations().length === 1`);
    const rlScroll = await ext.ev(`new Promise((done) => { const d = document.documentElement; const xs = [], hs = [], spin = []; const t0 = performance.now(); const step = () => { xs.push(d.scrollWidth - d.clientWidth); hs.push(d.scrollHeight); spin.push(document.querySelector('#cpRouletteHost .cp-roulette-spinner').getAnimations().length); if (performance.now() - t0 < 2500) requestAnimationFrame(step); else done({ maxX: Math.max(...xs), hMin: Math.min(...hs), hMax: Math.max(...hs), n: xs.length, spinning: spin.every((n) => n === 1), againOff: document.getElementById('cpRouletteAgain').disabled && getComputedStyle(document.getElementById('cpRouletteAgain')).opacity === '0.45' && getComputedStyle(document.getElementById('cpRouletteClose')).opacity === '0.45' }); }; step(); })`);
    ok(rlScroll.n > 10 && rlScroll.spinning && rlScroll.maxX <= 0 && rlScroll.hMin === rlScroll.hMax && rlScroll.againOff, `리모컨 돌림판이 도는 동안 좌우 스크롤 없음·세로 길이 그대로, '다시 돌리기'·'룰렛 닫기'는 흐리게 잠김(${JSON.stringify(rlScroll)})`);
    await ext.until(`!document.getElementById('cpRouletteClose').disabled`, 10000);
    await ext.ev(`document.getElementById('cpRouletteClose').click(); 1`);
    await ext.until(`document.getElementById('cpRouletteBox').hidden`);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
    await call("Page.bringToFront", {}, obs.s);
    await wait(200);
    await ext.ev(`document.getElementById('cpAgain').click(); 1`);
    ok(await ext.until(`document.getElementById('cpTotal').textContent.startsWith('참여 0명') && document.getElementById('cpRunningActions').hidden === false`), "같은 투표 다시: 같은 항목으로 새로 시작");
    // 리모컨 머리줄은 좁혀도 줄이 바뀌지 않는다(창 너비는 머리줄 너비 아래로 못 줄인다 — 팝업 창에서 chrome.windows.update).
    await call("Emulation.setDeviceMetricsOverride", { width: 480, height: 760, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(300);
    const narrowHead = await ext.ev(`(() => { const h = document.querySelector('.cp-header'); const kids = [...h.querySelectorAll('h1, .cp-kind-tabs button, .cp-header-hide > span, .cp-header-hide button, .cp-link, .cp-close-window')].filter((k) => k.getClientRects().length); const lines = new Set(kids.map((k) => Math.round(k.getBoundingClientRect().height / parseFloat(getComputedStyle(k).lineHeight || 20)))); return { oneLine: kids.every((k) => k.getClientRects().length === 1), h1: Math.round(document.querySelector('.cp-header h1').getBoundingClientRect().height), tops: new Set(kids.map((k) => Math.round(k.getBoundingClientRect().top + k.getBoundingClientRect().height / 2))).size }; })()`);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
    ok(narrowHead.oneLine && narrowHead.h1 <= 26 && narrowHead.tops <= 2, `창을 좁혀도 머리줄 글자는 한 줄(${JSON.stringify(narrowHead)})`);
    ok(/function keepControlMinWidth[\s\S]*?chrome\.windows\.update\(win\.id, \{ width:/.test(read("src/chatPollPage.js")), "리모컨 창은 머리줄 너비 아래로 줄이면 그 너비로 되돌린다");
    await ext.ev(`document.getElementById('cpStop').click(); 1`);
    // '제한 없음' 투표는 연장 버튼을 숨기고 '지금 종료'만 남긴다.
    await ext.until(`!document.getElementById('cpEndedActions').hidden`);
    // 새 투표: 지난 설정이 있으면 첫 질문에서 새로 만들기 | 지난 투표 불러오기를 고른다.
    const lastPoll = await ext.ev(`(() => { const s = window.__cheeseChatPollPage.state.snapshot; return { title: s.title, options: s.options.map((o) => o.label) }; })()`);
    await ext.ev(`document.getElementById('cpNew').click(); 1`);
    await ext.until(`!document.getElementById('cpForm').hidden`);
    const load0 = await ext.ev(`(() => { const box = document.querySelector('[data-wizard="poll"]'); const cur = box.querySelector('.cp-step.is-current'); return { step: box.dataset.current, q: cur.querySelector('.cp-step-q').textContent, choices: [...cur.querySelectorAll('[data-load-choice]')].map((b) => b.querySelector('b').textContent + '/' + b.querySelector('small').textContent), stored: 0 }; })()`);
    load0.stored = await ext.ev(`chrome.storage.local.get('cheeseChatPollRecent').then((d) => (d.cheeseChatPollRecent || []).length)`);
    ok(load0.step === "load" && load0.q === "새로 만들까요, 지난 투표 설정을 불러올까요?" && load0.choices[0].startsWith("새로 만들기/") && load0.choices[1].startsWith(`${lastPoll.title}/`) && load0.choices[1].includes(lastPoll.options.join(", ")) && load0.stored >= 1, `새 투표는 첫 질문에서 새로 만들기 | 지난 투표 불러오기(${JSON.stringify(load0)})`);
    await ext.ev(`document.querySelector('[data-load-choice="new"]').click(); 1`);
    ok(await ext.until(`(() => { const box = document.querySelector('[data-wizard="poll"]'); return box.dataset.current === 'title' && document.getElementById('cpTitle').value === '' && window.__cheeseChatPollPage.state.draft.options.every((o) => !o.label) && box.querySelector('[data-step="load"] .cp-step-sum-value').textContent === '새로 만들기'; })()`), "'새로 만들기'는 빈 칸에서 제목 질문으로(요약 줄 '새로 만들기')");
    await ext.ev(`(() => { const t = document.getElementById('cpTitle'); t.value = '가짜 만들던 투표'; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    ok(await ext.ev(`document.querySelector('[data-wizard="poll"] [data-wizard-home]').textContent.trim() === '처음으로(불러오기)'`), "지난 설정이 있으면 '처음으로(불러오기)'");
    await ext.ev(`document.querySelector('[data-wizard="poll"] [data-wizard-home]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'load' && /가짜 만들던 투표/.test(document.querySelector('[data-load-choice="continue"]')?.textContent || '')`), "적던 것이 있으면 '만들던 것 이어서'도 고를 수 있다");
    await ext.ev(`document.querySelector('[data-wizard="poll"] .cp-load-recent').click(); 1`);
    const load1 = await ext.ev(`(async () => { for (let i = 0; i < 40 && document.querySelector('[data-wizard="poll"]').dataset.current !== 'finish'; i += 1) await new Promise((r) => setTimeout(r, 50)); const box = document.querySelector('[data-wizard="poll"]'); return { step: box.dataset.current, title: document.getElementById('cpTitle').value, options: window.__cheeseChatPollPage.state.draft.options.map((o) => o.label), sums: [...box.querySelectorAll('.cp-step-sum')].filter((b) => !b.closest('.cp-step').hidden).map((b) => b.querySelector('.cp-step-sum-label').textContent + '=' + b.querySelector('.cp-step-sum-value').textContent) }; })()`);
    ok(load1.step === "finish" && load1.title === lastPoll.title && load1.options.join() === lastPoll.options.join() && load1.sums.includes(`시작=지난 설정: ${lastPoll.title}`), `지난 투표를 고르면 그 설정으로 채우고 바로 마지막 질문(${JSON.stringify(load1)})`);
    // '처음으로 · 불러오기'·'시작' 요약 줄: 처음 연 모습(불러오기 질문 하나만)으로.
    for (const sel of ['[data-wizard-home]', '[data-step="load"] .cp-step-sum']) {
      await ext.ev(`document.querySelector('[data-wizard="poll"] ${sel}').click(); 1`);
      const home = await ext.ev(`(() => { const box = document.querySelector('[data-wizard="poll"]'); return { step: box.dataset.current, shown: [...box.querySelectorAll(':scope > .cp-step')].filter((n) => !n.hidden).map((n) => n.dataset.step), pressed: box.querySelectorAll('[data-load-choice][aria-pressed="true"]').length, nav: box.querySelector('.cp-wizard-nav').hidden }; })()`);
      ok(home.step === "load" && home.shown.join() === "load" && home.pressed === 0 && home.nav, `${sel}: 불러오기 질문만 남는다(${JSON.stringify(home)})`);
      await ext.ev(`document.querySelector('[data-wizard="poll"] .cp-load-recent').click(); 1`);
      await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'finish'`);
    }
    await ext.ev(`document.querySelector('[data-duration="0"]').click(); document.getElementById('cpStart').click(); 1`);
    ok(await ext.until(`document.getElementById('cpTime').textContent === '모집 중' && document.getElementById('cpTime').dataset.tone === 'free' && getComputedStyle(document.getElementById('cpTime')).borderTopWidth === '2px' && !document.getElementById('cpRunningActions').hidden`), "'제한 없음' 투표 시작: 남은 시간 자리에 강조한 '모집 중'");
    ok(await obs.until(`!document.querySelector('.cp-obs-progress') || document.querySelector('.cp-obs-progress').hidden`), "제한 없는 투표에는 OBS 진행 바를 그리지 않는다");
    ok(await ext.ev(`[...document.querySelectorAll('#cpRunningActions [data-extend]')].every((b) => b.hidden && b.getBoundingClientRect().width === 0) && document.getElementById('cpStop').getBoundingClientRect().width > 0`), "'제한 없음' 투표는 연장 버튼을 숨기고 '지금 종료'만");
    await ext.ev(`document.getElementById('cpStop').click(); 1`);
    await ext.until(`!document.getElementById('cpEndedActions').hidden`);
    // 익명 투표: 리모컨·OBS 에 투표자가 없고, 내 채팅창의 투표 채팅은 흐리게.
    await ext.ev(`document.getElementById('cpNew').click(); 1`);
    await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'load'`);
    await ext.ev(`document.querySelector('[data-wizard="poll"] .cp-load-recent').click(); 1`);
    await ext.until(`document.querySelector('[data-wizard="poll"]').dataset.current === 'finish'`);
    await ext.ev(`(() => { document.querySelector('[data-anon="on"]').click(); document.querySelector('[data-duration="180"]').click(); document.getElementById('cpStart').click(); return 1; })()`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.snapshot?.anonymous === true && document.getElementById('cpRunningActions').hidden === false`), "익명 투표 시작");
    await sock([msg("an1", "!투표 1", "가짜익명하나"), msg("an2", "!투표 2", "가짜익명둘"), msg("an3", "그냥 잡담", "가짜잡담꾼")]);
    ok(await ext.until(`window.__cheeseChatPollPage.state.snapshot.total === 2`), "익명 투표도 표는 센다");
    ok(await ext.until(`document.querySelector('.cp-tts-settings').hidden`), "익명 투표는 읽어 주기 칸을 숨긴다(투표자 채팅 카드가 없음)");
    const anonView = await ext.ev(`({ voters: document.getElementById('cpVotersSection').hidden, how: document.getElementById('cpHow').textContent, names: /가짜익명/.test(JSON.stringify(window.__cheeseChatPollPage.state.snapshot)) })`);
    ok(anonView.voters && /익명/.test(anonView.how) && !anonView.names, `리모컨: 항목별 투표자 칸이 없고 닉네임도 받지 않는다(${JSON.stringify(anonView)})`);
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsVoters: 'all' }).then(() => 1)`);
    // 투표 방법 줄은 막대·파이에 있다(띠는 한 줄 제목) → 막대로 보고 되돌린다.
    const anonObsLayout = await ext.ev(`window.__cheeseChatPollPage.state.obsLayout`);
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsLayout: 'bars' }).then(() => 1)`);
    ok(await obs.until(`document.querySelector('.cp-obs-how .cr-obs-chip.cp-obs-how-chip')?.textContent === '익명 투표' && !/·/.test(document.querySelector('.cp-obs-how').textContent)`), "OBS 투표 방법 줄의 익명 투표는 '·' 대신 칩");
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsLayout: '${anonObsLayout}' }).then(() => 1)`);
    ok(await obs.until(`!/가짜익명/.test(document.body.textContent) && !/외 \\d+명/.test(document.body.textContent)`), "OBS: 투표자 '모두'여도 익명이면 아무도 보이지 않는다('외 N명'도 없음)");
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsVoters: 'off' }).then(() => 1)`);
    await live.ev(`(() => {
      const list = document.querySelector('._list_x');
      for (const [nick, text] of [['가짜익명하나', '!투표 1'], ['가짜잡담꾼', '그냥 잡담'], ['가짜익명둘', '! 투표 2번']]) {
        const row = document.createElement('div');
        row.className = 'live_chatting_list_item_x anon-test-row';
        row.innerHTML = '<div class="live_chatting_message_chatting_message_x"><button class="live_chatting_username_nickname_x">' + nick + '</button><span class="live_chatting_message_text_x">' + text + '</span></div>';
        list.append(row);
      }
      return 1;
    })()`);
    ok(await live.until(`(() => { const rows = [...document.querySelectorAll('.anon-test-row')]; return rows.length === 3 && rows[0].hasAttribute('data-cheese-poll-blur') && !rows[1].hasAttribute('data-cheese-poll-blur') && rows[2].hasAttribute('data-cheese-poll-blur') && /blur/.test(getComputedStyle(rows[0].firstElementChild).filter); })()`), "내 채팅창: 투표 채팅 줄(닉네임·내용)만 흐리게");
    await ext.ev(`document.getElementById('cpStop').click(); 1`);
    await ext.until(`!document.getElementById('cpEndedActions').hidden`);
    await live.ev(`document.querySelectorAll('.anon-test-row').forEach((r) => r.remove()); 1`);

    // ── 추첨: 투표 | 추첨 탭 → 모집 → 참여 채팅 → 뽑기(OBS 슬롯) → 당첨자 채팅 모아보기·채팅 줄 표시 → 다시 뽑기 ──
    // OBS 조작 줄 '새 추첨'과 같은 길: 열린 리모컨이 추첨 탭 만들기 화면을 연다.
    const remoteNew = await obs.ev(`chrome.runtime.sendMessage({ type: 'chatPoll:remoteNew', tab: Number(new URLSearchParams(location.search).get('tab')), kind: 'raffle' }).then((r) => r, (e) => ({ err: String(e) }))`);
    ok(remoteNew?.ok === true, `OBS 조작 줄 '새 추첨' → 열린 리모컨이 받는다(${JSON.stringify(remoteNew)})`);
    ok(await ext.until(`!document.getElementById('crForm').hidden && document.getElementById('cpForm').hidden && document.getElementById('cpResult').hidden && document.querySelector('[data-kind-tab="raffle"]').getAttribute('aria-selected') === 'true'`), "추첨 탭: 추첨 만들기만");
    ok(await ext.ev(`document.getElementById('cpControl').classList.contains('is-create') && getComputedStyle(document.querySelector('.cp-columns > .cp-col:last-child')).display === 'none'`), "추첨 만들기도 만들기만 가운데(보기 설정·OBS 결과 창 숨김)");
    const kindOnly = await ext.ev(`({ poll: [...document.querySelectorAll('[data-kind-only="poll"]')].map((f) => f.hidden), raffle: [...document.querySelectorAll('[data-kind-only="raffle"]')].map((f) => f.hidden) })`);
    ok(kindOnly.poll.every(Boolean) && kindOnly.raffle.every((h) => !h), `추첨 탭에서는 결과 가리기·OBS 모양·항목별 투표자·진행 바 동물을 숨기고 추첨 연출을 보인다: ${JSON.stringify(kindOnly)}`);
    ok(await ext.ev(`(() => { const g = document.querySelector('[data-count-for="crCount"]'); return g.classList.contains('cp-stepper') && g.querySelectorAll('button svg').length === 2 && getComputedStyle(g).borderTopStyle === 'solid' && !!g.querySelector('.cp-stepper-value input'); })()`), "뽑을 인원은 [−][값 명][+] 묶음(채팅 보관함 글자 크기와 같은 모양)");
    const filters0 = await ext.ev(`Object.fromEntries([...document.querySelectorAll('[data-raffle-filters="form"] [data-filter]')].map((i) => [i.dataset.filter, i.getAttribute('aria-pressed') === 'true']))`);
    ok(JSON.stringify(filters0) === JSON.stringify({ streamer: false, managers: true, bots: false, subscribersOnly: false, excludeDrawn: true, excludePrevious: false }), `추첨 대상 칩 기본: 스트리머 본인·채팅봇 뺌(${JSON.stringify(filters0)})`);
    const chipRows = await ext.ev(`[...document.querySelectorAll('[data-raffle-filters="form"] > .cp-chips')].map((row) => [...row.querySelectorAll('button')].map((b) => b.textContent))`);
    ok(chipRows.length === 2 && chipRows[1].join() === "구독자만,이미 뽑힌 사람 제외,이전 추첨 당첨자 제외" && (await ext.ev(`document.querySelectorAll('[data-raffle-filters] input:not(.cr-sub-input)').length`)) === 0, `추첨 대상은 칩 두 줄(체크 상자 없음): ${JSON.stringify(chipRows)}`);
    ok(await ext.ev(`(() => { const h = document.querySelector('[aria-label="추첨 대상 설명"]').dataset.help; return h.includes('\\n\\n이전 추첨 당첨자 제외') && h.includes('\\n- 탭을 닫거나') && !!document.querySelector('[aria-label="추첨 대상 설명(결과)"]'); })()`), "추첨 대상 설명: 항목마다 줄바꿈, 결과 화면에도 '?'");
    ok(await ext.ev(`['excludeDrawn', 'excludePrevious'].every((k) => /제외\\n/.test(document.querySelector('[data-raffle-filters="form"] [data-filter="' + k + '"]').dataset.help || ''))`), "'이미 뽑힌 사람 제외'·'이전 추첨 당첨자 제외' 칩에도 말풍선");
    await ext.ev(`document.querySelector('[data-raffle-filters="form"] [data-filter="bots"]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); 1`);
    ok(await ext.ev(`document.querySelector('[data-raffle-filters="form"] [data-filter="bots"]').textContent === '채팅봇 포함'`), "추첨 대상 칩 이름은 '채팅봇 포함'");
    ok(await ext.until(`!document.getElementById('cpTooltip').hidden && /채팅봇으로 보는 닉네임/.test(document.getElementById('cpTooltip').textContent) && /봇/.test(document.getElementById('cpTooltip').textContent.split(':').slice(1).join(':'))`), `'봇 포함'에 마우스를 올리면 봇으로 보는 닉네임 말풍선(${await ext.ev(`(document.getElementById('cpTooltip').textContent || '').slice(0, 60)`)})`);
    await ext.ev(`document.querySelector('[data-raffle-filters="form"] [data-filter="bots"]').dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); 1`);
    ok(await ext.ev(`(() => { const sw = document.getElementById('crOpenObsOnStart'); return sw.getAttribute('role') === 'switch' && sw.classList.contains('cp-switch') && getComputedStyle(sw).appearance === 'none' && document.getElementById('cpOpenObsOnStart').classList.contains('cp-switch'); })()`), "'OBS 결과 창도 열기'는 스위치");
    ok(await ext.ev(`document.querySelector('[data-step="entry"] .cp-choices > button').dataset.entry === 'chat' && document.querySelector('[data-step="entry"] [data-entry="chat"]').getAttribute('aria-pressed') === 'true' && document.getElementById('crCommandField').hidden && /아무 채팅이라도 친 사람/.test(document.getElementById('crEntryHelp').textContent) && !!document.querySelector('#crEntryHelp strong')`), "참여 방법 기본은 첫 번째 '채팅한 사람 모두'(명령어 칸 숨김, 안내 핵심어 굵게)");
    // 추첨 만들기도 질문 하나씩: 제목 → 참여 방법 → 몇 명 → 모집 시간 → 준비됐어요(옵션 더 정하기).
    const rw = (expr) => ext.ev(`(() => { const box = document.querySelector('[data-wizard="raffle"]'); ${expr} })()`);
    ok((await rw(`return box.dataset.current + '|' + box.querySelector('.cp-step.is-current .cp-step-q').textContent + '|' + [...box.querySelectorAll(':scope > .cp-step')].filter((n) => !n.hidden).length;`)) === "title|무엇을 추첨할까요?|1", "추첨 만들기는 첫 질문 하나만");
    await ext.ev(`(() => { const t = document.getElementById('crTitle'); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); return 1; })()`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'entry' && document.querySelector('[data-wizard="raffle"] [data-step="title"] .cp-step-sum-value').textContent === '채팅 추첨'`), "제목을 비우고 Enter → 참여 방법(요약은 '채팅 추첨')");
    await ext.ev(`document.querySelector('[data-step="entry"] [data-entry="chat"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'count' && document.querySelector('[data-step="entry"] .cp-step-sum-value').textContent === '채팅한 사람 모두'`), "'채팅한 사람 모두'를 고르면 바로 몇 명 질문");
    await ext.ev(`document.querySelector('[data-step="entry"] [data-step-goto]').click(); document.querySelector('[data-step="entry"] [data-entry="command"]').click(); 1`);
    ok(await ext.until(`document.activeElement?.id === 'crCommand'`), "'명령어로 참여'를 고르면 명령어 칸으로");
    await ext.ev(`document.getElementById('crCommand').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'count' && document.querySelector('[data-step="entry"] .cp-step-sum-value').textContent === '!참여 치면 참여'`), "Enter 로 가장 멀리 간 질문(몇 명)으로");
    // 증감 묶음에 숫자를 바로 적을 때(포커스) 안쪽 칸 포커스 링을 보이지 않는다.
    // 조작 창은 OBS 창 뒤에 있어 포커스가 없다 → 포커스를 흉내 낸다.
    await call("Emulation.setFocusEmulationEnabled", { enabled: true }, ext.s);
    const stepFocus = await ext.ev(`(() => { const i = document.getElementById('crCount'); i.focus(); const cs = getComputedStyle(i); const g = i.closest('.cp-stepper'); const r = { outline: cs.outlineStyle, shadow: cs.boxShadow, focus: i.matches(':focus'), has: g.matches(':has(input:focus)'), ring: getComputedStyle(g).boxShadow }; i.blur(); return r; })()`);
    ok(stepFocus.outline === "none" && stepFocus.shadow === "none" && stepFocus.ring !== "none", `'뽑을 인원'에 바로 적을 때 칸 링 대신 묶음 테두리에 포커스 링(${JSON.stringify(stepFocus)})`);
    await call("Emulation.setFocusEmulationEnabled", { enabled: false }, ext.s);
    await ext.ev(`document.getElementById('crCount').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'time'`), "몇 명 → 모집 시간");
    await ext.ev(`document.querySelector('[data-step="time"] [data-raffle-duration="60"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'finish'`), "모집 시간을 고르면 바로 마지막 질문");
    ok((await rw(`return [...box.querySelector('[data-step="finish"]').querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => b.textContent).join('|');`)) === "모집 시작|옵션 더 정하기", "추첨 마지막 질문도 '모집 시작'과 '옵션 더 정하기'만");
    await ext.ev(`document.querySelector('[data-wizard="raffle"] [data-wizard-more]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'filters' && document.querySelectorAll('[data-wizard="raffle"] [data-step="filters"] [data-filter]').length === 6`), "추첨 옵션 첫 질문: 추첨 대상(칩)");
    // 추첨 대상 예시: 엔진 판정대로 '추첨 대상' | '빠짐' 칸에 나뉘고, 칩을 바꾸면 그 사람이 옆 칸으로 미끄러져 간다.
    const fpList = (where) => `[...document.querySelectorAll('[data-fp-list="${where}"] .cr-fp-person')].map((n) => n.dataset.fpId).join()`;
    const fp0 = await ext.ev(`({ in: ${fpList("in")}, out: ${fpList("out")}, count: document.querySelector('[data-fp-count="in"]').textContent, badges: [...document.querySelectorAll('[data-filter-preview] .cr-fp-badge img')].map((i) => i.getAttribute('src').split('/').pop()) })`);
    ok(fp0.in === "manager,sub1,sub2,viewer,previous" && fp0.out === "streamer,bot,won" && fp0.count === "5명" && ["streamer.png", "manager.png", "icon-32.png"].every((b) => fp0.badges.includes(b)), `추첨 대상 예시는 기본 조건대로 나뉜다(방장·매니저 배지, 구독자는 치즈 플래터 아이콘): ${JSON.stringify(fp0)}`);
    await ext.ev(`document.querySelector('[data-raffle-filters="form"] [data-filter="bots"]').click(); 1`);
    const fp1 = await ext.ev(`({ in: ${fpList("in")}, out: ${fpList("out")}, anims: document.querySelector('[data-fp-id="bot"]').getAnimations().length, strike: getComputedStyle(document.querySelector('[data-fp-id="bot"] > span')).textDecorationLine })`);
    ok(fp1.out === "streamer,won" && fp1.in.split(",").includes("bot") && fp1.anims > 0 && fp1.strike === "none", `'채팅봇 포함'을 켜면 채팅봇이 '추첨 대상' 칸으로 옮겨 가며 움직인다(${JSON.stringify(fp1)})`);
    // '구독자만'을 켜면 확인 창(경품 추첨을 구독 조건으로 하면 유료 결제 유도로 보일 수 있음). 취소하면 켜지지 않는다.
    const subChip = `document.querySelector('[data-raffle-filters="form"] [data-filter="subscribersOnly"]')`;
    await ext.ev(`${subChip}.click(); 1`);
    ok(await ext.until(`!document.getElementById('crSubModal').hidden && /우연한 방법으로 현물/.test(document.getElementById('crSubModalText').textContent) && /유료 결제/.test(document.getElementById('crSubModalText').textContent) && /한 사람당 한 번/.test(document.getElementById('crSubModalText').textContent) && !/구독자 전원/.test(document.getElementById('crSubModalText').textContent)`), "'구독자만'을 켜면 확인 창(치지직 현물 공지·구독 유도 주의·한 사람당 한 번, 전원 뽑기 강제 안내는 없음)");
    // 제목 앞 경고 아이콘(같은 줄, 붉은 계열)과 본문 굵은 글자는 붉은 계열
    const subModalLook = `(() => { const t = document.getElementById('crSubModalTitle'), svg = t.querySelector('svg'), bs = [...document.querySelectorAll('#crSubModalText b')]; const red = (c) => { const [r, g, b] = c.match(/\\d+/g).map(Number); return r > 200 && g < 120 && b < 120; }; const sr = svg?.getBoundingClientRect(), tr = t.getBoundingClientRect(); return [!!svg && svg === t.firstElementChild, !!svg && red(getComputedStyle(svg).color), !!sr && Math.abs(sr.top + sr.height / 2 - (tr.top + tr.height / 2)) < 4, bs.length === 3 && bs.every((b) => red(getComputedStyle(b).color)), !red(getComputedStyle(t).color)].join(); })()`;
    ok((await ext.ev(subModalLook)) === "true,true,true,true,true", `확인 창: 제목 앞 붉은 경고 아이콘, 본문 굵은 글자는 붉은 계열, 제목 글자는 그대로(${await ext.ev(subModalLook)})`);
    await ext.ev(`document.querySelector('[data-sub-modal="cancel"]').click(); 1`);
    ok(await ext.until(`document.getElementById('crSubModal').hidden && ${subChip}.getAttribute('aria-pressed') === 'false'`), "확인 창에서 취소하면 켜지지 않는다");
    await ext.ev(`${subChip}.click(); 1`);
    await ext.until(`!document.getElementById('crSubModal').hidden`);
    await ext.ev(`document.querySelector('[data-sub-modal="ok"]').click(); 1`);
    ok(await ext.until(`${fpList("in")} === 'sub1,sub2' && document.querySelector('[data-fp-count="out"]').textContent === '6명'`), "'구독자만'을 켜면 구독자만 남는다");
    ok(await ext.ev(`(() => { const n = document.querySelector('[data-raffle-filters="form"] .cr-sub-note'); return !!n && !n.hidden && /이용 제한/.test(n.textContent) && !/확정 지급/.test(n.textContent) && !n.querySelector('.cr-sub-note-tier'); })()`), "구독자만을 켠 동안 안내 줄(치지직 현물 제한·구독 유도 주의)");
    // 구독 개월 줄: 구독자만일 때만, 상관없음이면 개월 칸 숨김. 6개월 이상 → '구독 3개월'은 빠진다.
    const sub0 = await ext.ev(`(() => { const row = document.querySelector('[data-raffle-filters="form"] .cr-submonth'); return { shown: !row.hidden && row.getBoundingClientRect().height > 0, modes: [...row.querySelectorAll('[data-sub-mode]')].map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')), stepper: row.querySelector('.cr-sub-stepper').hidden }; })()`);
    ok(sub0.shown && sub0.modes.join() === "상관없음*,이상,이하,정확히" && sub0.stepper, `구독자만을 켜면 구독 개월 줄(상관없음이면 개월 칸 숨김)(${JSON.stringify(sub0)})`);
    await ext.ev(`document.querySelector('[data-raffle-filters="form"] [data-sub-mode="min"]').click(); 1`);
    ok(await ext.until(`${fpList("in")} === 'sub2' && !document.querySelector('[data-raffle-filters="form"] .cr-sub-stepper').hidden && document.querySelector('[data-raffle-filters="form"] .cr-sub-input').value === '6'`), "6개월 이상: '구독 3개월'이 빠진다");
    await ext.ev(`(() => { for (let i = 0; i < 3; i += 1) document.querySelector('[data-raffle-filters="form"] [data-sub-step="-1"]').click(); return 1; })()`);
    ok(await ext.until(`${fpList("in")} === 'sub1,sub2' && document.querySelector('[data-raffle-filters="form"] .cr-sub-input').value === '3' && window.__cheeseChatPollPage.state.raffleDraft.filters.subMonths === 3`), "3개월 이상으로 줄이면 다시 둘 다");
    await ext.ev(`(() => { const i = document.querySelector('[data-raffle-filters="form"] .cr-sub-input'); i.value = '14'; i.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('[data-raffle-filters="form"] [data-sub-mode="exact"]').click(); return 1; })()`);
    ok(await ext.until(`${fpList("in")} === 'sub2' && window.__cheeseChatPollPage.state.raffleDraft.filters.subMonthMode === 'exact' && window.__cheeseChatPollPage.state.raffleDraft.filters.subMonths === 14`), "칸에 적은 14개월·정확히가 다음 추첨 값으로");
    // 휠: 개월 칸·뽑을 인원 칸 위에서 굴리면 한 칸씩(위로 = 늘림).
    const wheelOn = (sel) => ext.ev(`(() => { const i = document.querySelector('${sel}'); i.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); return 1; })()`);
    await wheelOn('[data-raffle-filters="form"] .cr-sub-input');
    ok(await ext.until(`document.querySelector('[data-raffle-filters="form"] .cr-sub-input').value === '15' && window.__cheeseChatPollPage.state.raffleDraft.filters.subMonths === 15`), "개월 칸 위에서 휠을 위로 굴리면 한 달 늘어난다(14 → 15)");
    const countBefore = Number(await ext.ev(`document.getElementById('crCount').value`));
    await wait(450);
    await wheelOn('#crCount');
    ok(await ext.until(`Number(document.getElementById('crCount').value) === ${countBefore + 1}`), "뽑을 인원 칸도 휠로 조절한다");
    await wait(450);
    await ext.ev(`(() => { const i = document.getElementById('crCount'); i.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })); return 1; })()`);
    await ext.until(`Number(document.getElementById('crCount').value) === ${countBefore}`);
    await ext.ev(`document.querySelector('[data-raffle-filters="form"] [data-sub-mode="any"]').click(); 1`);
    await ext.until(`${fpList("in")} === 'sub1,sub2'`);
    await ext.ev(`document.querySelector('[data-raffle-filters="form"] [data-filter="subscribersOnly"]').click(); document.querySelector('[data-raffle-filters="form"] [data-filter="bots"]').click(); 1`);
    ok(await ext.until(`${fpList("out")} === 'streamer,bot,won'`) && (await ext.ev(`document.querySelector('[data-raffle-filters="form"] .cr-sub-note').hidden`)), "다시 켜고 끄면 원래대로(안내 줄도 사라짐)");
    await ext.ev(`document.querySelector('[data-wizard="raffle"] [data-step="filters"] .cp-step-next').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'redraw'`), "추첨 대상 → 다시 뽑기");
    await ext.ev(`document.querySelector('[data-auto-redraw-group="form"] [data-auto-redraw="custom"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'redraw' && !document.querySelector('[data-redraw-clock="form"]').hidden && document.querySelectorAll('[data-redraw-clock="form"] .cp-clock-roll').length === 3`), "다시 뽑기 '직접': 넘어가지 않고 조절판 숫자를 굴린다");
    await ext.ev(`document.querySelector('[data-auto-redraw-group="form"] [data-auto-redraw="30"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'seq'`), "다시 뽑기를 켜면 '한 명씩' 질문이 나온다");
    const seqPv = await ext.ev(`(() => { const box = document.querySelector('[data-wizard="raffle"] [data-step="seq"]'); const p = box.querySelector('[data-step-opv]'); const out = { now: p.dataset.value, cards: p.querySelectorAll('.opv-seq .opv-win').length }; for (const v of ['auto', 'manual']) { const b = box.querySelector('[data-raffle-seq="' + v + '"]'); b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); const s = p.querySelector('.opv-screen'); out[v] = { v: p.dataset.value, timer: !!s.querySelector('.opv-seq-timer'), next: !!s.querySelector('.opv-seq-next'), anim: getComputedStyle(s.querySelector('.opv-seq .opv-win:nth-child(2)')).animationName, cap: p.querySelector('.cp-opv-cap').textContent }; b.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); } out.back = p.dataset.value; return out; })()`);
    ok(seqPv.now === "off" && seqPv.cards === 3 && seqPv.auto.v === "auto" && seqPv.auto.timer && !seqPv.auto.next && seqPv.auto.anim === "opv-seq-2" && seqPv.manual.next && !seqPv.manual.timer && /다음 한 명 뽑기/.test(seqPv.manual.cap) && seqPv.back === "off", `'한 명씩' 질문 미리보기: 한 번에(셋 함께) · 자동(3초 막대) · 직접('다음' 단추)(${JSON.stringify(seqPv)})`);
    const pvTheme = await ext.ev(`(() => { const s = document.querySelector('[data-wizard="raffle"] [data-step="seq"] .opv-screen'); const html = document.documentElement; const was = html.dataset.theme; const read = () => [getComputedStyle(s).backgroundColor, getComputedStyle(s.querySelector('.opv-card')).backgroundColor].join(' / '); html.dataset.theme = 'light'; const light = read(); html.dataset.theme = 'dark'; const dark = read(); html.dataset.theme = was; return { light, dark }; })()`);
    ok(pvTheme.light === "rgb(233, 236, 239) / rgb(255, 255, 255)" && pvTheme.dark === "rgb(15, 16, 18) / rgb(27, 28, 31)", `미리보기 바탕은 리모컨 라이트·다크를 따른다(${JSON.stringify(pvTheme)})`);
    await ext.ev(`document.querySelector('[data-wizard="raffle"] [data-step="redraw"] [data-step-goto]').click(); 1`);
    await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'redraw'`);
    await ext.ev(`document.querySelector('[data-auto-redraw-group="form"] [data-auto-redraw="0"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'reveal' && document.querySelector('[data-wizard="raffle"] [data-step="seq"]').hidden`), "다시 뽑기를 끄면 '한 명씩' 질문은 건너뛴다");
    // 옵션 질문 안 미리보기: 지금 값의 움직이는 그림, 다른 답에 마우스를 올리면 그 값, 벗어나면 지금 값으로.
    const stepPv = (step) => rw(`const p = box.querySelector('[data-step="${step}"] [data-step-opv]'); const s = p?.querySelector('.opv-screen'); return { v: p?.dataset.value || '', screen: s?.className || '', cap: p?.querySelector('.cp-opv-cap')?.textContent || '', anim: s ? [...s.querySelectorAll('*')].some((n) => getComputedStyle(n).animationName !== 'none') : false, w: s ? Math.round(s.getBoundingClientRect().width) : 0 };`);
    const hoverPv = (step, attr, value) => rw(`const b = box.querySelector('[data-step="${step}"] [${attr}="${value}"]'); b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); const p = box.querySelector('[data-step="${step}"] [data-step-opv]'); const shown = p.dataset.value; b.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); return { shown, back: p.dataset.value, screen: p.querySelector('.opv-screen').className };`);
    const revealNow = await ext.ev(`window.__cheeseChatPollPage.state.raffleReveal`);
    const rv0 = await stepPv("reveal");
    ok(rv0.v === revealNow && rv0.screen.includes(`is-raffleReveal-${revealNow}`) && rv0.anim && rv0.w >= 240 && rv0.cap.length > 5, `연출 질문: 지금 값의 움직이는 미리보기와 설명(${JSON.stringify(rv0)})`);
    const revealOther = revealNow === "slot" ? "instant" : "slot";
    const rv1 = await hoverPv("reveal", "data-raffle-reveal", revealOther);
    ok(rv1.shown === revealOther && rv1.back === revealNow, `연출 질문: 다른 답에 올리면 그 미리보기, 벗어나면 지금 값으로(${JSON.stringify(rv1)})`);
    await ext.ev(`document.querySelector('[data-wizard="raffle"] [data-step="reveal"] .cp-step-next').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'cardChats'`) && !(await ext.ev(`!!document.querySelector('[data-step="obsShow"], [data-raffle-list]')`)), "연출 → 당첨 카드 채팅 질문('OBS 창 목록' 질문은 없앰, OBS 창은 늘 모두)");
    const cc0 = await stepPv("cardChats");
    const ccNow = (await ext.ev(`window.__cheeseChatPollPage.state.obsCardChats`)) ? "on" : "off";
    const cc1 = await hoverPv("cardChats", "data-card-chats", ccNow === "on" ? "off" : "on");
    ok(cc0.v === ccNow && cc0.anim && cc1.shown !== ccNow && cc1.back === ccNow, `당첨 카드 채팅 질문 미리보기(${JSON.stringify({ cc0, cc1 })})`);
    await ext.ev(`document.querySelector('[data-wizard="raffle"] [data-step="cardChats"] [data-card-chats][aria-pressed="true"]').click(); 1`);
    ok(!(await ext.ev(`!!document.querySelector('[data-step="closedCards"], [data-winner-chats]')`)), "닫은 당첨자 카드 질문은 없다(늘 닉네임만 남긴다)");
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'obsList'`), "고르면 바로 참여자가 많을 때 질문");
    const olNow = await ext.ev(`window.__cheeseChatPollPage.state.obsListMode`);
    const ol0 = await stepPv("obsList");
    const ol1 = await hoverPv("obsList", "data-obs-list", olNow === "scroll" ? "shrink" : "scroll");
    ok(ol0.v === olNow && ol0.anim && ol1.shown !== olNow && ol1.back === olNow, `참여자가 많을 때 질문 미리보기(${JSON.stringify({ ol0, ol1 })})`);
    await ext.ev(`document.querySelector('[data-wizard="raffle"] [data-step="obsList"] .cp-step-skip').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'finish' && document.querySelector('[data-wizard="raffle"] [data-wizard-more]').hidden`), "'나머지는 그대로 두기'로 마지막 질문");
    const rsums = await rw(`return Object.fromEntries([...box.querySelectorAll('.cp-step-sum')].filter((s) => !s.closest('.cp-step').hidden && s.getBoundingClientRect().height > 0).map((s) => [s.querySelector('.cp-step-sum-label').textContent, s.querySelector('.cp-step-sum-value').textContent]));`);
    ok(!("OBS 창 목록" in rsums) && rsums["당첨 카드 채팅"] === (ccNow === "on" ? "채팅도 보이기" : "카드만") && !("닫은 당첨자 카드" in rsums) && rsums["참여자가 많을 때"] === (olNow === "scroll" ? "스크롤로 보기" : "작게 줄이기") && !("OBS 창 크기" in rsums), `옵션 질문 답이 요약 줄로 남는다(닫은 당첨자 카드 질문은 없음)(${JSON.stringify(rsums)})`);
    await ext.ev(`(() => {
      const t = document.getElementById('crTitle'); t.value = '가짜 선물 추첨'; t.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-count-for="crCount"] [data-count-step="1"]').click();
      document.querySelector('[data-raffle-duration="0"]').click();
      return 1;
    })()`);
    ok(await ext.until(`document.getElementById('crCount').value === '2' && document.querySelector('[data-raffle-duration="0"]').getAttribute('aria-pressed') === 'true'`), "뽑을 인원 + 단추, 모집 시간 '직접 마감'");
    await ext.ev(`document.getElementById('crStart').click(); 1`);
    ok(await ext.until(`!document.getElementById('crResult').hidden && document.getElementById('crTime').textContent === '모집 중' && document.getElementById('crResultTitle').textContent === '가짜 선물 추첨'`), "모집 시작 → 모집 중");
    ok(await ext.ev(`[...document.querySelectorAll('#crOpenActions [data-raffle-extend]')].every((b) => b.hidden) && !document.getElementById('crClose').hidden`), "직접 마감 모집은 연장 버튼 없이 '모집 마감'만");
    ok(await obs.until(`document.body.dataset.obsKind === 'raffle' && /가짜 선물 추첨/.test(document.body.textContent) && /!참여/.test(document.body.textContent)`), "OBS 창도 추첨: 참여 방법");
    ok(await obs.until(`[...document.querySelectorAll('#cpObsControls [data-obs-ctl]:not([data-obs-ctl="foldBar"])')].map((b) => b.textContent).join() === '새 추첨,리모컨,읽어 주기,모집 마감,구독자만,이미 뽑힌 사람 제외,이전 추첨 당첨자 제외,−,+,뽑기,당첨자 복사,모두,당첨자,참여자' && document.querySelector('[data-obs-ctl="copyWinners"]').disabled && document.querySelector('#cpObsControls .cp-obs-ctl-count b').textContent === '1명' && [...document.querySelectorAll('#cpObsControls [data-obs-menu]')].map((s) => s.dataset.obsMenu + (s.disabled ? '(잠김)' : '')).join() === 'sub,autoRedraw,seq(잠김),reveal,obsList,cardChats' && !document.querySelector('#cpObsControls select') && [...document.querySelectorAll('#cpObsControls .cp-obs-ctl-group')].map((g) => g.classList[1] + ':' + (g.querySelector('.cp-obs-ctl-name')?.textContent || '')).join() === 'is-make:,is-collect:모집,is-target:대상,is-draw:뽑기,is-settings:설정,is-view:보기'`), `모집 중 추첨 OBS 조작 줄: 새 추첨·리모컨 · [모집] · [대상] · [뽑기] · [설정] · [보기] 상자(${await obs.ev(`[...document.querySelectorAll('#cpObsControls [data-obs-ctl]:not([data-obs-ctl="foldBar"])')].map((b) => b.textContent).join() + ' / ' + document.querySelector('#cpObsControls .cp-obs-ctl-count b')?.textContent`)})`);
    // '읽어 주기'는 리모컨 오른쪽. 창이 좁으면 리모컨은 sliders 아이콘만, 읽어 주기는 스피커 아이콘만(말풍선으로 설명).
    const compactLook = `(() => { const r = document.querySelector('#cpObsControls [data-obs-ctl="remote"]'), t = document.querySelector('#cpObsControls [data-obs-ctl="tts"]'); const vis = (n) => !!n && getComputedStyle(n).display !== 'none'; return [r.nextElementSibling === t, vis(r.querySelector('.cp-obs-ctl-text')), vis(r.querySelector('.cp-obs-ctl-compact-icon')), vis(t.querySelector('.cp-obs-ctl-text')), !!t.querySelector('svg'), Math.round(r.getBoundingClientRect().width), Math.round(t.getBoundingClientRect().width), !!r.dataset.help].join(); })()`;
    ok(/^true,true,false,true,true,\d+,\d+,true$/.test(await obs.ev(compactLook)), `넓은 창: 리모컨 바로 오른쪽 '읽어 주기', 글자로 보인다(${await obs.ev(compactLook)})`);
    await call("Emulation.setDeviceMetricsOverride", { width: 560, height: 640, deviceScaleFactor: 1, mobile: false }, obs.s);
    ok(await obs.until(`/^true,false,true,false,true,([0-9]|[1-3][0-9]),([0-9]|[1-3][0-9]),true$/.test(${compactLook})`), `좁은 창: 리모컨·읽어 주기는 아이콘만(${await obs.ev(compactLook)})`);
    await call("Emulation.clearDeviceMetricsOverride", {}, obs.s);
    await obs.until(`getComputedStyle(document.querySelector('#cpObsControls [data-obs-ctl="remote"] .cp-obs-ctl-text')).display !== 'none'`);
    await obs.ev(`document.querySelector('[data-obs-ctl="filter:subscribersOnly"]').click(); 1`);
    ok(await obs.until(`!document.getElementById('crSubModal').hidden`), "OBS 조작 줄 '구독자만'도 켜기 전 확인 창");
    ok(await obs.ev(`(() => { const okBtn = document.querySelector('[data-sub-modal="ok"]').getBoundingClientRect(); const hit = document.elementFromPoint(okBtn.left + okBtn.width / 2, okBtn.top + okBtn.height / 2); return Number(getComputedStyle(document.getElementById('crSubModal')).zIndex) > Number(getComputedStyle(document.getElementById('cpObsControls')).zIndex) && !!hit?.closest('[data-sub-modal="ok"]'); })()`), "OBS 확인 창은 조작 줄 위에(가려지지 않는다)");
    await obs.ev(`document.getElementById('crSubModalSkip').checked = true; document.querySelector('[data-sub-modal="ok"]').click(); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatRaffleSubNoticeOff').then((d) => d.cheeseChatRaffleSubNoticeOff === true)`), "'다시 보지 않기'를 고르면 다음부터 묻지 않는다");
    ok(await ext.until(`document.querySelector('[data-raffle-filters="result"] [data-filter="subscribersOnly"]').getAttribute('aria-pressed') === 'true'`) && (await obs.until(`document.querySelector('[data-obs-ctl="filter:subscribersOnly"]').getAttribute('aria-pressed') === 'true'`)), "OBS 조작 줄 '구독자만'이 이 추첨에 바로 적용된다");
    // 구독 개월은 '구독자만' 옆 ▾ 팝오버에서(줄 모양이 바뀌지 않는다). 상관없음이면 개월 칸 없음, '이상' → 개월 칸, 휠로 한 달.
    // 조작 줄 색은 OBS 배경을 따른다(어두운·밝은 카드·크로마키), 뽑을 인원은 칩으로 강조.
    const barTheme = `(() => { const bar = document.getElementById('cpObsControls'); const btn = getComputedStyle(bar.querySelector('[data-obs-ctl="remote"]')); const n = getComputedStyle(bar.querySelector('.cp-obs-ctl-count b')); const draw = getComputedStyle(bar.querySelector('[data-obs-ctl="draw"]')); return { bg: document.body.dataset.obsBg, bar: getComputedStyle(bar).backgroundColor, btn: btn.backgroundColor, text: btn.color, chip: getComputedStyle(bar.querySelector('.cp-obs-ctl-count')).borderTopColor + '/' + n.backgroundColor + '/' + n.borderTopLeftRadius + '/' + n.height + '/' + getComputedStyle(bar.querySelector('.cp-obs-ctl-count')).borderTopLeftRadius, draw: draw.backgroundColor }; })()`;
    const bgBefore = await obs.ev(`chrome.storage.local.get('cheeseChatRaffleObsBg').then((d) => d.cheeseChatRaffleObsBg || '')`);
    const themes = {};
    for (const bg of ["dark", "light", "chroma"]) {
      await obs.ev(`chrome.storage.local.set({ cheeseChatRaffleObsBg: '${bg}' }).then(() => 1)`);
      await obs.until(`document.body.dataset.obsBg === '${bg}'`, 3000);
      themes[bg] = await obs.ev(barTheme);
    }
    if (bgBefore) await obs.ev(`chrome.storage.local.set({ cheeseChatRaffleObsBg: '${bgBefore}' }).then(() => 1)`);
    else await obs.ev(`chrome.storage.local.remove('cheeseChatRaffleObsBg').then(() => 1)`);
    ok(themes.dark.bar === "rgb(22, 23, 26)" && themes.light.bar === "rgb(248, 249, 250)" && themes.light.btn === "rgb(255, 255, 255)" && themes.light.text === "rgb(33, 37, 41)" && themes.chroma.bar === "rgb(0, 177, 64)" && themes.chroma.btn === "rgb(30, 31, 35)" && themes.chroma.draw === "rgb(24, 25, 28)", `OBS 조작 줄 색이 어두운·밝은 카드·크로마키(초록 바탕, 불투명 단추, 잠긴 뽑기도 반투명 대신 불투명)를 따른다(${JSON.stringify(themes)})`);
    // − · 값 · + 는 둥근 막대 하나(테두리는 묶음에), 가운데 값은 초록 알약.
    // (이 시점은 구독자만이 켜져 있어 묶음 테두리는 빨강일 수 있다 → 바탕·모양만 본다)
    ok(themes.dark.chip.endsWith("/rgba(0, 0, 0, 0)/999px/28px/999px") && themes.chroma.chip.endsWith("/rgba(0, 0, 0, 0)/999px/28px/999px"), `뽑을 인원은 테두리 있는 둥근 막대(값 바탕 없음)(${themes.dark.chip} | ${themes.chroma.chip})`);
    const barBefore = await obs.ev(`Math.round(document.getElementById('cpObsControls').getBoundingClientRect().height)`);
    await obs.ev(`document.querySelector('[data-obs-menu="sub"]').click(); 1`);
    ok(await obs.until(`(() => { const pop = document.querySelector('#cpObsControls .cp-obs-ctl-pop'); const t = document.querySelector('[data-obs-menu="sub"]'); return !!pop && pop.getBoundingClientRect().bottom <= t.getBoundingClientRect().top + 1 && [...pop.querySelectorAll('[data-obs-ctl^="subMode:"]')].map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join() === '상관없음*,이상,이하,정확히' && !pop.querySelector('[data-obs-count="subMonths"]') && Math.round(document.getElementById('cpObsControls').getBoundingClientRect().height) === ${barBefore}; })()`), "OBS 조작 줄: '구독자만' ▾ 를 누르면 위로 구독 개월 팝오버(줄 높이는 그대로)");
    await obs.ev(`document.querySelector('[data-obs-ctl="subMode:min"]').click(); 1`);
    ok(await obs.until(`!!document.querySelector('.cp-obs-ctl-pop [data-obs-count="subMonths"]') && /^구독 \\d+개월 이상$/.test(document.querySelector('[data-obs-ctl="filter:subscribersOnly"]').textContent)`) && (await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.subMonthMode === 'min'`)), "구독 개월 '이상'을 고르면 이 추첨에 적용되고(단추 글자에 조건) 팝오버는 열린 채 개월 칸이 생긴다");
    const subBefore = await ext.ev(`window.__cheeseChatPollPage.state.raffle.filters.subMonths`);
    await obs.ev(`document.querySelector('[data-obs-count="subMonths"]').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); 1`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.subMonths === ${subBefore + 1}`) && (await obs.until(`document.querySelector('[data-obs-count="subMonths"] b').textContent === '${subBefore + 1}개월'`)), "구독 개월도 휠로 한 달씩");
    await obs.ev(`document.querySelector('[data-obs-ctl="subMode:any"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.subMonthMode === 'any'`);
    // 구독 티어(상관없음·1티어·2티어): 같은 팝오버, 리모컨 '구독 티어' 줄과 같은 값.
    await obs.ev(`document.querySelector('[data-obs-ctl="subTier:2"]').click(); 1`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.subTier === '2' && document.querySelector('[data-raffle-filters="result"] [data-sub-tier="2"]').getAttribute('aria-pressed') === 'true'`) && (await obs.until(`document.querySelector('[data-obs-ctl="filter:subscribersOnly"]').textContent === '구독자만(2티어)'`)), "OBS 조작 줄 구독 티어 '2티어' → 이 추첨에 적용, 리모컨 칩도 눌림, 단추 글자에 조건");
    ok(await ext.until(`/더 비싼 구독/.test(document.querySelector('[data-raffle-filters="result"] .cr-sub-note .cr-sub-note-tier')?.textContent || '')`), "2티어만이면 안내 줄에 한 줄 더(더 비싼 구독을 해야 응모하는 모양)");
    await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-sub-tier="any"]').click(); 1`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.subTier === 'any'`) && (await obs.until(`document.querySelector('[data-obs-ctl="filter:subscribersOnly"]').textContent === '구독자만'`)), "리모컨 구독 티어 '상관없음'");
    ok(await ext.ev(`!document.querySelector('[data-raffle-filters="result"] .cr-sub-note .cr-sub-note-tier')`), "상관없음으로 돌리면 2티어 안내 줄이 빠진다");
    await obs.ev(`document.querySelector('.cp-obs-card').click(); 1`);
    ok(await obs.until(`!document.querySelector('#cpObsControls .cp-obs-ctl-pop')`), "바깥을 누르면 구독 개월 팝오버가 닫힌다");
    // 채팅 없으면 다시 뽑기·한 명씩을 조작 줄에서(다시 뽑기를 켜야 한 명씩이 풀린다).
    // 고르는 칸은 직접 그린 목록(위로 펼침, 고른 값에 체크, 바깥을 누르면 닫힘).
    await obs.ev(`document.querySelector('[data-obs-menu="autoRedraw"]').click(); 1`);
    const menuOpen = await obs.ev(`(() => { const b = document.querySelector('[data-obs-menu="autoRedraw"]'); const list = b.parentElement.querySelector('.cp-obs-ctl-list'); if (!list) return null; return { up: list.getBoundingClientRect().bottom <= b.getBoundingClientRect().top + 1, items: [...list.querySelectorAll('button')].map((o) => o.textContent + (o.getAttribute('aria-selected') === 'true' ? '*' : '')), expanded: b.getAttribute('aria-expanded') }; })()`);
    ok(menuOpen && menuOpen.up && menuOpen.items.join() === "끔*,30초,1분,3분" && menuOpen.expanded === "true", `고르는 칸을 누르면 위로 목록(${JSON.stringify(menuOpen)})`);
    await obs.ev(`document.querySelector('.cp-obs-card').click(); 1`);
    ok(await obs.until(`!document.querySelector('#cpObsControls .cp-obs-ctl-list')`), "바깥을 누르면 목록이 닫힌다");
    await obs.ev(`document.querySelector('[data-obs-menu="autoRedraw"]').click(); 1`);
    await obs.until(`!!document.querySelector('[data-obs-ctl="pick:autoRedraw:30"]')`);
    await obs.ev(`document.querySelector('[data-obs-ctl="pick:autoRedraw:30"]').click(); 1`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.autoRedrawSec === 30`) && (await obs.until(`!document.querySelector('[data-obs-menu="seq"]').disabled && document.querySelector('[data-obs-menu="autoRedraw"]').textContent === '30초' && !document.querySelector('#cpObsControls .cp-obs-ctl-list')`)), "OBS 조작 줄에서 '채팅 없으면 다시 뽑기'를 바꾸고 한 명씩이 풀린다");
    await obs.ev(`document.querySelector('[data-obs-menu="autoRedraw"]').click(); 1`);
    await obs.until(`!!document.querySelector('[data-obs-ctl="pick:autoRedraw:0"]')`);
    await obs.ev(`document.querySelector('[data-obs-ctl="pick:autoRedraw:0"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.raffle.autoRedrawSec === 0`);
    // 참여자가 많을 때 '스크롤로 보기': 목록 높이를 정해 두고 그 안에서 스크롤. OBS 창을 눌러도 설정이 바뀌지 않는다.
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsListMode: 'scroll' }).then(() => 1)`);
    ok(await obs.until(`document.body.dataset.obsListScroll === '1' && getComputedStyle(document.querySelector('.cr-obs-entrant-list')).overflowY === 'auto' && /^\\d+px$/.test(getComputedStyle(document.querySelector('.cr-obs-entrant-list')).maxHeight)`), "'스크롤로 보기'면 참여자 목록은 정한 높이 안에서 스크롤");
    // 목록 높이는 창 높이를 따른다: 카드 아래 남는 만큼 늘고(줄 위 16px 여백까지), 창을 줄이면 같이 준다.
    const listAt = async (height) => {
      await call("Emulation.setDeviceMetricsOverride", { width: 900, height, deviceScaleFactor: 1, mobile: false }, obs.s);
      await wait(600);
      return obs.ev(`(() => { const l = document.querySelector('.cr-obs-entrant-list'); const zoom = Number(getComputedStyle(document.getElementById('cpObs')).zoom) || 1; const bar = document.getElementById('cpObsControls'); const view = innerHeight - (bar && !bar.hidden ? bar.getBoundingClientRect().height : 0); return { max: parseFloat(getComputedStyle(l).maxHeight), gap: Math.round(view - document.getElementById('cpObsCard').getBoundingClientRect().bottom - 16 * zoom), zoom }; })()`);
    };
    const tall = await listAt(1000);
    const short = await listAt(640);
    ok(tall.max - short.max >= 300 && tall.max > 176 && short.gap >= -1 && tall.gap >= -1 && tall.zoom === short.zoom, `'스크롤로 보기' 참여자 목록 높이가 창 높이를 따른다(${JSON.stringify({ tall, short })})`);
    await call("Emulation.clearDeviceMetricsOverride", {}, obs.s);
    await obs.ev(`document.querySelector('.cp-obs-card').click(); 1`);
    await wait(300);
    ok(await ext.ev(`chrome.storage.local.get('cheeseChatPollObsListMode').then((d) => d.cheeseChatPollObsListMode === 'scroll')`), "OBS 창을 눌러도 '참여자가 많을 때' 설정은 그대로");
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollObsListMode: 'shrink' }).then(() => 1)`);
    ok(await obs.until(`document.body.dataset.obsListScroll === '' && getComputedStyle(document.querySelector('.cr-obs-entrant-list')).maxHeight === 'none'`), "'작게 줄이기'로 돌리면 높이 제한 없음");
    // 조작 줄 [보기]: 참여자 많을 때·닫은 카드·카드 채팅은 리모컨 설정과 같은 저장값, 목록(모두·당첨자·참여자).
    const pickBar = async (menu, value) => {
      await obs.ev(`document.querySelector('[data-obs-menu="${menu}"]').click(); 1`);
      await obs.until(`!!document.querySelector('[data-obs-ctl="pick:${menu}:${value}"]')`);
      await obs.ev(`document.querySelector('[data-obs-ctl="pick:${menu}:${value}"]').click(); 1`);
    };
    await pickBar("obsList", "scroll");
    ok(await ext.until(`(async () => (await chrome.storage.local.get('cheeseChatPollObsListMode')).cheeseChatPollObsListMode === 'scroll' && document.querySelector('[data-obs-list="scroll"]').getAttribute('aria-pressed') === 'true')()`) && (await obs.until(`document.body.dataset.obsListScroll === '1' && document.querySelector('[data-obs-menu="obsList"]').textContent === '스크롤'`)), "OBS 조작 줄 [보기] '참여자 많을 때' → 리모컨 설정도 같이 바뀐다");
    await pickBar("obsList", "shrink");
    await pickBar("cardChats", "off");
    ok(await ext.until(`(async () => (await chrome.storage.local.get('cheeseChatRaffleObsCardChats')).cheeseChatRaffleObsCardChats === false && document.querySelector('[data-card-chats="off"]').getAttribute('aria-pressed') === 'true')()`), "OBS 조작 줄 [보기] '카드 채팅' → 리모컨 '당첨 시 카드에 채팅'과 같은 값");
    await pickBar("cardChats", "on");
    await ext.until(`chrome.storage.local.get('cheeseChatRaffleObsCardChats').then((d) => d.cheeseChatRaffleObsCardChats === true)`);
    await obs.ev(`document.querySelector('[data-obs-ctl="raffleShow:winners"]').click(); 1`);
    ok(await obs.until(`document.body.dataset.raffleShow === 'winners' && getComputedStyle(document.querySelector('.cr-obs-entrants')).display === 'none' && getComputedStyle(document.querySelector('.cr-obs-stage')).display !== 'none' && (window.__cheeseChatPollPage.state.raffle.winners.length > 0 || document.querySelector('.cr-obs-stage .cr-obs-empty')?.textContent === '아직 당첨자가 없습니다')`), "목록 '당첨자' → 참여자 명단을 숨기고 당첨자 칸만(아직 없으면 안내)");
    await obs.ev(`document.querySelector('[data-obs-ctl="raffleShow:entrants"]').click(); 1`);
    ok(await obs.until(`document.body.dataset.raffleShow === 'entrants' && getComputedStyle(document.querySelector('.cr-obs-stage')).display === 'none' && getComputedStyle(document.querySelector('.cr-obs-entrants')).display !== 'none' && document.querySelector('[data-obs-ctl="raffleShow:entrants"]').getAttribute('aria-pressed') === 'true'`), "리모컨 '참여자만' → OBS 창 안 당첨자 칸을 숨기고 조작 줄도 '참여자'");
    await obs.ev(`document.querySelector('[data-obs-ctl="raffleShow:all"]').click(); 1`);
    ok(await obs.until(`document.body.dataset.raffleShow === 'all' && getComputedStyle(document.querySelector('.cr-obs-entrants')).display !== 'none'`) && (await ext.until(`chrome.storage.local.get('cheeseChatRaffleObsList').then((d) => d.cheeseChatRaffleObsList === 'all')`)), "목록 '모두'로 돌린다");
    // 조작 줄 [대상] '이전 추첨 당첨자 제외'(리모컨 칩과 같은 값)
    const prevOn = await ext.ev(`window.__cheeseChatPollPage.state.raffle.filters.excludePrevious === true`);
    await obs.ev(`document.querySelector('[data-obs-ctl="filter:excludePrevious"]').click(); 1`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.excludePrevious === ${!prevOn} && document.querySelector('[data-raffle-filters="result"] [data-filter="excludePrevious"]').getAttribute('aria-pressed') === '${!prevOn}'`) && (await obs.until(`document.querySelector('[data-obs-ctl="filter:excludePrevious"]').getAttribute('aria-pressed') === '${!prevOn}'`)), "OBS 조작 줄 [대상] '이전 추첨 당첨자 제외' → 이 추첨에 바로(리모컨 칩도)");
    await obs.ev(`document.querySelector('[data-obs-ctl="filter:excludePrevious"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.excludePrevious === ${prevOn}`);
    // 옛 '두 창으로 따로'(split) 저장값은 모두로 읽는다: 'OBS 창 열기'는 창 하나.
    await ext.ev(`chrome.storage.local.set({ cheeseChatRaffleObsList: 'split' }).then(() => 1)`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffleList === 'all' && !/두 개/.test(document.getElementById('cpOpenObs').textContent)`) && (await obs.until(`document.body.dataset.raffleShow === 'all' && document.querySelector('[data-obs-ctl="raffleShow:all"]').getAttribute('aria-pressed') === 'true'`)), "옛 '두 창으로 따로' 저장값은 모두로(OBS 창 열기는 하나)");
    await ext.ev(`chrome.storage.local.set({ cheeseChatRaffleObsList: 'all' }).then(() => 1)`);
    // '따로 열기': 탭 줄 오른쪽 배경 단추 왼쪽 아이콘 둘(당첨자 창·참여자 창, 룰렛·사다리처럼 누르면 바로 열림). 조작 줄 메뉴·코너 아이콘은 없다.
    // ⚠ 예전에는 참여 줄 끝이었다.
    const popout0 = await obs.ev(`(() => { const box = document.querySelector('.cp-obs-tab-tools > .cr-obs-popouts'); if (!box) return null; const bg = document.getElementById('cpObsBgButton'); return { list: [...box.querySelectorAll('[data-raffle-popout]')].map((b) => b.dataset.rafflePopout + (b.hidden ? '(숨김)' : '')).join(), beforeBg: box.nextElementSibling === bg, h: Math.round(box.querySelector('button').getBoundingClientRect().height), bgH: Math.round(bg.getBoundingClientRect().height), inHow: !!document.querySelector('.cp-obs-how .cr-obs-popouts'), corner: !!document.getElementById('cpObsPopout'), noMenu: !document.querySelector('[data-obs-menu="openList"]') }; })()`);
    ok(popout0 && popout0.list === "winners,entrants" && popout0.beforeBg && popout0.h === popout0.bgH && !popout0.inHow && !popout0.corner && popout0.noMenu, `추첨 OBS 창 '따로 열기': 탭 줄 배경 단추 왼쪽 아이콘 둘(같은 높이), 참여 줄·코너 아이콘·메뉴 없음(${JSON.stringify(popout0)})`);
    await obs.ev(`document.querySelector('[data-raffle-popout="entrants"]').click(); 1`);
    ok(await ext.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').endsWith('&kind=raffle&list=entrants')))`), "참여자 아이콘을 누르면 참여자 창을 바로 연다(메뉴 없이)");
    ok(await obs.until(`document.body.dataset.raffleShow === 'winners' && getComputedStyle(document.querySelector('.cr-obs-entrants')).display === 'none' && document.querySelector('[data-raffle-popout="entrants"]').hidden && !document.querySelector('[data-raffle-popout="winners"]').hidden`, 4000), "참여자 창이 열려 있는 동안 이 창에서는 참여자 명단과 그 아이콘을 뺀다");
    await ext.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => /&list=(winners|entrants)$/.test(t.url || '')).map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
    ok(await obs.until(`document.body.dataset.raffleShow === 'all' && !document.querySelector('[data-raffle-popout="entrants"]').hidden`, 4000), "따로 연 참여자 창을 닫으면 참여자 명단이 다시 보인다");
    // 리모컨 당첨자 머리·참여자 줄의 '따로 열기'(룰렛과 같은 단추): 누르면 그 목록만 OBS 창으로, 참여자 줄은 접히지 않는다.
    const entrantsOpen0 = await ext.ev(`document.getElementById('crEntrantsBox').open`);
    await ext.ev(`document.querySelector('[data-raffle-popout-remote="entrants"]').click(); document.querySelector('[data-raffle-popout-remote="winners"]').click(); 1`);
    ok(await ext.until(`chrome.tabs.query({}).then((tabs) => ['winners', 'entrants'].every((v) => tabs.some((t) => (t.url || '').endsWith('&kind=raffle&list=' + v))))`) && (await ext.ev(`document.getElementById('crEntrantsBox').open === ${entrantsOpen0} && document.querySelector('[data-raffle-popout-remote="winners"]').classList.contains('cw-popout') && !!document.querySelector('#crWinnersSection .cp-voters-head [data-raffle-popout-remote="winners"]')`)), "리모컨 당첨자·참여자 '따로 열기'는 그 목록만 OBS 창으로 연다(참여자 줄은 그대로)");
    await ext.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => /&list=(winners|entrants)$/.test(t.url || '')).map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
    // ── 대화(1:1·1:N) ──────────────────────────────────────────────────
    await ext.ev(`document.querySelector('[data-kind-tab="talk"]').click(); 1`);
    ok(await ext.until(`!document.getElementById('ctPick').hidden && !document.getElementById('ctRecentSection').hidden && document.getElementById('ctTalkSection').hidden && document.getElementById('crResult').hidden && document.getElementById('cpHistorySection').hidden && document.getElementById('cpOpenObs').getAttribute('aria-label') === '대화 OBS 창 열기'`), "대화 탭: 상대 고르기·최근 채팅한 사람(추첨·지난 기록은 숨김), OBS 설정은 대화용");
    await live.ev(`(() => {
      const list = document.querySelector('._list_x');
      for (const uid of ['k1', 'k2']) {
        const row = document.createElement('div');
        row.className = 'live_chatting_list_item_x';
        row.dataset.fakeUid = uid;
        row.textContent = '가짜 대화 줄 ' + uid;
        row['__reactProps$fake'] = { children: { props: { chatMessage: { uid, profile: JSON.stringify({ userIdHash: uid }) } } } };
        list.prepend(row);
      }
      return 1;
    })()`);
    await sock([msg("k1", "첫 인사", "가짜대화하나"), msg("k2", "반가워요", "가짜대화둘"), msg("k3", "ㅎㅇ", "가짜대화셋")]);
    ok(await ext.until(`['가짜대화하나', '가짜대화둘', '가짜대화셋'].every((n) => [...document.querySelectorAll('#ctRecent li')].some((li) => li.textContent.includes(n))) && /대화 후보 [0-9]+명\\(최근 5분 채팅\\)/.test(document.getElementById('ctCounts').textContent)`), "리모컨이 열려 있으면 대화 후보(최근 채팅한 사람)를 모은다");
    // '무작위로 고를 때 조건' 칩은 추첨처럼 '포함'을 붙이고, '대화 후보로 볼 채팅 친 시간'에 '제한 없음'이 있다.
    ok(await ext.ev(`[...document.querySelectorAll('[data-talk-filter]')].map((b) => b.textContent).join() === '매니저 포함,구독자만,이미 대화한 사람 제외' && [...document.querySelectorAll('[data-talk-window]')].map((b) => b.textContent).join() === '1분,3분,5분,10분,30분,제한 없음'`), "대화 조건 칩은 '포함'을 붙이고, 후보 시간에 '제한 없음'");
    await ext.ev(`document.querySelector('[data-talk-window="0"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-talk-window="0"]').getAttribute('aria-pressed') === 'true' && /\\(시간 제한 없음\\)/.test(document.getElementById('ctCounts').textContent)`), "'제한 없음'을 고르면 후보 수에 '(시간 제한 없음)'");
    await ext.ev(`document.querySelector('[data-talk-window="5"]').click(); 1`);
    await ext.until(`/최근 5분 채팅/.test(document.getElementById('ctCounts').textContent)`);
    ok(await ext.ev(`document.querySelector('.cp-header h1').textContent === '채팅 대화' && document.title === '치즈 플래터 - 채팅 대화 리모컨' && document.querySelector('[data-kind-only="poll"].cp-header-hide').hidden`), "대화 탭: 머리 제목은 '채팅 대화', 결과 가리기는 숨김");
    {
      const counts = await ext.ev(`(() => { const p = document.getElementById('ctCounts'); const pills = [...p.querySelectorAll('.ct-count')]; const r = pills.map((x) => x.getBoundingClientRect()); const head = document.querySelector('#ctRecentSection h3'); return { n: pills.length, gap: r.length === 2 ? Math.round(r[1].left - r[0].right) : -1, nums: pills.map((x) => x.querySelector('strong')?.textContent), justify: getComputedStyle(p).justifyContent, sub: !!document.getElementById('ctRecentSub'), info: !!head.querySelector('.cp-info'), headText: head.firstChild.textContent.trim() }; })()`);
      ok(counts.n === 2 && counts.gap >= 0 && counts.gap <= 12 && counts.nums.every((x) => /^[0-9]+$/.test(x)) && !counts.sub && counts.info && counts.headText === '대화 후보', `대화 후보 수는 왼쪽에 모은 알약 두 개(숫자 굵게), 대화 후보 머리는 '?' 하나: ${JSON.stringify(counts)}`);
    }
    await ext.ev(`(() => { const s = document.getElementById('ctSearch'); s.value = '대화둘'; s.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    ok(await ext.ev(`[...document.querySelectorAll('#ctRecent li')].filter((li) => !li.hidden).every((li) => li.textContent.includes('가짜대화둘'))`), "닉네임 찾기로 목록을 거른다");
    await ext.ev(`(() => { const s = document.getElementById('ctSearch'); s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await ext.ev(`[...document.querySelectorAll('#ctRecent li')].find((li) => li.textContent.includes('가짜대화하나')).click(); 1`);
    ok(await ext.until(`!document.getElementById('ctTalkSection').hidden && document.querySelectorAll('#ctPartners .ct-partner').length === 1 && document.querySelector('#ctPartners .ct-partner-name').textContent.includes('가짜대화하나') && [...document.querySelectorAll('#ctRecent li')].find((li) => li.textContent.includes('가짜대화하나'))?.dataset.partner === '1'`), "최근 채팅한 사람을 누르면 대화 상대(1:1 칸)");
    // 리모컨에서 처음 상대를 고르면 아래에 대화 안내(1:1 대화가 아님) → '알겠어요'로 닫는다(다시 보지 않기 전까지 또 뜬다).
    ok(await ext.until(`(() => { const n = document.getElementById('ctTalkNotice'); return !n.hidden && n.textContent.includes('1:1 대화나 단톡방이 아니라') && n.textContent.includes('모두가 보는 채팅창'); })()`, 3000), "리모컨에서 대화를 시작하면 대화 안내가 뜬다");
    await ext.ev(`document.querySelector('[data-talk-notice="ok"]').click(); 1`);
    ok(await ext.ev(`document.getElementById('ctTalkNotice').hidden && chrome.storage.local.get('cheeseChatTalkNoticeHidden').then((d) => !d.cheeseChatTalkNoticeHidden)`), "'알겠어요'는 안내만 닫는다(다음에 또 뜬다)");
    ok(await live.until(`document.querySelectorAll('[data-cheese-talk-partner]').length === 1 && document.querySelector('[data-cheese-talk-partner]').dataset.fakeUid === 'k1'`, 3000), "치지직 채팅창에서 대화 상대 채팅 줄을 표시(보낸 사람 해시로)");
    // 채팅이 아직 없으면 글자 대신 점 세 개 말풍선(1:1 칸), 처음 상대를 고르면 대화 OBS 창도 열린다(기본 켬).
    ok(await ext.until(`document.querySelectorAll('#ctPartners .ct-chats li.ct-typing i').length === 3 && !/아직 채팅이 없어요/.test(document.getElementById('ctPartners').textContent)`), "채팅을 기다리는 1:1 칸은 점 세 개 말풍선");
    ok(await ext.ev(`document.getElementById('ctOpenObsOnPick').checked`) && (await ext.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').endsWith('&view=obs&kind=talk')))`, 5000)), "처음 대화 상대를 고르면 대화 OBS 창도 연다");
    await ext.ev(`document.querySelector('[data-talk-view="room"]').click(); 1`);
    ok(await ext.until(`(() => { const rows = [...document.querySelectorAll('#ctRoom .ct-msg.is-waiting')]; return rows.length === 1 && rows[0].querySelector('.ct-msg-name').textContent.includes('가짜대화하나') && rows[0].querySelectorAll('.ct-typing i').length === 3; })()`), "채팅을 기다리는 단톡방은 닉네임 + 점 세 개 말풍선");
    await ext.ev(`document.querySelector('[data-talk-view="cards"]').click(); 1`);
    ok(await ext.ev(`(() => { const e = document.getElementById('ctEnd'); return e.classList.contains('is-danger') && e.classList.contains('cr-prev-clear') && e.textContent === '대화 끝내기'; })()`), "대화 끝내기는 기억 지우기와 같은 붉은 테두리 단추");
    {
      const before = await ext.ev(`(() => { const e = document.getElementById('ctEnd'); const r = e.getBoundingClientRect(); return { w: Math.round(r.width), top: Math.round(r.top) }; })()`);
      await ext.ev(`document.getElementById('ctEnd').click(); 1`);
      await ext.until(`document.getElementById('ctEnd').classList.contains('is-confirm')`, 2000);
      await new Promise((r) => setTimeout(r, 300));
      const armed = await ext.ev(`(() => { const e = document.getElementById('ctEnd'); const r = e.getBoundingClientRect(); const out = { text: e.textContent, confirm: e.classList.contains('is-confirm'), w: Math.round(r.width), top: Math.round(r.top), bg: getComputedStyle(e).backgroundColor }; return out; })()`);
      ok(armed.confirm && armed.text === '정말 끝내기' && Math.abs(armed.w - before.w) <= 4 && armed.top === before.top && armed.bg === 'rgb(224, 49, 49)', `대화 끝내기를 한 번 누르면 같은 줄·같은 너비로 '정말 끝내기'(붉게 채움): ${JSON.stringify({ before, armed })}`);
      await ext.ev(`(() => { const e = document.getElementById('ctEnd'); clearTimeout(e._resetTimer); e.classList.remove('is-confirm'); e.textContent = e.dataset.plainText || '대화 끝내기'; delete e.dataset.plainText; return true; })()`);
    }
    // 읽어 주기: 켠 뒤에 들어온 상대 채팅만, 닉네임은 읽지 않는다(가짜 음성·가짜 목소리 목록으로 확인)
    await ext.ev(`(() => {
      window.__spoken = []; window.__hold = false; window.__pending = null;
      const voice = (name, voiceURI, localService) => ({ name, voiceURI, lang: 'ko-KR', localService });
      const voices = [voice('Grandma (한국어(대한민국))', 'gm', true), voice('Yuna', 'yuna', true), voice('Google 한국의', 'g', false), voice('Eddy (한국어(대한민국))', 'eddy', true), { ...voice('Samantha', 'sam', true), lang: 'en-US' }];
      window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      const fake = {
        speak(u) { window.__spoken.push({ text: u.text, voice: u.voice ? u.voice.name : '', pitch: u.pitch, volume: u.volume, rate: u.rate }); if (window.__hold) { window.__pending = u; return; } setTimeout(() => u.onend && u.onend(), 5); },
        cancel() { window.__pending = null; }, getVoices() { return voices; }, addEventListener() {},
      };
      Object.defineProperty(window, 'speechSynthesis', { value: fake, configurable: true });
      return 1;
    })()`);
    // 대화 읽어 주기는 처음부터 켬. 이 아래 시험은 끈 상태에서 켜는 흐름을 보므로 먼저 끈다.
    ok(await ext.until(`document.getElementById('cpTtsOn').checked && chrome.storage.local.get('cheeseChatTts').then((d) => d.cheeseChatTts?.sources?.talk !== false)`), "대화 읽어 주기는 처음부터 켜져 있다");
    await ext.ev(`document.getElementById('cpTtsOn').click(); 1`);
    ok(await ext.until(`!document.getElementById('cpTtsOn').checked && chrome.storage.local.get('cheeseChatTts').then((d) => d.cheeseChatTts?.sources?.talk === false)`), "끄면 꺼짐으로 저장");
    await sock([msg("k1", "켜기 전 채팅", "가짜대화하나")]);
    ok(await ext.until(`[...document.querySelectorAll('#ctPartners .ct-chats li')].some((li) => li.textContent.includes('켜기 전 채팅'))`), "상대 채팅이 대화 칸에 모인다");
    ok(await ext.ev(`document.querySelector('[data-kind-tab="talk"]').classList.contains('is-live')`), "대화 중이면(상대가 있으면) 리모컨 대화 탭에 빨간 점");
    const dotAt = await ext.ev(`(() => { const d = getComputedStyle(document.querySelector('[data-kind-tab="talk"]'), '::after'); return { right: parseFloat(d.right), top: parseFloat(d.top), ring: d.boxShadow !== 'none' }; })()`);
    ok(dotAt.right <= 2 && dotAt.top <= 2 && dotAt.ring, `빨간 점은 탭 모서리에 바탕색 테를 둘러(글자를 덜 가리게)(${JSON.stringify(dotAt)})`);
    const voiceMenu = await ext.ev(`(() => { const s = document.getElementById('cpTtsVoice'); return { tag: s.tagName, cls: s.className, items: [...s.querySelectorAll('.cp-select-list li')].map((li) => li.classList.contains('cp-select-divider') ? '|' : li.querySelector('span').textContent).join(','), label: s.querySelector('.cp-select-label').textContent, native: document.querySelectorAll('.cp-tts-settings select').length }; })()`);
    ok(voiceMenu.tag === "DIV" && voiceMenu.native === 0 && voiceMenu.items === "자동 (유나),Yuna,Eddy (한국어(대한민국)),|,Grandma (한국어(대한민국))" && voiceMenu.label === "자동 (유나)", `목소리는 직접 그린 펼침 메뉴: 이 컴퓨터 안 한국어 목소리만(온라인 Google 빼고) 발음 나은 순서, 그 밖의 목소리는 구분 줄 아래(${JSON.stringify(voiceMenu)})`);
    ok(await ext.ev(`!document.querySelector('[data-tts-source], [data-tts-name]') && document.getElementById('cpTtsFor').textContent === '대화 상대 채팅' && document.getElementById('cpTtsOn').getAttribute('aria-label') === '대화 상대 채팅 읽어 주기' && !document.getElementById('cpTtsOn').checked`), "읽을 채팅 칩·닉네임 읽기는 없고, 스위치는 지금 탭(대화) 것");
    await ext.ev(`document.getElementById('cpTtsOn').click(); 1`);
    // AI 목소리를 받지 않은 채로 켜면 받기 동의 창이 뜬다 → '나중에'(컴퓨터 목소리로 읽기)
    ok(await ext.until(`!document.getElementById('cpTtsModal').hidden`), "AI 목소리를 받지 않은 채로 켜면 받기 동의 창");
    await ext.ev(`document.querySelector('[data-tts-modal="later"]').click(); 1`);
    ok(await ext.until(`document.getElementById('cpTtsModal').hidden`), "'나중에'로 닫고 컴퓨터 목소리로 읽는다");
    ok(await ext.until(`chrome.storage.local.get('cheeseChatTts').then((d) => d.cheeseChatTts?.sources?.talk === true && !d.cheeseChatTts.sources.poll && !d.cheeseChatTts.sources.raffle && !('name' in d.cheeseChatTts))`), "대화 탭에서 켜면 대화 상대 채팅만 켜진다");
    await sock([msg("k1", "ㅋㅋㅋㅋㅋㅋㅋㅋ https://example.com/x 들려요?", "가짜대화하나"), msg("k2", "상대 아님", "가짜대화둘")]);
    ok(await ext.until(`window.__spoken.length === 1`) && (await ext.ev(`window.__spoken[0].text === '크크크크크 링크 들려요?' && window.__spoken[0].voice === 'Yuna' && window.__spoken[0].pitch === 1`)), `읽어 주기: 켠 뒤 상대 채팅만, 닉네임 없이, 웃음은 5개까지 소리로·링크 줄임, 첫 상대는 고른(자동=유나) 목소리(${JSON.stringify(await ext.ev(`window.__spoken`))})`);
    // 욕설 '삐'(기본 켬): 욕설 자리에서 끊어 '앞 → 삐 → 뒤'로 읽는다. 더 거를 말·거르지 않을 말, 끄면 그대로.
    await ext.ev(`(() => { window.__beeps = 0; const start = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.__beeps += 1; return start.apply(this, a); }; return 1; })()`);
    ok(await ext.ev(`document.querySelector('[data-tts-beep="on"]').getAttribute('aria-pressed') === 'true' && !document.getElementById('cpTtsBeepWords').hidden && document.querySelectorAll('.cp-tts-beep select').length === 0`), "욕설 기본은 '삐' 소리로(더 거를 말·거르지 않을 말 칸 보임)");
    await sock([msg("k1", "아 시1발 진짜", "가짜대화하나")]);
    ok(await ext.until(`window.__spoken.length === 3 && window.__spoken[1].text === '아' && window.__spoken[2].text === '진짜' && window.__beeps === 1`, 6000), `욕설 자리에서 끊어 '아 → 삐 → 진짜'(${JSON.stringify(await ext.ev(`[window.__spoken.slice(1).map((s) => s.text), window.__beeps]`))})`);
    // '삐'로 바꿀 말 추가: 적고 Enter → '직접 추가한 말' 칩(기본 목록은 보이지 않음), 칩을 누르면 끄고(그대로 읽음) 지우기 단추로 지운다.
    ok(await ext.ev(`!document.getElementById('cpTtsBeepSkip') && document.getElementById('cpTtsBeepFold').hidden && document.getElementById('cpTtsBeepList').hidden && document.getElementById('cpTtsBeepAddButton').textContent === '추가' && document.getElementById('cpTtsBeepInput').placeholder.startsWith("'삐'로 바꿀 말")`), "추가한 말이 없으면 '직접 추가한 말' 접기 단추도 숨김, 입력칸·'추가'");
    await ext.ev(`(() => { const i = document.getElementById('cpTtsBeepInput'); i.value = ' 가짜욕 , 가짜욕, 존나'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 1; })()`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatTts').then((d) => JSON.stringify(d.cheeseChatTts.beepAdd) === '["가짜욕"]' && d.cheeseChatTts.beep === true) && document.getElementById('cpTtsBeepInput').value === '' && !document.getElementById('cpTtsBeepList').hidden && document.querySelectorAll('#cpTtsBeepList [data-beep-toggle]').length === 1 && document.querySelector('[data-beep-toggle="가짜욕"]')?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('[data-beep-remove="가짜욕"]') && /^직접 추가한 말 1개/.test(document.getElementById('cpTtsBeepFold').textContent.trim())`), "Enter → 직접 추가한 말 칩 하나(겹침·기본 목록에 있는 말 빼고), 목록이 펼쳐진다");
    await sock([msg("k1", "가짜욕 해도 돼", "가짜대화하나")]);
    ok(await ext.until(`window.__spoken.at(-1).text === '해도 돼' && window.__beeps === 2`, 6000), `추가한 말도 '삐'(${JSON.stringify(await ext.ev(`[window.__spoken.at(-1).text, window.__beeps]`))})`);
    await ext.ev(`document.querySelector('[data-beep-toggle="가짜욕"]').click(); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatTts').then((d) => JSON.stringify(d.cheeseChatTts.beepOff) === '["가짜욕"]') && document.querySelector('[data-beep-toggle="가짜욕"]').getAttribute('aria-pressed') === 'false' && /끔 1/.test(document.getElementById('cpTtsBeepCount').textContent)`), "칩을 누르면 끈다(저장, '끔 1')");
    await sock([msg("k1", "가짜욕 그대로 존나", "가짜대화하나")]);
    ok(await ext.until(`window.__spoken.at(-1).text === '가짜욕 그대로' && window.__beeps === 3`, 6000), `끈 말은 그대로 읽고 기본 목록은 늘 '삐'(${JSON.stringify(await ext.ev(`[window.__spoken.at(-1).text, window.__beeps]`))})`);
    await ext.ev(`document.querySelector('[data-beep-remove="가짜욕"]').click(); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatTts').then((d) => d.cheeseChatTts.beepAdd.length === 0 && d.cheeseChatTts.beepOff.length === 0) && !document.querySelector('[data-beep-toggle="가짜욕"]') && document.getElementById('cpTtsBeepFold').hidden`), "지우기 단추로 지우면 목록·접기 단추가 사라진다");
    await ext.ev(`document.querySelector('[data-tts-beep="off"]').click(); 1`);
    ok(await ext.until(`document.getElementById('cpTtsBeepWords').hidden && chrome.storage.local.get('cheeseChatTts').then((d) => d.cheeseChatTts.beep === false)`), "'그대로 읽기'면 낱말 칸을 숨기고 저장");
    await sock([msg("k1", "씨발 그대로", "가짜대화하나")]);
    ok(await ext.until(`window.__spoken.at(-1).text === '씨발 그대로' && window.__beeps === 3`, 6000), "'그대로 읽기'면 욕설도 그대로 읽는다");
    await ext.ev(`document.querySelector('[data-tts-beep="on"]').click(); 1`);
    await ext.ev(`window.__spoken.length = 1; 1`);
    // 빠르기·음량은 휠로도, 음량은 막대(0~100%)
    await ext.ev(`document.querySelector('.cp-tts-volume').dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })); document.querySelector('[data-tts-step="rate"]').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatTts').then((d) => d.cheeseChatTts.volume === 0.95 && d.cheeseChatTts.rate === 1.1) && document.getElementById('cpTtsVolumeText').textContent === '95%' && document.getElementById('cpTtsVolume').type === 'range' && document.getElementById('cpTtsVolume').value === '95' && document.getElementById('cpTtsRate').textContent === '1.1배'`), "휠: 음량 5%↓(막대), 빠르기 0.1↑");
    ok(await ext.until(`(() => { const r = document.getElementById('cpTtsRateRange'); return r.type === 'range' && r.min === '0.5' && r.max === '2' && r.step === '0.1' && r.value === '1.1' && !document.querySelector('[data-tts-adjust^="rate"]'); })()`), `빠르기는 막대(0.5~2배, 0.1씩)(${await ext.ev(`[document.getElementById('cpTtsRateRange').value, document.activeElement?.id].join()`)})`);
    await ext.ev(`(() => { const r = document.getElementById('cpTtsRateRange'); r.value = '1.3'; r.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatTts').then((d) => d.cheeseChatTts.rate === 1.3) && document.getElementById('cpTtsRate').textContent === '1.3배'`), "빠르기 막대를 끌면 저장");
    await ext.ev(`(() => { const r = document.getElementById('cpTtsRateRange'); r.value = '1.1'; r.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    // 직접 읽기 탭: 스트리머가 적은 글을 읽어 주기 목소리로 읽는다(대화 탭과 따로).
    await ext.ev(`document.querySelector('[data-kind-tab="speak"]').click(); 1`);
    ok(await ext.until(`!document.getElementById('csSpeak').hidden && !document.getElementById('csPhrasesSection').hidden && document.getElementById('ctPick').hidden && document.querySelector('.cp-tts-settings').hidden && document.querySelector('.cp-header h1').textContent === 'TTS 말하기'`), "직접 읽기 탭: 따로 된 칸, 읽어 주기 칸은 숨김");
    ok(await ext.ev(`(() => { const left = document.getElementById('csSettingsLeft'), right = document.getElementById('csTts'); return !!left.querySelector('#csVoice') && !!left.querySelector('.cp-tts-builtin') && ['.cp-tts-beep', '.cp-tts-rate-field', '.cp-tts-volume-field'].every((sel) => right.querySelector(sel)) && !!document.getElementById('cpTtsRateRange').closest('#csSpeak') && document.getElementById('cpTtsBeepInput').placeholder === "'삐'로 바꿀 말 (예: 바보)"; })()`), "AI 목소리는 왼쪽 열(목소리 아래), 욕설·빠르기·음량은 오른쪽 열로 옮긴다(욕설 안내 글은 짧게)");
    ok(await ext.ev(`document.getElementById('csRead').disabled && document.getElementById('csCount').textContent === '0/1000' && !document.querySelector('#csSpeak select') && !!document.querySelector('#csVoice.cp-select')`), "빈 글이면 읽기 잠김, 목소리는 직접 그린 펼침 메뉴");
    ok(await ext.ev(`(() => { const st = document.getElementById('csStatus'); return !!document.getElementById('csCount').closest('#csSpeak > .cp-result-head') && st.textContent === '' && st.offsetHeight === 0; })()`), "글자 수는 제목 줄 오른쪽, 빈 안내 줄은 자리를 차지하지 않는다");
    ok(await ext.ev(`(() => { const st = document.getElementById('csStatus'); return st.previousElementSibling?.id === 'csEditor' && st.nextElementSibling?.classList.contains('cs-actions'); })()`), "안내 줄은 입력칸과 단추 줄 사이");
    ok(await ext.ev(`document.getElementById('cpHistorySection').hidden && getComputedStyle(document.getElementById('cpHistorySection')).display === 'none'`), "직접 읽기 탭에서는 '지난 투표' 카드를 숨긴다");
    ok(await ext.ev(`!!document.querySelector('#csPrev svg path[d="M3 20V4"]') && !!document.querySelector('#csNext svg path[d="M21 4v16"]')`), "이전·다음 문장은 lucide skip-back·skip-forward 아이콘");
    // 넓은 창: 직접 읽기 | 저장한 문장 두 열(오른쪽 설정 열은 숨김)
    await call("Emulation.setDeviceMetricsOverride", { width: 1300, height: 800, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(150);
    const speakCols = await ext.ev(`(() => { const a = document.getElementById('csSpeak').getBoundingClientRect(), b = document.getElementById('csPhrasesSection').getBoundingClientRect(); return { side: b.left >= a.right - 1, top: Math.abs(a.top - b.top) < 2, settingsHidden: getComputedStyle(document.querySelector('.cp-columns > .cp-col:last-child')).display === 'none' }; })()`);
    ok(speakCols.side && speakCols.top && speakCols.settingsHidden, `넓은 창: 저장한 문장은 둘째 열(${JSON.stringify(speakCols)})`);
    // 설정 칸 두 열: 상자가 넓으면 나란히, 좁으면 한 열
    const speakGrid = await ext.ev(`(() => { const box = document.getElementById('csSpeak'); const L = document.getElementById('csSettingsLeft'), R = document.getElementById('csTts'); const pos = () => { const a = L.getBoundingClientRect(), b = R.getBoundingClientRect(); return { side: b.left >= a.right && Math.abs(a.top - b.top) < 2, below: b.top >= a.bottom - 1 }; }; const wide = { w: Math.round(box.getBoundingClientRect().width), ...pos() }; box.style.width = '420px'; const narrow = pos(); box.style.width = ''; return { wide, narrow }; })()`);
    ok(speakGrid.wide.side && speakGrid.narrow.below, `설정 칸: 넓으면 두 열, 좁으면 한 열(${JSON.stringify(speakGrid)})`);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
    await ext.ev(`window.__spoken.length = 0; 1`);
    await ext.ev(`(() => { const t = document.getElementById('csText'); t.value = 'ㅋㅋ 오늘 방송 끝! 다음에 봐요'; t.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('csRead').click(); return 1; })()`);
    ok(await ext.until(`window.__spoken.length === 2 && window.__spoken[0].text === '크크 오늘 방송 끝!' && window.__spoken[1].text === '다음에 봐요'`, 4000), `읽기: 문장마다 나눠, 읽어 주기와 같은 다듬기로 읽는다(${JSON.stringify(await ext.ev(`window.__spoken.map((s) => s.text)`))})`);
    // 문장 저장 → 둘째 칸 목록에서 눌러 읽기 · 지우기(lucide x)
    await ext.until(`!document.getElementById('csText').readOnly`);
    await ext.ev(`document.getElementById('csSave').click(); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatSpeakPhrases').then((d) => JSON.stringify(d.cheeseChatSpeakPhrases) === JSON.stringify(['ㅋㅋ 오늘 방송 끝! 다음에 봐요'])) && document.querySelectorAll('#csPhrases .cs-phrase').length === 1 && document.getElementById('csPhrasesEmpty').hidden && document.getElementById('csSave').disabled`), "문장 저장: 목록에 넣고 저장(같은 글은 다시 저장하지 않음)");
    ok(await ext.ev(`(() => { const b = document.querySelector('[data-speak-remove="0"]'); return !!b.querySelector('svg path[d="M18 6 6 18"]') && !b.textContent.includes('$'); })()`), "지우기 단추는 lucide x 아이콘(글자 아님)");
    await ext.ev(`window.__spoken.length = 0; document.querySelector('[data-speak-phrase="0"]').click(); 1`);
    ok(await ext.until(`window.__spoken.map((s) => s.text).join('|') === '크크 오늘 방송 끝!|다음에 봐요'`, 4000), "저장한 문장을 누르면 읽는다");
    // 읽는 동안: 읽는 문장 강조·'읽는 중 n/m'·이전/다음·문장 눌러 그 문장부터(가짜 음성이 끝나지 않게 붙잡는다)
    await ext.until(`!document.getElementById('csText').readOnly`);
    await ext.ev(`window.__spoken.length = 0; window.__hold = true; (() => { const t = document.getElementById('csText'); t.value = '첫째 문장입니다. 둘째 문장입니다. 셋째 문장입니다.'; t.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('csRead').click(); return 1; })()`);
    ok(await ext.until(`window.__spoken.length === 1 && document.getElementById('csText').readOnly && document.querySelector('#csBackdrop mark.is-now')?.textContent === '첫째 문장입니다.' && document.querySelectorAll('#csBackdrop mark').length === 3 && document.getElementById('csRead').textContent.includes('읽는 중 1/3') && document.getElementById('csPrev').disabled && !document.getElementById('csNext').disabled`), `읽는 동안: 첫 문장 강조·읽는 중 1/3·이전 잠김(${await ext.ev(`JSON.stringify([window.__spoken.map((x) => x.text), document.getElementById('csText').readOnly, document.querySelectorAll('#csBackdrop mark').length, document.getElementById('csRead').textContent, document.querySelector('#csBackdrop mark.is-now')?.textContent, document.getElementById('csPrev').disabled, document.getElementById('csNext').disabled])`)})`);
    // 읽는 중에 읽기 단추를 누르면 일시 정지(▶ 일시 정지 1/3), 다시 누르면 이어 읽기(⏸ 읽는 중)
    await ext.ev(`document.getElementById('csRead').click(); 1`);
    ok(await ext.until(`(() => { const b = document.getElementById('csRead'); return b.classList.contains('is-paused') && b.textContent.includes('일시 정지 1/3') && getComputedStyle(b.querySelector('.cs-ico-play')).display !== 'none' && getComputedStyle(b.querySelector('.cs-ico-pause')).display === 'none' && !b.disabled; })()`), "읽는 중에 누르면 일시 정지(▶ 아이콘)");
    ok(await ext.ev(`(() => { const b = document.getElementById('csRead'); const rgb = (c) => { const v = c.match(/[0-9.]+/g).map(Number); return c.startsWith('color(') ? v.slice(0, 3).map((n) => n * 255) : v; }; const [r, g, bl] = rgb(getComputedStyle(b.querySelector('.cs-read-fill')).backgroundColor); const [br, , bb] = rgb(getComputedStyle(b).backgroundColor); return r > g && g > bl + 20 && br > bb; })()`), "일시 정지: 바탕·진행 막대가 주황 계열");
    await ext.ev(`document.getElementById('csRead').click(); 1`);
    ok(await ext.until(`(() => { const b = document.getElementById('csRead'); return !b.classList.contains('is-paused') && b.textContent.includes('읽는 중 1/3') && getComputedStyle(b.querySelector('.cs-ico-pause')).display !== 'none' && getComputedStyle(b.querySelector('.cs-ico-play')).display === 'none'; })()`), "다시 누르면 이어 읽기(⏸ 아이콘)");
    ok(await ext.ev(`(() => { const b = document.getElementById('csRead'); const bg = getComputedStyle(b).backgroundColor, fill = getComputedStyle(b.querySelector('.cs-read-fill')).backgroundColor; const green = (c) => { const v = c.match(/[0-9.]+/g).map(Number); const [r, g, bl] = c.startsWith('color(') ? v.map((n) => n * 255) : v; return g - Math.max(r, bl); }; return green(fill) > green(bg) + 20; })()`), "읽는 중: 진행 막대가 단추 바탕보다 진하다(브랜드 색이 더 짙다, 라이트·다크 공통)");
    ok(await ext.ev(`(() => { const s = document.getElementById('csStop'); return s.classList.contains('is-danger') && !!s.querySelector('svg rect'); })()`), "멈추기는 붉은 단추 + stop 아이콘");
    // 단추 줄은 늘 한 줄: 자리가 모자라면 ① 멈추기 → 아이콘만 ② 읽기 → 숫자만(읽는 중 1/3 에서 잰다)
    const fitRow = await ext.ev(`(() => { const box = document.getElementById('csSpeak'); const row = box.querySelector('.cs-actions'); const s = document.getElementById('csStop'), r = document.getElementById('csRead'); const at = (w) => { box.style.width = w; dispatchEvent(new Event('resize')); const kids = [...row.children]; return { oneRow: kids.every((k) => Math.abs(k.getBoundingClientRect().top - kids[0].getBoundingClientRect().top) < 4), inside: kids.at(-1).getBoundingClientRect().right <= row.getBoundingClientRect().right + 0.5 && row.getBoundingClientRect().right <= box.getBoundingClientRect().right, icon: s.classList.contains('is-icon'), compact: r.classList.contains('is-compact'), fits: r.scrollWidth <= r.clientWidth + 1, label: r.querySelector('.cs-read-label').innerText.trim(), help: s.dataset.help || '' }; }; const out = { wide: at('700px'), mid: at('470px'), narrow: at('413px') }; box.style.width = ''; dispatchEvent(new Event('resize')); out.aria = s.getAttribute('aria-label'); return out; })()`);
    ok(Object.values(fitRow).filter((v) => typeof v === 'object').every((v) => v.oneRow && v.inside && v.fits), `단추 줄은 어느 폭에서도 한 줄(모두 지우기가 내려가지 않음)(${JSON.stringify(fitRow)})`);
    ok(!fitRow.wide.icon && !fitRow.wide.compact && fitRow.wide.label === '읽는 중 1/3' && !fitRow.wide.help, "넓으면 멈추기·읽는 중 글자 그대로");
    ok(fitRow.mid.icon && !fitRow.mid.compact && fitRow.mid.help === '멈추기' && fitRow.aria === '멈추기', "모자라면 먼저 멈추기 글자를 빼고 stop 아이콘만(말풍선 '멈추기')");
    ok(fitRow.narrow.icon && fitRow.narrow.compact && fitRow.narrow.label === '1/3', "더 모자라면 읽기 단추는 숫자만(1/3)");
    await ext.ev(`document.getElementById('csNext').click(); 1`);
    ok(await ext.until(`window.__spoken.at(-1).text === '둘째 문장입니다.' && document.querySelector('#csBackdrop mark.is-now')?.textContent === '둘째 문장입니다.' && document.getElementById('csRead').textContent.includes('읽는 중 2/3')`), "다음 문장: 읽던 것을 끊고 둘째 문장");
    await ext.ev(`(() => { const t = document.getElementById('csText'); const pos = t.value.indexOf('셋째') + 2; t.setSelectionRange(pos, pos); t.dispatchEvent(new MouseEvent('click', { bubbles: true })); return 1; })()`);
    ok(await ext.until(`window.__spoken.at(-1).text === '셋째 문장입니다.' && document.querySelector('#csBackdrop mark.is-now')?.textContent === '셋째 문장입니다.' && document.getElementById('csNext').disabled`), "읽는 동안 문장을 누르면 그 문장부터 읽는다");
    await ext.ev(`document.getElementById('csPrev').click(); 1`);
    ok(await ext.until(`window.__spoken.at(-1).text === '둘째 문장입니다.'`), "이전 문장");
    await ext.ev(`window.__hold = false; document.getElementById('csStop').click(); 1`);
    ok(await ext.until(`!document.getElementById('csText').readOnly && !document.querySelector('#csBackdrop mark') && document.getElementById('csRead').textContent.trim() === '읽기' && document.getElementById('csStop').disabled`), "멈추기: 강조를 걷고 다시 고칠 수 있다");
    // 입력칸 높이: 글에 맞춰 커지되 창 높이 60% 이하, 맨 위에서 '목소리' 칸까지 한 화면(넘으면 안에서 스크롤)
    const grow = await ext.ev(`(() => { scrollTo(0, 0); const t = document.getElementById('csText'); const h0 = t.offsetHeight; t.value = '줄\\n'.repeat(80); t.dispatchEvent(new Event('input', { bubbles: true })); const h1 = t.offsetHeight; const voice = document.querySelector('#csSpeak .cs-settings').getBoundingClientRect().bottom; return { h0, h1, cap: Math.round(innerHeight * 0.6), voice: Math.round(voice), vh: innerHeight, scroll: getComputedStyle(t).overflowY }; })()`);
    ok(grow.h1 > grow.h0 && grow.h1 <= grow.cap + 1 && grow.voice <= grow.vh && grow.scroll === 'auto', `입력칸이 커지되 (두 열일 때) 설정 칸 전체가 한 화면에 들어온다(${JSON.stringify(grow)})`);
    // 화면을 내려 두면 몇 초 뒤 위로 튀어 오르지 않는다(다시 그릴 때 높이를 접었다 펴던 것)
    const keep = await ext.ev(`new Promise((done) => { const max = document.documentElement.scrollHeight - innerHeight; scrollTo(0, Math.max(0, max)); const y0 = scrollY; setTimeout(() => done({ y0, y1: scrollY, max }), 3500); })`);
    ok(keep.y0 === keep.y1, `내려 둔 화면이 위로 올라가지 않는다(${JSON.stringify(keep)})`);
    await ext.ev(`scrollTo(0, 0); 1`);
    await ext.ev(`document.getElementById('csClear').click(); 1`);
    ok(await ext.until(`document.getElementById('csText').value === '' && document.getElementById('csClear').disabled && document.getElementById('csText').offsetHeight < 140`), "모두 지우기(높이도 돌아온다)");
    await ext.ev(`document.querySelector('[data-speak-order="queue"]').click(); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatSpeak').then((d) => d.cheeseChatSpeak?.order === 'queue') && document.querySelector('[data-speak-order="queue"]').getAttribute('aria-pressed') === 'true'`), "읽는 순서(차례대로) 저장");
    await ext.ev(`document.querySelector('[data-speak-remove="0"]').click(); document.querySelector('[data-speak-order="now"]').click(); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatSpeakPhrases').then((d) => d.cheeseChatSpeakPhrases.length === 0) && !document.getElementById('csPhrasesEmpty').hidden`), "저장한 문장 지우기");
    // ── 항목 룰렛 탭: 직접 적은 항목을 넓이 비율대로 나눈 돌림판(치지직 탭이 고르고 리모컨·OBS 가 같은 자리에 멈춘다) ──
    await ext.ev(`document.querySelector('[data-kind-tab="wheel"]').click(); 1`);
    ok(await ext.until(`!document.getElementById('cwWheel').hidden && !document.getElementById('cwItemsSection').hidden && !document.getElementById('cwHistorySection').hidden && document.querySelector('.cp-header h1').textContent === '돌림판 룰렛' && document.querySelector('.cp-tts-settings').hidden && document.getElementById('ctPick').hidden && document.getElementById('csSpeak').hidden`), "룰렛 탭: 돌림판·결과 기록·항목 표, 읽어 주기 칸은 숨김");
    ok(await ext.ev(`(() => { const items = document.getElementById('cwItemsSection'); return items.closest('.cp-col') === document.querySelector('.cp-columns > .cp-col:last-child') && document.getElementById('cpOpenObs').hidden && !document.querySelector('#cwItemsSection select') && !!document.querySelector('#cwListsPop #cwListSelect.cp-select') && !document.querySelector('#cwItemsSection .cw-lists'); })()`), "항목 표는 오른쪽 열, 저장한 목록은 머리줄 팝오버(직접 그린 펼침 메뉴)");
    await ext.ev(`document.getElementById('cwListsButton').click(); 1`);
    ok(await ext.until(`(() => { const p = document.getElementById('cwListsPop'), b = document.getElementById('cwListsButton'); if (p.hidden) return false; const r = p.getBoundingClientRect(); return b.getAttribute('aria-expanded') === 'true' && r.top >= b.getBoundingClientRect().bottom && r.left >= 0 && r.right <= innerWidth + 1 && document.getElementById('cwListSave').getBoundingClientRect().height > 0; })()`), "'저장한 목록' 단추를 누르면 아래로 팝오버(창 안)");
    await ext.ev(`document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); 1`);
    ok(await ext.until(`document.getElementById('cwListsPop').hidden`), "바깥을 누르면 닫는다");
    ok(await ext.ev(`document.getElementById('cwListDelete').classList.contains('is-danger') && document.getElementById('cwListNew').closest('.cw-items-head') && (() => { const add = document.getElementById('cwAdd').getBoundingClientRect(), row = document.querySelector('.cw-add-row').getBoundingClientRect(), n = document.getElementById('cwListNew').getBoundingClientRect(), h = document.querySelector('.cw-items-head').getBoundingClientRect(); return Math.abs(add.width - row.width) < 2 && Math.abs(n.right - h.right) < 2; })() && document.getElementById('cwListNew').textContent.trim() === '모두 지우기' && !!document.getElementById('cwOpenObs').closest('#cpObsRow')`), "목록 지우기는 붉은 단추, 모두 지우기는 항목 머리 오른쪽 끝·항목 추가는 폭 전체, 룰렛 OBS 창 열기는 OBS 줄");
    ok(await ext.ev(`document.querySelectorAll('#cwItems .cw-item').length === 2 && document.getElementById('cwSpin').disabled && !!document.querySelector('#cwStage .cw-stage-empty')`), "처음: 빈 항목 두 줄, 돌리기 잠김");
    // 이름·넓이 적기: 3 : 1 : 0.01 → 74.8% · 24.9% · 0.25%
    await ext.ev(`(() => {
      const set = (row, field, value) => { const input = document.querySelectorAll('#cwItems .cw-item')[row].querySelector('[data-wheel-field="' + field + '"]'); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); };
      document.getElementById('cwAdd').click();
      set(0, 'label', '가짜점심'); set(0, 'weight', '3'); set(0, 'command', '!점심');
      set(1, 'label', '가짜저녁');
      set(2, 'label', '가짜미션'); set(2, 'weight', '0.01');
      return 1; })()`);
    const pcts = await ext.ev(`[...document.querySelectorAll('#cwItems .cw-pct')].map((n) => n.textContent)`);
    ok(JSON.stringify(pcts) === JSON.stringify(["74.8%", "24.9%", "0.25%"]), `넓이 비율: 숫자 비율을 %로(1% 미만은 소수 둘째 자리)(${JSON.stringify(pcts)})`);
    ok(await ext.until(`!!document.querySelector('#cwStage .cp-roulette.is-preview') && document.querySelectorAll('#cwStage .cp-roulette-slice').length === 3 && !document.getElementById('cwSpin').disabled`), "이름 있는 항목이 둘 이상이면 미리보기 돌림판·돌리기");
    ok(await ext.ev(`(() => { const c = [...document.querySelectorAll('#cwStage .cp-roulette-slice')].map((n) => n.style.getPropertyValue('--c-dark')); return c.every((x, i) => x && x !== c[(i + 1) % c.length]); })()`), "이웃한 칸(마지막·첫 칸 포함)은 다른 색");
    ok(await ext.ev(`[...document.querySelectorAll('#cwStage .cp-roulette-slice')].map((n) => n.getAttribute('data-help')).join('|') === '가짜점심 · 74.8%|가짜저녁 · 24.9%|가짜미션 · 0.25%' && document.querySelectorAll('#cwStage .cp-roulette-mount circle').length === 1`), "칸 말풍선은 이름·비율, 바늘 위 둥근 받침은 없다");
    const tipAtSlice = await ext.ev(`(() => { const p = document.querySelector('#cwStage .cp-roulette-slice'); const r = p.getBoundingClientRect(); const x = Math.round(r.left + r.width * 0.7), y = Math.round(r.top + r.height * 0.3); p.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: x, clientY: y })); const t = document.getElementById('cpTooltip').getBoundingClientRect(); const out = { text: document.getElementById('cpTooltip').textContent, dx: Math.round(t.left - x), dy: Math.round(t.top - y) }; p.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); return out; })()`);
    ok(tipAtSlice.text === '가짜점심 · 74.8%' && Math.abs(tipAtSlice.dx) < 40 && Math.abs(tipAtSlice.dy) < 40, `칸 말풍선은 마우스 근처에(${JSON.stringify(tipAtSlice)})`);
    ok(await ext.ev(`(() => { document.getElementById('cwListsButton').click(); const s = document.getElementById('cwListSelect'); const out = s.getBoundingClientRect().width < 260 && s.closest('.cw-lists-row').getBoundingClientRect().width > 300; document.getElementById('cwListsButton').click(); return out; })()`), "저장한 목록 메뉴는 내용 폭(줄 전체로 늘지 않는다)");
    ok(await ext.until(`chrome.storage.local.get('cheeseChatWheel').then((d) => d.cheeseChatWheel?.items?.length === 3 && d.cheeseChatWheel.items[2].weight === 0.01 && d.cheeseChatWheel.items[0].command === '!점심')`), "항목은 이 브라우저에 저장");
    // 휠로 넓이: 1 → 2(위로), Shift 면 10씩
    await ext.ev(`(() => { const input = document.querySelectorAll('#cwItems .cw-weight')[1]; input.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); return 1; })()`);
    ok(await ext.until(`document.querySelectorAll('#cwItems .cw-weight')[1].value === '2'`), "넓이 칸 휠로 1씩");
    // macOS 는 Shift+휠을 가로(deltaX)로 보낸다 → 그래도 10배
    await ext.ev(`(() => { const input = document.querySelectorAll('#cwItems .cw-weight')[1]; input.dispatchEvent(new WheelEvent('wheel', { deltaX: -100, deltaY: 0, shiftKey: true, bubbles: true, cancelable: true })); return 1; })()`);
    ok(await ext.until(`document.querySelectorAll('#cwItems .cw-weight')[1].value === '12'`), "Shift+휠(가로 휠로 와도) 10씩");
    await ext.ev(`(() => { const input = document.querySelectorAll('#cwItems .cw-weight')[1]; input.dispatchEvent(new WheelEvent('wheel', { deltaX: 100, deltaY: 0, shiftKey: true, bubbles: true, cancelable: true })); return 1; })()`);
    await ext.until(`document.querySelectorAll('#cwItems .cw-weight')[1].value === '2'`);
    await ext.ev(`(() => { const input = document.querySelectorAll('#cwItems .cw-weight')[1]; input.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })); return 1; })()`);
    ok(await ext.until(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => r.wheel.items.map((i) => i.weight).join() === '3,1,0.01')`), "고친 항목은 치지직 탭에도(0.25초 묶음)");
    // 돌리기: 치지직 탭이 고르고 다 돌면 결과·꽃가루, 결과 기록
    await ext.ev(`document.getElementById('cwSpin').click(); 1`);
    ok(await ext.until(`!!document.querySelector('#cwStage .cp-roulette:not(.is-preview)') && document.getElementById('cwSpin').disabled && document.querySelector('[data-kind-tab="wheel"]').classList.contains('is-live')`), "돌리는 동안: 돌리기 잠김, 룰렛 탭에 진행 점");
    ok(await ext.ev(`document.querySelector('[data-kind-tab="talk"]').classList.contains('is-live') === (window.__cheeseChatPollPage.state.talk?.partners?.length > 0) && !document.querySelector('[data-kind-tab="speak"]').classList.contains('is-live')`), "대화 탭 진행 점은 대화 중(상대가 있을 때)만, 직접 읽기 탭에는 찍지 않는다");
    ok(await ext.until(`document.querySelector('#cwStage .cp-roulette.is-done') && document.querySelectorAll('#cwHistory li').length === 1 && !document.getElementById('cwSpinNext').hidden && document.getElementById('cwSpinLabel').textContent === '다시 돌리기'`, 9000), "다 돌면 결과·결과 기록 1, 당첨 항목 빼고 다시");
    const wheelFirst = await ext.ev(`document.querySelector('#cwStage .cp-roulette-name').textContent`);
    ok((await ext.ev(`document.querySelector('#cwStage .cp-roulette-hub-text').textContent`)) === wheelFirst, "가운데 단추에는 당첨 항목 이름 전체(줄여서라도)");
    ok(["가짜점심", "가짜저녁", "가짜미션"].includes(wheelFirst) && (await ext.ev(`document.querySelector('#cwHistory li strong').textContent`)) === wheelFirst, `결과 이름이 기록에 남는다(${wheelFirst})`);
    // 당첨 항목 빼고 다시 → 뺀 항목 표시·되돌리기
    await ext.ev(`document.getElementById('cwSpinNext').click(); 1`);
    ok(await ext.until(`document.querySelectorAll('#cwItems .cw-item.is-removed').length === 1 && document.querySelector('#cwItems .cw-item.is-removed .cw-label').value === ${JSON.stringify(wheelFirst)} && document.querySelector('#cwItems .cw-item.is-removed .cw-pct').textContent === '빠짐' && document.getElementById('cwRestore').textContent.includes('(1)')`), "당첨 항목 빼고 다시: 뺀 항목은 '빠짐'");
    ok(await ext.until(`document.querySelectorAll('#cwStage .cp-roulette-slice').length === 2 && document.querySelector('#cwStage .cp-roulette.is-done') && document.querySelectorAll('#cwHistory li').length === 2`, 9000), "남은 두 항목으로 돌아 기록 2");
    ok(await ext.ev(`document.querySelector('#cwStage .cp-roulette-name').textContent !== ${JSON.stringify(wheelFirst)}`), "뺀 항목은 다시 뽑히지 않는다");
    // OBS 룰렛 창: 같은 결과·넓이 목록·조작 줄
    const wobs = await attach();
    await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs&kind=wheel` }, wobs.s);
    ok(await wobs.until(`document.body.dataset.obsKind === 'wheel' && !!document.querySelector('.cp-obs-roulette .cp-roulette.is-done') && document.querySelectorAll('.cw-obs-items li').length === 3 && document.querySelectorAll('.cw-obs-items li.is-removed').length === 1 && document.querySelectorAll('.cw-obs-recent-list li').length === 2 && [...document.querySelectorAll('#cpObsControls [data-obs-ctl]')].some((b) => b.dataset.obsCtl === 'wheelSpin' && b.textContent.includes('다시 돌리기')) && [...document.querySelectorAll('#cpObsControls [data-obs-ctl]')].some((b) => b.dataset.obsCtl === 'wheelRestore')`), "OBS 룰렛 창: 같은 결과·항목 목록(뺀 항목은 흐리게 남김)·최근 결과 2개·조작 줄(다시 돌리기·되돌리기)");
    ok(await wobs.ev(`document.title === '치즈 플래터 - 돌림판 룰렛 OBS' && document.querySelectorAll('.cp-roulette-slice').length === 2 && getComputedStyle(document.querySelector('.cw-obs-items li.is-removed')).opacity < 0.6`), "뺀 항목은 돌림판에서 빠지고 목록에서는 흐리게, 창 제목");
    // 결과가 3개보다 많으면 최근 3개만, 나머지는 '+N개' 팝오버
    await wobs.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => { const old = Date.now() - 60000; r.wheel.history = [1, 2, 3, 4, 5].map((n) => ({ id: 100 - n, at: old - n * 1000, label: '가짜결과' + n, command: '' })); window.__cheeseChatPollPage.accept(r); return 1; })`);
    ok(await wobs.until(`document.querySelectorAll('.cw-obs-recent-list li').length === 3 && document.querySelector('.cw-obs-more')?.textContent === '+2개' && document.querySelector('.cw-obs-history-pop').hidden && !!document.querySelector('.cw-obs-recent > .cw-obs-more-row .cw-obs-more')`), "최근 결과 3개 + 상자 아래쪽 '+2개'");
    await wobs.ev(`document.querySelector('.cw-obs-more').click(); 1`);
    ok(await wobs.until(`!document.querySelector('.cw-obs-history-pop').hidden && document.querySelectorAll('.cw-obs-history-pop li').length === 5`), "'+N개'를 누르면 전체 결과 팝오버");
    await wobs.ev(`document.body.click(); 1`);
    ok(await wobs.until(`document.querySelector('.cw-obs-history-pop').hidden`), "밖을 누르면 닫힌다");
    ok((await wobs.ev(`document.querySelector('.cp-roulette-name').textContent`)) === (await ext.ev(`document.querySelector('#cwStage .cp-roulette-name').textContent`)), "리모컨과 OBS 창이 같은 항목에 멈춘다");
    ok(await wobs.ev(`[...document.querySelectorAll('.cw-obs-items li:not(.is-removed) b')].every((b) => /%$/.test(b.textContent)) && document.querySelector('.cw-obs-items li.is-removed b').textContent === '빠짐'`), "OBS 목록은 넓이 비율, 뺀 항목은 '빠짐'");
    // 항목에 마우스를 올리면 그 칸이 커지고(맞물림), 칸 말풍선은 칸 색 점·배경에 맞춘 색
    const hotObs = await wobs.ev(`new Promise((done) => { const row = document.querySelector('.cw-obs-items li[data-slice]'); row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); const slice = document.querySelector('.cp-roulette-slice[data-slice="' + row.dataset.slice + '"]'); const other = [...document.querySelectorAll('.cp-roulette-slice')].find((n) => n !== slice); setTimeout(() => done(slice), 250); }).then((slice) => { const row = document.querySelector('.cw-obs-items li.is-hot'); const other = [...document.querySelectorAll('.cp-roulette-slice')].find((n) => n !== slice); const out = { row: !!row, slice: slice.classList.contains('is-hot'), transform: getComputedStyle(slice).transform, hotOpacity: getComputedStyle(slice).opacity, otherOpacity: getComputedStyle(other).opacity }; document.body.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); out.off = !document.querySelector('.is-hot'); slice.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: 200, clientY: 200 })); const tip = document.getElementById('cpTooltip'); out.tip = tip.classList.contains('is-slice') && getComputedStyle(tip).backgroundColor; return out; })`);
    ok(hotObs.row && hotObs.slice && hotObs.off && hotObs.transform === 'none' && hotObs.hotOpacity === '1' && Number(hotObs.otherOpacity) < 0.5 && /^rgba?\(20, 21, 23/.test(String(hotObs.tip)),
      `OBS 항목 호버 → 그 칸은 그대로(모양 안 바뀜)·나머지 칸은 흐리게, 칸 말풍선은 어두운 배경에 어두운 말풍선 ${JSON.stringify(hotObs)}`);
    // 넓은 창: 옆 칸은 한 열(좁게)이라 돌림판이 크다. 낮은 창에서 항목이 다 안 들어가면 두 열.
    await call("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, wobs.s);
    await wait(500);
    const wheelWide = await wobs.ev(`(() => { const side = document.querySelector('.cw-obs-side').getBoundingClientRect(), stage = document.querySelector('.cw-obs-roulette .cp-roulette-stage').getBoundingClientRect(); return { two: document.querySelector('.cw-obs').classList.contains('is-two-col'), side: Math.round(side.width), stage: Math.round(stage.width) }; })()`);
    ok(!wheelWide.two && wheelWide.side <= 345 && wheelWide.stage > 540, `넓은 창: 옆 칸 한 열, 돌림판이 크다 ${JSON.stringify(wheelWide)}`);
    await call("Emulation.clearDeviceMetricsOverride", {}, wobs.s);
    // OBS 조작 줄 '뺀 항목 되돌리기' → 리모컨에도
    await wobs.ev(`document.querySelector('#cpObsControls [data-obs-ctl="wheelRestore"]').click(); 1`);
    ok(await ext.until(`!document.querySelector('#cwItems .cw-item.is-removed') && document.getElementById('cwRestore').hidden`), "OBS 조작 줄에서 되돌리면 리모컨에도");
    ok(await wobs.until(`document.querySelectorAll('.cw-obs-items li').length === 3 && !document.querySelector('.cw-obs-items li.is-removed') && !!document.querySelector('.cp-roulette.is-preview')`), "되돌리면 OBS 도 새 항목으로 그린 돌림판");
    await call("Target.closeTarget", { targetId: wobs.targetId }).catch(() => {});
    await ext.ev(`document.getElementById('cwOpenObs').click(); 1`);
    ok(await ext.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').endsWith('&view=obs&kind=wheel')))`, 5000), "항목 머리 'OBS 창 열기'는 룰렛 OBS 창");
    await ext.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => (t.url || '').endsWith('&view=obs&kind=wheel')).map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
    // 목록 저장·새로 적기·불러오기(되돌리기)
    await ext.ev(`(() => { const name = document.getElementById('cwListName'); name.value = '가짜 메뉴'; name.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('cwListSave').click(); return 1; })()`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatWheelLists').then((d) => d.cheeseChatWheelLists?.length === 1 && d.cheeseChatWheelLists[0].name === '가짜 메뉴' && d.cheeseChatWheelLists[0].items.length === 3) && document.querySelector('#cwListSelect .cp-select-label').textContent.includes('가짜 메뉴')`), "목록 저장(이름 있는 항목만)");
    await ext.ev(`document.getElementById('cwListNew').click(); 1`);
    ok(await ext.until(`document.getElementById('cwListNew').textContent === '한 번 더 누르면 모두 지워요' && document.getElementById('cwListNew').classList.contains('is-danger') && [...document.querySelectorAll('#cwItems .cw-label')].map((i) => i.value).join() === '가짜점심,가짜저녁,가짜미션'`), "모두 지우기: 한 번 누르면 묻는다(붉은 단추)");
    await ext.ev(`document.getElementById('cwListNew').click(); 1`);
    ok(await ext.until(`[...document.querySelectorAll('#cwItems .cw-label')].every((i) => i.value === '') && document.querySelectorAll('#cwItems .cw-item').length === 2 && (() => { const u = document.getElementById('cwItemsUndo'); return !u.hidden && u.getBoundingClientRect().right <= document.getElementById('cwListNew').getBoundingClientRect().left; })()`), "두 번 누르면 비우고, '되돌리기'는 모두 지우기 왼쪽");
    await wait(10500);
    ok(await ext.ev(`!document.getElementById('cwItemsUndo').hidden`), "되돌리기는 시간이 지나도 남는다");
    await ext.ev(`document.getElementById('cwItemsUndo').click(); 1`);
    ok(await ext.until(`[...document.querySelectorAll('#cwItems .cw-label')].map((i) => i.value).join() === '가짜점심,가짜저녁,가짜미션' && document.getElementById('cwItemsUndo').hidden`), "되돌리기 → 지운 항목이 돌아온다");
    await ext.ev(`document.getElementById('cwListNew').click(); document.getElementById('cwListNew').click(); 1`);
    await ext.until(`!document.getElementById('cwItemsUndo').hidden`);
    await ext.ev(`(() => { const i = document.querySelector('#cwItems .cw-label'); i.value = '가짜새것'; i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    ok(await ext.until(`document.getElementById('cwItemsUndo').hidden`), "새 항목을 적으면 되돌리기는 사라진다");
    await ext.ev(`(() => { const s = document.getElementById('cwListSelect'); s.querySelector('.cp-select-button').click(); s.querySelector('.cp-select-item[data-value="가짜 메뉴"]').click(); return 1; })()`);
    ok(await ext.until(`[...document.querySelectorAll('#cwItems .cw-label')].map((i) => i.value).join() === '가짜점심,가짜저녁,가짜미션'`), "저장한 목록을 고르면 그 항목으로");
    // 긴 이름: 가운데 단추에 세 줄까지 줄을 바꿔 넣고, 글자는 판 폭의 3.2% 보다 작아지지 않는다
    await ext.ev(`(() => { const set = (row, field, value) => { const input = document.querySelectorAll('#cwItems .cw-item')[row].querySelector('[data-wheel-field="' + field + '"]'); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); }; set(0, 'label', '가짜 파인애플 민트초코 피자 먹기 도전'); set(0, 'weight', '1000000'); return 1; })()`);
    await wait(600);
    await ext.ev(`document.getElementById('cwSpin').click(); 1`);
    ok(await ext.until(`document.querySelector('#cwStage .cp-roulette.is-done')?.querySelector('.cp-roulette-hub-text')?.textContent === '가짜 파인애플 민트초코 피자 먹기 도전'`, 9000), "긴 이름도 가운데 단추에 전체(줄여서)");
    const hubFit = await ext.ev(`(() => { const t = document.querySelector('#cwStage .cp-roulette-hub-text'); const stage = t.closest('.cp-roulette-stage'); const size = parseFloat(getComputedStyle(t).fontSize); return { size: Math.round(size * 10) / 10, minPx: Math.round(stage.clientWidth * 0.032 * 10) / 10, lines: Math.round(t.scrollHeight / (size * 1.12)), hubH: t.parentElement.clientHeight, h: t.scrollHeight, bg: getComputedStyle(t.parentElement).backgroundImage.includes('255, 106, 19') }; })()`);
    ok(hubFit.size >= hubFit.minPx && hubFit.lines >= 2 && hubFit.lines <= 3 && hubFit.h <= hubFit.hubH && hubFit.bg, `긴 이름은 여러 줄로, 글자는 너무 작아지지 않는다·주황 단추(${JSON.stringify(hubFit)})`);
    await ext.ev(`document.getElementById('cwHistoryClear').click(); document.getElementById('cwHistoryClear').click(); 1`);
    ok(await ext.until(`document.querySelectorAll('#cwHistory li').length === 0 && !document.getElementById('cwHistoryEmpty').hidden`), "결과 기록 모두 지우기(두 번 눌러)");
    // 설정 불러오기처럼 저장값만 바뀌어도 리모컨이 받아 치지직 탭에 보낸다
    await ext.ev(`chrome.storage.local.set({ cheeseChatWheel: { items: [{ id: 'imp1', label: '가짜불러온1', command: '', weight: 1 }, { id: 'imp2', label: '가짜불러온2', command: '', weight: 2 }], list: '' } }).then(() => 1)`);
    ok(await ext.until(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => r.wheel.items.map((i) => i.label).join() === '가짜불러온1,가짜불러온2') && [...document.querySelectorAll('#cwItems .cw-label')].map((i) => i.value).join() === '가짜불러온1,가짜불러온2'`, 5000), "저장값이 바뀌면(설정 불러오기) 리모컨 표와 치지직 탭에도");
    // 항목이 많아도(16개) OBS 옆 칸은 한 열·목록만 스크롤, 돌림판은 창 높이만큼. 크로마키에서는 바늘·단추 테가 초록이 아니다.
    {
      const many = Array.from({ length: 16 }, (_, i) => ({ id: 'm' + i, label: '가짜많은' + (i + 1), command: '', weight: i === 3 ? 30 : 1 }));
      await ext.ev(`chrome.storage.local.set({ cheeseChatWheel: { items: ${JSON.stringify(many)}, list: '' } }).then(() => 1)`);
      await ext.until(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => r.wheel.items.length === 16)`);
      const mobs = await attach();
      await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs&kind=wheel` }, mobs.s);
      await call("Emulation.setDeviceMetricsOverride", { width: 1000, height: 600, deviceScaleFactor: 1, mobile: false }, mobs.s);
      ok(await mobs.until(`document.querySelectorAll('.cw-obs-items li').length === 16`), "OBS 창에 16개");
      await wait(600);
      const lay = await mobs.ev(`(() => { const list = document.querySelector('.cw-obs-items'); const stage = document.querySelector('.cw-obs-roulette .cp-roulette-stage').getBoundingClientRect(); return { cols: getComputedStyle(list).gridTemplateColumns.split(' ').length, scroll: list.scrollHeight > list.clientHeight + 4, stage: Math.round(stage.width), fit: window.__cheeseChatPollPage.state.obsFit, bottom: Math.round(document.querySelector('.cw-obs-side').getBoundingClientRect().bottom), ih: innerHeight }; })()`);
      ok(lay.cols === 1 && lay.scroll && lay.stage >= 300 && lay.bottom <= lay.ih, `항목이 많으면 한 열·목록 스크롤, 돌림판은 크게 ${JSON.stringify(lay)}`);
      // 처음 여는 창 크기 남짓(600×680): 돌림판이 먼저 — 판이 목록보다 작아지지 않고, 옆 칸 높이는 돌림판 칸에 맞춘다.
      await call("Emulation.setDeviceMetricsOverride", { width: 600, height: 680, deviceScaleFactor: 1, mobile: false }, mobs.s);
      await wait(600);
      const first = await mobs.ev(`(() => { const r = (sel) => document.querySelector(sel).getBoundingClientRect(); const stage = r('.cw-obs-roulette .cp-roulette-stage'), side = r('.cw-obs-side'), col = r('.cw-obs-roulette'); return { stage: Math.round(stage.width), side: Math.round(side.width), sideH: Math.round(side.height), colH: Math.round(col.height), beside: side.left > col.left + 20, scroll: document.querySelector('.cw-obs-items').scrollHeight > document.querySelector('.cw-obs-items').clientHeight }; })()`);
      ok(first.beside && first.stage >= 300 && first.side <= 200 && Math.abs(first.sideH - first.colH) <= 4 && first.scroll, `처음 연 창: 돌림판 우선(옆 칸 좁게), 옆 칸 높이 = 돌림판 칸 ${JSON.stringify(first)}`);
      await ext.ev(`chrome.storage.local.set({ cheeseChatWheelObsBg: 'chroma' }).then(() => 1)`);
      ok(await mobs.until(`document.body.dataset.obsBg === 'chroma'`), "크로마키로 바꿈");
      const chromaColors = await mobs.ev(`(() => { const pin = getComputedStyle(document.querySelector('.cp-roulette-pointer path')).fill; const ring = getComputedStyle(document.querySelector('.cp-roulette')).getPropertyValue('--rl-hub-ring').trim(); return { pin, ring }; })()`);
      const greenish = (c) => { const v = String(c).match(/[0-9.]+/g)?.map(Number) || []; return v.length >= 3 && v[1] > v[0] + 40 && v[1] > v[2] + 20; };
      ok(!greenish(chromaColors.pin) && chromaColors.ring === '#ffffff', `크로마키: 바늘·단추 테가 초록 아님 ${JSON.stringify(chromaColors)}`);
      await ext.ev(`chrome.storage.local.remove('cheeseChatWheelObsBg').then(() => 1)`);
      await call("Target.closeTarget", { targetId: mobs.targetId }).catch(() => {});
    }
    // 넓은 창: 돌림판 | (후원 연동 · 항목 표) 두 열
    await call("Emulation.setDeviceMetricsOverride", { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(200);
    const wheelCols = await ext.ev(`(() => { const a = document.getElementById('cwWheel').getBoundingClientRect(), d = document.getElementById('cwDonationSection').getBoundingClientRect(), b = document.getElementById('cwItemsSection').getBoundingClientRect(); return { side: b.left >= a.right - 1 && d.left >= a.right - 1, top: Math.abs(a.top - d.top) < 2, below: b.top >= d.bottom - 1, overflowX: document.documentElement.scrollWidth > innerWidth }; })()`);
    if (WHEEL_DONATION_ON) ok(wheelCols.side && wheelCols.top && wheelCols.below && !wheelCols.overflowX, `넓은 창: 돌림판 | 후원 연동 위·항목 표 아래(${JSON.stringify(wheelCols)})`);

    ok(wheelDonationFlag("src/chatPollPage.js") === wheelDonationFlag("src/chatPoll.js") && wheelDonationFlag("src/chatPoll.js") !== undefined, "룰렛 후원 연동 켜짐 값은 치지직 탭·리모컨이 같다");
    if (!WHEEL_DONATION_ON) {
      // ── 룰렛 후원 연동을 꺼 둔 판: 칸·명령어 열이 숨고, 켜기 명령은 거절되고, 채팅 후원을 받지 않는다 ──
      const offCols = await ext.ev(`(() => { const a = document.getElementById('cwWheel').getBoundingClientRect(), b = document.getElementById('cwItemsSection').getBoundingClientRect(); return { side: b.left >= a.right - 1, top: Math.abs(a.top - b.top) < 2, overflowX: document.documentElement.scrollWidth > innerWidth }; })()`);
      ok(offCols.side && offCols.top && !offCols.overflowX, `후원 연동 끔: 넓은 창은 돌림판 | 항목 표(${JSON.stringify(offCols)})`);
      ok(await ext.ev(`document.documentElement.dataset.wheelDonation === 'off' && document.getElementById('cwDonationSection').hidden && document.getElementById('cwDonationLogSection').hidden && document.getElementById('cwDonationLive').hidden && document.getElementById('cwRecruit').hidden && !document.querySelector('.cp-columns').classList.contains('is-wheel3')`), "후원 연동 끔: 후원 연동·들어온 후원·모집 칸이 없다");
      const offRow = await ext.ev(`(() => { const row = document.querySelector('#cwItems .cw-item'); const head = document.querySelector('.cw-grid-head'); const vis = (n) => !!n && getComputedStyle(n).display !== 'none'; return { cmd: vis(row?.querySelector('.cw-command')), headCmd: vis(head.children[2]), bonus: vis(head.querySelector('.cw-bonus-head')), label: Math.round(row?.querySelector('.cw-label').getBoundingClientRect().width || 0), note: document.querySelector('.cw-cmd-note').textContent }; })()`);
      ok(!offRow.cmd && !offRow.headCmd && !offRow.bonus && offRow.label > 120 && !/후원|명령어/.test(offRow.note), `후원 연동 끔: 항목 표에 명령어·+후원 열이 없고 이름 칸이 넓다(${JSON.stringify(offRow)})`);
      ok(await ext.ev(`!/후원/.test(document.getElementById('cwNewRound').dataset.help) && !/후원/.test(document.getElementById('cwNewRound').nextElementSibling.dataset.help)`), "후원 연동 끔: 새 룰렛·룰렛 설명에 후원 이야기가 없다");
      const offOn = await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'wheelDonationOn', on: true })`);
      ok(offOn?.ok === false && /아직 사용할 수 없습니다/.test(offOn.error || "") && offOn.wheel?.donation?.on !== true, `후원 연동 끔: 켜기 명령을 거절한다(${JSON.stringify({ ok: offOn?.ok, error: offOn?.error })})`);
    }

    // ── 룰렛 후원 연동: 채팅 후원(cmd 93102) 메시지 명령어로 넓이 더하기 · 리롤 · 금액 숨김이면 켜지 않음 ──
    if (WHEEL_DONATION_ON) {
      await ext.ev(`chrome.storage.local.set({ cheeseChatWheel: { items: [{ id: 'dn1', label: '가짜치킨', command: '!치킨', weight: 1 }, { id: 'dn2', label: '가짜피자', command: '!피자', weight: 1 }], list: '' }, cheeseChatWheelDonation: { unit: 1000, match: 'exact', reroll: { on: false } } }).then(() => 1)`);
      ok(await ext.until(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => r.wheel.items.map((i) => i.id).join() === 'dn1,dn2')`), "후원 연동 시험 항목");
      ok(await ext.ev(`!document.getElementById('cwDonationSection').hidden && document.getElementById('cwDonationLive').hidden && document.getElementById('cwDonationLogSection').hidden && !document.getElementById('cwItemsSection').classList.contains('has-bonus') && getComputedStyle(document.querySelector('#cwItems .cw-bonus')).display === 'none'`), "꺼져 있으면: 붉은 안내·들어온 후원·+후원 열 없음");
      const donate = (d) => live.ev(`(() => { JSON.parse(JSON.stringify({ cmd: ${d.history ? 15101 : 93102}, ${d.history ? "bdy: { messageList: [" : "bdy: ["}{ ${d.history ? "userId" : "uid"}: ${JSON.stringify(d.anon ? "anonymous" : "fakeuid000")}, ${d.history ? "content" : "msg"}: ${JSON.stringify(d.msg)}, ${d.history ? "messageTypeCode" : "msgTypeCode"}: 10, profile: null, extras: JSON.stringify({ donationId: ${JSON.stringify(d.id)}, donationType: ${JSON.stringify(d.type || "CHAT")}, payType: 'CURRENCY', payAmount: ${d.amount}, isAnonymous: ${d.anon ? "true" : "false"}${d.anon ? "" : ", nickname: '가짜후원자'"} }), ${d.history ? "messageTime" : "msgTime"}: Date.now() }${d.history ? "] }" : "]"} })); return 1; })()`);
      // 금액 숨김이면 켜지 않는다(안내 창은 켤 때마다)
      donationExposure = false;
      await ext.ev(`document.getElementById('cwDonationOn').click(); 1`);
      ok(await ext.until(`!document.getElementById('cwDonationModal').hidden && !document.getElementById('cwDonationOn').checked`), "켜기: 안내 창부터(스위치는 아직 꺼짐)");
      await ext.ev(`document.querySelector('[data-donation-modal="ok"]').click(); 1`);
      ok(await ext.until(`!document.getElementById('cpToast').hidden && /후원 금액 숨김 설정이라 금액을 알 수 없어 사용할 수 없습니다/.test(document.getElementById('cpToast').textContent) && !document.getElementById('cwDonationOn').checked && document.getElementById('cwDonationBody').hidden && document.getElementById('cwDonationFold').getAttribute('aria-expanded') === 'false'`), "후원 금액 숨김 설정이면 켜지 않고 위쪽 알림, 후원 연동 칸은 접힌 채");
      ok(await ext.ev(`(() => { const t = document.getElementById('cpToast').getBoundingClientRect(); return t.top < 40 && Math.abs(t.left + t.width / 2 - document.documentElement.clientWidth / 2) < 10; })()`), "알림은 창 위쪽 가운데");
      donationExposure = true;
      await ext.ev(`document.getElementById('cwDonationOn').click(); 1`);
      ok(await ext.until(`!document.getElementById('cwDonationModal').hidden && !document.getElementById('cwDonationModal').querySelector('input[type=checkbox]')`), "안내 창은 다시 켤 때도(다시 보지 않기 없음)");
      await ext.ev(`document.querySelector('[data-donation-modal="ok"]').click(); 1`);
      ok(await ext.until(`document.getElementById('cwDonationOn').checked && !document.getElementById('cwDonationBody').hidden && document.getElementById('cwDonationFold').getAttribute('aria-expanded') === 'true' && !document.getElementById('cwDonationLive').hidden && /후원 연동 중/.test(document.getElementById('cwDonationLiveTitle').textContent) && document.getElementById('cwItemsSection').classList.contains('has-bonus') && !document.getElementById('cwDonationLogSection').hidden`), "켜면: 돌림판 위 붉은 안내·+후원 열·들어온 후원");
      ok(await ext.ev(`!document.getElementById('cwRecruit').hidden && document.getElementById('cwRecruitTitle').textContent === '후원 모집 전' && document.getElementById('cwRecruitStart').textContent === '후원 모집 시작 (3분)' && document.getElementById('cwRecruitStop').hidden`), "켜도 모집 전: '후원 모집 시작 (3분)'");
      // 넓은 창·모집 전: 돌림판 · 들어온 후원 · 결과 기록 | 후원 연동 | 항목 표
      await call("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
      await wait(300);
      const preExpr = `(() => { scrollTo(0, 0); const r = (id) => document.getElementById(id).getBoundingClientRect(); const w = r('cwWheel'), l = r('cwDonationLogSection'), h = r('cwHistorySection'), d = r('cwDonationSection'), i = r('cwItemsSection'); return { col1: Math.abs(l.left - w.left) < 2 && Math.round(l.top - w.bottom) === 16 && Math.round(h.top - l.bottom) === 16, mid: d.left > w.right && Math.abs(d.top - w.top) < 2, right: i.left > d.right && Math.abs(i.top - w.top) < 2, overflowX: document.documentElement.scrollWidth > innerWidth, cls: document.querySelector('.cp-columns').className }; })()`;
      const preOk = await ext.until(`(() => { const p = ${preExpr}; return p.col1 && p.mid && p.right && !p.overflowX; })()`, 4000);
      ok(preOk, `모집 전 넓은 창: 돌림판·들어온 후원·결과 기록 | 후원 연동 | 항목 표(${JSON.stringify(await ext.ev(preExpr))})`);
      await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
      await wait(200);
      ok(await ext.ev(`!document.getElementById('cwDonationRules') && /3분 동안 항목 명령어와 맞는 후원만 1,000치즈당 넓이 1/.test(document.getElementById('cwDonationHelp').dataset.help) && !/리롤/.test(document.getElementById('cwDonationHelp').dataset.help.split('\\n').slice(2).join()) && !document.querySelector('[data-reroll-amount-mode]')`), "후원 연동 '?' 에 넓이·모집 설명(지금 값으로), 이상·정확히 단추 없음");
      ok(await ext.ev(`(() => { const f = [...document.querySelectorAll('#cwDonationSection .cw-donation-grid > .cp-field > span')].map((n) => n.firstChild.textContent.trim()); const help = document.getElementById('cwRerollHelp'); return f.join() === '넓이 1 =,명령어 맞추기,후원 모집 시간' && !help.closest('label') && help.closest('.cw-reroll-head')?.querySelector('#cwRerollOn'); })()`), "명령어 맞추기 다음 후원 모집 시간, 리롤 '?' 는 스위치 밖");
      // OBS 룰렛 창: 제목·후원 비율·모집 알약·가운데 후원 알림
      await ext.ev(`(() => { const t = document.getElementById('cwTitle'); t.value = '가짜 점심 룰렛'; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      ok(await ext.until(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => r.wheel.title === '가짜 점심 룰렛') && document.getElementById('cwListName').value === '가짜 점심 룰렛'`), "룰렛 제목: 치지직 탭에 보내고 목록 이름 칸에 미리 적는다");
      ok(await ext.until(`chrome.storage.local.get('cheeseChatWheel').then((d) => d.cheeseChatWheel?.title === '가짜 점심 룰렛')`), "룰렛 제목은 저장값에도");
      const dobs = await attach();
      await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs&kind=wheel` }, dobs.s);
      ok(await dobs.until(`(() => { const t = document.querySelector('#cpObs .cp-obs-top h1.cp-obs-title'); return t?.textContent === '가짜 점심 룰렛' && !t.hidden && t.getBoundingClientRect().height > 0 && document.querySelector('.cw-obs-recruit').hidden; })()`), "OBS: 룰렛 제목은 머리 제목(cp-obs-title), 모집 전에는 모집 알약 없음");
      await ext.ev(`document.getElementById('cwRecruitStart').click(); 1`);
      ok(await ext.until(`document.getElementById('cwRecruitTitle').textContent === '후원 모집 중' && /^[23]:[0-9]{2} 남음$/.test(document.getElementById('cwRecruitTime').textContent) && !document.getElementById('cwRecruitStop').hidden && /^추가 모집/.test(document.getElementById('cwRecruitStart').textContent)`), "후원 모집 시작: 남은 시간·추가 모집·모집 마감");
      ok(await ext.until(`document.querySelector('[data-kind-tab="wheel"]').classList.contains('is-live')`), "룰렛 후원 모집 중이면 리모컨 위쪽 룰렛 탭에 빨간 점");
      ok(await dobs.until(`!document.querySelector('.cw-obs-recruit').hidden && document.querySelector('.cw-obs-recruit').classList.contains('is-plenty') && /^후원 모집 [23]:[0-9]{2}$/.test(document.querySelector('.cw-obs-recruit').textContent) && [...document.querySelectorAll('#cpObsControls [data-obs-ctl]')].some((b) => b.dataset.obsCtl === 'wheelRecruitStop')`), "OBS: 모집 남은 시간 알약·조작 줄 모집 마감");
      // 익명 2,000치즈 '!치킨' → 가짜치킨 +2. 같은 후원(같은 donationId)·지난 채팅(15101)으로 다시 와도 한 번만. 영상 후원은 세지 않는다.
      await donate({ id: "fake-don-1", amount: 2000, msg: " !치킨 ", anon: true });
      await donate({ id: "fake-don-1", amount: 2000, msg: " !치킨 ", anon: true });
      await donate({ id: "fake-don-1", amount: 2000, msg: " !치킨 ", anon: true, history: true });
      await donate({ id: "fake-don-v", amount: 5000, msg: "!피자", anon: true, type: "VIDEO" });
      ok(await ext.until(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => r.wheel.donation.bonus.dn1 === 2000 && !r.wheel.donation.bonus.dn2 && r.wheel.donation.log.length === 1)`), "후원 2,000치즈 → 가짜치킨에 쌓임(같은 후원·지난 채팅·영상 후원은 세지 않음)");
      const bonusCells = `[...document.querySelectorAll('#cwItems .cw-bonus')].map((n) => n.textContent).join() + '|' + [...document.querySelectorAll('#cwItems .cw-pct')].map((n) => n.textContent).join()`;
      ok(await ext.until(`${bonusCells} === '+2,|75%,25%'`), `항목 표: +후원 +2, 비율 3 : 1(${await ext.ev(bonusCells)})`);
      ok(await ext.until(`(() => { const li = document.querySelector('#cwDonationLog li'); return !!li && li.querySelector('strong').textContent === '익명' && li.querySelector('b').textContent === '2,000치즈' && li.querySelector('em.is-item').textContent === '가짜치킨 +2'; })()`), "들어온 후원: 익명 · 2,000치즈 · 가짜치킨 +2");
      ok(await ext.ev(`[...document.querySelectorAll('#cwStage .cp-roulette-slice')].map((n) => n.getAttribute('data-help')).join('|') === '가짜치킨 · 75%|가짜피자 · 25%'`), "돌림판도 후원 넓이를 더한 비율");
      const obsPcts = `[...document.querySelectorAll('.cw-obs-items li b')].map((n) => n.textContent).join()`;
      ok(await dobs.until(`${obsPcts} === '75%,25%'`), `OBS 항목 비율도 후원 넓이까지(${await dobs.ev(obsPcts)})`);
      const announce = await dobs.until(`(() => { const a = document.querySelector('.cw-obs-announce'); return !!a && a.querySelector('.cw-obs-announce-name span').textContent === '가짜치킨' && a.querySelector('.cw-obs-announce-add').textContent === '+2개 추가' && a.querySelector('.cw-obs-announce-pct small').textContent === '50.0%'; })()`, 4000);
      ok(announce, `OBS 가운데 후원 알림: 항목 · +2개 추가 · 이전 50%(${await dobs.ev(`document.querySelector('.cw-obs-announce')?.textContent || '없음'`)})`);
      ok(await dobs.until(`document.querySelector('.cw-obs-announce .cw-obs-announce-pct b')?.textContent === '75.0%'`, 3000), "숫자가 새 비율 75%까지 늘어난다");
      ok(await dobs.ev(`(() => { const a = document.querySelector('.cw-obs-announce').getBoundingClientRect(); return Math.abs(a.left + a.width / 2 - innerWidth / 2) < 3 && Math.abs(a.top + a.height / 2 - innerHeight / 2) < 3; })()`), "알림은 창 가운데");
      ok(await dobs.until(`!document.querySelector('.cw-obs-announce')`, 5000), "알림은 잠시 뒤 사라진다");
      // 리롤(수동): 1,000치즈마다 1회·메시지 상관없이 → 2,000치즈 = 2회. 항목 명령어 후원은 리롤로 세지 않는다.
      // 리롤은 결과가 나온 뒤 '리롤 받는 시간'에만 센다(결과 전·확정 뒤는 세지 않음).
      const getWheel = (cond) => `chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => ${cond})`;
      await ext.ev(`chrome.storage.local.set({ cheeseChatWheelDonation: { unit: 1000, match: 'exact', recruitSec: 180, reroll: { on: true, amount: 1000, needCommand: false, mode: 'manual', windowSec: 30 } } }).then(() => 1)`);
      ok(await ext.until(getWheel(`r.wheel.donation.settings.reroll.on === true && r.wheel.donation.settings.reroll.mode === 'manual'`) + ` && document.querySelector('[data-reroll-mode="manual"]').getAttribute('aria-pressed') === 'true' && document.getElementById('cwRerollLimitRow').hidden && document.querySelector('[data-reroll-window="30"]').getAttribute('aria-pressed') === 'true'`), "리롤 설정은 저장값으로 치지직 탭·리모컨에(수동이면 연속 자동 칸 숨김, 받는 시간 30초)");
      ok(await ext.ev(`(() => { const h = document.getElementById('cwRerollHelp').dataset.help; return document.getElementById('cwRerollCommand').disabled && getComputedStyle(document.getElementById('cwRerollCommand')).borderTopStyle === 'dashed' && /2,000치즈 = 2회/.test(h) && /상관없이: 메시지가 없거나/.test(h) && !/리롤 명령어:/.test(h) && /항목에만 더하고 리롤로 세지 않습니다/.test(h) && /30초 동안/.test(h); })()`), "'상관없이'면 리롤 명령어 칸이 잠긴 모양, 리롤 '?' 는 고른 것만(받는 시간·배수·상관없이·항목 먼저)");
      await ext.ev(`(() => { const i = document.getElementById('cwRerollAmount'); i.value = '999'; i.dispatchEvent(new Event('input', { bubbles: true })); return i.classList.contains('is-invalid'); })()`);
      ok(await ext.ev(`document.getElementById('cwRerollAmount').classList.contains('is-invalid')`) && (await ext.ev(getWheel(`r.wheel.donation.settings.reroll.amount === 1000`))), "리롤 금액은 1,000치즈 이상만(999 는 붉은 테두리, 저장하지 않음)");
      await ext.ev(`document.getElementById('cwRerollAmount').blur(); 1`);
      // 후원 모집 중에 돌리기: 리모컨은 확인 창(모집 마감하고 돌리기 / 마감 없이 돌리기 / 취소), OBS 조작 줄은 위로 펼치는 단추.
      const spinBefore = await ext.ev(getWheel(`r.wheel.spin?.at || 0`));
      ok(await dobs.until(`!!document.querySelector('[data-obs-menu="wheelSpinAsk"]')`), "OBS 조작 줄: 후원 모집 중이면 돌리기 단추가 고르기를 펼친다");
      await dobs.ev(`document.querySelector('[data-obs-menu="wheelSpinAsk"]').click(); 1`);
      ok(await dobs.until(`[...document.querySelectorAll('.cp-obs-ctl-ask .cp-obs-ctl-list [data-obs-ctl]')].map((b) => b.textContent).join() === '모집 마감하고 돌리기,마감 없이 돌리기'`), "펼치면 '모집 마감하고 돌리기 · 마감 없이 돌리기'");
      await dobs.ev(`document.querySelector('[data-obs-menu="wheelSpinAsk"]').click(); 1`);
      await ext.ev(`document.getElementById('cwSpin').click(); 1`);
      ok(await ext.until(`!document.getElementById('cwSpinAskModal').hidden`), "리모컨: 후원 모집 중에 돌리기를 누르면 확인 창");
      await ext.ev(`document.querySelector('[data-spin-ask="cancel"]').click(); 1`);
      ok(await ext.until(`document.getElementById('cwSpinAskModal').hidden`) && (await ext.ev(getWheel(`(r.wheel.spin?.at || 0) === ${spinBefore}`))), "취소하면 돌리지 않는다");
      await ext.ev(`document.getElementById('cwSpin').click(); 1`);
      await ext.until(`!document.getElementById('cwSpinAskModal').hidden`);
      await ext.ev(`document.querySelector('[data-spin-ask="keep"]').click(); 1`);
      ok(await ext.until(getWheel(`!!r.wheel.spin && Date.now() - r.wheel.spin.at < 3000`)), "결과를 내고(돌리기) 리롤 받는 시간을 연다");
      await donate({ id: "fake-don-2", amount: 2000, msg: "", anon: false });
      await donate({ id: "fake-don-2b", amount: 2000, msg: "!피자", anon: true });
      ok(await ext.until(`!document.getElementById('cwRerollNext').hidden && document.getElementById('cwRerollNext').textContent === '리롤 돌리기 (2)' && !document.getElementById('cwRerollConfirm').hidden && /남은 리롤 2개/.test(document.getElementById('cwRerollWait').textContent)`, 12000), "메시지 없이 2,000치즈 → 리롤 2회, '!피자' 2,000치즈는 항목에만");
      ok(await ext.until(getWheel(`r.wheel.donation.bonus.dn2 === 2000 && r.wheel.donation.pending === 2`)), "항목 후원은 넓이에만 더한다");
      ok(await ext.ev(`(() => { const [pizza, cash] = document.querySelectorAll('#cwDonationLog li'); return cash.querySelector('strong').textContent === '가짜후원자' && cash.querySelector('em.is-reroll').textContent === '리롤 2회' && !cash.querySelector('.cw-donation-msg') && !!pizza.querySelector('em.is-item') && !pizza.querySelector('em.is-reroll'); })()`), "들어온 후원: 리롤 2회 · 항목 후원은 리롤 표시 없음");
      // 돌림판이 멈추고 리모컨이 '리롤 돌리기'를 풀 때까지(리모컨은 1초마다 다시 그린다)
      await ext.until(`!document.getElementById('cwRerollNext').hidden && !document.getElementById('cwRerollNext').disabled`, 12000);
      await ext.ev(`document.getElementById('cwRerollNext').click(); 1`);
      ok(await ext.until(getWheel(`r.wheel.donation.pending === 1 && Date.now() - r.wheel.spin.at < 3000`)), "리롤 돌리기 → 돌고 남은 리롤 1");
      await ext.ev(`document.getElementById('cwRerollConfirm').click(); 1`);
      ok(await ext.until(getWheel(`r.wheel.donation.pending === 0 && r.wheel.donation.confirmedSpin === r.wheel.spin.id`) + ` && document.getElementById('cwRerollNext').hidden`), "확정 → 남은 리롤을 버리고 그 결과로 확정");
      ok(await ext.until(`document.getElementById('cwRerollWait').textContent === '결과 확정' && document.getElementById('cwRerollWait').classList.contains('is-confirmed')`, 9000), "멈추면 '결과 확정'");
      ok(await dobs.until(`(() => { const p = document.querySelector('.cw-obs-reroll'); return !p.hidden && p.textContent === '결과 확정' && p.classList.contains('is-confirmed'); })()`), "OBS: '결과 확정' 알약");
      await donate({ id: "fake-don-2c", amount: 1000, msg: "", anon: true });
      ok(await ext.until(`/리롤 · 리롤 받는 시간 아님/.test(document.querySelector('#cwDonationLog li').textContent)`) && (await ext.ev(getWheel(`r.wheel.donation.pending === 0`))), "확정 뒤 리롤 후원은 세지 않는다('리롤 받는 시간 아님')");
      // 자동: 숫자 타이머 · 일시정지(재개·확정) · 끝나면 다시 돈다
      await ext.ev(`chrome.storage.local.set({ cheeseChatWheelDonation: { unit: 1000, match: 'exact', recruitSec: 180, reroll: { on: true, amount: 1000, needCommand: false, mode: 'auto', windowSec: 30 } } }).then(() => 1)`);
      await ext.until(getWheel(`r.wheel.donation.settings.reroll.mode === 'auto'`));
      await ext.ev(`document.getElementById('cwSpin').click(); 1`);
      await ext.until(`!document.getElementById('cwSpinAskModal').hidden`);
      await ext.ev(`document.querySelector('[data-spin-ask="keep"]').click(); 1`);
      ok(await ext.until(`/리롤 받는 중/.test(document.getElementById('cwRerollWait').textContent) && !document.getElementById('cwRerollConfirm').hidden`), "돌리면 '리롤 받는 중' 남은 시간 + 확정 단추");
      await donate({ id: "fake-don-3", amount: 1000, msg: "", anon: true });
      ok(await ext.until(`/초 뒤 리롤/.test(document.getElementById('cwRerollWait').textContent) && !document.getElementById('cwRerollPause').hidden && !document.getElementById('cwRerollConfirm').hidden && document.getElementById('cwRerollNext').hidden`, 12000), "자동 리롤: 숫자 타이머 + 일시정지·확정");
      ok(await dobs.until(`(() => { const c = document.querySelector('.cw-obs-reroll-center'); if (!c || c.hidden || !/^[0-3]$/.test(c.querySelector('b').textContent)) return false; const r = c.getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - innerWidth / 2) < 3 && Math.abs(r.top + r.height / 2 - innerHeight / 2) < 3 && document.querySelector('.cw-obs-reroll').hidden && [...document.querySelectorAll('#cpObsControls [data-obs-ctl]')].some((b) => b.dataset.obsCtl === 'wheelRerollPause'); })()`), "OBS: 리롤 숫자 타이머는 창 가운데 큰 숫자·조작 줄 일시정지");
      await ext.ev(`document.getElementById('cwRerollPause').click(); 1`);
      ok(await ext.until(`/일시정지/.test(document.getElementById('cwRerollWait').textContent) && !document.getElementById('cwRerollResume').hidden && document.getElementById('cwRerollPause').hidden`), "일시정지 → 재개·확정");
      ok(await dobs.until(`(() => { const c = document.querySelector('.cw-obs-reroll-center'); return !!c && !c.hidden && c.classList.contains('is-paused') && c.querySelector('b').textContent === '잠시 멈춤'; })()`), "OBS: 가운데 '리롤 잠시 멈춤'");
      await wait(3500);
      ok(await ext.until(getWheel(`r.wheel.donation.pending === 1 && r.wheel.donation.paused`)), "멈춘 동안은 돌지 않는다");
      await ext.ev(`document.getElementById('cwRerollResume').click(); 1`);
      ok(await ext.until(getWheel(`r.wheel.donation.pending === 0 && Date.now() - r.wheel.spin.at < 9000`), 9000), "재개하면 3초 뒤 다시 돈다");
      // 항목 등록('!등록 이름' + 등록 금액 이상)·넓이 빼기('!빼기 항목'): 모집 중에만
      await ext.ev(`chrome.storage.local.set({ cheeseChatWheelDonation: { unit: 1000, match: 'exact', recruitSec: 180, register: { on: true, command: '!등록', amount: 5000 }, subtract: { on: true, command: '!빼기' }, reroll: { on: false } } }).then(() => 1)`);
      ok(await ext.until(`document.getElementById('cwRegisterOn').checked && document.getElementById('cwSubtractOn').checked && document.getElementById('cwRegisterAmount').value === '5,000' && /'!등록 이름'이고 5,000치즈 이상/.test(document.getElementById('cwRegisterHelp').dataset.help) && /'!빼기 항목'/.test(document.getElementById('cwSubtractHelp').dataset.help)`), "등록·빼기 설정과 '?' 설명");
      await donate({ id: "fake-don-r1", amount: 5000, msg: "!등록 가짜라면", anon: true });
      ok(await ext.until(`[...document.querySelectorAll('#cwItems .cw-label')].map((i) => i.value).join() === '가짜치킨,가짜피자,가짜라면' && document.querySelectorAll('#cwItems .cw-command')[2].value === '!가짜라면'`), "후원 등록 → 리모컨 항목 표에 새 항목(명령어 '!이름')");
      ok(await ext.until(getWheel(`r.wheel.items.length === 3 && r.wheel.donation.registered.length === 0`)) && (await ext.until(`chrome.storage.local.get('cheeseChatWheel').then((d) => d.cheeseChatWheel.items.some((i) => i.label === '가짜라면'))`)), "리모컨이 받아 저장하고 치지직 탭 기다림은 비운다");
      ok(await dobs.until(`document.querySelector('.cw-obs-announce .cw-obs-announce-add')?.textContent === '새 항목 등록' && document.querySelector('.cw-obs-announce .cw-obs-announce-name span').textContent === '가짜라면'`, 4000), "OBS: 새 항목 등록 알림");
      await donate({ id: "fake-don-s1", amount: 1000, msg: "!빼기 !치킨", anon: true });
      ok(await ext.until(getWheel(`r.wheel.donation.bonus.dn1 === 1000`)) && (await ext.until(`document.querySelector('#cwDonationLog li em.is-sub')?.textContent === '가짜치킨 -1'`)), "빼기 → 가짜치킨 -1(후원 넓이 2 → 1)");
      ok(await dobs.until(`[...document.querySelectorAll('.cw-obs-announce-add')].some((n) => n.textContent === '-1개 빼기' && n.classList.contains('is-sub'))`, 8000), "OBS: 빼기 알림");
      // 룰렛 OBS 나눠 띄우기: 리모컨 항목 머리의 팝업 단추 → 항목만 띄운 창, 전체 창에서는 항목이 빠진다. 닫으면 돌아온다.
      ok(await ext.ev(`['wheel', 'items', 'results'].every((p) => !!document.querySelector('[data-wheel-popout="' + p + '"]'))`), "리모컨: 돌림판·항목·결과에 팝업 단추");
      ok(await dobs.until(`!!document.querySelector('.cw-obs-popout.is-items') && !document.querySelector('.cw-obs-items').hidden`), "OBS 전체 창: 항목 팝업 단추");
      await ext.ev(`document.querySelector('#cwItemsSection [data-wheel-popout="items"]').click(); 1`);
      const partUrl = `chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs&kind=wheel&part=items`;
      ok(await ext.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => t.url === '${partUrl}'))`), "항목만 띄운 창이 열린다");
      ok(await dobs.until(`document.querySelector('.cw-obs-items').hidden && !document.querySelector('.cw-obs-roulette').hidden`), "전체 창에서는 항목이 빠진다(돌림판은 그대로)");
      const partTarget = (await call("Target.getTargets", {})).targetInfos.find((t) => t.url === partUrl);
      if (partTarget) {
        const ps = (await call("Target.attachToTarget", { targetId: partTarget.targetId, flatten: true })).sessionId;
        const pev = async (expr) => (await call("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }, ps)).result.value;
        let partOk = false;
        for (let i = 0; i < 40 && !partOk; i += 1) {
          partOk = await pev(`document.body.dataset.obsPart === 'items' && document.querySelector('.cw-obs-roulette')?.hidden === true && document.querySelectorAll('.cw-obs-items li').length === 3 && document.querySelector('.cw-obs-recent').hidden && !document.querySelector('.cw-obs-popout') && / \\(항목\\)$/.test(document.title)`).catch(() => false);
          if (!partOk) await wait(150);
        }
        ok(partOk, "항목만 띄운 창: 항목 목록만(팝업 단추 없음, 창 제목 '(항목)')");
      } else ok(false, "항목만 띄운 창 찾기");
      await ext.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => t.url === '${partUrl}').map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
      ok(await dobs.until(`!document.querySelector('.cw-obs-items').hidden && document.querySelectorAll('.cw-obs-items li').length === 3`), "따로 띄운 창을 닫으면 전체 창에 다시 보인다");
      // 높이가 모자라면 최근 결과는 하나만
      await call("Emulation.setDeviceMetricsOverride", { width: 640, height: 900, deviceScaleFactor: 1, mobile: false }, dobs.s);
      ok(await dobs.until(`document.querySelectorAll('.cw-obs-recent-list li').length === 3`), "높이가 넉넉하면 최근 결과 3개");
      await call("Emulation.setDeviceMetricsOverride", { width: 640, height: 480, deviceScaleFactor: 1, mobile: false }, dobs.s);
      ok(await dobs.until(`document.querySelectorAll('.cw-obs-recent-list li').length === 1 && /^\\+\\d+개$/.test(document.querySelector('.cw-obs-more')?.textContent || '')`), "높이가 모자라면 최근 결과 1개(+N개)");
      await call("Emulation.clearDeviceMetricsOverride", {}, dobs.s);
      await ext.ev(`chrome.storage.local.set({ cheeseChatWheel: { items: [{ id: 'dn1', label: '가짜치킨', command: '!치킨', weight: 1 }, { id: 'dn2', label: '가짜피자', command: '!피자', weight: 1 }], list: '' } }).then(() => 1)`);
      // 모집 마감 뒤 항목 후원은 더하지 않는다
      await ext.ev(`document.getElementById('cwRecruitStop').click(); 1`);
      ok(await ext.until(`!document.querySelector('[data-kind-tab="wheel"]').classList.contains('is-live')`), "모집을 마감하면 룰렛 탭 빨간 점도 꺼진다");
      ok(await ext.until(`document.getElementById('cwRecruitTitle').textContent === '후원 모집 끝' && /^후원 추가 모집 시작 \\(3분\\)$/.test(document.getElementById('cwRecruitStart').textContent)`), "모집 마감 → '후원 추가 모집 시작'");
      ok(await dobs.until(`[...document.querySelectorAll('#cpObsControls [data-obs-ctl]')].some((b) => b.dataset.obsCtl === 'wheelRecruitStart' && b.textContent === '후원 추가 모집 시작')`), "OBS 조작 줄도 '후원 추가 모집 시작'");
      await donate({ id: "fake-don-4", amount: 3000, msg: "!치킨", anon: true });
      ok(await ext.until(`(() => { const li = document.querySelector('#cwDonationLog li'); return !!li && /모집 시간 아님/.test(li.textContent) && !li.querySelector('em.is-reroll'); })()`), "모집이 끝난 뒤 항목 후원: '모집 시간 아님'(리롤도 아님)");
      ok(await ext.ev(getWheel(`r.wheel.donation.bonus.dn1 === 1000`)), "넓이는 그대로");
      // 넓은 창이면 세 열: 돌림판 | 들어온 후원 | 후원 연동·항목 표
      await call("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
      await wait(300);
      const three = await ext.ev(`(() => { scrollTo(0, 0); const r = (id) => document.getElementById(id).getBoundingClientRect(); const w = r('cwWheel'), l = r('cwDonationLogSection'), d = r('cwDonationSection'); return { order: w.right <= l.left + 1 && l.right <= d.left + 1, top: Math.abs(w.top - l.top) < 2 && Math.abs(l.top - d.top) < 2, tops: [w.top, l.top, d.top].map(Math.round), overflowX: document.documentElement.scrollWidth > innerWidth }; })()`);
      ok(three.order && three.top && !three.overflowX, `넓은 창: 돌림판 | 들어온 후원 | 후원 연동 세 열(${JSON.stringify(three)})`);
      // 들어온 후원 접기 → 최신 1개만, 항목 표는 그 아래(가운데 열). 후원 연동도 접으면 두 열.
      await ext.ev(`document.getElementById('cwDonationLogFold').click(); 1`);
      const logFolded = await ext.ev(`(() => { scrollTo(0, 0); const r = (id) => document.getElementById(id).getBoundingClientRect(); const l = r('cwDonationLogSection'), i = r('cwItemsSection'), d = r('cwDonationSection'); const shown = [...document.querySelectorAll('#cwDonationLog > li')].filter((li) => li.getBoundingClientRect().height > 0).length; return { shown, itemsUnder: Math.abs(i.left - l.left) < 2 && Math.round(i.top - l.bottom) === 16, donationRight: d.left > l.right, saved: JSON.parse(localStorage.getItem('cheeseChatWheelFolds')).log === true }; })()`);
      ok(logFolded.shown === 1 && logFolded.itemsUnder && logFolded.donationRight && logFolded.saved, `들어온 후원 접힘: 최신 1개, 항목 표는 그 아래(${JSON.stringify(logFolded)})`);
      const mid = await ext.ev(`(() => { const i = document.getElementById('cwItemsSection').getBoundingClientRect(), d = document.getElementById('cwDonationSection'); const dr = d.getBoundingClientRect(); const rows = [...d.querySelectorAll('.cp-chips')].filter((c) => c.offsetParent).map((c) => new Set([...c.children].filter((k) => k.offsetParent).map((k) => Math.round(k.getBoundingClientRect().top))).size); return { cls: document.querySelector('.cp-columns').classList.contains('is-items-mid'), wider: i.width > dr.width, iw: Math.round(i.width), dw: Math.round(dr.width), oneLine: rows.every((n) => n === 1), over: d.scrollWidth > d.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth }; })()`);
      ok(mid.cls && mid.wider && mid.dw >= 310 && mid.oneLine && !mid.over, `항목 표가 가운데 열이면 가운데를 넓히고 후원 연동은 줄이 바뀌지 않는 만큼만 좁힌다(${JSON.stringify(mid)})`);
      await ext.ev(`document.getElementById('cwDonationFold').click(); 1`);
      const bothFolded = await ext.ev(`(() => { scrollTo(0, 0); const r = (id) => document.getElementById(id).getBoundingClientRect(); const w = r('cwWheel'), l = r('cwDonationLogSection'), d = r('cwDonationSection'), i = r('cwItemsSection'); return { cols: getComputedStyle(document.querySelector('.cp-columns')).gridTemplateColumns.split(' ').length, stack: Math.abs(d.left - l.left) < 2 && Math.round(d.top - l.bottom) === 16 && Math.round(i.top - d.bottom) === 16, right: l.left > w.right, body: document.getElementById('cwDonationBody').hidden }; })()`);
      ok(bothFolded.cols === 2 && bothFolded.stack && bothFolded.right && bothFolded.body, `후원 연동도 접힘: 두 열(들어온 후원 · 후원 연동 · 항목 표 차례)(${JSON.stringify(bothFolded)})`);
      await ext.ev(`document.getElementById('cwDonationFold').click(); document.getElementById('cwDonationLogFold').click(); 1`);
      ok(await ext.until(`!document.getElementById('cwDonationBody').hidden && !document.getElementById('cwDonationLogSection').classList.contains('is-folded')`), "다시 펼친다");
      // 후원 모집 시간 단추는 한 줄(두 칸을 모두 쓴다)
      ok(await ext.ev(`(() => { const b = [...document.querySelectorAll('[data-recruit-sec]')].map((x) => Math.round(x.getBoundingClientRect().top)); const f = document.querySelector('[data-recruit-sec]').closest('.cp-field').getBoundingClientRect(), g = document.querySelector('.cw-donation-grid').getBoundingClientRect(); return new Set(b).size === 1 && Math.abs(f.width - g.width) < 2; })()`), "후원 모집 시간: 두 칸을 모두 쓰고 단추는 한 줄");
      // 치즈 칸 천 단위 쉼표(적는 중에도)
      ok(await ext.ev(`document.getElementById('cwDonationUnit').value === '1,000' && document.getElementById('cwRerollAmount').value === '10,000' && document.getElementById('cwRegisterAmount').value === '5,000'`), "치즈 칸 천 단위 쉼표");
      await ext.ev(`(() => { const i = document.getElementById('cwRegisterAmount'); i.focus(); i.value = '123456'; i.setSelectionRange(6, 6); i.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      ok(await ext.ev(`document.getElementById('cwRegisterAmount').value === '123,456' && document.getElementById('cwRegisterAmount').selectionStart === 7`) && (await ext.until(getWheel(`r.wheel.donation.settings.register.amount === 123456`))), "적는 중에도 쉼표를 넣고 커서는 끝에, 값은 숫자로 저장");
      await ext.ev(`document.getElementById('cwRegisterAmount').blur(); 1`);
      // 들어온 후원 메시지는 다 보인다(말줄임 없음)
      ok(await ext.ev(`(() => { const m = document.querySelector('#cwDonationLog .cw-donation-msg'); return !m || (getComputedStyle(m).textOverflow !== 'ellipsis' && getComputedStyle(m).whiteSpace === 'pre-wrap'); })()`), "들어온 후원 메시지는 줄을 바꿔 다 보인다");
      // 룰렛 OBS 창 열기 단추는 머리줄 'OBS 결과 창' 단추 왼쪽
      ok(await ext.ev(`(() => { const o = document.getElementById('cwOpenObs'), p = document.getElementById('cwListsButton'); return !!o.closest('#cpObsRow') && !o.hidden && !!p.closest('.cp-header') && !p.hidden && document.getElementById('cpOpenObs').hidden && !document.querySelector('#cwItemsSection #cwOpenObs'); })()`), "룰렛: '저장한 목록'은 머리줄, 'OBS 창 열기'는 OBS 줄");
      ok(await ext.ev(`(() => { const o = document.getElementById('cwOpenObs').getBoundingClientRect(), s = document.getElementById('cpObsScale').getBoundingClientRect(); return o.right <= s.left && Math.abs(o.top + o.height / 2 - (s.top + s.height / 2)) < 2; })()`), "룰렛 OBS 줄: 'OBS 창 열기' 오른쪽에 'OBS 내용 크기'");
      // 목록 고르기 단추: 이름이 짧아도 ▾ 는 오른쪽 끝
      const chevron = await ext.ev(`(() => { const b = document.querySelector('#cwListSelect .cp-select-button'); const s = b.querySelector('svg').getBoundingClientRect(), r = b.getBoundingClientRect(); return Math.round(r.right - s.right); })()`);
      ok(chevron <= 12, `목록 고르기 단추의 ▾ 는 오른쪽 끝(${chevron}px)`);
      await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
      await call("Target.closeTarget", { targetId: dobs.targetId }).catch(() => {});
      // 들어온 후원 모두 지우기: 두 번 눌러, 되돌리기는 왼쪽(새 후원이 오면 사라짐)
      await ext.ev(`document.getElementById('cwDonationLogClear').click(); 1`);
      ok(await ext.ev(`document.getElementById('cwDonationLogClear').classList.contains('is-danger') && document.querySelectorAll('#cwDonationLog li').length > 0`), "들어온 후원 모두 지우기: 붉은 단추, 한 번 누르면 묻는다");
      await ext.ev(`document.getElementById('cwDonationLogClear').click(); 1`);
      ok(await ext.until(`document.querySelectorAll('#cwDonationLog li').length === 0 && !document.getElementById('cwDonationLogUndo').hidden`), "두 번 누르면 지우고 되돌리기");
      await ext.ev(`document.getElementById('cwDonationLogUndo').click(); 1`);
      ok(await ext.until(`document.querySelectorAll('#cwDonationLog li').length > 0 && document.getElementById('cwDonationLogUndo').hidden`), "되돌리기 → 들어온 후원이 돌아온다");
      // 새 룰렛: 두 번 눌러. 제목·항목·결과·들어온 후원을 비우고 지난 룰렛에 남긴다.
      await ext.ev(`(() => { const t = document.getElementById('cwTitle'); t.value = '가짜 지난 룰렛'; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      await ext.until(getWheel(`r.wheel.title === '가짜 지난 룰렛'`));
      await ext.ev(`document.getElementById('cwNewRound').click(); document.getElementById('cwNewRound').click(); 1`);
      ok(await ext.until(getWheel(`r.wheel.title === '' && r.wheel.history.length === 0 && r.wheel.donation.log.length === 0 && r.wheel.wheelArchive === undefined && r.wheelArchive.length === 1 && r.wheelArchive[0].title === '가짜 지난 룰렛'`) + ` && [...document.querySelectorAll('#cwItems .cw-label')].every((i) => i.value === '') && document.getElementById('cwTitle').value === ''`), "새 룰렛: 치지직 탭·리모컨 모두 비우고 지난 룰렛에 남긴다");
      ok(await ext.until(`(() => { const s = document.getElementById('cwArchiveSection'); const li = document.querySelector('#cwArchive li'); if (s.hidden || !li) return false; li.querySelector('summary').click(); return li.querySelector('details').open && /가짜 지난 룰렛/.test(li.textContent) && li.querySelectorAll('.cw-archive-items li').length >= 2 && !!li.querySelector('.cw-archive-log li'); })()`), "지난 룰렛: 펼치면 항목·들어온 후원");
      ok(await ext.ev(`document.getElementById('cwDonationOn').checked`), "후원 연동 켜짐은 그대로");
      // 새 룰렛 뒤 = 모집 전. 넓은 창에서 후원 연동을 접으면 그 아래에 항목 표(두 열), 펼치면 세 열.
      await call("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
      await wait(300);
      if (!(await ext.ev(`document.getElementById('cwDonationBody').hidden`))) await ext.ev(`document.getElementById('cwDonationFold').click(); 1`);
      const preFolded = await ext.until(`(() => { scrollTo(0, 0); const c = document.querySelector('.cp-columns'); const r = (id) => document.getElementById(id).getBoundingClientRect(); const d = r('cwDonationSection'), i = r('cwItemsSection'), w = r('cwWheel'); return c.classList.contains('is-wheel-pre') && getComputedStyle(c).gridTemplateColumns.split(' ').length === 2 && Math.abs(i.left - d.left) < 2 && Math.round(i.top - d.bottom) === 16 && d.left > w.right; })()`);
      ok(preFolded, "모집 전 + 후원 연동 접힘: 그 아래에 항목 표, 두 열");
      await ext.ev(`document.getElementById('cwDonationFold').click(); 1`);
      ok(await ext.until(`(() => { const c = document.querySelector('.cp-columns'); const d = document.getElementById('cwDonationSection').getBoundingClientRect(), i = document.getElementById('cwItemsSection').getBoundingClientRect(); return getComputedStyle(c).gridTemplateColumns.split(' ').length === 3 && i.left > d.right; })()`), "다시 펼치면 세 열");
      await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
      await wait(200);
      // 다음 시험(끄기·비우기)에 쓸 후원 넓이를 다시 쌓는다
      await ext.ev(`chrome.storage.local.set({ cheeseChatWheel: { items: [{ id: 'dn1', label: '가짜치킨', command: '!치킨', weight: 1 }, { id: 'dn2', label: '가짜피자', command: '!피자', weight: 1 }], list: '' } }).then(() => 1)`);
      await ext.until(getWheel(`r.wheel.items.map((i) => i.id).join() === 'dn1,dn2'`));
      await ext.ev(`document.getElementById('cwRecruitStart').click(); 1`);
      await ext.until(getWheel(`r.wheel.donation.recruitUntil > Date.now()`));
      await donate({ id: "fake-don-z", amount: 2000, msg: "!치킨", anon: true });
      ok(await ext.until(getWheel(`r.wheel.donation.bonus.dn1 === 2000`)), "새 룰렛에서 다시 모집·후원");
      // 끄기: 안내 없이 바로, 쌓인 넓이는 남고 '+후원 비우기'(두 번)로 비운다
      await ext.ev(`document.getElementById('cwDonationOn').click(); 1`);
      ok(await ext.until(`!document.getElementById('cwDonationOn').checked && document.getElementById('cwDonationModal').hidden && document.getElementById('cwDonationLive').hidden && document.getElementById('cwRecruit').hidden && document.getElementById('cwItemsSection').classList.contains('has-bonus')`), "끄면: 붉은 안내·모집 상자 사라짐, 쌓인 +후원은 남는다");
      ok(await ext.ev(`document.getElementById('cwBonusClear').textContent === '후원 비우기'`), "'후원 비우기' 단추 글자에 '+'가 없다");
      await ext.ev(`document.getElementById('cwBonusClear').click(); document.getElementById('cwBonusClear').click(); 1`);
      ok(await ext.until(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => Object.keys(r.wheel.donation.bonus).length === 0) && !document.getElementById('cwItemsSection').classList.contains('has-bonus')`), "+후원 비우기(두 번 눌러)");
      await ext.ev(`(() => { const t = document.getElementById('cwTitle'); t.value = ''; t.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
      await ext.ev(`chrome.storage.local.remove('cheeseChatWheelDonation').then(() => 1)`);
    }
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
    await ext.ev(`document.querySelector('[data-kind-tab="talk"]').click(); window.__spoken.length = 1; 1`);
    await ext.until(`!document.getElementById('ctPick').hidden`);
    ok(await ext.ev(`!document.querySelector('.cp-tts-settings').hidden && !!document.getElementById('cpTtsRateRange').closest('.cp-tts-settings') && !document.querySelector('#csSpeak .cp-tts-builtin') && document.getElementById('cpTtsBeepInput').placeholder.includes('Enter')`), "다른 탭으로 가면 읽어 주기 칸과 욕설 안내 글이 제자리로 돌아온다");
    // 무작위로 더 고르기 · 조건
    await ext.ev(`document.querySelector('[data-talk-filter="subscribersOnly"]').click(); 1`);
    ok(await ext.until(`document.getElementById('ctPickButton').disabled && /고를 수 있는 사람 0명/.test(document.getElementById('ctCounts').textContent)`), "조건 칩(구독자만): 맞는 사람이 없으면 무작위 단추가 잠긴다");
    // 구독자만을 켜면 추첨과 같은 구독 개월·구독 티어 줄이 보이고, 바꾸면 치지직 탭 조건에 들어간다.
    ok(await ext.until(`!document.getElementById('ctSubRows').hidden && document.querySelectorAll('#ctSubRows [data-talk-sub-mode]').length === 4 && [...document.querySelectorAll('#ctSubRows [data-talk-sub-tier]')].map((b) => b.textContent).join() === '상관없음,1티어,2티어' && document.querySelector('#ctSubRows .cr-sub-stepper').hidden`), "대화 구독자만: 구독 개월·구독 티어 줄(추첨과 같은 모양)");
    await ext.ev(`document.querySelector('[data-talk-sub-tier="2"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.talk?.filters?.subTier === '2'`);
    await ext.ev(`document.querySelector('[data-talk-sub-mode="min"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.talk?.filters?.subMonthMode === 'min'`);
    await ext.ev(`document.querySelector('#ctSubRows [data-talk-sub-step="1"]').click(); 1`);
    ok(await ext.until(`(() => { const f = window.__cheeseChatPollPage.state.talk?.filters; return f?.subTier === '2' && f.subMonthMode === 'min' && f.subMonths === 7 && !document.querySelector('#ctSubRows .cr-sub-stepper').hidden && document.getElementById('ctSubMonths').value === '7' && window.__cheeseChatPollPage.state.raffleDraft.filters.subTier !== '2'; })()`), "대화 구독 티어·개월을 바꾸면 대화 조건에만 들어간다(추첨 값은 그대로)");
    await ext.ev(`document.querySelector('[data-talk-sub-tier="any"]').click(); document.querySelector('[data-talk-sub-mode="any"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.talk?.filters?.subMonthMode === 'any' && window.__cheeseChatPollPage.state.talk?.filters?.subTier === 'any'`);
    await ext.ev(`document.querySelector('[data-talk-filter="subscribersOnly"]').click(); 1`);
    await ext.until(`!document.getElementById('ctPickButton').disabled && document.getElementById('ctSubRows').hidden`);
    await ext.ev(`document.getElementById('ctPickButton').click(); 1`);
    ok(await ext.until(`document.querySelectorAll('#ctPartners .ct-partner').length === 2 && /2명과 대화 중/.test(document.getElementById('ctTalkCount').textContent)`), "무작위로 더 고르기: 1:N");
    // 무작위 상대는 앞 시험에서 채팅한 누구든 될 수 있다 → 가짜대화둘이 아니면 그 사람을 빼고 가짜대화둘을 목록에서 고른다.
    if (!(await ext.ev(`!![...document.querySelectorAll('#ctRecent li')].find((li) => li.textContent.includes('가짜대화둘'))?.dataset.partner`))) {
      await ext.ev(`document.querySelector('#ctPartners .ct-partner:last-child [data-talk-remove]').click(); 1`);
      await ext.until(`document.querySelectorAll('#ctPartners .ct-partner').length === 1`);
      await ext.ev(`[...document.querySelectorAll('#ctRecent li')].find((li) => li.textContent.includes('가짜대화둘')).click(); 1`);
      await ext.until(`document.querySelectorAll('#ctPartners .ct-partner').length === 2`);
    }
    ok(await ext.until(`[...document.querySelectorAll('#ctPartners .ct-partner-voice')].map((b) => b.hidden ? '-' : b.textContent).join() === '유나,유나 높게'`), `상대마다 다른 목소리(유나 → 유나 높게) 칩(${await ext.ev(`[...document.querySelectorAll('#ctPartners .ct-partner-voice')].map((b) => b.textContent).join()`)})`);
    await sock([msg("k2", "둘째 목소리", "가짜대화둘")]);
    ok(await ext.until(`window.__spoken.at(-1).text === '둘째 목소리' && window.__spoken.at(-1).voice === 'Yuna' && window.__spoken.at(-1).pitch === 1.3 && window.__spoken.at(-1).volume === 0.95`), `두 번째 상대는 다른 목소리(유나 높게)로(${JSON.stringify(await ext.ev(`window.__spoken.at(-1)`))})`);
    await ext.ev(`document.querySelectorAll('#ctPartners .ct-partner-voice')[1].click(); 1`);
    ok(await ext.until(`document.querySelectorAll('#ctPartners .ct-partner-voice')[1].textContent === '유나 낮게' && window.__spoken.at(-1).text === '이 목소리로 읽어요.' && window.__spoken.at(-1).voice === 'Yuna' && window.__spoken.at(-1).pitch === 0.75`), "목소리 칩을 누르면 다음 목소리(유나 낮게)로 바꾸고 들어 본다");
    // 들어 보기(나눠 줄 목소리 옆): 대화 탭 '나눠 주기'면 누를 때 목소리 칩 목록을 펼치고, 칩을 누르면 들어 본다.
    // 들어 보는 동안 단추는 멈추기(정지 아이콘), 목소리 메뉴는 잠근다. 다 읽거나 멈추면 돌아온다.
    const previewState = `(() => { const b = document.getElementById('cpTtsTest'); const v = document.getElementById('cpTtsVoice'); return [b.getAttribute('aria-pressed'), b.querySelector('span').textContent.trim(), v.querySelector('.cp-select-button').disabled, getComputedStyle(b.querySelector('.is-stop')).display !== 'none', b.closest('.cp-field').contains(document.getElementById('cpTtsSlots'))].join(); })()`;
    await ext.until(`document.getElementById('cpTtsTest').getAttribute('aria-pressed') === 'false'`);
    await wait(50);
    ok(await ext.ev(`document.getElementById('cpTtsSlots').hidden && document.getElementById('cpTtsTest').getAttribute('aria-expanded') === 'false'`), "나눠 줄 목소리 칩은 처음에는 접혀 있다");
    await ext.ev(`document.getElementById('cpTtsTest').click(); 1`);
    ok(await ext.until(`!document.getElementById('cpTtsSlots').hidden && document.getElementById('cpTtsTest').getAttribute('aria-expanded') === 'true'`), "들어 보기를 누르면 나눠 줄 목소리 칩을 펼친다");
    await ext.ev(`window.__hold = true; document.querySelector('#cpTtsSlots [data-tts-slot="1"]').click(); 1`);
    ok(await ext.until(`${previewState} === 'true,멈추기,true,true,true'`), `칩을 누르면 그 목소리로 들어 보고, 단추는 멈추기·정지 아이콘, 목소리 잠금(${await ext.ev(previewState)})`);
    await ext.ev(`(() => { window.__hold = false; const u = window.__pending; window.__pending = null; u && u.onend && u.onend(); return 1; })()`);
    ok(await ext.until(`${previewState} === 'false,들어 보기,false,false,true'`), `다 읽으면 들어 보기로 돌아오고 목소리를 바꿀 수 있다(${await ext.ev(previewState)})`);
    await ext.ev(`window.__hold = true; document.querySelector('#cpTtsSlots [data-tts-slot="0"]').click(); 1`);
    await ext.until(`document.getElementById('cpTtsTest').getAttribute('aria-pressed') === 'true'`);
    await ext.ev(`document.getElementById('cpTtsTest').click(); 1`);
    ok(await ext.until(`${previewState} === 'false,들어 보기,false,false,true'`), "멈추기를 누르면 멈추고 들어 보기로 돌아온다");
    await ext.ev(`window.__hold = false; window.__pending = null; 1`);
    const slots = await ext.ev(`[...document.querySelectorAll('#cpTtsSlots [data-tts-slot]')].map((b) => b.textContent).join()`);
    ok(slots === "1. 유나,2. 유나 높게,3. 유나 낮게,4. Eddy,5. Eddy 높게,6. 유나 더 높게,7. 유나 더 낮게,8. Grandma", `나눠 줄 목소리: 유나를 높낮이로 먼저, 그다음 Eddy, 그 밖의 목소리는 끝(온라인 없음)(${slots})`);
    ok(await ext.ev(`window.__spoken.every((s) => s.voice !== 'Google 한국의')`), "온라인 목소리(Google)로는 읽지 않는다");
    // 3열(넓은 창): 최근 채팅한 사람은 상대 고르기 바로 아래, 대화 칸은 가운데 열. 목록 높이 손잡이.
    await call("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
    const talkCols = await ext.until(`(() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); const p = r('ctPick'), q = r('ctRecentSection'), t = r('ctTalkSection'); return Math.abs(q.left - p.left) < 2 && q.top > p.bottom && q.top - p.bottom < 30 && t.left > p.right && t.top - p.top < 2; })()`);
    ok(talkCols, `넓은 창 세 열: 최근 채팅한 사람은 상대 고르기 바로 아래, 대화 칸은 가운데(${JSON.stringify(await ext.ev(`['ctPick', 'ctRecentSection', 'ctTalkSection'].map((id) => { const b = document.getElementById(id).getBoundingClientRect(); return [id, Math.round(b.left), Math.round(b.top), Math.round(b.bottom)]; })`))})`);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
    await ext.ev(`document.getElementById('ctRecentGrip').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatTalkRecentHeight').then((d) => d.cheeseChatTalkRecentHeight === 280) && getComputedStyle(document.getElementById('ctRecent')).maxHeight === '280px'`), "최근 채팅한 사람 목록 높이 손잡이(↓ 20px, 저장)");
    // OBS 대화 창(기본: 한 대화방)
    const talkObsUrl = `chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs&kind=talk`;
    const tobs = await attach();
    await call("Page.navigate", { url: talkObsUrl }, tobs.s);
    ok(await tobs.until(`document.querySelectorAll('.ct-obs-person').length === 2 && document.querySelectorAll('.ct-obs-person .ct-obs-close[data-talk-remove]').length === 2 && /^(.+의 )?단톡방$/.test(document.querySelector('.cp-obs-title').textContent) && [...document.querySelectorAll('.ct-obs-room .ct-msg-event.is-join')].some((e) => /^가짜대화(하나|둘)님이 들어왔습니다\.$/.test(e.textContent)) && [...document.querySelectorAll('.ct-obs-room .ct-bubble')].some((p) => p.textContent.includes('들려요')) && document.body.dataset.obsKind === 'talk' && document.title.includes('대화 OBS')`), "OBS 대화 창(한 대화방): 위쪽 사람 칩(닫기)과 채팅 말풍선, 두 명부터 제목 '(스트리머)의 단톡방', 더한 사람은 '들어왔습니다' 줄");
    const room = await tobs.ev(`(() => { const r = document.querySelector('.ct-obs-room'); const rows = [...r.querySelectorAll('.ct-msg')]; return { overflow: getComputedStyle(r).overflowY, h: Math.round(r.getBoundingClientRect().height), names: rows.filter((m) => m.querySelector('.ct-msg-name')).length, rows: rows.length, var: document.getElementById('cpObsCard').style.getPropertyValue('--ct-scroll-h') }; })()`);
    ok(room.overflow === "auto" && room.h >= 96 && room.names >= 2 && room.names < room.rows && parseFloat(room.var) >= 96, `대화방: 스크롤 목록(창 높이를 채움), 사람이 바뀔 때만 닉네임(${JSON.stringify(room)})`);
    await sock([msg(MY, "스트리머 답장", "가짜방장")]);
    ok(await tobs.until(`(() => { const host = [...document.querySelectorAll('.ct-msg.is-host')].find((m) => m.textContent.includes('스트리머 답장')); const other = document.querySelector('.ct-msg:not(.is-host) .ct-bubble'); return host && !host.querySelector('.ct-msg-name') && /end/.test(getComputedStyle(host).alignItems) && host.querySelector('.ct-bubble').getBoundingClientRect().right > other.getBoundingClientRect().right + 20; })()`), `스트리머 채팅은 오른쪽(닉네임 없이), 상대 채팅은 왼쪽(${await tobs.ev(`JSON.stringify([...document.querySelectorAll('.ct-obs-room .ct-msg')].map((m) => [m.className, m.textContent.slice(0, 20), Math.round(m.querySelector('.ct-bubble').getBoundingClientRect().right), getComputedStyle(m).alignItems]))`)})`);
    ok(await ext.until(`window.__spoken.some((s) => s.text === '스트리머 답장')`), "대화 중 스트리머 채팅도 읽는다(고른 기본 목소리)");
    await ext.ev(`window.__hold = true; 1`);
    await sock([msg(MY, "스트리머 둘째 답장", "가짜방장")]);
    ok(await tobs.until(`(() => { const b = [...document.querySelectorAll('.ct-msg.is-host .ct-bubble')].find((x) => x.textContent.includes('스트리머 둘째 답장')); return !!b && b.classList.contains('is-speaking') && getComputedStyle(b).animationName === 'ct-speaking-host'; })()`), "스트리머 채팅을 읽는 동안 말풍선은 주황 빛 번짐");
    await ext.ev(`(() => { window.__hold = false; const u = window.__pending; window.__pending = null; u && u.onend && u.onend(); return 1; })()`);
    // 리모컨 대화 칸 보기: 한 대화방 | 사람별 칸(OBS 모양과 따로)
    await ext.ev(`document.querySelector('[data-talk-view="room"]').click(); 1`);
    ok(await ext.until(`document.getElementById('ctPartners').hidden && !document.getElementById('ctRoom').hidden && document.querySelectorAll('#ctPeople .ct-person [data-talk-remove]').length === 2 && [...document.querySelectorAll('#ctRoom .ct-msg.is-host')].some((m) => m.textContent.includes('스트리머 답장')) && document.querySelectorAll('#ctRoom .ct-msg-name').length >= 2 && document.querySelector('[data-talk-view="room"]').getAttribute('aria-pressed') === 'true'`) && (await ext.until(`chrome.storage.local.get('cheeseChatTalkRemoteView').then((d) => d.cheeseChatTalkRemoteView === 'room')`)) && (await tobs.ev(`!!document.querySelector('.ct-obs-room')`)), "리모컨 '한 대화방': 사람 칩(빼기) + 한 목록(스트리머 오른쪽), OBS 모양은 그대로");
    const peopleRow = `(() => { const p = document.getElementById('ctPeople'); const r = document.getElementById('ctRoom'); return { chips: p.querySelectorAll('.ct-person').length, counts: [...p.querySelectorAll('.ct-person-count')].map((c) => c.textContent).join(), gap: Math.round(r.getBoundingClientRect().top - p.getBoundingClientRect().bottom), grip: !document.getElementById('ctRoomGrip').hidden }; })()`;
    const people1 = await ext.ev(peopleRow);
    ok(people1.chips === 2 && /^\d+,\d+$/.test(people1.counts) && people1.gap >= 16 && people1.grip, `단톡방 사람 칩: 닉네임 옆 채팅 수, 목록과 16px 이상 띄움, 높이 손잡이(${JSON.stringify(people1)})`);
    await ext.ev(`document.querySelector('[data-talk-view="cards"]').click(); 1`);
    await ext.until(`!document.getElementById('ctPartners').hidden && document.querySelectorAll('#ctPartners .ct-partner').length === 2`);
    // 1:1 칸 → 단톡방으로 돌아와도 사람 줄이 있다(⚠ 예전에는 비어 있었다).
    await ext.ev(`document.querySelector('[data-talk-view="room"]').click(); 1`);
    ok(await ext.until(`document.querySelectorAll('#ctPeople .ct-person').length === 2`), `1:1 칸 → 단톡방으로 돌아와도 사람 줄이 그대로(${JSON.stringify(await ext.ev(peopleRow))})`);
    await ext.ev(`document.getElementById('ctRoomGrip').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatTalkRoomHeight').then((d) => d.cheeseChatTalkRoomHeight === 300) && getComputedStyle(document.getElementById('ctRoom')).height === '300px'`), `단톡방 높이 손잡이(기본 320px에서 ↑ 20px → 300px 고정, 저장)(${await ext.ev(`getComputedStyle(document.getElementById('ctRoom')).height`)})`);
    await ext.ev(`chrome.storage.local.remove('cheeseChatTalkRoomHeight').then(() => 1)`);
    // 리모컨 단톡방 사람 줄 접기·펴기
    ok(await ext.ev(`(() => { const f = document.getElementById('ctPeopleFold'); return !f.hidden && f.getAttribute('aria-expanded') === 'true' && f.textContent.trim() === '사람 접기'; })()`), "단톡방: '사람 접기' 단추");
    await ext.ev(`document.getElementById('ctPeopleFold').click(); 1`);
    const foldGap = await ext.until(`document.getElementById('ctPeople').hidden && document.getElementById('ctRoom').getBoundingClientRect().top - document.querySelector('#ctTalkSection .cp-voters-head').getBoundingClientRect().bottom >= 10`);
    ok(foldGap, `사람 줄을 접어도 머리와 단톡방 목록 사이를 띄운다(${await ext.ev(`Math.round(document.getElementById('ctRoom').getBoundingClientRect().top - document.querySelector('#ctTalkSection .cp-voters-head').getBoundingClientRect().bottom)`)}px)`);
    ok(await ext.until(`document.getElementById('ctPeople').hidden && document.getElementById('ctPeopleFold').getAttribute('aria-expanded') === 'false' && document.getElementById('ctPeopleFold').textContent.trim() === '사람 펼치기'`) && (await ext.until(`chrome.storage.local.get('cheeseChatTalkRemotePeopleFold').then((d) => d.cheeseChatTalkRemotePeopleFold === true)`)), "누르면 사람 줄을 접고 기억한다");
    await ext.ev(`document.getElementById('ctPeopleFold').click(); 1`);
    ok(await ext.until(`!document.getElementById('ctPeople').hidden && document.querySelectorAll('#ctPeople .ct-person').length === 2`), "다시 누르면 편다");
    await ext.ev(`document.querySelector('[data-talk-view="cards"]').click(); 1`);
    await ext.until(`!document.getElementById('ctPartners').hidden && document.querySelectorAll('#ctPartners .ct-partner').length === 2`);
    ok(await ext.ev(`document.getElementById('ctPeopleFold').hidden`), "1:1 칸에서는 사람 접기 단추가 없다");
    // 목소리 섞기: 상대 목소리를 무작위로 다시 나눠 준다(서로 다른 칸)
    const voicesNow = `[...document.querySelectorAll('#ctPartners .ct-partner-voice')].map((b) => b.textContent).join()`;
    const voices0 = await ext.ev(voicesNow);
    ok(await ext.ev(`!document.getElementById('ctVoiceShuffle').hidden`), "상대가 둘이고 나눠 주기면 '목소리 섞기' 단추");
    await ext.ev(`document.getElementById('ctVoiceShuffle').click(); 1`);
    const voices1 = await ext.until(`${voicesNow} !== ${JSON.stringify(voices0)}`) ? await ext.ev(voicesNow) : voices0;
    ok(voices1 !== voices0 && new Set(voices1.split(",")).size === 2, `목소리 섞기: 다른 조합으로 다시 나눠 준다(${voices0} → ${voices1})`);
    // 좁은 창(두 열)에서도 칸 머리의 시작 시각·채팅 수가 칸 안에 보인다
    await call("Emulation.setDeviceMetricsOverride", { width: 540, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
    const metaFit = await ext.until(`[...document.querySelectorAll('#ctPartners .ct-partner')].every((card) => { const m = card.querySelector('.ct-partner-meta').getBoundingClientRect(); const c = card.getBoundingClientRect(); return m.width > 30 && m.right <= c.right + 1 && card.querySelector('.ct-partner-meta').scrollWidth <= card.querySelector('.ct-partner-meta').clientWidth + 1; })`);
    ok(metaFit, `좁은 1:1 칸: 시작 시각·채팅 수가 잘리지 않는다(${await ext.ev(`JSON.stringify([...document.querySelectorAll('#ctPartners .ct-partner')].map((card) => [Math.round(card.getBoundingClientRect().width), card.querySelector('.ct-partner-meta').textContent, Math.round(card.querySelector('.ct-partner-meta').getBoundingClientRect().right - card.getBoundingClientRect().right)]))`)})`);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
    // 최근 채팅한 사람: 마우스를 올린 동안 순서를 멈춘다
    const gapHead = await ext.ev(`Math.round(document.getElementById('ctRecent').getBoundingClientRect().top - document.querySelector('#ctRecentSection .cp-voters-head').getBoundingClientRect().bottom)`);
    ok(gapHead >= 10, `최근 채팅한 사람: 머리와 목록 사이(${gapHead}px)`);
    const recentAt = await ext.ev(`(() => { const l = document.getElementById('ctRecent'); l.scrollIntoView({ block: 'center' }); const r = l.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + Math.min(r.height / 2, 20)) }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: recentAt.x, y: recentAt.y }, ext.s);
    await ext.until(`document.getElementById('ctRecentNote').classList.contains('is-paused')`);
    const order0 = await ext.ev(`[...document.querySelectorAll('#ctRecent li')].map((li) => li.dataset.vid).join()`);
    await sock([msg("k3", "새 채팅 왔어요", "가짜대화셋"), msg("n77", "처음 왔어요", "가짜새손님")]);
    // 최근 채팅한 사람만 바뀐 상태는 1초 묶음으로 오고, 숨은 치지직 탭은 타이머가 1초 단위로 늦어진다 → 새 사람이 올 때까지 기다린다.
    await ext.until(`[...document.querySelectorAll('#ctRecent li')].some((li) => li.textContent.includes('가짜새손님'))`, 8000);
    await wait(300);
    const paused = await ext.ev(`({ order: [...document.querySelectorAll('#ctRecent li')].map((li) => li.dataset.vid).join(), last: document.querySelector('#ctRecent li:last-child').textContent, note: document.getElementById('ctRecentNote').classList.contains('is-paused') })`);
    ok(paused.order.startsWith(order0) && paused.last.includes("가짜새손님") && paused.note, `마우스를 올린 동안 순서 그대로(새 사람은 맨 뒤)(${JSON.stringify(paused)})`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 }, ext.s);
    ok(await ext.until(`document.querySelector('#ctRecent li').textContent.includes('가짜새손님') && !document.getElementById('ctRecentNote').classList.contains('is-paused')`), "마우스가 나가면 최근 채팅 순으로");
    ok(await tobs.until(`[...document.querySelectorAll('#cpObsControls [data-obs-ctl]:not([data-obs-ctl="foldBar"])')].map((b) => b.textContent || b.getAttribute('aria-label')).join() === '리모컨,읽어 주기,무작위 1명 더,대화 끝내기,단톡방,1:1 칸,읽던 채팅 멈추기(기다리는 채팅도 비움),읽던 채팅을 넘기고 다음 채팅 읽기' && document.querySelector('[data-obs-ctl="tts"]').getAttribute('aria-pressed') === 'true' && [...document.querySelectorAll('#cpObsControls .cp-obs-ctl-menu-label')].map((n) => n.textContent).join() === '빠르기,음량'`), `OBS 대화 창 조작 줄: 리모컨 · 무작위 1명 더 · 대화 끝내기 · 모양 · 읽어 주기 · 멈추기 · 다음으로 · 빠르기 · 음량(${await tobs.ev(`[...document.querySelectorAll('#cpObsControls [data-obs-ctl], #cpObsControls .cp-obs-ctl-menu-label')].map((b) => b.textContent || b.getAttribute('aria-label')).join()`)})`);
    // 조작 줄 접기: 줄 오른쪽 위 단추(list-chevrons-down-up)로 접으면 오른쪽 아래 작은 펼치기 단추만 남는다(모든 OBS 창 공용 저장값).
    const foldAt = await tobs.ev(`(() => { const f = document.querySelector('[data-obs-ctl="foldBar"]').getBoundingClientRect(); const bar = document.getElementById('cpObsControls').getBoundingClientRect(); const cs = getComputedStyle(document.querySelector('[data-obs-ctl="foldBar"]')); return { top: Math.round(f.top - bar.top), right: Math.round(bar.right - f.right), w: Math.round(f.width), radius: cs.borderTopLeftRadius }; })()`);
    ok(foldAt.top <= 10 && foldAt.right <= 10 && foldAt.w === 28 && foldAt.radius === "8px", `접기 단추는 조작 줄 오른쪽 위, 28px 둥근 네모(${JSON.stringify(foldAt)})`);
    await tobs.ev(`document.querySelector('[data-obs-ctl="foldBar"]').click(); 1`);
    ok(await tobs.until(`document.getElementById('cpObsControls').hidden && !document.getElementById('cpObsUnfold').hidden && getComputedStyle(document.getElementById('cpObsUnfold')).position === 'fixed'`) && (await ext.until(`chrome.storage.local.get('cheeseChatPollObsControls').then((d) => d.cheeseChatPollObsControls === false)`)), "조작 줄 접기 → 오른쪽 아래 펼치기 단추만");
    await tobs.ev(`document.getElementById('cpObsUnfold').click(); 1`);
    ok(await tobs.until(`!document.getElementById('cpObsControls').hidden && document.getElementById('cpObsUnfold').hidden`), "펼치기 단추로 다시 펼친다");
    ok(await tobs.ev(`(() => { const u = getComputedStyle(document.getElementById('cpObsUnfold')); return u.borderTopLeftRadius === '8px' && u.width === '28px'; })()`), "펼치기 단추도 같은 28px 둥근 네모");
    const soft = (name) => `document.querySelector('[data-obs-ctl="${name}"]').getAttribute('aria-disabled') === 'true'`;
    ok(await tobs.ev(`${soft("ttsStop")} && ${soft("ttsSkip")} && !document.querySelector('[data-obs-ctl="ttsStop"]').title && /멈추기/.test(document.querySelector('[data-obs-ctl="ttsStop"]').dataset.help)`), "읽는 채팅이 없으면 멈추기·다음으로는 잠긴다(말풍선은 직접 그린 것, title 없음)");
    // 잠긴 아이콘 단추에도 마우스를 올리면 직접 그린 말풍선이 뜬다.
    await tobs.ev(`document.querySelector('[data-obs-ctl="ttsSkip"]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); 1`);
    ok(await tobs.until(`!document.getElementById('cpTooltip').hidden && /다음 채팅/.test(document.getElementById('cpTooltip').textContent)`), `조작 줄 다음으로: 직접 그린 말풍선(${await tobs.ev(`document.getElementById('cpTooltip').textContent`)})`);
    await tobs.ev(`document.querySelector('[data-obs-ctl="ttsSkip"]').dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body })); 1`);
    // 다음으로: 읽던 채팅만 넘기고 기다리던 채팅을 읽는다 / 멈추기: 기다리는 채팅까지 비운다.
    await ext.ev(`window.__hold = true; 1`);
    await sock([msg("k1", "첫째 긴 채팅", "가짜대화하나"), msg("k1", "둘째 채팅", "가짜대화하나"), msg("k1", "셋째 채팅", "가짜대화하나")]);
    ok(await tobs.until(`!(${soft("ttsSkip")})`) && (await ext.until(`window.__spoken.at(-1).text === '첫째 긴 채팅'`)) && (await ext.ev(`!document.getElementById('cpTtsSkip').disabled`)), "읽는 동안 멈추기·다음으로를 누를 수 있다(리모컨 '다음 채팅으로'도)");
    await tobs.ev(`document.querySelector('[data-obs-ctl="ttsSkip"]').click(); 1`);
    ok(await ext.until(`window.__spoken.at(-1).text === '둘째 채팅'`), `다음으로: 둘째 채팅을 읽는다(${JSON.stringify(await ext.ev(`window.__spoken.slice(-2).map((s) => s.text)`))})`);
    await tobs.ev(`document.querySelector('[data-obs-ctl="ttsStop"]').click(); 1`);
    ok(await tobs.until(soft("ttsStop")) && (await ext.until(`document.getElementById('cpTtsSkip').disabled`)), "멈추기: 읽기를 멈추면 단추가 다시 잠긴다");
    await wait(300);
    ok((await ext.ev(`window.__spoken.at(-1).text`)) === "둘째 채팅", "멈추기는 기다리던 셋째 채팅도 읽지 않는다");
    // 리모컨 '다음 채팅으로'
    await sock([msg("k1", "리모컨 첫째", "가짜대화하나"), msg("k1", "리모컨 둘째", "가짜대화하나")]);
    await ext.until(`window.__spoken.at(-1).text === '리모컨 첫째'`);
    await ext.ev(`document.getElementById('cpTtsSkip').click(); 1`);
    ok(await ext.until(`window.__spoken.at(-1).text === '리모컨 둘째'`), "리모컨 '다음 채팅으로': 읽던 채팅을 넘기고 다음 채팅");
    await ext.ev(`document.getElementById('cpTtsStop').click(); 1`);
    // 다시 듣기: 리모컨 말풍선을 누르면 그 채팅을 바로 다시 읽는다 / OBS 말풍선을 눌러도(리모컨이 읽는다)
    await ext.ev(`[...document.querySelectorAll('#ctPartners li[data-tts-key]')].find((li) => li.textContent.includes('첫째 긴 채팅')).click(); 1`);
    ok(await ext.until(`window.__spoken.at(-1).text === '첫째 긴 채팅'`), `리모컨 말풍선을 누르면 다시 읽는다(${await ext.ev(`window.__spoken.at(-1).text`)})`);
    await ext.ev(`document.getElementById('cpTtsStop').click(); 1`);
    // ⚠ 한 번에 보낸 채팅은 시각이 같아 말풍선 키가 겹친다(가짜 소켓) → 따로 보낸 채팅을 누른다.
    await tobs.ev(`[...document.querySelectorAll('.ct-bubble[data-tts-key]')].find((b) => b.textContent.includes('켜기 전 채팅')).click(); 1`);
    ok(await ext.until(`window.__spoken.at(-1).text === '켜기 전 채팅'`), `OBS 말풍선을 누르면 리모컨이 다시 읽는다(${await ext.ev(`window.__spoken.at(-1).text`)})`);
    await ext.ev(`document.getElementById('cpTtsStop').click(); 1`);
    await ext.ev(`window.__hold = false; window.__pending = null; 1`);
    // 빠르기 고르기(직접 그린 펼침 메뉴)·음량 막대 → 리모컨과 같은 저장값
    await tobs.ev(`document.querySelector('[data-obs-menu="ttsRate"]').click(); 1`);
    await tobs.until(`!!document.querySelector('[data-obs-ctl="pick:ttsRate:1.5"]')`);
    await tobs.ev(`document.querySelector('[data-obs-ctl="pick:ttsRate:1.5"]').click(); 1`);
    ok(await tobs.ev(`(() => { const r = document.querySelector('[data-obs-range="ttsVolume"]'); return r.type === 'range' && r.step === '5' && r.min === '0' && r.max === '100'; })()`), "OBS 조작 줄 음량은 막대(0~100%, 5%씩)");
    await tobs.ev(`(() => { const r = document.querySelector('[data-obs-range="ttsVolume"]'); r.value = '60'; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatTts').then((d) => d.cheeseChatTts.rate === 1.5 && d.cheeseChatTts.volume === 0.6) && document.getElementById('cpTtsRate').textContent === '1.5배' && document.getElementById('cpTtsVolumeText').textContent === '60%'`), "OBS 조작 줄 빠르기 1.5배·음량 60% → 리모컨 읽기 설정도 같다");
    await ext.ev(`chrome.storage.local.get('cheeseChatTts').then((d) => chrome.storage.local.set({ cheeseChatTts: { ...d.cheeseChatTts, rate: 1.1, volume: 0.95 } })).then(() => 1)`);
    // 'N명'을 누르면 단톡방 사람 줄 접기·펴기
    const fold = `(() => { const c = document.querySelector('.cp-obs-count'); return [c.tagName, c.getAttribute('aria-expanded'), document.querySelector('.ct-obs-people').hidden, document.querySelectorAll('.ct-obs-person .ct-person-count').length].join(); })()`;
    ok((await tobs.ev(fold)) === "BUTTON,true,false,2", `OBS 'N명'은 접기 단추, 사람 칩마다 채팅 수(${await tobs.ev(fold)})`);
    await tobs.ev(`document.querySelector('.cp-obs-count').click(); 1`);
    ok(await tobs.until(`${fold} === 'BUTTON,false,true,2'`) && (await ext.until(`chrome.storage.local.get('cheeseChatTalkObsPeopleFold').then((d) => d.cheeseChatTalkObsPeopleFold === true)`)), `'N명'을 누르면 사람 줄을 접는다(${await tobs.ev(fold)})`);
    await tobs.ev(`document.querySelector('.cp-obs-count').click(); 1`);
    ok(await tobs.until(`${fold} === 'BUTTON,true,false,2'`), "한 번 더 누르면 편다");
    // 읽는 말풍선: 리모컨 칸과 OBS 에 빛 번짐 깜빡임
    await ext.ev(`window.__hold = true; 1`);
    await sock([msg("k1", "빛나는 채팅", "가짜대화하나")]);
    ok(await ext.until(`[...document.querySelectorAll('#ctPartners li.is-speaking')].some((li) => li.textContent.includes('빛나는 채팅'))`) && (await tobs.until(`(() => { const b = document.querySelector('.ct-bubble.is-speaking'); return b && b.textContent.includes('빛나는 채팅') && getComputedStyle(b).animationName === 'ct-speaking'; })()`)), "읽는 채팅: 리모컨 칸·OBS 말풍선에 빛 번짐 깜빡임");
    await ext.ev(`(() => { window.__hold = false; const u = window.__pending; window.__pending = null; u && u.onend && u.onend(); return 1; })()`);
    ok(await tobs.until(`!document.querySelector('.ct-bubble.is-speaking')`) && (await ext.until(`!document.querySelector('#ctPartners li.is-speaking')`)), "다 읽으면 깜빡임을 걷는다");
    // 조작 줄 읽어 주기 끄고 켜기(리모컨 스위치와 같은 값)
    await tobs.ev(`document.querySelector('[data-obs-ctl="tts"]').click(); 1`);
    ok(await ext.until(`!document.getElementById('cpTtsOn').checked && chrome.storage.local.get('cheeseChatTts').then((d) => d.cheeseChatTts.sources.talk === false)`) && (await tobs.until(`document.querySelector('[data-obs-ctl="tts"]').getAttribute('aria-pressed') === 'false'`)), "OBS 조작 줄 '읽어 주기'로 끄면 리모컨 스위치도 꺼진다");
    const spokenBefore = await ext.ev(`window.__spoken.length`);
    await sock([msg("k1", "끈 뒤 채팅", "가짜대화하나")]);
    await ext.until(`[...document.querySelectorAll('#ctPartners li')].some((li) => li.textContent.includes('끈 뒤 채팅'))`);
    await wait(200);
    ok((await ext.ev(`window.__spoken.length`)) === spokenBefore, "끄면 읽지 않는다");
    await tobs.ev(`document.querySelector('[data-obs-ctl="tts"]').click(); 1`);
    ok(await ext.until(`document.getElementById('cpTtsOn').checked`), "조작 줄로 다시 켜기");
    // 사람별 칸: 채팅이 넘칠 만큼 쌓인 뒤 대화방 → 사람별 칸으로 바꿔도 칸마다 맨 아래(최신)를 보이고 새 채팅을 따라간다(오갈 때도).
    const many = [];
    for (let i = 0; i < 16; i += 1) many.push(msg("k1", `넘치는 채팅 하나 ${i}`, "가짜대화하나"), msg("k2", `넘치는 채팅 둘 ${i}`, "가짜대화둘"));
    await sock(many);
    await tobs.until(`[...document.querySelectorAll('.ct-obs-room .ct-bubble')].some((p) => p.textContent.includes('넘치는 채팅 둘 15'))`);
    // 목록 위에 마우스를 올려도 말풍선 폭이 그대로(⚠ 예전에는 스크롤 막대가 생기며 폭이 줄었다).
    const roomW = await tobs.ev(`(() => { const r = document.querySelector('.ct-obs-room'); return [r.clientWidth, getComputedStyle(r).scrollbarWidth, r.scrollHeight > r.clientHeight].join(); })()`);
    const roomRect = await tobs.ev(`(() => { const r = document.querySelector('.ct-obs-room').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: roomRect.x, y: roomRect.y }, tobs.s);
    await wait(150);
    const roomWHover = await tobs.ev(`(() => { const r = document.querySelector('.ct-obs-room'); return [r.clientWidth, getComputedStyle(r).scrollbarWidth, r.scrollHeight > r.clientHeight, r.matches(':hover')].join(); })()`);
    ok(roomW.endsWith(',true') && roomWHover === `${roomW},true`, `스크롤이 있는 단톡방 목록에 마우스를 올려도 폭 그대로(${roomW} → ${roomWHover})`);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 2 }, tobs.s);
    const cardBottoms = `JSON.stringify([...document.querySelectorAll('.ct-obs-partner .ct-obs-chats')].map((l) => l.scrollHeight > l.clientHeight + 4 ? Math.round(l.scrollHeight - l.scrollTop - l.clientHeight) : -1))`;
    const atBottom = (json) => { const v = JSON.parse(json); return v.length === 2 && v.every((d) => d >= 0 && d < 24); };
    await tobs.ev(`document.querySelector('[data-obs-ctl="talkLayout:cards"]').click(); 1`);
    await tobs.until(`document.querySelectorAll('.ct-obs-partner .ct-obs-chats .ct-bubble').length > 20`);
    await wait(400);
    const first = await tobs.ev(cardBottoms);
    ok(atBottom(first), `대화방 → 사람별 칸: 칸마다 맨 아래(최신)(맨 아래까지 남은 px ${first}, -1 은 넘치지 않음)`);
    await tobs.ev(`document.querySelector('[data-obs-ctl="talkLayout:room"]').click(); 1`);
    await tobs.until(`!!document.querySelector('.ct-obs-room')`);
    await tobs.ev(`document.querySelector('[data-obs-ctl="talkLayout:cards"]').click(); 1`);
    await tobs.until(`document.querySelectorAll('.ct-obs-partner').length === 2`);
    await wait(400);
    const again = await tobs.ev(cardBottoms);
    ok(atBottom(again), `다시 사람별 칸(전에 만든 칸을 다시 씀): 칸마다 맨 아래(${again})`);
    await sock([msg("k1", "바꾼 뒤 새 채팅", "가짜대화하나")]);
    await tobs.until(`[...document.querySelectorAll('.ct-obs-partner .ct-bubble')].some((p) => p.textContent.includes('바꾼 뒤 새 채팅'))`);
    await wait(300);
    const fresh = await tobs.ev(`(() => { const b = [...document.querySelectorAll('.ct-obs-partner .ct-bubble')].find((p) => p.textContent.includes('바꾼 뒤 새 채팅')); const l = b.closest('.ct-obs-chats'); const r = b.getBoundingClientRect(), lr = l.getBoundingClientRect(); return { visible: r.bottom <= lr.bottom + 2 && r.top >= lr.top - 2, left: Math.round(l.scrollHeight - l.scrollTop - l.clientHeight) }; })()`);
    ok(fresh.visible, `바꾼 뒤 새 채팅이 칸 안에 보인다(${JSON.stringify(fresh)})`);
    ok(await tobs.until(`document.querySelectorAll('.ct-obs-partner').length === 2 && document.querySelectorAll('.ct-obs-partner .ct-obs-close').length === 2 && getComputedStyle(document.querySelector('.ct-obs-partner .ct-obs-chats')).overflowY === 'auto'`) && (await ext.until(`chrome.storage.local.get('cheeseChatTalkObsLayout').then((d) => d.cheeseChatTalkObsLayout === 'cards')`)), "조작 줄 '1:1 칸': 상대마다 칸(닫기·스크롤 목록), 저장도 바뀐다");
    await call("Emulation.setDeviceMetricsOverride", { width: 300, height: 520, deviceScaleFactor: 1, mobile: false }, tobs.s);
    await tobs.ev(`document.querySelector('.ct-obs-partner .ct-obs-name span').textContent = '아주아주긴가짜닉네임입니다정말로길어요'; 1`);
    const narrowName = await tobs.until(`(() => { const card = document.querySelector('.ct-obs-partner'); const name = card.querySelector('.ct-obs-name span').getBoundingClientRect(); const close = card.querySelector('.ct-obs-close').getBoundingClientRect(); const c = card.getBoundingClientRect(); return name.right <= close.left + 1 && name.right <= c.right && getComputedStyle(card.querySelector('.ct-obs-chats')).paddingLeft !== '0px'; })()`);
    ok(narrowName, "좁은 OBS 창: 닉네임은 칸 안에서 말줄임(닫기 단추와 겹치지 않음), 목록 안쪽 여백(빛 번짐 자리)");
    await call("Emulation.clearDeviceMetricsOverride", {}, tobs.s);
    await ext.ev(`document.querySelector('#ctPartners .ct-partner:last-child [data-talk-remove]').click(); 1`);
    ok(await tobs.until(`document.querySelectorAll('.ct-obs-partner').length === 1 && /가짜대화하나님과 대화/.test(document.querySelector('.cp-obs-title').textContent) && [...document.querySelectorAll('.ct-obs-partner .ct-msg.is-host')].some((m) => m.textContent.includes('스트리머 답장'))`) && (await ext.until(`document.querySelectorAll('#ctPartners .ct-partner').length === 1`)), "상대 하나 빼기 → 1:1(OBS 제목 'OO님과 대화', 한 명이면 칸에도 스트리머 채팅)");
    ok(await ext.ev(`!document.querySelector('.cp-obs-settings [data-talk-layout]')`), "대화 OBS 모양은 리모컨에서 뺐다(OBS 조작 줄에서 바꾼다)");
    await tobs.ev(`document.querySelector('[data-obs-ctl="talkLayout:room"]').click(); 1`);
    ok(await tobs.until(`document.querySelectorAll('.ct-obs-person').length === 1 && !!document.querySelector('.ct-obs-room')`), "조작 줄에서 '단톡방'으로 돌리기");
    // 한 명을 뺀 단톡방: '○○님이 나갔습니다.' 줄과 그 사람이 남긴 채팅(회색)이 남는다(리모컨·OBS 같게).
    const leaveObs = await tobs.until(`(() => { const e = [...document.querySelectorAll('.ct-obs-room .ct-msg-event')].at(-1); return !!e && /^가짜대화(하나|둘)님이 나갔습니다\.$/.test(e.textContent) && document.querySelectorAll('.ct-obs-room .ct-msg.is-left').length > 0 && parseFloat(getComputedStyle(e.querySelector('span')).borderRadius) > 100; })()`);
    ok(leaveObs, `OBS 단톡방: 나간 사람 줄과 남긴 채팅(${await tobs.ev(`[...document.querySelectorAll('.ct-obs-room > *')].slice(-4).map((n) => n.className + ':' + n.textContent.slice(0, 20)).join(' | ')`)})`);
    // 단톡방 '최신으로' 단추: 위로 올리면 오른쪽 아래 화살표, 그사이 새 채팅이 오면 폭 넓은 미리보기, 누르면 맨 아래로.
    await tobs.ev(`(() => { const r = document.querySelector('.ct-obs-room'); r.scrollTop = 0; r.dispatchEvent(new Event('scroll')); return 1; })()`);
    const jumpChevron = await tobs.until(`(() => { const r = document.querySelector('.ct-obs-room'); const j = r.querySelector(':scope > .ct-jump'); if (!j || j.hidden) return false; const b = j.firstElementChild.getBoundingClientRect(), rr = r.getBoundingClientRect(); return !j.firstElementChild.classList.contains('is-preview') && rr.right - b.right >= 0 && rr.right - b.right < 24 && rr.bottom - b.bottom >= 0 && rr.bottom - b.bottom < 40 && b.width < 50; })()`, 3000);
    ok(jumpChevron, `위로 올리면 오른쪽 아래 '최신으로' 화살표(${await tobs.ev(`JSON.stringify((() => { const j = document.querySelector('.ct-obs-room > .ct-jump'); const r = document.querySelector('.ct-obs-room'); return j ? { hidden: j.hidden, cls: j.firstElementChild.className, stick: r.dataset.stick, b: j.firstElementChild.getBoundingClientRect().toJSON(), r: r.getBoundingClientRect().toJSON() } : null; })())`)})`);
    // 가짜 배지 그림은 불러오지 못해 곧 지워진다(그림 오류 시 지움) → 미리보기에 배지를 그렸는지는 그리는 순간에 적어 둔다.
    await tobs.ev(`(() => { window.__jumpBadge = 0; new MutationObserver(() => { const n = document.querySelectorAll('.ct-obs-room .ct-jump-name img.cp-badge').length; if (n > window.__jumpBadge) window.__jumpBadge = n; }).observe(document.body, { childList: true, subtree: true }); return 1; })()`);
    await sock([{ ...msg("k1", "올려 보는 동안 온 채팅 {:e1:}", "가짜대화하나"), extras: JSON.stringify({ emojis: { e1: "https://ssl.pstatic.net/static/nng/glive/fake/e1.png" } }) }]);
    const jumpPreview = await tobs.until(`(() => { const r = document.querySelector('.ct-obs-room'); const b = r.querySelector(':scope > .ct-jump .ct-jump-btn'); if (!b || !b.classList.contains('is-preview')) return false; const rr = r.getBoundingClientRect(), br = b.getBoundingClientRect(); return /가짜대화하나/.test(b.querySelector('.ct-jump-name').textContent) && window.__jumpBadge === (window.__cheeseChatPollPage.state.talk.partners.find((p) => p.name === '가짜대화하나')?.badges.length ?? -1) && b.querySelector('.ct-jump-text').textContent.trim() === '올려 보는 동안 온 채팅' && /e1\.png$/.test(b.querySelector('.ct-jump-text img')?.src || '') && br.width > rr.width * 0.9 && rr.right - br.right < 24 && r.scrollTop < 40; })()`, 4000);
    ok(jumpPreview, `그사이 새 채팅이 오면 목록 폭만큼 넓어져 그 채팅을 배지·이모티콘과 함께 미리 보여 준다(자리는 그대로)(${await tobs.ev(`JSON.stringify((() => { const r = document.querySelector('.ct-obs-room'); const b = r.querySelector('.ct-jump-btn'); const rr = r.getBoundingClientRect(), br = b.getBoundingClientRect(); return { cls: b.className, bw: Math.round(br.width), rw: Math.round(rr.width), gapR: Math.round(rr.right - br.right), top: r.scrollTop, jumpBadges: window.__jumpBadge, partnerBadges: window.__cheeseChatPollPage.state.talk.partners.map((p) => p.name + ':' + p.badges.length) }; })())`)})`);
    await tobs.ev(`document.querySelector('.ct-obs-room .ct-jump-btn').click(); 1`);
    ok(await tobs.until(`(() => { const r = document.querySelector('.ct-obs-room'); return r.scrollHeight - r.scrollTop - r.clientHeight < 4 && r.querySelector(':scope > .ct-jump').hidden; })()`, 2000), "누르면 최신 채팅(맨 아래)으로, 단추는 숨는다");
    const viewBefore = await ext.ev(`document.querySelector('[data-talk-view][aria-pressed="true"]')?.dataset.talkView || 'cards'`);
    await ext.ev(`document.querySelector('[data-talk-view="room"]')?.click(); 1`);
    ok(await ext.until(`(() => { const rows = [...document.querySelectorAll('#ctRoom .ct-msg-event')]; const e = rows.at(-1); if (!e || !/님이 나갔습니다\.$/.test(e.textContent)) return false; const cs = getComputedStyle(e); return cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.borderTopWidth === '0px' && rows.some((r) => r.classList.contains('is-join')) && document.querySelectorAll('#ctRoom .ct-msg.is-left').length > 0; })()`), "리모컨 단톡방에도 '들어왔습니다'·'나갔습니다' 줄(말풍선 안이 아니라 OBS 처럼 가운데 알약), 나간 사람 채팅");
    await ext.ev(`document.querySelector('[data-talk-view="${viewBefore}"]')?.click(); 1`);
    await ext.ev(`document.getElementById('cpOpenObs').click(); 1`);
    ok(await ext.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').endsWith('&view=obs&kind=talk')))`), "대화 탭 'OBS 창 열기'는 대화 OBS 창");
    await tobs.ev(`document.querySelector('[data-obs-ctl="talkEnd"]').click(); 1`);
    ok(await ext.until(`document.getElementById('ctTalkSection').hidden && !window.__cheeseChatPollPage.state.talk.partners.length`) && (await tobs.until(`document.querySelector('.cp-obs-idle')?.textContent === '대화 상대를 고르면 여기에 보입니다'`)) && (await live.until(`!document.querySelector('[data-cheese-talk-partner]')`, 3000)), "대화 끝내기(OBS 조작 줄): 리모컨·OBS·채팅창 표시를 걷는다");
    ok(await ext.ev(`[...document.querySelectorAll('#ctRecent li')].find((li) => li.textContent.includes('가짜대화하나'))?.dataset.out === 'talked' && !document.getElementById('ctTalkedClear').hidden`), "대화한 사람은 '이미 대화함'으로 무작위에서 빠지고 기억 지우기 단추");
    ok(await ext.ev(`(() => { const b = document.getElementById('ctTalkedClear'); return b.classList.contains('cr-prev-clear') && b.classList.contains('is-danger') && b.textContent.startsWith('이미 대화한 사람 기억 지우기 (') && b.textContent.endsWith('명)'); })()`), "기억 지우기 단추는 '이전 추첨 당첨자 기억 지우기'와 같은 모양");
    await ext.ev(`document.getElementById('ctTalkedClear').click(); 1`);
    ok(await ext.until(`document.getElementById('ctTalkedClear').textContent === '한 번 더 누르면 지웁니다' && !document.getElementById('ctTalkedClear').hidden`), "한 번 누르면 묻는다");
    await ext.ev(`document.getElementById('ctTalkedClear').click(); 1`);
    ok(await ext.until(`document.getElementById('ctTalkedClear').hidden && window.__cheeseChatPollPage.state.talk.talkedCount === 0`), "두 번 누르면 지운다");
    // 채팅이 아직 없는 상대: 점 세 개, OBS 닫기 단추로 그 사람과 대화 끝내기
    await ext.ev(`[...document.querySelectorAll('#ctRecent li')].find((li) => li.textContent.includes('가짜대화하나')).click(); 1`);
    ok(await tobs.until(`document.querySelectorAll('.ct-obs-room .ct-typing i').length === 3 && !/기다리는 중/.test(document.querySelector('.ct-obs-room').textContent)`), "채팅이 없으면 글자 대신 점 세 개");
    await tobs.ev(`document.querySelector('.ct-obs-person .ct-obs-close').click(); 1`);
    ok(await ext.until(`!window.__cheeseChatPollPage.state.talk.partners.length`) && (await tobs.until(`!!document.querySelector('.cp-obs-idle')`)), "OBS 닫기 단추로 그 사람과 대화 끝내기");
    await ext.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => /&kind=talk$/.test(t.url || '')).map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
    await call("Target.closeTarget", { targetId: tobs.targetId }).catch(() => {});
    // 채팅 프로필 팝업 '대화하기'(내 방송): 대화 후보에 없는 사람도 바로 상대로, 리모컨은 열려 있으니 그대로·대화 OBS 창은 뒤쪽에 연다.
    {
      const POP_UID = "9".repeat(32);
      await live.ev(`(() => {
        window.postMessage({ source: 'cheese-comment-block', type: 'profile', userIdHash: '${POP_UID}', nickname: '가짜팝업손님' }, '*');
        const pop = document.createElement('div');
        pop.setAttribute('role', 'alertdialog');
        pop.setAttribute('aria-modal', 'true');
        pop.id = 'fakeProfilePop';
        pop.innerHTML = '<div class="_information_pp"><div class="_name_pp"><span class="_text_pp">가짜팝업손님</span></div></div><div class="_list_pp"><button type="button" class="_item_pp">메시지 신고</button></div>';
        setTimeout(() => document.body.append(pop), 50);
        return 1;
      })()`);
      const shown = await live.until(`(() => { const b = document.querySelector('#fakeProfilePop .cheese-chat-talk-item'); return !!b && b.textContent === '대화하기' && !b.disabled && b.classList.contains('_item_pp'); })()`, 4000);
      ok(shown, `팝업에 '대화하기'(치지직 메뉴 단추 모양): ${await live.ev(`document.getElementById('fakeProfilePop')?.innerHTML.slice(0, 300)`)}`);
      const remoteCount = await ext.ev(`chrome.tabs.query({}).then((tabs) => tabs.filter((t) => /chatPoll\.html\?tab=\d+$/.test(t.url || '')).length)`);
      await live.ev(`document.querySelector('#fakeProfilePop .cheese-chat-talk-item').click(); 1`);
      ok(await ext.until(`window.__cheeseChatPollPage.state.talk.partners.length === 1 && document.querySelector('#ctPartners .ct-partner-name')?.textContent.includes('가짜팝업손님')`), "'대화하기' → 대화 후보에 없던 사람이 대화 상대");
      // 프로필 팝업으로 처음 시작하면 채팅창 위에 대화 안내 → '다시 보지 않기'
      const talkNotice = `document.querySelector('.cheese-chat-poll-prompt[data-talk-notice]')`;
      ok(await live.until(`(() => { const n = ${talkNotice}; return !!n && n.textContent.includes('대화는 채팅을 모아 보여 주는 기능입니다') && n.textContent.includes('1:1 대화나 단톡방이 아니라'); })()`, 4000), "프로필 팝업으로 대화를 시작하면 채팅창 위에 대화 안내");
      await live.ev(`${talkNotice}.querySelector('[data-talk-notice-choice="hide"]').click(); 1`);
      ok(await live.until(`!${talkNotice}`, 2000) && (await ext.until(`chrome.storage.local.get('cheeseChatTalkNoticeHidden').then((d) => d.cheeseChatTalkNoticeHidden === true)`)), "'다시 보지 않기' → 안내를 닫고 기억한다");
      ok(await live.until(`(() => { const b = document.querySelector('#fakeProfilePop .cheese-chat-talk-item'); return b.textContent === '대화 중' && b.disabled; })()`, 2000), "누른 뒤 단추는 '대화 중'(잠김)");
      ok(await ext.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').endsWith('&view=obs&kind=talk')))`, 5000) && (await ext.ev(`chrome.tabs.query({}).then((tabs) => tabs.filter((t) => /chatPoll\.html\?tab=\d+$/.test(t.url || '')).length)`)) === remoteCount, "'대화하기' → 대화 OBS 창을 열고, 열린 리모컨은 새로 열지 않는다");
      // 다른 사람 팝업: 상대가 있으면 '대화에 넣기'
      await live.ev(`(() => { document.getElementById('fakeProfilePop').remove(); window.postMessage({ source: 'cheese-comment-block', type: 'profile', userIdHash: '${"8".repeat(32)}', nickname: '가짜둘째손님' }, '*'); const pop = document.createElement('div'); pop.setAttribute('role', 'alertdialog'); pop.setAttribute('aria-modal', 'true'); pop.id = 'fakeProfilePop'; pop.innerHTML = '<div class="_information_pp"><div class="_name_pp"><span class="_text_pp">가짜둘째손님</span></div></div><div class="_list_pp"><button type="button" class="_item_pp">메시지 신고</button></div>'; setTimeout(() => document.body.append(pop), 50); return 1; })()`);
      ok(await live.until(`document.querySelector('#fakeProfilePop .cheese-chat-talk-item')?.textContent === '대화에 넣기'`, 4000), "상대가 있으면 다른 사람 팝업은 '대화에 넣기'");
      // '대화에 넣기' → 두 번째 상대, 대화 OBS 창은 하나 그대로(새로 열지 않음)이고 맨 앞으로 나온다.
      const talkObsWindows = `chrome.tabs.query({}).then((tabs) => tabs.filter((t) => /&view=obs&kind=talk$/.test(t.url || '')))`;
      ok(await ext.until(`Promise.all([${talkObsWindows}, chrome.windows.getLastFocused()]).then(([tabs, last]) => tabs.length === 1 && tabs[0].windowId === last.id)`, 3000), "'대화하기'로 새로 연 대화 OBS 창은 맨 앞");
      await ext.ev(`chrome.windows.update(chrome.windows.WINDOW_ID_CURRENT, { focused: true }).then(() => 1, () => 1)`);
      await live.ev(`document.querySelector('#fakeProfilePop .cheese-chat-talk-item').click(); 1`);
      ok(await ext.until(`window.__cheeseChatPollPage.state.talk.partners.length === 2`), "'대화에 넣기' → 두 번째 대화 상대");
      await wait(800);
      const obsInfo = await ext.ev(`Promise.all([${talkObsWindows}, chrome.windows.getLastFocused()]).then(([tabs, last]) => ({ count: tabs.length, front: tabs.length === 1 && tabs[0].windowId === last.id }))`);
      ok(obsInfo.count === 1, `'대화에 넣기'는 대화 OBS 창을 하나 더 열지 않는다(${JSON.stringify(obsInfo)})`);
      ok(obsInfo.front, `'대화에 넣기' → 열린 대화 OBS 창이 맨 앞(마지막으로 포커스된 창)(${JSON.stringify(obsInfo)})`);
      // 내 닉네임 팝업에는 보이지 않는다
      await live.ev(`(() => { document.getElementById('fakeProfilePop').remove(); window.postMessage({ source: 'cheese-comment-block', type: 'profile', userIdHash: '${MY}', nickname: '가짜스트리머' }, '*'); const pop = document.createElement('div'); pop.setAttribute('role', 'alertdialog'); pop.setAttribute('aria-modal', 'true'); pop.id = 'fakeProfilePop'; pop.innerHTML = '<div class="_information_pp"><div class="_name_pp"><span class="_text_pp">가짜스트리머</span></div></div><div class="_list_pp"><button type="button" class="_item_pp">메시지 신고</button></div>'; setTimeout(() => document.body.append(pop), 50); return 1; })()`);
      await wait(600);
      ok(await live.ev(`(() => { const b = document.querySelector('#fakeProfilePop .cheese-chat-talk-item'); return !b || getComputedStyle(b).display === 'none'; })()`), "내 닉네임 팝업에는 '대화하기'가 보이지 않는다");
      await live.ev(`document.getElementById('fakeProfilePop')?.remove(); 1`);
      await ext.ev(`document.getElementById('ctEnd').click(); 1`);
      await ext.until(`document.getElementById('ctEnd').classList.contains('is-confirm')`, 2000);
      await ext.ev(`document.getElementById('ctEnd').click(); 1`);
      ok(await ext.until(`!window.__cheeseChatPollPage.state.talk.partners.length`), "팝업으로 넣은 대화도 대화 끝내기로 끝난다");
      // 대화 중에 대화 OBS 창을 닫으면 채팅창 위에서 대화도 끝낼지 묻는다(계속하기 · 대화 끝내기).
      // 대화 OBS 창이 다 뜨고(제목을 정한 뒤 치지직 탭에 붙는다) 붙을 틈을 준 뒤 닫는다.
      const talkObsReady = async () => {
        const end = Date.now() + 6000;
        while (Date.now() < end) {
          const { targetInfos } = await call("Target.getTargets");
          const info = targetInfos.find((t) => /&view=obs&kind=talk$/.test(t.url || ""));
          if (info) {
            const { sessionId } = await call("Target.attachToTarget", { targetId: info.targetId, flatten: true });
            const deadline = Date.now() + 5000;
            while (Date.now() < deadline) {
              const r = await call("Runtime.evaluate", { expression: "document.title.includes('대화 OBS') && !!document.querySelector('.cp-obs-idle, .ct-obs-room, .ct-obs-partner')", returnByValue: true }, sessionId).catch(() => null);
              if (r?.result?.value) break;
              await wait(100);
            }
            await wait(700);
            return sessionId;
          }
          await wait(100);
        }
        return false;
      };
      const closeTalkObs = async () => (await talkObsReady()) && ext.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => /&view=obs&kind=talk$/.test(t.url || '')).map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
      const talkPrompt = `document.querySelector('.cheese-chat-poll-prompt[data-talk-prompt]')`;
      await live.ev(`(() => { window.postMessage({ source: 'cheese-comment-block', type: 'profile', userIdHash: '${POP_UID}', nickname: '가짜팝업손님' }, '*'); const pop = document.createElement('div'); pop.setAttribute('role', 'alertdialog'); pop.setAttribute('aria-modal', 'true'); pop.id = 'fakeProfilePop'; pop.innerHTML = '<div class="_information_pp"><div class="_name_pp"><span class="_text_pp">가짜팝업손님</span></div></div><div class="_list_pp"><button type="button" class="_item_pp">메시지 신고</button></div>'; setTimeout(() => document.body.append(pop), 50); return 1; })()`);
      await live.until(`document.querySelector('#fakeProfilePop .cheese-chat-talk-item')?.textContent === '대화하기'`, 4000);
      await live.ev(`document.querySelector('#fakeProfilePop .cheese-chat-talk-item').click(); document.getElementById('fakeProfilePop').remove(); 1`);
      await ext.until(`window.__cheeseChatPollPage.state.talk.partners.length === 1`);
      ok(await live.ev(`!document.querySelector('.cheese-chat-poll-prompt[data-talk-notice]')`), "'다시 보지 않기' 뒤에는 대화를 새로 시작해도 안내가 뜨지 않는다");
      await closeTalkObs();
      const askShown = await live.until(`(() => { const p = ${talkPrompt}; return !!p && p.textContent.includes('대화 OBS 창을 닫았습니다.') && p.textContent.includes('상대 1명') && [...p.querySelectorAll('[data-talk-close-choice]')].map((b) => b.textContent).join('|') === '대화 끝내기|계속하기|다음부터 바로 끝내기'; })()`, 4000);
      ok(askShown, `대화 중 대화 OBS 창을 닫으면 채팅창 위에서 묻는다(${await live.ev(`${talkPrompt}?.textContent || '없음'`)})`);
      await live.ev(`${talkPrompt}.querySelector('[data-talk-close-choice="keep"]').click(); 1`);
      ok(await live.until(`!${talkPrompt}`, 2000) && (await ext.ev(`window.__cheeseChatPollPage.state.talk.partners.length === 1`)), "'계속하기' → 카드만 걷고 대화는 그대로");
      await ext.ev(`chrome.windows.create({ url: '${`chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs&kind=talk`}', type: 'popup', width: 600, height: 380 }).then(() => 1)`);
      await closeTalkObs();
      ok(await live.until(`!!${talkPrompt}`, 4000), "다시 열었다 닫아도 묻는다");
      await live.ev(`${talkPrompt}.querySelector('[data-talk-close-choice="end"]').click(); 1`);
      ok(await ext.until(`!window.__cheeseChatPollPage.state.talk.partners.length`) && (await live.until(`!${talkPrompt}`, 2000)) && (await ext.ev(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => /chatPoll\\.html\\?tab=\\d+$/.test(t.url || '')))`)), "'대화 끝내기' → 대화를 끝낸다(원래 열려 있던 리모컨은 그대로)");
      // 대화가 없으면 묻지 않는다
      await ext.ev(`chrome.windows.create({ url: '${`chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs&kind=talk`}', type: 'popup', width: 600, height: 380 }).then(() => 1)`);
      await closeTalkObs();
      await wait(1500);
      ok(await live.ev(`!${talkPrompt}`), "대화가 없을 때 대화 OBS 창을 닫으면 묻지 않는다");
      // 대화 OBS 창 오른쪽 위 X: 대화 중이면 창 안에서 묻는다(닫지 않기 · 창만 닫기 · 대화 끝내기).
      const talkObsOpenCount = () => ext.ev(`chrome.tabs.query({}).then((tabs) => tabs.filter((t) => /&view=obs&kind=talk$/.test(t.url || '')).length)`);
      const addByPopover = async () => {
        await live.ev(`(() => { window.postMessage({ source: 'cheese-comment-block', type: 'profile', userIdHash: '${POP_UID}', nickname: '가짜팝업손님' }, '*'); const pop = document.createElement('div'); pop.setAttribute('role', 'alertdialog'); pop.setAttribute('aria-modal', 'true'); pop.id = 'fakeProfilePop'; pop.innerHTML = '<div class="_information_pp"><div class="_name_pp"><span class="_text_pp">가짜팝업손님</span></div></div><div class="_list_pp"><button type="button" class="_item_pp">메시지 신고</button></div>'; setTimeout(() => document.body.append(pop), 50); return 1; })()`);
        await live.until(`document.querySelector('#fakeProfilePop .cheese-chat-talk-item')?.textContent === '대화하기'`, 4000);
        await live.ev(`document.querySelector('#fakeProfilePop .cheese-chat-talk-item').click(); document.getElementById('fakeProfilePop').remove(); 1`);
        await ext.until(`window.__cheeseChatPollPage.state.talk.partners.length === 1`);
      };
      const obsEv = async (sessionId, expression) => (await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sessionId))?.result?.value;
      await addByPopover();
      let os = await talkObsReady();
      const corner = await obsEv(os, `(() => { const x = document.getElementById('cpObsClose').getBoundingClientRect(), bg = document.getElementById('cpObsBgButton').getBoundingClientRect(); return { right: Math.round(innerWidth - x.right), top: Math.round(x.top), bgLeftOfX: bg.right <= x.left, hiddenOpacity: getComputedStyle(document.getElementById('cpObsClose')).opacity }; })()`);
      ok(corner.right === 8 && corner.top === 8 && corner.bgLeftOfX && corner.hiddenOpacity === '0', `OBS 창 오른쪽 위 X(맨 오른쪽, 배경 단추는 그 왼쪽, 마우스를 올리지 않으면 안 보임)(${JSON.stringify(corner)})`);
      await obsEv(os, `document.getElementById('cpObsClose').click(); 1`);
      await wait(300);
      const modal = await obsEv(os, `(() => { const m = document.getElementById('ctObsCloseModal'); return { shown: !m.hidden, text: m.textContent.replace(/\s+/g, ' ').trim(), endBg: getComputedStyle(m.querySelector('[data-talk-obs-close="end"]')).backgroundColor }; })()`);
      ok(modal.shown && modal.text.includes('대화는 아직 이어지고 있습니다(상대 1명)') && modal.text.includes('창만 닫기') && modal.endBg === 'rgb(224, 49, 49)', `대화 중 X → 창 안에서 묻는다(${JSON.stringify(modal)})`);
      await obsEv(os, `document.querySelector('[data-talk-obs-close="cancel"]').click(); 1`);
      await wait(300);
      ok((await obsEv(os, `document.getElementById('ctObsCloseModal').hidden`)) && (await talkObsOpenCount()) === 1, "'닫지 않기' → 창은 그대로");
      await obsEv(os, `document.getElementById('cpObsClose').click(); 1`);
      await wait(300);
      await obsEv(os, `document.querySelector('[data-talk-obs-close="keep"]').click(); 1`).catch(() => {});
      ok(await ext.until(`chrome.tabs.query({}).then((tabs) => !tabs.some((t) => /&view=obs&kind=talk$/.test(t.url || '')))`, 4000), "'창만 닫기' → 창이 닫힌다");
      await wait(1500);
      ok((await live.ev(`!${talkPrompt}`)) && (await ext.ev(`window.__cheeseChatPollPage.state.talk.partners.length === 1`)), "'창만 닫기'는 대화를 이어 가고 채팅창 위에서 다시 묻지 않는다");
      await ext.ev(`chrome.windows.create({ url: '${`chrome-extension://${extId}/chatPoll.html?tab=${tabId}&view=obs&kind=talk`}', type: 'popup', width: 600, height: 380 }).then(() => 1)`);
      os = await talkObsReady();
      await obsEv(os, `document.getElementById('cpObsClose').click(); 1`);
      await wait(300);
      await obsEv(os, `document.querySelector('[data-talk-obs-close="end"]').click(); 1`).catch(() => {});
      ok(await ext.until(`!window.__cheeseChatPollPage.state.talk.partners.length`) && (await ext.until(`chrome.tabs.query({}).then((tabs) => !tabs.some((t) => /&view=obs&kind=talk$/.test(t.url || '')))`, 4000)), "'대화 끝내기' → 대화를 끝내고 창을 닫는다");
      await wait(1200);
      ok(await live.ev(`!${talkPrompt}`), "X 로 답했으면 채팅창 위에서 다시 묻지 않는다");
      // 채팅창 카드는 더 크고 눈에 띄게(주황 테두리·빛 번짐, 큰 글자)
      await addByPopover();
      await closeTalkObs();
      await live.until(`!!${talkPrompt}`, 4000);
      // 치지직 기본 채팅창 폭(약 340px)에서 잰다
      const asideWidth = await live.ev(`(() => { const a = document.querySelector('aside#aside-chatting'); const w = a.style.width; a.style.width = '340px'; a.style.flex = '0 0 340px'; return w; })()`);
      const look = await live.ev(`(() => { const p = ${talkPrompt}; const cs = getComputedStyle(p); return { border: cs.borderTopWidth + ' ' + cs.borderTopColor, shadow: cs.boxShadow.includes('255, 146, 43'), title: getComputedStyle(p.querySelector('strong')).fontSize, icon: !!p.querySelector('strong svg'), endBg: getComputedStyle(p.querySelector('[data-talk-close-choice="end"]')).backgroundColor, btnFont: parseFloat(getComputedStyle(p.querySelector('[data-talk-close-choice="keep"]')).fontSize), oneRow: new Set([...p.querySelectorAll('[data-talk-close-choice]')].map((b) => Math.round(b.getBoundingClientRect().top))).size === 1, inside: [...p.querySelectorAll('[data-talk-close-choice]')].every((b) => b.getBoundingClientRect().right <= p.getBoundingClientRect().right - 2), w: Math.round(p.getBoundingClientRect().width), spare: Math.round(p.getBoundingClientRect().right - Math.max(...[...p.querySelectorAll('[data-talk-close-choice]')].map((b) => b.getBoundingClientRect().right))) }; })()`);
      ok(look.border === '2px rgb(255, 146, 43)' && look.shadow && look.title === '16px' && look.icon && look.endBg === 'rgb(224, 49, 49)' && look.btnFont >= 12 && look.btnFont <= 13 && look.oneRow && look.inside, `채팅창 카드: 주황 테두리·빛 번짐, 큰 제목·아이콘, 붉은 '대화 끝내기', 단추 셋 한 줄(${JSON.stringify(look)})`);
      await live.ev(`(() => { const a = document.querySelector('aside#aside-chatting'); a.style.width = ${JSON.stringify(asideWidth)}; a.style.flex = ''; return 1; })()`);
      await live.ev(`${talkPrompt}.querySelector('[data-talk-close-choice="end"]').click(); 1`);
      await ext.until(`!window.__cheeseChatPollPage.state.talk.partners.length`);
      await ext.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => /&kind=talk$/.test(t.url || '')).map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
      // 리모컨 없이 대화 OBS 창이 읽기: '읽는 창' 잠금(Web Locks)을 리모컨이 놓으면 대화 OBS 창이 받아 읽고, AI 목소리를
      // 받지 않았으면 받기 안내를 띄운다. 리모컨이 잠금을 다시 빼앗으면 리모컨이 읽는다(OBS 창은 읽지 않는다).
      // 리모컨 창을 닫으면 뒤 시험이 쓰는 가짜 음성이 사라지므로, 리모컨 창에서 잠금만 빼앗아 바로 놓는다.
      {
        const bg = read("src/background.js");
        const talkOpen = bg.slice(bg.indexOf('if (message.type === "chatPoll:talkOpen")'), bg.indexOf('if (message.type === "chatPoll:open")'));
        ok(talkOpen.includes('openChatPollWindow(sender.tab.id, "obs", "talk")') && !talkOpen.includes('"control"'), "채팅 프로필 팝업 '대화하기'는 대화 OBS 창만 연다(리모컨은 열지 않는다)");
        // 리모컨 창을 연 채로 '리모컨 없음'을 흉내 낸다: '리모컨 열림' 잠금을 놓는다(AI 목소리 받기 안내는 이것을 본다).
        await ext.ev(`navigator.locks.request('cheese-chat-remote-open:${tabId}', { steal: true }, () => Promise.resolve()).then(() => 1)`);
        await addByPopover();
        os = await talkObsReady();
        const fakeObsSpeech = `(() => {
          window.__spoken = [];
          const voice = (name, voiceURI) => ({ name, voiceURI, lang: 'ko-KR', localService: true });
          const voices = [voice('Yuna', 'yuna'), voice('Eddy (한국어(대한민국))', 'eddy')];
          window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
          try { Object.defineProperty(window, 'speechSynthesis', { value: { speak(u) { window.__spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 5); }, cancel() {}, getVoices() { return voices; }, addEventListener() {} }, configurable: true }); } catch {}
          return 1;
        })()`;
        await obsEv(os, fakeObsSpeech);
        // 리모컨이 없으면 열려 있는 OBS 창(대화·투표·추첨) 가운데 잠금을 먼저 기다린 창이 읽는다 → 모든 OBS 창에 같은 가짜 음성을 둔다.
        const obsReaderSessions = [];
        for (const t of (await call("Target.getTargets")).targetInfos.filter((x) => x.type === "page" && /chatPoll\.html\?.*view=obs/.test(x.url))) {
          const { sessionId } = await call("Target.attachToTarget", { targetId: t.targetId, flatten: true });
          obsReaderSessions.push(sessionId);
          await obsEv(sessionId, fakeObsSpeech).catch(() => null);
        }
        const lockName = `cheese-chat-tts-reader:${tabId}`;
        await ext.ev(`navigator.locks.request('${lockName}', { steal: true }, () => Promise.resolve()).then(() => 1)`);
        let offer = false;
        for (let i = 0; i < 80 && !offer; i += 1) {
          offer = await obsEv(os, `!document.getElementById('cpTtsModal').hidden && /AI 음성 합성 모델/.test(document.getElementById('cpTtsModalTitle').textContent)`);
          if (!offer) await wait(100);
        }
        ok(offer, "리모컨 없이 열린 대화 OBS 창: AI 목소리를 받지 않았으면 받기 안내 팝업");
        await obsEv(os, `document.querySelector('#cpTtsModal [data-tts-modal="later"]').click(); 1`);
        ok(await obsEv(os, `document.getElementById('cpTtsModal').hidden`), "'나중에'로 닫고 컴퓨터 목소리로 읽는다");
        // OBS 조작 줄 단추 말풍선: 줄(두 줄이어도)·모서리 단추보다 위에 보인다.
        const tipLayer = await obsEv(os, `(() => { const bar = document.getElementById('cpObsControls'); const b = bar && [...bar.querySelectorAll('[data-help]')].find((n) => n.getBoundingClientRect().width > 0); if (!b) return { none: true }; b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); const t = document.getElementById('cpTooltip'); const r = t.getBoundingClientRect(); return { shown: !t.hidden && r.width > 0, z: Number(getComputedStyle(t).zIndex), barZ: Number(getComputedStyle(bar).zIndex), cornerZ: Number(getComputedStyle(document.getElementById('cpObsClose')).zIndex) }; })()`);
        // 모서리 단추(배경·창 닫기): 마우스를 올리면 또렷하게(opacity 1), 대화 제목은 20px 까지
        const cornerHover = await obsEv(os, `(() => { const out = {}; for (const id of ['cpObsBgButton', 'cpObsClose']) { const b = document.getElementById(id); const r = b.getBoundingClientRect(); out[id] = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; } return out; })()`);
        const hoverOpacity = [];
        for (const id of ["cpObsBgButton", "cpObsClose"]) {
          await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: cornerHover[id].x, y: cornerHover[id].y }, os);
          await wait(250);
          hoverOpacity.push(await obsEv(os, `getComputedStyle(document.getElementById('${id}')).opacity`));
        }
        await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 200 }, os);
        ok(hoverOpacity.every((o) => o === "1"), `배경·창 닫기 단추에 마우스를 올리면 opacity 1(${hoverOpacity})`);
        ok(await obsEv(os, `parseFloat(getComputedStyle(document.querySelector('.cp-obs-title')).fontSize) <= 20`), "대화 OBS 제목 글자는 20px 까지");
        ok(tipLayer.shown && tipLayer.z > tipLayer.barZ && tipLayer.z > tipLayer.cornerZ, `OBS 조작 줄 단추 말풍선이 줄·모서리 단추에 가리지 않는다(${JSON.stringify(tipLayer)})`);
        await sock([msg(POP_UID, "OBS 창이 읽어요", "가짜팝업손님")]);
        // 읽는 창은 리모컨 없을 때 잠금을 먼저 기다린 OBS 창 하나다(대화·투표·추첨 OBS 창 모두 읽을 수 있다 — 여기서는 앞서 연 추첨 OBS 창일 수 있다).
        let heard = false;
        const spokeIn = async (ev) => (await ev(`(window.__spoken || []).some((t) => String(t?.text ?? t).endsWith('창이 읽어요'))`).catch(() => false)) === true;
        for (let i = 0; i < 60 && !heard; i += 1) {
          for (const sid of [os, ...obsReaderSessions]) if (!heard) heard = await spokeIn((e) => obsEv(sid, e));
          if (!heard) await wait(100);
        }
        ok(heard, `리모컨이 잠금을 놓으면 OBS 창(대화·투표·추첨 중 하나)이 대화 채팅을 읽는다(${JSON.stringify(await obsEv(os, `window.__spoken`))})`);
        await ext.ev(`(navigator.locks.request('${lockName}', { steal: true }, () => new Promise(() => {})).catch(() => {}), 1)`);
        await ext.ev(`(navigator.locks.request('cheese-chat-remote-open:${tabId}', { steal: true }, () => new Promise(() => {})).catch(() => {}), 1)`);
        await wait(500);
        await sock([msg(POP_UID, "리모컨이 다시 읽어요", "가짜팝업손님")]);
        ok(await ext.until(`window.__spoken.some((s) => s.text === '리모컨이 다시 읽어요')`, 5000), "리모컨이 잠금을 다시 쥐면 리모컨이 읽는다");
        await wait(500);
        ok(!(await obsEv(os, `window.__spoken.includes('리모컨이 다시 읽어요')`)), "그때 대화 OBS 창은 읽지 않는다(한 창만 읽기)");
        await ext.ev(`document.getElementById('ctEnd').click(); 1`);
        await ext.until(`document.getElementById('ctEnd').classList.contains('is-confirm')`, 2000);
        await ext.ev(`document.getElementById('ctEnd').click(); 1`);
        await ext.until(`!window.__cheeseChatPollPage.state.talk.partners.length`);
        await ext.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => /&kind=talk$/.test(t.url || '')).map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
      }
    }
    await ext.ev(`chrome.storage.local.remove(['cheeseChatTts', 'cheeseChatTalkObsLayout', 'cheeseChatTalkRecentHeight', 'cheeseChatTalkRemoteView', 'cheeseChatTalkObsPeopleFold', 'cheeseChatTalkRemotePeopleFold']).then(() => 1)`);
    await live.ev(`document.querySelectorAll('[data-fake-uid="k1"], [data-fake-uid="k2"]').forEach((n) => n.remove()); 1`);
    await ext.ev(`document.querySelector('[data-kind-tab="raffle"]').click(); 1`);
    await ext.until(`!document.getElementById('crResult').hidden`);
    // 따로 띄우기: 당첨자 창·참여자 창(&list=)을 따로 연다(참여 줄 끝 '따로 열기' 아이콘). 제목에 목록 이름(OBS 창 캡처에서 고를 때 구분).
    await obs.until(`!!document.querySelector('[data-raffle-popout="entrants"]') && !document.querySelector('[data-raffle-popout="entrants"]').hidden`);
    await obs.ev(`document.querySelector('[data-raffle-popout="entrants"]').click(); 1`);
    const splitWin = await ext.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => /&kind=raffle&list=entrants$/.test(t.url || '') && /\\(참여자만\\)$/.test(t.title || '')))`);
    ok(splitWin, `'참여자 창 열기' → &list=entrants 창(제목 '… OBS (참여자만)')(${JSON.stringify(await ext.ev(`chrome.tabs.query({}).then((tabs) => tabs.filter((t) => /view=obs/.test(t.url || '')).map((t) => t.url.replace(/^.*\?/, '') + ' / ' + t.title))`))})`);
    await ext.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => /&list=entrants$/.test(t.url || '')).map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
    // '리모컨': 열린 리모컨이 받아 앞으로 나온다(만들기 화면은 열지 않는다).
    const remoteShow = await obs.ev(`chrome.runtime.sendMessage({ type: 'chatPoll:remoteNew', tab: Number(new URLSearchParams(location.search).get('tab')), kind: 'raffle', form: false }).then((r) => r, (e) => ({ err: String(e) }))`);
    ok(remoteShow?.ok === true && (await ext.ev(`document.getElementById('crForm').hidden && !document.getElementById('crResult').hidden`)), `OBS 조작 줄 '리모컨' → 열린 리모컨이 받고 만들기 화면은 열지 않는다(${JSON.stringify(remoteShow)})`);
    await obs.ev(`document.querySelector('[data-obs-ctl="filter:subscribersOnly"]').click(); 1`);
    await ext.until(`document.querySelector('[data-raffle-filters="result"] [data-filter="subscribersOnly"]').getAttribute('aria-pressed') === 'false'`);
    await obs.ev(`document.querySelector('#cpObsControls .cp-obs-ctl-count').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); 1`);
    await wait(300);
    ok(await obs.ev(`document.querySelector('#cpObsControls .cp-obs-ctl-count b').textContent === '1명'`), "추첨 대상이 없으면 뽑을 인원은 1명에서 더 늘지 않는다(리모컨과 같다)");
    // 투표용·추첨용 OBS 창이 따로 뜬다: 추첨을 시작해도 투표용 창은 투표를 그대로 보인다.
    ok(await ext.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').endsWith('&view=obs&kind=raffle')) && tabs.some((t) => (t.url || '').endsWith('&view=obs&kind=poll')))`, 5000), "추첨 시작으로 추첨용 OBS 창이 따로 뜬다(투표용 창은 그대로)");
    {
      const { targetInfos } = await call("Target.getTargets");
      const find = (kind) => targetInfos.find((t) => t.type === "page" && t.url.endsWith(`&view=obs&kind=${kind}`));
      const pollT = find("poll");
      const raffleT = find("raffle");
      const look = async (t) => {
        const { sessionId } = await call("Target.attachToTarget", { targetId: t.targetId, flatten: true });
        await wait(600);
        const r = await call("Runtime.evaluate", { expression: `({ kind: document.body.dataset.obsKind, title: document.title, text: document.getElementById('cpObs').textContent.slice(0, 200) })`, returnByValue: true }, sessionId);
        return r.result.value;
      };
      const p = pollT && (await look(pollT));
      const r = raffleT && (await look(raffleT));
      ok(p && p.kind === "poll" && /채팅 투표 OBS/.test(p.title) && r && r.kind === "raffle" && /채팅 추첨 OBS/.test(r.title) && /가짜 선물 추첨/.test(r.text), `투표용 창은 투표, 추첨용 창은 추첨(창 제목도 구분): ${JSON.stringify({ p: p && { kind: p.kind, title: p.title }, r: r && { kind: r.kind, title: r.title } })}`);
    }
    ok(await ext.ev(`document.getElementById('cpOpenObs').getAttribute('aria-label')`) === "추첨 OBS 창 열기", "추첨 탭의 OBS 창 열기 단추는 추첨용");
    await sock([msg("r1", "!참여", "가짜참여하나"), msg("r2", "! 참여 할게요", "가짜참여둘"), msg("r3", "안녕", "가짜잡담"), msg(MY, "!참여", "가짜방장"), msg("t9", "!참여", "숨은참여", true), msg("r1", "!참여", "가짜참여하나")]);
    ok(await ext.until(`document.getElementById('crTotal').textContent === '참여 4명 추첨 대상 3명' && !!document.querySelector('#crTotal .cp-sep') && /스트리머 1/.test(document.getElementById('crExcluded').textContent)`), "참여 4명(한 번만 셈), 스트리머 본인은 대상에서 빠짐");
    ok(await obs.until(`/가짜참여둘/.test(document.body.textContent) && /숨은참여/.test(document.body.textContent) && !/투명 닉네임 1/.test(document.body.textContent)`), "OBS 최근 참여: 투명 닉네임도 실제 닉네임");
    ok(await obs.until(`document.querySelectorAll('.cr-obs-entrant-list > span').length === 4 && [...document.querySelectorAll('.cr-obs-entrant-list > span')].filter((n) => n.dataset.out).map((n) => n.textContent).join() === '가짜방장'`), "OBS: 참여자 전체(참여 순), 추첨 대상에서 빠진 사람(스트리머)은 흐리게");
    ok(await ext.ev(`document.getElementById('crEntrantsBox').open`), "리모컨 '참여자 N명 보기'는 펼친 채로 시작한다");
    await ext.ev(`document.getElementById('crEntrantsBox').open = true; 1`);
    ok(await ext.until(`document.querySelectorAll('#crEntrants li').length === 4 && [...document.querySelectorAll('#crEntrants li')].some((li) => li.dataset.outLabel === '빠짐: 스트리머' && getComputedStyle(li).opacity === '0.5')`), "참여자 목록(펼치면, 참여 순): 빠진 사람은 흐리게 + 이유");
    // 참여자 목록 높이 손잡이: 끌면 최대 높이가 바뀌고(끄는 동안은 그 높이로 채움) 저장, 두 번 누르면 기본, ↑↓ 20px.
    const gripAt = await ext.ev(`(() => { const g = document.getElementById('crEntrantsGrip'); g.scrollIntoView({ block: 'center' }); const r = g.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), cursor: getComputedStyle(g).cursor, w: Math.round(r.width), max: getComputedStyle(document.getElementById('crEntrants')).maxHeight, h: document.getElementById('crEntrants').getBoundingClientRect().height }; })()`);
    ok(gripAt.cursor === "ns-resize" && gripAt.max === "220px" && gripAt.w > 100, `참여자 목록 아래 높이 손잡이(기본 최대 220px)(${JSON.stringify(gripAt)})`);
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x: gripAt.x, y: gripAt.y, button: "left", buttons: 1, clickCount: 1 }, ext.s);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: gripAt.x, y: gripAt.y + 150, button: "left", buttons: 1 }, ext.s);
    const gripMid = await ext.ev(`({ h: Math.round(document.getElementById('crEntrants').getBoundingClientRect().height), resizing: document.body.classList.contains('is-resizing-entrants') })`);
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: gripAt.x, y: gripAt.y + 150, button: "left", buttons: 0, clickCount: 1 }, ext.s);
    const want = Math.round(Math.max(80, gripAt.h) + 150);
    ok(Math.abs(gripMid.h - want) <= 1 && gripMid.resizing, `끄는 동안 목록이 손잡이를 따라 늘어난다(${JSON.stringify({ gripMid, want })})`);
    ok(await ext.until(`(async () => { const v = (await chrome.storage.local.get('cheeseChatRaffleEntrantsHeight')).cheeseChatRaffleEntrantsHeight; const l = document.getElementById('crEntrants'); return Math.abs(v - ${want}) <= 1 && getComputedStyle(l).maxHeight === v + 'px' && !l.style.minHeight && !document.body.classList.contains('is-resizing-entrants'); })()`), "놓으면 그 높이가 최대 높이로 남고 저장된다(사람이 적으면 목록은 내용만큼)");
    await ext.ev(`(() => { const g = document.getElementById('crEntrantsGrip'); g.focus(); g.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); return 1; })()`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatRaffleEntrantsHeight').then((d) => Math.abs(d.cheeseChatRaffleEntrantsHeight - ${want + 20}) <= 1)`), "손잡이에서 ↓ 는 20px 더");
    await ext.ev(`document.getElementById('crEntrantsGrip').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); 1`);
    ok(await ext.until(`(async () => !('cheeseChatRaffleEntrantsHeight' in (await chrome.storage.local.get('cheeseChatRaffleEntrantsHeight'))) && getComputedStyle(document.getElementById('crEntrants')).maxHeight === '220px')()`), "두 번 누르면 원래 높이(220px), 저장값도 지운다");
    await ext.ev(`chrome.storage.local.set({ cheeseChatRaffleEntrantsHeight: 400 }).then(() => 1)`);
    ok(await ext.until(`getComputedStyle(document.getElementById('crEntrants')).maxHeight === '400px'`), "저장값이 바뀌면(다른 리모컨 창·설정 불러오기) 바로 따른다");
    await ext.ev(`chrome.storage.local.remove('cheeseChatRaffleEntrantsHeight').then(() => 1)`);
    await ext.until(`getComputedStyle(document.getElementById('crEntrants')).maxHeight === '220px'`);
    // 채팅 줄 표시 시험용: 보낸 사람 해시를 React props 에 단 가짜 채팅 줄.
    await live.ev(`(() => {
      const list = document.querySelector('._list_x');
      for (const uid of ['r1', 'r2', 't9', '${MY}']) {
        const row = document.createElement('div');
        row.className = 'live_chatting_list_item_x';
        row.dataset.fakeUid = uid;
        row.textContent = '가짜 줄 ' + uid;
        row['__reactProps$fake'] = { children: { props: { chatMessage: { uid, profile: JSON.stringify({ userIdHash: uid }) } } } };
        list.prepend(row);
      }
      return 1;
    })()`);
    // 두 명을 고르게 해 두었지만 결과 화면에서 한 명으로 줄여 뽑는다.
    ok(await ext.ev(`document.getElementById('crDrawCount').value`) === "2", "결과 화면 뽑을 인원은 만들 때 고른 수");
    await ext.ev(`(() => { const plus = document.querySelector('[data-count-for="crDrawCount"] [data-count-step="1"]'); for (let i = 0; i < 5; i += 1) plus.click(); return 1; })()`);
    ok(await ext.until(`document.getElementById('crDrawCount').value === '3'`), "뽑을 인원은 추첨 대상 수(3명)를 넘지 않는다");
    await ext.ev(`(() => { const i = document.getElementById('crDrawCount'); i.value = '9'; i.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
    ok(await ext.until(`document.getElementById('crDrawCount').value === '3'`), "직접 적어도 대상 수로 줄인다");
    await ext.ev(`(() => { const minus = document.querySelector('[data-count-for="crDrawCount"] [data-count-step="-1"]'); minus.click(); return 1; })()`);
    // 모집 중에도 뽑기 단추는 '뽑기'(마감하지 않는다). 여기서는 먼저 마감하고 뽑는다.
    ok(await ext.ev(`document.getElementById('crDraw').textContent === '뽑기' && !document.getElementById('crDraw').classList.contains('is-primary') && !document.getElementById('crDrawClose').hidden && document.getElementById('crDrawClose').textContent === '마감하고 뽑기' && document.getElementById('crTime').textContent === '모집 중'`), "모집 중에는 '마감하고 뽑기'(주)와 '뽑기'(모집 계속) 둘 다");
    await ext.ev(`document.querySelector('[data-count-for="crDrawCount"] [data-count-step="-1"]').click(); document.getElementById('crDrawClose').click(); 1`);
    ok(await ext.until(`document.getElementById('crTime').textContent === '모집 마감' && document.querySelectorAll('#crWinners .cr-winner').length === 1 && document.getElementById('crDraw').textContent === '더 뽑기'`), "'마감하고 뽑기': 마감하고 한 명, 단추는 '더 뽑기'");
    ok(await obs.until(`!!document.querySelector('.cr-obs-slot-pop .cr-obs-slot-card .cr-slot')`, 3000), "슬롯은 화면 앞 상자(당첨자 카드 자리)에서 돈다");
    ok(await obs.until(`!!document.querySelector('.cr-slot .cr-slot-item.is-target')`, 3000), "OBS: 슬롯이 돈다");
    const w0 = await ext.ev(`(() => { const w = window.__cheeseChatPollPage.state.raffle.winners[0]; return { name: w.name, alias: w.alias, transparent: w.transparent }; })()`);
    const obsWinner = w0.name; // OBS 도 투명 닉네임은 실제 닉네임
    ok(await obs.until(`document.querySelector('.cr-slot-item.is-target')?.textContent === ${JSON.stringify(obsWinner)}`, 2000), `슬롯은 당첨자에서 멈춘다(${obsWinner})`);
    ok(await obs.until(`!!document.querySelector('.cr-obs-winner') && document.querySelector('.cr-obs-winner-name').textContent.includes(${JSON.stringify(obsWinner)})`, 6000), "슬롯 뒤 당첨자 카드");
    if ((await ext.ev(`window.__cheeseChatPollPage.state.raffle.winners[0].chats.length`)) === 0) ok(await obs.until(`!!document.querySelector('.cr-obs-pop .cr-obs-chats .ct-typing i')`), "채팅이 아직 없는 당첨자 카드에는 점 세 개(대화 OBS 와 같은 모양)");
    ok(await live.until(`document.querySelectorAll('[data-cheese-raffle-winner]').length === 1 && document.querySelector('[data-cheese-raffle-winner]').dataset.fakeUid !== '${MY}'`, 3000), "치지직 채팅창에서 당첨자 채팅 줄만 표시(보낸 사람 해시로)");
    const markedUid = await live.ev(`document.querySelector('[data-cheese-raffle-winner]').dataset.fakeUid`);
    await sock([msg("r1", "가짜 소감 r1", "가짜참여하나"), msg("r2", "가짜 소감 r2", "가짜참여둘"), msg("t9", "가짜 소감 t9", "숨은참여", true), msg("r5", "!참여", "가짜늦은참여")]);
    ok(await ext.until(`(() => { const t = document.getElementById('crWinners').textContent; return t.includes('가짜 소감 ${markedUid}') && (t.match(/가짜 소감/g) || []).length === 1; })()`), `조작 창: 당첨자 채팅만 모은다(${markedUid})`);
    ok(await obs.until(`/가짜 소감 ${markedUid}/.test(document.querySelector('.cr-obs-chats')?.textContent || '')`), "OBS 당첨자 카드 아래 당첨자 채팅");
    // 추첨 읽어 주기: 스위치 없이(기본 켬) OBS 창에 띄운 당첨자 카드의 채팅을 읽고, 카드를 닫거나 카드 스피커를 끄면 읽지 않는다.
    // 리모컨 스피커로 켠 당첨자는 늘 읽는다. ⚠ 예전에는 리모컨·OBS 조작 줄의 추첨 스위치(기본 끔)를 켜야 읽었다.
    ok(await ext.ev(`window.__cheeseChatPollPage.state.tts.cards.raffle === true && !window.__cheeseChatPollPage.state.tts.sources.raffle`), "추첨 읽어 주기 스위치는 처음부터 켬(옛 sources.raffle 값은 쓰지 않는다)");
    ok(await ext.ev(`window.__cheeseChatPollPage.state.tab !== 'raffle' || (!document.getElementById('cpTtsOn').closest('.cp-tts-switch').hidden && document.getElementById('cpTtsOn').checked && document.getElementById('cpTtsFor').textContent === 'OBS 에 띄운 당첨자 카드 채팅')`), "리모컨 추첨 탭에는 읽어 주기 켜고 끄기 스위치도, '카드 스피커로 끄기' 글도 없다");
    const winnerNick = await ext.ev(`window.__cheeseChatPollPage.state.raffle.winners[0].name`);
    const sayAndWait = async (text) => {
      await sock([msg(markedUid, text, winnerNick)]);
      await ext.until(`document.getElementById('crWinners').textContent.includes(${JSON.stringify(text)})`);
      await wait(400);
    };
    const spokenLast = () => ext.ev(`window.__spoken.length ? window.__spoken.at(-1).text : ''`);
    await obs.until(`!!document.querySelector('.cr-obs-pop .cr-obs-winner[data-index="0"]')`);
    await wait(2300); // OBS 창이 띄운 카드를 알리는 신호(2초마다)
    await sayAndWait("카드 띄운 동안 소감");
    ok(await ext.until(`window.__spoken.length && window.__spoken.at(-1).text === '카드 띄운 동안 소감'`), `OBS 에 띄운 당첨자 카드의 채팅은 읽는다(${await spokenLast()})`);
    ok(await ext.until(`!!document.querySelector('#crWinners .cr-winner-chats li.is-speaking') || window.__spoken.length > 0`), "읽는 채팅 줄은 리모컨 카드에서도 빛 번짐(읽는 동안)");
    await ext.ev(`document.querySelector('[data-winner-card="0"]').click(); 1`);
    await obs.until(`!document.querySelector('.cr-obs-pop .cr-obs-winner[data-index="0"]')`);
    await wait(2300);
    await sayAndWait("카드 닫은 뒤 소감");
    ok((await spokenLast()) !== "카드 닫은 뒤 소감", "카드를 닫으면 그 당첨자 채팅은 읽지 않는다");
    // 리모컨 카드의 채팅 줄을 누르면 그 채팅을 다시 읽는다(스위치·스피커와 상관없이).
    await ext.ev(`(() => { const li = [...document.querySelectorAll('#crWinners .cr-winner-chats li[data-tts-key]')].find((x) => x.textContent.includes('카드 닫은 뒤 소감')); li.querySelector('time').click(); return 1; })()`);
    await wait(400);
    ok((await spokenLast()) !== "카드 닫은 뒤 소감", "채팅 줄의 시각 칸을 눌러서는 다시 읽지 않는다(말풍선 글자 칸만)");
    await ext.ev(`(() => { const li = [...document.querySelectorAll('#crWinners .cr-winner-chats li[data-tts-key]')].find((x) => x.textContent.includes('카드 닫은 뒤 소감')); li.querySelector(':scope > span').click(); return 1; })()`);
    ok(await ext.until(`window.__spoken.length && window.__spoken.at(-1).text === '카드 닫은 뒤 소감'`), `리모컨 당첨자 카드의 채팅 줄을 누르면 다시 읽는다(${await spokenLast()})`);
    ok(await ext.ev(`getComputedStyle(document.querySelector('#crWinners .cr-winner-chats li[data-tts-key] > span')).cursor === 'pointer' && getComputedStyle(document.querySelector('#crWinners .cr-winner-chats li[data-tts-key]')).cursor !== 'pointer'`), "다시 읽을 수 있는 채팅은 말풍선 글자 칸만 손가락 모양");
    await ext.ev(`document.querySelector('[data-winner-card="0"]').click(); 1`);
    await obs.until(`!!document.querySelector('.cr-obs-pop .cr-obs-winner[data-index="0"]')`);
    // 추첨 '읽어 주기' 스위치(OBS 조작 줄·리모컨 같은 값)를 끄면 카드를 띄워 두어도 읽지 않는다(앞으로 뽑히는 당첨자도).
    await wait(2300);
    await obs.ev(`document.querySelector('#cpObsControls [data-obs-ctl="tts"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.tts.cards.raffle === false`);
    const cardSpk0 = `document.querySelector('.cr-obs-pop .cr-obs-winner[data-index="0"] .cr-obs-winner-name > [data-obs-tts]')`;
    ok(await obs.until(`${cardSpk0}?.getAttribute('aria-pressed') === 'false'`), "스위치를 끄면 OBS 카드 스피커도 꺼져 보인다");
    await sayAndWait("스위치 끈 동안 소감");
    ok((await spokenLast()) !== "스위치 끈 동안 소감", "추첨 읽어 주기 스위치를 끄면 OBS 카드 채팅도 읽지 않는다");
    // 스위치를 꺼 둔 채 그 카드 스피커만 켜면 그 사람은 읽는다.
    await obs.ev(`${cardSpk0}.click(); 1`);
    await obs.until(`${cardSpk0}?.getAttribute('aria-pressed') === 'true'`);
    await wait(2300);
    await sayAndWait("카드만 켠 소감");
    ok(await ext.until(`window.__spoken.length && window.__spoken.at(-1).text === '카드만 켠 소감'`), `스위치를 꺼 두어도 카드 스피커로 켠 사람은 읽는다(${await spokenLast()})`);
    await obs.ev(`${cardSpk0}.click(); 1`);
    await obs.until(`${cardSpk0}?.getAttribute('aria-pressed') === 'false'`);
    await obs.ev(`document.querySelector('#cpObsControls [data-obs-ctl="tts"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.tts.cards.raffle === true`);
    ok(await obs.until(`${cardSpk0}?.getAttribute('aria-pressed') === 'true'`), "스위치를 다시 켜면 카드 스피커도 켜져 보인다");
    // OBS 카드 닉네임 옆 스피커(기본 켬): 끄면 그 사람 채팅을 읽지 않는다(카드는 그대로).
    const obsSpk = `document.querySelector('.cr-obs-pop .cr-obs-winner[data-index="0"] .cr-obs-winner-name > [data-obs-tts]')`;
    const obsSpkLook = `(() => { const b = ${obsSpk}; if (!b) return 'none'; const shown = (sel) => getComputedStyle(b.querySelector(sel)).display !== 'none'; return [b.getAttribute('aria-pressed'), shown('.is-off'), shown('.is-on'), getComputedStyle(b).cursor].join(); })()`;
    ok(await obs.until(`${obsSpkLook} === 'true,false,true,pointer'`), `OBS 당첨자 카드 닉네임 옆에 읽어 주기 스피커(기본 켬, volume-2)(${await obs.ev(obsSpkLook)})`);
    ok(await obs.ev(`(() => { const b = document.querySelector('#cpObsControls [data-obs-ctl="tts"]'); return b?.getAttribute('aria-pressed') === 'true' && /당첨자 카드 채팅/.test(b.dataset.help) && /닫혀 있으면 열려 있는 OBS 창/.test(b.dataset.help) && !/열려 있어야/.test(b.dataset.help); })()`), "추첨 OBS 조작 줄 '읽어 주기'(리모컨 스위치와 같은 값, 기본 켬), 말풍선은 리모컨 없이도 읽는다고 알린다");
    await obs.ev(`${obsSpk}.click(); 1`);
    ok(await obs.until(`${obsSpkLook}.startsWith('false,true,false,')`) && (await obs.ev(`chrome.storage.session.get('cheeseChatObsTtsMute').then((d) => (d.cheeseChatObsTtsMute?.raffle || []).length === 1)`)) && (await obs.ev(`!!document.querySelector('.cr-obs-pop .cr-obs-winner[data-index="0"]')`)), `OBS 카드 스피커를 누르면 꺼진다(volume-off, 카드는 그대로)(${await obs.ev(obsSpkLook)})`);
    await wait(2300);
    await sayAndWait("카드 스피커 끈 뒤 소감");
    ok((await spokenLast()) !== "카드 스피커 끈 뒤 소감", "OBS 카드 스피커를 끈 당첨자 채팅은 읽지 않는다");
    const speakerLook = `(() => { const b = document.querySelector('#crWinners [data-tts-person]'); const shown = (sel) => getComputedStyle(b.querySelector(sel)).display !== 'none'; return [b.getAttribute('aria-pressed'), shown('.is-off'), shown('.is-on'), getComputedStyle(b).color].join(); })()`;
    ok(await ext.ev(`(() => { const b = document.querySelector('#crWinners [data-tts-person]'); return !!b && b.getAttribute('aria-pressed') === 'false' && /읽어 주기/.test(b.dataset.help); })()`) && (await ext.ev(speakerLook)) === "false,true,false,rgb(224, 49, 49)", `리모컨 당첨자 카드에 스피커 단추: 꺼지면 volume-off·붉은색(${await ext.ev(speakerLook)})`);
    await ext.ev(`document.querySelector('#crWinners [data-tts-person]').click(); 1`);
    ok(await ext.until(`document.querySelector('#crWinners [data-tts-person]').getAttribute('aria-pressed') === 'true'`) && (await ext.ev(speakerLook)).startsWith("true,false,true,"), `스피커를 누르면 켜진다(volume-2)(${await ext.ev(speakerLook)})`);
    await sayAndWait("스피커 켠 뒤 소감");
    ok(await ext.until(`window.__spoken.length && window.__spoken.at(-1).text === '스피커 켠 뒤 소감'`), `리모컨 스피커로 켠 당첨자는 OBS 카드 스피커와 상관없이 읽는다(${await spokenLast()})`);
    await ext.ev(`document.querySelector('#crWinners [data-tts-person]').click(); 1`);
    // OBS 카드 스피커를 다시 켜면 다시 읽는다.
    await obs.ev(`${obsSpk}.click(); 1`);
    await obs.until(`${obsSpkLook}.startsWith('true,')`);
    await wait(2300);
    await sayAndWait("카드 스피커 다시 켠 소감");
    ok(await ext.until(`window.__spoken.length && window.__spoken.at(-1).text === '카드 스피커 다시 켠 소감'`), `OBS 카드 스피커를 다시 켜면 읽는다(${await spokenLast()})`);
    await ext.ev(`chrome.storage.local.remove('cheeseChatTts').then(() => 1)`);
    // OBS '카드에 채팅: 카드만' → 카드 아래 채팅을 숨긴다.
    await ext.ev(`document.querySelector('[data-card-chats="off"]').click(); 1`);
    ok(await obs.until(`!!document.querySelector('.cr-obs-pop .cr-obs-winner') && !document.querySelector('.cr-obs-pop .cr-obs-chats')`), "카드에 채팅: 카드만이면 채팅 없이 카드만");
    // 닫은 당첨자 카드는 늘 창 안에 닉네임만 남는다(예전 '닫은 당첨자 카드' 설정은 뺐다). 누르면 카드를 다시 띄운다.
    await ext.ev(`document.querySelector('[data-winner-card="0"]').click(); 1`);
    ok(await obs.until(`!!document.querySelector('.cr-obs-stage .cr-obs-winner[data-index="0"]') && !document.querySelector('.cr-obs-stage .cr-obs-chats')`), "닫은 당첨자 카드는 창 안에 닉네임만");
    ok(await obs.ev(`getComputedStyle(document.querySelector('.cr-obs-stage .cr-obs-winner[data-index="0"]')).cursor === 'pointer'`), "닫은 당첨자 카드는 손가락 모양(누르면 다시 띄움)");
    await obs.ev(`document.querySelector('.cr-obs-stage .cr-obs-winner[data-index="0"]').click(); 1`);
    ok(await obs.until(`!!document.querySelector('.cr-obs-pop .cr-obs-winner[data-index="0"]')`) && (await ext.until(`document.querySelector('[data-winner-card="0"]').textContent === 'OBS 카드 닫기'`)), "OBS 창 안의 닫은 당첨자를 누르면 카드를 다시 띄운다(리모컨도 '카드 닫기'로)");
    await ext.ev(`document.querySelector('[data-card-chats="on"]').click(); 1`);
    ok(await obs.until(`!!document.querySelector('.cr-obs-pop .cr-obs-chats')`), "보이기로 돌리면 다시 채팅");
    // 당첨자 복사: 양식(1. / - / · / 직접)
    await ext.ev(`document.querySelector('[data-copy-marker="dash"]').click(); document.getElementById('crCopyWinners').click(); 1`);
    const copied1 = await ext.until(`((window.__cheeseChatPollPage.lastCopy || '').split(String.fromCharCode(10)).length >= 2 && (window.__cheeseChatPollPage.lastCopy || '').split(String.fromCharCode(10))[0] === '가짜 선물 추첨' && (window.__cheeseChatPollPage.lastCopy || '').split(String.fromCharCode(10))[1].startsWith('- '))`);
    const copyText1 = await ext.ev(`window.__cheeseChatPollPage.lastCopy`);
    ok(copied1 && !/투명 닉네임 \d/.test(copyText1), `당첨자 복사('-' 양식, 투명 닉네임도 실제 닉네임): ${JSON.stringify(copyText1)}`);
    await ext.ev(`(() => { document.querySelector('[data-copy-marker="custom"]').click(); const i = document.getElementById('crCopyCustom'); i.value = '★'; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('crCopyWinners').click(); return 1; })()`);
    ok(await ext.until(`((window.__cheeseChatPollPage.lastCopy || '').split(String.fromCharCode(10)).length >= 2 && (window.__cheeseChatPollPage.lastCopy || '').split(String.fromCharCode(10))[0] === '가짜 선물 추첨' && (window.__cheeseChatPollPage.lastCopy || '').split(String.fromCharCode(10))[1].startsWith('★ '))`), "직접 정한 표시(★)로 복사");
    await ext.ev(`document.querySelector('[data-copy-marker="number"]').click(); document.getElementById('crCopyWinners').click(); 1`);
    ok(await ext.until(`((window.__cheeseChatPollPage.lastCopy || '').split(String.fromCharCode(10)).length >= 2 && (window.__cheeseChatPollPage.lastCopy || '').split(String.fromCharCode(10))[0] === '가짜 선물 추첨' && (window.__cheeseChatPollPage.lastCopy || '').split(String.fromCharCode(10))[1].startsWith('1. '))`) && !(await ext.ev(`document.getElementById('crCopyDone').hidden`)), "번호(1.) 양식, 복사했다는 표시");
    // OBS 조작 줄 '당첨자 복사': 리모컨 양식(1. / - …)과 같고, 누르면 2초 동안 단추 글자로 알린다.
    await ext.ev(`document.querySelector('[data-copy-marker="dash"]').click(); 1`);
    await obs.ev(`document.querySelector('[data-obs-ctl="copyWinners"]').click(); 1`);
    ok(await obs.until(`(() => { const t = (window.__cheeseChatPollPage.lastCopy || '').split(String.fromCharCode(10)); return t[0] === '가짜 선물 추첨' && t.length >= 2 && t[1].startsWith('- ') && /복사/.test(document.querySelector('[data-obs-ctl="copyWinners"]').textContent) && document.querySelector('[data-obs-ctl="copyWinners"]').textContent !== '당첨자 복사'; })()`) && (await obs.until(`document.querySelector('[data-obs-ctl="copyWinners"]').textContent === '당첨자 복사'`, 4000)), "OBS 조작 줄 '당첨자 복사': 리모컨과 같은 양식, 2초 동안 결과 글자");
    await ext.ev(`document.querySelector('[data-copy-marker="number"]').click(); 1`);
    ok(await obs.ev(`(() => { const n = [...document.querySelectorAll('.cr-obs-entrant-list > span')].find((x) => x.dataset.won); const cs = n && getComputedStyle(n); return !!n && n.dataset.out === 'won' && (document.body.dataset.obsBg === 'chroma' ? cs.opacity === '1' && cs.color === 'rgb(134, 142, 150)' : cs.opacity !== '1'); })()`), "OBS 참여자 목록: '이미 뽑힌 사람 제외'면 당첨자를 흐리게(크로마키는 투명도 대신 회색 글자)");
    // 이모티콘: extras.emojis 의 주소로 그림을 그린다.
    const emo = (uid) => ({ uid, msg: "좋아요 {:fakeEmo:}", msgTypeCode: 1, msgTime: Date.now(), extras: JSON.stringify({ emojis: { fakeEmo: "https://ssl.pstatic.net/static/nng/glive/fake/emo.png", other: "https://evil.example/x.png" } }), profile: JSON.stringify({ nickname: "가짜", userRoleCode: "common_user" }) });
    await sock([emo("r1"), emo("r2"), emo("t9")]);
    ok(await ext.until(`!!document.querySelector('#crWinners .cr-winner-chats img.cr-emoji[src*="emo.png"]') && !/\{:fakeEmo:\}/.test(document.getElementById('crWinners').textContent)`), "조작 창 당첨자 채팅: 이모티콘은 그림으로");
    ok(await obs.until(`!!document.querySelector('.cr-obs-chats img.cr-emoji[src*="emo.png"]')`), "OBS 당첨자 채팅: 이모티콘은 그림으로");
    ok(await obs.ev(`[...document.querySelectorAll('.cr-obs-entrant-list > span')].some((n) => n.querySelector('img.cp-badge[src*="badge.png"]'))`), "OBS 참여자 목록에도 닉네임 앞 배지");
    ok(await obs.ev(`!!document.querySelector('.cr-obs-pop .cr-obs-winner .cr-obs-chats')`), "당첨 순간 OBS 창 위에 당첨자 카드(팝오버)와 그 채팅");
    await ext.ev(`document.querySelector('[data-winner-card="0"]').click(); 1`);
    ok(await obs.until(`!document.querySelector('.cr-obs-pop') && !!document.querySelector('.cr-obs-stage .cr-obs-winner') && !document.querySelector('.cr-obs-stage .cr-obs-chats')`) && (await ext.until(`document.querySelector('[data-winner-card="0"]').textContent === 'OBS 카드 띄우기'`)), "조작 창에서 카드를 닫으면 OBS 팝오버에서 내려가고 창 안에 닉네임만 남는다");
    const obsTabs0 = await ext.ev(`chrome.tabs.query({ url: chrome.runtime.getURL('chatPoll.html*') }).then((t) => t.filter((x) => /view=obs/.test(x.url)).length)`);
    await ext.ev(`document.querySelector('[data-winner-card="0"]').click(); 1`);
    ok(await obs.until(`!!document.querySelector('.cr-obs-pop .cr-obs-winner')`), "'OBS 카드 띄우기'로 다시 띄운다");
    await wait(600);
    ok((await ext.ev(`chrome.tabs.query({ url: chrome.runtime.getURL('chatPoll.html*') }).then((t) => t.filter((x) => /view=obs/.test(x.url)).length)`)) === obsTabs0, "추첨 OBS 창이 이미 있으면 'OBS 카드 띄우기'가 창을 더 열지 않는다");
    const rOne = await obs.ev(`(() => { const cards = document.querySelectorAll('.cr-obs-pop .cr-obs-winner'); if (cards.length !== 1) return { skip: cards.length }; const c = cards[0].getBoundingClientRect(); return { w: Math.round(c.width), cx: Math.round(c.left + c.width / 2 - innerWidth / 2), ww: innerWidth }; })()`);
    ok(rOne.skip !== undefined || (rOne.w <= 720 && rOne.w < rOne.ww - 40 && Math.abs(rOne.cx) <= 2), `당첨자 카드가 한 장이면 알맞은 폭으로 가운데: ${JSON.stringify(rOne)}`);
    if (rOne.skip === undefined) {
      // 한 장뿐이면 카드 바깥(막)을 누르면 그 카드를 내린다(투표 채팅 카드와 같이). 다시 띄워 둔다.
      await obs.ev(`document.querySelector('.cr-obs-pop').click(); 1`);
      ok(await obs.until(`!document.querySelector('.cr-obs-pop')`) && (await ext.until(`document.querySelector('[data-winner-card="0"]').textContent === 'OBS 카드 띄우기'`)), "당첨자 카드가 한 장이면 바깥을 눌러 내린다");
      await ext.ev(`document.querySelector('[data-winner-card="0"]').click(); 1`);
      await obs.until(`!!document.querySelector('.cr-obs-pop .cr-obs-winner')`);
    } else ok(false, `당첨자 카드 한 장 시험을 하지 못했다(${rOne.skip}장)`);
    // 두 열이면 당첨자는 오른쪽 열 맨 위('보기 설정' 위).
    await call("Page.bringToFront", {}, ext.s);
    await call("Emulation.setDeviceMetricsOverride", { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(200);
    const crTwo = await ext.ev(`(() => { const win = document.getElementById('crWinnersSection'); const w = win.getBoundingClientRect(); const vs = document.querySelector('.cp-columns > .cp-col:last-child').getBoundingClientRect(); const res = document.getElementById('crResult').getBoundingClientRect(); return { side: win.parentElement === document.querySelector('.cp-columns > .cp-col:last-child'), above: Math.abs(w.top - vs.top) < 2 && Math.abs(w.left - vs.left) < 2 && w.left > res.right, top: Math.abs(w.top - res.top) < 2 }; })()`);
    ok(crTwo.side && crTwo.above && crTwo.top, `두 열 리모컨은 당첨자를 오른쪽 열 맨 위에(${JSON.stringify(crTwo)})`);
    // 더 넓으면 세 열: 추첨 결과(그 아래 참여자) | 당첨자 | 보기 설정·OBS.
    await call("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(200);
    const rThree = await ext.ev(`(() => { const r = (sel) => document.querySelector(sel).getBoundingClientRect(); const res = r('#crResult'), win = r('#crWinnersSection'), ent = r('#crEntrantsSection'), vs = r('.cp-columns > .cp-col:last-child'); return { winners: win.left > res.right - 1 && Math.abs(win.top - res.top) < 2, entrants: Math.abs(ent.left - res.left) < 2 && ent.top > res.bottom - 1 && ent.top - res.bottom < 24, settings: vs.left > win.right - 1 && Math.abs(vs.top - res.top) < 2 }; })()`);
    ok(rThree.winners && rThree.entrants && rThree.settings, `더 넓은 창: 추첨 결과·참여자 | 당첨자 | OBS 결과 창(${JSON.stringify(rThree)})`);
    ok(await ext.ev(`document.getElementById('crWinnersSection').parentElement === document.querySelector('.cp-columns > .cp-col:first-child')`), "세 열이 되면 당첨자는 제자리(가운데 열)로 돌아간다");
    await call("Page.bringToFront", {}, obs.s);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
    await wait(150);
    ok(await ext.ev(`(() => { const h = document.querySelector('#crWinnersSection .cp-info').dataset.help; return h.includes('\\n\\n다시 뽑기') && h.includes('\\n\\nOBS 카드 닫기'); })()`) && (await ext.ev(`(() => { const h = document.querySelector('.cr-end-row .cp-info').dataset.help; return /\\n\\n추첨 닫기/.test(h); })()`)), "'?' 설명은 항목마다 줄을 바꾼다");
    // 조작 창은 OBS 창이 앞으로 나와 포커스를 잃었으니(포커스 이벤트가 오지 않음) 마우스를 올린 것으로 띄운다.
    await ext.ev(`document.querySelector('.cr-end-row .cp-info').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); 1`);
    const tipInfo = await ext.ev(`(() => { const t = document.getElementById('cpTooltip'); return { ws: getComputedStyle(t).whiteSpace, h: Math.round(t.getBoundingClientRect().height), shown: !t.hidden, active: document.activeElement?.className }; })()`);
    ok(tipInfo.ws === "pre-line" && tipInfo.shown && tipInfo.h > 60, `말풍선이 줄바꿈을 살린다(${JSON.stringify(tipInfo)})`);
    await ext.ev(`document.querySelector('.cr-end-row .cp-info').dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); document.activeElement.blur(); 1`);
    ok(await ext.ev(`getComputedStyle(document.querySelector('.cr-winner-chats li')).alignItems === 'center'`), "당첨자 채팅: 시간과 메시지를 세로 가운데로");
    await ext.ev(`document.getElementById('crWinnersToggle').click(); 1`);
    ok(await ext.until(`!document.querySelector('#crWinners .cr-winner-chats') && document.getElementById('crWinnersToggle').textContent === '채팅 모두 펼치기'`), "당첨자 채팅 모두 접기");
    await ext.ev(`document.getElementById('crWinnersToggle').click(); 1`);
    ok(await ext.until(`!!document.querySelector('#crWinners .cr-winner-chats') && document.getElementById('crWinnersToggle').textContent === '채팅 모두 접기'`), "당첨자 채팅 모두 펼치기");
    // 내용 크기: 리모컨 머리줄 'OBS 내용 크기'(직접 그린 펼침 메뉴, 50~200% 10씩). OBS 조작 줄에는 없다.
    // ⚠ 예전에는 OBS 조작 줄 끝 [−][100%][+]였다(그 묶음이 마우스 밑에 있게 창을 옮겼는데 줄 수·화면 끝에 따라 어긋났다).
    ok(await obs.ev(`!document.querySelector('[data-obs-ctl^="obsScale"], .cp-obs-ctl-group.is-scale')`), "OBS 조작 줄에는 내용 크기 단추가 없다");
    const scaleMenu = await ext.ev(`(() => { const s = document.getElementById('cpObsScale'); const open = document.getElementById('cpOpenObs'); const step = s.querySelector('.cp-stepper'); return { shown: !s.hidden, left: open.getBoundingClientRect().right <= s.getBoundingClientRect().left + 1, stepper: !!step && [...step.children].map((n) => n.tagName + (n.dataset.obsScaleStep || '')).join(), value: document.getElementById('cpObsScaleInput').value, help: s.querySelectorAll('[data-help]').length, native: document.querySelectorAll('.cp-header select').length, h: Math.round(step.getBoundingClientRect().height) }; })()`);
    ok(scaleMenu.shown && scaleMenu.left && scaleMenu.stepper === "BUTTON-10,LABEL,BUTTON10" && scaleMenu.value === "100" && scaleMenu.help === 0 && scaleMenu.native === 0 && scaleMenu.h === 28, `리모컨 OBS 줄 'OBS 창 열기' 오른쪽에 'OBS 내용 크기' [−] 숫자 % [+] 칸('뽑을 인원'과 같은 모양, 말풍선 없음)(${JSON.stringify(scaleMenu)})`);
    await ext.ev(`document.querySelector('[data-obs-scale-step="10"]').click(); 1`);
    ok(await obs.until(`document.getElementById('cpObs').style.zoom === '1.1'`) && (await ext.ev(`document.getElementById('cpObsScaleInput').value === '110'`)), "[+] 를 누르면 10% 크게(OBS 창도)");
    await ext.ev(`document.querySelector('[data-obs-scale-step="-10"]').click(); 1`);
    ok(await obs.until(`document.getElementById('cpObs').style.zoom === '1'`), "[−] 를 누르면 10% 작게");
    await pickObsScale(ext, 117);
    ok(await ext.until(`document.getElementById('cpObsScaleInput').value === '120'`) && (await obs.until(`document.getElementById('cpObs').style.zoom === '1.2'`)), "숫자를 직접 치면 10 단위로 맞춘다(117 → 120)");
    await pickObsScale(ext, 110);
    ok(await obs.until(`document.getElementById('cpObs').style.zoom === '1.1'`) && (await ext.until(`chrome.storage.local.get('cheeseChatRaffleObsScale').then((d) => d.cheeseChatRaffleObsScale === 110)`)), "리모컨에서 110%를 고르면 추첨 OBS 창 내용이 1.1배(종류별 저장)");
    await pickObsScale(ext, 100);
    await obs.until(`document.getElementById('cpObs').style.zoom === '1'`);
    // 바꾸면 OBS 창도 같은 비율로(조작 줄 높이는 그대로). 시험의 OBS 창은 탭이라, 팝업 창을 따로 열어 잰다(연결 없는 추첨 창).
    {
      const popupUrl = `chrome-extension://${extId}/chatPoll.html?tab=0&view=obs&kind=raffle`;
      await ext.ev(`chrome.windows.create({ url: ${JSON.stringify(popupUrl)}, type: 'popup', left: 240, top: 260, width: 600, height: 380 }).then(() => 1)`);
      await wait(1500);
      const { targetInfos } = await call("Target.getTargets");
      const pt = targetInfos.find((t) => t.type === "page" && t.url === popupUrl);
      if (pt) {
        const { sessionId: ps } = await call("Target.attachToTarget", { targetId: pt.targetId, flatten: true });
        const pev = async (expression) => (await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, ps)).result.value;
        const pwin = () => pev(`chrome.windows.getCurrent().then((w) => ({ type: w.type, w: w.width, h: w.height, l: w.left, t: w.top, iw: innerWidth, ih: innerHeight, bar: Math.ceil(document.getElementById('cpObsControls')?.getBoundingClientRect().height || 0), zoom: document.getElementById('cpObs').style.zoom }))`);
        const p0 = await pwin();
        await pickObsScale(ext, 110);
        await wait(1300);
        const p1 = await pwin();
        const rw = p1.iw / p0.iw, rh = (p1.ih - p1.bar) / (p0.ih - p0.bar);
        ok(p0.type === "popup" && p1.zoom === "1.1" && Math.abs(rw - 1.1) < 0.02 && Math.abs(rh - 1.1) < 0.03 && p1.l === p0.l, `리모컨에서 내용 크기를 키우면 OBS 창도 같은 비율로 커진다(왼쪽 위 그대로, 조작 줄 높이는 그대로)(${JSON.stringify({ p0, p1, rw: rw.toFixed(3), rh: rh.toFixed(3) })})`);
        await pickObsScale(ext, 200);
        await wait(1300);
        await pickObsScale(ext, 100);
        await wait(1300);
        const p2 = await pwin();
        ok(p2.zoom === "1" && Math.abs(p2.w - p0.w) <= 2 && Math.abs(p2.h - p0.h) <= 2, `키웠다가 100%로 되돌리면 처음 창 크기로(${JSON.stringify({ p0, p2 })})`);
        await call("Target.closeTarget", { targetId: pt.targetId });
      } else ok(false, "내용 크기 창 크기 시험용 팝업 창 찾기");
    }
    await pickObsScale(ext, 30);
    ok(await obs.until(`document.getElementById('cpObs').style.zoom === '0.5'`) && (await ext.ev(`document.getElementById('cpObsScaleInput').value === '50' && document.querySelector('[data-obs-scale-step="-10"]').disabled`)), "내용 크기는 50%까지(더 작게 치면 50, [−] 꺼짐)");
    // 50% 처럼 작아져도 탭 줄(탭·배경·창 닫기)은 실제 배율 0.9 아래로 줄지 않는다.
    const tinyTabs = await obs.ev(`(() => { const t = document.querySelector('#cpObsTabs .cp-obs-tab').getBoundingClientRect(), b = document.getElementById('cpObsBgButton').getBoundingClientRect(); return { zoom: document.getElementById('cpObsTabs').style.zoom, main: document.getElementById('cpObs').style.zoom, tab: Math.round(t.height), btn: Math.round(b.height) }; })()`);
    ok(Math.abs(Number(tinyTabs.zoom) * Number(tinyTabs.main) - 0.9) < 0.01 && tinyTabs.tab >= 28 && tinyTabs.btn >= 26, `내용 50%에서도 탭 줄은 너무 작아지지 않는다(${JSON.stringify(tinyTabs)})`);
    await pickObsScale(ext, 100);
    ok(await obs.until(`document.getElementById('cpObs').style.zoom === '1'`), "100%로 되돌리기");
    ok(await ext.ev(`document.getElementById('crTotal').textContent.startsWith('참여 4명')`), "마감 뒤 참여는 받지 않는다");
    // 다시 뽑기: 그 사람을 빼고 한 명 새로.
    await ext.ev(`document.querySelector('[data-redraw="0"]').click(); 1`);
    ok(await ext.until(`(() => { const w = window.__cheeseChatPollPage.state.raffle.winners; return w.length === 1 && w[0].name !== ${JSON.stringify(w0.name)}; })()`), "다시 뽑기: 다른 사람으로 바뀐다");
    ok(await live.until(`document.querySelectorAll('[data-cheese-raffle-winner]').length === 1 && document.querySelector('[data-cheese-raffle-winner]').dataset.fakeUid !== '${markedUid}'`, 3000), "채팅 줄 표시도 새 당첨자로");
    // 결과 화면에서 추첨 대상 조건을 바꾸면 바로 적용된다.
    await ext.ev(`(() => { const i = document.querySelector('[data-raffle-filters="result"] [data-filter="streamer"]'); i.click(); return 1; })()`);
    // 참여 4명 - 이미 뽑힌 둘(다시 뽑기로 뺀 사람 + 지금 당첨자) - 스트리머 = 1명 → 스트리머를 넣으면 2명.
    ok(await ext.until(`/추첨 대상 2명/.test(document.getElementById('crTotal').textContent)`), "결과 화면에서 '스트리머 본인 포함'을 켜면 대상이 바로 바뀐다(1명 → 2명)");
    await ext.ev(`document.getElementById('crDraw').click(); 1`);
    ok(await ext.until(`document.querySelectorAll('#crWinners .cr-winner').length === 2 && /추첨 대상 1명/.test(document.getElementById('crTotal').textContent)`), "더 뽑기: 남은 대상에서 한 명 더");
    await ext.ev(`document.getElementById('crDraw').click(); 1`);
    ok(await ext.until(`document.querySelectorAll('#crWinners .cr-winner').length === 3 && /추첨 대상 0명/.test(document.getElementById('crTotal').textContent) && document.getElementById('crDraw').disabled`), "대상이 없으면 뽑기 단추가 꺼진다");
    // 두 번째 추첨: 이전 추첨 당첨자 제외, 두 명 뽑기는 한 명씩 슬롯(+꽃가루), '바로 발표'면 슬롯 없이.
    ok(await ext.ev(`(() => { const h = document.querySelector('.cr-end-row .cp-info').dataset.help; return document.getElementById('crNew').textContent === '새 추첨 만들기' && /그대로 둔 채/.test(h) && /내립니다/.test(h); })()`), "'새 추첨 만들기'와 '추첨 닫기'의 차이를 '?'로 설명");
    // 추가 모집: 마감한 추첨을 다시 모집 중으로(당첨자는 그대로), 시간을 고르면 바로.
    const winnersBeforeReopen = await ext.ev(`window.__cheeseChatPollPage.state.raffle.winners.length`);
    ok(await obs.until(`document.querySelector('#cpObsControls [data-obs-ctl="reopen"]')?.textContent === '추가 모집' && !/다시 모집/.test(document.getElementById('cpObsControls').textContent)`), "마감한 추첨 OBS 조작 줄은 '다시 모집'이 아닌 '추가 모집'(참여자·당첨자는 그대로)");
    await ext.ev(`document.getElementById('crReopen').click(); 1`);
    ok(await ext.until(`!document.getElementById('crReopenRow').hidden && document.getElementById('crReopen').getAttribute('aria-expanded') === 'true'`), "'추가 모집'을 누르면 모집 시간을 고른다");
    await ext.ev(`document.querySelector('[data-raffle-reopen="0"]').click(); 1`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.status === 'open' && document.getElementById('crTime').textContent === '모집 중' && window.__cheeseChatPollPage.state.raffle.winners.length === ${winnersBeforeReopen}`) && (await obs.until(`document.querySelector('.cp-obs-time')?.textContent === '모집 중'`)), "추가 모집(직접 마감): 다시 모집 중, 당첨자는 그대로(OBS 도 모집 중)");
    await ext.ev(`document.getElementById('crClose').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.raffle.status === 'closed'`);
    await ext.ev(`document.getElementById('crNew').click(); 1`);
    await ext.until(`!document.getElementById('crForm').hidden`);
    const rload = await ext.ev(`(() => { const box = document.querySelector('[data-wizard="raffle"]'); const cur = box.querySelector('.cp-step.is-current'); return { step: box.dataset.current, q: cur.querySelector('.cp-step-q').textContent, recent: [...cur.querySelectorAll('.cp-load-recent')].map((b) => b.querySelector('b').textContent + '/' + b.querySelector('small').textContent) }; })()`);
    ok(rload.step === "load" && rload.q === "새로 만들까요, 지난 추첨 설정을 불러올까요?" && rload.recent.some((t) => /^가짜 선물 추첨\//.test(t) && /\d+명/.test(t)), `새 추첨도 첫 질문에서 지난 추첨을 불러올 수 있다(${JSON.stringify(rload)})`);
    const delBefore = await ext.ev(`chrome.storage.local.get('cheeseChatRaffleRecent').then((d) => (d.cheeseChatRaffleRecent || []).length)`);
    const recentSeed = await ext.ev(`chrome.storage.local.get('cheeseChatRaffleRecent').then((d) => (d.cheeseChatRaffleRecent || [])[0] || null)`);
    const delStyle = await ext.ev(`(() => { const d = document.querySelector('[data-wizard="raffle"] .cp-step.is-current [data-load-del]'); const cs = getComputedStyle(d); return { after: getComputedStyle(d, '::after').content, display: cs.display, radius: cs.borderTopLeftRadius, border: cs.borderTopColor, w: Math.round(d.getBoundingClientRect().width) }; })()`);
    ok(delStyle.after === "none" && delStyle.display === "flex" && delStyle.radius === "8px" && delStyle.border === "rgba(0, 0, 0, 0)" && delStyle.w <= 40, `지우기 버튼에 고르기 카드 모양(테두리·동그라미)이 붙지 않는다(${JSON.stringify(delStyle)})`);
    await ext.ev(`document.querySelector('[data-wizard="raffle"] .cp-step.is-current [data-load-del]').click(); 1`);
    const del1 = await ext.ev(`(() => { const d = document.querySelector('[data-wizard="raffle"] .cp-step.is-current [data-load-del]'); const b = d.previousElementSibling; const br = b.getBoundingClientRect(); const dr = d.getBoundingClientRect(); const pad = parseFloat(getComputedStyle(b).paddingRight); const circleLeft = br.right - pad - 22; const textRight = Math.max(...[...b.children].map((c) => c.getBoundingClientRect().right)); return { confirm: d.classList.contains('is-confirm'), text: d.textContent.trim(), rows: document.querySelectorAll('[data-wizard="raffle"] .cp-load-recent').length, clear: Math.round(circleLeft - dr.right), roomLeft: Math.round(dr.left - textRight), pad }; })()`);
    ok(del1.confirm && del1.text === "지우기" && del1.rows === delBefore && del1.clear >= 4 && del1.roomLeft >= 0 && del1.pad <= 20, `지난 설정 지우기는 한 번 누르면 '지우기' 확인, 체크 동그라미(오른쪽 끝)·글자와 겹치지 않는다(${JSON.stringify(del1)})`);
    await ext.ev(`document.querySelector('[data-wizard="raffle"] .cp-step.is-current [data-load-del]').click(); 1`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatRaffleRecent').then((d) => (d.cheeseChatRaffleRecent || []).length === ${delBefore - 1} && document.querySelectorAll('[data-wizard="raffle"] .cp-load-recent').length === ${delBefore - 1})`), `두 번 누르면 지운다(저장소에서도, ${delBefore}→${delBefore - 1})`);
    // '모두 지우기'를 보려고 지난 설정 두 개를 다시 넣는다(지어낸 제목).
    if (recentSeed) {
      const seeds = [{ ...recentSeed, at: Date.now() - 60000, title: "가짜 지난 추첨 하나" }, { ...recentSeed, at: Date.now() - 120000, title: "가짜 지난 추첨 둘" }];
      await ext.ev(`chrome.storage.local.set({ cheeseChatRaffleRecent: ${JSON.stringify(seeds)} }).then(() => 1)`);
      await ext.until(`document.querySelectorAll('[data-wizard="raffle"] .cp-load-recent').length === 2`);
      await ext.ev(`document.querySelector('[data-wizard="raffle"] [data-wizard-home]').click(); 1`);
      await ext.until(`document.querySelector('[data-wizard="raffle"]').dataset.current === 'load'`);
    }
    if (recentSeed) {
      await ext.ev(`document.querySelector('[data-wizard="raffle"] .cp-step.is-current [data-load-clear]').click(); 1`);
      const clear1 = await ext.ev(`(() => { const b = document.querySelector('[data-wizard="raffle"] .cp-step.is-current [data-load-clear]'); const cs = getComputedStyle(b); return { text: b.textContent, confirm: b.classList.contains('is-confirm'), rows: document.querySelectorAll('[data-wizard="raffle"] .cp-load-recent').length, after: getComputedStyle(b, '::after').content, radius: cs.borderTopLeftRadius }; })()`);
      ok(clear1.confirm && clear1.text === "한 번 더 누르면 모두 지워요" && clear1.rows === 2 && clear1.after === "none" && clear1.radius === "8px", `지난 설정 '모두 지우기': 한 번 누르면 확인 글자로만 바뀐다(${JSON.stringify(clear1)})`);
      await ext.ev(`document.querySelector('[data-wizard="raffle"] .cp-step.is-current [data-load-clear]').click(); 1`);
      ok(await ext.until(`chrome.storage.local.get('cheeseChatRaffleRecent').then((d) => (d.cheeseChatRaffleRecent || []).length === 0 && document.querySelectorAll('[data-wizard="raffle"] .cp-load-recent').length === 0)`), "두 번 누르면 지난 추첨 설정을 모두 지운다(저장소에서도)");
    }
    ok(/"cheeseChatPollRecent",\n    "cheeseChatRaffleRecent",\n/.test(read("src/settings.js")) && /key === "cheeseChatPollRecent" \|\| key === "cheeseChatRaffleRecent"/.test(read("src/settings.js")), "지난 투표·추첨 설정은 설정 백업(전체 데이터)에 들어간다");
    await ext.ev(`(() => { document.querySelector('[data-raffle-filters="form"] [data-filter="excludePrevious"]').click(); return 1; })()`);
    ok(await ext.until(`document.querySelector('[data-raffle-filters="form"] [data-filter="excludePrevious"]').getAttribute('aria-pressed') === 'true'`), "칩을 누르면 켜진다(이전 추첨 당첨자 제외)");
    await ext.ev(`(() => { const t = document.getElementById('crTitle'); t.value = '가짜 둘째 추첨'; t.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('crStart').click(); return 1; })()`);
    ok(await ext.until(`document.getElementById('crResultTitle').textContent === '가짜 둘째 추첨' && document.getElementById('crTime').textContent === '모집 중'`), "새 추첨 시작");
    // 지난 추첨: 새로 시작하면 앞 추첨이 조작 창 '지난 추첨'에 남고, OBS 에 다시 띄울 수 있다.
    ok(await ext.until(`!document.getElementById('cpHistorySection').hidden && document.getElementById('cpHistoryTitle').textContent === '지난 추첨' && document.querySelectorAll('#cpHistoryList .cp-history-item').length === 1 && /가짜 선물 추첨/.test(document.querySelector('#cpHistoryList strong').textContent) && /당첨 \\d+명 · 참여 \\d+명/.test(document.querySelector('#cpHistoryList small').textContent)`), `새 추첨을 시작하면 앞 추첨이 '지난 추첨'에 남는다(제목·당첨·참여 수): ${await ext.ev(`[...document.querySelectorAll('#cpHistoryList .cp-history-item')].map((n) => n.textContent).join(' / ')`)}`);
    await obs.ev(`(() => { window.__keepList = document.querySelector('.cr-obs-entrant-list'); return 1; })()`);
    await ext.ev(`document.querySelector('#cpHistoryList [data-history-show]').click(); 1`);
    ok(await obs.until(`document.querySelector('.cp-obs-title')?.textContent === '가짜 선물 추첨' && !document.querySelector('.cr-slot') && !!document.querySelector('.cr-obs-stage .cr-obs-winner')`) && (await ext.until(`document.querySelector('#cpHistoryList [data-history-show]').textContent === 'OBS에서 내리기' && document.querySelector('#cpHistoryList .cp-history-item').classList.contains('is-shown')`)), "'OBS에 띄우기': 지난 추첨 결과를 OBS 에 다시(슬롯 없이, 당첨자는 창 안 카드로)");
    // 탭 줄은 늘 보인다(지난 것이 없으면 '지금' 탭 하나, 조작 줄 '지난 추첨 탭' 메뉴는 없앰).
    ok(await obs.ev(`!document.querySelector('[data-obs-menu="obsTabs"]')`), "조작 줄에 '지난 추첨 탭' 메뉴가 없다");
    ok(await obs.until(`(() => { const bar = document.getElementById('cpObsTabs'); if (!bar || bar.hidden) return false; const tabs = [...bar.querySelectorAll('.cp-obs-tab')]; return tabs.length === 2 && tabs[0].querySelector('em')?.textContent === '지금' && tabs[1].getAttribute('aria-selected') === 'true'; })()`), "OBS '지난 것 탭'을 켜면 지금 것·지난 것 탭(지금 보이는 것이 선택)");
    await obs.ev(`document.querySelector('#cpObsTabs .cp-obs-tab').click(); 1`);
    ok(await obs.until(`document.querySelector('.cp-obs-title')?.textContent === '가짜 둘째 추첨' && document.querySelector('#cpObsTabs .cp-obs-tab').getAttribute('aria-selected') === 'true'`) && (await ext.until(`document.querySelector('#cpHistoryList [data-history-show]').textContent === 'OBS에 띄우기'`)), "OBS 탭에서 '지금'을 누르면 지금 추첨으로 돌아간다(조작 창도)");
    ok(await obs.ev(`document.querySelector('.cr-obs-entrant-list') === window.__keepList && window.__keepList.isConnected`), "지난 탭과 지금 탭을 오가도 지금 추첨 화면은 새로 만들지 않는다(버벅임·깜빡임 없게)");
    // 지난 탭 오른쪽 끝 X: 고르지 않은 지난 탭에도 늘 또렷하게 보이고, 누르면 그 기록도 지운다(말풍선으로 알림 — 지우는 시험은 아래).
    const tabClose = await obs.ev(`(() => { const tabs = [...document.querySelectorAll('#cpObsTabs .cp-obs-tab-wrap')]; const x = tabs[1]?.querySelector('.cp-obs-tab-close'); if (!x) return null; const t = tabs[1].getBoundingClientRect(), r = x.getBoundingClientRect(); return { nowX: !tabs[0].querySelector('.cp-obs-tab-close'), inside: r.right <= t.right && r.left > t.left + t.width / 2 && r.top >= t.top && r.bottom <= t.bottom }; })()`);
    ok(tabClose && tabClose.nowX && tabClose.inside, `지난 탭 오른쪽 끝에 닫기 X(지금 탭에는 없음)(${JSON.stringify(tabClose)})`);
    // '지금' 탭을 골라 두고(앞 시험에서 지난 탭을 골랐다) 고르지 않은 지난 탭의 X 도 또렷한지 본다.
    await obs.ev(`document.querySelector('#cpObsTabs .cp-obs-tab').click(); 1`);
    ok(await obs.until(`document.querySelector('#cpObsTabs .cp-obs-tab').getAttribute('aria-selected') === 'true' && [...document.querySelectorAll('#cpObsTabs .cp-obs-tab-wrap')].slice(1).every((w) => !w.classList.contains('is-active') && w.querySelector('.cp-obs-tab').getAttribute('aria-selected') === 'false')`, 4000), "'지금'을 고르면 지난 탭은 고르지 않은 모양(aria-selected false, is-active 없음)");
    const nowPicked = await obs.until(`document.querySelector('#cpObsTabs .cp-obs-tab').getAttribute('aria-selected') === 'true' && !document.querySelectorAll('#cpObsTabs .cp-obs-tab-wrap')[1].classList.contains('is-active')`, 4000);
    // 고르지 않은 탭의 모양으로 잰다(선택 표시는 잠깐 빼고 되돌린다 — 앞 시험의 탭 선택과 상관없이).
    const xLook = await obs.ev(`(() => { const w = document.querySelectorAll('#cpObsTabs .cp-obs-tab-wrap')[1]; const had = w.classList.contains('is-active'); w.classList.remove('is-active'); const x = w.querySelector('.cp-obs-tab-close'); const cs = getComputedStyle(x); const r = x.getBoundingClientRect(); const out = { active: false, had, display: cs.display, vis: cs.visibility, op: cs.opacity, w: Math.round(r.width), color: cs.color }; if (had) w.classList.add('is-active'); return out; })()`);
    xLook.nowPicked = nowPicked;
    // X 색은 제 탭 알약 색과 늘 달라야 한다(밝은·어두운 카드 모두, 골랐든 안 골랐든). ⚠ 밝은 카드에서 흰 알약 위 흰 X 로 안 보였다.
    const xContrast = await obs.ev(`(() => { const prev = document.body.dataset.obsBg; const out = []; for (const bg of ['light', 'dark']) { document.body.dataset.obsBg = bg; for (const w of document.querySelectorAll('#cpObsTabs .cp-obs-tab-wrap.has-close')) { const b = w.querySelector('.cp-obs-tab'); const x = w.querySelector('.cp-obs-tab-close'); out.push([bg, b.getAttribute('aria-selected'), getComputedStyle(b).backgroundColor, getComputedStyle(x).color]); } } document.body.dataset.obsBg = prev; return out; })()`);
    ok(xContrast.length >= 2 && xContrast.every(([, sel, pill, color]) => (sel === "true" || sel === "false") && pill !== color && !(pill === "rgb(255, 255, 255)" && /^rgb\(2[3-5]\d, 2[3-5]\d, 2[3-5]\d\)$/.test(color))), `지난 탭 X 색은 알약 색과 다르다(밝은·어두운 카드)(${JSON.stringify(xContrast)})`);
    ok(!xLook.active && xLook.display !== "none" && xLook.vis === "visible" && Number(xLook.op) >= 0.85 && xLook.w >= 16, `고르지 않은 지난 탭에도 X 가 늘 보인다(${JSON.stringify(xLook)})`);
    await obs.ev(`document.querySelector('#cpObsTabs .cp-obs-tab-close').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); 1`);
    ok(await obs.ev(`!document.getElementById('cpTooltip').hidden && /기록도 함께 지워집니다/.test(document.getElementById('cpTooltip').textContent)`), "X 에 마우스를 올리면 '기록도 함께 지워집니다' 말풍선");
    await obs.ev(`document.querySelector('#cpObsTabs .cp-obs-tab-close').dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); 1`);
    // 지난 기록 지우기: 하나(줄 끝 지우기)·모두 지우기, 두 번 눌러 지운다. OBS 에 띄워 둔 것을 지우면 OBS 는 지금 것으로.
    await ext.ev(`document.querySelector('#cpHistoryList [data-history-show]').click(); 1`);
    await obs.until(`document.querySelector('.cp-obs-title')?.textContent === '가짜 선물 추첨'`);
    await ext.ev(`document.querySelector('[data-history-clear]').click(); 1`);
    const hc1 = await ext.ev(`(() => { const b = document.querySelector('[data-history-clear]'); return { text: b.textContent, confirm: b.classList.contains('is-confirm'), items: document.querySelectorAll('#cpHistoryList .cp-history-item').length }; })()`);
    ok(hc1.confirm && hc1.text === "한 번 더 누르면 모두 지워요" && hc1.items === 1, `지난 기록 '모두 지우기'는 한 번 누르면 확인 글자로(${JSON.stringify(hc1)})`);
    await ext.ev(`document.querySelector('#cpHistoryList [data-history-del]').click(); 1`);
    const hd1 = await ext.ev(`(() => { const b = document.querySelector('#cpHistoryList [data-history-del]'); return { confirm: b.classList.contains('is-confirm'), text: getComputedStyle(b.querySelector('.cp-history-del-text')).display, svg: getComputedStyle(b.querySelector('svg')).display, items: document.querySelectorAll('#cpHistoryList .cp-history-item').length }; })()`);
    ok(hd1.confirm && hd1.text !== "none" && hd1.svg === "none" && hd1.items === 1, `줄 끝 지우기는 한 번 누르면 '지우기' 확인으로(${JSON.stringify(hd1)})`);
    // 지우기는 OBS 지난 탭의 X 로 한다(리모컨 줄 끝 지우기 두 번째 누름과 같은 명령 historyDelete).
    await obs.ev(`(() => { const x = [...document.querySelectorAll('#cpObsTabs .cp-obs-tab-wrap')].find((w) => w.querySelector('.cp-obs-tab-close'))?.querySelector('.cp-obs-tab-close'); x.click(); return 1; })()`);
    ok(await ext.until(`document.getElementById('cpHistorySection').hidden && window.__cheeseChatPollPage.state.history.raffle.length === 0`) && (await obs.until(`document.querySelector('.cp-obs-title')?.textContent === '가짜 둘째 추첨' && !document.getElementById('cpObsTabs').hidden && document.querySelectorAll('#cpObsTabs .cp-obs-tab').length === 1`)), "OBS 지난 탭 X 로 닫으면 그 기록도 지워지고(리모컨 목록에서도), 띄워 둔 것이었으면 지금 추첨으로 돌아간다");
    ok(await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'historyClear', kind: 'raffle' }).then((r) => r && r.ok !== false)`), "historyClear 명령(모두 지우기)을 받는다");
    ok(await obs.until(`(() => { const chips = [...document.querySelectorAll('.cp-obs-how .cr-obs-chip')].map((c) => c.textContent); return chips[0] === '이전 추첨 당첨자 제외' && /^추첨 대상 \\d+명$/.test(chips[1]) && document.querySelector('.cp-obs-how .cr-obs-chip').classList.contains('is-note') && /치면 참여/.test(document.querySelector('.cp-obs-how .cr-obs-entry').textContent); })()`), "모집 중 '이전 추첨 당첨자 제외'면 OBS 에 [이전 추첨 당첨자 제외] [추첨 대상 N명] 칩 안내");
    const liveTag = await obs.ev(`(() => { const t = document.querySelector('.cp-obs-time'); const cs = getComputedStyle(t); return { text: t.textContent, tone: t.dataset.tone, border: cs.borderTopWidth, dot: getComputedStyle(t, '::before').animationName, gap: getComputedStyle(document.querySelector('.cr-obs-entrant-list')).rowGap }; })()`);
    ok(liveTag.text === "모집 중" && liveTag.tone === "free" && liveTag.border === "2px" && liveTag.dot === "cr-live-dot" && liveTag.gap === "9px", `직접 마감 '모집 중'은 깜빡이는 점·테두리로 강조, 참여자 명단 줄 간격 9px: ${JSON.stringify(liveTag)}`);
    // 참여 방법의 명령어는 강조 칩(아무 채팅 방식은 '아무 채팅이나 치면 참여')
    const howCmd = await obs.ev(`(() => { const c = document.querySelector('.cp-obs-how .cr-obs-cmd'); if (!c) return null; const cs = getComputedStyle(c); return { text: c.textContent, border: parseFloat(cs.borderTopWidth), weight: cs.fontWeight }; })()`);
    ok(howCmd && howCmd.text === "!참여" && howCmd.border > 0 && Number(howCmd.weight) >= 800 && /\["아무 채팅이나"\], " 치면 참여"/.test(read("src/chatPollPage.js")), `OBS 참여 방법의 명령어는 강조 칩: ${JSON.stringify(howCmd)}`);
    await sock([msg("r1", "!참여", "가짜참여하나"), msg("r2", "!참여", "가짜참여둘"), msg("t9", "!참여", "숨은참여", true), msg("r6", "!참여", "가짜여섯"), msg("r7", "!참여", "가짜일곱"), msg("r8", "!참여", "가짜여덟"), msg("r10", "!참여", "가짜열")]);
    // 앞선 추첨 당첨자: 첫 당첨자는 다시 뽑기로 빠졌고(당첨 아님), 나머지 셋 중 둘이 이번 참여자다(스트리머는 참여 안 함).
    ok(await ext.until(`/참여 7명 추첨 대상 5명/.test(document.getElementById('crTotal').textContent) && /이전 추첨 당첨 2/.test(document.getElementById('crExcluded').textContent)`), `이전 추첨 당첨자 2명은 빠진다(${await ext.ev(`document.getElementById('crTotal').textContent + ' / ' + document.getElementById('crExcluded').textContent`)})`);
    // 넓은 창 세 열: 당첨자가 아직 없으면 참여자 목록이 가운데 열에(뽑으면 결과 아래로 돌아간다).
    await call("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false }, ext.s);
    await wait(250);
    const entMid = await ext.ev(`(() => { const res = document.getElementById('crResult').getBoundingClientRect(); const ent = document.getElementById('crEntrantsSection').getBoundingClientRect(); const vs = document.querySelector('.cp-columns > .cp-col:last-child').getBoundingClientRect(); return { winnersHidden: document.getElementById('crWinnersSection').hidden, middle: ent.left > res.right - 1 && ent.right < vs.left + 1 && Math.abs(ent.top - res.top) < 2 }; })()`);
    ok(entMid.winnersHidden && entMid.middle, `세 열에서 당첨자가 없으면 참여자 목록은 가운데 열(${JSON.stringify(entMid)})`);
    await call("Emulation.clearDeviceMetricsOverride", {}, ext.s);
    await wait(150);
    await ext.ev(`(() => { const i = document.getElementById('crDrawCount'); i.value = '2'; i.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('crDraw').click(); return 1; })()`);
    ok(await obs.until(`!!document.querySelector('.cr-slot .cr-slot-item.is-target')`, 3000), "두 명 뽑기: 슬롯이 돈다");
    ok(await obs.until(`document.querySelectorAll('.cr-obs-revealed > span').length === 1 && !!document.querySelector('.cr-slot')`, 5000), "첫 당첨자는 슬롯 아래에 쌓이고 슬롯이 다시 돈다");
    ok(await obs.ev(`!!document.querySelector('.cr-confetti')`), "첫 당첨자에서 꽃가루");
    ok(await obs.until(`document.querySelectorAll('.cr-obs-revealed > span').length === 2`, 5000), "두 번째 당첨자도 슬롯으로");
    ok(await obs.until(`document.querySelectorAll('.cr-obs-winner').length === 2 && !document.querySelector('.cr-obs-slot-pop')`, 4000), "다 돌면 슬롯 상자를 내리고 그 자리에 당첨자 카드 두 장");
    ok(await obs.ev(`document.querySelector('.cr-obs-winners').style.getPropertyValue('--cols') === '2'`), "당첨자 카드 칸 수는 당첨자 수(배경과 상관없이 같은 폭)");
    await ext.ev(`document.querySelector('[data-raffle-reveal="instant"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-raffle-reveal="instant"]').getAttribute('aria-pressed') === 'true'`), "OBS 추첨 연출: 바로 발표");
    await ext.ev(`(() => { const i = document.getElementById('crDrawCount'); i.value = '2'; i.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('crDraw').click(); return 1; })()`);
    ok(await obs.until(`document.querySelectorAll('.cr-obs-winner').length === 4 && !document.querySelector('.cr-slot') && !!document.querySelector('.cr-confetti')`, 1500), "바로 발표: 두 명 이상이면 슬롯 없이 당첨자 카드와 꽃가루");
    ok(await obs.ev(`document.querySelector('.cr-obs-pop .cr-obs-winners').style.getPropertyValue('--cols') === '3'`), "100% 에서는 한 줄에 셋까지");
    await pickObsScale(ext, 50);
    ok(await obs.until(`document.querySelector('.cr-obs-pop .cr-obs-winners')?.style.getPropertyValue('--cols') === '4'`), "OBS 크기를 줄이면(50%) 한 줄에 더 놓는다(넷)");
    await pickObsScale(ext, 100);
    // 여러 장일 때 카드마다 닫기, 닫은 당첨자는 참여자 칩을 눌러 카드를 다시 띄운다.
    await obs.until(`document.getElementById('cpObs').style.zoom === '1'`);
    ok(await obs.until(`document.querySelectorAll('.cr-obs-pop .cr-obs-winner .cr-obs-close.is-small').length === 4`), "당첨자 카드 여러 장에도 카드마다 닫기 단추");
    // 좁고 낮은 창(보통 600px)에서 여러 장이면 묶음을 줄이고 한 줄에 더 놓아 창 안에 담는다.
    // 높이 = 내용 칸 200 + 아래 조작 줄(좁은 창이면 두 줄).
    await call("Emulation.setDeviceMetricsOverride", { width: 600, height: 200, deviceScaleFactor: 1, mobile: false }, obs.s);
    await wait(300);
    const narrowBar = await obs.ev(`Math.ceil(document.getElementById('cpObsControls').getBoundingClientRect().height)`);
    await call("Emulation.setDeviceMetricsOverride", { width: 600, height: 200 + narrowBar, deviceScaleFactor: 1, mobile: false }, obs.s);
    const popFit = await obs.until(`(() => { const p = document.querySelector('.cr-obs-pop'); const c = p?.firstElementChild; if (!c) return false; const r = c.getBoundingClientRect(); const cards = [...p.querySelectorAll('.cr-obs-winner')].map((x) => x.getBoundingClientRect()); const H = innerHeight - document.getElementById('cpObsControls').getBoundingClientRect().height; return Number(p.dataset.fit) < 1 && r.bottom <= H + 1 && r.top >= 0 && cards.every((x) => x.bottom <= H + 1 && x.top >= -1); })()`, 4000);
    const popFitInfo = await obs.ev(`(() => { const p = document.querySelector('.cr-obs-pop'); const r = p.firstElementChild.getBoundingClientRect(); const last = Math.max(...[...p.querySelectorAll('.cr-obs-winner')].map((x) => x.getBoundingClientRect().bottom)); return { fit: p.dataset.fit, cols: p.querySelector('.cr-obs-winners').style.getPropertyValue('--cols'), top: Math.round(r.top), bottom: Math.round(Math.max(r.bottom, last)), h: innerHeight - Math.ceil(document.getElementById('cpObsControls').getBoundingClientRect().height), closeAllBg: getComputedStyle(p.querySelector('.cr-obs-close-all')).backgroundColor }; })()`);
    ok(popFit && Number(popFitInfo.cols) >= 2 && popFitInfo.bottom <= popFitInfo.h && !/rgba\(.*, 0\.\d+\)/.test(popFitInfo.closeAllBg), `좁은 창에서 여러 장이면 줄여서 한 줄에 더(창 안에), '모두 닫기'는 불투명: ${JSON.stringify(popFitInfo)}`);
    ok(await obs.ev(`(() => { const main = parseFloat(document.getElementById('cpObs').style.zoom || '1'); const pop = parseFloat(document.querySelector('.cr-obs-pop').style.zoom || '1'); return main >= 1 || Math.abs(main * pop - 1) < 0.02; })()`), "화면 앞 카드 묶음은 본문 자동 축소를 따라 작아지지 않는다(고른 내용 크기)");
    await call("Emulation.clearDeviceMetricsOverride", {}, obs.s);
    await obs.until(`!document.querySelector('.cr-obs-pop')?.dataset.fit`, 4000);
    ok(await obs.ev(`getComputedStyle(document.querySelector('.cr-obs-pop .cr-obs-winner')).cursor !== 'zoom-in' && [...document.querySelectorAll('.cr-obs-pop .cr-obs-close.is-small')].every((b) => !b.dataset.help && getComputedStyle(b).cursor === 'pointer')`), "당첨자 카드는 돋보기 모양이 아니고(크게 보기 없음), 닫기 단추는 손가락(말풍선 없음)");
    const drawnChips = await obs.ev(`[...document.querySelectorAll('.cp-obs-how .cr-obs-chip')].map((c) => c.textContent)`);
    ok(drawnChips.some((t) => /^추첨 대상 \d+명$/.test(t)) && drawnChips.some((t) => /^당첨 \d+명$/.test(t)) && !/[()·]/.test(drawnChips.join("")), `추첨 OBS: '·'·괄호 대신 칩 [추첨 대상 N명] [당첨 N명] [다시 뽑기로 제외 N명] [이전 추첨 당첨 제외 N명]: ${JSON.stringify(drawnChips)}`);
    const wonChip = await obs.ev(`(() => { const c = [...document.querySelectorAll('.cp-obs-how .cr-obs-chip')].find((x) => /^당첨 /.test(x.textContent)); const cs = getComputedStyle(c); const other = [...document.querySelectorAll('.cp-obs-how .cr-obs-chip.is-drawn')][0]; return { cls: c.className, border: cs.borderTopColor, color: cs.color, weight: cs.fontWeight, otherWon: other ? other.classList.contains('is-won') : false }; })()`);
    ok(wonChip.cls.includes("is-won") && wonChip.border === "rgb(252, 196, 25)" && wonChip.color === "rgb(255, 212, 59)" && wonChip.weight === "900" && !wonChip.otherWon, `OBS 머리 '당첨 N명' 칩은 노란 테두리·글자로 강조(제외·남은 뽑기 칩은 옅게)(${JSON.stringify(wonChip)})`);
    // 카드 하나를 닫아도 남은 카드는 다시 만들지 않는다(배지·이모티콘 그림이 다시 읽혀 깜빡이지 않게).
    await obs.ev(`(() => { window.__keepCards = [...document.querySelectorAll('.cr-obs-pop .cr-obs-winner')].slice(1); return 1; })()`);
    await obs.ev(`document.querySelector('.cr-obs-pop .cr-obs-winner [data-close-card]').click(); 1`);
    ok(await obs.until(`document.querySelectorAll('.cr-obs-pop .cr-obs-winner').length === 3`) && (await obs.until(`window.__keepCards.every((n) => n.isConnected)`, 3000)), "카드 하나를 닫아도 남은 카드는 그대로(다시 만들지 않음)");
    ok(await obs.until(`document.querySelectorAll('.cr-obs-pop .cr-obs-winner').length === 3`) && (await ext.until(`document.querySelector('[data-winner-card="0"]').textContent === 'OBS 카드 띄우기'`)), "카드의 닫기 단추로 그 카드만 내린다");
    await obs.ev(`document.querySelector('.cr-obs-entrant-list > span[data-won="1"]').click(); 1`);
    ok(await obs.until(`document.querySelectorAll('.cr-obs-pop .cr-obs-winner').length === 4 && !!document.querySelector('.cr-obs-pop .cr-obs-winner[data-index="0"]')`) && (await ext.until(`document.querySelector('[data-winner-card="0"]').textContent === 'OBS 카드 닫기'`)), "닫은 당첨자의 참여자 칩을 누르면 카드를 다시 띄운다");
    await obs.ev(`document.querySelector('.cr-obs-pop .cr-obs-winner[data-index="0"] [data-close-card]').click(); 1`);
    ok(await obs.until(`document.querySelectorAll('.cr-obs-pop .cr-obs-winner').length === 3`), "다시 닫는다");
    // 두 장 이상이면 '모두 닫기'
    ok(await obs.until(`!!document.querySelector('.cr-obs-pop .cr-obs-close-all')`), "당첨자 카드 두 장 이상이면 OBS 창에 '모두 닫기'");
    await obs.ev(`document.querySelector('.cr-obs-pop .cr-obs-close-all').click(); 1`);
    ok(await obs.until(`!document.querySelector('.cr-obs-pop')`) && (await ext.until(`[...document.querySelectorAll('[data-winner-card]')].every((b) => b.textContent === 'OBS 카드 띄우기')`)), "모두 닫기: 당첨자 카드를 모두 내린다");
    await ext.ev(`document.getElementById('crCardsToggle').click(); 1`);
    await obs.until(`document.querySelectorAll('.cr-obs-pop .cr-obs-winner').length >= 2`);
    // '켜기 전 당첨자'는 고르지 않는다(늘 빼기): 켜도 이미 뽑힌 당첨자는 기다리지 않고, 켠 뒤 뽑은 사람부터 기다린다.
    ok(await ext.ev(`!document.querySelector('[data-redraw-early], [data-redraw-early-skip]')`), "'켜기 전 당첨자' 고르기는 없다");
    await ext.ev(`document.querySelector('[data-auto-redraw-group="result"] [data-auto-redraw="180"]').click(); 1`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.autoRedrawSec === 180 && !/채팅 기다리는 중/.test(document.getElementById('crWinners').textContent) && !/켜기 전 당첨자/.test(document.getElementById('crOptionsSummary').textContent)`) && (await obs.until(`!document.querySelector('#cpObsControls .is-wait')`)), "켜도 이미 뽑힌 당첨자는 타이머 없이 그대로(리모컨·OBS)");
    // 켠 뒤 한 명 더 뽑으면 그 사람부터 기다린다(대상이 모자라지 않게 잠깐 '이미 뽑힌 사람 제외'를 끄고 되돌린다).
    const earlyDrawnOn = await ext.ev(`window.__cheeseChatPollPage.state.raffle.filters.excludeDrawn !== false`);
    if (earlyDrawnOn) {
      await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-filter="excludeDrawn"]').click(); 1`);
      await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.excludeDrawn === false`);
    }
    const earlyWinners = await ext.ev(`window.__cheeseChatPollPage.state.raffle.winners.length`);
    await ext.ev(`(() => { const i = document.getElementById('crDrawCount'); i.value = '2'; i.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('crDraw').click(); return 1; })()`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.winners.length === ${earlyWinners} + 2 && /채팅 기다리는 중 [23]:[0-9]{2}/.test(document.getElementById('crWinners').textContent)`, 15000), "켠 뒤 뽑은 당첨자부터 채팅을 기다린다");
    if (earlyDrawnOn) {
      await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-filter="excludeDrawn"]').click(); 1`);
      await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.excludeDrawn === true`);
    }
    // 자동 다시 뽑기 칩: 결과 화면에서 켜면 채팅 없는 당첨자에 남은 시간이 보인다.
    await ext.ev(`document.querySelector('[data-auto-redraw-group="result"] [data-auto-redraw="180"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-auto-redraw-group="result"] [data-auto-redraw="180"]').getAttribute('aria-pressed') === 'true' && /채팅 기다리는 중 [23]:[0-9]{2}/.test(document.getElementById('crWinners').textContent)`), "채팅 없으면 다시 뽑기(3분): 당첨자마다 남은 시간");
    ok(await ext.ev(`(() => { const item = [...document.querySelectorAll('#crWinners .cr-winner')].find((n) => /채팅 기다리는 중/.test(n.textContent)); const head = item.querySelector('.cr-winner-head'), meta = item.querySelector('.cr-winner-meta'); return !!meta && /당첨/.test(meta.textContent) && /채팅 기다리는 중/.test(meta.textContent) && !/당첨$|기다리는/.test(head.textContent) && meta.getBoundingClientRect().top >= head.getBoundingClientRect().bottom - 1; })()`), "당첨 시각·기다리는 시간은 닉네임 아래 줄");
    ok(await obs.until(`[...document.querySelectorAll('.cr-obs-pop .cr-obs-winner')].some((c) => /채팅 기다리는 중 [23]:[0-9]{2}/.test(c.querySelector('.cr-obs-wait')?.textContent || ''))`), "OBS 당첨자 카드에도 채팅 기다리는 시간");
    // 기다리는 중 옆 아이콘: 타이머 멈추기(이어서) · 당첨 확정 · 당첨 취소(말풍선으로 설명).
    ok(await ext.ev(`(() => { const tools = document.querySelector('#crWinners .cr-wait-tools'); return !!tools && tools.querySelectorAll('button svg').length === 3 && [...tools.querySelectorAll('button')].every((b) => b.dataset.help); })()`), "기다리는 중 옆에 아이콘 단추 셋(말풍선 설명)");
    const firstWait = `document.querySelector('#crWinners .cr-wait-tools')`;
    await ext.ev(`${firstWait}.querySelector('[data-wait-action="pause"]').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); 1`);
    ok(await ext.ev(`!document.getElementById('cpTooltip').hidden && /타이머 멈추기/.test(document.getElementById('cpTooltip').textContent)`), "아이콘 단추에 마우스를 올리면 말풍선");
    await ext.ev(`${firstWait}.querySelector('[data-wait-action="pause"]').click(); 1`);
    ok(await ext.until(`/멈춤/.test(document.querySelector('#crWinners .cr-winner-wait').textContent) && !!document.querySelector('#crWinners [data-wait-action="resume"]')`), "타이머 멈추기 → '멈춤', 단추는 이어서로");
    await ext.ev(`document.querySelector('#crWinners [data-wait-action="resume"]').click(); 1`);
    ok(await ext.until(`!/멈춤/.test(document.querySelector('#crWinners .cr-winner-wait').textContent)`), "이어서");
    // OBS 조작 줄에도 기다리는 당첨자: 이름·남은 시간 + 타이머 멈추기(이어서)·당첨 확정·당첨 취소.
    // 몇 명(3명까지)이면 한 사람씩 한 줄: 이름·남은 시간·아이콘 단추 셋(말풍선), 줄마다 그 사람을 조작한다.
    const waitRowsLook = `(() => { const g = document.querySelector('#cpObsControls .is-wait.is-rows'); if (!g) return 'none'; const rows = [...g.querySelectorAll('.cp-obs-ctl-wait-row')]; return rows.length + '|' + rows.every((r) => r.querySelector('.cp-obs-ctl-wait b')?.textContent && /채팅 기다리는 중 [0-9]+:[0-9]{2}/.test(r.querySelector('.cp-obs-ctl-wait-time').textContent) && [...r.querySelectorAll('[data-obs-ctl]')].map((b) => b.getAttribute('aria-label')).join() === '타이머 멈추기,당첨 확정,다시 뽑기,당첨 취소' && r.querySelectorAll('[data-obs-ctl] svg').length === 4 && [...r.querySelectorAll('[data-obs-ctl]')].every((b) => b.dataset.help && !b.textContent.trim())) + '|' + new Set(rows.map((r) => r.querySelector('[data-obs-ctl^="wait:clear:"]').dataset.obsCtl)).size; })()`;
    ok(await obs.until(`/^[123]\\|true\\|[123]$/.test(${waitRowsLook}) && ${waitRowsLook}.split('|')[0] === ${waitRowsLook}.split('|')[2]`), `OBS 조작 줄: 기다리는 당첨자마다 한 줄(이름·남은 시간·아이콘 단추 넷: 멈추기·확정·다시 뽑기·취소)(${await obs.ev(waitRowsLook)})`);
    ok(await obs.ev(`(() => { const rows = [...document.querySelectorAll('#cpObsControls .is-wait .cp-obs-ctl-wait-row')]; const xs = rows.map((r) => Math.round(r.querySelector('[data-obs-ctl^="wait:clear:"]').getBoundingClientRect().left)); return xs.every((x) => x === xs[0]); })()`), "한 줄씩일 때 단추가 줄마다 같은 세로 줄");
    await obs.ev(`document.querySelector('#cpObsControls .is-wait [data-obs-ctl^="wait:pause:"]').click(); 1`);
    // 기다리는 사람이 여럿이면 가장 먼저 끝나는 한 명(같으면 앞사람)을 보인다 → 그 사람이 멈춤.
    ok(await obs.until(`/멈춤/.test(document.querySelector('#cpObsControls .cp-obs-ctl-wait-time').textContent) && !!document.querySelector('#cpObsControls [data-obs-ctl^="wait:resume:"]')`) && (await ext.until(`[...document.querySelectorAll('#crWinners .cr-winner-wait')].filter((w) => /멈춤/.test(w.textContent)).length === 1`)), "OBS 조작 줄 '타이머 멈추기' → 리모컨에도 그 당첨자가 멈춤, 단추는 이어서로");
    await obs.ev(`document.querySelector('#cpObsControls [data-obs-ctl^="wait:resume:"]').click(); 1`);
    ok(await ext.until(`![...document.querySelectorAll('#crWinners .cr-winner-wait')].some((w) => /멈춤/.test(w.textContent))`), "OBS 조작 줄 '타이머 이어서'");
    // OBS 당첨 카드의 남은 시간을 누르면 타이머 멈추기, 다시 누르면 이어서(카드는 닫히지 않는다, 말풍선 없음).
    const cardWait = `document.querySelector('.cr-obs-pop .cr-obs-wait.is-toggle')`;
    ok(await obs.until(`(() => { const w = ${cardWait}; return !!w && getComputedStyle(w).cursor === 'pointer' && /^wait:pause:/.test(w.dataset.obsCtl) && !w.dataset.help; })()`), "OBS 당첨 카드의 남은 시간: 손가락 모양, 누르면 멈추기");
    const cardsBeforeWait = await obs.ev(`document.querySelectorAll('.cr-obs-pop .cr-obs-winner').length`);
    await obs.ev(`${cardWait}.click(); 1`);
    ok(await obs.until(`/멈춤/.test(${cardWait}?.textContent || '') && /^wait:resume:/.test(${cardWait}.dataset.obsCtl)`) && (await ext.until(`[...document.querySelectorAll('#crWinners .cr-winner-wait')].filter((w) => /멈춤/.test(w.textContent)).length === 1`)) && (await obs.ev(`document.querySelectorAll('.cr-obs-pop .cr-obs-winner').length === ${cardsBeforeWait}`)), "카드 남은 시간을 누르면 멈춤(리모컨도), 카드는 그대로");
    await obs.ev(`[...document.querySelectorAll('.cr-obs-pop .cr-obs-wait.is-toggle')].find((w) => /멈춤/.test(w.textContent)).click(); 1`);
    ok(await ext.until(`![...document.querySelectorAll('#crWinners .cr-winner-wait')].some((w) => /멈춤/.test(w.textContent))`), "멈춘 남은 시간을 다시 누르면 이어서");
    // 기다리는 사람이 3명보다 많으면 사람 고르는 메뉴(기본은 먼저 끝나는 사람) + 남은 시간 + 글자 단추 셋으로 접는다.
    // (OBS 창 상태에 기다리는 가짜 당첨자를 잠깐 더해 본다 — 조작 줄만 다시 그리고, 누르는 것은 고르기까지만.)
    await obs.ev(`(() => { const s = window.__cheeseChatPollPage.state; window.__realRaffle = s.raffle; const now = Date.now(); s.raffle = { ...s.raffle, winners: [...s.raffle.winners, ...[1, 2, 3, 4].map((i) => ({ name: '가짜대기' + i, at: now + i, waitFrom: now + i, chats: [], card: false }))] }; s.obsMenuOpen = 'x'; document.getElementById('cpObsControls').click(); return 1; })()`);
    const pickLook = `(() => { const g = document.querySelector('#cpObsControls .is-wait.is-pick'); if (!g) return 'none'; const menu = g.querySelector('[data-obs-menu="waitPick"]'); return [!!menu, /기다리는 당첨자 [4-9]명/.test(menu?.getAttribute('aria-label') || ''), !g.querySelector('.cp-obs-ctl-wait b'), /채팅 기다리는 중/.test(g.querySelector('.cp-obs-ctl-wait-time')?.textContent || ''), /외 [3-9]명 기다리는 중/.test(g.textContent), [...g.querySelectorAll('.cp-obs-ctl[data-obs-ctl]')].map((b) => b.textContent).join() === '타이머 멈추기,당첨 확정,다시 뽑기,당첨 취소', !g.querySelector('.cp-obs-ctl-wait-row')].join(); })()`;
    ok(await obs.until(`${pickLook} === 'true,true,true,true,true,true,true'`), `기다리는 사람이 많으면 고르는 메뉴 + 단추 셋(${await obs.ev(pickLook)})`);
    await obs.ev(`document.querySelector('[data-obs-menu="waitPick"]').click(); 1`);
    ok(await obs.until(`[...document.querySelectorAll('#cpObsControls .cp-obs-ctl-list [role="option"]')].some((o) => o.textContent === '가짜대기3')`), "메뉴를 펼치면 기다리는 사람 목록");
    const pickListBox = `(() => { const r = document.querySelector('#cpObsControls .cp-obs-ctl-list').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.top), innerWidth].join(); })()`;
    ok(await obs.ev(`(() => { const r = document.querySelector('#cpObsControls .cp-obs-ctl-list').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0; })()`), `펼친 사람 목록이 창 밖으로 나가지 않는다(${await obs.ev(pickListBox)})`);
    await obs.ev(`[...document.querySelectorAll('#cpObsControls .cp-obs-ctl-list [role="option"]')].find((o) => o.textContent === '가짜대기3').click(); 1`);
    const fake3Index = await obs.ev(`window.__cheeseChatPollPage.state.raffle.winners.findIndex((w) => w.name === '가짜대기3')`);
    ok(await obs.until(`(() => { const g = document.querySelector('#cpObsControls .is-wait.is-pick'); return /가짜대기3/.test(g.querySelector('[data-obs-menu="waitPick"]').textContent) && g.querySelector('[data-obs-ctl^="wait:clear:"]').dataset.obsCtl === 'wait:clear:${fake3Index}' && g.querySelector('[data-obs-ctl^="removeWinner:"]').dataset.obsCtl === 'removeWinner:${fake3Index}' && g.querySelector('[data-obs-ctl^="redrawWait:"]').dataset.obsCtl === 'redrawWait:${fake3Index}'; })()`), "고른 사람을 단추가 조작한다");
    await obs.ev(`(() => { const s = window.__cheeseChatPollPage.state; s.raffle = window.__realRaffle; s.obsWaitPick = ''; s.obsMenuOpen = 'x'; document.getElementById('cpObsControls').click(); return 1; })()`);
    ok(await obs.until(`!!document.querySelector('#cpObsControls .is-wait.is-rows')`), "다시 3명 이하가 되면 한 사람씩 한 줄로 돌아온다");
    const waitCount = await ext.ev(`document.querySelectorAll('#crWinners .cr-winner-wait').length`);
    await ext.ev(`document.querySelector('#crWinners [data-wait-action="clear"]').click(); 1`);
    ok(await ext.until(`document.querySelectorAll('#crWinners .cr-winner-wait').length === ${waitCount} - 1`), "당첨 확정: 그 당첨자는 기다리지 않는다");
    // 다시 뽑기(OBS 조작 줄 기다리는 줄): '채팅 없으면 다시 뽑기'를 켠 추첨이면 그 자리를 바로 다시 뽑아 인원을 지킨다(뽑을 사람이 없으면 취소만).
    // 당첨 취소: 취소만 한다(인원이 한 명 준다).
    // 대상이 모자라지 않게 잠깐 '이미 뽑힌 사람 제외'를 끈다(취소한 사람은 그래도 다시 뽑히지 않는다).
    const cancelDrawnOn = await ext.ev(`window.__cheeseChatPollPage.state.raffle.filters.excludeDrawn !== false`);
    if (cancelDrawnOn) {
      await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-filter="excludeDrawn"]').click(); 1`);
      await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.excludeDrawn === false`);
    }
    const winnersBefore = await ext.ev(`document.querySelectorAll('#crWinners .cr-winner').length`);
    const seqBefore = await ext.ev(`window.__cheeseChatPollPage.state.raffle.drawSeq`);
    const canRefill = await ext.ev(`window.__cheeseChatPollPage.state.raffle.eligible > 0`);
    const hasRedrawRow = await obs.until(`!!document.querySelector('#cpObsControls .is-wait [data-obs-ctl^="redrawWait:"]')`);
    await obs.ev(`document.querySelector('#cpObsControls .is-wait [data-obs-ctl^="redrawWait:"]').click(); 1`);
    ok(hasRedrawRow && canRefill && await ext.until(`window.__cheeseChatPollPage.state.raffle.winners.length === ${winnersBefore} && window.__cheeseChatPollPage.state.raffle.drawSeq === ${seqBefore} + 1`, 6000), `OBS 조작 줄 '다시 뽑기': 그 자리를 바로 한 명 다시 뽑는다(인원 ${winnersBefore} 유지)`);
    const remoteRemove = await ext.until(`!!document.querySelector('#crWinners [data-remove-winner]')`);
    const seqBeforeCancel = await ext.ev(`window.__cheeseChatPollPage.state.raffle.drawSeq`);
    ok(remoteRemove && /당첨만 취소/.test(await ext.ev(`document.querySelector('#crWinners [data-remove-winner]').dataset.help`)), "리모컨 '당첨 취소' 말풍선: 당첨만 취소(다시 뽑지 않음)");
    await ext.ev(`document.querySelector('#crWinners [data-remove-winner]').click(); 1`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.winners.length === ${winnersBefore} - 1`, 6000) && (await ext.ev(`window.__cheeseChatPollPage.state.raffle.drawSeq === ${seqBeforeCancel}`)), "당첨 취소: 다시 뽑지 않고 취소만 한다(인원이 한 명 준다)");
    if (cancelDrawnOn) {
      await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-filter="excludeDrawn"]').click(); 1`);
      await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.excludeDrawn === true`);
    }
    // '직접': 투표 시간 '직접'과 같은 분·초 조절판이 나오고, 바꾸면 이 추첨에 바로 적용한다.
    await ext.ev(`document.querySelector('[data-auto-redraw-group="result"] [data-auto-redraw="custom"]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-auto-redraw-group="result"] [data-auto-redraw="custom"]').getAttribute('aria-pressed') === 'true' && !document.querySelector('[data-redraw-clock="result"]').hidden && document.querySelector('[data-redraw-clock="result"]').classList.contains('cp-clock') && document.querySelector('[data-redraw-clock="result"] [data-clock-part="60"]').textContent === '0' && document.querySelector('[data-redraw-clock="result"] [data-clock-part="1"]').textContent === '45' && window.__cheeseChatPollPage.state.raffle.autoRedrawSec === 45 && [...document.querySelectorAll('#crWinners .cr-winner-wait')].every((w) => w.dataset.waitSec === '45')`), "다시 뽑기 '직접': 투표 시간과 같은 분·초 조절판(기본 45초), 바로 적용(남은 시간도 45초 기준)");
    await ext.ev(`(() => { const b = document.querySelector('[data-redraw-clock="result"] [data-clock-unit="5"] [data-clock-step="1"]'); b.focus(); b.click(); return 1; })()`);
    ok(await ext.until(`(async () => window.__cheeseChatPollPage.state.raffle.autoRedrawSec === 50 && document.querySelector('[data-redraw-clock="result"] [data-clock-part="1"]').textContent === '50' && (await chrome.storage.session.get('cheeseChatRaffleDraft')).cheeseChatRaffleDraft?.autoRedrawCustom === 50)()`), "'직접' 초 ▲ 는 5초씩(50초, 만들던 입력에도 기억)");
    await ext.ev(`document.querySelector('[data-redraw-clock="result"] [data-clock-part="60"]').click(); 1`);
    await ext.ev(`(() => { const i = document.querySelector('[data-redraw-clock="result"] .cp-clock-input'); i.value = '99'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 1; })()`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.autoRedrawSec === 600 && document.querySelector('[data-redraw-clock="result"] [data-clock-part="60"]').textContent === '10' && document.querySelector('[data-redraw-clock="result"] [data-clock-step="1"]').disabled`), "'직접' 시간은 10분까지(분을 바로 적어도)");
    ok(await ext.ev(`!document.querySelector('.cp-clock [title]') && !document.querySelector('[data-clock-part][data-help]') && document.querySelectorAll('.cp-clock .cp-clock-guide').length === 3`), "조절판 숫자에는 말풍선 대신 옆에 안내 글(눌러서 바로 적기·휠)");
    await ext.ev(`document.querySelector('[data-auto-redraw-group="result"] [data-auto-redraw="0"]').click(); 1`);
    ok(await ext.until(`!/채팅 기다리는 중/.test(document.getElementById('crWinners').textContent) && document.querySelector('[data-redraw-clock="result"]').hidden`), "끄면 남은 시간 표시도 없다(직접 조절판도 숨김)");
    // 한 명씩 확인하며 뽑기: '채팅 없으면 다시 뽑기'가 꺼져 있으면 잠기고 안내가 보인다.
    ok(await ext.ev(`[...document.querySelectorAll('[data-raffle-seq-group="result"] [data-raffle-seq]')].filter((b) => b.dataset.raffleSeq !== 'off').every((b) => b.disabled) && !document.querySelector('[data-seq-note="result"]').hidden`), "한 명씩 뽑기: 다시 뽑기를 끄면 잠기고 안내");
    await ext.ev(`document.querySelector('[data-auto-redraw-group="result"] [data-auto-redraw="30"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.raffle.autoRedrawSec === 30`);
    await ext.ev(`document.querySelector('[data-raffle-seq-group="result"] [data-raffle-seq="manual"]').click(); 1`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.seq.mode === 'manual' && document.querySelector('[data-raffle-seq-group="result"] [data-raffle-seq="manual"]').getAttribute('aria-pressed') === 'true'`), "한 명씩 뽑기 '직접 누르기'를 이 추첨에 바로 적용");
    // 대상이 모자라지 않게 잠깐 '이미 뽑힌 사람 제외'를 끈다(끝나면 되돌린다).
    const drawnOn = await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-filter="excludeDrawn"]').getAttribute('aria-pressed') === 'true'`);
    if (drawnOn) {
      await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-filter="excludeDrawn"]').click(); 1`);
      await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.excludeDrawn === false`);
    }
    const seqEligible = await ext.ev(`window.__cheeseChatPollPage.state.raffle.eligible`);
    if (seqEligible >= 2) {
      const before = await ext.ev(`window.__cheeseChatPollPage.state.raffle.winners.length`);
      await ext.ev(`(() => { const i = document.getElementById('crDrawCount'); i.value = '2'; i.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
      ok(await ext.until(`/\(한 명씩\)/.test(document.getElementById('crDraw').textContent)`), "두 명 이상이면 뽑기 단추에 '(한 명씩)'");
      await ext.ev(`document.getElementById('crDraw').click(); 1`);
      ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.winners.length === ${before} + 1 && !document.getElementById('crSeqStatus').hidden && /남은 1명/.test(document.getElementById('crSeqText').textContent) && /기다리는 중/.test(document.getElementById('crSeqText').textContent)`), "두 명을 뽑으면 한 명만 뽑고 '남은 1명 · 채팅을 기다리는 중'");
      // OBS 머리: [당첨 N명] 바로 오른쪽에 [남은 뽑기 N명](당첨보다 옅고 일반 칩보다 진한 노란 테두리).
      const leftChip = await obs.until(`(() => { const chips = [...document.querySelectorAll('.cp-obs-how .cr-obs-chip')]; const won = chips.findIndex((c) => c.classList.contains('is-won')); const left = chips[won + 1]; if (won < 0 || !left || left.textContent !== '남은 뽑기 1명' || !left.classList.contains('is-left')) return false; const cs = getComputedStyle(left); return cs.borderTopColor === 'rgba(252, 196, 25, 0.55)' && cs.color === 'rgb(255, 236, 153)' && cs.fontWeight === '800'; })()`);
      ok(leftChip, `OBS 머리 '남은 뽑기 N명' 칩은 '당첨 N명' 바로 오른쪽, 옅은 노란 테두리(${await obs.ev(`[...document.querySelectorAll('.cp-obs-how .cr-obs-chip')].map((c) => c.className + ':' + c.textContent + ':' + getComputedStyle(c).borderTopColor).join(' | ')`)})`);
      // OBS 조작 줄: [한 명씩] 상자에 남은 수·다음 한 명 뽑기(직접 누르기)·남은 뽑기 그만.
      ok(await obs.until(`(() => { const g = document.querySelector('#cpObsControls .cp-obs-ctl-group.is-seq'); if (!g) return false; const next = g.querySelector('[data-obs-ctl="seqNext"]'); return g.querySelector('.cp-obs-ctl-name').textContent === '한 명씩' && g.querySelector('.cp-obs-ctl-label').textContent === '남은 1명' && [...g.querySelectorAll('[data-obs-ctl]')].map((b) => b.textContent).join() === '다음 한 명 뽑기,남은 뽑기 그만' && next.classList.contains('is-next') && !next.classList.contains('is-ready') && getComputedStyle(next).borderTopColor === 'rgb(56, 217, 122)'; })()`), "OBS 조작 줄 '직접 누르기': [한 명씩] 남은 1명 · 다음 한 명 뽑기(초록 테두리) · 남은 뽑기 그만");
      await ext.ev(`(() => { const b = [...document.querySelectorAll('#crWinners [data-wait-action="clear"]')].at(-1); b.click(); return 1; })()`);
      ok(await ext.until(`/확정/.test(document.getElementById('crSeqText').textContent) && document.getElementById('crSeqNext').classList.contains('is-primary')`), "확정되면 '다음 한 명 뽑기'를 누르라고 알린다");
      ok(await obs.until(`(() => { const b = document.querySelector('#cpObsControls [data-obs-ctl="seqNext"]'); return !!b && b.classList.contains('is-ready') && getComputedStyle(b).backgroundColor === 'rgb(0, 168, 79)' && getComputedStyle(b).animationName === 'cp-obs-ctl-ready'; })()`), "확정되면 OBS 조작 줄 '다음 한 명 뽑기'도 채운 단추·빛 번짐");
      await obs.ev(`document.querySelector('#cpObsControls [data-obs-ctl="seqNext"]').click(); 1`);
      ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.winners.length === ${before} + 2 && document.getElementById('crSeqStatus').hidden`) && (await obs.until(`!document.querySelector('#cpObsControls .is-seq') && !document.querySelector('.cp-obs-how .cr-obs-chip.is-left')`)), "OBS 조작 줄 '다음 한 명 뽑기'로 남은 한 명을 뽑는다(다 뽑으면 [한 명씩] 상자·남은 뽑기 칩이 사라짐)");
      // 리모컨 '다음 한 명 뽑기'와 OBS '남은 뽑기 그만'
      await ext.ev(`document.getElementById('crDraw').click(); 1`);
      ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.winners.length === ${before} + 3 && !document.getElementById('crSeqStatus').hidden`), "한 번 더 두 명 뽑기(한 명씩)");
      await ext.ev(`document.getElementById('crSeqNext').click(); 1`);
      ok(await ext.until(`window.__cheeseChatPollPage.state.raffle.winners.length === ${before} + 4 && document.getElementById('crSeqStatus').hidden`), "리모컨 '다음 한 명 뽑기'로도 다음 한 명");
      await ext.ev(`document.getElementById('crDraw').click(); 1`);
      await ext.until(`window.__cheeseChatPollPage.state.raffle.winners.length === ${before} + 5 && !document.getElementById('crSeqStatus').hidden`);
      await obs.until(`!!document.querySelector('#cpObsControls [data-obs-ctl="seqCancel"]')`);
      await obs.ev(`document.querySelector('#cpObsControls [data-obs-ctl="seqCancel"]').click(); 1`);
      ok(await ext.until(`document.getElementById('crSeqStatus').hidden && window.__cheeseChatPollPage.state.raffle.winners.length === ${before} + 5`) && (await obs.until(`!document.querySelector('#cpObsControls .is-seq')`)), "OBS 조작 줄 '남은 뽑기 그만': 더 뽑지 않고 한 명씩 상자가 사라진다");
    } else ok(false, `한 명씩 뽑기 시험에 추첨 대상이 모자라다(${seqEligible}명)`);
    if (drawnOn) {
      await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-filter="excludeDrawn"]').click(); 1`);
      await ext.until(`window.__cheeseChatPollPage.state.raffle.filters.excludeDrawn === true`);
    }
    await ext.ev(`document.querySelector('[data-raffle-seq-group="result"] [data-raffle-seq="off"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.raffle.seq.mode === 'off'`);
    await ext.ev(`document.querySelector('[data-auto-redraw-group="result"] [data-auto-redraw="0"]').click(); 1`);
    await ext.until(`window.__cheeseChatPollPage.state.raffle.autoRedrawSec === 0`);
    // 연출 중에 또 뽑으면(다시 뽑기를 연달아) 앞 슬롯을 끊지 않고, 끝난 뒤 차례로 돌린다.
    await ext.ev(`document.getElementById('crNew').click(); 1`);
    await ext.until(`!document.getElementById('crForm').hidden`);
    await ext.ev(`(() => { const t = document.getElementById('crTitle'); t.value = '가짜 셋째 추첨'; t.dispatchEvent(new Event('input', { bubbles: true })); const i = document.getElementById('crCount'); i.value = '1'; i.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('[data-raffle-duration="60"]').click(); document.getElementById('crStart').click(); return 1; })()`);
    await ext.until(`document.getElementById('crResultTitle').textContent === '가짜 셋째 추첨'`);
    const raffleTone = await ext.ev(`(() => { const t = document.getElementById('crTime'); return { tone: t.dataset.tone, color: getComputedStyle(t).color, muted: getComputedStyle(document.getElementById('crTotal')).color }; })()`);
    ok(raffleTone.tone === "ok" && /rgb\((12, 164, 77|56, 217, 122)\)/.test(raffleTone.color), `추첨 조작 창 타이머도 구간 색(초록·주황·빨강): ${JSON.stringify(raffleTone)}`);
    ok(await ext.ev(`document.querySelectorAll('#crTotal strong').length === 2 && parseFloat(getComputedStyle(document.getElementById('crTotal')).fontSize) >= 13`), "참여·추첨 대상 요약은 조금 크게, 수는 굵게");
    await sock([msg("q1", "!참여", "가짜큐하나"), msg("q2", "!참여", "가짜큐둘"), msg("q3", "!참여", "가짜큐셋"), msg("q4", "!참여", "가짜큐넷")]);
    await ext.until(`/참여 4명/.test(document.getElementById('crTotal').textContent)`);
    // 조작 줄 뽑을 인원은 이 추첨을 만들 때 정한 인원(2명)에서 시작한다(⚠ 예전에는 늘 1명). 휠로 늘리고 줄인다.
    const wanted = await ext.ev(`window.__cheeseChatPollPage.state.raffle.winnersWanted`);
    ok(await obs.until(`document.querySelector('#cpObsControls .cp-obs-ctl-count b')?.textContent === '${wanted}명'`), `OBS 조작 줄 뽑을 인원은 추첨에서 정한 인원부터(${wanted}명)`);
    await obs.ev(`document.querySelector('#cpObsControls .cp-obs-ctl-count').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })); 1`);
    ok(await obs.until(`document.querySelector('#cpObsControls .cp-obs-ctl-count b').textContent === '${wanted + 1}명'`), "OBS 조작 줄 뽑기 인원도 휠로");
    await obs.ev(`document.querySelector('[data-obs-ctl="count-1"]').click(); 1`);
    await obs.until(`document.querySelector('#cpObsControls .cp-obs-ctl-count b').textContent === '${wanted}명'`);
    // 구독자만: OBS 에 '구독자만 · 추첨 대상 N명'(모집 중에도).
    const drawBefore = await ext.ev(`document.getElementById('crDrawCount').value`);
    await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-filter="subscribersOnly"]').click(); 1`);
    // 뽑을 인원은 고른 그대로(예전에는 대상 구독자 전원으로 맞추고 빨간 테두리). OBS 조작 줄도 같다.
    await wait(400);
    ok(await ext.ev(`(() => { const i = document.getElementById('crDrawCount'); return !document.querySelector('.is-sub-all') && i.value === ${JSON.stringify(drawBefore)}; })()`), `구독자만이어도 뽑을 인원은 고른 그대로(${await ext.ev(`document.getElementById('crDrawCount').value`)})`);
    ok(await obs.ev(`!document.querySelector('#cpObsControls .cp-obs-ctl-count.is-sub-all')`), "OBS 조작 줄 뽑을 인원도 빨간 테두리 없이 고른 그대로");
    ok(await obs.until(`(() => { const chips = [...document.querySelectorAll('.cp-obs-how .cr-obs-chip')].map((c) => c.textContent); return document.querySelector('.cp-obs-how .cr-obs-entry').textContent === '채팅에 !참여 치면 참여' && chips[0] === '구독자만' && chips.includes('추첨 대상 0명'); })()`), "구독자만이면 OBS 에 [구독자만] [추첨 대상 N명] 칩");
    // 개월 조건을 고르면 OBS 조건 칩도 '구독 N개월 이상'. 소켓 채팅의 누적 구독 개월(accumulativeMonth)을 넘긴다.
    await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-sub-mode="min"]').click(); 1`);
    ok(await obs.until(`[...document.querySelectorAll('.cp-obs-how .cr-obs-chip')].some((c) => /^구독 \\d+개월 이상$/.test(c.textContent))`), "개월 조건이면 OBS 칩에 '구독 N개월 이상'");
    await live.ev(`(() => { window.__subItems = []; window.addEventListener('message', (e) => { if (e.data?.source === 'cheese-chat-poll-main' && e.data.type === 'chats') window.__subItems.push(...e.data.items); }); return 1; })()`);
    await sock([{ uid: "sm1", msg: "가짜 잡담", msgTypeCode: 1, msgTime: Date.now(), profile: JSON.stringify({ nickname: "가짜오래구독", userRoleCode: "common_user", streamingProperty: { subscription: { accumulativeMonth: 30, tier: 1, tierName: "가짜티어", badge: { imageUrl: "https://nng-phinf.pstatic.net/glive/subscription/badge/fake/1/2.png" } } } }) }]);
    ok(await live.until(`window.__subItems.some((i) => i.uid === 'sm1' && i.subscribed === true && i.subMonths === 30)`), "소켓 채팅의 누적 구독 개월을 읽어 넘긴다");
    await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-sub-mode="any"]').click(); 1`);
    await ext.ev(`document.querySelector('[data-raffle-filters="result"] [data-filter="subscribersOnly"]').click(); 1`);
    await obs.until(`!/구독자만/.test(document.querySelector('.cp-obs-how').textContent)`);
    ok(await ext.until(`document.getElementById('crDrawCount').value === ${JSON.stringify(drawBefore)}`), `구독자만을 꺼도 뽑을 인원(${drawBefore}) 그대로`);
    // OBS 크기를 줄인 채로 뽑아도 슬롯은 실제 당첨자에서 멈춘다(⚠ 예전에는 zoom 때문에 다른 칸에서 멈췄다).
    await pickObsScale(ext, 50);
    await obs.until(`document.getElementById('cpObs').style.zoom === '0.5'`);
    // 연출은 '한 명씩 슬롯'(바로 발표면 한 명·다시 뽑기도 슬롯 없이 뜬다)
    await ext.ev(`chrome.storage.local.set({ cheeseChatRaffleReveal: 'slot' }).then(() => 1)`);
    await obs.until(`window.__cheeseChatPollPage.state.raffleReveal === 'slot'`);
    await ext.ev(`(() => { const i = document.getElementById('crDrawCount'); i.value = '1'; i.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('crDraw').click(); return 1; })()`);
    await ext.until(`document.querySelectorAll('#crWinners .cr-winner').length === 1`);
    await wait(800);
    await ext.ev(`document.querySelector('[data-redraw="0"]').click(); 1`);
    const targets = [];
    for (let i = 0; i < 60; i += 1) {
      const t = await obs.ev(`(() => { const w = document.querySelector('.cr-slot.is-stopped .cr-slot-item.is-target'); return w ? w.textContent : ''; })()`);
      if (t && targets[targets.length - 1] !== t) targets.push(t);
      if (targets.length >= 2) break;
      await wait(250);
    }
    const finalName = await ext.ev(`window.__cheeseChatPollPage.state.raffle.winners[0].name`);
    ok(targets.length === 2 && targets[1] === finalName, `연달아 뽑으면 첫 슬롯이 멈춘 뒤 두 번째 슬롯이 돈다(${JSON.stringify(targets)} → ${finalName})`);
    ok(await obs.until(`!!document.querySelector('.cr-obs-pop .cr-obs-winner')`, 4000), "두 번째 연출이 끝나면 당첨자 카드");
    await pickObsScale(ext, 100);
    // OBS 카드 채팅: 모두 넣고 카드 안에서 일정 높이까지만 보인 뒤 스크롤(최근 채팅이 아래). 카드를 눌러도 크게 보지 않는다.
    const manyChats = [];
    for (let i = 1; i <= 9; i += 1) for (const [uid, nick] of [["q1", "가짜큐하나"], ["q2", "가짜큐둘"], ["q3", "가짜큐셋"], ["q4", "가짜큐넷"]]) manyChats.push(msg(uid, `가짜 말 ${i}번`, nick));
    await sock(manyChats);
    await obs.until(`/가짜 말 9번/.test(document.querySelector('.cr-obs-pop')?.textContent || '')`);
    await wait(300);
    const chatBox = await obs.ev(`(() => { const box = document.querySelector('.cr-obs-pop .cr-obs-chats'); const cs = getComputedStyle(box); const c = box.closest('.cr-obs-winner').getBoundingClientRect(); const p = box.querySelector('p'); return { n: box.childElementCount, overflow: cs.overflowY, h: Math.round(box.clientHeight), sh: box.scrollHeight, bottom: Math.abs(box.scrollTop + box.clientHeight - box.scrollHeight) <= 2, sb: getComputedStyle(box, '::-webkit-scrollbar').width, w: Math.round(c.width), cx: Math.round(c.left + c.width / 2 - innerWidth / 2), ww: innerWidth, pw: Math.round(p.getBoundingClientRect().width), cw: Math.round(box.getBoundingClientRect().width), gap: cs.rowGap, single: document.querySelectorAll('.cr-obs-pop .cr-obs-winner').length === 1 }; })()`);
    ok(chatBox.n >= 9 && chatBox.overflow === "auto" && chatBox.sh > chatBox.h && chatBox.h <= 320 && chatBox.bottom && chatBox.sb === "10px", `OBS 당첨자 카드 채팅은 모두, 일정 높이까지만 보이고 스크롤(맨 아래 = 최근, 스크롤바 10px): ${JSON.stringify(chatBox)}`);
    ok(chatBox.pw < chatBox.cw && chatBox.gap === "7px" && (!chatBox.single || (chatBox.w <= 720 && chatBox.w < chatBox.ww - 40 && Math.abs(chatBox.cx) <= 2)), `채팅은 글 길이만큼(말풍선), 한 장이면 알맞은 폭으로 가운데: ${JSON.stringify(chatBox)}`);
    await obs.ev(`document.querySelector('.cr-obs-pop .cr-obs-winner').click(); 1`);
    await wait(300);
    ok(await obs.ev(`!document.querySelector('.is-focus') && !!document.querySelector('.cr-obs-pop .cr-obs-winner')`) && (await ext.ev(`document.querySelector('[data-winner-card="0"]').textContent === 'OBS 카드 닫기'`)), "OBS 카드를 눌러도 크게 보지 않고 그대로(닫지 않음)");
    await obs.ev(`document.querySelector('.cr-obs-pop .cr-obs-winner[data-index="0"] [data-close-card]').click(); 1`);
    ok(await ext.until(`document.querySelector('[data-winner-card="0"]').textContent === 'OBS 카드 띄우기'`), "카드의 닫기 단추를 누르면 닫힌다");
    ok(/\[data-cheese-raffle-winner\] \{[^}]*\}/.test(read("src/chatPoll.css")) && !/\[data-cheese-raffle-winner\] \{[^}]*box-shadow/.test(read("src/chatPoll.css")), "당첨자 채팅 줄 표시에는 왼쪽 막대(box-shadow)가 없다");
    await ext.ev(`document.querySelector('[data-raffle-reveal="slot"]').click(); 1`);

    // 이전 추첨 당첨자 기억 지우기: 한 번 누르면 묻고, 한 번 더 누르면 지운다.
    ok(await ext.until(`(() => { const b = document.querySelector('#crResult [data-prev-clear]'); return !!b && !b.hidden && /이전 추첨 당첨자 기억 지우기 \\(\\d+명\\)/.test(b.textContent); })()`), "기억해 둔 이전 추첨 당첨자가 있으면 '기억 지우기(N명)'");
    await ext.ev(`document.querySelector('#crResult [data-prev-clear]').click(); 1`);
    ok(await ext.until(`document.querySelector('#crResult [data-prev-clear]').textContent === '한 번 더 누르면 지웁니다'`), "한 번 누르면 '한 번 더 누르면 지웁니다'");
    await ext.ev(`document.querySelector('#crResult [data-prev-clear]').click(); 1`);
    ok(await ext.until(`window.__cheeseChatPollPage.state.previousCount === 0 && document.querySelector('#crResult [data-prev-clear]').hidden && !window.__cheeseChatPollPage.state.raffle.excluded.previous`), "한 번 더 누르면 이전 추첨 당첨자 기억을 지운다(추첨 대상에 다시 들어온다)");
    // 투표 탭으로 돌아가면 OBS 도 투표를 보인다.
    await ext.ev(`document.querySelector('[data-kind-tab="poll"]').click(); 1`);
    ok(await obs.until(`document.body.dataset.obsKind === 'poll'`), "투표 탭으로 돌아가면 (종류를 정하지 않은) OBS 창도 투표로");
    ok(await ext.ev(`[...document.querySelectorAll('[data-kind-only="poll"]')].every((f) => !f.hidden) && [...document.querySelectorAll('[data-kind-only="raffle"]')].every((f) => f.hidden)`), "투표 탭에서는 투표 설정을 보이고 추첨 쪽 설정을 숨긴다");
    await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'raffleClear' }).then(() => 1)`);
    ok(await live.until(`!document.querySelector('[data-cheese-raffle-winner]')`, 3000), "추첨을 닫으면 채팅 줄 표시도 걷는다");
    await live.ev(`document.querySelectorAll('[data-fake-uid]').forEach((n) => n.remove()); 1`);

    // 조작 창을 닫으면(투표가 끝났거나 없을 때) 채팅창 위 직접 그린 팝업으로 OBS 창을 함께 닫을지 묻는다.
    // (채팅창 위 진행 카드는 없앴다: OBS 창이 없으면 묻지 않는다.)
    const controlUrl = `chrome-extension://${extId}/chatPoll.html?tab=${tabId}`;
    const obsTabs = () => ext.ev(`chrome.tabs.query({}).then((tabs) => tabs.filter((t) => (t.url || '').includes('chatPoll.html?tab=${tabId}&view=obs')).length)`);
    const closeControl = async () => {
      await call("Page.navigate", { url: "about:blank" }, ext.s);
      await wait(1500);
    };
    const openControl = async () => {
      await call("Page.navigate", { url: controlUrl }, ext.s);
      await ext.until("!!window.__cheeseChatPollPage");
      await wait(600);
    };
    // 치지직 탭 상태는 연결되지 않은 리모컨(tab=0) 창에서 묻는다(조작 창을 닫은 동안에도).
    const probe = await attach();
    await call("Page.navigate", { url: `chrome-extension://${extId}/chatPoll.html?tab=0` }, probe.s);
    await probe.until("!!window.__cheeseChatPollPage");
    const tabGet = (expr) => probe.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => ${expr})`);
    const tabUntil = (expr, ms) => probe.until(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:get' }).then((r) => ${expr})`, ms);
    const openObsWin = async (kind) => {
      await probe.ev(`chrome.windows.create({ url: chrome.runtime.getURL('chatPoll.html?tab=${tabId}&view=obs&kind=${kind}'), type: 'popup', width: 600, height: 380 }).then(() => 1)`);
      await probe.until(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').endsWith('chatPoll.html?tab=${tabId}&view=obs&kind=${kind}')))`);
    };
    const prompt = `document.querySelector('.cheese-chat-poll-prompt:not([data-obs-hidden-prompt])')`;
    ok((await obsTabs()) > 0 && (await tabGet(`!!r.snapshot`)), "닫기 전: OBS 창과 끝난 투표가 있다");
    await closeControl();
    ok(await live.until(`!!${prompt} && /OBS 결과 창을 함께 닫을까요/.test(${prompt}.textContent)`, 4000), "끝난 투표에서 조작 창을 닫으면 채팅창 위에 묻는 팝업(OBS 결과 창)");
    ok(await live.ev(`['모두 닫기', '그대로 두기', '다음부터 바로 닫기'].every((t) => [...document.querySelectorAll('.cheese-chat-poll-prompt:not([data-obs-hidden-prompt]) button')].some((b) => b.textContent === t))`), "팝업 버튼: 모두 닫기 · 그대로 두기 · 다음부터 바로 닫기");
    // 대화 OBS 창 닫기 카드와 같은 모양: 주황 테두리·아이콘, '모두 닫기'는 붉은색, 단추 셋은 한 줄
    const pollPromptLook = await live.ev(`(() => { const p = document.querySelector('.cheese-chat-poll-prompt:not([data-obs-hidden-prompt])'); const bs = [...p.querySelectorAll('button')]; const tops = bs.map((b) => Math.round(b.getBoundingClientRect().top)); const pr = p.getBoundingClientRect(); return { border: getComputedStyle(p).borderTopColor, icon: !!p.querySelector('strong svg'), allBg: getComputedStyle(p.querySelector('[data-close-choice="all"]')).backgroundColor, oneRow: new Set(tops).size === 1, inside: bs.every((b) => b.getBoundingClientRect().right <= pr.right - 2), w: Math.round(pr.width) }; })()`);
    ok(pollPromptLook.border === 'rgb(255, 146, 43)' && pollPromptLook.icon && pollPromptLook.allBg === 'rgb(224, 49, 49)' && pollPromptLook.oneRow && pollPromptLook.inside, `투표·추첨 닫기 카드: 대화 카드와 같은 모양, 붉은 '모두 닫기', 단추 한 줄(${JSON.stringify(pollPromptLook)})`);
    await live.ev(`document.querySelector('[data-close-choice="all"]').click(); 1`);
    ok(await live.until(`!${prompt}`, 3000) && (await tabUntil(`!r.snapshot`, 3000)), "모두 닫기: 끝난 투표를 정리한다");
    await openControl();
    ok(await ext.until(`chrome.tabs.query({}).then((tabs) => !tabs.some((t) => (t.url || '').includes('chatPoll.html?tab=${tabId}&view=obs')))`, 3000), "모두 닫기: OBS 결과 창도 닫는다");
    // 진행 중이면 닫아도 그대로
    await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'start', def: { title: '가짜 진행', options: [{ label: '가' }, { label: '나' }] } }).then(() => 1)`);
    await tabUntil(`!!r.snapshot`);
    await openObsWin("poll");
    await closeControl();
    // 진행 중이면 대화 OBS 창처럼 채팅창 위에서 마감할지 묻는다([마감하기]·[계속하기], '다음부터 바로'는 없다).
    const runPrompt = `document.querySelector('.cheese-chat-poll-prompt[data-running-prompt]')`;
    ok(await live.until(`!!${runPrompt} && /투표가 아직 진행 중입니다/.test(${runPrompt}.textContent) && [...${runPrompt}.querySelectorAll('button')].map((b) => b.textContent).join() === '마감하기,계속하기'`, 4000), "진행 중인 투표에서 리모컨을 닫으면 채팅창 위에서 마감할지 묻는다");
    await live.ev(`${runPrompt}.querySelector('[data-running-choice="keep"]').click(); 1`);
    await wait(600);
    ok(await live.ev(`!${prompt}`) && (await tabGet(`!!r.snapshot && r.snapshot.status !== 'ended'`)), "계속하기: 투표는 그대로 이어지고 더 묻지 않는다");
    // 마감하기: 투표를 마감하고, 그다음 평소처럼 OBS 결과 창을 닫을지 묻는다.
    await openControl();
    await closeControl();
    await live.until(`!!${runPrompt}`, 4000);
    await live.ev(`${runPrompt}.querySelector('[data-running-choice="poll"]').click(); 1`);
    ok(await tabUntil(`r.snapshot?.status === 'ended'`, 3000) && (await live.until(`!!${prompt} && /OBS 결과 창을 함께 닫을까요/.test(${prompt}.textContent)`, 4000)), "마감하기: 투표를 마감하고 OBS 결과 창을 닫을지 이어서 묻는다");
    await live.ev(`document.querySelector('[data-close-choice="keep"]').click(); 1`);
    await openControl();
    await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'start', def: { title: '가짜 진행', options: [{ label: '가' }, { label: '나' }] } }).then(() => 1)`);
    await tabUntil(`r.snapshot?.status !== 'ended'`);
    await closeControl();
    await live.until(`!!${runPrompt}`, 4000);
    await live.ev(`${runPrompt}.querySelector('[data-running-choice="keep"]').click(); 1`);
    // OBS 창 가려짐: 리모컨이 닫혀 있으면 채팅창 위에 안내, 다시 보이면 걷는다. 리모컨이 열리면 리모컨이 맡는다.
    {
      const hiddenPrompt = `document.querySelector('.cheese-chat-poll-prompt[data-obs-hidden-prompt]')`;
      // 닫힌 창(없는 탭 id)의 '숨김'은 안내하지 않는다: 창을 닫으면 '숨김'만 오고 '보임'이 못 오는 때가 있었다.
      const tellHiddenTab = (obsTab, hidden) => probe.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:obsVisibility', tab: ${tabId}, obsTab: ${obsTab}, kind: 'timer', hidden: ${hidden} }).then(() => 1, () => 1)`);
      await live.ev(`${hiddenPrompt}?.remove(); 1`);
      await tellHiddenTab(987654, true);
      await wait(1800);
      ok(await live.ev(`!${hiddenPrompt} || !/타이머/.test(${hiddenPrompt}.textContent)`), "닫힌 OBS 창(없는 탭)의 가려짐은 채팅창에 알리지 않는다");
      await tellHiddenTab(987654, false);
      const realObsTab = await probe.ev(`chrome.tabs.query({}).then((tabs) => tabs.find((t) => (t.url || '').includes('chatPoll.html?tab=${tabId}&view=obs'))?.id ?? -1)`);
      const tellHidden = (hidden) => tellHiddenTab(realObsTab, hidden);
      await tellHidden(true);
      ok(await live.until(`!!${hiddenPrompt} && /타이머 OBS 창이 가려져 있어 방송 화면에 멈춰 보입니다/.test(${hiddenPrompt}.textContent) && !!${hiddenPrompt}.querySelector('[data-obs-hidden-choice="show"]')`, 4000), "리모컨이 닫혀 있으면 OBS 창 가려짐을 채팅창 위에서 알린다");
      await tellHidden(false);
      // (헤드리스에서는 위에서 연 투표 OBS 창도 가려진 창이라 안내가 그 창 몫으로 남을 수 있다)
      ok(await live.until(`!${hiddenPrompt} || !/타이머/.test(${hiddenPrompt}.textContent)`, 3000), "OBS 창이 다시 보이면 그 창 몫의 가려짐 안내를 걷는다");
      await tellHidden(true);
      await live.until(`!!${hiddenPrompt}`, 4000);
      await openControl();
      ok(await live.until(`!${hiddenPrompt}`, 3000), "리모컨을 열면 채팅창 안내를 걷는다(리모컨이 경고)");
      await tellHidden(false);
      await closeControl();
    }
    // OBS 창이 없으면 묻지 않는다(채팅창 카드가 없어 닫을 것이 없다).
    await openControl();
    await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'stop' }).then(() => 1)`);
    await probe.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => (t.url || '').includes('chatPoll.html?tab=${tabId}&view=obs')).map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
    await closeControl();
    ok(await live.ev(`!${prompt}`) && (await tabGet(`!!r.snapshot`)), "OBS 창이 없으면 끝난 투표라도 묻지 않는다");
    // 다음부터 묻지 않고 모두 닫기
    await openControl();
    await openObsWin("poll");
    await closeControl();
    ok(await live.until(`!!${prompt}`, 4000), "OBS 창이 있으면 묻는다");
    await live.ev(`document.querySelector('[data-close-choice="always"]').click(); 1`);
    ok(await tabUntil(`!r.snapshot`, 3000), "다음부터 묻지 않고 모두 닫기: 지금도 닫는다");
    await openControl();
    ok(await ext.ev(`chrome.storage.local.get('cheeseChatPollCloseMode').then((d) => d.cheeseChatPollCloseMode === 'close')`) && (await ext.ev(`!document.querySelector('[data-close-mode]')`)), "그 선택을 기억한다(리모컨 '보기 설정'은 없앰 — 설정 화면에서 되돌림)");
    await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'start', def: { title: '가짜 둘째', options: [{ label: '가' }, { label: '나' }] } }).then(() => chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'stop' })).then(() => 1)`);
    await tabUntil(`!!r.snapshot`);
    await openObsWin("poll");
    await closeControl();
    ok(await tabUntil(`!r.snapshot`, 3000) && (await live.ev(`!${prompt}`)), "묻지 않고 모두 닫기면 팝업 없이 바로 닫는다");
    await openControl();
    await ext.ev(`chrome.storage.local.set({ cheeseChatPollCloseMode: 'ask' }).then(() => 1)`);
    ok(await ext.until(`chrome.storage.local.get('cheeseChatPollCloseMode').then((d) => d.cheeseChatPollCloseMode === 'ask')`), "설정 화면 값으로 다시 '항상 물어보기'로");
    // '창 닫기' 버튼: 조작 창 안에서 묻는다(X 로 닫을 때만 채팅창 위에서 묻는다).
    const endedPoll = () => ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'start', def: { title: '가짜 닫기', options: [{ label: '가' }, { label: '나' }] } }).then(() => chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'stop' })).then(() => 1)`);
    await endedPoll();
    await tabUntil(`!!r.snapshot`);
    await openObsWin("poll");
    await call("Page.navigate", { url: "about:blank" }, ext.s); // 연결된 조작 창을 하나만 남긴다
    await wait(1500);
    await live.ev(`document.querySelector('[data-close-choice="keep"]')?.click(); 1`);
    const ctrl2 = await attach();
    await call("Page.navigate", { url: controlUrl }, ctrl2.s);
    await ctrl2.until("!!window.__cheeseChatPollPage");
    await wait(600);
    await ctrl2.ev(`document.getElementById('cpCloseWindow').click(); 1`);
    ok(await ctrl2.until(`!document.getElementById('cpCloseModal').hidden && /OBS 결과 창을 함께/.test(document.getElementById('cpCloseModalText').textContent)`), "'창 닫기'를 누르면 조작 창 안에서 묻는다");
    ok(await ctrl2.ev(`getComputedStyle(document.querySelector('[data-close-window-choice="all"]')).backgroundColor === 'rgb(224, 49, 49)'`), "닫기 확인 창 '모두 닫기'는 붉은 단추");
    await ctrl2.ev(`document.querySelector('[data-close-window-choice="cancel"]').click(); 1`);
    ok(await ctrl2.until(`document.getElementById('cpCloseModal').hidden`), "닫지 않기: 창이 그대로");
    await ctrl2.ev(`document.getElementById('cpCloseWindow').click(); 1`);
    await ctrl2.until(`!document.getElementById('cpCloseModal').hidden`);
    await ctrl2.ev(`document.querySelector('[data-close-window-choice="keep"]').click(); 1`).catch(() => {});
    await wait(1800);
    ok(await live.ev(`!${prompt}`) && (await tabGet(`!!r.snapshot`)) && (await probe.ev(`chrome.tabs.query({}).then((tabs) => tabs.some((t) => (t.url || '').includes('chatPoll.html?tab=${tabId}&view=obs')))`)), "그대로 두기: 투표·OBS 창은 남고, 채팅창 위에서 다시 묻지 않는다");
    const ctrl3 = await attach();
    await call("Page.navigate", { url: controlUrl }, ctrl3.s);
    await ctrl3.until("!!window.__cheeseChatPollPage");
    await wait(600);
    await ctrl3.ev(`document.getElementById('cpCloseWindow').click(); 1`);
    await ctrl3.until(`!document.getElementById('cpCloseModal').hidden`);
    await ctrl3.ev(`document.querySelector('[data-close-window-choice="all"]').click(); 1`).catch(() => {});
    ok(await tabUntil(`!r.snapshot`, 4000) && (await live.ev(`!${prompt}`)), "모두 닫기: 투표를 정리하고 채팅창 위에서 다시 묻지 않는다");
    await openControl();

    // 한쪽이 진행 중이면: 진행 중인 쪽은 그대로 두고 끝난 쪽만 닫을지 묻는다.
    const cmd = (body) => ext.ev(`chrome.tabs.sendMessage(${tabId}, ${JSON.stringify({ type: "chatPoll:cmd", ...body })}).then(() => 1)`);
    await endedPoll();
    await cmd({ cmd: "raffleStart", def: { title: "가짜 진행 추첨", entry: "chat", durationSec: 0 } });
    await cmd({ cmd: "show", kind: "poll" });
    await tabUntil(`r.snapshot?.title === '가짜 닫기' && !!r.raffle`);
    await openObsWin("poll");
    await closeControl();
    // 추첨이 모집 중이라 먼저 마감할지 묻고, [계속하기]면 끝난 투표만 닫을지 이어서 묻는다.
    ok(await live.until(`document.querySelector('.cheese-chat-poll-prompt[data-running-prompt]')?.dataset.runningPrompt === 'raffle' && /추첨 모집이 아직 진행 중입니다/.test(document.querySelector('.cheese-chat-poll-prompt[data-running-prompt]').textContent)`, 4000), "추첨 모집 중이면 먼저 마감할지 묻는다");
    await live.ev(`document.querySelector('[data-running-choice="keep"]').click(); 1`);
    ok(await live.until(`(() => { const p = document.querySelector('.cheese-chat-poll-prompt:not([data-obs-hidden-prompt])'); return p && p.dataset.finished === 'poll' && /추첨은 아직 진행 중/.test(p.textContent) && [...p.querySelectorAll('button')].some((b) => b.textContent === '투표 닫기'); })()`, 4000), "추첨이 진행 중이면 끝난 투표만 닫을지 묻는다(X 로 닫을 때)");
    await live.ev(`document.querySelector('[data-close-choice="all"]').click(); 1`);
    ok(await live.until(`!${prompt}`, 3000) && (await tabUntil(`!r.snapshot && r.raffle?.title === '가짜 진행 추첨'`, 3000)), "끝난 투표 닫기: 투표만 정리하고 진행 중인 추첨은 그대로");
    // 리모컨을 닫았는데 진행 중(추첨 모집)이면 채팅창 '도구' 버튼이 빨간 테두리·바탕으로 알린다(말풍선에 무엇이 진행 중인지).
    ok(await live.until(`(() => { const b = document.querySelector('.cheese-chat-poll-button'); return !!b && b.classList.contains('is-busy') && /추첨 모집 중/.test(b.dataset.cheeseTip) && getComputedStyle(b).borderTopColor === 'rgb(250, 82, 82)'; })()`, 4000), "리모컨을 닫았는데 추첨 모집 중이면 '참여' 버튼에 진행 중 표시");
    await openControl();
    ok(await live.until(`!document.querySelector('.cheese-chat-poll-button').classList.contains('is-busy')`, 4000), "리모컨을 열면 '도구' 버튼 진행 중 표시를 끈다");
    ok(await ext.until(`!window.__cheeseChatPollPage.state.snapshot && !!window.__cheeseChatPollPage.state.raffle`), "투표는 정리되고 추첨은 남는다");
    // 투표·추첨이 둘 다 진행 중이면 하나씩 고른다: [투표 마감]·[추첨 마감]·[계속하기]. 하나를 마감하면 남은 것을 다시 묻는다.
    {
      const runQ = `document.querySelector('.cheese-chat-poll-prompt[data-running-prompt]')`;
      await cmd({ cmd: "start", def: { title: "가짜 둘다 투표", options: [{ label: "가" }, { label: "나" }] } });
      await tabUntil(`r.snapshot?.title === '가짜 둘다 투표' && r.snapshot.status !== 'ended' && !!r.raffle`);
      await closeControl();
      ok(await live.until(`!!${runQ} && /투표와 추첨 모집이 아직 진행 중/.test(${runQ}.textContent) && [...${runQ}.querySelectorAll('button')].map((b) => b.textContent).join() === '투표 마감,추첨 마감,계속하기'`, 4000), "둘 다 진행 중이면 [투표 마감]·[추첨 마감]·[계속하기]");
      await live.ev(`${runQ}.querySelector('[data-running-choice="poll"]').click(); 1`);
      ok(await tabUntil(`r.snapshot?.status === 'ended' && !!r.raffle && r.raffle.status !== 'closed'`, 3000) && (await live.until(`${runQ}?.dataset.runningPrompt === 'raffle' && /추첨 모집이 아직 진행 중/.test(${runQ}.textContent)`, 3000)), "투표만 마감하면 추첨은 이어지고, 남은 추첨을 다시 묻는다");
      await live.ev(`${runQ}.querySelector('[data-running-choice="keep"]').click(); 1`);
      await wait(400);
      await live.ev(`document.querySelector('[data-close-choice="keep"]')?.click(); 1`);
      // 리모컨을 닫아 둔 채 진행 중인 추첨을 보이던 마지막 OBS 창을 닫으면 다시 묻는다(대화 OBS 창과 같다).
      await openObsWin("raffle");
      await wait(1200);
      await probe.ev(`chrome.tabs.query({}).then((tabs) => Promise.all(tabs.filter((t) => (t.url || '').includes('chatPoll.html?tab=${tabId}&view=obs')).map((t) => chrome.tabs.remove(t.id)))).then(() => 1)`);
      ok(await live.until(`${runQ}?.dataset.runningObs === 'raffle' && /추첨 OBS 창을 닫았습니다/.test(${runQ}.textContent) && /추첨 모집이 아직 진행 중/.test(${runQ}.textContent)`, 4000), "리모컨을 닫아 둔 채 OBS 창까지 닫으면 채팅창 위에서 마감할지 묻는다");
      await live.ev(`${runQ}.querySelector('[data-running-choice="keep"]').click(); 1`);
      ok(await tabUntil(`!!r.raffle && r.raffle.status !== 'closed'`, 2000), "계속하기: 추첨 모집은 이어진다");
      await openControl();
    }
    // '창 닫기' 버튼(조작 창 안): 투표 진행 중 + 추첨 끝남 → 끝난 추첨만 닫기.
    await cmd({ cmd: "raffleClose" });
    await cmd({ cmd: "start", def: { title: "가짜 진행 투표", options: [{ label: "가" }, { label: "나" }] } });
    await cmd({ cmd: "show", kind: "raffle" });
    await openObsWin("raffle");
    await call("Page.navigate", { url: "about:blank" }, ext.s);
    await wait(1500);
    await live.ev(`document.querySelector('[data-close-choice="keep"]')?.click(); 1`);
    const ctrl4 = await attach();
    await call("Page.navigate", { url: controlUrl }, ctrl4.s);
    await ctrl4.until("!!window.__cheeseChatPollPage");
    await wait(600);
    await ctrl4.ev(`document.getElementById('cpCloseWindow').click(); 1`);
    ok(await ctrl4.until(`!document.getElementById('cpCloseModal').hidden && /투표는 아직 진행 중/.test(document.getElementById('cpCloseModalText').textContent) && document.querySelector('[data-close-window-choice="all"]').textContent === '끝난 추첨 닫기'`), "'창 닫기'도 끝난 추첨만 닫을지 조작 창 안에서 묻는다");
    await ctrl4.ev(`document.querySelector('[data-close-window-choice="all"]').click(); 1`).catch(() => {});
    ok(await tabUntil(`r.snapshot?.title === '가짜 진행 투표' && !r.raffle`, 4000) && (await live.ev(`!${prompt}`)), "끝난 추첨 닫기: 추첨만 정리하고 진행 중인 투표는 그대로");
    await openControl();
    ok(await ext.until(`!!window.__cheeseChatPollPage.state.snapshot && !window.__cheeseChatPollPage.state.raffle`), "추첨은 정리되고 투표는 남는다");
    await cmd({ cmd: "stop" });
    await cmd({ cmd: "clear" });
    await call("Page.navigate", { url: "about:blank" }, probe.s);

    // 남의 방송: 버튼도 카드도 없고, 명령도 거절한다.
    myId = OTHER;
    await call("Page.navigate", { url: `https://chzzk.naver.com/live/${MY}?x=1` }, live.s);
    await wait(2500);
    ok(await live.ev(`!document.querySelector('.cheese-chat-poll-button')`), "로그인 계정 채널과 라이브 채널이 다르면 버튼이 없다");
    ok(await live.ev(`!document.documentElement.hasAttribute('data-cheese-chat-poll-eligible')`), "남의 방송이면 채팅 메뉴 줄 표시도 없다");
    const denied = await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'start', def: { options: [{ label: 'a' }, { label: 'b' }] } }).catch((e) => ({ error: String(e) }))`);
    ok(denied && denied.ok === false, `남의 방송에서는 시작 명령을 거절한다(${JSON.stringify(denied).slice(0, 80)})`);
    const deniedLadder = await ext.ev(`chrome.tabs.sendMessage(${tabId}, { type: 'chatPoll:cmd', cmd: 'ladderNext' })`);
    ok(deniedLadder?.ok === false, "남의 방송에서는 사다리 명령도 거절한다");


    // 채팅창 버튼만 끄면(cheeseFeatureHidden.chatPollButton) 기능은 켠 채 버튼만 없다.
    myId = MY;
    await call("Page.navigate", { url: `https://chzzk.naver.com/live/${MY}` }, live.s);
    await live.until(`!!document.querySelector('.cheese-chat-poll-button')`, 15000);
    await ext.ev(`chrome.storage.local.set({ cheeseFeatureHidden: { chatPoll: true, chatPollButton: true } }).then(() => 1)`);
    ok(await live.until(`!document.querySelector('.cheese-chat-poll-button')`, 5000), "'채팅창에 투표·추첨 버튼'을 끄면 기능은 켠 채 버튼만 없다");
    await ext.ev(`chrome.storage.local.set({ cheeseFeatureHidden: { chatPoll: true, chatPollButton: false } }).then(() => 1)`);
    ok(await live.until(`!!document.querySelector('.cheese-chat-poll-button')`, 5000), "다시 켜면 버튼이 돌아온다");
    // 기능을 끄면 내 방송이어도 없다.
    await ext.ev(`chrome.storage.local.set({ cheeseFeatureHidden: { chatPoll: false } }).then(() => 1)`);
    await call("Page.navigate", { url: `https://chzzk.naver.com/live/${MY}` }, live.s);
    await wait(2500);
    ok(await live.ev(`!document.querySelector('.cheese-chat-poll-button')`), "설정에서 끄면 버튼이 없다");
    ok(await live.ev(`document.documentElement.hasAttribute('data-cheese-chat-poll-eligible')`), "꺼 두어도 내 방송이면 채팅 메뉴 줄 표시는 남는다(메뉴에서 켤 수 있게)");

    // 채팅 더보기 메뉴의 '채팅 투표' 줄(content.js 코드를 잘라 가짜 메뉴에 싣는다)
    const contentSrc = read("src/content.js");
    const block = contentSrc.slice(contentSrc.indexOf("  // ── 채팅 더보기 메뉴의 '방송 편의 도구' 줄"), contentSrc.indexOf("  // ── 채팅 더보기 메뉴의 '채팅창 설정' 줄"));
    ok(/placeChatPollMenuRow\(popup, row\)/.test(contentSrc) && /placeChatPollMenuRow\(popup, template\)/.test(contentSrc), "채팅 메뉴를 그리는 두 경로 모두에서 줄을 넣는다");
    const menu = await attach();
    await call("Page.navigate", { url: "about:blank" }, menu.s);
    await wait(200);
    const row = await menu.ev(`(() => {
      document.body.innerHTML = '<div id="menu"><div class="_wrapper_x" id="tpl"><div class="_button_x _is_static_x"><div class="_contents_x"><svg></svg><span>채팅 사이즈</span></div><div class="_value_x"><strong>100%</strong></div></div></div><div class="_wrapper_x" data-cheese-badge-chat-row><div class="_button_x"><div class="_contents_x"><svg></svg><span>배지 채팅</span></div><div class="_value_x"><strong>켜짐</strong></div></div></div></div>';
      const IS_TOP_FRAME = true;
      const featureFlags = { chatPoll: false };
      const calls = [];
      const setChatFeatureFromMenu = async (key, value) => { calls.push([key, value]); featureFlags[key] = value; };
      // 옆 패널 부품은 기록만 한다(패널 모양은 다른 줄과 같은 공용 코드).
      const flyoutKinds = [];
      const bindChatFlyoutRow = (row, kind) => { row.setAttribute(CHAT_FLYOUT_ROW_ATTR, kind); flyoutKinds.push(kind); };
      const parts = [];
      const flyoutNote = (el, renders, text) => parts.push({ type: 'note', text });
      const flyoutSwitch = (el, renders, cfg) => parts.push({ type: 'switch', ...cfg });
      const flyoutAction = (el, renders, cfg) => parts.push({ type: 'action', ...cfg });
      let flyoutClosed = false;
      const closeChatFlyout = () => { flyoutClosed = true; };
      const sent = [];
      const chrome = { runtime: { sendMessage: (m) => { sent.push(m); return Promise.resolve(); } } };
      const CHAT_SCALE_ROW_ATTR = 'data-cheese-chat-scale-row', CHAT_HL_ROW_ATTR = 'data-cheese-chat-hl-row', BADGE_CHAT_ROW_ATTR = 'data-cheese-badge-chat-row', CHAT_LAYOUT_ROW_ATTR = 'data-cheese-chat-layout-row', CHAT_FLYOUT_ROW_ATTR = 'data-cheese-flyout';
      ${block}
      const popup = document.getElementById('menu'), tpl = document.getElementById('tpl');
      placeChatPollMenuRow(popup, tpl);
      const before = !!popup.querySelector('[data-cheese-chat-poll-row]');
      document.documentElement.setAttribute('data-cheese-chat-poll-eligible', '');
      placeChatPollMenuRow(popup, tpl);
      const r = popup.querySelector('[data-cheese-chat-poll-row]');
      const off = r.textContent.replace(/\s+/g, ' ').trim();
      const afterBadge = r.previousElementSibling?.hasAttribute('data-cheese-badge-chat-row');
      r.querySelector('[role="switch"]').click();
      buildChatPollFlyout(document.createElement('div'), []);
      const sw = parts.find((p) => p.type === 'switch');
      const action = parts.find((p) => p.type === 'action');
      const swOnBefore = sw.get();
      sw.set(false);
      const swAfter = { hiddenFlag: featureFlags.chatPollButton, get: sw.get() };
      action.run();
      return { before, off, afterBadge, on: r.querySelector('strong').textContent, checked: r.querySelector('[role="switch"]').getAttribute('aria-checked'), calls, notStatic: !r.querySelector('[class*="_is_static_"]'),
        flyout: { kinds: flyoutKinds, attr: r.getAttribute('data-cheese-flyout'), swLabel: sw.label, swOnBefore, swAfter, actionLabel: action.label, sent, flyoutClosed, disabledWhenOff: (() => { featureFlags.chatPoll = false; const d = [sw.disabled(), action.disabled()]; featureFlags.chatPoll = true; return d; })() } };
    })()`);
    ok(!row.before, "내 방송 표시가 없으면 채팅 메뉴에 '채팅 투표' 줄이 없다");
    ok(row.off === "방송 편의 도구꺼짐" || row.off === "방송 편의 도구 꺼짐", `내 방송이면 '방송 편의 도구 · 꺼짐' 줄(${row.off})`);
    ok(row.afterBadge && row.notStatic, "줄은 배지 채팅 줄 뒤, 눌러지는 줄");
    ok(row.on === "켜짐" && row.checked === "true" && JSON.stringify(row.calls.slice(0, 1)) === JSON.stringify([["chatPoll", true]]), `누르면 켜짐 — 설정 화면 스위치와 같은 값을 바꾼다(${JSON.stringify(row.calls)})`);
    const fly = row.flyout;
    ok(fly.attr === "poll" && fly.swLabel === "채팅창에 '도구' 버튼" && fly.swOnBefore === true && fly.swAfter.hiddenFlag === true && fly.swAfter.get === false, `옆 패널: '채팅창에 참여 버튼' 스위치(끄면 chatPollButton 숨김 값)(${JSON.stringify(fly)})`);
    ok(fly.actionLabel === "리모컨 열기" && fly.sent.length === 1 && fly.sent[0].type === "chatPoll:open" && fly.sent[0].view === "control" && fly.flyoutClosed && fly.disabledWhenOff.every(Boolean), "옆 패널: '리모컨 열기'로 바로 연다(기능이 꺼져 있으면 둘 다 잠김)");
  } catch (error) {
    console.log("  FAIL 예외", error.message);
    failed += 1;
  } finally {
    cleanup();
    console.log(failed ? `\n${failed} FAIL` : "\nALL PASS");
    process.exit(failed ? 1 : 0);
  }
})();
