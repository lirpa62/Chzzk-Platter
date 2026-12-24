// 수신함 탭 줄 스켈레톤: 통나무파워·드롭스 탭 자리도 치지직 막대 모양으로.
//  1) 바깥 치지직 페이지(content.js): 수신함을 여는 동안 iframe 위를 덮는 스켈레톤(실측: iframe 옆 칸
//     div._layer_ 안 div._tab_list_ > div._tab_ > div._tab_label_)에 우리 막대 둘을 붙인다. 수신함 버튼을
//     누른 뒤에만 본다
//  2) 수신함 iframe(inboxSkeleton.js): 덮개가 걷힌 뒤 실제 탭 줄에서 우리 탭이 붙기 전까지 막대가 자리를
//     지키고, 탭이 그 자리를 잇는다. 로그인하지 않았으면 걷는다
//  3) 드롭스 목록 스켈레톤은 치지직 '알림' 스켈레톤과 같은 모양(원 + 세 줄)
//  4) 없앤 커뮤니티 소식 탭의 옛 스위치가 저장소에 남아 있어도 막대를 붙이지 않는다
// ⚠ 덮개 스켈레톤은 iframe 안이 아니라 바깥 페이지에 있다(실측). 예전에는 iframe 안에서 찾아 붙지 않았다.
// ⚠ iframe 은 실제 순서대로 돌린다: 공용 스크립트(document_start, 설정 읽기가 첫 문서 변화보다 늦다)
//   → 치지직이 실제 탭 줄을 그림 → 탭 스크립트 둘(document_idle).
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const helper = read("src/inboxSkeleton.js");
const content = read("src/content.js");
const tabScripts = ["src/inboxLogPower.js", "src/inboxDrops.js"].map(read);
const css = ["src/inboxSkeleton.css", "src/inboxLogPower.css", "src/inboxDrops.css"].map(read).join("\n");

const page = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
<div id="root"><div class="_container_x_2"></div></div>
<script>
  window.__store = { cheeseFeatureHidden: { inboxCommunityNews: false, inboxLogPower: false, inboxDrops: false } };
  window.chrome = {
    runtime: { getURL: (p) => p },
    storage: {
      local: {
        // ⚠ 실기기처럼 설정 읽기가 첫 문서 변화보다 늦게 끝나게 한다(아래 스크립트가 곧바로 문서를 바꾼다).
        get: async (keys) => { await new Promise((r) => setTimeout(r, 120)); const out = {}; for (const k of [].concat(keys || [])) if (k in window.__store) out[k] = window.__store[k]; return out; },
        set: async (obj) => { Object.assign(window.__store, obj); },
      },
      onChanged: { addListener() {} },
    },
  };
</script>
<script>${helper.replace(/<\/script>/g, "<\\/script>")}</script>
<script>
  // 치지직 앱이 시작하며 문서를 바꾼다(설정 읽기가 끝나기 전). 예전에는 이 변화 한 번에 감시가 꺼졌다.
  document.getElementById('root').append(document.createElement('noscript'));
