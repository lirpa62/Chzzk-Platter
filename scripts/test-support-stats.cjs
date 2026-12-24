// 후원·구독 통계(supportStats.html): 채팅 리캡이 모은 후원·구독 기록을 기간별로 모아 보여 주고, 치즈·금액은
// 누를 때만 진짜 값을 넣는다. 정기 구독 개월 = 총 개월 − 선물받은 구독권 − 다른 플랫폼 개월(누적만).
// 실제 확장을 헤드리스로 싣고 지어낸 기록·치지직 응답으로 확인한다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
let failed = 0;
const ok = (c, l) => {
  console.log((c ? "  PASS " : "  FAIL ") + l);
  if (!c) failed += 1;
};

// ── 정적: 진입점·패키지 ──
ok(["scripts/build-chrome-package.sh", "scripts/build-firefox-package.sh"].every((p) => read(p).includes('copy_path "supportStats.html"')), "두 패키지 빌드에 페이지를 넣는다");
ok(/id="openSupportStats"[\s\S]{0,120}data-new-feature[\s\S]{0,40}data-settings-search-aliases/.test(read("settings.html")) && /getElementById\("openSupportStats"\)/.test(read("src/settings.js")), "설정에 NEW 배지·검색어를 단 열기 버튼");
ok(/id="crcOpenSupportStats"/.test(read("chatRecap.html")) && /\$\("crcOpenSupportStats"\)/.test(read("src/chatRecap.js")), "채팅 리캡 후원·구독 구역에서 연다");
ok(!/cheeseSupportStatsView/.test(read("src/settings.js")), "보기 방식은 이 브라우저 편의값이라 설정 백업에 넣지 않는다");

// ── 지어낸 기록 ──
const ACC = "ab".repeat(16);
const C1 = "11".repeat(16);
const C2 = "22".repeat(16);
const C3 = "33".repeat(16);
const C4 = "44".repeat(16);
const NOW = Date.now();
const H = 3600 * 1000;
const now = new Date(NOW);
const yearStart = new Date(now.getFullYear(), 0, 1).getTime();
const lastYear = new Date(now.getFullYear() - 1, 0, 10, 12, 0).getTime();
const monthKey = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
// 페이지와 같은 기간 규칙(브라우저 시각, 주는 월요일 시작).
function bounds() {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const week = new Date(today);
  week.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const weekEnd = new Date(week);
  weekEnd.setDate(week.getDate() + 7);
  return {
    week: [week.getTime(), weekEnd.getTime()],
    month: [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime()],
    year: [yearStart, new Date(now.getFullYear() + 1, 0, 1).getTime()],
    all: [0, Infinity],
  };
}
const B = bounds();
const inPeriod = (p, t) => t >= B[p][0] && t < B[p][1];

const rows = [
  { c: C1, t: NOW - 1 * H, m: "안녕 {:d_1:}", d: { kind: "DONATION", type: "CHAT", amount: 1000, src: "history" } },
  { c: C1, t: NOW - 2 * H, m: "영상 봐 주세요", d: { kind: "DONATION", type: "VIDEO", amount: 5000, videoType: "YOUTUBE", videoUrl: "https://www.youtube.com/watch?v=fakevideo01", src: "history" } },
  { c: C1, t: NOW - 6 * H, m: "클립 봐 주세요", d: { kind: "DONATION", type: "VIDEO", amount: 7000, videoType: "CHZZK_CLIP", videoUrl: "https://chzzk.naver.com/clips/fakeClip01", src: "history" } },
  { c: C1, t: lastYear, m: "", d: { kind: "GIFT_RECEIVED", tier: 1, month: 1, anonymous: true, src: "history" } },
  { c: C1, t: lastYear + H, m: "", d: { kind: "GIFT_RECEIVED", tier: 1, month: 1, who: "가짜보낸이", src: "history" } },
  { c: C2, t: yearStart + 26 * H, m: "미션 걸어요", d: { kind: "DONATION", type: "MISSION_ALONE", amount: 3000, src: "history" } },
  { c: C2, t: NOW - 3 * H, m: "", d: { kind: "DONATION", type: "PARTY", amount: 10000, status: "HOLDING", partyName: "가짜파티", src: "party" } },
  { c: C2, t: NOW - 1 * H, m: "", d: { kind: "GIFT_SENT", tier: 2, quantity: 3, who: "가짜받은이", src: "history" } },
  // 다시보기에서 두 번 모인 같은 후원(영상 번호·재생 위치·본문이 같다) → 한 번만 센다.
  { c: C2, t: NOW - 5 * H, m: "중복 후원", n: "4242", v: 50, d: { kind: "DONATION", type: "CHAT", amount: 2000, src: "chat" } },
  { c: C2, t: NOW - 5 * H, m: "중복 후원", n: "4242", v: 50, d: { kind: "DONATION", type: "CHAT", amount: 2000, src: "chat" } },
  { c: C3, t: lastYear + 2 * H, m: "", d: { kind: "GIFT_RECEIVED", tier: 2, month: 1, anonymous: true, src: "history" } },
  // 선물받은 수(2)가 총 구독 개월(1)보다 많은 채널.
  { c: C4, t: lastYear + 3 * H, m: "", d: { kind: "GIFT_RECEIVED", tier: 2, month: 1, anonymous: true, src: "history" } },
  { c: C4, t: lastYear + 4 * H, m: "", d: { kind: "GIFT_RECEIVED", tier: 2, month: 1, anonymous: true, src: "history" } },
  // 같은 선물이 2초 이른 시각으로 한 줄 더 저장된 경우(실측된 중복 모양) → 한 번만 센다.
  { c: C4, t: lastYear + 4 * H - 2000, m: "", dupGift: true, d: { kind: "GIFT_RECEIVED", tier: 2, month: 1, anonymous: true, src: "history" } },
  // 내 구독 알림 채팅은 통계 대상이 아니다.
  { c: C1, t: NOW - 4 * H, m: "", d: { kind: "SUBSCRIPTION", month: 11, tier: 1, src: "chat" } },
];
const seed = { chatRecapEmojis: { [ACC]: { d_1: "https://ssl.pstatic.net/static/nng/glive/icon/one.png" } } };
const catalog = {};
for (const r of rows) {
  const key = `chatRecap:${ACC}:${r.c}:${monthKey(r.t)}`;
  (seed[key] ||= { items: [] }).items.push({ t: r.t, m: r.m, d: r.d, ...(r.n ? { n: r.n, v: r.v } : {}) });
  (catalog[r.c] ||= new Set()).add(monthKey(r.t));
}
seed[`chatRecapCatalog:${ACC}`] = { complete: true, channels: Object.fromEntries(Object.entries(catalog).map(([k, v]) => [k, [...v].sort()])) };

