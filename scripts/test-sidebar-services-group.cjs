// 서비스 바로가기 모양(설정 › 사이드바): 펼쳐 두기(치지직 그대로) / 맨 위 메뉴에 묶기.
//
// 묶으면 원래 구역을 숨기고 맨 위 메뉴의 항목(li#cheese-sidebar-services)을 누를 때 세로 목록으로 펼친다.
// 목록은 숨은 구역의 링크에서 이름·주소·아이콘을 읽는다. 여닫기는 '확장 바로가기' 목록과 같은 코드(createSidebarMenu)를 쓴다.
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
// 원래 구역이 한 프레임이라도 보였는지(새로고침 깜빡임) 기록한다.
window.flash = 0;
render(true);
const watch = () => { if (document.querySelector('#sidebar a[href="https://game.naver.com"]')?.getClientRects().length) window.flash += 1; if (performance.now() < 6000) requestAnimationFrame(watch); };
requestAnimationFrame(watch);
document.addEventListener("click", (e) => { const a = e.target.closest("a"); if (!a || a.closest('[id^="cheese-"]') || e.defaultPrevented) return; e.preventDefault(); nav.push(a.getAttribute("href")); });
// 우리 목록의 새 창 링크는 브라우저에 맡기는지만 본다(실제로 열지는 않는다).
window.addEventListener("click", (e) => { const a = e.target.closest("#cheese-sidebar-services-menu a"); if (a && !e.defaultPrevented) { nav.push("browser:" + a.getAttribute("href") + ":" + a.target); e.preventDefault(); } });
</script></html>`;
const ME = "a".repeat(32);
const RANK = { content: { updatedDate: "2026-12-23 17:23:48", data: [{ rank: 1, rankChange: 0, newRank: false, tier: "GOLD", division: "I", leaguePoints: 5, score: null, channel: { channelId: ME, channelName: "시험채널", openLive: false } }] } };

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-sv-group-"));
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
    const shown = (sel) => `!!document.querySelector(${JSON.stringify(sel)})?.getClientRects().length`;
    const ITEM = "#cheese-sidebar-services";
    const MENU = "#cheese-sidebar-services-menu";
    const SC_MENU = "#cheese-sidebar-shortcuts-menu";
    const GAME = '#sidebar a[href="https://game.naver.com"]';
    const names = () => ev(`(() => { const list = document.querySelector('#sidebar a[href="/lives"]').closest('ul');
      return [...list.children].filter((li) => li.getClientRects().length).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        .map((li) => li.id.replace('cheese-sidebar-', '') || li.querySelector('a').getAttribute('href').slice(1)); })()`);
    const menuItems = () => ev(`[...document.querySelectorAll('${MENU} [role="menuitem"]')].map((a) => [a.children[1].textContent, a.getAttribute('href'), a.target, !!a.querySelector('.cheese-shortcuts-window'), !!a.querySelector('.cheese-shortcuts-icon svg')])`);
    const clickOn = async (sel) => {
      const at = await ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await s("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }) });
      await wait(80);
    };
    const native = ["lives", "clips", "category", "schedule", "following"];
    const LINKS = [["네이버 게임", "https://game.naver.com", "_blank", true, true], ["치지직 라운지", "https://game.naver.com/lounge/chzzk/home", "_blank", true, true], ["치지직 리더보드", "/leader-board/lol", "", false, true]];

    check(await until(shown("#cheese-sidebar-shortcuts")), "확장이 사이드바에 항목을 넣었다");
    // 리더보드·피버타임의 처음 자리는 그 시험들에서 본다. 여기서는 서비스 바로가기만 본다.
    await set({ cheeseSidebarLeaderboardPosition: "services", cheeseSidebarFeverMenu: false });
    same([await names(), await ev(shown(GAME)), await ev(`!!document.querySelector('${ITEM}')`), await ev("document.querySelector('#sidebar [class*=cheese-sb-services-mv-only]') === null")],
      [native, true, false, true], "처음 값: 치지직 화면 그대로");

    await set({ cheeseSidebarServicesMode: "group" });
    same([await names(), await ev(shown(GAME)), await ev(shown("#sidebar ._title_1")), await ev(shown("#cheese-sidebar-multiview")), await ev(shown("#cheese-sidebar-shortcuts"))],
      [[...native, "services"], false, false, true, true], "묶으면 맨 위 메뉴에 항목 하나, 원래 구역에는 멀티뷰·확장 바로가기만");

    await clickOn(`${ITEM} > a`);
    same(await menuItems(), LINKS, "누르면 치지직 링크를 읽은 목록(새 창 표시 포함)");
    same(await ev(`(() => { const m = document.querySelector('${MENU}').getBoundingClientRect(); const a = document.querySelector('${ITEM} > a'); const r = a.getBoundingClientRect(); return [m.left >= r.right, Math.abs(m.top - r.top) <= 1, a.getAttribute('aria-expanded'), document.activeElement.textContent.includes('네이버 게임')]; })()`),
      [true, true, "true", true], "항목 옆에 뜨고 첫 줄에 초점");
    await shot("sv-expanded");
    const key = async () => { for (const type of ["keyDown", "keyUp"]) await s("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); };
    await key();
    same(await ev(`[!!document.querySelector('${MENU}'), document.querySelector('${ITEM} > a').getAttribute('aria-expanded')]`), [false, "false"], "Esc 로 닫힌다");
    for (const [label, act] of [
      ["다시 누르면", () => clickOn(`${ITEM} > a`)],
      ["바깥을 누르면", () => clickOn("#layout-body")],
      ["스크롤하면", () => ev("document.dispatchEvent(new Event('scroll'))")],
      ["창 크기가 바뀌면", () => ev("window.dispatchEvent(new Event('resize'))")],
    ]) {
      await clickOn(`${ITEM} > a`);
      const opened = await ev(shown(MENU));
      await act();
      same([opened, await ev(shown(MENU))], [true, false], `${label} 닫힌다`);
    }

    // 두 목록이 동시에 열리지 않는다(마우스, 키보드로 누를 때)
    await clickOn(`${ITEM} > a`);
    await clickOn("#cheese-sidebar-shortcuts > a");
    same([await ev(shown(MENU)), await ev(shown(SC_MENU))], [false, true], "확장 바로가기를 열면 서비스 목록은 닫힌다");
    await ev(`document.querySelector('${ITEM} > a').click()`);
    same([await ev(shown(MENU)), await ev(shown(SC_MENU))], [true, false], "키보드로 열어도 하나만");
    await key();

    // 목록 안 리더보드: 미리보기 없음, 누르면 치지직 라우터로
    await set({ cheeseSidebarLeaderboardPopover: true });
    await clickOn(`${ITEM} > a`);
    const lb = await ev(`(() => { const r = document.querySelector('${MENU} a[href^="/leader-board"]').getBoundingClientRect(); return [r.left + 20, r.top + 10]; })()`);
    await s("Input.dispatchMouseEvent", { type: "mouseMoved", x: lb[0], y: lb[1] });
    await wait(800);
    check(!(await ev("!!document.getElementById('cheese-leaderboard-popover')")), "목록 안 리더보드에는 미리보기가 뜨지 않는다");
    await clickOn(`${MENU} a[href^="/leader-board"]`);
    same([await ev("nav.splice(0)"), await ev(shown(MENU))], [["/leader-board/lol"], false], "사이트 안 링크는 새로고침 없이 한 번 이동하고 닫힌다");
    await clickOn(`${ITEM} > a`);
    await clickOn(`${MENU} a[href="https://game.naver.com"]`);
    same([await ev("nav.splice(0)"), await ev(shown(MENU))], [["browser:https://game.naver.com:_blank"], false], "새 창 링크는 브라우저에 맡기고 닫힌다");

    // 접힌 사이드바: 짧은 이름·<br> 정리, 글자 넘침 없음
    await ev("render(false)");
    await until(shown(ITEM));
    await wait(300);
    same(await ev(`(() => { const li = document.querySelector('${ITEM}'); const r = li.querySelector('span').getBoundingClientRect(); const b = document.getElementById('sidebar').getBoundingClientRect(); return [document.querySelectorAll('[id="cheese-sidebar-services"]').length, r.left >= b.left && r.right <= b.right]; })()`), [1, true], "접힌 사이드바로 다시 그려도 하나만, 글자가 넘치지 않는다");
    // 실측: 치지직 접힌 항목 글자 자리는 약 42px 이라 '서비스 바/로가기'로 나뉘었다.
    same(await ev(`(() => { const lines = (id) => { const t = document.querySelector(id + ' span').firstChild; const out = []; let top = null; for (let i = 0; i < t.length; i += 1) { const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 1); const y = Math.round(r.getBoundingClientRect().top); if (t.data[i] === ' ') continue; if (y !== top) out.push(''); top = y; out[out.length - 1] += t.data[i]; } return out.join('/'); };
      const a = [...document.querySelectorAll('${ITEM} > a, #cheese-sidebar-shortcuts > a')]; a.forEach((x) => { x.style.width = '46px'; }); const got = [lines('${ITEM}'), lines('#cheese-sidebar-shortcuts')]; a.forEach((x) => { x.style.width = ''; }); return got; })()`), ["서비스/바로가기", "확장/바로가기"], "접힌 이름은 낱말에서 나뉜다");
    check(!(await ev(shown(GAME))), "접힌 사이드바에서도 원래 구역은 숨는다");
    await clickOn(`${ITEM} > a`);
    same(await menuItems(), LINKS, "접힌 사이드바에서도 온전한 이름");
    await shot("sv-collapsed");
    await key();

    // 치지직이 항목을 더하면 따라가고, 리더보드를 맨 위 메뉴로 옮기면 뺀다
    await ev(`render(true); document.querySelector('${GAME}').closest('ul').insertAdjacentHTML('beforeend', li('/newservice', '새 서비스') + '<li><a href="javascript:void 0"><span>이상한 링크</span></a></li>')`);
    await set({ cheeseSidebarLeaderboardPosition: "top" });
    await clickOn(`${ITEM} > a`);
    same((await menuItems()).map(([n]) => n), ["네이버 게임", "치지직 라운지", "새 서비스"], "새 항목은 따라가고 옮긴 리더보드·http 가 아닌 링크는 뺀다");
    await key();

    // 순서: 예전 저장값에는 맨 뒤, 정하면 그 자리
    await set({ cheeseSidebarMultiviewPosition: "top" });
    same(await names(), ["lives", "clips", "category", "schedule", "leaderboard", "following", "multiview", "shortcuts", "services"], "기본 순서: 멀티뷰·확장 바로가기 다음");
    check(!(await ev(shown("#sidebar nav:nth-of-type(2)"))), "멀티뷰도 맨 위 메뉴면 원래 구역은 통째로 숨는다");
    await set({ cheeseSidebarTopMenuOrder: ["multiview", "following", "lives", "clips", "category", "schedule", "cheezefarm"] });
    same(await names(), ["multiview", "shortcuts", "following", "lives", "clips", "category", "schedule", "leaderboard", "services"], "예전 순서: 정한 자리는 그대로, 새 항목은 뒤에");
    await set({ cheeseSidebarTopMenuOrder: ["services", "lives"] });
    same((await names()).slice(0, 2), ["services", "lives"], "맨 앞으로 옮기기");

    // 새로고침(기능 설정을 저장한 적이 없는 상태)
    await s("Page.reload");
    await wait(300);
    await until(shown(ITEM));
    await wait(300);
    check((await ev("window.flash")) <= 1, "새로고침 때 원래 구역이 보였다 사라지지 않는다", await ev("window.flash"));

    // 오른쪽 사이드바: 목록은 왼쪽으로, 열린 채 옮겨도 따라간다
    await clickOn(`${ITEM} > a`);
    await set({ cheeseFeatureHidden: { sidebarRight: true } });
    await wait(400);
    same(await ev(`(() => { const m = document.querySelector('${MENU}').getBoundingClientRect(); const r = document.querySelector('${ITEM} > a').getBoundingClientRect(); return [r.left > innerWidth / 2, m.right <= r.left]; })()`), [true, true], "오른쪽 사이드바면 왼쪽으로 펼친다(열린 채 바꿔도 따라간다)");
    await shot("sv-right");

    // 표시 스위치를 끄면 묶은 항목·열린 목록도 사라진다
    await set({ cheeseFeatureHidden: { sbServices: true } });
    await wait(300);
    same([await ev(`!!document.querySelector('${ITEM}')`), await ev(shown(MENU)), await ev(shown(GAME))], [false, false, false], "'서비스 바로가기'를 끄면 묶은 항목도 없다");
    await set({ cheeseFeatureHidden: {}, cheeseSidebarServicesMode: "open", cheeseSidebarLeaderboardPosition: "services", cheeseSidebarMultiviewPosition: "services" });
    await settings.ev("chrome.storage.local.remove('cheeseSidebarTopMenuOrder')");
    await wait(400);
    same([await names(), await ev(shown(GAME)), await ev("getComputedStyle(document.querySelector('#sidebar a[href=\"/lives\"]').closest('ul')).display")], [native, true, "block"], "처음 값으로 돌리면 치지직 화면 그대로");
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
