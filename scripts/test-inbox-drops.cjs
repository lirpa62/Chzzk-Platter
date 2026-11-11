// 수신함 '드롭스' 탭(inboxDrops.js): 가짜 수신함(game.naver.com/notify)에서 실제 탭 스크립트를 돌린다.
//  - 켰을 때만 탭을 붙이고, 커뮤니티 소식 → 통나무파워 → 드롭스 차례를 지킨다
//  - 최신 획득·도전 중 표시가 네이버 게임 프로필 드롭스 화면의 규칙과 같다
//  - 읽기 전용: 쿠폰 코드(coupon-code)·신청(claim PUT) 요청을 한 번도 보내지 않는다
//  - 다른 탭을 누르면 서로 내려간다
// 응답의 보상·게임 이름은 지어낸 값이다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const helper = read("src/inboxSkeleton.js");
const tabScripts = ["src/inboxCommunity.js", "src/inboxLogPower.js", "src/inboxDrops.js"].map(read);
const css = ["src/inboxCommunity.css", "src/inboxLogPower.css", "src/inboxDrops.css"].map(read).join("\n");

const campaign = (no, extra = {}) => ({
  campaignNo: no, title: `테스트 캠페인 ${no}`, state: "RUNNING", serviceId: "test",
  startDate: "2026-01-01 00:00:00", endDate: "2099-01-01 00:00:00", claimEndDate: "2999-02-28 23:59:59", ...extra,
});
const base = (no, extra) => ({
  rewardNo: no, campaignNo: extra.campaign.campaignNo, imageUrl: "https://nng-phinf.pstatic.net/test/reward.png",
  title: `보상 ${no}`, conditionType: "TIME_BASED", conditionForMinutes: 180,
  categoryType: "GAME", categoryId: "Test_Game", categoryValue: "테스트 게임", ...extra,
});
const CLAIMS = [
  base(1, { rewardType: "CODE_FIRST_COME", fulfillmentState: "COMPLIED", createdDate: "2026-10-20 21:02:02",
    codeEndDate: "2099-11-14 23:59:59", campaign: campaign(901, { state: "TERMINATED" }) }),
  base(2, { rewardType: "CODE_FIRST_COME", fulfillmentState: "COMPLIED", createdDate: "2026-09-01 10:00:00",
    codeEndDate: "2020-01-01 23:59:59", campaign: campaign(902, { state: "TERMINATED" }) }),
  base(3, { rewardType: "IN_APP", fulfillmentState: "COMPLIED", conditionForMinutes: 120, createdDate: "2026-10-13 02:34:05",
    campaign: campaign(903, { state: "TERMINATED", claimEndDate: "2020-11-04 23:59:59" }) }),
  base(4, { rewardType: "IN_APP", fulfillmentState: "REQUESTED", conditionForMinutes: 90, createdDate: "2026-10-13 02:04:05",
    campaign: campaign(904, { state: "TERMINATED", claimEndDate: "2099-11-04 23:59:59" }) }),
  base(5, { rewardType: "IN_APP", fulfillmentState: "COMPLIED", conditionForMinutes: 30, createdDate: "2026-10-12 01:00:00",
    title: "<img src=x onerror=alert(1)>", campaign: campaign(905, { claimEndDate: "2099-12-31 23:59:59" }) }),
];
const CHALLENGES = [
  base(11, { rewardType: "IN_APP", conditionForMinutes: 120, accumWatchMinutes: 12, campaign: campaign(911) }),
  base(12, { rewardType: "CODE_LOTTERY", conditionForMinutes: 60, accumWatchMinutes: 60, challengeStatus: "NOT_WON",
    codeTotalCount: 550, codeRemainingCount: 0, campaign: campaign(912, { state: "TERMINATED" }) }),
  base(13, { rewardType: "CODE_FIRST_COME", conditionForMinutes: 60, accumWatchMinutes: 10,
    codeTotalCount: 150, codeRemainingCount: 0, campaign: campaign(913) }),
  base(14, { rewardType: "CODE_FIRST_COME", conditionForMinutes: 60, accumWatchMinutes: 30,
    codeTotalCount: 1500, codeRemainingCount: 1234, campaign: campaign(914) }),
  base(15, { rewardType: "CODE_LOTTERY", conditionForMinutes: 60, accumWatchMinutes: 60, challengeStatus: "DRAWING_WAITING",
    codeTotalCount: 100, campaign: campaign(915) }),
];

