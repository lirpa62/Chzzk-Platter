// 사이드바 피버타임 모아보기(설정 › 사이드바): 맨 위 메뉴의 항목과 호버 미리보기.
//
// 실제 확장을 헤드리스 Chrome 에 싣고 가짜 치지직 페이지(2026-12-23 실측 사이드바, 펼침·접힘)에서 본다.
// 채널 이름은 모두 지어낸 값이다. SHOT_DIR 를 주면 화면을 PNG 로 남긴다.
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
localStorage.setItem("userStatus.idhash","${"f".repeat(32)}");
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
render(true);
document.addEventListener("click", (e) => { const a = e.target.closest("a"); if (!a || a.closest('[id^="cheese-"]') || e.defaultPrevented) return; e.preventDefault(); history.pushState({}, "", a.getAttribute("href")); });
</script></html>`;
const hash = (n) => n.toString(16).padStart(32, "0");
// 진행 중인 방송 번호. 레벨은 번호 + 1, 남은 시간은 넉넉히 둔다. 1·5 번은 팔로잉 채널이다.
let list = Array.from({ length: 14 }, (_, i) => i + 1);
let status = 200;
let edit = {}; // 방송 번호 → 바꿀 fevertime 값
const asked = [];
// 보상 이모티콘: 레벨 1~4 는 5개, 5~9 는 2개, 그 뒤는 1개. 색을 다르게 칠해 그림으로 쓴다.
const emojiOf = (level, k) => ({ emojiId: `e${level}_${k}`, imageUrl: `https://nng-phinf.pstatic.net/e/${level * 37 % 360}/${k}.svg` });
const rewards = Array.from({ length: 50 }, (_, i) => ({ rewardLevel: i + 1, emojis: Array.from({ length: i < 4 ? 5 : i < 9 ? 2 : 1 }, (__, k) => emojiOf(i + 1, k)) }));
let owned = [emojiOf(1, 0), emojiOf(4, 1), emojiOf(4, 3), emojiOf(5, 0), emojiOf(6, 0), emojiOf(6, 1), emojiOf(10, 0)];
const askedEmoji = [];
const api = (url) => {
  if (/emojis\/fevertime-reward-emojis|emoji-packs/.test(url)) {
    askedEmoji.push(url.split("/").pop());
    return { content: url.includes("emoji-packs") ? { fevertimeEmojiPacks: [{ emojis: owned }] } : { rewardLevelEmojis: rewards } };
  }
  if (url.includes("/fevertime")) {
    asked.push(new URL(url).pathname);
    return { content: { data: list.map((n) => ({
      liveInfo: { liveTitle: `제목 <b>${n}</b>`, concurrentUserCount: 1000 + n, channel: { channelId: hash(n), channelName: `방송${n}`, channelImageUrl: "", verifiedMark: n === 5 } },
      fevertime: { state: "RUNNING", roundId: `r${n}`, currentLevel: n, remainingDurationMilli: 200000 + n * 1000, nextLevelFilledPoints: 50, nextLevelTargetPoints: 100, ...edit[n] } })) } };
  }
  if (url.includes("/channels/followings?")) {
    return { code: 200, content: { totalPage: 1, followingList: [1, 5, 77].map((n) => ({ channelId: hash(n), channel: { channelId: hash(n), channelName: `방송${n}`, channelImageUrl: "" }, streamer: { openLive: true } })) } };
  }
  return {};
};
const MENU = "document.getElementById('cheese-sidebar-fever')";

