// 피버타임 모아보기 페이지(/fever-now)의 팔로잉·그룹 칩과 카드 자리 고정: 치지직 카드를 숨기기만 하는지, 목록이 바뀔 때
// 새 카드가 새지 않는지, 빠진 카드의 사본이 엉뚱한 자리에 뜨지 않는지, 남은 카드가 밀리지 않는지.
//
// 실제 확장을 헤드리스 Chrome 에 싣고 가짜 치지직 페이지(2026-12-25 실측 구조)에서 본다.
// 채널·그룹 이름은 모두 지어낸 값이다. SHOT_DIR 를 주면 화면을 PNG 로 남긴다.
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

// 가짜 페이지: draw(목록) 은 치지직처럼 구역과 카드를 다시 그린다. 상태 칩을 누르면 그 구역만 남긴다.
// flip() 은 치지직과 같은 차례로 자리를 재서, 남은 카드를 미끄러지게 하고 빠진 카드의 사본을 흐리게 한다(스크립트 실측).
const hash = (n) => n.toString(16).padStart(32, "0");
const PAGE = `<!doctype html><html class="theme_dark"><meta charset="utf-8"><title>fake</title><style>
body{margin:0;background:#0e0f10;color:#dfe2ea;font:14px sans-serif}html:not(.theme_dark) body{background:#f9f9f9;color:#2e3033}h3{font-size:20px}ul{list-style:none;margin:0;padding:0}
#layout-body{max-width:1200px;margin:0 auto;padding:80px 16px}._filter_1{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-top:30px}._status_1{overflow:auto}._list_2{display:flex;gap:4px}
._item_3{height:28px;padding:0 9px;border:0;border-radius:14px;background:#2e3033;color:#9da5b6;font:700 13px serif}._item_3[aria-selected=true]{background:#dfe2ea;color:#0e0f10}
._option_1{display:flex;gap:15px;align-items:center;flex:none}._content_1{margin-top:30px;position:relative}section._group_1+section._group_1,._group_1+._group_1{margin-top:30px}ul._list_1{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:14px}li._card_1{height:120px;border:1px solid #555;border-radius:16px;padding:10px}
@media(max-width:767.98px){._filter_1{flex-direction:column;align-items:stretch;gap:10px}}</style>
<div id="root"><header id="header" style="height:60px"></header><aside id="sidebar"></aside><div id="layout-body"><div class="_container_1"><div id="slot"></div></div></div></div>
<script>
${"LOGIN"}
const SEC = [["ENDING_SOON", "마감 임박"], ["RUNNING", "진행 중"], ["COLLECTING", "모집 중"]];
let tab = "ALL", now = {};
window.draw = (next = now) => { now = next; const box = document.querySelector("._container_1");
  if (!box.querySelector("._filter_1")) box.innerHTML = '<div class="_filter_1"><div class="_status_1"><div class="_list_2" role="tablist">' + [["ALL", "전체"], ...SEC].map(([id, name]) => '<button type="button" role="tab" id="' + id + '" class="_item_3 _solid_3" aria-selected="' + (id === tab) + '">' + name + '</button>').join("") + '</div></div><div class="_option_1">레벨순</div></div><div class="_content_1"></div>';
  const content = box.querySelector("._content_1"), old = new Map([...content.querySelectorAll("li")].map((li) => [li.dataset.feverNowCard, li]));
  const keep = SEC.filter(([id]) => (tab === "ALL" || tab === id) && now[id]?.length).map(([id, name]) => { const s = document.createElement("section"); s.className = "_group_1"; s.setAttribute("aria-labelledby", "fever-now-" + id);
    s.innerHTML = '<div class="_group_header_1"><h3 id="fever-now-' + id + '">' + name + '<span class="_group_count_1">' + now[id].length + '</span></h3></div><ul class="_list_1"></ul>';
    now[id].forEach((n) => { const key = n.toString(16).padStart(32, "0"); let li = old.get(key); if (!li) { li = document.createElement("li"); li.className = "_card_1"; li.dataset.feverNowCard = key; li.innerHTML = "<a href='/live/" + key + "'>방송" + n + "</a>"; } s.querySelector("ul").append(li); }); return s; });
  const same = [...content.children].filter((el) => el.matches("section")); same.forEach((el) => el.remove()); content.append(...keep); flip(content); };
let last = null;
function flip(root) {
  root.querySelectorAll(":scope > li").forEach((el) => el.remove());
  const base = root.getBoundingClientRect(), at = new Map();
  root.querySelectorAll("[data-fever-now-card]").forEach((el) => { const r = el.getBoundingClientRect(); at.set(el.dataset.feverNowCard, { el, x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }); });
  if (last) { at.forEach((now, id) => { const old = last.get(id); if (old && (old.x !== now.x || old.y !== now.y)) now.el.animate([{ transform: "translate(" + (old.x - now.x) + "px," + (old.y - now.y) + "px)" }, { transform: "none" }], 300); });
    last.forEach((old, id) => { if (at.has(id)) return; const g = old.el.cloneNode(true); g.removeAttribute("data-fever-now-card"); g.setAttribute("aria-hidden", "true"); g.setAttribute("role", "presentation");
      Object.assign(g.style, { position: "absolute", left: old.x + "px", top: old.y + "px", width: old.w + "px", height: old.h + "px" }); root.append(g); g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" }).onfinish = () => g.remove(); }); }
  last = at;
}
document.addEventListener("click", (e) => { const t = e.target.closest("[role=tab]"); if (!t) return; tab = t.id; document.querySelectorAll("[role=tab]").forEach((b) => b.setAttribute("aria-selected", b === t)); draw(); });
draw({ ENDING_SOON: [1, 2], RUNNING: [3, 4, 5], COLLECTING: [6, 7] });
</script></html>`;
const LOGIN = `localStorage.setItem("userStatus.idhash","${"f".repeat(32)}");`;
let login = true;
let followStatus = 200;
const asked = [];
const api = (url) => {
  if (/fevertime|followings/.test(url)) asked.push(new URL(url).pathname);
  if (url.includes("/channels/followings?")) return { code: 200, content: { totalPage: 1, followingList: [1, 4, 7, 77].map((n) => ({ channelId: hash(n), channel: { channelId: hash(n), channelName: `방송${n}`, channelImageUrl: "" }, streamer: { openLive: true } })) } };
  return {};
};

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-fever-now-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging",
    `--user-data-dir=${prof}`, "--no-first-run", "--host-resolver-rules=MAP * ~NOTFOUND", "--window-size=1280,800"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const deadline = setTimeout(() => { console.error("시간 초과"); chrome.kill(); process.exit(1); }, 150000);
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
        const body = doc ? PAGE.replace("LOGIN", login ? LOGIN : "localStorage.clear();") : JSON.stringify(api(request.url));
        void s("Fetch.fulfillRequest", { requestId, responseCode: request.url.includes("/followings?") ? followStatus : 200, body: Buffer.from(body).toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: doc ? "text/html; charset=utf-8" : "application/json" },
            { name: "Access-Control-Allow-Origin", value: "https://chzzk.naver.com" }, { name: "Access-Control-Allow-Credentials", value: "true" }, { name: "Access-Control-Allow-Headers", value: "*" }] }).catch(() => {});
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
    const URL_NOW = "https://chzzk.naver.com/fever-now";
    const page = await open(URL_NOW, true);
    const { ev, until, s } = page;
    const shot = async (name) => {
      if (!process.env.SHOT_DIR) return;
      const { data } = await s("Page.captureScreenshot", { format: "png" });
      fs.writeFileSync(path.join(process.env.SHOT_DIR, `${name}.png`), Buffer.from(data, "base64"));
    };
    const BAR = "document.querySelector('.cheese-fever-now-bar')";
    const cards = () => ev("[...document.querySelectorAll('li[data-fever-now-card]')].filter((li) => li.getClientRects().length).map((li) => li.textContent.slice(2)).join(' ')");
    const heads = () => ev("[...document.querySelectorAll('section h3')].filter((h) => h.getClientRects().length).map((h) => h.firstChild.data + ' ' + (getComputedStyle(h.querySelector('span'), '::after').content.replace(/^none$|\"/g, '') || h.querySelector('span').textContent)).join(' / ')");
    const click = async (selector) => {
      const at = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      for (const type of ["mousePressed", "mouseReleased"]) await s("Input.dispatchMouseEvent", { type, x: at[0], y: at[1], button: "left", clickCount: 1 });
      await wait(120);
    };
    const key = async (name) => {
      for (const type of ["keyDown", "keyUp"]) await s("Input.dispatchKeyEvent", { type, key: name, code: name });
      await wait(80);
    };
    const labels = () => ev(`[...${BAR}.querySelectorAll('.cheese-fever-now-chip')].map((b) => b.textContent.trim() + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''))`);
    // 0.35초 동안 매 프레임: 보이는 사본의 수와, 제자리에서 벗어나 미끄러지는 카드의 수(가장 많을 때).
    const motion = (code) => ev(`(async () => { ${code}; let ghosts = 0, slides = 0; for (const t = performance.now(); performance.now() - t < 350; await new Promise(requestAnimationFrame)) {
      ghosts = Math.max(ghosts, [...document.querySelectorAll('._content_1 > li')].filter((li) => li.getClientRects().length).length);
      slides = Math.max(slides, [...document.querySelectorAll('li[data-fever-now-card]')].filter((li) => li.getClientRects().length && getComputedStyle(li).transform !== 'none').length); } return [ghosts, slides]; })()`);
    const FOLLOW = ".cheese-fever-now-bar > [data-fever-now-pick=following]";
    const GROUP = "[data-fever-now-menu]";

    console.log("[팔로잉]");
    check(await until(`!!${BAR}`), "로그인했으면 상태 칩 뒤에 칩을 둔다");
    same([await labels(), await cards()], [["팔로잉 3"], "1 2 3 4 5 6 7"], "전용 팔로잉을 쓰지 않으면 '팔로잉' 칩만, 고르기 전에는 모두 보인다");
    same(await ev(`(() => { const b = ${BAR}, f = b.parentElement.children, r = (e) => e.getBoundingClientRect(); return [[...f].map((e) => e.className.split(' ')[0]), Math.round(r(b).left - r(f[0]).right), r(b).height, r(b.lastElementChild).height, getComputedStyle(b.lastElementChild).fontFamily]; })()`),
      [["_status_1", "cheese-fever-now-bar", "_option_1"], 16, 28, 28, "serif"], "상태 칩 바로 뒤, 같은 높이·글꼴");
    await click(FOLLOW);
    same([await labels(), await cards(), await heads()], [["팔로잉 3*"], "1 4 7", "마감 임박 1 / 진행 중 1 / 모집 중 1"], "고르면 팔로잉 채널만, 제목의 수도 보이는 수로");
    await click("#RUNNING");
    same([await cards(), await heads()], ["4", "진행 중 1"], "치지직 상태 칩과 함께 걸러진다");
    await click("#ALL");

    console.log("[목록이 바뀔 때]");
    const leak = await ev(`(async () => { const seen = []; let on = true; const look = () => { if (!on) return; document.querySelectorAll('li[data-fever-now-card]').forEach((li) => { if (li.getClientRects().length) seen.push(li.textContent.slice(2)); }); requestAnimationFrame(look); };
      draw({ ENDING_SOON: [4, 8], RUNNING: [1, 9, 10], COLLECTING: [11] }); look(); await new Promise((r) => setTimeout(r, 700)); on = false; return [...new Set(seen)].sort().join(' '); })()`);
    same([leak, await cards(), await heads()], ["1 4", "4 1", "마감 임박 1 / 진행 중 1"], "새로 들어온 다른 채널 카드가 잠깐도 보이지 않고, 빈 구역은 숨는다");
    const writes = await ev(`(async () => { let n = 0; const o = new MutationObserver((l) => { n += l.length; }); o.observe(document.querySelector('._container_1'), { childList: true, subtree: true, attributes: true, characterData: true }); await new Promise((r) => setTimeout(r, 1200)); o.disconnect(); return n; })()`);
    same(writes, 0, "목록이 그대로면 페이지를 다시 고치지 않는다");
    await ev("draw({ RUNNING: [2, 3] })");
    await until("!!document.querySelector('.cheese-fever-now-empty')");
    same([await cards(), await ev("document.querySelector('.cheese-fever-now-empty strong').textContent")], ["", "팔로잉 채널 중 해당하는 방송이 없습니다"], "한 곳도 없으면 안내한다");
    await shot("fnow-empty");
    await click(".cheese-fever-now-empty button");
    same([await cards(), await ev("!!document.querySelector('.cheese-fever-now-empty')"), await heads()], ["2 3", false, "진행 중 2"], "'모든 채널 보기'로 되돌아간다");
    await ev("draw({ RUNNING: [1, 2], COLLECTING: Array.from({ length: 100 }, (_, i) => i + 4) })");
    await click(FOLLOW);
    same(await ev("document.querySelector('#fever-now-COLLECTING').getAttribute('data-cheese-fever-now-note')"), "마감이 가까운 100곳 안에서 찾습니다", "모집 중이 100곳으로 잘렸을 때만 안내한다");
    await click(FOLLOW);
    same([await labels(), (await cards()).split(" ").length], [["팔로잉 4"], 102], "켜진 칩을 다시 누르면 모두 보인다");

    console.log("[치지직의 움직임]");
    same(await ev("[document.querySelector('.cheese-fever-now-hold input').checked, document.querySelectorAll('section [style*=grid]').length]"), [false, 0], "자리 고정은 켜기 전에는 꺼져 있다");
    await ev("draw({ RUNNING: [1, 2, 3, 4, 5, 6] })");
    await wait(900);
    const nativeMove = await motion("draw({ RUNNING: [2, 3, 4, 5, 6] })");
    same(nativeMove, [1, 5], "둘 다 쓰지 않으면 치지직 움직임(빠진 카드의 사본·미끄러짐) 그대로");
    await wait(400);
    await click(FOLLOW);
    same([await motion("draw({ RUNNING: [2, 4, 5, 6] })"), await cards()], [[0, 0], "4"], "거르는 동안 숨긴 카드가 빠져도 사본이 왼쪽 위에 뜨지 않는다");
    await click(FOLLOW);
    same(await motion("draw({ RUNNING: [2, 4, 5] })"), [0, 0], "거르기를 푼 뒤 첫 변경에서 카드가 왼쪽 위에서 날아오지 않는다");
    await wait(600);
    same(await motion("draw({ RUNNING: [4, 5] })"), [1, 2], "그다음부터는 치지직 움직임으로 돌아온다");

    console.log("[자리 고정]");
    await set({ cheeseFeverNowHold: true });
    await ev("draw({ ENDING_SOON: [1, 2], RUNNING: [3, 4, 5, 6, 7], COLLECTING: [8, 9, 10, 11, 12] })");
    await wait(300);
    const places = () => ev(`Object.fromEntries([...document.querySelectorAll('li[data-fever-now-card]')].filter((li) => li.getClientRects().length).map((li) => { const r = li.getBoundingClientRect(); return [li.textContent.slice(2), [Math.round(r.left), Math.round(r.top + scrollY)].join()]; }))`);
    const p0 = await places();
    const pick = (from, ids) => Object.fromEntries(ids.map((n) => [n, from[n]]));
    same(await motion("draw({ ENDING_SOON: [1, 2], RUNNING: [4, 5, 7], COLLECTING: [9, 10, 11, 12] })"), [0, 0], "카드가 빠져도 미끄러지지 않는다");
    same(await places(), pick(p0, [1, 2, 4, 5, 7, 9, 10, 11, 12]), "남은 카드는 모두 제자리");
    await ev("draw({ ENDING_SOON: [1, 2], RUNNING: [20, 7, 4, 5], COLLECTING: [21, 12, 9, 10, 11, 22] })");
    await wait(150);
    const p1 = await places();
    same([pick(p1, [1, 2, 4, 5, 7, 9, 10, 11, 12]), p1[20], p1[21]], [pick(p0, [1, 2, 4, 5, 7, 9, 10, 11, 12]), p0[3], p0[8]], "순서가 바뀌고 새 방송이 들어와도 제자리, 새 방송은 빈칸부터");
    await ev("draw({ RUNNING: [7, 4, 5], COLLECTING: [9, 10, 11] })");
    await wait(150);
    same([await places(), await ev("document.querySelector('[data-cheese-fever-now-gap] h3')?.textContent")], [pick(p0, [4, 5, 7, 9, 10, 11]), "마감 임박0"], "구역이 비어도 아래 구역이 올라오지 않는다");
    await shot("fnow-hold");
    await ev("draw({ RUNNING: [7], COLLECTING: [9] })");
    await wait(150);
    await ev("draw({ COLLECTING: [9] })");
    await wait(150);
    same([await places(), await ev("[...document.querySelectorAll('[data-cheese-fever-now-gap]')].map((el) => el.dataset.cheeseFeverNowGap).join()")], [pick(p0, [9]), "ENDING_SOON,RUNNING"], "두 구역이 비어도 차례대로 자리를 지킨다");
    await ev("draw({ ENDING_SOON: [30], RUNNING: [7, 31], COLLECTING: [9] })");
    await wait(150);
    const p2 = await places();
    same([p2[30], p2[9], await ev("document.querySelectorAll('[data-cheese-fever-now-gap]').length")], [p0[1], p0[9], 0], "다시 생기면 그 자리로 들어온다");
    await ev("draw({ RUNNING: [7, 4, 31, 5] })");
    await wait(150);
    same(await ev("[...document.querySelectorAll('[data-cheese-fever-now-gap]')].map((el) => el.dataset.cheeseFeverNowGap).join()"), "ENDING_SOON", "아래에 아무것도 없는 구역의 자리는 남기지 않는다");
    await click("#ALL");
    await wait(150);
    same(await ev("[...document.querySelectorAll('li[data-fever-now-card]')].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top || a.getBoundingClientRect().left - b.getBoundingClientRect().left).map((li) => li.textContent.slice(2)).join(' ')"), "7 4 31 5", "켜진 칩을 다시 누르면 치지직 순서대로 정리한다");
    await ev("draw({ RUNNING: [4, 31, 5], COLLECTING: [9] })");
    await wait(150);
    const wide = await places();
    const colsAt = async (width) => {
      await s("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await wait(400);
      return ev("[new Set([...document.querySelectorAll('li[data-fever-now-card]')].map((li) => Math.round(li.getBoundingClientRect().left))).size, document.documentElement.scrollWidth <= innerWidth]");
    };
    same([await colsAt(700), await colsAt(420)], [[2, true], [1, true]], "창을 좁히면 열이 줄고 카드가 넘치지 않는다");
    await s("Emulation.clearDeviceMetricsOverride");
    await wait(400);
    same(await places(), wide, "다시 넓히면 처음 자리로 돌아온다");
    const SWITCH = "document.querySelector('._option_1 > .cheese-fever-now-hold input')";
    const saved = () => settings.ev("chrome.storage.local.get('cheeseFeverNowHold').then((v) => v.cheeseFeverNowHold)");
    same(await ev(`[${SWITCH}.checked, document.querySelector('._option_1').firstElementChild.className]`), [true, "cheese-fever-now-hold"], "정렬 앞에 '자리 고정' 스위치를 둔다");
    await shot("fnow-switch");
    await click(".cheese-fever-now-hold");
    await wait(200);
    same([await ev("document.querySelectorAll('section [style*=grid], [data-cheese-fever-now-gap]').length"), await saved(), await ev(`${SWITCH}.checked`)], [0, false, false], "끄면 정해 둔 자리를 모두 걷고 설정에도 남긴다");
    await ev(`${SWITCH}.focus()`);
    await s("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", text: " ", windowsVirtualKeyCode: 32 });
    await s("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
    await wait(300);
    same([await ev("document.querySelectorAll('section li[style*=grid]').length > 0"), await saved()], [true, true], "키보드로 다시 켠다");
    await set({ cheeseFeverNowHold: false });
    same(await ev(`${SWITCH}.checked`), false, "설정에서 바꾸면 스위치도 따라간다");
    await set({ cheeseFeverNowHold: true });

    console.log("[그룹]");
    await set({ cheeseFeatureHidden: { sbFollowCustom: true }, cheeseFollowFavorites: [hash(4)], cheeseFollowCustomGroups: [
      { id: "g1", name: "게임 <b>친구</b>", color: "#5a8dee", icon: "star", channelIds: [hash(2), hash(5)] }, { id: "g2", name: "노래방", color: "#c95fc0", icon: "star", channelIds: [hash(900)] }] });
    await ev("draw({ ENDING_SOON: [1, 2], RUNNING: [3, 4, 5], COLLECTING: [6, 7] })");
    check(await until(`!!document.querySelector('${GROUP}')`), "전용 팔로잉 그룹이 있으면 '그룹' 메뉴가 붙는다");
    await click(GROUP);
    same(await ev("[...document.querySelectorAll('.cheese-fever-now-menu button')].map((b) => [b.querySelector('span:not([aria-hidden])').textContent, b.querySelector('em')?.textContent || '', b.className])"),
      [["모든 채널", "", ""], ["즐겨찾기", "1", ""], ["게임 <b>친구</b>", "2", ""], ["노래방", "0", "is-zero"]], "메뉴: 이름은 글자 그대로, 방송이 없는 그룹은 흐리게");
    await shot("fnow-menu");
    await key("ArrowDown");
    await key("ArrowDown");
    await ev("draw({ ENDING_SOON: [2], RUNNING: [3, 4, 5], COLLECTING: [1, 6, 7] })");
    await wait(200);
    same(await ev("document.activeElement.dataset.feverNowPick"), "custom:g1", "방향키로 고르는 중에 목록이 바뀌어도 자리를 지킨다");
    await key("Escape");
    same(await ev("[!!document.querySelector('.cheese-fever-now-menu'), document.activeElement.hasAttribute('data-fever-now-menu')]"), [false, true], "Esc 로 닫으면 단추로 돌아온다");
    await click(GROUP);
    await click("[data-fever-now-pick='custom:g1']");
    same([await labels(), await cards()], [["팔로잉 3", "게임 <b>친구</b> 2*"], "2 5"], "그룹을 고르면 그 그룹만");
    await ev("document.documentElement.classList.remove('theme_dark')");
    await click(GROUP);
    await shot("fnow-light");
    await s("Emulation.setDeviceMetricsOverride", { width: 600, height: 800, deviceScaleFactor: 1, mobile: false });
    await wait(200);
    same(await ev("[document.documentElement.scrollWidth <= innerWidth, document.querySelector('.cheese-fever-now-menu').getBoundingClientRect().right <= innerWidth]"), [true, true], "좁은 창에서도 넘치지 않는다");
    await shot("fnow-narrow");
    await s("Emulation.clearDeviceMetricsOverride");
    await click("h3");
    same(await ev("!!document.querySelector('.cheese-fever-now-menu')"), false, "바깥을 누르면 메뉴가 닫힌다");

    console.log("[끄기·이동·새로고침]");
    await s("Page.reload");
    check(await until("[...document.querySelectorAll('li[data-fever-now-card]')].filter((li) => li.getClientRects().length).length === 2"), "새로고침해도 고른 그룹을 지킨다");
    await ev("history.pushState({}, '', '/lives'); document.querySelector('#layout-body').append(document.createElement('p'))");
    check(await until(`!${BAR} && !${SWITCH} && !document.documentElement.hasAttribute('data-cheese-fever-now-filter')`), "다른 페이지로 가면 걷는다");
    await ev("history.pushState({}, '', '/fever-now'); document.querySelector('#layout-body').append(document.createElement('p'))");
    check(await until(`!!${BAR}`), "돌아오면 다시 붙는다");
    await set({ cheeseFeverNowFollowFilter: false });
    same([await ev(`!!${BAR}`), await cards()], [false, "1 2 3 4 5 6 7"], "설정을 끄면 치지직 화면 그대로");
    await set({ cheeseFeverNowFollowFilter: true, cheeseFeatureHidden: {} });
    followStatus = 500;
    const failedPage = await open(URL_NOW, true);
    await wait(2500);
    same(await failedPage.ev(`[!!${BAR}, document.querySelectorAll('li[data-fever-now-card]').length]`), [false, 7], "팔로잉을 받지 못하면 칩을 두지 않고 카드도 숨기지 않는다");
    same(asked.filter((p) => p.includes("fevertime")), [], "피버타임 목록은 따로 받지 않는다");
    followStatus = 200;
    login = false;
    const guest = await open(URL_NOW, true);
    await wait(2000);
    same(await guest.ev(`[!!${BAR}, !!${SWITCH}]`), [false, true], "로그인하지 않았으면 칩은 두지 않고, 자리 고정 스위치는 둔다");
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