const pageFor = (hidden, theme) => `<!doctype html><html><head><meta charset="utf-8"><style>
body { margin: 0; font-family: sans-serif; } #root { display: flex; flex-direction: column; height: 100vh; }
._tabs { display: flex; list-style: none; margin: 0; padding: 0 10px; } ._tab_btn { padding: 10px 15px; font-size: 18px; border: 0; background: none; }
._tab_btn[aria-selected="true"] { font-weight: 700; } ._section { flex: 1 1 auto; display: block; }
${theme === "dark" ? "body { background: #141517; color: #fff; }" : ""}
${css}</style></head><body>
<div id="root"><div class="_container"></div></div>
<script>
  window.__store = { cheeseFeatureHidden: ${JSON.stringify(hidden)} };
  window.chrome = {
    runtime: { getURL: (p) => p },
    storage: {
      local: {
        get: async (keys) => { const out = {}; for (const k of [].concat(keys || [])) if (k in window.__store) out[k] = window.__store[k]; return out; },
        set: async (obj) => { Object.assign(window.__store, obj); },
      },
      onChanged: { addListener() {} },
    },
  };
</script>
<script>${helper.replace(/<\/script>/g, "<\\/script>")}</script>
</body></html>`;
const REAL_TABS = '<ul role="tablist" class="_tabs"><li class="_tab_item"><button role="tab" class="_tab_btn" aria-selected="true">알림</button></li>' +
  '<li class="_tab_item"><button role="tab" class="_tab_btn">게임사 메시지</button></li></ul><section class="_section">알림 목록</section>';

