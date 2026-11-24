// 수신함 '방송 변경' 탭(inboxLiveChange.js): 가짜 수신함(game.naver.com/notify)에서 실제 탭 스크립트를 돌린다.
//  - 켰을 때만, 로그인한 계정의 기록만, 드롭스 다음 차례에 붙는다
//  - 날짜별 목록·종류 칩·채널 거르기·고친 차례 펼치기·'확인' 시각·보관 기간
//  - 수신함을 열어 둔 동안 새 기록이 바로 보이고, 기록을 읽는 요청은 없다(확장 저장소)
// 채널·방제는 지어낸 값이다.
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const helper = read("src/inboxSkeleton.js");
const tabScripts = ["src/inboxCommunity.js", "src/inboxLogPower.js", "src/inboxDrops.js", "src/liveChangeStore.js", "src/inboxLiveChange.js"].map(read);
const css = ["src/inboxCommunity.css", "src/inboxLogPower.css", "src/inboxDrops.css", "src/inboxLiveChange.css"].map(read).join("\n");
const ME = "a".repeat(32), OTHER = "f".repeat(32);
const C1 = "1".repeat(32), C2 = "2".repeat(32), C3 = "3".repeat(32), C4 = "4".repeat(32);

const now = Date.now();
const today = new Date(); today.setHours(12, 0, 0, 0);
const T = today.getTime() > now ? now - 60000 : today.getTime();
const DAY = 86400000;
const rec = (c, n, at, fields, extra = {}) => ({ id: `c:${c}:${at}`, c, n, img: "", at, u: at, steps: [{ at, ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.to])) }], ...fields, ...extra });
const LOG = {
  v: 1,
  accounts: {
    [ME]: [
      rec(C3, "오래된채널", T - 40 * DAY, { title: { from: "옛 방제", to: "아주 옛 방제" } }),
      rec(C2, "가상둘", T - DAY, { category: { from: "", to: "토크" } }, { approx: true }),
      rec(C1, "가상하나", T - 120000, { title: { from: "가짜 방송", to: "가짜 방송 2부!" }, category: { from: "게임", to: "토크" } }, {
        steps: [{ at: T - 300000, title: "가짜 방송 2부" }, { at: T - 240000, title: "가짜 방송 2부!" }, { at: T - 120000, category: "토크" }],
      }),
      rec(C4, "<img src=x onerror=alert(1)>", T - 60000, { title: { from: "a", to: "<b>굵게</b>" } }),
    ],
    [OTHER]: [rec(C1, "다른계정", T, { title: { from: "x", to: "y" } })],
  },
};

const pageFor = (hidden, theme) => `<!doctype html><html><head><meta charset="utf-8"><style>
body { margin: 0; font-family: sans-serif; } #root { display: flex; flex-direction: column; height: 100vh; }
._tabs { display: flex; list-style: none; margin: 0; padding: 0 10px; } ._tab_btn { padding: 10px 15px; font-size: 18px; border: 0; background: none; white-space: nowrap; }
._tab_btn[aria-selected="true"] { font-weight: 700; } ._section { flex: 1 1 auto; display: block; }
${theme === "dark" ? "body { background: #141517; color: #fff; }" : ""}
${css}</style></head><body>
<div id="root"><div class="_container"></div></div>
<script>
  window.__store = { cheeseFeatureHidden: ${JSON.stringify(hidden)}, cheeseLiveChangeLog: ${JSON.stringify(LOG)} };
  const listeners = [];
  window.chrome = {
    runtime: { getURL: (p) => p },
    storage: {
      local: {
        get: async (keys) => { const out = {}; for (const k of [].concat(keys || [])) if (k in window.__store) out[k] = JSON.parse(JSON.stringify(window.__store[k])); return out; },
        set: async (obj) => { const changes = {}; for (const [k, v] of Object.entries(obj)) { changes[k] = { newValue: v }; window.__store[k] = v; } listeners.forEach((fn) => fn(changes, "local")); },
      },
      onChanged: { addListener: (fn) => listeners.push(fn) },
    },
  };
</script>
<script>${helper.replace(/<\/script>/g, "<\\/script>")}</script>
</body></html>`;
const REAL_TABS = '<ul role="tablist" class="_tabs"><li class="_tab_item"><button role="tab" class="_tab_btn" aria-selected="true">알림</button></li>' +
  '<li class="_tab_item"><button role="tab" class="_tab_btn">게임사 메시지</button></li></ul><section class="_section">알림 목록</section>';