</script>
</body></html>`;
// 치지직이 그리는 실제 탭 줄
const REAL_TABS = '<ul role="tablist" class="_tabs"><li class="_tab_item"><button role="tab" class="_tab_btn" aria-selected="true">알림</button></li>' +
  '<li class="_tab_item"><button role="tab" class="_tab_btn">게임사 메시지</button></li></ul><section class="_section">알림 목록</section>';

const dir = fs.mkdtempSync(path.join(tmpdir(), "cheese-inbox-skeleton-"));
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
const deadline = setTimeout(() => browser.kill("SIGTERM"), 60000);

async function run(loggedIn) {
  const { targetId } = await call("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
  const command = (m, p) => call(m, p, sessionId);
  const evaluate = async (expression) => {
    const r = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  // 페이지와 로그인 확인 요청을 대신 응답한다. 로그인 확인은 손으로 풀 때까지 붙잡아 둔다.
  let releaseLogin;
  const loginGate = new Promise((resolve) => { releaseLogin = resolve; });
  listeners.length = 0;
  listeners.push(async (msg) => {
    if (msg.method !== "Fetch.requestPaused" || msg.sessionId !== sessionId) return;
    const { requestId, request } = msg.params;
    if (request.url.startsWith("https://game.naver.com/notify")) {
      await command("Fetch.fulfillRequest", { requestId, responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
        body: Buffer.from(page).toString("base64") });
    } else if (request.url.includes("getUserStatus")) {
      await loginGate;
      const body = JSON.stringify({ content: loggedIn ? { userIdHash: "a".repeat(32) } : {} });
      await command("Fetch.fulfillRequest", { requestId, responseCode: 200,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "https://game.naver.com" },
          { name: "Access-Control-Allow-Credentials", value: "true" }],
        body: Buffer.from(body).toString("base64") });
    } else if (request.url.includes("/drops/")) {
      // 드롭스 목록은 답하지 않는다(불러오는 동안의 스켈레톤을 본다).
    } else {
      await command("Fetch.fulfillRequest", { requestId, responseCode: 404, body: "" });
    }
  });
  await command("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await command("Page.enable");
  await command("Page.navigate", { url: "https://game.naver.com/notify?theme=light" });
  await sleep(400);
  return { evaluate, releaseLogin, close: () => call("Target.closeTarget", { targetId }) };
}

(async () => {
  try {
    const order = (t) => t.evaluate(`[...document.querySelector('[role="tablist"]').children].map((li) =>
      li.getAttribute('data-cheese-skeleton-tab') ? 'bar:' + li.getAttribute('data-cheese-skeleton-tab') : li.textContent.trim()).join(',')`);
    const setContainer = (t, html) => t.evaluate(`document.querySelector('._container_x_2').innerHTML = ${JSON.stringify(html)}; true`);
    const runTabScripts = (t) => t.evaluate(`${JSON.stringify(tabScripts)}.forEach((src) => (0, eval)(src)); true`);

    // ── 1) 바깥 치지직 페이지: 수신함 덮개 스켈레톤 ──
    {
      const { targetId } = await call("Target.createTarget", { url: "about:blank" });
      const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
      const evaluate = async (expression) => {
        const r = await call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
        if (r.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails));
        return r.result.value;
      };
      const slice = (from, to) => content.slice(content.indexOf(from), content.indexOf(to, content.indexOf(from)));
      const code = slice("  const INBOX_LAYER_SKELETON_ATTR =", "  // 헤더가 다시 그려지면서 라운지 버튼을 잃은 칸을 걷는다.");
      await evaluate(`document.body.innerHTML = '<header id="header"><button id="inbox">수신함</button></header><div id="pop"></div>';
        window.featureFlagsLoaded = true;
        window.featureFlags = { inboxCommunityNews: false, inboxLogPower: false, inboxDrops: false, inboxLiveChange: true };
        window.findHeaderInboxButton = () => document.getElementById('inbox');
        (0, eval)(${JSON.stringify(code)});
        // 치지직: 버튼을 누르면 수신함 팝업에 iframe 과 덮개 스켈레톤을 그린다(실측 구조).
        document.getElementById('inbox').addEventListener('click', () => setTimeout(() => {
          // ⚠ 실측: 팝업 div._item_ 안에 div._layer_ 두 칸이 나란히 — 한 칸은 iframe, 다른 칸이 덮개.
          document.getElementById('pop').innerHTML = '<div class="_item_m_31">' +
            '<div class="_layer_m_159"><iframe src="https://game.naver.com/notify?service=chzzk&mode=layer&theme=light"></iframe></div>' +
            '<div class="_layer_m_159"><div class="_container_c_1"><div class="_header_c_7"><div class="_title_bar_c_11"><div class="_notify_title_x_501"></div></div>' +
            '<div class="_tab_bar_c_18"><div class="_tab_list_x_511" style="--skeleton-row: 1;"><div class="_tab_x_511"><div class="_tab_label_x_527"></div></div>' +
            '<div class="_tab_x_511"><div class="_tab_label_x_527 _tab_label_wide_x_534"></div></div></div></div></div></div></div></div>';
        }, 30));
        true`);
      await evaluate(`(() => { const b = document.getElementById('inbox');
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); return true; })()`);
      await sleep(150);
      const bars = await evaluate(`[...document.querySelector('[class*="_tab_list_"]').children].map((el) => ({
        key: el.getAttribute('data-cheese-skeleton-tab') || 'native', w: parseFloat(el.querySelector('[class*="_tab_label_"]').style.width) || 0,
        wide: !!el.querySelector('[class*="_tab_label_wide_"]') }))`);
      ok(bars.map((x) => x.key).join(",") === "native,native,logpower,drops" && !bars[2].wide && bars[2].w === 66 && bars[3].w === 50,
        `수신함 버튼을 누르면 바깥 덮개 스켈레톤에 통나무파워·드롭스 막대가 붙는다 ${JSON.stringify(bars)}`);
      // 드롭스를 끄면 그 막대는 붙이지 않는다. 버튼을 누르지 않은 덮개(다른 곳)는 건드리지 않는다.
      await evaluate(`document.getElementById('pop').innerHTML = ''; window.featureFlags.inboxDrops = true; true`);
      await evaluate(`(() => { const b = document.getElementById('inbox');
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); b.click(); return true; })()`);
      await sleep(150);
      const onlyLog = await evaluate(`[...document.querySelectorAll('[data-cheese-skeleton-tab]')].map((el) => el.getAttribute('data-cheese-skeleton-tab')).join(',')`);
      ok(onlyLog === "logpower", `켜 둔 탭의 막대만 붙인다 (${onlyLog})`);
      await call("Target.closeTarget", { targetId });
    }

    // ── 2) 수신함 iframe: 로그인한 경우 ──
    let t = await run(true);
    // 덮개가 걷히고 iframe 안에 실제 탭 줄이 그려진다(탭 스크립트는 아직).
    await setContainer(t, REAL_TABS);
    await t.evaluate("new Promise((r) => requestAnimationFrame(() => r(true)))");
    ok(await order(t) === "알림,게임사 메시지,bar:logpower,bar:drops",
      `실제 탭 줄: 탭 스크립트가 돌기 전에는 두 자리 모두 막대가 지킨다 (${await order(t)})`);
    const bar = await t.evaluate(`(() => { const s = document.querySelector('[data-cheese-skeleton-tab="logpower"] .cheese-inbox-skeleton-label');
      const cs = getComputedStyle(s); return { h: s.getBoundingClientRect().height, r: cs.borderRadius, bg: cs.backgroundColor }; })()`);
    ok(bar.h === 16 && bar.r === "8px" && bar.bg === "rgb(240, 241, 242)", `막대는 치지직 탭 막대 모양(16px·둥근 8px·#f0f1f2) ${JSON.stringify(bar)}`);
    // 탭 스크립트가 돈다(document_idle). 두 탭 모두 로그인 확인을 기다린다.
    await runTabScripts(t);
    await sleep(500);
    ok(await order(t) === "알림,게임사 메시지,bar:logpower,bar:drops",
      `로그인 확인 중에는 막대가 자리를 지킨다 (${await order(t)})`);
    t.releaseLogin();
    await sleep(700);
    ok(await order(t) === "알림,게임사 메시지,통나무파워,드롭스",
      `로그인 확인이 끝나면 통나무파워·드롭스 탭이 막대 자리를 잇는다 (${await order(t)})`);
    await t.evaluate("document.getElementById('cheese-inbox-drops-tab').click()");
    await sleep(100);
    const list = await t.evaluate(`(() => { const s = document.querySelector('.cheese-inbox-drops-skeleton');
      if (!s) return null; const row = s.children[0];
      return { rows: s.children.length, lines: row.querySelectorAll('em').length,
        avatar: Math.round(row.querySelector('i').getBoundingClientRect().width), rowH: Math.round(row.getBoundingClientRect().height) }; })()`);
    ok(list && list.rows === 5 && list.lines === 3 && list.avatar === 56 && list.rowH === 56,
      `드롭스 목록 스켈레톤은 치지직 알림 모양(원 + 세 줄) ${JSON.stringify(list)}`);
    // 치지직이 탭 줄을 다시 그려도(재렌더) 막대가 다시 생기지 않는다(이미 이어받았다).
    await t.evaluate(`document.querySelector('[role="tablist"]').append(document.createElement('span')); true`);
    await sleep(200);
    ok(!(await order(t)).includes("bar:"), "탭을 이어받은 뒤에는 막대를 다시 붙이지 않는다");
    await t.close();

    // ── 로그인하지 않은 경우 ──
    t = await run(false);
    await setContainer(t, REAL_TABS);
    await runTabScripts(t);
    await sleep(300);
    t.releaseLogin();
    await sleep(600);
    const anon = await order(t);
    ok(!anon.includes("bar") && !anon.includes("통나무파워"), `로그인하지 않았으면 통나무파워 막대를 걷는다 (${anon})`);
    await t.close();

  } catch (error) {
    console.error(error);
    failed += 1;
  } finally {
    clearTimeout(deadline);
    const closed = new Promise((r) => browser.once("close", r));
    browser.kill();
    await closed;
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    if (failed) {
      console.log(`\n${failed} failed`);
      process.exit(1);
    }
    console.log("\n전부 통과");
  }
})();