(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), "cheese-sb-fever-"));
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
        const pic = /pstatic\.net\/e\/(\d+)\/(\d)\.svg/.exec(request.url);
        const body = doc ? PAGE : pic ? `<svg xmlns="http://www.w3.org/2000/svg" width="112" height="112"><rect width="112" height="112" fill="hsl(${Number(pic[1]) + pic[2] * 60},70%,55%)"/></svg>` : JSON.stringify(api(request.url));
        void s("Fetch.fulfillRequest", { requestId, responseCode: request.url.includes("/fevertime-lives") ? status : 200, body: Buffer.from(body).toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: doc ? "text/html; charset=utf-8" : pic ? "image/svg+xml" : "application/json" },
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
    const display = () => ev(`getComputedStyle(document.querySelector('#sidebar a[href="/lives"]').closest('ul')).display`);
    const native = ["lives", "clips", "category", "schedule", "following"];

    check(await until(MV), "확장이 사이드바에 항목을 넣었다");
    same([await names(), asked.length], [["lives", "clips", "category", "schedule", "following", "leaderboard", "fever"], 0], "처음 값: 팔로잉 → 리더보드 → 피버타임(치즈팜 위), 올리기 전에는 받지 않는다");
    await ev("document.querySelector('#sidebar a[href=\"/following\"]').closest('li').insertAdjacentHTML('afterend', li('/cheezefarm', '치즈팜') + li('/newbanner', '배너'))");
    same(await names(), ["lives", "clips", "category", "schedule", "following", "leaderboard", "fever", "cheezefarm", "newbanner"], "치즈팜과 모르는 배너보다 위에 선다");
    await set({ cheeseSidebarLeaderboardPosition: "services", cheeseSidebarFeverMenu: false });
    await ev("render(true)");
    await wait(300);
    same([await names(), await display()], [native, "block"], "둘 다 빼면 순서 규칙 없이 치지직 화면 그대로");

    console.log("[메뉴]");
    await set({ cheeseSidebarFeverMenu: true });
    same([await names(), await display()], [[...native, "fever"], "flex"], "켜면 맨 위 메뉴에 넣는다");
    same(await ev(`(() => { const a = document.querySelector('#cheese-sidebar-fever > a'); return [a.className, a.getAttribute('href'), a.textContent, a.hasAttribute('title'), !!a.querySelector('svg path')]; })()`),
      ["_menu_1", "/fever-now", "피버타임", false, true], "치지직 항목과 같은 모양, 모아보기로 가는 주소");
    await set({ cheeseSidebarTopMenuOrder: ["fever", "lives", "leaderboard"] });
    same(await names(), ["fever", "lives", "clips", "category", "schedule", "following"], "순서를 정하면 그 자리에 선다");
    await ev("render(false)");
    await until(`!!${MENU}`);
    await wait(300);
    same(await ev(`(() => { const li = ${MENU}; const r = li.querySelector('span').getBoundingClientRect(); const b = document.getElementById('sidebar').getBoundingClientRect(); return [document.querySelectorAll('[id="cheese-sidebar-fever"]').length, r.left >= b.left && r.right <= b.right, r.height < 24]; })()`), [1, true, true], "접힌 사이드바로 다시 그려도 하나만, 한 줄에 들어간다");
    await ev("render(true)");
    await until(`!!${MENU}`);
    await s("Page.reload");
    check(await until(`!!${MENU}`) && (await names())[0] === "fever", "새로고침해도 정한 자리에 있다");

    console.log("[미리보기]");
    const at = await ev(`(() => { const r = ${MENU}.querySelector('a').getBoundingClientRect(); return [r.left + 30, r.top + r.height / 2]; })()`);
    const move = (x, y) => s("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    const press = async (x, y) => { for (const type of ["mousePressed", "mouseReleased"]) await s("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); };
    const P = "document.getElementById('cheese-fever-popover')";
    const hover = async () => { await move(900, 700); await wait(400); await move(...at); await until(`!!${P}?.querySelector('[data-fv-link], .cheese-schedule-empty')`, 4000); await wait(150); };
    const rows = () => ev(`[...${P}.querySelectorAll('.cheese-fv-group, .cheese-fv-row, .cheese-fv-none, .cheese-fv-more')].map((el) => el.matches('.cheese-fv-row') ? el.querySelector('.cheese-lb-name').textContent : el.firstChild.textContent.trim() + (el.querySelector('em')?.textContent || ''))`);
    await hover();
    same(asked, ["/service/v1/fevertime-lives"], "열 때 목록 하나만 받는다");
    same(await rows(), ["팔로잉2", "방송5", "방송1", "다른 방송12", "방송14", "방송13", "방송12", "방송11", "방송10", "방송9", "방송8", "방송7", "방송6", "방송4", "2곳 더 보기"], "팔로잉과 다른 방송으로 나누고 레벨이 높은 순, 다른 방송은 10곳까지");
    same(await ev(`(() => { const r = ${P}.querySelector('.cheese-fv-row'); return [r.getAttribute('href'), r.querySelector('.cheese-fv-level').textContent, r.querySelector('.cheese-fv-bar i').style.width, r.querySelectorAll('.cheese-fv-sub')[0].textContent, r.querySelector('b') === null]; })()`),
      [`/live/${hash(5)}`, "LV.6", "50%", "1,005명 · 제목 <b>5</b>", true], "레벨·달성률·시청자·방제, 태그는 글자로 보인다");
    check(!/치즈|구독|후원/.test(await ev(`${P}.textContent`)), "남은 치즈·구독 수와 후원 문구가 없다");
    const box = await ev(`(() => { const p = ${P}.getBoundingClientRect(); return [p.left >= 240, p.right <= innerWidth, p.top >= 0, p.bottom <= innerHeight, ${P}.querySelector('[data-fv-list]').scrollWidth <= ${P}.querySelector('[data-fv-list]').clientWidth, new Set([...${P}.querySelectorAll('.cheese-fv-bar')].map((b) => Math.round(b.getBoundingClientRect().right))).size]; })()`);
    same(box, [true, true, true, true, true, 1], "화면 안에 들어가고, 막대 끝이 줄마다 맞는다");
    await shot("fever-panel");
    const tail = () => ev(`(() => { const p = ${P}, m = p.querySelectorAll('.cheese-fv-more'), e = m[m.length - 1]; return [p.querySelectorAll('[data-fv-key]').length, m.length, e.tagName, e.firstChild.textContent, e.getAttribute('href'), e.target || null]; })()`);
    same(await tail(), [12, 1, "BUTTON", "2곳 더 보기", null, null], "나머지는 '더 보기' 뒤에 둔다");
    await ev(`${P}.querySelector('[data-fv-more]').scrollIntoView()`);
    const moreAt = await ev(`(() => { const r = ${P}.querySelector('[data-fv-more]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await move(...moreAt);
    await press(...moreAt);
    await wait(100);
    same([await tail(), asked.length, (await rows()).slice(-3, -1)], [[14, 1, "A", "모아보기 열기", "/fever-now", "_blank"], 1, ["방송3", "방송2"]], "누르면 패널 안에서 더 받지 않고 펼치고, 끝에는 모아보기로 가는 버튼을 둔다");
    await shot("fever-panel-all");
    await ev(`${P}.querySelector('[data-fv-refresh]').click()`);
    await wait(900);
    same((await tail()).slice(0, 3), [14, 1, "A"], "새로 받아도 펼친 채로 있다");
    asked.length = 1;
    const time = () => ev(`${P}.querySelector('.cheese-fv-time').textContent`);
    const t0 = await time();
    await wait(2100);
    check(t0 !== await time() && /^\d:\d\d$/.test(t0), "남은 시간이 줄어든다", t0);

    await hover();
    same(asked.length, 1, "1분 안에 다시 열면 받아 둔 것을 쓴다");
    await ev(`${P}.querySelector('[data-fv-refresh]').click()`);
    await wait(900);
    same(asked.length, 2, "갱신 버튼은 바로 받는다");
    status = 500;
    await ev(`${P}.querySelector('[data-fv-refresh]').click()`);
    await wait(900);
    same([(await rows()).length > 10, await ev(`${P}.querySelector('[data-fv-note]').textContent`)], [true, "갱신하지 못했습니다"], "갱신에 실패해도 보이던 목록은 남는다");
    status = 200;

    console.log("[보상 이모티콘]");
    const row = (n) => `${P}.querySelector('[data-fv-key="${hash(n)}"]')`;
    list = [1, 4, 5, 6, 9, 10, 11];
    await hover();
    await ev(`${P}.querySelector('[data-fv-refresh]').click()`);
    await wait(900);
    same([askedEmoji.filter((x) => x === "fevertime-reward-emojis").length, askedEmoji.filter((x) => x === "emoji-packs").length <= 5], [1, true], "보상 목록은 한 번만 받는다");
    // 레벨 = 번호 + 1(도전 중) → 보상은 번호와 같은 레벨의 것
    const reward = (n) => ev(`(() => { const r = ${row(n)}.querySelector('.cheese-fv-reward'); return r && [r.textContent, r.querySelectorAll('img').length, r.querySelectorAll('.is-on').length, !!r.querySelector('.is-many'), r.classList.contains('is-done')]; })()`);
    same(await Promise.all([1, 4, 5, 6, 9, 10, 11].map(reward)),
      [["1/5", 4, 1, true, false], ["2/5", 3, 1, true, false], ["1/2", 1, 1, true, false], ["", 2, 1, true, true], ["0/2", 2, 1, true, false], ["", 1, 1, false, true], ["", 1, 1, false, false]],
      "아직 없는 것과 가진 수/전체, 하나뿐이면 그림만, 다 모으면 가진 것을 보인다");
    same(await ev(`(() => { const r = ${row(6)}.querySelector('.cheese-fv-reward'), i = r.querySelector('img.is-on').getBoundingClientRect(), v = r.querySelector('svg').getBoundingClientRect(); return [getComputedStyle(r.querySelector('img.is-on')).opacity, Math.abs(i.left + i.width / 2 - v.left - v.width / 2) < 1, Math.abs(i.top + i.height / 2 - v.top - v.height / 2) < 1, !!${row(4)}.querySelector('.cheese-fv-reward svg')]; })()`),
      ["0.32", true, true, false], "다 모은 레벨은 흐린 그림 가운데에 체크를 얹는다");
    check(await ev(`${P}.querySelectorAll('[title]').length === 0`), "브라우저 기본 툴팁을 쓰지 않는다");
    const on = () => ev(`[...${P}.querySelectorAll('.cheese-fv-row')].map((r) => [...r.querySelectorAll('.cheese-fv-stack img')].findIndex((x) => x.matches('.is-on')))`);
    const still = await on();
    await wait(2600);
    same(await on(), still, "올리지 않은 줄은 멈춰 있다");
    const mid = (sel) => ev(`(() => { const r = ${sel}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const at4 = await mid(`${row(4)}.querySelector('.cheese-fv-bar')`);
    await move(...at4);
    await wait(200);
    const on4 = () => ev(`[...${row(4)}.querySelectorAll('.cheese-fv-stack img')].findIndex((x) => x.matches('.is-on'))`);
    const turn = [await on4()];
    await wait(1200);
    turn.push(await on4());
    same(turn, [1, 2], "올린 줄은 아직 없는 이모티콘을 차례로 보인다");
    same((await on()).filter((x) => x > 0).length, 1, "다른 줄은 바뀌지 않는다");
    const T = `${P}.querySelector('.cheese-preview-tip')`;
    const tip = () => ev(`(() => { const t = ${T}, c = getComputedStyle(t), a = t.getBoundingClientRect(), b = ${P}.getBoundingClientRect(); return { show: c.visibility === 'visible' && c.opacity === '1', text: t.innerText.replace(/\\s+/g, ' '), back: c.backgroundColor, color: c.color, inside: a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom }; })()`);
    same((await tip()).show, false, "이모티콘에 올리기 전에는 설명이 없다");
    const over4 = async (n) => { await move(...await mid(`${row(n)}.querySelector('.cheese-fv-reward')`)); await wait(250); await until(`getComputedStyle(${T}).opacity === '1'`, 2000); return tip(); };
    same(await over4(4), { show: true, text: "LV.4 이모티콘2 / 5 보유 지금 끝나면 참여한 사람은 5개 중 1개를 무작위로 받습니다.", back: "rgb(51, 54, 60)", color: "rgb(242, 244, 245)", inside: true }, "이모티콘에 올리면 어두운 말풍선으로 알려 준다");
    await shot("fever-reward-dark");
    await ev("document.documentElement.className = ''");
    same(await over4(6), { show: true, text: "LV.6 이모티콘2 / 2 보유 이 레벨의 이모티콘을 모두 모았습니다.", back: "rgb(255, 255, 255)", color: "rgb(29, 31, 34)", inside: true }, "밝은 화면에서는 밝은 말풍선");
    same((await over4(11)).text, "LV.11 이모티콘아직 없음 지금 끝나면 참여한 사람이 받습니다.", "후보가 하나면 무작위라고 하지 않는다");
    const tone = () => ev(`(() => { const c = getComputedStyle(${P}.querySelector('[data-fv-refresh]'), '::after'); return [c.backgroundColor, c.color]; })()`);
    same(await tone(), ["rgb(255, 255, 255)", "rgb(29, 31, 34)"], "갱신 버튼의 말풍선도 같은 색(밝은 화면)");
    await ev("document.documentElement.className = 'theme_dark'");
    same(await tone(), ["rgb(51, 54, 60)", "rgb(242, 244, 245)"], "갱신 버튼의 말풍선도 같은 색(어두운 화면)");
    await move(...at4);
    await wait(250);
    same((await tip()).show, false, "이모티콘을 벗어나면 설명을 거둔다");
    owned = [...owned, emojiOf(4, 0)];
    await ev(`${P}.querySelector('[data-fv-refresh]').click()`);
    await wait(900);
    same((await reward(4))[0], "3/5", "갱신 버튼을 누르면 가진 수도 새로 받는다");
    await ev(`${P}.querySelector('[data-fv-refresh]').click()`);
    list = Array.from({ length: 14 }, (_, i) => i + 1);
    await wait(900);
    await move(...at);
    asked.length = 2;

    console.log("[실시간]");
    const fresh = async (n = 1) => { const from = asked.length; for (const t = Date.now(); asked.length < from + n && Date.now() - t < 15000; ) await wait(50); await wait(1300); };
    await hover();
    await ev(`${P}.querySelector('[data-fv-refresh]').click()`);
    await wait(900);
    await ev(`(${row(5)}.__kept = 1, ${row(5)}.querySelector('.cheese-fv-bar i').__kept = 1)`);
    edit = { 5: { nextLevelFilledPoints: 80 }, 1: { currentLevel: 2, nextLevelFilledPoints: 5, remainingDurationMilli: 299000 } };
    let from = Date.now();
    await fresh();
    check(Date.now() - from < 13000, "열려 있으면 10초마다 스스로 받는다", Date.now() - from);
    same(await ev(`(() => { const a = ${row(5)}, b = ${row(1)}; return [a.__kept, a.querySelector('.cheese-fv-bar i').__kept, a.querySelector('.cheese-fv-bar i').style.width, a.querySelector('.cheese-fv-right .cheese-fv-sub').textContent, b.querySelector('.cheese-fv-level').textContent, b.querySelector('.cheese-fv-level').classList.contains('is-up'), b.querySelector('.cheese-fv-bar i').style.width, /^4:5/.test(b.querySelector('.cheese-fv-time').textContent)]; })()`),
      [1, 1, "80%", "80%", "LV.3", true, "5%", true], "줄을 새로 만들지 않고 달성률·레벨·남은 시간만 바꾼다");
    check(!await ev(`!!${P}.querySelector('.is-loading')`), "스스로 받을 때는 갱신 버튼이 돌지 않는다");
    // 마우스가 목록 위에 있으면 순서를 지킨다
    const over = await ev(`(() => { const r = ${row(13)}.getBoundingClientRect(); return [r.left + 60, r.top + 20]; })()`);
    await move(...over);
    edit = { ...edit, 13: { currentLevel: 40 } };
    await fresh();
    same((await rows()).slice(3, 7), ["다른 방송12", "방송14", "방송13", "방송12"], "마우스를 올려 둔 동안 레벨이 올라도 줄이 자리를 바꾸지 않는다");
    await move(...at);
    await fresh();
    same((await rows()).slice(3, 6), ["다른 방송12", "방송13", "방송14"], "마우스가 목록을 벗어나면 레벨 순으로 다시 선다");
    // 시간이 다 된 줄
    edit = { ...edit, 14: { remainingDurationMilli: 1500 } };
    await fresh();
    list = list.filter((n) => n !== 14);
    await until(`${row(14)}?.querySelector('.cheese-fv-time').textContent === '확인 중'`, 6000);
    from = Date.now();
    check(await until(`!${row(14)}`, 12000) && Date.now() - from < 7000, "시간이 다 되면 몇 초 안에 다시 받아 끝난 방송을 뺀다", Date.now() - from);
    list = [...list, 14];
    edit = {};

    // 이동
    const rowAt = await ev(`(() => { const r = ${P}.querySelector('.cheese-fv-row').getBoundingClientRect(); return [r.left + 60, r.top + 20]; })()`);
    await move(...rowAt);
    const path0 = await ev("location.pathname");
    await press(...rowAt);
    await wait(600);
    const opened = (await call("Target.getTargets")).targetInfos.filter((t) => t.type === "page" && t.url.endsWith(`/live/${hash(5)}`));
    same([opened.length, await ev("location.pathname"), await ev(`!!${P}`)], [1, path0, false], "줄을 누르면 그 방송을 새 탭으로 열고 보던 화면은 그대로 둔다");
    for (const { targetId } of opened) await call("Target.closeTarget", { targetId });
    await hover();
    await press(...at);
    await wait(200);
    same([await ev("location.pathname"), await ev(`!!${P}`)], ["/fever-now", false], "메뉴를 누르면 모아보기로 간다");

    // 진행 중인 팔로잉 없음, 전체 없음, 로그인 안 함
    list = [14, 13];
    await hover();
    await ev(`${P}.querySelector('[data-fv-refresh]').click()`);
    await wait(900);
    same(await rows(), ["팔로잉0", "진행 중인 곳이 없습니다.", "다른 방송2", "방송14", "방송13"], "팔로잉 채널 중 진행 중인 곳이 없으면 알려 준다");
    await shot("fever-panel-none");
    list = [];
    await ev(`${P}.querySelector('[data-fv-refresh]').click()`);
    await wait(900);
    check(/진행 중인 방송이 없습니다/.test(await ev(`${P}.textContent`)), "한 곳도 없으면 알려 준다");
    list = [14, 5];
    await ev("localStorage.removeItem('userStatus.idhash')");
    await ev(`${P}.querySelector('[data-fv-refresh]').click()`);
    await wait(900);
    same(await rows(), ["진행 중인 방송2", "방송14", "방송5"], "로그인하지 않았으면 나누지 않는다");
    same(await reward(5), ["", 2, 1, true, false], "로그인하지 않았으면 이모티콘만 보이고 가진 수는 적지 않는다");
    if (process.env.SHOT_DIR) {
      await ev("document.documentElement.className = 'theme_light'; document.body.style.background = '#fff'; document.body.style.color = '#222'; document.documentElement.style.cssText = '--sem-color-background-neutral-weak:#fff;--sem-color-content-neutral-primary:#1d1f22;--sem-color-content-neutral-cool-weak:#697183;--sem-color-border-neutral-weak:#d9dce2'");
      await shot("fever-panel-light");
    }

    // 패널의 끄기 버튼(세 미리보기 공통)
    const stored = (key) => settings.ev(`chrome.storage.local.get(${JSON.stringify(key)}).then((d) => d[${JSON.stringify(key)}] ?? null)`);
    for (const [name, link, panel, key] of [
      ["편성표", '#sidebar a[href="/schedule"]', "cheese-schedule-popover", "cheeseSidebarSchedulePopover"],
      ["리더보드", "#cheese-sidebar-leaderboard a", "cheese-leaderboard-popover", "cheeseSidebarLeaderboardPopover"],
      ["피버타임", "#cheese-sidebar-fever a", "cheese-fever-popover", "cheeseSidebarFeverPopover"],
    ]) {
      if (name === "리더보드") await set({ cheeseSidebarLeaderboardPosition: "top" });
      const p = `document.getElementById(${JSON.stringify(panel)})`;
      const centerOf = (sel) => ev(`(() => { const r = ${sel}.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
      const openPanel = async () => { await move(900, 700); await wait(400); await move(...await centerOf(`document.querySelector(${JSON.stringify(link)})`)); return until(`!!${p}`, 2500); };
      check(await openPanel(), `${name}: 고른 적이 없으면 미리보기가 열린다`);
      await move(...await centerOf(`${p}.querySelector('.cheese-preview-off')`));
      await wait(450);
      same(await ev(`(() => { const t = ${p}.querySelector('.cheese-preview-tip'), a = t.getBoundingClientRect(), b = ${p}.getBoundingClientRect(), h = ${p}.querySelector('.cheese-schedule-head'); return [t.innerText.trim(), t.classList.contains('is-show'), a.right <= b.right, h.scrollWidth <= h.clientWidth, ${p}.querySelectorAll('[title]').length]; })()`),
        ["미리보기 끄기", true, true, true, 0], `${name}: 끄기 버튼과 말풍선이 패널 안에 있다`);
      await shot(`off-${panel}`);
      const offTone = () => ev(`(() => { const c = getComputedStyle(${p}.querySelector('.cheese-preview-off')); return [c.color, c.backgroundColor]; })()`);
      const theme = await ev("document.documentElement.className");
      await ev("document.documentElement.className = 'theme_dark'");
      const offDark = await offTone();
      if (name === "피버타임") await shot("off-hover-dark");
      await ev("document.documentElement.className = ''");
      same([offDark, await offTone()], [["rgb(255, 107, 107)", "rgba(255, 107, 107, 0.16)"], ["rgb(217, 45, 45)", "rgba(217, 45, 45, 0.1)"]], `${name}: 끄기 버튼에 올리면 붉게 보인다`);
      await ev(`document.documentElement.className = ${JSON.stringify(theme)}`);
      await press(...await centerOf(`${p}.querySelector('.cheese-preview-off')`));
      await wait(400);
      same([await ev(`!!${p}`), await stored(key), await ev("document.getElementById('cheese-button-hidden-notice')?.querySelector('strong').textContent")],
        [false, false, `${name} 미리보기를 껐습니다.`], `${name}: 누르면 끄고 알린다`);
      await shot(`off-notice-${panel}`);
      const notice = () => ev(`[document.getElementById('cheese-button-hidden-notice'), document.querySelector('.cheese-button-hidden-notice-undo')].flatMap((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.color]; })`);
      const root = await ev("document.documentElement.className");
      await ev("document.documentElement.className = 'theme_dark'");
      const dark = await notice();
      await shot("off-notice-dark");
      await ev("document.documentElement.className = ''");
      same([dark, await notice()], [["rgb(43, 46, 51)", "rgb(242, 244, 245)", "rgb(0, 255, 163)", "rgb(0, 0, 0)"], ["rgb(255, 255, 255)", "rgb(29, 31, 34)", "rgb(11, 122, 75)", "rgb(255, 255, 255)"]], `${name}: 안내와 되돌리기가 화면 테마를 따른다`);
      await ev(`document.documentElement.className = ${JSON.stringify(root)}`);
      check(!(await openPanel()), `${name}: 끈 뒤에는 올려도 열리지 않는다`);
      await press(...await centerOf("document.querySelector('.cheese-button-hidden-notice-undo')"));
      await wait(400);
      same([await stored(key), await openPanel()], [null, true], `${name}: 되돌리면 다시 열린다`);
    }
    await set({ cheeseSidebarLeaderboardPosition: "services" });

    // 끄기
    await set({ cheeseSidebarFeverPopover: false });
    same(await ev(`!!${P}`), false, "미리보기를 끄면 열린 패널도 닫는다");
    const before = asked.length;
    await move(900, 700);
    await wait(300);
    await move(...at);
    await wait(1000);
    same([await ev(`!!${P}`), asked.length, await ev(`!!${MENU}`)], [false, before, true], "끄면 메뉴만 남고 받지 않는다");
    await set({ cheeseFeatureHidden: { sidebar: true } });
    check(await ev(`!${MENU}`), "사이드바 전체를 숨기면 뺀다");
    await set({ cheeseFeatureHidden: {}, cheeseSidebarFeverMenu: false });
    await settings.ev("chrome.storage.local.remove('cheeseSidebarTopMenuOrder')");
    await wait(400);
    same([await names(), await display()], [native, "block"], "끄면 치지직 화면 그대로");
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