// 기대값(중복 한 줄은 뺀다).
const dupIndex = rows.findIndex((r, i) => i > 0 && r.n && rows[i - 1].n === r.n);
const counted = rows.filter((r, i) => i !== dupIndex && !r.dupGift && r.d.kind !== "SUBSCRIPTION");
const expect = {};
for (const p of ["week", "month", "year", "all"]) {
  const list = counted.filter((r) => inPeriod(p, r.t));
  const don = list.filter((r) => r.d.kind === "DONATION");
  const gs = list.filter((r) => r.d.kind === "GIFT_SENT");
  const gr = list.filter((r) => r.d.kind === "GIFT_RECEIVED");
  const price = (tier) => ({ 1: 4900, 2: 14900 })[tier];
  expect[p] = {
    donN: don.length,
    donC: don.reduce((a, r) => a + r.d.amount, 0),
    gsN: gs.reduce((a, r) => a + r.d.quantity, 0),
    gsC: gs.reduce((a, r) => a + price(r.d.tier) * r.d.quantity, 0),
    grN: gr.length,
    grC: gr.reduce((a, r) => a + price(r.d.tier), 0),
  };
}
const fmt = (n) => n.toLocaleString("ko-KR");
// 정기: C1 11−2=9×4,900 / C2 6−0−3=3×14,900 / C3(만료) 5−1=4×4,900
const REG_MONTHS = 9 + 3 + 4;
const REG_COST = 9 * 4900 + 3 * 14900 + 4 * 4900;

const kst = (ms) => new Date(ms + 9 * H).toISOString().slice(0, 19).replace("T", " ");
const SUBS = [
  { channelId: C1, channelName: "가짜채널하나", channelImageUrl: "", verifiedMark: true, verifiedMarkType: "PARTNER", status: "COMPLETE", tier: "TIER_1", tierNo: 1, tierName: "가짜단", totalMonth: 11, twitchMonth: 0, otherPlatformMonth: 0, nextPublishYmdt: kst(NOW + 20 * 24 * H), isGift: false, renewalType: "AUTO_RENEWAL" },
  { channelId: C4, channelName: "가짜채널넷", channelImageUrl: "", status: "CANCEL", tier: "TIER_1", tierNo: 1, tierName: "가짜사단", totalMonth: 1, twitchMonth: 0, otherPlatformMonth: 0, nextPublishYmdt: kst(NOW + 9 * 24 * H), isGift: true, renewalType: "NON_RENEWAL" },
  { channelId: C2, channelName: "가짜채널둘", channelImageUrl: "", status: "CANCEL", tier: "TIER_2", tierNo: 2, tierName: "가짜이단", totalMonth: 6, twitchMonth: 0, otherPlatformMonth: 3, nextPublishYmdt: kst(NOW + 5 * 24 * H), isGift: false, renewalType: "AUTO_RENEWAL" },
];
const EXPIRED = [{ channelId: C3, channelName: "가짜채널셋", channelImageUrl: "", status: "CANCEL", tier: "TIER_1", tierNo: 1, tierName: "가짜삼단", totalMonth: 5, twitchMonth: 0, otherPlatformMonth: 0, nextPublishYmdt: kst(NOW - 60 * 24 * H) }];