const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-inbox-lc-"));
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

async function open({ hidden, theme = "light", width = 660 }) {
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
    const json = (obj) => command("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: cors, body: Buffer.from(JSON.stringify(obj)).toString("base64") });
    if (request.url.startsWith("https://game.naver.com/notify")) {
      await command("Fetch.fulfillRequest", { requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
        body: Buffer.from(pageFor(hidden, theme)).toString("base64") });
    } else if (request.url.includes("getUserStatus")) {
      await json({ content: { userIdHash: ME } });
    } else {
      await command("Fetch.fulfillRequest", { requestId, responseCode: 404, body: "" });
    }
  });
  await command("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await command("Emulation.setDeviceMetricsOverride", { width, height: 760, deviceScaleFactor: 1, mobile: false });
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
const view = (t) => t.evaluate(`({
  days: [...document.querySelectorAll('#cheese-inbox-livechange-section .cheese-inbox-lc-day')].map((h) => h.textContent),
  rows: [...document.querySelectorAll('#cheese-inbox-livechange-section .cheese-inbox-lc-item')].map((li) => ({
    name: li.querySelector('.cheese-inbox-lc-name').textContent, href: li.querySelector('.cheese-inbox-lc-name').getAttribute('href'),
    target: li.querySelector('.cheese-inbox-lc-name').getAttribute('target'), time: li.querySelector('.cheese-inbox-lc-head time').textContent,
    approx: li.querySelector('.cheese-inbox-lc-head time').classList.contains('is-approx'),
    lines: [...li.querySelectorAll('.cheese-inbox-lc-line')].map((p) => p.textContent),
    toggle: li.querySelector('[data-lc-steps]')?.textContent || '', steps: [...li.querySelectorAll('.cheese-inbox-lc-steps:not([hidden]) li')].map((s) => s.textContent),
    injected: !!li.querySelector('.cheese-inbox-lc-info img, .cheese-inbox-lc-info b') })),
  note: document.querySelector('.cheese-inbox-lc-note')?.textContent || '',
  none: document.querySelector('.cheese-inbox-lc-none p')?.textContent || '',
  options: [...document.querySelectorAll('[data-lc-channel-value]')].map((o) => o.textContent),
  menu: !document.querySelector('.cheese-inbox-lc-select-list').hidden,
  label: document.querySelector('.cheese-inbox-lc-select-label')?.textContent || '',
})`);

(async () => {
  try {
    {
      const t = await open({ hidden: { inboxDrops: false } });
      const order = await tabOrder(t);
      ok(order === "알림,게임사 메시지,통나무파워,드롭스", `기본은 방송 변경 탭이 없다 (${order})`);
      await t.close();
    }
    const t = await open({ hidden: { inboxCommunityNews: false, inboxDrops: false, inboxLiveChange: false } });
    const order = await tabOrder(t);
    ok(order === "알림,게임사 메시지,커뮤니티 소식,방송 변경,통나무파워,드롭스", `켜면 커뮤니티 소식 다음에 붙는다 (${order})`);
    await t.evaluate("document.getElementById('cheese-inbox-livechange-tab').click(); true");
    await sleep(300);
    let v = await view(t);
    ok(v.days.join() === "오늘,어제" && v.rows.length === 3, `오늘·어제로 나누고, 보관 기간(30일)이 지난 기록·다른 계정 기록은 뺀다 ${JSON.stringify(v.days)} ${v.rows.length}`);
    const [x, r1, r2] = v.rows;
    ok(x.name === "<img src=x onerror=alert(1)>" && !x.injected && x.lines[0] === "방제a→<b>굵게</b>", `이름·방제의 태그는 글자로 ${JSON.stringify(x)}`);
    ok(r1.name === "가상하나" && r1.href === `https://chzzk.naver.com/live/${C1}` && r1.target === "_top" &&
      r1.lines.join("|") === "방제가짜 방송→가짜 방송 2부!|카테고리게임→토크" && r1.toggle === "3번 바뀜" && r1.steps.length === 0 && /^오[전후] \d+:\d{2}$/.test(r1.time),
      `한 줄에 '처음 → 마지막', 고친 차례는 접어 둔다, 이름은 그 방송으로(지금 탭) ${JSON.stringify(r1)}`);
    ok(r2.approx && /확인$/.test(r2.time) && r2.lines[0] === "카테고리카테고리 없음→토크", `치지직을 보지 않던 동안 바뀐 것은 '확인' 시각, 빈 카테고리는 '카테고리 없음' ${JSON.stringify(r2)}`);
    ok(v.note.includes("최근 30일") && v.options.join() === "모든 채널,<img src=x onerror=alert(1)>,가상둘,가상하나", `안내와 채널 목록 ${JSON.stringify(v.options)}`);

    await t.evaluate(`document.querySelector('[data-lc-steps]:not([hidden])') && [...document.querySelectorAll('[data-lc-steps]')].find((b) => b.textContent.startsWith('3'))?.click(); true`);
    await sleep(100);
    v = await view(t);
    ok(v.rows[1].steps.length === 3 && v.rows[1].steps[0].includes("방제가짜 방송 2부") && v.rows[1].steps[2].includes("카테고리토크"), `펼치면 고친 차례와 시각 ${JSON.stringify(v.rows[1].steps)}`);

    await t.evaluate(`document.querySelector('[data-lc-kind="category"]').click(); true`);
    await sleep(80);
    v = await view(t);
    ok(v.rows.map((r) => r.name).join() === "가상하나,가상둘", "카테고리 칩: 카테고리가 바뀐 기록만");
    await t.evaluate(`document.querySelector('[data-lc-kind="all"]').click(); document.querySelector('[data-lc-select-toggle]').click(); true`);
    await sleep(80);
    v = await view(t);
    ok(v.menu && !(await t.evaluate(`!!document.querySelector('select')`)) &&
      (await t.evaluate(`document.activeElement?.getAttribute('data-lc-channel-value')`)) === "",
      "채널 고르기는 직접 그린 목록(기본 select 아님), 열면 고른 항목에 초점");
    const listShot = await t.command("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(dir, "live-change-menu.png"), Buffer.from(listShot.data, "base64"));
    await t.evaluate(`document.querySelector('[data-lc-channel-value="${C1}"]').click(); true`);
    await sleep(80);
    v = await view(t);
    ok(v.rows.map((r) => r.name).join() === "가상하나" && !v.menu && v.label === "가상하나", `채널을 고르면 그 채널만, 목록은 닫히고 버튼에 이름 ${v.label}`);
    // 키보드: 열고 위로 옮겨 Enter → 모든 채널. Esc 로 닫힌다.
    await t.evaluate(`document.querySelector('[data-lc-select-toggle]').click(); true`);
    await sleep(60);
    const key = (k) => t.evaluate(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', bubbles: true })); true`);
    await key("Escape");
    await sleep(60);
    ok(!(await view(t)).menu, "Esc 로 닫힌다");
    await t.evaluate(`document.querySelector('[data-lc-select-toggle]').click(); true`);
    await sleep(60);
    await key("ArrowUp"); await key("ArrowUp"); await key("ArrowUp"); await key("ArrowUp");
    await key("Enter");
    await sleep(80);
    v = await view(t);
    ok(v.label === "모든 채널" && v.rows.length === 3 && !v.menu, `위·아래·Enter 로 고른다 ${v.label}`);
    await t.evaluate(`document.querySelector('[data-lc-select-toggle]').click(); true`);
    await sleep(60);
    await t.evaluate(`document.querySelector('[data-lc-kind="title"]').click(); true`);
    await sleep(80);
    v = await view(t);
    ok(!v.menu && v.rows.every((r) => r.lines.some((l) => l.startsWith("방제"))), "목록이 열린 채 칩을 누르면 닫히면서 칩도 적용된다");
    await t.evaluate(`document.querySelector('[data-lc-kind="all"]').click(); true`);

    // 열어 둔 동안 새 기록이 오면 바로 보인다.
    await t.evaluate(`(async () => { const log = window.__store.cheeseLiveChangeLog; log.accounts["${ME}"].push(${JSON.stringify(rec(C3, "새로온채널", now, { title: { from: "전", to: "후" } }))});
      await chrome.storage.local.set({ cheeseLiveChangeLog: log }); return true; })()`);
    await sleep(200);
    v = await view(t);
    ok(v.rows[0]?.name === "새로온채널" && v.rows.length === 4, "열어 둔 동안 새 기록이 맨 위에 바로 보인다");
    await t.evaluate(`chrome.storage.local.set({ cheeseLiveChangeRetentionDays: 1 }).then(() => true)`);
    await sleep(200);
    v = await view(t);
    ok(v.rows.every((r) => r.name !== "가상둘") && v.note.includes("최근 1일"), "보관 기간을 줄이면 보기에서 바로 뺀다");

    const shot = await t.command("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(dir, "live-change-light.png"), Buffer.from(shot.data, "base64"));

    // 탭 전환
    await t.evaluate("document.getElementById('cheese-inbox-drops-tab').click(); true");
    await sleep(150);
    const s1 = await t.evaluate(`({ lc: document.getElementById('cheese-inbox-livechange-section').classList.contains('is-active'),
      drops: document.getElementById('cheese-inbox-drops-section').classList.contains('is-active') })`);
    ok(!s1.lc && s1.drops, `드롭스 탭을 누르면 방송 변경이 내려간다 ${JSON.stringify(s1)}`);
    await t.evaluate("document.querySelector('._tab_btn').click(); true");
    await sleep(150);
    const s2 = await t.evaluate(`({ native: getComputedStyle(document.querySelector('._section')).display !== 'none',
      sel: [...document.querySelectorAll('[role=tab][aria-selected=true]')].map((b) => b.textContent).join(',') })`);
    ok(s2.native && s2.sel === "알림", `치지직 탭으로 돌아온다 ${JSON.stringify(s2)}`);
    const width = await t.evaluate(`document.querySelector('[role="tablist"]').scrollWidth`);
    ok(width <= 660, `여섯 탭이 660px 안에 들어간다(가짜 탭 18px·좌우 15px 기준 ${width}px)`);
    ok(t.requests.filter((u) => !u.includes("/notify")).every((u) => /getUserStatus|drops\/rewards/.test(u)), `기록을 읽는 요청은 없다 ${JSON.stringify(t.requests.filter((u) => !u.includes("/notify")))}`);
    await t.close();

    // 읽지 않은 변경: 탭 빨간 점
    {
      const u = await open({ hidden: { inboxLiveChange: false } });
      await sleep(300);
      const dot = () => u.evaluate(`document.getElementById('cheese-inbox-livechange-tab').classList.contains('has-new')`);
      const readAt = () => u.evaluate(`window.__store.cheeseLiveChangeReadAt?.["${ME}"] || 0`);
      ok(!(await dot()) && (await readAt()) > 0, "처음에는 쌓인 기록을 읽은 것으로 두고 점을 띄우지 않는다");
      await u.evaluate(`(async () => { const log = window.__store.cheeseLiveChangeLog; log.accounts["${ME}"].push(${JSON.stringify(rec(C3, "새로온채널", now + 60000, { title: { from: "전", to: "후" } }))});
        await chrome.storage.local.set({ cheeseLiveChangeLog: log }); return true; })()`);
      await sleep(250);
      const dotShown = await dot();
      const dotStyle = await u.evaluate(`getComputedStyle(document.getElementById('cheese-inbox-livechange-tab'), '::after').backgroundColor`);
      ok(dotShown && dotStyle === "rgb(224, 32, 32)", `새 변경이 오면 탭에 빨간 점 (${dotStyle})`);
      await u.evaluate("document.getElementById('cheese-inbox-livechange-tab').click(); true");
      await sleep(300);
      ok(!(await dot()) && (await readAt()) >= now + 60000, "탭을 열면 읽음으로 두고 점을 끈다");
      await u.evaluate("document.querySelector('._tab_btn').click(); true");
      await sleep(150);
      ok(!(await dot()), "다른 탭으로 옮겨도 읽은 것은 점이 다시 켜지지 않는다");
      await u.close();
    }

    const d = await open({ hidden: { inboxLiveChange: false }, theme: "dark" });
    await d.evaluate(`window.__store.cheeseLiveChangeLog = { v: 1, accounts: {} }; document.getElementById('cheese-inbox-livechange-tab').click(); true`);
    await sleep(300);
    const dv = await view(d);
    ok(dv.none === "최근 30일 동안 기록된 방송 변경이 없습니다." && await d.evaluate(`document.getElementById('cheese-inbox-livechange-section').classList.contains('is-dark')`),
      `기록이 없으면 안내(다크) ${dv.none}`);
    await d.evaluate(`(async () => { await chrome.storage.local.set({ cheeseLiveChangeLog: ${JSON.stringify(LOG)} }); return true; })()`);
    await sleep(250);
    await d.evaluate(`[...document.querySelectorAll('[data-lc-steps]')].find((b) => b.textContent.startsWith('3'))?.click(); true`);
    await sleep(100);
    const darkShot = await d.command("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(dir, "live-change-dark.png"), Buffer.from(darkShot.data, "base64"));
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
