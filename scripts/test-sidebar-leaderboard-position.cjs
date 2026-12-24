// 사이드바 리더보드 위치(설정 › 사이드바 › 리더보드 위치): 서비스 바로가기(치지직 그대로) / 맨 위 메뉴.
//
// 맨 위 메뉴면 우리 항목(li#cheese-sidebar-leaderboard)을 넣고 원래 항목은 CSS 로 숨긴다. 치지직 li 는 옮기지 않는다.
// 실제 확장을 헤드리스 Chrome 에 싣고 가짜 치지직 페이지(2026-12-23 실측 구조, 펼침·접힘)에서 본다.
// SHOT_DIR 를 주면 화면을 PNG 로 남긴다.
"use strict";
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROOT = process.env.CHEESE_ROOT || path.join(__dirname, "..");
const CHROME = process.env.CHROME_BIN || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, label, detail) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${label}${ok || detail === undefined ? "" : ` ${JSON.stringify(detail)}`}`);
  if (!ok) failed += 1;
};
const same = (a, b, label) => check(JSON.stringify(a) === JSON.stringify(b), label, a);

// 가짜 페이지: 사이드바를 그리는 render(expanded) 와, 치지직 라우터처럼 원본 링크 클릭만 가로채는 처리기.
const PAGE = `<!doctype html><html class="theme_dark"><meta charset="utf-8"><title>fake</title><style>
body{margin:0;background:#141517;color:#dfe2ea;font:14px sans-serif}
#sidebar{position:fixed;left:0;top:60px;bottom:0;width:82px;overflow-y:auto}#sidebar[class*=_is_expanded_]{width:240px}
#sidebar ul{list-style:none;margin:0;padding:0 10px}#sidebar a{display:flex;flex-direction:column;align-items:center;font-size:11px;padding:8px 0;color:inherit;text-decoration:none;text-align:center}
#sidebar[class*=_is_expanded_] a{flex-direction:row;gap:14px;font-size:14px;padding:8px 10px}#layout-body{padding-left:240px;padding-top:60px}</style>
<div id="root"><header id="header" style="height:60px"><button type="button" aria-controls="navigation">메뉴</button></header><aside id="sidebar"></aside><div id="layout-body">본문</div></div>
<script>
const svg = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="16" height="16" fill="currentColor"></rect></svg>';
const li = (href, label, blank) => '<li class="_item_1"><a class="_menu_1"' + (href === "/lives" ? ' aria-current="page"' : '') + (blank ? ' target="_blank" rel="noreferrer"' : '') + ' href="' + href + '">' + svg + '<span>' + label + '</span></a></li>';
window.render = (expanded) => {
  const on = expanded ? " _is_expanded_1" : "";
  const sb = document.getElementById("sidebar");
  sb.className = "_container_1" + on;
  sb.innerHTML = '<nav class="_section_1' + on + '"><ul class="_list_1">' +
    li("/lives", expanded ? "전체 방송" : "방송") + li("/clips", expanded ? "인기 클립" : "클립") + li("/category", "카테고리") + li("/schedule", "편성표") + li("/following", "팔로잉") + '</ul></nav>' +
    '<nav class="_section_1' + on + '">' + (expanded ? '<div class="_header_1"><strong class="_title_1">서비스 바로가기</strong></div>' : '<span class="blind" style="display:none">서비스 바로가기</span>') + '<ul class="_list_1">' +
    li("https://game.naver.com", expanded ? "네이버 게임" : "게임", true) + li("https://game.naver.com/lounge/chzzk/home", expanded ? "치지직 라운지" : "치지직<br>라운지", true) + li("/leader-board/lol", expanded ? "치지직 리더보드" : "치지직<br>리더보드") + '</ul></nav>';
};
window.nav = [];
// 원래 항목이 한 프레임이라도 보였는지(새로고침 깜빡임) 기록한다.
window.flash = 0;
render(true);
const watch = () => { const o = [...document.querySelectorAll('a[href^="/leader-board"]')].find((a) => !a.closest('#cheese-sidebar-leaderboard')); if (o && o.getClientRects().length) window.flash += 1; if (performance.now() < 6000) requestAnimationFrame(watch); };
requestAnimationFrame(watch);
document.addEventListener("click", (e) => { const a = e.target.closest("a"); if (!a || a.closest('[id^="cheese-"]') || e.defaultPrevented) return; e.preventDefault(); nav.push(a.getAttribute("href")); });
</script></html>`;
const ME = "a".repeat(32);
const RANK = { content: { updatedDate: "2026-12-23 17:23:48", data: [{ rank: 1, rankChange: 0, newRank: false, tier: "GOLD", division: "I", leaguePoints: 5, score: null, channel: { channelId: ME, channelName: "시험채널", openLive: false } }] } };

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-lb-pos-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging",
    `--user-data-dir=${prof}`, "--no-first-run", "--window-size=1280,800"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const deadline = setTimeout(() => { console.error("시간 초과"); chrome.kill(); process.exit(1); }, 80000);
  let id = 0;
  let buf = Buffer.alloc(0);
  const pending = new Map();
  const handlers = [];
  chrome.stdio[4].on("data", (d) => {
    buf = Buffer.concat([buf, d]);
    for (let i; (i = buf.indexOf(0)) >= 0; ) {
      const m = JSON.parse(buf.subarray(0, i).toString());
      buf = buf.subarray(i + 1);
      const p = pending.get(m.id);
      if (m.id && p) {
        pending.delete(m.id);
        if (m.error) p.rej(new Error(JSON.stringify(m.error)));
        else p.res(m.result);
      } else handlers.forEach((h) => h(m));
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((res, rej) => {
    pending.set(++id, { res, rej });
    chrome.stdio[3].write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`);
  });
  async function open(url, fake) {
    const { targetId } = await call("Target.createTarget", { url: "about:blank", newWindow: true });
    const { sessionId } = await call("Target.attachToTarget", { targetId, flatten: true });
    const s = (method, params) => call(method, params, sessionId);
    await s("Emulation.setFocusEmulationEnabled", { enabled: true });
    if (fake) {
      await s("Fetch.enable", { patterns: [{ urlPattern: "http*" }] });
      handlers.push((m) => {
        if (m.sessionId !== sessionId || m.method !== "Fetch.requestPaused") return;
        const { request, requestId, resourceType } = m.params;
        const doc = resourceType === "Document";
        const body = doc ? PAGE : request.url.includes("/leaderboard/") ? JSON.stringify(RANK) : "{}";
        void s("Fetch.fulfillRequest", { requestId, responseCode: 200, body: Buffer.from(body).toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: doc ? "text/html; charset=utf-8" : "application/json" },
            { name: "Access-Control-Allow-Origin", value: "https://chzzk.naver.com" }, { name: "Access-Control-Allow-Credentials", value: "true" }] }).catch(() => {});
      });
    }
    await s("Page.navigate", { url });
    const ev = async (expression) => {
      const r = await s("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400));
      return r.result.value;
    };
    const until = async (expression, ms = 8000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(60)) if (await ev(expression).catch(() => false)) return true;
      return false;
    };
    return { s, ev, until };
  }
  try {
    const { id: ext } = await call("Extensions.loadUnpacked", { path: ROOT });
    const settings = await open(`chrome-extension://${ext}/settings.html?view=tab`);
    await settings.until("!!globalThis.chrome?.storage?.local");
    const set = async (value) => {
      await settings.ev(`chrome.storage.local.set(${JSON.stringify(value)})`);
      await wait(400);
    };
    const page = await open("https://chzzk.naver.com/lives", true);
    const { ev, until, s } = page;
    const shot = async (name) => {
      if (!process.env.SHOT_DIR) return;
      const { data } = await s("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(process.env.SHOT_DIR, `${name}.png`), Buffer.from(data, "base64"));
    };
    const MV = "!!document.querySelector('#cheese-sidebar-shortcuts')";
    const names = () => ev(`(() => { const list = document.querySelector('#sidebar a[href="/lives"]').closest('ul');
      return [...list.children].filter((li) => li.getClientRects().length).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        .map((li) => li.id.replace('cheese-sidebar-', '') || li.querySelector('a').getAttribute('href').slice(1)); })()`);
    const original = () => ev(`(() => { const a = [...document.querySelectorAll('#sidebar a[href^="/leader-board"]')].find((x) => !x.closest('#cheese-sidebar-leaderboard')); return a.getClientRects().length > 0; })()`);
    const display = () => ev(`getComputedStyle(document.querySelector('#sidebar a[href="/lives"]').closest('ul')).display`);
    const native = ["lives", "clips", "category", "schedule", "following"];

    check(await until(MV), "확장이 사이드바에 항목을 넣었다");
    same([await names(), await original()], [["lives", "clips", "category", "schedule", "following", "leaderboard", "fever"], false], "처음 값: 팔로잉 아래에 두고 원래 항목은 숨긴다");
    // 피버타임은 test-sidebar-fever.cjs 에서 본다
    await set({ cheeseSidebarLeaderboardPosition: "services", cheeseSidebarFeverMenu: false, cheeseSidebarLeaderboardPopover: false });
    same([await names(), await display(), await original(), await ev("!!document.getElementById('cheese-sidebar-leaderboard')"),
      await ev("/leader-board/.test(document.getElementById('cheese-sidebar-hide-style')?.textContent || '')")],
    [native, "block", true, false, false], "서비스 바로가기에 두면 항목도 규칙도 넣지 않는다");

    await set({ cheeseSidebarLeaderboardPosition: "top" });
    same([await names(), await original(), await display()], [["lives", "clips", "category", "schedule", "following", "leaderboard"], false, "flex"], "맨 위 메뉴: 팔로잉 아래에 우리 항목, 원래 항목은 숨김");
    same(await ev(`(() => { const a = document.querySelector('#cheese-sidebar-leaderboard > a'); return [a.className, a.getAttribute('href'), a.textContent, a.hasAttribute('title'), a.querySelectorAll('svg rect').length, a.parentElement.className]; })()`),
      ["_menu_1", "/leader-board/lol", "리더보드", false, 4, "_item_1"], "치지직 항목과 같은 모양·주소·아이콘");
    await shot("pos-expanded");

    // 멀티뷰·확장 바로가기도 맨 위 메뉴로: 리더보드보다 앞, 순서 규칙 없이
    await set({ cheeseSidebarMultiviewPosition: "top" });
    same([await names(), await display()], [["lives", "clips", "category", "schedule", "following", "leaderboard", "multiview", "shortcuts"], "flex"], "멀티뷰·확장 바로가기는 맨 뒤");
    // 예전에 저장한 순서(leaderboard 없음): 뒤에 붙고 정한 자리는 그대로
    await set({ cheeseSidebarTopMenuOrder: ["multiview", "following", "lives", "clips", "category", "schedule", "cheezefarm"] });
    same(await names(), ["multiview", "shortcuts", "following", "leaderboard", "lives", "clips", "category", "schedule"], "예전 순서: 리더보드는 팔로잉 아래, 멀티뷰 자리는 그대로");
    await set({ cheeseSidebarTopMenuOrder: ["leaderboard", "lives", "multiview"] });
    same(await names(), ["leaderboard", "lives", "multiview", "shortcuts", "clips", "category", "schedule", "following"], "리더보드를 맨 앞으로");

    // 다시 그리기(접힘·펼침)
    await ev("render(false)");
    await until("!!document.getElementById('cheese-sidebar-leaderboard')");
    await wait(300);
    const collapsed = await ev(`(() => { const li = document.getElementById('cheese-sidebar-leaderboard'); const sp = li.querySelector('span'); const r = sp.getBoundingClientRect(); const b = document.getElementById('sidebar').getBoundingClientRect();
      return { n: document.querySelectorAll('[id="cheese-sidebar-leaderboard"]').length, fits: r.left >= b.left && r.right <= b.right && li.scrollWidth <= li.clientWidth, line: r.height < 24 }; })()`);
    same([collapsed, await original()], [{ n: 1, fits: true, line: true }, false], "접힌 사이드바로 다시 그려도 하나만, 글자가 넘치지 않는다");
    await shot("pos-collapsed");
    await ev("render(true); render(true)");
    await wait(400);
    same([await ev("document.querySelectorAll('[id=\"cheese-sidebar-leaderboard\"]').length"), (await names())[0]], [1, "leaderboard"], "잇달아 다시 그려도 하나만");

    // 서비스 바로가기를 숨겨도 남는다
    await set({ cheeseFeatureHidden: { sbServices: true } });
    same([(await names()).includes("leaderboard"), await ev(`document.querySelector('#sidebar a[href="https://game.naver.com"]').getClientRects().length`)], [true, 0], "'서비스 바로가기'를 숨겨도 맨 위 메뉴의 리더보드는 남는다");

    // 새로고침: 원래 항목이 잠깐 보이지 않는다
    await set({ cheeseFeatureHidden: {} });
    await s("Page.reload");
    await wait(300);
    await until("!!document.getElementById('cheese-sidebar-leaderboard')");
    await wait(300);
    check((await ev("window.flash")) <= 1, "새로고침 때 원래 항목이 보였다 사라지지 않는다", await ev("window.flash"));
    same((await names())[0], "leaderboard", "새로고침 뒤에도 정한 자리");

    // 미리보기와 누름
    await set({ cheeseSidebarLeaderboardPopover: true });
    const at = await ev(`(() => { const r = document.querySelector('#cheese-sidebar-leaderboard > a').getBoundingClientRect(); return [r.left + 30, r.top + r.height / 2]; })()`);
    const mouse = (type, extra = {}) => s("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], ...extra });
    await s("Input.dispatchMouseEvent", { type: "mouseMoved", x: 900, y: 500 });
    await mouse("mouseMoved");
    await wait(900);
    same(await ev("document.querySelector('#cheese-leaderboard-popover .cheese-lb-name')?.textContent"), "시험채널", "옮긴 항목에서도 미리보기가 뜬다");
    await shot("pos-preview");
    await mouse("mousePressed", { button: "left", clickCount: 1 });
    await mouse("mouseReleased", { button: "left", clickCount: 1 });
    await wait(150);
    same(await ev("[window.nav, !!document.getElementById('cheese-leaderboard-popover')]"), [["/leader-board/lol"], false], "누르면 치지직 라우터로 한 번 이동하고 미리보기는 닫힌다");

    // 오른쪽 사이드바, 전체 숨김, 되돌리기
    await set({ cheeseFeatureHidden: { sidebarRight: true } });
    same(await ev("(() => { const r = document.getElementById('cheese-sidebar-leaderboard').getBoundingClientRect(); return r.left > innerWidth / 2 && r.right <= innerWidth; })()"), true, "오른쪽 사이드바에서도 보인다");
    await set({ cheeseFeatureHidden: { sidebar: true } });
    check(await ev("!document.getElementById('cheese-sidebar-leaderboard')"), "사이드바 전체를 숨기면 뺀다");
    await set({ cheeseFeatureHidden: {}, cheeseSidebarLeaderboardPosition: "services", cheeseSidebarMultiviewPosition: "services" });
    await settings.ev("chrome.storage.local.remove('cheeseSidebarTopMenuOrder')");
    await wait(400);
    same([await names(), await display(), await original()], [native, "block", true], "서비스 바로가기로 돌리면 치지직 화면 그대로");
  } finally {
    clearTimeout(deadline);
    const closed = new Promise((r) => chrome.once("exit", r));
    chrome.kill();
    await Promise.race([closed, wait(3000)]);
    try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  }
  console.log(failed ? `\n${failed}개 실패` : "\n전부 통과");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