const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-support-"));
const b = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${prof}`, "--no-first-run", "--window-size=1200,900"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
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
const cleanup = () => {
  try { b.kill(); } catch {}
  try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 3 }); } catch {}
};

(async () => {
  try {
    const { id: extId } = await call("Extensions.loadUnpacked", { path: ROOT });
    const { targetId } = await call("Target.createTarget", { url: "about:blank" });
    const { sessionId: s } = await call("Target.attachToTarget", { targetId, flatten: true });
    const ev = async (expression) => {
      const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, s);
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
    const errors = [];
    await call("Runtime.enable", {}, s);
    listeners.push((m) => {
      if (m.sessionId === s && m.method === "Runtime.exceptionThrown") errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300));
    });
    await call("Fetch.enable", { patterns: [{ urlPattern: "*comm-api.game.naver.com/*" }, { urlPattern: "*api.chzzk.naver.com/*" }, { urlPattern: "*pstatic.net/*" }, { urlPattern: "*i.ytimg.com/*" }] }, s);
    let subsFail = false;
    let clipDetailCalls = 0;
    const imageUrls = [];
    listeners.push((m) => {
      if (m.sessionId !== s || m.method !== "Fetch.requestPaused") return;
      const u = m.params.request.url;
      let body = { code: 200, content: {} };
      let status = 200;
      if (/getUserStatus/.test(u)) body = { code: 200, content: { userIdHash: ACC } };
      else if (/subscribe\/channels\/expired/.test(u)) body = subsFail ? (status = 500, {}) : { code: 200, content: EXPIRED };
      else if (/subscribe\/channels/.test(u)) body = subsFail ? (status = 500, {}) : { code: 200, content: SUBS };
      else if (/\/service\/v1\/channels\/([0-9a-f]{32})$/.test(u)) {
        const id = u.match(/channels\/([0-9a-f]{32})$/)[1];
        body = { code: 200, content: { channelId: id, channelName: { [C1]: "가짜채널하나", [C2]: "가짜채널둘", [C3]: "가짜채널셋", [C4]: "가짜채널넷" }[id], channelImageUrl: "" } };
      } else if (/\/service\/v1\/clips\/fakeClip01\/detail/.test(u)) {
        clipDetailCalls += 1;
        body = { code: 200, content: { clipUID: "fakeClip01", clipTitle: "가짜 클립 제목", thumbnailImageUrl: "https://video-phinf.pstatic.net/fake/clip.jpg", adult: false } };
      } else if (/pstatic|ytimg/.test(u)) {
        imageUrls.push(u);
        const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkAAIAAAoAAv/lxKUAAAAASUVORK5CYII=";
        void call("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: "content-type", value: "image/png" }], body: png }, s).catch(() => {});
        return;
      }
      void call("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: status, responseHeaders: [{ name: "content-type", value: "application/json" }, { name: "access-control-allow-origin", value: "*" }], body: Buffer.from(JSON.stringify(body)).toString("base64") }, s).catch(() => {});
    });
    await call("Page.enable", {}, s);
    await call("Page.navigate", { url: `chrome-extension://${extId}/supportStats.html` }, s);
    await until("!!document.getElementById('ssState')");
    await ev(`chrome.storage.local.clear().then(() => chrome.storage.local.set(${JSON.stringify(seed)})).then(() => { try { localStorage.clear(); } catch {} return 1; })`);
    await call("Page.reload", {}, s);
    await wait(300);
    ok(await until(`!document.getElementById('ssBody').hidden && document.querySelectorAll('#ssSubChannels .ss-ch').length === 4`), "기록과 구독 정보를 읽어 그린다");

    // 가린 값: 진짜 숫자가 화면 글자에 없다.
    const body0 = await ev(`document.body.innerText`);
    const secrets = [expect.all.donC, expect.all.gsC + REG_COST, REG_COST, expect.all.grC, 10000, 7000].map(fmt);
    ok(secrets.every((v) => !body0.includes(v)), `처음에는 치즈·금액이 화면 글자에 없다(${secrets.join(", ")})`);
    ok(await ev(`[...document.querySelectorAll('.ss-secret:not(.is-shown) .ss-num')].every((n) => n.textContent === '●●●,●●●')`), "가린 값은 길이가 같은 자리표시 글자");
    ok(await ev(`(() => { const img = document.querySelector('[data-slot="don.total"] .ss-secret img.ss-cheese'); return !!img && img.src === 'https://ssl.pstatic.net/static/nng/glive/icon/cheese01.png' && img.nextElementSibling.classList.contains('ss-num'); })()`), "치즈 금액 앞에 치즈 아이콘");

    // 누르면 그 값만 보인다.
    await ev(`document.querySelector('[data-slot="don.total"] .ss-secret').click()`);
    ok(await ev(`document.querySelector('[data-slot="don.total"] .ss-num').textContent`) === fmt(expect.all.donC), `누르면 후원 합계가 보인다(${fmt(expect.all.donC)})`);
    ok(!(await ev(`document.body.innerText`)).includes(fmt(expect.all.gsC + REG_COST)), "다른 값은 계속 가린다");
    await ev(`document.querySelector('[data-slot="don.total"] .ss-secret').click()`);
    ok(await ev(`document.querySelector('[data-slot="don.total"] .ss-num').textContent === '●●●,●●●'`), "다시 누르면 가린다");

    // 모두 보기
    await ev(`document.getElementById('ssRevealAll').click()`);
    const read1 = await ev(`(() => {
      const v = (slot) => document.querySelector('[data-slot="' + slot + '"] .ss-num')?.textContent || document.querySelector('[data-slot="' + slot + '"]')?.textContent;
      return {
        donTotal: v('don.total'), donSub: document.querySelector('[data-slot="don.sub"]').textContent,
        chatN: document.querySelector('[data-slot="don.CHAT.n"]').textContent, party: document.querySelector('[data-slot="don.PARTY.c"]').textContent,
        spend: v('spend.total'), regMonths: document.querySelector('[data-slot="reg.months"]').textContent, regCost: v('reg.cost'),
        gsN: document.querySelector('[data-slot="gs.n"]').textContent, gsC: v('gs.c'),
        other: document.querySelector('[data-other-card]').hidden ? '' : document.querySelector('[data-slot="other.months"]').textContent,
        grN: document.querySelector('[data-slot="gr.n"]').textContent, grTiers: document.querySelector('[data-slot="gr.tiers"]').textContent, grC: v('gr.c'),
        label: document.getElementById('ssRevealAll').textContent.trim(),
      };
    })()`);
    ok(read1.label === "모두 가리기", "모두 보기 → 버튼이 '모두 가리기'로");
    ok(read1.donTotal === fmt(expect.all.donC) && read1.donSub.startsWith(`${expect.all.donN}회`), `누적 후원 ${read1.donTotal}·${read1.donSub} (다시보기 중복 한 줄은 한 번만)`);
    ok(read1.chatN === "2회" && /대기 1/.test(read1.party), `채팅 후원 2회, 파티 후원에 대기 표시(${read1.party})`);
    ok(read1.regMonths === `${REG_MONTHS}개월` && read1.regCost === fmt(REG_COST), `정기 구독 = 총 − 선물받은 − 다른 플랫폼: ${read1.regMonths}, ${read1.regCost}원`);
    ok(read1.spend === fmt(expect.all.gsC + REG_COST), `구독에 쓴 비용 = 정기(추정) + 선물한 구독권(${read1.spend})`);
    ok(read1.gsN === `${expect.all.gsN}개` && read1.gsC === fmt(expect.all.gsC), `선물한 구독권 ${read1.gsN}, 2티어 14,900원 × 3 = ${read1.gsC}`);
    ok(read1.other === "3개월", "다른 플랫폼 개월을 따로 적는다");
    ok(read1.grN === `${expect.all.grN}개` && read1.grTiers.startsWith("1티어 2 · 2티어 3") && read1.grC === fmt(expect.all.grC), `구독권으로 받은 금액 ${read1.grC}(${read1.grTiers})`);

    // 기간 막대의 모두 보기/가리기는 머리 버튼과 같이 움직인다.
    ok(await ev(`document.getElementById('ssRevealAllBar').textContent.trim() === '모두 가리기'`), "기간 막대에도 모두 보기/가리기(머리 버튼과 같은 상태)");
    await ev(`document.getElementById('ssRevealAllBar').click()`);
    ok(await ev(`document.getElementById('ssRevealAll').textContent.trim() === '모두 보기' && [...document.querySelectorAll('.ss-secret')].every((b) => !b.classList.contains('is-shown'))`), "막대 버튼으로 모두 가린다");
    await ev(`document.getElementById('ssRevealAllBar').click()`);
    // 기간: 이번 주
    for (const p of ["week", "month", "year"]) {
      await ev(`document.querySelector('[data-period="${p}"]').click()`);
      const r = await ev(`({
        don: document.querySelector('[data-slot="don.total"] .ss-num').textContent,
        gs: document.querySelector('[data-slot="gs.c"] .ss-num').textContent,
        gr: document.querySelector('[data-slot="gr.c"] .ss-num').textContent,
        spend: document.querySelector('[data-slot="spend.total"] .ss-num').textContent,
        reg: document.querySelector('[data-slot="reg.months"]').textContent,
        muted: document.querySelector('[data-regular-card]').classList.contains('is-muted'),
        label: document.querySelector('#ssDonTitle small').textContent,
      })`);
      const e = expect[p];
      ok(r.don === fmt(e.donC) && r.gs === fmt(e.gsC) && r.gr === fmt(e.grC), `${r.label}: 후원 ${r.don}, 선물한 ${r.gs}, 받은 ${r.gr}`);
      ok(r.spend === fmt(e.gsC) && r.reg === "누적에서만" && r.muted, `${r.label}: 구독에 쓴 비용은 선물한 구독권만, 정기 구독은 누적에서만`);
    }
    await ev(`document.querySelector('[data-period="all"]').click()`);

    // 채널 순위: 높은 순
    const rank = await ev(`(() => {
      const names = (key) => [...document.querySelectorAll('[data-rank="' + key + '"] .ss-rank-row .ss-ch-name-text')].map((n) => n.textContent);
      return { don: names('don'), sent: names('giftSent'), recv: names('giftRecv') };
    })()`);
    ok(JSON.stringify(rank.don) === JSON.stringify(["가짜채널둘", "가짜채널하나"]), `후원 순위는 치즈 많은 순: ${rank.don.join(" > ")}`);
    ok(JSON.stringify(rank.recv) === JSON.stringify(["가짜채널넷", "가짜채널셋", "가짜채널하나"]), `받은 순위는 금액 많은 순(2티어 2개 > 2티어 1개 > 1티어 2개): ${rank.recv.join(" > ")}`);
    ok(JSON.stringify(rank.sent) === JSON.stringify(["가짜채널둘"]), "선물한 채널 순위");
    const tierSubs = await ev(`({ recv: [...document.querySelectorAll('[data-rank="giftRecv"] .ss-rank-text small')].map((n) => n.textContent), sent: [...document.querySelectorAll('[data-rank="giftSent"] .ss-rank-text small')].map((n) => n.textContent), card: [...document.querySelectorAll('#ssSubChannels .ss-ch')].map((c) => c.querySelectorAll('.ss-kv dd')[1].textContent) })`);
    ok(tierSubs.recv.join("|") === "2개 (2티어 2)|1개 (2티어 1)|2개 (1티어 2)" && tierSubs.sent.join("|") === "3개 (2티어 3)", `선물 개수에 티어별 개수 병기(${tierSubs.recv.join(" | ")} / ${tierSubs.sent.join(" | ")})`);
    ok(tierSubs.card.includes("2개 (1티어 2)") && tierSubs.card.includes("0개"), `채널별 구독 카드의 선물받은 구독권에도 병기(${tierSubs.card.join(" | ")})`);

    // 채널 순위 후원 종류 칩
    const chips0 = await ev(`[...document.querySelectorAll('[data-rank="don"] [data-don-type]')].map((b) => b.dataset.donType + ':' + b.querySelector('.ss-chip-count').textContent)`);
    ok(chips0.join(",") === "all:6,CHAT:2,VIDEO:2,MISSION:1,PARTY:1", `후원 종류 칩(횟수): ${chips0.join(", ")}`);
    await ev(`document.querySelector('[data-don-type="VIDEO"]').click()`);
    const videoRank = await ev(`({ names: [...document.querySelectorAll('[data-rank="don"] .ss-rank-row .ss-ch-name-text')].map((n) => n.textContent), sub: document.querySelector('[data-rank="don"] .ss-rank-text small').textContent, amount: document.querySelector('[data-rank="don"] .ss-rank-head > .ss-secret').dataset.value, pressed: document.querySelector('[data-don-type="VIDEO"]').getAttribute('aria-pressed') })`);
    ok(videoRank.names.join(",") === "가짜채널하나" && videoRank.sub === "2회" && videoRank.amount === "12000" && videoRank.pressed === "true", `영상 칩: 영상 후원한 채널만, 횟수·치즈도 영상 것만(${JSON.stringify(videoRank)})`);
    await ev(`document.querySelector('[data-expand="don|${C1}"]').click()`);
    ok(await ev(`[...document.querySelectorAll('[data-rank="don"] .ss-detail-row .ss-badge')].every((b) => b.textContent === '영상 후원')`), "펼친 목록도 고른 종류만");
    await ev(`document.querySelector('[data-expand="don|${C1}"]').click()`);
    await ev(`document.querySelector('[data-don-type="MISSION"]').click()`);
    ok(await ev(`[...document.querySelectorAll('[data-rank="don"] .ss-rank-row .ss-ch-name-text')].map((n) => n.textContent).join(',') === '가짜채널둘'`), "미션 칩: 미션 후원한 채널만");
    await ev(`document.querySelector('[data-don-type="all"]').click()`);

    // 채널별 구독 칩
    const subChip = async (key) => {
      await ev(`document.querySelector('[data-sub-filter="${key}"]').click()`);
      return ev(`[...document.querySelectorAll('#ssSubChannels .ss-ch-name-text')].map((n) => n.textContent).sort().join(',')`);
    };
    const subChips = await ev(`[...document.querySelectorAll('#ssSubFilter [data-sub-filter]')].map((b) => b.dataset.subFilter + ':' + b.querySelector('.ss-chip-count').textContent)`);
    ok(subChips.join(",") === "all:4,regular:3,gift:3,other:1", `채널별 구독 칩(채널 수): ${subChips.join(", ")}`);
    ok((await subChip("regular")) === "가짜채널둘,가짜채널셋,가짜채널하나", "정기 구독 칩: 정기 구독 개월이 있는 채널");
    ok((await subChip("gift")) === "가짜채널넷,가짜채널셋,가짜채널하나", "선물받은 구독 칩: 선물받은 구독권이 있는 채널");
    ok((await subChip("other")) === "가짜채널둘", "다른 플랫폼 칩");
    await subChip("all");

    // 채널을 펼치면 후원 목록(메시지·이모티콘·영상 링크)
    await ev(`document.querySelector('[data-expand="don|${C1}"]').click()`);
    const det = await ev(`(() => {
      const rows = [...document.querySelectorAll('[data-rank="don"] .ss-detail-row')];
      const link = document.querySelector('[data-rank="don"] .ss-video');
      return { n: rows.length, emoji: !!document.querySelector('[data-rank="don"] .ss-detail-message img.ss-emoji[alt="d_1"]'),
        link: link ? [link.href, link.target, link.rel, link.textContent] : null, badges: rows.map((r) => r.querySelector('.ss-badge').textContent),
        amounts: rows.map((r) => r.querySelector('.ss-detail-amount .ss-num').textContent) };
    })()`);
    ok(det.n === 3 && det.badges.join(",") === "채팅 후원,영상 후원,영상 후원", `펼치면 그 채널 후원 목록(${det.badges.join(", ")})`);
    ok(det.emoji, "후원 메시지의 이모티콘을 그림으로");
    ok(det.link && det.link[0] === "https://www.youtube.com/watch?v=fakevideo01" && det.link[1] === "_blank" && /noopener/.test(det.link[2]) && /YouTube/.test(det.link[3]), "영상 후원은 영상 링크(새 탭)");
    ok(det.amounts.join(",") === "1,000,5,000,7,000", "모두 보기 중에는 펼친 목록 금액도 보인다");
    ok(await until(`(() => { const t = [...document.querySelectorAll('[data-rank="don"] .ss-video-thumb img')].map((i) => i.src); return t.includes('https://i.ytimg.com/vi/fakevideo01/mqdefault.jpg') && t.includes('https://video-phinf.pstatic.net/fake/clip.jpg'); })()`), "영상 후원 썸네일: YouTube 는 영상 ID 로, 클립은 상세 API 로");
    ok(clipDetailCalls === 1 && (await ev(`[...document.querySelectorAll('[data-rank="don"] .ss-video-text small')].some((n) => n.textContent === '가짜 클립 제목')`)), "클립 제목을 붙이고 상세는 한 번만 받는다");
    await ev(`document.querySelector('[data-expand="giftRecv|${C1}"]').click()`);
    ok(await ev(`[...document.querySelectorAll('[data-rank="giftRecv"] .ss-detail-row .ss-tag')].map((t) => t.textContent).sort().join(',') === '보낸 사람: 가짜보낸이,익명으로 받음'`), "받은 구독권 목록에 보낸 사람·익명 표시");

    // 채널별 구독 카드
    const cards = await ev(`[...document.querySelectorAll('#ssSubChannels .ss-ch')].map((c) => ({ name: c.querySelector('.ss-ch-name-text').textContent, status: c.querySelector('.ss-status').textContent, formula: c.querySelector('.ss-formula').textContent, mark: !!c.querySelector('.ss-mark[data-cheese-mark]') }))`);
    ok(JSON.stringify(cards.map((c) => c.status)) === JSON.stringify(["정기 결제 중", "해지 예약", "선물로 구독 중", "만료"]), `상태: ${cards.map((c) => c.status).join(", ")}`);
    ok(await ev(`[...document.querySelectorAll('#ssSubChannels .ss-ch')].find((c) => c.querySelector('.ss-ch-name-text').textContent === '가짜채널넷').querySelector('.ss-formula').textContent === '총 1개월 − 선물 2 = 정기 0개월'`), "2초 어긋나 두 번 저장된 같은 선물은 한 번만 센다(선물 2)");
    ok(await ev(`(() => { const warn = [...document.querySelectorAll('#ssSubChannels .ss-ch')].filter((c) => c.querySelector('.ss-formula-warn')).map((c) => c.querySelector('.ss-ch-name-text').textContent); return warn.join(',') === '가짜채널넷'; })()`), "선물받은 수가 총 개월보다 많으면 그 카드에 알린다");
    ok(await ev(`(() => { const m = document.querySelector('#ssSubChannels .ss-mark[data-cheese-mark]'); const cs = getComputedStyle(m); return cs.backgroundSize === 'contain' && /icon_partner_mark/.test(cs.backgroundImage) && m.getBoundingClientRect().width === 14; })()`), "인증 마크는 14px 안에 그림 전체(contain)");
    ok(cards[1].formula === "총 6개월 − 선물 0 − 다른 플랫폼 3 = 정기 3개월" && cards[0].formula === "총 11개월 − 선물 2 = 정기 9개월", `카드마다 계산식: ${cards[0].formula} / ${cards[1].formula}`);
    ok(cards[0].mark, "인증 마크");

    // 카드를 누르면 그 값에 든 채널 목록 창, 고르면 그 순위 줄로 가서 펼친다.
    await ev(`document.querySelector('[data-card="don.VIDEO"]').click()`);
    const modal = await ev(`({ open: !document.getElementById('ssModal').hidden, title: document.getElementById('ssModalTitle').textContent, names: [...document.querySelectorAll('#ssModalList .ss-ch-name-text')].map((n) => n.textContent), subs: [...document.querySelectorAll('#ssModalList .ss-rank-text small')].map((n) => n.textContent) })`);
    ok(modal.open && modal.title === "영상 후원 채널" && modal.names.join(",") === "가짜채널하나" && modal.subs[0] === "2회", `영상 후원 카드 → 영상 후원한 채널만(${modal.names.join(",")}, ${modal.subs.join(",")})`);
    // 목록 창의 모두 보기/가리기는 그 창에만 적용한다(열 때는 페이지 상태로 시작).
    const m0 = await ev(`({ modal: document.getElementById('ssRevealAllModal').textContent.trim(), head: document.getElementById('ssRevealAll').textContent.trim(), inHead: !!document.getElementById('ssRevealAllModal').closest('.ss-modal-head') })`);
    ok(m0.inHead && m0.modal === m0.head, `목록 창 머리에 모두 보기/가리기, 열 때는 페이지 상태(${m0.modal})`);
    await ev(`document.getElementById('ssRevealAllModal').click()`);
    const m1 = await ev(`({ modal: document.getElementById('ssRevealAllModal').textContent.trim(), head: document.getElementById('ssRevealAll').textContent.trim(), rows: [...document.querySelectorAll('#ssModalList .ss-secret')].map((b) => b.classList.contains('is-shown')), page: [...document.querySelectorAll('#ssBody .ss-secret')].filter((b) => b.classList.contains('is-shown')).length })`);
    ok(m1.modal !== m0.modal && m1.head === m0.head && m1.rows.every((v) => v === (m1.modal === "모두 가리기")), `창 버튼은 창 목록만 바꾼다(창 ${m1.modal}, 페이지 머리 ${m1.head})`);
    ok(m0.head === "모두 가리기" ? m1.page > 0 : m1.page === 0, "페이지의 값은 그대로");
    await ev(`document.getElementById('ssRevealAllModal').click()`);
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    ok(await ev(`document.getElementById('ssModal').hidden`), "Esc 로 닫는다");
    await ev(`document.querySelector('[data-card="spend"]').click()`);
    const spendModal = await ev(`[...document.querySelectorAll('#ssModalList .ss-modal-row')].map((r) => r.querySelector('.ss-ch-name-text').textContent + ':' + r.querySelector('small').textContent)`);
    ok(spendModal.length === 3 && spendModal[0].startsWith("가짜채널둘:정기 3개월(추정) · 선물 3개"), `구독에 쓴 비용 → 정기·선물 채널(${spendModal.join(" | ")})`);
    // 종류 카드 목록에서 고르면 그 종류 칩으로 바뀐다.
    await ev(`document.querySelector('[data-card="don.VIDEO"]').click()`);
    await ev(`document.querySelector('#ssModalList [data-goto^="rank:don:VIDEO|"]').click()`);
    ok(await ev(`document.querySelector('[data-don-type="VIDEO"]').getAttribute('aria-pressed') === 'true' && document.querySelector('[data-expand="don|${C1}"]').getAttribute('aria-expanded') === 'true'`), "영상 후원 카드 목록에서 고르면 영상 칩으로 그 채널을 펼친다");
    await ev(`document.querySelector('[data-expand="don|${C1}"]').click()`);
    await ev(`document.querySelector('[data-don-type="all"]').click()`);
    await ev(`document.querySelector('[data-card="giftRecv"]').click()`);
    await ev(`document.querySelector('#ssModalList [data-goto="rank:giftRecv|${C4}"]').click()`);
    ok(await ev(`document.getElementById('ssModal').hidden && document.querySelector('[data-expand="giftRecv|${C4}"]').getAttribute('aria-expanded') === 'true'`), "목록에서 채널을 고르면 창을 닫고 그 순위 줄을 펼친다");

    // 순위 펼치기: 순위별 '모두 펼치기'와 막대의 '순위 모두 펼치기'
    await ev(`document.querySelector('[data-rank-all="don"]').click()`);
    ok(await ev(`[...document.querySelectorAll('[data-rank="don"] .ss-rank-head')].every((h) => h.getAttribute('aria-expanded') === 'true') && document.querySelector('[data-rank-all="don"]').textContent === '모두 접기'`), "순위별 모두 펼치기");
    await ev(`document.getElementById('ssExpandAll').click()`);
    ok(await ev(`[...document.querySelectorAll('.ss-rank-head')].every((h) => h.getAttribute('aria-expanded') === 'true') && document.getElementById('ssExpandAll').textContent.trim() === '순위 모두 접기'`), "막대의 '순위 모두 펼치기'는 세 순위를 한 번에 펼친다");
    await ev(`document.getElementById('ssExpandAll').click()`);
    ok(await ev(`[...document.querySelectorAll('.ss-rank-head')].every((h) => h.getAttribute('aria-expanded') === 'false') && !document.querySelector('.ss-detail')`), "다시 누르면 모두 접는다");

    // 기간 막대 고정·바로가기·맨 위로
    await ev(`window.scrollTo(0, document.getElementById('ssSecRecv').offsetTop)`);
    await wait(300);
    const sticky = await ev(`({ top: Math.round(document.getElementById('ssPeriodBar').getBoundingClientRect().top), stuck: document.getElementById('ssPeriodBar').classList.contains('is-stuck'), fab: document.getElementById('ssFabTop').classList.contains('is-shown'), nav: [...document.querySelectorAll('#ssSectionNav button')].map((b) => b.textContent), navShown: getComputedStyle(document.getElementById('ssSectionNav')).display !== 'none' })`);
    ok(sticky.top === 0 && sticky.stuck, `스크롤해도 기간 막대가 위에 붙는다(top ${sticky.top})`);
    ok(sticky.navShown && sticky.nav.join(",") === "후원,구독에 쓴 비용,받은 구독권,채널별 구독", `섹션 바로가기(${sticky.nav.join(",")})`);
    ok(sticky.fab, "내려가면 맨 위로 버튼");
    for (const width of [1100, 1320, 1600]) {
      await call("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false }, s);
      await wait(150);
      const g = await ev(`(() => { const nav = document.getElementById('ssSectionNav').getBoundingClientRect(); const body = document.querySelector('.ss-shell').getBoundingClientRect(); const pad = parseFloat(getComputedStyle(document.querySelector('.ss-shell')).paddingRight); return { gap: Math.round(nav.left - (body.right - pad)), right: Math.round(nav.right), vw: document.documentElement.clientWidth }; })()`);
      ok(g.gap >= 16 && g.right <= g.vw, `${width}px: 바로가기가 본문에서 ${g.gap}px 떨어지고 화면 안(${g.right} ≤ ${g.vw})`);
    }
    await call("Emulation.clearDeviceMetricsOverride", {}, s);
    await wait(150);
    await ev(`document.querySelector('[data-period="week"]').click()`);
    ok(await ev(`document.querySelector('#ssDonTitle small').textContent === '이번 주' && Math.round(document.getElementById('ssPeriodBar').getBoundingClientRect().top) === 0`), "붙은 막대에서 바로 기간을 바꾼다");
    await ev(`document.querySelector('[data-period="all"]').click()`);
    await ev(`document.querySelector('#ssSectionNav [data-nav-for="ssSecSubs"]').click()`);
    ok(await until(`Math.abs(document.getElementById('ssSecSubs').getBoundingClientRect().top - 64) < 40 || window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2`), "바로가기로 그 섹션에 간다(고정 막대만큼 띄움)");
    await ev(`document.getElementById('ssFabTop').click()`);
    ok(await until(`window.scrollY === 0`), "맨 위로");

    // 테마: 설정·채팅 리캡과 같은 저장값.
    const theme0 = await ev(`document.documentElement.dataset.theme`);
    await ev(`document.getElementById('ssTheme').click()`);
    const theme1 = await ev(`({ theme: document.documentElement.dataset.theme, saved: localStorage.getItem('cheeseSearchTheme'), bg: getComputedStyle(document.body).backgroundColor, pressed: document.getElementById('ssTheme').getAttribute('aria-pressed') })`);
    ok(theme1.theme !== theme0 && theme1.saved === theme1.theme, `테마 버튼으로 바꾸고 공용 값에 저장(${theme0} → ${theme1.theme})`);
    ok(theme1.theme !== "dark" || (theme1.bg !== "rgb(255, 255, 255)" && theme1.pressed === "true"), `다크면 배경이 어둡다(${theme1.bg})`);
    await ev(`document.getElementById('ssTheme').click()`);
    ok(await ev(`document.documentElement.dataset.theme === '${theme0}'`), "다시 누르면 돌아간다");

    // 다른 탭에 다녀오면 다시 가린다.
    await ev(`(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; })()`);
    ok(await ev(`[...document.querySelectorAll('.ss-secret')].every((b) => !b.classList.contains('is-shown')) && document.getElementById('ssRevealAll').textContent.trim() === '모두 보기'`), "탭을 떠나면 모두 다시 가린다");

    // 기간 표
    await ev(`document.querySelector('[data-ss-view="table"]').click()`);
    const tbl = await ev(`({
      cards: document.getElementById('ssCards').hidden, tables: !document.getElementById('ssTables').hidden, chips: document.getElementById('ssPeriodBar').hidden,
      saved: localStorage.getItem('cheeseSupportStatsView'),
      head: [...document.querySelectorAll('[data-table="don"] thead th')].map((t) => t.firstChild.textContent),
      regRow: [...document.querySelectorAll('[data-table="spend"] tbody tr')[0].children].map((td) => td.querySelector('.ss-secret') ? 'secret' : td.textContent),
    })`);
    ok(tbl.cards && tbl.tables && tbl.chips && tbl.saved === "table", "버튼으로 기간 표로 바꾸고 기억한다");
    ok(JSON.stringify(tbl.head) === JSON.stringify(["후원", "이번 주", "이번 달", "올해", "누적"]), "표 머리: 이번 주·이번 달·올해·누적");
    ok(tbl.regRow.slice(1).join(",") === "–,–,–,secret", `정기 구독은 누적 칸에만 값(${tbl.regRow.slice(1).join(",")})`);
    ok(await ev(`[...document.querySelectorAll('#ssSectionNav button')].map((b) => b.textContent).join(',') === '기간 표,채널별 구독'`), "기간 표 보기의 바로가기");
    await call("Page.reload", {}, s);
    ok(await until(`!document.getElementById('ssBody').hidden && !document.getElementById('ssTables').hidden`), "다시 열면 기간 표로 연다");
    await ev(`document.querySelector('[data-ss-view="cards"]').click()`);

    // 가져오기: 채팅 리캡 가져오기 모달을 창으로 띄우고, 닫히면 다시 읽는다.
    ok(await ev(`document.getElementById('ssImportNotice').hidden`), "가져온 내역이 있으면 안내를 감춘다");
    await ev(`document.getElementById('ssImport').click()`);
    ok(await ev(`(() => { const f = document.querySelector('iframe.ss-embed'); return !!f && f.src.endsWith('chatRecap.html?embed=donation'); })()`), "내역 가져오기는 채팅 리캡 가져오기 창을 띄운다");
    await ev(`window.postMessage({ source: 'cheese-chat-recap-embed', type: 'close' }, location.origin)`);
    ok(await until(`!document.querySelector('iframe.ss-embed')`), "창이 닫히면 걷어 낸다");

    // 구독 정보를 못 받으면 정기 구독은 '불러오지 못함', 합계는 선물만.
    subsFail = true;
    await ev(`document.getElementById('ssRefresh').click()`);
    ok(await until(`!document.getElementById('ssSubError').hidden && document.querySelector('[data-slot="reg.months"]').textContent === '불러오지 못함'`), "구독 정보를 못 받으면 알리고 정기 구독을 비운다");

    // 좁은 화면에서 가로 넘침이 없다.
    await call("Emulation.setDeviceMetricsOverride", { width: 390, height: 800, deviceScaleFactor: 1, mobile: true }, s);
    await wait(200);
    const wide = await ev(`[...document.querySelectorAll('body *')].filter((n) => n.getBoundingClientRect().right > 391 && !n.closest('.ss-table-wrap')).slice(0, 4).map((n) => n.tagName + '.' + n.className + ':' + Math.round(n.getBoundingClientRect().right)).join(' | ')`);
    ok(await ev(`document.documentElement.scrollWidth <= 390`), `폰 폭에서 가로 넘침 없음(${await ev("document.documentElement.scrollWidth")}px)${wide ? ` ${wide}` : ""}`);
    await call("Emulation.clearDeviceMetricsOverride", {}, s);

    subsFail = false;
    // 한 채널만 보기(?channel=): 채팅 프로필 팝업에서 연다.
    await call("Page.navigate", { url: `chrome-extension://${extId}/supportStats.html?channel=${C2}` }, s);
    ok(await until(`!document.getElementById('ssBody').hidden && !document.getElementById('ssChannelBar').hidden && /가짜채널둘/.test(document.getElementById('ssChannelBar').textContent)`), "?channel= 이면 그 채널만 보는 중이라고 머리 아래에 알린다");
    const one = await ev(`({ don: document.querySelector('[data-slot="don.total"] .ss-secret').dataset.value, subs: [...document.querySelectorAll('#ssSubChannels .ss-ch-name-text')].map((n) => n.textContent), ranks: [...document.querySelectorAll('.ss-rank-row .ss-ch-name-text')].map((n) => n.textContent), title: document.title })`);
    const c2Don = counted.filter((r) => r.c === C2 && r.d.kind === "DONATION").reduce((a, r) => a + r.d.amount, 0);
    ok(one.don === String(c2Don) && one.subs.join(",") === "가짜채널둘" && one.ranks.every((n) => n === "가짜채널둘") && /가짜채널둘/.test(one.title), `그 채널 후원·구독만(${JSON.stringify(one)})`);
    await ev(`document.querySelector('[data-clear-channel]').click()`);
    ok(await until(`document.getElementById('ssChannelBar').hidden && location.search === '' && document.querySelectorAll('#ssSubChannels .ss-ch').length === 4`), "'전체 채널 보기'로 주소의 채널을 지우고 전체를 다시 그린다");

    // 채팅 프로필 팝업: '이 채널에서 내가 친 채팅' 바로 아래 '이 채널에서 내 후원·구독'(content.js)
    const contentSrc = read("src/content.js");
    const sliceFn = (name) => {
      const at = contentSrc.search(new RegExp(`\n  (?:async )?function ${name}\\(`));
      return contentSrc.slice(at, contentSrc.indexOf("\n  }\n", at) + 4);
    };
    const manifest = JSON.parse(read("manifest.json"));
    const war = manifest.web_accessible_resources.flatMap((w) => w.resources);
    ok(["supportStats.html", "src/supportStats.js", "src/supportStats.css"].every((f) => war.includes(f)), "치지직 페이지에서 열 수 있게 web_accessible_resources 에 넣는다");
    const storeSrc = read("src/chatRecapStore.js");
    const monthItems = {};
    for (const [key, value] of Object.entries(seed)) if (key.startsWith(`chatRecap:${ACC}:${C2}:`)) monthItems[key] = value;
    await call("Page.navigate", { url: "about:blank" }, s);
    await wait(300);
    const pop = await ev(`(async () => {
      ${storeSrc}
      document.body.innerHTML = '<div role="alertdialog"><div class="_title_x">사용 중인 프로필</div><div id="popup_contents">' +
        '<div class="_box_x"><div class="_row_x">구독</div><div class="_row_x">팔로우</div><div class="_power_wrapper_x">파워</div></div></div></div>';
      window.__opened = '';
      window.open = (url) => { window.__opened = url; };
      const chrome = { runtime: { getURL: (p) => 'chrome-extension://test/' + p } };
      const CHAT_RECAP_STORE_API = globalThis.CheeseChatRecapStore;
      const data = ${JSON.stringify(monthItems)};
      const chatHistoryStore = () => ({ get: async (keys) => Object.fromEntries([].concat(keys).filter((k) => k in data).map((k) => [k, data[k]])) });
      const chatRecapMonthKeysForChannel = () => Object.keys(data);
      const chatRecapOn = true;
      const RECAP_DIALOG_ROW_CLASS = "cheese-recap-profile-row";
      const SUPPORT_PROFILE_ROW_CLASS = "cheese-support-profile-row";
      const currentClipVaultAccountId = () => '${ACC}';
      const currentLiveChannelId = () => '${C2}';
      const countLiveRecapForChannel = async () => 7;
      const showRecapInDialog = async () => {};
      ${sliceFn("findProfileDialog")}
      ${sliceFn("openSupportStatsPage")}
      ${sliceFn("countSupportRecapForChannel")}
      ${sliceFn("ensureRecapProfileRow")}
      await ensureRecapProfileRow();
      await new Promise((r) => setTimeout(r, 50));
      const rows = [...document.querySelectorAll('._box_x > *')].map((n) => n.className.includes('support') ? 'support' : n.className.includes('recap') ? 'recap' : n.textContent);
      const support = document.querySelector('.cheese-support-profile-row');
      const text = support.textContent.replace(/\\s+/g, ' ').trim();
      support.querySelector('[data-support-more]').click();
      return { rows, text, sameClass: support.classList.contains('_row_x'), opened: window.__opened };
    })()`);
    const c2Count = counted.filter((r) => r.c === C2 && r.d.kind !== "SUBSCRIPTION").reduce((a, r) => a + (r.d.kind === "GIFT_SENT" ? r.d.quantity : 1), 0);
    ok(pop.rows.join(",") === "구독,팔로우,recap,support,파워" && pop.sameClass, `프로필 팝업: 내 채팅 줄 바로 아래 치지직 줄 모양으로(${pop.rows.join(",")})`);
    ok(pop.text === `이 채널에서 내 후원·구독 ${c2Count}건 보기` && pop.opened === `chrome-extension://test/supportStats.html?channel=${C2}`, `개수와 '보기'는 이 채널만 보이게 통계를 연다(${pop.text} → ${pop.opened})`);
    ok(errors.length === 0, `페이지 오류 없음${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  } catch (error) {
    console.log("  FAIL 예외", error.message);
    failed += 1;
  } finally {
    cleanup();
    console.log(failed ? `\n${failed} FAIL` : "\nALL PASS");
    process.exit(failed ? 1 : 0);
  }
})();