const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-inbox-drops-"));
const browser = spawn(process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [
  "--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-pipe", `--user-data-dir=${dir}`,
], { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
let buffer = "", seq = 0;
const pending = new Map();
const listeners = [];
browser.stdio[4].on("data", (chunk) => {
  buffer += chunk;
  for (let end; (end = buffer.indexOf("\0")) >= 0;) {
    const raw = buffer.slice(0, end);
    buffer = buffer.slice(end + 1);
    if (!raw) continue;
    const msg = JSON.parse(raw);
    if (msg.method) { listeners.forEach((fn) => fn(msg)); continue; }
    const job = pending.get(msg.id);
    if (!job) continue;
    pending.delete(msg.id);
    if (msg.error) job.reject(Error(JSON.stringify(msg.error))); else job.resolve(msg.result);
  }
});
const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
const ok = (cond, label) => {
  console.log((cond ? "  PASS " : "  FAIL ") + label);
  if (!cond) failed += 1;
};
const deadline = setTimeout(() => { console.log("  FAIL 시간 초과"); browser.kill("SIGTERM"); process.exit(1); }, 60000);

async function open({ hidden, theme = "light", failClaims = false }) {
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const command = (m, p) => call(m, p, sessionId);
  const evaluate = async (expression) => {
    const r = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const requests = [];
  const cors = [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "https://game.naver.com" },
    { name: "Access-Control-Allow-Credentials", value: "true" }];
  listeners.push(async (msg) => {
    if (msg.method !== "Fetch.requestPaused" || msg.sessionId !== sessionId) return;
    const { requestId, request } = msg.params;
    requests.push(`${request.method} ${request.url}`);
    const json = (obj, code = 200) => command("Fetch.fulfillRequest", { requestId, responseCode: code, responseHeaders: cors,
      body: Buffer.from(JSON.stringify(obj)).toString("base64") });
    if (request.url.startsWith("https://game.naver.com/notify")) {
      await command("Fetch.fulfillRequest", { requestId, responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
        body: Buffer.from(pageFor(hidden, theme)).toString("base64") });
    } else if (request.url.includes("getUserStatus")) {
      await json({ content: { userIdHash: "a".repeat(32) } });
    } else if (request.url.endsWith("/drops/rewards/claims")) {
      await (failClaims ? json({ code: 500 }, 500) : json({ code: 200, content: { claimList: CLAIMS } }));
    } else if (request.url.endsWith("/drops/rewards/challenges")) {
      await json({ code: 200, content: { challengeList: CHALLENGES } });
    } else {
      await command("Fetch.fulfillRequest", { requestId, responseCode: 404, body: "" });
    }
  });
  await command("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await command("Emulation.setDeviceMetricsOverride", { width: 560, height: 760, deviceScaleFactor: 1, mobile: false });
  await command("Page.enable");
  await command("Page.navigate", { url: `https://game.naver.com/notify?theme=${theme}` });
  await sleep(300);
  await evaluate(`document.querySelector('._container').innerHTML = ${JSON.stringify(REAL_TABS)}; true`);
  await evaluate(`${JSON.stringify(tabScripts)}.forEach((src) => (0, eval)(src)); true`);
  await sleep(700);
  return { evaluate, requests, command, close: () => call("Target.closeTarget", { targetId }) };
}

const tabOrder = (t) => t.evaluate(`[...document.querySelector('[role="tablist"]').children].map((li) =>
  li.getAttribute('data-cheese-skeleton-tab') ? 'bar:' + li.getAttribute('data-cheese-skeleton-tab') : li.textContent.trim()).join(',')`);
const rows = (t) => t.evaluate(`[...document.querySelectorAll('#cheese-inbox-drops-section .cheese-inbox-drops-item')].map((li) => {
  const s = li.querySelector('.cheese-inbox-drops-status');
  return { name: li.querySelector('.cheese-inbox-drops-name').textContent, desc: [...li.querySelectorAll('.cheese-inbox-drops-desc')].map((d) => d.textContent),
    date: li.querySelector('.cheese-inbox-drops-date')?.textContent || '', status: s?.textContent || '', tag: s?.tagName || '',
    href: s?.getAttribute('href') || '', target: s?.getAttribute('target') || '', soldOut: !!li.querySelector('.cheese-inbox-drops-soldout'),
    injected: !!li.querySelector('.cheese-inbox-drops-name img') };
})`);

(async () => {
  try {
    // ── 기본(꺼짐): 탭을 붙이지 않고 드롭스 요청도 없다 ──
    {
      const t = await open({ hidden: { inboxLogPower: false } });
      const order = await tabOrder(t);
      ok(order === "알림,게임사 메시지,통나무파워", `기본은 드롭스 탭이 없다 (${order})`);
      ok(!t.requests.some((u) => u.includes("/drops/")), "꺼져 있으면 드롭스 요청을 보내지 않는다");
      await t.close();
    }

    // ── 켬: 탭 차례와 최신 획득 ──
    const t = await open({ hidden: { inboxCommunityNews: false, inboxLogPower: false, inboxDrops: false } });
    const order = await tabOrder(t);
    ok(order === "알림,게임사 메시지,커뮤니티 소식,통나무파워,드롭스", `켜면 커뮤니티 소식 → 통나무파워 → 드롭스 차례로 붙는다 (${order})`);
    ok(!t.requests.some((u) => u.includes("/drops/")), "탭을 열기 전에는 드롭스 목록을 받지 않는다");

    await t.evaluate("document.getElementById('cheese-inbox-drops-tab').click(); true");
    await sleep(400);
    const latest = await rows(t);
    const byName = Object.fromEntries(latest.map((r) => [r.name, r]));
    ok(latest.length === 5, `최신 획득 5개 (${latest.length})`);
    const r1 = byName["보상 1"];
    ok(r1 && r1.status === "드롭스 확인하기" && r1.href === "https://game.naver.com/profile#drops" && r1.target === "_blank" &&
      /2099\.11\.14까지 사용 가능/.test(r1.date) && r1.desc.includes("드롭스 방송 3시간 시청") && r1.desc.includes("2026.10.20 달성"),
      `코드 보상: 사용 기한과 '드롭스 확인하기'(프로필 드롭스 화면 링크) ${JSON.stringify(r1)}`);
    ok(byName["보상 2"]?.status === "사용 기간 만료" && byName["보상 2"].tag === "EM", `사용 기한이 지난 코드는 '사용 기간 만료' ${JSON.stringify(byName["보상 2"])}`);
    ok(byName["보상 3"]?.status === "신청 기간 만료" && /2020\.11\.04까지 신청 가능/.test(byName["보상 3"].date),
      `신청 기한이 지난 게임 안 보상은 '신청 기간 만료' ${JSON.stringify(byName["보상 3"])}`);
    ok(byName["보상 4"]?.status === "드롭스 신청 완료" && byName["보상 4"].date === "", `신청한 보상은 '드롭스 신청 완료', 기한은 쓰지 않는다 ${JSON.stringify(byName["보상 4"])}`);
    const injected = latest.find((r) => r.name.includes("onerror"));
    ok(injected && !injected.injected && injected.status === "드롭스 신청하기" && injected.href === "https://game.naver.com/profile#drops",
      `제목의 태그는 글자로 보이고, 신청은 프로필 링크로만 ${JSON.stringify(injected)}`);
    ok(!latest.some((r) => /2999/.test(r.date)), "기한 없음(2999년)은 날짜를 쓰지 않는다");
    const noteText = () => t.evaluate(`document.querySelector('#cheese-inbox-drops-section .cheese-inbox-drops-note')?.textContent || ''`);
    ok(await noteText() === "최근 6개월 내 획득한 내역만 노출됩니다.", "최신 획득에는 6개월 안내를 붙인다");

    // ── 도전 중 ──
    await t.evaluate("document.querySelector('[data-drops-subtab=\"challenge\"]').click(); true");
    await sleep(400);
    const ch = Object.fromEntries((await rows(t)).map((r) => [r.name, r]));
    ok(await noteText() === "", "도전 중에는 6개월 안내를 붙이지 않는다");
    const r11 = ch["보상 11"];
    ok(r11?.date === "1시간 48분 남음" && r11.status === "드롭스 방송 보러가기" &&
      r11.href === "https://chzzk.naver.com/category/GAME/Test_Game/lives#drops_911" && r11.target === "_top",
      `진행 중: 남은 시간과 그 카테고리 드롭스 방송 링크(지금 탭) ${JSON.stringify(r11)}`);
    ok(ch["보상 12"]?.status === "미당첨" && ch["보상 12"].date === "" && ch["보상 12"].desc.includes("총 550개"), `추첨 미당첨 ${JSON.stringify(ch["보상 12"])}`);
    ok(ch["보상 13"]?.status === "도전 마감" && ch["보상 13"].soldOut && ch["보상 13"].date === "", `선착순이 다 나가면 '조기 소진'·'도전 마감' ${JSON.stringify(ch["보상 13"])}`);
    ok(ch["보상 14"]?.date === "0시간 30분 남음" && ch["보상 14"].desc.includes("1,234개 남음 / 총 1,500개"),
      `선착순 진행 중: 남은 개수 ${JSON.stringify(ch["보상 14"])}`);
    ok(ch["보상 15"]?.date === "추첨 대기중" && ch["보상 15"].status === "드롭스 방송 보러가기", `추첨 대기 ${JSON.stringify(ch["보상 15"])}`);

    // ── 읽기 전용 ──
    const drops = t.requests.filter((u) => u.includes("/drops/"));
    ok(drops.length === 2 && drops.every((u) => u.startsWith("GET ")) && !drops.some((u) => /coupon-code|\/claim$/.test(u)),
      `GET claims·challenges 두 번만, 쿠폰 코드·신청 요청 없음 ${JSON.stringify(drops)}`);
    await t.evaluate("document.querySelector('[data-drops-subtab=\"latest\"]').click(); true");
    await sleep(200);
    ok(t.requests.filter((u) => u.includes("/drops/")).length === 2, "1분 안에 칸을 다시 열면 다시 받지 않는다");
    await t.evaluate("document.querySelector('.cheese-inbox-drops-refresh').click(); true");
    await sleep(300);
    ok(t.requests.filter((u) => u.endsWith("/claims")).length === 2, "새로고침은 다시 받는다");

    // ── 탭 전환 ──
    const state = () => t.evaluate(`({ drops: document.getElementById('cheese-inbox-drops-section').classList.contains('is-active'),
      log: document.getElementById('cheese-inbox-logpower-section')?.classList.contains('is-active'),
      native: getComputedStyle(document.querySelector('._section')).display !== 'none',
      sel: [...document.querySelectorAll('[role=tab][aria-selected=true]')].map((b) => b.textContent).join(',') })`);
    let s = await state();
    ok(s.drops && !s.native && s.sel === "드롭스", `드롭스 탭이 보이고 치지직 섹션은 숨는다 ${JSON.stringify(s)}`);
    await t.evaluate("document.getElementById('cheese-inbox-logpower-tab').click(); true");
    await sleep(150);
    s = await state();
    ok(!s.drops && s.log, `통나무파워 탭을 누르면 드롭스가 내려간다 ${JSON.stringify(s)}`);
    await t.evaluate("document.getElementById('cheese-inbox-drops-tab').click(); true");
    await sleep(150);
    s = await state();
    ok(s.drops && !s.log, `드롭스 탭을 누르면 통나무파워가 내려간다 ${JSON.stringify(s)}`);
    await t.evaluate("document.querySelector('._tab_btn').click(); true");
    await sleep(150);
    s = await state();
    ok(!s.drops && s.native, `치지직 탭을 누르면 드롭스가 내려가고 치지직 섹션이 돌아온다 ${JSON.stringify(s)}`);
    // 가짜 치지직 탭은 React 처럼 이미 선택된 탭을 다시 눌러도 aria-selected 를 되돌리지 않는다.
    ok(s.sel === "알림", `돌아온 치지직 '알림' 탭에 선택 표시(색·밑줄)가 돌아온다(${s.sel || "없음"})`);
    await t.evaluate("document.getElementById('cheese-inbox-logpower-tab').click(); true");
    await sleep(150);
    await t.evaluate("document.querySelector('._tab_btn').click(); true");
    await sleep(150);
    s = await state();
    ok(!s.log && s.sel === "알림", `통나무파워에서 돌아와도 '알림' 탭 선택 표시가 돌아온다(${s.sel || "없음"})`);

    await t.evaluate("document.getElementById('cheese-inbox-drops-tab').click(); true");
    await sleep(200);
    const shot = await t.command("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(dir, "drops-light.png"), Buffer.from(shot.data, "base64"));
    await t.close();

    // ── 다크·실패 ──
    const d = await open({ hidden: { inboxDrops: false }, theme: "dark", failClaims: true });
    await d.evaluate("document.getElementById('cheese-inbox-drops-tab').click(); true");
    await sleep(400);
    const err = await d.evaluate(`({ text: document.querySelector('.cheese-inbox-drops-empty p')?.textContent || '',
      retry: !!document.querySelector('.cheese-inbox-drops-retry'), dark: document.getElementById('cheese-inbox-drops-section').classList.contains('is-dark') })`);
    ok(err.text === "드롭스 목록을 불러오지 못했습니다." && err.retry && err.dark, `받기에 실패하면 안내와 다시 시도 ${JSON.stringify(err)}`);
    await d.evaluate("document.querySelector('[data-drops-subtab=\"challenge\"]').click(); true");
    await sleep(400);
    const darkShot = await d.command("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(dir, "drops-dark.png"), Buffer.from(darkShot.data, "base64"));
    await d.close();
    console.log(`  screenshots: ${dir}`);
  } catch (error) {
    console.log("  FAIL " + (error?.stack || error));
    failed += 1;
  } finally {
    clearTimeout(deadline);
    browser.kill("SIGTERM");
    console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
    process.exit(failed ? 1 : 0);
  }
})();
